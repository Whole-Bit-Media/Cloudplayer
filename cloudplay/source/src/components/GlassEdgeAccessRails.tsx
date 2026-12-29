import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Columns2,
  Eye,
  LayoutPanelLeft,
  Maximize2,
  MousePointerClick,
  Pause,
  Play,
  Settings,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { ChameleonLayer, SocialUserSettings } from '../social/types';
import { snapNativeWindowEdge, WindowSnapEdge } from '../utils/tauriWindow';

export type AccessEdge = 'left' | 'right' | 'top' | 'bottom';

interface GlassEdgeAccessRailsProps {
  visible: boolean;
  socialSettings: SocialUserSettings;
  compactChameleon: boolean;
  libraryViewLayout: 'classic' | 'split';
  snapEdge: WindowSnapEdge;
  currentTrackTitle?: string | null;
  effectivePlaying: boolean;
  onUpdateSocialSettings: (patch: Partial<SocialUserSettings>) => void;
  onSelectLayout: (layout: 'classic' | 'split', exitCompact?: boolean) => void;
  onEnterDualHud: () => void;
  onEnterFullGlass: () => void;
  onExitChameleon: () => void;
  onOpenSettings: () => void;
  onTogglePlayPause: () => void;
  onPrev: () => void;
  onNext: () => void;
  onChangeSnapEdge: (edge: WindowSnapEdge) => void;
  onNotify?: (msg: string) => void;
  onDockVisibilityChange?: () => void;
}

const EDGE_NAMES: Record<AccessEdge, string> = {
  left: 'Left',
  right: 'Right',
  top: 'Top',
  bottom: 'Bottom',
};

/**
 * Full-perimeter interactive edge rails & slide-out Edge Control Dock.
 * Stays reachable even when Chameleon Glass AND Pass-Through (Click-Through) are ON,
 * letting the user wake the UI from any window edge, switch between Dual HUD, Classic,
 * Split, and Full Glass, toggle Pass-Through, open Settings, or double-click any edge to snap.
 */
