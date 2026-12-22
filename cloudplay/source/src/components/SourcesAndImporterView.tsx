import { useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  FileUp,
  FolderOpen,
  HelpCircle,
  KeyRound,
  Link2,
  Plug,
  Plus,
  Radio,
  Server,
  Sparkles,
} from 'lucide-react';
import {
  parseAndMatchPlaylist,
  PlaylistImportResult,
  SAMPLE_M3U_CONTENT,
} from '../importer/playlistParser';
import { MusicSourceProvider, Track } from '../sources/types';
import { SoundCloudBandcampLinker } from './SoundCloudBandcampLinker';

interface SourcesAndImporterViewProps {
  providers: MusicSourceProvider[];
  catalog: Track[];
  onConnectProvider: (providerId: string, config?: Record<string, string>) => Promise<boolean>;
  onDisconnectProvider: (providerId: string) => void;
  onAddFiles: (files: FileList) => void;
  onAddYouTubeLinks?: (rawInput: string, mode: 'play-now' | 'queue-next' | 'library-only') => Promise<boolean>;
  onSaveImportedPlaylist: (name: string, tracks: Track[]) => void;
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
  onOpenRepoTab?: () => void;
  onNotify?: (msg: string) => void;
}

const INSTANT_SOURCE_IDS = new Set([
  'local',
  'studio',
  'youtube',
  'audius',
  'radio',
  'internet-archive',
  'podcast',
]);

const PASSWORD_SERVER_IDS = new Set(['jellyfin', 'subsonic']);

