import { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Send,
  ShieldAlert,
  SkipForward,
  Tv2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  CommercialFadeAction,
  YouTubeDeckController,
  YouTubeDeckSnapshot,
} from '../audio/youtubeDeck';
import { Track } from '../sources/types';

interface YouTubeDockProps {
  controller: YouTubeDeckController;
  snapshot: YouTubeDeckSnapshot;
  currentTrack: Track | null;
  onStop: () => void;
  onVideoEnded?: () => void;
  onSendTrackToFaze?: (track: Track) => void;
  onVideoDisplayChange?: (state: { active: boolean; fullSize: boolean }) => void;
}

export function YouTubeDock({
  controller,
  snapshot,
  currentTrack,
  onStop,
  onVideoEnded,
  onSendTrackToFaze,
  onVideoDisplayChange,
}: YouTubeDockProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [sizeMode, setSizeMode] = useState<'compact' | 'expanded' | 'full'>('compact');
  const [minimized, setMinimized] = useState(false);
  const wasActiveRef = useRef(false);
  const wasBgOnlyRef = useRef(false);
  const manualStopRef = useRef(false);

  // Attach stable DOM mount container once so tab switches never interrupt YouTube playback
  useEffect(() => {
    if (hostRef.current) {
      controller.attachContainer(hostRef.current);
    }
  }, [controller]);

  // Auto-return to Visualizer/Chat when a primary YouTube video ends naturally
  useEffect(() => {
    if (wasActiveRef.current && !snapshot.active) {
      setSizeMode('compact');
      if (!manualStopRef.current && !wasBgOnlyRef.current) {
        onVideoEnded?.();
      }
      manualStopRef.current = false;
    }
    wasActiveRef.current = snapshot.active;
    wasBgOnlyRef.current = snapshot.backgroundVisualOnly;
  }, [snapshot.active, snapshot.backgroundVisualOnly, onVideoEnded]);

  const visible = snapshot.active;
  const isFull = sizeMode === 'full' && !minimized;

  useEffect(() => {
    onVideoDisplayChange?.({
      active: visible && !minimized,
      fullSize: visible && isFull,
    });
  }, [visible, minimized, isFull, onVideoDisplayChange]);

  const cycleSize = () => {
    setMinimized(false);
    setSizeMode((prev) =>
      prev === 'compact' ? 'expanded' : prev === 'expanded' ? 'full' : 'compact'
    );
  };

  return (
    <div
      className={`fixed z-30 transition-all duration-200 ${
        visible
          ? 'opacity-100 translate-y-0 pointer-events-auto'
          : 'opacity-0 translate-y-3 pointer-events-none'
      } ${
        isFull
          ? 'inset-x-3 md:inset-x-6 top-16 bottom-32 md:bottom-24'
          : sizeMode === 'expanded'
            ? 'bottom-32 md:bottom-24 right-3 md:right-6 w-[min(560px,calc(100vw-24px))]'
            : 'bottom-32 md:bottom-24 right-3 md:right-6 w-[min(340px,calc(100vw-24px))]'
      }`}
      aria-hidden={!visible}
    >
      <div
        className={`rounded-xl bg-[#111318] border border-white/15 shadow-2xl overflow-hidden flex flex-col ${
          isFull ? 'h-full' : ''
        }`}
      >
        {/* Dock Header — click title area to toggle full-stage video */}
        <div className="px-3.5 py-2.5 border-b border-white/[0.07] flex items-center justify-between gap-2 bg-[#14171E] shrink-0">
          <button
            type="button"
            onClick={cycleSize}
            className="flex items-center gap-2 min-w-0 text-left hover:text-white transition-colors"
            title="Click to cycle Compact → Expanded → Full Stage video"
          >
            <Tv2 className="w-3.5 h-3.5 text-[#E08E45] shrink-0" />
            <span className="text-xs font-display font-semibold text-[#F3F4F6] truncate">
              {snapshot.playlistId && snapshot.currentVideoTitle
                ? snapshot.currentVideoTitle
                : currentTrack?.title || 'YouTube Video Deck'}
            </span>
          </button>
          <div className="flex items-center gap-1 shrink-0">
            {snapshot.playlistId && snapshot.playlistLength > 1 && (
              <div className="inline-flex items-center gap-0.5 bg-[#0B0C0E] border border-white/10 rounded px-1 py-0.5 text-[10px] font-mono text-[#D1D5DB]">
                <button
                  type="button"
                  onClick={() => controller.prevPlaylistVideo()}
                  disabled={snapshot.playlistIndex <= 0}
                  className="p-0.5 hover:text-white disabled:opacity-35"
                  title="Previous track in YouTube playlist"
                  aria-label="Previous track in YouTube playlist"
                >
                  <ChevronLeft className="w-3 h-3" />
                </button>
                <span className="tabular-nums px-0.5">
                  {snapshot.playlistIndex + 1}/{snapshot.playlistLength}
                </span>
                <button
                  type="button"
                  onClick={() => controller.nextPlaylistVideo()}
                  disabled={snapshot.playlistIndex >= snapshot.playlistLength - 1}
                  className="p-0.5 hover:text-white disabled:opacity-35"
                  title="Next track in YouTube playlist"
                  aria-label="Next track in YouTube playlist"
                >
                  <ChevronRight className="w-3 h-3" />
                </button>
              </div>
            )}
            {currentTrack && onSendTrackToFaze && (
              <button
                type="button"
                onClick={() => onSendTrackToFaze(currentTrack)}
                className="px-2 py-1 rounded text-[11px] text-[#9CA3AF] hover:text-[#E08E45] hover:bg-white/[0.06] inline-flex items-center gap-1"
                title="Send to a FAZE user"
              >
                <Send className="w-3 h-3" />
                <span className="hidden sm:inline">Send</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => controller.toggleVideoMute()}
              className={`px-2 py-1 rounded text-[11px] inline-flex items-center gap-1 whitespace-nowrap transition-colors ${
                snapshot.videoMuted
                  ? 'bg-[#E08E45]/20 border border-[#E08E45]/60 text-[#E08E45] font-semibold'
                  : 'text-[#9CA3AF] hover:text-[#F3F4F6] hover:bg-white/[0.06] border border-transparent'
              }`}
              title={
                snapshot.videoMuted
                  ? 'Video speaker muted — click to unmute YouTube audio'
                  : 'Mute YouTube video speaker'
              }
              aria-label={snapshot.videoMuted ? 'Unmute YouTube video' : 'Mute YouTube video'}
              aria-pressed={snapshot.videoMuted}
            >
              {snapshot.videoMuted ? (
                <>
                  <VolumeX className="w-3.5 h-3.5 shrink-0" />
                  <span>Muted</span>
                </>
              ) : (
                <Volume2 className="w-3.5 h-3.5 shrink-0" />
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                setMinimized((v) => !v);
                if (!minimized) setSizeMode('compact');
              }}
              className="px-2 py-1 rounded text-[11px] text-[#9CA3AF] hover:text-[#F3F4F6] hover:bg-white/[0.06]"
              title={minimized ? 'Show video' : 'Audio focus mode'}
            >
              {minimized ? 'Show' : 'Audio Only'}
            </button>
            {!minimized && (
              <button
                type="button"
                onClick={cycleSize}
                className="px-2 py-1 rounded text-[11px] text-[#9CA3AF] hover:text-[#F3F4F6] hover:bg-white/[0.06] inline-flex items-center gap-1"
                title={
                  isFull
                    ? 'Shrink to Compact PiP'
                    : sizeMode === 'expanded'
                      ? 'Expand to Full Stage'
                      : 'Expand Video'
                }
              >
                {isFull ? (
                  <>
                    <Minimize2 className="w-3.5 h-3.5" />
                    <span>Shrink</span>
                  </>
                ) : (
                  <>
                    <Maximize2 className="w-3.5 h-3.5" />
                    <span>{sizeMode === 'expanded' ? 'Full Stage' : 'Larger'}</span>
                  </>
                )}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                manualStopRef.current = true;
                setSizeMode('compact');
                onStop();
              }}
              className="p-1 rounded text-[#9CA3AF] hover:text-red-400 hover:bg-white/[0.06]"
              title="Stop YouTube deck"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Commercial Detection Banner */}
        {snapshot.commercialDetected && (
          <div className="px-3.5 py-2 bg-[#2B1F12] border-b border-[#E08E45]/30 flex items-center justify-between gap-2 text-xs text-[#F5CFA0] shrink-0">
            <span className="inline-flex items-center gap-1.5 truncate">
              <ShieldAlert className="w-3.5 h-3.5 text-[#E08E45] shrink-0" />
              <span className="truncate">{snapshot.commercialReason || 'Commercial detected — fading'}</span>
            </span>
          </div>
        )}

        {/* Video Viewport (kept mounted even in Audio Only mode via height collapse so audio continues) */}
        <div
          className={`w-full bg-black transition-[height] duration-200 overflow-hidden ${
            minimized
              ? 'h-0'
              : isFull
                ? 'flex-1 min-h-[280px]'
                : sizeMode === 'expanded'
                  ? 'h-[315px]'
                  : 'h-[192px]'
          }`}
        >
          <div ref={hostRef} className="w-full h-full" />
        </div>

        {/* Footer Controls */}
        {snapshot.backgroundVisualOnly ? (
          <div className="px-3.5 py-2 bg-[#0E1014] border-t border-white/[0.06] flex items-center justify-between gap-2 text-[11px] text-[#9CA3AF] shrink-0">
            <span className="truncate">
              {snapshot.videoMuted ? 'Video muted · Music playing' : 'Video playing alongside music'}
            </span>
            <button
              type="button"
              onClick={() => controller.togglePlayPause()}
              className="px-2 py-1 rounded bg-[#181B22] border border-white/10 text-[#D1D5DB] hover:text-white inline-flex items-center gap-1 shrink-0"
            >
              {snapshot.playing ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
              <span>{snapshot.playing ? 'Pause' : 'Play'}</span>
            </button>
          </div>
        ) : (
          <div className="px-3.5 py-2.5 bg-[#0E1014] flex flex-wrap items-center justify-between gap-2 text-[11px] shrink-0">
            <div className="flex items-center gap-1.5">
              <span className="text-[#9CA3AF]">Ad Fade:</span>
              <div className="flex items-center gap-0.5 bg-[#0B0C0E] p-0.5 rounded-md border border-white/[0.06]">
                {(
                  [
                    ['fade-to-next', 'Fade Next'],
                    ['duck-until-done', 'Duck Ad'],
                    ['off', 'Off'],
                  ] as Array<[CommercialFadeAction, string]>
                ).map(([mode, label]) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => controller.setCommercialAction(mode)}
                    className={`px-2 py-0.5 rounded transition-colors whitespace-nowrap ${
                      snapshot.commercialAction === mode
                        ? 'bg-[#E08E45] text-[#0B0C0E] font-semibold'
                        : 'text-[#9CA3AF] hover:text-[#F3F4F6]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={() => controller.simulateCommercialDetected()}
              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#181B22] border border-white/10 text-[#D1D5DB] hover:text-white hover:border-[#E08E45]/60 transition-colors whitespace-nowrap"
              title="Test smooth commercial fade-out into next track"
            >
              <SkipForward className="w-3 h-3 text-[#E08E45]" />
              <span>Test Ad Fade</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
