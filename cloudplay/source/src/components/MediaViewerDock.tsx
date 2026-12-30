import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Film,
  GripHorizontal,
  Image as ImageIcon,
  Maximize2,
  Minimize2,
  Pause,
  PictureInPicture2,
  Pin,
  Play,
  Send,
  Shuffle,
  SkipBack,
  SkipForward,
  Square,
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
import {
  type FloatingCorner,
  openDocumentPipWindow,
  supportsDocumentPip,
  useFloatingWindow,
  useIsMobileViewport,
} from '../utils/useFloatingWindow';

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
  onPrevTrack?: () => void;
  onNextTrack?: () => void;
  onVideoEnded?: () => void;
  onSendTrackToFaze?: (track: Track) => void;
  repeatMode?: RepeatMode;
  loopCount?: number;
  videoRepeatMode?: RepeatMode;
  videoLoopCount?: number;
  videoEndAction?: 'stop' | 'next' | 'random';
  inActiveJam?: boolean;
  onCycleRepeatMode?: () => void;
  onSetLoopCount?: (count: number) => void;
  onCycleVideoRepeatMode?: () => void;
  onSetVideoLoopCount?: (count: number) => void;
  onSetVideoEndAction?: (action: 'stop' | 'next' | 'random') => void;
  onToggleVideoShuffle?: () => void;
  onVideoDisplayChange?: (state: { active: boolean; fullSize: boolean }) => void;
  /** When true, RightStudioRail is hosting the background video inline in its middle Ad/Video slot */
  suppressInlineBgVideo?: boolean;
  /** When true, video is pulled out into a free-floating separate window independent of UI mode */
  detached?: boolean;
  onToggleDetached?: () => void;
  /** Callback to refresh native glass interactive hit-testing rects when moved/resized */
  onInteractiveGeometryChange?: () => void;
}