export function SourcesAndImporterView({
  providers,
  catalog,
  onConnectProvider,
  onDisconnectProvider,
  onAddFiles,
  onAddYouTubeLinks,
  onSaveImportedPlaylist,
  onSetSourceConnected,
  onSyncSourceTracks,
  onOpenRepoTab,
  onNotify,
}: SourcesAndImporterViewProps) {
  const [expandedConfigId, setExpandedConfigId] = useState<string | null>(null);
  const [formValues, setFormValues] = useState<Record<string, Record<string, string>>>({});
  const [connectingId, setConnectingId] = useState<string | null>(null);
  const [connectError, setConnectError] = useState<string | null>(null);
  const [showAdvancedApis, setShowAdvancedApis] = useState(false);
  const [showItunesTip, setShowItunesTip] = useState(false);
  const [ytQuickInput, setYtQuickInput] = useState('');
  const [ytQuickBusy, setYtQuickBusy] = useState(false);

  // Playlist Importer state
  const [importResult, setImportResult] = useState<PlaylistImportResult | null>(null);
  const [pasteText, setPasteText] = useState('');
  const [pasteName, setPasteName] = useState('Imported Mix.m3u8');
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const audioFilesRef = useRef<HTMLInputElement | null>(null);

  const handleSubmitYtQuick = async (mode: 'play-now' | 'queue-next' | 'library-only') => {
    const raw = ytQuickInput.trim();
    if (!raw || !onAddYouTubeLinks) return;
    setYtQuickBusy(true);
    try {
      const ok = await onAddYouTubeLinks(raw, mode);
      if (ok) setYtQuickInput('');
    } finally {
      setYtQuickBusy(false);
    }
  };

  const handleFieldChange = (providerId: string, key: string, value: string) => {
    setFormValues((prev) => ({
      ...prev,
      [providerId]: { ...(prev[providerId] ?? {}), [key]: value },
    }));
  };

  const handleConnectSubmit = async (provider: MusicSourceProvider) => {
    setConnectingId(provider.descriptor.id);
    setConnectError(null);
    const ok = await onConnectProvider(
      provider.descriptor.id,
      formValues[provider.descriptor.id]
    );
    setConnectingId(null);
    if (ok) {
      setExpandedConfigId(null);
    } else {
      setConnectError(
        `Could not connect to ${provider.descriptor.name}. Double-check the server URL, login details, or token.`
      );
    }
  };

  const handleImportFile = async (file: File) => {
    const content = await file.text();
    const res = parseAndMatchPlaylist(file.name, content, catalog);
    setImportResult(res);
  };

  const handleRunPasteImport = () => {
    if (!pasteText.trim()) return;
    const res = parseAndMatchPlaylist(pasteName || 'Pasted Playlist.m3u8', pasteText, catalog);
    setImportResult(res);
  };

  const handleLoadSample = () => {
    setPasteName('Studio Reference Mix.m3u8');
    setPasteText(SAMPLE_M3U_CONTENT);
    const res = parseAndMatchPlaylist('Studio Reference Mix.m3u8', SAMPLE_M3U_CONTENT, catalog);
    setImportResult(res);
  };

  // Tier 1: Zero setup, no API key or login needed
  const instantProviders = providers.filter((p) => INSTANT_SOURCE_IDS.has(p.descriptor.id));
  // Tier 2: Free self-hosted servers with standard URL + username + password
  const passwordServerProviders = providers.filter((p) => PASSWORD_SERVER_IDS.has(p.descriptor.id));
  // Tier 3: Cloud APIs that require OAuth tokens or developer keys
  const advancedApiProviders = providers.filter(
    (p) => !INSTANT_SOURCE_IDS.has(p.descriptor.id) && !PASSWORD_SERVER_IDS.has(p.descriptor.id)
  );

  const renderProviderCard = (provider: MusicSourceProvider, compact = false) => {
    const { descriptor } = provider;
    const state = provider.authState();
    const isConnected = state === 'connected';
    const isExpanded = expandedConfigId === descriptor.id;
    const count = catalog.filter((t) => t.sourceId === descriptor.id).length;

    return (
      <div
        key={descriptor.id}
        className="rounded-xl bg-[#111318] border border-white/[0.08] p-5 flex flex-col justify-between gap-4"
      >
        <div className="space-y-2">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h3
                className={`${
                  compact ? 'text-sm' : 'text-base'
                } font-display font-semibold text-[#F3F4F6] truncate`}
              >
                {descriptor.name}
              </h3>
              <div className="text-xs text-[#6B7280] mt-0.5">
                {descriptor.protocol}
                <span className="mx-1.5" aria-hidden="true">
                  ·
                </span>
                <span className={isConnected ? 'text-emerald-400' : 'text-[#9CA3AF]'}>
                  {isConnected ? `Connected (${count} tracks)` : 'Not connected'}
                </span>
              </div>
            </div>

            {descriptor.id === 'local' || descriptor.id === 'studio' ? (
              <span className="text-xs font-mono text-emerald-400 shrink-0">Active</span>
            ) : isConnected ? (
              <div className="flex items-center gap-1.5 shrink-0">
                {descriptor.configFields && (
                  <button
                    type="button"
                    onClick={() => setExpandedConfigId(isExpanded ? null : descriptor.id)}
                    className="px-2.5 py-1.5 rounded-md text-xs font-medium bg-[#1C2029] border border-white/10 text-[#F3F4F6] hover:border-[#E08E45]/60 transition-colors whitespace-nowrap"
                  >
                    {descriptor.id === 'youtube' ? 'OAuth / Settings' : 'Configure'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onDisconnectProvider(descriptor.id)}
                  className="px-3 py-1.5 rounded-md text-xs font-medium bg-[#1B1F27] text-[#D1D5DB] hover:text-white transition-colors whitespace-nowrap"
                >
                  Disconnect
                </button>
              </div>
            ) : descriptor.configFields ? (
              <button
                type="button"
                onClick={() => setExpandedConfigId(isExpanded ? null : descriptor.id)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-[#1C2029] border border-white/10 text-[#F3F4F6] hover:border-[#E08E45]/60 transition-colors whitespace-nowrap shrink-0"
              >
                <Plug className="w-3.5 h-3.5 text-[#E08E45]" />
                <span>{PASSWORD_SERVER_IDS.has(descriptor.id) ? 'Sign In' : 'Configure'}</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={connectingId === descriptor.id}
                onClick={() => void handleConnectSubmit(provider)}
                className="px-3 py-1.5 rounded-md text-xs font-semibold bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59] transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                {connectingId === descriptor.id ? 'Loading…' : 'Enable'}
              </button>
            )}
          </div>

          <p className="text-xs text-[#9CA3AF] leading-relaxed">{descriptor.description}</p>

          <div className="text-[11px] text-[#6B7280] pt-0.5">
            {descriptor.capabilities.join(' · ')}
          </div>
        </div>

        {/* Always-accessible inline YouTube individual link & album/playlist paste bar */}
        {descriptor.id === 'youtube' && onAddYouTubeLinks && (
          <div className="pt-3 border-t border-white/[0.07] space-y-2">
            <label className="block text-[11px] font-medium text-[#D1D5DB]">
              Paste individual YouTube link(s) or album/playlist URL
            </label>
            <textarea
              rows={2}
              value={ytQuickInput}
              onChange={(e) => setYtQuickInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void handleSubmitYtQuick('play-now');
                }
              }}
              placeholder="https://www.youtube.com/watch?v=...  or  https://youtu.be/...  or  https://www.youtube.com/playlist?list=OLAK5uy_..."
              className="w-full rounded-lg bg-[#0B0C0E] border border-white/10 px-3 py-2 text-xs text-[#F3F4F6] placeholder-[#4B5563] focus:outline-none focus:border-[#E08E45] resize-none"
            />
            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                disabled={ytQuickBusy || !ytQuickInput.trim()}
                onClick={() => void handleSubmitYtQuick('library-only')}
                className="px-3 py-1.5 rounded-md text-xs font-medium bg-[#181B22] border border-white/10 text-[#D1D5DB] hover:text-white disabled:opacity-40"
              >
                {ytQuickBusy ? 'Resolving…' : 'Add to Library'}
              </button>
              <button
                type="button"
                disabled={ytQuickBusy || !ytQuickInput.trim()}
                onClick={() => void handleSubmitYtQuick('queue-next')}
                className="px-3 py-1.5 rounded-md text-xs font-medium bg-[#1C2029] border border-white/10 text-[#F3F4F6] hover:border-[#E08E45]/60 disabled:opacity-40"
              >
                Queue Next
              </button>
              <button
                type="button"
                disabled={ytQuickBusy || !ytQuickInput.trim()}
                onClick={() => void handleSubmitYtQuick('play-now')}
                className="px-3.5 py-1.5 rounded-md text-xs font-semibold bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59] disabled:opacity-40"
              >
                {ytQuickBusy ? 'Loading…' : 'Play Now'}
              </button>
            </div>
          </div>
        )}

        {isExpanded && descriptor.configFields && (
          <div className="pt-3 border-t border-white/[0.07] space-y-3">
            {descriptor.configFields.map((field) => (
              <label key={field.key} className="block space-y-1">
                <span className="text-xs text-[#9CA3AF]">{field.label}</span>
                <input
                  type={field.secret ? 'password' : 'text'}
                  placeholder={field.placeholder}
                  value={formValues[descriptor.id]?.[field.key] ?? ''}
                  onChange={(e) => handleFieldChange(descriptor.id, field.key, e.target.value)}
                  className="w-full rounded-lg bg-[#0B0C0E] border border-white/10 px-3 py-2 text-xs text-[#F3F4F6] placeholder-[#4B5563] focus:outline-none focus:border-[#E08E45]"
                />
              </label>
            ))}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setExpandedConfigId(null)}
                className="px-3 py-1.5 text-xs text-[#9CA3AF] hover:text-[#F3F4F6]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={connectingId === descriptor.id}
                onClick={() => void handleConnectSubmit(provider)}
                className="px-3.5 py-1.5 rounded-md text-xs font-semibold bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59] disabled:opacity-50"
              >
                {connectingId === descriptor.id ? 'Connecting…' : 'Connect'}
              </button>
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="flex-1 min-h-0 overflow-y-auto px-8 py-7">
      <div className="max-w-6xl mx-auto space-y-10">
        {/* Page Header + Multi-file Add */}
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/[0.07] pb-5">
          <div>
            <h1 className="text-2xl font-display font-semibold tracking-tight text-[#F3F4F6]">
              Music Sources &amp; Playlist Importer
            </h1>
            <p className="text-sm text-[#9CA3AF] mt-1">
              Most sources work immediately with zero accounts or keys. Only optional cloud drives require an OAuth token.
            </p>
          </div>
          <label className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59] transition-colors cursor-pointer whitespace-nowrap">
            <FolderOpen className="w-3.5 h-3.5" />
            <span>Import Local Media</span>
            <input
              ref={audioFilesRef}
              type="file"
              accept="audio/*,video/*,image/*,.mp3,.flac,.wav,.ogg,.opus,.m4a,.aac,.aiff,.alac,.wma,.oga,.mp4,.m4v,.mov,.mkv,.webm,.ogv,.avi,.wmv,.flv,.f4v,.mpg,.mpeg,.m2ts,.mts,.ts,.3gp,.3g2,.vob,.asf,.divx,.rmvb,.jpg,.jpeg,.png,.webp,.gif,.bmp,.svg,.avif,.ico,.tif,.tiff,.heic,.heif"
              multiple
              hidden
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  onAddFiles(e.target.files);
                  e.target.value = '';
                }
              }}
            />
          </label>
        </div>

        {connectError && (
          <div className="rounded-lg bg-red-500/10 border border-red-500/25 px-4 py-2.5 text-xs text-red-300">
            {connectError}
          </div>
        )}

        {/* SoundCloud OAuth 2.0 & Bandcamp (Playlists incl. Private + Purchases Only) */}
        <SoundCloudBandcampLinker
          onImportPlaylist={onSaveImportedPlaylist}
          onAddLocalFiles={onAddFiles}
          onSetSourceConnected={onSetSourceConnected}
          onSyncSourceTracks={onSyncSourceTracks}
          onNotify={onNotify}
        />

        {/* Tier 1: Works Right Now — No Account or API Key */}
        <section className="space-y-4">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#E08E45]" />
            <div>
              <h2 className="text-base font-display font-semibold text-[#F3F4F6]">
                Ready Right Now — No Account or API Key Needed
              </h2>
              <p className="text-xs text-[#9CA3AF]">
                Play your own files (multi-select appends without copying or displacing existing tracks), YouTube links, Internet Archive concerts, Audius, live radio, or RSS podcasts immediately.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {instantProviders.map((provider) => renderProviderCard(provider))}
          </div>
        </section>

        {/* Tier 2: Free Self-Hosted Media Servers — Normal Username & Password */}
        <section className="space-y-4">
          <div className="flex items-center gap-2">
            <Server className="w-4 h-4 text-[#E08E45]" />
            <div>
              <h2 className="text-base font-display font-semibold text-[#F3F4F6]">
                Free Home Media Servers — Normal Username &amp; Password
              </h2>
              <p className="text-xs text-[#9CA3AF]">
                Run free open-source <span className="text-[#D1D5DB]">Jellyfin</span> or{' '}
                <span className="text-[#D1D5DB]">Navidrome</span> on your computer to stream your entire home collection anywhere using a standard username &amp; password (no developer keys).
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {passwordServerProviders.map((provider) => renderProviderCard(provider))}
          </div>
        </section>

        {/* Tier 3: Optional Advanced Cloud APIs (Collapsed by Default) */}
        <section className="rounded-xl bg-[#0F1116] border border-white/[0.07] overflow-hidden">
          <button
            type="button"
            onClick={() => setShowAdvancedApis((v) => !v)}
            className="w-full px-5 py-4 flex items-center justify-between gap-4 text-left hover:bg-white/[0.02] transition-colors"
          >
            <div className="flex items-center gap-3 min-w-0">
              {showAdvancedApis ? (
                <ChevronDown className="w-4 h-4 text-[#9CA3AF] shrink-0" />
              ) : (
                <ChevronRight className="w-4 h-4 text-[#9CA3AF] shrink-0" />
              )}
              <KeyRound className="w-4 h-4 text-[#6B7280] shrink-0" />
              <div className="min-w-0">
                <div className="text-sm font-display font-semibold text-[#D1D5DB]">
                  Advanced Cloud APIs ({advancedApiProviders.length} optional connectors)
                </div>
                <div className="text-xs text-[#6B7280] mt-0.5">
                  Google Drive, SoundCloud, Plex, Dropbox, Bandcamp, OneDrive &amp; WebDAV — requires an OAuth token or API key
                </div>
              </div>
            </div>
            <span className="text-xs text-[#9CA3AF] shrink-0 whitespace-nowrap">
              {showAdvancedApis ? 'Hide' : 'Show'}
            </span>
          </button>

          {showAdvancedApis && (
            <div className="px-5 pb-5 pt-2 border-t border-white/[0.06] space-y-4">
              <div className="rounded-lg bg-[#14171F] border border-white/[0.07] px-4 py-3 text-xs text-[#9CA3AF] leading-relaxed flex flex-wrap items-center justify-between gap-3">
                <p className="max-w-3xl">
                  <strong className="text-[#D1D5DB]">Why do these ask for a token instead of my password?</strong>{' '}
                  Companies like Google, Dropbox, and SoundCloud block third-party apps from accepting your email &amp; password directly for security reasons. Instead, they require an OAuth access token or developer key. You can ignore this section completely unless you specifically want to link a cloud drive.
                </p>
                {onOpenRepoTab && (
                  <button
                    type="button"
                    onClick={onOpenRepoTab}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-[#1C2029] border border-white/10 text-[#D1D5DB] hover:text-white transition-colors whitespace-nowrap shrink-0"
                  >
                    <Radio className="w-3.5 h-3.5 text-[#E08E45]" />
                    <span>Inspect Rust Proxy</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {advancedApiProviders.map((provider) => renderProviderCard(provider, true))}
              </div>
            </div>
          )}
        </section>

        {/* Section 4: Playlist Importer & Cross-Source Track Matcher */}
        <section className="space-y-4">
          <div className="border-b border-white/[0.07] pb-4 flex flex-wrap items-end justify-between gap-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="text-lg font-display font-semibold text-[#F3F4F6]">
                  Playlist Importer &amp; Track Matcher
                </h2>

                {/* Grey iTunes Playlist Location Tooltip */}
                <div
                  className="relative inline-flex items-center"
                  onMouseEnter={() => setShowItunesTip(true)}
                  onMouseLeave={() => setShowItunesTip(false)}
                >
                  <button
                    type="button"
                    onClick={() => setShowItunesTip((v) => !v)}
                    className="inline-flex items-center gap-1 text-xs text-[#9CA3AF] hover:text-[#D1D5DB] transition-colors"
                    aria-label="Where are iTunes playlists kept?"
                  >
                    <HelpCircle className="w-3.5 h-3.5 text-[#6B7280]" />
                    <span>Where are iTunes playlists kept?</span>
                  </button>
                  {showItunesTip && (
                    <div className="absolute left-0 top-full mt-2 z-30 w-96 max-w-[90vw] rounded-lg bg-[#232730] border border-white/15 px-3.5 py-3 text-xs text-[#D1D5DB] shadow-2xl space-y-2 leading-relaxed">
                      <div className="font-semibold text-[#F3F4F6]">
                        Where to find your iTunes / Apple Music playlists
                      </div>
                      <p className="text-[#9CA3AF]">
                        <strong className="text-[#D1D5DB]">Windows:</strong>{' '}
                        <code className="font-mono text-[11px] text-[#E5E7EB]">
                          C:\Users\&lt;YourName&gt;\Music\iTunes\iTunes Music Library.xml
                        </code>
                      </p>
                      <p className="text-[#9CA3AF]">
                        <strong className="text-[#D1D5DB]">macOS:</strong>{' '}
                        <code className="font-mono text-[11px] text-[#E5E7EB]">
                          ~/Music/iTunes/iTunes Music Library.xml
                        </code>
                      </p>
                      <p className="text-[#9CA3AF]">
                        If the XML file is missing, open iTunes / Apple Music and choose{' '}
                        <span className="text-[#E5E7EB]">
                          File → Library → Export Library… (XML)
                        </span>{' '}
                        or{' '}
                        <span className="text-[#E5E7EB]">Export Playlist… (.m3u8)</span>, then import it here.
                      </p>
                    </div>
                  )}
                </div>
              </div>
              <p className="text-xs text-[#9CA3AF]">
                Imports M3U/M3U8, iTunes XML, Windows Media WPL, RealPlayer RAM/RMP, Podcast OPML, and SoundCloud JSON — automatically matching tracks across your library.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleLoadSample}
                className="px-3 py-2 rounded-lg text-xs font-medium bg-[#171A21] border border-white/10 text-[#D1D5DB] hover:text-white transition-colors whitespace-nowrap"
              >
                Load Sample M3U8
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59] transition-colors whitespace-nowrap"
              >
                <FileUp className="w-3.5 h-3.5" />
                <span>Import Playlist File</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".m3u,.m3u8,.xml,.wpl,.ram,.rmp,.opml,.json"
                hidden
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    void handleImportFile(file);
                    e.target.value = '';
                  }
                }}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-xl bg-[#111318] border border-white/[0.08] p-5 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-medium text-[#D1D5DB]">
                  Paste M3U / XML / WPL / JSON / YouTube Links
                </span>
                <input
                  type="text"
                  value={pasteName}
                  onChange={(e) => setPasteName(e.target.value)}
                  className="w-48 rounded-md bg-[#0B0C0E] border border-white/10 px-2.5 py-1 text-xs text-[#F3F4F6] focus:outline-none focus:border-[#E08E45]"
                  aria-label="Playlist filename"
                />
              </div>
              <textarea
                rows={7}
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                placeholder="Paste M3U/XML/JSON or one YouTube link per line:&#10;https://www.youtube.com/watch?v=...&#10;https://youtu.be/..."
                className="w-full rounded-lg bg-[#0B0C0E] border border-white/10 p-3 font-mono text-xs text-[#D1D5DB] placeholder-[#4B5563] focus:outline-none focus:border-[#E08E45] resize-none"
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleRunPasteImport}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-semibold bg-[#1E222B] border border-white/10 text-[#F3F4F6] hover:border-[#E08E45]"
                >
                  <Link2 className="w-3.5 h-3.5 text-[#E08E45]" />
                  <span>Parse &amp; Match Against Library</span>
                </button>
              </div>
            </div>

            <div className="rounded-xl bg-[#111318] border border-white/[0.08] p-5 flex flex-col justify-between gap-4">
              {!importResult ? (
                <div className="h-full flex flex-col items-center justify-center text-center py-8 text-xs text-[#6B7280] space-y-2">
                  <p>Upload a playlist file or click &ldquo;Load Sample M3U8&rdquo; to preview cross-source track matching.</p>
                  <p className="font-mono text-[11px] text-[#4B5563]">
                    Preserves live / remix / acoustic tags · Folds NFD accents
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="flex items-center justify-between border-b border-white/[0.06] pb-3">
                    <div>
                      <div className="text-sm font-display font-semibold text-[#F3F4F6]">
                        {importResult.playlistName}
                      </div>
                      <div className="text-xs text-[#9CA3AF] font-mono tabular-nums mt-0.5">
                        {importResult.format.toUpperCase()} · {importResult.matchedCount} /{' '}
                        {importResult.entries.length} matched
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={importResult.matchedCount === 0}
                      onClick={() => {
                        const tracks = importResult.matchedRows
                          .map((r) => r.matchedTrack)
                          .filter((t): t is Track => t !== null);
                        onSaveImportedPlaylist(importResult.playlistName, tracks);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59] disabled:opacity-40 whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Save Playlist</span>
                    </button>
                  </div>

                  <div className="max-h-48 overflow-y-auto divide-y divide-white/[0.05] text-xs">
                    {importResult.matchedRows.map((row, idx) => (
                      <div key={idx} className="py-2 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-[#F3F4F6] truncate">{row.entry.rawTitle}</div>
                          <div className="text-[11px] text-[#6B7280] truncate font-mono">
                            {row.entry.rawArtist || 'Unknown'} · key: {row.entry.matchKey}
                          </div>
                        </div>
                        {row.matchedTrack ? (
                          <span className="inline-flex items-center gap-1 text-emerald-400 shrink-0 whitespace-nowrap">
                            <Check className="w-3.5 h-3.5" />
                            <span>{row.matchedTrack.sourceName}</span>
                          </span>
                        ) : (
                          <span className="text-[#6B7280] shrink-0 whitespace-nowrap">
                            Unmatched
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