export function GlassEdgeAccessRails({
  visible,
  socialSettings,
  compactChameleon,
  libraryViewLayout,
  snapEdge,
  currentTrackTitle,
  effectivePlaying,
  onUpdateSocialSettings,
  onSelectLayout,
  onEnterDualHud,
  onEnterFullGlass,
  onExitChameleon,
  onOpenSettings,
  onTogglePlayPause,
  onPrev,
  onNext,
  onChangeSnapEdge,
  onNotify,
  onDockVisibilityChange,
}: GlassEdgeAccessRailsProps) {
  const [activeEdge, setActiveEdge] = useState<AccessEdge | null>(null);
  const [pinned, setPinned] = useState(false);
  const closeTimerRef = useRef<number | null>(null);

  const clearCloseTimer = useCallback(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  const openEdge = useCallback(
    (edge: AccessEdge, shouldPin = false) => {
      clearCloseTimer();
      setActiveEdge(edge);
      if (shouldPin) setPinned(true);
    },
    [clearCloseTimer]
  );

  const scheduleClose = useCallback(() => {
    if (pinned) return;
    clearCloseTimer();
    closeTimerRef.current = window.setTimeout(() => {
      setActiveEdge(null);
      closeTimerRef.current = null;
    }, 340);
  }, [pinned, clearCloseTimer]);

  const closeImmediately = useCallback(() => {
    clearCloseTimer();
    setPinned(false);
    setActiveEdge(null);
  }, [clearCloseTimer]);

  useEffect(() => {
    if (!visible) {
      closeImmediately();
    }
  }, [visible, closeImmediately]);

  useEffect(() => {
    onDockVisibilityChange?.();
  }, [activeEdge, pinned, onDockVisibilityChange]);

  useEffect(() => {
    return () => clearCloseTimer();
  }, [clearCloseTimer]);

  const handleEdgeDoubleClick = useCallback(
    async (edge: AccessEdge, e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const next: WindowSnapEdge = snapEdge === edge ? 'none' : edge;
      const result = await snapNativeWindowEdge(next);
      if (result.mode === 'tauri' || result.mode === 'browser-move') {
        onChangeSnapEdge('none');
        onNotify?.(
          next === 'none'
            ? 'Restored window position'
            : `Snapped window to ${EDGE_NAMES[edge]} monitor edge`
        );
      } else {
        onChangeSnapEdge(next);
        onNotify?.(
          next === 'none'
            ? 'Restored window'
            : `Snapped window to ${EDGE_NAMES[edge]} edge (double-click edge to restore)`
        );
      }
    },
    [snapEdge, onChangeSnapEdge, onNotify]
  );

  if (!visible) return null;

  const isPassThrough = Boolean(socialSettings.chameleonClickThrough);
  const edgeAccentIdle = isPassThrough
    ? 'bg-[#22D3EE]/30 group-hover:bg-[#22D3EE]/85'
    : 'bg-[#E08E45]/25 group-hover:bg-[#E08E45]/85';

  const dockPositionClass =
    activeEdge === 'top'
      ? 'top-3 left-1/2 -translate-x-1/2'
      : activeEdge === 'bottom'
        ? 'bottom-3 left-1/2 -translate-x-1/2'
        : activeEdge === 'right'
          ? 'right-3 top-1/2 -translate-y-1/2'
          : 'left-3 top-1/2 -translate-y-1/2';

  const dockWidthClass =
    activeEdge === 'left' || activeEdge === 'right'
      ? 'w-[min(320px,calc(100vw-24px))]'
      : 'w-[min(560px,calc(100vw-24px))]';

  return (
    <>
      {/* LEFT PERIMETER EDGE RAIL */}
      <div
        data-glass-interactive="true"
        data-glass-unlock-hud="true"
        data-glass-edge-rail="true"
        onMouseEnter={() => openEdge('left')}
        onMouseLeave={scheduleClose}
        onClick={(e) => {
          e.stopPropagation();
          openEdge('left', true);
        }}
        onDoubleClick={(e) => void handleEdgeDoubleClick('left', e)}
        className="fixed inset-y-2 left-0 w-2.5 z-[95] group cursor-pointer pointer-events-auto flex items-center"
        title="Hover or click Left edge to reach CloudPlay UI controls · Double-click to snap window Left"
        aria-label="Reach CloudPlay UI from left edge"
      >
        <div
          className={`h-full w-[2.5px] group-hover:w-1.5 transition-all duration-150 ${edgeAccentIdle}`}
        />
        <span
          className="pointer-events-none absolute left-1.5 top-1/2 -translate-y-1/2 px-1 py-2.5 rounded-r-md bg-[#0E1118]/90 border border-l-0 border-white/15 text-[9px] font-mono uppercase tracking-widest text-[#E5E7EB] opacity-70 group-hover:opacity-100 shadow-lg"
          style={{ writingMode: 'vertical-rl' }}
        >
          UI
        </span>
      </div>

      {/* RIGHT PERIMETER EDGE RAIL */}
      <div
        data-glass-interactive="true"
        data-glass-unlock-hud="true"
        data-glass-edge-rail="true"
        onMouseEnter={() => openEdge('right')}
        onMouseLeave={scheduleClose}
        onClick={(e) => {
          e.stopPropagation();
          openEdge('right', true);
        }}
        onDoubleClick={(e) => void handleEdgeDoubleClick('right', e)}
        className="fixed inset-y-2 right-0 w-2.5 z-[95] group cursor-pointer pointer-events-auto flex items-center justify-end"
        title="Hover or click Right edge to reach CloudPlay UI controls · Double-click to snap window Right"
        aria-label="Reach CloudPlay UI from right edge"
      >
        <div
          className={`h-full w-[2.5px] group-hover:w-1.5 transition-all duration-150 ${edgeAccentIdle}`}
        />
        <span
          className="pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2 px-1 py-2.5 rounded-l-md bg-[#0E1118]/90 border border-r-0 border-white/15 text-[9px] font-mono uppercase tracking-widest text-[#E5E7EB] opacity-70 group-hover:opacity-100 shadow-lg"
          style={{ writingMode: 'vertical-rl' }}
        >
          UI
        </span>
      </div>

      {/* TOP PERIMETER EDGE RAIL */}
      <div
        data-glass-interactive="true"
        data-glass-unlock-hud="true"
        data-glass-edge-rail="true"
        onMouseEnter={() => openEdge('top')}
        onMouseLeave={scheduleClose}
        onClick={(e) => {
          e.stopPropagation();
          openEdge('top', true);
        }}
        onDoubleClick={(e) => void handleEdgeDoubleClick('top', e)}
        className="fixed inset-x-3 top-0 h-2.5 z-[95] group cursor-pointer pointer-events-auto flex justify-center"
        title="Hover or click Top edge to reach CloudPlay UI controls · Double-click to snap window Top"
        aria-label="Reach CloudPlay UI from top edge"
      >
        <div
          className={`w-full h-[2.5px] group-hover:h-1.5 transition-all duration-150 ${edgeAccentIdle}`}
        />
        <span className="pointer-events-none absolute top-1 left-1/2 -translate-x-1/2 px-2.5 py-0.5 rounded-b-md bg-[#0E1118]/90 border border-t-0 border-white/15 text-[9px] font-mono uppercase tracking-wider text-[#E5E7EB] opacity-70 group-hover:opacity-100 shadow-lg whitespace-nowrap">
          {isPassThrough ? 'Pass-Through · Edge Controls' : 'Chameleon · Edge Controls'}
        </span>
      </div>

      {/* BOTTOM PERIMETER EDGE RAIL */}
      <div
        data-glass-interactive="true"
        data-glass-unlock-hud="true"
        data-glass-edge-rail="true"
        onMouseEnter={() => openEdge('bottom')}
        onMouseLeave={scheduleClose}
        onClick={(e) => {
          e.stopPropagation();
          openEdge('bottom', true);
        }}
        onDoubleClick={(e) => void handleEdgeDoubleClick('bottom', e)}
        className="fixed inset-x-3 bottom-0 h-2.5 z-[95] group cursor-pointer pointer-events-auto flex items-end justify-center"
        title="Hover or click Bottom edge to reach CloudPlay UI controls · Double-click to snap window Bottom"
        aria-label="Reach CloudPlay UI from bottom edge"
      >
        <div
          className={`w-full h-[2.5px] group-hover:h-1.5 transition-all duration-150 ${edgeAccentIdle}`}
        />
      </div>

      {/* SLIDE-OUT EDGE CONTROL DOCK (100% interactive even in Pass-Through + Chameleon mode) */}
      {activeEdge && (
        <div
          data-glass-interactive="true"
          data-glass-unlock-hud="true"
          data-glass-edge-rail="true"
          onMouseEnter={clearCloseTimer}
          onMouseLeave={scheduleClose}
          className={`fixed ${dockPositionClass} ${dockWidthClass} z-[98] pointer-events-auto rounded-2xl bg-[#0F131C]/96 border border-[#E08E45]/60 shadow-[0_20px_60px_rgba(0,0,0,0.88)] backdrop-blur-xl p-3 text-xs text-[#F3F4F6] space-y-2.5`}
          role="region"
          aria-label="CloudPlay Edge UI Controls"
        >
          {/* Header Row */}
          <div className="flex items-center justify-between gap-2 border-b border-white/[0.09] pb-2">
            <div className="flex items-center gap-2 min-w-0">
              <SlidersHorizontal className="w-3.5 h-3.5 text-[#E08E45] shrink-0" />
              <span className="font-display font-semibold text-[#F9FAFB] truncate">
                {socialSettings.brandName} · Edge Reach
              </span>
              {isPassThrough && (
                <span className="text-[10px] font-mono uppercase tracking-wider text-[#22D3EE] shrink-0">
                  Pass-Thru
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={closeImmediately}
              className="p-1 rounded-md text-[#9CA3AF] hover:text-white hover:bg-white/[0.08] shrink-0"
              title="Hide edge controls"
              aria-label="Hide edge controls"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Primary Mode & Layout Switcher: Classic, Split, Dual HUD, Full Glass, Full UI */}
          <div className="space-y-1.5">
            <div className="text-[10px] font-mono uppercase tracking-wider text-[#9CA3AF]">
              Layout &amp; Window Mode
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  onSelectLayout('classic', true);
                  closeImmediately();
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                  !compactChameleon && libraryViewLayout === 'classic'
                    ? 'bg-[#E08E45] border-[#E08E45] text-[#0B0C0E]'
                    : 'bg-[#181D29] border-white/12 text-[#E5E7EB] hover:border-[#E08E45]/60 hover:text-white'
                }`}
                title="Switch to Classic layout and unlock UI to configure"
              >
                <LayoutPanelLeft className="w-3.5 h-3.5" />
                <span>Classic</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onSelectLayout('split', true);
                  closeImmediately();
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                  !compactChameleon && libraryViewLayout === 'split'
                    ? 'bg-[#E08E45] border-[#E08E45] text-[#0B0C0E]'
                    : 'bg-[#181D29] border-white/12 text-[#E5E7EB] hover:border-[#E08E45]/60 hover:text-white'
                }`}
                title="Switch to Split layout and unlock UI to configure"
              >
                <LayoutPanelLeft className="w-3.5 h-3.5" />
                <span>Split</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onEnterDualHud();
                  closeImmediately();
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                  compactChameleon
                    ? 'bg-[#E08E45] border-[#E08E45] text-[#0B0C0E]'
                    : 'bg-[#181D29] border-white/12 text-[#E5E7EB] hover:border-[#E08E45]/60 hover:text-white'
                }`}
                title="Switch to Dual HUD movable floating panels"
              >
                <Columns2 className="w-3.5 h-3.5" />
                <span>Dual HUD</span>
              </button>

              {socialSettings.chameleonEnabled && compactChameleon && (
                <button
                  type="button"
                  onClick={() => {
                    onEnterFullGlass();
                    closeImmediately();
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-[#181D29] border border-white/12 text-[#F5CFA0] hover:bg-[#E08E45]/20 hover:border-[#E08E45]/60 transition-colors"
                  title="Show Full Chameleon glass studio view"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Full Glass</span>
                </button>
              )}

              {socialSettings.chameleonEnabled && (
                <button
                  type="button"
                  onClick={() => {
                    onExitChameleon();
                    closeImmediately();
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-[#1E2433] border border-white/15 text-[#F9FAFB] hover:bg-[#E08E45] hover:text-[#0B0C0E] hover:border-[#E08E45] transition-colors"
                  title="Exit Chameleon mode back to standard opaque Full UI"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                  <span>Full UI</span>
                </button>
              )}
            </div>
          </div>

          {/* Pass-Through Toggle + Configure Settings */}
          <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-white/[0.08]">
            <button
              type="button"
              onClick={() => {
                const next = !socialSettings.chameleonClickThrough;
                onUpdateSocialSettings({ chameleonClickThrough: next });
                onNotify?.(
                  next
                    ? 'Pass-Through ON — hover any edge anytime to reach CloudPlay UI'
                    : 'Pass-Through OFF — full CloudPlay UI is now interactive'
                );
              }}
              aria-pressed={isPassThrough}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                isPassThrough
                  ? 'bg-[#22D3EE] border-[#22D3EE] text-[#081018] hover:bg-[#67E8F9]'
                  : 'bg-[#181D29] border-[#22D3EE]/45 text-[#22D3EE] hover:bg-[#22D3EE]/15'
              }`}
              title="Toggle Pass-Through (Alt+Shift+G) — turn off to click directly anywhere inside CloudPlay"
            >
              <MousePointerClick className="w-3.5 h-3.5" />
              <span>{isPassThrough ? 'Pass-Through: On (Click to Unlock UI)' : 'Pass-Through: Off'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onOpenSettings();
                closeImmediately();
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-[#181D29] border border-white/12 text-[#E5E7EB] hover:border-[#E08E45]/60 hover:text-white transition-colors"
              title="Open CloudPlay Settings to configure Chameleon, layouts, audio, and sources"
            >
              <Settings className="w-3.5 h-3.5 text-[#E08E45]" />
              <span>Configure</span>
            </button>
          </div>

          {/* Chameleon Layer & Glass Opacity Controls */}
          {socialSettings.chameleonEnabled && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-white/[0.08]">
              <div className="inline-flex items-center rounded-lg bg-black/55 border border-white/12 p-0.5 text-[11px]">
                {(
                  [
                    ['bottom', 'Behind'],
                    ['top', 'On Top'],
                    ['normal', 'Normal'],
                  ] as Array<[ChameleonLayer, string]>
                ).map(([layer, label]) => (
                  <button
                    key={layer}
                    type="button"
                    onClick={() => onUpdateSocialSettings({ chameleonLayer: layer })}
                    className={`px-2 py-0.5 rounded transition-colors whitespace-nowrap ${
                      socialSettings.chameleonLayer === layer
                        ? 'bg-[#E08E45] text-[#0B0C0E] font-semibold'
                        : 'text-[#D1D5DB] hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <label className="inline-flex items-center gap-1.5 text-[11px] text-[#CBD5E1]">
                <span>Glass</span>
                <input
                  type="range"
                  min={15}
                  max={95}
                  step={1}
                  value={Math.round(socialSettings.chameleonOpacity * 100)}
                  onChange={(e) =>
                    onUpdateSocialSettings({ chameleonOpacity: Number(e.target.value) / 100 })
                  }
                  className="studio-slider w-20"
                  aria-label="Chameleon glass opacity"
                />
              </label>
            </div>
          )}

          {/* Quick Transport Strip */}
          <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-white/[0.08]">
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={onPrev}
                className="p-1.5 rounded-md bg-white/[0.06] hover:bg-white/[0.14] text-[#F3F4F6]"
                aria-label="Previous track"
              >
                <SkipBack className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={onTogglePlayPause}
                className="p-1.5 rounded-md bg-[#E08E45] hover:bg-[#EB9F59] text-[#0B0C0E]"
                aria-label={effectivePlaying ? 'Pause' : 'Play'}
              >
                {effectivePlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 fill-current" />}
              </button>
              <button
                type="button"
                onClick={onNext}
                className="p-1.5 rounded-md bg-white/[0.06] hover:bg-white/[0.14] text-[#F3F4F6]"
                aria-label="Next track"
              >
                <SkipForward className="w-3.5 h-3.5" />
              </button>
            </div>
            <span className="text-[11px] text-[#CBD5E1] truncate flex-1 text-right">
              {currentTrackTitle || 'Double-click any edge to snap window'}
            </span>
          </div>
        </div>
      )}
    </>
  );
}
