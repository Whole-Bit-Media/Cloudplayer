import { deduplicateTracks, getTrackDedupeKey } from '../sources/match';
import { Track } from '../sources/types';

export type PlayMode = 'playlist' | 'random' | 'sources';
export type RepeatMode = 'off' | 'all' | 'one';

export interface QueueSnapshot {
  mode: PlayMode;
  repeat: boolean;
  repeatMode: RepeatMode;
  /** Number of repeat passes when loop is ON (0 = infinite). */
  loopCount: number;
  /** Remaining repeat passes when loopCount > 0, or null when infinite/off. */
  loopsRemaining: number | null;
  past: Track[];
  current: Track | null;
  upNext: Track[];
  manualQueue: Track[];
  /** Track IDs currently locked into an infinite Selection Loop (Shift-select -> Right-click). */
  selectionLoopIds: string[];
}

/**
 * PlayQueue with airtight Loop Modes (Off / All / One) + Loop Times (0 = infinite)
 * + Shift-Selected Infinite Selection Loop:
 * - Selection Loop locks infinite looping strictly to the selected tracks until released
 * - Loop One replays the active track/video on auto-end up to `loopCount` times (0 = infinite)
 * - Loop All plays through EVERY track in the active queue/list and loops up to `loopCount` times (0 = infinite)
 * - Dragging / enqueueing / AI-inserting tracks NEVER wipes out the active queue or shrinks it to 1 track
 * - Going back after a mode change returns to the exact previously played track
 */
export class PlayQueue {
  private mode: PlayMode = 'playlist';
  private repeatMode: RepeatMode = 'all';
  private loopCount = 0; // 0 = infinite
  private loopsCompleted = 0;
  private passTracksRemaining = 0;
  private past: Track[] = [];
  private current: Track | null = null;
  private manualQueue: Track[] = [];
  private upNext: Track[] = [];
  private selectionLoopTracks: Track[] | null = null;

  setMode(mode: PlayMode, pool: Track[]): void {
    this.mode = mode;
    this.loopsCompleted = 0;
    this.rebuildUpNext(pool, true);
  }

  getMode(): PlayMode {
    return this.mode;
  }

  setRepeat(repeat: boolean): void {
    this.repeatMode = repeat ? 'all' : 'off';
    this.loopsCompleted = 0;
  }

  getRepeat(): boolean {
    return this.repeatMode !== 'off';
  }

  setRepeatMode(mode: RepeatMode, pool?: Track[]): void {
    this.repeatMode = mode;
    this.loopsCompleted = 0;
    if (pool) {
      // Preserve custom upNext ordering when simply toggling Loop One / All / Off
      if (this.upNext.length === 0 && mode === 'all') {
        this.rebuildUpNext(pool, true);
      } else {
        this.passTracksRemaining = this.upNext.length;
      }
    }
  }

  getRepeatMode(): RepeatMode {
    return this.repeatMode;
  }

  setLoopCount(count: number): void {
    const normalized = Number.isFinite(count) ? Math.max(0, Math.min(999, Math.floor(count))) : 0;
    this.loopCount = normalized;
    this.loopsCompleted = 0;
  }

  getLoopCount(): number {
    return this.loopCount;
  }

  setManualQueue(tracks: Track[]): void {
    this.manualQueue = deduplicateTracks(tracks);
  }

  /**
   * Ensures `manualQueue` contains the currently playing track + upcoming queue
   * before adding a dragged or AI-matched track so we NEVER collapse an existing
   * multi-track queue down to a single track.
   */
  private seedManualQueueIfEmpty(fallbackPool?: Track[]): void {
    if (this.manualQueue.length > 0) return;
    const base = [
      ...(this.current ? [this.current] : []),
      ...this.upNext,
      ...(fallbackPool ?? []),
    ];
    this.manualQueue = deduplicateTracks(base);
  }

  /**
   * Makes the provided playlist the active queue setting (mode = 'playlist')
   * without stopping the currently playing track.
   */
  syncPlaylistQueue(tracks: Track[]): void {
    const clean = deduplicateTracks(tracks);
    this.manualQueue = clean;
    this.mode = 'playlist';
    this.loopsCompleted = 0;
    this.rebuildUpNext(clean, true);
  }

