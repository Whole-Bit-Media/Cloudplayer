import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  Check,
  CheckSquare,
  Clock,
  Disc3,
  Headphones,
  ListPlus,
  Music2,
  Play,
  Plus,
  Repeat,
  Send,
  Square,
} from 'lucide-react';
import {
  formatFriendlyDateKey,
  formatPlayClockTime,
  getLocalDateKey,
} from '../social/sessionsStore';
import { computeMatchKey } from '../sources/match';
import { Track } from '../sources/types';
import { HistoryEntry, SavedPlaylist } from '../storage/stores';

interface SoloDaysViewProps {
  soloOpenDays: string[];
  historyEntries: HistoryEntry[];
  catalog: Track[];
  savedPlaylists: SavedPlaylist[];
  onPlayTrack: (track: Track, contextList?: Track[]) => void;
  onAuditionTrack: (track: Track) => void;
  onCreatePlaylistFromTracks: (name: string, tracks: Track[]) => void;
  onAddTracksToPlaylist: (playlistId: string, tracks: Track[]) => void;
  onSendTracksToFaze: (tracks: Track[]) => void;
  onLoopSelectionInfinitely: (tracks: Track[]) => void;
  onNotify: (msg: string, tone?: 'info' | 'warning' | 'error') => void;
}

interface SoloDaySummary {
  dateKey: string;
  entries: HistoryEntry[];
  uniqueCount: number;
  topArtists: string[];
}

interface SoloPlayRow {
  rowId: string;
  entry: HistoryEntry;
  track: Track;
  playCount: number;
}

interface CatalogLookupIndex {
  byId: Map<string, Track>;
  byMatchKey: Map<string, Track>;
  byTitleArtist: Map<string, Track>;
}

function buildCatalogLookupIndex(catalog: Track[]): CatalogLookupIndex {
  const byId = new Map<string, Track>();
  const byMatchKey = new Map<string, Track>();
  const byTitleArtist = new Map<string, Track>();
  for (let i = 0; i < catalog.length; i++) {
    const t = catalog[i];
    if (t.id && !byId.has(t.id)) {
      byId.set(t.id, t);
    }
    if (t.matchKey && !byMatchKey.has(t.matchKey)) {
      byMatchKey.set(t.matchKey, t);
    }
    const taKey = `${(t.title || '').trim().toLowerCase()}::${(t.artist || '').trim().toLowerCase()}`;
    if (!byTitleArtist.has(taKey)) {
      byTitleArtist.set(taKey, t);
    }
  }
  return { byId, byMatchKey, byTitleArtist };
}

function resolveHistoryEntryTrackIndexed(
  entry: HistoryEntry,
  index: CatalogLookupIndex
): Track {
  const byIdHit = entry.trackId ? index.byId.get(entry.trackId) : undefined;
  if (byIdHit) return byIdHit;

  const taKey = `${(entry.title || '').trim().toLowerCase()}::${(entry.artist || '').trim().toLowerCase()}`;
  const byTaHit = index.byTitleArtist.get(taKey);
  if (byTaHit) return byTaHit;

  const mk = computeMatchKey(entry.title, entry.artist).key;
  if (mk) {
    const byMkHit = index.byMatchKey.get(mk);
    if (byMkHit) return byMkHit;
  }

  return {
    id: entry.trackId || `history:${entry.playedAt}`,
    sourceId: entry.sourceId || 'local',
    sourceName: entry.sourceId === 'local' ? 'Local File' : entry.sourceId || 'FAZER',
    title: entry.title,
    artist: entry.artist,
    album: entry.album || 'Listening History',
    durationSec: entry.durationSec,
    matchKey: mk || undefined,
    mediaKind: 'music',
  };
}