/**
 * Unified Floating Media Viewer Dock (Video + Images).
 * - Local & direct Video playback: mounts WebAudioEngine's active HTMLVideoElement directly
 *   so 10-band EQ, crossfade, and 3D/2D audio visualizers remain active while video renders.
 * - Supports Pull-Out Separate Window mode (draggable & resizable across all UI modes, plus
 *   Document Picture-in-Picture / native OS PiP where supported) with the exact same controls.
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
  onPrevTrack,
  onNextTrack,
  onVideoEnded,
  onSendTrackToFaze,
  repeatMode = 'all',
  loopCount = 0,
  videoEndAction = 'next',
  inActiveJam = false,
  onSetVideoEndAction,
  onToggleVideoShuffle,
  onVideoDisplayChange,
  suppressInlineBgVideo = false,
  detached = false,
  onToggleDetached,
  onInteractiveGeometryChange,
}: MediaViewerDockProps) {
  const videoHostRef = useRef<HTMLDivElement | null>(null);
  const slideshowLoopsRef = useRef(0);
  const [sizeMode, setSizeMode] = useState<'compact' | 'expanded' | 'full'>('compact');
  const [minimized, setMinimized] = useState(false);
  const [zoomed, setZoomed] = useState(false);
  const [slideshow, setSlideshow] = useState(false);
  const [preferMode, setPreferMode] = useState<'video' | 'image'>('video');
  const [pipWindow, setPipWindow] = useState<Window | null>(null);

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
    (isBgVideo && (detached || !suppressInlineBgVideo)) ||
    (!isBgVideo && (audioSnap.hasVideo || (audioSnap.loading && currentIsDirectVideo)) && !youtubeActive);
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

  const isMobileViewport = useIsMobileViewport();
  // While detached, always keep Video prioritized if video is playing
  const showingImage = imageVisible && !detached && (preferMode === 'image' || !videoVisible);
  const showingVideo = videoVisible && !showingImage;
  const visible = showingVideo || showingImage;
  const isMobileSplit = showingVideo && detached && isMobileViewport && !pipWindow;
  const isDetachedWindow = showingVideo && detached && !isMobileSplit && sizeMode !== 'full' && !pipWindow;

  const floating = useFloatingWindow({
    storageKey: 'cloudplay_detached_video_rect_v1',
    defaultWidth: 500,
    defaultHeight: 356,
    minWidth: 300,
    minHeight: 224,
    active: isDetachedWindow,
    onGeometryChange: onInteractiveGeometryChange,
  });

  // Close OS Document PiP window automatically if video stops
  useEffect(() => {
    if (!showingVideo && pipWindow) {
      try {
        pipWindow.close();
      } catch {
        // ignore
      }
      setPipWindow(null);
    }
  }, [showingVideo, pipWindow]);

  // Cleanup PiP window on unmount
  useEffect(() => {
    return () => {
      if (pipWindow) {
        try {
          pipWindow.close();
        } catch {
          // ignore
        }
      }
    };
  }, [pipWindow]);

  // Mount WebAudioEngine's active or background HTMLVideoElement into the dock viewport cleanly
  // (re-runs when switching into/out of Document PiP portal so the exact same <video> keeps playing seamlessly)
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
  }, [engine, showingVideo, isBgVideo, audioSnap.activeDeck, currentVideoTrack?.id, pipWindow, detached]);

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

  const isFull = sizeMode === 'full' && !minimized && !pipWindow;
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

  const canUseNativeVideoPip =
    typeof document !== 'undefined' &&
    Boolean((document as Document & { pictureInPictureEnabled?: boolean }).pictureInPictureEnabled);
  const canUseOsWindow = supportsDocumentPip() || canUseNativeVideoPip;

  const handleToggleOsWindow = async () => {
    if (pipWindow) {
      try {
        pipWindow.close();
      } catch {
        // ignore
      }
      setPipWindow(null);
      return;
    }

    if (supportsDocumentPip()) {
      const win = await openDocumentPipWindow(floating.rect.width, floating.rect.height);
      if (win) {
        if (!detached && onToggleDetached) {
          onToggleDetached();
        }
        win.addEventListener('pagehide', () => {
          setPipWindow(null);
        });
        setPipWindow(win);
        return;
      }
    }

    // Fallback to standard HTML5 Video Picture-in-Picture if Document PiP is unavailable
    if (canUseNativeVideoPip) {
      const videoEl = isBgVideo ? engine.getBackgroundVideoElement() : engine.getActiveVideoElement();
      try {
        if (document.pictureInPictureElement === videoEl) {
          await document.exitPictureInPicture();
        } else if (typeof videoEl.requestPictureInPicture === 'function') {
          await videoEl.requestPictureInPicture();
        }
      } catch {
        // If native PiP is blocked, ensure detached floating window is active
        if (!detached && onToggleDetached) onToggleDetached();
      }
    }
  };

  if (!visible) return null;

  const panelContent = (
    <div
      data-glass-interactive="true"
      className={`${
        isMobileSplit
          ? 'w-full h-full rounded-none border-x-0 border-t-0 border-b-2 border-[#E08E45]/60'
          : `rounded-xl border shadow-2xl ${
              pipWindow
                ? 'w-full h-full rounded-none border-0'
                : isFull || isDetachedWindow
                  ? 'h-full'
                  : ''
            } ${
              detached && showingVideo
                ? 'border-[#E08E45]/55 shadow-[0_24px_60px_rgba(0,0,0,0.82)]'
                : 'border-white/15'
            }`
      } bg-[#111318]/96 backdrop-blur-md overflow-hidden flex flex-col relative`}
    >
      {/* Dock Header — drag anywhere when detached, or click title to cycle sizes */}
      <div
        onPointerDown={isDetachedWindow ? floating.onDragStart : undefined}
        className={`px-3 py-2 border-b border-white/[0.07] flex items-center justify-between gap-2 bg-[#14171E] shrink-0 select-none ${
          isDetachedWindow ? (floating.dragging ? 'cursor-grabbing' : 'cursor-grab') : ''
        }`}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          {isDetachedWindow && (
            <GripHorizontal
              className="w-3.5 h-3.5 text-[#E08E45]/80 shrink-0"
              aria-hidden="true"
            />
          )}
          <button
            type="button"
            onClick={cycleSize}
            className="flex items-center gap-1.5 min-w-0 text-left hover:text-white transition-colors"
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
          {detached && showingVideo && (
            <span className="hidden sm:inline-flex px-1.5 py-0.5 rounded bg-[#E08E45]/15 border border-[#E08E45]/40 text-[9px] font-mono uppercase tracking-wider text-[#F5CFA0] shrink-0">
              {pipWindow ? 'OS Window' : 'Floating'}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {videoVisible && imageVisible && !detached && (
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
              className="px-1.5 py-1 rounded text-[11px] text-[#9CA3AF] hover:text-[#E08E45] hover:bg-white/[0.06] inline-flex items-center gap-1 whitespace-nowrap"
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
              className={`px-1.5 py-1 rounded text-[11px] inline-flex items-center gap-1 whitespace-nowrap transition-colors ${
                videoIsMuted
                  ? 'bg-[#E08E45]/20 border border-[#E08E45]/60 text-[#E08E45] font-semibold'
                  : isBgVideo
                    ? 'bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 font-medium'
                    : 'text-[#9CA3AF] hover:text-[#F3F4F6] hover:bg-white/[0.06] border border-transparent'
              }`}
              title={
                isBgVideo
                  ? videoIsMuted
                    ? 'Video sound dodged so music stays clear — click to unmute video & duck music'
                    : 'Video sound active (music ducked) — click to dodge video sound'
                  : videoIsMuted
                    ? 'Video speaker muted — click to unmute video audio'
                    : 'Mute video speaker'
              }
              aria-label={videoIsMuted ? 'Unmute video' : 'Mute video'}
              aria-pressed={videoIsMuted}
            >
              {videoIsMuted ? (
                <>
                  <VolumeX className="w-3.5 h-3.5 shrink-0" />
                  <span>{isBgVideo ? 'Dodged' : 'Muted'}</span>
                </>
              ) : (
                <>
                  <Volume2 className="w-3.5 h-3.5 shrink-0" />
                  {isBgVideo && <span>Sound On</span>}
                </>
              )}
            </button>
          )}

          {isDetachedWindow && (
            <div
              className="hidden sm:inline-flex items-center gap-0.5 bg-[#0B0C0E] border border-white/10 rounded p-0.5 shrink-0"
              role="group"
              aria-label="Mount video to screen corner"
            >
              {(
                [
                  ['tl', '↖', 'Mount Top-Left'],
                  ['tr', '↗', 'Mount Top-Right'],
                  ['bl', '↙', 'Mount Bottom-Left'],
                  ['br', '↘', 'Mount Bottom-Right'],
                ] as Array<[FloatingCorner, string, string]>
              ).map(([corner, glyph, label]) => (
                <button
                  key={corner}
                  type="button"
                  onClick={() => floating.mountToCorner(corner)}
                  title={label}
                  aria-label={label}
                  className={`w-5 h-5 rounded text-[10px] leading-none flex items-center justify-center transition-colors ${
                    floating.mountedCorner === corner
                      ? 'bg-[#E08E45] text-[#0B0C0E] font-bold'
                      : 'text-[#9CA3AF] hover:text-white hover:bg-white/10'
                  }`}
                >
                  {glyph}
                </button>
              ))}
            </div>
          )}

          {showingVideo && onToggleDetached && !pipWindow && (
            <button
              type="button"
              onClick={() => {
                setMinimized(false);
                if (!detached && sizeMode === 'full') setSizeMode('compact');
                onToggleDetached();
              }}
              className={`px-2 py-1 rounded text-[11px] inline-flex items-center gap-1 whitespace-nowrap border transition-colors ${
                detached
                  ? 'bg-[#E08E45]/20 border-[#E08E45]/60 text-[#F5CFA0] font-semibold'
                  : 'bg-white/[0.04] border-white/10 text-[#D1D5DB] hover:text-white hover:border-[#E08E45]/50'
              }`}
              title={
                detached
                  ? 'Re-dock video back into the main UI'
                  : isMobileViewport
                    ? 'Split mobile screen with video pinned on top'
                    : 'Detach video into a movable, corner-mountable window across all modes (including Chameleon)'
              }
            >
              {detached ? (
                <>
                  <Pin className="w-3 h-3 shrink-0" />
                  <span>Dock</span>
                </>
              ) : (
                <>
                  <ExternalLink className="w-3 h-3 shrink-0" />
                  <span>{isMobileViewport ? 'Split' : 'Detach'}</span>
                </>
              )}
            </button>
          )}

          {showingVideo && canUseOsWindow && (
            <button
              type="button"
              onClick={() => void handleToggleOsWindow()}
              className={`p-1 rounded transition-colors ${
                pipWindow
                  ? 'bg-[#E08E45] text-[#0B0C0E]'
                  : 'text-[#9CA3AF] hover:text-white hover:bg-white/[0.08]'
              }`}
              title={
                pipWindow
                  ? 'Return video window back inside CloudPlay'
                  : 'Pop out into a separate OS always-on-top window'
              }
              aria-label={pipWindow ? 'Close OS video window' : 'Pop out to OS video window'}
            >
              <PictureInPicture2 className="w-3.5 h-3.5" />
            </button>
          )}

          {showingVideo && !pipWindow && (
            <button
              type="button"
              onClick={() => {
                setMinimized((v) => !v);
                if (!minimized) setSizeMode('compact');
              }}
              className="px-1.5 py-1 rounded text-[11px] text-[#9CA3AF] hover:text-[#F3F4F6] hover:bg-white/[0.06]"
              title={minimized ? 'Show video' : 'Audio focus mode'}
            >
              {minimized ? 'Show' : 'Audio'}
            </button>
          )}

          {!minimized && !pipWindow && (
            <button
              type="button"
              onClick={cycleSize}
              className="px-1.5 py-1 rounded text-[11px] text-[#9CA3AF] hover:text-[#F3F4F6] hover:bg-white/[0.06] inline-flex items-center gap-1"
              title={
                isFull
                  ? 'Shrink to Compact PiP'
                  : sizeMode === 'expanded'
                    ? 'Expand to Full Stage'
                    : 'Expand Viewer'
              }
            >
              {isFull ? (
                <Minimize2 className="w-3.5 h-3.5" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5" />
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              if (pipWindow) {
                try {
                  pipWindow.close();
                } catch {
                  // ignore
                }
                setPipWindow(null);
              }
              if (showingImage) {
                setSlideshow(false);
                onCloseImage();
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
                  : 'Stop & Close Video'
            }
            aria-label={showingImage ? 'Close Image Viewer' : 'Close Video'}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Media Viewport */}
      <div
        className={`w-full bg-black transition-[height] duration-200 overflow-hidden relative flex items-center justify-center ${
          minimized && !isMobileSplit
            ? 'h-0'
            : pipWindow || isFull || isDetachedWindow || isMobileSplit
              ? 'flex-1 min-h-[110px]'
              : sizeMode === 'expanded'
                ? 'h-[340px]'
                : 'h-[210px]'
        }`}
      >
        {/* Local / Direct Video Host */}
        <div
          ref={videoHostRef}
          onClick={() => {
            if (!isFull && !isDetachedWindow && !pipWindow) cycleSize();
          }}
          className={`w-full h-full ${!isDetachedWindow && !pipWindow ? 'cursor-pointer' : ''} ${
            showingVideo ? 'block' : 'hidden'
          }`}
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

      {/* Footer Controls (complete identical controls in both docked & pulled-out separate window) */}
      <div className="px-3 py-2 bg-[#0E1014] border-t border-white/[0.06] flex items-center justify-between gap-2 text-[11px] text-[#9CA3AF] shrink-0">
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
                  ? 'Sound dodged · Music playing'
                  : audioSnap.musicDucked
                    ? 'Video audio on · Music ducked'
                    : 'Video playing alongside music'
                : `${currentVideoTrack?.artist || 'Local Video'} · ${currentVideoTrack?.format || 'VIDEO'} · EQ Live`}
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {!isBgVideo && onPrevTrack && (
                <button
                  type="button"
                  onClick={onPrevTrack}
                  className="p-1.5 rounded bg-[#181B22] border border-white/10 text-[#9CA3AF] hover:text-white"
                  title="Previous track"
                  aria-label="Previous track"
                >
                  <SkipBack className="w-3 h-3" />
                </button>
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
              {!isBgVideo && onNextTrack && (
                <button
                  type="button"
                  onClick={onNextTrack}
                  className="p-1.5 rounded bg-[#181B22] border border-white/10 text-[#9CA3AF] hover:text-white"
                  title="Next track"
                  aria-label="Next track"
                >
                  <SkipForward className="w-3 h-3" />
                </button>
              )}

              {/* Video After-End Setting: Stop vs Next Video */}
              {onSetVideoEndAction && (
                <button
                  type="button"
                  onClick={() =>
                    onSetVideoEndAction(videoEndAction === 'stop' ? 'next' : 'stop')
                  }
                  className={`p-1.5 rounded border transition-colors ${
                    videoEndAction === 'stop'
                      ? 'bg-[#E08E45]/18 border-[#E08E45]/60 text-[#E08E45]'
                      : 'bg-[#181B22] border-white/10 text-[#9CA3AF] hover:text-white'
                  }`}
                  title={
                    videoEndAction === 'stop'
                      ? 'Video ends: Stop (click to advance to next video)'
                      : 'Video ends: Continue to Next video (click to stop after video)'
                  }
                  aria-label={
                    videoEndAction === 'stop'
                      ? 'Stop when video ends'
                      : 'Play next video when video ends'
                  }
                >
                  {videoEndAction === 'stop' ? (
                    <Square className="w-3 h-3 fill-current" />
                  ) : (
                    <SkipForward className="w-3.5 h-3.5" />
                  )}
                </button>
              )}

              {/* Single Graphic-Switching Video Shuffle Button */}
              {onToggleVideoShuffle && (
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
                      ? 'Video Shuffle ON (plays random video next) — click for sequential'
                      : 'Video Shuffle OFF (plays next video in order) — click for random'
                  }
                  aria-label="Toggle video shuffle"
                  aria-pressed={videoEndAction === 'random'}
                >
                  <Shuffle className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </>
        )}
      </div>

      {/* Bottom-Right Resize Grip when Detached */}
      {isDetachedWindow && !minimized && (
        <div
          onPointerDown={floating.onResizeStart}
          title="Drag corner to resize detached video window"
          aria-label="Resize detached video window"
          className="absolute bottom-0 right-0 w-4 h-4 cursor-nwse-resize z-20 flex items-end justify-end p-0.5 text-[#E08E45]/60 hover:text-[#E08E45]"
        >
          <span className="block w-2 h-2 border-r-2 border-b-2 border-current rounded-br-[2px]" />
        </div>
      )}
    </div>
  );

  if (pipWindow && showingVideo) {
    return createPortal(panelContent, pipWindow.document.body);
  }

  return (
    <div
      style={
        isMobileSplit
          ? {
              top: 0,
              left: 0,
              right: 0,
              height: 'clamp(200px, 36dvh, 320px)',
            }
          : isDetachedWindow
            ? {
                left: floating.rect.x,
                top: floating.rect.y,
                width: floating.rect.width,
                height: minimized ? undefined : floating.rect.height,
              }
            : undefined
      }
      className={`fixed ${detached && showingVideo ? 'z-[76]' : 'z-30'} ${
        isDetachedWindow || isMobileSplit ? '' : 'transition-all duration-200'
      } ${
        isDetachedWindow || isMobileSplit
          ? ''
          : isFull
            ? 'inset-x-3 md:inset-x-6 top-16 bottom-32 md:bottom-24'
            : sizeMode === 'expanded'
              ? 'bottom-32 md:bottom-24 right-3 md:right-6 w-[min(560px,calc(100vw-24px))]'
              : 'bottom-32 md:bottom-24 right-3 md:right-6 w-[min(360px,calc(100vw-24px))]'
      }`}
    >
      {panelContent}
    </div>
  );
}