  /**
   * Updates the active queue pool to the provided tracks in either sequential order
   * (`mode = 'playlist'`) or freshly randomized order (`mode = 'random'`), keeping the
   * currently playing track undisturbed.
   */
  syncLibraryOrder(tracks: Track[], randomized: boolean): void {
    const clean = deduplicateTracks(tracks);
    if (clean.length === 0) return;
    this.manualQueue = clean;
    this.mode = randomized ? 'random' : 'playlist';
    this.loopsCompleted = 0;
    if (randomized) {
      const curId = this.current?.id;
      const curKey = this.current ? getTrackDedupeKey(this.current) : null;
      const ordered = clean.filter(
        (t) => t.id !== curId && (!curKey || getTrackDedupeKey(t) !== curKey)
      );
      this.upNext = ordered;
      this.passTracksRemaining = ordered.length;
    } else {
      this.rebuildUpNext(clean, true);
    }
  }

  /**
   * Scopes the active queue pool to a genre/category list while PRESERVING
   * the user's current playMode (playlist / random / sources), repeatMode, and loopCount.
   */
  syncViewPool(tracks: Track[]): void {
    const clean = deduplicateTracks(tracks);
    if (clean.length === 0) return;
    this.manualQueue = clean;
    this.loopsCompleted = 0;
    this.rebuildUpNext(clean, true);
  }

  /**
   * Inserts tracks (such as AI-discovered similar songs) at random positions
   * in the upcoming queue while preserving the current queue & loop pool.
   */
  insertRandomly(tracks: Track[], fallbackPool?: Track[]): Track[] {
    this.seedManualQueueIfEmpty(fallbackPool);
    const existingKeys = new Set<string>([
      ...(this.current ? [getTrackDedupeKey(this.current)] : []),
      ...this.upNext.map((t) => getTrackDedupeKey(t)),
    ]);
    const manualKeys = new Set<string>(this.manualQueue.map((t) => getTrackDedupeKey(t)));
    const inserted: Track[] = [];
    for (const track of deduplicateTracks(tracks)) {
      const k = getTrackDedupeKey(track);
      if (existingKeys.has(k)) continue;
      existingKeys.add(k);
      const pos = Math.floor(Math.random() * (this.upNext.length + 1));
      this.upNext.splice(pos, 0, track);
      this.passTracksRemaining += 1;
      if (!manualKeys.has(k)) {
        manualKeys.add(k);
        const manualPos = Math.floor(Math.random() * (this.manualQueue.length + 1));
        this.manualQueue.splice(manualPos, 0, track);
      }
      inserted.push(track);
    }
    return inserted;
  }

  enqueue(track: Track, fallbackPool?: Track[]): void {
    this.seedManualQueueIfEmpty(fallbackPool);
    const k = getTrackDedupeKey(track);
    if (!this.manualQueue.some((t) => t.id === track.id || getTrackDedupeKey(t) === k)) {
      this.manualQueue.push(track);
    }
    const isCurrent = this.current && (this.current.id === track.id || getTrackDedupeKey(this.current) === k);
    if (!isCurrent && !this.upNext.some((t) => t.id === track.id || getTrackDedupeKey(t) === k)) {
      this.upNext.push(track);
      this.passTracksRemaining += 1;
    }
  }

  enqueueNext(track: Track, fallbackPool?: Track[]): void {
    this.seedManualQueueIfEmpty(fallbackPool);
    const k = getTrackDedupeKey(track);
    if (!this.manualQueue.some((t) => t.id === track.id || getTrackDedupeKey(t) === k)) {
      const curIdx = this.current
        ? this.manualQueue.findIndex((t) => t.id === this.current!.id)
        : -1;
      if (curIdx >= 0) {
        this.manualQueue.splice(curIdx + 1, 0, track);
      } else {
        this.manualQueue.unshift(track);
      }
    }
    if (this.current && (this.current.id === track.id || getTrackDedupeKey(this.current) === k)) return;
    const alreadyInUpNext = this.upNext.some((t) => t.id === track.id || getTrackDedupeKey(t) === k);
    this.upNext = [
      track,
      ...this.upNext.filter((t) => t.id !== track.id && getTrackDedupeKey(t) !== k),
    ];
    if (!alreadyInUpNext) {
      this.passTracksRemaining += 1;
    }
  }

