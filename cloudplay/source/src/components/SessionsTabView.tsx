import { useEffect, useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  ArrowLeft,
  Calendar,
  Check,
  CheckSquare,
  Disc3,
  Headphones,
  ListPlus,
  Loader2,
  Music2,
  Play,
  Plus,
  Radio,
  Repeat,
  Send,
  Square,
  Users,
} from 'lucide-react';
import { formatFriendlyDateKey, getLocalDateKey } from '../social/sessionsStore';
import { fetchJamSessionDetail } from '../social/socialService';
import {
  JamMessageDoc,
  JamQueueItemDoc,
  JamRoomDoc,
  JamSessionParticipant,
  JamSessionTrackEntry,
  LocalJamSessionRecord,
  normalizeFazeHandle,
  PublicProfileDoc,
} from '../social/types';
import { computeMatchKey } from '../sources/match';
import { Track } from '../sources/types';
import { SavedPlaylist } from '../storage/stores';

interface SessionsTabViewProps {
  user: User | null;
  myDisplayName: string;
  jams: JamRoomDoc[];
  savedJamSessions: LocalJamSessionRecord[];
  publicProfiles: PublicProfileDoc[];
  savedPlaylists: SavedPlaylist[];
  catalog: Track[];
  onEnterJam: (jamId: string) => void;
  onPlayTrack: (track: Track, contextList?: Track[]) => void;
  onAuditionTrack: (track: Track) => void;
  onCreatePlaylistFromTracks: (name: string, tracks: Track[]) => void;
  onAddTracksToPlaylist: (playlistId: string, tracks: Track[]) => void;
  onSendTracksToFaze: (tracks: Track[]) => void;
  onLoopSelectionInfinitely: (tracks: Track[]) => void;
  onOpenProxyRoom: (profile?: PublicProfileDoc) => void;
  onNotify: (msg: string, tone?: 'info' | 'warning' | 'error') => void;
}

interface UnifiedSessionItem {
  id: string;
  kind: 'cloud' | 'local';
  jamId?: string;
  title: string;
  dateKey: string;
  startedAtMs: number;
  updatedAtMs: number;
  genre: string;
  hostUid: string;
  hostName: string;
  status: 'live' | 'scheduled' | 'ghost-train' | 'local';
  isInitiator: boolean;
  participated: boolean;
  participants: JamSessionParticipant[];
  cachedTracks: JamSessionTrackEntry[];
  activeTrackSummary?: string;
}

function parseParticipantToken(tok: string): { uid: string; name: string } | null {
  const sep = tok.indexOf(':');
  if (sep <= 0) return null;
  const uid = tok.slice(0, sep).trim();
  const name = tok.slice(sep + 1).trim() || 'Listener';
  return uid ? { uid, name } : null;
}

function resolveSessionTrack(entry: JamSessionTrackEntry, catalog: Track[]): Track {
  const entryMk = entry.matchKey || computeMatchKey(entry.title, entry.artist).key;
  const found = catalog.find(
    (t) =>
      t.id === entry.id ||
      (entryMk && (t.matchKey || computeMatchKey(t.title, t.artist).key) === entryMk) ||
      (t.title.toLowerCase() === entry.title.toLowerCase() &&
        t.artist.toLowerCase() === entry.artist.toLowerCase())
  );
  if (found) return found;

  return {
    id: `session:${entry.id}`,
    sourceId: entry.youtubeVideoId ? 'youtube' : 'podcasts',
    sourceName: entry.sourceName || 'Jam Session',
    title: entry.title,
    artist: entry.artist,
    album: entry.album || 'Jam Session',
    genre: entry.genre,
    artworkUrl: entry.artworkUrl || undefined,
    previewUrl: entry.previewUrl || undefined,
    streamHint: entry.previewUrl || undefined,
    youtubeVideoId: entry.youtubeVideoId || undefined,
    matchKey: entryMk || undefined,
    mediaKind: entry.youtubeVideoId ? 'video' : 'music',
  };
}

