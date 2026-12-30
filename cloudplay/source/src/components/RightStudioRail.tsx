import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ExternalLink,
  FilePlus,
  Film,
  FolderPlus,
  History,
  Maximize2,
  Pause,
  Play,
  Search,
  Send,
  Shuffle,
  SkipForward,
  Square,
  Tv2,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { WebAudioEngine } from '../audio/engine';
import { AudioStateSnapshot } from '../audio/types';
import { YouTubeDeckController, YouTubeDeckSnapshot } from '../audio/youtubeDeck';
import {
  isProfileOnline,
  normalizeFazeHandle,
  PublicProfileDoc,
} from '../social/types';
import { getSourceVisualMeta } from '../sources/sourceBadges';
import { MusicSourceProvider, Track } from '../sources/types';
import { translateUi, type UiLanguageCode } from '../i18n/translations';
import { LanguageTranslateControl } from './LanguageTranslateControl';

interface RightStudioRailProps {
  // Section 1: Connected Sources
  providers: MusicSourceProvider[];
  getSourceTrackCount: (sourceId: string) => number;
  isSourceEnabled: (sourceId: string) => boolean;
  onToggleSourceEnabled: (sourceId: string) => void;
  sourceFilterId: string | null;
  onSelectSourceFilter: (sourceId: string | null) => void;
  onOpenSourcesManager: () => void;
  onImportFiles: () => void;
  onImportFolder: () => void;
  showYtDrawer: boolean;
  onToggleYtDrawer: () => void;
  ytLinkInput: string;
  onYtLinkInputChange: (val: string) => void;
  ytAdding: boolean;
  onPasteYtClipboard: () => void;
  onAddYouTubeLinks: (mode: 'play-now' | 'queue-next' | 'library-only') => void;
  onOpenYouTubeHistoryImport: () => void;

  // Section 2: "Your Ad Here" / Replaced-Video Inline Player
  engine: WebAudioEngine;
  audioSnap: AudioStateSnapshot;
  ytController: YouTubeDeckController;
  ytSnap: YouTubeDeckSnapshot;
  bgDirectVideoTrack: Track | null;
  bgYtVideoTrack: Track | null;
  bgVideoExpanded: boolean;
  onExpandBgVideo: () => void;
  videoDetached?: boolean;
  onDetachVideo?: () => void;
  ytInlineSlotRef: React.RefObject<HTMLDivElement | null>;
  videoEndAction: 'stop' | 'next' | 'random';
  onSetVideoEndAction: (action: 'stop' | 'next' | 'random') => void;
  onToggleVideoShuffle: () => void;
  onStopDirectBgVideo: () => void;
  onStopYtBgVideo: () => void;
  onSendTrackToFaze: (track: Track) => void;
  adPlaying: boolean;

  // Section 3: Online Users List & Controls (stretches to bottom of UI)
  publicProfiles: PublicProfileDoc[];
  myUid: string | null;
  isUserOnline: boolean;
  onSignInRequest: () => void;
  onOpenProxyRoom: (profile?: PublicProfileDoc) => void;
  // Front-page Language Selector & Message Translation Radio Toggle
  uiLanguage: UiLanguageCode;
  translateMessagesEnabled: boolean;
  onLanguageChange: (lang: UiLanguageCode) => void;
  onTranslateMessagesChange: (enabled: boolean) => void;
}

