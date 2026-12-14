import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Database,
  Disc3,
  FileAudio,
  Layers,
  Loader2,
  Music2,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  ScanSearch,
  ShieldAlert,
  Sparkles,
  Tag,
  Trash2,
  Undo2,
  Waves,
  X,
} from 'lucide-react';
import {
  crawlLibraryForUnnamedDuplicates,
  CrawlProgress,
  identifyTrackExternally,
  RecoveryCandidate,
} from '../recovery/trackRecoveryEngine';
import { Track } from '../sources/types';
import { TrackLabelOverride, TrackRecoveryCategory } from '../storage/trackRecoveryStore';

type FilterTab = 'all' | 'duplicates' | 'beats-samples' | 'external';

interface DraftFields {
  artist: string;
  album: string;
  title: string;
  genre: string;
  artworkUrl?: string;
  category: TrackRecoveryCategory;
}

interface DeletedUndoEntry {
  track: Track;
  deletedAt: number;
}

export interface TrackRecoveryDrawerProps {
  open: boolean;
  onClose: () => void;
  catalog: Track[];
  currentTrack: Track | null;
  isPlaying: boolean;
  currentTimeSec: number;
  resolveRawFile: (trackId: string) => Promise<File | null>;
  onAuditionTrack: (track: Track, seekSec?: number) => Promise<void> | void;
  onTogglePlayPause: () => void;
  onApplyLabel: (override: Omit<TrackLabelOverride, 'updatedAt'>) => Promise<void> | void;
  onDeleteTrack: (track: Track) => Promise<void> | void;
  onRestoreTrack: (trackId: string) => Promise<void> | void;
  onNotify?: (message: string, tone?: 'info' | 'warning' | 'error') => void;
}

const QUICK_GENRE_OPTIONS = [
  'Hip-Hop',
  'Reggae',
  'Dub',
  'Lo-Fi',
  'House',
  'Electronic',
  'Drum & Bass',
  'Funk',
  'Jazz & Soul',
  'Ambient',
  'Rock',
  'Instrumental',
];

