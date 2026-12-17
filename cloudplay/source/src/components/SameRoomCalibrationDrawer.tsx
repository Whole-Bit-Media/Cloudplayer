import React, { useEffect, useRef, useState } from 'react';
import {
  Bot,
  KeyRound,
  Lock,
  ShieldAlert,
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
  MBTI_LIST,
  MBTI_PROFILES,
  MUSE_BACKENDS,
  autofillMuseFromMbtiAndBiases,
  describeAvatarFormat,
  isSupportedAvatarFileName,
  type MbtiType,
  type MuseBackendId,
  type SingleMuseConfig,
  type UserAvatarConfig,
} from '../muse/museEngine';
import type { MookSyncSnapshot } from '../muse/mookDriveSync';

export type RoomDrawerSection = 'avatar' | 'calibrate' | 'muse';

interface SameRoomCalibrationDrawerProps {
  engine: IAudioEngine;
  userAvatar: UserAvatarConfig;
  ownerHandle?: string;
  onUpdateUserAvatar: (next: UserAvatarConfig) => void;
  onImportUserModel: (file: File | null) => void;
  muse: SingleMuseConfig;
  onUpdateMuse: (next: SingleMuseConfig) => void;
  onImportMuseModel: (file: File | null) => void;
  mookSnapshot: MookSyncSnapshot | null;
  onMookSnapshotChange: (snapshot: MookSyncSnapshot | null) => void;
  onOpenFullBackendGuide: () => void;
  onNotify: (msg: string, tone?: 'info' | 'warn') => void;
  onClose: () => void;
  initialSection?: RoomDrawerSection;
  initialTarget?: 'user' | 'muse';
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
  mookSnapshot,
  onOpenFullBackendGuide,
  onNotify,
  onClose,
  initialSection = 'avatar',
  initialTarget = 'user',
  avatarStageVisible = false,
  onToggleAvatarStage,
}) => {
  const [section, setSection] = useState<'avatar' | 'muse'>(
    initialSection === 'muse' ? 'muse' : 'avatar'
  );
  const [editTarget, setEditTarget] = useState<'user' | 'muse'>(initialTarget);
  const [dropActive, setDropActive] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setSection(initialSection === 'muse' ? 'muse' : 'avatar');
  }, [initialSection]);

  useEffect(() => {
    setEditTarget(initialTarget);
  }, [initialTarget]);

  const activeAppearance = editTarget === 'user' ? userAvatar.appearance : muse.appearance;
  const activeFormatInfo = describeAvatarFormat(activeAppearance);

  const handleSelectedFile = (file: File | null) => {
    if (!file) return;
    if (!isSupportedAvatarFileName(file.name)) {
      onNotify(
        'Unsupported file type. Try .vrm, .glb, .gltf, .fbx, .obj, .dae, .stl, .ply, .png, .webp, or .jpg.',
        'warn'
      );
      return;
    }
    if (editTarget === 'user') {
      onImportUserModel(file);
    } else {
      onImportMuseModel(file);
    }
    onToggleAvatarStage?.(true);
    onNotify(`Loaded "${file.name}" into room preview`);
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
        <div className="grid grid-cols-2 gap-1 bg-[#090C12] p-1 rounded-lg border border-white/[0.06]">
          {(
            [
              ['avatar', 'Upload & Builder', User],
              ['muse', 'Listener', Bot],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSection(id)}
              className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-md text-[11px] font-semibold transition-colors ${
                section === id
                  ? 'bg-[#E08E45] text-[#0B0C0E]'
                  : 'text-[#9CA3AF] hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {/* Target Slot + Stage Mode Switcher */}
        {section === 'avatar' && (
          <div className="flex items-center justify-between gap-2 text-[11px]">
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
                      else onImportMuseModel(null);
                      onToggleAvatarStage?.(false);
                    }}
                    className="p-1 rounded-md bg-red-500/10 border border-red-500/35 text-red-400 hover:bg-red-500/20 hover:text-red-300 transition-colors shrink-0"
                    title="Remove uploaded character and return to visualizer"
                    aria-label="Remove uploaded character"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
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
                onClick={() => fileInputRef.current?.click()}
                className="w-full py-3 px-3 rounded-lg border border-dashed border-[#22D3EE]/55 bg-[#0A0F1A] hover:bg-[#22D3EE]/12 text-center transition-colors space-y-1"
              >
                <div className="inline-flex items-center justify-center gap-1.5 text-[11px] font-semibold text-[#E0F2FE]">
                  <Upload className="w-3.5 h-3.5 text-[#22D3EE] shrink-0" />
                  <span className="truncate">
                    {activeAppearance.customModelName
                      ? 'Choose Another Character File'
                      : 'Click to Browse or Drag & Drop Character File'}
                  </span>
                </div>
                <div className="text-[10px] text-[#9CA3AF]">
                  Loads locally in your browser · Zero cloud upload required
                </div>
              </button>

              {/* Plainly Listed Supported Formats */}
              <div className="border-t border-white/[0.08] pt-2 space-y-1.5">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
                  Available Upload Formats
                </div>
                <div className="grid grid-cols-1 gap-1">
                  {AVATAR_UPLOAD_FORMATS.map((fmt) => (
                    <div
                      key={fmt.ext}
                      className="flex items-start justify-between gap-2 px-2 py-1 rounded bg-[#0A0E17] border border-white/[0.05] text-[10px] leading-snug"
                    >
                      <span className="font-mono text-[#22D3EE] font-semibold shrink-0">
                        {fmt.ext}
                      </span>
                      <span className="text-[#D1D5DB] text-right truncate" title={fmt.summary}>
                        {fmt.title}
                      </span>
                    </div>
                  ))}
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
                    onClick={() => onUpdateMuse({ ...muse, backend: bk.id as MuseBackendId })}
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
