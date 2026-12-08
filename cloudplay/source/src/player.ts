import { IAudioEngine } from './audio/types';
import { YouTubeDeckController } from './audio/youtubeDeck';
import { PlayMode, PlayQueue, QueueSnapshot, RepeatMode } from './queue/queue';
import { findAlternateCopies } from './sources/match';
import { MusicSourceProvider, Track } from './sources/types';
import { HistoryStore } from './storage/stores';

export interface PlayerNotice {
  id: number;
  message: string;
  tone: 'info' | 'warning' | 'error';
}

/**
 * High-level Player orchestrator.
 * Strictly decoupled from HTMLAudioElement/AudioContext via IAudioEngine,
 * and coordinates seamless crossfades + commercial fade-outs with YouTubeDeckController.
 */
export class CloudPlayer {
  private providers = new Map<string, MusicSourceProvider>();
  private enabledSourceIds = new Set<string>([
    'local',
    'studio',
    'youtube',
    'audius',
    'radio',
    'subsonic',
    'jellyfin',
    'podcasts',
  ]);
  private allTracks: Track[] = [];
  readonly queue = new PlayQueue();
  readonly youtube = new YouTubeDeckController();
  private listeners = new Set<() => void>();
  private noticeListeners = new Set<(notice: PlayerNotice) => void>();
  private noticeSeq = 0;
  private jamLoopLocked = false;
  private autoAdvanceInFlight = false;

  constructor(
    readonly audio: IAudioEngine,
    readonly history: HistoryStore
  ) {
    this.audio.on('crossfadeTrigger', () => {
      if (this.shouldTriggerAutoCrossfade()) {
        void this.next(true, true);
      }
    });

    this.audio.on('ended', () => {
      if (this.queue.hasNext({ isAutoAdvance: true, suppressLoop: this.jamLoopLocked })) {
        void this.next(false, true);
      }
    });

    this.youtube.setCallbacks({
      onEnded: () => {
        if (this.queue.hasNext({ isAutoAdvance: true, suppressLoop: this.jamLoopLocked })) {
          void this.next(false, true);
        }
      },
      onCrossfadeTrigger: () => {
        if (this.shouldTriggerAutoCrossfade()) {
          void this.next(true, true);
        }
      },
      onCommercialFadeToNext: () => {
        if (this.queue.hasNext({ isAutoAdvance: false, suppressLoop: this.jamLoopLocked })) {
          void this.next(true, false);
        } else {
          // No upcoming track in queue: smoothly fade out the commercial
          const fadeSec = Math.max(1.5, Math.min(4, this.audio.getSnapshot().crossfadeSeconds));
          this.youtube.fadeOutAndStop(fadeSec);
        }
      },
      onNotice: (msg, tone) => this.emitNotice(msg, tone),
    });

    this.youtube.subscribe(() => this.notify());
    this.syncDeckLoopState();
  }

  registerProvider(provider: MusicSourceProvider): void {
    this.providers.set(provider.descriptor.id, provider);
    if (provider.authState() === 'connected') {
      this.enabledSourceIds.add(provider.descriptor.id);
    }
    this.notify();
  }

  getProviders(): MusicSourceProvider[] {
    return Array.from(this.providers.values());
  }

  getProvider<T extends MusicSourceProvider>(id: string): T | undefined {
    return this.providers.get(id) as T | undefined;
  }

  isSourceEnabled(sourceId: string): boolean {
    return this.enabledSourceIds.has(sourceId);
  }

  toggleSourceEnabled(sourceId: string): void {
    if (this.enabledSourceIds.has(sourceId)) {
      this.enabledSourceIds.delete(sourceId);
    } else {
      this.enabledSourceIds.add(sourceId);
    }
    this.queue.rebuildUpNext(this.getActivePool());
    this.notify();
  }

  async refreshCatalog(): Promise<Track[]> {
    const lists = await Promise.all(
      Array.from(this.providers.values()).map(async (p) => {
        if (p.authState() !== 'connected') return [];
        try {
          return await p.listTracks();
        } catch {
          return [];
        }
      })
    );
    this.allTracks = lists.flat();
    this.queue.rebuildUpNext(this.getActivePool());
    this.notify();
    return this.allTracks;
  }