  setSelectionLoop(tracks: Track[]): Track | null {
    const clean = deduplicateTracks(tracks);
    if (clean.length === 0) return null;

    this.selectionLoopTracks = clean;
    this.manualQueue = [...clean];
    this.mode = 'playlist';
    this.repeatMode = 'all';
    this.loopCount = 0; // infinite
    this.loopsCompleted = 0;

    const first = clean[0];
    if (this.current && this.current.id !== first.id) {
      this.past.push(this.current);
      if (this.past.length > 100) this.past.shift();
    }
    this.current = first;
    this.upNext = clean.slice(1);
    this.passTracksRemaining = this.upNext.length;
    return first;
  }

  addToSelectionLoop(tracks: Track[]): { addedCount: number; startedTrack: Track | null; totalCount: number } {
    const incoming = deduplicateTracks(tracks);
    if (incoming.length === 0) {
      return {
        addedCount: 0,
        startedTrack: null,
        totalCount: this.selectionLoopTracks?.length ?? 0,
      };
    }

    if (!this.selectionLoopTracks || this.selectionLoopTracks.length === 0) {
      // Start a new infinite selection loop; keep current track playing if one is already active
      const base = deduplicateTracks([...(this.current ? [this.current] : []), ...incoming]);
      this.selectionLoopTracks = base;
      this.manualQueue = [...base];
      this.mode = 'playlist';
      this.repeatMode = 'all';
      this.loopCount = 0;
      this.loopsCompleted = 0;
      if (!this.current) {
        this.current = base[0];
        this.upNext = base.slice(1);
        this.passTracksRemaining = this.upNext.length;
        return { addedCount: base.length, startedTrack: base[0], totalCount: base.length };
      }
      this.rebuildUpNext(base, true);
      return { addedCount: incoming.length, startedTrack: null, totalCount: base.length };
    }

    const existingKeys = new Set(this.selectionLoopTracks.map((t) => getTrackDedupeKey(t)));
    let addedCount = 0;
    for (const t of incoming) {
      const k = getTrackDedupeKey(t);
      if (!existingKeys.has(k)) {
        existingKeys.add(k);
        this.selectionLoopTracks.push(t);
        this.manualQueue.push(t);
        const isCurrent = this.current && (this.current.id === t.id || getTrackDedupeKey(this.current) === k);
        if (!isCurrent && !this.upNext.some((u) => u.id === t.id || getTrackDedupeKey(u) === k)) {
          this.upNext.push(t);
          this.passTracksRemaining += 1;
        }
        addedCount += 1;
      }
    }
    this.repeatMode = 'all';
    this.loopCount = 0;
    return {
      addedCount,
      startedTrack: null,
      totalCount: this.selectionLoopTracks.length,
    };
  }

  clearSelectionLoop(): boolean {
    if (!this.selectionLoopTracks) return false;
    this.selectionLoopTracks = null;
    return true;
  }

  hasSelectionLoop(): boolean {
    return Boolean(this.selectionLoopTracks && this.selectionLoopTracks.length > 0);
  }

  getSelectionLoopIds(): string[] {
    return this.selectionLoopTracks ? this.selectionLoopTracks.map((t) => t.id) : [];
  }

  clearQueue(): void {
    this.selectionLoopTracks = null;
    this.manualQueue = [];
    this.upNext = [];
    this.loopsCompleted = 0;
    this.passTracksRemaining = 0;
  }

  playNow(track: Track, pool: Track[]): void {
    if (this.current && this.current.id !== track.id) {
      this.past.push(this.current);
      if (this.past.length > 100) this.past.shift();
    }
    this.current = track;
    this.loopsCompleted = 0;
    // If not in a selection loop and user clicked a track outside a stale manualQueue, sync to pool
    if (
      !this.selectionLoopTracks &&
      this.mode === 'playlist' &&
      this.manualQueue.length > 0 &&
      !this.manualQueue.some((t) => t.id === track.id) &&
      pool.some((t) => t.id === track.id)
    ) {
      this.manualQueue = [...pool];
    }
    this.rebuildUpNext(pool, true);
  }

  /**
   * Bumps a track (e.g. picked from the search bar dropdown) directly into the active slot
   * without disturbing, reordering, or rebuilding the rest of the existing queue, mode, or loop settings.
   */
  bumpAndPlayNow(track: Track, fallbackPool?: Track[]): void {
    this.seedManualQueueIfEmpty(fallbackPool);
    const k = getTrackDedupeKey(track);
    if (this.current && (this.current.id === track.id || getTrackDedupeKey(this.current) === k)) {
      return;
    }
    if (this.current) {
      this.past.push(this.current);
      if (this.past.length > 100) this.past.shift();
    }
    // Remove any pending copy of the bumped track from upNext so it does not repeat back-to-back
    this.upNext = this.upNext.filter((t) => t.id !== track.id && getTrackDedupeKey(t) !== k);
    this.current = track;
    this.loopsCompleted = 0;
    this.passTracksRemaining = this.upNext.length;
  }

