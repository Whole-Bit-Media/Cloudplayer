import { useEffect, useState } from 'react';
import {
  AudioWaveform,
  FolderOpen,
  Image as ImageIcon,
  Layers,
  Palette,
  RefreshCw,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import {
  BRAND_OPTIONS,
  ChameleonLayer,
  LooseBrandName,
  SocialUserSettings,
} from '../social/types';
import {
  clearCloudPlayArtworkCache,
  CloudPlayCacheStats,
  getCloudPlayCacheStats,
  linkVisibleCloudPlayFolder,
  subscribeArtworkCache,
} from '../storage/cloudplayArtworkCache';
import { STUDIO_THEMES, THEME_CONCEPT_GROUPS } from '../themes/styleAtlasThemes';
import { isRunningInTauri, revealLocalPathInFileManager } from '../utils/tauriWindow';
import type { CachedDriveBrandLogo } from '../social/driveBrandLogo';
import { CloudPlayLogo } from './CloudPlayLogo';

interface SettingsModalProps {
  open: boolean;
  settings: SocialUserSettings;
  onChange: (patch: Partial<SocialUserSettings>) => void;
  queueFadeEnabled: boolean;
  queueFadeSeconds: number;
  onQueueFadeEnabledChange: (enabled: boolean) => void;
  onQueueFadeSecondsChange: (seconds: number) => void;
  onCrawlLocalArtwork?: () => Promise<{ scanned: number; cached: number; alreadyCached: number }>;
  onClearLocalArtworkCache?: () => void;
  driveBrandLogo?: CachedDriveBrandLogo | null;
  driveBrandLogoSyncing?: boolean;
  onSyncDriveBrandLogo?: () => void;
  onClearDriveBrandLogo?: () => void;
  onNotify?: (message: string) => void;
  onClose: () => void;
}

const FADE_PRESETS: Array<{ label: string; sec: number }> = [
  { label: 'Instant (0s)', sec: 0 },
  { label: '0.25s', sec: 0.25 },
  { label: '0.5s (Default)', sec: 0.5 },
  { label: '1s', sec: 1 },
  { label: '2s', sec: 2 },
  { label: '4s', sec: 4 },
  { label: '6s', sec: 6 },
];

const LAYER_OPTIONS: Array<{ id: ChameleonLayer; label: string; desc: string }> = [
  {
    id: 'bottom',
    label: 'Behind Windows (Default)',
    desc: 'Stays pinned behind other desktop apps in full-screen glass mode',
  },
  { id: 'top', label: 'On Top of Windows', desc: 'Floats above other desktop apps' },
  { id: 'normal', label: 'Normal Layer', desc: 'Standard Z-order with glass transparency' },
];

export function SettingsModal({
  open,
  settings,
  onChange,
  queueFadeEnabled,
  queueFadeSeconds,
  onQueueFadeEnabledChange,
  onQueueFadeSecondsChange,
  onCrawlLocalArtwork,
  onClearLocalArtworkCache,
  driveBrandLogo,
  driveBrandLogoSyncing = false,
  onSyncDriveBrandLogo,
  onClearDriveBrandLogo,
  onNotify,
  onClose,
}: SettingsModalProps) {
  const [cacheStats, setCacheStats] = useState<CloudPlayCacheStats | null>(null);
  const [crawlingArt, setCrawlingArt] = useState(false);
  const [artActionNote, setArtActionNote] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    const refresh = () => {
      void getCloudPlayCacheStats().then((stats) => {
        if (active) setCacheStats(stats);
      });
    };
    refresh();
    const unsub = subscribeArtworkCache(refresh);
    return () => {
      active = false;
      unsub();
    };
  }, [open]);

  if (!open) return null;
  const inTauri = isRunningInTauri();

  const handleCrawlNow = async () => {
    if (!onCrawlLocalArtwork || crawlingArt) return;
    setCrawlingArt(true);
    setArtActionNote(null);
    try {
      const res = await onCrawlLocalArtwork();
      const stats = await getCloudPlayCacheStats();
      setCacheStats(stats);
      const summary =
        res.cached > 0
          ? `Cached ${res.cached} new cover${res.cached === 1 ? '' : 's'} into CloudPlay folder (${stats.cachedCount} total).`
          : res.alreadyCached > 0
            ? `All ${res.alreadyCached} album cover${res.alreadyCached === 1 ? '' : 's'} already cached in CloudPlay folder.`
            : 'No new embedded or folder cover art found in currently imported local files.';
      setArtActionNote(summary);
      onNotify?.(summary);
    } finally {
      setCrawlingArt(false);
    }
  };

  const handleOpenOrMirrorFolder = async () => {
    if (inTauri && cacheStats?.folderPathLabel) {
      const res = await revealLocalPathInFileManager(cacheStats.folderPathLabel);
      if (!res.revealed && res.error) {
        setArtActionNote(res.error);
      }
      return;
    }
    try {
      const linked = await linkVisibleCloudPlayFolder();
      if (!linked) {
        setArtActionNote(
          'Your browser uses CloudPlay’s private OPFS cache folder automatically (no visible folder picker supported in this browser).'
        );
        return;
      }
      const stats = await getCloudPlayCacheStats();
      setCacheStats(stats);
      const msg = `Mirrored ${linked.exportedCount} cached cover${linked.exportedCount === 1 ? '' : 's'} into ${linked.folderName}.`;
      setArtActionNote(msg);
      onNotify?.(msg);
    } catch {
      // User dismissed picker
    }
  };

  const handleClearArtCache = async () => {
    await clearCloudPlayArtworkCache();
    onClearLocalArtworkCache?.();
    const stats = await getCloudPlayCacheStats();
    setCacheStats(stats);
    const msg = 'Cleared CloudPlay artwork cache.';
    setArtActionNote(msg);
    onNotify?.(msg);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-2xl bg-[#111318] border border-white/12 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-white/[0.08] flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-display font-semibold text-[#F3F4F6]">
            <SlidersHorizontal className="w-4 h-4 text-[#E08E45]" />
            <span>Studio, Queue Fade, Themes &amp; Chameleon Settings</span>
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

        <div className="p-6 space-y-6 max-h-[78vh] overflow-y-auto text-xs">
          {/* Default Queue Fade Time & Instant Skip Settings */}
          <div className="rounded-xl bg-[#0C0E13] border border-white/[0.09] p-4 space-y-3.5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-1.5 text-[#F3F4F6] font-semibold">
                  <AudioWaveform className="w-3.5 h-3.5 text-[#E08E45]" />
                  <span>Default Queue Fade Time</span>
                </div>
                <div className="text-[#9CA3AF] text-[11px] mt-0.5">
                  Sets the default fade duration when advancing or clicking tracks in the queue (0.5s default). Turn Fade off anytime below the queue for instant skips.
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={queueFadeEnabled}
                onClick={() => onQueueFadeEnabledChange(!queueFadeEnabled)}
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors ${
                  queueFadeEnabled
                    ? 'bg-[#E08E45] border-[#E08E45]'
                    : 'bg-[#1A1E28] border-white/15'
                }`}
                title={queueFadeEnabled ? 'Fade is ON (click to skip instantly)' : 'Fade is OFF (instant skip)'}
              >
                <span
                  className={`inline-block h-4 w-4 rounded-full bg-[#0B0C0E] shadow transition-transform ${
                    queueFadeEnabled ? 'translate-x-5.5 bg-[#0B0C0E]' : 'translate-x-1 bg-[#9CA3AF]'
                  }`}
                />
              </button>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#D1D5DB] font-medium">Fade Duration</span>
                <span className="font-mono tabular-nums font-semibold text-[#E08E45]">
                  {!queueFadeEnabled
                    ? 'Fade Off (Instant)'
                    : queueFadeSeconds <= 0
                      ? 'Instant (0s)'
                      : `${queueFadeSeconds}s`}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={10}
                step={0.25}
                value={queueFadeSeconds}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  onQueueFadeSecondsChange(val);
                  if (val > 0 && !queueFadeEnabled) {
                    onQueueFadeEnabledChange(true);
                  }
                }}
                className="studio-slider w-full"
                aria-label="Default queue fade time in seconds"
              />
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                {FADE_PRESETS.map((preset) => {
                  const isActive = Math.abs(queueFadeSeconds - preset.sec) < 0.01;
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => {
                        onQueueFadeSecondsChange(preset.sec);
                        if (preset.sec > 0 && !queueFadeEnabled) {
                          onQueueFadeEnabledChange(true);
                        }
                      }}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-medium border transition-colors ${
                        isActive
                          ? 'bg-[#E08E45] border-[#E08E45] text-[#0B0C0E] font-semibold'
                          : 'bg-[#141720] border-white/10 text-[#9CA3AF] hover:text-white hover:border-white/25'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Conceptual Motion-Graphic Theme Picker */}
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[#F3F4F6] font-semibold">
                <Palette className="w-3.5 h-3.5 text-[#E08E45]" />
                <span>Motion-Graphic Visual Themes</span>
              </div>
              <span className="text-[11px] text-[#9CA3AF]">
                4 conceptual groups · transforms palette, geometry &amp; motion
              </span>
            </div>

            <div className="space-y-4">
              {THEME_CONCEPT_GROUPS.map((group) => {
                const groupThemes = STUDIO_THEMES.filter((t) => t.conceptGroup === group.id);
                return (
                  <div key={group.id} className="space-y-2">
                    <div className="flex items-baseline justify-between gap-2 border-b border-white/[0.08] pb-1">
                      <div>
                        <span className="text-[11px] font-display font-semibold uppercase tracking-wider text-[#F3F4F6]">
                          {group.title}
                        </span>
                        <span className="ml-2 text-[10px] text-[#9CA3AF]">
                          {group.motionFeel}
                        </span>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {groupThemes.map((theme) => {
                        const active = settings.themeId === theme.id;
                        return (
                          <button
                            key={theme.id}
                            type="button"
                            onClick={() => onChange({ themeId: theme.id })}
                            className={`text-left p-3 rounded-xl border transition-all flex flex-col gap-2 ${
                              active
                                ? 'bg-[#191D26] border-[#E08E45] text-[#F3F4F6] shadow-md'
                                : 'bg-[#0C0E13] border-white/[0.08] text-[#D1D5DB] hover:border-white/25'
                            }`}
                          >
                            {/* Visual Palette Strip Preview */}
                            <div
                              className="w-full h-7 rounded-md border border-white/15 overflow-hidden flex items-center justify-between px-2"
                              style={{
                                backgroundColor: theme.canvasBg,
                                backgroundImage: theme.patternCss,
                                backgroundSize: theme.patternSize,
                              }}
                            >
                              <span
                                className="text-[9px] font-mono uppercase tracking-wider font-semibold"
                                style={{ color: theme.accent }}
                              >
                                {theme.motionTag}
                              </span>
                              <div className="flex items-center gap-1">
                                {theme.swatches.map((hex, idx) => (
                                  <span
                                    key={idx}
                                    className="w-3 h-3 rounded-full border border-white/25"
                                    style={{ backgroundColor: hex }}
                                    aria-hidden="true"
                                  />
                                ))}
                              </div>
                            </div>
                            <div className="min-w-0 space-y-0.5">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-medium text-[#F3F4F6] truncate">
                                  {theme.name}
                                </span>
                                {active && (
                                  <span className="text-[10px] font-semibold text-[#E08E45] shrink-0">
                                    Active
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-[#9CA3AF] leading-snug line-clamp-2">
                                {theme.tagline}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Chameleon Desktop Transparency & Window Layering */}
          <div className="pt-4 border-t border-white/[0.07] space-y-3.5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-1.5 text-[#F3F4F6] font-semibold">
                  <Layers className="w-3.5 h-3.5 text-[#E08E45]" />
                  <span>Chameleon Transparent Window Fixture</span>
                </div>
                <div className="text-[#6B7280] text-[11px] mt-0.5">
                  Turns the window into a translucent rim-gleam fixture either floating on top of or pinned behind other windows.
                  {!inTauri && ' (OS-level On-Top / Behind layering activates natively in the Tauri Desktop build.)'}
                </div>
              </div>
              <input
                type="checkbox"
                checked={settings.chameleonEnabled}
                onChange={(e) =>
                  onChange(
                    e.target.checked
                      ? { chameleonEnabled: true, chameleonClickThrough: true }
                      : { chameleonEnabled: false }
                  )
                }
                className="accent-[#E08E45] w-4 h-4 shrink-0 cursor-pointer"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {LAYER_OPTIONS.map((opt) => {
                const selected = settings.chameleonLayer === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      onChange({
                        chameleonLayer: opt.id,
                        chameleonEnabled: true,
                        ...(settings.chameleonEnabled ? {} : { chameleonClickThrough: true }),
                      })
                    }
                    className={`p-2.5 rounded-lg border text-left transition-colors ${
                      selected
                        ? 'bg-[#E08E45]/15 border-[#E08E45] text-[#F3F4F6]'
                        : 'bg-[#0C0E13] border-white/[0.08] text-[#9CA3AF] hover:text-[#F3F4F6]'
                    }`}
                  >
                    <div className="font-medium text-xs text-[#F3F4F6]">{opt.label}</div>
                    <div className="text-[10px] text-[#9CA3AF] mt-0.5">{opt.desc}</div>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
              <label className="block space-y-1">
                <div className="flex justify-between text-[#9CA3AF]">
                  <span>Window Glass Opacity</span>
                  <span className="font-mono tabular-nums">
                    {Math.round(settings.chameleonOpacity * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.15}
                  max={0.95}
                  step={0.05}
                  value={settings.chameleonOpacity}
                  onChange={(e) => onChange({ chameleonOpacity: Number(e.target.value) })}
                  className="studio-slider w-full"
                />
              </label>

              <label className="flex items-center justify-between gap-2 rounded-lg bg-[#0C0E13] border border-white/[0.07] px-3 py-2 cursor-pointer">
                <div>
                  <div className="text-[#F3F4F6] font-medium">Compact HUD Strip Only</div>
                  <div className="text-[10px] text-[#6B7280]">
                    Hide full studio chrome while Chameleon is active
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={settings.chameleonCompact}
                  onChange={(e) => onChange({ chameleonCompact: e.target.checked })}
                  className="accent-[#E08E45] w-4 h-4 shrink-0"
                />
              </label>
            </div>

            <label className="flex items-center justify-between gap-3 rounded-lg bg-[#0C0E13] border border-white/[0.07] px-3 py-2.5 cursor-pointer">
              <div>
                <div className="text-[#F3F4F6] font-medium">
                  Click Apps Below Glass (Pass-Through)
                </div>
                <div className="text-[10px] text-[#9CA3AF] mt-0.5">
                  Lets mouse clicks pass through open glass to apps underneath. Press{' '}
                  <code className="text-[#E08E45]">Alt+Shift+G</code> anytime to toggle back.
                </div>
              </div>
              <input
                type="checkbox"
                checked={settings.chameleonClickThrough}
                onChange={(e) =>
                  onChange({
                    chameleonClickThrough: e.target.checked,
                  })
                }
                className="accent-[#E08E45] w-4 h-4 shrink-0"
              />
            </label>
          </div>

          {/* Loose Brand Switcher */}
          <div className="pt-4 border-t border-white/[0.07] space-y-2">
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

            {/* CloudPlay Transparent Logo from Google Drive */}
            <div className="mt-3 p-3 rounded-lg bg-[#0D1017] border border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="h-11 min-w-[52px] px-2.5 rounded-lg border border-white/10 bg-[#141822] flex items-center justify-center shrink-0">
                  <CloudPlayLogo
                    driveLogoUrl={driveBrandLogo?.dataUrl}
                    alt={driveBrandLogo?.fileName || 'CloudPlay'}
                    className="h-7 w-auto max-w-[110px]"
                  />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[#F3F4F6]">
                    CloudPlay Transparent Logo (Google Drive)
                  </div>
                  <div className="text-[11px] text-[#9CA3AF] truncate">
                    {driveBrandLogo
                      ? `Synced from Drive: ${driveBrandLogo.fileName}`
                      : 'Using built-in transparent CloudPlay mark · sync your PNG/SVG from Google Drive'}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {onSyncDriveBrandLogo && (
                  <button
                    type="button"
                    disabled={driveBrandLogoSyncing}
                    onClick={onSyncDriveBrandLogo}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-[11px] font-semibold bg-[#E08E45] text-[#0B0C0E] hover:bg-[#F09D52] disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    <RefreshCw className={`w-3 h-3 ${driveBrandLogoSyncing ? 'animate-spin' : ''}`} />
                    <span>
                      {driveBrandLogoSyncing
                        ? 'Syncing…'
                        : driveBrandLogo
                          ? 'Refresh from Drive'
                          : 'Load from Google Drive'}
                    </span>
                  </button>
                )}
                {driveBrandLogo && onClearDriveBrandLogo && (
                  <button
                    type="button"
                    onClick={onClearDriveBrandLogo}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-[11px] font-medium bg-[#171A21] border border-white/10 text-[#9CA3AF] hover:text-white transition-colors"
                    title="Revert to built-in transparent CloudPlay logo"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Reset</span>
                  </button>
                )}
              </div>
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

          <div className="pt-3 border-t border-white/[0.07] space-y-4">
            <label className="block space-y-1.5">
              <div className="flex items-center justify-between text-[#D1D5DB]">
                <div>
                  <div className="text-[#F3F4F6] font-medium">
                    Jam Song Title ↔ Attached Message Blink Rate
                  </div>
                  <div className="text-[#6B7280] text-[11px]">
                    Alternates the Now Playing song title with a queued track&apos;s attached message (set to 0s to turn off)
                  </div>
                </div>
                <span className="font-mono text-[#E08E45] tabular-nums shrink-0 ml-3">
                  {settings.titleMessageBlinkSeconds === 0
                    ? 'Off'
                    : `Every ${settings.titleMessageBlinkSeconds}s`}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={10}
                step={1}
                value={settings.titleMessageBlinkSeconds ?? 3}
                onChange={(e) =>
                  onChange({ titleMessageBlinkSeconds: Number(e.target.value) })
                }
                className="studio-slider w-full"
                aria-label="Song title and message blink rate in seconds"
              />
            </label>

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
          </div>

          {/* Dedicated CloudPlay Local Artwork Crawler & Cache Folder */}
          <div className="rounded-xl bg-[#0B0C0E] border border-white/[0.08] p-4 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2">
                <ImageIcon className="w-4 h-4 text-[#E08E45] shrink-0" />
                <div>
                  <div className="text-[#F3F4F6] font-semibold">
                    Local Artwork Crawler &amp; CloudPlay Folder
                  </div>
                  <div className="text-[11px] text-[#9CA3AF]">
                    Silently extracts embedded MP3/FLAC/M4A art and folder covers from imported local files without extra prompts, saving fast thumbnails to a dedicated CloudPlay folder.
                  </div>
                </div>
              </div>
              <span className="shrink-0 font-mono text-[11px] px-2 py-0.5 rounded bg-white/[0.05] border border-white/10 text-[#F3F4F6] tabular-nums">
                {cacheStats ? `${cacheStats.cachedCount} cached` : '…'}
              </span>
            </div>

            <div className="rounded-lg bg-[#111318] border border-white/[0.06] px-3 py-2 text-[11px] space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#9CA3AF]">Dedicated Cache Folder</span>
                <span className="font-mono text-[#E08E45] truncate max-w-[340px]" title={cacheStats?.folderPathLabel}>
                  {cacheStats?.folderPathLabel ?? 'CloudPlay/artwork'}
                </span>
              </div>
              {cacheStats?.visibleMirrorName && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#9CA3AF]">Mirrored Disk Folder</span>
                  <span className="font-mono text-emerald-400 truncate">
                    {cacheStats.visibleMirrorName}
                  </span>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {onCrawlLocalArtwork && (
                <button
                  type="button"
                  onClick={() => void handleCrawlNow()}
                  disabled={crawlingArt}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-semibold bg-[#E08E45]/18 text-[#F3C08C] border border-[#E08E45]/40 hover:bg-[#E08E45]/28 disabled:opacity-50 transition-colors"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${crawlingArt ? 'animate-spin' : ''}`} />
                  <span>{crawlingArt ? 'Crawling Local Art…' : 'Crawl Local Art Now'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => void handleOpenOrMirrorFolder()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-medium bg-white/[0.04] text-[#D1D5DB] border border-white/10 hover:text-white hover:bg-white/[0.08] transition-colors"
              >
                <FolderOpen className="w-3.5 h-3.5 text-[#E08E45]" />
                <span>{inTauri ? 'Open CloudPlay Folder' : 'Mirror to Disk Folder…'}</span>
              </button>

              <button
                type="button"
                onClick={() => void handleClearArtCache()}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-medium bg-white/[0.03] text-[#9CA3AF] border border-white/10 hover:text-rose-300 hover:border-rose-400/30 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear Cache</span>
              </button>
            </div>

            {artActionNote && (
              <div className="text-[11px] text-[#9CA3AF] leading-relaxed">{artActionNote}</div>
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
