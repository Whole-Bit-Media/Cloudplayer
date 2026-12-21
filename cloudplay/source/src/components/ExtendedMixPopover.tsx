import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  Gauge,
  GripHorizontal,
  Lock,
  LockOpen,
  Music2,
  RotateCcw,
  Sliders,
  Volume2,
  X,
} from 'lucide-react';
import {
  AudioStateSnapshot,
  EQ_FREQUENCIES,
  EQ_PRESETS,
  EqPresetName,
} from '../audio/types';

interface ExtendedMixPopoverProps {
  open: boolean;
  onClose: () => void;
  snapshot: AudioStateSnapshot;
  onEqBandChange: (index: number, db: number) => void;
  onPresetSelect: (preset: EqPresetName) => void;
  onVolumeChange: (val: number) => void;
  onCrossfadeToggle: (enabled: boolean) => void;
  onCrossfadeSecondsChange: (sec: number) => void;
  onSpeedChange: (speed: number) => void;
  onToneShiftChange: (tone: number) => void;
  onPreserveToneToggle: (preserve: boolean) => void;
  onAutoBeatMatchToggle: (enabled: boolean) => void;
  onTargetBpmChange: (bpm: number) => void;
  onResetMixdown: () => void;
}

function formatFreq(hz: number): string {
  return hz >= 1000 ? `${hz / 1000}k` : `${hz}`;
}