function formatDuration(sec?: number): string {
  if (!sec || !Number.isFinite(sec) || sec <= 0) return '—';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function matchMethodLabel(method?: RecoveryCandidate['matchMethod']): string {
  if (method === 'exact-hash') return 'Exact File Byte Match';
  if (method === 'acoustic-fingerprint') return 'Acoustic Fingerprint Match';
  if (method === 'embedded-tags') return 'Embedded Audio Tag Match';
  if (method === 'duration-near') return 'Near-Duration Match';
  return 'Library Match';
}

function defaultCategoryForCandidate(c: RecoveryCandidate): TrackRecoveryCategory {
  if (c.externalResult?.classification === 'sample_library' || c.sampleLibraryDetected) {
    return 'sample-library';
  }
  if (c.externalResult?.classification === 'beat_collection' || c.isBeatCollectionWarning) {
    return 'beat-collection';
  }
  if (c.externalResult?.databaseMatch?.verified) return 'named-song';
  if (c.matchedTrack) return 'library-duplicate';
  return 'generic-labeled';
}

export function TrackRecoveryDrawer({
  open,
  onClose,
  catalog,
  currentTrack,
  isPlaying,
  currentTimeSec,
  resolveRawFile,
  onAuditionTrack,
  onTogglePlayPause,
  onApplyLabel,
  onDeleteTrack,
  onRestoreTrack,
  onNotify,
}: TrackRecoveryDrawerProps) {
  const [candidates, setCandidates] = useState<RecoveryCandidate[]>([]);
  const [drafts, setDrafts] = useState<Record<string, DraftFields>>({});
  const [crawling, setCrawling] = useState(false);
  const [hasCrawled, setHasCrawled] = useState(false);
  const [progress, setProgress] = useState<CrawlProgress>({ phase: '', processed: 0, total: 0 });
  const [filterTab, setFilterTab] = useState<FilterTab>('all');
  const [identifyingIds, setIdentifyingIds] = useState<Record<string, boolean>>({});
  const [identifyErrors, setIdentifyErrors] = useState<Record<string, string>>({});
  const [savingIds, setSavingIds] = useState<Record<string, boolean>>({});
  const [recentlyDeleted, setRecentlyDeleted] = useState<DeletedUndoEntry[]>([]);
  const [confirmBatchDelete, setConfirmBatchDelete] = useState(false);
  const [batchBusy, setBatchBusy] = useState(false);

  const crawlRunIdRef = useRef(0);

  const buildDraftFromCandidate = useCallback((c: RecoveryCandidate): DraftFields => {
    return {
      artist: c.suggestedArtist,
      album: c.suggestedAlbum,
      title: c.suggestedTitle,
      genre: c.suggestedGenre || c.detectedGenre || 'Instrumental',
      artworkUrl: c.matchedTrack?.artworkUrl || c.externalResult?.databaseMatch?.artworkUrl,
      category: defaultCategoryForCandidate(c),
    };
  }, []);

  const runCrawl = useCallback(async () => {
    const runId = ++crawlRunIdRef.current;
    setCrawling(true);
    setConfirmBatchDelete(false);
    setIdentifyErrors({});
    setProgress({ phase: 'Scanning library for unnamed & random filenames…', processed: 0, total: 0 });

    try {
      const results = await crawlLibraryForUnnamedDuplicates(catalog, resolveRawFile, (p) => {
        if (crawlRunIdRef.current === runId) {
          setProgress(p);
        }
      });
      if (crawlRunIdRef.current !== runId) return;
      setCandidates(results);
      const nextDrafts: Record<string, DraftFields> = {};
      for (const c of results) {
        nextDrafts[c.suspect.id] = buildDraftFromCandidate(c);
      }
      setDrafts(nextDrafts);
      setHasCrawled(true);
    } catch (err) {
      if (crawlRunIdRef.current !== runId) return;
      onNotify?.(
        err instanceof Error ? err.message : 'Unable to complete library recovery scan.',
        'error'
      );
    } finally {
      if (crawlRunIdRef.current === runId) {
        setCrawling(false);
      }
    }
  }, [catalog, resolveRawFile, buildDraftFromCandidate, onNotify]);

  // Kick off initial crawl the first time the studio opens
  useEffect(() => {
    if (open && !hasCrawled && !crawling) {
      void runCrawl();
    }
  }, [open, hasCrawled, crawling, runCrawl]);

  // Escape key closes drawer cleanly
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const counts = useMemo(() => {
    let duplicates = 0;
    let beatsSamples = 0;
    let external = 0;
    let highConfDuplicates = 0;
    for (const c of candidates) {
      if (c.kind === 'library-duplicate') {
        duplicates += 1;
        if (c.matchConfidence >= 0.94) highConfDuplicates += 1;
      } else if (c.kind === 'sample-library' || c.kind === 'beat-collection') {
        beatsSamples += 1;
      } else {
        external += 1;
      }
    }
    return {
      all: candidates.length,
      duplicates,
      beatsSamples,
      external,
      highConfDuplicates,
    };
  }, [candidates]);

  const filteredCandidates = useMemo(() => {
    if (filterTab === 'duplicates') {
      return candidates.filter((c) => c.kind === 'library-duplicate');
    }
    if (filterTab === 'beats-samples') {
      return candidates.filter(
        (c) => c.kind === 'sample-library' || c.kind === 'beat-collection'
      );
    }
    if (filterTab === 'external') {
      return candidates.filter((c) => c.kind === 'needs-external-id');
    }
    return candidates;
  }, [candidates, filterTab]);

  const updateDraft = (trackId: string, patch: Partial<DraftFields>) => {
    setDrafts((prev) => {
      const existing = prev[trackId];
      if (!existing) return prev;
      return { ...prev, [trackId]: { ...existing, ...patch } };
    });
  };

  const handlePlayCompare = async (
    target: Track,
    partner?: Track,
    forceMidpoint = false
  ) => {
    const isTargetActive = currentTrack?.id === target.id;
    if (isTargetActive && !forceMidpoint) {
      onTogglePlayPause();
      return;
    }

    let seekSec = 0;
    if (forceMidpoint) {
      const dur = target.durationSec || partner?.durationSec || 0;
      seekSec = dur > 18 ? Math.floor(dur * 0.35) : 0;
    } else if (partner && currentTrack?.id === partner.id && currentTimeSec > 1.2) {
      // Seamless A/B comparison at the exact same timestamp (backed up 0.35s for ear continuity)
      seekSec = Math.max(0, currentTimeSec - 0.35);
    }

    await onAuditionTrack(target, seekSec);
  };

  const handleIdentifyExternal = async (candidate: RecoveryCandidate) => {
    const id = candidate.suspect.id;
    setIdentifyingIds((prev) => ({ ...prev, [id]: true }));
    setIdentifyErrors((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });

    try {
      const ext = await identifyTrackExternally(candidate, resolveRawFile);
      setCandidates((prev) =>
        prev.map((item) => {
          if (item.suspect.id !== id) return item;
          const nextKind =
            ext.classification === 'sample_library'
              ? 'sample-library'
              : ext.classification === 'beat_collection'
                ? 'beat-collection'
                : item.kind;
          return {
            ...item,
            kind: nextKind,
            externalResult: ext,
            isBeatCollectionWarning: item.isBeatCollectionWarning || ext.isBeatCollectionWarning,
            sampleLibraryDetected: item.sampleLibraryDetected || ext.sampleLibraryDetected,
            sampleLibraryName: ext.sampleLibraryName || item.sampleLibraryName,
            detectedGenre: ext.detectedGenre || item.detectedGenre,
            suggestedArtist: ext.suggestedArtist,
            suggestedAlbum: ext.suggestedAlbum,
            suggestedTitle: ext.suggestedTitle,
            suggestedGenre: ext.detectedGenre || item.suggestedGenre,
          };
        })
      );

      setDrafts((prev) => ({
        ...prev,
        [id]: {
          artist: ext.suggestedArtist,
          album: ext.suggestedAlbum,
          title: ext.suggestedTitle,
          genre: ext.detectedGenre || prev[id]?.genre || 'Instrumental',
          artworkUrl: ext.databaseMatch?.artworkUrl || prev[id]?.artworkUrl,
          category:
            ext.classification === 'sample_library'
              ? 'sample-library'
              : ext.classification === 'beat_collection'
                ? 'beat-collection'
                : ext.databaseMatch?.verified
                  ? 'named-song'
                  : 'generic-labeled',
        },
      }));
    } catch (err) {
      setIdentifyErrors((prev) => ({
        ...prev,
        [id]: err instanceof Error ? err.message : 'External lookup failed.',
      }));
    } finally {
      setIdentifyingIds((prev) => ({ ...prev, [id]: false }));
    }
  };

  const handleSaveLabel = async (candidate: RecoveryCandidate) => {
    const id = candidate.suspect.id;
    const draft = drafts[id];
    if (!draft) return;

    const cleanTitle = draft.title.trim();
    const cleanArtist = draft.artist.trim() || 'Various';
    const cleanAlbum = draft.album.trim() || 'Beats';
    if (!cleanTitle) {
      onNotify?.('Please enter a track label before saving.', 'warning');
      return;
    }

    setSavingIds((prev) => ({ ...prev, [id]: true }));
    try {
      await onApplyLabel({
        trackId: id,
        title: cleanTitle,
        artist: cleanArtist,
        album: cleanAlbum,
        genre: draft.genre.trim() || undefined,
        artworkUrl: draft.artworkUrl,
        category: draft.category,
      });
      setCandidates((prev) => prev.filter((c) => c.suspect.id !== id));
    } finally {
      setSavingIds((prev) => ({ ...prev, [id]: false }));
    }
  };

  const handleDeleteUnnamed = async (candidate: RecoveryCandidate) => {
    const id = candidate.suspect.id;
    setSavingIds((prev) => ({ ...prev, [id]: true }));
    try {
      await onDeleteTrack(candidate.suspect);
      setCandidates((prev) => prev.filter((c) => c.suspect.id !== id));
      setRecentlyDeleted((prev) => [
        { track: candidate.suspect, deletedAt: Date.now() },
        ...prev.slice(0, 14),
      ]);
    } finally {
      setSavingIds((prev) => ({ ...prev, [id]: false }));
    }
  };

  const handleUndoDeleted = async (entry: DeletedUndoEntry) => {
    await onRestoreTrack(entry.track.id);
    setRecentlyDeleted((prev) => prev.filter((e) => e.track.id !== entry.track.id));
    onNotify?.(`Restored "${entry.track.title}" back to your library.`, 'info');
  };

  const handleApplyGenericBeatSlot = (candidate: RecoveryCandidate) => {
    const genre = candidate.detectedGenre || drafts[candidate.suspect.id]?.genre || 'Hip-Hop';
    updateDraft(candidate.suspect.id, {
      artist: 'Various',
      album: 'Beats',
      title: genre,
      genre,
      category: 'beat-collection',
    });
  };

  const handleApplySampleSlot = (candidate: RecoveryCandidate) => {
    const genre = candidate.detectedGenre || drafts[candidate.suspect.id]?.genre || 'Instrumental';
    const pack = candidate.sampleLibraryName || 'Sample Library';
    updateDraft(candidate.suspect.id, {
      artist: pack,
      album: 'Samples & Loops',
      title: `${genre} Loop`,
      genre,
      category: 'sample-library',
    });
  };

  const handleBatchLabelBeatsAndSamples = async () => {
    const targets = candidates.filter(
      (c) => c.kind === 'sample-library' || c.kind === 'beat-collection'
    );
    if (targets.length === 0 || batchBusy) return;
    setBatchBusy(true);
    try {
      const doneIds = new Set<string>();
      for (const c of targets) {
        const d = drafts[c.suspect.id] ?? buildDraftFromCandidate(c);
        await onApplyLabel({
          trackId: c.suspect.id,
          title: d.title.trim() || c.detectedGenre || 'Instrumental',
          artist: d.artist.trim() || 'Various',
          album: d.album.trim() || 'Beats',
          genre: d.genre.trim() || c.detectedGenre || 'Instrumental',
          category: d.category,
        });
        doneIds.add(c.suspect.id);
      }
      setCandidates((prev) => prev.filter((c) => !doneIds.has(c.suspect.id)));
      onNotify?.(
        `Applied structured Beat / Sample labels to ${doneIds.size} ${doneIds.size === 1 ? 'track' : 'tracks'}.`,
        'info'
      );
    } finally {
      setBatchBusy(false);
    }
  };

  const handleBatchDeleteHighConfidenceDuplicates = async () => {
    const targets = candidates.filter(
      (c) => c.kind === 'library-duplicate' && c.matchConfidence >= 0.94
    );
    if (targets.length === 0 || batchBusy) return;
    setBatchBusy(true);
    try {
      const deletedEntries: DeletedUndoEntry[] = [];
      const removedIds = new Set<string>();
      for (const c of targets) {
        await onDeleteTrack(c.suspect);
        removedIds.add(c.suspect.id);
        deletedEntries.push({ track: c.suspect, deletedAt: Date.now() });
      }
      setCandidates((prev) => prev.filter((c) => !removedIds.has(c.suspect.id)));
      setRecentlyDeleted((prev) => [...deletedEntries, ...prev].slice(0, 20));
      setConfirmBatchDelete(false);
      onNotify?.(
        `Removed ${removedIds.size} verified unnamed ${removedIds.size === 1 ? 'duplicate' : 'duplicates'} (Undo available below).`,
        'info'
      );
    } finally {
      setBatchBusy(false);
    }
  };

  if (!open) return null;

  const progressPct =
    progress.total > 0 ? Math.min(100, Math.round((progress.processed / progress.total) * 100)) : 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Track Recovery & Duplicate Crawler"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative flex flex-col w-full max-w-5xl max-h-[90vh] rounded-2xl bg-[#0D1016] border border-white/12 shadow-2xl overflow-hidden text-zinc-100">
        {/* Top Studio Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 bg-[#121620] border-b border-white/10">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-400/30 flex items-center justify-center shrink-0">
              <ScanSearch className="w-5 h-5 text-amber-400" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-semibold tracking-tight text-white">
                Track Recovery &amp; Duplicate Crawler
              </h2>
              <p className="text-xs text-zinc-400 truncate">
                A/B listen to unnamed or scrambled files against library matches, verify real songs in external databases, and guard beat collections &amp; sample packs.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void runCrawl()}
              disabled={crawling || batchBusy}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 border border-amber-400/30 transition disabled:opacity-50"
            >
              {crawling ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
              {crawling ? 'Crawling…' : 'Re-Scan Library'}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Track Recovery Studio"
              className="p-2 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Live Crawl Progress Bar */}
        {crawling && (
          <div className="px-5 py-3 bg-[#10141D] border-b border-white/10">
            <div className="flex items-center justify-between text-xs text-zinc-300 mb-1.5">
              <span className="flex items-center gap-2">
                <Loader2 className="w-3.5 h-3.5 text-amber-400 animate-spin" />
                {progress.phase || 'Scanning library…'}
              </span>
              {progress.total > 0 && (
                <span className="font-mono tabular-nums text-zinc-400">
                  {progress.processed} / {progress.total} ({progressPct}%)
                </span>
              )}
            </div>
            <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
              <div
                className="h-full bg-amber-400 transition-all duration-200"
                style={{ width: `${progress.total > 0 ? Math.max(8, progressPct) : 35}%` }}
              />
            </div>
          </div>
        )}

        {/* Filter Bar & Batch Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 bg-[#0F131B] border-b border-white/10">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: 'All Suspects', count: counts.all },
                { id: 'duplicates', label: 'Library Duplicates', count: counts.duplicates },
                { id: 'beats-samples', label: 'Beats & Samples', count: counts.beatsSamples },
                { id: 'external', label: 'External DB Lookup', count: counts.external },
              ] as Array<{ id: FilterTab; label: string; count: number }>
            ).map((tab) => {
              const active = filterTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition border ${
                    active
                      ? 'bg-amber-500/20 text-amber-200 border-amber-400/40'
                      : 'bg-white/[0.03] text-zinc-300 border-white/10 hover:bg-white/[0.07]'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span className="font-mono tabular-nums text-[11px] opacity-80">
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {counts.beatsSamples > 0 && (
              <button
                type="button"
                onClick={() => void handleBatchLabelBeatsAndSamples()}
                disabled={batchBusy || crawling}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-sky-500/15 hover:bg-sky-500/25 text-sky-200 border border-sky-400/30 transition disabled:opacity-50"
              >
                <Tag className="w-3.5 h-3.5" />
                Apply All Beat/Sample Labels ({counts.beatsSamples})
              </button>
            )}

            {counts.highConfDuplicates > 0 && !confirmBatchDelete && (
              <button
                type="button"
                onClick={() => setConfirmBatchDelete(true)}
                disabled={batchBusy || crawling}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-rose-500/15 hover:bg-rose-500/25 text-rose-200 border border-rose-400/30 transition disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete 94%+ Duplicates ({counts.highConfDuplicates})
              </button>
            )}

            {confirmBatchDelete && (
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-rose-950/80 border border-rose-500/40 text-xs">
                <span className="text-rose-200">
                  Remove {counts.highConfDuplicates} exact duplicates?
                </span>
                <button
                  type="button"
                  onClick={() => void handleBatchDeleteHighConfidenceDuplicates()}
                  disabled={batchBusy}
                  className="px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-500 text-white font-medium"
                >
                  Confirm
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmBatchDelete(false)}
                  className="px-2 py-0.5 rounded bg-white/10 hover:bg-white/20 text-zinc-200"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Main Scrollable Recovery List */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {!crawling && filteredCandidates.length === 0 ? (
            <div className="flex flex-col items-center justify-center text-center py-14 px-6 rounded-xl bg-white/[0.02] border border-white/10">
              <CheckCircle2 className="w-10 h-10 text-emerald-400 mb-3" />
              <h3 className="text-base font-semibold text-white">
                {candidates.length === 0
                  ? 'Your library looks cleanly named'
                  : 'No tracks match this filter'}
              </h3>
              <p className="text-xs text-zinc-400 max-w-md mt-1.5">
                {candidates.length === 0
                  ? 'No unnamed, numbered, or randomly scrambled filenames were detected across your connected sources. Add local audio folders anytime and run Re-Scan Library.'
                  : 'Switch tabs above to review other recovered items, or click Re-Scan Library to run a fresh crawl.'}
              </p>
            </div>
          ) : (
            filteredCandidates.map((candidate) => {
              const id = candidate.suspect.id;
              const draft = drafts[id] ?? buildDraftFromCandidate(candidate);
              const isSuspectPlaying = currentTrack?.id === id && isPlaying;
              const isMatchPlaying =
                Boolean(candidate.matchedTrack) &&
                currentTrack?.id === candidate.matchedTrack?.id &&
                isPlaying;
              const isIdentifying = Boolean(identifyingIds[id]);
              const isSaving = Boolean(savingIds[id]);
              const ext = candidate.externalResult;
              const errMsg = identifyErrors[id];
              const confidencePct = Math.round(candidate.matchConfidence * 100);

              return (
                <article
                  key={id}
                  className="rounded-xl bg-[#131824] border border-white/10 overflow-hidden shadow-sm"
                >
                  {/* Card Header Row */}
                  <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 bg-[#171D2B] border-b border-white/10">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {candidate.kind === 'library-duplicate' ? (
                        <Disc3 className="w-4 h-4 text-emerald-400 shrink-0" />
                      ) : candidate.sampleLibraryDetected ? (
                        <Layers className="w-4 h-4 text-sky-400 shrink-0" />
                      ) : candidate.isBeatCollectionWarning ? (
                        <Waves className="w-4 h-4 text-amber-400 shrink-0" />
                      ) : (
                        <FileAudio className="w-4 h-4 text-zinc-400 shrink-0" />
                      )}
                      <span className="text-xs font-semibold text-white truncate">
                        {candidate.suspect.title}
                      </span>
                      <span className="text-[11px] text-zinc-400 font-mono tabular-nums shrink-0">
                        {formatDuration(candidate.suspect.durationSec)}
                      </span>
                      {candidate.suspect.format && (
                        <span className="text-[10px] uppercase tracking-wider text-zinc-400 bg-white/5 px-1.5 py-0.5 rounded shrink-0">
                          {candidate.suspect.format}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      <span className="text-zinc-400">{candidate.suspectReason}</span>
                      {candidate.estimatedBpm > 0 && (
                        <span className="font-mono tabular-nums text-zinc-300 bg-white/5 px-2 py-0.5 rounded">
                          {candidate.estimatedBpm} BPM
                        </span>
                      )}
                      {candidate.matchedTrack && (
                        <span className="font-mono tabular-nums text-emerald-300 bg-emerald-500/15 border border-emerald-400/30 px-2 py-0.5 rounded">
                          {confidencePct}% {matchMethodLabel(candidate.matchMethod)}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Beat Collection / Sample Library Safeguard Banner */}
                  {(candidate.sampleLibraryDetected || candidate.isBeatCollectionWarning) && (
                    <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 bg-amber-500/10 border-b border-amber-400/20 text-xs">
                      <div className="flex items-start gap-2 text-amber-100">
                        <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                        <span>
                          {candidate.sampleLibraryDetected ? (
                            <>
                              <strong>Sample Library Safeguard:</strong> Detected{' '}
                              <span className="text-amber-300">
                                {candidate.sampleLibraryName || 'sample / loop pack'}
                              </span>{' '}
                              traits — pre-filled with clean sample metadata instead of guessing a commercial song.
                            </>
                          ) : (
                            <>
                              <strong>Beat Collection / Instrumental Guard:</strong>{' '}
                              {candidate.segmentVariance >= 0.44
                                ? 'Multiple distinct groove/energy shifts detected — likely a beat collection or multi-beat tape.'
                                : 'Looks like an instrumental beat or riddim rather than a commercial single.'}{' '}
                              Pre-filled with structured{' '}
                              <span className="font-mono text-amber-200">
                                Various / Beats / {candidate.detectedGenre || 'Instrumental'}
                              </span>{' '}
                              labels.
                            </>
                          )}
                        </span>
                      </div>
                    </div>
                  )}

                  {/* Side-by-Side A/B Listen Stage */}
                  <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-3 border-b border-white/10">
                    {/* Deck A: Unnamed / Suspect File */}
                    <div className="rounded-lg bg-[#0E121B] border border-white/10 p-3 flex flex-col justify-between gap-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-[10px] font-semibold uppercase tracking-wider text-amber-400 mb-0.5">
                            Deck A · Unnamed / Suspect Track
                          </div>
                          <div className="text-sm font-medium text-white truncate">
                            {candidate.suspect.title}
                          </div>
                          <div className="text-xs text-zinc-400 truncate mt-0.5">
                            {candidate.suspect.artist || 'Unknown Artist'} ·{' '}
                            {candidate.suspect.sourceOrigin || candidate.suspect.album || candidate.suspect.sourceName}
                          </div>
                        </div>
                        <span className="text-xs font-mono tabular-nums text-zinc-400 shrink-0">
                          {formatDuration(candidate.suspect.durationSec)}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            void handlePlayCompare(candidate.suspect, candidate.matchedTrack, false)
                          }
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                            isSuspectPlaying
                              ? 'bg-amber-500 text-zinc-950'
                              : 'bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 border border-amber-400/30'
                          }`}
                        >
                          {isSuspectPlaying ? (
                            <Pause className="w-3.5 h-3.5" />
                          ) : (
                            <Play className="w-3.5 h-3.5" />
                          )}
                          {isSuspectPlaying ? 'Pause Unnamed' : 'Listen: Unnamed'}
                        </button>

                        {candidate.suspect.durationSec && candidate.suspect.durationSec > 25 && (
                          <button
                            type="button"
                            onClick={() =>
                              void handlePlayCompare(candidate.suspect, candidate.matchedTrack, true)
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs text-zinc-300 bg-white/5 hover:bg-white/10 border border-white/10 transition"
                            title="Jump straight to 35% into the track for faster comparison"
                          >
                            Mid-Track (35%)
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Deck B: Found Library Duplicate OR External Database Identification */}
                    {candidate.matchedTrack ? (
                      <div className="rounded-lg bg-emerald-950/20 border border-emerald-400/25 p-3 flex flex-col justify-between gap-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-start gap-2.5 min-w-0">
                            {candidate.matchedTrack.artworkUrl ? (
                              <img
                                src={candidate.matchedTrack.artworkUrl}
                                alt=""
                                className="w-10 h-10 rounded-md object-cover shrink-0 border border-white/10"
                              />
                            ) : (
                              <div className="w-10 h-10 rounded-md bg-emerald-500/15 flex items-center justify-center shrink-0">
                                <Music2 className="w-5 h-5 text-emerald-300" />
                              </div>
                            )}
                            <div className="min-w-0">
                              <div className="text-[10px] font-semibold uppercase tracking-wider text-emerald-400 mb-0.5">
                                Deck B · Found Match In Your Library
                              </div>
                              <div className="text-sm font-medium text-white truncate">
                                {candidate.matchedTrack.title}
                              </div>
                              <div className="text-xs text-zinc-300 truncate mt-0.5">
                                {candidate.matchedTrack.artist} · {candidate.matchedTrack.album || 'Single'}
                              </div>
                            </div>
                          </div>
                          <span className="text-xs font-mono tabular-nums text-emerald-300 shrink-0">
                            {formatDuration(candidate.matchedTrack.durationSec)}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              void handlePlayCompare(
                                candidate.matchedTrack!,
                                candidate.suspect,
                                false
                              )
                            }
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                              isMatchPlaying
                                ? 'bg-emerald-400 text-zinc-950'
                                : 'bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200 border border-emerald-400/30'
                            }`}
                          >
                            {isMatchPlaying ? (
                              <Pause className="w-3.5 h-3.5" />
                            ) : (
                              <Play className="w-3.5 h-3.5" />
                            )}
                            {isMatchPlaying ? 'Pause Match' : 'Listen: Library Match (Synced)'}
                          </button>

                          {candidate.matchedTrack.durationSec &&
                            candidate.matchedTrack.durationSec > 25 && (
                              <button
                                type="button"
                                onClick={() =>
                                  void handlePlayCompare(
                                    candidate.matchedTrack!,
                                    candidate.suspect,
                                    true
                                  )
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs text-emerald-200/90 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-400/20 transition"
                              >
                                Mid-Track (35%)
                              </button>
                            )}
                        </div>
                      </div>
                    ) : (
                      <div className="rounded-lg bg-[#0E121B] border border-white/10 p-3 flex flex-col justify-between gap-2.5">
                        <div className="min-w-0">
                          <div className="text-[10px] font-semibold uppercase tracking-wider text-sky-400 mb-0.5">
                            Not In Library · External Database &amp; Beat Check
                          </div>

                          {ext ? (
                            <div className="space-y-1">
                              <div className="flex items-center gap-2">
                                {ext.databaseMatch?.verified ? (
                                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-300">
                                    <Check className="w-3.5 h-3.5" />
                                    Verified in {ext.databaseMatch.database}
                                    {ext.databaseMatch.releaseYear
                                      ? ` (${ext.databaseMatch.releaseYear})`
                                      : ''}
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-300">
                                    <Sparkles className="w-3.5 h-3.5" />
                                    {ext.classification === 'sample_library'
                                      ? `Classified: Sample Library${ext.sampleLibraryName ? ` (${ext.sampleLibraryName})` : ''}`
                                      : ext.classification === 'beat_collection'
                                        ? `Classified: Beat / Instrumental (${ext.detectedGenre})`
                                        : `No Commercial Match (${ext.detectedGenre})`}
                                  </span>
                                )}
                              </div>
                              <p className="text-xs text-zinc-400 leading-relaxed">{ext.reason}</p>
                            </div>
                          ) : (
                            <p className="text-xs text-zinc-400 leading-relaxed">
                              No duplicate found inside your library. Analyze an audio snippet against MusicBrainz &amp; iTunes to check if it&apos;s a released song, or classify its beat/sample genre.
                            </p>
                          )}

                          {errMsg && (
                            <div className="mt-1.5 flex items-center gap-1.5 text-xs text-rose-300">
                              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                              <span>{errMsg}</span>
                            </div>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => void handleIdentifyExternal(candidate)}
                            disabled={isIdentifying || isSaving}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-sky-500/15 hover:bg-sky-500/25 text-sky-200 border border-sky-400/30 transition disabled:opacity-50"
                          >
                            {isIdentifying ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Database className="w-3.5 h-3.5" />
                            )}
                            {isIdentifying
                              ? 'Checking Audio & Databases…'
                              : ext
                                ? 'Re-Check External DB'
                                : 'Identify in Database'}
                          </button>

                          <button
                            type="button"
                            onClick={() => handleApplyGenericBeatSlot(candidate)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs text-zinc-300 bg-white/5 hover:bg-white/10 border border-white/10 transition"
                            title="Fill Artist: Various · Album: Beats · Track: Detected Genre"
                          >
                            <RotateCcw className="w-3 h-3" />
                            Various / Beats
                          </button>

                          <button
                            type="button"
                            onClick={() => handleApplySampleSlot(candidate)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs text-zinc-300 bg-white/5 hover:bg-white/10 border border-white/10 transition"
                            title="Fill Sample Library / Samples & Loops slots"
                          >
                            Sample Pack
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Editable Structured Label Form & Final Actions */}
                  <div className="p-4 bg-[#111520] flex flex-col gap-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                      <label className="flex flex-col gap-1">
                        <span className="text-[11px] font-medium text-zinc-400">Artist Slot</span>
                        <input
                          type="text"
                          value={draft.artist}
                          onChange={(e) => updateDraft(id, { artist: e.target.value })}
                          placeholder="e.g. Various"
                          className="w-full px-2.5 py-1.5 rounded-lg bg-[#0B0E15] border border-white/12 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-amber-400/60"
                        />
                      </label>

                      <label className="flex flex-col gap-1">
                        <span className="text-[11px] font-medium text-zinc-400">Album Slot</span>
                        <input
                          type="text"
                          value={draft.album}
                          onChange={(e) => updateDraft(id, { album: e.target.value })}
                          placeholder="e.g. Beats"
                          className="w-full px-2.5 py-1.5 rounded-lg bg-[#0B0E15] border border-white/12 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-amber-400/60"
                        />
                      </label>

                      <label className="flex flex-col gap-1">
                        <span className="text-[11px] font-medium text-zinc-400">Track Slot</span>
                        <input
                          type="text"
                          value={draft.title}
                          onChange={(e) => updateDraft(id, { title: e.target.value })}
                          placeholder="e.g. Hip-Hop or Song Title"
                          className="w-full px-2.5 py-1.5 rounded-lg bg-[#0B0E15] border border-white/12 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-amber-400/60"
                        />
                      </label>

                      <label className="flex flex-col gap-1">
                        <span className="text-[11px] font-medium text-zinc-400">Genre</span>
                        <select
                          value={
                            QUICK_GENRE_OPTIONS.includes(draft.genre)
                              ? draft.genre
                              : draft.genre || 'Instrumental'
                          }
                          onChange={(e) => {
                            const g = e.target.value;
                            const shouldSyncBeatTitle =
                              draft.artist === 'Various' &&
                              draft.album === 'Beats' &&
                              QUICK_GENRE_OPTIONS.includes(draft.title);
                            updateDraft(id, {
                              genre: g,
                              ...(shouldSyncBeatTitle ? { title: g } : {}),
                            });
                          }}
                          className="w-full px-2.5 py-1.5 rounded-lg bg-[#0B0E15] border border-white/12 text-xs text-white focus:outline-none focus:border-amber-400/60"
                        >
                          {!QUICK_GENRE_OPTIONS.includes(draft.genre) && draft.genre && (
                            <option value={draft.genre}>{draft.genre}</option>
                          )}
                          {QUICK_GENRE_OPTIONS.map((g) => (
                            <option key={g} value={g}>
                              {g}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <div className="text-[11px] text-zinc-400">
                        Preview:{' '}
                        <span className="text-zinc-200 font-medium">
                          {draft.artist || 'Various'} / {draft.album || 'Beats'} /{' '}
                          {draft.title || draft.genre}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void handleSaveLabel(candidate)}
                          disabled={isSaving || isIdentifying}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-amber-500 hover:bg-amber-400 text-zinc-950 transition disabled:opacity-50"
                        >
                          {isSaving ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Check className="w-3.5 h-3.5" />
                          )}
                          Save Label
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleDeleteUnnamed(candidate)}
                          disabled={isSaving || isIdentifying}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition disabled:opacity-50 border ${
                            candidate.matchedTrack
                              ? 'bg-rose-600 hover:bg-rose-500 text-white border-rose-500'
                              : 'bg-rose-500/10 hover:bg-rose-500/20 text-rose-200 border-rose-400/30'
                          }`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          {candidate.matchedTrack ? 'Delete Unnamed Duplicate' : 'Delete Track'}
                        </button>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })
          )}
        </div>

        {/* Bottom Undo Bar for Recently Deleted Tracks */}
        {recentlyDeleted.length > 0 && (
          <div className="px-5 py-3 bg-[#151A26] border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-zinc-300">
              <Undo2 className="w-4 h-4 text-amber-400 shrink-0" />
              <span>
                Removed{' '}
                <strong className="text-white">{recentlyDeleted[0].track.title}</strong>
                {recentlyDeleted.length > 1
                  ? ` and ${recentlyDeleted.length - 1} other ${recentlyDeleted.length - 1 === 1 ? 'track' : 'tracks'}`
                  : ''}{' '}
                from your library.
              </span>
            </div>
            <button
              type="button"
              onClick={() => void handleUndoDeleted(recentlyDeleted[0])}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white font-medium transition"
            >
              <Undo2 className="w-3.5 h-3.5" />
              Undo Last Delete
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
