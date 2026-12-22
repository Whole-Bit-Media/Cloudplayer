import React, { useEffect, useRef, useState } from 'react';
import {
  Bot,
  Car,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cpu,
  Dices,
  FileText,
  FolderSync,
  KeyRound,
  Lightbulb,
  RefreshCw,
  ShieldAlert,
  Sliders,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
  User,
  Wand2,
  X,
} from 'lucide-react';
import { EQ_PRESETS, type EqPresetName, type IAudioEngine } from '../audio/types';
import type { Track } from '../sources/types';
import {
  AVATAR_ACCEPT_STRING,
  CUSTOMIZATION_TIPS,
  DEFAULT_OLLAMA_BASE_URL,
  MBTI_LIST,
  MBTI_PROFILES,
  MUSE_BACKENDS,
  MUSE_BIAS_POOL,
  PARTI_MAX_AVATARS,
  autofillMuseFromMbtiAndBiases,
  checkPartiAvatarLimit,
  detectOllamaConnection,
  fetchMuseBackendStatus,
  formatOllamaModelSize,
  requestMuseReaction,
  rollRandomBiases,
  validateAvatarModelFile,
  type AvatarAccentStyle,
  type AvatarFinish,
  type AvatarFormFactor,
  type MbtiType,
  type MuseBackendId,
  type MuseBackendStatusResponse,
  type MuseReactionResult,
  type OllamaConnectionResult,
  type SingleMuseConfig,
  type UserAvatarConfig,
} from '../muse/museEngine';
import {
  DriveAuthExpiredError,
  syncMookFolderFromDrive,
  type MookSyncSnapshot,
} from '../muse/mookDriveSync';
import {
  clearDriveAccessToken,
  getDriveAccessToken,
  signInWithGoogleDrive,
} from '../social/firebase';
import {
  formatFileSizeShort,
  type AvatarModelSlot,
  type UploadedAvatarModelMeta,
} from '../storage/avatarModelVault';
import { PartiAvatarCanvas } from './PartiAvatarCanvas';

export type CalibrationStudioTab = 'customizer' | 'muse' | 'backend';

interface CalibrationAndMuseModalProps {
  open: boolean;
  initialTab?: CalibrationStudioTab;
  onClose: () => void;
  engine: IAudioEngine;
  playing: boolean;
  currentTrack: Track | null;
  detectedBpm: number | null;
  userAvatar: UserAvatarConfig;
  onUpdateUserAvatar: (next: UserAvatarConfig) => void;
  userModelUrl: string | null;
  onImportUserModel: (file: File | null) => void;
  muse: SingleMuseConfig;
  onUpdateMuse: (next: SingleMuseConfig) => void;
  museModelUrl: string | null;
  onImportMuseModel: (file: File | null) => void;
  guestModelId?: string | null;
  onImportGuestModel?: (file: File | null) => void;
  uploadedModels?: UploadedAvatarModelMeta[];
  onSelectUploadedModel?: (slot: AvatarModelSlot, modelId: string) => void | Promise<void>;
  onDeleteUploadedModel?: (modelId: string) => void | Promise<void>;
  lastReaction: MuseReactionResult | null;
  onReactionResult: (res: MuseReactionResult) => void;
  mookSnapshot: MookSyncSnapshot | null;
  onMookSnapshotChange: (snapshot: MookSyncSnapshot | null) => void;
  onNotify: (msg: string, tone?: 'info' | 'warn') => void;
}

const ACCENT_SWATCHES = [
  '#E08E45',
  '#22D3EE',
  '#A78BFA',
  '#34D399',
  '#F472B6',
  '#FACC15',
  '#FB7185',
  '#38BDF8',
];

const BODY_SWATCHES = [
  '#1F2937',
  '#1E2538',
  '#272330',
  '#261D1C',
  '#1B2A2F',
  '#2B2621',
  '#2C2332',
  '#1E2424',
];

