import { deduplicateTracks } from '../sources/match';
import { Track } from '../sources/types';

export type PlayMode = 'playlist' | 'random' | 'sources';
export type RepeatMode = 'off' | 'all' | 'one';

export interface QueueSnapshot {
  mode: PlayMode;
  repeat: boolean;
  repeatMode: RepeatMode;
  past: Track[];
  current: Track | null;
  upNext: Track[];
  manualQueue: Track[];
}

/**
 * PlayQueue with v0.8 loop modes (Off / All / One):
 * - Going back after a mode change returns to the exact previously played track
 * - Last track of a non-repeating queue plays to the end without repeating in "Played"
 * - Random & Sources modes deduplicate cross-source copies while preserving fallbacks
 * - Loop One replays the active track/video on auto-end while manual Next still advances
 */
export class PlayQueue {
  private mode: PlayMode = 'playlist';
  private repeatMode: RepeatMode = 'all';
  private past: Track[] = [];
  private current: Track | null = null;
  private manualQueue: Track[] = [];
  private upNext: Track[] = [];

  setMode(mode: PlayMode, pool: Track[]): void {
    this.mode = mode;
    this.rebuildUpNext(pool);
  }

  getMode(): PlayMode {
    return this.mode;
  }

  setRepeat(repeat: boolean): void {
    this.repeatMode = repeat ? 'all' : 'off';
  }

  getRepeat(): boolean {
    return this.repeatMode !== 'off';
  }

  setRepeatMode(mode: RepeatMode, pool?: Track[]): void {
    this.repeatMode = mode;
    if (pool) {
      this.rebuildUpNext(pool);
    }
  }

  getRepeatMode(): RepeatMode {
    return this.repeatMode;
  }

  setManualQueue(tracks: Track[]): void {
    this.manualQueue = [...tracks];
  }

  enqueue(track: Track): void {
    this.manualQueue.push(track);
    this.upNext.push(track);
  }

  enqueueNext(track: Track): void {
    this.manualQueue.unshift(track);
    this.upNext.unshift(track);
  }

  clearQueue(): void {
    this.manualQueue = [];
    this.upNext = [];
  }

  playNow(track: Track, pool: Track[]): void {
    if (this.current && this.current.id !== track.id) {
      this.past.push(this.current);
      if (this.past.length > 100) this.past.shift();
    }
    this.current = track;
    this.rebuildUpNext(pool);
  }

  rebuildUpNext(pool: Track[]): void {
    const sourcePool =
      this.mode === 'playlist'
        ? this.manualQueue.length > 0
          ? this.manualQueue
          : pool
        : deduplicateTracks(pool);

    if (sourcePool.length === 0) {
      this.upNext = [];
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
  }

  advance(pool: Track[], options?: { isAutoAdvance?: boolean; suppressLoop?: boolean }): Track | null {
    const isAuto = Boolean(options?.isAutoAdvance);
    const effectiveMode: RepeatMode = options?.suppressLoop ? 'off' : this.repeatMode;

    if (isAuto && effectiveMode === 'one' && this.current) {
      return this.current;
    }

    if (this.upNext.length === 0) {
      if (effectiveMode !== 'all') {
        return null;
      }
      this.rebuildUpNext(pool);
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

    if (this.upNext.length === 0 && effectiveMode === 'all') {
      this.rebuildUpNext(pool);
    }
    return next;
  }

  back(): Track | null {
    if (this.past.length === 0) return null;
    const prev = this.past.pop()!;
    if (this.current) {
      this.upNext.unshift(this.current);
    }
    this.current = prev;
    return prev;
  }

  hasNext(options?: { isAutoAdvance?: boolean; suppressLoop?: boolean }): boolean {
    const effectiveMode: RepeatMode = options?.suppressLoop ? 'off' : this.repeatMode;
    if (options?.isAutoAdvance && effectiveMode === 'one' && this.current) {
      return true;
    }
    return this.upNext.length > 0 || effectiveMode === 'all';
  }

  getSnapshot(): QueueSnapshot {
    return {
      mode: this.mode,
      repeat: this.repeatMode !== 'off',
      repeatMode: this.repeatMode,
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