  /**
   * Jumps directly to a clicked track inside the visible Queue (`upNext` or `past`)
   * without reshuffling or wiping out the remaining queue order.
   */
  jumpToQueuedTrack(track: Track, fallbackPool?: Track[]): void {
    this.seedManualQueueIfEmpty(fallbackPool);
    const k = getTrackDedupeKey(track);
    if (this.current && (this.current.id === track.id || getTrackDedupeKey(this.current) === k)) {
      return;
    }

    const idx = this.upNext.findIndex(
      (t) => t.id === track.id || getTrackDedupeKey(t) === k
    );
    if (idx >= 0) {
      if (this.current) {
        this.past.push(this.current);
      }
      // Keep any tracks skipped over in past history so Back can still reach them
      if (idx > 0) {
        for (let i = 0; i < idx; i++) {
          this.past.push(this.upNext[i]);
        }
      }
      if (this.past.length > 100) {
        this.past = this.past.slice(-100);
      }
      const chosen = this.upNext[idx];
      this.current = chosen;
      this.upNext = this.upNext.slice(idx + 1);
      this.loopsCompleted = 0;
      if (this.upNext.length === 0 && this.repeatMode === 'all') {
        this.rebuildUpNext(fallbackPool ?? this.manualQueue, true);
      } else {
        this.passTracksRemaining = this.upNext.length;
      }
      return;
    }

    // Track came from Past (or elsewhere): bump cleanly without disturbing Up Next
    this.bumpAndPlayNow(track, fallbackPool);
  }

  private resolveSourcePool(pool: Track[]): Track[] {
    if (this.selectionLoopTracks && this.selectionLoopTracks.length > 0) {
      return deduplicateTracks(this.selectionLoopTracks);
    }
    if ((this.mode === 'playlist' || this.mode === 'random') && this.manualQueue.length > 0) {
      return deduplicateTracks(this.manualQueue);
    }
    return deduplicateTracks(pool);
  }

  rebuildUpNext(pool: Track[], resetPass = false): void {
    const sourcePool = this.resolveSourcePool(pool);

    if (sourcePool.length === 0) {
      this.upNext = [];
      if (resetPass) this.passTracksRemaining = 0;
      return;
    }

    const wrapAll = this.repeatMode === 'all';

    if (this.mode === 'playlist') {
      const idx = this.current ? sourcePool.findIndex((t) => t.id === this.current!.id) : -1;
      if (idx >= 0) {
        const after = sourcePool.slice(idx + 1);
        const before = wrapAll ? sourcePool.slice(0, idx) : [];
        this.upNext = [...after, ...before];
      } else {
        this.upNext = [...sourcePool];
      }
    } else {
      const remaining = sourcePool.filter((t) => t.id !== this.current?.id);
      this.upNext = this.shuffle(remaining);
    }

    if (resetPass) {
      this.passTracksRemaining = this.upNext.length;
    }
  }

  private canStartAnotherLoop(): boolean {
    return this.loopCount === 0 || this.loopsCompleted < this.loopCount;
  }

  private buildNextLoopCycle(pool: Track[]): Track[] {
    const sourcePool = this.resolveSourcePool(pool);
    if (sourcePool.length === 0) return [];
    if (this.mode === 'playlist') {
      const idx = this.current ? sourcePool.findIndex((t) => t.id === this.current!.id) : -1;
      if (idx >= 0) {
        return [...sourcePool.slice(idx + 1), ...sourcePool.slice(0, idx + 1)];
      }
      return [...sourcePool];
    }
    const others = sourcePool.filter((t) => t.id !== this.current?.id);
    if (others.length === 0) return [...sourcePool];
    const shuffled = this.shuffle(others);
    return this.current ? [...shuffled, this.current] : shuffled;
  }