export const CalibrationAndMuseModal: React.FC<CalibrationAndMuseModalProps> = ({
  open,
  initialTab = 'customizer',
  onClose,
  engine,
  playing,
  currentTrack,
  detectedBpm,
  userAvatar,
  onUpdateUserAvatar,
  userModelUrl,
  onImportUserModel,
  muse,
  onUpdateMuse,
  museModelUrl,
  onImportMuseModel,
  guestModelId = null,
  uploadedModels = [],
  onSelectUploadedModel,
  onDeleteUploadedModel,
  lastReaction,
  onReactionResult,
  mookSnapshot,
  onMookSnapshotChange,
  onNotify,
}) => {
  const [activeTab, setActiveTab] = useState<CalibrationStudioTab>(initialTab);
  const [previewTarget, setPreviewTarget] = useState<'user' | 'muse'>('user');
  const [tipsExpanded, setTipsExpanded] = useState(true);
  const [backendStatus, setBackendStatus] = useState<MuseBackendStatusResponse | null>(null);
  const [statusLoading, setStatusLoading] = useState(false);
  const [ollamaProbe, setOllamaProbe] = useState<OllamaConnectionResult | null>(null);
  const [ollamaDetecting, setOllamaDetecting] = useState(false);
  const [testingMuse, setTestingMuse] = useState(false);
  const [testError, setTestError] = useState<string | null>(null);
  const [mookSyncing, setMookSyncing] = useState(false);
  const [mookError, setMookError] = useState<string | null>(null);
  const [hasDriveToken, setHasDriveToken] = useState<boolean>(() => Boolean(getDriveAccessToken()));
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const liveEnergyRef = useRef({ bass: 0.12, mid: 0.12, treble: 0.12 });
  const bassPctRef = useRef<HTMLSpanElement | null>(null);
  const bassFillRef = useRef<HTMLDivElement | null>(null);
  const midPctRef = useRef<HTMLSpanElement | null>(null);
  const midFillRef = useRef<HTMLDivElement | null>(null);
  const treblePctRef = useRef<HTMLSpanElement | null>(null);
  const trebleFillRef = useRef<HTMLDivElement | null>(null);
  const rigRef = useRef(userAvatar.rig);

  useEffect(() => {
    if (!open) return;
    setActiveTab(initialTab);
    if (initialTab === 'muse') {
      setPreviewTarget('muse');
    }
  }, [open, initialTab]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        target.blur();
        return;
      }
      onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const runOllamaDetect = async (urlOverride?: string) => {
    setOllamaDetecting(true);
    try {
      const result = await detectOllamaConnection(urlOverride ?? muse.ollamaBaseUrl);
      setOllamaProbe(result);
      if (result.connected && result.models.length > 0) {
        const currentModel = (muse.ollamaModel ?? '').trim();
        const hasCurrent = result.models.some((m) => m.name === currentModel);
        if (!currentModel || !hasCurrent) {
          onUpdateMuse({
            ...muse,
            ollamaBaseUrl: result.baseUrl,
            ollamaModel: result.models[0].name,
          });
        } else if (result.baseUrl !== muse.ollamaBaseUrl) {
          onUpdateMuse({
            ...muse,
            ollamaBaseUrl: result.baseUrl,
          });
        }
      }
    } finally {
      setOllamaDetecting(false);
    }
  };

  const refreshBackendStatus = async () => {
    setStatusLoading(true);
    try {
      const [status] = await Promise.all([
        fetchMuseBackendStatus().catch(() => null),
        runOllamaDetect(),
      ]);
      setBackendStatus(status);
    } finally {
      setStatusLoading(false);
    }
  };

  useEffect(() => {
    if (open) {
      void refreshBackendStatus();
    }
  }, [open]);

  if (!open) return null;

  const inspectedIsMuse = previewTarget === 'muse';
  const inspectedAppearance = inspectedIsMuse ? muse.appearance : userAvatar.appearance;
  const inspectedRig = inspectedIsMuse ? muse.rig : userAvatar.rig;
  rigRef.current = inspectedRig;
  const inspectedModelUrl = inspectedIsMuse ? museModelUrl : userModelUrl;

  const handleEnergyFrame = (e: { bass: number; mid: number; treble: number }) => {
    liveEnergyRef.current = e;
    const rig = rigRef.current;
    const bPct = Math.round(e.bass * 100);
    const mPct = Math.round(e.mid * 100);
    const tPct = Math.round(e.treble * 100);
    if (bassPctRef.current) bassPctRef.current.textContent = `${bPct}%`;
    if (bassFillRef.current) bassFillRef.current.style.width = `${Math.min(100, Math.round(bPct * rig.bassGain))}%`;
    if (midPctRef.current) midPctRef.current.textContent = `${mPct}%`;
    if (midFillRef.current) midFillRef.current.style.width = `${Math.min(100, Math.round(mPct * rig.midGain))}%`;
    if (treblePctRef.current) treblePctRef.current.textContent = `${tPct}%`;
    if (trebleFillRef.current) trebleFillRef.current.style.width = `${Math.min(100, Math.round(tPct * rig.trebleGain))}%`;
  };

  const updateInspectedAppearance = (patch: Partial<UserAvatarConfig['appearance']>) => {
    if (inspectedIsMuse) {
      onUpdateMuse({ ...muse, appearance: { ...muse.appearance, ...patch } });
    } else {
      onUpdateUserAvatar({ ...userAvatar, appearance: { ...userAvatar.appearance, ...patch } });
    }
  };

  const updateInspectedRig = (patch: Partial<UserAvatarConfig['rig']>) => {
    if (inspectedIsMuse) {
      onUpdateMuse({ ...muse, rig: { ...muse.rig, ...patch } });
    } else {
      onUpdateUserAvatar({ ...userAvatar, rig: { ...userAvatar.rig, ...patch } });
    }
  };

  const handleApplyEqPreset = (preset: EqPresetName) => {
    engine.setEqGains(EQ_PRESETS[preset].gains);
    updateInspectedRig({ linkedEqPreset: preset });
    onNotify(`Applied "${EQ_PRESETS[preset].label}" EQ to live audio and rig.`);
  };

  const partiVaultFull = uploadedModels.length >= PARTI_MAX_AVATARS;

  const handleModelFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    e.target.value = '';
    if (!file) return;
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
    if (inspectedIsMuse) {
      onImportMuseModel(file);
    } else {
      onImportUserModel(file);
    }
    if (validation.warning) {
      onNotify(validation.warning, 'warn');
    } else {
      onNotify(`Saved & loaded "${file.name}" (${validation.sizeLabel}) onto the calibration stage.`);
    }
  };

  const handleClearCustomModel = () => {
    if (inspectedIsMuse) {
      onImportMuseModel(null);
    } else {
      onImportUserModel(null);
    }
    onNotify('Cleared custom model from the active stage slot.');
  };

  const mookContext = mookSnapshot
    ? {
        mbtiOverrides: mookSnapshot.mbtiOverrides,
        extraBiases: mookSnapshot.customBiases,
      }
    : undefined;

  const combinedBiasPool = mookSnapshot
    ? [...mookSnapshot.customBiases, ...MUSE_BIAS_POOL]
    : MUSE_BIAS_POOL;

  const handleSyncMookFromDrive = async (forceReauth = false) => {
    setMookSyncing(true);
    setMookError(null);
    try {
      let token = forceReauth ? null : getDriveAccessToken();
      if (!token) {
        const res = await signInWithGoogleDrive();
        token = res.accessToken;
        setHasDriveToken(true);
      }
      const snapshot = await syncMookFolderFromDrive(token);
      onMookSnapshotChange(snapshot);

      // Immediately refresh current Muse with newly synced MOOK MBTI & Bias definitions
      const preferredBiases =
        snapshot.customBiases.length > 0
          ? snapshot.customBiases.slice(0, 3).map((b) => b.id)
          : muse.biases;
      const updated = autofillMuseFromMbtiAndBiases(muse.mbti, preferredBiases, muse, {
        mbtiOverrides: snapshot.mbtiOverrides,
        extraBiases: snapshot.customBiases,
      });
      onUpdateMuse(updated);

      const mbtiCount = Object.keys(snapshot.mbtiOverrides).length;
      const biasCount = snapshot.customBiases.length;
      onNotify(
        `Synced MOOK folder (${snapshot.files.length} files · ${mbtiCount} MBTI rules · ${biasCount} custom biases).`
      );
    } catch (err) {
      if (err instanceof DriveAuthExpiredError) {
        clearDriveAccessToken();
        setHasDriveToken(false);
        setMookError('Google Drive session expired. Click "Sign in with Google" to reconnect.');
      } else {
        const msg = err instanceof Error ? err.message : 'Could not read MOOK folder from Google Drive.';
        setMookError(msg);
      }
    } finally {
      setMookSyncing(false);
    }
  };

  const handleSelectMbti = (mbti: MbtiType) => {
    const autofilled = autofillMuseFromMbtiAndBiases(mbti, muse.biases, muse, mookContext);
    onUpdateMuse(autofilled);
    setPreviewTarget('muse');
  };

  const handleToggleBias = (biasId: string) => {
    const exists = muse.biases.includes(biasId);
    const nextBiases = exists
      ? muse.biases.filter((id) => id !== biasId)
      : [...muse.biases, biasId].slice(-4);
    const autofilled = autofillMuseFromMbtiAndBiases(muse.mbti, nextBiases, muse, mookContext);
    onUpdateMuse(autofilled);
    setPreviewTarget('muse');
  };

  const handleRollBiases = () => {
    const rolled = rollRandomBiases(3, muse.biases, mookSnapshot?.customBiases ?? []);
    const autofilled = autofillMuseFromMbtiAndBiases(muse.mbti, rolled, muse, mookContext);
    onUpdateMuse(autofilled);
    setPreviewTarget('muse');
    onNotify(`Autofilled ${autofilled.name} (${autofilled.mbti}) from new random bias filters.`);
  };

  const handleTestReaction = async () => {
    setTestingMuse(true);
    setTestError(null);
    try {
      const res = await requestMuseReaction({
        muse,
        trackTitle: currentTrack?.title || 'Ambient Soundcheck Loop',
        trackArtist: currentTrack?.artist || 'Local Deck',
        trackAlbum: currentTrack?.album || '',
        trackGenre: currentTrack?.genre || '',
        bpm: detectedBpm,
        energy: liveEnergyRef.current,
        extraBiases: mookSnapshot?.customBiases ?? [],
      });
      onReactionResult(res);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Listener reaction failed.';
      setTestError(msg);
    } finally {
      setTestingMuse(false);
    }
  };

  const selectedBackendDesc =
    MUSE_BACKENDS.find((b) => b.id === muse.backend) ?? MUSE_BACKENDS[0];

  const isBackendReady = (id: MuseBackendId): boolean => {
    if (id === 'local') return true;
    if (id === 'ollama') return Boolean(ollamaProbe?.connected || backendStatus?.ollama);
    if (!backendStatus) return false;
    return Boolean(backendStatus[id]);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Calibration Room and Single Listener Studio"
    >
      <div className="w-full max-w-6xl h-[min(88vh,820px)] bg-[#0E1118] border border-white/[0.1] rounded-xl shadow-2xl flex flex-col overflow-hidden">
        {/* Top Studio Header */}
        <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3 border-b border-white/[0.08] bg-[#121620] shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#E08E45]/15 border border-[#E08E45]/40 flex items-center justify-center text-[#E08E45] shrink-0">
              <Sliders className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-display font-semibold text-[#F3F4F6] truncate">
                Calibration Room &amp; Single-Listener Studio
              </h2>
              <p className="text-[11px] text-[#9CA3AF] truncate">
                Tune bass vs. treble avatar kinematics, import .vrm/.glb/.png formats, and configure your autonomous MBTI Listener.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-[#9CA3AF] hover:text-white hover:bg-white/[0.06] transition-colors"
            aria-label="Close Calibration Room"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Main 2-Column Workspace */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
          {/* Left Column: Live 3D Calibration Stage */}
          <div className="lg:col-span-5 flex flex-col border-b lg:border-b-0 lg:border-r border-white/[0.08] bg-[#0A0D14] min-h-[260px] lg:min-h-0">
            {/* Actor Preview Switcher */}
            <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-white/[0.07] bg-[#10141F] shrink-0">
              <div className="inline-flex rounded-lg bg-[#0A0D14] p-0.5 border border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => setPreviewTarget('user')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                    !inspectedIsMuse
                      ? 'bg-[#E08E45] text-[#0B0C0E]'
                      : 'text-[#9CA3AF] hover:text-[#F3F4F6]'
                  }`}
                >
                  <User className="w-3.5 h-3.5" />
                  <span>My Avatar</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewTarget('muse')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                    inspectedIsMuse
                      ? 'bg-[#22D3EE] text-[#081018]'
                      : 'text-[#9CA3AF] hover:text-[#F3F4F6]'
                  }`}
                >
                  <Bot className="w-3.5 h-3.5" />
                  <span>{muse.name} ({muse.mbti})</span>
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept={AVATAR_ACCEPT_STRING}
                  onChange={handleModelFilePick}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={partiVaultFull}
                  onClick={() => fileInputRef.current?.click()}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium border transition-colors ${
                    partiVaultFull
                      ? 'bg-amber-500/10 border-amber-400/35 text-amber-200 cursor-not-allowed'
                      : 'bg-[#181D2A] border-white/[0.1] text-[#D1D5DB] hover:text-white hover:border-[#E08E45]/50'
                  }`}
                  title={
                    partiVaultFull
                      ? `Parti 3-avatar limit reached (${uploadedModels.length}/${PARTI_MAX_AVATARS}). Delete one in Saved Avatars first.`
                      : 'Upload rigged avatar (.vrm ≤35MB, .glb ≤40MB, .fbx ≤65MB, .dae ≤60MB, .obj/.ply ≤40MB, .stl ≤35MB, 2.5D ≤10MB)'
                  }
                >
                  <Upload className="w-3 h-3 text-[#E08E45]" />
                  <span>
                    {partiVaultFull
                      ? `Limit ${PARTI_MAX_AVATARS}/${PARTI_MAX_AVATARS}`
                      : `Upload (${uploadedModels.length}/${PARTI_MAX_AVATARS})`}
                  </span>
                </button>
                {inspectedModelUrl && (
                  <button
                    type="button"
                    onClick={handleClearCustomModel}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] bg-red-500/15 text-red-300 border border-red-500/35 hover:bg-red-500/25"
                    title="Clear uploaded model from stage"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Clear</span>
                  </button>
                )}
              </div>
            </div>

            {/* Isolated WebGL Canvas Container (paused while on Backend & Keys Setup so keys never stall the UI) */}
            <div className="relative flex-1 min-h-[210px]">
              {activeTab === 'backend' ? (
                <div className="w-full h-full flex flex-col justify-between p-5 bg-[#0A0D14] text-xs space-y-4 overflow-y-auto">
                  <div className="space-y-2">
                    <div className="inline-flex items-center gap-2 text-[#22D3EE] font-mono text-[11px] uppercase tracking-wider">
                      <KeyRound className="w-3.5 h-3.5" />
                      <span>Server-Side Keys Isolation</span>
                    </div>
                    <h3 className="text-sm font-display font-bold text-[#F3F4F6]">
                      Zero Keys in Browser · Zero UI Blocking
                    </h3>
                    <p className="text-[11px] text-[#9CA3AF] leading-relaxed">
                      API keys live strictly on the server (<code className="text-[#D1D5DB]">.env</code> / Secrets). The 3D stage pauses while you review backend keys so configuration never competes with WebGL or freezes the interface.
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    {MUSE_BACKENDS.map((b) => {
                      const ready = isBackendReady(b.id);
                      return (
                        <div
                          key={b.id}
                          className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#111521] border border-white/[0.07]"
                        >
                          <div className="min-w-0">
                            <div className="text-[#F3F4F6] font-medium truncate">{b.label}</div>
                            {b.envVar && (
                              <div className="text-[10px] font-mono text-[#6B7280]">{b.envVar}</div>
                            )}
                          </div>
                          <span
                            className={`text-[10px] font-mono px-2 py-0.5 rounded shrink-0 ${
                              ready
                                ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                                : 'bg-white/[0.05] text-[#9CA3AF] border border-white/[0.08]'
                            }`}
                          >
                            {b.id === 'local' ? 'OFFLINE READY' : ready ? 'READY' : 'NOT SET'}
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    onClick={() => setActiveTab('customizer')}
                    className="w-full py-2 px-3 rounded-lg bg-[#161B29] hover:bg-[#1E2538] border border-white/[0.1] text-[#D1D5DB] hover:text-white text-xs font-medium transition-colors"
                  >
                    Return to Live 3D Avatar Preview
                  </button>
                </div>
              ) : (
                <PartiAvatarCanvas
                  engine={engine}
                  playing={playing}
                  mode="calibration"
                  primaryActor={{
                    id: inspectedIsMuse ? 'muse-preview' : 'user-preview',
                    label: inspectedIsMuse ? muse.name : userAvatar.displayName,
                    appearance: inspectedAppearance,
                    rig: inspectedRig,
                    customModelUrl: inspectedModelUrl,
                    mood: inspectedIsMuse && muse.safewordTripped ? 'paused' : 'absorbed',
                  }}
                  onEnergyFrame={handleEnergyFrame}
                />
              )}
            </div>

            {/* Live Stem Readout Bar (updated imperatively via refs for zero re-render overhead) */}
            <div className="px-3.5 py-2.5 border-t border-white/[0.08] bg-[#10141F] space-y-2 shrink-0">
              <div className="flex items-center justify-between text-[11px] text-[#9CA3AF]">
                <span>
                  {inspectedAppearance.customModelName
                    ? `Custom Mesh: ${inspectedAppearance.customModelName}`
                    : `${inspectedAppearance.formFactor === 'vehicle' ? 'Beat Vehicle' : 'Procedural Humanoid'} · Drag to orbit`}
                </span>
                <span className="font-mono text-[#D1D5DB]">
                  {currentTrack ? currentTrack.title.slice(0, 26) : 'Idle Studio Pulse'}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <div className="flex justify-between text-[10px] font-mono text-[#E08E45] mb-1">
                    <span>BASS</span>
                    <span ref={bassPctRef}>12%</span>
                  </div>
                  <div className="h-1.5 rounded bg-[#1A202E] overflow-hidden">
                    <div
                      ref={bassFillRef}
                      className="h-full bg-[#E08E45] transition-all duration-75"
                      style={{ width: '12%' }}
                    />
                  </div>
                </div>
                <div>
                  <div className="flex justify-between text-[10px] font-mono text-[#22D3EE] mb-1">
                    <span>MIDS</span>
                    <span ref={midPctRef}>12%</span>
                  </div>
                  <div className="h-1.5 rounded bg-[#1A202E] overflow-hidden">
                    <div
                      ref={midFillRef}
                      className="h-full bg-[#22D3EE] transition-all duration-75"
                      style={{ width: '12%' }}
                    />
                  </div>
                </div>
                <div>
                  <div className="flex justify-between text-[10px] font-mono text-[#A78BFA] mb-1">
                    <span>TREBLE</span>
                    <span ref={treblePctRef}>12%</span>
                  </div>
                  <div className="h-1.5 rounded bg-[#1A202E] overflow-hidden">
                    <div
                      ref={trebleFillRef}
                      className="h-full bg-[#A78BFA] transition-all duration-75"
                      style={{ width: '12%' }}
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Right Column: Tabs + Scrollable Controls */}
          <div className="lg:col-span-7 flex flex-col min-h-0 bg-[#0E1118]">
            {/* Tab Bar */}
            <div className="flex items-center gap-1 px-4 pt-3 border-b border-white/[0.08] shrink-0 overflow-x-auto">
              {(
                [
                  { id: 'customizer', label: 'Avatar & Vehicle Rig', icon: Sliders },
                  { id: 'muse', label: 'My Listener (1 Active)', icon: Bot },
                  { id: 'backend', label: 'Backend & Keys Setup', icon: KeyRound },
                ] as const
              ).map(({ id, label, icon: Icon }) => {
                const active = activeTab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      setActiveTab(id);
                      if (id === 'muse') setPreviewTarget('muse');
                    }}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap ${
                      active
                        ? 'border-[#E08E45] text-[#F3F4F6]'
                        : 'border-transparent text-[#9CA3AF] hover:text-[#D1D5DB]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>

            {/* Tab Content */}
            <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-5">
              {/* TAB 1: AVATAR / BEAT VEHICLE CUSTOMIZER & CALIBRATION */}
              {activeTab === 'customizer' && (
                <>
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/[0.06]">
                    <div>
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-[#9CA3AF]">
                        Editing: {inspectedIsMuse ? `${muse.name} (Listener)` : 'Your Stage Persona'}
                      </h3>
                      <p className="text-xs text-[#6B7280] mt-0.5">
                        Switch between Humanoid Avatar, Beat Vehicle, or import any `.vrm` / `.glb` model.
                      </p>
                    </div>
                    <div className="inline-flex rounded-lg bg-[#141824] p-0.5 border border-white/[0.08]">
                      {(
                        [
                          { id: 'humanoid', label: 'Humanoid', icon: User },
                          { id: 'vehicle', label: 'Beat Vehicle', icon: Car },
                        ] as Array<{ id: AvatarFormFactor; label: string; icon: React.ComponentType<{ className?: string }> }>
                      ).map(({ id, label, icon: Icon }) => (
                        <button
                          key={id}
                          type="button"
                          onClick={() => updateInspectedAppearance({ formFactor: id })}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                            inspectedAppearance.formFactor === id
                              ? 'bg-[#E08E45] text-[#0B0C0E]'
                              : 'text-[#9CA3AF] hover:text-white'
                          }`}
                        >
                          <Icon className="w-3.5 h-3.5" />
                          <span>{label}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Appearance Controls */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <label className="block text-xs font-medium text-[#D1D5DB]">Chassis / Suit Base Color</label>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {BODY_SWATCHES.map((hex) => (
                          <button
                            key={hex}
                            type="button"
                            onClick={() => updateInspectedAppearance({ primaryColor: hex })}
                            className={`w-6 h-6 rounded-md border-2 transition-transform ${
                              inspectedAppearance.primaryColor.toLowerCase() === hex.toLowerCase()
                                ? 'border-white scale-110'
                                : 'border-white/15 hover:scale-105'
                            }`}
                            style={{ backgroundColor: hex }}
                            title={hex}
                          />
                        ))}
                        <input
                          type="color"
                          value={inspectedAppearance.primaryColor}
                          onChange={(e) => updateInspectedAppearance({ primaryColor: e.target.value })}
                          className="w-6 h-6 rounded bg-transparent border border-white/20 cursor-pointer"
                          title="Pick custom base color"
                        />
                      </div>
                    </div>

                    <div className="space-y-2">
                      <label className="block text-xs font-medium text-[#D1D5DB]">Audio-Reactive Accent Glow</label>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {ACCENT_SWATCHES.map((hex) => (
                          <button
                            key={hex}
                            type="button"
                            onClick={() => updateInspectedAppearance({ accentColor: hex })}
                            className={`w-6 h-6 rounded-md border-2 transition-transform ${
                              inspectedAppearance.accentColor.toLowerCase() === hex.toLowerCase()
                                ? 'border-white scale-110'
                                : 'border-white/15 hover:scale-105'
                            }`}
                            style={{ backgroundColor: hex }}
                            title={hex}
                          />
                        ))}
                        <input
                          type="color"
                          value={inspectedAppearance.accentColor}
                          onChange={(e) => updateInspectedAppearance({ accentColor: e.target.value })}
                          className="w-6 h-6 rounded bg-transparent border border-white/20 cursor-pointer"
                          title="Pick custom accent glow"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="block text-xs font-medium text-[#D1D5DB]">Material Finish</label>
                      <div className="grid grid-cols-3 gap-1.5">
                        {(['matte', 'satin', 'metallic'] as AvatarFinish[]).map((fin) => (
                          <button
                            key={fin}
                            type="button"
                            onClick={() => updateInspectedAppearance({ finish: fin })}
                            className={`py-1.5 rounded-lg text-xs font-medium capitalize border transition-colors ${
                              inspectedAppearance.finish === fin
                                ? 'bg-[#E08E45]/15 border-[#E08E45] text-[#F3F4F6]'
                                : 'bg-[#141824] border-white/[0.08] text-[#9CA3AF] hover:text-white'
                            }`}
                          >
                            {fin}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="block text-xs font-medium text-[#D1D5DB]">Headgear / Accent Trim</label>
                      <div className="grid grid-cols-4 gap-1.5">
                        {(['visor', 'headphones', 'halo', 'fins'] as AvatarAccentStyle[]).map((style) => (
                          <button
                            key={style}
                            type="button"
                            onClick={() => updateInspectedAppearance({ accentStyle: style })}
                            className={`py-1.5 rounded-lg text-[11px] font-medium capitalize border transition-colors ${
                              inspectedAppearance.accentStyle === style
                                ? 'bg-[#22D3EE]/15 border-[#22D3EE] text-[#F3F4F6]'
                                : 'bg-[#141824] border-white/[0.08] text-[#9CA3AF] hover:text-white'
                            }`}
                          >
                            {style}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Bass vs Mids vs Treble Kinematic Calibration */}
                  <div className="rounded-xl border border-white/[0.08] bg-[#121622] p-4 space-y-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <h4 className="text-xs font-semibold text-[#F3F4F6]">
                          Stem Kinematics Calibration (Bass vs. Mids vs. Treble)
                        </h4>
                        <p className="text-[11px] text-[#9CA3AF]">
                          Dial how strongly each frequency band moves body parts or vehicle suspension.
                        </p>
                      </div>
                    </div>

                    <div className="space-y-3">
                      <div>
                        <div className="flex justify-between text-xs mb-1">
                          <span className="text-[#E08E45] font-medium">
                            Bass (20–200 Hz) · {inspectedAppearance.formFactor === 'vehicle' ? 'Hydraulics & Wheels' : 'Stance & Chest Core'}
                          </span>
                          <span className="font-mono text-[#D1D5DB]">{Math.round(inspectedRig.bassGain * 100)}%</span>
                        </div>
                        <input
                          type="range"
                          min={0.3}
                          max={2.0}
                          step={0.05}
                          value={inspectedRig.bassGain}
                          onChange={(e) => updateInspectedRig({ bassGain: Number(e.target.value) })}
                          className="w-full accent-[#E08E45]"
                        />
                      </div>

                      <div>
                        <div className="flex justify-between text-xs mb-1">
                          <span className="text-[#22D3EE] font-medium">
                            Mids (200 Hz–2.4 kHz) · {inspectedAppearance.formFactor === 'vehicle' ? 'Chassis Sway & Spoiler' : 'Head Groove & Torso'}
                          </span>
                          <span className="font-mono text-[#D1D5DB]">{Math.round(inspectedRig.midGain * 100)}%</span>
                        </div>
                        <input
                          type="range"
                          min={0.3}
                          max={2.0}
                          step={0.05}
                          value={inspectedRig.midGain}
                          onChange={(e) => updateInspectedRig({ midGain: Number(e.target.value) })}
                          className="w-full accent-[#22D3EE]"
                        />
                      </div>

                      <div>
                        <div className="flex justify-between text-xs mb-1">
                          <span className="text-[#A78BFA] font-medium">
                            Treble (2.4–16 kHz) · {inspectedAppearance.formFactor === 'vehicle' ? 'Thrusters & Wing Glow' : 'Arms, Visor & Halo'}
                          </span>
                          <span className="font-mono text-[#D1D5DB]">{Math.round(inspectedRig.trebleGain * 100)}%</span>
                        </div>
                        <input
                          type="range"
                          min={0.3}
                          max={2.0}
                          step={0.05}
                          value={inspectedRig.trebleGain}
                          onChange={(e) => updateInspectedRig({ trebleGain: Number(e.target.value) })}
                          className="w-full accent-[#A78BFA]"
                        />
                      </div>
                    </div>

                    {/* Live EQ Preset Linkage */}
                    <div className="pt-2 border-t border-white/[0.06]">
                      <div className="text-[11px] text-[#9CA3AF] mb-2">
                        Quick EQ Calibration Preset (updates live audio deck):
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {(Object.keys(EQ_PRESETS) as EqPresetName[]).map((presetKey) => (
                          <button
                            key={presetKey}
                            type="button"
                            onClick={() => handleApplyEqPreset(presetKey)}
                            className={`px-2.5 py-1 rounded-md text-[11px] font-medium border transition-colors ${
                              inspectedRig.linkedEqPreset === presetKey
                                ? 'bg-[#E08E45]/20 border-[#E08E45] text-[#F3F4F6]'
                                : 'bg-[#0E1118] border-white/[0.08] text-[#9CA3AF] hover:text-white'
                            }`}
                          >
                            {EQ_PRESETS[presetKey].label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Saved Uploaded Avatars & 3D Objects Manager */}
                  <div className="rounded-xl border border-white/[0.08] bg-[#121622] p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-semibold text-[#F3F4F6]">
                          Parti Avatars ({uploadedModels.length} / {PARTI_MAX_AVATARS} max)
                        </div>
                        <p className="text-[11px] text-[#9CA3AF]">
                          Parti supports up to {PARTI_MAX_AVATARS} saved avatars with format-calibrated rigged size checks (.vrm ≤35 MB · .glb ≤40 MB · .fbx ≤65 MB · .dae ≤60 MB · 2.5D ≤10 MB).
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={partiVaultFull}
                        onClick={() => fileInputRef.current?.click()}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border shrink-0 ${
                          partiVaultFull
                            ? 'bg-amber-500/10 border-amber-400/35 text-amber-200 cursor-not-allowed'
                            : 'bg-[#22D3EE]/15 border-[#22D3EE]/40 text-[#E0F2FE] hover:bg-[#22D3EE]/25'
                        }`}
                      >
                        <Upload className="w-3.5 h-3.5 text-[#22D3EE]" />
                        <span>{partiVaultFull ? 'Full (3/3)' : 'Upload'}</span>
                      </button>
                    </div>

                    {uploadedModels.length === 0 ? (
                      <div className="rounded-lg bg-[#0D1018] border border-white/[0.06] px-3 py-2.5 text-[11px] text-[#9CA3AF]">
                        No custom avatars uploaded yet (0/{PARTI_MAX_AVATARS}). Click Upload above to save a rigged .vrm, .glb, .fbx, .dae, .obj, or 2.5D character sheet.
                      </div>
                    ) : (
                      <div className="space-y-1.5 max-h-44 overflow-y-auto pr-0.5">
                        {uploadedModels.map((item) => {
                          const isUserActive = userAvatar.appearance.customModelId === item.id;
                          const isMuseActive = muse.appearance.customModelId === item.id;
                          const isGuestActive = guestModelId === item.id;
                          return (
                            <div
                              key={item.id}
                              className="flex items-center justify-between gap-2 rounded-lg bg-[#0D1018] border border-white/[0.07] px-3 py-2"
                            >
                              <div className="min-w-0">
                                <div className="text-xs font-mono text-[#F3F4F6] truncate">
                                  {item.name}
                                </div>
                                <div className="text-[10px] text-[#9CA3AF] flex items-center gap-2 mt-0.5 flex-wrap">
                                  <span>{formatFileSizeShort(item.size)}</span>
                                  {isUserActive && (
                                    <span className="text-[#E08E45] font-semibold">Active on You</span>
                                  )}
                                  {isMuseActive && (
                                    <span className="text-[#22D3EE] font-semibold">
                                      Active on {muse.name}
                                    </span>
                                  )}
                                  {isGuestActive && (
                                    <span className="text-[#A78BFA] font-semibold">
                                      Active on 3rd Guest
                                    </span>
                                  )}
                                </div>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0 flex-wrap justify-end">
                                <button
                                  type="button"
                                  onClick={() => {
                                    void onSelectUploadedModel?.(
                                      inspectedIsMuse ? 'muse' : 'user',
                                      item.id
                                    );
                                    onNotify(
                                      `Loaded "${item.name}" onto ${inspectedIsMuse ? muse.name : userAvatar.displayName}.`
                                    );
                                  }}
                                  className="px-2 py-1 rounded-md text-[11px] font-semibold bg-[#182032] border border-white/10 text-[#E5E7EB] hover:border-[#22D3EE]/60 hover:text-white"
                                >
                                  Use on {inspectedIsMuse ? muse.name : 'You'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    void onSelectUploadedModel?.('guest', item.id);
                                    onNotify(`Loaded "${item.name}" as 3rd Parti Guest avatar.`);
                                  }}
                                  className="px-2 py-1 rounded-md text-[11px] font-semibold bg-[#1A1630] border border-[#A78BFA]/35 text-[#DDD6FE] hover:border-[#A78BFA] hover:text-white"
                                >
                                  3rd Guest
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    void onDeleteUploadedModel?.(item.id);
                                    onNotify(`Deleted "${item.name}" from saved models.`);
                                  }}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold bg-red-500/15 border border-red-500/35 text-red-300 hover:bg-red-500/25"
                                  title={`Permanently delete "${item.name}"`}
                                >
                                  <Trash2 className="w-3 h-3" />
                                  <span>Delete</span>
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Customization Tips */}
                  <div className="rounded-xl border border-white/[0.08] bg-[#121622] overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setTipsExpanded((v) => !v)}
                      className="w-full flex items-center justify-between px-4 py-2.5 text-left hover:bg-white/[0.03] transition-colors"
                    >
                      <span className="inline-flex items-center gap-2 text-xs font-semibold text-[#F3F4F6]">
                        <Lightbulb className="w-3.5 h-3.5 text-[#E08E45]" />
                        <span>Customization &amp; 3D Import Tips</span>
                      </span>
                      {tipsExpanded ? (
                        <ChevronUp className="w-4 h-4 text-[#9CA3AF]" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-[#9CA3AF]" />
                      )}
                    </button>
                    {tipsExpanded && (
                      <div className="px-4 pb-3.5 pt-1 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {CUSTOMIZATION_TIPS.map((tip) => (
                          <div
                            key={tip.id}
                            className="rounded-lg bg-[#0D1018] border border-white/[0.06] p-2.5 space-y-1"
                          >
                            <div className="text-[10px] font-mono uppercase tracking-wider text-[#E08E45]">
                              {tip.category}
                            </div>
                            <div className="text-xs font-semibold text-[#F3F4F6]">{tip.title}</div>
                            <p className="text-[11px] text-[#9CA3AF] leading-relaxed">{tip.body}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}

              {/* TAB 2: SINGLE MBTI MUSE + RANDOM BIASES + AUTOFILL + SAFEWORD */}
              {activeTab === 'muse' && (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#22D3EE]/30 bg-[#22D3EE]/[0.06] px-3.5 py-2.5">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#F3F4F6]">
                        Single Active Listener · Multi-Agent Parti Coming Next
                      </div>
                      <p className="text-[11px] text-[#9CA3AF]">
                        Your Listener is instructed not to flatter or blindly obey you — it reacts through its MBTI persona and bias filters.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleRollBiases}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#22D3EE] text-[#081018] hover:bg-[#38BDF8] transition-colors shrink-0"
                    >
                      <Dices className="w-3.5 h-3.5" />
                      <span>Roll Biases &amp; Autofill</span>
                    </button>
                  </div>

                  {/* Google Drive Top-Level "MOOK" Folder Sync Card */}
                  <div className="rounded-xl border border-white/[0.1] bg-[#121622] p-3.5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2.5">
                      <div className="min-w-0">
                        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#F3F4F6]">
                          <FolderSync className="w-4 h-4 text-[#E08E45]" />
                          <span>Google Drive &ldquo;MOOK&rdquo; MBTI &amp; Bias Classifications</span>
                        </div>
                        <p className="text-[11px] text-[#9CA3AF] mt-0.5">
                          Reads your top-level Google Drive <code className="text-[#D1D5DB]">MOOK</code> folder (read-only) to load your custom MBTI &amp; bias definitions and cache them for offline phone use.
                        </p>
                      </div>

                      {!hasDriveToken ? (
                        <button
                          type="button"
                          disabled={mookSyncing}
                          onClick={() => void handleSyncMookFromDrive(true)}
                          className="inline-flex items-center gap-2.5 px-3.5 py-2 rounded-lg bg-white text-[#1F1F1F] hover:bg-[#F3F4F6] text-xs font-semibold border border-[#DADCE0] shadow-sm transition-colors disabled:opacity-50 shrink-0"
                        >
                          <svg width="16" height="16" viewBox="0 0 48 48" aria-hidden="true">
                            <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                            <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                            <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                            <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                          </svg>
                          <span>{mookSyncing ? 'Reading MOOK…' : 'Sign in with Google & Sync MOOK'}</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={mookSyncing}
                          onClick={() => void handleSyncMookFromDrive(false)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59] disabled:opacity-50 shrink-0"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${mookSyncing ? 'animate-spin' : ''}`} />
                          <span>{mookSyncing ? 'Syncing MOOK…' : 'Re-Sync MOOK Folder'}</span>
                        </button>
                      )}
                    </div>

                    {mookError && (
                      <div className="rounded-lg bg-amber-500/10 border border-amber-400/30 px-3 py-2 text-xs text-amber-200 flex items-center justify-between gap-2">
                        <span>{mookError}</span>
                        <button
                          type="button"
                          onClick={() => void handleSyncMookFromDrive(true)}
                          className="px-2 py-1 rounded bg-amber-400/20 text-amber-100 font-semibold whitespace-nowrap"
                        >
                          Reconnect
                        </button>
                      </div>
                    )}

                    {mookSnapshot && (
                      <div className="rounded-lg bg-[#0A0D15] border border-white/[0.07] p-2.5 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                          <span className="text-emerald-300 font-semibold">
                            Synced: Drive / {mookSnapshot.folderName}
                            {mookSnapshot.isTopLevel ? ' (Top-Level)' : ''}
                          </span>
                          <span className="font-mono text-[#9CA3AF]">
                            {Object.keys(mookSnapshot.mbtiOverrides).length} MBTI · {mookSnapshot.customBiases.length} MOOK biases · {mookSnapshot.files.length} files
                          </span>
                        </div>

                        {mookSnapshot.files.length === 0 ? (
                          <div className="text-[11px] text-[#9CA3AF]">
                            Your MOOK folder is currently empty. Add Google Docs, Sheets, JSON, Markdown, or TXT files with MBTI or bias notes and click Re-Sync.
                          </div>
                        ) : (
                          <div className="max-h-24 overflow-y-auto space-y-1">
                            {mookSnapshot.files.map((f) => (
                              <div
                                key={f.id}
                                className="flex items-center justify-between gap-2 text-[11px] px-2 py-1 rounded bg-[#121622]"
                              >
                                <span className="inline-flex items-center gap-1.5 text-[#D1D5DB] truncate">
                                  <FileText className="w-3 h-3 text-[#E08E45] shrink-0" />
                                  <span className="truncate">{f.name}</span>
                                </span>
                                <span className="text-[10px] font-mono text-[#9CA3AF] shrink-0">
                                  {f.extractedSummary}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* MBTI Selector Grid */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-semibold text-[#D1D5DB]">
                        1. Pick MBTI Type (auto-derives persona &amp; 3D look)
                      </label>
                      <span className="text-[11px] font-mono text-[#22D3EE]">
                        {muse.mbti} · {muse.archetype || MBTI_PROFILES[muse.mbti].archetype}
                      </span>
                    </div>
                    <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5">
                      {MBTI_LIST.map((code) => {
                        const active = muse.mbti === code;
                        const fromMook = Boolean(mookSnapshot?.mbtiOverrides?.[code]);
                        return (
                          <button
                            key={code}
                            type="button"
                            onClick={() => handleSelectMbti(code)}
                            className={`py-1.5 rounded-lg text-xs font-mono font-semibold border transition-colors ${
                              active
                                ? 'bg-[#22D3EE]/20 border-[#22D3EE] text-white'
                                : fromMook
                                  ? 'bg-[#E08E45]/10 border-[#E08E45]/45 text-[#F3F4F6] hover:border-[#E08E45]'
                                  : 'bg-[#141824] border-white/[0.08] text-[#9CA3AF] hover:text-white hover:border-white/20'
                            }`}
                            title={
                              fromMook
                                ? `${code} — Custom classification loaded from MOOK/${mookSnapshot?.mbtiOverrides?.[code]?.sourceFile}`
                                : `${code} — ${MBTI_PROFILES[code].archetype}`
                            }
                          >
                            {code}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Random Bias Filters (MOOK custom biases + built-in biases) */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-semibold text-[#D1D5DB]">
                        2. Active Musical Bias Filters (pick up to 4 — shifts persona &amp; 3D styling)
                      </label>
                      <span className="text-[11px] text-[#9CA3AF]">
                        {muse.biases.length} / 4 active
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {combinedBiasPool.map((bias) => {
                        const selected = muse.biases.includes(bias.id);
                        const isMookBias = bias.id.startsWith('mook-');
                        return (
                          <button
                            key={bias.id}
                            type="button"
                            onClick={() => handleToggleBias(bias.id)}
                            className={`px-2.5 py-1 rounded-md text-[11px] font-medium border transition-colors ${
                              selected
                                ? 'bg-[#E08E45]/20 border-[#E08E45] text-[#F3F4F6]'
                                : isMookBias
                                  ? 'bg-[#22D3EE]/10 border-[#22D3EE]/35 text-[#D1D5DB] hover:text-white'
                                  : 'bg-[#141824] border-white/[0.08] text-[#9CA3AF] hover:text-white'
                            }`}
                            title={bias.description}
                          >
                            {isMookBias ? `[MOOK] ${bias.label}` : bias.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Autofilled Identity + Safeword */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-white/[0.08] bg-[#121622] p-3.5">
                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-[#9CA3AF]">Listener Name</label>
                      <input
                        type="text"
                        value={muse.name}
                        maxLength={32}
                        onChange={(e) => onUpdateMuse({ ...muse, name: e.target.value })}
                        className="w-full px-2.5 py-1.5 rounded-lg bg-[#0B0E16] border border-white/[0.1] text-xs text-[#F3F4F6] focus:outline-none focus:border-[#22D3EE]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-[#9CA3AF] inline-flex items-center gap-1">
                        <ShieldAlert className="w-3 h-3 text-[#E08E45]" />
                        <span>Safeword (pauses persona instantly)</span>
                      </label>
                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          value={muse.safeword}
                          maxLength={28}
                          onChange={(e) => onUpdateMuse({ ...muse, safeword: e.target.value })}
                          placeholder="soundcheck"
                          className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-[#0B0E16] border border-white/[0.1] text-xs text-[#F3F4F6] font-mono focus:outline-none focus:border-[#E08E45]"
                        />
                        {muse.safewordTripped && (
                          <button
                            type="button"
                            onClick={() => onUpdateMuse({ ...muse, safewordTripped: false })}
                            className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-400/40"
                          >
                            Resume
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="sm:col-span-2 space-y-1">
                      <label className="text-[11px] font-medium text-[#9CA3AF]">
                        Autofilled Autonomous Stance (editable)
                      </label>
                      <textarea
                        rows={2}
                        value={muse.musicStance}
                        maxLength={420}
                        onChange={(e) => onUpdateMuse({ ...muse, musicStance: e.target.value })}
                        className="w-full px-2.5 py-1.5 rounded-lg bg-[#0B0E16] border border-white/[0.1] text-xs text-[#D1D5DB] focus:outline-none focus:border-[#22D3EE]"
                      />
                    </div>
                  </div>

                  {/* Test Live Reaction */}
                  <div className="rounded-xl border border-white/[0.08] bg-[#121622] p-3.5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-xs font-semibold text-[#F3F4F6]">
                        Audition {muse.name} on Now Playing (
                        {muse.backend === 'ollama' && muse.ollamaModel
                          ? `Ollama · ${muse.ollamaModel}`
                          : selectedBackendDesc.shortLabel}
                        )
                      </div>
                      <button
                        type="button"
                        disabled={testingMuse}
                        onClick={() => void handleTestReaction()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59] disabled:opacity-50"
                      >
                        <Wand2 className="w-3.5 h-3.5" />
                        <span>{testingMuse ? 'Listening...' : 'Get Live Reaction'}</span>
                      </button>
                    </div>

                    {testError && (
                      <div className="rounded-lg bg-amber-500/10 border border-amber-400/30 px-3 py-2 text-xs text-amber-200 flex items-center justify-between gap-2">
                        <span>{testError}</span>
                        <button
                          type="button"
                          onClick={() => setActiveTab('backend')}
                          className="px-2 py-1 rounded bg-amber-400/20 text-amber-100 font-semibold whitespace-nowrap"
                        >
                          Keys Walkthrough
                        </button>
                      </div>
                    )}

                    {lastReaction && (
                      <div className="rounded-lg bg-[#0B0E16] border border-white/[0.07] p-3 space-y-1.5">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-semibold text-[#22D3EE]">
                            {muse.name} · {lastReaction.mood.toUpperCase()}
                          </span>
                          <span className="font-mono text-[#9CA3AF]">
                            Vibe {lastReaction.vibeScore}/100 · {lastReaction.backendUsed}
                          </span>
                        </div>
                        <p className="text-xs text-[#F3F4F6] leading-relaxed">
                          &ldquo;{lastReaction.reaction}&rdquo;
                        </p>
                        {lastReaction.counterTrackIdea && (
                          <div className="text-[11px] text-[#E08E45]">
                            Counter-pick idea: {lastReaction.counterTrackIdea}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </>
              )}

              {/* TAB 3: BACKEND SELECTION & GUIDED KEYS SETUP WALKTHROUGH (NO KEY INPUTS) */}
              {activeTab === 'backend' && (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-[#9CA3AF]">
                        Choose AI Backend for {muse.name}
                      </h3>
                      <p className="text-[11px] text-[#6B7280] mt-0.5">
                        All API keys stay strictly on the server via environment variables — never pasted in the browser.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={statusLoading}
                      onClick={() => void refreshBackendStatus()}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-[#171B27] border border-white/[0.1] text-[#D1D5DB] hover:text-white"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${statusLoading ? 'animate-spin' : ''}`} />
                      <span>Verify Server Status</span>
                    </button>
                  </div>

                  {/* Phone & Mobile-Plan Reassessment Banner + Phone Low-Data Toggle */}
                  <div className="rounded-xl border border-[#22D3EE]/30 bg-[#111827] p-3.5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#F3F4F6]">
                        <Smartphone className="w-4 h-4 text-[#22D3EE]" />
                        <span>Using Your Listener on a Phone &amp; Mobile Plan</span>
                      </div>
                      <label className="inline-flex items-center gap-2 text-[11px] text-[#D1D5DB] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(muse.phoneLiteMode)}
                          onChange={(e) =>
                            onUpdateMuse({ ...muse, phoneLiteMode: e.target.checked })
                          }
                          className="accent-[#22D3EE]"
                        />
                        <span>Phone Low-Data Mode (manual React only)</span>
                      </label>
                    </div>
                    <p className="text-[11px] text-[#9CA3AF] leading-relaxed">
                      <strong>Offline Local Persona</strong> works on <strong>any phone plan ($0, offline)</strong> and still uses your cached Google Drive <code className="text-[#D1D5DB]">MOOK</code> MBTI &amp; bias definitions.{' '}
                      <strong>Gemini / OpenAI / Anthropic</strong> also run smoothly from a phone browser (~2 KB text per reaction via the server), though consumer phone apps like ChatGPT Plus or Claude Pro do <em>not</em> include API keys.{' '}
                      <strong>Local Ollama</strong> requires a home computer on LAN and won’t run over cellular data alone.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {MUSE_BACKENDS.map((b) => {
                      const selected = muse.backend === b.id;
                      const ready = isBackendReady(b.id);
                      return (
                        <button
                          key={b.id}
                          type="button"
                          onClick={() => {
                            onUpdateMuse({ ...muse, backend: b.id });
                            if (b.id === 'ollama') {
                              void runOllamaDetect();
                            }
                          }}
                          className={`text-left rounded-xl p-3 border transition-colors space-y-1.5 ${
                            selected
                              ? 'bg-[#E08E45]/12 border-[#E08E45]'
                              : 'bg-[#121622] border-white/[0.08] hover:border-white/20'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-[#F3F4F6]">{b.label}</span>
                            <span
                              className={`text-[10px] font-mono px-1.5 py-0.5 rounded shrink-0 ${
                                ready
                                  ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                                  : 'bg-white/[0.06] text-[#9CA3AF] border border-white/[0.08]'
                              }`}
                            >
                              {b.id === 'local'
                                ? 'READY OFFLINE'
                                : b.id === 'ollama'
                                  ? ready
                                    ? `CONNECTED (${ollamaProbe?.models.length ?? 0})`
                                    : 'DETECT'
                                  : ready
                                    ? 'CONFIGURED'
                                    : 'KEY NEEDED'}
                            </span>
                          </div>
                          <div
                            className={`inline-block text-[10px] font-mono px-1.5 py-0.5 rounded ${
                              b.phonePlanVerdict === 'works-offline'
                                ? 'bg-emerald-500/15 text-emerald-300'
                                : b.phonePlanVerdict === 'tiny-data-api'
                                  ? 'bg-[#22D3EE]/15 text-[#22D3EE]'
                                  : 'bg-amber-500/15 text-amber-300'
                            }`}
                          >
                            {b.phonePlanBadge}
                          </div>
                          <p className="text-[11px] text-[#9CA3AF] leading-relaxed">{b.phonePlanNote}</p>
                          {b.envVar && (
                            <div className="text-[10px] font-mono text-[#6B7280]">
                              Server env: <span className="text-[#22D3EE]">{b.envVar}</span>
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {/* Interactive Local Ollama Connection Detector & Model Picker */}
                  <div className="rounded-xl border border-[#22D3EE]/35 bg-[#111726] p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#F3F4F6]">
                          <Cpu className="w-4 h-4 text-[#22D3EE]" />
                          <span>Ollama Local Connection &amp; Model Picker</span>
                        </div>
                        <p className="text-[11px] text-[#9CA3AF] mt-0.5">
                          Automatically detects a running Ollama daemon on this computer or LAN and lists all pulled models for {muse.name}.
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={ollamaDetecting}
                          onClick={() => void runOllamaDetect()}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#22D3EE] text-[#081018] hover:bg-[#38BDF8] disabled:opacity-50"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${ollamaDetecting ? 'animate-spin' : ''}`} />
                          <span>{ollamaDetecting ? 'Detecting…' : 'Detect Ollama'}</span>
                        </button>
                        {ollamaProbe?.connected && muse.backend !== 'ollama' && (
                          <button
                            type="button"
                            onClick={() => {
                              onUpdateMuse({ ...muse, backend: 'ollama' });
                              onNotify(`Switched ${muse.name} to local Ollama.`);
                            }}
                            className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59]"
                          >
                            Use Ollama
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Endpoint URL + Live Status */}
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                      <div className="sm:col-span-7">
                        <label className="block text-[10px] font-mono uppercase tracking-wider text-[#9CA3AF] mb-1">
                          Ollama Endpoint URL
                        </label>
                        <input
                          type="url"
                          value={muse.ollamaBaseUrl ?? DEFAULT_OLLAMA_BASE_URL}
                          onChange={(e) =>
                            onUpdateMuse({ ...muse, ollamaBaseUrl: e.target.value })
                          }
                          placeholder={DEFAULT_OLLAMA_BASE_URL}
                          className="w-full px-2.5 py-1.5 rounded-lg bg-[#0A0E17] border border-white/[0.12] text-xs font-mono text-[#F3F4F6] focus:outline-none focus:border-[#22D3EE]"
                        />
                      </div>
                      <div className="sm:col-span-5">
                        <div className="text-[10px] font-mono uppercase tracking-wider text-[#9CA3AF] mb-1">
                          Connection Status
                        </div>
                        <div
                          className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium flex items-center justify-between gap-2 ${
                            ollamaProbe?.connected
                              ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-300'
                              : 'bg-[#0A0E17] border-white/[0.08] text-[#9CA3AF]'
                          }`}
                        >
                          <span className="truncate">
                            {ollamaDetecting
                              ? 'Probing Ollama…'
                              : ollamaProbe?.connected
                                ? `Connected (${ollamaProbe.transport})`
                                : 'Not detected'}
                          </span>
                          {ollamaProbe?.connected && (
                            <span className="font-mono text-[10px] shrink-0">
                              {ollamaProbe.models.length} models
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {ollamaProbe && !ollamaProbe.connected && ollamaProbe.error && (
                      <div className="rounded-lg bg-amber-500/10 border border-amber-400/25 px-3 py-2 text-[11px] text-amber-200">
                        {ollamaProbe.error}
                      </div>
                    )}

                    {/* Model Dropdown + Clickable Model Chips */}
                    <div className="space-y-2 pt-1 border-t border-white/[0.07]">
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-[11px] font-semibold text-[#D1D5DB]">
                          Active Ollama Model for {muse.name}
                        </label>
                        {muse.ollamaModel && (
                          <span className="text-[10px] font-mono text-[#22D3EE]">
                            {muse.ollamaModel}
                          </span>
                        )}
                      </div>

                      {ollamaProbe && ollamaProbe.models.length > 0 ? (
                        <>
                          <select
                            value={muse.ollamaModel || ollamaProbe.models[0].name}
                            onChange={(e) =>
                              onUpdateMuse({
                                ...muse,
                                backend: 'ollama',
                                ollamaModel: e.target.value,
                              })
                            }
                            aria-label="Choose detected Ollama model"
                            className="w-full px-2.5 py-2 rounded-lg bg-[#0A0E17] border border-[#22D3EE]/45 text-xs font-mono text-[#F3F4F6] focus:outline-none focus:border-[#22D3EE]"
                          >
                            {ollamaProbe.models.map((m) => (
                              <option key={m.name} value={m.name}>
                                {m.name}
                                {m.parameterSize ? ` · ${m.parameterSize}` : ''}
                                {m.size ? ` · ${formatOllamaModelSize(m.size)}` : ''}
                              </option>
                            ))}
                          </select>
                          <div className="flex flex-wrap gap-1.5">
                            {ollamaProbe.models.map((m) => {
                              const active = (muse.ollamaModel || ollamaProbe.models[0].name) === m.name;
                              return (
                                <button
                                  key={m.name}
                                  type="button"
                                  onClick={() => {
                                    onUpdateMuse({
                                      ...muse,
                                      backend: 'ollama',
                                      ollamaModel: m.name,
                                    });
                                    onNotify(`Selected Ollama model "${m.name}" for ${muse.name}.`);
                                  }}
                                  className={`px-2.5 py-1 rounded-md text-[11px] font-mono border transition-colors ${
                                    active
                                      ? 'bg-[#22D3EE]/20 border-[#22D3EE] text-white'
                                      : 'bg-[#0A0E17] border-white/[0.08] text-[#9CA3AF] hover:text-white hover:border-white/25'
                                  }`}
                                >
                                  {m.name}
                                  {m.parameterSize ? ` · ${m.parameterSize}` : ''}
                                </button>
                              );
                            })}
                          </div>
                        </>
                      ) : (
                        <input
                          type="text"
                          value={muse.ollamaModel ?? ''}
                          onChange={(e) =>
                            onUpdateMuse({ ...muse, ollamaModel: e.target.value })
                          }
                          placeholder="Enter Ollama model tag (e.g. llama3.2, mistral, qwen2.5:7b) or click Detect Ollama"
                          className="w-full px-2.5 py-1.5 rounded-lg bg-[#0A0E17] border border-white/[0.12] text-xs font-mono text-[#F3F4F6] placeholder-[#6B7280] focus:outline-none focus:border-[#22D3EE]"
                        />
                      )}
                    </div>
                  </div>

                  {/* Guided Keys Setup Walkthrough for Active Backend */}
                  <div className="rounded-xl border border-white/[0.08] bg-[#121622] p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#F3F4F6]">
                        <Sparkles className="w-4 h-4 text-[#E08E45]" />
                        <span>Setup Walkthrough: {selectedBackendDesc.label}</span>
                      </div>
                      {isBackendReady(selectedBackendDesc.id) && (
                        <span className="inline-flex items-center gap-1 text-[11px] text-emerald-300 font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Active &amp; Ready</span>
                        </span>
                      )}
                    </div>

                    <ol className="space-y-2">
                      {selectedBackendDesc.setupSteps.map((step, i) => (
                        <li key={i} className="flex items-start gap-2.5 text-xs text-[#D1D5DB]">
                          <span className="w-5 h-5 rounded-md bg-[#1B2232] border border-white/[0.1] text-[#E08E45] font-mono text-[11px] flex items-center justify-center shrink-0 mt-0.5">
                            {i + 1}
                          </span>
                          <span className="leading-relaxed">{step}</span>
                        </li>
                      ))}
                    </ol>

                    {selectedBackendDesc.envVar && (
                      <div className="rounded-lg bg-[#0A0D14] border border-white/[0.07] px-3 py-2 font-mono text-[11px] text-[#9CA3AF]">
                        # .env.example placeholder (keep real keys only in Secrets or local .env)
                        <br />
                        <span className="text-[#22D3EE]">{selectedBackendDesc.envVar}=</span>
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
