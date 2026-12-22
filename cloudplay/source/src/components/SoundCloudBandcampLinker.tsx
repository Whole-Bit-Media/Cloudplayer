import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Disc3,
  ExternalLink,
  FolderUp,
  Link2,
  Lock,
  LogOut,
  Music2,
  RefreshCw,
  ShoppingBag,
} from 'lucide-react';
import type { Track } from '../sources/types';

interface SoundCloudStatus {
  configured: boolean;
  connected: boolean;
  username: string | null;
  avatarUrl: string | null;
  callbackUrl: string;
}

interface BandcampPublicPlaylistLink {
  title: string;
  url: string;
}

interface SoundCloudBandcampLinkerProps {
  onImportPlaylist: (name: string, tracks: Track[]) => void;
  onAddLocalFiles: (files: FileList) => void;
  onSetSourceConnected?: (
    providerId: 'soundcloud' | 'bandcamp-local',
    connected: boolean,
    accountLabel?: string
  ) => void;
  onSyncSourceTracks?: (
    providerId: 'soundcloud' | 'bandcamp-local',
    tracks: Track[],
    accountLabel?: string
  ) => void;
  onNotify?: (msg: string) => void;
}

function isTrustedOAuthOrigin(origin: string): boolean {
  return origin === window.location.origin;
}

