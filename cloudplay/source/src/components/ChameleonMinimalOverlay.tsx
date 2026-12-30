import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AudioWaveform,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Disc3,
  ExternalLink,
  Film,
  GripHorizontal,
  Image as ImageIcon,
  Layers,
  LayoutPanelLeft,
  Library,
  Maximize2,
  Pause,
  Pin,
  Play,
  Radio,
  Repeat,
  Repeat1,
  Settings,
  SkipBack,
  SkipForward,
  Sparkles,
  Users,
  Volume2,
  VolumeX,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { WebAudioEngine } from '../audio/engine';
import { SonicTrackType, SpecificSonicTrackType } from '../audio/sonicClassifier';
import { AudioStateSnapshot, EqPresetName } from '../audio/types';
import { YouTubeDeckSnapshot } from '../audio/youtubeDeck';
import { PlayMode, QueueSnapshot, RepeatMode } from '../queue/queue';
import {
  AvatarStyle,
  isProfileOnline,
  JamMessageDoc,
  JamRoomDoc,
  normalizeFazeHandle,
  PublicProfileDoc,
  RoomFurnitureItem,
  SocialUserSettings,
} from '../social/types';
import { Track } from '../sources/types';
import { SavedPlaylist } from '../storage/stores';
import { useTranslatedOtherMessages } from '../i18n/messageTranslator';
import { LanguageTranslateControl } from './LanguageTranslateControl';
import { VISUALIZER_PLUGINS } from '../visualizers/registry';
import { VisualizerQuality } from '../visualizers/types';
import { ErrorBoundary } from './ErrorBoundary';
import { SonicGenreChooser } from './SonicGenreChooser';
import { VisualizerStage } from './VisualizerStage';

export type MinimalStageMedia = 'visualizer' | 'images' | 'video';

interface ChameleonMinimalOverlayProps {
  brandName: string;
  activeTab: 'library' | 'jams' | 'visualizer' | 'images';
  onSwitchTab: (tab: 'library' | 'jams' | 'visualizer' | 'images') => void;
  onExitToFullUi: () => void;
  onCloseApp: () => void;
  socialSettings: SocialUserSettings;
  onUpdateSocialSettings: (patch: Partial<SocialUserSettings>) => void;

  // Audio & Queue
  engine: WebAudioEngine;
  audioSnap: AudioStateSnapshot;
  ytSnap: YouTubeDeckSnapshot;
  queueSnap: QueueSnapshot;
  currentTrack: Track | null;
  currentTrackAttachedMessage: string | null;
  showBlinkedMsg: boolean;
  effectivePlaying: boolean;
  timePos: { currentTime: number; duration: number };
  inActiveJam: boolean;
  onTogglePlayPause: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (sec: number) => void;
  onVolumeChange: (val: number) => void;
  onToggleMute: () => void;
  onSetPlayMode: (mode: PlayMode) => void;
  onSetRepeatMode: (mode: RepeatMode) => void;
  onSetLoopCount: (count: number) => void;
  onPlayTrack: (track: Track, list?: Track[]) => void;
  onPlayFromQueue?: (track: Track) => void;
  onGoToAlbum?: (track: Track) => void;
  onTrackContextMenu?: (e: React.MouseEvent, track: Track) => void;
  onRemoveTrackFromQueue?: (track: Track) => void;
  onClearQueue?: () => void;

  // Multi-Genre Sonic Chooser
  allowedTypes?: SpecificSonicTrackType[];
  useSonicTrueType?: boolean;
  sonicTypeCounts?: Partial<Record<SonicTrackType, number>>;
  onToggleAllowedType?: (type: SonicTrackType) => void;
  onResetAllowedTypes?: () => void;
  onToggleUseSonicTrueType?: () => void;

  // Playlists & Jams
  savedPlaylists: SavedPlaylist[];
  activeQueuePlaylistId: string | null;
  activeJam: JamRoomDoc | null;
  jamMessages: JamMessageDoc[];
  onUsePlaylistAsQueue: (playlist: SavedPlaylist) => void;

  // Online Users & Ad Space
  publicProfiles: PublicProfileDoc[];
  myUid: string | null;
  isUserOnline: boolean;
  adPlaying: boolean;
  videoAdMode: 'none' | 'playing' | 'full';
  onSignInRequest: () => void;
  onOpenProxyRoom: (profile?: PublicProfileDoc) => void;

  // Stage Media (Visualizer & Games / Images / Video)
  visualizerId: string;
  visualizerQuality: VisualizerQuality;
  furniture: RoomFurnitureItem[];
  avatarStyle: AvatarStyle;
  avatarColor: string;
  peekingProfile: PublicProfileDoc | null;
  onSelectVisualizer: (id: string) => void;
  onSelectQuality: (q: VisualizerQuality) => void;
  onEqBandChange: (idx: number, db: number) => void;
  onPresetSelect: (preset: EqPresetName) => void;
  onCrossfadeToggle: (enabled: boolean) => void;
  onCrossfadeSecondsChange: (sec: number) => void;
  onOpenAddToMenu: (track: Track, rect: DOMRect) => void;
  onUpdateFurniture: (items: RoomFurnitureItem[]) => void;
  onUpdateAvatar: (patch: { avatarStyle?: AvatarStyle; avatarColor?: string }) => void;
  onExitPeek: () => void;
  onPlayVisitorSong: (profile: PublicProfileDoc) => void;

  // Images & Videos for Stage Cycler
  imageCatalog: Track[];
  activeImage: Track | null;
  activeImageUrl: string | null;
  onOpenImage: (track: Track) => void;
  onPrevImage: () => void;
  onNextImage: () => void;
  onResolveImageUrl: (track: Track) => Promise<string | null>;
  videoCatalog: Track[];
  activeDirectVideoTrack: Track | null;
  onStageVideoModeChange?: (takingOverVideo: boolean) => void;
  videoDetached?: boolean;
  onToggleVideoDetached?: () => void;
  onPullGlassFullscreen?: () => void;
  fullscreenPullToken?: number;
  libraryViewLayout?: 'classic' | 'split';
  onSelectLayout?: (layout: 'classic' | 'split', exitCompact?: boolean) => void;
  onOpenSettings?: () => void;
}

const MODE_LABELS: Record<PlayMode, string> = {
  playlist: 'In Order',
  random: 'Shuffle All',
  sources: 'Checked Only',
};

const STAGE_MEDIA_ORDER: MinimalStageMedia[] = ['visualizer', 'images', 'video'];
const STAGE_MEDIA_LABELS: Record<MinimalStageMedia, string> = {
  visualizer: 'Visualizer & Games',
  images: 'Images',
  video: 'Video',
};

function formatClock(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function isInteractiveTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return Boolean(target.closest('button, input, select, textarea, a, [role="slider"]'));
}

function clampPos(x: number, y: number, w: number, h: number): { x: number; y: number } {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const maxX = Math.max(8, vw - Math.min(w, vw - 16) - 8);
  const maxY = Math.max(8, vh - Math.min(h, vh - 16) - 8);
  return {
    x: Math.max(8, Math.min(maxX, x)),
    y: Math.max(8, Math.min(maxY, y)),
  };
}

