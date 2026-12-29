import { useCallback, useEffect, useState } from 'react';
import { Maximize2 } from 'lucide-react';
import { snapNativeWindowEdge, WindowSnapEdge } from '../utils/tauriWindow';

interface WindowEdgeSnapperProps {
  snapEdge: WindowSnapEdge;
  onChangeSnapEdge: (edge: WindowSnapEdge) => void;
  onNotify?: (message: string) => void;
  disabled?: boolean;
}

const EDGE_LABELS: Record<Exclude<WindowSnapEdge, 'none'>, string> = {
  left: 'Left',
  right: 'Right',
  top: 'Top',
  bottom: 'Bottom',
};

function isInteractiveElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return Boolean(target.closest('button, input, select, textarea, a, [role="slider"]'));
}

/**
 * Determines which edge of the window is closest to the double-click coordinates.
 */
function resolveClosestEdge(clientX: number, clientY: number): Exclude<WindowSnapEdge, 'none'> {
  const vw = window.innerWidth || 1;
  const vh = window.innerHeight || 1;
  const dLeft = Math.max(0, clientX);
  const dRight = Math.max(0, vw - clientX);
  const dTop = Math.max(0, clientY);
  const dBottom = Math.max(0, vh - clientY);

  const min = Math.min(dLeft, dRight, dTop, dBottom);
  if (min === dLeft) return 'left';
  if (min === dRight) return 'right';
  if (min === dTop) return 'top';
  return 'bottom';
}

/**
 * Full-perimeter double-click edge-snapping zones active in every non-fullscreen mode.
 * Double-clicking any edge sends the window flush to the closest edge of the monitor
 * it was clicked from (natively in Tauri desktop or movable browser windows, with
 * clean viewport-frame docking fallback in fixed browser tabs).
 */
