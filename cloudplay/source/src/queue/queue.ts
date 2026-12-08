import { deduplicateTracks } from '../sources/match';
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
}

/**
 * PlayQueue with airtight Loop Modes (Off / All / One) + Loop Times (0 = infinite):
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
    this.manualQueue = [...tracks];
  }

  /**
   * Ensures `manualQueue` contains the currently playing track + upcoming queue
   * before adding a dragged or AI-matched track so we NEVER collapse an existing
   * multi-track queue down to a single track.
   */
  private seedManualQueueIfEmpty(fallbackPool?: Track[]): void {
    if (this.manualQueue.length > 0) return;
    const seen = new Set<string>();
    const seeded: Track[] = [];
    const base = [
      ...(this.current ? [this.current] : []),
      ...this.upNext,
      ...(fallbackPool ?? []),
    ];
    for (const t of base) {
      if (!seen.has(t.id)) {
        seen.add(t.id);
        seeded.push(t);
      }
    }
    this.manualQueue = seeded;
  }

  /**
   * Makes the provided playlist the active queue setting (mode = 'playlist')
   * without stopping the currently playing track.
   */
  syncPlaylistQueue(tracks: Track[]): void {
    this.manualQueue = [...tracks];
    this.mode = 'playlist';
    this.loopsCompleted = 0;
    this.rebuildUpNext(tracks, true);
  }

  /**
   * Inserts tracks (such as AI-discovered similar songs) at random positions
   * in the upcoming queue while preserving the current queue & loop pool.
   */
  insertRandomly(tracks: Track[], fallbackPool?: Track[]): Track[] {
    this.seedManualQueueIfEmpty(fallbackPool);
    const existingIds = new Set<string>([
      ...(this.current ? [this.current.id] : []),
      ...this.upNext.map((t) => t.id),
    ]);
    const inserted: Track[] = [];
    for (const track of tracks) {
      if (existingIds.has(track.id)) continue;
      existingIds.add(track.id);
      const pos = Math.floor(Math.random() * (this.upNext.length + 1));
      this.upNext.splice(pos, 0, track);
      this.passTracksRemaining += 1;
      if (!this.manualQueue.some((t) => t.id === track.id)) {
        const manualPos = Math.floor(Math.random() * (this.manualQueue.length + 1));
        this.manualQueue.splice(manualPos, 0, track);
      }
      inserted.push(track);
    }
    return inserted;
  }

  enqueue(track: Track, fallbackPool?: Track[]): void {
    this.seedManualQueueIfEmpty(fallbackPool);
    if (!this.manualQueue.some((t) => t.id === track.id)) {
      this.manualQueue.push(track);
    }
    if (this.current?.id !== track.id && !this.upNext.some((t) => t.id === track.id)) {
      this.upNext.push(track);
      this.passTracksRemaining += 1;
    }
  }

  enqueueNext(track: Track, fallbackPool?: Track[]): void {
    this.seedManualQueueIfEmpty(fallbackPool);
    if (!this.manualQueue.some((t) => t.id === track.id)) {
      const curIdx = this.current
        ? this.manualQueue.findIndex((t) => t.id === this.current!.id)
        : -1;
      if (curIdx >= 0) {
        this.manualQueue.splice(curIdx + 1, 0, track);
      } else {
        this.manualQueue.unshift(track);
      }
    }
    if (this.current?.id === track.id) return;
    const alreadyInUpNext = this.upNext.some((t) => t.id === track.id);
    this.upNext = [track, ...this.upNext.filter((t) => t.id !== track.id)];
    if (!alreadyInUpNext) {
      this.passTracksRemaining += 1;
    }
  }

  clearQueue(): void {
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
    this.rebuildUpNext(pool, true);
  }

  private resolveSourcePool(pool: Track[]): Track[] {
    if (this.mode === 'playlist') {
      return this.manualQueue.length > 0 ? this.manualQueue : pool;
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
    };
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