  advance(pool: Track[], options?: { isAutoAdvance?: boolean; suppressLoop?: boolean }): Track | null {
    const isAuto = Boolean(options?.isAutoAdvance);
    const effectiveMode: RepeatMode = options?.suppressLoop ? 'off' : this.repeatMode;

    // 1. Loop One (auto-advance): replay active track up to loopCount times (0 = infinite)
    if (isAuto && effectiveMode === 'one' && this.current) {
      if (this.canStartAnotherLoop()) {
        this.loopsCompleted += 1;
        return this.current;
      }
      return null;
    }

    // 2. Manual skip ("Next" button) always advances cleanly and resets finite loop counter
    if (!isAuto) {
      if (this.upNext.length === 0) {
        if (effectiveMode === 'off') return null;
        this.rebuildUpNext(pool, true);
        if (this.upNext.length === 0) {
          return this.current ?? null;
        }
      }
      const next = this.upNext.shift()!;
      if (this.current) {
        this.past.push(this.current);
        if (this.past.length > 100) this.past.shift();
      }
      this.current = next;
      this.loopsCompleted = 0;
      if (this.upNext.length === 0 && effectiveMode === 'all') {
        this.rebuildUpNext(pool, false);
      }
      this.passTracksRemaining = this.upNext.length;
      return next;
    }

    // 3. Auto-advance with Loop Off: play remaining upNext items then stop
    if (effectiveMode === 'off') {
      if (this.upNext.length === 0) return null;
      const next = this.upNext.shift()!;
      if (this.current) {
        this.past.push(this.current);
        if (this.past.length > 100) this.past.shift();
      }
      this.current = next;
      this.passTracksRemaining = this.upNext.length;
      return next;
    }

    // 4. Auto-advance with Loop All (0 = infinite, >0 = finite repeat passes)
    // First drain any tracks still remaining in the current pass
    if (this.upNext.length > 0 && (this.loopCount === 0 || this.passTracksRemaining > 0)) {
      const next = this.upNext.shift()!;
      if (this.current) {
        this.past.push(this.current);
        if (this.past.length > 100) this.past.shift();
      }
      this.current = next;
      if (this.passTracksRemaining > 0) {
        this.passTracksRemaining -= 1;
      }
      // Keep upNext populated in infinite Loop All so the Queue panel stays alive
      if (this.upNext.length === 0 && this.loopCount === 0) {
        this.rebuildUpNext(pool, false);
      }
      return next;
    }

    // Current full pass has finished — check whether another loop pass is allowed
    if (!this.canStartAnotherLoop()) {
      return null;
    }

    this.loopsCompleted += 1;

    // If there are still queued tracks waiting in upNext (finite loop boundary), start the next pass from them
    if (this.upNext.length > 0) {
      const next = this.upNext.shift()!;
      if (this.current) {
        this.past.push(this.current);
        if (this.past.length > 100) this.past.shift();
      }
      this.current = next;
      const cycle = this.buildNextLoopCycle(pool);
      this.passTracksRemaining = Math.max(0, cycle.length - 1);
      if (this.upNext.length === 0) {
        this.rebuildUpNext(pool, false);
      }
      return next;
    }

    // Rebuild next loop cycle
    const nextCycle = this.buildNextLoopCycle(pool);
    if (nextCycle.length === 0) {
      return this.current ?? null;
    }
    if (nextCycle.length === 1 && this.current && nextCycle[0].id === this.current.id) {
      this.passTracksRemaining = 0;
      return this.current;
    }

    this.upNext = nextCycle;
    const next = this.upNext.shift()!;
    if (this.current && this.current.id !== next.id) {
      this.past.push(this.current);
      if (this.past.length > 100) this.past.shift();
    }
    this.current = next;
    this.passTracksRemaining = this.upNext.length;
    if (this.upNext.length === 0 && this.loopCount === 0) {
      this.rebuildUpNext(pool, false);
    }
    return next;
  }

  back(): Track | null {
    if (this.past.length === 0) return null;
    const prev = this.past.pop()!;
    if (this.current) {
      this.upNext.unshift(this.current);
      this.passTracksRemaining += 1;
    }
    this.current = prev;
    this.loopsCompleted = 0;
    return prev;
  }

  hasNext(options?: { isAutoAdvance?: boolean; suppressLoop?: boolean }): boolean {
    const isAuto = Boolean(options?.isAutoAdvance);
    const effectiveMode: RepeatMode = options?.suppressLoop ? 'off' : this.repeatMode;

    if (isAuto && effectiveMode === 'one' && this.current) {
      return this.canStartAnotherLoop();
    }
    if (isAuto && effectiveMode === 'all') {
      if (this.upNext.length > 0 && (this.loopCount === 0 || this.passTracksRemaining > 0)) {
        return true;
      }
      return this.canStartAnotherLoop() && (this.upNext.length > 0 || Boolean(this.current));
    }
    return this.upNext.length > 0 || effectiveMode === 'all';
  }

