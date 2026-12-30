import React, { useEffect, useRef, useState } from 'react';
import { TrendingDown } from 'lucide-react';

interface BottomLeftFadeButtonProps {
  /** Last known positive fade duration in seconds */
  fadeSeconds: number;
  /** Whether music or primary video audio is currently playing */
  isPlaying: boolean;
  /** Whether there is any active loaded track that can be faded/stopped */
  hasActiveTrack: boolean;
  /** Whether compact/chameleon mode is hiding the mobile bottom nav bar */
  compactMode?: boolean;
  /** Invokes fade-out and stop using the last known fade time; returns actual fade seconds */
  onFadeOutStop: () => number;
}

/**
 * Compact always-reachable Fade-Out & Stop button anchored bottom-left across all UI modes
 * (Classic, Split, Glass, Chameleon, Reduced Chameleon, Pass-Through, and Fullscreen).
 * Smoothly fades out and stops active playback using the default / last-known fade duration.
 */
export const BottomLeftFadeButton: React.FC<BottomLeftFadeButtonProps> = ({
  fadeSeconds,
  isPlaying,
  hasActiveTrack,
  compactMode = false,
  onFadeOutStop,
}) => {
  const [fadingActive, setFadingActive] = useState(false);
  const [fadeProgress, setFadeProgress] = useState(0);
  const timerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const handleClick = () => {
    if (fadingActive || (!hasActiveTrack && !isPlaying)) return;
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    const durSec = onFadeOutStop();
    const totalMs = Math.max(250, Math.round(durSec * 1000));
    const startedAt = performance.now();
    setFadingActive(true);
    setFadeProgress(0);

    const tick = (now: number) => {
      const pct = Math.min(1, (now - startedAt) / totalMs);
      setFadeProgress(pct);
      if (pct < 1) {
        rafRef.current = window.requestAnimationFrame(tick);
      } else {
        rafRef.current = null;
      }
    };
    rafRef.current = window.requestAnimationFrame(tick);

    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      setFadingActive(false);
      setFadeProgress(0);
    }, totalMs + 120);
  };

  const formattedSec = Number.isInteger(fadeSeconds)
    ? `${fadeSeconds}s`
    : `${Number(fadeSeconds.toFixed(1))}s`;

  const disabled = !isPlaying && !hasActiveTrack && !fadingActive;

  return (
    <button
      type="button"
      data-glass-interactive="true"
      onClick={handleClick}
      disabled={disabled}
      title={
        fadingActive
          ? `Fading out & stopping (${formattedSec})…`
          : isPlaying
            ? `Fade out & stop music (${formattedSec})`
            : hasActiveTrack
              ? `Stop track with ${formattedSec} fade`
              : `Fade Out & Stop (${formattedSec}) — play a track to use`
      }
      aria-label={`Fade out and stop music over ${formattedSec}`}
      className={`fixed ${
        compactMode ? 'bottom-2 left-2' : 'bottom-[118px] left-2 md:bottom-2 md:left-2'
      } z-[78] h-7 px-2.5 rounded-full overflow-hidden select-none inline-flex items-center gap-1.5 text-[11px] font-medium backdrop-blur-md border transition-all duration-150 ${
        fadingActive
          ? 'bg-[#2B1D0E]/95 border-[#E08E45] text-[#FDE6C4] shadow-[0_0_18px_rgba(224,142,69,0.5)] cursor-wait'
          : isPlaying
            ? 'bg-[#10141F]/92 border-[#E08E45]/55 text-[#F3F4F6] hover:bg-[#192030]/95 hover:border-[#E08E45] hover:text-white shadow-[0_6px_18px_rgba(0,0,0,0.68)] cursor-pointer active:scale-95'
            : hasActiveTrack
              ? 'bg-[#10141F]/84 border-white/15 text-[#D1D5DB] hover:border-[#E08E45]/50 hover:text-white shadow-[0_4px_14px_rgba(0,0,0,0.55)] cursor-pointer'
              : 'bg-[#0D1017]/65 border-white/[0.08] text-[#6B7280] opacity-65 cursor-not-allowed'
      }`}
    >
      {fadingActive && (
        <span
          aria-hidden="true"
          className="absolute inset-y-0 left-0 bg-[#E08E45]/30 pointer-events-none"
          style={{ width: `${Math.round((1 - fadeProgress) * 100)}%` }}
        />
      )}
      <TrendingDown
        className={`w-3.5 h-3.5 shrink-0 relative z-10 ${
          fadingActive
            ? 'text-[#E08E45] animate-pulse'
            : isPlaying
              ? 'text-[#E08E45]'
              : 'text-[#9CA3AF]'
        }`}
      />
      <span className="relative z-10 leading-none tracking-tight">
        {fadingActive ? 'Fading…' : 'Fade'}
      </span>
      <span className="relative z-10 font-mono text-[10px] tabular-nums text-[#E08E45]/95 leading-none">
        {formattedSec}
      </span>
    </button>
  );
};
