import { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Users } from 'lucide-react';

interface BottomPartiHoverTabProps {
  /** Hide while full-screen room or click-through is active */
  hidden?: boolean;
  /** True when the half-screen Parti drop-blind is currently dropped open */
  isOpen?: boolean;
  /** Optional subtitle/badge like the active Muse MBTI code */
  museBadge?: string | null;
  onToggleParti: () => void;
}

/**
 * Bottom-center hover-reveal Parti tab.
 * Occupies a reserved 260px bottom-center corridor carved out of WindowEdgeSnapper
 * so hovering the bottom center smoothly reveals the Parti tab to drop or raise
 * the half-screen Parti blind.
 */
export function BottomPartiHoverTab({
  hidden = false,
  isOpen = false,
  museBadge = null,
  onToggleParti,
}: BottomPartiHoverTabProps) {
  const [revealed, setRevealed] = useState(false);
  const closeTimerRef = useRef<number | null>(null);

  const clearCloseTimer = () => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  const openReveal = () => {
    clearCloseTimer();
    setRevealed(true);
  };

  const scheduleClose = () => {
    clearCloseTimer();
    closeTimerRef.current = window.setTimeout(() => {
      setRevealed(false);
    }, 220);
  };

  useEffect(() => {
    return () => {
      clearCloseTimer();
    };
  }, []);

  // Detect pointer approaching the bottom-center edge (including fast sweeps to the bottom pixel)
  // and cleanly dismiss when the cursor leaves the bottom-center tab corridor
  useEffect(() => {
    if (hidden) {
      setRevealed(false);
      return;
    }
    const onPointerMove = (e: PointerEvent) => {
      const vw = window.innerWidth || 0;
      const vh = window.innerHeight || 0;
      if (vw <= 0 || vh <= 0) return;
      const dx = Math.abs(e.clientX - vw / 2);
      const fromBottom = vh - e.clientY;
      if (dx <= 130 && fromBottom <= 16) {
        openReveal();
      } else if (revealed && (dx > 150 || fromBottom > 60)) {
        scheduleClose();
      }
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    return () => window.removeEventListener('pointermove', onPointerMove);
  }, [hidden, revealed]);

  if (hidden) return null;

  return (
    <div
      data-bottom-parti-tab="true"
      onMouseEnter={openReveal}
      onMouseLeave={scheduleClose}
      onDoubleClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      className="hidden md:flex fixed bottom-0 left-1/2 -translate-x-1/2 z-[85] w-[240px] flex-col items-center justify-end pointer-events-none"
    >
      {/* Revealed Pull-Up Parti Tab */}
      <div
        className={`transition-all duration-150 ease-out origin-bottom ${
          revealed
            ? 'translate-y-0 opacity-100 pointer-events-auto'
            : 'translate-y-full opacity-0 pointer-events-none'
        }`}
      >
        <button
          type="button"
          onClick={() => {
            setRevealed(false);
            onToggleParti();
          }}
          onFocus={openReveal}
          onBlur={scheduleClose}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-t-xl bg-[#0E1320] hover:bg-[#151D30] border-x border-t border-[#22D3EE]/55 text-[#F3F4F6] text-xs font-semibold shadow-[0_-8px_28px_rgba(0,0,0,0.65)] transition-colors cursor-pointer"
          title={
            isOpen
              ? 'Raise the Parti blind and return to full player'
              : 'Drop half-screen Parti blind over the player'
          }
        >
          {isOpen ? (
            <ChevronDown className="w-3.5 h-3.5 text-[#22D3EE]" />
          ) : (
            <ChevronUp className="w-3.5 h-3.5 text-[#22D3EE]" />
          )}
          <Users className="w-3.5 h-3.5 text-[#22D3EE]" />
          <span>{isOpen ? 'Close Parti' : 'Parti'}</span>
          {museBadge && (
            <span className="text-[10px] font-mono text-[#22D3EE]">
              · {museBadge}
            </span>
          )}
        </button>
      </div>

      {/* Resting Bottom-Edge Hover Sensor & Subtle Handle */}
      <button
        type="button"
        onClick={onToggleParti}
        onFocus={openReveal}
        aria-label={isOpen ? 'Close Parti drop-blind' : 'Hover or click to drop Parti blind'}
        title={isOpen ? 'Click to raise Parti blind' : 'Hover or click to drop Parti blind'}
        className={`w-full h-3.5 flex items-end justify-center pb-1 pointer-events-auto cursor-pointer bg-transparent focus:outline-none ${
          revealed ? 'hidden' : ''
        }`}
      >
        <span className="w-16 h-1 rounded-full bg-[#22D3EE]/55 hover:bg-[#22D3EE] shadow-[0_0_10px_rgba(34,211,238,0.45)] transition-colors" />
      </button>
    </div>
  );
}
