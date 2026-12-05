import { deduplicateTracks } from '../sources/match';
import { Track } from '../sources/types';

export type PlayMode = 'playlist' | 'random' | 'sources';

export interface QueueSnapshot {
  mode: PlayMode;
  repeat: boolean;
  past: Track[];
  current: Track | null;
  upNext: Track[];
  manualQueue: Track[];
}

/**
 * PlayQueue with v0.3 edge-case fixes:
 * - Going back after a mode change returns to the exact previously played track
 * - Last track of a non-repeating queue plays to the end without repeating in "Played"
 * - Random & Sources modes deduplicate cross-source copies while preserving fallbacks
 */
export class PlayQueue {
  private mode: PlayMode = 'playlist';
  private repeat = true;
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
    this.repeat = repeat;
  }

  getRepeat(): boolean {
    return this.repeat;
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

    if (this.mode === 'playlist') {
      const idx = this.current ? sourcePool.findIndex((t) => t.id === this.current!.id) : -1;
      if (idx >= 0) {
        const after = sourcePool.slice(idx + 1);
        const before = this.repeat ? sourcePool.slice(0, idx) : [];
        this.upNext = [...after, ...before];
      } else {
        this.upNext = [...sourcePool];
      }
    } else {
      const remaining = sourcePool.filter((t) => t.id !== this.current?.id);
      this.upNext = this.shuffle(remaining);
    }
  }

  advance(pool: Track[]): Track | null {
    if (this.upNext.length === 0) {
      if (!this.repeat) {
        return null;
      }
      this.rebuildUpNext(pool);
      if (this.upNext.length === 0) return null;
    }

    const next = this.upNext.shift()!;
    if (this.current) {
      this.past.push(this.current);
      if (this.past.length > 100) this.past.shift();
    }
    this.current = next;

    if (this.upNext.length === 0 && this.repeat) {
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

  hasNext(): boolean {
    return this.upNext.length > 0 || this.repeat;
  }

  getSnapshot(): QueueSnapshot {
    return {
      mode: this.mode,
      repeat: this.repeat,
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
