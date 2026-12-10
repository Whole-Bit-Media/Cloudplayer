import { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Film,
  Image as ImageIcon,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Send,
  Volume2,
  VolumeX,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { WebAudioEngine } from '../audio/engine';
import { AudioStateSnapshot } from '../audio/types';
import { RepeatMode } from '../queue/queue';
import { Track } from '../sources/types';

interface MediaViewerDockProps {
  engine: WebAudioEngine;
  audioSnap: AudioStateSnapshot;
  currentVideoTrack: Track | null;
  youtubeActive: boolean;
  /** Active image open in the special Images Viewer (non-blocking — music continues playing) */
  activeImage: Track | null;
  activeImageUrl: string | null;
  imageIndex: number;
  imageTotal: number;
  onPrevImage: () => void;
  onNextImage: () => void;
  onCloseImage: () => void;
  onStopVideo: () => void;
  onVideoEnded?: () => void;
  onSendTrackToFaze?: (track: Track) => void;
  repeatMode?: RepeatMode;
  loopCount?: number;
  inActiveJam?: boolean;
  onCycleRepeatMode?: () => void;
  onSetLoopCount?: (count: number) => void;
  onVideoDisplayChange?: (state: { active: boolean; fullSize: boolean }) => void;
}

/**
 * Unified Floating Media Viewer Dock (Video + Images).
 * - Local & direct Video playback: mounts WebAudioEngine's active HTMLVideoElement directly
 *   so 10-band EQ, crossfade, and 3D/2D audio visualizers remain active while video renders.
 * - Special Images Viewer: shares the exact same Compact PiP -> Larger -> Full Stage controls,
 *   plus prev/next navigation, zoom/fit toggle, and slideshow mode without stopping music.
 */
export function MediaViewerDock({
  engine,
  audioSnap,
  currentVideoTrack,
  youtubeActive,
  activeImage,
  activeImageUrl,
  imageIndex,
  imageTotal,
  onPrevImage,
  onNextImage,
  onCloseImage,
  onStopVideo,
  onVideoEnded,
  onSendTrackToFaze,
  repeatMode = 'all',
  loopCount = 0,
  inActiveJam = false,
  onCycleRepeatMode,
  onSetLoopCount,
  onVideoDisplayChange,
}: MediaViewerDockProps) {
  const videoHostRef = useRef<HTMLDivElement | null>(null);
  const slideshowLoopsRef = useRef(0);
  const [sizeMode, setSizeMode] = useState<'compact' | 'expanded' | 'full'>('compact');
  const [minimized, setMinimized] = useState(false);
  const [zoomed, setZoomed] = useState(false);
  const [slideshow, setSlideshow] = useState(false);
  const [preferMode, setPreferMode] = useState<'video' | 'image'>('video');

  const isBgVideo = audioSnap.bgVideoActive;
  const currentIsDirectVideo = Boolean(
    currentVideoTrack &&
      !youtubeActive &&
      (currentVideoTrack.mediaKind === 'video' ||
        /^(MP4|M4V|MOV|MKV|WEBM|OGV|AVI|WMV|FLV|F4V|MPG|MPEG|M2TS|MTS|TS|3GP|3G2)$/i.test(
          currentVideoTrack.format ?? ''
        ))
  );
  const videoVisible =
    isBgVideo ||
    ((audioSnap.hasVideo || (audioSnap.loading && currentIsDirectVideo)) && !youtubeActive);
  const imageVisible = Boolean(activeImage);
  const videoIsPlaying = isBgVideo ? audioSnap.bgVideoPlaying : audioSnap.playing;
  const videoIsMuted = isBgVideo ? audioSnap.bgVideoMuted : audioSnap.videoMuted || audioSnap.muted;

  // Switch active viewer mode automatically when a new image opens or video starts
  const prevImageIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (activeImage && activeImage.id !== prevImageIdRef.current) {
      setPreferMode('image');
      setMinimized(false);
      setZoomed(false);
    }
    prevImageIdRef.current = activeImage?.id ?? null;
  }, [activeImage]);

  const prevVideoIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (videoVisible && currentVideoTrack && currentVideoTrack.id !== prevVideoIdRef.current) {
      setPreferMode('video');
      setMinimized(false);
    }
    prevVideoIdRef.current = videoVisible ? (currentVideoTrack?.id ?? null) : null;
  }, [videoVisible, currentVideoTrack]);

  // Detect natural video ending to return to Visualizer (ignore brief loading gap or background muted mode)
  const wasVideoActiveRef = useRef(false);
  const wasBgVideoRef = useRef(false);
  const manualStopRef = useRef(false);
  useEffect(() => {
    if (wasVideoActiveRef.current && !videoVisible && !audioSnap.loading) {
      setSizeMode('compact');
      if (!manualStopRef.current && !wasBgVideoRef.current && !imageVisible) {
        onVideoEnded?.();
      }
      manualStopRef.current = false;
    }
    wasVideoActiveRef.current = videoVisible;
    wasBgVideoRef.current = isBgVideo;
  }, [videoVisible, isBgVideo, audioSnap.loading, imageVisible, onVideoEnded]);

  const showingImage = imageVisible && (preferMode === 'image' || !videoVisible);
  const showingVideo = videoVisible && !showingImage;
  const visible = showingVideo || showingImage;

  // Mount WebAudioEngine's active or background HTMLVideoElement into the dock viewport cleanly
  useEffect(() => {
    const host = videoHostRef.current;
    if (!host) return;
    if (!showingVideo) {
      while (host.firstChild) host.removeChild(host.firstChild);
      return;
    }
    const videoEl = isBgVideo ? engine.getBackgroundVideoElement() : engine.getActiveVideoElement();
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
  }, [engine, showingVideo, isBgVideo, audioSnap.activeDeck, currentVideoTrack?.id]);

  // Slideshow auto-advance for Images Viewer (respects Loop Off / All / One + Loop Times 0=∞)
  useEffect(() => {
    slideshowLoopsRef.current = 0;
  }, [slideshow, repeatMode, loopCount]);

  useEffect(() => {
    if (!slideshow || !showingImage || imageTotal <= 1) return;
    if (!inActiveJam && repeatMode === 'one') return;
    const timer = window.setInterval(() => {
      if (!inActiveJam && imageIndex >= imageTotal - 1) {
        if (repeatMode === 'off') {
          setSlideshow(false);
          return;
        }
        if (repeatMode === 'all' && loopCount > 0) {
          if (slideshowLoopsRef.current >= loopCount) {
            setSlideshow(false);
            return;
          }
          slideshowLoopsRef.current += 1;
        }
      }
      onNextImage();
    }, 4500);
    return () => window.clearInterval(timer);
  }, [slideshow, showingImage, imageTotal, imageIndex, repeatMode, loopCount, inActiveJam, onNextImage]);

  // Arrow keys & Escape when viewing images in Full Stage
  useEffect(() => {
    if (!showingImage || sizeMode !== 'full') return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        onNextImage();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        onPrevImage();
      } else if (e.key === 'Escape') {
        setSizeMode('compact');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showingImage, sizeMode, onNextImage, onPrevImage]);

  const isFull = sizeMode === 'full' && !minimized;
  const activeItem = showingImage ? activeImage : currentVideoTrack;

  useEffect(() => {
    onVideoDisplayChange?.({
      active: showingVideo && !minimized,
      fullSize: showingVideo && isFull,
    });
  }, [showingVideo, minimized, isFull, onVideoDisplayChange]);

  const cycleSize = () => {
    setMinimized(false);
    setSizeMode((prev) =>
      prev === 'compact' ? 'expanded' : prev === 'expanded' ? 'full' : 'compact'
    );
  };

  if (!visible) return null;

  return (
    <div
      className={`fixed z-30 transition-all duration-200 ${
        isFull
          ? 'inset-x-3 md:inset-x-6 top-16 bottom-32 md:bottom-24'
          : sizeMode === 'expanded'
            ? 'bottom-32 md:bottom-24 right-3 md:right-6 w-[min(560px,calc(100vw-24px))]'
            : 'bottom-32 md:bottom-24 right-3 md:right-6 w-[min(360px,calc(100vw-24px))]'
      }`}
    >
      <div
        className={`rounded-xl bg-[#111318] border border-white/15 shadow-2xl overflow-hidden flex flex-col ${
          isFull ? 'h-full' : ''
        }`}
      >
        {/* Dock Header — click title area to cycle Compact -> Larger -> Full Stage */}
        <div className="px-3.5 py-2.5 border-b border-white/[0.07] flex items-center justify-between gap-2 bg-[#14171E] shrink-0">
          <button
            type="button"
            onClick={cycleSize}
            className="flex items-center gap-2 min-w-0 text-left hover:text-white transition-colors"
            title="Click to cycle Compact → Larger → Full Stage"
          >
            {showingImage ? (
              <ImageIcon className="w-3.5 h-3.5 text-[#E08E45] shrink-0" />
            ) : (
              <Film className="w-3.5 h-3.5 text-[#E08E45] shrink-0" />
            )}
            <span className="text-xs font-display font-semibold text-[#F3F4F6] truncate">
              {activeItem?.title || (showingImage ? 'Image Viewer' : 'Video Deck')}
            </span>
          </button>

          <div className="flex items-center gap-1 shrink-0">
            {videoVisible && imageVisible && (
              <button
                type="button"
                onClick={() => setPreferMode((m) => (m === 'image' ? 'video' : 'image'))}
                className="px-2 py-1 rounded text-[11px] text-[#E08E45] hover:bg-white/[0.06] whitespace-nowrap"
                title="Switch between playing Video and open Image"
              >
                {showingImage ? 'Video' : 'Image'}
              </button>
            )}

            {activeItem && onSendTrackToFaze && (
              <button
                type="button"
                onClick={() => onSendTrackToFaze(activeItem)}
                className="px-2 py-1 rounded text-[11px] text-[#9CA3AF] hover:text-[#E08E45] hover:bg-white/[0.06] inline-flex items-center gap-1 whitespace-nowrap"
                title="Send to a FAZE user"
              >
                <Send className="w-3 h-3" />
                <span className="hidden sm:inline">Send</span>
              </button>
            )}

            {showingVideo && (
              <button
                type="button"
                onClick={() => engine.toggleVideoMute()}
                className={`px-2 py-1 rounded text-[11px] inline-flex items-center gap-1 whitespace-nowrap transition-colors ${
                  videoIsMuted
                    ? 'bg-[#E08E45]/20 border border-[#E08E45]/60 text-[#E08E45] font-semibold'
                    : 'text-[#9CA3AF] hover:text-[#F3F4F6] hover:bg-white/[0.06] border border-transparent'
                }`}
                title={
                  videoIsMuted
                    ? 'Video speaker muted — click to unmute video audio'
                    : 'Mute video speaker'
                }
                aria-label={videoIsMuted ? 'Unmute video' : 'Mute video'}
                aria-pressed={videoIsMuted}
              >
                {videoIsMuted ? (
                  <>
                    <VolumeX className="w-3.5 h-3.5 shrink-0" />
                    <span>Muted</span>
                  </>
                ) : (
                  <Volume2 className="w-3.5 h-3.5 shrink-0" />
                )}
              </button>
            )}

            {showingVideo && (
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
            )}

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
                      : 'Expand Viewer'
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
                if (showingImage) {
                  setSlideshow(false);
                  onCloseImage();
                } else if (isBgVideo) {
                  manualStopRef.current = true;
                  setSizeMode('compact');
                  engine.stopBackgroundVideo();
                } else {
                  manualStopRef.current = true;
                  setSizeMode('compact');
                  onStopVideo();
                }
              }}
              className="p-1 rounded text-[#9CA3AF] hover:text-red-400 hover:bg-white/[0.06]"
              title={
                showingImage
                  ? 'Close Image Viewer'
                  : isBgVideo
                    ? 'Close Video (Music Continues)'
                    : 'Stop Video Playback'
              }
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Media Viewport */}
        <div
          className={`w-full bg-black transition-[height] duration-200 overflow-hidden relative flex items-center justify-center ${
            minimized
              ? 'h-0'
              : isFull
                ? 'flex-1 min-h-[280px]'
                : sizeMode === 'expanded'
                  ? 'h-[340px]'
                  : 'h-[210px]'
          }`}
        >
          {/* Local / Direct Video Host */}
          <div
            ref={videoHostRef}
            onClick={() => {
              if (!isFull) cycleSize();
            }}
            className={`w-full h-full cursor-pointer ${showingVideo ? 'block' : 'hidden'}`}
          />

          {/* Special Image Viewer Stage */}
          {showingImage && (
            <div className="w-full h-full flex items-center justify-center overflow-auto bg-[#08090B] relative">
              {activeImageUrl ? (
                <img
                  src={activeImageUrl}
                  alt={activeImage?.title || 'Media image'}
                  onClick={() => setZoomed((z) => !z)}
                  className={`transition-transform duration-200 cursor-zoom-in ${
                    zoomed
                      ? 'max-w-none max-h-none scale-150 cursor-zoom-out'
                      : 'w-full h-full object-contain'
                  }`}
                />
              ) : (
                <div className="text-xs text-[#9CA3AF] px-4 text-center">
                  Loading image preview…
                </div>
              )}

              {imageTotal > 1 && (
                <>
                  <button
                    type="button"
                    onClick={onPrevImage}
                    className="absolute left-2 top-1/2 -translate-y-1/2 p-1.5 rounded-full bg-black/60 border border-white/15 text-white hover:bg-black/80"
                    aria-label="Previous image"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={onNextImage}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-full bg-black/60 border border-white/15 text-white hover:bg-black/80"
                    aria-label="Next image"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        {/* Footer Controls */}
        <div className="px-3.5 py-2 bg-[#0E1014] border-t border-white/[0.06] flex items-center justify-between gap-2 text-[11px] text-[#9CA3AF] shrink-0">
          {showingImage ? (
            <>
              <div className="truncate font-mono tabular-nums">
                {imageTotal > 0 ? `${imageIndex + 1} / ${imageTotal}` : 'Image'} ·{' '}
                {activeImage?.format || 'IMG'} · {activeImage?.album || 'Local Library'}
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setZoomed((z) => !z)}
                  className="px-2 py-1 rounded bg-[#181B22] border border-white/10 text-[#D1D5DB] hover:text-white inline-flex items-center gap-1"
                  title={zoomed ? 'Fit to frame' : 'Zoom 150%'}
                >
                  {zoomed ? <ZoomOut className="w-3 h-3" /> : <ZoomIn className="w-3 h-3" />}
                  <span>{zoomed ? 'Fit' : 'Zoom'}</span>
                </button>
                {!inActiveJam && onCycleRepeatMode && (
                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      onClick={onCycleRepeatMode}
                      className={`px-2 py-1 rounded border inline-flex items-center gap-1 ${
                        repeatMode !== 'off'
                          ? 'bg-[#E08E45]/15 border-[#E08E45]/60 text-[#E08E45] font-semibold'
                          : 'bg-[#181B22] border-white/10 text-[#9CA3AF] hover:text-white'
                      }`}
                      title="Cycle loop mode (Off → Loop All → Loop One)"
                    >
                      {repeatMode === 'one' ? (
                        <Repeat1 className="w-3 h-3" />
                      ) : (
                        <Repeat className="w-3 h-3" />
                      )}
                      <span>
                        {repeatMode === 'one' ? 'Loop 1' : repeatMode === 'all' ? 'Loop All' : 'Loop Off'}
                      </span>
                    </button>
                    {repeatMode !== 'off' && onSetLoopCount && (
                      <label
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#181B22] border border-white/10"
                        title="Loop times (0 = infinite)"
                      >
                        <span className="font-mono text-[10px] text-[#6B7280]">×</span>
                        <input
                          type="number"
                          min={0}
                          max={999}
                          value={loopCount}
                          onChange={(e) => {
                            const v = Number(e.target.value);
                            onSetLoopCount(Number.isFinite(v) ? Math.max(0, Math.min(999, Math.floor(v))) : 0);
                          }}
                          className="w-9 bg-transparent font-mono text-[11px] tabular-nums text-[#F3F4F6] text-center focus:outline-none"
                          aria-label="Loop times (0 for infinite)"
                        />
                        {loopCount === 0 && <span className="font-mono text-[10px] text-[#E08E45]">∞</span>}
                      </label>
                    )}
                  </div>
                )}
                {imageTotal > 1 && (
                  <button
                    type="button"
                    onClick={() => setSlideshow((s) => !s)}
                    className={`px-2 py-1 rounded border inline-flex items-center gap-1 ${
                      slideshow
                        ? 'bg-[#E08E45] border-[#E08E45] text-[#0B0C0E] font-semibold'
                        : 'bg-[#181B22] border-white/10 text-[#D1D5DB] hover:text-white'
                    }`}
                  >
                    {slideshow ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                    <span>Slideshow</span>
                  </button>
                )}
              </div>
            </>
          ) : (
            <>
              <div className="truncate">
                {isBgVideo
                  ? videoIsMuted
                    ? 'Video muted · Music playing'
                    : 'Video playing alongside music'
                  : `${currentVideoTrack?.artist || 'Local Video'} · ${currentVideoTrack?.format || 'VIDEO'} · EQ & Visualizer Live`}
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {!isBgVideo && !inActiveJam && onCycleRepeatMode && (
                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      onClick={onCycleRepeatMode}
                      className={`px-2 py-1 rounded border inline-flex items-center gap-1 ${
                        repeatMode !== 'off'
                          ? 'bg-[#E08E45]/15 border-[#E08E45]/60 text-[#E08E45] font-semibold'
                          : 'bg-[#181B22] border-white/10 text-[#9CA3AF] hover:text-white'
                      }`}
                      title="Cycle video loop mode (Off → Loop All → Loop One)"
                    >
                      {repeatMode === 'one' ? (
                        <Repeat1 className="w-3 h-3" />
                      ) : (
                        <Repeat className="w-3 h-3" />
                      )}
                      <span>
                        {repeatMode === 'one' ? 'Loop 1' : repeatMode === 'all' ? 'Loop All' : 'Loop Off'}
                      </span>
                    </button>
                    {repeatMode !== 'off' && onSetLoopCount && (
                      <label
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#181B22] border border-white/10"
                        title="Loop times (0 = infinite)"
                      >
                        <span className="font-mono text-[10px] text-[#6B7280]">×</span>
                        <input
                          type="number"
                          min={0}
                          max={999}
                          value={loopCount}
                          onChange={(e) => {
                            const v = Number(e.target.value);
                            onSetLoopCount(Number.isFinite(v) ? Math.max(0, Math.min(999, Math.floor(v))) : 0);
                          }}
                          className="w-9 bg-transparent font-mono text-[11px] tabular-nums text-[#F3F4F6] text-center focus:outline-none"
                          aria-label="Video loop times (0 for infinite)"
                        />
                        {loopCount === 0 && <span className="font-mono text-[10px] text-[#E08E45]">∞</span>}
                      </label>
                    )}
                  </div>
                )}
                <button
                  type="button"
                  onClick={() =>
                    isBgVideo
                      ? void engine.toggleBackgroundVideoPlayPause()
                      : void engine.togglePlayPause()
                  }
                  className="px-2 py-1 rounded bg-[#181B22] border border-white/10 text-[#D1D5DB] hover:text-white inline-flex items-center gap-1"
                >
                  {videoIsPlaying ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                  <span>{videoIsPlaying ? 'Pause' : 'Play'}</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