  /**
   * Non-mutating peek at which track will play next on auto-advance.
   * Used to prevent premature crossfade when the next track is the same track or a video.
   */
  peekNextAutoTrack(pool: Track[], suppressLoop = false): Track | null {
    const effectiveMode: RepeatMode = suppressLoop ? 'off' : this.repeatMode;
    if (effectiveMode === 'one' && this.current) {
      return this.canStartAnotherLoop() ? this.current : null;
    }
    if (effectiveMode === 'off') {
      return this.upNext[0] ?? null;
    }
    // Loop All
    if (this.upNext.length > 0 && (this.loopCount === 0 || this.passTracksRemaining > 0)) {
      return this.upNext[0];
    }
    if (!this.canStartAnotherLoop()) return null;
    if (this.upNext.length > 0) return this.upNext[0];
    const sourcePool = this.resolveSourcePool(pool);
    if (sourcePool.length === 0) return this.current ?? null;
    if (sourcePool.length === 1) return sourcePool[0];
    if (this.mode === 'playlist') {
      const idx = this.current ? sourcePool.findIndex((t) => t.id === this.current!.id) : -1;
      return sourcePool[(idx + 1) % sourcePool.length] ?? sourcePool[0];
    }
    return sourcePool.find((t) => t.id !== this.current?.id) ?? sourcePool[0];
  }

  getSnapshot(): QueueSnapshot {
    const loopsRemaining =
      this.repeatMode !== 'off' && this.loopCount > 0
        ? Math.max(0, this.loopCount - this.loopsCompleted)
        : null;
    return {
      mode: this.mode,
      repeat: this.repeatMode !== 'off',
      repeatMode: this.repeatMode,
      loopCount: this.loopCount,
      loopsRemaining,
      past: [...this.past],
      current: this.current,
      upNext: [...this.upNext],
      manualQueue: [...this.manualQueue],
      selectionLoopIds: this.getSelectionLoopIds(),
    };
  }

  hasActiveQueue(): boolean {
    return Boolean(
      this.current ||
        this.upNext.length > 0 ||
        this.manualQueue.length > 0 ||
        (this.selectionLoopTracks && this.selectionLoopTracks.length > 0)
    );
  }

  exportState(): {
    mode: PlayMode;
    repeatMode: RepeatMode;
    loopCount: number;
    loopsCompleted: number;
    passTracksRemaining: number;
    current: Track | null;
    upNext: Track[];
    past: Track[];
    manualQueue: Track[];
    selectionLoopTracks: Track[] | null;
  } {
    return {
      mode: this.mode,
      repeatMode: this.repeatMode,
      loopCount: this.loopCount,
      loopsCompleted: this.loopsCompleted,
      passTracksRemaining: this.passTracksRemaining,
      current: this.current,
      upNext: [...this.upNext],
      past: [...this.past],
      manualQueue: [...this.manualQueue],
      selectionLoopTracks: this.selectionLoopTracks ? [...this.selectionLoopTracks] : null,
    };
  }

  restoreState(data: {
    mode: PlayMode;
    repeatMode: RepeatMode;
    loopCount: number;
    loopsCompleted: number;
    passTracksRemaining: number;
    current: Track | null;
    upNext: Track[];
    past: Track[];
    manualQueue: Track[];
    selectionLoopTracks: Track[] | null;
  }): void {
    this.mode = data.mode;
    this.repeatMode = data.repeatMode;
    this.loopCount = Number.isFinite(data.loopCount)
      ? Math.max(0, Math.min(999, Math.floor(data.loopCount)))
      : 0;
    this.loopsCompleted = Number.isFinite(data.loopsCompleted)
      ? Math.max(0, Math.floor(data.loopsCompleted))
      : 0;
    this.current = data.current;
    const curKey = this.current ? getTrackDedupeKey(this.current) : null;
    this.upNext = deduplicateTracks(data.upNext).filter(
      (t) => !curKey || (t.id !== this.current?.id && getTrackDedupeKey(t) !== curKey)
    );
    this.past = data.past.slice(-100);
    this.manualQueue = deduplicateTracks(data.manualQueue);
    this.selectionLoopTracks =
      data.selectionLoopTracks && data.selectionLoopTracks.length > 0
        ? deduplicateTracks(data.selectionLoopTracks)
        : null;
    this.passTracksRemaining = Number.isFinite(data.passTracksRemaining)
      ? Math.min(this.upNext.length, Math.max(0, Math.floor(data.passTracksRemaining)))
      : this.upNext.length;
  }

