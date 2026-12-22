import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Eye,
  EyeOff,
  GripHorizontal,
  Info,
  Maximize2,
  MessageCircle,
  Minimize2,
  Music2,
  Pause,
  Play,
  Send,
  SkipBack,
  SkipForward,
  Sliders,
  Trash2,
  Upload,
  Users,
  Waves,
  X,
} from 'lucide-react';
import { WebAudioEngine } from '../audio/engine';
import { EQ_PRESETS } from '../audio/types';
import { Track } from '../sources/types';
import {
  AVATAR_ACCEPT_STRING,
  AVATAR_UPLOAD_FORMATS,
  MBTI_PROFILES,
  MUSE_BACKENDS,
  MUSE_BIAS_POOL,
  PARTI_MAX_AVATARS,
  checkPartiAvatarLimit,
  checkSafewordTrigger,
  describeAvatarFormat,
  requestMuseReaction,
  validateAvatarModelFile,
  type MuseReactionResult,
  type SingleMuseConfig,
  type UserAvatarConfig,
} from '../muse/museEngine';
import type { MookSyncSnapshot } from '../muse/mookDriveSync';
import type { AvatarModelSlot, UploadedAvatarModelMeta } from '../storage/avatarModelVault';
import {
  BUILTIN_DANCE_CAPTURES,
  type DanceCaptureRecord,
} from '../muse/danceCaptureDatabase';
import {
  deleteDanceCapture,
  subscribeDanceCaptureVault,
} from '../storage/danceCaptureVault';
import type { FabricMaterialId } from '../muse/clothMeshSolver';
import {
  PartiAvatarCanvas,
  type PartiMotionLiveStatus,
  type PartiMotionMode,
} from './PartiAvatarCanvas';
import {
  SameRoomCalibrationDrawer,
  type RoomDrawerSection,
} from './SameRoomCalibrationDrawer';

export type VisualStemView = 'all' | 'bass' | 'pulse' | 'air';

export interface VisualMixRoomCommand {
  seq: number;
  open: boolean;
  mode?: 'blind' | 'full';
  parti?: boolean;
  customize?: boolean;
  section?: RoomDrawerSection;
}

interface StemDef {
  id: VisualStemView;
  label: string;
  bandLabel: string;
  desc: string;
  binStart: number;
  binEnd: number;
  color: string;
}

const STEM_VIEWS: StemDef[] = [
  {
    id: 'all',
    label: 'All Mix',
    bandLabel: '20 Hz – 16 kHz',
    desc: 'Full master spectrum across all three stems.',
    binStart: 1,
    binEnd: 380,
    color: '#E08E45',
  },
  {
    id: 'bass',
    label: 'Foundation Bass',
    bandLabel: '20 – 200 Hz',
    desc: 'Sub-bass pressure, kick punch, and low-end gravity.',
    binStart: 1,
    binEnd: 18,
    color: '#F97316',
  },
  {
    id: 'pulse',
    label: 'Kinetic Pulse',
    bandLabel: '200 Hz – 2.4 kHz',
    desc: 'Percussive groove, snare transients, vocals, and rhythmic mids.',
    binStart: 18,
    binEnd: 112,
    color: '#2DD4BF',
  },
  {
    id: 'air',
    label: 'Harmonic Air',
    bandLabel: '2.4 – 16 kHz',
    desc: 'Upper harmonics, hi-hat shimmer, synth air, and spatial sparkle.',
    binStart: 112,
    binEnd: 420,
    color: '#C084FC',
  },
];

interface TopLeftMiniVisualsProps {
  engine: WebAudioEngine;
  currentTrack: Track | null;
  playing: boolean;
  detectedBpm?: number | null;
  onTogglePlayPause: () => void;
  onPrev: () => void;
  onNext: () => void;
  onFullscreenChange?: (open: boolean) => void;
  roomCommand?: VisualMixRoomCommand | null;
  userAvatar: UserAvatarConfig;
  ownerHandle?: string;
  ownerSignedIn?: boolean;
  onUpdateUserAvatar: (next: UserAvatarConfig) => void;
  userModelUrl: string | null;
  onImportUserModel: (file: File | null) => void;
  muse: SingleMuseConfig;
  onUpdateMuse: (next: SingleMuseConfig) => void;
  museModelUrl: string | null;
  onImportMuseModel: (file: File | null) => void;
  guestModelUrl?: string | null;
  guestModelName?: string | null;
  guestModelId?: string | null;
  onImportGuestModel?: (file: File | null) => void;
  uploadedModels?: UploadedAvatarModelMeta[];
  onSelectUploadedModel?: (slot: AvatarModelSlot, modelId: string) => void | Promise<void>;
  onDeleteUploadedModel?: (modelId: string) => void | Promise<void>;
  lastReaction: MuseReactionResult | null;
  onReactionResult: (res: MuseReactionResult) => void;
  mookSnapshot: MookSyncSnapshot | null;
  onMookSnapshotChange: (snapshot: MookSyncSnapshot | null) => void;
  onOpenFullBackendGuide: () => void;
  onNotify: (msg: string, tone?: 'info' | 'warn') => void;
}

function bandEnergy(freq: Uint8Array, start: number, end: number): number {
  const s = Math.max(0, start);
  const e = Math.min(freq.length - 1, end);
  if (e <= s) return 0;
  let sum = 0;
  for (let i = s; i <= e; i++) sum += freq[i];
  return sum / ((e - s + 1) * 255);
}

