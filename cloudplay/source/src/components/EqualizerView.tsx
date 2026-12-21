import { useEffect, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import {
  AudioStateSnapshot,
  EQ_FREQUENCIES,
  EQ_PRESETS,
  EqPresetName,
  IAudioEngine,
} from '../audio/types';

interface EqualizerViewProps {
  audio: IAudioEngine;
  snapshot: AudioStateSnapshot;
  onEqBandChange: (index: number, db: number) => void;
  onPresetSelect: (preset: EqPresetName) => void;
  onVolumeChange: (val: number) => void;
  onCrossfadeToggle: (enabled: boolean) => void;
  onCrossfadeSecondsChange: (sec: number) => void;
}

function formatFreq(hz: number): string {
  return hz >= 1000 ? `${hz / 1000}k` : `${hz}`;
}

export function EqualizerView({
  audio,
  snapshot,
  onEqBandChange,
  onPresetSelect,
  onVolumeChange,
  onCrossfadeToggle,
  onCrossfadeSecondsChange,
}: EqualizerViewProps) {
  const [meter, setMeter] = useState({ rms: 0, peak: 0 });
  const freqBufRef = useRef(new Uint8Array(new ArrayBuffer(1024)));
  const waveBufRef = useRef(new Uint8Array(new ArrayBuffer(1024)));

  useEffect(() => {
    let active = true;
    let paused = document.hidden;
    let raf = 0;
    const loop = () => {
      if (!active || paused || document.hidden) return;
      try {
        const res = audio.getAnalysis(freqBufRef.current, waveBufRef.current);
        setMeter({ rms: res.rms, peak: res.peak });
      } catch {
        // Ignore transient AudioContext suspension during window switches
      }
      raf = requestAnimationFrame(loop);
    };
    const pause = () => {
      paused = true;
      cancelAnimationFrame(raf);
    };
    const resume = () => {
      if (!active || document.hidden) return;
      paused = false;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(loop);
    };
    const onVisibility = () => {
      if (document.hidden) pause();
      else resume();
    };
    const onFocus = () => {
      if (active && !document.hidden && paused) {
        resume();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', onFocus);
    if (!paused) {
      raf = requestAnimationFrame(loop);
    }
    return () => {
      active = false;
      cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', onFocus);
    };
  }, [audio]);

  const rmsPct = Math.min(100, Math.round(meter.rms * 240));
  const peakPct = Math.min(100, Math.round(meter.peak * 110));

  return (
    <div className="flex-1 min-h-0 overflow-y-auto px-8 py-7">
      <div className="max-w-5xl mx-auto space-y-8">
        {/* Header */}
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/[0.07] pb-5">
          <div>
            <h1 className="text-2xl font-display font-semibold tracking-tight text-[#F3F4F6]">
              10-Band Parametric Equalizer &amp; Mixer
            </h1>
            <p className="text-sm text-[#9CA3AF] mt-1">
              All local and cloud audio streams pass through CloudPlay&apos;s unified Web Audio DSP chain.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onPresetSelect('flat')}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium bg-[#171A21] border border-white/10 text-[#D1D5DB] hover:text-white hover:border-white/20 transition-colors whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Flat</span>
          </button>
        </div>

        {/* Presets Bar */}
        <div className="flex flex-wrap items-center gap-2">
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
                className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                  isMatch
                    ? 'bg-[#E08E45] text-[#0B0C0E] font-semibold'
                    : 'bg-[#131519] border border-white/[0.08] text-[#9CA3AF] hover:text-[#F3F4F6]'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        {/* 10-Band Fader Console */}
        <div className="rounded-xl bg-[#111318] border border-white/[0.08] p-6">
          <div className="flex items-center justify-between text-xs text-[#6B7280] font-mono tabular-nums mb-5">
            <span>+12.0 dB</span>
            <span>0.0 dB Unity Reference</span>
            <span>-12.0 dB</span>
          </div>

          <div className="grid grid-cols-10 gap-2 items-center">
            {EQ_FREQUENCIES.map((freq, idx) => {
              const gain = snapshot.eqGains[idx] ?? 0;
              return (
                <div key={freq} className="flex flex-col items-center gap-3">
                  <span
                    className={`text-xs font-mono tabular-nums ${
                      Math.abs(gain) > 0.1 ? 'text-[#E08E45]' : 'text-[#6B7280]'
                    }`}
                  >
                    {gain > 0 ? `+${gain.toFixed(1)}` : gain.toFixed(1)}
                  </span>

                  <div className="relative flex items-center justify-center py-1">
                    {/* Unity 0dB hairline */}
                    <div
                      className="pointer-events-none absolute left-1/2 -translate-x-1/2 w-7 h-px bg-white/15"
                      aria-hidden="true"
                    />
                    <input
                      type="range"
                      min={-12}
                      max={12}
                      step={0.5}
                      value={gain}
                      aria-label={`${formatFreq(freq)} Hz EQ band`}
                      onChange={(e) => onEqBandChange(idx, parseFloat(e.target.value))}
                      className="eq-fader"
                    />
                  </div>

                  <span className="text-xs font-mono text-[#9CA3AF] tabular-nums">
                    {formatFreq(freq)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Master Output & Dual-Deck Crossfade Calibration */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Master Output & Live Signal Metering */}
          <div className="rounded-xl bg-[#111318] border border-white/[0.08] p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-display font-semibold text-[#F3F4F6]">
                Master Output Stage
              </h2>
              <span className="text-xs font-mono tabular-nums text-[#E08E45]">
                {Math.round(snapshot.volume * 100)}%
              </span>
            </div>

            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(snapshot.volume * 100)}
              onChange={(e) => onVolumeChange(Number(e.target.value) / 100)}
              className="studio-slider w-full"
              aria-label="Master Volume"
            />

            <div className="space-y-2.5 pt-2">
              <div>
                <div className="flex justify-between text-xs text-[#9CA3AF] mb-1">
                  <span>RMS Level</span>
                  <span className="font-mono tabular-nums">{rmsPct}%</span>
                </div>
                <div className="h-2 rounded-full bg-[#0B0C0E] overflow-hidden border border-white/[0.05]">
                  <div
                    className="h-full bg-[#E08E45] transition-[width] duration-75"
                    style={{ width: `${rmsPct}%` }}
                  />
                </div>
              </div>
              <div>
                <div className="flex justify-between text-xs text-[#9CA3AF] mb-1">
                  <span>Peak Headroom</span>
                  <span className="font-mono tabular-nums">{peakPct}%</span>
                </div>
                <div className="h-2 rounded-full bg-[#0B0C0E] overflow-hidden border border-white/[0.05]">
                  <div
                    className={`h-full transition-[width] duration-75 ${
                      peakPct > 88 ? 'bg-red-500' : 'bg-[#94A3B8]'
                    }`}
                    style={{ width: `${peakPct}%` }}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Dual-Deck Crossfade Engine */}
          <div className="rounded-xl bg-[#111318] border border-white/[0.08] p-6 space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-display font-semibold text-[#F3F4F6]">
                  Dual-Deck Equal-Power Crossfade
                </h2>
                <p className="text-xs text-[#9CA3AF] mt-0.5">
                  Sinusoidal constant-power transitions across any two sources.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onCrossfadeToggle(!snapshot.crossfadeEnabled)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  snapshot.crossfadeEnabled
                    ? 'bg-[#E08E45] text-[#0B0C0E] font-semibold'
                    : 'bg-[#1B1F27] text-[#9CA3AF]'
                }`}
              >
                {snapshot.crossfadeEnabled ? 'Enabled' : 'Bypassed'}
              </button>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#9CA3AF]">Transition Window</span>
                <span className="font-mono tabular-nums text-[#F3F4F6]">
                  {snapshot.crossfadeSeconds <= 0 ? 'Instant (0s)' : `${snapshot.crossfadeSeconds}s`}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={15}
                step={0.25}
                value={snapshot.crossfadeSeconds}
                onChange={(e) => onCrossfadeSecondsChange(Number(e.target.value))}
                className="studio-slider w-full"
                aria-label="Crossfade Duration"
              />
              <div className="flex justify-between text-[11px] font-mono text-[#6B7280] tabular-nums">
                <span>0s</span>
                <span>0.5s</span>
                <span>6s</span>
                <span>15s</span>
              </div>
            </div>

            <div className="pt-2 border-t border-white/[0.06] flex items-center justify-between text-xs text-[#9CA3AF]">
              <span>Active Deck</span>
              <span className="font-mono text-[#F3F4F6]">
                Deck {snapshot.activeDeck}
                {snapshot.isCrossfading ? ' · Crossfading' : ''}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
