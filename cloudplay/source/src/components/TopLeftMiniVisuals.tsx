import { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Maximize2,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Waves,
  X,
} from 'lucide-react';
import { WebAudioEngine } from '../audio/engine';
import { Track } from '../sources/types';

export type VisualStemView = 'all' | 'bass' | 'pulse' | 'air';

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
  onTogglePlayPause: () => void;
  onPrev: () => void;
  onNext: () => void;
  onFullscreenChange?: (open: boolean) => void;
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
  onTogglePlayPause,
  onPrev,
  onNext,
  onFullscreenChange,
}: TopLeftMiniVisualsProps) {
  const [enabled, setEnabled] = useState(true);
  const [fullscreen, setFullscreen] = useState(false);
  const [stemIdx, setStemIdx] = useState(0);
  const [stemMeters, setStemMeters] = useState({ bass: 0, pulse: 0, air: 0 });
  const miniCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fullCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const lastTrackIdRef = useRef<string | null>(null);

  // Auto-engage visuals when the user chooses a song (unless they turned it off mid-track)
  useEffect(() => {
    if (currentTrack?.id && currentTrack.id !== lastTrackIdRef.current) {
      lastTrackIdRef.current = currentTrack.id;
      setEnabled(true);
    }
  }, [currentTrack?.id]);

  useEffect(() => {
    onFullscreenChange?.(fullscreen);
  }, [fullscreen, onFullscreenChange]);

  // Keyboard navigation in Full-Screen Stem Navigator
  useEffect(() => {
    if (!fullscreen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setFullscreen(false);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setStemIdx((i) => (i + 1) % STEM_VIEWS.length);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setStemIdx((i) => (i - 1 + STEM_VIEWS.length) % STEM_VIEWS.length);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [fullscreen]);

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
          // Gentle reactive idle breath when a song is loaded/chosen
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

  // Full-Screen Reactive Stem Canvas Renderer
  useEffect(() => {
    if (!fullscreen) return;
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
    window.addEventListener('resize', resize);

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

      // Subtle motion trail clear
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
      if (frameCount % 6 === 0) {
        setStemMeters({ bass: bassE, pulse: pulseE, air: airE });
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
      const baseR = minDim * (0.19 + focusEnergy * 0.11);
      const grad = ctx.createRadialGradient(cx, cy, baseR * 0.1, cx, cy, baseR * 2.4);
      grad.addColorStop(0, `${stemColor}44`);
      grad.addColorStop(0.5, `${stemColor}14`);
      grad.addColorStop(1, 'transparent');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, baseR * 2.4, 0, Math.PI * 2);
      ctx.fill();

      // Concentric stem spectrum ring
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
        const barLen = 14 + val * minDim * 0.24;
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

      // Live stem waveform ribbon across bottom third
      ctx.beginPath();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = stemColor;
      const samples = 160;
      const waveY = h * 0.8;
      for (let i = 0; i < samples; i++) {
        const x = (i / (samples - 1)) * w;
        const wIdx = Math.floor((i / samples) * (wave.length - 1));
        const normalized = hasSignal
          ? (wave[wIdx] - 128) / 128
          : Math.sin(phase * 3 + i * 0.16) * focusEnergy * 0.65;
        const amp = activeStem.id === 'bass' ? 88 : activeStem.id === 'air' ? 46 : 66;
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
      window.removeEventListener('resize', resize);
    };
  }, [fullscreen, engine, playing, stemIdx]);

  const activeStem = STEM_VIEWS[stemIdx];

  return (
    <>
      {/* Compact Top-Left Mini Visuals Window */}
      <div
        className="flex items-center gap-1 rounded-lg bg-[#0B0C0E]/90 border border-white/12 px-1 py-0.5 shrink-0 shadow-inner"
        title={
          enabled
            ? 'Mini Visuals active — tap canvas to open Full-Screen Stem Navigator'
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
            setFullscreen(true);
          }}
          className="group relative rounded overflow-hidden bg-[#07090D] border border-white/[0.08] hover:border-[#E08E45]/60 transition-colors flex items-center"
          aria-label="Open full-screen stem visuals"
          title="Tap for Full-Screen Visuals & Stem Navigator"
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

      {/* Full-Screen Stem Navigator Overlay */}
      {fullscreen && (
        <div
          className="fixed inset-0 z-[80] bg-[#07090D] flex flex-col overflow-hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Full-Screen Stem Visuals"
        >
          {/* Top Bar */}
          <div className="px-5 py-3.5 border-b border-white/10 bg-black/50 backdrop-blur-md flex items-center justify-between gap-4 z-10">
            <div className="flex items-center gap-3 min-w-0">
              <Waves className="w-4 h-4 text-[#E08E45] shrink-0" />
              <div className="min-w-0">
                <div className="text-sm font-display font-semibold text-[#F3F4F6] truncate">
                  {currentTrack ? currentTrack.title : 'Live Reactive Visuals'}
                </div>
                <div className="text-[11px] text-[#9CA3AF] truncate">
                  {currentTrack ? `${currentTrack.artist} · ${currentTrack.album}` : 'Select a song to drive live stem analysis'}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onPrev}
                className="p-2 rounded-lg bg-white/[0.06] text-[#D1D5DB] hover:text-white hover:bg-white/12 transition-colors"
                aria-label="Previous track"
              >
                <SkipBack className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onTogglePlayPause}
                className="w-9 h-9 rounded-full bg-[#E08E45] hover:bg-[#EB9F59] text-[#0B0C0E] flex items-center justify-center transition-colors"
                aria-label={playing ? 'Pause' : 'Play'}
              >
                {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
              </button>
              <button
                type="button"
                onClick={onNext}
                className="p-2 rounded-lg bg-white/[0.06] text-[#D1D5DB] hover:text-white hover:bg-white/12 transition-colors"
                aria-label="Next track"
              >
                <SkipForward className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setFullscreen(false)}
                className="ml-2 px-3 py-1.5 rounded-lg bg-white/[0.08] border border-white/15 text-xs font-medium text-[#F3F4F6] hover:bg-white/15 inline-flex items-center gap-1.5"
                aria-label="Exit full-screen visuals"
              >
                <X className="w-3.5 h-3.5" />
                <span>Exit</span>
              </button>
            </div>
          </div>

          {/* Reactive Full-Screen Stage */}
          <div className="relative flex-1 min-h-0">
            <canvas ref={fullCanvasRef} className="w-full h-full block" />

            {/* Stem Prev / Next Side Arrows */}
            <button
              type="button"
              onClick={() => setStemIdx((i) => (i - 1 + STEM_VIEWS.length) % STEM_VIEWS.length)}
              className="absolute left-4 top-1/2 -translate-y-1/2 p-2.5 rounded-full bg-black/55 border border-white/15 text-white hover:border-[#E08E45] hover:bg-black/75 transition-colors"
              aria-label="Previous stem view"
              title="Previous Stem (Left Arrow)"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => setStemIdx((i) => (i + 1) % STEM_VIEWS.length)}
              className="absolute right-4 top-1/2 -translate-y-1/2 p-2.5 rounded-full bg-black/55 border border-white/15 text-white hover:border-[#E08E45] hover:bg-black/75 transition-colors"
              aria-label="Next stem view"
              title="Next Stem (Right Arrow)"
            >
              <ChevronRight className="w-5 h-5" />
            </button>

            {/* Active Stem Overlay Title */}
            <div className="absolute top-5 left-1/2 -translate-x-1/2 text-center pointer-events-none">
              <div
                className="text-xs font-mono uppercase tracking-[0.2em]"
                style={{ color: activeStem.color }}
              >
                {activeStem.bandLabel}
              </div>
              <div className="text-xl sm:text-2xl font-display font-bold text-white mt-0.5">
                {activeStem.label}
              </div>
              <div className="text-xs text-[#9CA3AF] mt-1">{activeStem.desc}</div>
            </div>
          </div>

          {/* Stem Navigator Footer */}
          <div className="px-5 py-3.5 border-t border-white/10 bg-black/65 backdrop-blur-md flex flex-wrap items-center justify-between gap-4 z-10">
            <div className="flex items-center gap-1.5 flex-wrap">
              {STEM_VIEWS.map((stem, idx) => {
                const selected = idx === stemIdx;
                return (
                  <button
                    key={stem.id}
                    type="button"
                    onClick={() => setStemIdx(idx)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                      selected
                        ? 'bg-[#E08E45] border-[#E08E45] text-[#0B0C0E] font-semibold'
                        : 'bg-white/[0.05] border-white/10 text-[#D1D5DB] hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    {stem.label}
                  </button>
                );
              })}
            </div>

            {/* Live 3-Stem Energy Readout */}
            <div className="flex items-center gap-4 text-[11px] font-mono tabular-nums text-[#D1D5DB]">
              <div className="flex items-center gap-1.5">
                <span className="text-[#F97316]">BASS</span>
                <div className="w-16 h-1.5 rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full bg-[#F97316] transition-[width] duration-75"
                    style={{ width: `${Math.round(stemMeters.bass * 100)}%` }}
                  />
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-[#2DD4BF]">PULSE</span>
                <div className="w-16 h-1.5 rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full bg-[#2DD4BF] transition-[width] duration-75"
                    style={{ width: `${Math.round(stemMeters.pulse * 100)}%` }}
                  />
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-[#C084FC]">AIR</span>
                <div className="w-16 h-1.5 rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full bg-[#C084FC] transition-[width] duration-75"
                    style={{ width: `${Math.round(stemMeters.air * 100)}%` }}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