export function SessionsTabView({
  user,
  myDisplayName,
  jams,
  savedJamSessions,
  publicProfiles,
  savedPlaylists,
  catalog,
  onEnterJam,
  onPlayTrack,
  onAuditionTrack,
  onCreatePlaylistFromTracks,
  onAddTracksToPlaylist,
  onSendTracksToFaze,
  onLoopSelectionInfinitely,
  onOpenProxyRoom,
  onNotify,
}: SessionsTabViewProps) {
  const [filterMode, setFilterMode] = useState<'mine' | 'all'>('mine');
  const [openSessionId, setOpenSessionId] = useState<string | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailCache, setDetailCache] = useState<
    Record<string, { queue: JamQueueItemDoc[]; messages: JamMessageDoc[] }>
  >({});

  // Multi-select + playlist creation state inside drill-down
  const [selectedTrackIds, setSelectedTrackIds] = useState<string[]>([]);
  const lastClickedIdxRef = useRef<number | null>(null);
  const [playlistNameDraft, setPlaylistNameDraft] = useState('');
  const [showPlaylistInput, setShowPlaylistInput] = useState(false);
  const [targetPlaylistId, setTargetPlaylistId] = useState<string>('');

  const myUid = user?.uid ?? null;

  // Merge cloud Jams + locally recorded Jam sessions into one date-sorted Sessions catalog
  const unifiedSessions = useMemo<UnifiedSessionItem[]>(() => {
    const map = new Map<string, UnifiedSessionItem>();
    const savedByCloudId = new Map<string, LocalJamSessionRecord>();

    for (const saved of savedJamSessions) {
      if (saved.kind === 'cloud' && saved.jamId) {
        savedByCloudId.set(saved.jamId, saved);
      } else {
        map.set(saved.id, {
          id: saved.id,
          kind: 'local',
          title: saved.title,
          dateKey: saved.dateKey,
          startedAtMs: saved.startedAtMs,
          updatedAtMs: saved.updatedAtMs,
          genre: saved.genre || 'All Genres',
          hostUid: saved.hostUid,
          hostName: saved.hostName,
          status: 'local',
          isInitiator: saved.isInitiator,
          participated: true,
          participants: saved.participants,
          cachedTracks: saved.tracks,
        });
      }
    }

    for (const jam of jams) {
      const saved = savedByCloudId.get(jam.id);
      const startedAtMs = saved?.startedAtMs || jam.createdAtMs || jam.updatedAtMs || Date.now();
      const updatedAtMs = Math.max(saved?.updatedAtMs || 0, jam.updatedAtMs || startedAtMs);

      const partMap = new Map<string, JamSessionParticipant>();
      // Host
      partMap.set(jam.hostUid, {
        uid: jam.hostUid,
        displayName: jam.hostName || 'Host',
        role: 'host',
      });
      // Speakers
      for (const spUid of jam.speakerUids || []) {
        if (!partMap.has(spUid)) {
          const prof = publicProfiles.find((p) => p.uid === spUid);
          partMap.set(spUid, {
            uid: spUid,
            displayName: prof?.displayName || 'Speaker',
            role: 'speaker',
          });
        }
      }
      // Recorded attendance tokens
      for (const tok of jam.participantTokens || []) {
        const parsed = parseParticipantToken(tok);
        if (parsed && !partMap.has(parsed.uid)) {
          partMap.set(parsed.uid, {
            uid: parsed.uid,
            displayName: parsed.name,
            role: 'participant',
          });
        }
      }
      // Mix-in requesters
      for (const tok of jam.mixInRequests || []) {
        const parsed = parseParticipantToken(tok);
        if (parsed && !partMap.has(parsed.uid)) {
          partMap.set(parsed.uid, {
            uid: parsed.uid,
            displayName: parsed.name,
            role: 'participant',
          });
        }
      }
      // Cached participants from local archive
      for (const p of saved?.participants || []) {
        if (!partMap.has(p.uid)) {
          partMap.set(p.uid, p);
        }
      }

      const isInitiator = Boolean(myUid && jam.hostUid === myUid);
      const participated = Boolean(
        isInitiator ||
          saved ||
          (myUid &&
            ((jam.speakerUids || []).includes(myUid) ||
              (jam.participantTokens || []).some((t) => t.startsWith(`${myUid}:`)) ||
              (jam.mixInRequests || []).some((t) => t.startsWith(`${myUid}:`))))
      );

      map.set(`cloud:${jam.id}`, {
        id: `cloud:${jam.id}`,
        kind: 'cloud',
        jamId: jam.id,
        title: jam.title,
        dateKey: getLocalDateKey(startedAtMs),
        startedAtMs,
        updatedAtMs,
        genre: jam.genre || 'All Genres',
        hostUid: jam.hostUid,
        hostName: jam.hostName,
        status: jam.status,
        isInitiator,
        participated,
        participants: Array.from(partMap.values()),
        cachedTracks: saved?.tracks ?? [],
        activeTrackSummary: jam.activeTrackTitle
          ? `${jam.activeTrackTitle}${jam.activeTrackArtist ? ` — ${jam.activeTrackArtist}` : ''}`
          : undefined,
      });
    }

    // Also include archived cloud jams from local storage even if no longer in the latest 40 public jams
    for (const saved of savedJamSessions) {
      if (saved.kind === 'cloud' && saved.jamId && !map.has(`cloud:${saved.jamId}`)) {
        map.set(`cloud:${saved.jamId}`, {
          id: `cloud:${saved.jamId}`,
          kind: 'cloud',
          jamId: saved.jamId,
          title: saved.title,
          dateKey: saved.dateKey,
          startedAtMs: saved.startedAtMs,
          updatedAtMs: saved.updatedAtMs,
          genre: saved.genre || 'All Genres',
          hostUid: saved.hostUid,
          hostName: saved.hostName,
          status: 'ghost-train',
          isInitiator: saved.isInitiator,
          participated: true,
          participants: saved.participants,
          cachedTracks: saved.tracks,
        });
      }
    }

    return Array.from(map.values()).sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  }, [jams, savedJamSessions, publicProfiles, myUid]);

  const visibleSessions = useMemo(() => {
    if (filterMode === 'all') return unifiedSessions;
    const mine = unifiedSessions.filter((s) => s.participated);
    return mine.length > 0 ? mine : unifiedSessions;
  }, [unifiedSessions, filterMode]);

  const mySessionCount = useMemo(
    () => unifiedSessions.filter((s) => s.participated).length,
    [unifiedSessions]
  );

  // Group sessions by date key
  const sessionsByDate = useMemo(() => {
    const groups: Array<{ dateKey: string; items: UnifiedSessionItem[] }> = [];
    const byKey = new Map<string, UnifiedSessionItem[]>();
    for (const s of visibleSessions) {
      let arr = byKey.get(s.dateKey);
      if (!arr) {
        arr = [];
        byKey.set(s.dateKey, arr);
        groups.push({ dateKey: s.dateKey, items: arr });
      }
      arr.push(s);
    }
    return groups;
  }, [visibleSessions]);

  const activeSession = useMemo(
    () => (openSessionId ? unifiedSessions.find((s) => s.id === openSessionId) ?? null : null),
    [openSessionId, unifiedSessions]
  );

  // Fetch live Firestore track list & chat participants when drilling into a cloud Jam session
  useEffect(() => {
    if (!activeSession || activeSession.kind !== 'cloud' || !activeSession.jamId) return;
    if (!user) return;
    const jamId = activeSession.jamId;
    let cancelled = false;
    setLoadingDetail(true);
    void fetchJamSessionDetail(jamId)
      .then((res) => {
        if (!cancelled) {
          setDetailCache((prev) => ({ ...prev, [jamId]: res }));
        }
      })
      .catch(() => {
        // Fallback smoothly to cached tracks & participants
      })
      .finally(() => {
        if (!cancelled) setLoadingDetail(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeSession?.id, activeSession?.jamId, activeSession?.kind, user?.uid]);

  // Reset selection when drilling into a different session
  useEffect(() => {
    setSelectedTrackIds([]);
    lastClickedIdxRef.current = null;
    setShowPlaylistInput(false);
    setPlaylistNameDraft('');
  }, [openSessionId]);

  // Build merged track list & participant list for the drilled-in session
  const drilledTracks = useMemo<JamSessionTrackEntry[]>(() => {
    if (!activeSession) return [];
    const trackMap = new Map<string, JamSessionTrackEntry>();
    for (const t of activeSession.cachedTracks) {
      trackMap.set(t.id, t);
    }
    if (activeSession.jamId && detailCache[activeSession.jamId]) {
      for (const q of detailCache[activeSession.jamId].queue) {
        trackMap.set(q.id, {
          id: q.id,
          title: q.title,
          artist: q.artist,
          album: q.album,
          sourceName: q.sourceName,
          artworkUrl: q.artworkUrl || undefined,
          previewUrl: q.previewUrl || undefined,
          youtubeVideoId: q.youtubeVideoId || undefined,
          matchKey: q.matchKey || undefined,
          requesterUid: q.requesterUid,
          requesterName: q.requesterName,
          attachedMessage: q.attachedMessage || undefined,
          genre: q.genre || undefined,
        });
      }
    }
    return Array.from(trackMap.values());
  }, [activeSession, detailCache]);

  const drilledParticipants = useMemo<JamSessionParticipant[]>(() => {
    if (!activeSession) return [];
    const map = new Map<string, JamSessionParticipant>();
    for (const p of activeSession.participants) {
      map.set(p.uid, p);
    }
    for (const t of drilledTracks) {
      if (t.requesterUid && !map.has(t.requesterUid)) {
        map.set(t.requesterUid, {
          uid: t.requesterUid,
          displayName: t.requesterName || 'Listener',
          role: 'participant',
        });
      }
    }
    if (activeSession.jamId && detailCache[activeSession.jamId]) {
      for (const m of detailCache[activeSession.jamId].messages) {
        if (m.authorUid && !map.has(m.authorUid)) {
          map.set(m.authorUid, {
            uid: m.authorUid,
            displayName: m.authorName || 'Listener',
            role: 'participant',
          });
        }
      }
    }
    if (map.size === 0) {
      map.set(myUid || 'local-self', {
        uid: myUid || 'local-self',
        displayName: myDisplayName,
        role: 'host',
      });
    }
    return Array.from(map.values());
  }, [activeSession, drilledTracks, detailCache, myUid, myDisplayName]);

  const resolvedDrilledTracks = useMemo(
    () => drilledTracks.map((entry) => ({ entry, track: resolveSessionTrack(entry, catalog) })),
    [drilledTracks, catalog]
  );

  const actionTracks = useMemo(() => {
    if (selectedTrackIds.length > 0) {
      const selSet = new Set(selectedTrackIds);
      return resolvedDrilledTracks.filter((r) => selSet.has(r.entry.id)).map((r) => r.track);
    }
    return resolvedDrilledTracks.map((r) => r.track);
  }, [selectedTrackIds, resolvedDrilledTracks]);

  const toggleTrackSelection = (entryId: string, index: number, shiftKey: boolean) => {
    if (shiftKey && lastClickedIdxRef.current !== null) {
      const start = Math.min(lastClickedIdxRef.current, index);
      const end = Math.max(lastClickedIdxRef.current, index);
      const rangeIds = resolvedDrilledTracks.slice(start, end + 1).map((r) => r.entry.id);
      setSelectedTrackIds((prev) => Array.from(new Set([...prev, ...rangeIds])));
    } else {
      setSelectedTrackIds((prev) =>
        prev.includes(entryId) ? prev.filter((id) => id !== entryId) : [...prev, entryId]
      );
      lastClickedIdxRef.current = index;
    }
  };

  const handleQuickCreatePlaylist = (defaultName: string, tracksToSave: Track[]) => {
    if (tracksToSave.length === 0) {
      onNotify('No tracks in this session to save yet.', 'info');
      return;
    }
    onCreatePlaylistFromTracks(defaultName, tracksToSave);
    setShowPlaylistInput(false);
    setPlaylistNameDraft('');
  };

  // ─── DRILL-DOWN VIEW FOR A SELECTED SESSION ───
  if (activeSession) {
    const defaultPlName = `${activeSession.title} (${activeSession.dateKey})`;
    const allSelected =
      resolvedDrilledTracks.length > 0 && selectedTrackIds.length === resolvedDrilledTracks.length;

    return (
      <div className="space-y-5">
        {/* Back Arrow & Session Header */}
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <button
              type="button"
              onClick={() => setOpenSessionId(null)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#E08E45] hover:text-[#F3B070] transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Sessions</span>
            </button>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-xl font-display font-semibold text-[#F3F4F6]">
                {activeSession.title}
              </h1>
              <span
                className={`text-[10px] font-mono px-2 py-0.5 rounded uppercase ${
                  activeSession.isInitiator
                    ? 'bg-[#E08E45]/15 text-[#E08E45]'
                    : activeSession.participated
                      ? 'bg-emerald-500/15 text-emerald-300'
                      : 'bg-white/[0.07] text-[#9CA3AF]'
                }`}
              >
                {activeSession.isInitiator
                  ? 'Initiated by You'
                  : activeSession.participated
                    ? 'Joined Session'
                    : 'Public Session'}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs text-[#9CA3AF]">
              <span className="inline-flex items-center gap-1 text-[#D1D5DB]">
                <Calendar className="w-3.5 h-3.5 text-[#E08E45]" />
                <span>{formatFriendlyDateKey(activeSession.dateKey)}</span>
              </span>
              <span>· Host: {activeSession.hostName}</span>
              <span>· {activeSession.genre}</span>
              <span>
                · {drilledParticipants.length}{' '}
                {drilledParticipants.length === 1 ? 'participant' : 'participants'}
              </span>
              <span>
                · {resolvedDrilledTracks.length}{' '}
                {resolvedDrilledTracks.length === 1 ? 'track' : 'tracks'}
              </span>
            </div>
          </div>

          {activeSession.kind === 'cloud' && activeSession.jamId && activeSession.status !== 'ghost-train' && (
            <button
              type="button"
              onClick={() => onEnterJam(activeSession.jamId!)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#181B22] border border-[#E08E45]/50 text-[#E08E45] hover:bg-[#E08E45] hover:text-[#0B0C0E] transition-colors"
            >
              <Radio className="w-3.5 h-3.5" />
              <span>Re-Enter Live Jam</span>
            </button>
          )}
        </div>

        {/* Participants Strip */}
        <div className="rounded-xl bg-[#111318] border border-white/[0.08] p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="inline-flex items-center gap-1.5 text-xs font-display font-semibold text-[#F3F4F6]">
              <Users className="w-3.5 h-3.5 text-[#E08E45]" />
              <span>Participants ({drilledParticipants.length})</span>
            </div>
            <span className="text-[11px] text-[#6B7280]">
              Click any participant with a Proxy Room to peek
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {drilledParticipants.map((p) => {
              const prof = publicProfiles.find((pr) => pr.uid === p.uid);
              const handle = prof
                ? normalizeFazeHandle(prof.fazeHandle || prof.displayName)
                : normalizeFazeHandle(p.displayName);
              return (
                <button
                  key={p.uid}
                  type="button"
                  onClick={() => {
                    if (prof) onOpenProxyRoom(prof);
                  }}
                  disabled={!prof}
                  className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs transition-colors ${
                    prof
                      ? 'bg-[#0B0C0E] border-white/10 hover:border-[#E08E45]/50 cursor-pointer'
                      : 'bg-[#0B0C0E] border-white/[0.06] cursor-default'
                  }`}
                >
                  {prof?.photoUrl ? (
                    <img
                      src={prof.photoUrl}
                      alt={p.displayName}
                      referrerPolicy="no-referrer"
                      className="w-5 h-5 rounded-full object-cover shrink-0"
                    />
                  ) : (
                    <span className="w-5 h-5 rounded-full bg-[#1C212E] text-[10px] font-semibold text-[#E08E45] flex items-center justify-center shrink-0">
                      {(p.displayName || 'L').slice(0, 1).toUpperCase()}
                    </span>
                  )}
                  <span className="font-medium text-[#F3F4F6]">{prof?.displayName || p.displayName}</span>
                  {handle && <span className="font-mono text-[10px] text-[#E08E45]">@{handle}</span>}
                  <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-white/[0.06] text-[#9CA3AF]">
                    {p.role}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Action Toolbar: Create Playlist, Add to Playlist, Send (with limit), Play All, Loop */}
        <div className="rounded-xl bg-[#111318] border border-white/[0.08] p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={resolvedDrilledTracks.length === 0}
                onClick={() =>
                  setSelectedTrackIds(
                    allSelected ? [] : resolvedDrilledTracks.map((r) => r.entry.id)
                  )
                }
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#0B0C0E] border border-white/10 text-[#D1D5DB] hover:text-white disabled:opacity-40"
              >
                {allSelected ? (
                  <CheckSquare className="w-3.5 h-3.5 text-[#E08E45]" />
                ) : (
                  <Square className="w-3.5 h-3.5 text-[#6B7280]" />
                )}
                <span>
                  {selectedTrackIds.length > 0
                    ? `${selectedTrackIds.length} selected`
                    : 'Select All'}
                </span>
              </button>

              {selectedTrackIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedTrackIds([])}
                  className="text-[11px] text-[#9CA3AF] hover:text-white"
                >
                  Clear
                </button>
              )}

              <span className="text-[11px] text-[#6B7280] hidden sm:inline">
                Shift+Click to select a range · Actions apply to{' '}
                {selectedTrackIds.length > 0 ? `${selectedTrackIds.length} selected` : 'all tracks'}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={actionTracks.length === 0}
                onClick={() => onPlayTrack(actionTracks[0], actionTracks)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#181B22] border border-white/10 text-[#F3F4F6] hover:border-[#E08E45] disabled:opacity-40"
              >
                <Play className="w-3.5 h-3.5 fill-current text-[#E08E45]" />
                <span>Play {selectedTrackIds.length > 0 ? 'Selected' : 'Session'}</span>
              </button>

              <button
                type="button"
                disabled={actionTracks.length === 0}
                onClick={() => onLoopSelectionInfinitely(actionTracks)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#181B22] border border-white/10 text-[#D1D5DB] hover:text-white disabled:opacity-40"
                title="Loop selected or all session tracks infinitely"
              >
                <Repeat className="w-3.5 h-3.5 text-emerald-400" />
                <span>Loop</span>
              </button>

              <button
                type="button"
                disabled={actionTracks.length === 0}
                onClick={() => {
                  setPlaylistNameDraft(defaultPlName);
                  setShowPlaylistInput((v) => !v);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#E08E45] text-[#0B0C0E] font-semibold hover:bg-[#EB9F59] disabled:opacity-40"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Create Playlist</span>
              </button>

              {savedPlaylists.length > 0 && (
                <div className="inline-flex items-center gap-1">
                  <select
                    value={targetPlaylistId}
                    onChange={(e) => {
                      const plId = e.target.value;
                      if (!plId) return;
                      onAddTracksToPlaylist(plId, actionTracks);
                      setTargetPlaylistId('');
                    }}
                    disabled={actionTracks.length === 0}
                    aria-label="Add session tracks to existing playlist"
                    className="rounded-lg bg-[#181B22] border border-white/10 px-2.5 py-1.5 text-xs text-[#D1D5DB] hover:border-[#E08E45] disabled:opacity-40 cursor-pointer"
                  >
                    <option value="">+ Add to Playlist…</option>
                    {savedPlaylists.map((pl) => (
                      <option key={pl.id} value={pl.id} className="bg-[#111318]">
                        {pl.name} ({pl.tracks.length})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <button
                type="button"
                disabled={actionTracks.length === 0}
                onClick={() => onSendTracksToFaze(actionTracks)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-400/40 text-emerald-300 font-semibold hover:bg-emerald-500/25 disabled:opacity-40"
                title="Send tracks to a @FAZE user (respects their incoming item limit)"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Send ({actionTracks.length})</span>
              </button>
            </div>
          </div>

          {showPlaylistInput && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleQuickCreatePlaylist(playlistNameDraft.trim() || defaultPlName, actionTracks);
              }}
              className="flex flex-wrap items-center gap-2 pt-2.5 border-t border-white/[0.06] text-xs"
            >
              <ListPlus className="w-4 h-4 text-[#E08E45] shrink-0" />
              <input
                type="text"
                value={playlistNameDraft}
                onChange={(e) => setPlaylistNameDraft(e.target.value)}
                placeholder="Playlist name…"
                className="flex-1 min-w-[200px] rounded-lg bg-[#0B0C0E] border border-white/15 px-3 py-1.5 text-xs text-[#F3F4F6] focus:outline-none focus:border-[#E08E45]"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#E08E45] text-[#0B0C0E] font-semibold hover:bg-[#EB9F59]"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Save ({actionTracks.length} tracks)</span>
              </button>
              <button
                type="button"
                onClick={() => setShowPlaylistInput(false)}
                className="px-2 py-1.5 text-[#9CA3AF] hover:text-white"
              >
                Cancel
              </button>
            </form>
          )}
        </div>

        {/* Session Track List */}
        <div className="rounded-xl bg-[#111318] border border-white/[0.08] overflow-hidden">
          <div className="px-4 py-2.5 border-b border-white/[0.06] bg-[#0F1218] flex items-center justify-between text-xs">
            <span className="font-display font-semibold text-[#F3F4F6]">
              Session Track List ({resolvedDrilledTracks.length})
            </span>
            {loadingDetail && (
              <span className="inline-flex items-center gap-1.5 text-[#E08E45] text-[11px]">
                <Loader2 className="w-3 h-3 animate-spin" />
                <span>Syncing session tracks…</span>
              </span>
            )}
          </div>

          {resolvedDrilledTracks.length === 0 ? (
            <div className="p-10 text-center text-xs text-[#6B7280] space-y-2">
              <Music2 className="w-7 h-7 mx-auto text-[#4B5563]" />
              <p className="text-[#9CA3AF] font-medium">
                {loadingDetail
                  ? 'Loading session track list…'
                  : 'No tracks were queued in this session yet.'}
              </p>
              {activeSession.activeTrackSummary && (
                <p className="text-[#D1D5DB]">Last active track: {activeSession.activeTrackSummary}</p>
              )}
            </div>
          ) : (
            <div className="divide-y divide-white/[0.05]">
              {resolvedDrilledTracks.map(({ entry, track }, idx) => {
                const isSelected = selectedTrackIds.includes(entry.id);
                return (
                  <div
                    key={entry.id}
                    onClick={(e) => {
                      if ((e.target as HTMLElement).closest('button')) return;
                      toggleTrackSelection(entry.id, idx, e.shiftKey);
                    }}
                    className={`px-4 py-2.5 flex items-center justify-between gap-3 text-xs transition-colors cursor-pointer select-none ${
                      isSelected ? 'bg-[#E08E45]/12' : 'hover:bg-white/[0.03]'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleTrackSelection(entry.id, idx, e.shiftKey);
                        }}
                        className="text-[#9CA3AF] hover:text-[#E08E45] shrink-0"
                        aria-label={`Select ${entry.title}`}
                      >
                        {isSelected ? (
                          <CheckSquare className="w-4 h-4 text-[#E08E45]" />
                        ) : (
                          <Square className="w-4 h-4 text-[#4B5563]" />
                        )}
                      </button>

                      <span className="font-mono text-[11px] text-[#6B7280] w-5 text-right shrink-0">
                        {idx + 1}
                      </span>

                      <div className="w-9 h-9 rounded-md bg-[#181B22] border border-white/[0.06] overflow-hidden shrink-0 flex items-center justify-center">
                        {track.artworkUrl ? (
                          <img
                            src={track.artworkUrl}
                            alt={track.title}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <Disc3 className="w-4 h-4 text-[#4B5563]" />
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-medium text-[#F3F4F6] truncate">
                          {entry.title}
                        </div>
                        <div className="text-[11px] text-[#9CA3AF] truncate">
                          {entry.artist}
                          {entry.album ? ` · ${entry.album}` : ''} ·{' '}
                          <span className="text-[#E08E45]">Queued by {entry.requesterName}</span>
                        </div>
                        {entry.attachedMessage && (
                          <div className="text-[11px] text-amber-200/85 truncate mt-0.5">
                            &ldquo;{entry.attachedMessage}&rdquo;
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onPlayTrack(track, resolvedDrilledTracks.map((r) => r.track))}
                        className="p-1.5 rounded bg-[#181B22] text-[#F3F4F6] hover:text-[#E08E45]"
                        title="Play track"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onAuditionTrack(track)}
                        className="p-1.5 rounded bg-[#181B22] text-cyan-300 hover:bg-cyan-400/20"
                        title="Audition snippet"
                      >
                        <Headphones className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onSendTracksToFaze([track])}
                        className="p-1.5 rounded bg-[#181B22] text-emerald-300 hover:bg-emerald-500/20"
                        title="Send track to @FAZE user"
                      >
                        <Send className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  }

  // ─── TOP-LEVEL SESSIONS DIRECTORY (GROUPED BY DATE) ───
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-display font-semibold text-[#F3F4F6]">
            Sessions — Past &amp; Live Jams by Date
          </h1>
          <p className="text-xs text-[#9CA3AF] mt-0.5">
            Every Jam session you hosted or joined with others, grouped by date. Drill into any session for its track list and participants—even if you didn&apos;t start it—then save a playlist or send tracks.
          </p>
        </div>

        <div className="inline-flex items-center rounded-lg bg-[#111318] border border-white/10 p-0.5 text-xs">
          <button
            type="button"
            onClick={() => setFilterMode('mine')}
            className={`px-3 py-1.5 rounded-md font-medium transition-colors ${
              filterMode === 'mine'
                ? 'bg-[#E08E45] text-[#0B0C0E] font-semibold'
                : 'text-[#9CA3AF] hover:text-white'
            }`}
          >
            My Sessions ({mySessionCount})
          </button>
          <button
            type="button"
            onClick={() => setFilterMode('all')}
            className={`px-3 py-1.5 rounded-md font-medium transition-colors ${
              filterMode === 'all'
                ? 'bg-[#E08E45] text-[#0B0C0E] font-semibold'
                : 'text-[#9CA3AF] hover:text-white'
            }`}
          >
            All Public Jams ({unifiedSessions.length})
          </button>
        </div>
      </div>

      {sessionsByDate.length === 0 ? (
        <div className="rounded-xl bg-[#111318] border border-white/[0.08] p-10 text-center space-y-2 text-xs text-[#6B7280]">
          <Calendar className="w-7 h-7 mx-auto text-[#4B5563]" />
          <p className="text-[#D1D5DB] font-medium">No Jam sessions recorded yet</p>
          <p className="max-w-md mx-auto leading-relaxed">
            Queue tracks in Jams &amp; Krates or join any live cloud Jam room. Every session you host or join is saved here by date so you can revisit the tracks and participants anytime.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {sessionsByDate.map(({ dateKey, items }) => (
            <div key={dateKey} className="space-y-3">
              <div className="flex items-center gap-2 text-xs font-display font-semibold text-[#E08E45]">
                <Calendar className="w-3.5 h-3.5" />
                <span>{formatFriendlyDateKey(dateKey)}</span>
                <span className="font-mono text-[10px] text-[#6B7280]">
                  ({items.length} {items.length === 1 ? 'session' : 'sessions'})
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {items.map((session) => {
                  const detail = session.jamId ? detailCache[session.jamId] : undefined;
                  const trackCount = detail
                    ? Math.max(detail.queue.length, session.cachedTracks.length)
                    : session.cachedTracks.length;
                  return (
                    <div
                      key={session.id}
                      onClick={() => setOpenSessionId(session.id)}
                      className="rounded-xl bg-[#111318] border border-white/[0.08] hover:border-[#E08E45]/55 p-4 space-y-3 cursor-pointer transition-colors"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-sm font-display font-semibold text-[#F3F4F6] truncate">
                            {session.title}
                          </div>
                          <div className="text-[11px] text-[#9CA3AF] mt-0.5 truncate">
                            Host: {session.hostName} · {session.genre}
                          </div>
                        </div>
                        <span
                          className={`text-[10px] font-mono px-2 py-0.5 rounded shrink-0 uppercase ${
                            session.isInitiator
                              ? 'bg-[#E08E45]/15 text-[#E08E45]'
                              : session.participated
                                ? 'bg-emerald-500/15 text-emerald-300'
                                : 'bg-white/[0.06] text-[#9CA3AF]'
                          }`}
                        >
                          {session.isInitiator
                            ? 'Host'
                            : session.participated
                              ? 'Joined'
                              : 'Public'}
                        </span>
                      </div>

                      {/* Participants preview */}
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#D1D5DB]">
                        <Users className="w-3.5 h-3.5 text-[#6B7280] shrink-0" />
                        <span className="truncate">
                          {session.participants.slice(0, 4).map((p) => p.displayName).join(', ')}
                          {session.participants.length > 4
                            ? ` +${session.participants.length - 4} more`
                            : ''}
                        </span>
                      </div>

                      <div className="flex items-center justify-between pt-2 border-t border-white/[0.06] text-[11px]">
                        <span className="font-mono text-[#9CA3AF]">
                          {trackCount > 0
                            ? `${trackCount} ${trackCount === 1 ? 'track' : 'tracks'}`
                            : session.activeTrackSummary
                              ? session.activeTrackSummary
                              : 'Open to load tracks'}
                        </span>
                        <span className="text-[#E08E45] font-medium">
                          Drill In →
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
