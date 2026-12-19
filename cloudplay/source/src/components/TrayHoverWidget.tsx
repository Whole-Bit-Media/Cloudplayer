import { useRef, useState } from 'react';
import {
  Pause,
  Play,
  Radio,
  Repeat,
  Repeat1,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { RepeatMode } from '../queue/queue';
import { Track } from '../sources/types';

interface TrayHoverWidgetProps {
  currentTrack: Track | null;
  playing: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  muted: boolean;
  repeatMode: RepeatMode;
  onTogglePlayPause: () => void;
  onBack: () => void;
  onForward: () => void;
  onSeek: (sec: number) => void;
  onVolumeChange: (val: number) => void;
  onToggleMute: () => void;
  onCycleRepeat: () => void;
}

function formatClock(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

/**
 * Media-Player-Style Tray Mouseover Transport Deck.
 * Hovering over the compact tray icon pops up a full mini transport bar
 * with Previous, round Play/Pause, Next, Repeat, Volume slider, and live seek bar.
 */
export function TrayHoverWidget({
  currentTrack,
  playing,
  currentTime,
  duration,
  volume,
  muted,
  repeatMode,
  onTogglePlayPause,
  onBack,
  onForward,
  onSeek,
  onVolumeChange,
  onToggleMute,
  onCycleRepeat,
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
    }, 260);
  };

  const progress =
    duration > 0 ? Math.min(1000, Math.max(0, Math.round((currentTime / duration) * 1000))) : 0;

  return (
    <div
      className="hidden md:flex fixed bottom-2.5 right-2.5 z-[90] flex-col items-end"
      onMouseEnter={handleEnter}
      onMouseLeave={handleLeave}
    >
      {/* Mouseover Media-Player-Style Transport Popup */}
      {open && (
        <div
          className="mb-2 w-[312px] max-w-[calc(100vw-1.5rem)] rounded-xl bg-[#0D1424]/95 backdrop-blur-md border border-[#E08E45]/45 shadow-2xl px-3 py-2.5 space-y-2 transition-all"
          role="region"
          aria-label="Tray quick media player controls"
        >
          {/* Active Track Header */}
          <div className="min-w-0 px-0.5">
            <div className="text-xs font-display font-semibold text-[#F3F4F6] truncate">
              {currentTrack ? currentTrack.title : 'Ready to Play'}
            </div>
            {currentTrack && (
              <div className="text-[10px] text-[#9CA3AF] truncate">{currentTrack.artist}</div>
            )}
          </div>

          {/* Transport Row: Prev · Round Play/Pause · Next · Repeat | Volume Slider */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onBack}
                className="p-1.5 rounded-lg text-[#D1D5DB] hover:text-white hover:bg-white/[0.08] transition-colors"
                title="Previous track"
                aria-label="Previous track"
              >
                <SkipBack className="w-4 h-4 fill-current" />
              </button>
              <button
                type="button"
                onClick={onTogglePlayPause}
                className="w-9 h-9 rounded-full bg-[#E08E45] hover:bg-[#EB9F59] text-[#0B0C0E] flex items-center justify-center shadow-md transition-colors shrink-0"
                title={playing ? 'Pause' : 'Play'}
                aria-label={playing ? 'Pause' : 'Play'}
              >
                {playing ? (
                  <Pause className="w-4 h-4 fill-current" />
                ) : (
                  <Play className="w-4 h-4 fill-current ml-0.5" />
                )}
              </button>
              <button
                type="button"
                onClick={onForward}
                className="p-1.5 rounded-lg text-[#D1D5DB] hover:text-white hover:bg-white/[0.08] transition-colors"
                title="Next track"
                aria-label="Next track"
              >
                <SkipForward className="w-4 h-4 fill-current" />
              </button>
              <button
                type="button"
                onClick={onCycleRepeat}
                className={`p-1.5 rounded-lg border transition-colors ${
                  repeatMode !== 'off'
                    ? 'border-[#E08E45]/60 bg-[#E08E45]/15 text-[#E08E45]'
                    : 'border-white/10 text-[#9CA3AF] hover:text-white'
                }`}
                title={`Repeat: ${repeatMode}`}
                aria-label="Cycle repeat mode"
              >
                {repeatMode === 'one' ? (
                  <Repeat1 className="w-3.5 h-3.5" />
                ) : (
                  <Repeat className="w-3.5 h-3.5" />
                )}
              </button>
            </div>

            <div className="flex items-center gap-1.5 pl-2 border-l border-white/10">
              <button
                type="button"
                onClick={onToggleMute}
                className="p-1 rounded text-[#D1D5DB] hover:text-white transition-colors"
                title={muted ? 'Unmute' : 'Mute'}
                aria-label={muted ? 'Unmute' : 'Mute'}
              >
                {muted || volume === 0 ? (
                  <VolumeX className="w-3.5 h-3.5 text-[#E08E45]" />
                ) : (
                  <Volume2 className="w-3.5 h-3.5" />
                )}
              </button>
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={muted ? 0 : Math.round(volume * 100)}
                onChange={(e) => onVolumeChange(Number(e.target.value) / 100)}
                className="studio-slider w-16"
                aria-label="Tray volume"
              />
            </div>
          </div>

          {/* Live Scrubbable Progress Bar */}
          <div className="flex items-center gap-2">
            <span className="font-mono text-[10px] tabular-nums text-[#9CA3AF] shrink-0">
              {formatClock(currentTime)}
            </span>
            <input
              type="range"
              min={0}
              max={1000}
              step={1}
              value={progress}
              disabled={!currentTrack || Boolean(currentTrack.isLiveStream) || duration <= 0}
              onChange={(e) => {
                if (duration > 0) {
                  onSeek((Number(e.target.value) / 1000) * duration);
                }
              }}
              className="studio-slider flex-1"
              aria-label="Tray playback position"
            />
            <span className="font-mono text-[10px] tabular-nums text-[#9CA3AF] shrink-0">
              {currentTrack?.isLiveStream ? 'LIVE' : formatClock(duration)}
            </span>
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
        title="Hover for mini media player controls"
        aria-label="Application tray transport controls"
      >
        <Radio className="w-4 h-4" />
      </button>
    </div>
  );
}
