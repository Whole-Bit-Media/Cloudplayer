import { SlidersHorizontal, X } from 'lucide-react';
import { BRAND_OPTIONS, LooseBrandName, SocialUserSettings } from '../social/types';

interface SettingsModalProps {
  open: boolean;
  settings: SocialUserSettings;
  onChange: (patch: Partial<SocialUserSettings>) => void;
  onClose: () => void;
}

export function SettingsModal({ open, settings, onChange, onClose }: SettingsModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-2xl bg-[#111318] border border-white/12 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-white/[0.08] flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-display font-semibold text-[#F3F4F6]">
            <SlidersHorizontal className="w-4 h-4 text-[#E08E45]" />
            <span>Studio, Social &amp; Safety Settings</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md text-[#9CA3AF] hover:text-white hover:bg-white/10"
            aria-label="Close settings"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5 max-h-[75vh] overflow-y-auto text-xs">
          {/* Loose Brand Switcher */}
          <div className="space-y-2">
            <label className="text-[#D1D5DB] font-medium block">
              Working Brand Name (Loose Branding Mode)
            </label>
            <div className="flex flex-wrap gap-1.5">
              {BRAND_OPTIONS.map((name: LooseBrandName) => (
                <button
                  key={name}
                  type="button"
                  onClick={() => onChange({ brandName: name })}
                  className={`px-3 py-1.5 rounded-md font-medium transition-colors ${
                    settings.brandName === name
                      ? 'bg-[#E08E45] text-[#0B0C0E] font-semibold'
                      : 'bg-[#171A21] text-[#9CA3AF] hover:text-[#F3F4F6]'
                  }`}
                >
                  {name}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="space-y-1.5">
              <span className="text-[#9CA3AF]">Local / World Friend Radius</span>
              <select
                value={settings.friendRadius}
                onChange={(e) =>
                  onChange({
                    friendRadius: e.target.value as SocialUserSettings['friendRadius'],
                  })
                }
                className="w-full rounded-lg bg-[#0B0C0E] border border-white/10 px-3 py-2 text-[#F3F4F6]"
              >
                <option value="local">Local Circle</option>
                <option value="regional">Regional</option>
                <option value="world">World (Global Jams)</option>
              </select>
            </label>

            <label className="space-y-1.5">
              <span className="text-[#9CA3AF]">Work vs. Play Mode</span>
              <select
                value={settings.workPlayMode}
                onChange={(e) =>
                  onChange({
                    workPlayMode: e.target.value as SocialUserSettings['workPlayMode'],
                  })
                }
                className="w-full rounded-lg bg-[#0B0C0E] border border-white/10 px-3 py-2 text-[#F3F4F6]"
              >
                <option value="play">Play (Full Seek &amp; High Energy)</option>
                <option value="work">Work (Calm Background Focus)</option>
              </select>
            </label>

            <label className="space-y-1.5">
              <span className="text-[#9CA3AF]">
                Audition Snippet Preview Length ({settings.auditionSeconds}s)
              </span>
              <input
                type="range"
                min={5}
                max={30}
                step={1}
                value={settings.auditionSeconds}
                onChange={(e) => onChange({ auditionSeconds: Number(e.target.value) })}
                className="studio-slider w-full mt-2"
              />
            </label>

            <label className="space-y-1.5">
              <span className="text-[#9CA3AF]">Per-Listener Suggestion Limit</span>
              <select
                value={settings.suggestionLimit}
                onChange={(e) =>
                  onChange({
                    suggestionLimit: e.target.value as SocialUserSettings['suggestionLimit'],
                  })
                }
                className="w-full rounded-lg bg-[#0B0C0E] border border-white/10 px-3 py-2 text-[#F3F4F6]"
              >
                <option value="1">1 active audition</option>
                <option value="2">2 active auditions</option>
                <option value="3">3 active auditions</option>
                <option value="all">Unlimited (All)</option>
              </select>
            </label>

            <label className="space-y-1.5">
              <span className="text-[#9CA3AF]">AI Child &amp; Party Safety Strictness</span>
              <select
                value={settings.safetyStrictness}
                onChange={(e) =>
                  onChange({
                    safetyStrictness: e.target.value as SocialUserSettings['safetyStrictness'],
                  })
                }
                className="w-full rounded-lg bg-[#0B0C0E] border border-white/10 px-3 py-2 text-[#F3F4F6]"
              >
                <option value="family">Family (Strictest Child Safeguards)</option>
                <option value="standard">Standard (Blocks Addresses &amp; Threats)</option>
                <option value="relaxed">Relaxed (Still Blocks Addresses &amp; Threats)</option>
              </select>
            </label>

            <label className="space-y-1.5">
              <span className="text-[#9CA3AF]">Interface Text Scale</span>
              <select
                value={settings.fontScale}
                onChange={(e) =>
                  onChange({
                    fontScale: e.target.value as SocialUserSettings['fontScale'],
                  })
                }
                className="w-full rounded-lg bg-[#0B0C0E] border border-white/10 px-3 py-2 text-[#F3F4F6]"
              >
                <option value="compact">Compact</option>
                <option value="standard">Standard</option>
                <option value="large">Large</option>
              </select>
            </label>
          </div>

          {/* Chameleon Desktop Transparency & MC Announcer */}
          <div className="pt-3 border-t border-white/[0.07] space-y-3">
            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <div>
                <div className="text-[#F3F4F6] font-medium">MC Announcer (Sound On)</div>
                <div className="text-[#6B7280] text-[11px]">
                  Speaks a short arrival intro when entering a live Jam room
                </div>
              </div>
              <input
                type="checkbox"
                checked={settings.mcAnnouncerEnabled}
                onChange={(e) => onChange({ mcAnnouncerEnabled: e.target.checked })}
                className="accent-[#E08E45] w-4 h-4"
              />
            </label>

            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <div>
                <div className="text-[#F3F4F6] font-medium">
                  Chameleon Desktop Transparency Mode
                </div>
                <div className="text-[#6B7280] text-[11px]">
                  Dims chrome into a rim-gleam minimal overlay with live message &amp; queue peek
                </div>
              </div>
              <input
                type="checkbox"
                checked={settings.chameleonEnabled}
                onChange={(e) => onChange({ chameleonEnabled: e.target.checked })}
                className="accent-[#E08E45] w-4 h-4"
              />
            </label>

            {settings.chameleonEnabled && (
              <label className="block space-y-1">
                <div className="flex justify-between text-[#9CA3AF]">
                  <span>Chameleon Overlay Opacity</span>
                  <span className="font-mono">{Math.round(settings.chameleonOpacity * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.35}
                  max={0.95}
                  step={0.05}
                  value={settings.chameleonOpacity}
                  onChange={(e) => onChange({ chameleonOpacity: Number(e.target.value) })}
                  className="studio-slider w-full"
                />
              </label>
            )}
          </div>
        </div>

        <div className="px-6 py-3.5 border-t border-white/[0.08] flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg text-xs font-semibold bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59]"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
