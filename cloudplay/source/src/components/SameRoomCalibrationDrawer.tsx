import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  Bot,
  CheckCircle2,
  Cpu,
  Download,
  FileUp,
  Globe,
  KeyRound,
  Lock,
  Music2,
  RefreshCw,
  ShieldAlert,
  Shirt,
  Shuffle,
  Sliders,
  Trash2,
  Upload,
  User,
  Waves,
  X,
} from 'lucide-react';
import type { IAudioEngine } from '../audio/types';
import {
  AVATAR_ACCEPT_STRING,
  AVATAR_UPLOAD_FORMATS,
  DEFAULT_OLLAMA_BASE_URL,
  MBTI_LIST,
  MBTI_PROFILES,
  MUSE_BACKENDS,
  PARTI_MAX_AVATARS,
  autofillMuseFromMbtiAndBiases,
  checkPartiAvatarLimit,
  describeAvatarFormat,
  detectOllamaConnection,
  formatOllamaModelSize,
  getFormatBudgetBadge,
  validateAvatarModelFile,
  type MbtiType,
  type MuseBackendId,
  type OllamaConnectionResult,
  type SingleMuseConfig,
  type UserAvatarConfig,
} from '../muse/museEngine';
import type { MookSyncSnapshot } from '../muse/mookDriveSync';
import {
  formatFileSizeShort,
  type AvatarModelSlot,
  type UploadedAvatarModelMeta,
} from '../storage/avatarModelVault';
import {
  BUILTIN_DANCE_CAPTURES,
  type DanceCaptureRecord,
} from '../muse/danceCaptureDatabase';
import {
  exportDanceCapturesPack,
  extractDanceCaptureFromFile,
  importDanceCapturesPack,
} from '../storage/danceCaptureVault';
import {
  DEFAULT_NEDO_SIDECAR_URL,
  FABRIC_PRESETS,
  FABRIC_PRESET_LIST,
  probeLocalNedoSidecar,
  type FabricMaterialId,
  type NedoSidecarStatus,
} from '../muse/clothMeshSolver';
import type { PartiMotionLiveStatus, PartiMotionMode } from './PartiAvatarCanvas';

export type RoomDrawerSection = 'avatar' | 'dances' | 'calibrate' | 'muse';

interface SameRoomCalibrationDrawerProps {
  engine: IAudioEngine;
  userAvatar: UserAvatarConfig;
  ownerHandle?: string;
  onUpdateUserAvatar: (next: UserAvatarConfig) => void;
  onImportUserModel: (file: File | null) => void;
  muse: SingleMuseConfig;
  onUpdateMuse: (next: SingleMuseConfig) => void;
  onImportMuseModel: (file: File | null) => void;
  guestModelName?: string | null;
  guestModelId?: string | null;
  onImportGuestModel?: (file: File | null) => void;
  uploadedModels?: UploadedAvatarModelMeta[];
  onSelectUploadedModel?: (slot: AvatarModelSlot, modelId: string) => void | Promise<void>;
  onDeleteUploadedModel?: (modelId: string) => void | Promise<void>;
  danceCaptures?: DanceCaptureRecord[];
  motionMode?: PartiMotionMode;
  onChangeMotionMode?: (mode: PartiMotionMode) => void;
  pinnedCaptureId?: string | null;
  onPinCapture?: (id: string | null) => void;
  onRemixSongRoutine?: () => void;
  motionStatus?: PartiMotionLiveStatus | null;
  onDeleteDanceCapture?: (id: string) => void | Promise<void>;
  onLoadNetworkAvatarUrl?: (slot: 'user' | 'muse', url: string) => void;
  clothPhysicsEnabled?: boolean;
  onToggleClothPhysics?: (enabled: boolean) => void;
  clothFabricOverrides?: Record<string, FabricMaterialId>;
  onOverrideClothFabric?: (meshUuid: string, fabric: FabricMaterialId) => void;
  mookSnapshot: MookSyncSnapshot | null;
  onMookSnapshotChange: (snapshot: MookSyncSnapshot | null) => void;
  onOpenFullBackendGuide: () => void;
  onNotify: (msg: string, tone?: 'info' | 'warn') => void;
  onClose: () => void;
  initialSection?: RoomDrawerSection;
  initialTarget?: AvatarModelSlot;
  avatarStageVisible?: boolean;
  onToggleAvatarStage?: (visible: boolean) => void;
}

const MOCK_SKIN_SWATCHES = ['#F1C7A8', '#D99E73', '#B67B52', '#8B5A3C', '#5C3824', '#3D2316'];
const MOCK_JACKET_SWATCHES = ['#C47F1E', '#1F2937', '#2A3348', '#6B2130', '#1E3A34', '#3D2B4C'];
const MOCK_ACCENT_SWATCHES = ['#E08E45', '#22D3EE', '#A78BFA', '#34D399', '#F472B6', '#FACC15'];