export function TopLeftMiniVisuals({
  engine,
  currentTrack,
  playing,
  detectedBpm = null,
  onTogglePlayPause,
  onPrev,
  onNext,
  onFullscreenChange,
  roomCommand = null,
  userAvatar,
  ownerHandle = '@Host',
  ownerSignedIn = false,
  onUpdateUserAvatar,
  userModelUrl,
  onImportUserModel,
  muse,
  onUpdateMuse,
  museModelUrl,
  onImportMuseModel,
  guestModelUrl = null,
  guestModelName = null,
  guestModelId = null,
  onImportGuestModel,
  uploadedModels = [],
  onSelectUploadedModel,
  onDeleteUploadedModel,
  lastReaction,
  onReactionResult,
  mookSnapshot,
  onMookSnapshotChange,
  onOpenFullBackendGuide,
  onNotify,
}: TopLeftMiniVisualsProps) {
  const [enabled, setEnabled] = useState(true);
  const [fullscreen, setFullscreen] = useState(false);
  const [roomPresentation, setRoomPresentation] = useState<'blind' | 'full'>('blind');
  const [blindHeightVh, setBlindHeightVh] = useState(52);
  const [stageDragOver, setStageDragOver] = useState<AvatarModelSlot | null>(null);
  const [stemIdx, setStemIdx] = useState(0); // Default to All Mix radial visualizer
  const [bassCircleVisible, setBassCircleVisible] = useState(true);
  const [avatarStageVisible, setAvatarStageVisible] = useState(false);
  const [partiVisible, setPartiVisible] = useState(true);
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [drawerSection, setDrawerSection] = useState<RoomDrawerSection>('avatar');
  const [drawerTarget, setDrawerTarget] = useState<AvatarModelSlot>('user');
  const [promptInput, setPromptInput] = useState('');
  const [composerOpen, setComposerOpen] = useState(false);
  const [userBalloon, setUserBalloon] = useState<{ text: string; timestamp: number } | null>(null);
  const [museBalloon, setMuseBalloon] = useState<{
    text: string;
    mood?: string;
    vibeScore?: number;
    timestamp: number;
  } | null>(null);
  const [hoveredBalloon, setHoveredBalloon] = useState<'user' | 'muse' | null>(null);
  const [inspectedAvatar, setInspectedAvatar] = useState<'user' | 'muse' | null>(null);
  const [reacting, setReacting] = useState(false);
  const [reactError, setReactError] = useState<string | null>(null);
  const [danceCaptures, setDanceCaptures] = useState<DanceCaptureRecord[]>(BUILTIN_DANCE_CAPTURES);
  const [motionMode, setMotionMode] = useState<PartiMotionMode>('auto');
  const [pinnedCaptureId, setPinnedCaptureId] = useState<string | null>(null);
  const [routineSeed, setRoutineSeed] = useState(0);
  const [motionStatus, setMotionStatus] = useState<PartiMotionLiveStatus | null>(null);
  const [clothPhysicsEnabled, setClothPhysicsEnabled] = useState(true);
  const [clothFabricOverrides, setClothFabricOverrides] = useState<Record<string, FabricMaterialId>>({});
  const [networkUserModelUrl, setNetworkUserModelUrl] = useState<string | null>(null);
  const [networkMuseModelUrl, setNetworkMuseModelUrl] = useState<string | null>(null);
  const stemMetersRef = useRef({ bass: 0, pulse: 0, air: 0 });
  const bassMeterElRef = useRef<HTMLDivElement | null>(null);
  const pulseMeterElRef = useRef<HTMLDivElement | null>(null);
  const airMeterElRef = useRef<HTMLDivElement | null>(null);
  const miniCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fullCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const quickUploadInputRef = useRef<HTMLInputElement | null>(null);
  const quickUploadTargetRef = useRef<AvatarModelSlot>('user');
  const lastTrackIdRef = useRef<string | null>(null);
  const lastAutoReactTrackRef = useRef<string | null>(null);
  const lastShownReactionTsRef = useRef<number>(lastReaction?.timestamp ?? 0);

  // Subscribe to persistent IndexedDB Dance Capture Database (built-in + extracted FBX/GLB captures)
  useEffect(() => {
    return subscribeDanceCaptureVault((all) => {
      setDanceCaptures(all);
    });
  }, []);

  // Clear network URL overrides if the user uploads a local file for that slot
  useEffect(() => {
    if (userModelUrl) setNetworkUserModelUrl(null);
  }, [userModelUrl]);
  useEffect(() => {
    if (museModelUrl) setNetworkMuseModelUrl(null);
  }, [museModelUrl]);

  // Honor external open / customize / parti room commands (defaulting to Visualizer in room)
  useEffect(() => {
    if (!roomCommand) return;
    setEnabled(true);
    setFullscreen(roomCommand.open);
    if (roomCommand.mode) {
      setRoomPresentation(roomCommand.mode);
    } else if (roomCommand.open) {
      setRoomPresentation('blind');
    }
    if (roomCommand.open) {
      setBassCircleVisible(true);
      setAvatarStageVisible(
        Boolean(userModelUrl || museModelUrl || guestModelUrl || networkUserModelUrl || networkMuseModelUrl)
      );
      setPartiVisible(typeof roomCommand.parti === 'boolean' ? roomCommand.parti : true);
    } else if (typeof roomCommand.parti === 'boolean') {
      setPartiVisible(roomCommand.parti);
    }
    if (typeof roomCommand.customize === 'boolean') {
      setCustomizeOpen(roomCommand.customize);
    }
    if (roomCommand.section) {
      setDrawerSection(
        roomCommand.section === 'muse'
          ? 'muse'
          : roomCommand.section === 'dances'
            ? 'dances'
            : 'avatar'
      );
    }
  }, [roomCommand?.seq]);

  // Auto-engage visuals when the user chooses a song
  useEffect(() => {
    if (currentTrack?.id && currentTrack.id !== lastTrackIdRef.current) {
      lastTrackIdRef.current = currentTrack.id;
      setEnabled(true);
    }
  }, [currentTrack?.id]);

  useEffect(() => {
    onFullscreenChange?.(fullscreen);
    if (!fullscreen) {
      setInspectedAvatar(null);
      setComposerOpen(false);
    }
  }, [fullscreen, onFullscreenChange]);

  // Surface new Muse reactions as a floating speech word balloon (only when a fresh reaction arrives)
  useEffect(() => {
    if (!lastReaction || lastReaction.timestamp === lastShownReactionTsRef.current) return;
    lastShownReactionTsRef.current = lastReaction.timestamp;
    if (fullscreen && partiVisible && muse.enabled) {
      setMuseBalloon({
        text: lastReaction.reaction,
        mood: lastReaction.mood,
        vibeScore: lastReaction.vibeScore,
        timestamp: lastReaction.timestamp,
      });
    }
  }, [lastReaction, fullscreen, partiVisible, muse.enabled]);

  // Gently auto-fade User word balloon after ~14s unless hovered
  useEffect(() => {
    if (!userBalloon || hoveredBalloon === 'user') return;
    const id = window.setTimeout(() => {
      setUserBalloon(null);
    }, 14000);
    return () => window.clearTimeout(id);
  }, [userBalloon, hoveredBalloon]);

  // Gently auto-fade Muse word balloon after ~15s unless hovered
  useEffect(() => {
    if (!museBalloon || hoveredBalloon === 'muse') return;
    const id = window.setTimeout(() => {
      setMuseBalloon(null);
    }, 15000);
    return () => window.clearTimeout(id);
  }, [museBalloon, hoveredBalloon]);

  // Auto-react once per track while Parti-ers are visible in the Visual Mix Circle room
  useEffect(() => {
    if (
      !fullscreen ||
      !partiVisible ||
      !muse.enabled ||
      !muse.autoReactOnTrackChange ||
      muse.phoneLiteMode ||
      muse.safewordTripped
    ) {
      return;
    }
    const trackId = currentTrack?.id ?? null;
    if (!trackId || trackId === lastAutoReactTrackRef.current) return;
    lastAutoReactTrackRef.current = trackId;

    let cancelled = false;
    setReacting(true);
    setReactError(null);

    void requestMuseReaction({
      muse,
      trackTitle: currentTrack?.title || 'Untitled Track',
      trackArtist: currentTrack?.artist || 'Unknown Artist',
      trackAlbum: currentTrack?.album || '',
      trackGenre: currentTrack?.genre || '',
      bpm: detectedBpm,
      energy: {
        bass: stemMetersRef.current.bass,
        mid: stemMetersRef.current.pulse,
        treble: stemMetersRef.current.air,
      },
      extraBiases: mookSnapshot?.customBiases ?? [],
    })
      .then((res) => {
        if (!cancelled) onReactionResult(res);
      })
      .catch((err) => {
        if (!cancelled) {
          setReactError(err instanceof Error ? err.message : 'Listener backend unavailable.');
        }
      })
      .finally(() => {
        if (!cancelled) setReacting(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    fullscreen,
    partiVisible,
    currentTrack?.id,
    muse.enabled,
    muse.autoReactOnTrackChange,
    muse.phoneLiteMode,
    muse.safewordTripped,
  ]);

  // Keyboard navigation in Full-Screen Visual Mix Circle Room
  useEffect(() => {
    if (!fullscreen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable ||
          target.getAttribute('role') === 'slider')
      ) {
        return;
      }
      if (e.key === 'Escape') {
        if (inspectedAvatar) {
          setInspectedAvatar(null);
        } else if (composerOpen) {
          setComposerOpen(false);
        } else {
          setFullscreen(false);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [fullscreen, inspectedAvatar, composerOpen]);

  // Mini Canvas Renderer (top-left compact reactive bar & wave)
  useEffect(() => {
    const canvas = miniCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const freq = new Uint8Array(new ArrayBuffer(512));
    const wave = new Uint8Array(new ArrayBuffer(512));
    let rafId = 0;
    let phase = 0;

    const render = () => {
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      const accent =
        getComputedStyle(document.documentElement).getPropertyValue('--theme-accent').trim() ||
        '#E08E45';

      if (!enabled) {
        ctx.strokeStyle = 'rgba(255,255,255,0.16)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(4, h / 2);
        ctx.lineTo(w - 4, h / 2);
        ctx.stroke();
        return;
      }

      const { hasSignal } = engine.getAnalysis(freq, wave);
      phase += playing ? 0.08 : 0.025;

      const bars = 18;
      const gap = 2;
      const barW = Math.max(2, (w - 8 - gap * (bars - 1)) / bars);

      for (let i = 0; i < bars; i++) {
        let level = 0;
        if (hasSignal && playing) {
          const idx = Math.min(freq.length - 1, Math.floor(2 + Math.pow(i / bars, 1.55) * 170));
          level = freq[idx] / 255;
        } else if (currentTrack) {
          const synthetic =
            0.16 +
            0.14 * Math.sin(phase + i * 0.45) +
            (playing ? 0.28 * Math.abs(Math.cos(phase * 1.4 - i * 0.3)) : 0);
          level = Math.max(0.08, Math.min(0.85, synthetic));
        } else {
          level = 0.08 + 0.05 * Math.sin(phase * 0.7 + i * 0.5);
        }

        const barH = Math.max(2, level * (h - 6));
        const x = 4 + i * (barW + gap);
        const y = h - 3 - barH;
        ctx.fillStyle = accent;
        ctx.globalAlpha = 0.45 + level * 0.55;
        ctx.fillRect(x, y, barW, barH);
      }
      ctx.globalAlpha = 1;

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [engine, enabled, playing, currentTrack]);

  // Optional Reactive Bass Circle Renderer (runs only when user toggles Bass Circle on)
  useEffect(() => {
    if (!fullscreen || !bassCircleVisible) return;
    const canvas = fullCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const freq = new Uint8Array(new ArrayBuffer(1024));
    const wave = new Uint8Array(new ArrayBuffer(1024));
    let rafId = 0;
    let phase = 0;
    let frameCount = 0;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(320, Math.floor(canvas.clientWidth * dpr));
      canvas.height = Math.max(220, Math.floor(canvas.clientHeight * dpr));
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const activeStem = STEM_VIEWS[stemIdx];

    const draw = () => {
      const w = canvas.width;
      const h = canvas.height;
      const cx = w / 2;
      const cy = h / 2;

      const themeAccent =
        getComputedStyle(document.documentElement).getPropertyValue('--theme-accent').trim() ||
        '#E08E45';
      const stemColor = activeStem.id === 'all' ? themeAccent : activeStem.color;

      ctx.fillStyle = 'rgba(7, 9, 13, 0.24)';
      ctx.fillRect(0, 0, w, h);

      const { hasSignal } = engine.getAnalysis(freq, wave);
      phase += playing ? 0.04 : 0.012;

      let bassE = bandEnergy(freq, 1, 18);
      let pulseE = bandEnergy(freq, 18, 112);
      let airE = bandEnergy(freq, 112, 420);

      if (!hasSignal && playing) {
        bassE = 0.38 + 0.24 * Math.sin(phase * 2.1);
        pulseE = 0.34 + 0.22 * Math.cos(phase * 1.7 + 1.1);
        airE = 0.28 + 0.18 * Math.sin(phase * 3.2 + 2.3);
      } else if (!playing) {
        bassE = 0.08 + 0.04 * Math.sin(phase);
        pulseE = 0.07 + 0.03 * Math.cos(phase * 1.3);
        airE = 0.06 + 0.03 * Math.sin(phase * 1.7);
      }

      frameCount++;
      if (frameCount % 4 === 0) {
        stemMetersRef.current = { bass: bassE, pulse: pulseE, air: airE };
        if (bassMeterElRef.current) {
          bassMeterElRef.current.style.width = `${Math.round(bassE * 100)}%`;
        }
        if (pulseMeterElRef.current) {
          pulseMeterElRef.current.style.width = `${Math.round(pulseE * 100)}%`;
        }
        if (airMeterElRef.current) {
          airMeterElRef.current.style.width = `${Math.round(airE * 100)}%`;
        }
      }

      const focusEnergy =
        activeStem.id === 'bass'
          ? bassE
          : activeStem.id === 'pulse'
            ? pulseE
            : activeStem.id === 'air'
              ? airE
              : (bassE + pulseE + airE) / 3;

      // Ambient radial energy halo
      const minDim = Math.min(w, h);
      const baseR = minDim * (0.21 + focusEnergy * 0.1);
      const grad = ctx.createRadialGradient(cx, cy, baseR * 0.1, cx, cy, baseR * 2.4);
      grad.addColorStop(0, `${stemColor}44`);
      grad.addColorStop(0.5, `${stemColor}14`);
      grad.addColorStop(1, 'transparent');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, baseR * 2.4, 0, Math.PI * 2);
      ctx.fill();

      // Concentric Visual Mix Circle Ring
      const radialBars = 96;
      ctx.lineWidth = Math.max(2, w / 340);
      for (let i = 0; i < radialBars; i++) {
        const t = i / radialBars;
        const angle = t * Math.PI * 2 - Math.PI / 2 + phase * 0.18;
        const bin = Math.min(
          freq.length - 1,
          Math.floor(activeStem.binStart + t * (activeStem.binEnd - activeStem.binStart))
        );
        const val = hasSignal
          ? freq[bin] / 255
          : Math.max(
              0.08,
              focusEnergy * (0.55 + 0.45 * Math.sin(phase * 2.4 + i * 0.35))
            );
        const barLen = 14 + val * minDim * 0.22;
        const x1 = cx + Math.cos(angle) * baseR;
        const y1 = cy + Math.sin(angle) * baseR;
        const x2 = cx + Math.cos(angle) * (baseR + barLen);
        const y2 = cy + Math.sin(angle) * (baseR + barLen);

        ctx.strokeStyle =
          activeStem.id === 'all'
            ? i % 3 === 0
              ? '#F97316'
              : i % 3 === 1
                ? '#2DD4BF'
                : '#C084FC'
            : stemColor;
        ctx.globalAlpha = 0.38 + val * 0.62;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      // Live stem waveform ribbon across bottom fifth
      ctx.beginPath();
      ctx.lineWidth = 2.2;
      ctx.strokeStyle = stemColor;
      const samples = 160;
      const waveY = h * 0.84;
      for (let i = 0; i < samples; i++) {
        const x = (i / (samples - 1)) * w;
        const wIdx = Math.floor((i / samples) * (wave.length - 1));
        const normalized = hasSignal
          ? (wave[wIdx] - 128) / 128
          : Math.sin(phase * 3 + i * 0.16) * focusEnergy * 0.65;
        const amp = activeStem.id === 'bass' ? 78 : activeStem.id === 'air' ? 42 : 58;
        const y = waveY + normalized * amp * (0.45 + focusEnergy);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [fullscreen, bassCircleVisible, engine, playing, stemIdx]);

  const handleSendToMuse = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const text = promptInput.trim();
    setPromptInput('');
    setReactError(null);

    // Show user's own speech word balloon immediately whenever they type a comment
    if (text) {
      setUserBalloon({ text, timestamp: Date.now() });
      setComposerOpen(false);
    }

    if (text && checkSafewordTrigger(text, muse.safeword)) {
      onUpdateMuse({ ...muse, safewordTripped: true });
      const res: MuseReactionResult = {
        reaction: `Safeword "${muse.safeword}" triggered. Stepping out of character until you click Resume.`,
        mood: 'paused',
        vibeScore: 50,
        counterTrackIdea: '',
        backendUsed: muse.backend,
        safewordTriggered: true,
        timestamp: Date.now(),
      };
      onReactionResult(res);
      return;
    }

    if (!muse.enabled || muse.safewordTripped) {
      return;
    }

    setReacting(true);
    try {
      const res = await requestMuseReaction({
        muse,
        trackTitle: currentTrack?.title || 'Room Soundcheck',
        trackArtist: currentTrack?.artist || 'Local Deck',
        trackAlbum: currentTrack?.album || '',
        trackGenre: currentTrack?.genre || '',
        bpm: detectedBpm,
        energy: {
          bass: stemMetersRef.current.bass,
          mid: stemMetersRef.current.pulse,
          treble: stemMetersRef.current.air,
        },
        userPrompt: text,
        extraBiases: mookSnapshot?.customBiases ?? [],
      });
      if (res.safewordTriggered) {
        onUpdateMuse({ ...muse, safewordTripped: true });
      }
      onReactionResult(res);
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Listener reaction failed.';
      setReactError(errMsg);
      onNotify(errMsg, 'warn');
    } finally {
      setReacting(false);
    }
  };

  const partiVaultFull = uploadedModels.length >= PARTI_MAX_AVATARS;

  const validateAndImportToSlot = (file: File, targetSlot: AvatarModelSlot) => {
    const validation = validateAvatarModelFile(file);
    if (!validation.ok) {
      onNotify(validation.error || 'Unsupported or oversized character file.', 'warn');
      return;
    }
    const limitCheck = checkPartiAvatarLimit(uploadedModels.length);
    if (!limitCheck.ok) {
      onNotify(limitCheck.error || `Parti avatar limit reached (${PARTI_MAX_AVATARS} max).`, 'warn');
      return;
    }
    if (targetSlot === 'muse') {
      onImportMuseModel(file);
    } else if (targetSlot === 'guest') {
      onImportGuestModel?.(file);
    } else {
      onImportUserModel(file);
    }
    setAvatarStageVisible(true);
    if (validation.warning) {
      onNotify(validation.warning, 'warn');
    } else {
      onNotify(`Testing "${file.name}" (${validation.sizeLabel}) live in Parti room`);
    }
  };

  const triggerQuickUpload = (target: AvatarModelSlot) => {
    const limitCheck = checkPartiAvatarLimit(uploadedModels.length);
    if (!limitCheck.ok) {
      onNotify(limitCheck.error || `Parti avatar limit reached (${PARTI_MAX_AVATARS} max).`, 'warn');
      return;
    }
    quickUploadTargetRef.current = target;
    quickUploadInputRef.current?.click();
  };

  const openCustomizerFor = (target: AvatarModelSlot) => {
    setDrawerTarget(target);
    setDrawerSection('avatar');
    setCustomizeOpen(true);
    setInspectedAvatar(null);
  };

  const show3DStageInCircle = avatarStageVisible;

  return (
    <>
      {/* Compact Top-Left Mini Visuals Window (shown from sm/tablet upward to keep phone header uncluttered) */}
      <div
        className="hidden sm:flex items-center gap-1 rounded-lg bg-[#0B0C0E]/90 border border-white/12 px-1 py-0.5 shrink-0 shadow-inner"
        title={
          enabled
            ? 'Mini Visuals — tap to open Room Visualizer'
            : 'Mini Visuals paused — click eye icon to enable'
        }
      >
        <button
          type="button"
          onClick={() => setEnabled((v) => !v)}
          className={`p-1 rounded-md transition-colors ${
            enabled
              ? 'text-[#E08E45] hover:bg-white/10'
              : 'text-[#6B7280] hover:text-[#D1D5DB] hover:bg-white/10'
          }`}
          aria-label={enabled ? 'Turn mini visuals off' : 'Turn mini visuals on'}
          aria-pressed={enabled}
          title={enabled ? 'Turn visuals off' : 'Turn visuals on'}
        >
          {enabled ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
        </button>

        <button
          type="button"
          onClick={() => {
            setEnabled(true);
            setRoomPresentation('blind');
            setBassCircleVisible(true);
            setAvatarStageVisible(Boolean(userModelUrl || museModelUrl || guestModelUrl));
            setFullscreen(true);
          }}
          className="group relative rounded overflow-hidden bg-[#07090D] border border-white/[0.08] hover:border-[#E08E45]/60 transition-colors flex items-center"
          aria-label="Open Room Visualizer"
          title="Open Room Visualizer"
        >
          <canvas
            ref={miniCanvasRef}
            width={92}
            height={26}
            className="block w-[82px] sm:w-[96px] h-[26px]"
          />
          <span className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
            <Maximize2 className="w-3 h-3 text-white" />
          </span>
        </button>
      </div>

      {/* Half-Screen Drop-Blind (default) or Full-Screen Visual Mix Circle + Upload Test Stage */}
      {fullscreen && (
        <div
          className={
            roomPresentation === 'blind'
              ? 'fixed top-0 left-0 right-0 z-[80] bg-[#07090D] flex flex-col overflow-hidden border-b border-[#22D3EE]/35 shadow-[0_24px_64px_rgba(0,0,0,0.86)]'
              : 'fixed inset-0 z-[80] bg-[#07090D] flex flex-col overflow-hidden'
          }
          style={roomPresentation === 'blind' ? { height: `${blindHeightVh}vh`, minHeight: 330 } : undefined}
          role="dialog"
          aria-modal={roomPresentation === 'full'}
          aria-label="Room Visualizer and Character Upload Stage"
        >
          {/* Top Bar (solid surface, zero blur over WebGL; Back button on left) */}
          <div className="px-3.5 sm:px-5 py-2.5 border-b border-white/10 bg-[#0D1018] flex items-center justify-between gap-3 z-20 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setFullscreen(false)}
                className="px-2.5 py-1.5 rounded-lg bg-[#161B26] border border-white/15 text-xs font-medium text-[#F3F4F6] hover:bg-[#202736] hover:border-[#22D3EE]/50 inline-flex items-center gap-1.5 transition-colors shrink-0"
                aria-label="Back to player"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back</span>
              </button>
              <Waves className="w-4 h-4 text-[#E08E45] shrink-0 hidden sm:block" />
              <div className="min-w-0">
                <div className="text-sm font-display font-semibold text-[#F3F4F6] truncate">
                  {currentTrack ? currentTrack.title : 'Parti Environment'}
                </div>
                <div className="text-[11px] text-[#9CA3AF] truncate">
                  {currentTrack
                    ? `${currentTrack.artist} · ${currentTrack.album}`
                    : 'Room Visualizer · Drop any character file (.vrm, .glb, .fbx, .obj, .dae, .stl, .ply, .png) to test on stage'}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <button
                type="button"
                onClick={onPrev}
                className="p-1.5 sm:p-2 rounded-lg bg-[#161B26] text-[#D1D5DB] hover:text-white hover:bg-[#1E2534] transition-colors"
                aria-label="Previous track"
              >
                <SkipBack className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onTogglePlayPause}
                className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-[#E08E45] hover:bg-[#EB9F59] text-[#0B0C0E] flex items-center justify-center transition-colors"
                aria-label={playing ? 'Pause' : 'Play'}
              >
                {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
              </button>
              <button
                type="button"
                onClick={onNext}
                className="p-1.5 sm:p-2 rounded-lg bg-[#161B26] text-[#D1D5DB] hover:text-white hover:bg-[#1E2534] transition-colors"
                aria-label="Next track"
              >
                <SkipForward className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() =>
                  setRoomPresentation((m) => (m === 'blind' ? 'full' : 'blind'))
                }
                className="ml-1 px-2.5 py-1.5 rounded-lg bg-[#161B26] border border-white/12 text-xs font-medium text-[#D1D5DB] hover:text-white hover:bg-[#202736] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                title={
                  roomPresentation === 'blind'
                    ? 'Expand Parti room to full screen'
                    : 'Return to half-screen drop-blind over the player'
                }
              >
                {roomPresentation === 'blind' ? (
                  <>
                    <Maximize2 className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Full</span>
                  </>
                ) : (
                  <>
                    <Minimize2 className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Half Blind</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Main Room Body: Visual Mix Circle + Same-Room 3D Avatars + Optional Calibration Drawer */}
          <div className="flex-1 min-h-0 flex overflow-hidden relative">
            {/* Reactive Visual Mix Circle + 3D Parti/Calibration Stage (supports direct .vrm / .glb drag-and-drop) */}
            <div
              className="relative flex-1 min-w-0 min-h-0 overflow-hidden"
              onDragOver={(e) => {
                if (!e.dataTransfer?.types?.includes('Files')) return;
                e.preventDefault();
                e.stopPropagation();
                e.dataTransfer.dropEffect = 'copy';
                const rect = e.currentTarget.getBoundingClientRect();
                const onRightHalf = partiVisible && muse.enabled && e.clientX - rect.left > rect.width * 0.55;
                setStageDragOver(onRightHalf || e.shiftKey ? 'muse' : 'user');
              }}
              onDragLeave={(e) => {
                if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
                setStageDragOver(null);
              }}
              onDrop={(e) => {
                const file = e.dataTransfer?.files?.[0];
                setStageDragOver(null);
                if (!file) return;
                e.preventDefault();
                e.stopPropagation();
                const rect = e.currentTarget.getBoundingClientRect();
                const onRightHalf =
                  avatarStageVisible && partiVisible && muse.enabled && e.clientX - rect.left > rect.width * 0.55;
                const targetSlot: AvatarModelSlot = onRightHalf || e.shiftKey ? 'muse' : 'user';
                validateAndImportToSlot(file, targetSlot);
              }}
            >
              {/* Layer 1: Live Radial Audio Visualizer (active by default in the room) */}
              {bassCircleVisible && (
                <canvas ref={fullCanvasRef} className="absolute inset-0 w-full h-full block" />
              )}

              {/* Subtle Character Upload Hint Strip when viewing the Visualizer without an avatar */}
              {!show3DStageInCircle && (
                <div className="absolute inset-x-0 bottom-3 z-20 px-4 pointer-events-none flex justify-center">
                  <div className="pointer-events-auto max-w-2xl w-full sm:w-auto rounded-xl bg-[#0C101B]/88 border border-white/[0.1] px-3.5 py-2 shadow-xl flex flex-wrap items-center justify-between gap-2.5 text-[11px]">
                    <div className="min-w-0">
                      <div className="text-[#E5E7EB] font-medium">
                        Character upload ready — drop a file here to test on stage
                      </div>
                      <div className="text-[10px] font-mono text-[#9CA3AF] truncate">
                        Formats: {AVATAR_UPLOAD_FORMATS.map((f) => f.ext).join(' · ')}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => triggerQuickUpload('user')}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#22D3EE]/15 border border-[#22D3EE]/45 text-[#E0F2FE] hover:bg-[#22D3EE]/25 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0"
                    >
                      <Upload className="w-3 h-3 text-[#22D3EE]" />
                      <span>Upload Character</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Layer 2: Same-Room 3D Character Test Stage (activated on upload or toggle) */}
              {show3DStageInCircle && (
                <div className="absolute inset-0 z-10">
                  <PartiAvatarCanvas
                    engine={engine}
                    playing={playing}
                    mode={
                      customizeOpen && !partiVisible
                        ? 'calibration'
                        : roomPresentation === 'blind'
                          ? 'parti-half'
                          : 'parti-full'
                    }
                    transparentStage={bassCircleVisible}
                    currentTrack={currentTrack}
                    detectedBpm={detectedBpm}
                    motionMode={motionMode}
                    pinnedCaptureId={pinnedCaptureId}
                    routineSeed={routineSeed}
                    danceCaptures={danceCaptures}
                    clothPhysicsEnabled={clothPhysicsEnabled}
                    clothFabricOverrides={clothFabricOverrides}
                    onMotionCaptured={(cap, report) => {
                      onNotify(
                        `Detected ${report.classification === 'dance' ? 'dance' : 'idle'} pattern "${cap.name}" (${report.skeletonLabel}, ~${cap.nativeBpm} BPM) — saved to Dance Database`
                      );
                    }}
                    onMotionStatus={setMotionStatus}
                    primaryActor={{
                      id: 'user-circle-room',
                      label: userAvatar.displayName,
                      appearance: userAvatar.appearance,
                      rig: userAvatar.rig,
                      customModelUrl: networkUserModelUrl ?? userModelUrl,
                      mood: 'absorbed',
                    }}
                    museActor={
                      partiVisible && muse.enabled && Boolean(networkMuseModelUrl || museModelUrl)
                        ? {
                            id: muse.id,
                            label: muse.name,
                            appearance: muse.appearance,
                            rig: muse.rig,
                            customModelUrl: networkMuseModelUrl ?? museModelUrl,
                            mood: muse.safewordTripped ? 'paused' : lastReaction?.mood ?? 'absorbed',
                          }
                        : null
                    }
                    guestActor={
                      partiVisible && Boolean(guestModelUrl)
                        ? {
                            id: 'guest-circle-room',
                            label: guestModelName || '3rd Parti Guest',
                            appearance: {
                              ...userAvatar.appearance,
                              accentColor: '#A78BFA',
                              customModelName: guestModelName,
                              customModelId: guestModelId,
                            },
                            rig: userAvatar.rig,
                            customModelUrl: guestModelUrl,
                            mood: 'absorbed',
                          }
                        : null
                    }
                  />
                </div>
              )}

              {/* Drag-and-Drop Multi-Format Character Indicator */}
              {stageDragOver && (
                <div className="absolute inset-3 z-30 rounded-xl border-2 border-dashed border-[#22D3EE] bg-[#070B14]/88 flex flex-col items-center justify-center gap-2 pointer-events-none">
                  <Upload className="w-7 h-7 text-[#22D3EE]" />
                  <div className="text-sm font-display font-semibold text-white">
                    Drop rigged character to preview in Parti ({uploadedModels.length}/{PARTI_MAX_AVATARS} limit)
                  </div>
                  <div className="text-[11px] font-mono text-[#9CA3AF]">
                    .vrm ≤35MB · .glb ≤40MB · .fbx ≤65MB · .dae ≤60MB · .obj/.ply ≤40MB · .stl ≤35MB · 2.5D ≤10MB
                  </div>
                </div>
              )}

              {/* Hidden File Input for Quick Character Format Testing */}
              <input
                ref={quickUploadInputRef}
                type="file"
                accept={AVATAR_ACCEPT_STRING}
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0] ?? null;
                  if (file) {
                    validateAndImportToSlot(file, quickUploadTargetRef.current);
                  }
                  e.target.value = '';
                }}
              />

              {/* Non-Intrusive Speech Word Balloons (appear ONLY when a user or avatar comments) */}
              {show3DStageInCircle && (userBalloon || (partiVisible && muse.enabled && museBalloon)) && (
                <div className="absolute inset-x-0 top-12 z-20 pointer-events-none px-4 sm:px-8">
                  <div className="relative w-full max-w-4xl mx-auto">
                    {/* User Avatar Speech Balloon (left in duo mode, centered in solo mode) */}
                    {userBalloon && (
                      <div
                        onMouseEnter={() => setHoveredBalloon('user')}
                        onMouseLeave={() => setHoveredBalloon(null)}
                        className={`pointer-events-auto relative max-w-[260px] sm:max-w-[295px] rounded-2xl bg-[#111623] border border-[#E08E45]/55 px-3.5 py-2.5 shadow-[0_12px_28px_rgba(0,0,0,0.65)] transition-opacity duration-200 ${
                          partiVisible && muse.enabled
                            ? 'mr-auto ml-2 sm:ml-[6%]'
                            : 'mx-auto'
                        }`}
                        role="status"
                        aria-live="polite"
                      >
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <div className="text-[10px] font-medium text-[#E08E45] truncate">
                            <span>{userAvatar.displayName}</span>
                            <span className="mx-1 text-[#6B7280]" aria-hidden="true">·</span>
                            <span className="font-mono text-[#9CA3AF]">{ownerHandle}</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => setUserBalloon(null)}
                            className="p-0.5 rounded text-[#6B7280] hover:text-white transition-colors shrink-0"
                            aria-label="Dismiss comment balloon"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                        <p className="text-xs text-[#F3F4F6] leading-snug break-words">
                          {userBalloon.text}
                        </p>
                        {/* Comic Speech Balloon Pointer Tail */}
                        <svg
                          viewBox="0 0 18 11"
                          className="absolute -bottom-[10px] left-1/2 -translate-x-1/2 w-[18px] h-[11px] pointer-events-none"
                          aria-hidden="true"
                        >
                          <path d="M1 0 L9 10 L17 0 Z" fill="#111623" />
                          <path
                            d="M1 0 L9 10 L17 0"
                            fill="none"
                            stroke="rgba(224,142,69,0.55)"
                            strokeWidth="1.2"
                          />
                        </svg>
                      </div>
                    )}

                    {/* Muse Avatar Speech Balloon (anchored over right avatar) */}
                    {partiVisible && muse.enabled && museBalloon && (
                      <div
                        onMouseEnter={() => setHoveredBalloon('muse')}
                        onMouseLeave={() => setHoveredBalloon(null)}
                        className={`pointer-events-auto relative max-w-[270px] sm:max-w-[310px] rounded-2xl bg-[#111623] border border-[#22D3EE]/55 px-3.5 py-2.5 shadow-[0_12px_28px_rgba(0,0,0,0.65)] transition-opacity duration-200 ml-auto mr-2 sm:mr-[6%] ${
                          userBalloon ? 'mt-3 sm:-mt-16' : ''
                        }`}
                        role="status"
                        aria-live="polite"
                      >
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <div className="text-[10px] font-medium text-[#22D3EE] truncate">
                            <span>{muse.name}</span>
                            <span className="mx-1 text-[#6B7280]" aria-hidden="true">·</span>
                            <span className="font-mono text-[#9CA3AF]">
                              {muse.mbti} · {muse.archetype || MBTI_PROFILES[muse.mbti].archetype}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => setMuseBalloon(null)}
                            className="p-0.5 rounded text-[#6B7280] hover:text-white transition-colors shrink-0"
                            aria-label="Dismiss Listener comment balloon"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                        <p className="text-xs text-[#F3F4F6] leading-snug break-words">
                          &ldquo;{museBalloon.text}&rdquo;
                        </p>
                        {museBalloon.mood && (
                          <div className="mt-1 text-[10px] font-mono text-[#9CA3AF]">
                            <span>{museBalloon.mood}</span>
                            {typeof museBalloon.vibeScore === 'number' && (
                              <>
                                <span className="mx-1 text-[#6B7280]" aria-hidden="true">·</span>
                                <span className="tabular-nums text-[#22D3EE]">{museBalloon.vibeScore}/100</span>
                              </>
                            )}
                          </div>
                        )}
                        {/* Comic Speech Balloon Pointer Tail */}
                        <svg
                          viewBox="0 0 18 11"
                          className="absolute -bottom-[10px] left-1/2 -translate-x-1/2 w-[18px] h-[11px] pointer-events-none"
                          aria-hidden="true"
                        >
                          <path d="M1 0 L9 10 L17 0 Z" fill="#111623" />
                          <path
                            d="M1 0 L9 10 L17 0"
                            fill="none"
                            stroke="rgba(34,211,238,0.55)"
                            strokeWidth="1.2"
                          />
                        </svg>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Compact Clickable Nameplates Under Each Active Avatar + Anchored Full Ownership Info Card */}
              {show3DStageInCircle && (() => {
                const userFmt = describeAvatarFormat(userAvatar.appearance);
                const museFmt = describeAvatarFormat(muse.appearance);
                const duoVisible = partiVisible && muse.enabled;
                const combinedBiasLookup = [...(mookSnapshot?.customBiases ?? []), ...MUSE_BIAS_POOL];
                const museBiasLabels = muse.biases
                  .map((id) => combinedBiasLookup.find((b) => b.id === id)?.shortTag ?? id)
                  .slice(0, 4);
                const baseBackendLabel =
                  MUSE_BACKENDS.find((b) => b.id === muse.backend)?.shortLabel ?? muse.backend;
                const museBackendLabel =
                  muse.backend === 'ollama' && muse.ollamaModel
                    ? `${baseBackendLabel} · ${muse.ollamaModel}`
                    : baseBackendLabel;

                return (
                  <div className="absolute inset-x-0 bottom-3 z-20 pointer-events-none px-4">
                    <div className="relative max-w-4xl mx-auto flex items-end justify-center">
                      {/* Left / Solo Avatar Nameplate & Info Popover (Your Avatar) */}
                      <div
                        className={`relative pointer-events-auto ${
                          duoVisible ? 'mr-auto ml-[6%] sm:ml-[18%]' : 'mx-auto'
                        }`}
                      >
                        {inspectedAvatar === 'user' && (
                          <div
                            className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2.5 w-[276px] sm:w-[300px] rounded-xl bg-[#101522] border border-[#E08E45]/45 p-3.5 shadow-[0_18px_40px_rgba(0,0,0,0.82)] text-left space-y-2.5 z-30"
                            role="dialog"
                            aria-label={`${userAvatar.displayName} avatar info`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="text-xs font-display font-semibold text-[#F3F4F6] truncate">
                                  {userAvatar.displayName}
                                </div>
                                <div className="text-[10px] text-[#9CA3AF] truncate mt-0.5">
                                  <span>Owned by You</span>
                                  <span className="mx-1 text-[#6B7280]" aria-hidden="true">·</span>
                                  <span className="font-mono text-[#E08E45]">{ownerHandle}</span>
                                  <span className="mx-1 text-[#6B7280]" aria-hidden="true">·</span>
                                  <span>{ownerSignedIn ? 'Signed-In Host' : 'Local Host'}</span>
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => setInspectedAvatar(null)}
                                className="p-0.5 rounded text-[#9CA3AF] hover:text-white"
                                aria-label="Close avatar info"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>

                            <div className="border-t border-white/[0.08] pt-2 space-y-1 text-[11px]">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[#9CA3AF]">Format</span>
                                <span className="font-mono text-[#22D3EE] truncate">{userFmt.formatLabel}</span>
                              </div>
                              {userFmt.isCustom && (
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[#9CA3AF]">File</span>
                                  <span className="font-mono text-[#D1D5DB] truncate max-w-[175px]">
                                    {userFmt.sourceLabel}
                                  </span>
                                </div>
                              )}
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[#9CA3AF]">EQ Rig</span>
                                <span className="font-mono tabular-nums text-[#D1D5DB]">
                                  B {Math.round(userAvatar.rig.bassGain * 100)}% · M{' '}
                                  {Math.round(userAvatar.rig.midGain * 100)}% · T{' '}
                                  {Math.round(userAvatar.rig.trebleGain * 100)}%
                                </span>
                              </div>
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[#9CA3AF]">EQ Preset</span>
                                <span className="text-[#D1D5DB]">
                                  {EQ_PRESETS[userAvatar.rig.linkedEqPreset]?.label ?? userAvatar.rig.linkedEqPreset}
                                </span>
                              </div>
                            </div>

                            <p className="text-[11px] text-[#9CA3AF] leading-relaxed border-t border-white/[0.07] pt-2">
                              {userAvatar.bio?.trim()
                                ? userAvatar.bio.trim()
                                : userFmt.detail}
                            </p>

                            <div className="flex items-center gap-1.5 pt-1">
                              <button
                                type="button"
                                onClick={() => openCustomizerFor('user')}
                                className="flex-1 py-1.5 px-2.5 rounded-lg bg-[#1A2133] border border-white/12 text-[11px] font-semibold text-[#F3F4F6] hover:border-[#E08E45]/60 transition-colors whitespace-nowrap"
                              >
                                Customize
                              </button>
                              <button
                                type="button"
                                onClick={() => triggerQuickUpload('user')}
                                className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 px-2.5 rounded-lg bg-[#22D3EE]/15 border border-[#22D3EE]/40 text-[11px] font-semibold text-[#E0F2FE] hover:bg-[#22D3EE]/25 transition-colors whitespace-nowrap"
                              >
                                <Upload className="w-3 h-3 text-[#22D3EE]" />
                                <span>Upload</span>
                              </button>
                              {userFmt.isCustom && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const id = userAvatar.appearance.customModelId;
                                    if (id && onDeleteUploadedModel) {
                                      void onDeleteUploadedModel(id);
                                    } else {
                                      onImportUserModel(null);
                                    }
                                    setInspectedAvatar(null);
                                    onNotify(`Deleted "${userFmt.sourceLabel}"`);
                                  }}
                                  className="p-1.5 rounded-lg bg-red-500/15 border border-red-500/35 text-red-300 hover:bg-red-500/25 transition-colors shrink-0"
                                  title={`Delete uploaded "${userFmt.sourceLabel}"`}
                                  aria-label="Delete uploaded avatar"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        )}

                        <button
                          type="button"
                          onClick={() =>
                            setInspectedAvatar((cur) => (cur === 'user' ? null : 'user'))
                          }
                          aria-expanded={inspectedAvatar === 'user'}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#0D121D]/92 border text-[11px] transition-colors whitespace-nowrap shadow-md ${
                            inspectedAvatar === 'user'
                              ? 'border-[#E08E45] text-white'
                              : 'border-white/15 text-[#E5E7EB] hover:border-[#E08E45]/60'
                          }`}
                          title="Click to view avatar format and owner details"
                        >
                          <span className="font-semibold text-[#F3F4F6] max-w-[110px] truncate">
                            {userAvatar.displayName}
                          </span>
                          <span className="text-[#6B7280]" aria-hidden="true">·</span>
                          <span className="font-mono text-[10px] text-[#E08E45]">{ownerHandle}</span>
                          <Info className="w-3 h-3 text-[#9CA3AF] shrink-0" />
                        </button>
                      </div>

                      {/* Right Avatar Nameplate & Info Popover (Muse Avatar) */}
                      {duoVisible && (
                        <div className="relative pointer-events-auto ml-auto mr-[6%] sm:mr-[18%]">
                          {inspectedAvatar === 'muse' && (
                            <div
                              className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2.5 w-[276px] sm:w-[304px] rounded-xl bg-[#101522] border border-[#22D3EE]/45 p-3.5 shadow-[0_18px_40px_rgba(0,0,0,0.82)] text-left space-y-2.5 z-30"
                              role="dialog"
                              aria-label={`${muse.name} avatar info`}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="text-xs font-display font-semibold text-[#F3F4F6] truncate">
                                    {muse.name}
                                  </div>
                                  <div className="text-[10px] text-[#9CA3AF] truncate mt-0.5">
                                    <span>AI Listener</span>
                                    <span className="mx-1 text-[#6B7280]" aria-hidden="true">·</span>
                                    <span className="font-mono text-[#22D3EE]">{muse.handle}</span>
                                    <span className="mx-1 text-[#6B7280]" aria-hidden="true">·</span>
                                    <span>Paired with {ownerHandle}</span>
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => setInspectedAvatar(null)}
                                  className="p-0.5 rounded text-[#9CA3AF] hover:text-white"
                                  aria-label="Close Listener info"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>

                              <div className="border-t border-white/[0.08] pt-2 space-y-1 text-[11px]">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[#9CA3AF]">Persona</span>
                                  <span className="font-mono text-[#F3F4F6] truncate">
                                    {muse.mbti} · {muse.archetype || MBTI_PROFILES[muse.mbti].archetype}
                                  </span>
                                </div>
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[#9CA3AF]">Format</span>
                                  <span className="font-mono text-[#22D3EE] truncate">{museFmt.formatLabel}</span>
                                </div>
                                {museFmt.isCustom && (
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-[#9CA3AF]">File</span>
                                    <span className="font-mono text-[#D1D5DB] truncate max-w-[175px]">
                                      {museFmt.sourceLabel}
                                    </span>
                                  </div>
                                )}
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[#9CA3AF]">Voice Engine</span>
                                  <span className="text-[#D1D5DB]">{museBackendLabel}</span>
                                </div>
                              </div>

                              <div className="border-t border-white/[0.07] pt-2 space-y-1">
                                <p className="text-[11px] text-[#9CA3AF] leading-relaxed">
                                  {muse.musicStance || MBTI_PROFILES[muse.mbti].musicStance}
                                </p>
                                {museBiasLabels.length > 0 && (
                                  <div className="text-[10px] text-[#9CA3AF] font-mono">
                                    Filters: {museBiasLabels.join(' · ')}
                                  </div>
                                )}
                              </div>

                              <div className="flex items-center gap-1.5 pt-1">
                                <button
                                  type="button"
                                  onClick={() => openCustomizerFor('muse')}
                                  className="flex-1 py-1.5 px-2.5 rounded-lg bg-[#1A2133] border border-white/12 text-[11px] font-semibold text-[#F3F4F6] hover:border-[#22D3EE]/60 transition-colors whitespace-nowrap"
                                >
                                  Customize
                                </button>
                                <button
                                  type="button"
                                  onClick={() => triggerQuickUpload('muse')}
                                  className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 px-2.5 rounded-lg bg-[#22D3EE]/15 border border-[#22D3EE]/40 text-[11px] font-semibold text-[#E0F2FE] hover:bg-[#22D3EE]/25 transition-colors whitespace-nowrap"
                                >
                                  <Upload className="w-3 h-3 text-[#22D3EE]" />
                                  <span>Upload</span>
                                </button>
                                {museFmt.isCustom && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const id = muse.appearance.customModelId;
                                      if (id && onDeleteUploadedModel) {
                                        void onDeleteUploadedModel(id);
                                      } else {
                                        onImportMuseModel(null);
                                      }
                                      setInspectedAvatar(null);
                                      onNotify(`Deleted "${museFmt.sourceLabel}"`);
                                    }}
                                    className="p-1.5 rounded-lg bg-red-500/15 border border-red-500/35 text-red-300 hover:bg-red-500/25 transition-colors shrink-0"
                                    title={`Delete uploaded "${museFmt.sourceLabel}"`}
                                    aria-label="Delete uploaded Listener avatar"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>
                          )}

                          <button
                            type="button"
                            onClick={() =>
                              setInspectedAvatar((cur) => (cur === 'muse' ? null : 'muse'))
                            }
                            aria-expanded={inspectedAvatar === 'muse'}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#0D121D]/92 border text-[11px] transition-colors whitespace-nowrap shadow-md ${
                              inspectedAvatar === 'muse'
                                ? 'border-[#22D3EE] text-white'
                                : 'border-white/15 text-[#E5E7EB] hover:border-[#22D3EE]/60'
                            }`}
                            title="Click to view Listener persona, owner pairing, and avatar format"
                          >
                            <span className="font-semibold text-[#F3F4F6] max-w-[110px] truncate">
                              {muse.name}
                            </span>
                            <span className="text-[#6B7280]" aria-hidden="true">·</span>
                            <span className="font-mono text-[10px] text-[#22D3EE]">
                              AI Listener · {muse.mbti}
                            </span>
                            <Info className="w-3 h-3 text-[#9CA3AF] shrink-0" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })()}

              {/* On-Demand Single-Line Speech Comment Composer (appears only when user clicks Comment) */}
              {composerOpen && (
                <form
                  onSubmit={(e) => void handleSendToMuse(e)}
                  className="absolute bottom-14 left-1/2 -translate-x-1/2 z-30 w-[min(420px,calc(100%-32px))] rounded-xl bg-[#101522] border border-[#22D3EE]/45 p-2 shadow-[0_14px_34px_rgba(0,0,0,0.8)] flex items-center gap-2"
                >
                  <input
                    type="text"
                    autoFocus
                    value={promptInput}
                    maxLength={220}
                    onChange={(e) => setPromptInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') {
                        e.stopPropagation();
                        setComposerOpen(false);
                      }
                    }}
                    placeholder={
                      muse.enabled
                        ? `Drop a word balloon comment or talk to ${muse.name}...`
                        : 'Drop a word balloon comment...'
                    }
                    className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-[#080B12] border border-white/[0.12] text-xs text-[#F3F4F6] placeholder-[#6B7280] focus:outline-none focus:border-[#22D3EE]"
                  />
                  <button
                    type="submit"
                    disabled={reacting || !promptInput.trim()}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59] text-xs font-semibold disabled:opacity-45 shrink-0"
                    aria-label="Post word balloon comment"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Say</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setComposerOpen(false)}
                    className="p-1.5 rounded-lg text-[#9CA3AF] hover:text-white hover:bg-white/[0.08] shrink-0"
                    aria-label="Close comment input"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </form>
              )}

              {reactError && partiVisible && (
                <div className="absolute top-14 left-1/2 -translate-x-1/2 z-30 max-w-sm rounded-lg bg-[#1B1410] border border-amber-400/40 px-3 py-1.5 text-[11px] text-amber-200 flex items-center gap-2">
                  <span className="truncate">{reactError}</span>
                  <button
                    type="button"
                    onClick={() => setReactError(null)}
                    className="text-amber-300 hover:text-white shrink-0"
                    aria-label="Dismiss notice"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              )}
            </div>

            {/* Same-Room Customization & Format Tester Drawer */}
            {customizeOpen && (
              <SameRoomCalibrationDrawer
                engine={engine}
                userAvatar={userAvatar}
                ownerHandle={ownerHandle}
                onUpdateUserAvatar={onUpdateUserAvatar}
                onImportUserModel={onImportUserModel}
                muse={muse}
                onUpdateMuse={onUpdateMuse}
                onImportMuseModel={onImportMuseModel}
                guestModelName={guestModelName}
                guestModelId={guestModelId}
                onImportGuestModel={onImportGuestModel}
                uploadedModels={uploadedModels}
                onSelectUploadedModel={onSelectUploadedModel}
                onDeleteUploadedModel={onDeleteUploadedModel}
                danceCaptures={danceCaptures}
                motionMode={motionMode}
                onChangeMotionMode={setMotionMode}
                pinnedCaptureId={pinnedCaptureId}
                onPinCapture={setPinnedCaptureId}
                onRemixSongRoutine={() => setRoutineSeed((s) => s + 1)}
                motionStatus={motionStatus}
                onDeleteDanceCapture={deleteDanceCapture}
                onLoadNetworkAvatarUrl={(slot, url) => {
                  if (slot === 'muse') setNetworkMuseModelUrl(url);
                  else setNetworkUserModelUrl(url);
                }}
                clothPhysicsEnabled={clothPhysicsEnabled}
                onToggleClothPhysics={setClothPhysicsEnabled}
                clothFabricOverrides={clothFabricOverrides}
                onOverrideClothFabric={(meshUuid, fabric) =>
                  setClothFabricOverrides((prev) => ({ ...prev, [meshUuid]: fabric }))
                }
                mookSnapshot={mookSnapshot}
                onMookSnapshotChange={onMookSnapshotChange}
                onOpenFullBackendGuide={onOpenFullBackendGuide}
                onNotify={onNotify}
                onClose={() => setCustomizeOpen(false)}
                initialSection={drawerSection}
                initialTarget={drawerTarget}
                avatarStageVisible={avatarStageVisible}
                onToggleAvatarStage={(vis) => setAvatarStageVisible(vis)}
              />
            )}
          </div>

          {/* Clean Room Footer Bar: Visualizer Stem Mode + Character Test Toggle + Upload + Customize */}
          <div className="px-4 sm:px-5 py-2.5 border-t border-white/10 bg-[#0D1018] flex flex-wrap items-center justify-between gap-2.5 z-20 shrink-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              {/* Visualizer Stem Mode Switcher */}
              <div className="inline-flex items-center rounded-lg bg-[#090B10] border border-white/10 p-0.5">
                {STEM_VIEWS.map((sv, idx) => (
                  <button
                    key={sv.id}
                    type="button"
                    onClick={() => {
                      setStemIdx(idx);
                      setBassCircleVisible(true);
                    }}
                    className={`px-2 py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap ${
                      bassCircleVisible && stemIdx === idx
                        ? 'bg-[#E08E45] text-[#0B0C0E]'
                        : 'text-[#9CA3AF] hover:text-white'
                    }`}
                    title={`${sv.label} (${sv.bandLabel}) — ${sv.desc}`}
                  >
                    {sv.id === 'all' ? 'All Mix' : sv.id === 'bass' ? 'Bass' : sv.id === 'pulse' ? 'Pulse' : 'Air'}
                  </button>
                ))}
              </div>

              {/* Character Preview Toggle (Visualizer Only vs Uploaded Character Test) */}
              <button
                type="button"
                onClick={() => setAvatarStageVisible((v) => !v)}
                aria-pressed={avatarStageVisible}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap ${
                  avatarStageVisible
                    ? 'bg-[#22D3EE] border-[#22D3EE] text-[#081018]'
                    : 'bg-[#151924] border-white/12 text-[#D1D5DB] hover:text-white hover:border-[#22D3EE]/50'
                }`}
                title={
                  avatarStageVisible
                    ? 'Hide character preview and show pure Visualizer'
                    : 'Toggle uploaded character preview in room'
                }
              >
                <Users className="w-3.5 h-3.5" />
                <span>{avatarStageVisible ? 'Character: On' : 'Visualizer Only'}</span>
              </button>

              {/* Quick Upload Character Button */}
              <button
                type="button"
                onClick={() => triggerQuickUpload('user')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap ${
                  partiVaultFull
                    ? 'bg-amber-500/12 border-amber-400/40 text-amber-200 hover:bg-amber-500/20'
                    : 'bg-[#151924] border-[#22D3EE]/35 text-[#22D3EE] hover:bg-[#22D3EE]/15'
                }`}
                title={
                  partiVaultFull
                    ? `Parti 3-avatar limit reached (${uploadedModels.length}/${PARTI_MAX_AVATARS}). Delete one in Customize first.`
                    : 'Upload rigged avatar (.vrm ≤35MB, .glb ≤40MB, .fbx ≤65MB, .dae ≤60MB, .obj/.ply ≤40MB, .stl ≤35MB, 2.5D ≤10MB)'
                }
              >
                <Upload className="w-3.5 h-3.5" />
                <span>
                  Upload ({uploadedModels.length}/{PARTI_MAX_AVATARS})
                </span>
              </button>

              {(userModelUrl || museModelUrl || guestModelUrl) && (
                <button
                  type="button"
                  onClick={() => {
                    const userId = userAvatar.appearance.customModelId;
                    const museId = muse.appearance.customModelId;
                    if (userModelUrl) {
                      if (userId && onDeleteUploadedModel) {
                        void onDeleteUploadedModel(userId);
                      } else {
                        onImportUserModel(null);
                      }
                      onNotify(`Deleted "${userAvatar.appearance.customModelName || 'uploaded character'}"`);
                    } else if (museModelUrl) {
                      if (museId && onDeleteUploadedModel) {
                        void onDeleteUploadedModel(museId);
                      } else {
                        onImportMuseModel(null);
                      }
                      onNotify(`Deleted "${muse.appearance.customModelName || 'uploaded character'}"`);
                    } else if (guestModelUrl) {
                      if (guestModelId && onDeleteUploadedModel) {
                        void onDeleteUploadedModel(guestModelId);
                      } else {
                        onImportGuestModel?.(null);
                      }
                      onNotify(`Deleted "${guestModelName || '3rd Parti Guest'}"`);
                    }
                    const remainingLoaded =
                      (userModelUrl ? 1 : 0) + (museModelUrl ? 1 : 0) + (guestModelUrl ? 1 : 0) - 1;
                    if (remainingLoaded <= 0) {
                      setAvatarStageVisible(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-red-500/12 border border-red-500/35 text-red-300 hover:bg-red-500/25 transition-colors whitespace-nowrap"
                  title="Delete the active uploaded avatar or 3D object"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete Upload</span>
                </button>
              )}

              {avatarStageVisible && (
                <button
                  type="button"
                  onClick={() => setComposerOpen((v) => !v)}
                  aria-pressed={composerOpen}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap ${
                    composerOpen
                      ? 'bg-[#E08E45] border-[#E08E45] text-[#0B0C0E]'
                      : 'bg-[#151924] border-white/15 text-[#D1D5DB] hover:text-white hover:border-[#E08E45]/50'
                  }`}
                  title="Drop a speech word balloon comment"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>Comment</span>
                </button>
              )}
            </div>

            {/* Dance Database & Customize Triggers */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setDrawerSection('dances');
                  setCustomizeOpen((cur) => (drawerSection === 'dances' ? !cur : true));
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap ${
                  customizeOpen && drawerSection === 'dances'
                    ? 'bg-[#22D3EE] border-[#22D3EE] text-[#081018]'
                    : 'bg-[#151924] border-[#22D3EE]/35 text-[#D1D5DB] hover:text-white hover:border-[#22D3EE]'
                }`}
                title="Open Dance Capture Database, Mixamo/Unreal Retargeting & Cloth Solver"
              >
                <Music2 className="w-3.5 h-3.5" />
                <span>
                  {motionStatus && avatarStageVisible
                    ? motionStatus.modeResolved === 'dance'
                      ? `Dance · ${motionStatus.songBpm} BPM`
                      : 'Casual Idle'
                    : `Dances (${danceCaptures.length})`}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setDrawerSection('avatar');
                  setCustomizeOpen((cur) => (drawerSection === 'avatar' ? !cur : true));
                }}
                aria-pressed={customizeOpen && drawerSection !== 'dances'}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap ${
                  customizeOpen && drawerSection !== 'dances'
                    ? 'bg-[#A78BFA] border-[#A78BFA] text-[#0B0C0E]'
                    : 'bg-[#151924] border-[#A78BFA]/40 text-[#D1D5DB] hover:text-white hover:border-[#A78BFA]'
                }`}
                title="Open character upload formats & customization preview"
              >
                <Sliders className="w-3.5 h-3.5" />
                <span>Customize</span>
              </button>
            </div>
          </div>

          {/* Draggable Drop-Blind Bottom Pull Handle (only in half-screen blind mode) */}
          {roomPresentation === 'blind' && (
            <div
              role="separator"
              aria-orientation="horizontal"
              aria-label="Drag to resize Parti drop-blind height or pull up to close"
              title="Drag to resize Parti blind · Pull up to close"
              onPointerDown={(e) => {
                e.preventDefault();
                const startY = e.clientY;
                const startVh = blindHeightVh;
                const vhPx = Math.max(400, window.innerHeight || 800);
                let latestVh = startVh;
                const onMove = (ev: PointerEvent) => {
                  const dy = ev.clientY - startY;
                  latestVh = Math.max(18, Math.min(88, startVh + (dy / vhPx) * 100));
                  setBlindHeightVh(Math.round(latestVh));
                };
                const onUp = () => {
                  window.removeEventListener('pointermove', onMove);
                  window.removeEventListener('pointerup', onUp);
                  if (latestVh < 25) {
                    setFullscreen(false);
                    setBlindHeightVh(52);
                  } else if (latestVh > 84) {
                    setRoomPresentation('full');
                    setBlindHeightVh(52);
                  }
                };
                window.addEventListener('pointermove', onMove);
                window.addEventListener('pointerup', onUp);
              }}
              className="h-4 bg-[#0B0E16] hover:bg-[#131927] border-t border-white/[0.08] flex items-center justify-center cursor-ns-resize select-none shrink-0 transition-colors"
            >
              <GripHorizontal className="w-5 h-3.5 text-[#22D3EE]/60" />
            </div>
          )}
        </div>
      )}
    </>
  );
}
