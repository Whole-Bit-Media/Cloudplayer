import { useEffect, useRef, useState } from 'react';
import {
  FastForward,
  GripHorizontal,
  ListMusic,
  Pause,
  Pin,
  PinOff,
  Play,
  SkipBack,
  SkipForward,
  Sliders,
  X,
} from 'lucide-react';
import { Track } from '../sources/types';
import { SavedPlaylist } from '../storage/stores';

interface ToolbarFazeAdvancerProps {
  currentTrack: Track | null;
  nextTrack: Track | null;
  isPlaying: boolean;
  playlists: SavedPlaylist[];
  activePlaylistId: string | null;
  onTogglePlayPause: () => void;
  onPrev: () => void;
  onAdvanceFaze: () => void;
  onSeekForward15: () => void;
  onAdvancePlaylist: () => void;
  onOpenExtendedMix?: () => void;
  onGoToAlbum?: (track: Track) => void;
}

export function ToolbarFazeAdvancer({
  currentTrack,
  nextTrack,
  isPlaying,
  playlists,
  activePlaylistId,
  onTogglePlayPause,
  onPrev,
  onAdvanceFaze,
  onSeekForward15,
  onAdvancePlaylist,
  onOpenExtendedMix,
  onGoToAlbum,
}: ToolbarFazeAdvancerProps) {
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [floatPos, setFloatPos] = useState<{ x: number; y: number } | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

  // Close unpinned dropdown on outside click or Escape
  useEffect(() => {
    if (!open || pinned) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (wrapRef.current && target && wrapRef.current.contains(target)) return;
      if (panelRef.current && target && panelRef.current.contains(target)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, pinned]);

  const handleDragStart = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!pinned) return;
    if ((e.target as HTMLElement)?.closest('button')) return;
    const panel = panelRef.current;
    if (!panel) return;
    const rect = panel.getBoundingClientRect();
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: rect.left,
      origY: rect.top,
    };

    const onMove = (ev: PointerEvent) => {
      const st = dragRef.current;
      if (!st) return;
      const w = panel.offsetWidth || 300;
      const h = panel.offsetHeight || 160;
      setFloatPos({
        x: Math.max(8, Math.min(window.innerWidth - w - 8, st.origX + (ev.clientX - st.startX))),
        y: Math.max(8, Math.min(window.innerHeight - h - 8, st.origY + (ev.clientY - st.startY))),
      });
    };

    const onUp = () => {
      dragRef.current = null;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const activePlaylistIdx = playlists.findIndex((p) => p.id === activePlaylistId);
  const nextPlaylist =
    playlists.length > 0
      ? playlists[(activePlaylistIdx + 1) % playlists.length]
      : null;

  return (
    <div ref={wrapRef} className="relative hidden md:flex items-center shrink-0">
      <div className="inline-flex items-center rounded-md bg-[#13161D] border border-white/10 overflow-hidden">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className={`inline-flex items-center gap-1.5 px-2 lg:px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
            open || pinned
              ? 'bg-[#E08E45] text-[#0B0C0E]'
              : 'text-[#D1D5DB] hover:text-white hover:bg-white/[0.06]'
          }`}
          title="Open FAZE Popup Advancer — advance track or playlist without opening the full interface"
        >
          <FastForward className="w-3.5 h-3.5" />
          <span className="hidden xl:inline">FAZE</span>
        </button>
        <button
          type="button"
          onClick={onAdvanceFaze}
          className="px-2 py-1 border-l border-white/10 text-[#E08E45] hover:bg-[#E08E45]/15 transition-colors"
          title="Quick Advance FAZE (Next Track)"
          aria-label="Quick Advance FAZE"
        >
          <SkipForward className="w-3.5 h-3.5" />
        </button>
      </div>

      {open && (
        <div
          ref={panelRef}
          style={
            pinned && floatPos
              ? { left: `${floatPos.x}px`, top: `${floatPos.y}px` }
              : undefined
          }
          className={`${
            pinned
              ? 'fixed z-[70]'
              : 'absolute right-0 top-full mt-2 z-[70]'
          } ${
            pinned && !floatPos ? 'top-14 right-4' : ''
          } w-76 max-w-[calc(100vw-1.5rem)] rounded-xl bg-[#111318] border border-[#E08E45]/40 shadow-[0_20px_50px_rgba(0,0,0,0.78)] overflow-hidden text-xs`}
        >
          {/* Header */}
          <div
            onPointerDown={handleDragStart}
            className={`px-3 py-2 bg-[#161922] border-b border-white/[0.08] flex items-center justify-between gap-2 select-none ${
              pinned ? 'cursor-grab active:cursor-grabbing' : ''
            }`}
          >
            <div className="flex items-center gap-1.5 min-w-0">
              {pinned && <GripHorizontal className="w-3.5 h-3.5 text-[#6B7280] shrink-0" />}
              <FastForward className="w-3.5 h-3.5 text-[#E08E45] shrink-0" />
              <span className="font-display font-semibold text-[#F3F4F6] truncate">
                FAZE Advancer
              </span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setPinned((v) => !v);
                  if (pinned) setFloatPos(null);
                }}
                className={`p-1 rounded transition-colors ${
                  pinned
                    ? 'text-[#E08E45] bg-[#E08E45]/15'
                    : 'text-[#9CA3AF] hover:text-white hover:bg-white/10'
                }`}
                title={pinned ? 'Unpin floating advancer' : 'Pin as floating mini advancer'}
              >
                {pinned ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
              </button>
              <button
                type="button"
                onClick={() => {
                  setPinned(false);
                  setFloatPos(null);
                  setOpen(false);
                }}
                className="p-1 rounded text-[#9CA3AF] hover:text-white hover:bg-white/10"
                aria-label="Close FAZE Advancer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Now / Next Preview */}
          <div className="px-3 py-2.5 space-y-2">
            <div
              className="min-w-0"
              onContextMenu={(e) => {
                if (!onGoToAlbum || !currentTrack) return;
                e.preventDefault();
                e.stopPropagation();
                onGoToAlbum(currentTrack);
                if (!pinned) setOpen(false);
              }}
              title={currentTrack ? 'Right-click to go to album' : undefined}
            >
              <div className="text-[10px] font-mono uppercase tracking-wider text-[#E08E45]">
                {isPlaying ? 'Active FAZE' : 'Paused'}
              </div>
              <div className="font-medium text-[#F3F4F6] truncate">
                {currentTrack ? currentTrack.title : 'No track loaded'}
              </div>
              {currentTrack && (
                <div className="text-[11px] text-[#9CA3AF] truncate">
                  {currentTrack.artist}
                </div>
              )}
            </div>

            {nextTrack && (
              <div
                onContextMenu={(e) => {
                  if (!onGoToAlbum) return;
                  e.preventDefault();
                  e.stopPropagation();
                  onGoToAlbum(nextTrack);
                  if (!pinned) setOpen(false);
                }}
                title="Right-click to go to album"
                className="rounded-md bg-[#0B0C0E] border border-white/[0.06] px-2.5 py-1.5 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="text-[10px] font-mono text-[#6B7280]">Up Next</div>
                  <div className="text-[11px] text-[#D1D5DB] truncate">{nextTrack.title}</div>
                </div>
                <button
                  type="button"
                  onClick={onAdvanceFaze}
                  className="px-2 py-1 rounded bg-[#E08E45] text-[#0B0C0E] font-semibold text-[10px] hover:bg-[#EB9F59] shrink-0"
                >
                  Advance
                </button>
              </div>
            )}

            {/* Instant Controls */}
            <div className="flex items-center justify-between gap-1.5 pt-1">
              <button
                type="button"
                onClick={onPrev}
                className="p-2 rounded-lg bg-[#171A22] border border-white/[0.08] text-[#D1D5DB] hover:text-white hover:border-white/20 transition-colors"
                title="Previous track"
                aria-label="Previous track"
              >
                <SkipBack className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={onTogglePlayPause}
                className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 rounded-lg bg-[#1D212B] border border-white/10 text-[#F3F4F6] hover:border-[#E08E45]/60 font-medium transition-colors"
              >
                {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 fill-current" />}
                <span>{isPlaying ? 'Pause' : 'Play'}</span>
              </button>
              <button
                type="button"
                onClick={onAdvanceFaze}
                className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 rounded-lg bg-[#E08E45] text-[#0B0C0E] font-semibold hover:bg-[#EB9F59] transition-colors whitespace-nowrap"
                title="Advance to next track"
              >
                <SkipForward className="w-3.5 h-3.5" />
                <span>Next</span>
              </button>
              <button
                type="button"
                onClick={onSeekForward15}
                className="px-2 py-2 rounded-lg bg-[#171A22] border border-white/[0.08] text-[11px] font-mono text-[#D1D5DB] hover:text-white hover:border-white/20 transition-colors"
                title="Jump forward 15 seconds"
              >
                +15s
              </button>
            </div>

            {/* Advance Playlist & Extended Mix Row */}
            <div className="flex items-center gap-1.5 pt-1 border-t border-white/[0.06]">
              {nextPlaylist && (
                <button
                  type="button"
                  onClick={onAdvancePlaylist}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[#161922] border border-white/[0.08] text-[11px] text-[#D1D5DB] hover:text-white hover:border-[#E08E45]/50 transition-colors min-w-0"
                  title={`Switch and advance to playlist: ${nextPlaylist.name}`}
                >
                  <ListMusic className="w-3.5 h-3.5 text-[#E08E45] shrink-0" />
                  <span className="truncate">Next Playlist: {nextPlaylist.name}</span>
                </button>
              )}
              {onOpenExtendedMix && (
                <button
                  type="button"
                  onClick={() => {
                    onOpenExtendedMix();
                    if (!pinned) setOpen(false);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[#161922] border border-white/[0.08] text-[11px] text-[#E08E45] hover:bg-[#E08E45]/15 transition-colors whitespace-nowrap shrink-0"
                  title="Open Extended Mixdown"
                >
                  <Sliders className="w-3.5 h-3.5" />
                  <span>Mix</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