  /**
   * Refreshes restored track objects with live catalog entries (artwork, metadata, handles)
   * without disturbing the saved queue order.
   */
  rehydrateTracks(catalog: Track[]): boolean {
    if (catalog.length === 0) return false;
    const byId = new Map<string, Track>();
    for (const t of catalog) {
      byId.set(t.id, t);
    }
    let updated = false;
    const resolve = (t: Track): Track => {
      const live = byId.get(t.id);
      if (live && live !== t) {
        updated = true;
        return live;
      }
      return t;
    };

    if (this.current) {
      this.current = resolve(this.current);
    }
    if (this.upNext.length > 0) {
      this.upNext = this.upNext.map(resolve);
    }
    if (this.past.length > 0) {
      this.past = this.past.map(resolve);
    }
    if (this.manualQueue.length > 0) {
      this.manualQueue = this.manualQueue.map(resolve);
    }
    if (this.selectionLoopTracks && this.selectionLoopTracks.length > 0) {
      this.selectionLoopTracks = this.selectionLoopTracks.map(resolve);
    }
    return updated;
  }

  removeTrackById(trackId: string): { wasCurrent: boolean; removed: boolean } {
    let removed = false;
    let wasCurrent = false;
    if (this.current?.id === trackId) {
      this.current = null;
      wasCurrent = true;
      removed = true;
    }
    const prevUpLen = this.upNext.length;
    this.upNext = this.upNext.filter((t) => t.id !== trackId);
    if (this.upNext.length !== prevUpLen) removed = true;

    const prevManualLen = this.manualQueue.length;
    this.manualQueue = this.manualQueue.filter((t) => t.id !== trackId);
    if (this.manualQueue.length !== prevManualLen) removed = true;

    const prevPastLen = this.past.length;
    this.past = this.past.filter((t) => t.id !== trackId);
    if (this.past.length !== prevPastLen) removed = true;

    if (this.selectionLoopTracks) {
      const prevSelLen = this.selectionLoopTracks.length;
      this.selectionLoopTracks = this.selectionLoopTracks.filter((t) => t.id !== trackId);
      if (this.selectionLoopTracks.length !== prevSelLen) removed = true;
      if (this.selectionLoopTracks.length === 0) {
        this.selectionLoopTracks = null;
      }
    }
    if (removed) {
      this.passTracksRemaining = Math.min(this.passTracksRemaining, this.upNext.length);
    }
    return { wasCurrent, removed };
  }

  removeTracksByIds(
    trackIds: string[],
    options?: { includeCurrent?: boolean }
  ): { removedCount: number; removedCurrent: boolean } {
    const idSet = new Set(trackIds);
    if (idSet.size === 0) return { removedCount: 0, removedCurrent: false };

    let removedCount = 0;
    let removedCurrent = false;

    if (options?.includeCurrent && this.current && idSet.has(this.current.id)) {
      this.current = null;
      removedCurrent = true;
      removedCount += 1;
    }

    const beforeUp = this.upNext.length;
    this.upNext = this.upNext.filter((t) => !idSet.has(t.id));
    removedCount += beforeUp - this.upNext.length;

    const beforePast = this.past.length;
    this.past = this.past.filter((t) => !idSet.has(t.id));
    removedCount += beforePast - this.past.length;

    // Also keep manualQueue and selectionLoopTracks synced so removed tracks don't immediately respawn on loop
    this.manualQueue = this.manualQueue.filter((t) => !idSet.has(t.id));
    if (this.selectionLoopTracks) {
      this.selectionLoopTracks = this.selectionLoopTracks.filter((t) => !idSet.has(t.id));
      if (this.selectionLoopTracks.length === 0) {
        this.selectionLoopTracks = null;
      }
    }

    if (removedCount > 0) {
      this.passTracksRemaining = Math.min(this.passTracksRemaining, this.upNext.length);
    }

    return { removedCount, removedCurrent };
  }

  private shuffle<T>(arr: T[]): T[] {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }
}