export function WindowEdgeSnapper({
  snapEdge,
  onChangeSnapEdge,
  onNotify,
  disabled = false,
}: WindowEdgeSnapperProps) {
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    const check = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    check();
    document.addEventListener('fullscreenchange', check);
    return () => document.removeEventListener('fullscreenchange', check);
  }, []);

  const triggerSnap = useCallback(
    async (edge: WindowSnapEdge) => {
      const next: WindowSnapEdge = edge !== 'none' && snapEdge === edge ? 'none' : edge;
      const result = await snapNativeWindowEdge(next);
      if (result.mode === 'tauri' || result.mode === 'browser-move') {
        // The OS window itself moved flush against the monitor edge — keep full inner layout
        onChangeSnapEdge('none');
        onNotify?.(
          next === 'none'
            ? 'Restored window position'
            : `Snapped window to ${EDGE_LABELS[next]} monitor edge`
        );
      } else {
        onChangeSnapEdge(next);
        onNotify?.(
          next === 'none'
            ? 'Restored window'
            : `Snapped window to ${EDGE_LABELS[next]} edge (double-click edge to restore)`
        );
      }
    },
    [snapEdge, onChangeSnapEdge, onNotify]
  );

  // Backup perimeter double-click listener: if user double-clicks within 14px of any outer edge
  // on non-interactive chrome/background, snap to the closest edge of the monitor immediately.
  useEffect(() => {
    if (disabled || isFullscreen) return;
    const EDGE_THRESHOLD_PX = 14;
    const onWindowDblClick = (e: MouseEvent) => {
      if (isInteractiveElement(e.target)) return;
      const target = e.target as HTMLElement | null;
      if (
        target?.closest(
          '[data-window-edge-rail="true"], [data-panel-edge-snap="true"], [data-bottom-parti-tab="true"]'
        )
      ) {
        return;
      }
      const vw = window.innerWidth || 0;
      const vh = window.innerHeight || 0;
      if (vw <= 0 || vh <= 0) return;
      // Reserve bottom-center 260px corridor exclusively for the Bottom Parti hover tab
      if (vh - e.clientY <= 28 && Math.abs(e.clientX - vw / 2) <= 130) return;
      const nearEdge =
        e.clientX <= EDGE_THRESHOLD_PX ||
        vw - e.clientX <= EDGE_THRESHOLD_PX ||
        e.clientY <= EDGE_THRESHOLD_PX ||
        vh - e.clientY <= EDGE_THRESHOLD_PX;
      if (!nearEdge) return;
      e.preventDefault();
      e.stopPropagation();
      const closest = resolveClosestEdge(e.clientX, e.clientY);
      void triggerSnap(closest);
    };
    window.addEventListener('dblclick', onWindowDblClick, true);
    return () => window.removeEventListener('dblclick', onWindowDblClick, true);
  }, [disabled, isFullscreen, triggerSnap]);

  if (disabled || isFullscreen) return null;

  const handleEdgeDoubleClick = (
    fallbackEdge: Exclude<WindowSnapEdge, 'none'>,
    e: React.MouseEvent<HTMLDivElement>
  ) => {
    e.preventDefault();
    e.stopPropagation();
    const closest = resolveClosestEdge(e.clientX, e.clientY) ?? fallbackEdge;
    void triggerSnap(closest);
  };

  return (
    <>
      {/* Left Full-Edge Double-Click Snap Zone */}
      <div
        data-window-edge-rail="true"
        data-glass-interactive="true"
        onDoubleClick={(e) => handleEdgeDoubleClick('left', e)}
        className="fixed inset-y-3 left-0 w-3 z-[88] group cursor-ew-resize pointer-events-auto"
        title="Double-click edge to snap window to closest Left monitor edge"
        aria-label="Double-click to snap window to left monitor edge"
      >
        <div
          className={`h-full w-1 transition-all duration-150 ${
            snapEdge === 'left'
              ? 'bg-[#E08E45] w-1.5 shadow-[0_0_12px_rgba(224,142,69,0.65)]'
              : 'bg-transparent group-hover:bg-[#E08E45]/75 group-hover:w-1.5'
          }`}
        />
      </div>

      {/* Right Full-Edge Double-Click Snap Zone */}
      <div
        data-window-edge-rail="true"
        data-glass-interactive="true"
        onDoubleClick={(e) => handleEdgeDoubleClick('right', e)}
        className="fixed inset-y-3 right-0 w-3 z-[88] group cursor-ew-resize flex justify-end pointer-events-auto"
        title="Double-click edge to snap window to closest Right monitor edge"
        aria-label="Double-click to snap window to right monitor edge"
      >
        <div
          className={`h-full w-1 transition-all duration-150 ${
            snapEdge === 'right'
              ? 'bg-[#E08E45] w-1.5 shadow-[0_0_12px_rgba(224,142,69,0.65)]'
              : 'bg-transparent group-hover:bg-[#E08E45]/75 group-hover:w-1.5'
          }`}
        />
      </div>

      {/* Top Full-Edge Double-Click Snap Zone */}
      <div
        data-window-edge-rail="true"
        data-glass-interactive="true"
        onDoubleClick={(e) => handleEdgeDoubleClick('top', e)}
        className="fixed inset-x-3 top-0 h-2.5 z-[88] group cursor-ns-resize pointer-events-auto"
        title="Double-click edge to snap window to closest Top monitor edge"
        aria-label="Double-click to snap window to top monitor edge"
      >
        <div
          className={`w-full h-1 transition-all duration-150 ${
            snapEdge === 'top'
              ? 'bg-[#E08E45] h-1.5 shadow-[0_0_12px_rgba(224,142,69,0.65)]'
              : 'bg-transparent group-hover:bg-[#E08E45]/75 group-hover:h-1.5'
          }`}
        />
      </div>

      {/* Bottom Edge Double-Click Snap Zones (Split left/right to leave a clear center corridor for the Bottom Parti hover tab) */}
      <div
        data-window-edge-rail="true"
        data-glass-interactive="true"
        onDoubleClick={(e) => handleEdgeDoubleClick('bottom', e)}
        className="fixed left-3 right-[calc(50%+130px)] bottom-0 h-2.5 z-[88] group cursor-ns-resize flex items-end pointer-events-auto"
        title="Double-click edge to snap window to closest Bottom monitor edge"
        aria-label="Double-click to snap window to bottom monitor edge (left)"
      >
        <div
          className={`w-full h-1 transition-all duration-150 ${
            snapEdge === 'bottom'
              ? 'bg-[#E08E45] h-1.5 shadow-[0_0_12px_rgba(224,142,69,0.65)]'
              : 'bg-transparent group-hover:bg-[#E08E45]/75 group-hover:h-1.5'
          }`}
        />
      </div>
      <div
        data-window-edge-rail="true"
        data-glass-interactive="true"
        onDoubleClick={(e) => handleEdgeDoubleClick('bottom', e)}
        className="fixed left-[calc(50%+130px)] right-3 bottom-0 h-2.5 z-[88] group cursor-ns-resize flex items-end pointer-events-auto"
        title="Double-click edge to snap window to closest Bottom monitor edge"
        aria-label="Double-click to snap window to bottom monitor edge (right)"
      >
        <div
          className={`w-full h-1 transition-all duration-150 ${
            snapEdge === 'bottom'
              ? 'bg-[#E08E45] h-1.5 shadow-[0_0_12px_rgba(224,142,69,0.65)]'
              : 'bg-transparent group-hover:bg-[#E08E45]/75 group-hover:h-1.5'
          }`}
        />
      </div>

      {/* Floating Restore Button when viewport-snapped in a standard browser tab */}
      {snapEdge !== 'none' && (
        <button
          type="button"
          data-glass-interactive="true"
          onClick={() => void triggerSnap('none')}
          className="fixed top-2 right-2 z-[89] px-2.5 py-1 rounded-md bg-[#E08E45] hover:bg-[#EB9F59] text-[#0B0C0E] text-[11px] font-semibold shadow-xl inline-flex items-center gap-1.5 pointer-events-auto"
          title="Restore full studio window"
        >
          <Maximize2 className="w-3 h-3" />
          <span>Unsnap ({snapEdge})</span>
        </button>
      )}
    </>
  );
}