  getCatalog(): Track[] {
    return this.allTracks;
  }

  getActivePool(): Track[] {
    const playable = this.allTracks.filter((t) => t.mediaKind !== 'image');
    if (this.queue.getMode() === 'sources') {
      return playable.filter((t) => this.enabledSourceIds.has(t.sourceId));
    }
    return playable;
  }

  /**
   * Resolves your listening history entries back into playable Track objects
   * (matching current catalog or reconstructing YouTube video/playlist links directly).
   */
  getHistoryTracks(): Track[] {
    const seen = new Set<string>();
    const out: Track[] = [];
    for (const entry of this.history.list()) {
      if (seen.has(entry.trackId)) continue;
      seen.add(entry.trackId);

      const inCatalog = this.allTracks.find((t) => t.id === entry.trackId);
      if (inCatalog) {
        out.push(inCatalog);
        continue;
      }

      if (entry.trackId.startsWith('youtube:')) {
        const vid = entry.trackId.slice('youtube:'.length);
        out.push({
          id: entry.trackId,
          sourceId: 'youtube',
          sourceName: 'YouTube',
          title: entry.title,
          artist: entry.artist,
          album: entry.album || 'Listening History',
          artworkUrl: `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
          format: 'YT VIDEO',
          youtubeVideoId: vid,
          streamHint: vid,
        });
      } else if (entry.trackId.startsWith('youtube-pl:')) {
        const pl = entry.trackId.slice('youtube-pl:'.length);
        out.push({
          id: entry.trackId,
          sourceId: 'youtube',
          sourceName: 'YouTube',
          title: entry.title,
          artist: entry.artist,
          album: entry.album || 'YouTube Playlist Link',
          format: 'YT PLAYLIST',
          youtubePlaylistId: pl,
          streamHint: pl,
        });
      }
    }
    return out;
  }

  getCheckedSourcesCount(): number {
    let count = 0;
    for (const p of this.providers.values()) {
      if (p.authState() === 'connected' && this.enabledSourceIds.has(p.descriptor.id)) {
        count += 1;
      }
    }
    return count;
  }

  getCheckedCatalog(): Track[] {
    return this.allTracks.filter(
      (t) => t.mediaKind !== 'image' && this.enabledSourceIds.has(t.sourceId)
    );
  }

  queueUpNext(track: Track): void {
    this.queue.enqueueNext(track, this.getActivePool());
    this.notify();
  }

  queueToEnd(track: Track): void {
    this.queue.enqueue(track, this.getActivePool());
    this.notify();
  }

  setPlaylistAsQueue(tracks: Track[]): void {
    const playable = tracks.filter((t) => t.mediaKind !== 'image');
    this.queue.syncPlaylistQueue(playable);
    this.notify();
  }

  insertSimilarTracksRandomly(tracks: Track[]): Track[] {
    const playable = tracks.filter((t) => t.mediaKind !== 'image');
    const inserted = this.queue.insertRandomly(playable, this.getActivePool());
    if (inserted.length > 0) {
      this.notify();
    }
    return inserted;
  }

  async searchAllSources(query: string): Promise<Track[]> {
    const q = query.trim();
    if (!q) return this.allTracks;
    const results = await Promise.all(
      Array.from(this.providers.values()).map(async (p) => {
        if (p.authState() !== 'connected') return [];
        try {
          return await p.search(q);
        } catch {
          return [];
        }
      })
    );
    const seen = new Set<string>();
    const merged: Track[] = [];
    for (const track of results.flat()) {
      if (!seen.has(track.id)) {
        seen.add(track.id);
        merged.push(track);
      }
    }
    return merged;
  }

  setMode(mode: PlayMode): void {
    this.queue.setMode(mode, this.getActivePool());
    this.notify();
  }

  private shouldTriggerAutoCrossfade(): boolean {
    if (this.autoAdvanceInFlight) return false;
    if (!this.queue.hasNext({ isAutoAdvance: true, suppressLoop: this.jamLoopLocked })) return false;
    const cur = this.queue.getSnapshot().current;
    const peek = this.queue.peekNextAutoTrack(this.getActivePool(), this.jamLoopLocked);
    if (!peek) return false;
    // Never cut off early for single-track repeat or video tracks — let them play to natural end
    if (cur && peek.id === cur.id) return false;
    const isVideo =
      peek.mediaKind === 'video' || Boolean(peek.youtubeVideoId || peek.youtubePlaylistId);
    if (isVideo) return false;
    return true;
  }

  private syncDeckLoopState(): void {
    const effectiveMode: RepeatMode = this.jamLoopLocked ? 'off' : this.queue.getRepeatMode();
    const loopCount = this.queue.getLoopCount();
    const cur = this.queue.getSnapshot().current;
    const peek = this.queue.peekNextAutoTrack(this.getActivePool(), this.jamLoopLocked);
    const isSameTrackNext = Boolean(cur && peek && cur.id === peek.id);
    const suppressCrossfade = effectiveMode === 'one' || isSameTrackNext;
    this.audio.setSuppressCrossfade(suppressCrossfade);
    this.youtube.setSuppressCrossfade(suppressCrossfade);
    this.youtube.setLoopMode(effectiveMode, loopCount);
  }

  async setSelectionLoop(tracks: Track[]): Promise<number> {
    const playable = tracks.filter((t) => t.mediaKind !== 'image');
    if (playable.length === 0) return 0;
    const first = this.queue.setSelectionLoop(playable);
    this.syncDeckLoopState();
    this.notify();
    if (first) {
      await this.playWithFallback(first, false, 0);
    }
    return this.queue.getSelectionLoopIds().length;
  }

  async addToSelectionLoop(tracks: Track[]): Promise<{ addedCount: number; totalCount: number }> {
    const playable = tracks.filter((t) => t.mediaKind !== 'image');
    if (playable.length === 0) {
      return { addedCount: 0, totalCount: this.queue.getSelectionLoopIds().length };
    }
    const res = this.queue.addToSelectionLoop(playable);
    this.syncDeckLoopState();
    this.notify();
    if (res.startedTrack) {
      await this.playWithFallback(res.startedTrack, false, 0);
    }
    return { addedCount: res.addedCount, totalCount: res.totalCount };
  }

  clearSelectionLoop(releaseRepeatMode = true): boolean {
    const hadSelection = this.queue.clearSelectionLoop();
    if (!hadSelection) return false;
    if (releaseRepeatMode) {
      this.queue.setRepeatMode('off', this.getActivePool());
    }
    this.syncDeckLoopState();
    this.notify();
    return true;
  }

  hasSelectionLoop(): boolean {
    return this.queue.hasSelectionLoop();
  }

  setRepeatMode(mode: RepeatMode): void {
    if (mode === 'off') {
      this.queue.clearSelectionLoop();
    }
    this.queue.setRepeatMode(mode, this.getActivePool());
    this.syncDeckLoopState();
    this.notify();
  }

  setLoopCount(count: number): void {
    this.queue.setLoopCount(count);
    this.syncDeckLoopState();
    this.notify();
  }

  getLoopCount(): number {
    return this.queue.getLoopCount();
  }

  cycleRepeatMode(): RepeatMode {
    const cur = this.queue.getRepeatMode();
    const next: RepeatMode = cur === 'off' ? 'all' : cur === 'all' ? 'one' : 'off';
    this.setRepeatMode(next);
    return next;
  }

  getRepeatMode(): RepeatMode {
    return this.queue.getRepeatMode();
  }

  setJamLoopLocked(locked: boolean): void {
    this.jamLoopLocked = locked;
    this.syncDeckLoopState();
    this.notify();
  }

  isJamLoopLocked(): boolean {
    return this.jamLoopLocked;
  }

  setVolume(val: number): void {
    this.audio.setVolume(val);
    this.youtube.setVolume(val);
  }

  setMuted(muted: boolean): void {
    this.audio.setMuted(muted);
    this.youtube.setMuted(muted);
  }

  setCrossfadeEnabled(enabled: boolean): void {
    this.audio.setCrossfadeEnabled(enabled);
    this.youtube.setCrossfadeConfig(enabled, this.audio.getSnapshot().crossfadeSeconds);
  }

  setCrossfadeSeconds(seconds: number): void {
    this.audio.setCrossfadeSeconds(seconds);
    this.youtube.setCrossfadeConfig(this.audio.getSnapshot().crossfadeEnabled, seconds);
  }

  async togglePlayPause(): Promise<void> {
    if (this.youtube.getSnapshot().active) {
      this.youtube.togglePlayPause();
      return;
    }
    await this.audio.togglePlayPause();
  }

  seek(seconds: number): void {
    if (this.youtube.getSnapshot().active) {
      this.youtube.seek(seconds);
      return;
    }
    this.audio.seek(seconds);
  }

  async playTrack(track: Track, options?: { crossfade?: boolean; startAt?: number }): Promise<void> {
    this.queue.playNow(track, this.getActivePool());
    this.syncDeckLoopState();
    this.notify();
    await this.playWithFallback(track, options?.crossfade, options?.startAt);
  }

  /**
   * Plays a specific track while scoping the active queue to the surrounding list
   * (for example, all videos in the Video tab or all songs in a Genre/Playlist),
   * so Loop All loops through that exact list and Loop One loops that single item.
   */
  async playTrackInList(track: Track, list: Track[]): Promise<void> {
    const playable = list.filter((t) => t.mediaKind !== 'image');
    const idx = playable.findIndex((t) => t.id === track.id);
    if (playable.length > 0 && idx >= 0) {
      await this.playTrackList(playable, idx);
      return;
    }
    await this.playTrack(track);
  }

  async playTrackList(tracks: Track[], startIndex = 0): Promise<void> {
    const playable = tracks.filter((t) => t.mediaKind !== 'image');
    if (playable.length === 0) return;
    this.queue.setManualQueue(playable);
    this.queue.setMode('playlist', playable);
    const target = playable[Math.max(0, Math.min(startIndex, playable.length - 1))];
    this.queue.playNow(target, playable);
    this.syncDeckLoopState();
    this.notify();
    await this.playWithFallback(target, false);
  }

  async next(useCrossfade?: boolean, isAutoAdvance = false): Promise<void> {
    if (isAutoAdvance && this.autoAdvanceInFlight) {
      return;
    }
    if (isAutoAdvance) {
      this.autoAdvanceInFlight = true;
    }
    try {
      const prevCurrentId = this.queue.getSnapshot().current?.id;
      const nextTrack = this.queue.advance(this.getActivePool(), {
        isAutoAdvance,
        suppressLoop: this.jamLoopLocked,
      });
      this.syncDeckLoopState();
      this.notify();
      if (!nextTrack) return;

      const isSingleRepeat = isAutoAdvance && nextTrack.id === prevCurrentId;
      if (isSingleRepeat) {
        if (this.youtube.getSnapshot().active && (nextTrack.youtubeVideoId || nextTrack.youtubePlaylistId)) {
          this.youtube.restartCurrent();
          this.notify();
          return;
        }
        if (!nextTrack.youtubeVideoId && !nextTrack.youtubePlaylistId) {
          try {
            await this.audio.restartCurrent();
            this.notify();
            return;
          } catch {
            // Fall back to full source reload below if deck was unloaded
          }
        }
      }

      const nextIsVideo =
        nextTrack.mediaKind === 'video' ||
        Boolean(nextTrack.youtubeVideoId || nextTrack.youtubePlaylistId);
      await this.playWithFallback(
        nextTrack,
        isSingleRepeat || nextIsVideo ? false : (useCrossfade ?? this.audio.getSnapshot().crossfadeEnabled),
        0
      );
    } finally {
      if (isAutoAdvance) {
        this.autoAdvanceInFlight = false;
      }
    }
  }

  async prev(): Promise<void> {
    const curTime = this.youtube.getSnapshot().active
      ? this.youtube.getSnapshot().currentTime
      : this.audio.getSnapshot().currentTime;
    if (curTime > 4) {
      this.seek(0);
      return;
    }
    const prevTrack = this.queue.back();
    this.notify();
    if (!prevTrack) return;
    await this.playWithFallback(prevTrack, false);
  }

  private async playWithFallback(
    primary: Track,
    crossfade?: boolean,
    startAt = 0
  ): Promise<void> {
    const audioSnap = this.audio.getSnapshot();
    const shouldFade = Boolean(crossfade ?? audioSnap.crossfadeEnabled);
    const fadeSec = shouldFade ? audioSnap.crossfadeSeconds : 0;

    // YouTube video or selected YouTube playlist track
    if (primary.youtubeVideoId || primary.youtubePlaylistId) {
      if (audioSnap.playing) {
        if (fadeSec > 0) this.audio.fadeOutAndStop(fadeSec);
        else this.audio.stop();
      }
      this.youtube.setCrossfadeConfig(audioSnap.crossfadeEnabled, audioSnap.crossfadeSeconds);
      this.youtube.setVolume(audioSnap.volume);
      this.youtube.setMuted(audioSnap.muted);

      try {
        if (primary.youtubePlaylistId) {
          await this.youtube.playPlaylist(primary.youtubePlaylistId, {
            title: primary.title,
            fadeInSec: fadeSec,
          });
        } else if (primary.youtubeVideoId) {
          await this.youtube.playVideo(primary.youtubeVideoId, {
            title: primary.title,
            startAt,
            fadeInSec: fadeSec,
          });
        }
        this.history.record(primary);
        this.notify();
        return;
      } catch {
        this.emitNotice(`Unable to load YouTube item "${primary.title}"`, 'error');
        this.notify();
        return;
      }
    }

    // Switching from YouTube deck to Web Audio track: smoothly fade out YouTube!
    if (this.youtube.getSnapshot().active) {
      if (fadeSec > 0) this.youtube.fadeOutAndStop(fadeSec);
      else this.youtube.hardStop();
    }

    const alternates = findAlternateCopies(primary, this.allTracks);
    const candidates = [primary, ...alternates];
    let lastErrMsg = '';

    for (let i = 0; i < candidates.length; i++) {
      const candidate = candidates[i];
      if (candidate.youtubeVideoId || candidate.youtubePlaylistId || candidate.mediaKind === 'image') continue;

      const provider = this.providers.get(candidate.sourceId);
      if (!provider || provider.authState() !== 'connected') continue;

      try {
        const res = await provider.getStreamUrl(candidate);
        const expectVideo =
          candidate.mediaKind === 'video' ||
          /^(MP4|M4V|MOV|MKV|WEBM|OGV|AVI|WMV|FLV|F4V|MPG|MPEG|M2TS|MTS|TS|3GP|3G2|VOB|ASF|DIVX|RMVB)$/i.test(
            candidate.format ?? ''
          );
        await this.audio.play(res.url, {
          crossfade,
          startAt,
          revokeOnCleanup: res.revokeOnCleanup,
          isLiveStream: res.isLiveStream ?? candidate.isLiveStream,
          expectVideo,
        });

        this.history.record(candidate);
        if (i > 0) {
          this.emitNotice(
            `Switched seamlessly to fallback copy on ${candidate.sourceName}`,
            'info'
          );
        }
        this.notify();
        return;
      } catch (err) {
        lastErrMsg = err instanceof Error ? err.message : '';
        if (i < candidates.length - 1) {
          this.emitNotice(
            `${candidate.sourceName} unavailable for "${candidate.title}" — trying alternate source…`,
            'warning'
          );
        }
      }
    }

    this.emitNotice(
      lastErrMsg
        ? `Unable to play "${primary.title}": ${lastErrMsg}`
        : `Unable to play "${primary.title}" from any connected source.`,
      'error'
    );
    this.notify();
  }

  getQueueSnapshot(): QueueSnapshot {
    return this.queue.getSnapshot();
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  onNotice(fn: (notice: PlayerNotice) => void): () => void {
    this.noticeListeners.add(fn);
    return () => this.noticeListeners.delete(fn);
  }

  emitNotice(message: string, tone: PlayerNotice['tone'] = 'info'): void {
    const notice: PlayerNotice = { id: ++this.noticeSeq, message, tone };
    for (const fn of this.noticeListeners) fn(notice);
  }

  private notify(): void {
    for (const fn of this.listeners) fn();
  }
}
