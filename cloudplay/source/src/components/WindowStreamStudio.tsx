import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AppWindow,
  BellRing,
  Camera,
  CameraOff,
  ChevronLeft,
  ChevronRight,
  Circle,
  Download,
  Eye,
  EyeOff,
  FolderSearch,
  Gamepad2,
  Globe,
  GripHorizontal,
  Layers,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  Monitor,
  Pause,
  Pin,
  PinOff,
  Play,
  Plus,
  Radio,
  RefreshCw,
  Search,
  Settings2,
  Shield,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Square,
  Trash2,
  Users,
  Video,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { JamRoomDoc } from '../social/types';
import { scanStreamFrameForXxx, XxxVisualRating } from '../social/safety';
import {
  applyNativeChameleonWindow,
  browseNativeSystemApps,
  isRunningInTauri,
  launchOrFocusNativeApp,
  listNativeSystemWindows,
  openExternalUrl,
  StreamAppCategory,
  SystemWindowEntry,
} from '../utils/tauriWindow';

export type CameraLayoutPreset =
  | 'pip-br'
  | 'pip-bl'
  | 'pip-tr'
  | 'pip-tl'
  | 'split-right'
  | 'circle-br'
  | 'top-bar'
  | 'off';

export type StreamDetectionLevel = 'strict' | 'standard' | 'relaxed';
export type EyeballSafeguardMode = 'blur' | 'dim' | 'off';

export interface WindowStreamInvite {
  id: string;
  hostName: string;
  hostUid?: string;
  windowTitle: string;
  appName: string;
  category: StreamAppCategory;
  detectionLevel: StreamDetectionLevel;
  jamTitle?: string;
  startedAt: number;
  isSelf?: boolean;
}

export const STREAM_DETECTION_META: Record<
  StreamDetectionLevel,
  {
    label: string;
    shortLabel: string;
    description: string;
    scanIntervalMs: number;
    autoVeilOnJoin: boolean;
  }
> = {
  strict: {
    label: 'Strict (Zero-NSFW & XXX Block)',
    shortLabel: 'Strict',
    description:
      'AI XXX protection model blocks suggestive, revealing, adult, and explicit XXX frames. Starts veiled so attendees safeguard their eyeballs first.',
    scanIntervalMs: 3500,
    autoVeilOnJoin: true,
  },
  standard: {
    label: 'Standard (NSFW & XXX Shield)',
    shortLabel: 'Standard',
    description:
      'AI XXX protection model scans live frames and auto-blurs adult nudity, graphic, or explicit XXX content to safeguard eyeballs.',
    scanIntervalMs: 4500,
    autoVeilOnJoin: true,
  },
  relaxed: {
    label: 'Relaxed (Explicit XXX Only)',
    shortLabel: 'Relaxed',
    description:
      'Flags explicit XXX & graphic frames with a live shield warning and lets attendees toggle Eyeball Safeguard anytime.',
    scanIntervalMs: 6000,
    autoVeilOnJoin: false,
  },
};

const SENSITIVE_WINDOW_RE =
  /\b(xxx|porn|pornhub|xvideos|xhamster|onlyfans|chaturbate|nsfw|18\+|hentai|erotic|nude|adult|explicit|redtube|brazzers|gore|incognito)\b/i;

const XXX_RATING_LABELS: Record<XxxVisualRating, string> = {
  safe: 'Safe',
  suggestive: 'Suggestive',
  adult: 'Adult / 18+',
  explicit_xxx: 'Explicit XXX',
  graphic: 'Graphic',
};

interface CameraPresetOption {
  id: CameraLayoutPreset;
  label: string;
  shortLabel: string;
}

const CAMERA_PRESETS: CameraPresetOption[] = [
  { id: 'pip-br', label: 'Bottom-Right PiP', shortLabel: 'BR PiP' },
  { id: 'pip-bl', label: 'Bottom-Left PiP', shortLabel: 'BL PiP' },
  { id: 'pip-tr', label: 'Top-Right PiP', shortLabel: 'TR PiP' },
  { id: 'pip-tl', label: 'Top-Left PiP', shortLabel: 'TL PiP' },
  { id: 'split-right', label: 'Side-by-Side Split', shortLabel: 'Split' },
  { id: 'circle-br', label: 'Circle Spotlight', shortLabel: 'Circle' },
  { id: 'top-bar', label: 'Top Cam Strip', shortLabel: 'Top Strip' },
  { id: 'off', label: 'Camera Off', shortLabel: 'No Cam' },
];

type AppTabTarget = 'library' | 'visualizer' | 'jams' | 'sources' | 'images';

interface ActiveWindowSession {
  entry: SystemWindowEntry;
  stream: MediaStream | null;
  kind: 'display' | 'faze-canvas';
  startedAt: number;
}

const CUSTOM_APPS_STORAGE_KEY = 'fazer_window_stream_custom_apps_v1';

const FAZE_WINDOWS: SystemWindowEntry[] = [
  {
    id: 'faze-visualizer',
    title: 'FAZER Visualizer Stage (Live 3D/2D)',
    appName: 'FAZER Visualizer',
    category: 'faze',
    isOpen: true,
    fazeTab: 'visualizer',
  },
  {
    id: 'faze-jams',
    title: 'FAZER Jam & Krates Room',
    appName: 'FAZER Jams',
    category: 'faze',
    isOpen: true,
    fazeTab: 'jams',
  },
  {
    id: 'faze-library',
    title: 'FAZER Main Music Library & Queue',
    appName: 'FAZER Library',
    category: 'faze',
    isOpen: true,
    fazeTab: 'library',
  },
  {
    id: 'faze-sources',
    title: 'FAZER Sources & Importer',
    appName: 'FAZER Sources',
    category: 'faze',
    isOpen: true,
    fazeTab: 'sources',
  },
  {
    id: 'faze-images',
    title: 'FAZER Special Images Stage',
    appName: 'FAZER Images',
    category: 'faze',
    isOpen: true,
    fazeTab: 'images',
  },
];

const DEFAULT_BROWSERS_AND_APPS: SystemWindowEntry[] = [
  {
    id: 'browser-current',
    title: 'Current Open Browser Tab / Window',
    appName: 'Open Browser',
    category: 'browser',
    isOpen: true,
  },
  {
    id: 'browser-chrome',
    title: 'Google Chrome',
    appName: 'Google Chrome',
    category: 'browser',
    isOpen: true,
  },
  {
    id: 'browser-edge',
    title: 'Microsoft Edge',
    appName: 'Microsoft Edge',
    category: 'browser',
    isOpen: true,
  },
  {
    id: 'browser-safari',
    title: 'Safari Browser',
    appName: 'Safari',
    category: 'browser',
    isOpen: false,
  },
  {
    id: 'browser-firefox',
    title: 'Mozilla Firefox',
    appName: 'Firefox',
    category: 'browser',
    isOpen: false,
  },
  {
    id: 'browser-brave',
    title: 'Brave Browser',
    appName: 'Brave Browser',
    category: 'browser',
    isOpen: false,
  },
  {
    id: 'game-any',
    title: 'Live PC / Mac Game Window (60fps Capture)',
    appName: 'Game Window',
    category: 'game',
    isOpen: true,
  },
  {
    id: 'game-steam',
    title: 'Steam / PC Games',
    appName: 'Steam',
    category: 'game',
    isOpen: false,
  },
  {
    id: 'game-minecraft',
    title: 'Minecraft / Game Launcher',
    appName: 'Minecraft',
    category: 'game',
    isOpen: false,
  },
  {
    id: 'app-discord',
    title: 'Discord',
    appName: 'Discord',
    category: 'app',
    isOpen: false,
  },
  {
    id: 'app-vscode',
    title: 'Visual Studio Code',
    appName: 'Visual Studio Code',
    category: 'app',
    isOpen: false,
  },
  {
    id: 'app-obs',
    title: 'OBS Studio',
    appName: 'OBS Studio',
    category: 'app',
    isOpen: false,
  },
];

function loadCustomApps(): SystemWindowEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(CUSTOM_APPS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is SystemWindowEntry =>
        Boolean(item && typeof item.id === 'string' && typeof item.title === 'string')
    );
  } catch {
    return [];
  }
}

function saveCustomApps(apps: SystemWindowEntry[]) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CUSTOM_APPS_STORAGE_KEY, JSON.stringify(apps));
  } catch {
    // Ignore storage quota errors
  }
}

