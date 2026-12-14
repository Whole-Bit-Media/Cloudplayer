import { useRef, useState } from 'react';
import { Radio, SkipBack, SkipForward, Square } from 'lucide-react';
import { Track } from '../sources/types';

interface TrayHoverWidgetProps {
  currentTrack: Track | null;
  playing: boolean;
  onBack: () => void;
  onStop: () => void;
  onForward: () => void;
}

/**
 * Application Tray Mouseover Transport Widget.
 * Hovering over the compact tray icon pops up an immediate Back / Stop / Forward
 * mini deck with the currently active track name.
 */
export function TrayHoverWidget({
  currentTrack,
  playing,
  onBack,
  onStop,
  onForward,
}: TrayHoverWidgetProps) {
  const [open, setOpen] = useState(false);
  const closeTimerRef = useRef<number | null>(null);

  const handleEnter = () => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    setOpen(true);
  };

  const handleLeave = () => {
    closeTimerRef.current = window.setTimeout(() => {
      setOpen(false);
    }, 180);
  };

  return (
    <div
      className="fixed bottom-2.5 right-2.5 z-[60] hidden sm:flex flex-col items-end"
      onMouseEnter={handleEnter}
      onMouseLeave={handleLeave}
    >
      {/* Mouseover Popup Transport Card */}
      {open && (
        <div
          className="mb-2 w-60 rounded-xl bg-[#111318]/95 backdrop-blur-md border border-[#E08E45]/45 shadow-2xl p-2.5 transition-all"
          role="region"
          aria-label="Tray quick transport controls"
        >
          <div className="min-w-0 mb-2 px-1">
            <div className="text-[10px] font-mono uppercase tracking-wider text-[#E08E45] flex items-center justify-between">
              <span>App Tray Deck</span>
              <span>{playing ? 'Playing' : 'Ready'}</span>
            </div>
            <div className="text-xs font-display font-semibold text-[#F3F4F6] truncate mt-0.5">
              {currentTrack ? currentTrack.title : 'No track loaded'}
            </div>
            {currentTrack && (
              <div className="text-[11px] text-[#9CA3AF] truncate">
                {currentTrack.artist}
              </div>
            )}
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={onBack}
              className="py-1.5 rounded-lg bg-[#171A21] border border-white/10 text-[#F3F4F6] hover:border-[#E08E45] hover:text-[#E08E45] flex items-center justify-center gap-1 text-[11px] font-medium transition-colors"
              title="Back (Previous track)"
              aria-label="Back"
            >
              <SkipBack className="w-3.5 h-3.5" />
              <span>Back</span>
            </button>
            <button
              type="button"
              onClick={onStop}
              className="py-1.5 rounded-lg bg-[#171A21] border border-white/10 text-[#F3F4F6] hover:border-red-400 hover:text-red-400 flex items-center justify-center gap-1 text-[11px] font-medium transition-colors"
              title="Stop playback and reset to 0:00"
              aria-label="Stop"
            >
              <Square className="w-3 h-3 fill-current" />
              <span>Stop</span>
            </button>
            <button
              type="button"
              onClick={onForward}
              className="py-1.5 rounded-lg bg-[#171A21] border border-white/10 text-[#F3F4F6] hover:border-[#E08E45] hover:text-[#E08E45] flex items-center justify-center gap-1 text-[11px] font-medium transition-colors"
              title="Forward (Next track)"
              aria-label="Forward"
            >
              <span>Fwd</span>
              <SkipForward className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Compact Application Tray Icon */}
      <button
        type="button"
        onFocus={handleEnter}
        onClick={() => setOpen((v) => !v)}
        className={`w-8 h-8 rounded-lg border shadow-lg flex items-center justify-center transition-colors ${
          open || playing
            ? 'bg-[#15181F] border-[#E08E45]/60 text-[#E08E45]'
            : 'bg-[#111318]/90 border-white/15 text-[#9CA3AF] hover:text-[#F3F4F6] hover:border-white/30'
        }`}
        title="Hover for Back / Stop / Forward tray controls"
        aria-label="Application tray transport controls"
      >
        <Radio className="w-4 h-4" />
      </button>
    </div>
  );
}