export const SameRoomCalibrationDrawer: React.FC<SameRoomCalibrationDrawerProps> = ({
  userAvatar,
  ownerHandle = '@Host',
  onUpdateUserAvatar,
  onImportUserModel,
  muse,
  onUpdateMuse,
  onImportMuseModel,
  guestModelName = null,
  guestModelId = null,
  onImportGuestModel,
  uploadedModels = [],
  onSelectUploadedModel,
  onDeleteUploadedModel,
  danceCaptures = BUILTIN_DANCE_CAPTURES,
  motionMode = 'auto',
  onChangeMotionMode,
  pinnedCaptureId = null,
  onPinCapture,
  onRemixSongRoutine,
  motionStatus = null,
  onDeleteDanceCapture,
  onLoadNetworkAvatarUrl,
  clothPhysicsEnabled = true,
  onToggleClothPhysics,
  clothFabricOverrides = {},
  onOverrideClothFabric,
  mookSnapshot,
  onOpenFullBackendGuide,
  onNotify,
  onClose,
  initialSection = 'avatar',
  initialTarget = 'user',
  avatarStageVisible = false,
  onToggleAvatarStage,
}) => {
  const [section, setSection] = useState<'avatar' | 'dances' | 'muse'>(
    initialSection === 'muse' ? 'muse' : initialSection === 'dances' ? 'dances' : 'avatar'
  );
  const [editTarget, setEditTarget] = useState<AvatarModelSlot>(initialTarget);
  const [dropActive, setDropActive] = useState(false);
  const [ollamaProbe, setOllamaProbe] = useState<OllamaConnectionResult | null>(null);
  const [ollamaDetecting, setOllamaDetecting] = useState(false);
  const [captureFilter, setCaptureFilter] = useState<'all' | 'dance' | 'idle' | 'extracted'>('all');
  const [networkAvatarUrl, setNetworkAvatarUrl] = useState('');
  const [extractingCaptures, setExtractingCaptures] = useState(false);
  const [nedoUrl, setNedoUrl] = useState(DEFAULT_NEDO_SIDECAR_URL);
  const [nedoStatus, setNedoStatus] = useState<NedoSidecarStatus | null>(null);
  const [nedoDetecting, setNedoDetecting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const captureImportInputRef = useRef<HTMLInputElement | null>(null);
  const jsonPackInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setSection(
      initialSection === 'muse' ? 'muse' : initialSection === 'dances' ? 'dances' : 'avatar'
    );
  }, [initialSection]);

  useEffect(() => {
    setEditTarget(initialTarget);
  }, [initialTarget]);

  const runOllamaDetect = async (urlOverride?: string) => {
    setOllamaDetecting(true);
    try {
      const result = await detectOllamaConnection(urlOverride ?? muse.ollamaBaseUrl);
      setOllamaProbe(result);
      if (result.connected && result.models.length > 0 && !muse.ollamaModel) {
        onUpdateMuse({
          ...muse,
          ollamaBaseUrl: result.baseUrl,
          ollamaModel: result.models[0].name,
        });
      }
    } finally {
      setOllamaDetecting(false);
    }
  };

  useEffect(() => {
    if (section === 'muse') {
      void runOllamaDetect();
    }
  }, [section]);

  const activeAppearance =
    editTarget === 'muse'
      ? muse.appearance
      : editTarget === 'guest'
        ? {
            ...userAvatar.appearance,
            customModelName: guestModelName,
            customModelId: guestModelId,
          }
        : userAvatar.appearance;
  const activeFormatInfo = describeAvatarFormat(activeAppearance);
  const partiVaultFull = uploadedModels.length >= PARTI_MAX_AVATARS;
  const targetDisplayLabel =
    editTarget === 'user'
      ? userAvatar.displayName
      : editTarget === 'muse'
        ? muse.name
        : '3rd Parti Guest';

  const handleSelectedFile = (file: File | null) => {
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
    if (editTarget === 'user') {
      onImportUserModel(file);
    } else if (editTarget === 'muse') {
      onImportMuseModel(file);
    } else {
      onImportGuestModel?.(file);
    }
    onToggleAvatarStage?.(true);
    if (validation.warning) {
      onNotify(validation.warning, 'warn');
    } else {
      onNotify(`Loaded "${file.name}" (${validation.sizeLabel}) onto ${targetDisplayLabel}`);
    }
  };

  const mookContext = mookSnapshot
    ? { mbtiOverrides: mookSnapshot.mbtiOverrides, extraBiases: mookSnapshot.customBiases }
    : undefined;

  return (
    <aside
      aria-label="Room & Character Customization"
      className="w-full sm:w-[355px] max-w-full h-full bg-[#0E121C] border-l border-white/[0.1] flex flex-col overflow-hidden shrink-0 z-20"
    >
      {/* Drawer Header */}
      <div className="px-3.5 py-2.5 bg-[#131826] border-b border-white/[0.08] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Sliders className="w-4 h-4 text-[#E08E45] shrink-0" />
          <span className="text-xs font-display font-bold text-[#F3F4F6] truncate">
            Room &amp; Character Customizer
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded-md text-[#9CA3AF] hover:text-white hover:bg-white/[0.08]"
          aria-label="Close Customizer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Section Tabs */}
      <div className="px-3 pt-2.5 pb-2 bg-[#111521] border-b border-white/[0.07] space-y-2 shrink-0">
        <div className="grid grid-cols-3 gap-1 bg-[#090C12] p-1 rounded-lg border border-white/[0.06]">
          {(
            [
              ['avatar', 'Avatar', User],
              ['dances', 'Dances & Cloth', Music2],
              ['muse', 'Listener', Bot],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSection(id)}
              className={`inline-flex items-center justify-center gap-1 py-1.5 px-1.5 rounded-md text-[10.5px] font-semibold transition-colors whitespace-nowrap ${
                section === id
                  ? 'bg-[#E08E45] text-[#0B0C0E]'
                  : 'text-[#9CA3AF] hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{label}</span>
            </button>
          ))}
        </div>

        {/* Target Slot + Stage Mode Switcher */}
        {section === 'avatar' && (
          <div className="flex items-center justify-between gap-2 text-[11px] flex-wrap">
            <div className="inline-flex rounded-md bg-[#090C12] p-0.5 border border-white/[0.08]">
              <button
                type="button"
                onClick={() => setEditTarget('user')}
                className={`px-2 py-0.5 rounded font-semibold ${
                  editTarget === 'user' ? 'bg-[#22D3EE] text-[#081018]' : 'text-[#9CA3AF] hover:text-white'
                }`}
              >
                {userAvatar.displayName}
              </button>
              <button
                type="button"
                onClick={() => setEditTarget('muse')}
                className={`px-2 py-0.5 rounded font-semibold ${
                  editTarget === 'muse' ? 'bg-[#A78BFA] text-[#081018]' : 'text-[#9CA3AF] hover:text-white'
                }`}
              >
                {muse.name}
              </button>
              {onImportGuestModel && (
                <button
                  type="button"
                  onClick={() => setEditTarget('guest')}
                  className={`px-2 py-0.5 rounded font-semibold ${
                    editTarget === 'guest' ? 'bg-[#E08E45] text-[#081018]' : 'text-[#9CA3AF] hover:text-white'
                  }`}
                  title="3rd Parti Guest avatar slot (3-avatar Parti maximum)"
                >
                  3rd Guest
                </button>
              )}
            </div>
            {onToggleAvatarStage && (
              <button
                type="button"
                onClick={() => onToggleAvatarStage(!avatarStageVisible)}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold border transition-colors ${
                  avatarStageVisible
                    ? 'bg-[#22D3EE]/15 border-[#22D3EE]/50 text-[#22D3EE]'
                    : 'bg-[#151926] border-white/10 text-[#D1D5DB] hover:text-white'
                }`}
                title="Switch room between Visualizer-only and Uploaded Character preview"
              >
                <Waves className="w-3 h-3" />
                <span>{avatarStageVisible ? 'Stage: Character' : 'Stage: Visualizer'}</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Scrollable Controls */}
      <div className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-4 text-xs">
        {section === 'avatar' && (
          <>
            {/* LIVE WORKING SECTION: Upload & Test Character Formats */}
            <div
              onDragOver={(e) => {
                if (!e.dataTransfer?.types?.includes('Files')) return;
                e.preventDefault();
                e.stopPropagation();
                setDropActive(true);
              }}
              onDragLeave={() => setDropActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setDropActive(false);
                handleSelectedFile(e.dataTransfer?.files?.[0] ?? null);
              }}
              className={`rounded-xl border p-3 space-y-2.5 transition-colors ${
                dropActive
                  ? 'bg-[#22D3EE]/15 border-[#22D3EE]'
                  : 'bg-[#121826] border-[#22D3EE]/35'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold text-[#F3F4F6]">
                    Upload Character to Test in Room
                  </div>
                  <div className="text-[10px] text-[#9CA3AF] mt-0.5 truncate">
                    {activeAppearance.customModelName ? (
                      <>
                        Loaded:{' '}
                        <span className="text-[#22D3EE] font-mono font-medium">
                          {activeAppearance.customModelName}
                        </span>{' '}
                        ({activeFormatInfo.formatLabel})
                      </>
                    ) : (
                      <span>Room defaults to Visualizer · Upload any format below to test</span>
                    )}
                  </div>
                </div>
                {activeAppearance.customModelName && (
                  <button
                    type="button"
                    onClick={() => {
                      if (editTarget === 'user') onImportUserModel(null);
                      else if (editTarget === 'muse') onImportMuseModel(null);
                      else onImportGuestModel?.(null);
                      onNotify(`Cleared "${activeAppearance.customModelName}" from stage`);
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-red-500/15 border border-red-500/35 text-[10px] font-semibold text-red-300 hover:bg-red-500/25 transition-colors shrink-0"
                    title="Clear uploaded avatar/object from stage"
                    aria-label="Clear uploaded character"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Clear</span>
                  </button>
                )}
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept={AVATAR_ACCEPT_STRING}
                className="hidden"
                onChange={(e) => {
                  handleSelectedFile(e.target.files?.[0] ?? null);
                  e.target.value = '';
                }}
              />

              {/* Drag-and-Drop / Click Upload Trigger */}
              <button
                type="button"
                disabled={partiVaultFull}
                onClick={() => fileInputRef.current?.click()}
                className={`w-full py-3 px-3 rounded-lg border border-dashed text-center transition-colors space-y-1 ${
                  partiVaultFull
                    ? 'border-amber-400/40 bg-amber-500/10 text-amber-200 cursor-not-allowed'
                    : 'border-[#22D3EE]/55 bg-[#0A0F1A] hover:bg-[#22D3EE]/12'
                }`}
              >
                <div className="inline-flex items-center justify-center gap-1.5 text-[11px] font-semibold text-[#E0F2FE]">
                  <Upload className="w-3.5 h-3.5 text-[#22D3EE] shrink-0" />
                  <span className="truncate">
                    {partiVaultFull
                      ? `Parti 3-Avatar Limit Reached (${uploadedModels.length}/${PARTI_MAX_AVATARS}) — Delete one below`
                      : activeAppearance.customModelName
                        ? `Upload Avatar to ${targetDisplayLabel} (${uploadedModels.length}/${PARTI_MAX_AVATARS})`
                        : `Click or Drop Rigged Avatar (${uploadedModels.length}/${PARTI_MAX_AVATARS})`}
                  </span>
                </div>
                <div className="text-[10px] text-[#9CA3AF]">
                  Max {PARTI_MAX_AVATARS} Parti avatars · Format-calibrated rigged size check active
                </div>
              </button>

              {/* Saved Uploaded Avatars & 3D Objects Library (with Delete) */}
              {uploadedModels.length > 0 && (
                <div className="border-t border-white/[0.08] pt-2.5 space-y-1.5">
                  <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
                    <span>
                      Parti Avatars ({uploadedModels.length} / {PARTI_MAX_AVATARS} max)
                    </span>
                    <span className="font-mono text-[#6B7280]">Persisted</span>
                  </div>
                  <div className="max-h-36 overflow-y-auto space-y-1 pr-0.5">
                    {uploadedModels.map((item) => {
                      const isActiveOnTarget = activeAppearance.customModelId === item.id;
                      return (
                        <div
                          key={item.id}
                          className={`flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg border text-[11px] ${
                            isActiveOnTarget
                              ? 'bg-[#22D3EE]/12 border-[#22D3EE]/45 text-white'
                              : 'bg-[#0A0E17] border-white/[0.06] text-[#D1D5DB]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              void onSelectUploadedModel?.(editTarget, item.id);
                              onToggleAvatarStage?.(true);
                              onNotify(`Loaded "${item.name}" onto ${targetDisplayLabel}`);
                            }}
                            className="flex-1 min-w-0 text-left hover:text-[#22D3EE] transition-colors"
                            title={`Apply ${item.name} to ${targetDisplayLabel}`}
                          >
                            <div className="font-mono text-[10px] truncate">{item.name}</div>
                            <div className="text-[9px] text-[#6B7280]">
                              {formatFileSizeShort(item.size)}
                              {isActiveOnTarget ? ' · Active' : ` · Click to use on ${targetDisplayLabel}`}
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              void onDeleteUploadedModel?.(item.id);
                              onNotify(`Deleted "${item.name}" from saved models`);
                            }}
                            className="p-1.5 rounded-md bg-red-500/10 border border-red-500/30 text-red-400 hover:bg-red-500/25 hover:text-red-200 transition-colors shrink-0"
                            title={`Permanently delete "${item.name}"`}
                            aria-label={`Delete ${item.name}`}
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Plainly Listed Supported Formats & Rigged Character Size Limits */}
              <div className="border-t border-white/[0.08] pt-2 space-y-1.5">
                <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
                  <span>Format Size Limits (Rigged)</span>
                  <span className="font-mono text-[#E08E45]">{PARTI_MAX_AVATARS} Max</span>
                </div>
                <div className="grid grid-cols-1 gap-1">
                  {AVATAR_UPLOAD_FORMATS.map((fmt) => {
                    const budget = getFormatBudgetBadge(fmt.ext);
                    return (
                      <div
                        key={fmt.ext}
                        className="flex items-center justify-between gap-2 px-2 py-1 rounded bg-[#0A0E17] border border-white/[0.05] text-[10px] leading-snug"
                      >
                        <span className="font-mono text-[#22D3EE] font-semibold shrink-0">
                          {fmt.ext}
                        </span>
                        <span
                          className="font-mono text-[#D1D5DB] text-right truncate"
                          title={`${fmt.title}: ${fmt.summary}`}
                        >
                          {budget || fmt.title}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Owner Identity & Short Room Bio (live) */}
            {editTarget === 'user' && (
              <div className="space-y-2 pt-1 border-t border-white/[0.07]">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-[#D1D5DB]">Room Name &amp; Bio</span>
                  <span className="font-mono text-[10px] text-[#9CA3AF]">{ownerHandle}</span>
                </div>
                <input
                  type="text"
                  value={userAvatar.displayName}
                  maxLength={32}
                  onChange={(e) =>
                    onUpdateUserAvatar({
                      ...userAvatar,
                      displayName: e.target.value,
                    })
                  }
                  placeholder="Display name"
                  className="w-full px-2.5 py-1.5 rounded-lg bg-[#090C12] border border-white/[0.1] text-xs text-[#F3F4F6] placeholder-[#6B7280] focus:outline-none focus:border-[#22D3EE]"
                />
                <input
                  type="text"
                  value={userAvatar.bio ?? ''}
                  maxLength={140}
                  onChange={(e) =>
                    onUpdateUserAvatar({
                      ...userAvatar,
                      bio: e.target.value,
                    })
                  }
                  placeholder="Short room bio"
                  className="w-full px-2.5 py-1.5 rounded-lg bg-[#090C12] border border-white/[0.1] text-xs text-[#F3F4F6] placeholder-[#6B7280] focus:outline-none focus:border-[#22D3EE]"
                />
              </div>
            )}

            {/* GREYED-OUT MOCK INTERFACE: Modular Character Builder Preview */}
            <div className="rounded-xl border border-white/[0.08] bg-[#0B0E16] p-3 space-y-3">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/[0.07]">
                <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#9CA3AF]">
                  <Lock className="w-3.5 h-3.5 text-[#6B7280]" />
                  <span>Modular Character Builder</span>
                </div>
                <span className="px-1.5 py-0.5 rounded bg-white/[0.06] border border-white/[0.08] text-[9px] font-mono uppercase tracking-wider text-[#9CA3AF]">
                  Mock · Coming Soon
                </span>
              </div>

              <div
                aria-disabled="true"
                className="space-y-3 opacity-45 grayscale-[35%] pointer-events-none select-none"
              >
                {/* Mock Body & Proportions */}
                <div className="space-y-1.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
                    Body &amp; Silhouette
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {['Athletic', 'Slim', 'Broad'].map((preset, idx) => (
                      <div
                        key={preset}
                        className={`py-1 px-2 rounded text-center text-[10px] border ${
                          idx === 0
                            ? 'bg-white/10 border-white/25 text-white'
                            : 'bg-[#121622] border-white/[0.07] text-[#9CA3AF]'
                        }`}
                      >
                        {preset}
                      </div>
                    ))}
                  </div>
                  <div className="space-y-1.5 pt-1">
                    {[
                      ['Height', 58],
                      ['Shoulder Width', 52],
                      ['Head Scale', 48],
                    ].map(([label, pct]) => (
                      <div key={String(label)} className="space-y-0.5">
                        <div className="flex justify-between text-[10px] text-[#9CA3AF]">
                          <span>{label}</span>
                          <span className="font-mono">{pct}%</span>
                        </div>
                        <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                          <div className="h-full bg-white/35 rounded-full" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Mock Skin & Face */}
                <div className="space-y-1.5 pt-2 border-t border-white/[0.06]">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
                    Skin Tone &amp; Expression Rig
                  </div>
                  <div className="flex items-center gap-1.5">
                    {MOCK_SKIN_SWATCHES.map((hex, idx) => (
                      <span
                        key={hex}
                        className={`w-5 h-5 rounded-full border ${
                          idx === 2 ? 'border-white' : 'border-white/15'
                        }`}
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 text-[10px] text-[#9CA3AF]">
                    <div className="px-2 py-1 rounded bg-[#121622] border border-white/[0.07]">
                      Eye Look Tracking: On
                    </div>
                    <div className="px-2 py-1 rounded bg-[#121622] border border-white/[0.07]">
                      Audio Lip-Sync: On
                    </div>
                  </div>
                </div>

                {/* Mock Hair & Headgear */}
                <div className="space-y-1.5 pt-2 border-t border-white/[0.06]">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
                    Hair &amp; Headgear
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {['Locs', 'Fade', 'Curls', 'Bob', 'Headphones', 'Shades'].map((item, idx) => (
                      <div
                        key={item}
                        className={`py-1 px-1.5 rounded text-center text-[10px] border truncate ${
                          idx === 4
                            ? 'bg-white/10 border-white/25 text-white'
                            : 'bg-[#121622] border-white/[0.07] text-[#9CA3AF]'
                        }`}
                      >
                        {item}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Mock Outerwear & Shader */}
                <div className="space-y-1.5 pt-2 border-t border-white/[0.06]">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
                    Streetwear &amp; MToon Cel Shader
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="flex items-center gap-1">
                      {MOCK_JACKET_SWATCHES.map((hex) => (
                        <span
                          key={hex}
                          className="w-4 h-4 rounded border border-white/15"
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </div>
                    <div className="flex items-center gap-1">
                      {MOCK_ACCENT_SWATCHES.map((hex) => (
                        <span
                          key={hex}
                          className="w-4 h-4 rounded border border-white/15"
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-1 pt-0.5">
                    {['MToon Cel', 'Studio Matte', 'Noir Rim'].map((sh, idx) => (
                      <div
                        key={sh}
                        className={`py-1 px-1.5 rounded text-center text-[10px] border ${
                          idx === 0
                            ? 'bg-white/10 border-white/25 text-white'
                            : 'bg-[#121622] border-white/[0.07] text-[#9CA3AF]'
                        }`}
                      >
                        {sh}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </>
        )}

        {section === 'dances' && (() => {
          const filteredCaptures = danceCaptures.filter((c) => {
            if (captureFilter === 'dance') return c.kind === 'dance';
            if (captureFilter === 'idle') return c.kind === 'idle';
            if (captureFilter === 'extracted') return c.source !== 'built-in';
            return true;
          });
          const extractedCount = danceCaptures.filter((c) => c.source !== 'built-in').length;
          const danceCount = danceCaptures.filter((c) => c.kind === 'dance').length;
          const idleCount = danceCaptures.filter((c) => c.kind === 'idle').length;

          const handleBatchExtractFiles = async (files: FileList | null) => {
            if (!files || files.length === 0) return;
            setExtractingCaptures(true);
            let added = 0;
            let staticSkipped = 0;
            try {
              for (const f of Array.from(files)) {
                const res = await extractDanceCaptureFromFile(f);
                if (res.record) {
                  added++;
                } else if (res.report && !res.report.hasMotion) {
                  staticSkipped++;
                }
              }
              if (added > 0) {
                onNotify(
                  `Extracted ${added} motion ${added === 1 ? 'capture' : 'captures'} into Dance Database${
                    staticSkipped ? ` (${staticSkipped} static rig skipped)` : ''
                  }`
                );
              } else {
                onNotify(
                  'No animated bone pattern detected in selected file(s). Ensure FBX/GLB includes animation tracks.',
                  'warn'
                );
              }
            } finally {
              setExtractingCaptures(false);
            }
          };

          const handleExportPack = () => {
            const json = exportDanceCapturesPack(danceCaptures);
            const blob = new Blob([json], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `fazer-dance-captures-${danceCaptures.length}.json`;
            a.click();
            window.setTimeout(() => URL.revokeObjectURL(url), 1000);
            onNotify(`Exported ${danceCaptures.length} dance & idle captures`);
          };

          const handleImportPack = async (file: File | null) => {
            if (!file) return;
            const text = await file.text();
            const res = await importDanceCapturesPack(text);
            if (res.imported > 0) {
              onNotify(`Imported ${res.imported} captures into Dance Database`);
            } else {
              onNotify(res.error || 'Could not import capture pack', 'warn');
            }
          };

          const handleLoadNetworkDrop = (e: React.FormEvent) => {
            e.preventDefault();
            const trimmed = networkAvatarUrl.trim();
            if (!trimmed || !/^https?:\/\//i.test(trimmed)) {
              onNotify('Enter a direct https:// link to a .fbx, .glb, .gltf, or .vrm avatar', 'warn');
              return;
            }
            onLoadNetworkAvatarUrl?.(editTarget === 'muse' ? 'muse' : 'user', trimmed);
            onToggleAvatarStage?.(true);
            onNotify('Loading network avatar — scanning skeleton, dance motion & fabric meshes');
          };

          return (
            <>
              {/* Live Universal Retargeter & Per-Song Tempo Sync */}
              <div className="rounded-xl border border-[#22D3EE]/35 bg-[#121826] p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#F3F4F6]">
                    <Activity className="w-3.5 h-3.5 text-[#22D3EE]" />
                    <span>Skeleton Retarget &amp; Tempo Sync</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onPinCapture?.(null);
                      onRemixSongRoutine?.();
                      onNotify('Blended a fresh dance set for this track');
                    }}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#E08E45]/15 border border-[#E08E45]/45 text-[10px] font-semibold text-[#E08E45] hover:bg-[#E08E45]/25"
                    title="Blend a fresh set of dance patterns for the current song"
                  >
                    <Shuffle className="w-3 h-3" />
                    <span>Remix Set</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-1.5 text-[10px]">
                  <div className="rounded-lg bg-[#0A0E17] border border-white/[0.06] px-2 py-1.5">
                    <div className="text-[#6B7280] uppercase tracking-wider text-[9px]">Active Rig</div>
                    <div className="font-mono text-[#22D3EE] truncate mt-0.5">
                      {motionStatus
                        ? `${motionStatus.primarySkeletonLabel} (${motionStatus.primaryMappedBones}b)`
                        : 'Mixamo / Unreal / VRM Ready'}
                    </div>
                  </div>
                  <div className="rounded-lg bg-[#0A0E17] border border-white/[0.06] px-2 py-1.5">
                    <div className="text-[#6B7280] uppercase tracking-wider text-[9px]">Song Sync</div>
                    <div className="font-mono text-[#F3F4F6] truncate mt-0.5">
                      {motionStatus
                        ? `${motionStatus.modeResolved === 'dance' ? 'Dance' : 'Casual Idle'} · ${motionStatus.songBpm} BPM`
                        : 'Auto · Genre-Synced'}
                    </div>
                  </div>
                </div>

                {motionStatus && (
                  <div className="rounded-lg bg-[#090D16] border border-white/[0.06] px-2.5 py-2 space-y-1 text-[10px]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#9CA3AF]">Now Playing</span>
                      <span className="font-semibold text-[#F3F4F6] truncate">
                        {motionStatus.activePatternName}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#9CA3AF]">Genre / Blend</span>
                      <span className="font-mono text-[#9CA3AF] truncate">
                        {motionStatus.genreLabel}
                        {motionStatus.nextPatternName ? ` → ${motionStatus.nextPatternName}` : ''}
                      </span>
                    </div>
                    {motionStatus.routineNames.length > 0 && motionStatus.modeResolved === 'dance' && (
                      <div className="pt-1 border-t border-white/[0.05] text-[9.5px] text-[#6B7280] truncate">
                        Song Set: {motionStatus.routineNames.join(' · ')}
                      </div>
                    )}
                  </div>
                )}

                {/* 3-Way Motion Mode Switcher */}
                <div className="grid grid-cols-3 gap-1 bg-[#090C12] p-0.5 rounded-lg border border-white/[0.07]">
                  {(
                    [
                      ['auto', 'Auto · Genre'],
                      ['dance', 'Force Dance'],
                      ['idle', 'Casual Idle'],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        onPinCapture?.(null);
                        onChangeMotionMode?.(id);
                      }}
                      className={`py-1 px-1.5 rounded text-[10px] font-semibold transition-colors ${
                        motionMode === id && !pinnedCaptureId
                          ? 'bg-[#22D3EE] text-[#081018]'
                          : 'text-[#9CA3AF] hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Network Avatar URL Drop (Mixamo / Unreal FBX / GLB / VRM) */}
              <form
                onSubmit={handleLoadNetworkDrop}
                className="rounded-xl border border-white/[0.09] bg-[#101522] p-3 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#F3F4F6]">
                    <Globe className="w-3.5 h-3.5 text-[#E08E45]" />
                    <span>Network Avatar Drop (FBX / GLB / VRM)</span>
                  </span>
                  <span className="text-[9.5px] font-mono text-[#9CA3AF]">Auto-Extract</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    type="url"
                    value={networkAvatarUrl}
                    onChange={(e) => setNetworkAvatarUrl(e.target.value)}
                    placeholder="https://.../avatar_or_dance.fbx"
                    className="flex-1 min-w-0 px-2 py-1.5 rounded-lg bg-[#090C12] border border-white/[0.1] text-[10.5px] font-mono text-[#F3F4F6] placeholder-[#6B7280] focus:outline-none focus:border-[#22D3EE]"
                  />
                  <button
                    type="submit"
                    className="px-2.5 py-1.5 rounded-lg bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59] text-[10.5px] font-semibold shrink-0"
                  >
                    Drop
                  </button>
                </div>
                <p className="text-[10px] text-[#9CA3AF] leading-snug">
                  Detects embedded motion in dropped Mixamo, Unreal (UE4/UE5), or GLB files, saves dance patterns to your database, and falls back to casual idle on non-dance songs.
                </p>
              </form>

              {/* Dance Capture Database Browser */}
              <div className="rounded-xl border border-white/[0.09] bg-[#101522] p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[11px] font-semibold text-[#F3F4F6]">
                    Dance Capture Database ({danceCaptures.length})
                  </div>
                  <div className="flex items-center gap-1">
                    <input
                      ref={captureImportInputRef}
                      type="file"
                      multiple
                      accept=".fbx,.glb,.gltf,.vrm,.dae"
                      className="hidden"
                      onChange={(e) => {
                        void handleBatchExtractFiles(e.target.files);
                        e.target.value = '';
                      }}
                    />
                    <input
                      ref={jsonPackInputRef}
                      type="file"
                      accept=".json,application/json"
                      className="hidden"
                      onChange={(e) => {
                        void handleImportPack(e.target.files?.[0] ?? null);
                        e.target.value = '';
                      }}
                    />
                    <button
                      type="button"
                      disabled={extractingCaptures}
                      onClick={() => captureImportInputRef.current?.click()}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#22D3EE]/15 border border-[#22D3EE]/40 text-[10px] font-semibold text-[#22D3EE] hover:bg-[#22D3EE]/25 disabled:opacity-50"
                      title="Extract dance or idle patterns from .fbx / .glb / .dae files straight into the database"
                    >
                      <FileUp className="w-3 h-3" />
                      <span>{extractingCaptures ? 'Scanning…' : 'Import FBX'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleExportPack}
                      className="p-1 rounded bg-[#161C2C] border border-white/10 text-[#9CA3AF] hover:text-white"
                      title="Export Dance Capture Database as JSON pack"
                      aria-label="Export dance capture pack"
                    >
                      <Download className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => jsonPackInputRef.current?.click()}
                      className="p-1 rounded bg-[#161C2C] border border-white/10 text-[#9CA3AF] hover:text-white"
                      title="Import JSON Dance Capture pack"
                      aria-label="Import dance capture pack"
                    >
                      <Upload className="w-3 h-3" />
                    </button>
                  </div>
                </div>

                {/* Filter Bar */}
                <div className="grid grid-cols-4 gap-1 text-[10px]">
                  {(
                    [
                      ['all', `All (${danceCaptures.length})`],
                      ['dance', `Dance (${danceCount})`],
                      ['idle', `Idle (${idleCount})`],
                      ['extracted', `FBX (${extractedCount})`],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setCaptureFilter(id)}
                      className={`py-1 px-1 rounded border text-center font-medium truncate ${
                        captureFilter === id
                          ? 'bg-white/12 border-white/25 text-white'
                          : 'bg-[#090C12] border-white/[0.06] text-[#9CA3AF] hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {pinnedCaptureId && (
                  <div className="flex items-center justify-between gap-2 px-2 py-1 rounded bg-[#E08E45]/15 border border-[#E08E45]/40 text-[10px] text-[#FDE68A]">
                    <span>Auditioning pinned capture</span>
                    <button
                      type="button"
                      onClick={() => onPinCapture?.(null)}
                      className="underline font-semibold hover:text-white"
                    >
                      Return to Song Blend
                    </button>
                  </div>
                )}

                {/* Capture List */}
                <div className="max-h-52 overflow-y-auto space-y-1 pr-0.5">
                  {filteredCaptures.length === 0 ? (
                    <div className="text-[10.5px] text-[#6B7280] text-center py-4">
                      Drop an animated .fbx or click Import FBX to extract motion patterns here.
                    </div>
                  ) : (
                    filteredCaptures.map((cap) => {
                      const isPinned = pinnedCaptureId === cap.id;
                      const isInCurrentSet = motionStatus?.routineNames.includes(cap.name);
                      return (
                        <div
                          key={cap.id}
                          className={`flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg border transition-colors ${
                            isPinned
                              ? 'bg-[#E08E45]/15 border-[#E08E45]/55 text-white'
                              : isInCurrentSet
                                ? 'bg-[#22D3EE]/10 border-[#22D3EE]/30 text-[#E5E7EB]'
                                : 'bg-[#090C12] border-white/[0.06] text-[#D1D5DB]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              onPinCapture?.(isPinned ? null : cap.id);
                              onToggleAvatarStage?.(true);
                            }}
                            className="flex-1 min-w-0 text-left"
                            title={cap.description}
                          >
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="text-[11px] font-semibold truncate">{cap.name}</span>
                              {cap.source !== 'built-in' && (
                                <span className="px-1 py-0.2 rounded bg-[#22D3EE]/15 text-[#22D3EE] text-[9px] font-mono shrink-0">
                                  FBX
                                </span>
                              )}
                            </div>
                            <div className="text-[9.5px] font-mono text-[#9CA3AF] truncate mt-0.5">
                              {cap.kind === 'dance' ? `${cap.nativeBpm} BPM` : 'Idle'} · {cap.style} ·{' '}
                              {cap.originSkeleton}
                            </div>
                          </button>

                          {cap.source !== 'built-in' && onDeleteDanceCapture && (
                            <button
                              type="button"
                              onClick={() => {
                                if (isPinned) onPinCapture?.(null);
                                void onDeleteDanceCapture(cap.id);
                                onNotify(`Deleted "${cap.name}" from Dance Database`);
                              }}
                              className="p-1 rounded text-red-400 hover:bg-red-500/20 shrink-0"
                              title={`Delete "${cap.name}"`}
                              aria-label={`Delete ${cap.name}`}
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Real-Time Fabric & Weight-Mesh Cloth Solver (NeDO-Inspired WebGL + Local NVIDIA NeDO Bridge) */}
              <div className="rounded-xl border border-white/[0.09] bg-[#101522] p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#F3F4F6]">
                    <Shirt className="w-3.5 h-3.5 text-[#A78BFA]" />
                    <span>Cloth &amp; Fabric Mesh Solver</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => onToggleClothPhysics?.(!clothPhysicsEnabled)}
                    className={`px-2 py-0.5 rounded text-[10px] font-semibold border transition-colors ${
                      clothPhysicsEnabled
                        ? 'bg-[#A78BFA]/20 border-[#A78BFA]/55 text-[#E9D5FF]'
                        : 'bg-[#090C12] border-white/10 text-[#9CA3AF]'
                    }`}
                  >
                    {clothPhysicsEnabled ? 'Physics: On' : 'Physics: Off'}
                  </button>
                </div>

                <p className="text-[10px] text-[#9CA3AF] leading-snug">
                  Auto-detects garment meshes labeled <span className="font-mono text-[#D1D5DB]">cotton, denim, silk, leather, wool, nylon</span> (and vertex weight masks) for real-time dance drape.
                </p>

                {motionStatus && motionStatus.clothMeshes.length > 0 ? (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[9.5px] font-mono text-[#9CA3AF]">
                      <span>Detected Garments ({motionStatus.clothMeshes.length})</span>
                      <span>{motionStatus.clothTotalVerts.toLocaleString()} verts</span>
                    </div>
                    <div className="max-h-32 overflow-y-auto space-y-1 pr-0.5">
                      {motionStatus.clothMeshes.map((cm) => {
                        const activeFabric = clothFabricOverrides[cm.meshUuid] ?? cm.fabric;
                        return (
                          <div
                            key={cm.meshUuid}
                            className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg bg-[#090C12] border border-white/[0.06]"
                          >
                            <div className="min-w-0">
                              <div className="text-[10.5px] font-mono text-[#F3F4F6] truncate">
                                {cm.meshName}
                              </div>
                              <div className="text-[9px] text-[#6B7280] truncate">
                                {cm.vertexCount} verts
                                {cm.hasVertexWeightMask ? ' · Weight Mask' : ' · Auto Hem-Pin'}
                              </div>
                            </div>
                            <select
                              value={activeFabric}
                              onChange={(e) =>
                                onOverrideClothFabric?.(
                                  cm.meshUuid,
                                  e.target.value as FabricMaterialId
                                )
                              }
                              aria-label={`Fabric preset for ${cm.meshName}`}
                              className="px-1.5 py-1 rounded bg-[#141A29] border border-white/12 text-[10px] font-semibold text-[#E5E7EB] focus:outline-none focus:border-[#A78BFA]"
                            >
                              {FABRIC_PRESET_LIST.map((fp) => (
                                <option key={fp.id} value={fp.id}>
                                  {fp.shortLabel}
                                </option>
                              ))}
                            </select>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div className="rounded-lg bg-[#090C12] border border-white/[0.06] px-2.5 py-2 text-[10px] text-[#9CA3AF]">
                    No labeled cloth sub-meshes on current rig yet. Name garment meshes or materials with{' '}
                    <span className="font-mono text-[#D1D5DB]">cotton / denim / silk / hoodie / dress</span>{' '}
                    in Blender/Marvelous Designer to engage per-fabric drape.
                  </div>
                )}

                {/* Preset Reference Legend */}
                <div className="flex flex-wrap gap-1 pt-0.5">
                  {FABRIC_PRESET_LIST.map((fp) => (
                    <span
                      key={fp.id}
                      className="px-1.5 py-0.5 rounded bg-[#090C12] border border-white/[0.07] text-[9.5px] font-mono text-[#9CA3AF]"
                      title={`${fp.label} — Stiffness ${fp.stiffness}, Damping ${fp.damping}`}
                    >
                      <span
                        className="inline-block w-1.5 h-1.5 rounded-full mr-1 align-middle"
                        style={{ backgroundColor: FABRIC_PRESETS[fp.id].accentHex }}
                      />
                      {fp.shortLabel}
                    </span>
                  ))}
                </div>

                {/* Optional Local NVIDIA NeDO (zhojyu/nedo) CUDA Sidecar Probe */}
                <div className="pt-2 border-t border-white/[0.07] space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-semibold text-[#D1D5DB]">
                      NVIDIA NeDO CUDA Bridge (Optional)
                    </span>
                    <button
                      type="button"
                      disabled={nedoDetecting}
                      onClick={async () => {
                        setNedoDetecting(true);
                        try {
                          const res = await probeLocalNedoSidecar(nedoUrl);
                          setNedoStatus(res);
                        } finally {
                          setNedoDetecting(false);
                        }
                      }}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#151C2D] border border-white/10 text-[9.5px] font-semibold text-[#22D3EE] hover:border-[#22D3EE]/50 disabled:opacity-50"
                    >
                      <RefreshCw className={`w-2.5 h-2.5 ${nedoDetecting ? 'animate-spin' : ''}`} />
                      <span>{nedoDetecting ? 'Checking…' : 'Detect NeDO'}</span>
                    </button>
                  </div>
                  <input
                    type="url"
                    value={nedoUrl}
                    onChange={(e) => setNedoUrl(e.target.value)}
                    placeholder={DEFAULT_NEDO_SIDECAR_URL}
                    className="w-full px-2 py-1 rounded bg-[#090C12] border border-white/[0.09] text-[10px] font-mono text-[#D1D5DB] focus:outline-none focus:border-[#22D3EE]"
                  />
                  {nedoStatus && (
                    <div
                      className={`text-[9.5px] ${
                        nedoStatus.connected ? 'text-emerald-300' : 'text-[#9CA3AF]'
                      }`}
                    >
                      {nedoStatus.connected
                        ? `Connected to NeDO (${nedoStatus.device} · ${nedoStatus.checkpoint})`
                        : nedoStatus.error}
                    </div>
                  )}
                </div>
              </div>
            </>
          );
        })()}

        {section === 'muse' && (
          <>
            {/* MBTI Selector */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-[#D1D5DB]">Listener Personality</span>
                <span className="text-[10px] font-mono text-[#22D3EE]">
                  {muse.mbti} · {muse.archetype || MBTI_PROFILES[muse.mbti].archetype}
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1">
                {MBTI_LIST.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() =>
                      onUpdateMuse(autofillMuseFromMbtiAndBiases(t as MbtiType, muse.biases, muse, mookContext))
                    }
                    className={`py-1.5 rounded text-[10px] font-mono font-semibold border ${
                      muse.mbti === t
                        ? 'bg-[#22D3EE] border-[#22D3EE] text-[#081018]'
                        : 'bg-[#141926] border-white/[0.08] text-[#9CA3AF] hover:text-white'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>

            {/* AI Backend & Safeword */}
            <div className="space-y-2.5 pt-2 border-t border-white/[0.07]">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-[#D1D5DB]">Voice Engine</span>
                <button
                  type="button"
                  onClick={onOpenFullBackendGuide}
                  className="inline-flex items-center gap-1 text-[10px] text-[#22D3EE] hover:underline"
                >
                  <KeyRound className="w-3 h-3" />
                  <span>API Keys</span>
                </button>
              </div>
              <div className="grid grid-cols-3 gap-1">
                {MUSE_BACKENDS.map((bk) => (
                  <button
                    key={bk.id}
                    type="button"
                    onClick={() => {
                      onUpdateMuse({ ...muse, backend: bk.id as MuseBackendId });
                      if (bk.id === 'ollama') {
                        void runOllamaDetect();
                      }
                    }}
                    className={`px-1.5 py-1.5 rounded text-[10px] font-semibold border truncate ${
                      muse.backend === bk.id
                        ? 'bg-[#E08E45] border-[#E08E45] text-[#0B0C0E]'
                        : 'bg-[#141926] border-white/[0.08] text-[#9CA3AF] hover:text-white'
                    }`}
                  >
                    {bk.shortLabel}
                  </button>
                ))}
              </div>

              {/* Local Ollama Live Connection & Model Picker */}
              <div className="rounded-lg bg-[#0A0E17] border border-white/[0.08] p-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#F3F4F6]">
                    <Cpu className="w-3.5 h-3.5 text-[#22D3EE]" />
                    <span>Ollama Local Models</span>
                  </span>
                  <button
                    type="button"
                    disabled={ollamaDetecting}
                    onClick={() => void runOllamaDetect()}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#151C2D] border border-white/10 text-[10px] font-semibold text-[#22D3EE] hover:border-[#22D3EE]/50 disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3 h-3 ${ollamaDetecting ? 'animate-spin' : ''}`} />
                    <span>{ollamaDetecting ? 'Scanning…' : 'Detect'}</span>
                  </button>
                </div>

                <div className="flex items-center justify-between gap-2 text-[10px]">
                  {ollamaProbe?.connected ? (
                    <span className="inline-flex items-center gap-1 text-emerald-300 font-medium">
                      <CheckCircle2 className="w-3 h-3 shrink-0" />
                      <span>
                        Connected · {ollamaProbe.models.length}{' '}
                        {ollamaProbe.models.length === 1 ? 'model' : 'models'}
                      </span>
                    </span>
                  ) : (
                    <span className="text-[#9CA3AF]">
                      {ollamaDetecting ? 'Checking http://127.0.0.1:11434…' : 'Ollama not detected yet'}
                    </span>
                  )}
                  {ollamaProbe?.connected && muse.backend !== 'ollama' && (
                    <button
                      type="button"
                      onClick={() => onUpdateMuse({ ...muse, backend: 'ollama' })}
                      className="px-1.5 py-0.5 rounded bg-[#22D3EE]/15 text-[#22D3EE] font-semibold hover:bg-[#22D3EE]/25"
                    >
                      Use Ollama
                    </button>
                  )}
                </div>

                {(muse.backend === 'ollama' || ollamaProbe?.connected) && (
                  <div className="space-y-1.5 pt-1 border-t border-white/[0.06]">
                    <input
                      type="url"
                      value={muse.ollamaBaseUrl ?? DEFAULT_OLLAMA_BASE_URL}
                      onChange={(e) =>
                        onUpdateMuse({ ...muse, ollamaBaseUrl: e.target.value })
                      }
                      onBlur={() => void runOllamaDetect(muse.ollamaBaseUrl)}
                      placeholder={DEFAULT_OLLAMA_BASE_URL}
                      className="w-full px-2 py-1 rounded bg-[#090C12] border border-white/[0.1] text-[10px] font-mono text-[#D1D5DB] focus:outline-none focus:border-[#22D3EE]"
                    />
                    {ollamaProbe && ollamaProbe.models.length > 0 ? (
                      <select
                        value={muse.ollamaModel || ollamaProbe.models[0].name}
                        onChange={(e) =>
                          onUpdateMuse({
                            ...muse,
                            backend: 'ollama',
                            ollamaModel: e.target.value,
                          })
                        }
                        aria-label="Select Ollama model"
                        className="w-full px-2 py-1.5 rounded bg-[#090C12] border border-[#22D3EE]/40 text-[11px] font-mono text-[#F3F4F6] focus:outline-none focus:border-[#22D3EE]"
                      >
                        {ollamaProbe.models.map((m) => (
                          <option key={m.name} value={m.name}>
                            {m.name}
                            {m.parameterSize ? ` · ${m.parameterSize}` : ''}
                            {m.size ? ` (${formatOllamaModelSize(m.size)})` : ''}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type="text"
                        value={muse.ollamaModel ?? ''}
                        onChange={(e) =>
                          onUpdateMuse({ ...muse, ollamaModel: e.target.value })
                        }
                        placeholder="Model tag (e.g. llama3.2, mistral, qwen2.5)"
                        className="w-full px-2 py-1 rounded bg-[#090C12] border border-white/[0.1] text-[11px] font-mono text-[#F3F4F6] placeholder-[#6B7280] focus:outline-none focus:border-[#22D3EE]"
                      />
                    )}
                  </div>
                )}
              </div>

              <label className="flex items-center justify-between gap-2 text-[11px] pt-1">
                <span className="inline-flex items-center gap-1 text-[#9CA3AF]">
                  <ShieldAlert className="w-3.5 h-3.5 text-[#E08E45]" />
                  <span>Safeword:</span>
                </span>
                <input
                  type="text"
                  value={muse.safeword}
                  maxLength={28}
                  onChange={(e) => onUpdateMuse({ ...muse, safeword: e.target.value })}
                  className="w-36 px-2 py-1 rounded bg-[#090C12] border border-white/[0.1] text-xs text-[#F3F4F6] font-mono"
                />
              </label>
            </div>
          </>
        )}
      </div>
    </aside>
  );
};