export function SoloDaysView({
  soloOpenDays,
  historyEntries,
  catalog,
  savedPlaylists,
  onPlayTrack,
  onAuditionTrack,
  onCreatePlaylistFromTracks,
  onAddTracksToPlaylist,
  onSendTracksToFaze,
  onLoopSelectionInfinitely,
  onNotify,
}: SoloDaysViewProps) {
  const [openDateKey, setOpenDateKey] = useState<string | null>(null);
  const [deduplicatePlays, setDeduplicatePlays] = useState(false);
  const [selectedRowIds, setSelectedRowIds] = useState<string[]>([]);
  const [visibleRowLimit, setVisibleRowLimit] = useState(120);
  const lastClickedIdxRef = useRef<number | null>(null);
  const [showPlaylistInput, setShowPlaylistInput] = useState(false);
  const [playlistNameDraft, setPlaylistNameDraft] = useState('');
  const [targetPlaylistId, setTargetPlaylistId] = useState('');

  // O(C) lookup maps built once per catalog change — eliminates O(H*C) freeze on large libraries!
  const catalogIndex = useMemo(() => buildCatalogLookupIndex(catalog), [catalog]);

  // Merge every day FAZE was opened with every day that has playback history
  const soloDays = useMemo<SoloDaySummary[]>(() => {
    const entriesByDay = new Map<string, HistoryEntry[]>();
    for (const dayKey of soloOpenDays) {
      if (!entriesByDay.has(dayKey)) entriesByDay.set(dayKey, []);
    }
    for (const entry of historyEntries) {
      const key = getLocalDateKey(entry.playedAt);
      let arr = entriesByDay.get(key);
      if (!arr) {
        arr = [];
        entriesByDay.set(key, arr);
      }
      arr.push(entry);
    }

    // Ensure today always appears since FAZE is open right now
    const todayKey = getLocalDateKey(new Date());
    if (!entriesByDay.has(todayKey)) {
      entriesByDay.set(todayKey, []);
    }

    return Array.from(entriesByDay.entries())
      .map(([dateKey, entries]) => {
        const uniqueKeys = new Set<string>();
        const artistCounts = new Map<string, number>();
        for (const e of entries) {
          uniqueKeys.add(`${e.title.toLowerCase()}::${e.artist.toLowerCase()}`);
          if (e.artist) {
            artistCounts.set(e.artist, (artistCounts.get(e.artist) ?? 0) + 1);
          }
        }
        const topArtists = Array.from(artistCounts.entries())
          .sort((a, b) => b[1] - a[1])
          .slice(0, 3)
          .map(([artist]) => artist);

        return {
          dateKey,
          entries,
          uniqueCount: uniqueKeys.size,
          topArtists,
        };
      })
      .sort((a, b) => b.dateKey.localeCompare(a.dateKey));
  }, [soloOpenDays, historyEntries]);

  const activeDay = useMemo(
    () => (openDateKey ? soloDays.find((d) => d.dateKey === openDateKey) ?? null : null),
    [openDateKey, soloDays]
  );

  useEffect(() => {
    setSelectedRowIds([]);
    setVisibleRowLimit(120);
    lastClickedIdxRef.current = null;
    setShowPlaylistInput(false);
    setPlaylistNameDraft('');
  }, [openDateKey, deduplicatePlays]);

  const dayRows = useMemo<SoloPlayRow[]>(() => {
    if (!activeDay) return [];
    if (!deduplicatePlays) {
      return activeDay.entries.map((entry, i) => ({
        rowId: `${entry.playedAt}:${entry.trackId}:${i}`,
        entry,
        track: resolveHistoryEntryTrackIndexed(entry, catalogIndex),
        playCount: 1,
      }));
    }

    const dedup = new Map<string, SoloPlayRow>();
    for (let i = 0; i < activeDay.entries.length; i++) {
      const entry = activeDay.entries[i];
      const key = `${entry.title.toLowerCase()}::${entry.artist.toLowerCase()}`;
      const existing = dedup.get(key);
      if (existing) {
        existing.playCount += 1;
      } else {
        dedup.set(key, {
          rowId: `uniq:${key}`,
          entry,
          track: resolveHistoryEntryTrackIndexed(entry, catalogIndex),
          playCount: 1,
        });
      }
    }
    return Array.from(dedup.values());
  }, [activeDay, deduplicatePlays, catalogIndex]);

  const resolveUniqueTracksForDay = (day: SoloDaySummary): Track[] => {
    const seen = new Set<string>();
    const list: Track[] = [];
    for (let i = 0; i < day.entries.length; i++) {
      const t = resolveHistoryEntryTrackIndexed(day.entries[i], catalogIndex);
      if (!seen.has(t.id)) {
        seen.add(t.id);
        list.push(t);
      }
    }
    return list;
  };

  // Unique deduplicated Track[] for playlist/send actions
  const actionTracks = useMemo<Track[]>(() => {
    const sourceRows =
      selectedRowIds.length > 0
        ? dayRows.filter((r) => selectedRowIds.includes(r.rowId))
        : dayRows;
    const seen = new Set<string>();
    const out: Track[] = [];
    for (const r of sourceRows) {
      const k = r.track.id;
      if (!seen.has(k)) {
        seen.add(k);
        out.push(r.track);
      }
    }
    return out;
  }, [selectedRowIds, dayRows]);

  const toggleRowSelection = (rowId: string, idx: number, shiftKey: boolean) => {
    if (shiftKey && lastClickedIdxRef.current !== null) {
      const start = Math.min(lastClickedIdxRef.current, idx);
      const end = Math.max(lastClickedIdxRef.current, idx);
      const rangeIds = dayRows.slice(start, end + 1).map((r) => r.rowId);
      setSelectedRowIds((prev) => Array.from(new Set([...prev, ...rangeIds])));
    } else {
      setSelectedRowIds((prev) =>
        prev.includes(rowId) ? prev.filter((id) => id !== rowId) : [...prev, rowId]
      );
      lastClickedIdxRef.current = idx;
    }
  };

  // ─── DRILL-DOWN VIEW FOR A SINGLE HISTORY DAY ───
  if (activeDay) {
    const defaultPlName = `History · ${activeDay.dateKey}`;
    const allSelected = dayRows.length > 0 && selectedRowIds.length === dayRows.length;
    const displayedRows = dayRows.slice(0, visibleRowLimit);

    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <button
              type="button"
              onClick={() => setOpenDateKey(null)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#E08E45] hover:text-[#F3B070] transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to History</span>
            </button>
            <h1 className="text-xl font-display font-semibold text-[#F3F4F6]">
              {formatFriendlyDateKey(activeDay.dateKey)}
            </h1>
            <p className="text-xs text-[#9CA3AF]">
              {activeDay.entries.length}{' '}
              {activeDay.entries.length === 1 ? 'play' : 'plays'} · {activeDay.uniqueCount} unique{' '}
              {activeDay.uniqueCount === 1 ? 'track' : 'tracks'} logged on this day
            </p>
          </div>

          <div className="inline-flex items-center rounded-lg bg-[#111318] border border-white/10 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setDeduplicatePlays(false)}
              className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                !deduplicatePlays
                  ? 'bg-[#E08E45] text-[#0B0C0E] font-semibold'
                  : 'text-[#9CA3AF] hover:text-white'
              }`}
            >
              Timeline ({activeDay.entries.length})
            </button>
            <button
              type="button"
              onClick={() => setDeduplicatePlays(true)}
              className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                deduplicatePlays
                  ? 'bg-[#E08E45] text-[#0B0C0E] font-semibold'
                  : 'text-[#9CA3AF] hover:text-white'
              }`}
            >
              Unique ({activeDay.uniqueCount})
            </button>
          </div>
        </div>

        {/* Action Toolbar */}
        <div className="rounded-xl bg-[#111318] border border-white/[0.08] p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={dayRows.length === 0}
                onClick={() =>
                  setSelectedRowIds(allSelected ? [] : dayRows.map((r) => r.rowId))
                }
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#0B0C0E] border border-white/10 text-[#D1D5DB] hover:text-white disabled:opacity-40"
              >
                {allSelected ? (
                  <CheckSquare className="w-3.5 h-3.5 text-[#E08E45]" />
                ) : (
                  <Square className="w-3.5 h-3.5 text-[#6B7280]" />
                )}
                <span>
                  {selectedRowIds.length > 0 ? `${selectedRowIds.length} selected` : 'Select All'}
                </span>
              </button>

              {selectedRowIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedRowIds([])}
                  className="text-[11px] text-[#9CA3AF] hover:text-white"
                >
                  Clear
                </button>
              )}

              <span className="text-[11px] text-[#6B7280] hidden sm:inline">
                Shift+Click to select a range · Actions apply to{' '}
                {selectedRowIds.length > 0 ? `${actionTracks.length} selected` : 'this whole day'}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={actionTracks.length === 0}
                onClick={() => onPlayTrack(actionTracks[0], actionTracks)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#181B22] border border-white/10 text-[#F3F4F6] hover:border-[#E08E45] disabled:opacity-40"
              >
                <Play className="w-3.5 h-3.5 fill-current text-[#E08E45]" />
                <span>Play {selectedRowIds.length > 0 ? 'Selected' : 'Day'}</span>
              </button>

              <button
                type="button"
                disabled={actionTracks.length === 0}
                onClick={() => onLoopSelectionInfinitely(actionTracks)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#181B22] border border-white/10 text-[#D1D5DB] hover:text-white disabled:opacity-40"
                title="Loop selected or all tracks from this day infinitely"
              >
                <Repeat className="w-3.5 h-3.5 text-emerald-400" />
                <span>Loop</span>
              </button>

              <button
                type="button"
                disabled={actionTracks.length === 0}
                onClick={() => {
                  setPlaylistNameDraft(defaultPlName);
                  setShowPlaylistInput((v) => !v);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#E08E45] text-[#0B0C0E] font-semibold hover:bg-[#EB9F59] disabled:opacity-40"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Create Playlist</span>
              </button>

              {savedPlaylists.length > 0 && (
                <select
                  value={targetPlaylistId}
                  onChange={(e) => {
                    const plId = e.target.value;
                    if (!plId) return;
                    onAddTracksToPlaylist(plId, actionTracks);
                    setTargetPlaylistId('');
                  }}
                  disabled={actionTracks.length === 0}
                  aria-label="Add day tracks to existing playlist"
                  className="rounded-lg bg-[#181B22] border border-white/10 px-2.5 py-1.5 text-xs text-[#D1D5DB] hover:border-[#E08E45] disabled:opacity-40 cursor-pointer"
                >
                  <option value="">+ Add to Playlist…</option>
                  {savedPlaylists.map((pl) => (
                    <option key={pl.id} value={pl.id} className="bg-[#111318]">
                      {pl.name} ({pl.tracks.length})
                    </option>
                  ))}
                </select>
              )}

              <button
                type="button"
                disabled={actionTracks.length === 0}
                onClick={() => onSendTracksToFaze(actionTracks)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-400/40 text-emerald-300 font-semibold hover:bg-emerald-500/25 disabled:opacity-40"
                title="Send tracks to a @FAZE user (respects their incoming item limit)"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Send ({actionTracks.length})</span>
              </button>
            </div>
          </div>

          {showPlaylistInput && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (actionTracks.length === 0) {
                  onNotify('No tracks played on this day to save yet.', 'info');
                  return;
                }
                onCreatePlaylistFromTracks(playlistNameDraft.trim() || defaultPlName, actionTracks);
                setShowPlaylistInput(false);
                setPlaylistNameDraft('');
              }}
              className="flex flex-wrap items-center gap-2 pt-2.5 border-t border-white/[0.06] text-xs"
            >
              <ListPlus className="w-4 h-4 text-[#E08E45] shrink-0" />
              <input
                type="text"
                value={playlistNameDraft}
                onChange={(e) => setPlaylistNameDraft(e.target.value)}
                placeholder="Playlist name…"
                className="flex-1 min-w-[200px] rounded-lg bg-[#0B0C0E] border border-white/15 px-3 py-1.5 text-xs text-[#F3F4F6] focus:outline-none focus:border-[#E08E45]"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#E08E45] text-[#0B0C0E] font-semibold hover:bg-[#EB9F59]"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Save ({actionTracks.length} tracks)</span>
              </button>
              <button
                type="button"
                onClick={() => setShowPlaylistInput(false)}
                className="px-2 py-1.5 text-[#9CA3AF] hover:text-white"
              >
                Cancel
              </button>
            </form>
          )}
        </div>

        {/* Day Track List */}
        <div className="rounded-xl bg-[#111318] border border-white/[0.08] overflow-hidden">
          <div className="px-4 py-2.5 border-b border-white/[0.06] bg-[#0F1218] flex items-center justify-between text-xs">
            <span className="font-display font-semibold text-[#F3F4F6]">
              Played on {formatFriendlyDateKey(activeDay.dateKey)}
            </span>
            <span className="font-mono text-[11px] text-[#6B7280]">
              {dayRows.length} {dayRows.length === 1 ? 'item' : 'items'}
            </span>
          </div>

          {dayRows.length === 0 ? (
            <div className="p-10 text-center text-xs text-[#6B7280] space-y-2">
              <Music2 className="w-7 h-7 mx-auto text-[#4B5563]" />
              <p className="text-[#9CA3AF] font-medium">
                You opened FAZE on this day, with no tracks played yet.
              </p>
              <p>Play any track from your library or sources and it will appear here automatically.</p>
            </div>
          ) : (
            <div className="divide-y divide-white/[0.05]">
              {displayedRows.map((row, idx) => {
                const isSelected = selectedRowIds.includes(row.rowId);
                return (
                  <div
                    key={row.rowId}
                    onClick={(e) => {
                      if ((e.target as HTMLElement).closest('button')) return;
                      toggleRowSelection(row.rowId, idx, e.shiftKey);
                    }}
                    className={`px-4 py-2.5 flex items-center justify-between gap-3 text-xs transition-colors cursor-pointer select-none ${
                      isSelected ? 'bg-[#E08E45]/12' : 'hover:bg-white/[0.03]'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleRowSelection(row.rowId, idx, e.shiftKey);
                        }}
                        className="text-[#9CA3AF] hover:text-[#E08E45] shrink-0"
                        aria-label={`Select ${row.entry.title}`}
                      >
                        {isSelected ? (
                          <CheckSquare className="w-4 h-4 text-[#E08E45]" />
                        ) : (
                          <Square className="w-4 h-4 text-[#4B5563]" />
                        )}
                      </button>

                      <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[#6B7280] w-16 shrink-0 tabular-nums">
                        <Clock className="w-3 h-3 shrink-0" />
                        <span>{formatPlayClockTime(row.entry.playedAt)}</span>
                      </span>

                      <div className="w-9 h-9 rounded-md bg-[#181B22] border border-white/[0.06] overflow-hidden shrink-0 flex items-center justify-center">
                        {row.track.artworkUrl ? (
                          <img
                            src={row.track.artworkUrl}
                            alt={row.entry.title}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <Disc3 className="w-4 h-4 text-[#4B5563]" />
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-xs font-medium text-[#F3F4F6] truncate">
                            {row.entry.title}
                          </span>
                          {row.playCount > 1 && (
                            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#E08E45]/15 text-[#E08E45] shrink-0">
                              ×{row.playCount}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-[#9CA3AF] truncate">
                          {row.entry.artist}
                          {row.entry.album ? ` · ${row.entry.album}` : ''} · {row.track.sourceName}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onPlayTrack(row.track, dayRows.map((r) => r.track))}
                        className="p-1.5 rounded bg-[#181B22] text-[#F3F4F6] hover:text-[#E08E45]"
                        title="Play track"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onAuditionTrack(row.track)}
                        className="p-1.5 rounded bg-[#181B22] text-cyan-300 hover:bg-cyan-400/20"
                        title="Audition snippet"
                      >
                        <Headphones className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onSendTracksToFaze([row.track])}
                        className="p-1.5 rounded bg-[#181B22] text-emerald-300 hover:bg-emerald-500/20"
                        title="Send track to @FAZE user"
                      >
                        <Send className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          {dayRows.length > visibleRowLimit && (
            <div className="p-3 border-t border-white/[0.06] text-center">
              <button
                type="button"
                onClick={() => setVisibleRowLimit((n) => n + 150)}
                className="px-3.5 py-1.5 rounded-lg bg-[#181B22] border border-white/10 text-xs text-[#D1D5DB] hover:border-[#E08E45] hover:text-white transition-colors"
              >
                Show more ({dayRows.length - visibleRowLimit} remaining)
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  // ─── TOP-LEVEL HISTORY DAYS LIST ───
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-display font-semibold text-[#F3F4F6]">
          History — Listening Log by Day
        </h1>
        <p className="text-xs text-[#9CA3AF] mt-0.5">
          Every day you listened in FAZE and what was played that day, whether you made playlists or not. Open any day to turn it into a playlist or send tracks to another FAZE user.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
        {soloDays.map((day) => {
          return (
            <div
              key={day.dateKey}
              onClick={() => setOpenDateKey(day.dateKey)}
              className="rounded-xl bg-[#111318] border border-white/[0.08] hover:border-[#E08E45]/55 p-4 flex flex-col justify-between gap-3 cursor-pointer transition-colors"
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="inline-flex items-center gap-1.5 text-sm font-display font-semibold text-[#F3F4F6]">
                    <Calendar className="w-3.5 h-3.5 text-[#E08E45] shrink-0" />
                    <span>{formatFriendlyDateKey(day.dateKey)}</span>
                  </div>
                  <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-white/[0.06] text-[#D1D5DB] shrink-0">
                    {day.entries.length} {day.entries.length === 1 ? 'play' : 'plays'}
                  </span>
                </div>

                {day.entries.length === 0 ? (
                  <p className="text-[11px] text-[#6B7280]">
                    Opened FAZE · No tracks played on this day
                  </p>
                ) : (
                  <div className="space-y-1 text-[11px] text-[#9CA3AF]">
                    {day.entries.slice(0, 3).map((e, i) => (
                      <div key={`${day.dateKey}-${i}`} className="truncate">
                        <span className="text-[#E5E7EB]">{e.title}</span> — {e.artist}
                      </div>
                    ))}
                    {day.entries.length > 3 && (
                      <div className="text-[10px] text-[#6B7280]">
                        +{day.entries.length - 3} more played
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/[0.06]">
                <div className="flex items-center gap-1.5">
                  {day.entries.length > 0 && (
                    <>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onCreatePlaylistFromTracks(
                            `History · ${day.dateKey}`,
                            resolveUniqueTracksForDay(day)
                          );
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#181B22] border border-white/10 text-[11px] text-[#D1D5DB] hover:border-[#E08E45] hover:text-white"
                        title="Create playlist from this day"
                      >
                        <Plus className="w-3 h-3 text-[#E08E45]" />
                        <span>Playlist</span>
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSendTracksToFaze(resolveUniqueTracksForDay(day));
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-500/15 border border-emerald-400/35 text-[11px] text-emerald-300 hover:bg-emerald-500/25"
                        title="Send tracks from this day (respects recipient limit)"
                      >
                        <Send className="w-3 h-3" />
                        <span>Send</span>
                      </button>
                    </>
                  )}
                </div>
                <span className="text-[11px] font-medium text-[#E08E45]">Open Day →</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
