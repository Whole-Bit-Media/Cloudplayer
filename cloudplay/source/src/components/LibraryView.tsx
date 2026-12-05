import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Disc3,
  Heart,
  MoreHorizontal,
  Play,
  Search,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import { Track } from '../sources/types';
import { SavedPlaylist } from '../storage/stores';

interface LibraryViewProps {
  tracks: Track[];
  currentTrack: Track | null;
  isPlaying: boolean;
  searchQuery: string;
  searching: boolean;
  activePlaylist: SavedPlaylist | null;
  sourceFilter: string | null;
  isFavorite: (trackId: string) => boolean;
  onSearchChange: (q: string) => void;
  onClearSourceFilter: () => void;
  onBackToLibrary: () => void;
  onPlayTrack: (track: Track) => void;
  onPlayAll: (tracks: Track[]) => void;
  onDeletePlaylist: (playlistId: string) => void;
  onToggleFavorite: (track: Track) => void;
  onOpenAddToMenu: (track: Track, rect: DOMRect) => void;
  onAddFilesClick: () => void;
}

function formatDuration(sec?: number, isLive?: boolean): string {
  if (isLive) return 'LIVE';
  if (!sec || !Number.isFinite(sec)) return '—';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export function LibraryView({
  tracks,
  currentTrack,
  isPlaying,
  searchQuery,
  searching,
  activePlaylist,
  sourceFilter,
  isFavorite,
  onSearchChange,
  onClearSourceFilter,
  onBackToLibrary,
  onPlayTrack,
  onPlayAll,
  onDeletePlaylist,
  onToggleFavorite,
  onOpenAddToMenu,
  onAddFilesClick,
}: LibraryViewProps) {
  const [visibleCount, setVisibleCount] = useState(200);

  useEffect(() => {
    setVisibleCount(200);
  }, [activePlaylist?.id, sourceFilter, searchQuery]);

  const visibleTracks = tracks.slice(0, visibleCount);
  const remainingCount = Math.max(0, tracks.length - visibleTracks.length);

  const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
    if (remainingCount <= 0) return;
    const el = e.currentTarget;
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 420) {
      setVisibleCount((c) => Math.min(tracks.length, c + 200));
    }
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
      {/* Contextual Workspace Toolbar */}
      <div className="px-7 py-4 border-b border-white/[0.07] flex flex-wrap items-center justify-between gap-4 shrink-0 bg-[#0D0F13]">
        <div className="flex items-center gap-3 min-w-0">
          {activePlaylist ? (
            <>
              <button
                type="button"
                onClick={onBackToLibrary}
                className="inline-flex items-center gap-1.5 text-xs text-[#9CA3AF] hover:text-[#F3F4F6] transition-colors whitespace-nowrap"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Library</span>
              </button>
              <span className="text-[#4B5563]" aria-hidden="true">/</span>
              <h1 className="text-lg font-display font-semibold text-[#F3F4F6] truncate">
                {activePlaylist.name}
              </h1>
              <span className="text-xs font-mono tabular-nums text-[#6B7280] whitespace-nowrap">
                {tracks.length} tracks
              </span>
            </>
          ) : (
            <>
              <h1 className="text-lg font-display font-semibold text-[#F3F4F6] whitespace-nowrap">
                {sourceFilter ? sourceFilter : 'Unified Music Library'}
              </h1>
              <span className="text-xs font-mono tabular-nums text-[#6B7280] whitespace-nowrap">
                {tracks.length} {tracks.length === 1 ? 'track' : 'tracks'}
              </span>
              {sourceFilter && (
                <button
                  type="button"
                  onClick={onClearSourceFilter}
                  className="inline-flex items-center gap-1 text-xs text-[#E08E45] hover:text-[#EB9F59] whitespace-nowrap"
                >
                  <X className="w-3 h-3" />
                  <span>Show all</span>
                </button>
              )}
            </>
          )}
        </div>

        <div className="flex items-center gap-3">
          {/* Global Multi-Source Search */}
          <div className="relative w-72">
            <Search className="w-3.5 h-3.5 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search local, Audius, radio…"
              className="w-full rounded-lg bg-[#15181F] border border-white/[0.08] pl-9 pr-3 py-1.5 text-xs text-[#F3F4F6] placeholder-[#6B7280] focus:outline-none focus:border-[#E08E45]"
            />
          </div>

          {tracks.length > 0 && (
            <button
              type="button"
              onClick={() => onPlayAll(tracks)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59] transition-colors whitespace-nowrap shrink-0"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>Play All</span>
            </button>
          )}

          {activePlaylist && !activePlaylist.builtIn && (
            <button
              type="button"
              onClick={() => onDeletePlaylist(activePlaylist.id)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#181B22] border border-white/10 text-red-400 hover:bg-red-500/10 transition-colors whitespace-nowrap shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete</span>
            </button>
          )}
        </div>
      </div>

      {/* High-Density Audiophile Track Table */}
      <div className="flex-1 min-h-0 overflow-y-auto" onScroll={handleScroll}>
        {searching ? (
          <div className="px-7 py-10 space-y-2.5">
            {[1, 2, 3, 4, 5].map((n) => (
              <div key={n} className="h-10 rounded bg-white/[0.03] animate-pulse" />
            ))}
          </div>
        ) : tracks.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-6 py-16">
            <Disc3 className="w-10 h-10 text-[#4B5563] mb-3" />
            <h2 className="text-base font-display font-medium text-[#F3F4F6]">
              {activePlaylist
                ? `No songs in ${activePlaylist.name} yet`
                : searchQuery
                  ? `No tracks matching "${searchQuery}"`
                  : 'Your library is ready'}
            </h2>
            <p className="text-xs text-[#9CA3AF] mt-1 max-w-sm">
              {activePlaylist
                ? 'Use the Add to… menu on any song in your library or search results to collect tracks here.'
                : 'Drop MP3, FLAC, WAV, or M3U8 files anywhere on the window, or add local music folders.'}
            </p>
            {!activePlaylist && !searchQuery && (
              <button
                type="button"
                onClick={onAddFilesClick}
                className="mt-4 px-4 py-2 rounded-lg text-xs font-semibold bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59] transition-colors"
              >
                Add Local Music
              </button>
            )}
          </div>
        ) : (
          <table className="w-full border-collapse text-left">
            <thead className="sticky top-0 z-10 bg-[#0B0C0E] border-b border-white/[0.07] text-[11px] font-medium text-[#6B7280]">
              <tr>
                <th className="py-2.5 pl-7 pr-2 w-12">#</th>
                <th className="py-2.5 px-3">Title</th>
                <th className="py-2.5 px-3">Artist</th>
                <th className="py-2.5 px-3 hidden lg:table-cell">Album</th>
                <th className="py-2.5 px-3">Source</th>
                <th className="py-2.5 px-3 text-right w-20">Time</th>
                <th className="py-2.5 pl-2 pr-7 text-right w-24">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.04] text-sm">
              {visibleTracks.map((track, idx) => {
                const isCurrent = currentTrack?.id === track.id;
                const fav = isFavorite(track.id);
                return (
                  <tr
                    key={`${track.id}-${idx}`}
                    onDoubleClick={() => onPlayTrack(track)}
                    className={`group transition-colors ${
                      isCurrent
                        ? 'bg-[#E08E45]/[0.09]'
                        : 'hover:bg-white/[0.03]'
                    }`}
                  >
                    <td className="py-2.5 pl-7 pr-2 font-mono text-xs tabular-nums text-[#6B7280]">
                      <button
                        type="button"
                        onClick={() => onPlayTrack(track)}
                        className="w-7 h-7 rounded flex items-center justify-center hover:bg-white/10 transition-colors"
                        aria-label={`Play ${track.title}`}
                      >
                        {isCurrent && isPlaying ? (
                          <Volume2 className="w-3.5 h-3.5 text-[#E08E45]" />
                        ) : (
                          <>
                            <span className="group-hover:hidden">{idx + 1}</span>
                            <Play className="w-3.5 h-3.5 hidden group-hover:block text-[#F3F4F6] fill-current" />
                          </>
                        )}
                      </button>
                    </td>

                    <td className="py-2.5 px-3 max-w-[300px]">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded bg-[#181B22] border border-white/[0.07] overflow-hidden shrink-0 flex items-center justify-center">
                          {track.artworkUrl ? (
                            <img
                              src={track.artworkUrl}
                              alt={track.album}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <Disc3 className="w-4 h-4 text-[#4B5563]" />
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => onPlayTrack(track)}
                          className="text-left min-w-0"
                        >
                          <div
                            className={`text-sm font-medium truncate ${
                              isCurrent ? 'text-[#E08E45]' : 'text-[#F3F4F6]'
                            }`}
                          >
                            {track.title}
                          </div>
                          {track.format && (
                            <div className="text-[11px] font-mono text-[#6B7280] truncate">
                              {track.format}
                              {track.bitrateKbps ? ` · ${track.bitrateKbps} kbps` : ''}
                            </div>
                          )}
                        </button>
                      </div>
                    </td>

                    <td className="py-2.5 px-3 text-xs text-[#D1D5DB] max-w-[200px] truncate">
                      {track.artist}
                    </td>

                    <td className="py-2.5 px-3 text-xs text-[#9CA3AF] hidden lg:table-cell max-w-[200px] truncate">
                      {track.album}
                    </td>

                    <td className="py-2.5 px-3 text-xs text-[#9CA3AF] whitespace-nowrap">
                      {track.sourceName}
                    </td>

                    <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums text-[#9CA3AF]">
                      {formatDuration(track.durationSec, track.isLiveStream)}
                    </td>

                    <td className="py-2.5 pl-2 pr-7 text-right">
                      <div className="inline-flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => onToggleFavorite(track)}
                          className={`p-1.5 rounded hover:bg-white/10 transition-colors ${
                            fav ? 'text-[#E08E45]' : 'text-[#6B7280] hover:text-[#F3F4F6]'
                          }`}
                          title={fav ? 'Remove from Favorites' : 'Add to Favorites'}
                        >
                          <Heart className={`w-3.5 h-3.5 ${fav ? 'fill-current' : ''}`} />
                        </button>
                        <button
                          type="button"
                          onClick={(e) =>
                            onOpenAddToMenu(track, e.currentTarget.getBoundingClientRect())
                          }
                          className="p-1.5 rounded text-[#6B7280] hover:text-[#F3F4F6] hover:bg-white/10 transition-colors"
                          title="Add to…"
                        >
                          <MoreHorizontal className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        {remainingCount > 0 && !searching && (
          <div className="px-7 py-4 border-t border-white/[0.06] flex items-center justify-between text-xs text-[#9CA3AF]">
            <span className="font-mono tabular-nums">
              Showing {visibleTracks.length.toLocaleString()} of {tracks.length.toLocaleString()} tracks
            </span>
            <button
              type="button"
              onClick={() => setVisibleCount((c) => Math.min(tracks.length, c + 500))}
              className="px-3 py-1.5 rounded-md bg-[#181B22] border border-white/10 text-[#F3F4F6] hover:border-[#E08E45]/60 transition-colors"
            >
              Load more ({remainingCount.toLocaleString()} remaining)
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