export const RightStudioRail: React.FC<RightStudioRailProps> = ({
  providers,
  getSourceTrackCount,
  isSourceEnabled,
  onToggleSourceEnabled,
  sourceFilterId,
  onSelectSourceFilter,
  onOpenSourcesManager,
  onImportFiles,
  onImportFolder,
  showYtDrawer,
  onToggleYtDrawer,
  ytLinkInput,
  onYtLinkInputChange,
  ytAdding,
  onPasteYtClipboard,
  onAddYouTubeLinks,
  onOpenYouTubeHistoryImport,
  engine,
  audioSnap,
  ytController,
  ytSnap,
  bgDirectVideoTrack,
  bgYtVideoTrack,
  bgVideoExpanded,
  onExpandBgVideo,
  videoDetached = false,
  onDetachVideo,
  ytInlineSlotRef,
  videoEndAction,
  onSetVideoEndAction,
  onToggleVideoShuffle,
  onStopDirectBgVideo,
  onStopYtBgVideo,
  onSendTrackToFaze,
  adPlaying,
  publicProfiles,
  myUid,
  isUserOnline,
  onSignInRequest,
  onOpenProxyRoom,
  uiLanguage,
  translateMessagesEnabled,
  onLanguageChange,
  onTranslateMessagesChange,
}) => {
  const directVideoHostRef = useRef<HTMLDivElement | null>(null);
  const [userFilter, setUserFilter] = useState<'all' | 'here' | 'bots'>('all');
  const [userSearch, setUserSearch] = useState('');

  const showDirectBgInline = audioSnap.bgVideoActive && !bgVideoExpanded && !videoDetached;
  const showYtBgInline =
    !showDirectBgInline &&
    ytSnap.active &&
    ytSnap.backgroundVisualOnly &&
    !bgVideoExpanded &&
    !videoDetached;
  const showingReplacedVideo = showDirectBgInline || showYtBgInline;

  // Mount WebAudioEngine's background HTMLVideoElement seamlessly when direct video was replaced by music
  useEffect(() => {
    const host = directVideoHostRef.current;
    if (!host) return;
    if (!showDirectBgInline) {
      while (host.firstChild) host.removeChild(host.firstChild);
      return;
    }
    const videoEl = engine.getBackgroundVideoElement();
    videoEl.className = 'w-full h-full object-contain bg-black block';
    videoEl.controls = false;
    if (videoEl.parentElement !== host) {
      while (host.firstChild) host.removeChild(host.firstChild);
      host.appendChild(videoEl);
    }
    return () => {
      if (videoEl.parentElement === host) {
        host.removeChild(videoEl);
      }
    };
  }, [engine, showDirectBgInline, bgDirectVideoTrack?.id]);

  const connectedProviders = providers.filter((p) => p.authState() === 'connected');

  const onlineRoster = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return publicProfiles
      .filter((p) => isProfileOnline(p))
      .filter((p) => {
        if (userFilter === 'bots') return p.status === 'bot';
        if (userFilter === 'here') return p.status !== 'bot';
        return true;
      })
      .filter((p) => {
        if (!q) return true;
        const hay = `${p.displayName} ${p.fazeHandle || ''} ${p.nowPlayingTitle || ''}`.toLowerCase();
        return hay.includes(q);
      })
      .sort((a, b) => {
        if (a.uid === myUid) return -1;
        if (b.uid === myUid) return 1;
        return (b.lastSeenMs ?? 0) - (a.lastSeenMs ?? 0);
      });
  }, [publicProfiles, myUid, userFilter, userSearch]);

  const totalOnlineCount = useMemo(
    () => publicProfiles.filter((p) => isProfileOnline(p)).length,
    [publicProfiles]
  );

  const activeBgTrack = showDirectBgInline ? bgDirectVideoTrack : bgYtVideoTrack;
  const bgPlaying = showDirectBgInline ? audioSnap.bgVideoPlaying : ytSnap.playing;
  const bgMuted = showDirectBgInline ? audioSnap.bgVideoMuted : ytSnap.videoMuted;

  return (
    <aside
      aria-label="Sources, Media Slot, and Online Users"
      className="hidden xl:flex xl:w-64 2xl:w-80 shrink-0 h-full border-l border-white/[0.08] fazer-rail flex-col overflow-hidden"
    >
      {/* SECTION 1 (TOP): Connected Sources */}
      <section className="px-3.5 py-3 border-b border-white/[0.08] space-y-2.5 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xs font-display font-semibold text-[#D1D5DB] flex items-center gap-1.5">
            <span>{translateUi(uiLanguage, 'rail.connectedSources')}</span>
            <span className="font-mono text-[10px] tabular-nums text-[#6B7280]">
              ({connectedProviders.length})
            </span>
          </h2>
          <button
            type="button"
            onClick={onOpenSourcesManager}
            className="text-[11px] font-medium text-[#E08E45] hover:text-[#EB9F59] transition-colors"
          >
            {translateUi(uiLanguage, 'rail.manage')}
          </button>
        </div>

        <ul className="space-y-0.5 max-h-52 overflow-y-auto pr-0.5">
          {connectedProviders.map((p) => {
            const id = p.descriptor.id;
            const count = getSourceTrackCount(id);
            const enabled = isSourceEnabled(id);
            const isFiltered = sourceFilterId === id;
            const visual = getSourceVisualMeta(id, p.descriptor.name, p.descriptor.category);
            const accountLabel = p.getConnectionLabel?.();
            const originSubtitle = accountLabel
              ? `${visual.originTag} · ${accountLabel}`
              : visual.originTag;

            return (
              <li
                key={id}
                className={`flex items-center justify-between gap-2 px-2 py-1.5 rounded-md text-xs transition-colors ${
                  isFiltered
                    ? 'bg-[#1C2029] text-[#F3F4F6] ring-1 ring-[#E08E45]/35'
                    : 'text-[#D1D5DB] hover:bg-white/[0.04]'
                }`}
                title={`${p.descriptor.name} — ${originSubtitle} (${count} tracks)`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <input
                    type="checkbox"
                    checked={enabled}
                    onChange={() => onToggleSourceEnabled(id)}
                    aria-label={`Include ${p.descriptor.name} in playback sources`}
                    className="accent-[#E08E45] rounded cursor-pointer shrink-0"
                  />
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: visual.dotColor }}
                    aria-hidden="true"
                  />
                  <button
                    type="button"
                    onClick={() => onSelectSourceFilter(isFiltered ? null : id)}
                    className="min-w-0 text-left hover:text-white flex flex-col"
                  >
                    <span className="truncate leading-tight">{p.descriptor.name}</span>
                    <span className="text-[10px] text-[#6B7280] truncate leading-tight">
                      {originSubtitle}
                    </span>
                  </button>
                </div>
                <span className="font-mono text-[11px] tabular-nums text-[#6B7280] shrink-0">
                  {count}
                </span>
              </li>
            );
          })}
        </ul>

        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={onImportFiles}
            className="inline-flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-md text-[11px] font-medium bg-[#181B22] border border-white/[0.08] text-[#D1D5DB] hover:text-white hover:border-white/20 transition-colors whitespace-nowrap"
          >
            <FilePlus className="w-3.5 h-3.5 text-[#E08E45]" />
            <span>{translateUi(uiLanguage, 'header.importMedia')}</span>
          </button>
          <button
            type="button"
            onClick={onImportFolder}
            className="inline-flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-md text-[11px] font-medium bg-[#181B22] border border-white/[0.08] text-[#D1D5DB] hover:text-white hover:border-white/20 transition-colors whitespace-nowrap"
          >
            <FolderPlus className="w-3.5 h-3.5 text-[#E08E45]" />
            <span>{translateUi(uiLanguage, 'rail.folder')}</span>
          </button>
        </div>

        <button
          type="button"
          onClick={onToggleYtDrawer}
          className={`w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md text-[11px] font-medium border transition-colors whitespace-nowrap ${
            showYtDrawer
              ? 'bg-[#E08E45]/15 border-[#E08E45]/50 text-[#F3F4F6]'
              : 'bg-[#181B22] border-white/[0.08] text-[#D1D5DB] hover:text-white hover:border-white/20'
          }`}
        >
          <Tv2 className="w-3.5 h-3.5 text-[#E08E45]" />
          <span>+ YouTube Video / Playlist</span>
        </button>

        {showYtDrawer && (
          <div className="rounded-lg bg-[#0B0C0E] border border-white/10 p-2.5 space-y-2">
            <textarea
              rows={2}
              value={ytLinkInput}
              onChange={(e) => onYtLinkInputChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  onAddYouTubeLinks('play-now');
                }
              }}
              placeholder="Paste YouTube link(s) or playlist URL…"
              className="w-full rounded bg-[#14171E] border border-white/10 px-2 py-1 text-xs text-[#F3F4F6] placeholder-[#4B5563] focus:outline-none focus:border-[#E08E45] resize-none"
            />
            <div className="grid grid-cols-4 gap-1">
              <button
                type="button"
                disabled={ytAdding}
                onClick={onPasteYtClipboard}
                className="py-1 rounded text-[11px] font-medium bg-[#14171E] border border-white/10 text-[#D1D5DB] hover:text-white disabled:opacity-40"
              >
                Paste
              </button>
              <button
                type="button"
                disabled={ytAdding || !ytLinkInput.trim()}
                onClick={() => onAddYouTubeLinks('library-only')}
                className="py-1 rounded text-[11px] font-medium bg-[#14171E] border border-white/10 text-[#E5E7EB] hover:text-white hover:border-[#E08E45]/50 disabled:opacity-40"
              >
                {ytAdding ? '…' : 'Import'}
              </button>
              <button
                type="button"
                disabled={ytAdding || !ytLinkInput.trim()}
                onClick={() => onAddYouTubeLinks('queue-next')}
                className="py-1 rounded text-[11px] font-semibold bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59] disabled:opacity-40"
              >
                {ytAdding ? '…' : 'Queue'}
              </button>
              <button
                type="button"
                disabled={ytAdding || !ytLinkInput.trim()}
                onClick={() => onAddYouTubeLinks('play-now')}
                className="py-1 rounded text-[11px] font-medium bg-[#1B1F27] text-[#F3F4F6] hover:bg-[#252A35] disabled:opacity-40"
              >
                {ytAdding ? '…' : 'Play'}
              </button>
            </div>
            <button
              type="button"
              onClick={onOpenYouTubeHistoryImport}
              className="w-full inline-flex items-center justify-center gap-1.5 py-1 rounded text-[11px] text-[#9CA3AF] hover:text-[#F3F4F6] bg-[#14171E] border border-white/[0.06] hover:border-white/15 transition-colors"
            >
              <History className="w-3 h-3 text-[#E08E45]" />
              <span>Import YouTube History</span>
            </button>
          </div>
        )}
      </section>

      {/* SECTION 2 (MIDDLE): "Your Ad Here" — Dynamically becomes Replaced-Video Player with ALL controls */}
      <section
        aria-label={showingReplacedVideo ? 'Active video alongside music' : 'Ad placement'}
        className="px-3.5 py-3 border-b border-white/[0.08] shrink-0"
      >
        {showingReplacedVideo ? (
          <div className="rounded-xl bg-[#0F1219] border border-[#E08E45]/45 overflow-hidden shadow-lg">
            {/* Video Header Bar */}
            <div className="px-2.5 py-1.5 bg-[#151923] border-b border-white/[0.08] flex items-center justify-between gap-1.5">
              <div className="flex items-center gap-1.5 min-w-0">
                {showYtBgInline ? (
                  <Tv2 className="w-3.5 h-3.5 text-[#E08E45] shrink-0" />
                ) : (
                  <Film className="w-3.5 h-3.5 text-[#E08E45] shrink-0" />
                )}
                <span className="text-[11px] font-semibold text-[#F3F4F6] truncate">
                  {activeBgTrack?.title || (showYtBgInline ? ytSnap.currentVideoTitle || 'YouTube Video' : 'Video Deck')}
                </span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {activeBgTrack && (
                  <button
                    type="button"
                    onClick={() => onSendTrackToFaze(activeBgTrack)}
                    className="p-1 rounded text-[#9CA3AF] hover:text-[#E08E45] hover:bg-white/10 transition-colors"
                    title="Send video to FAZE user"
                  >
                    <Send className="w-3 h-3" />
                  </button>
                )}
                {onDetachVideo && (
                  <button
                    type="button"
                    onClick={onDetachVideo}
                    className="px-1.5 py-0.5 rounded text-[10px] font-medium text-[#E08E45] hover:text-white bg-[#E08E45]/12 hover:bg-white/10 border border-[#E08E45]/35 inline-flex items-center gap-1 transition-colors"
                    title="Detach video into a movable, corner-mountable window across all modes (including Chameleon)"
                  >
                    <ExternalLink className="w-3 h-3" />
                    <span>Detach</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onExpandBgVideo}
                  className="p-1 rounded text-[#9CA3AF] hover:text-white hover:bg-white/10 transition-colors"
                  title="Expand video player"
                >
                  <Maximize2 className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={showDirectBgInline ? onStopDirectBgVideo : onStopYtBgVideo}
                  className="p-1 rounded text-[#9CA3AF] hover:text-red-400 hover:bg-white/10 transition-colors"
                  title="Close video"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            </div>

            {/* Live Video Viewport */}
            <div className="w-full aspect-video bg-black relative overflow-hidden">
              {showDirectBgInline ? (
                <div ref={directVideoHostRef} className="w-full h-full" />
              ) : (
                <div ref={ytInlineSlotRef} className="w-full h-full" />
              )}
            </div>

            {/* Complete Video Control Bar (same controls as full video player) */}
            <div className="px-2.5 py-2 bg-[#11141C] border-t border-white/[0.07] space-y-1.5">
              <div className="flex items-center justify-between gap-1 text-[10px] text-[#9CA3AF]">
                <span className="truncate">
                  {bgMuted
                    ? 'Sound dodged · Music playing'
                    : audioSnap.musicDucked
                      ? 'Video sound on · Music ducked'
                      : 'Playing alongside music'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-1">
                <button
                  type="button"
                  onClick={() => {
                    if (showDirectBgInline) {
                      engine.toggleVideoMute();
                    } else {
                      ytController.toggleVideoMute();
                    }
                  }}
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium border transition-colors ${
                    bgMuted
                      ? 'bg-[#181B22] border-white/10 text-[#D1D5DB] hover:text-white'
                      : 'bg-[#E08E45]/18 border-[#E08E45]/60 text-[#E08E45]'
                  }`}
                  title={
                    bgMuted
                      ? 'Unmute video sound (ducks music automatically)'
                      : 'Mute video sound and restore full music volume'
                  }
                >
                  {bgMuted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
                  <span>{bgMuted ? 'Dodged' : 'Sound On'}</span>
                </button>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onSetVideoEndAction(videoEndAction === 'stop' ? 'next' : 'stop')}
                    className={`p-1.5 rounded border transition-colors ${
                      videoEndAction === 'stop'
                        ? 'bg-[#E08E45]/18 border-[#E08E45]/60 text-[#E08E45]'
                        : 'bg-[#181B22] border-white/10 text-[#9CA3AF] hover:text-white'
                    }`}
                    title={
                      videoEndAction === 'stop'
                        ? 'Video ends: Stop (click for Next video)'
                        : 'Video ends: Next video (click to Stop after video)'
                    }
                    aria-label={videoEndAction === 'stop' ? 'Stop when video ends' : 'Play next video when video ends'}
                  >
                    {videoEndAction === 'stop' ? (
                      <Square className="w-3 h-3 fill-current" />
                    ) : (
                      <SkipForward className="w-3 h-3" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={onToggleVideoShuffle}
                    className={`p-1.5 rounded border transition-colors ${
                      videoEndAction === 'random'
                        ? 'bg-[#E08E45] border-[#E08E45] text-[#0B0C0E]'
                        : 'bg-[#181B22] border-white/10 text-[#9CA3AF] hover:text-white'
                    }`}
                    title={
                      videoEndAction === 'random'
                        ? 'Video Shuffle ON (random next video)'
                        : 'Video Shuffle OFF (click for random videos)'
                    }
                    aria-label="Toggle video shuffle"
                    aria-pressed={videoEndAction === 'random'}
                  >
                    <Shuffle className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (showDirectBgInline) {
                        engine.toggleBackgroundVideoPlayPause();
                      } else {
                        ytController.togglePlayPause();
                      }
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#181B22] border border-white/10 text-[11px] font-medium text-[#F3F4F6] hover:border-[#E08E45]/50 transition-colors"
                    title={bgPlaying ? 'Pause video' : 'Resume video'}
                  >
                    {bgPlaying ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                  </button>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div
            className={`rounded-xl border px-3.5 py-5 flex flex-col items-center justify-center text-center gap-1.5 min-h-[126px] ${
              adPlaying
                ? 'border-[#E08E45]/50 bg-[#1B140C]'
                : 'border-dashed border-white/[0.15] bg-[#10131A]/75'
            }`}
          >
            <span
              className={`text-xs font-display font-semibold tracking-wide ${
                adPlaying ? 'text-[#F5CFA0]' : 'text-[#9CA3AF]'
              }`}
            >
              {adPlaying
                ? translateUi(uiLanguage, 'rail.adPlaying')
                : translateUi(uiLanguage, 'rail.yourAdHere')}
            </span>
            <p className="text-[11px] text-[#6B7280] leading-relaxed max-w-[215px]">
              {adPlaying
                ? 'Sponsored spot active.'
                : 'When a video stays active after switching to music, it docks live right here with all controls.'}
            </p>
          </div>
        )}
      </section>

      {/* SECTION 3 (BOTTOM): Online Users List & Controls — Stretches all the way to bottom of UI */}
      <section
        aria-label="Online users list and controls"
        className="flex-1 min-h-0 flex flex-col overflow-hidden"
      >
        {/* Header, Language Switcher + Translate Messages Radio, & Filter Controls */}
        <div className="px-3.5 pt-3 pb-2 space-y-2 border-b border-white/[0.06] shrink-0">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <Users className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <h2 className="text-xs font-display font-semibold text-[#F3F4F6] truncate">
                {translateUi(uiLanguage, 'rail.onlineUsers')}
              </h2>
              <span className="font-mono text-[11px] tabular-nums text-emerald-400 shrink-0">
                {totalOnlineCount}
              </span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {!isUserOnline ? (
                <button
                  type="button"
                  onClick={onSignInRequest}
                  className="px-2 py-0.5 rounded text-[11px] font-semibold bg-[#E08E45]/18 border border-[#E08E45]/50 text-[#E08E45] hover:bg-[#E08E45] hover:text-[#0B0C0E] transition-colors"
                >
                  {translateUi(uiLanguage, 'header.signIn')}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onOpenProxyRoom(undefined)}
                  className="text-[11px] text-[#E08E45] hover:text-[#EB9F59] font-medium transition-colors"
                >
                  {translateUi(uiLanguage, 'rail.proxyRoom')}
                </button>
              )}
            </div>
          </div>

          {/* Front-page Language Selector & Translate Other Users' Messages Radio Button */}
          <LanguageTranslateControl
            language={uiLanguage}
            translateEnabled={translateMessagesEnabled}
            onLanguageChange={onLanguageChange}
            onTranslateEnabledChange={onTranslateMessagesChange}
          />

          <div className="flex items-center gap-1.5">
            <div className="flex-1 relative">
              <Search className="w-3 h-3 text-[#6B7280] absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder={translateUi(uiLanguage, 'rail.filterOnlineUsers')}
                className="w-full rounded-md bg-[#0B0C0E] border border-white/10 pl-6 pr-2 py-1 text-[11px] text-[#F3F4F6] placeholder-[#4B5563] focus:outline-none focus:border-[#E08E45]"
              />
            </div>
            <div className="flex items-center rounded-md bg-[#0B0C0E] border border-white/10 p-0.5 text-[10px]">
              {(
                [
                  ['all', 'rail.filterAll'],
                  ['here', 'rail.filterHere'],
                  ['bots', 'rail.filterBots'],
                ] as const
              ).map(([f, labelKey]) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setUserFilter(f)}
                  className={`px-1.5 py-0.5 rounded transition-colors ${
                    userFilter === f
                      ? 'bg-[#E08E45] text-[#0B0C0E] font-semibold'
                      : 'text-[#9CA3AF] hover:text-white'
                  }`}
                >
                  {translateUi(uiLanguage, labelKey)}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Scrollable Online Roster extending to the bottom edge */}
        <div className="flex-1 min-h-0 overflow-y-auto p-2 space-y-1">
          {onlineRoster.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center px-4 py-6 gap-2">
              <Users className="w-5 h-5 text-[#4B5563]" />
              <p className="text-[11px] text-[#6B7280] leading-relaxed">
                {!isUserOnline
                  ? translateUi(uiLanguage, 'rail.signInToAppear')
                  : userSearch.trim()
                    ? translateUi(uiLanguage, 'rail.noMatchingUsers')
                    : translateUi(uiLanguage, 'rail.noOtherListeners')}
              </p>
              {!isUserOnline && (
                <button
                  type="button"
                  onClick={onSignInRequest}
                  className="px-3 py-1 rounded-md text-xs font-semibold bg-[#181C26] border border-[#E08E45]/45 text-[#E08E45] hover:bg-[#E08E45] hover:text-[#0B0C0E] transition-colors"
                >
                  {translateUi(uiLanguage, 'rail.signInGoOnline')}
                </button>
              )}
            </div>
          ) : (
            onlineRoster.map((person) => {
              const dot =
                person.status === 'busy'
                  ? 'bg-amber-400'
                  : person.status === 'bot'
                    ? 'bg-cyan-400'
                    : 'bg-emerald-400';
              const statusLabel =
                person.status === 'busy'
                  ? 'Busy'
                  : person.status === 'bot'
                    ? 'AI Bot'
                    : 'Here';
              const handle = normalizeFazeHandle(person.fazeHandle || person.displayName);
              return (
                <button
                  key={person.uid}
                  type="button"
                  onClick={() => onOpenProxyRoom(person)}
                  className="w-full flex items-start gap-2.5 px-2.5 py-2 rounded-lg bg-[#11141C] border border-white/[0.06] hover:border-[#E08E45]/50 hover:bg-[#161A24] text-left transition-colors"
                  title={`Open ${person.displayName}'s Proxy Room`}
                >
                  <div className="relative shrink-0 mt-0.5">
                    {person.photoUrl ? (
                      <img
                        src={person.photoUrl}
                        alt={person.displayName}
                        referrerPolicy="no-referrer"
                        className="w-7 h-7 rounded-full object-cover"
                      />
                    ) : (
                      <span
                        className="w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-bold text-[#0B0C0E]"
                        style={{ backgroundColor: person.avatarColor || '#E08E45' }}
                      >
                        {person.displayName.slice(0, 1).toUpperCase()}
                      </span>
                    )}
                    <span
                      className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full ring-2 ring-[#11141C] ${dot}`}
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-xs font-medium text-[#F3F4F6] truncate">
                        {person.uid === myUid ? `${person.displayName} (You)` : person.displayName}
                      </span>
                      <span className="text-[10px] font-mono text-[#6B7280] shrink-0">
                        {statusLabel}
                      </span>
                    </div>
                    <div className="text-[11px] font-mono text-[#6B7280] truncate">
                      @{handle}
                    </div>
                    {person.nowPlayingTitle && (
                      <div className="text-[11px] text-[#9CA3AF] truncate mt-0.5">
                        {person.nowPlayingTitle}
                      </div>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </section>
    </aside>
  );
};