export function ExtendedMixPopover({
  open,
  onClose,
  snapshot,
  onEqBandChange,
  onPresetSelect,
  onVolumeChange,
  onCrossfadeToggle,
  onCrossfadeSecondsChange,
  onSpeedChange,
  onToneShiftChange,
  onPreserveToneToggle,
  onAutoBeatMatchToggle,
  onTargetBpmChange,
  onResetMixdown,
}: ExtendedMixPopoverProps) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const dragStateRef = useRef<{
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

  // Close on Escape
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  // Keep dragged position inside viewport on resize
  useEffect(() => {
    if (!open || !pos) return;
    const onResize = () => {
      const panel = panelRef.current;
      const w = panel?.offsetWidth ?? 560;
      const h = panel?.offsetHeight ?? 480;
      setPos((prev) =>
        prev
          ? {
              x: Math.max(8, Math.min(window.innerWidth - w - 8, prev.x)),
              y: Math.max(8, Math.min(window.innerHeight - h - 8, prev.y)),
            }
          : null
      );
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [open, pos]);

  if (!open) return null;

  const handleHeaderPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement)?.closest('button')) return;
    const panel = panelRef.current;
    if (!panel) return;
    const rect = panel.getBoundingClientRect();
    dragStateRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: rect.left,
      origY: rect.top,
    };

    const onMove = (ev: PointerEvent) => {
      const st = dragStateRef.current;
      if (!st) return;
      const w = panel.offsetWidth || 560;
      const h = panel.offsetHeight || 480;
      const nextX = Math.max(8, Math.min(window.innerWidth - w - 8, st.origX + (ev.clientX - st.startX)));
      const nextY = Math.max(8, Math.min(window.innerHeight - h - 8, st.origY + (ev.clientY - st.startY)));
      setPos({ x: nextX, y: nextY });
    };

    const onUp = () => {
      dragStateRef.current = null;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const toneLocked = snapshot.preserveTone || snapshot.autoBeatMatch;

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-label="Extended Mixdown"
      style={
        pos
          ? { left: `${pos.x}px`, top: `${pos.y}px` }
          : undefined
      }
      className={`fixed z-50 w-[min(640px,calc(100vw-20px))] max-h-[calc(100vh-108px)] flex flex-col rounded-xl bg-[#111318] border border-white/12 shadow-[0_24px_64px_rgba(0,0,0,0.72)] overflow-hidden ${
        pos ? '' : 'bottom-24 left-1/2 -translate-x-1/2'
      }`}
    >
      {/* Draggable Studio Header */}
      <div
        onPointerDown={handleHeaderPointerDown}
        className="px-4 py-2.5 bg-[#151821] border-b border-white/[0.08] flex items-center justify-between gap-3 cursor-grab active:cursor-grabbing select-none shrink-0"
      >
        <div className="flex items-center gap-2 min-w-0">
          <GripHorizontal className="w-4 h-4 text-[#6B7280] shrink-0" />
          <Sliders className="w-4 h-4 text-[#E08E45] shrink-0" />
          <span className="text-xs font-display font-semibold text-[#F3F4F6] whitespace-nowrap">
            Extended Mixdown
          </span>
          <span className="hidden sm:inline-flex items-center gap-1.5 text-[11px] font-mono tabular-nums text-[#9CA3AF] pl-2 border-l border-white/10 truncate">
            <span>{snapshot.detectedBpm ? `${snapshot.detectedBpm} BPM` : 'BPM —'}</span>
            <span className="text-[#4B5563]">·</span>
            <span className={Math.abs(snapshot.effectivePlaybackRate - 1) > 0.01 ? 'text-[#E08E45]' : ''}>
              {snapshot.effectivePlaybackRate.toFixed(2)}×
            </span>
            <span className="text-[#4B5563]">·</span>
            <span className={toneLocked ? 'text-emerald-400' : 'text-amber-300'}>
              {toneLocked ? 'Key Lock' : 'Vinyl Pitch'}
            </span>
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onResetMixdown}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#1D212B] border border-white/10 text-[11px] font-medium text-[#D1D5DB] hover:text-white hover:border-[#E08E45]/60 transition-colors whitespace-nowrap"
            title="Reset Speed, Tone, Auto Beat Match, 10-Band EQ, Volume, and Crossfade to defaults"
          >
            <RotateCcw className="w-3 h-3 text-[#E08E45]" />
            <span>Reset</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-md text-[#9CA3AF] hover:text-white hover:bg-white/10 transition-colors"
            aria-label="Close Extended Mixdown"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="overflow-y-auto px-4 py-3.5 space-y-4 text-xs">
        {/* Section 1: Speed, Tone & Auto Beat Match */}
        <div className="rounded-lg bg-[#0B0C0E] border border-white/[0.07] p-3 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {/* Speed Control */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-medium text-[#D1D5DB]">
                  <Gauge className="w-3.5 h-3.5 text-[#E08E45]" />
                  <span>Speed</span>
                </span>
                <span className="font-mono tabular-nums text-[#E08E45]">
                  {snapshot.playbackSpeed.toFixed(2)}×
                </span>
              </div>
              <input
                type="range"
                min={0.5}
                max={2.0}
                step={0.01}
                value={snapshot.playbackSpeed}
                onChange={(e) => onSpeedChange(parseFloat(e.target.value))}
                aria-label="Playback speed"
                className="studio-slider w-full"
              />
              <div className="flex items-center justify-between gap-1 pt-0.5">
                {[0.75, 0.9, 1.0, 1.15, 1.25, 1.5].map((spd) => (
                  <button
                    key={spd}
                    type="button"
                    onClick={() => onSpeedChange(spd)}
                    className={`px-1.5 py-0.5 rounded font-mono text-[10px] tabular-nums transition-colors ${
                      Math.abs(snapshot.playbackSpeed - spd) < 0.01
                        ? 'bg-[#E08E45] text-[#0B0C0E] font-semibold'
                        : 'bg-[#161922] text-[#9CA3AF] hover:text-[#F3F4F6]'
                    }`}
                  >
                    {spd.toFixed(2)}×
                  </button>
                ))}
              </div>
            </div>

            {/* Tone & Key Lock Control */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-medium text-[#D1D5DB]">
                  <Music2 className="w-3.5 h-3.5 text-[#E08E45]" />
                  <span>Tone</span>
                </span>
                <div className="flex items-center gap-1.5">
                  <span className="font-mono tabular-nums text-[#E08E45]">
                    {snapshot.toneShift > 0
                      ? `+${snapshot.toneShift.toFixed(1)}`
                      : snapshot.toneShift.toFixed(1)}
                  </span>
                  <button
                    type="button"
                    onClick={() => onPreserveToneToggle(!snapshot.preserveTone)}
                    disabled={snapshot.autoBeatMatch}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium transition-colors whitespace-nowrap ${
                      toneLocked
                        ? 'bg-emerald-500/20 border border-emerald-400/50 text-emerald-300'
                        : 'bg-[#161922] border border-white/10 text-[#9CA3AF] hover:text-white'
                    } disabled:opacity-90`}
                    title={
                      snapshot.autoBeatMatch
                        ? 'Key Lock stays engaged during Auto Beat Match so songs keep their original tone'
                        : 'Keep original song pitch/tone when changing playback speed'
                    }
                  >
                    {toneLocked ? <Lock className="w-2.5 h-2.5" /> : <LockOpen className="w-2.5 h-2.5" />}
                    <span>Keep Tone</span>
                  </button>
                </div>
              </div>
              <input
                type="range"
                min={-12}
                max={12}
                step={0.5}
                value={snapshot.toneShift}
                onChange={(e) => onToneShiftChange(parseFloat(e.target.value))}
                aria-label="Tone shift"
                className="studio-slider w-full"
              />
              <div className="flex items-center justify-between text-[10px] text-[#6B7280] font-mono">
                <span>Warm -12</span>
                <button
                  type="button"
                  onClick={() => onToneShiftChange(0)}
                  className="text-[#9CA3AF] hover:text-[#E08E45]"
                >
                  Center 0
                </button>
                <span>Bright +12</span>
              </div>
            </div>
          </div>

          {/* Auto Beat Match Row */}
          <div className="pt-2.5 border-t border-white/[0.06] space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onAutoBeatMatchToggle(!snapshot.autoBeatMatch)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap ${
                    snapshot.autoBeatMatch
                      ? 'bg-[#E08E45] text-[#0B0C0E]'
                      : 'bg-[#171B24] border border-white/10 text-[#D1D5DB] hover:border-[#E08E45]/60'
                  }`}
                >
                  <Activity className="w-3.5 h-3.5" />
                  <span>Auto Beat Match: {snapshot.autoBeatMatch ? 'ON' : 'OFF'}</span>
                </button>
                <span className="text-[11px] text-[#9CA3AF]">
                  {snapshot.detectedBpm
                    ? `Track: ${snapshot.detectedBpm} BPM`
                    : 'Listening for tempo…'}
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                {snapshot.detectedBpm && (
                  <button
                    type="button"
                    onClick={() => onTargetBpmChange(snapshot.detectedBpm!)}
                    className="px-2 py-0.5 rounded bg-[#171B24] border border-white/10 text-[10px] font-mono text-[#D1D5DB] hover:text-[#E08E45] hover:border-[#E08E45]/50 whitespace-nowrap"
                    title="Set Target BPM to current song's detected BPM"
                  >
                    Sync {snapshot.detectedBpm}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onTargetBpmChange(Math.max(60, snapshot.targetBpm - 1))}
                  className="px-1.5 py-0.5 rounded bg-[#171B24] text-[#D1D5DB] hover:text-white font-mono text-[11px]"
                  aria-label="Decrease target BPM"
                >
                  −
                </button>
                <span className="font-mono tabular-nums text-[#E08E45] w-16 text-center font-semibold">
                  {snapshot.targetBpm} BPM
                </span>
                <button
                  type="button"
                  onClick={() => onTargetBpmChange(Math.min(200, snapshot.targetBpm + 1))}
                  className="px-1.5 py-0.5 rounded bg-[#171B24] text-[#D1D5DB] hover:text-white font-mono text-[11px]"
                  aria-label="Increase target BPM"
                >
                  +
                </button>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <span className="text-[10px] font-mono text-[#6B7280] whitespace-nowrap">Target BPM</span>
              <input
                type="range"
                min={60}
                max={200}
                step={1}
                value={snapshot.targetBpm}
                onChange={(e) => onTargetBpmChange(Number(e.target.value))}
                aria-label="Target BPM for Auto Beat Match"
                className="studio-slider flex-1"
              />
            </div>

            <div className="text-[11px] text-[#6B7280] leading-snug">
              Matches incoming songs at different tempos to {snapshot.targetBpm} BPM while keeping each song&apos;s original tone locked.
            </div>
          </div>
        </div>

        {/* Section 2: Live 10-Band Parametric EQ */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-display font-semibold text-[#D1D5DB]">
              <Sliders className="w-3.5 h-3.5 text-[#E08E45]" />
              <span>10-Band Parametric EQ</span>
            </span>

            <div className="flex flex-wrap items-center gap-1">
              {(Object.keys(EQ_PRESETS) as EqPresetName[]).map((key) => {
                const preset = EQ_PRESETS[key];
                const isMatch = preset.gains.every(
                  (g, idx) => Math.abs((snapshot.eqGains[idx] ?? 0) - g) < 0.25
                );
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => onPresetSelect(key)}
                    className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors whitespace-nowrap ${
                      isMatch
                        ? 'bg-[#E08E45] text-[#0B0C0E] font-semibold'
                        : 'bg-[#171A21] text-[#9CA3AF] hover:text-[#F3F4F6]'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="overflow-x-auto no-scrollbar bg-[#0B0C0E] rounded-lg border border-white/[0.06] px-2.5 py-2.5">
            <div className="grid grid-cols-10 gap-1.5 items-center min-w-[320px]">
              {EQ_FREQUENCIES.map((freq, idx) => {
                const gain = snapshot.eqGains[idx] ?? 0;
                return (
                  <div key={freq} className="flex flex-col items-center gap-1">
                    <span
                      className={`text-[10px] font-mono tabular-nums ${
                        Math.abs(gain) > 0.1 ? 'text-[#E08E45]' : 'text-[#6B7280]'
                      }`}
                    >
                      {gain > 0 ? `+${gain.toFixed(0)}` : gain.toFixed(0)}
                    </span>
                    <input
                      type="range"
                      min={-12}
                      max={12}
                      step={0.5}
                      value={gain}
                      aria-label={`${formatFreq(freq)} Hz EQ band`}
                      onChange={(e) => onEqBandChange(idx, parseFloat(e.target.value))}
                      className="eq-fader !h-20"
                    />
                    <span className="text-[10px] font-mono text-[#9CA3AF] tabular-nums">
                      {formatFreq(freq)}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Section 3: Master Output & Crossfade */}
        <div className="rounded-lg bg-[#0B0C0E] border border-white/[0.06] px-3 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <label className="flex items-center gap-2.5 flex-1 min-w-[200px]">
            <Volume2 className="w-3.5 h-3.5 text-[#E08E45] shrink-0" />
            <span className="text-[#9CA3AF] whitespace-nowrap">Master</span>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(snapshot.volume * 100)}
              onChange={(e) => onVolumeChange(Number(e.target.value) / 100)}
              className="studio-slider flex-1"
            />
            <span className="font-mono tabular-nums text-[#E08E45] w-9 text-right">
              {Math.round(snapshot.volume * 100)}%
            </span>
          </label>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onCrossfadeToggle(!snapshot.crossfadeEnabled)}
              className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors whitespace-nowrap ${
                snapshot.crossfadeEnabled
                  ? 'bg-[#E08E45] text-[#0B0C0E] font-semibold'
                  : 'bg-[#1B1F27] text-[#9CA3AF]'
              }`}
            >
              Crossfade: {snapshot.crossfadeEnabled ? 'On' : 'Off'}
            </button>
            <input
              type="range"
              min={0}
              max={15}
              step={0.25}
              value={snapshot.crossfadeSeconds}
              onChange={(e) => onCrossfadeSecondsChange(Number(e.target.value))}
              className="studio-slider w-20"
              aria-label="Crossfade seconds"
            />
            <span className="font-mono tabular-nums text-[#9CA3AF] w-10 text-right">
              {snapshot.crossfadeSeconds <= 0 ? '0s' : `${snapshot.crossfadeSeconds}s`}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