export const SoundCloudBandcampLinker: React.FC<SoundCloudBandcampLinkerProps> = ({
  onImportPlaylist,
  onAddLocalFiles,
  onSetSourceConnected,
  onSyncSourceTracks,
  onNotify,
}) => {
  // SoundCloud OAuth 2.0 Popup State
  const [scStatus, setScStatus] = useState<SoundCloudStatus | null>(null);
  const [scConnecting, setScConnecting] = useState(false);
  const [scSyncing, setScSyncing] = useState(false);
  const [scError, setScError] = useState<string | null>(null);
  const [scResultSummary, setScResultSummary] = useState<string | null>(null);
  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  // Bandcamp Strictly Playlists (Public & Private) & Purchases State
  const [bcUsername, setBcUsername] = useState('');
  const [bcPurchasesBusy, setBcPurchasesBusy] = useState(false);
  const [bcPurchasesMsg, setBcPurchasesMsg] = useState<string | null>(null);
  const [bcDiscoveredPlaylists, setBcDiscoveredPlaylists] = useState<BandcampPublicPlaylistLink[]>([]);

  const [bcPlaylistUrl, setBcPlaylistUrl] = useState('');
  const [bcPlaylistBusy, setBcPlaylistBusy] = useState(false);
  const [bcPlaylistMsg, setBcPlaylistMsg] = useState<string | null>(null);
  const [bcError, setBcError] = useState<string | null>(null);

  const bcFilesRef = useRef<HTMLInputElement | null>(null);

  const stopPolling = () => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  };

  const refreshSoundCloudStatus = async () => {
    try {
      const res = await fetch('/api/auth/soundcloud/status', { credentials: 'include' });
      if (res.ok) {
        const nextStatus = (await res.json()) as SoundCloudStatus;
        setScStatus(nextStatus);
        if (nextStatus.connected) {
          onSetSourceConnected?.(
            'soundcloud',
            true,
            nextStatus.username ? `@${nextStatus.username}` : 'OAuth'
          );
        }
      }
    } catch {
      // Ignore transient status fetch failure
    }
  };

  useEffect(() => {
    void refreshSoundCloudStatus();
  }, []);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (!isTrustedOAuthOrigin(event.origin)) return;
      if (!popupRef.current || event.source !== popupRef.current) return;
      if (event.data?.type === 'OAUTH_AUTH_SUCCESS' && event.data?.provider === 'soundcloud') {
        stopPolling();
        popupRef.current = null;
        setScConnecting(false);
        setScError(null);
        void refreshSoundCloudStatus();
        onNotify?.('SoundCloud account connected.');
      } else if (event.data?.type === 'OAUTH_AUTH_ERROR' && event.data?.provider === 'soundcloud') {
        stopPolling();
        popupRef.current = null;
        setScConnecting(false);
        setScError(String(event.data?.error || 'SoundCloud authentication failed.'));
      }
    };
    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
      stopPolling();
    };
  }, [onNotify]);

  const handleConnectSoundCloud = async () => {
    setScError(null);
    setScConnecting(true);
    try {
      const res = await fetch('/api/auth/soundcloud/url', { credentials: 'include' });
      const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        setScConnecting(false);
        setScError(
          data.error ||
            'Configure SOUNDCLOUD_CLIENT_ID and SOUNDCLOUD_CLIENT_SECRET in Settings > Secrets first.'
        );
        return;
      }

      const popup = window.open(data.url, 'soundcloud_oauth', 'width=600,height=700');
      if (!popup) {
        setScConnecting(false);
        setScError('Popup blocked. Allow popups for this site and try connecting SoundCloud again.');
        return;
      }

      popupRef.current = popup;
      stopPolling();
      pollTimerRef.current = window.setInterval(async () => {
        if (!popup.closed) return;
        stopPolling();
        popupRef.current = null;
        setScConnecting(false);
        await refreshSoundCloudStatus();
      }, 500);
    } catch (err) {
      setScConnecting(false);
      setScError(err instanceof Error ? err.message : 'Failed to launch SoundCloud sign-in.');
    }
  };

  const handleDisconnectSoundCloud = async () => {
    setScError(null);
    try {
      await fetch('/api/auth/soundcloud/logout', {
        method: 'POST',
        credentials: 'include',
      });
      setScResultSummary(null);
      onSetSourceConnected?.('soundcloud', false);
      await refreshSoundCloudStatus();
      onNotify?.('Disconnected SoundCloud account.');
    } catch {
      setScError('Could not disconnect SoundCloud cleanly.');
    }
  };

  const handleSyncSoundCloudLibrary = async () => {
    setScSyncing(true);
    setScError(null);
    try {
      const res = await fetch('/api/soundcloud/library', { credentials: 'include' });
      const data = (await res.json().catch(() => ({}))) as {
        username?: string;
        tracks?: Array<{
          id: string;
          title: string;
          artist: string;
          album: string;
          genre?: string;
          durationSec?: number;
          artworkUrl?: string;
          sourceUrl: string;
        }>;
        playlists?: Array<{
          name: string;
          tracks: Array<{
            id: string;
            title: string;
            artist: string;
            album: string;
            genre?: string;
            durationSec?: number;
            artworkUrl?: string;
            sourceUrl: string;
          }>;
        }>;
        error?: string;
      };
      if (!res.ok) {
        if (res.status === 401) {
          await refreshSoundCloudStatus();
        }
        throw new Error(data.error || `SoundCloud sync returned ${res.status}.`);
      }

      const toTrack = (raw: NonNullable<typeof data.tracks>[number]): Track => ({
        id: raw.id,
        sourceId: 'soundcloud',
        sourceName: 'SoundCloud',
        title: raw.title,
        artist: raw.artist,
        album: raw.album,
        genre: raw.genre,
        durationSec: raw.durationSec,
        artworkUrl: raw.artworkUrl,
        format: 'STREAM',
        sourceOrigin: 'SoundCloud',
        sourceUrl: raw.sourceUrl,
      });

      const playlists = data.playlists ?? [];
      const collectedAll: Track[] = [];
      for (const pl of playlists) {
        if (pl.tracks.length > 0) {
          const mapped = pl.tracks.map(toTrack);
          collectedAll.push(...mapped);
          onImportPlaylist(`SoundCloud · ${pl.name}`, mapped);
        }
      }
      const allTracks = (data.tracks ?? []).map(toTrack);
      collectedAll.push(...allTracks);
      if (allTracks.length > 0 && playlists.length === 0) {
        onImportPlaylist(
          `SoundCloud · ${data.username || 'Library'}`,
          allTracks
        );
      }
      if (collectedAll.length > 0) {
        onSyncSourceTracks?.(
          'soundcloud',
          collectedAll,
          data.username ? `@${data.username}` : 'OAuth'
        );
      } else {
        onSetSourceConnected?.(
          'soundcloud',
          true,
          data.username ? `@${data.username}` : 'OAuth'
        );
      }

      setScResultSummary(
        allTracks.length > 0
          ? `Synced ${allTracks.length} track(s) across ${playlists.length} playlist(s) from @${data.username || 'SoundCloud'}.`
          : 'Connected, but no tracks or playlists were found on this SoundCloud account.'
      );
    } catch (err) {
      setScError(err instanceof Error ? err.message : 'SoundCloud sync failed.');
    } finally {
      setScSyncing(false);
    }
  };

  const handleSyncBandcampPurchases = async () => {
    const clean = bcUsername.trim();
    if (!clean) return;
    setBcPurchasesBusy(true);
    setBcError(null);
    setBcPurchasesMsg(null);
    try {
      const res = await fetch('/api/bandcamp/purchases', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: clean }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        username?: string;
        displayName?: string;
        purchases?: Array<{
          id: string;
          title: string;
          artist: string;
          album: string;
          durationSec?: number;
          artworkUrl?: string;
          streamUrl?: string;
          sourceUrl: string;
        }>;
        publicPlaylists?: BandcampPublicPlaylistLink[];
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || `Bandcamp purchases sync failed (${res.status}).`);
      }

      const items = data.purchases ?? [];
      setBcDiscoveredPlaylists(data.publicPlaylists ?? []);

      if (items.length > 0) {
        const tracks: Track[] = items.map((p) => ({
          id: p.id,
          sourceId: 'bandcamp-local',
          sourceName: 'Bandcamp Purchases',
          title: p.title,
          artist: p.artist,
          album: p.album,
          durationSec: p.durationSec,
          artworkUrl: p.artworkUrl,
          format: p.streamUrl ? 'MP3' : 'STREAM',
          streamHint: p.streamUrl,
          sourceOrigin: 'Bandcamp Purchase',
          sourceUrl: p.sourceUrl,
        }));
        const bcLabel = data.username ? `@${data.username}` : data.displayName || clean;
        onSyncSourceTracks?.('bandcamp-local', tracks, bcLabel);
        onImportPlaylist(`Bandcamp Purchases · ${data.displayName || data.username || clean}`, tracks);
        setBcPurchasesMsg(
          `Imported ${tracks.length} Bandcamp purchase track(s) for @${data.username || clean}.`
        );
      } else {
        setBcPurchasesMsg(
          `Found @${data.username || clean}, but no public purchases were listed. You can import downloaded Bandcamp FLAC/MP3 files below.`
        );
      }
    } catch (err) {
      setBcError(err instanceof Error ? err.message : 'Bandcamp purchase sync failed.');
    } finally {
      setBcPurchasesBusy(false);
    }
  };

  const handleImportBandcampPlaylist = async (overrideUrl?: string) => {
    const targetUrl = (overrideUrl ?? bcPlaylistUrl).trim();
    if (!targetUrl) return;
    setBcPlaylistBusy(true);
    setBcError(null);
    setBcPlaylistMsg(null);
    try {
      const res = await fetch('/api/bandcamp/playlist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ playlistUrl: targetUrl }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        playlistTitle?: string;
        isPrivate?: boolean;
        tracks?: Array<{
          id: string;
          title: string;
          artist: string;
          album: string;
          durationSec?: number;
          artworkUrl?: string;
          streamUrl?: string;
          sourceUrl: string;
        }>;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || `Bandcamp playlist import failed (${res.status}).`);
      }

      const rawTracks = data.tracks ?? [];
      const tracks: Track[] = rawTracks.map((t) => ({
        id: t.id,
        sourceId: 'bandcamp-local',
        sourceName: data.isPrivate ? 'Bandcamp Private Playlist' : 'Bandcamp Playlist',
        title: t.title,
        artist: t.artist,
        album: t.album,
        durationSec: t.durationSec,
        artworkUrl: t.artworkUrl,
        format: t.streamUrl ? 'MP3' : 'STREAM',
        streamHint: t.streamUrl,
        sourceOrigin: data.isPrivate ? 'Bandcamp (Private Playlist)' : 'Bandcamp Playlist',
        sourceUrl: t.sourceUrl,
      }));

      const titlePrefix = data.isPrivate ? 'Bandcamp Private' : 'Bandcamp';
      const plName = `${titlePrefix} · ${data.playlistTitle || 'Playlist'}`;
      onSyncSourceTracks?.('bandcamp-local', tracks, data.playlistTitle || 'Playlists');
      onImportPlaylist(plName, tracks);
      setBcPlaylistMsg(`Imported "${plName}" (${tracks.length} tracks).`);
      if (!overrideUrl) setBcPlaylistUrl('');
    } catch (err) {
      setBcError(err instanceof Error ? err.message : 'Could not import Bandcamp playlist.');
    } finally {
      setBcPlaylistBusy(false);
    }
  };

  const callbackDisplay =
    scStatus?.callbackUrl || `${window.location.origin}/auth/soundcloud/callback`;

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-display font-semibold text-[#F3F4F6]">
            SoundCloud &amp; Bandcamp Account Linking
          </h2>
          <p className="text-xs text-[#9CA3AF] mt-0.5">
            Link your SoundCloud account via OAuth, or import strictly your Bandcamp Purchases &amp; Playlists (including private share links).
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Card 1: SoundCloud OAuth 2.0 Popup Integration */}
        <div className="rounded-xl bg-[#111318] border border-white/[0.08] p-5 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-lg bg-[#FF5500]/15 border border-[#FF5500]/40 flex items-center justify-center text-[#FF7733] shrink-0">
                  <Music2 className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-display font-semibold text-[#F3F4F6] truncate">
                    SoundCloud Account (OAuth 2.0)
                  </h3>
                  <div className="text-[11px] text-[#9CA3AF]">
                    {scStatus?.connected
                      ? `Connected as @${scStatus.username || 'SoundCloud'}`
                      : scStatus?.configured
                        ? 'Server OAuth ready — click Connect'
                        : 'Needs SOUNDCLOUD_CLIENT_ID & SECRET in Secrets'}
                  </div>
                </div>
              </div>

              {scStatus?.connected ? (
                <button
                  type="button"
                  onClick={() => void handleDisconnectSoundCloud()}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-[#1B1F27] text-[#D1D5DB] hover:text-white shrink-0"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Disconnect</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={scConnecting}
                  onClick={() => void handleConnectSoundCloud()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#FF5500] text-white hover:bg-[#FF6B22] disabled:opacity-50 shrink-0"
                >
                  <Link2 className="w-3.5 h-3.5" />
                  <span>{scConnecting ? 'Connecting…' : 'Connect SoundCloud'}</span>
                </button>
              )}
            </div>

            <p className="text-xs text-[#9CA3AF] leading-relaxed">
              Sign in with SoundCloud via a secure popup (PKCE + server-side token storage) to pull your uploads, liked tracks, and playlists into your library.
            </p>

            {scStatus?.connected && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={scSyncing}
                  onClick={() => void handleSyncSoundCloudLibrary()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59] disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${scSyncing ? 'animate-spin' : ''}`} />
                  <span>{scSyncing ? 'Syncing…' : 'Sync Playlists & Likes'}</span>
                </button>
              </div>
            )}

            {scResultSummary && (
              <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/30 px-3 py-2 text-xs text-emerald-200 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
                <span>{scResultSummary}</span>
              </div>
            )}

            {scError && (
              <div className="rounded-lg bg-amber-500/10 border border-amber-400/30 px-3 py-2 text-xs text-amber-200">
                {scError}
              </div>
            )}
          </div>

          <div className="rounded-lg bg-[#0B0D12] border border-white/[0.06] px-3 py-2 text-[11px] text-[#9CA3AF] space-y-1">
            <div className="font-semibold text-[#D1D5DB]">SoundCloud OAuth Callback URI:</div>
            <div className="font-mono text-[10px] text-[#22D3EE] break-all">{callbackDisplay}</div>
            <div className="text-[10px] text-[#6B7280]">
              Set <code className="text-[#D1D5DB]">SOUNDCLOUD_CLIENT_ID</code> &amp;{' '}
              <code className="text-[#D1D5DB]">SOUNDCLOUD_CLIENT_SECRET</code> in Settings &gt; Secrets.
            </div>
          </div>
        </div>

        {/* Card 2: Bandcamp — STRICTLY Playlists (Public & Private) & Purchases ONLY */}
        <div className="rounded-xl bg-[#111318] border border-white/[0.08] p-5 flex flex-col justify-between gap-4">
          <div className="space-y-3.5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-lg bg-[#22D3EE]/15 border border-[#22D3EE]/40 flex items-center justify-center text-[#22D3EE] shrink-0">
                  <Disc3 className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-display font-semibold text-[#F3F4F6] truncate">
                    Bandcamp · Playlists &amp; Purchases Only
                  </h3>
                  <div className="text-[11px] text-[#22D3EE]">
                    Strictly scoped: Purchases + Public &amp; Private Playlists (no feeds)
                  </div>
                </div>
              </div>
            </div>

            {/* 1. Bandcamp Purchases Sync */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-medium text-[#D1D5DB] flex items-center gap-1.5">
                <ShoppingBag className="w-3.5 h-3.5 text-[#E08E45]" />
                <span>Sync Bandcamp Purchases (by Fan Username)</span>
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={bcUsername}
                  onChange={(e) => setBcUsername(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void handleSyncBandcampPurchases();
                  }}
                  placeholder="your-bandcamp-username or bandcamp.com/username"
                  className="flex-1 min-w-0 rounded-lg bg-[#0B0C0E] border border-white/10 px-3 py-1.5 text-xs text-[#F3F4F6] placeholder-[#4B5563] focus:outline-none focus:border-[#22D3EE]"
                />
                <button
                  type="button"
                  disabled={bcPurchasesBusy || !bcUsername.trim()}
                  onClick={() => void handleSyncBandcampPurchases()}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#22D3EE] text-[#081018] hover:bg-[#38BDF8] disabled:opacity-40 whitespace-nowrap"
                >
                  {bcPurchasesBusy ? 'Syncing…' : 'Sync Purchases'}
                </button>
              </div>
            </div>

            {/* 2. Bandcamp Public OR Private Playlist Link */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-medium text-[#D1D5DB] flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-[#A78BFA]" />
                <span>Import Bandcamp Playlist (Public or Private Share Link)</span>
              </label>
              <div className="flex gap-2">
                <input
                  type="url"
                  value={bcPlaylistUrl}
                  onChange={(e) => setBcPlaylistUrl(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void handleImportBandcampPlaylist();
                  }}
                  placeholder="https://bandcamp.com/username/playlist/... (paste private share link)"
                  className="flex-1 min-w-0 rounded-lg bg-[#0B0C0E] border border-white/10 px-3 py-1.5 text-xs text-[#F3F4F6] placeholder-[#4B5563] focus:outline-none focus:border-[#A78BFA]"
                />
                <button
                  type="button"
                  disabled={bcPlaylistBusy || !bcPlaylistUrl.trim()}
                  onClick={() => void handleImportBandcampPlaylist()}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#A78BFA] text-[#0B0C0E] hover:bg-[#C084FC] disabled:opacity-40 whitespace-nowrap"
                >
                  {bcPlaylistBusy ? 'Importing…' : 'Import Playlist'}
                </button>
              </div>
              <p className="text-[10px] text-[#6B7280]">
                For private Bandcamp playlists, set the playlist on Bandcamp to Link-Only / Shareable and paste the private URL here — only playlist tracks are imported.
              </p>
            </div>

            {bcDiscoveredPlaylists.length > 0 && (
              <div className="space-y-1.5 pt-1">
                <div className="text-[10px] font-mono uppercase tracking-wider text-[#9CA3AF]">
                  Public Playlists Found on Account:
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {bcDiscoveredPlaylists.map((pl) => (
                    <button
                      key={pl.url}
                      type="button"
                      disabled={bcPlaylistBusy}
                      onClick={() => void handleImportBandcampPlaylist(pl.url)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] bg-[#181C27] border border-white/10 text-[#D1D5DB] hover:border-[#22D3EE]/50 hover:text-white"
                    >
                      <span>+ {pl.title}</span>
                      <ExternalLink className="w-3 h-3 text-[#6B7280]" />
                    </button>
                  ))}
                </div>
              </div>
            )}

            {(bcPurchasesMsg || bcPlaylistMsg) && (
              <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/30 px-3 py-2 text-xs text-emerald-200 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
                <span>{bcPlaylistMsg || bcPurchasesMsg}</span>
              </div>
            )}

            {bcError && (
              <div className="rounded-lg bg-amber-500/10 border border-amber-400/30 px-3 py-2 text-xs text-amber-200">
                {bcError}
              </div>
            )}
          </div>

          {/* 3. Downloaded Bandcamp FLAC/MP3 Purchases Drop */}
          <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/[0.06]">
            <span className="text-[11px] text-[#9CA3AF]">
              Have lossless Bandcamp purchase downloads (FLAC/MP3)?
            </span>
            <input
              ref={bcFilesRef}
              type="file"
              accept="audio/*"
              multiple
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  onAddLocalFiles(e.target.files);
                }
                e.target.value = '';
              }}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => bcFilesRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-medium bg-[#181C27] border border-white/10 text-[#D1D5DB] hover:text-white hover:border-[#E08E45]/50 whitespace-nowrap"
            >
              <FolderUp className="w-3.5 h-3.5 text-[#E08E45]" />
              <span>Add Purchased Files</span>
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};
