import React, { useEffect, useRef, useState } from 'react';
import {
  Bot,
  KeyRound,
  ShieldAlert,
  Sliders,
  Upload,
  User,
  X,
} from 'lucide-react';
import type { IAudioEngine } from '../audio/types';
import {
  AVATAR_GRAPHIC_STYLES,
  AVATAR_UPLOAD_FORMATS,
  HUMAN_HAIR_STYLES,
  HUMAN_SKIN_TONES,
  MBTI_LIST,
  MBTI_PROFILES,
  MUSE_BACKENDS,
  autofillMuseFromMbtiAndBiases,
  describeAvatarFormat,
  type AvatarGraphicStyle,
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
}

const JACKET_SWATCHES = ['#C47F1E', '#1F2937', '#2A3348', '#6B2130', '#1E3A34', '#3D2B4C'];
const ACCENT_SWATCHES = ['#E08E45', '#22D3EE', '#A78BFA', '#34D399', '#F472B6', '#FACC15'];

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
  onClose,
  initialSection = 'avatar',
  initialTarget = 'user',
}) => {
  const [section, setSection] = useState<'avatar' | 'muse'>(
    initialSection === 'muse' ? 'muse' : 'avatar'
  );
  const [editTarget, setEditTarget] = useState<'user' | 'muse'>(initialTarget);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setSection(initialSection === 'muse' ? 'muse' : 'avatar');
  }, [initialSection]);

  useEffect(() => {
    setEditTarget(initialTarget);
  }, [initialTarget]);

  const activeAppearance = editTarget === 'user' ? userAvatar.appearance : muse.appearance;
  const activeFormatInfo = describeAvatarFormat(activeAppearance);

  const patchAppearance = (patch: Partial<UserAvatarConfig['appearance']>) => {
    if (editTarget === 'user') {
      onUpdateUserAvatar({
        ...userAvatar,
        appearance: { ...userAvatar.appearance, ...patch },
      });
    } else {
      onUpdateMuse({
        ...muse,
        appearance: { ...muse.appearance, ...patch },
      });
    }
  };

  const mookContext = mookSnapshot
    ? { mbtiOverrides: mookSnapshot.mbtiOverrides, extraBiases: mookSnapshot.customBiases }
    : undefined;

  return (
    <aside
      aria-label="Avatar & Listener Customizer"
      className="w-full sm:w-[330px] max-w-full h-full bg-[#0E121C] border-l border-white/[0.1] flex flex-col overflow-hidden shrink-0 z-20"
    >
      {/* Drawer Header */}
      <div className="px-3.5 py-2.5 bg-[#131826] border-b border-white/[0.08] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Sliders className="w-4 h-4 text-[#E08E45] shrink-0" />
          <span className="text-xs font-display font-bold text-[#F3F4F6] truncate">
            Customize Avatar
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

      {/* Section Tabs (Scorched-Earth: Avatar & Listener only — no EQ Rig) */}
      <div className="px-3 pt-2.5 pb-2 bg-[#111521] border-b border-white/[0.07] space-y-2 shrink-0">
        <div className="grid grid-cols-2 gap-1 bg-[#090C12] p-1 rounded-lg border border-white/[0.06]">
          {(
            [
              ['avatar', 'Avatar', User],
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

        {/* Target Switcher for Avatar */}
        {section === 'avatar' && (
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="text-[#9CA3AF]">Editing:</span>
            <div className="inline-flex rounded-md bg-[#090C12] p-0.5 border border-white/[0.08]">
              <button
                type="button"
                onClick={() => setEditTarget('user')}
                className={`px-2.5 py-0.5 rounded font-semibold ${
                  editTarget === 'user' ? 'bg-[#22D3EE] text-[#081018]' : 'text-[#9CA3AF] hover:text-white'
                }`}
              >
                {userAvatar.displayName}
              </button>
              <button
                type="button"
                onClick={() => setEditTarget('muse')}
                className={`px-2.5 py-0.5 rounded font-semibold ${
                  editTarget === 'muse' ? 'bg-[#A78BFA] text-[#081018]' : 'text-[#9CA3AF] hover:text-white'
                }`}
              >
                {muse.name}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Scrollable Controls */}
      <div className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-4 text-xs">
        {section === 'avatar' && (
          <>
            {/* Highlighted Avatar Format Support Note & Direct Uploader */}
            <div className="rounded-lg bg-[#121826] border border-[#22D3EE]/35 p-3 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold text-[#F3F4F6]">
                    Upload Custom Avatar Formats
                  </div>
                  <div className="text-[10px] text-[#9CA3AF] mt-0.5 truncate">
                    Active: <span className="text-[#22D3EE] font-medium">{activeFormatInfo.formatLabel}</span>
                    {activeFormatInfo.isCustom ? ` · ${activeFormatInfo.sourceLabel}` : ''}
                  </div>
                </div>
                {activeAppearance.customModelName && (
                  <button
                    type="button"
                    onClick={() =>
                      editTarget === 'user' ? onImportUserModel(null) : onImportMuseModel(null)
                    }
                    className="text-[10px] text-[#E08E45] hover:underline whitespace-nowrap shrink-0"
                  >
                    Reset
                  </button>
                )}
              </div>

              <div className="space-y-1 border-t border-white/[0.07] pt-2">
                {AVATAR_UPLOAD_FORMATS.map((fmt) => (
                  <div key={fmt.ext} className="text-[10px] leading-snug text-[#9CA3AF]">
                    <span className="font-mono text-[#E5E7EB] font-semibold">{fmt.ext}</span>
                    <span className="mx-1 text-[#6B7280]" aria-hidden="true">·</span>
                    <span className="text-[#D1D5DB]">{fmt.title}</span>
                  </div>
                ))}
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept=".vrm,.glb,.gltf,.png,.jpg,.jpeg,.webp"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0] ?? null;
                  if (f) {
                    if (editTarget === 'user') onImportUserModel(f);
                    else onImportMuseModel(f);
                  }
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-[#22D3EE]/15 border border-[#22D3EE]/45 text-[#E0F2FE] hover:bg-[#22D3EE]/25 text-[11px] font-semibold transition-colors"
              >
                <Upload className="w-3.5 h-3.5 text-[#22D3EE] shrink-0" />
                <span className="truncate">
                  {activeAppearance.customModelName
                    ? `Swap (${activeAppearance.customModelName})`
                    : `Upload Avatar File`}
                </span>
              </button>
            </div>

            {/* Owner Identity & Short Room Bio */}
            {editTarget === 'user' && (
              <div className="space-y-2 pt-1 border-t border-white/[0.07]">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-[#D1D5DB]">Name &amp; Bio</span>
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
                  placeholder="Avatar display name"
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
                  placeholder="Short room bio (shown on avatar info card)"
                  className="w-full px-2.5 py-1.5 rounded-lg bg-[#090C12] border border-white/[0.1] text-xs text-[#F3F4F6] placeholder-[#6B7280] focus:outline-none focus:border-[#22D3EE]"
                />
              </div>
            )}

            {/* Graphic Style Preset */}
            <div className="space-y-1.5 pt-1 border-t border-white/[0.07]">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-[#D1D5DB]">Style</span>
                <label className="inline-flex items-center gap-1.5 text-[11px] text-[#D1D5DB] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={activeAppearance.inkOutline !== false}
                    onChange={(e) => patchAppearance({ inkOutline: e.target.checked })}
                    className="accent-[#E08E45]"
                  />
                  <span>Outline</span>
                </label>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {AVATAR_GRAPHIC_STYLES.map((gs) => {
                  const selected = (activeAppearance.graphicStyle || 'mtoon-cel') === gs.id;
                  return (
                    <button
                      key={gs.id}
                      type="button"
                      onClick={() =>
                        patchAppearance({
                          formFactor: 'humanoid',
                          graphicStyle: gs.id as AvatarGraphicStyle,
                        })
                      }
                      title={gs.desc}
                      className={`px-2 py-1.5 rounded-lg border text-[10px] font-semibold transition-colors ${
                        selected
                          ? 'bg-[#22D3EE]/18 border-[#22D3EE] text-[#F3F4F6]'
                          : 'bg-[#141926] border-white/[0.08] text-[#9CA3AF] hover:text-white'
                      }`}
                    >
                      {gs.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Minimal Look Essentials: Skin, Hair Style, Jacket & Accent */}
            <div className="space-y-3 pt-1 border-t border-white/[0.07]">
              <div className="space-y-1.5">
                <span className="text-[11px] font-semibold text-[#D1D5DB]">Skin</span>
                <div className="flex items-center gap-2 flex-wrap">
                  {HUMAN_SKIN_TONES.map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => patchAppearance({ formFactor: 'humanoid', skinTone: st.hex })}
                      title={st.label}
                      className={`w-5 h-5 rounded-full border-2 transition-transform ${
                        (activeAppearance.skinTone || '#7B4E34') === st.hex
                          ? 'border-[#E08E45] scale-110'
                          : 'border-white/20'
                      }`}
                      style={{ backgroundColor: st.hex }}
                    />
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="text-[11px] font-semibold text-[#D1D5DB]">Hair</span>
                <div className="grid grid-cols-3 gap-1.5">
                  {HUMAN_HAIR_STYLES.map((hs) => (
                    <button
                      key={hs.id}
                      type="button"
                      onClick={() => patchAppearance({ formFactor: 'humanoid', hairStyle: hs.id })}
                      className={`px-2 py-1.5 rounded-md text-[10px] font-semibold border transition-colors ${
                        (activeAppearance.hairStyle || 'curls') === hs.id
                          ? 'bg-[#E08E45] border-[#E08E45] text-[#0B0C0E]'
                          : 'bg-[#141926] border-white/[0.08] text-[#9CA3AF] hover:text-white'
                      }`}
                    >
                      {hs.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <span className="text-[11px] font-semibold text-[#D1D5DB]">Jacket</span>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {JACKET_SWATCHES.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => patchAppearance({ primaryColor: hex })}
                        className={`w-5 h-5 rounded-md border-2 ${
                          activeAppearance.primaryColor === hex ? 'border-white scale-110' : 'border-white/15'
                        }`}
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </div>
                </div>
                <div className="space-y-1.5">
                  <span className="text-[11px] font-semibold text-[#D1D5DB]">Accent</span>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {ACCENT_SWATCHES.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => patchAppearance({ accentColor: hex })}
                        className={`w-5 h-5 rounded-md border-2 ${
                          activeAppearance.accentColor === hex ? 'border-white scale-110' : 'border-white/15'
                        }`}
                        style={{ backgroundColor: hex }}
                      />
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
