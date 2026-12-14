import { useEffect, useState } from 'react';
import {
  Maximize2,
  PanelBottom,
  PanelLeft,
  PanelRight,
  PanelTop,
} from 'lucide-react';
import { snapNativeWindowEdge, WindowSnapEdge } from '../utils/tauriWindow';

interface WindowEdgeSnapperProps {
  snapEdge: WindowSnapEdge;
  onChangeSnapEdge: (edge: WindowSnapEdge) => void;
  disabled?: boolean;
}

/**
 * Edge-snapping rails along all 4 window edges when the application is not
 * fullscreen. Snaps natively via Tauri when running as a desktop app, and
 * smoothly edge-docks the viewport frame in standard web browsers.
 */
export function WindowEdgeSnapper({
  snapEdge,
  onChangeSnapEdge,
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

  if (disabled || isFullscreen) return null;

  const triggerSnap = async (edge: WindowSnapEdge) => {
    const next: WindowSnapEdge = snapEdge === edge ? 'none' : edge;
    await snapNativeWindowEdge(next);
    onChangeSnapEdge(next);
  };

  return (
    <>
      {/* Left Edge Snap Rail */}
      <div className="fixed left-0 top-1/2 -translate-y-1/2 z-[45] group hidden sm:flex items-center">
        <button
          type="button"
          onClick={() => void triggerSnap('left')}
          className={`h-24 w-2.5 group-hover:w-8 rounded-r-lg border-y border-r transition-all duration-150 flex items-center justify-center overflow-hidden ${
            snapEdge === 'left'
              ? 'w-7 bg-[#E08E45] border-[#E08E45] text-[#0B0C0E] shadow-lg'
              : 'bg-white/[0.06] border-white/10 text-[#9CA3AF] hover:bg-[#E08E45] hover:border-[#E08E45] hover:text-[#0B0C0E]'
          }`}
          title={snapEdge === 'left' ? 'Restore window from Left Edge' : 'Snap window to Left Edge'}
          aria-label="Snap window to left edge"
        >
          <PanelLeft className="w-3.5 h-3.5 opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
        </button>
      </div>

      {/* Right Edge Snap Rail */}
      <div className="fixed right-0 top-1/2 -translate-y-1/2 z-[45] group hidden sm:flex items-center">
        <button
          type="button"
          onClick={() => void triggerSnap('right')}
          className={`h-24 w-2.5 group-hover:w-8 rounded-l-lg border-y border-l transition-all duration-150 flex items-center justify-center overflow-hidden ${
            snapEdge === 'right'
              ? 'w-7 bg-[#E08E45] border-[#E08E45] text-[#0B0C0E] shadow-lg'
              : 'bg-white/[0.06] border-white/10 text-[#9CA3AF] hover:bg-[#E08E45] hover:border-[#E08E45] hover:text-[#0B0C0E]'
          }`}
          title={snapEdge === 'right' ? 'Restore window from Right Edge' : 'Snap window to Right Edge'}
          aria-label="Snap window to right edge"
        >
          <PanelRight className="w-3.5 h-3.5 opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
        </button>
      </div>

      {/* Top Edge Snap Rail */}
      <div className="fixed top-0 left-1/2 -translate-x-1/2 z-[45] group hidden sm:flex justify-center">
        <button
          type="button"
          onClick={() => void triggerSnap('top')}
          className={`w-24 h-2 group-hover:h-6 rounded-b-lg border-x border-b transition-all duration-150 flex items-center justify-center overflow-hidden ${
            snapEdge === 'top'
              ? 'h-6 bg-[#E08E45] border-[#E08E45] text-[#0B0C0E] shadow-lg'
              : 'bg-white/[0.06] border-white/10 text-[#9CA3AF] hover:bg-[#E08E45] hover:border-[#E08E45] hover:text-[#0B0C0E]'
          }`}
          title={snapEdge === 'top' ? 'Restore window from Top Edge' : 'Snap window to Top Edge'}
          aria-label="Snap window to top edge"
        >
          <PanelTop className="w-3.5 h-3.5 opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
        </button>
      </div>

      {/* Bottom Edge Snap Rail */}
      <div className="fixed bottom-0 left-1/2 -translate-x-1/2 z-[45] group hidden sm:flex justify-center">
        <button
          type="button"
          onClick={() => void triggerSnap('bottom')}
          className={`w-24 h-2 group-hover:h-6 rounded-t-lg border-x border-t transition-all duration-150 flex items-center justify-center overflow-hidden ${
            snapEdge === 'bottom'
              ? 'h-6 bg-[#E08E45] border-[#E08E45] text-[#0B0C0E] shadow-lg'
              : 'bg-white/[0.06] border-white/10 text-[#9CA3AF] hover:bg-[#E08E45] hover:border-[#E08E45] hover:text-[#0B0C0E]'
          }`}
          title={snapEdge === 'bottom' ? 'Restore window from Bottom Edge' : 'Snap window to Bottom Edge'}
          aria-label="Snap window to bottom edge"
        >
          <PanelBottom className="w-3.5 h-3.5 opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
        </button>
      </div>

      {/* Floating Restore Button when snapped */}
      {snapEdge !== 'none' && (
        <button
          type="button"
          onClick={() => void triggerSnap('none')}
          className="fixed top-2 right-2 z-[46] px-2.5 py-1 rounded-md bg-[#E08E45] hover:bg-[#EB9F59] text-[#0B0C0E] text-[11px] font-semibold shadow-xl inline-flex items-center gap-1.5"
          title="Restore full studio window"
        >
          <Maximize2 className="w-3 h-3" />
          <span>Unsnap ({snapEdge})</span>
        </button>
      )}
    </>
  );
}