function formatTimer(seconds: number): string {
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  if (hrs > 0) {
    return `${hrs}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  }
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
}

function PresetDiagram({ preset, active }: { preset: CameraLayoutPreset; active: boolean }) {
  const camColor = active ? 'bg-[#38BDF8]' : 'bg-[#9AA1AC]/70';
  const stageColor = active
    ? 'border-[#38BDF8]/70 bg-[#0B0C0E]/90'
    : 'border-white/15 bg-[#0B0C0E]/70';

  return (
    <div className={`relative w-12 h-8 rounded border overflow-hidden shrink-0 ${stageColor}`}>
      {preset === 'pip-br' && (
        <div className={`absolute bottom-1 right-1 w-4 h-2.5 rounded-[2px] ${camColor}`} />
      )}
      {preset === 'pip-bl' && (
        <div className={`absolute bottom-1 left-1 w-4 h-2.5 rounded-[2px] ${camColor}`} />
      )}
      {preset === 'pip-tr' && (
        <div className={`absolute top-1 right-1 w-4 h-2.5 rounded-[2px] ${camColor}`} />
      )}
      {preset === 'pip-tl' && (
        <div className={`absolute top-1 left-1 w-4 h-2.5 rounded-[2px] ${camColor}`} />
      )}
      {preset === 'split-right' && (
        <div className={`absolute inset-y-0 right-0 w-4 ${camColor}`} />
      )}
      {preset === 'circle-br' && (
        <div className={`absolute bottom-1 right-1 w-3.5 h-3.5 rounded-full ${camColor}`} />
      )}
      {preset === 'top-bar' && (
        <div className={`absolute inset-x-0 top-0 h-2.5 ${camColor}`} />
      )}
      {preset === 'off' && (
        <div className="absolute inset-0 flex items-center justify-center">
          <CameraOff className="w-3 h-3 text-[#71717A]" />
        </div>
      )}
    </div>
  );
}

export interface WindowStreamStudioProps {
  pickerOpen: boolean;
  onClosePicker: () => void;
  onOpenPicker: () => void;
  activeTab: string;
  onSwitchAppTab: (tab: AppTabTarget) => void;
  activeJam: JamRoomDoc | null;
  /** True when a music track is actively playing — triggers speaker mute on the streamed video just like videos. */
  musicTrackActive?: boolean;
  defaultDetectionLevel?: StreamDetectionLevel;
  joinSignal?: {
    nonce: number;
    safeguardMode: EyeballSafeguardMode;
    invite?: WindowStreamInvite | null;
  } | null;
  onStreamStarted?: (payload: {
    entry: SystemWindowEntry;
    detectionLevel: StreamDetectionLevel;
    notifyAttendees: boolean;
  }) => void;
  onStreamEnded?: () => void;
  onRecordingCreated?: (file: File) => void;
  onPlayRecordedFile?: (file: File) => void;
  onStatusChange?: (status: {
    active: boolean;
    recording: boolean;
    activeWindowTitle: string;
    detectionLevel: StreamDetectionLevel;
    videoActive?: boolean;
    fullSize?: boolean;
  }) => void;
  onNotify: (msg: string, tone?: 'info' | 'warning' | 'error') => void;
}

export function WindowStreamStudio({
  pickerOpen,
  onClosePicker,
  onOpenPicker,
  activeTab,
  onSwitchAppTab,
  activeJam,
  musicTrackActive = false,
  defaultDetectionLevel = 'standard',
  joinSignal,
  onStreamStarted,
  onStreamEnded,
  onRecordingCreated,
  onPlayRecordedFile,
  onStatusChange,
  onNotify,
}: WindowStreamStudioProps) {
  const isDesktop = useMemo(() => isRunningInTauri(), []);

  // Application catalog state
  const [nativeOpenWindows, setNativeOpenWindows] = useState<SystemWindowEntry[]>([]);
  const [nativeInstalledApps, setNativeInstalledApps] = useState<SystemWindowEntry[]>([]);
  const [customApps, setCustomApps] = useState<SystemWindowEntry[]>(() => loadCustomApps());
  const [categoryFilter, setCategoryFilter] = useState<'all' | StreamAppCategory>('all');
  const [appSearch, setAppSearch] = useState('');
  const [scanningApps, setScanningApps] = useState(false);

  // Browse More Apps inline drawer
  const [showBrowseDrawer, setShowBrowseDrawer] = useState(false);
  const [customAppName, setCustomAppName] = useState('');
  const [customAppPath, setCustomAppPath] = useState('');
  const [customAppCategory, setCustomAppCategory] = useState<StreamAppCategory>('game');
  const filePickerRef = useRef<HTMLInputElement | null>(null);

  // Camera & Microphone hardware state
  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([]);
  const [mics, setMics] = useState<MediaDeviceInfo[]>([]);
  const [selectedCameraId, setSelectedCameraId] = useState<string>('');
  const [selectedMicId, setSelectedMicId] = useState<string>('');
  const [cameraPreset, setCameraPreset] = useState<CameraLayoutPreset>('pip-br');
  const [cameraMirror, setCameraMirror] = useState(true);
  const [micMuted, setMicMuted] = useState(false);
  const [camEnabled, setCamEnabled] = useState(true);
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);
  const [micStream, setMicStream] = useState<MediaStream | null>(null);
  const [micLevel, setMicLevel] = useState(0);
  const [showDeviceControls, setShowDeviceControls] = useState(false);

  // SINGLE Active Application Stream (only one app can be started & recorded at a time)
  const [activeSession, setActiveSession] = useState<ActiveWindowSession | null>(null);
  const [joinedRemoteInvite, setJoinedRemoteInvite] = useState<WindowStreamInvite | null>(null);

  // Video-like Playback Controls (matches MediaViewerDock: Compact / Larger / Full Stage, Play/Pause, Speaker Mute, Audio Only)
  const [overlayViewMode, setOverlayViewMode] = useState<'attendee' | 'host'>('attendee');
  const [sizeMode, setSizeMode] = useState<'compact' | 'expanded' | 'full'>('compact');
  const [minimized, setMinimized] = useState(false);
  const [videoPaused, setVideoPaused] = useState(false);
  const [streamSpeakerMuted, setStreamSpeakerMuted] = useState(false);
  const [overlayOpacity, setOverlayOpacity] = useState(0.68);
  const [pinnedOnTop, setPinnedOnTop] = useState(false);
  const [overlayPos, setOverlayPos] = useState<{ x: number; y: number } | null>(null);
  const dragStateRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(
    null
  );
  const overlayRef = useRef<HTMLDivElement | null>(null);

  // XXX / NSFW Protection Level Model & Eyeball Safeguard state
  const [detectionLevel, setDetectionLevel] = useState<StreamDetectionLevel>(defaultDetectionLevel);
  const [notifyAttendees, setNotifyAttendees] = useState(true);
  const [eyeballSafeguardMode, setEyeballSafeguardMode] = useState<EyeballSafeguardMode>('off');
  const [eyeballPromptOpen, setEyeballPromptOpen] = useState(false);
  const [holdingPeek, setHoldingPeek] = useState(false);
  const [autoShieldOnDetection, setAutoShieldOnDetection] = useState(true);
  const [visualAlertLevel, setVisualAlertLevel] = useState<'clear' | 'elevated' | 'triggered'>(
    'clear'
  );
  const [visualAlertReason, setVisualAlertReason] = useState<string>(
    'XXX Protection Model ready — scanning live video frames'
  );
  const [xxxRating, setXxxRating] = useState<XxxVisualRating>('safe');
  const [xxxConfidence, setXxxConfidence] = useState<number | null>(null);
  const [isScanningFrame, setIsScanningFrame] = useState(false);
  const [lastScanError, setLastScanError] = useState<string | null>(null);
  const detectorCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const scanInFlightRef = useRef<boolean>(false);
  const lastFrameDigestRef = useRef<string>('');
  const lastJoinNonceRef = useRef<number>(0);

  // Single-App Recording state
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [lastRecordingUrl, setLastRecordingUrl] = useState<string | null>(null);
  const [lastRecordedFile, setLastRecordedFile] = useState<File | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const compositorRafRef = useRef<number | null>(null);
  const compositorCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const compositorAudioCtxRef = useRef<AudioContext | null>(null);

  // Video refs for display & camera
  const mainVideoRef = useRef<HTMLVideoElement | null>(null);
  const camVideoRef = useRef<HTMLVideoElement | null>(null);
  const previewCamVideoRef = useRef<HTMLVideoElement | null>(null);

  // Live refs for cleanup & canvas compositing
  const activeSessionRef = useRef<ActiveWindowSession | null>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const cameraPresetRef = useRef<CameraLayoutPreset>(cameraPreset);
  const cameraMirrorRef = useRef<boolean>(cameraMirror);
  const camEnabledRef = useRef<boolean>(camEnabled);
  const micMutedRef = useRef<boolean>(micMuted);

  useEffect(() => {
    activeSessionRef.current = activeSession;
  }, [activeSession]);
  useEffect(() => {
    cameraStreamRef.current = cameraStream;
  }, [cameraStream]);
  useEffect(() => {
    micStreamRef.current = micStream;
  }, [micStream]);
  useEffect(() => {
    cameraPresetRef.current = cameraPreset;
  }, [cameraPreset]);
  useEffect(() => {
    cameraMirrorRef.current = cameraMirror;
  }, [cameraMirror]);
  useEffect(() => {
    camEnabledRef.current = camEnabled;
  }, [camEnabled]);
  useEffect(() => {
    micMutedRef.current = micMuted;
    if (micStreamRef.current) {
      micStreamRef.current.getAudioTracks().forEach((t) => {
        t.enabled = !micMuted;
      });
    }
  }, [micMuted]);

  const hasOverlayOpen = Boolean(activeSession || joinedRemoteInvite);

  // Auto-mute the streamed app video speaker when a music track starts playing (just like videos!)
  const prevMusicActiveRef = useRef(musicTrackActive);
  useEffect(() => {
    if (musicTrackActive && !prevMusicActiveRef.current && activeSession) {
      setStreamSpeakerMuted(true);
    }
    prevMusicActiveRef.current = musicTrackActive;
  }, [musicTrackActive, activeSession]);

  // Handle attendee clicking "Click to Join" / "Safeguard Eyeballs & Join" from notification
  useEffect(() => {
    if (!joinSignal || joinSignal.nonce === lastJoinNonceRef.current) return;
    lastJoinNonceRef.current = joinSignal.nonce;
    setOverlayViewMode('attendee');
    setMinimized(false);
    if (joinSignal.invite) {
      setDetectionLevel(joinSignal.invite.detectionLevel);
      if (!activeSessionRef.current) {
        setJoinedRemoteInvite(joinSignal.invite);
      }
    }
    setEyeballSafeguardMode(joinSignal.safeguardMode);
    setEyeballPromptOpen(joinSignal.safeguardMode === 'blur');
  }, [joinSignal]);

  // Live AI XXX / NSFW Vision Protection Model frame scanner
  const runXxxFrameScan = useCallback(
    async (force = false) => {
      const session = activeSessionRef.current;
      const video = mainVideoRef.current;
      if (!session?.stream || !video || video.readyState < 2 || video.videoWidth === 0 || video.paused) {
        return;
      }
      if (scanInFlightRef.current) return;

      const sampleCanvas = detectorCanvasRef.current || document.createElement('canvas');
      sampleCanvas.width = 320;
      sampleCanvas.height = 180;
      detectorCanvasRef.current = sampleCanvas;
      const ctx = sampleCanvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;

      try {
        ctx.drawImage(video, 0, 0, 320, 180);
        // Fast visual change digest across a 4x4 grid to avoid redundant scans on static frames
        const imgData = ctx.getImageData(0, 0, 320, 180).data;
        let digest = `${detectionLevel}|`;
        for (let gy = 0; gy < 4; gy += 1) {
          for (let gx = 0; gx < 4; gx += 1) {
            const px = Math.floor(((gy + 0.5) / 4) * 180) * 320 + Math.floor(((gx + 0.5) / 4) * 320);
            const idx = px * 4;
            const bucket =
              ((imgData[idx] >> 4) << 8) | ((imgData[idx + 1] >> 4) << 4) | (imgData[idx + 2] >> 4);
            digest += bucket.toString(16);
          }
        }
        if (!force && digest === lastFrameDigestRef.current) {
          return;
        }
        lastFrameDigestRef.current = digest;

        const dataUrl = sampleCanvas.toDataURL('image/jpeg', 0.55);
        const imageBase64 = dataUrl.replace(/^data:image\/jpeg;base64,/, '');
        if (!imageBase64) return;

        scanInFlightRef.current = true;
        setIsScanningFrame(true);

        const result = await scanStreamFrameForXxx({
          imageBase64,
          mimeType: 'image/jpeg',
          protectionLevel: detectionLevel,
          windowTitle: session.entry.title,
        });

        setXxxRating(result.rating);
        setXxxConfidence(result.confidence);
        setLastScanError(null);

        if (result.flagged) {
          setVisualAlertLevel('triggered');
          setVisualAlertReason(result.reason);
          if (autoShieldOnDetection) {
            setEyeballSafeguardMode('blur');
            setEyeballPromptOpen(true);
          }
        } else if (result.rating === 'suggestive' || result.rating === 'adult') {
          setVisualAlertLevel('elevated');
          setVisualAlertReason(result.reason);
        } else {
          setVisualAlertLevel('clear');
          setVisualAlertReason(result.reason);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'AI XXX scanner unavailable';
        setLastScanError(msg);
      } finally {
        scanInFlightRef.current = false;
        setIsScanningFrame(false);
      }
    },
    [autoShieldOnDetection, detectionLevel]
  );

  useEffect(() => {
    const titleToInspect = activeSession?.entry.title || joinedRemoteInvite?.windowTitle || '';
    if (!activeSession && !joinedRemoteInvite) {
      setVisualAlertLevel('clear');
      setVisualAlertReason('XXX Protection Model ready — scanning live video frames');
      setXxxRating('safe');
      setXxxConfidence(null);
      setLastScanError(null);
      lastFrameDigestRef.current = '';
      return;
    }

    const meta = STREAM_DETECTION_META[detectionLevel];
    lastFrameDigestRef.current = '';

    // Instant 0ms title screening while first AI vision frame scan runs
    if (SENSITIVE_WINDOW_RE.test(titleToInspect)) {
      setXxxRating('adult');
      setVisualAlertLevel('triggered');
      setVisualAlertReason(
        `Adult / XXX keyword detected in window title ("${titleToInspect}") under ${meta.shortLabel} protection`
      );
      if (autoShieldOnDetection) {
        setEyeballSafeguardMode('blur');
        setEyeballPromptOpen(true);
      }
    } else if (
      detectionLevel === 'strict' &&
      activeSession &&
      activeSession.entry.category !== 'faze'
    ) {
      setVisualAlertLevel('elevated');
      setVisualAlertReason('External app active — Strict XXX Protection Model scanning live frames');
    } else {
      setVisualAlertLevel('clear');
      setVisualAlertReason(`${meta.shortLabel} XXX Protection Model scanning live video frames`);
    }

    if (!activeSession?.stream) return;

    const initialTimer = window.setTimeout(() => {
      void runXxxFrameScan(true);
    }, 1100);

    const intervalTimer = window.setInterval(() => {
      void runXxxFrameScan(false);
    }, meta.scanIntervalMs);

    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(intervalTimer);
    };
  }, [activeSession, joinedRemoteInvite, detectionLevel, autoShieldOnDetection, runXxxFrameScan]);

  // Notify parent of active status
  useEffect(() => {
    const streamVideoOpen = hasOverlayOpen && !minimized;
    const streamFullSize = hasOverlayOpen && sizeMode === 'full' && !minimized;
    onStatusChange?.({
      active: hasOverlayOpen,
      recording: isRecording,
      activeWindowTitle: activeSession?.entry.title ?? joinedRemoteInvite?.windowTitle ?? '',
      detectionLevel,
      videoActive: streamVideoOpen,
      fullSize: streamFullSize,
    });
  }, [
    hasOverlayOpen,
    minimized,
    sizeMode,
    isRecording,
    activeSession?.entry.title,
    joinedRemoteInvite?.windowTitle,
    detectionLevel,
    onStatusChange,
  ]);

  // Refresh open native desktop windows
  const refreshSystemWindows = useCallback(async () => {
    if (!isDesktop) return;
    setScanningApps(true);
    try {
      const openWins = await listNativeSystemWindows();
      setNativeOpenWindows(openWins);
    } finally {
      setScanningApps(false);
    }
  }, [isDesktop]);

  useEffect(() => {
    if (pickerOpen && isDesktop) {
      void refreshSystemWindows();
    }
  }, [pickerOpen, isDesktop, refreshSystemWindows]);

  // Enumerate cameras & mics
  const refreshDevices = useCallback(async (requestPermission = false) => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) return;
    if (requestPermission && navigator.mediaDevices.getUserMedia) {
      try {
        const temp = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
        temp.getTracks().forEach((t) => t.stop());
      } catch {
        try {
          const tempV = await navigator.mediaDevices.getUserMedia({ video: true });
          tempV.getTracks().forEach((t) => t.stop());
        } catch {
          // ignore
        }
        try {
          const tempA = await navigator.mediaDevices.getUserMedia({ audio: true });
          tempA.getTracks().forEach((t) => t.stop());
        } catch {
          // ignore
        }
      }
    }
    try {
      const list = await navigator.mediaDevices.enumerateDevices();
      const vids = list.filter((d) => d.kind === 'videoinput');
      const auds = list.filter((d) => d.kind === 'audioinput');
      setCameras(vids);
      setMics(auds);
      setSelectedCameraId((prev) =>
        prev && vids.some((v) => v.deviceId === prev) ? prev : vids[0]?.deviceId ?? ''
      );
      setSelectedMicId((prev) =>
        prev && auds.some((a) => a.deviceId === prev) ? prev : auds[0]?.deviceId ?? ''
      );
    } catch {
      // Ignore enumeration failures
    }
  }, []);

  useEffect(() => {
    if (pickerOpen || hasOverlayOpen) {
      void refreshDevices(false);
    }
  }, [pickerOpen, hasOverlayOpen, refreshDevices]);

  // Acquire / update camera MediaStream
  useEffect(() => {
    const needsCam = (pickerOpen || hasOverlayOpen) && camEnabled && cameraPreset !== 'off';
    if (!needsCam) {
      if (cameraStreamRef.current) {
        cameraStreamRef.current.getTracks().forEach((t) => t.stop());
        cameraStreamRef.current = null;
        setCameraStream(null);
      }
      return;
    }

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) return;
    let cancelled = false;
    const constraints: MediaStreamConstraints = {
      video: selectedCameraId
        ? { deviceId: { exact: selectedCameraId }, width: { ideal: 640 }, height: { ideal: 360 } }
        : { width: { ideal: 640 }, height: { ideal: 360 } },
      audio: false,
    };

    navigator.mediaDevices
      .getUserMedia(constraints)
      .then((stream) => {
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        if (cameraStreamRef.current) {
          cameraStreamRef.current.getTracks().forEach((t) => t.stop());
        }
        cameraStreamRef.current = stream;
        setCameraStream(stream);
        void refreshDevices(false);
      })
      .catch(() => {
        if (!cancelled) setCameraStream(null);
      });

    return () => {
      cancelled = true;
    };
  }, [pickerOpen, hasOverlayOpen, camEnabled, cameraPreset, selectedCameraId, refreshDevices]);

  // Acquire / update mic MediaStream + live level meter
  useEffect(() => {
    const needsMic = pickerOpen || hasOverlayOpen;
    if (!needsMic) {
      if (micStreamRef.current) {
        micStreamRef.current.getTracks().forEach((t) => t.stop());
        micStreamRef.current = null;
        setMicStream(null);
      }
      setMicLevel(0);
      return;
    }
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) return;

    let cancelled = false;
    let meterRaf: number | null = null;
    let meterCtx: AudioContext | null = null;

    const constraints: MediaStreamConstraints = {
      video: false,
      audio: selectedMicId
        ? { deviceId: { exact: selectedMicId }, echoCancellation: true, noiseSuppression: true }
        : { echoCancellation: true, noiseSuppression: true },
    };

    navigator.mediaDevices
      .getUserMedia(constraints)
      .then((stream) => {
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        stream.getAudioTracks().forEach((t) => {
          t.enabled = !micMutedRef.current;
        });
        if (micStreamRef.current) {
          micStreamRef.current.getTracks().forEach((t) => t.stop());
        }
        micStreamRef.current = stream;
        setMicStream(stream);
        void refreshDevices(false);

        try {
          meterCtx = new AudioContext();
          const source = meterCtx.createMediaStreamSource(stream);
          const analyser = meterCtx.createAnalyser();
          analyser.fftSize = 256;
          source.connect(analyser);
          const data = new Uint8Array(analyser.frequencyBinCount);
          const tick = () => {
            if (cancelled) return;
            analyser.getByteFrequencyData(data);
            let sum = 0;
            for (let i = 0; i < data.length; i += 1) sum += data[i];
            const avg = sum / Math.max(1, data.length);
            setMicLevel(micMutedRef.current ? 0 : Math.min(1, avg / 90));
            meterRaf = window.requestAnimationFrame(tick);
          };
          meterRaf = window.requestAnimationFrame(tick);
        } catch {
          // AudioContext optional
        }
      })
      .catch(() => {
        if (!cancelled) {
          setMicStream(null);
          setMicLevel(0);
        }
      });

    return () => {
      cancelled = true;
      if (meterRaf !== null) window.cancelAnimationFrame(meterRaf);
      if (meterCtx) void meterCtx.close().catch(() => undefined);
    };
  }, [pickerOpen, hasOverlayOpen, selectedMicId, refreshDevices]);

  // Attach streams to video elements
  useEffect(() => {
    const el = mainVideoRef.current;
    if (!el) return;
    el.srcObject = activeSession?.stream ?? null;
    if (activeSession?.stream) {
      setVideoPaused(false);
      void el.play().catch(() => undefined);
    }
  }, [activeSession, minimized, cameraPreset]);

  useEffect(() => {
    if (camVideoRef.current) {
      camVideoRef.current.srcObject = cameraStream;
    }
    if (previewCamVideoRef.current) {
      previewCamVideoRef.current.srcObject = cameraStream;
    }
  }, [cameraStream, pickerOpen, hasOverlayOpen, cameraPreset, minimized]);

  // Recording elapsed timer
  useEffect(() => {
    if (!isRecording) {
      setRecordSeconds(0);
      return;
    }
    const id = window.setInterval(() => setRecordSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [isRecording]);

  // Toggle Play / Pause on the active video stream (just like videos in MediaViewerDock)
  const handleTogglePlayPause = useCallback(() => {
    const el = mainVideoRef.current;
    if (!el) return;
    if (el.paused) {
      void el.play().catch(() => undefined);
      setVideoPaused(false);
    } else {
      el.pause();
      setVideoPaused(true);
    }
  }, []);

  // Cycle Compact -> Larger -> Full Stage (just like MediaViewerDock)
  const cycleSizeMode = useCallback(() => {
    setMinimized(false);
    setSizeMode((prev) => {
      if (prev === 'compact') return 'expanded';
      if (prev === 'expanded') return 'full';
      return 'compact';
    });
  }, []);

  // Stop recording and create downloadable + playable video File
  const stopRecording = useCallback(() => {
    if (compositorRafRef.current !== null) {
      window.cancelAnimationFrame(compositorRafRef.current);
      compositorRafRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // ignore
      }
    }
    if (compositorAudioCtxRef.current) {
      void compositorAudioCtxRef.current.close().catch(() => undefined);
      compositorAudioCtxRef.current = null;
    }
    setIsRecording(false);
  }, []);

  // Start composited recording for the SINGLE active application
  const startRecording = useCallback(
    (targetSession?: ActiveWindowSession | null) => {
      const session = targetSession ?? activeSessionRef.current;
      if (!session) {
        onNotify('Start an application stream first to record.', 'warning');
        return;
      }
      if (typeof MediaRecorder === 'undefined') {
        onNotify('Recording is not supported in this browser.', 'error');
        return;
      }

      stopRecording();

      const canvas = compositorCanvasRef.current || document.createElement('canvas');
      canvas.width = 1280;
      canvas.height = 720;
      compositorCanvasRef.current = canvas;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        onNotify('Unable to initialize recording canvas.', 'error');
        return;
      }

      const drawFrame = () => {
        const w = canvas.width;
        const h = canvas.height;
        ctx.fillStyle = '#090B0F';
        ctx.fillRect(0, 0, w, h);

        const mainEl = mainVideoRef.current;
        const camEl = camVideoRef.current;
        const preset = cameraPresetRef.current;
        const hasMain = Boolean(mainEl && mainEl.readyState >= 2 && mainEl.videoWidth > 0);
        const hasCam = Boolean(
          camEnabledRef.current &&
            preset !== 'off' &&
            camEl &&
            camEl.readyState >= 2 &&
            camEl.videoWidth > 0
        );

        const drawVideoFit = (
          video: HTMLVideoElement,
          dx: number,
          dy: number,
          dw: number,
          dh: number,
          cover: boolean,
          mirror = false
        ) => {
          const vw = video.videoWidth || 1280;
          const vh = video.videoHeight || 720;
          const scale = cover ? Math.max(dw / vw, dh / vh) : Math.min(dw / vw, dh / vh);
          const rw = vw * scale;
          const rh = vh * scale;
          const ox = dx + (dw - rw) / 2;
          const oy = dy + (dh - rh) / 2;

          ctx.save();
          ctx.beginPath();
          ctx.rect(dx, dy, dw, dh);
          ctx.clip();
          if (mirror) {
            ctx.translate(dx + dw, dy);
            ctx.scale(-1, 1);
            ctx.drawImage(video, (dw - rw) / 2, (dh - rh) / 2, rw, rh);
          } else {
            ctx.drawImage(video, ox, oy, rw, rh);
          }
          ctx.restore();
        };

        if (preset === 'split-right' && hasCam && mainEl && camEl) {
          const mainW = Math.round(w * 0.7);
          const camW = w - mainW;
          if (hasMain) drawVideoFit(mainEl, 0, 0, mainW, h, false, false);
          drawVideoFit(camEl, mainW, 0, camW, h, true, cameraMirrorRef.current);
          ctx.strokeStyle = 'rgba(255,255,255,0.18)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(mainW, 0);
          ctx.lineTo(mainW, h);
          ctx.stroke();
        } else if (preset === 'top-bar' && hasCam && mainEl && camEl) {
          const barH = Math.round(h * 0.24);
          drawVideoFit(camEl, 0, 0, w, barH, true, cameraMirrorRef.current);
          if (hasMain) drawVideoFit(mainEl, 0, barH, w, h - barH, false, false);
        } else {
          if (hasMain && mainEl) {
            drawVideoFit(mainEl, 0, 0, w, h, false, false);
          } else {
            ctx.fillStyle = '#11151E';
            ctx.fillRect(0, 0, w, h);
            ctx.fillStyle = '#E6E8EC';
            ctx.font = '600 28px Inter, system-ui, sans-serif';
            ctx.fillText(session.entry.title, 48, h / 2);
          }

          if (hasCam && camEl) {
            const pad = 24;
            if (preset === 'circle-br') {
              const r = 110;
              const cx = w - pad - r;
              const cy = h - pad - r;
              ctx.save();
              ctx.beginPath();
              ctx.arc(cx, cy, r, 0, Math.PI * 2);
              ctx.clip();
              drawVideoFit(camEl, cx - r, cy - r, r * 2, r * 2, true, cameraMirrorRef.current);
              ctx.restore();
              ctx.strokeStyle = '#38BDF8';
              ctx.lineWidth = 4;
              ctx.beginPath();
              ctx.arc(cx, cy, r, 0, Math.PI * 2);
              ctx.stroke();
            } else {
              const cw = 300;
              const ch = 170;
              const cx = preset === 'pip-bl' || preset === 'pip-tl' ? pad : w - pad - cw;
              const cy = preset === 'pip-tl' || preset === 'pip-tr' ? pad : h - pad - ch;
              drawVideoFit(camEl, cx, cy, cw, ch, true, cameraMirrorRef.current);
              ctx.strokeStyle = 'rgba(56,189,248,0.85)';
              ctx.lineWidth = 3;
              ctx.strokeRect(cx, cy, cw, ch);
            }
          }
        }

        compositorRafRef.current = window.requestAnimationFrame(drawFrame);
      };

      compositorRafRef.current = window.requestAnimationFrame(drawFrame);

      const composedStream = canvas.captureStream(30);

      try {
        const audioCtx = new AudioContext();
        const dest = audioCtx.createMediaStreamDestination();
        let hasAudioSource = false;

        if (session.stream && session.stream.getAudioTracks().length > 0) {
          const appAudioStream = new MediaStream(session.stream.getAudioTracks());
          const appSrc = audioCtx.createMediaStreamSource(appAudioStream);
          appSrc.connect(dest);
          hasAudioSource = true;
        }
        if (micStreamRef.current && micStreamRef.current.getAudioTracks().length > 0) {
          const micSrc = audioCtx.createMediaStreamSource(micStreamRef.current);
          micSrc.connect(dest);
          hasAudioSource = true;
        }
        if (hasAudioSource) {
          dest.stream.getAudioTracks().forEach((track) => composedStream.addTrack(track));
          compositorAudioCtxRef.current = audioCtx;
        } else {
          void audioCtx.close().catch(() => undefined);
        }
      } catch {
        // Video-only recording fallback
      }

      const mimeCandidates = [
        'video/webm;codecs=vp9,opus',
        'video/webm;codecs=vp8,opus',
        'video/webm',
      ];
      const mimeType = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';

      try {
        const recorder = mimeType
          ? new MediaRecorder(composedStream, { mimeType, videoBitsPerSecond: 4_500_000 })
          : new MediaRecorder(composedStream);
        recordedChunksRef.current = [];

        recorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) recordedChunksRef.current.push(ev.data);
        };

        recorder.onstop = () => {
          const blob = new Blob(recordedChunksRef.current, { type: mimeType || 'video/webm' });
          if (blob.size > 0) {
            const url = URL.createObjectURL(blob);
            setLastRecordingUrl((prev) => {
              if (prev) URL.revokeObjectURL(prev);
              return url;
            });
            const safeTitle =
              session.entry.appName
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, '-')
                .replace(/^-|-$/g, '') || 'window-stream';
            const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
            const fileName = `fazer-${safeTitle}-${stamp}.webm`;
            const recordedFile = new File([blob], fileName, {
              type: mimeType || 'video/webm',
              lastModified: Date.now(),
            });
            setLastRecordedFile(recordedFile);
            onRecordingCreated?.(recordedFile);

            const a = document.createElement('a');
            a.href = url;
            a.download = fileName;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            onNotify(`Saved "${fileName}" — ready to play like a video!`);
          }
        };

        mediaRecorderRef.current = recorder;
        recorder.start(1000);
        setIsRecording(true);
        onNotify(`Recording "${session.entry.title}" (only one app records at a time)`);
      } catch (err) {
        if (compositorRafRef.current !== null) {
          window.cancelAnimationFrame(compositorRafRef.current);
          compositorRafRef.current = null;
        }
        onNotify(
          `Could not start recording: ${err instanceof Error ? err.message : 'unsupported codec'}`,
          'error'
        );
      }
    },
    [onNotify, onRecordingCreated, stopRecording]
  );

  // Stop the single active stream & recording cleanly
  const stopActiveStream = useCallback(
    (notifyUser = true) => {
      stopRecording();
      if (activeSessionRef.current?.stream) {
        activeSessionRef.current.stream.getTracks().forEach((t) => t.stop());
      }
      activeSessionRef.current = null;
      setActiveSession(null);
      setJoinedRemoteInvite(null);
      setEyeballPromptOpen(false);
      setVideoPaused(false);
      setMinimized(false);
      setSizeMode('compact');
      if (pinnedOnTop && isDesktop) {
        void applyNativeChameleonWindow({ enabled: false, layer: 'normal', clickThrough: false });
        setPinnedOnTop(false);
      }
      onStreamEnded?.();
      if (notifyUser) onNotify('Window stream ended');
    },
    [isDesktop, onNotify, onStreamEnded, pinnedOnTop, stopRecording]
  );

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (compositorRafRef.current !== null) window.cancelAnimationFrame(compositorRafRef.current);
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      activeSessionRef.current?.stream?.getTracks().forEach((t) => t.stop());
      cameraStreamRef.current?.getTracks().forEach((t) => t.stop());
      micStreamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  // Single-app start/switch handler: stops any prior app stream cleanly before starting the new one
  const startSingleAppStream = useCallback(
    async (entry: SystemWindowEntry, autoRecord = false) => {
      // Enforce single active recording rule: don't silently cut off an active recording on another app
      if (isRecording && activeSessionRef.current && activeSessionRef.current.entry.id !== entry.id) {
        onNotify(
          `Stop recording "${activeSessionRef.current.entry.appName}" first — only one application can be streamed & recorded at a time.`,
          'warning'
        );
        return;
      }

      // If clicking the already-active app, just focus it or start recording it
      if (activeSessionRef.current && activeSessionRef.current.entry.id === entry.id) {
        if (entry.fazeTab) {
          onSwitchAppTab(entry.fazeTab);
        } else if (isDesktop) {
          void launchOrFocusNativeApp({
            appName: entry.appName,
            executablePath: entry.executablePath,
            pid: entry.pid,
          });
        }
        setMinimized(false);
        onClosePicker();
        if (autoRecord && !isRecording) {
          setTimeout(() => startRecording(activeSessionRef.current), 150);
        }
        return;
      }

      const replaceWithNewSession = (session: ActiveWindowSession) => {
        // Stop previous single stream cleanly so only ONE application ever runs
        if (activeSessionRef.current?.stream) {
          activeSessionRef.current.stream.getTracks().forEach((t) => t.stop());
        }
        activeSessionRef.current = session;
        setActiveSession(session);
        setJoinedRemoteInvite(null);
        setMinimized(false);
        setVideoPaused(false);
        setStreamSpeakerMuted(musicTrackActive);
        onClosePicker();
        if (STREAM_DETECTION_META[detectionLevel].autoVeilOnJoin && autoShieldOnDetection) {
          setEyeballSafeguardMode('blur');
          setEyeballPromptOpen(true);
        }
        onStreamStarted?.({ entry: session.entry, detectionLevel, notifyAttendees });
        if (autoRecord) {
          setTimeout(() => startRecording(session), 220);
        }
      };

      // 1. Open / focus the target app
      if (entry.fazeTab) {
        onSwitchAppTab(entry.fazeTab);
        if (entry.fazeTab === 'visualizer') {
          await new Promise((r) => setTimeout(r, 140));
          const canvas = document.querySelector('canvas') as HTMLCanvasElement | null;
          if (canvas && typeof canvas.captureStream === 'function') {
            try {
              const canvasStream = canvas.captureStream(30);
              replaceWithNewSession({
                entry,
                stream: canvasStream,
                kind: 'faze-canvas',
                startedAt: Date.now(),
              });
              onNotify(`Streaming live "${entry.title}"`);
              return;
            } catch {
              // Fall through to getDisplayMedia
            }
          }
        }
      } else if (entry.launchUrl) {
        void openExternalUrl(entry.launchUrl);
      } else if (isDesktop) {
        void launchOrFocusNativeApp({
          appName: entry.appName,
          executablePath: entry.executablePath,
          pid: entry.pid,
        });
      }

      // 2. Capture the live window / browser / game via getDisplayMedia
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getDisplayMedia) {
        onNotify(
          'Screen & window capture is not available in this environment. Use Chrome, Edge, or FAZER Desktop.',
          'warning'
        );
        return;
      }

      try {
        const displayStream = await navigator.mediaDevices.getDisplayMedia({
          video: { frameRate: { ideal: entry.category === 'game' ? 60 : 30, max: 60 } },
          audio: true,
        });

        const videoTrack = displayStream.getVideoTracks()[0];
        const trackLabel = videoTrack?.label?.trim();
        const resolvedEntry: SystemWindowEntry = {
          ...entry,
          title:
            trackLabel && !entry.fazeTab && entry.id.startsWith('browser-current')
              ? trackLabel
              : entry.title,
          isOpen: true,
        };

        const session: ActiveWindowSession = {
          entry: resolvedEntry,
          stream: displayStream,
          kind: 'display',
          startedAt: Date.now(),
        };

        if (videoTrack) {
          videoTrack.onended = () => {
            if (activeSessionRef.current?.entry.id === resolvedEntry.id) {
              stopActiveStream(true);
            }
          };
        }

        replaceWithNewSession(session);
        onNotify(`Streaming "${resolvedEntry.title}" — attendees notified to join`);
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (msg.toLowerCase().includes('cancel') || msg.toLowerCase().includes('denied')) {
          onNotify('Window selection cancelled.', 'info');
        } else {
          onNotify(`Could not capture "${entry.title}": ${msg || 'permission denied'}`, 'warning');
        }
      }
    },
    [
      autoShieldOnDetection,
      detectionLevel,
      isDesktop,
      isRecording,
      musicTrackActive,
      notifyAttendees,
      onClosePicker,
      onNotify,
      onStreamStarted,
      onSwitchAppTab,
      startRecording,
      stopActiveStream,
    ]
  );

  // Browse more apps on system
  const handleBrowseSystemApps = useCallback(async () => {
    setShowBrowseDrawer(true);
    if (isDesktop) {
      setScanningApps(true);
      try {
        const discovered = await browseNativeSystemApps();
        if (discovered.length > 0) {
          setNativeInstalledApps(discovered);
          onNotify(`Found ${discovered.length} installed apps on your system`);
        }
      } finally {
        setScanningApps(false);
      }
    }
  }, [isDesktop, onNotify]);

  const handleAddCustomApp = useCallback(
    (name: string, pathOrUrl: string, category: StreamAppCategory) => {
      const cleanName = name.trim();
      if (!cleanName) return;
      const isUrl = /^https?:\/\//i.test(pathOrUrl.trim());
      const newEntry: SystemWindowEntry = {
        id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: cleanName,
        appName: cleanName,
        category,
        executablePath: !isUrl && pathOrUrl.trim() ? pathOrUrl.trim() : undefined,
        launchUrl: isUrl ? pathOrUrl.trim() : undefined,
        isOpen: false,
      };
      setCustomApps((prev) => {
        const next = [newEntry, ...prev];
        saveCustomApps(next);
        return next;
      });
      setCustomAppName('');
      setCustomAppPath('');
      onNotify(`Added "${cleanName}" to your Stream Apps list`);
    },
    [onNotify]
  );

  const handleRemoveCustomApp = useCallback((id: string) => {
    setCustomApps((prev) => {
      const next = prev.filter((item) => item.id !== id);
      saveCustomApps(next);
      return next;
    });
  }, []);

  const handleFileAppPick = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const files = e.target.files;
      if (!files || files.length === 0) return;
      const picked = files[0];
      const rawName = picked.name.replace(/\.(exe|app|lnk|bat|cmd|sh|desktop|url)$/i, '');
      const fullPath =
        (picked as File & { path?: string }).path || picked.webkitRelativePath || picked.name;
      const lower = rawName.toLowerCase();
      const inferredCategory: StreamAppCategory =
        lower.includes('chrome') ||
        lower.includes('edge') ||
        lower.includes('firefox') ||
        lower.includes('safari') ||
        lower.includes('brave')
          ? 'browser'
          : lower.includes('game') ||
              lower.includes('steam') ||
              lower.includes('epic') ||
              lower.includes('minecraft') ||
              lower.includes('valorant') ||
              lower.includes('roblox') ||
              lower.includes('fortnite')
            ? 'game'
            : customAppCategory;
      handleAddCustomApp(rawName, fullPath, inferredCategory);
      e.target.value = '';
    },
    [customAppCategory, handleAddCustomApp]
  );

  // Merge all apps
  const mergedApps = useMemo(() => {
    const map = new Map<string, SystemWindowEntry>();
    const addEntry = (entry: SystemWindowEntry) => {
      const key = `${entry.category}:${entry.title.toLowerCase()}`;
      if (!map.has(key)) map.set(key, entry);
    };
    FAZE_WINDOWS.forEach(addEntry);
    nativeOpenWindows.forEach(addEntry);
    customApps.forEach(addEntry);
    nativeInstalledApps.forEach(addEntry);
    DEFAULT_BROWSERS_AND_APPS.forEach(addEntry);
    return Array.from(map.values());
  }, [nativeOpenWindows, customApps, nativeInstalledApps]);

  const filteredApps = useMemo(() => {
    const q = appSearch.trim().toLowerCase();
    return mergedApps.filter((item) => {
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.appName.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        (item.executablePath || '').toLowerCase().includes(q)
      );
    });
  }, [mergedApps, categoryFilter, appSearch]);

  // Switchable open windows list in Attendee View
  const attendeeSwitchableWindows = useMemo(() => {
    const list: SystemWindowEntry[] = [];
    const seen = new Set<string>();
    const pushUnique = (e: SystemWindowEntry) => {
      if (seen.has(e.id)) return;
      seen.add(e.id);
      list.push(e);
    };
    if (activeSession) pushUnique(activeSession.entry);
    nativeOpenWindows.forEach(pushUnique);
    FAZE_WINDOWS.forEach(pushUnique);
    DEFAULT_BROWSERS_AND_APPS.filter((a) => a.isOpen).forEach(pushUnique);
    return list;
  }, [activeSession, nativeOpenWindows]);

  const cycleAttendeeWindow = useCallback(
    (dir: -1 | 1) => {
      if (attendeeSwitchableWindows.length <= 1) return;
      const idx = attendeeSwitchableWindows.findIndex((w) => w.id === activeSession?.entry.id);
      const nextIdx =
        idx < 0
          ? 0
          : (idx + dir + attendeeSwitchableWindows.length) % attendeeSwitchableWindows.length;
      void startSingleAppStream(attendeeSwitchableWindows[nextIdx], false);
    },
    [activeSession?.entry.id, attendeeSwitchableWindows, startSingleAppStream]
  );

  // Desktop always-on-top transparent pin
  const handleTogglePinOnTop = useCallback(async () => {
    const next = !pinnedOnTop;
    setPinnedOnTop(next);
    if (isDesktop) {
      await applyNativeChameleonWindow({
        enabled: next,
        layer: next ? 'top' : 'normal',
        clickThrough: false,
      });
      onNotify(next ? 'Pinned transparent overlay above desktop apps' : 'Unpinned desktop overlay');
    } else {
      onNotify(next ? 'Overlay pinned above FAZER workspace' : 'Overlay floating normally');
    }
  }, [isDesktop, onNotify, pinnedOnTop]);

  // Drag handlers (disabled in Full Stage)
  const handleDragStart = (e: React.PointerEvent<HTMLDivElement>) => {
    if (sizeMode === 'full') return;
    if ((e.target as HTMLElement).closest('button, input, select')) return;
    const rect = overlayRef.current?.getBoundingClientRect();
    if (!rect) return;
    dragStateRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: rect.left,
      origY: rect.top,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleDragMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStateRef.current) return;
    const dx = e.clientX - dragStateRef.current.startX;
    const dy = e.clientY - dragStateRef.current.startY;
    const maxX = Math.max(16, window.innerWidth - 260);
    const maxY = Math.max(16, window.innerHeight - 160);
    setOverlayPos({
      x: Math.min(maxX, Math.max(8, dragStateRef.current.origX + dx)),
      y: Math.min(maxY, Math.max(8, dragStateRef.current.origY + dy)),
    });
  };

  const handleDragEnd = () => {
    dragStateRef.current = null;
  };

  const getCategoryIcon = (cat: StreamAppCategory) => {
    if (cat === 'faze') return <Sparkles className="w-4 h-4 text-[#E08E45]" />;
    if (cat === 'browser') return <Globe className="w-4 h-4 text-[#38BDF8]" />;
    if (cat === 'game') return <Gamepad2 className="w-4 h-4 text-emerald-400" />;
    return <AppWindow className="w-4 h-4 text-[#C084FC]" />;
  };

  const getCategoryLabel = (cat: StreamAppCategory) => {
    if (cat === 'faze') return 'FAZE Window';
    if (cat === 'browser') return 'Browser';
    if (cat === 'game') return 'Game';
    return 'System App';
  };

  const isFull = sizeMode === 'full' && !minimized;
  const effectiveMuted = streamSpeakerMuted || overlayViewMode === 'host';

  // Camera overlay CSS positioning for PiP / Circle presets
  const renderCameraOverlay = () => {
    if (!camEnabled || cameraPreset === 'off') return null;
    if (cameraPreset === 'split-right' || cameraPreset === 'top-bar') return null;

    const posClasses: Record<
      Exclude<CameraLayoutPreset, 'split-right' | 'top-bar' | 'off'>,
      string
    > = {
      'pip-br': 'bottom-2.5 right-2.5 w-[30%] aspect-video rounded-lg',
      'pip-bl': 'bottom-2.5 left-2.5 w-[30%] aspect-video rounded-lg',
      'pip-tr': 'top-2.5 right-2.5 w-[30%] aspect-video rounded-lg',
      'pip-tl': 'top-2.5 left-2.5 w-[30%] aspect-video rounded-lg',
      'circle-br': 'bottom-2.5 right-2.5 w-24 h-24 sm:w-28 sm:h-28 rounded-full',
    };

    return (
      <div
        className={`absolute ${posClasses[cameraPreset]} overflow-hidden border-2 border-[#38BDF8]/80 shadow-xl bg-[#0B0C0E]/80 z-10`}
      >
        {cameraStream ? (
          <video
            ref={camVideoRef}
            autoPlay
            muted
            playsInline
            className={`w-full h-full object-cover ${cameraMirror ? '-scale-x-100' : ''}`}
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center text-[10px] text-[#9AA1AC] gap-1">
            <Camera className="w-4 h-4 text-[#38BDF8]" />
            <span>No Camera</span>
          </div>
        )}
      </div>
    );
  };

  return (
    <>
      <input
        ref={filePickerRef}
        type="file"
        accept=".exe,.app,.lnk,.bat,.cmd,.sh,.desktop,.url,*"
        onChange={handleFileAppPick}
        className="hidden"
      />

      {/* ─── A. START WINDOW STREAM PICKER MODAL (Single Active Application) ─── */}
      {pickerOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6">
          <div className="w-full max-w-5xl max-h-[90vh] rounded-2xl bg-[#111318] border border-white/15 shadow-2xl flex flex-col overflow-hidden">
            {/* Header */}
            <div className="px-5 py-3.5 border-b border-white/10 bg-[#151821] flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-[#38BDF8]/15 border border-[#38BDF8]/40 flex items-center justify-center">
                  <Monitor className="w-5 h-5 text-[#38BDF8]" />
                </div>
                <div>
                  <h2 className="text-sm sm:text-base font-semibold text-[#F3F4F6] flex items-center gap-2">
                    <span>Start Window Stream</span>
                    {activeJam && (
                      <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-[#E08E45]/15 text-[#E08E45] border border-[#E08E45]/30">
                        Jam: {activeJam.title}
                      </span>
                    )}
                  </h2>
                  <p className="text-[11px] text-[#9AA1AC]">
                    Pick one browser, FAZE window, game, or app to open, stream &amp; record — plays
                    just like videos in FAZER and notifies attendees to join.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {activeSession && (
                  <button
                    type="button"
                    onClick={() => (isRecording ? stopRecording() : startRecording(activeSession))}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                      isRecording
                        ? 'bg-red-500 text-white hover:bg-red-600'
                        : 'bg-red-500/15 text-red-300 border border-red-500/40 hover:bg-red-500/25'
                    }`}
                  >
                    {isRecording ? (
                      <>
                        <Square className="w-3 h-3 fill-current" />
                        <span>Stop Rec ({formatTimer(recordSeconds)})</span>
                      </>
                    ) : (
                      <>
                        <Circle className="w-3 h-3 fill-current text-red-400" />
                        <span>Record Active App</span>
                      </>
                    )}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleBrowseSystemApps()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#1C212E] border border-[#38BDF8]/35 text-[#38BDF8] hover:bg-[#232A3A] transition-colors"
                >
                  <FolderSearch className="w-3.5 h-3.5" />
                  <span>Browse More Apps</span>
                </button>
                <button
                  type="button"
                  onClick={onClosePicker}
                  className="p-1.5 rounded-lg text-[#9AA1AC] hover:text-white hover:bg-white/10"
                  aria-label="Close Window Stream picker"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Active Single-App Lock Banner when an app is currently streaming or recording */}
            {activeSession && (
              <div className="px-5 py-2 bg-[#101826] border-b border-[#38BDF8]/30 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <Radio className="w-3.5 h-3.5 text-[#38BDF8] animate-pulse shrink-0" />
                  <span className="text-[#E6E8EC] truncate">
                    Active App (1 at a time):{' '}
                    <strong className="text-white">{activeSession.entry.title}</strong>
                    {isRecording && (
                      <span className="ml-2 text-red-300 font-semibold">
                        · Recording {formatTimer(recordSeconds)}
                      </span>
                    )}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onClosePicker();
                      setMinimized(false);
                    }}
                    className="px-2.5 py-1 rounded-md text-[11px] font-medium bg-[#38BDF8]/20 text-[#38BDF8] border border-[#38BDF8]/40 hover:bg-[#38BDF8]/30"
                  >
                    Return to Player
                  </button>
                  <button
                    type="button"
                    onClick={() => stopActiveStream(true)}
                    className="px-2.5 py-1 rounded-md text-[11px] font-medium bg-red-500/20 text-red-200 border border-red-500/40 hover:bg-red-500/35"
                  >
                    Stop Stream
                  </button>
                </div>
              </div>
            )}

            {/* Modal Body */}
            <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
              {/* LEFT: Single-Select App & Window List */}
              <div className="lg:col-span-7 flex flex-col min-h-0 border-b lg:border-b-0 lg:border-r border-white/10">
                <div className="p-3.5 border-b border-white/10 bg-[#0E1015] space-y-2.5">
                  <div className="flex items-center gap-2">
                    <div className="relative flex-1">
                      <Search className="w-3.5 h-3.5 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={appSearch}
                        onChange={(e) => setAppSearch(e.target.value)}
                        placeholder="Search browsers, FAZE windows, games, or apps…"
                        className="w-full rounded-lg bg-[#161922] border border-white/10 pl-8 pr-3 py-1.5 text-xs text-[#F3F4F6] placeholder-[#71717A] focus:outline-none focus:border-[#38BDF8]"
                      />
                    </div>
                    {isDesktop && (
                      <button
                        type="button"
                        onClick={() => void refreshSystemWindows()}
                        disabled={scanningApps}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs bg-[#161922] border border-white/10 text-[#D1D5DB] hover:text-white hover:border-white/20"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${scanningApps ? 'animate-spin' : ''}`} />
                        <span className="hidden sm:inline">Refresh</span>
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        { id: 'all', label: `All (${mergedApps.length})` },
                        { id: 'faze', label: 'FAZE Windows' },
                        { id: 'browser', label: 'Open Browsers' },
                        { id: 'game', label: 'Games' },
                        { id: 'app', label: 'System Apps' },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setCategoryFilter(tab.id)}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
                          categoryFilter === tab.id
                            ? 'bg-[#38BDF8] text-[#0B0C0E] font-semibold'
                            : 'bg-[#161922] text-[#9AA1AC] hover:text-white border border-white/10'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  {showBrowseDrawer && (
                    <div className="rounded-xl bg-[#141824] border border-[#38BDF8]/30 p-3 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-[#F3F4F6] flex items-center gap-1.5">
                          <FolderSearch className="w-3.5 h-3.5 text-[#38BDF8]" />
                          Browse System Apps &amp; Games
                        </span>
                        <button
                          type="button"
                          onClick={() => setShowBrowseDrawer(false)}
                          className="text-[11px] text-[#9AA1AC] hover:text-white"
                        >
                          Hide
                        </button>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => filePickerRef.current?.click()}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#38BDF8] text-[#0B0C0E] hover:bg-[#7DD3FC]"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Choose App / Game File (.exe / .app)</span>
                        </button>
                        {isDesktop && (
                          <button
                            type="button"
                            onClick={() => void handleBrowseSystemApps()}
                            disabled={scanningApps}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs bg-[#1E2433] border border-white/10 text-[#E6E8EC] hover:border-[#38BDF8]/50"
                          >
                            <RefreshCw
                              className={`w-3.5 h-3.5 ${scanningApps ? 'animate-spin' : ''}`}
                            />
                            <span>Scan Installed Apps</span>
                          </button>
                        )}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                        <input
                          type="text"
                          value={customAppName}
                          onChange={(e) => setCustomAppName(e.target.value)}
                          placeholder="App or Game name (e.g. Valorant, Ableton)"
                          className="sm:col-span-5 rounded-md bg-[#0B0C0E] border border-white/10 px-2.5 py-1.5 text-xs text-white placeholder-[#71717A]"
                        />
                        <input
                          type="text"
                          value={customAppPath}
                          onChange={(e) => setCustomAppPath(e.target.value)}
                          placeholder="Optional path or https:// web app URL"
                          className="sm:col-span-4 rounded-md bg-[#0B0C0E] border border-white/10 px-2.5 py-1.5 text-xs text-white placeholder-[#71717A]"
                        />
                        <select
                          value={customAppCategory}
                          onChange={(e) => setCustomAppCategory(e.target.value as StreamAppCategory)}
                          aria-label="Custom app category"
                          className="sm:col-span-3 rounded-md bg-[#0B0C0E] border border-white/10 px-2 py-1.5 text-xs text-[#E6E8EC]"
                        >
                          <option value="game">Game</option>
                          <option value="app">System App</option>
                          <option value="browser">Browser</option>
                        </select>
                      </div>
                      <div className="flex justify-end">
                        <button
                          type="button"
                          disabled={!customAppName.trim()}
                          onClick={() =>
                            handleAddCustomApp(customAppName, customAppPath, customAppCategory)
                          }
                          className="px-3 py-1 rounded-md text-xs font-semibold bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59] disabled:opacity-40"
                        >
                          Add to Stream List
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* App List */}
                <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-white/5 p-2 space-y-1">
                  {filteredApps.length === 0 ? (
                    <div className="py-12 text-center text-xs text-[#9AA1AC] space-y-2">
                      <p>No matching apps or windows found.</p>
                      <button
                        type="button"
                        onClick={() => void handleBrowseSystemApps()}
                        className="px-3 py-1.5 rounded-lg bg-[#1C212E] border border-[#38BDF8]/40 text-[#38BDF8] hover:bg-[#232A3A]"
                      >
                        Browse More Apps on System
                      </button>
                    </div>
                  ) : (
                    filteredApps.map((entry) => {
                      const isThisActive = activeSession?.entry.id === entry.id;
                      const isOtherRecording = isRecording && !isThisActive;
                      const isCustom = entry.id.startsWith('custom-');
                      return (
                        <div
                          key={entry.id}
                          className={`group flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl border transition-colors ${
                            isThisActive
                              ? 'bg-[#38BDF8]/12 border-[#38BDF8]/50'
                              : isOtherRecording
                                ? 'bg-[#12141B]/50 border-transparent opacity-55'
                                : 'bg-[#14171F]/70 border-transparent hover:bg-[#191D28] hover:border-white/10'
                          }`}
                        >
                          <button
                            type="button"
                            disabled={isOtherRecording}
                            onClick={() => void startSingleAppStream(entry, false)}
                            className="flex-1 min-w-0 flex items-center gap-3 text-left disabled:cursor-not-allowed"
                          >
                            <div className="w-9 h-9 rounded-lg bg-[#0D0F14] border border-white/10 flex items-center justify-center shrink-0">
                              {getCategoryIcon(entry.category)}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2">
                                <span className="text-xs sm:text-sm font-medium text-[#F3F4F6] truncate group-hover:text-white">
                                  {entry.title}
                                </span>
                                {entry.isOpen && !isThisActive && (
                                  <span className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 shrink-0">
                                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                                    Open
                                  </span>
                                )}
                                {isThisActive && (
                                  <span className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded bg-[#38BDF8]/20 text-[#38BDF8] border border-[#38BDF8]/40 shrink-0">
                                    {isRecording ? 'Recording' : 'Active'}
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-[#9AA1AC] truncate">
                                {getCategoryLabel(entry.category)}
                                {entry.executablePath
                                  ? ` · ${entry.executablePath}`
                                  : entry.launchUrl
                                    ? ` · ${entry.launchUrl}`
                                    : entry.fazeTab
                                      ? ' · Instant FAZE Window'
                                      : isOtherRecording
                                        ? ' · Stop current recording to switch'
                                        : ' · Click to open & stream'}
                              </div>
                            </div>
                          </button>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              disabled={isOtherRecording}
                              onClick={() => void startSingleAppStream(entry, false)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-[#38BDF8] text-[#0B0C0E] hover:bg-[#7DD3FC] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                              title={
                                isOtherRecording
                                  ? 'Only one application can stream & record at a time'
                                  : isThisActive
                                    ? `Focus ${entry.title}`
                                    : activeSession
                                      ? `Switch stream to ${entry.title}`
                                      : `Open and stream ${entry.title}`
                              }
                            >
                              <Play className="w-3 h-3 fill-current" />
                              <span>
                                {isThisActive ? 'Focus' : activeSession ? 'Switch' : 'Stream'}
                              </span>
                            </button>

                            <button
                              type="button"
                              disabled={isOtherRecording}
                              onClick={() => {
                                if (isThisActive && isRecording) {
                                  stopRecording();
                                } else {
                                  void startSingleAppStream(entry, true);
                                }
                              }}
                              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold disabled:opacity-35 disabled:cursor-not-allowed transition-colors ${
                                isThisActive && isRecording
                                  ? 'bg-red-500 text-white hover:bg-red-600'
                                  : 'bg-red-500/15 text-red-300 border border-red-500/35 hover:bg-red-500/25'
                              }`}
                              title={
                                isOtherRecording
                                  ? 'Stop current recording first — only one app can record at a time'
                                  : `Stream & Record ${entry.title}`
                              }
                            >
                              {isThisActive && isRecording ? (
                                <>
                                  <Square className="w-3 h-3 fill-current" />
                                  <span>Stop</span>
                                </>
                              ) : (
                                <>
                                  <Circle className="w-2.5 h-2.5 fill-current text-red-400" />
                                  <span>Record</span>
                                </>
                              )}
                            </button>

                            {isCustom && (
                              <button
                                type="button"
                                onClick={() => handleRemoveCustomApp(entry.id)}
                                className="p-1.5 rounded-lg text-[#71717A] hover:text-red-400 hover:bg-white/5"
                                title="Remove custom app"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* RIGHT: Camera, Mic, Presets & Detection Level */}
              <div className="lg:col-span-5 flex flex-col min-h-0 overflow-y-auto p-4 space-y-4 bg-[#0D0F14]">
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#F3F4F6] flex items-center gap-1.5">
                      <Camera className="w-3.5 h-3.5 text-[#38BDF8]" />
                      Camera &amp; Mic Setup
                    </span>
                    <button
                      type="button"
                      onClick={() => void refreshDevices(true)}
                      className="inline-flex items-center gap-1 text-[11px] text-[#38BDF8] hover:text-[#7DD3FC]"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>Detect Devices</span>
                    </button>
                  </div>

                  {/* Camera Preset Live Preview */}
                  <div className="relative w-full aspect-video rounded-xl bg-gradient-to-br from-[#161B26] via-[#10131C] to-[#090B10] border border-white/10 overflow-hidden flex flex-col">
                    {cameraPreset === 'top-bar' && camEnabled ? (
                      <>
                        <div className="h-[28%] w-full bg-black/60 border-b border-[#38BDF8]/40 overflow-hidden">
                          {cameraStream ? (
                            <video
                              ref={previewCamVideoRef}
                              autoPlay
                              muted
                              playsInline
                              className={`w-full h-full object-cover ${cameraMirror ? '-scale-x-100' : ''}`}
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-[11px] text-[#9AA1AC]">
                              Camera Top Strip Preview
                            </div>
                          )}
                        </div>
                        <div className="flex-1 flex items-center justify-center text-[11px] text-[#71717A]">
                          Streamed Window / Game Stage
                        </div>
                      </>
                    ) : cameraPreset === 'split-right' && camEnabled ? (
                      <div className="flex-1 flex">
                        <div className="w-[68%] h-full flex items-center justify-center text-[11px] text-[#71717A] border-r border-white/10">
                          Streamed Window / Game
                        </div>
                        <div className="w-[32%] h-full bg-black/60 overflow-hidden">
                          {cameraStream ? (
                            <video
                              ref={previewCamVideoRef}
                              autoPlay
                              muted
                              playsInline
                              className={`w-full h-full object-cover ${cameraMirror ? '-scale-x-100' : ''}`}
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-[10px] text-[#9AA1AC] px-2 text-center">
                              Camera Split
                            </div>
                          )}
                        </div>
                      </div>
                    ) : (
                      <div className="relative flex-1 flex items-center justify-center">
                        <div className="text-center space-y-1">
                          <Monitor className="w-7 h-7 text-white/20 mx-auto" />
                          <p className="text-[11px] text-[#71717A]">
                            Transparent Guest Window Preview
                          </p>
                        </div>
                        {camEnabled && cameraPreset !== 'off' && (
                          <div
                            className={`absolute overflow-hidden border-2 border-[#38BDF8]/80 bg-black/80 shadow-lg ${
                              cameraPreset === 'pip-br'
                                ? 'bottom-2 right-2 w-[34%] aspect-video rounded-md'
                                : cameraPreset === 'pip-bl'
                                  ? 'bottom-2 left-2 w-[34%] aspect-video rounded-md'
                                  : cameraPreset === 'pip-tr'
                                    ? 'top-2 right-2 w-[34%] aspect-video rounded-md'
                                    : cameraPreset === 'pip-tl'
                                      ? 'top-2 left-2 w-[34%] aspect-video rounded-md'
                                      : 'bottom-2 right-2 w-20 h-20 rounded-full'
                            }`}
                          >
                            {cameraStream ? (
                              <video
                                ref={previewCamVideoRef}
                                autoPlay
                                muted
                                playsInline
                                className={`w-full h-full object-cover ${cameraMirror ? '-scale-x-100' : ''}`}
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-[10px] text-[#9AA1AC]">
                                <Camera className="w-3.5 h-3.5 text-[#38BDF8]" />
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Camera & Mic Pickers */}
                <div className="space-y-2.5">
                  <div>
                    <label className="block text-[11px] font-medium text-[#9AA1AC] mb-1">
                      System Camera
                    </label>
                    <div className="flex items-center gap-2">
                      <select
                        value={selectedCameraId}
                        onChange={(e) => setSelectedCameraId(e.target.value)}
                        aria-label="Select system camera"
                        className="flex-1 min-w-0 rounded-lg bg-[#161922] border border-white/10 px-2.5 py-1.5 text-xs text-[#F3F4F6] focus:outline-none focus:border-[#38BDF8]"
                      >
                        {cameras.length === 0 ? (
                          <option value="">Default System Camera</option>
                        ) : (
                          cameras.map((cam, idx) => (
                            <option key={cam.deviceId || idx} value={cam.deviceId}>
                              {cam.label || `Camera ${idx + 1}`}
                            </option>
                          ))
                        )}
                      </select>
                      <button
                        type="button"
                        onClick={() => setCamEnabled((v) => !v)}
                        className={`p-1.5 rounded-lg border text-xs ${
                          camEnabled
                            ? 'bg-[#38BDF8]/15 border-[#38BDF8]/40 text-[#38BDF8]'
                            : 'bg-[#161922] border-white/10 text-[#71717A]'
                        }`}
                        title={camEnabled ? 'Disable camera' : 'Enable camera'}
                      >
                        {camEnabled ? (
                          <Camera className="w-4 h-4" />
                        ) : (
                          <CameraOff className="w-4 h-4" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => setCameraMirror((v) => !v)}
                        className={`px-2 py-1.5 rounded-lg border text-[11px] ${
                          cameraMirror
                            ? 'bg-white/10 border-white/20 text-white'
                            : 'bg-[#161922] border-white/10 text-[#9AA1AC]'
                        }`}
                      >
                        Mirror
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-[#9AA1AC] mb-1">
                      System Microphone
                    </label>
                    <div className="flex items-center gap-2">
                      <select
                        value={selectedMicId}
                        onChange={(e) => setSelectedMicId(e.target.value)}
                        aria-label="Select system microphone"
                        className="flex-1 min-w-0 rounded-lg bg-[#161922] border border-white/10 px-2.5 py-1.5 text-xs text-[#F3F4F6] focus:outline-none focus:border-[#38BDF8]"
                      >
                        {mics.length === 0 ? (
                          <option value="">Default System Microphone</option>
                        ) : (
                          mics.map((mic, idx) => (
                            <option key={mic.deviceId || idx} value={mic.deviceId}>
                              {mic.label || `Microphone ${idx + 1}`}
                            </option>
                          ))
                        )}
                      </select>
                      <button
                        type="button"
                        onClick={() => setMicMuted((v) => !v)}
                        className={`p-1.5 rounded-lg border ${
                          !micMuted
                            ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                            : 'bg-red-500/15 border-red-500/40 text-red-300'
                        }`}
                      >
                        {micMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                      </button>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                      <div
                        className="h-full bg-emerald-400 transition-all duration-75"
                        style={{ width: `${Math.round(micLevel * 100)}%` }}
                      />
                    </div>
                  </div>
                </div>

                {/* Camera Position Presets */}
                <div className="space-y-2">
                  <span className="text-xs font-semibold text-[#F3F4F6] flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-[#E08E45]" />
                    Camera Position Presets
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    {CAMERA_PRESETS.map((preset) => {
                      const active = cameraPreset === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => {
                            setCameraPreset(preset.id);
                            if (preset.id !== 'off') setCamEnabled(true);
                          }}
                          className={`flex items-center gap-2.5 p-2 rounded-xl border text-left transition-colors ${
                            active
                              ? 'bg-[#38BDF8]/15 border-[#38BDF8]/60 text-white'
                              : 'bg-[#14171F] border-white/10 text-[#9AA1AC] hover:text-white hover:border-white/20'
                          }`}
                        >
                          <PresetDiagram preset={preset.id} active={active} />
                          <span className="text-[11px] font-medium leading-tight">
                            {preset.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* XXX Protection Level Model & Attendee Notification */}
                <div className="pt-2 border-t border-white/10 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#F3F4F6] flex items-center gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                      XXX Protection Level Model
                    </span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                      {STREAM_DETECTION_META[detectionLevel].shortLabel}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['strict', 'standard', 'relaxed'] as StreamDetectionLevel[]).map((lvl) => (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => setDetectionLevel(lvl)}
                        className={`px-2 py-1.5 rounded-lg border text-[11px] font-medium transition-colors ${
                          detectionLevel === lvl
                            ? lvl === 'strict'
                              ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                              : lvl === 'standard'
                                ? 'bg-[#38BDF8]/20 border-[#38BDF8] text-[#7DD3FC]'
                                : 'bg-amber-500/20 border-amber-400 text-amber-200'
                            : 'bg-[#14171F] border-white/10 text-[#9AA1AC] hover:text-white'
                        }`}
                      >
                        {STREAM_DETECTION_META[lvl].shortLabel}
                      </button>
                    ))}
                  </div>
                  <p className="text-[11px] text-[#9AA1AC] leading-snug">
                    {STREAM_DETECTION_META[detectionLevel].description}
                  </p>
                  <label className="flex items-center justify-between gap-2 text-[11px] text-[#D1D5DB] bg-[#14171F] border border-white/10 rounded-lg px-2.5 py-1.5 cursor-pointer">
                    <span className="flex items-center gap-1.5">
                      <BellRing className="w-3.5 h-3.5 text-[#E08E45]" />
                      Notify attendees to click &amp; join stream
                    </span>
                    <input
                      type="checkbox"
                      checked={notifyAttendees}
                      onChange={(e) => setNotifyAttendees(e.target.checked)}
                      className="accent-[#38BDF8]"
                    />
                  </label>
                </div>

                {/* Transparency Slider */}
                <div className="pt-1 border-t border-white/10 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-[#9AA1AC] flex items-center gap-1.5">
                      <SlidersHorizontal className="w-3 h-3 text-[#38BDF8]" />
                      Guest Window Transparency
                    </span>
                    <span className="text-[#E6E8EC] font-medium">
                      {Math.round(overlayOpacity * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.25}
                    max={0.95}
                    step={0.05}
                    value={overlayOpacity}
                    onChange={(e) => setOverlayOpacity(parseFloat(e.target.value))}
                    className="w-full accent-[#38BDF8]"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ─── B. TRANSPARENT GUEST / ATTENDEE VIDEO-STYLE OVERLAY PLAYER ABOVE THE APP ─── */}
      {hasOverlayOpen && (
        <div
          ref={overlayRef}
          style={{
            backgroundColor: `rgba(11, 13, 18, ${overlayOpacity})`,
            ...(isFull
              ? {}
              : overlayPos
                ? { left: `${overlayPos.x}px`, top: `${overlayPos.y}px` }
                : { right: '16px', bottom: '92px' }),
          }}
          className={`fixed overflow-hidden border border-white/20 backdrop-blur-md shadow-[0_18px_60px_rgba(0,0,0,0.72)] flex flex-col select-none transition-[width,height] duration-200 ${
            isFull
              ? 'inset-3 sm:inset-5 z-50 rounded-2xl'
              : sizeMode === 'expanded'
                ? 'z-40 w-[92vw] sm:w-[600px] rounded-2xl'
                : 'z-40 w-[340px] sm:w-[410px] rounded-2xl'
          }`}
        >
          {/* Draggable Glass Header (Video Player Chrome) */}
          <div
            onPointerDown={handleDragStart}
            onPointerMove={handleDragMove}
            onPointerUp={handleDragEnd}
            className={`px-3 py-2 border-b border-white/15 bg-black/40 flex items-center justify-between gap-2 ${
              isFull ? '' : 'cursor-grab active:cursor-grabbing'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              {!isFull && <GripHorizontal className="w-3.5 h-3.5 text-white/40 shrink-0" />}
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-[#38BDF8]/20 text-[#38BDF8] border border-[#38BDF8]/40 shrink-0">
                <Radio className="w-2.5 h-2.5 animate-pulse" />
                LIVE
              </span>
              {isRecording && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-red-500/90 text-white shrink-0">
                  <Circle className="w-2 h-2 fill-current animate-pulse" />
                  REC {formatTimer(recordSeconds)}
                </span>
              )}
              <span className="text-xs font-medium text-white truncate">
                {activeSession
                  ? activeSession.entry.title
                  : `${joinedRemoteInvite?.hostName ?? 'Host'} · ${joinedRemoteInvite?.windowTitle ?? 'Window Stream'}`}
              </span>
              <span
                className={`hidden sm:inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium border shrink-0 ${
                  visualAlertLevel === 'triggered'
                    ? 'bg-red-500/25 border-red-400/60 text-red-200'
                    : visualAlertLevel === 'elevated'
                      ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                      : 'bg-emerald-500/15 border-emerald-400/35 text-emerald-300'
                }`}
                title={lastScanError ? `XXX Scanner: ${lastScanError}` : visualAlertReason}
              >
                {visualAlertLevel === 'triggered' ? (
                  <ShieldAlert className="w-2.5 h-2.5" />
                ) : (
                  <ShieldCheck className="w-2.5 h-2.5" />
                )}
                <span>
                  {visualAlertLevel === 'triggered'
                    ? `XXX ${XXX_RATING_LABELS[xxxRating]}`
                    : isScanningFrame
                      ? 'XXX Scan…'
                      : `XXX ${STREAM_DETECTION_META[detectionLevel].shortLabel}`}
                </span>
              </span>
            </div>

            {/* Video-like Top Controls: Attendee/Host, Speaker Mute, Audio Only, Larger/Full Stage/Shrink, Pin, Close */}
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() =>
                  setOverlayViewMode((m) => (m === 'attendee' ? 'host' : 'attendee'))
                }
                className="inline-flex items-center gap-1 px-1.5 py-1 rounded-md text-[10px] font-semibold bg-white/10 hover:bg-white/20 text-white"
                title="Switch between Guest Attendee view and Host view"
              >
                {overlayViewMode === 'attendee' ? (
                  <>
                    <Users className="w-3 h-3 text-[#38BDF8]" />
                    <span className="hidden sm:inline">Attendee</span>
                  </>
                ) : (
                  <>
                    <Eye className="w-3 h-3 text-[#E08E45]" />
                    <span className="hidden sm:inline">Host</span>
                  </>
                )}
              </button>

              {activeSession && (
                <button
                  type="button"
                  onClick={() => setStreamSpeakerMuted((m) => !m)}
                  className={`px-1.5 py-1 rounded-md text-[10px] inline-flex items-center gap-1 transition-colors ${
                    effectiveMuted
                      ? 'bg-[#E08E45]/20 border border-[#E08E45]/60 text-[#E08E45] font-semibold'
                      : 'text-white/75 hover:text-white hover:bg-white/10 border border-transparent'
                  }`}
                  title={
                    effectiveMuted
                      ? 'Stream speaker muted — click to unmute'
                      : 'Mute stream speaker (keeps playing video while music plays)'
                  }
                >
                  {effectiveMuted ? (
                    <>
                      <VolumeX className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Muted</span>
                    </>
                  ) : (
                    <Volume2 className="w-3.5 h-3.5" />
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setMinimized((v) => !v);
                  if (!minimized) setSizeMode('compact');
                }}
                className="px-1.5 py-1 rounded-md text-[10px] text-white/75 hover:text-white hover:bg-white/10"
                title={minimized ? 'Show video stream' : 'Collapse to audio-only bar'}
              >
                {minimized ? 'Show' : 'Audio Only'}
              </button>

              <button
                type="button"
                onClick={() => void handleTogglePinOnTop()}
                className={`p-1 rounded-md transition-colors ${
                  pinnedOnTop
                    ? 'bg-[#38BDF8]/25 text-[#38BDF8]'
                    : 'text-white/70 hover:text-white hover:bg-white/10'
                }`}
                title={pinnedOnTop ? 'Unpin from top' : 'Pin transparent window above apps'}
              >
                {pinnedOnTop ? <Pin className="w-3.5 h-3.5" /> : <PinOff className="w-3.5 h-3.5" />}
              </button>

              {!minimized && (
                <button
                  type="button"
                  onClick={cycleSizeMode}
                  className="px-1.5 py-1 rounded-md text-[10px] text-white/75 hover:text-white hover:bg-white/10 inline-flex items-center gap-1"
                  title={
                    isFull
                      ? 'Shrink to Compact PiP'
                      : sizeMode === 'expanded'
                        ? 'Expand to Full Stage'
                        : 'Larger Player'
                  }
                >
                  {isFull ? (
                    <>
                      <Minimize2 className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Shrink</span>
                    </>
                  ) : (
                    <>
                      <Maximize2 className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">
                        {sizeMode === 'expanded' ? 'Full Stage' : 'Larger'}
                      </span>
                    </>
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={() => stopActiveStream(true)}
                className="p-1 rounded-md text-red-300 hover:text-white hover:bg-red-500/40"
                title="Stop Window Stream"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Attendee Open Application / Window Switcher Bar (switches the single active app) */}
          {!minimized && (
            <div className="px-2.5 py-1.5 border-b border-white/10 bg-black/25 flex items-center gap-1.5">
              <button
                type="button"
                disabled={isRecording}
                onClick={() => cycleAttendeeWindow(-1)}
                className="p-1 rounded bg-white/10 hover:bg-white/20 text-white/80 disabled:opacity-35 shrink-0"
                title={
                  isRecording
                    ? 'Stop recording before switching apps'
                    : 'Previous open application/window'
                }
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>

              <div className="flex-1 min-w-0 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {attendeeSwitchableWindows.slice(0, 10).map((win) => {
                  const isCurrent = activeSession?.entry.id === win.id;
                  return (
                    <button
                      key={win.id}
                      type="button"
                      disabled={isRecording && !isCurrent}
                      onClick={() => void startSingleAppStream(win, false)}
                      className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-[11px] whitespace-nowrap transition-colors shrink-0 disabled:opacity-40 ${
                        isCurrent
                          ? 'bg-[#38BDF8] text-[#0B0C0E] font-semibold'
                          : 'bg-white/10 text-white/80 hover:text-white hover:bg-white/20'
                      }`}
                      title={`Switch to ${win.title}`}
                    >
                      {isCurrent && <span className="w-1.5 h-1.5 rounded-full bg-[#0B0C0E]" />}
                      <span className="max-w-[120px] truncate">{win.appName}</span>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                disabled={isRecording}
                onClick={() => cycleAttendeeWindow(1)}
                className="p-1 rounded bg-white/10 hover:bg-white/20 text-white/80 disabled:opacity-35 shrink-0"
                title={
                  isRecording
                    ? 'Stop recording before switching apps'
                    : 'Next open application/window'
                }
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={onOpenPicker}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-semibold bg-[#E08E45]/20 text-[#E08E45] border border-[#E08E45]/40 hover:bg-[#E08E45]/30 shrink-0"
                title="Browse apps & switch windows"
              >
                <Plus className="w-3 h-3" />
                <span>Apps</span>
              </button>
            </div>
          )}

          {/* Video Viewport (Plays Like Videos: click to expand, Play/Pause, Camera Preset, Eyeball Safeguard) */}
          {!minimized && (
            <div
              className={`relative w-full bg-black/60 overflow-hidden flex flex-col ${
                isFull ? 'flex-1 min-h-[260px]' : sizeMode === 'expanded' ? 'h-[340px]' : 'h-[215px]'
              }`}
            >
              <div
                onClick={() => {
                  if (!isFull && !eyeballPromptOpen && eyeballSafeguardMode !== 'blur') {
                    cycleSizeMode();
                  }
                }}
                className={`relative flex-1 min-h-0 flex flex-col transition-all duration-200 ${
                  !isFull && !eyeballPromptOpen && eyeballSafeguardMode !== 'blur'
                    ? 'cursor-pointer'
                    : ''
                } ${
                  eyeballSafeguardMode === 'blur' && !holdingPeek
                    ? 'blur-2xl scale-105 brightness-50'
                    : eyeballSafeguardMode === 'dim'
                      ? 'brightness-75 contrast-90 sepia-[0.18]'
                      : ''
                }`}
              >
                {activeSession ? (
                  cameraPreset === 'top-bar' && camEnabled ? (
                    <>
                      <div className="h-[26%] w-full bg-black/80 border-b border-[#38BDF8]/50 overflow-hidden shrink-0">
                        {cameraStream ? (
                          <video
                            ref={camVideoRef}
                            autoPlay
                            muted
                            playsInline
                            className={`w-full h-full object-cover ${cameraMirror ? '-scale-x-100' : ''}`}
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-[11px] text-white/60">
                            Camera Strip
                          </div>
                        )}
                      </div>
                      <div className="flex-1 min-h-0 relative bg-black/40">
                        <video
                          ref={mainVideoRef}
                          autoPlay
                          playsInline
                          muted={effectiveMuted}
                          className="w-full h-full object-contain"
                        />
                      </div>
                    </>
                  ) : cameraPreset === 'split-right' && camEnabled ? (
                    <div className="flex-1 min-h-0 flex">
                      <div className="w-[68%] h-full bg-black/40 relative">
                        <video
                          ref={mainVideoRef}
                          autoPlay
                          playsInline
                          muted={effectiveMuted}
                          className="w-full h-full object-contain"
                        />
                      </div>
                      <div className="w-[32%] h-full bg-black/80 border-l border-[#38BDF8]/50 overflow-hidden">
                        {cameraStream ? (
                          <video
                            ref={camVideoRef}
                            autoPlay
                            muted
                            playsInline
                            className={`w-full h-full object-cover ${cameraMirror ? '-scale-x-100' : ''}`}
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-[11px] text-white/60">
                            Camera
                          </div>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="relative flex-1 min-h-0">
                      <video
                        ref={mainVideoRef}
                        autoPlay
                        playsInline
                        muted={effectiveMuted}
                        className="w-full h-full object-contain"
                      />
                      {renderCameraOverlay()}
                    </div>
                  )
                ) : (
                  <div className="relative flex-1 min-h-0 flex flex-col items-center justify-center p-4 text-center bg-gradient-to-br from-[#101624]/85 via-[#0B0E16]/85 to-[#090B10]/85">
                    <Radio className="w-7 h-7 text-[#38BDF8] animate-pulse mb-2" />
                    <div className="text-sm font-semibold text-white">
                      Joined {joinedRemoteInvite?.hostName}&apos;s Window Stream
                    </div>
                    <div className="text-xs text-[#9AA1AC] mt-0.5 max-w-sm">
                      Viewing &ldquo;{joinedRemoteInvite?.windowTitle}&rdquo; · Use the window
                      switcher above to switch open apps or click Apps to pick a window.
                    </div>
                    {renderCameraOverlay()}
                  </div>
                )}
              </div>

              {/* Eyeball Safeguard Protection Veil & User Choice Prompt (XXX Protection Model) */}
              {(eyeballSafeguardMode === 'blur' || eyeballPromptOpen) && !holdingPeek && (
                <div className="absolute inset-0 z-20 bg-[#07090F]/82 backdrop-blur-md flex items-center justify-center p-3">
                  <div
                    className={`w-full max-w-sm rounded-2xl bg-[#111520]/95 shadow-2xl p-3.5 text-center space-y-2.5 border ${
                      visualAlertLevel === 'triggered'
                        ? 'border-red-400/55'
                        : 'border-emerald-400/40'
                    }`}
                  >
                    <div
                      className={`w-9 h-9 rounded-full flex items-center justify-center mx-auto border ${
                        visualAlertLevel === 'triggered'
                          ? 'bg-red-500/20 border-red-400/50'
                          : 'bg-emerald-500/15 border-emerald-400/40'
                      }`}
                    >
                      {visualAlertLevel === 'triggered' ? (
                        <ShieldAlert className="w-4 h-4 text-red-400" />
                      ) : (
                        <EyeOff className="w-4 h-4 text-emerald-400" />
                      )}
                    </div>
                    <div className="space-y-1">
                      <div
                        className={`text-[11px] font-bold uppercase tracking-wider ${
                          visualAlertLevel === 'triggered' ? 'text-red-300' : 'text-emerald-300'
                        }`}
                      >
                        {visualAlertLevel === 'triggered'
                          ? `XXX Protection Shield · ${XXX_RATING_LABELS[xxxRating]}${
                              xxxConfidence !== null ? ` (${xxxConfidence}%)` : ''
                            }`
                          : `Safeguard Your Eyeballs · ${STREAM_DETECTION_META[detectionLevel].shortLabel} XXX Guard`}
                      </div>
                      <p className="text-[11px] text-[#D1D5DB] leading-relaxed">
                        {visualAlertReason}. Choose how you&apos;d like to view{' '}
                        <span className="text-white font-medium">
                          {activeSession?.entry.title || joinedRemoteInvite?.windowTitle}
                        </span>
                        .
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center justify-center gap-1.5">
                      <button
                        type="button"
                        onPointerDown={() => setHoldingPeek(true)}
                        onPointerUp={() => setHoldingPeek(false)}
                        onPointerLeave={() => setHoldingPeek(false)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-white/10 hover:bg-white/20 text-white border border-white/15"
                      >
                        <Eye className="w-3.5 h-3.5 text-[#38BDF8]" />
                        <span>Hold to Peek</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEyeballSafeguardMode('dim');
                          setEyeballPromptOpen(false);
                          onNotify('Soft Privacy Dim active — XXX protection scanner still watching');
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border border-amber-400/40"
                      >
                        <Shield className="w-3.5 h-3.5" />
                        <span>Soft Dim</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEyeballSafeguardMode('off');
                          setEyeballPromptOpen(false);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-[#38BDF8] hover:bg-[#7DD3FC] text-[#0B0C0E]"
                      >
                        <span>View Clear</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {activeSession?.entry.fazeTab && activeTab !== activeSession.entry.fazeTab && (
                <button
                  type="button"
                  onClick={() => onSwitchAppTab(activeSession.entry.fazeTab!)}
                  className="absolute top-2 left-2 z-10 px-2 py-1 rounded bg-black/70 border border-white/20 text-[10px] text-white hover:bg-black/90"
                >
                  Jump to {activeSession.entry.appName}
                </button>
              )}
            </div>
          )}

          {/* Expandable Camera, Detection Level & Transparency Drawer */}
          {showDeviceControls && !minimized && (
            <div className="px-3 py-2.5 border-t border-white/15 bg-black/65 space-y-2 text-[11px]">
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={selectedCameraId}
                  onChange={(e) => setSelectedCameraId(e.target.value)}
                  aria-label="Overlay camera picker"
                  className="rounded-md bg-[#11141C] border border-white/15 px-2 py-1 text-white"
                >
                  {cameras.length === 0 ? (
                    <option value="">Default Camera</option>
                  ) : (
                    cameras.map((c, idx) => (
                      <option key={c.deviceId || idx} value={c.deviceId}>
                        {c.label || `Camera ${idx + 1}`}
                      </option>
                    ))
                  )}
                </select>
                <select
                  value={selectedMicId}
                  onChange={(e) => setSelectedMicId(e.target.value)}
                  aria-label="Overlay mic picker"
                  className="rounded-md bg-[#11141C] border border-white/15 px-2 py-1 text-white"
                >
                  {mics.length === 0 ? (
                    <option value="">Default Mic</option>
                  ) : (
                    mics.map((m, idx) => (
                      <option key={m.deviceId || idx} value={m.deviceId}>
                        {m.label || `Mic ${idx + 1}`}
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-1">
                {CAMERA_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setCameraPreset(p.id);
                      if (p.id !== 'off') setCamEnabled(true);
                    }}
                    className={`px-2 py-0.5 rounded text-[10px] font-medium transition-colors ${
                      cameraPreset === p.id
                        ? 'bg-[#38BDF8] text-[#0B0C0E] font-semibold'
                        : 'bg-white/10 text-white/80 hover:bg-white/20'
                    }`}
                  >
                    {p.shortLabel}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <span className="text-white/70 shrink-0">Opacity</span>
                <input
                  type="range"
                  min={0.2}
                  max={0.95}
                  step={0.05}
                  value={overlayOpacity}
                  onChange={(e) => setOverlayOpacity(parseFloat(e.target.value))}
                  className="flex-1 accent-[#38BDF8]"
                />
                <span className="text-white/80 w-8 text-right">
                  {Math.round(overlayOpacity * 100)}%
                </span>
              </div>

              <div className="space-y-1.5 pt-1 border-t border-white/10">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1">
                    <span className="text-white/70 mr-1">XXX Model:</span>
                    {(['strict', 'standard', 'relaxed'] as StreamDetectionLevel[]).map((lvl) => (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => setDetectionLevel(lvl)}
                        className={`px-2 py-0.5 rounded text-[10px] font-medium ${
                          detectionLevel === lvl
                            ? 'bg-emerald-500 text-[#0B0C0E] font-semibold'
                            : 'bg-white/10 text-white/75 hover:bg-white/20'
                        }`}
                      >
                        {STREAM_DETECTION_META[lvl].shortLabel}
                      </button>
                    ))}
                  </div>
                  <label className="inline-flex items-center gap-1.5 text-[10px] text-white/80 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoShieldOnDetection}
                      onChange={(e) => setAutoShieldOnDetection(e.target.checked)}
                      className="accent-emerald-400"
                    />
                    <span>Auto-blur XXX / NSFW</span>
                  </label>
                </div>

                <div className="flex items-center justify-between gap-2 text-[10px]">
                  <span
                    className={`truncate ${
                      lastScanError
                        ? 'text-amber-300'
                        : visualAlertLevel === 'triggered'
                          ? 'text-red-300 font-semibold'
                          : 'text-emerald-300/90'
                    }`}
                  >
                    {lastScanError
                      ? `Scanner note: ${lastScanError}`
                      : `Rating: ${XXX_RATING_LABELS[xxxRating]}${
                          xxxConfidence !== null ? ` (${xxxConfidence}%)` : ''
                        } · ${visualAlertReason}`}
                  </span>
                  {activeSession && (
                    <button
                      type="button"
                      disabled={isScanningFrame}
                      onClick={() => void runXxxFrameScan(true)}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white/10 hover:bg-white/20 text-white disabled:opacity-40 shrink-0"
                    >
                      <RefreshCw className={`w-2.5 h-2.5 ${isScanningFrame ? 'animate-spin' : ''}`} />
                      <span>{isScanningFrame ? 'Scanning' : 'Scan Now'}</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Bottom Video Transport & Stream Controls Bar */}
          <div className="px-3 py-2 border-t border-white/15 bg-black/45 flex flex-wrap items-center justify-between gap-1.5">
            <div className="flex items-center gap-1.5">
              {activeSession && (
                <button
                  type="button"
                  onClick={handleTogglePlayPause}
                  className="p-1.5 rounded-lg bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59] transition-colors"
                  title={videoPaused ? 'Resume video stream' : 'Pause video stream'}
                >
                  {videoPaused ? (
                    <Play className="w-3.5 h-3.5 fill-current" />
                  ) : (
                    <Pause className="w-3.5 h-3.5 fill-current" />
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={() => setCamEnabled((v) => !v)}
                className={`p-1.5 rounded-lg border transition-colors ${
                  camEnabled && cameraPreset !== 'off'
                    ? 'bg-[#38BDF8]/20 border-[#38BDF8]/40 text-[#38BDF8]'
                    : 'bg-white/10 border-white/10 text-white/60'
                }`}
                title={camEnabled ? 'Turn camera off' : 'Turn camera on'}
              >
                {camEnabled && cameraPreset !== 'off' ? (
                  <Video className="w-3.5 h-3.5" />
                ) : (
                  <CameraOff className="w-3.5 h-3.5" />
                )}
              </button>

              <button
                type="button"
                onClick={() => setMicMuted((v) => !v)}
                className={`p-1.5 rounded-lg border transition-colors ${
                  !micMuted
                    ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                    : 'bg-red-500/20 border-red-500/40 text-red-300'
                }`}
                title={micMuted ? 'Unmute mic' : 'Mute mic'}
              >
                {micMuted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
              </button>

              <button
                type="button"
                onClick={() => {
                  if (eyeballSafeguardMode === 'off') {
                    setEyeballSafeguardMode('blur');
                    setEyeballPromptOpen(true);
                  } else if (eyeballSafeguardMode === 'blur') {
                    setEyeballSafeguardMode('dim');
                    setEyeballPromptOpen(false);
                  } else {
                    setEyeballSafeguardMode('off');
                    setEyeballPromptOpen(false);
                  }
                }}
                className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border text-[11px] font-medium transition-colors ${
                  eyeballSafeguardMode === 'blur'
                    ? 'bg-emerald-500/25 border-emerald-400/60 text-emerald-200'
                    : eyeballSafeguardMode === 'dim'
                      ? 'bg-amber-500/25 border-amber-400/60 text-amber-200'
                      : 'bg-white/10 border-white/15 text-white/85 hover:bg-white/20'
                }`}
                title="Cycle Eyeball Safeguard: Blur Shield → Eye-Comfort Dim → Clear"
              >
                {eyeballSafeguardMode === 'blur' ? (
                  <>
                    <EyeOff className="w-3.5 h-3.5" />
                    <span>Shielded</span>
                  </>
                ) : eyeballSafeguardMode === 'dim' ? (
                  <>
                    <Shield className="w-3.5 h-3.5" />
                    <span>Eye Dim</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Safeguard</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => setShowDeviceControls((v) => !v)}
                className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border text-[11px] font-medium transition-colors ${
                  showDeviceControls
                    ? 'bg-[#38BDF8] text-[#0B0C0E] border-[#38BDF8]'
                    : 'bg-white/10 border-white/15 text-white/90 hover:bg-white/20'
                }`}
                title="Camera presets, mic/cam devices, detection level & transparency"
              >
                <Settings2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Cam &amp; Safety</span>
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              {lastRecordedFile && !isRecording && onPlayRecordedFile && (
                <button
                  type="button"
                  onClick={() => onPlayRecordedFile(lastRecordedFile)}
                  className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-semibold bg-[#E08E45]/20 text-[#E08E45] border border-[#E08E45]/45 hover:bg-[#E08E45]/30"
                  title="Play recorded video right in FAZER's Video Player"
                >
                  <Play className="w-3 h-3 fill-current" />
                  <span>Play Video</span>
                </button>
              )}

              {lastRecordingUrl && !isRecording && (
                <a
                  href={lastRecordingUrl}
                  download={lastRecordedFile?.name || 'fazer-window-stream.webm'}
                  className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 hover:bg-emerald-500/30"
                  title="Download recording"
                >
                  <Download className="w-3 h-3" />
                </a>
              )}

              {activeSession && (
                <button
                  type="button"
                  onClick={() => (isRecording ? stopRecording() : startRecording(activeSession))}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition-colors ${
                    isRecording
                      ? 'bg-red-500 text-white hover:bg-red-600'
                      : 'bg-red-500/20 text-red-200 border border-red-500/40 hover:bg-red-500/35'
                  }`}
                >
                  {isRecording ? (
                    <>
                      <Square className="w-3 h-3 fill-current" />
                      <span>Stop ({formatTimer(recordSeconds)})</span>
                    </>
                  ) : (
                    <>
                      <Circle className="w-2.5 h-2.5 fill-current text-red-400" />
                      <span>Record</span>
                    </>
                  )}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