export function ChameleonMinimalOverlay({
  brandName,
  activeTab,
  onSwitchTab,
  onExitToFullUi,
  onCloseApp,
  socialSettings,
  onUpdateSocialSettings,
  engine,
  audioSnap,
  ytSnap,
  queueSnap,
  currentTrack,
  currentTrackAttachedMessage,
  showBlinkedMsg,
  effectivePlaying,
  timePos,
  inActiveJam,
  onTogglePlayPause,
  onPrev,
  onNext,
  onSeek,
  onVolumeChange,
  onToggleMute,
  onSetPlayMode,
  onSetRepeatMode,
  onSetLoopCount,
  onPlayTrack,
  onPlayFromQueue,
  onGoToAlbum,
  onTrackContextMenu,
  onRemoveTrackFromQueue,
  onClearQueue,
  allowedTypes = [],
  useSonicTrueType = true,
  sonicTypeCounts,
  onToggleAllowedType,
  onResetAllowedTypes,
  onToggleUseSonicTrueType,
  savedPlaylists,
  activeQueuePlaylistId,
  activeJam,
  jamMessages,
  onUsePlaylistAsQueue,
  publicProfiles,
  myUid,
  isUserOnline,
  adPlaying,
  videoAdMode,
  onSignInRequest,
  onOpenProxyRoom,
  visualizerId,
  visualizerQuality,
  furniture,
  avatarStyle,
  avatarColor,
  peekingProfile,
  onSelectVisualizer,
  onSelectQuality,
  onEqBandChange,
  onPresetSelect,
  onCrossfadeToggle,
  onCrossfadeSecondsChange,
  onOpenAddToMenu,
  onUpdateFurniture,
  onUpdateAvatar,
  onExitPeek,
  onPlayVisitorSong,
  imageCatalog,
  activeImage,
  activeImageUrl,
  onOpenImage,
  onPrevImage,
  onNextImage,
  onResolveImageUrl,
  videoCatalog,
  activeDirectVideoTrack,
  onStageVideoModeChange,
  videoDetached = false,
  onToggleVideoDetached,
  onPullGlassFullscreen,
  fullscreenPullToken = 0,
  libraryViewLayout = 'classic',
  onSelectLayout,
  onOpenSettings,
}: ChameleonMinimalOverlayProps) {
  const isSingleStageMode = activeTab === 'visualizer' || activeTab === 'images';
  const [stageMedia, setStageMedia] = useState<MinimalStageMedia>(
    activeTab === 'images' ? 'images' : 'visualizer'
  );
  const [jamPlaylistIdx, setJamPlaylistIdx] = useState<number>(() => {
    const idx = savedPlaylists.findIndex((p) => p.id === activeQueuePlaylistId);
    return idx >= 0 ? idx : 0;
  });
  const [scrubValue, setScrubValue] = useState<number | null>(null);
  const scrubRef = useRef<number | null>(null);

  // Image stage state
  const [stageImageUrl, setStageImageUrl] = useState<string | null>(activeImageUrl);
  const [imageZoomed, setImageZoomed] = useState(false);
  const [imageSlideshow, setImageSlideshow] = useState(false);

  // Video stage host
  const stageVideoHostRef = useRef<HTMLDivElement | null>(null);

  // Keep stageMedia synced when user toggles between visualizer and images tabs
  useEffect(() => {
    if (activeTab === 'images') {
      setStageMedia('images');
    } else if (activeTab === 'visualizer' && stageMedia === 'images') {
      setStageMedia('visualizer');
    }
  }, [activeTab]);

  // Keep jamPlaylistIdx clamped and synced to activeQueuePlaylistId when changed
  useEffect(() => {
    if (savedPlaylists.length === 0) {
      setJamPlaylistIdx(0);
      return;
    }
    if (activeQueuePlaylistId) {
      const idx = savedPlaylists.findIndex((p) => p.id === activeQueuePlaylistId);
      if (idx >= 0) {
        setJamPlaylistIdx(idx);
        return;
      }
    }
    setJamPlaylistIdx((prev) => Math.min(prev, Math.max(0, savedPlaylists.length - 1)));
  }, [savedPlaylists, activeQueuePlaylistId]);

  const activeJamPlaylist = savedPlaylists[jamPlaylistIdx] ?? savedPlaylists[0] ?? null;

  // Notify parent whether this single-window Stage owns the native <video> DOM element
  const ownsVideoElement = isSingleStageMode && stageMedia === 'video' && !videoDetached;
  useEffect(() => {
    onStageVideoModeChange?.(ownsVideoElement);
    return () => {
      onStageVideoModeChange?.(false);
    };
  }, [ownsVideoElement, onStageVideoModeChange]);

  // Mount active/background HTMLVideoElement into single-window Stage when viewing Video
  const isBgVideo = audioSnap.bgVideoActive;
  const directVideoActive = isBgVideo || (audioSnap.hasVideo && !(ytSnap.active && !ytSnap.backgroundVisualOnly));
  useEffect(() => {
    const host = stageVideoHostRef.current;
    if (!host) return;
    if (!ownsVideoElement || !directVideoActive) {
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
  }, [ownsVideoElement, directVideoActive, isBgVideo, engine, currentTrack?.id, activeDirectVideoTrack?.id]);

  // Auto-open/resolve first image when switching Stage to Images
  const displayImage = activeImage ?? imageCatalog[0] ?? null;
  useEffect(() => {
    if (activeImage && activeImageUrl) {
      setStageImageUrl(activeImageUrl);
      return;
    }
    if (!isSingleStageMode || stageMedia !== 'images' || !displayImage) return;
    if (displayImage.artworkUrl) {
      setStageImageUrl(displayImage.artworkUrl);
      return;
    }
    let cancelled = false;
    void onResolveImageUrl(displayImage).then((url) => {
      if (!cancelled && url) setStageImageUrl(url);
    });
    return () => {
      cancelled = true;
    };
  }, [isSingleStageMode, stageMedia, displayImage, activeImage, activeImageUrl, onResolveImageUrl]);

  // Slideshow timer inside single-window Images stage
  useEffect(() => {
    if (!isSingleStageMode || stageMedia !== 'images' || !imageSlideshow || imageCatalog.length <= 1) {
      return;
    }
    const id = window.setInterval(() => {
      if (activeImage) {
        onNextImage();
      } else if (imageCatalog[0]) {
        onOpenImage(imageCatalog[0]);
      }
    }, 4500);
    return () => window.clearInterval(id);
  }, [isSingleStageMode, stageMedia, imageSlideshow, imageCatalog, activeImage, onNextImage, onOpenImage]);

  // Opposite-side movable floater positions (Left & Right) + Single-window Stage position
  const LEFT_W = 360;
  const RIGHT_W = 296;
  const PANEL_H = 630;
  const STAGE_W = typeof window !== 'undefined' ? Math.min(940, window.innerWidth - 32) : 900;
  const STAGE_H = typeof window !== 'undefined' ? Math.min(640, window.innerHeight - 36) : 600;

  const computeOppositeSidePositions = useCallback(() => {
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
    const pad = 16;
    const effectiveH = Math.min(PANEL_H, Math.max(300, vh - 36));
    const centeredY = Math.max(pad, Math.round((vh - effectiveH) / 2));
    const leftX = pad;
    const rightX = Math.max(
      leftX + LEFT_W + 16 <= vw - RIGHT_W - pad ? vw - RIGHT_W - pad : pad,
      vw - RIGHT_W - pad
    );
    return {
      left: clampPos(leftX, centeredY, LEFT_W, effectiveH),
      right: clampPos(rightX, centeredY, RIGHT_W, effectiveH),
    };
  }, []);

  const leftCustomDraggedRef = useRef(false);
  const rightCustomDraggedRef = useRef(false);

  const [leftPos, setLeftPos] = useState<{ x: number; y: number }>(() => computeOppositeSidePositions().left);
  const [rightPos, setRightPos] = useState<{ x: number; y: number }>(() => computeOppositeSidePositions().right);
  const [stagePos, setStagePos] = useState<{ x: number; y: number }>(() => {
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
    return {
      x: Math.max(16, Math.round((vw - Math.min(920, vw - 32)) / 2)),
      y: Math.max(16, Math.round((vh - Math.min(640, vh - 36)) / 2)),
    };
  });

  const dockFloatersOppositeSides = useCallback(
    (forceBoth: boolean) => {
      const opp = computeOppositeSidePositions();
      if (forceBoth) {
        leftCustomDraggedRef.current = false;
        rightCustomDraggedRef.current = false;
      }
      setLeftPos((p) => (forceBoth || !leftCustomDraggedRef.current ? opp.left : clampPos(p.x, p.y, LEFT_W, PANEL_H)));
      setRightPos((p) => (forceBoth || !rightCustomDraggedRef.current ? opp.right : clampPos(p.x, p.y, RIGHT_W, PANEL_H)));
    },
    [computeOppositeSidePositions]
  );

  // Keep opposite-side floaters pinned cleanly to far-left and far-right on window resize & fullscreen transitions
  useEffect(() => {
    const onResize = () => {
      dockFloatersOppositeSides(false);
      setStagePos((p) =>
        clampPos(
          p.x,
          p.y,
          Math.min(920, window.innerWidth - 32),
          Math.min(640, window.innerHeight - 36)
        )
      );
    };
    const onFsChange = () => {
      dockFloatersOppositeSides(true);
    };
    window.addEventListener('resize', onResize);
    document.addEventListener('fullscreenchange', onFsChange);
    const t1 = window.setTimeout(() => dockFloatersOppositeSides(false), 120);
    const t2 = window.setTimeout(() => dockFloatersOppositeSides(false), 320);
    return () => {
      window.removeEventListener('resize', onResize);
      document.removeEventListener('fullscreenchange', onFsChange);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [dockFloatersOppositeSides]);

  // Whenever Glass pulls to Full Screen, re-dock both floaters onto opposite sides of the window
  useEffect(() => {
    if (fullscreenPullToken <= 0) return;
    dockFloatersOppositeSides(true);
    const t1 = window.setTimeout(() => dockFloatersOppositeSides(true), 120);
    const t2 = window.setTimeout(() => dockFloatersOppositeSides(true), 320);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [fullscreenPullToken, dockFloatersOppositeSides]);

  // Generic click-and-drag hook helper
  const dragRef = useRef<{
    panel: 'left' | 'right' | 'stage';
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    w: number;
    h: number;
    moved: boolean;
  } | null>(null);
  const lastDragEndedAtRef = useRef<number>(0);

  const startPanelDrag = useCallback(
    (panel: 'left' | 'right' | 'stage', e: React.PointerEvent<HTMLElement>) => {
      if (e.button !== 0 || isInteractiveTarget(e.target)) return;
      e.preventDefault();
      (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
      const origin = panel === 'left' ? leftPos : panel === 'right' ? rightPos : stagePos;
      const w =
        panel === 'left'
          ? LEFT_W
          : panel === 'right'
            ? RIGHT_W
            : Math.min(920, window.innerWidth - 32);
      const h =
        panel === 'stage' ? Math.min(640, window.innerHeight - 36) : PANEL_H;
      dragRef.current = {
        panel,
        startX: e.clientX,
        startY: e.clientY,
        origX: origin.x,
        origY: origin.y,
        w,
        h,
        moved: false,
      };
    },
    [leftPos, rightPos, stagePos]
  );

  const movePanelDrag = useCallback((e: React.PointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
      drag.moved = true;
    }
    const next = clampPos(
      drag.origX + dx,
      drag.origY + dy,
      drag.w,
      drag.h
    );
    if (drag.panel === 'left') {
      if (drag.moved) leftCustomDraggedRef.current = true;
      setLeftPos(next);
    } else if (drag.panel === 'right') {
      if (drag.moved) rightCustomDraggedRef.current = true;
      setRightPos(next);
    } else {
      setStagePos(next);
    }
  }, []);

  const endPanelDrag = useCallback((e: React.PointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    if (drag.moved) {
      lastDragEndedAtRef.current = Date.now();
    }
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture?.(e.pointerId);
    } catch {
      // Ignore release errors
    }
    dragRef.current = null;
  }, []);

  // Double-click any edge of a floating panel to send it flush to that closest edge of the monitor/viewport
  const snapPanelToEdge = useCallback(
    (
      panel: 'left' | 'right' | 'stage',
      edge: 'left' | 'right' | 'top' | 'bottom',
      e: React.MouseEvent<HTMLDivElement>
    ) => {
      e.preventDefault();
      e.stopPropagation();
      const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
      const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
      const panelEl = e.currentTarget.parentElement;
      const rect = panelEl?.getBoundingClientRect();
      const w =
        rect?.width ||
        (panel === 'left'
          ? Math.min(LEFT_W, vw - 24)
          : panel === 'right'
            ? Math.min(RIGHT_W, vw - 24)
            : Math.min(920, vw - 24));
      const h =
        rect?.height || (panel === 'stage' ? Math.min(640, vh - 32) : Math.min(PANEL_H, vh - 36));
      const pad = 8;

      const applySnap = (prev: { x: number; y: number }) => {
        const next = { ...prev };
        if (edge === 'left') next.x = pad;
        else if (edge === 'right') next.x = Math.max(pad, Math.round(vw - w - pad));
        else if (edge === 'top') next.y = pad;
        else if (edge === 'bottom') next.y = Math.max(pad, Math.round(vh - h - pad));
        return clampPos(next.x, next.y, w, h);
      };

      if (panel === 'left') setLeftPos(applySnap);
      else if (panel === 'right') setRightPos(applySnap);
      else setStagePos(applySnap);
    },
    []
  );

  const renderPanelEdgeSnappers = (panel: 'left' | 'right' | 'stage') => (
    <>
      <div
        data-panel-edge-snap="true"
        onDoubleClick={(e) => snapPanelToEdge(panel, 'left', e)}
        className="absolute inset-y-2 left-0 w-2 z-20 cursor-ew-resize hover:bg-[#E08E45]/70 transition-colors"
        title="Double-click edge to snap window to Left screen edge"
      />
      <div
        data-panel-edge-snap="true"
        onDoubleClick={(e) => snapPanelToEdge(panel, 'right', e)}
        className="absolute inset-y-2 right-0 w-2 z-20 cursor-ew-resize hover:bg-[#E08E45]/70 transition-colors"
        title="Double-click edge to snap window to Right screen edge"
      />
      <div
        data-panel-edge-snap="true"
        onDoubleClick={(e) => snapPanelToEdge(panel, 'top', e)}
        className="absolute inset-x-2 top-0 h-2 z-20 cursor-ns-resize hover:bg-[#E08E45]/70 transition-colors"
        title="Double-click edge to snap window to Top screen edge"
      />
      <div
        data-panel-edge-snap="true"
        onDoubleClick={(e) => snapPanelToEdge(panel, 'bottom', e)}
        className="absolute inset-x-2 bottom-0 h-2 z-20 cursor-ns-resize hover:bg-[#E08E45]/70 transition-colors"
        title="Double-click edge to snap window to Bottom screen edge"
      />
    </>
  );

  // Double-click anywhere on floating windows (headers or non-interactive surfaces) returns to Full UI
  // with Chameleon & Pass-Through cleanly turned off (ignored right after dragging a panel)
  const handleDoubleClickToFullUi = useCallback(
    (e: React.MouseEvent) => {
      if (Date.now() - lastDragEndedAtRef.current < 350) return;
      if (isInteractiveTarget(e.target)) return;
      const target = e.target as HTMLElement | null;
      if (
        target?.closest(
          '[data-panel-edge-snap="true"], [data-window-edge-rail="true"], [data-no-dblclick-exit="true"]'
        )
      ) {
        return;
      }
      e.stopPropagation();
      onExitToFullUi();
    },
    [onExitToFullUi]
  );

  // Online roster & Ad logic (identical truth table to LibraryView)
  const onlineRoster = useMemo(() => {
    return publicProfiles
      .filter((p) => isProfileOnline(p))
      .sort((a, b) => {
        if (a.uid === myUid) return -1;
        if (b.uid === myUid) return 1;
        return (b.lastSeenMs ?? 0) - (a.lastSeenMs ?? 0);
      });
  }, [publicProfiles, myUid]);

  const otherOnlineUsers = useMemo(
    () => onlineRoster.filter((p) => p.uid !== myUid),
    [onlineRoster, myUid]
  );

  const showUsersInAdSpace = isUserOnline && otherOnlineUsers.length > 0 && !adPlaying;
  const showRightAdPanel = videoAdMode !== 'full';

  const latestJamMsgList = useMemo(
    () => (jamMessages.length > 0 ? [jamMessages[jamMessages.length - 1]] : []),
    [jamMessages]
  );
  const { translatedById: latestJamTranslations } = useTranslatedOtherMessages(latestJamMsgList, {
    enabled: Boolean(socialSettings.translateMessagesEnabled),
    targetLang: socialSettings.uiLanguage ?? 'en',
    myUid,
  });

  // Playlist cycling for Jams mode
  const cycleJamPlaylist = (delta: number) => {
    if (savedPlaylists.length === 0) return;
    setJamPlaylistIdx((prev) => (prev + delta + savedPlaylists.length) % savedPlaylists.length);
  };

  // Stage media mode cycling (Visualizer & Games <-> Images <-> Video)
  const cycleStageMedia = (delta: number) => {
    setStageMedia((prev) => {
      const idx = STAGE_MEDIA_ORDER.indexOf(prev);
      const next = STAGE_MEDIA_ORDER[(idx + delta + STAGE_MEDIA_ORDER.length) % STAGE_MEDIA_ORDER.length];
      if (next === 'images') onSwitchTab('images');
      else if (next === 'visualizer') onSwitchTab('visualizer');
      return next;
    });
  };

  // Visualizer & Games cycling
  const activeVizIdx = Math.max(
    0,
    VISUALIZER_PLUGINS.findIndex((p) => p.id === visualizerId)
  );
  const activeVizMeta = VISUALIZER_PLUGINS[activeVizIdx] ?? VISUALIZER_PLUGINS[0];
  const cycleVisualizer = (delta: number) => {
    if (VISUALIZER_PLUGINS.length === 0) return;
    const nextIdx = (activeVizIdx + delta + VISUALIZER_PLUGINS.length) % VISUALIZER_PLUGINS.length;
    onSelectVisualizer(VISUALIZER_PLUGINS[nextIdx].id);
  };

  // Video track cycling inside Stage -> Video
  const activeVideoRefTrack = activeDirectVideoTrack ?? currentTrack;
  const activeVideoCatalogIdx = useMemo(() => {
    if (!activeVideoRefTrack) return -1;
    return videoCatalog.findIndex((v) => v.id === activeVideoRefTrack.id);
  }, [videoCatalog, activeVideoRefTrack]);

  const cycleVideoTrack = (delta: number) => {
    if (videoCatalog.length === 0) return;
    const base = activeVideoCatalogIdx >= 0 ? activeVideoCatalogIdx : 0;
    const nextIdx = (base + delta + videoCatalog.length) % videoCatalog.length;
    onPlayTrack(videoCatalog[nextIdx], videoCatalog);
  };

  // Image track cycling inside Stage -> Images
  const displayImageIndex = displayImage
    ? imageCatalog.findIndex((img) => img.id === displayImage.id)
    : -1;
  const handleStagePrevImage = () => {
    if (activeImage) {
      onPrevImage();
    } else if (imageCatalog.length > 0) {
      const nextIdx = (Math.max(0, displayImageIndex) - 1 + imageCatalog.length) % imageCatalog.length;
      onOpenImage(imageCatalog[nextIdx]);
    }
  };
  const handleStageNextImage = () => {
    if (activeImage) {
      onNextImage();
    } else if (imageCatalog.length > 0) {
      const nextIdx = (Math.max(0, displayImageIndex) + 1) % imageCatalog.length;
      onOpenImage(imageCatalog[nextIdx]);
    }
  };

  const progressValue =
    timePos.duration > 0
      ? Math.min(1000, Math.round((timePos.currentTime / timePos.duration) * 1000))
      : 0;

  const panelBgAlpha = Math.max(0.46, Math.min(0.94, socialSettings.chameleonOpacity + 0.14));
  const panelStyle: React.CSSProperties = {
    backgroundColor: `rgba(var(--theme-rail-rgb), ${panelBgAlpha})`,
  };

  const videoIsPlaying = isBgVideo ? audioSnap.bgVideoPlaying : audioSnap.playing;
  const videoIsMuted = isBgVideo ? audioSnap.bgVideoMuted : audioSnap.videoMuted || audioSnap.muted;

  return (
    <div
      className="fixed inset-0 z-30 overflow-hidden select-none pointer-events-none"
    >
      {/* DUAL OPPOSITE-SIDE MOVABLE PANELS: LIBRARY & JAMS */}
      {!isSingleStageMode && (
        <>
          {/* LEFT MOVABLE PANEL: Queue (Library) OR Jam Playlist with Arrows (Jams) + Play, Play Mode & Loop Controls */}
          <section
            aria-label={activeTab === 'jams' ? 'Jam Playlist and Controls' : 'Queue and Controls'}
            data-glass-interactive="true"
            onDoubleClick={handleDoubleClickToFullUi}
            style={{
              ...panelStyle,
              left: leftPos.x,
              top: leftPos.y,
              width: `min(${LEFT_W}px, calc(100vw - 24px))`,
              maxHeight: 'calc(100dvh - 36px)',
            }}
            className="fixed pointer-events-auto rounded-2xl border border-[#E08E45]/45 fazer-chameleon-panel flex flex-col overflow-hidden text-xs"
          >
            {renderPanelEdgeSnappers('left')}
            {/* Draggable Header Bar (Double-click -> Full UI without Chameleon) */}
            <div
              onPointerDown={(e) => startPanelDrag('left', e)}
              onPointerMove={movePanelDrag}
              onPointerUp={endPanelDrag}
              onPointerCancel={endPanelDrag}
              onDoubleClick={handleDoubleClickToFullUi}
              className="px-3 py-2.5 border-b border-white/[0.1] bg-black/45 flex items-center justify-between gap-2 cursor-grab active:cursor-grabbing shrink-0"
              title="Drag to move panel · Double-click to return to Full UI"
            >
              <div className="flex items-center gap-1.5 min-w-0">
                <GripHorizontal className="w-3.5 h-3.5 text-[#E08E45] shrink-0" />
                <button
                  type="button"
                  onClick={onCloseApp}
                  className="font-display font-bold text-xs tracking-tight text-[#F3F4F6] hover:text-[#E08E45] transition-colors shrink-0"
                  title={`Click ${brandName} to close`}
                >
                  {brandName}
                </button>
                {socialSettings.chameleonClickThrough && (
                  <button
                    type="button"
                    onClick={() => onUpdateSocialSettings({ chameleonClickThrough: false })}
                    className="px-1.5 py-0.5 rounded bg-[#22D3EE] text-[#081018] text-[10px] font-semibold hover:bg-[#67E8F9] transition-colors whitespace-nowrap"
                    title="Pass-Through is active on open glass — click to turn Pass-Through off (or press Alt+Shift+G)"
                  >
                    Pass-Through: On
                  </button>
                )}
              </div>

              {/* Context Switcher (Only Library, Jams, Stage — Sources & Dossier are Full UI only) */}
              <div className="inline-flex items-center rounded-lg bg-black/55 border border-white/10 p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => onSwitchTab('library')}
                  className={`px-2 py-0.5 rounded inline-flex items-center gap-1 transition-colors ${
                    activeTab === 'library'
                      ? 'bg-[#E08E45] text-[#0B0C0E] font-semibold'
                      : 'text-[#D1D5DB] hover:text-white'
                  }`}
                  title="Queue + Controls (Dual Panels)"
                >
                  <Library className="w-3 h-3" />
                  <span>Library</span>
                </button>
                <button
                  type="button"
                  onClick={() => onSwitchTab('jams')}
                  className={`px-2 py-0.5 rounded inline-flex items-center gap-1 transition-colors ${
                    activeTab === 'jams'
                      ? 'bg-[#E08E45] text-[#0B0C0E] font-semibold'
                      : 'text-[#D1D5DB] hover:text-white'
                  }`}
                  title="Jam Playlist + Controls (Dual Panels)"
                >
                  <Radio className="w-3 h-3" />
                  <span>Jams</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setStageMedia('visualizer');
                    onSwitchTab('visualizer');
                  }}
                  className="px-2 py-0.5 rounded inline-flex items-center gap-1 text-[#D1D5DB] hover:text-white transition-colors"
                  title="Single-Window Visualizer, Games, Images & Video"
                >
                  <Sparkles className="w-3 h-3 text-[#E08E45]" />
                  <span>Stage</span>
                </button>
              </div>
            </div>

            {/* Prominent Now Playing Hero Header (always unmistakably legible in Glass HUD) */}
            <div
              onContextMenu={(e) => {
                if (!currentTrack) return;
                if (onTrackContextMenu) {
                  onTrackContextMenu(e, currentTrack);
                  return;
                }
                if (!onGoToAlbum) return;
                e.preventDefault();
                e.stopPropagation();
                onGoToAlbum(currentTrack);
              }}
              title={
                currentTrack
                  ? 'Currently playing — right-click for track actions & playlists'
                  : 'No track loaded'
              }
              className="px-3.5 py-3 border-b border-white/[0.1] bg-gradient-to-b from-[#E08E45]/[0.14] via-[#10131A]/85 to-[#0B0D13]/92 space-y-2.5 shrink-0"
            >
              <div className="flex items-start gap-3">
                {/* Artwork / Live Disc Emblem */}
                <div className="relative w-12 h-12 rounded-xl overflow-hidden bg-[#141822] border border-white/[0.14] shrink-0 flex items-center justify-center shadow-inner">
                  {currentTrack?.artworkUrl ? (
                    <img
                      src={currentTrack.artworkUrl}
                      alt={currentTrack.title}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <Disc3
                      className={`w-6 h-6 text-[#E08E45] ${effectivePlaying ? 'animate-spin' : ''}`}
                      style={effectivePlaying ? { animationDuration: '8s' } : undefined}
                    />
                  )}
                  {effectivePlaying && (
                    <div
                      className="absolute bottom-1 right-1 flex items-end gap-[2px] h-2.5 px-1 py-0.5 rounded bg-black/75"
                      aria-hidden="true"
                    >
                      <span className="w-[2px] h-full bg-[#E08E45] rounded-full fazer-eq-bar" />
                      <span className="w-[2px] h-full bg-[#E08E45] rounded-full fazer-eq-bar fazer-eq-bar-delay-1" />
                      <span className="w-[2px] h-full bg-[#E08E45] rounded-full fazer-eq-bar fazer-eq-bar-delay-2" />
                    </div>
                  )}
                </div>

                {/* Bold Track Title + Artist / Album Metadata */}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#E08E45] font-semibold">
                      {currentTrack ? (effectivePlaying ? 'Now Playing' : 'Paused') : 'Standby'}
                    </span>
                    <span className="font-mono text-[11px] tabular-nums text-[#D1D5DB] shrink-0">
                      {formatClock(
                        scrubValue !== null && timePos.duration > 0
                          ? (scrubValue / 1000) * timePos.duration
                          : timePos.currentTime
                      )}{' '}
                      <span className="text-[#6B7280]">/</span>{' '}
                      {currentTrack?.isLiveStream ? 'LIVE' : formatClock(timePos.duration)}
                    </span>
                  </div>
                  <div
                    className={`mt-0.5 text-[15px] leading-snug font-display font-bold line-clamp-2 tracking-[-0.01em] transition-colors ${
                      showBlinkedMsg && currentTrackAttachedMessage
                        ? 'text-[#F5CFA0]'
                        : 'text-white'
                    }`}
                  >
                    {currentTrack
                      ? showBlinkedMsg && currentTrackAttachedMessage
                        ? `“${currentTrackAttachedMessage}”`
                        : currentTrack.title
                      : 'Nothing Playing'}
                  </div>
                  <div className="mt-0.5 text-[12px] text-[#CBD5E1] truncate">
                    {currentTrack ? (
                      <>
                        <span>{currentTrack.artist}</span>
                        {currentTrack.album && (
                          <>
                            <span className="text-[#6B7280] mx-1.5">·</span>
                            <span className="text-[#9CA3AF]">{currentTrack.album}</span>
                          </>
                        )}
                      </>
                    ) : (
                      <span className="text-[#9CA3AF]">Pick a track or double-click header for Full UI</span>
                    )}
                  </div>
                </div>
              </div>

              {/* Integrated Precision Seek Scrubber */}
              <input
                type="range"
                min={0}
                max={1000}
                step={1}
                value={scrubValue ?? progressValue}
                disabled={!currentTrack || Boolean(currentTrack.isLiveStream) || timePos.duration <= 0}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  scrubRef.current = v;
                  setScrubValue(v);
                  if (timePos.duration > 0) {
                    onSeek((v / 1000) * timePos.duration);
                  }
                }}
                onPointerUp={() => {
                  if (scrubRef.current !== null && timePos.duration > 0) {
                    const sec = (scrubRef.current / 1000) * timePos.duration;
                    scrubRef.current = null;
                    setScrubValue(null);
                    onSeek(sec);
                  }
                }}
                className="studio-slider w-full"
                aria-label="Playback position"
              />
            </div>

            {/* List Body: Queue in Library Mode OR Jamming Playlist with Stream-Style Arrows in Jams Mode */}
            {activeTab === 'jams' ? (
              <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
                {/* Stream-Style Back/Forward Playlist Arrow Switcher */}
                <div className="px-3 py-2 border-b border-white/[0.08] bg-black/30 space-y-1.5 shrink-0">
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-[10px] font-mono uppercase tracking-wider text-[#E08E45] truncate">
                      {activeJam ? `Jamming · ${activeJam.title}` : 'Jam Playlist Deck'}
                    </span>
                    {activeJamPlaylist && (
                      <button
                        type="button"
                        onClick={() => onUsePlaylistAsQueue(activeJamPlaylist)}
                        className="px-2 py-0.5 rounded-md bg-[#E08E45]/20 border border-[#E08E45]/50 text-[10px] font-semibold text-[#F5CFA0] hover:bg-[#E08E45] hover:text-[#0B0C0E] transition-colors whitespace-nowrap"
                        title="Load this playlist as your active Jam queue"
                      >
                        Jam This List
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => cycleJamPlaylist(-1)}
                      disabled={savedPlaylists.length <= 1}
                      className="p-1.5 rounded-lg bg-black/55 border border-white/12 text-[#E5E7EB] hover:text-white hover:border-[#E08E45]/60 disabled:opacity-35 transition-colors shrink-0"
                      title="Previous playlist"
                      aria-label="Previous playlist"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <div className="flex-1 min-w-0 px-2.5 py-1 rounded-lg bg-black/55 border border-white/12 text-center">
                      <div className="text-xs font-semibold text-[#F3F4F6] truncate">
                        {activeJamPlaylist ? activeJamPlaylist.name : 'No Playlists'}
                      </div>
                      <div className="text-[10px] font-mono tabular-nums text-[#9CA3AF]">
                        {activeJamPlaylist
                          ? `${activeJamPlaylist.tracks.length} tracks · ${jamPlaylistIdx + 1}/${savedPlaylists.length}`
                          : 'Create playlists in Full UI'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => cycleJamPlaylist(1)}
                      disabled={savedPlaylists.length <= 1}
                      className="p-1.5 rounded-lg bg-black/55 border border-white/12 text-[#E5E7EB] hover:text-white hover:border-[#E08E45]/60 disabled:opacity-35 transition-colors shrink-0"
                      title="Next playlist"
                      aria-label="Next playlist"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {jamMessages.length > 0 && (() => {
                    const lastMsg = jamMessages[jamMessages.length - 1];
                    const tr = socialSettings.translateMessagesEnabled
                      ? latestJamTranslations[lastMsg.id]
                      : undefined;
                    return (
                      <div className="text-[11px] text-[#D1D5DB] truncate bg-black/35 rounded px-2 py-1 border border-white/[0.06]">
                        <span className="text-[#E08E45] font-medium">
                          {lastMsg.authorName}:
                        </span>{' '}
                        {tr?.translatedText || lastMsg.text}
                      </div>
                    );
                  })()}
                </div>

                {/* Selected Playlist Tracks */}
                <div className="flex-1 min-h-0 overflow-y-auto px-2 py-2 space-y-0.5 max-h-[215px]">
                  {!activeJamPlaylist || activeJamPlaylist.tracks.length === 0 ? (
                    <div className="text-center py-8 px-3 text-[11px] text-[#9CA3AF]">
                      {activeJamPlaylist
                        ? `"${activeJamPlaylist.name}" has no tracks yet. Switch playlists with ‹ › or double-click header for Full UI.`
                        : 'No playlists available yet.'}
                    </div>
                  ) : (
                    activeJamPlaylist.tracks.map((track, idx) => {
                      const isCurrent = currentTrack?.id === track.id;
                      return (
                        <button
                          key={`${activeJamPlaylist.id}-${track.id}-${idx}`}
                          type="button"
                          onClick={() => onPlayTrack(track, activeJamPlaylist.tracks)}
                          onContextMenu={(e) => {
                            if (onTrackContextMenu) {
                              onTrackContextMenu(e, track);
                              return;
                            }
                            if (!onGoToAlbum) return;
                            e.preventDefault();
                            e.stopPropagation();
                            onGoToAlbum(track);
                          }}
                          title="Click to play · Right-click for actions & Remove"
                          className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left transition-colors ${
                            isCurrent
                              ? 'bg-[#E08E45]/20 border border-[#E08E45]/55 text-white'
                              : 'hover:bg-white/[0.07] text-[#E5E7EB] border border-transparent'
                          }`}
                        >
                          <span className="w-4 font-mono text-[10px] tabular-nums text-[#9CA3AF] shrink-0">
                            {idx + 1}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-medium truncate">{track.title}</div>
                            <div className="text-[10px] text-[#9CA3AF] truncate">{track.artist}</div>
                          </div>
                          {isCurrent && (
                            <span className="text-[9px] font-mono uppercase text-[#E08E45] shrink-0">
                              Live
                            </span>
                          )}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            ) : (
              /* Library Mode: Up Next & Recent Play Queue (Right-click or click × to remove) */
              <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
                <div className="px-3.5 py-1.5 border-b border-white/[0.08] bg-black/30 flex items-center justify-between gap-2 text-[11px] shrink-0">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-display font-semibold text-[#E5E7EB]">Up Next</span>
                    <span className="font-mono text-[10px] tabular-nums text-[#9CA3AF]">
                      {queueSnap.upNext.length}
                    </span>
                  </div>
                  {onClearQueue && queueSnap.upNext.length > 0 && (
                    <button
                      type="button"
                      onClick={onClearQueue}
                      className="text-[10px] font-medium text-[#9CA3AF] hover:text-red-300 transition-colors whitespace-nowrap"
                      title="Clear upcoming queue"
                    >
                      Clear Queue
                    </button>
                  )}
                </div>
                <div className="flex-1 min-h-0 overflow-y-auto px-2 py-1.5 space-y-0.5 max-h-[225px]">
                  {queueSnap.upNext.length === 0 && queueSnap.past.length === 0 ? (
                    <div className="text-center py-7 px-3 text-[11px] text-[#9CA3AF]">
                      Queue is empty. Pick a genre below or double-click header for Full UI.
                    </div>
                  ) : (
                    <>
                      {queueSnap.upNext.slice(0, 50).map((t, idx) => (
                        <div
                          key={`up-${t.id}-${idx}`}
                          onMouseDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            (onPlayFromQueue ?? onPlayTrack)(t);
                          }}
                          onContextMenu={(e) => {
                            if (onTrackContextMenu) {
                              onTrackContextMenu(e, t);
                              return;
                            }
                            if (!onGoToAlbum) return;
                            e.preventDefault();
                            e.stopPropagation();
                            onGoToAlbum(t);
                          }}
                          title="Click to play · Right-click for menu & Remove from Queue"
                          className="group w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left hover:bg-[#E08E45]/12 hover:border-white/10 active:bg-[#E08E45]/20 transition-colors cursor-pointer"
                        >
                          <span className="w-5 h-5 flex items-center justify-center shrink-0">
                            <span className="font-mono text-[10px] tabular-nums text-[#6B7280] group-hover:hidden">
                              {idx + 1}
                            </span>
                            <Play className="w-3 h-3 text-[#E08E45] fill-current hidden group-hover:block" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-medium text-[#F3F4F6] group-hover:text-white truncate">
                              {t.title}
                            </div>
                            <div className="text-[10px] text-[#9CA3AF] truncate">{t.artist}</div>
                          </div>
                          {onRemoveTrackFromQueue && (
                            <button
                              type="button"
                              onMouseDown={(e) => e.stopPropagation()}
                              onClick={(e) => {
                                e.stopPropagation();
                                onRemoveTrackFromQueue(t);
                              }}
                              className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 rounded-md text-[#9CA3AF] hover:text-red-300 hover:bg-red-500/15 transition-all shrink-0"
                              title={`Remove "${t.title}" from queue`}
                              aria-label={`Remove ${t.title} from queue`}
                            >
                              <X className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      ))}

                      {queueSnap.past.length > 0 && (
                        <div className="pt-2 mt-1 border-t border-white/[0.06] space-y-0.5">
                          <div className="px-2.5 text-[10px] font-mono uppercase tracking-wider text-[#6B7280]">
                            Recently Played
                          </div>
                          {queueSnap.past.slice(-3).map((t, i) => (
                            <div
                              key={`hist-${t.id}-${i}`}
                              onMouseDown={(e) => e.stopPropagation()}
                              onClick={(e) => {
                                e.stopPropagation();
                                (onPlayFromQueue ?? onPlayTrack)(t);
                              }}
                              onContextMenu={(e) => {
                                if (onTrackContextMenu) {
                                  onTrackContextMenu(e, t);
                                  return;
                                }
                                if (!onGoToAlbum) return;
                                e.preventDefault();
                                e.stopPropagation();
                                onGoToAlbum(t);
                              }}
                              title="Click to replay · Right-click for menu & Remove"
                              className="group w-full flex items-center gap-2 px-2.5 py-1 rounded-md text-left hover:bg-[#E08E45]/12 transition-colors opacity-75 hover:opacity-100 cursor-pointer"
                            >
                              <Play className="w-2.5 h-2.5 text-[#E08E45] fill-current opacity-60 group-hover:opacity-100 shrink-0" />
                              <div className="min-w-0 flex-1">
                                <div className="text-[11px] text-[#D1D5DB] group-hover:text-white truncate">{t.title}</div>
                                <div className="text-[10px] text-[#9CA3AF] truncate">{t.artist}</div>
                              </div>
                              {onRemoveTrackFromQueue && (
                                <button
                                  type="button"
                                  onMouseDown={(e) => e.stopPropagation()}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onRemoveTrackFromQueue(t);
                                  }}
                                  className="opacity-0 group-hover:opacity-100 p-1 rounded text-[#9CA3AF] hover:text-red-300 hover:bg-red-500/15 transition-all shrink-0"
                                  title={`Remove "${t.title}" from history`}
                                  aria-label={`Remove ${t.title} from history`}
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </>
                  )}
                </div>

                {/* Queue Fade On/Off Toggle Bar directly below queue */}
                <div className="px-3.5 py-1.5 border-t border-white/[0.08] bg-black/40 flex items-center justify-between gap-2 text-[11px] shrink-0">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <AudioWaveform className={`w-3.5 h-3.5 shrink-0 ${audioSnap.crossfadeEnabled ? 'text-[#E08E45]' : 'text-[#6B7280]'}`} />
                    <span className="font-medium text-[#D1D5DB] truncate">Fade</span>
                    <span className="font-mono text-[10px] tabular-nums text-[#9CA3AF]">
                      {audioSnap.crossfadeEnabled
                        ? audioSnap.crossfadeSeconds <= 0
                          ? '0s'
                          : `${audioSnap.crossfadeSeconds}s`
                        : 'Instant'}
                    </span>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={audioSnap.crossfadeEnabled}
                    onMouseDown={(e) => e.stopPropagation()}
                    onClick={() => onCrossfadeToggle(!audioSnap.crossfadeEnabled)}
                    className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold border transition-colors ${
                      audioSnap.crossfadeEnabled
                        ? 'bg-[#E08E45]/20 border-[#E08E45]/60 text-[#F5CFA0]'
                        : 'bg-white/[0.05] border-white/10 text-[#9CA3AF] hover:text-white'
                    }`}
                    title={
                      audioSnap.crossfadeEnabled
                        ? `Fade ON (${audioSnap.crossfadeSeconds}s) — click to turn OFF for instant skipping`
                        : 'Fade OFF (instant skip) — click to turn Fade ON'
                    }
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        audioSnap.crossfadeEnabled ? 'bg-[#E08E45]' : 'bg-[#6B7280]'
                      }`}
                    />
                    <span>{audioSnap.crossfadeEnabled ? 'ON' : 'OFF'}</span>
                  </button>
                </div>
              </div>
            )}

            {/* Pinned Studio Transport, Multi-Genre Chooser, Play Mode & Loop Controls Deck */}
            <div className="p-3 border-t border-white/[0.12] bg-[#090B10]/94 space-y-2.5 shrink-0">
              {/* Transport + Precision Volume */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={onPrev}
                    className="p-2 rounded-lg bg-white/[0.07] hover:bg-white/[0.15] text-[#F3F4F6] transition-colors"
                    aria-label="Previous"
                    title="Previous track"
                  >
                    <SkipBack className="w-3.5 h-3.5 fill-current" />
                  </button>
                  <button
                    type="button"
                    onClick={onTogglePlayPause}
                    className="w-9 h-9 rounded-full bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59] flex items-center justify-center shadow-[0_4px_16px_rgba(224,142,69,0.35)] transition-colors"
                    aria-label={effectivePlaying ? 'Pause' : 'Play'}
                    title={effectivePlaying ? 'Pause' : 'Play'}
                  >
                    {effectivePlaying ? (
                      <Pause className="w-4 h-4 fill-current" />
                    ) : (
                      <Play className="w-4 h-4 fill-current ml-0.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={onNext}
                    className="p-2 rounded-lg bg-white/[0.07] hover:bg-white/[0.15] text-[#F3F4F6] transition-colors"
                    aria-label="Next"
                    title="Next track"
                  >
                    <SkipForward className="w-3.5 h-3.5 fill-current" />
                  </button>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={onToggleMute}
                    className="p-1 rounded-md text-[#D1D5DB] hover:text-white transition-colors"
                    aria-label={audioSnap.muted ? 'Unmute' : 'Mute'}
                    title={audioSnap.muted ? 'Unmute' : 'Mute'}
                  >
                    {audioSnap.muted || audioSnap.volume === 0 ? (
                      <VolumeX className="w-3.5 h-3.5 text-[#E08E45]" />
                    ) : (
                      <Volume2 className="w-3.5 h-3.5" />
                    )}
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={audioSnap.muted ? 0 : Math.round(audioSnap.volume * 100)}
                    onChange={(e) => onVolumeChange(Number(e.target.value) / 100)}
                    className="studio-slider w-20"
                    aria-label="Volume"
                  />
                  <span className="font-mono text-[10px] tabular-nums text-[#9CA3AF] w-7 text-right">
                    {audioSnap.muted ? '0%' : `${Math.round(audioSnap.volume * 100)}%`}
                  </span>
                </div>
              </div>

              {/* Multi-Genre Sonic Filter Row (unfolds via portal outside Glass panel!) */}
              {onToggleAllowedType && onResetAllowedTypes && onToggleUseSonicTrueType && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-display font-semibold uppercase tracking-wider text-[#9CA3AF] shrink-0">
                    Genres
                  </span>
                  <SonicGenreChooser
                    allowedTypes={allowedTypes}
                    useSonicTrueType={useSonicTrueType}
                    counts={sonicTypeCounts}
                    onToggleType={onToggleAllowedType}
                    onResetAll={onResetAllowedTypes}
                    onToggleUseSonicTrueType={onToggleUseSonicTrueType}
                    size="sm"
                    align="right"
                    className="flex-1 max-w-[235px]"
                  />
                </div>
              )}

              {/* High-Contrast Play Mode Selector */}
              <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-black/75 border border-white/12">
                {(['playlist', 'random', 'sources'] as PlayMode[]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => onSetPlayMode(mode)}
                    className={`py-1 px-1.5 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
                      queueSnap.mode === mode
                        ? 'bg-[#E08E45] text-[#0B0C0E] font-semibold shadow-sm'
                        : 'text-[#D1D5DB] hover:text-white hover:bg-white/[0.06]'
                    }`}
                  >
                    {MODE_LABELS[mode]}
                  </button>
                ))}
              </div>

              {/* High-Contrast Loop Controls */}
              <div className="flex items-center justify-between gap-1.5">
                <span className="inline-flex items-center gap-1.5 text-[10px] font-display font-semibold uppercase tracking-wider text-[#9CA3AF] shrink-0">
                  {queueSnap.repeatMode === 'one' ? (
                    <Repeat1 className="w-3.5 h-3.5 text-[#E08E45]" />
                  ) : (
                    <Repeat
                      className={`w-3.5 h-3.5 ${
                        queueSnap.repeatMode === 'all' ? 'text-[#E08E45]' : 'text-[#6B7280]'
                      }`}
                    />
                  )}
                  <span>Loop</span>
                </span>
                {!inActiveJam ? (
                  <div className="flex items-center gap-0.5 bg-black/75 border border-white/12 p-0.5 rounded-lg">
                    {(
                      [
                        ['off', 'Off'],
                        ['all', 'All'],
                        ['one', 'One'],
                      ] as Array<[RepeatMode, string]>
                    ).map(([mode, label]) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => onSetRepeatMode(mode)}
                        className={`px-2 py-0.5 rounded-md text-[11px] font-medium transition-colors ${
                          queueSnap.repeatMode === mode
                            ? 'bg-[#E08E45] text-[#0B0C0E] font-semibold'
                            : 'text-[#D1D5DB] hover:text-white'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                    {queueSnap.repeatMode !== 'off' && (
                      <label
                        className="inline-flex items-center gap-0.5 pl-1.5 pr-1 border-l border-white/15 text-[10px] text-[#D1D5DB]"
                        title="Loop times (0 = infinite)"
                      >
                        <span className="font-mono text-[#9CA3AF]">×</span>
                        <input
                          type="number"
                          min={0}
                          max={999}
                          value={queueSnap.loopCount}
                          onChange={(e) => {
                            const raw = Number(e.target.value);
                            onSetLoopCount(
                              Number.isFinite(raw) ? Math.max(0, Math.min(999, Math.floor(raw))) : 0
                            );
                          }}
                          className="w-9 bg-[#0B0C0E] border border-white/20 rounded px-1 py-0.5 font-mono text-[10px] tabular-nums text-white text-center focus:outline-none focus:border-[#E08E45]"
                          aria-label="Loop count"
                        />
                        <span className="font-mono text-[#E08E45]">
                          {queueSnap.loopCount === 0 ? '∞' : queueSnap.loopsRemaining ?? queueSnap.loopCount}
                        </span>
                      </label>
                    )}
                  </div>
                ) : (
                  <span className="text-[10px] text-[#9CA3AF]">Locked in live Jam</span>
                )}
              </div>

              {/* Direct Layout & Configure Strip (Classic / Split / Dual / Settings) always reachable on Left Panel */}
              <div className="flex flex-wrap items-center justify-between gap-1.5 pt-2 border-t border-white/[0.08]">
                <div className="inline-flex items-center gap-1 flex-wrap">
                  {onSelectLayout && (
                    <>
                      <button
                        type="button"
                        onClick={() => onSelectLayout('classic', true)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-semibold bg-white/[0.08] border border-white/12 text-[#E5E7EB] hover:bg-[#E08E45] hover:text-[#0B0C0E] hover:border-[#E08E45] transition-colors whitespace-nowrap"
                        title="Switch to Classic UI to configure & browse"
                      >
                        <LayoutPanelLeft className="w-3 h-3" />
                        <span>Classic</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onSelectLayout('split', true)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-semibold bg-white/[0.08] border border-white/12 text-[#E5E7EB] hover:bg-[#E08E45] hover:text-[#0B0C0E] hover:border-[#E08E45] transition-colors whitespace-nowrap"
                        title="Switch to Split UI to configure & browse"
                      >
                        <span>Split</span>
                      </button>
                    </>
                  )}
                  <span
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-semibold bg-[#E08E45]/20 border border-[#E08E45]/55 text-[#F5CFA0] whitespace-nowrap"
                    title="Currently in Dual HUD movable panels"
                  >
                    <Columns2 className="w-3 h-3" />
                    <span>Dual</span>
                  </span>
                </div>
                <div className="inline-flex items-center gap-1 shrink-0">
                  {onOpenSettings && (
                    <button
                      type="button"
                      onClick={onOpenSettings}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-semibold bg-white/[0.08] border border-white/12 text-[#E5E7EB] hover:bg-[#E08E45] hover:text-[#0B0C0E] hover:border-[#E08E45] transition-colors whitespace-nowrap"
                      title="Open Settings to configure layouts, audio, and Chameleon"
                    >
                      <Settings className="w-3 h-3" />
                      <span>Configure</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onExitToFullUi}
                    className="md:hidden inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-semibold bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59] transition-colors whitespace-nowrap"
                    title="Return to Full UI"
                  >
                    <span>Full UI</span>
                  </button>
                </div>
              </div>
            </div>
          </section>

          {/* RIGHT MOVABLE PANEL: Online Users / Ad Window + Chameleon Glass Controls */}
          {showRightAdPanel && (
            <aside
              aria-label={showUsersInAdSpace ? 'Online Users Window' : 'Ad Window'}
              data-glass-interactive="true"
              onDoubleClick={handleDoubleClickToFullUi}
              style={{
                ...panelStyle,
                left: rightPos.x,
                top: rightPos.y,
                width: `min(${RIGHT_W}px, calc(100vw - 24px))`,
                maxHeight: 'calc(100dvh - 36px)',
              }}
              className="hidden md:flex fixed pointer-events-auto rounded-2xl border border-[#E08E45]/45 fazer-chameleon-panel flex-col overflow-hidden text-xs"
            >
              {renderPanelEdgeSnappers('right')}
              {/* Draggable Header Bar (Double-click -> Full UI without Chameleon) */}
              <div
                onPointerDown={(e) => startPanelDrag('right', e)}
                onPointerMove={movePanelDrag}
                onPointerUp={endPanelDrag}
                onPointerCancel={endPanelDrag}
                onDoubleClick={handleDoubleClickToFullUi}
                className="px-3 py-2.5 border-b border-white/[0.1] bg-black/45 flex items-center justify-between gap-2 cursor-grab active:cursor-grabbing shrink-0"
                title="Drag to move panel · Double-click to return to Full UI"
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <GripHorizontal className="w-3.5 h-3.5 text-[#E08E45] shrink-0" />
                  {showUsersInAdSpace ? (
                    <span className="inline-flex items-center gap-1.5 font-display font-semibold text-[#F3F4F6] truncate">
                      <Users className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      <span>Online ({onlineRoster.length})</span>
                    </span>
                  ) : (
                    <span className="font-display font-semibold text-[#F3F4F6] truncate">
                      {adPlaying ? 'Ad Playing' : 'Users / Ad'}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {onPullGlassFullscreen && (
                    <button
                      type="button"
                      onClick={() => {
                        dockFloatersOppositeSides(true);
                        onPullGlassFullscreen();
                      }}
                      className="p-1 rounded-md bg-white/[0.08] hover:bg-[#E08E45] hover:text-[#0B0C0E] text-[#F3F4F6] transition-colors"
                      title="Pull to Full Screen in Glass & dock floaters on opposite sides"
                      aria-label="Pull to Full Screen in Glass"
                    >
                      <Maximize2 className="w-3 h-3" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSocialSettings({
                        chameleonClickThrough: !socialSettings.chameleonClickThrough,
                      })
                    }
                    aria-pressed={socialSettings.chameleonClickThrough}
                    className={`px-2 py-0.5 rounded-md text-[10px] font-semibold transition-colors whitespace-nowrap ${
                      socialSettings.chameleonClickThrough
                        ? 'bg-[#22D3EE] text-[#081018]'
                        : 'bg-white/[0.08] hover:bg-white/[0.15] text-[#D1D5DB]'
                    }`}
                    title="Let clicks pass through open glass to apps below (saved automatically · Alt+Shift+G to toggle)"
                  >
                    {socialSettings.chameleonClickThrough ? 'Pass-Through: On' : 'Pass-Through: Off'}
                  </button>
                  <button
                    type="button"
                    onClick={onExitToFullUi}
                    className="px-2 py-0.5 rounded-md bg-white/[0.08] hover:bg-[#E08E45] hover:text-[#0B0C0E] text-[10px] font-semibold text-[#F3F4F6] transition-colors whitespace-nowrap"
                    title="Return to Full UI (keeps your Pass-Through preference saved) — or double-click header"
                  >
                    Full UI
                  </button>
                </div>
              </div>

              {/* Body: Online Users when both you + peers are online and no ad is playing; else Ad Area */}
              <div className="flex-1 min-h-[210px] max-h-[340px] overflow-y-auto p-2.5 flex flex-col gap-2">
                <LanguageTranslateControl
                  language={socialSettings.uiLanguage ?? 'en'}
                  translateEnabled={Boolean(socialSettings.translateMessagesEnabled)}
                  onLanguageChange={(uiLanguage) => onUpdateSocialSettings({ uiLanguage })}
                  onTranslateEnabledChange={(translateMessagesEnabled) =>
                    onUpdateSocialSettings({ translateMessagesEnabled })
                  }
                />
                {showUsersInAdSpace ? (
                  <div className="space-y-1.5">
                    {onlineRoster.map((person) => {
                      const dot =
                        person.status === 'busy'
                          ? 'bg-amber-400'
                          : person.status === 'bot'
                            ? 'bg-cyan-400'
                            : 'bg-emerald-400';
                      const handle = normalizeFazeHandle(person.fazeHandle || person.displayName);
                      return (
                        <button
                          key={person.uid}
                          type="button"
                          onClick={() => onOpenProxyRoom(person)}
                          className="w-full flex items-start gap-2 px-2.5 py-2 rounded-xl bg-black/45 border border-white/[0.08] hover:border-[#E08E45]/60 text-left transition-colors"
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
                              className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full ring-2 ring-[#0B0C0E] ${dot}`}
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-medium text-[#F3F4F6] truncate">
                              {person.uid === myUid ? `${person.displayName} (You)` : person.displayName}
                            </div>
                            <div className="text-[10px] font-mono text-[#9CA3AF] truncate">
                              @{handle}
                            </div>
                            {person.nowPlayingTitle && (
                              <div className="text-[10px] text-[#D1D5DB] truncate mt-0.5">
                                {person.nowPlayingTitle}
                              </div>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div
                    className={`flex-1 rounded-xl border flex flex-col items-center justify-center text-center px-3 py-5 gap-2 ${
                      adPlaying
                        ? 'border-[#E08E45]/55 bg-[#1B140C]/90'
                        : 'border-dashed border-white/[0.18] bg-black/40'
                    }`}
                  >
                    <span
                      className={`text-sm font-display font-semibold tracking-wide ${
                        adPlaying ? 'text-[#F5CFA0]' : 'text-[#E5E7EB]'
                      }`}
                    >
                      {adPlaying ? 'Ad Playing' : 'Your Ad Here'}
                    </span>
                    <p className="text-[11px] text-[#9CA3AF] leading-relaxed">
                      {adPlaying
                        ? 'Sponsored spot active — online users appear once the ad finishes.'
                        : !isUserOnline
                          ? 'Sign in to go online — active peers appear here when no ad is playing.'
                          : 'No other peers online right now — they will appear here automatically.'}
                    </p>
                    {!isUserOnline && (
                      <button
                        type="button"
                        onClick={onSignInRequest}
                        className="mt-1 px-3 py-1 rounded-lg text-xs font-semibold bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59] transition-colors"
                      >
                        Sign In
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Footer: Chameleon Layer + Glass Opacity + Double-Click Hint */}
              <div className="px-2.5 py-2 border-t border-white/[0.1] bg-[#080A0F]/90 space-y-2 shrink-0">
                <div className="flex items-center justify-between gap-1.5">
                  <div className="inline-flex items-center rounded-md bg-black/70 border border-white/12 p-0.5 text-[10px]">
                    {(
                      [
                        ['bottom', 'Behind'],
                        ['top', 'On Top'],
                        ['normal', 'Normal'],
                      ] as const
                    ).map(([layer, label]) => (
                      <button
                        key={layer}
                        type="button"
                        onClick={() => onUpdateSocialSettings({ chameleonLayer: layer })}
                        className={`px-1.5 py-0.5 rounded transition-colors whitespace-nowrap ${
                          socialSettings.chameleonLayer === layer
                            ? 'bg-[#E08E45] text-[#0B0C0E] font-semibold'
                            : 'text-[#D1D5DB] hover:text-white'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <label className="inline-flex items-center gap-1 text-[10px] text-[#D1D5DB]">
                    <span>Glass</span>
                    <input
                      type="range"
                      min={15}
                      max={95}
                      step={5}
                      value={Math.round(socialSettings.chameleonOpacity * 100)}
                      onChange={(e) =>
                        onUpdateSocialSettings({ chameleonOpacity: Number(e.target.value) / 100 })
                      }
                      className="studio-slider w-14"
                      aria-label="Chameleon glass opacity"
                    />
                  </label>
                </div>
                <div className="text-[10px] text-[#9CA3AF] text-center">
                  Drag headers to move · Double-click for Full UI
                </div>
              </div>
            </aside>
          )}
        </>
      )}

      {/* SINGLE MOVABLE WINDOW: VISUALIZER & GAMES / IMAGES / VIDEO */}
      {isSingleStageMode && (
        <section
          aria-label="Reduced Chameleon Media Stage"
          data-glass-interactive="true"
          onDoubleClick={handleDoubleClickToFullUi}
          style={{
            ...panelStyle,
            left: stagePos.x,
            top: stagePos.y,
            width: `min(${STAGE_W}px, calc(100vw - 24px))`,
            height: `min(${STAGE_H}px, calc(100dvh - 32px))`,
          }}
          className="fixed pointer-events-auto rounded-2xl border border-[#E08E45]/50 fazer-chameleon-panel flex flex-col overflow-hidden text-xs"
        >
          {renderPanelEdgeSnappers('stage')}
          {/* Draggable Single-Window Header with Main Screen Media Cycler */}
          <div
            onPointerDown={(e) => startPanelDrag('stage', e)}
            onPointerMove={movePanelDrag}
            onPointerUp={endPanelDrag}
            onPointerCancel={endPanelDrag}
            onDoubleClick={handleDoubleClickToFullUi}
            className="px-3 py-2 border-b border-white/[0.1] bg-black/55 flex flex-wrap items-center justify-between gap-2 cursor-grab active:cursor-grabbing shrink-0"
            title="Drag to move window · Double-click to return to Full UI"
          >
            <div className="flex items-center gap-2 min-w-0">
              <GripHorizontal className="w-3.5 h-3.5 text-[#E08E45] shrink-0" />
              <button
                type="button"
                onClick={onCloseApp}
                className="font-display font-bold text-xs tracking-tight text-[#F3F4F6] hover:text-[#E08E45] transition-colors shrink-0"
                title={`Click ${brandName} to close`}
              >
                {brandName}
              </button>

              {/* Main Screen Media Cycler: Visualizer & Games <-> Images <-> Video */}
              <div className="inline-flex items-center gap-1 bg-black/65 border border-white/15 rounded-lg p-0.5">
                <button
                  type="button"
                  onClick={() => cycleStageMedia(-1)}
                  className="p-1 rounded hover:bg-white/10 text-[#E5E7EB]"
                  title="Previous stage view"
                  aria-label="Previous stage view"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                {STAGE_MEDIA_ORDER.map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => {
                      setStageMedia(mode);
                      if (mode === 'images') onSwitchTab('images');
                      else if (mode === 'visualizer') onSwitchTab('visualizer');
                    }}
                    className={`px-2 py-0.5 rounded text-[11px] font-medium inline-flex items-center gap-1 transition-colors whitespace-nowrap ${
                      stageMedia === mode
                        ? 'bg-[#E08E45] text-[#0B0C0E] font-semibold'
                        : 'text-[#D1D5DB] hover:text-white'
                    }`}
                  >
                    {mode === 'visualizer' && <Sparkles className="w-3 h-3" />}
                    {mode === 'images' && <ImageIcon className="w-3 h-3" />}
                    {mode === 'video' && <Film className="w-3 h-3" />}
                    <span>{STAGE_MEDIA_LABELS[mode]}</span>
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => cycleStageMedia(1)}
                  className="p-1 rounded hover:bg-white/10 text-[#E5E7EB]"
                  title="Next stage view"
                  aria-label="Next stage view"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {/* Sub-switcher depending on active stage media */}
              {stageMedia === 'visualizer' && activeVizMeta && (
                <div className="hidden sm:inline-flex items-center gap-1 bg-black/65 border border-white/12 rounded-lg px-1.5 py-0.5">
                  <button
                    type="button"
                    onClick={() => cycleVisualizer(-1)}
                    className="p-0.5 text-[#D1D5DB] hover:text-white"
                    title="Previous visualizer or game"
                    aria-label="Previous visualizer or game"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <span className="text-[11px] font-medium text-[#F3F4F6] max-w-[130px] truncate px-1">
                    {activeVizMeta.name}
                  </span>
                  <button
                    type="button"
                    onClick={() => cycleVisualizer(1)}
                    className="p-0.5 text-[#D1D5DB] hover:text-white"
                    title="Next visualizer or game"
                    aria-label="Next visualizer or game"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={() =>
                  onUpdateSocialSettings({
                    chameleonClickThrough: !socialSettings.chameleonClickThrough,
                  })
                }
                aria-pressed={socialSettings.chameleonClickThrough}
                className={`px-2 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap transition-colors ${
                  socialSettings.chameleonClickThrough
                    ? 'bg-[#22D3EE] text-[#081018]'
                    : 'bg-white/[0.08] hover:bg-white/[0.15] text-[#E5E7EB]'
                }`}
                title="Let clicks pass through open glass to apps below (saved automatically · Alt+Shift+G to toggle)"
              >
                {socialSettings.chameleonClickThrough ? 'Pass-Through: On' : 'Pass-Through: Off'}
              </button>

              {onPullGlassFullscreen && (
                <button
                  type="button"
                  onClick={onPullGlassFullscreen}
                  className="px-2 py-1 rounded-lg bg-white/[0.08] hover:bg-[#E08E45] hover:text-[#0B0C0E] text-[#E5E7EB] inline-flex items-center gap-1 text-[11px] whitespace-nowrap transition-colors"
                  title="Pull to Full Screen in Glass"
                >
                  <Maximize2 className="w-3 h-3" />
                  <span>Full Glass</span>
                </button>
              )}

              {onSelectLayout && (
                <button
                  type="button"
                  onClick={() => onSelectLayout(libraryViewLayout === 'classic' ? 'classic' : 'split', true)}
                  className="px-2 py-1 rounded-lg bg-white/[0.08] hover:bg-[#E08E45] hover:text-[#0B0C0E] text-[#E5E7EB] inline-flex items-center gap-1 text-[11px] whitespace-nowrap transition-colors"
                  title="Switch to Classic / Split Full UI to configure"
                >
                  <LayoutPanelLeft className="w-3 h-3" />
                  <span>{libraryViewLayout === 'classic' ? 'Classic' : 'Split'}</span>
                </button>
              )}

              {onOpenSettings && (
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="p-1.5 rounded-lg bg-white/[0.08] hover:bg-[#E08E45] hover:text-[#0B0C0E] text-[#E5E7EB] transition-colors"
                  title="Configure Settings"
                  aria-label="Configure Settings"
                >
                  <Settings className="w-3.5 h-3.5" />
                </button>
              )}

              <button
                type="button"
                onClick={() => onSwitchTab('library')}
                className="px-2 py-1 rounded-lg bg-white/[0.08] hover:bg-white/[0.15] text-[#E5E7EB] inline-flex items-center gap-1 text-[11px] whitespace-nowrap"
                title="Switch back to Dual Panels on opposite sides (Library / Jams)"
              >
                <Columns2 className="w-3 h-3 text-[#E08E45]" />
                <span>Dual Panels</span>
              </button>

              <button
                type="button"
                onClick={onExitToFullUi}
                className="px-2.5 py-1 rounded-lg bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59] font-semibold inline-flex items-center gap-1 text-[11px] whitespace-nowrap"
                title="Return to Full UI (Chameleon off) — or double-click header"
              >
                <Maximize2 className="w-3 h-3" />
                <span>Full UI</span>
              </button>
            </div>
          </div>

          {/* Main Stage Viewport */}
          <div className="flex-1 min-h-0 relative overflow-hidden bg-black/55 flex flex-col">
            {stageMedia === 'visualizer' && (
              <ErrorBoundary label="Reduced Chameleon Visualizer & Games">
                <VisualizerStage
                  audio={engine}
                  snapshot={audioSnap}
                  queue={queueSnap}
                  visualizerId={visualizerId}
                  quality={visualizerQuality}
                  jamMessages={jamMessages}
                  activeJamTitle={activeJam?.title ?? null}
                  furniture={furniture}
                  avatarStyle={avatarStyle}
                  avatarColor={avatarColor}
                  peekingProfile={peekingProfile}
                  onSelectVisualizer={onSelectVisualizer}
                  onSelectQuality={onSelectQuality}
                  onEqBandChange={onEqBandChange}
                  onPresetSelect={onPresetSelect}
                  onVolumeChange={onVolumeChange}
                  onCrossfadeToggle={onCrossfadeToggle}
                  onCrossfadeSecondsChange={onCrossfadeSecondsChange}
                  onPlayTrack={(t) => onPlayTrack(t)}
                  onOpenAddToMenu={onOpenAddToMenu}
                  onUpdateFurniture={onUpdateFurniture}
                  onUpdateAvatar={onUpdateAvatar}
                  onExitPeek={onExitPeek}
                  onPlayVisitorSong={onPlayVisitorSong}
                  uiLanguage={socialSettings.uiLanguage ?? 'en'}
                  translateMessagesEnabled={Boolean(socialSettings.translateMessagesEnabled)}
                  myUid={myUid}
                />
              </ErrorBoundary>
            )}

            {stageMedia === 'images' && (
              <div className="flex-1 min-h-0 relative flex flex-col items-center justify-center p-4 overflow-hidden">
                {displayImage && stageImageUrl ? (
                  <img
                    src={stageImageUrl}
                    alt={displayImage.title}
                    onClick={() => setImageZoomed((z) => !z)}
                    className={`transition-transform duration-200 rounded-lg shadow-2xl cursor-zoom-in ${
                      imageZoomed
                        ? 'max-w-none max-h-none scale-150 cursor-zoom-out'
                        : 'max-w-full max-h-full object-contain'
                    }`}
                  />
                ) : (
                  <div className="text-center space-y-2 max-w-sm">
                    <ImageIcon className="w-10 h-10 text-[#6B7280] mx-auto" />
                    <div className="text-sm font-display font-semibold text-[#F3F4F6]">
                      No Images in Library Yet
                    </div>
                    <p className="text-xs text-[#9CA3AF]">
                      Drop JPG, PNG, WebP, or GIF images into the window or use ‹ › above to switch to Visualizer Games or Video.
                    </p>
                  </div>
                )}

                {imageCatalog.length > 0 && (
                  <div className="absolute bottom-3 inset-x-4 flex items-center justify-between gap-2 pointer-events-none">
                    <div className="pointer-events-auto inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-black/75 border border-white/15 text-[11px] text-[#F3F4F6] max-w-[55%]">
                      <span className="truncate">{displayImage?.title || 'Image'}</span>
                      <span className="font-mono text-[10px] text-[#E08E45] shrink-0">
                        {displayImageIndex >= 0 ? displayImageIndex + 1 : 1}/{imageCatalog.length}
                      </span>
                    </div>
                    <div className="pointer-events-auto inline-flex items-center gap-1 px-1.5 py-1 rounded-lg bg-black/75 border border-white/15">
                      <button
                        type="button"
                        onClick={handleStagePrevImage}
                        className="p-1 rounded hover:bg-white/10 text-[#E5E7EB]"
                        aria-label="Previous image"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setImageZoomed((z) => !z)}
                        className="p-1 rounded hover:bg-white/10 text-[#E5E7EB]"
                        title={imageZoomed ? 'Fit image' : 'Zoom image'}
                      >
                        {imageZoomed ? <ZoomOut className="w-3.5 h-3.5" /> : <ZoomIn className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => setImageSlideshow((s) => !s)}
                        className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                          imageSlideshow
                            ? 'bg-[#E08E45] text-[#0B0C0E] font-semibold'
                            : 'text-[#D1D5DB] hover:text-white'
                        }`}
                      >
                        {imageSlideshow ? 'Slideshow On' : 'Slideshow'}
                      </button>
                      <button
                        type="button"
                        onClick={handleStageNextImage}
                        className="p-1 rounded hover:bg-white/10 text-[#E5E7EB]"
                        aria-label="Next image"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {stageMedia === 'video' && (
              <div className="flex-1 min-h-0 relative flex flex-col bg-black overflow-hidden">
                {directVideoActive && !videoDetached ? (
                  <div ref={stageVideoHostRef} className="flex-1 min-h-0 w-full h-full" />
                ) : (
                  <div className="flex-1 flex flex-col items-center justify-center text-center p-6 gap-3">
                    <Film className="w-10 h-10 text-[#E08E45]/75" />
                    <div className="space-y-1 max-w-md">
                      <div className="text-sm font-display font-semibold text-[#F3F4F6]">
                        {videoDetached && (directVideoActive || ytSnap.active)
                          ? 'Video Pulled Out in Floating Window'
                          : ytSnap.active
                            ? `YouTube Video Active: ${currentTrack?.title || 'Playing in YouTube Deck'}`
                            : videoCatalog.length > 0
                              ? 'Ready to Cycle Videos'
                              : 'No Video Playing'}
                      </div>
                      <p className="text-xs text-[#9CA3AF]">
                        {videoDetached && (directVideoActive || ytSnap.active)
                          ? 'Your video is playing in its own movable separate window with full controls.'
                          : videoCatalog.length > 0
                            ? `Use the ‹ › arrows below to play and cycle across ${videoCatalog.length} catalog videos.`
                            : 'Drop an MP4, MOV, WebM, or MKV file into the window, or switch above to Visualizer & Games or Images.'}
                      </p>
                    </div>
                    {videoDetached && (directVideoActive || ytSnap.active) && onToggleVideoDetached ? (
                      <button
                        type="button"
                        onClick={onToggleVideoDetached}
                        className="px-3.5 py-1.5 rounded-lg bg-[#E08E45] text-[#0B0C0E] font-semibold text-xs hover:bg-[#EB9F59] inline-flex items-center gap-1.5"
                      >
                        <Pin className="w-3.5 h-3.5" />
                        <span>Re-dock Video Here</span>
                      </button>
                    ) : videoCatalog.length > 0 ? (
                      <button
                        type="button"
                        onClick={() => onPlayTrack(videoCatalog[0], videoCatalog)}
                        className="px-3.5 py-1.5 rounded-lg bg-[#E08E45] text-[#0B0C0E] font-semibold text-xs hover:bg-[#EB9F59] inline-flex items-center gap-1.5"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span>Play First Video</span>
                      </button>
                    ) : null}
                  </div>
                )}

                {/* Video Cycling & Speaker Controls Bar */}
                <div className="px-3 py-2 border-t border-white/10 bg-[#090B10]/90 flex flex-wrap items-center justify-between gap-2 shrink-0">
                  <div className="flex items-center gap-2 min-w-0">
                    <Film className="w-3.5 h-3.5 text-[#E08E45] shrink-0" />
                    <span className="text-xs font-medium text-[#F3F4F6] truncate">
                      {activeVideoRefTrack?.title || 'No active video'}
                    </span>
                    {videoCatalog.length > 0 && (
                      <span className="font-mono text-[10px] text-[#9CA3AF] shrink-0">
                        {activeVideoCatalogIdx >= 0 ? activeVideoCatalogIdx + 1 : 0}/{videoCatalog.length}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {(directVideoActive || ytSnap.active) && onToggleVideoDetached && (
                      <button
                        type="button"
                        onClick={onToggleVideoDetached}
                        className={`px-2 py-1 rounded text-[11px] inline-flex items-center gap-1 border transition-colors ${
                          videoDetached
                            ? 'bg-[#E08E45]/20 border-[#E08E45]/60 text-[#F5CFA0] font-semibold'
                            : 'bg-white/10 border-white/10 text-[#F3F4F6] hover:border-[#E08E45]/50'
                        }`}
                        title={
                          videoDetached
                            ? 'Re-dock video back into the UI'
                            : 'Detach video into a movable, corner-mountable window across all modes'
                        }
                      >
                        {videoDetached ? (
                          <>
                            <Pin className="w-3 h-3" />
                            <span>Dock</span>
                          </>
                        ) : (
                          <>
                            <ExternalLink className="w-3 h-3" />
                            <span>Detach</span>
                          </>
                        )}
                      </button>
                    )}
                    {directVideoActive && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            if (isBgVideo) {
                              const bgEl = engine.getBackgroundVideoElement();
                              if (bgEl.paused) void bgEl.play().catch(() => {});
                              else bgEl.pause();
                            } else {
                              onTogglePlayPause();
                            }
                          }}
                          className="px-2 py-1 rounded bg-white/10 hover:bg-white/20 text-[#F3F4F6] inline-flex items-center gap-1 text-[11px]"
                        >
                          {videoIsPlaying ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                          <span>{videoIsPlaying ? 'Pause' : 'Play'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            engine.setVideoMuted(!videoIsMuted);
                          }}
                          className={`p-1.5 rounded ${
                            videoIsMuted
                              ? 'bg-[#E08E45]/20 text-[#E08E45]'
                              : 'bg-white/10 text-[#F3F4F6]'
                          }`}
                          title={videoIsMuted ? 'Unmute video speaker' : 'Mute video speaker'}
                        >
                          {videoIsMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => cycleVideoTrack(-1)}
                      disabled={videoCatalog.length === 0}
                      className="p-1.5 rounded bg-white/10 hover:bg-white/20 text-[#F3F4F6] disabled:opacity-35"
                      title="Previous video"
                      aria-label="Previous video"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => cycleVideoTrack(1)}
                      disabled={videoCatalog.length === 0}
                      className="p-1.5 rounded bg-white/10 hover:bg-white/20 text-[#F3F4F6] disabled:opacity-35"
                      title="Next video"
                      aria-label="Next video"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Prominent Transport, Current Title, Multi-Genre Chooser, Play Mode & Loop Footer for Single-Window Stage */}
          <div className="px-3.5 py-2.5 border-t border-white/[0.12] bg-[#080A0F]/95 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={onPrev}
                  className="p-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.14] text-[#F3F4F6] transition-colors"
                  aria-label="Previous"
                >
                  <SkipBack className="w-3.5 h-3.5 fill-current" />
                </button>
                <button
                  type="button"
                  onClick={onTogglePlayPause}
                  className="w-8 h-8 rounded-full bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59] flex items-center justify-center shrink-0 shadow"
                  aria-label={effectivePlaying ? 'Pause' : 'Play'}
                >
                  {effectivePlaying ? (
                    <Pause className="w-3.5 h-3.5 fill-current" />
                  ) : (
                    <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={onNext}
                  className="p-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.14] text-[#F3F4F6] transition-colors"
                  aria-label="Next"
                >
                  <SkipForward className="w-3.5 h-3.5 fill-current" />
                </button>
              </div>
              <div
                className="min-w-0 flex items-center gap-2.5 cursor-context-menu"
                onContextMenu={(e) => {
                  if (!currentTrack || !onTrackContextMenu) return;
                  onTrackContextMenu(e, currentTrack);
                }}
              >
                <Disc3
                  className={`w-4 h-4 text-[#E08E45] shrink-0 ${effectivePlaying ? 'animate-spin' : ''}`}
                  style={effectivePlaying ? { animationDuration: '8s' } : undefined}
                />
                <div className="min-w-0">
                  <div className="text-sm font-display font-bold text-white truncate leading-tight">
                    {currentTrack
                      ? showBlinkedMsg && currentTrackAttachedMessage
                        ? `“${currentTrackAttachedMessage}”`
                        : currentTrack.title
                      : 'Nothing Playing'}
                  </div>
                  <div className="text-[11px] text-[#9CA3AF] truncate">
                    {currentTrack ? currentTrack.artist : 'Idle'}
                  </div>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {onToggleAllowedType && onResetAllowedTypes && onToggleUseSonicTrueType && (
                <SonicGenreChooser
                  allowedTypes={allowedTypes}
                  useSonicTrueType={useSonicTrueType}
                  counts={sonicTypeCounts}
                  onToggleType={onToggleAllowedType}
                  onResetAll={onResetAllowedTypes}
                  onToggleUseSonicTrueType={onToggleUseSonicTrueType}
                  size="xs"
                  align="right"
                />
              )}

              {/* Crisp Play Mode Switcher */}
              <div className="inline-flex items-center gap-0.5 bg-black/80 border border-white/15 p-0.5 rounded-lg">
                {(['playlist', 'random', 'sources'] as PlayMode[]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => onSetPlayMode(mode)}
                    className={`px-2 py-0.5 rounded text-[10px] font-medium transition-colors whitespace-nowrap ${
                      queueSnap.mode === mode
                        ? 'bg-[#E08E45] text-[#0B0C0E] font-semibold'
                        : 'text-[#D1D5DB] hover:text-white'
                    }`}
                  >
                    {MODE_LABELS[mode]}
                  </button>
                ))}
              </div>

              {/* Crisp Loop Switcher */}
              {!inActiveJam && (
                <div className="inline-flex items-center gap-0.5 bg-black/80 border border-white/15 p-0.5 rounded-lg">
                  {(
                    [
                      ['off', 'Off'],
                      ['all', 'All'],
                      ['one', '1'],
                    ] as Array<[RepeatMode, string]>
                  ).map(([mode, label]) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => onSetRepeatMode(mode)}
                      className={`px-1.5 py-0.5 rounded text-[10px] font-medium transition-colors ${
                        queueSnap.repeatMode === mode
                          ? 'bg-[#E08E45] text-[#0B0C0E] font-semibold'
                          : 'text-[#D1D5DB] hover:text-white'
                      }`}
                      title={`Loop: ${mode}`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}

              <label className="hidden md:inline-flex items-center gap-1.5 text-[10px] text-[#D1D5DB]">
                <Layers className="w-3 h-3 text-[#E08E45]" />
                <input
                  type="range"
                  min={15}
                  max={95}
                  step={5}
                  value={Math.round(socialSettings.chameleonOpacity * 100)}
                  onChange={(e) =>
                    onUpdateSocialSettings({ chameleonOpacity: Number(e.target.value) / 100 })
                  }
                  className="studio-slider w-14"
                  aria-label="Glass opacity"
                />
                <span className="font-mono tabular-nums text-[#9CA3AF] w-7">
                  {Math.round(socialSettings.chameleonOpacity * 100)}%
                </span>
              </label>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
