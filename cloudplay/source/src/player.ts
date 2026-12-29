import { IAudioEngine } from './audio/types';
import { resolveTrackSonicClassification, SonicTrackType } from './audio/sonicClassifier';
import { YouTubeDeckController } from './audio/youtubeDeck';
import { PlayMode, PlayQueue, QueueSnapshot, RepeatMode } from './queue/queue';
import { isQueueMusicTrack, isTrackImage, isTrackVideo } from './sources/genres';
import { deduplicateTracks, findAlternateCopies, getTrackDedupeKey } from './sources/match';
import { searchTracksSmart } from './sources/search';
import { MusicSourceProvider, Track } from './sources/types';
import { HistoryStore, loadQueueState, loadSettings, saveQueueState, saveSettings } from './storage/stores';
import {
  applyTrackRecoveryOverrides,
  loadDeletedTrackIds,
  loadTrackLabelOverrides,
  markTrackDeleted,
  restoreDeletedTrack,
  saveTrackLabelOverride,
  TrackLabelOverride,
} from './storage/trackRecoveryStore';

const LAST_KNOWN_FADE_STORAGE_KEY = 'cloudplay_last_known_fade_sec_v1';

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
  private rawTracks: Track[] = [];
  private allTracks: Track[] = [];
  readonly queue = new PlayQueue();
  readonly youtube = new YouTubeDeckController();
  private listeners = new Set<() => void>();
  private noticeListeners = new Set<(notice: PlayerNotice) => void>();
  private noticeSeq = 0;
  private jamLoopLocked = false;
  private autoAdvanceInFlight = false;
  private activeYouTubeTrack: Track | null = null;
  private activeDirectVideoTrack: Track | null = null;
  private bgVideoList: Track[] = [];
  private lastKnownFadeSeconds = 0.5;
  private videoRepeatMode: RepeatMode = 'all';
  private videoLoopCount = 0;
  private videoLoopsCompleted = 0;
  private videoEndAction: 'stop' | 'next' | 'random' = 'next';
  private activeQueuePlaylistId: string | null = null;
  private pendingResumePositionSec = 0;
  private pendingResumeDurationSec = 0;
  private queuePersistenceReady = false;
  private lastQueuePersistAt = 0;
  private wasAudioPlaying = false;
  private excludedTrackIds = new Set<string>();
  private excludedArtistKeys = new Set<string>();
  private excludedSonicTypes = new Set<SonicTrackType>();

  constructor(
    readonly audio: IAudioEngine,
    readonly history: HistoryStore
  ) {
    const saved = loadSettings();
    this.loadLastKnownFadeSeconds();
    if (typeof saved.crossfadeSeconds === 'number' && saved.crossfadeSeconds >= 0.1) {
      this.rememberFadeSeconds(saved.crossfadeSeconds);
    }
    const initialVideoRepeat = saved.videoRepeatMode ?? saved.repeatMode ?? 'all';
    this.videoRepeatMode =
      initialVideoRepeat === 'off' || initialVideoRepeat === 'all' || initialVideoRepeat === 'one'
        ? initialVideoRepeat
        : 'all';
    const initialVideoLoopCount = saved.videoLoopCount ?? saved.loopCount ?? 0;
    this.videoLoopCount =
      typeof initialVideoLoopCount === 'number' && Number.isFinite(initialVideoLoopCount)
        ? Math.max(0, Math.min(999, Math.floor(initialVideoLoopCount)))
        : 0;
    const savedEnd = saved.videoEndAction;
    this.videoEndAction =
      savedEnd === 'stop' || savedEnd === 'next' || savedEnd === 'random' ? savedEnd : 'next';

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

    this.audio.on('bgVideoEnded', () => {
      void this.handleBackgroundVideoEnded();
    });

    this.audio.on('timeupdate', () => {
      this.persistQueueState(false);
    });

    this.audio.on('state', (snap) => {
      if (this.wasAudioPlaying && !snap.playing) {
        this.persistQueueState(true);
      }
      this.wasAudioPlaying = snap.playing;
      this.syncMusicDucking();
    });

    this.youtube.setCallbacks({
      onEnded: () => {
        if (this.queue.hasNext({ isAutoAdvance: true, suppressLoop: this.jamLoopLocked })) {
          void this.next(false, true);
        }
      },
      onBackgroundEnded: () => {
        void this.handleBackgroundYouTubeEnded();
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

    this.youtube.subscribe(() => {
      this.syncMusicDucking();
      this.persistQueueState(false);
      this.notifyListenersOnly();
    });
    this.syncDeckLoopState();
  }

  registerProvider(provider: MusicSourceProvider): void {
    this.providers.set(provider.descriptor.id, provider);
    if (provider.authState() === 'connected') {
      this.enabledSourceIds.add(provider.descriptor.id);
    }
    this.notifyListenersOnly();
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
    this.rawTracks = applyTrackRecoveryOverrides(
      lists.flat(),
      loadTrackLabelOverrides(),
      loadDeletedTrackIds()
    );
    this.allTracks = deduplicateTracks(this.rawTracks);
    if (this.queue.hasActiveQueue()) {
      // Preserve restored or user-curated queue order while refreshing live metadata/handles
      this.queue.rehydrateTracks(this.allTracks);
    } else {
      this.queue.rebuildUpNext(this.getActivePool());
    }
    this.syncDeckLoopState();
    this.notify();
    return this.allTracks;
  }

  async applyTrackLabel(override: Omit<TrackLabelOverride, 'updatedAt'>): Promise<Track[]> {
    saveTrackLabelOverride({
      ...override,
      updatedAt: new Date().toISOString(),
    });
    return this.refreshCatalog();
  }

  async deleteTrackFromLibrary(trackId: string): Promise<Track[]> {
    markTrackDeleted(trackId);
    const { wasCurrent } = this.queue.removeTrackById(trackId);
    if (wasCurrent) {
      this.stopPlayback();
    }
    const updated = await this.refreshCatalog();
    this.persistQueueState(true);
    return updated;
  }

  async restoreDeletedTrack(trackId: string): Promise<Track[]> {
    restoreDeletedTrack(trackId);
    return this.refreshCatalog();
  }

  /**
   * Restores the previously saved queue state (current track, upNext, past, manual queue,
   * selection loop, play/repeat mode, enabled sources, and playback position) after a reload or crash.
   */
  restoreSavedQueue(): {
    restored: boolean;
    current: Track | null;
    upNextCount: number;
    activeQueuePlaylistId: string | null;
  } {
    const saved = loadQueueState();
    if (saved) {
      if (saved.enabledSourceIds.length > 0) {
        this.enabledSourceIds = new Set(saved.enabledSourceIds);
      }
      const isSavedMusicQueue =
        (!saved.current || !this.isAnyVideoTrack(saved.current)) &&
        (!saved.selectionLoopTracks || saved.selectionLoopTracks.length === 0);
      const sanitizedUpNext = isSavedMusicQueue
        ? saved.upNext.filter((t) => isQueueMusicTrack(t))
        : saved.upNext.filter((t) => !isTrackImage(t));
      const sanitizedManualQueue = isSavedMusicQueue
        ? saved.manualQueue.filter((t) => isQueueMusicTrack(t))
        : saved.manualQueue.filter((t) => !isTrackImage(t));

      this.queue.restoreState({
        mode: saved.mode,
        repeatMode: saved.repeatMode,
        loopCount: saved.loopCount,
        loopsCompleted: saved.loopsCompleted,
        passTracksRemaining: saved.passTracksRemaining,
        current: saved.current,
        upNext: sanitizedUpNext,
        past: saved.past,
        manualQueue: sanitizedManualQueue,
        selectionLoopTracks: saved.selectionLoopTracks,
      });
      this.activeQueuePlaylistId = saved.activeQueuePlaylistId;
      this.pendingResumePositionSec = saved.current?.isLiveStream ? 0 : saved.currentTimeSec;
      this.pendingResumeDurationSec =
        saved.durationSec > 0 ? saved.durationSec : (saved.current?.durationSec ?? 0);
      this.syncDeckLoopState();
    }
    this.queuePersistenceReady = true;
    const snap = this.queue.getSnapshot();
    const restored = Boolean(
      saved &&
        (snap.current ||
          snap.upNext.length > 0 ||
          snap.manualQueue.length > 0 ||
          snap.selectionLoopIds.length > 0)
    );
    this.notifyListenersOnly();
    return {
      restored,
      current: snap.current,
      upNextCount: snap.upNext.length,
      activeQueuePlaylistId: this.activeQueuePlaylistId,
    };
  }

  getActiveQueuePlaylistId(): string | null {
    return this.activeQueuePlaylistId;
  }

  setActiveQueuePlaylistId(id: string | null): void {
    if (this.activeQueuePlaylistId === id) return;
    this.activeQueuePlaylistId = id;
    this.persistQueueState(true);
  }

  getPendingResumeTime(): { currentTime: number; duration: number } {
    return {
      currentTime: this.pendingResumePositionSec,
      duration: this.pendingResumeDurationSec,
    };
  }

  clearQueue(): void {
    this.queue.clearQueue();
    this.activeQueuePlaylistId = null;
    this.syncDeckLoopState();
    this.notify();
  }

  removeTracksFromQueue(trackIds: string[], options?: { includeCurrent?: boolean }): number {
    const res = this.queue.removeTracksByIds(trackIds, options);
    if (res.removedCurrent) {
      this.stopPlayback();
    }
    if (res.removedCount > 0) {
      this.syncDeckLoopState();
      this.persistQueueState(true);
      this.notify();
    }
    return res.removedCount;
  }

  private normalizeExclusionKey(value?: string): string {
    return (value || '').trim().toLowerCase().replace(/\s+/g, ' ');
  }

  isTrackExcludedFromQueue(track: Track): boolean {
    if (this.excludedTrackIds.has(track.id)) return true;
    if (this.excludedArtistKeys.size > 0) {
      const ak = this.normalizeExclusionKey(track.artist);
      if (ak && this.excludedArtistKeys.has(ak)) return true;
    }
    if (this.excludedSonicTypes.size > 0) {
      const cls = resolveTrackSonicClassification(track, true);
      if (this.excludedSonicTypes.has(cls.type)) return true;
    }
    return false;
  }

  async excludeTrackFromQueue(
    trackId: string,
    options?: { advanceIfCurrent?: boolean }
  ): Promise<{ excluded: boolean; skippedToNext: boolean }> {
    if (!trackId) return { excluded: false, skippedToNext: false };
    this.excludedTrackIds.add(trackId);
    const snap = this.queue.getSnapshot();
    const isCurrent = snap.current?.id === trackId;

    // Purge from upNext/manualQueue/selectionLoop immediately
    this.queue.removeTracksByIds([trackId], { includeCurrent: false });

    let skippedToNext = false;
    if (isCurrent && options?.advanceIfCurrent !== false) {
      if (this.queue.hasNext({ isAutoAdvance: false, suppressLoop: this.jamLoopLocked })) {
        await this.next(false);
        skippedToNext = true;
      } else {
        this.queue.removeTrackById(trackId);
        this.stopPlayback();
      }
    }
    this.syncDeckLoopState();
    this.persistQueueState(true);
    this.notify();
    return { excluded: true, skippedToNext };
  }

  excludeArtistFromQueue(artistQuery: string): { artistLabel: string; removedCount: number } {
    const needle = this.normalizeExclusionKey(artistQuery);
    if (!needle) return { artistLabel: artistQuery, removedCount: 0 };

    // Resolve exact artist name(s) matching the query in catalog or queue
    const matchedKeys = new Set<string>([needle]);
    let resolvedLabel = artistQuery.trim();
    const snap = this.queue.getSnapshot();
    const pool = [...this.allTracks, ...snap.upNext, ...(snap.current ? [snap.current] : [])];
    for (const t of pool) {
      const ak = this.normalizeExclusionKey(t.artist);
      if (ak && (ak === needle || ak.includes(needle) || needle.includes(ak))) {
        matchedKeys.add(ak);
        if (resolvedLabel.toLowerCase() === needle) {
          resolvedLabel = t.artist;
        }
      }
    }
    for (const k of matchedKeys) {
      this.excludedArtistKeys.add(k);
    }

    const idsToRemove = [
      ...snap.upNext,
      ...snap.manualQueue,
    ]
      .filter((t) => matchedKeys.has(this.normalizeExclusionKey(t.artist)))
      .map((t) => t.id);

    const removedCount = this.removeTracksFromQueue(idsToRemove, { includeCurrent: false });
    this.notify();
    return { artistLabel: resolvedLabel, removedCount };
  }

  excludeGenreFromQueue(sonicType: SonicTrackType): { removedCount: number } {
    if (sonicType === 'all') return { removedCount: 0 };
    this.excludedSonicTypes.add(sonicType);
    const snap = this.queue.getSnapshot();
    const idsToRemove = [...snap.upNext, ...snap.manualQueue]
      .filter((t) => resolveTrackSonicClassification(t, true).type === sonicType)
      .map((t) => t.id);
    const removedCount = this.removeTracksFromQueue(idsToRemove, { includeCurrent: false });
    this.notify();
    return { removedCount };
  }

  excludeMatchingTracksFromQueue(tracks: Track[]): number {
    if (tracks.length === 0) return 0;
    const ids = tracks.map((t) => t.id);
    for (const id of ids) {
      this.excludedTrackIds.add(id);
    }
    const removed = this.removeTracksFromQueue(ids, { includeCurrent: false });
    this.notify();
    return removed;
  }

  clearQueueExclusions(): number {
    const count =
      this.excludedTrackIds.size + this.excludedArtistKeys.size + this.excludedSonicTypes.size;
    if (count === 0) return 0;
    this.excludedTrackIds.clear();
    this.excludedArtistKeys.clear();
    this.excludedSonicTypes.clear();
    this.notify();
    return count;
  }

  getQueueExclusionCount(): number {
    return this.excludedTrackIds.size + this.excludedArtistKeys.size + this.excludedSonicTypes.size;
  }

  persistQueueState(force = false): void {
    if (!this.queuePersistenceReady) return;
    const now = performance.now();
    if (!force && now - this.lastQueuePersistAt < 2500) {
      return;
    }
    this.lastQueuePersistAt = now;

    const exported = this.queue.exportState();
    const ytSnap = this.youtube.getSnapshot();
    const ytPrimary = ytSnap.active && !ytSnap.backgroundVisualOnly;
    const audioSnap = this.audio.getSnapshot();

    let currentTimeSec = this.pendingResumePositionSec;
    let durationSec = this.pendingResumeDurationSec;
    if (ytPrimary) {
      currentTimeSec = ytSnap.currentTime;
      durationSec = ytSnap.duration;
    } else if (this.audio.hasLoadedMedia()) {
      currentTimeSec = audioSnap.currentTime;
      durationSec = audioSnap.duration;
    }

    if (exported.current?.isLiveStream) {
      currentTimeSec = 0;
    }

    saveQueueState({
      version: 1,
      savedAt: Date.now(),
      ...exported,
      currentTimeSec,
      durationSec: durationSec > 0 ? durationSec : (exported.current?.durationSec ?? 0),
      activeQueuePlaylistId: this.activeQueuePlaylistId,
      enabledSourceIds: Array.from(this.enabledSourceIds),
    });
  }

  getCatalog(): Track[] {
    return this.allTracks;
  }

  getTracksForSource(sourceId: string): Track[] {
    return deduplicateTracks(this.rawTracks.filter((t) => t.sourceId === sourceId));
  }

  getDuplicateCount(): number {
    return Math.max(0, this.rawTracks.length - this.allTracks.length);
  }

  getActivePool(): Track[] {
    const cur = this.queue.getSnapshot().current;
    const isVideoSession = Boolean(cur && this.isAnyVideoTrack(cur) && this.isPrimaryVideoActive());
    const playable = (isVideoSession
      ? this.allTracks.filter((t) => isTrackVideo(t))
      : this.allTracks.filter((t) => isQueueMusicTrack(t))
    ).filter((t) => !this.isTrackExcludedFromQueue(t));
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

      const inCatalog =
        this.allTracks.find((t) => t.id === entry.trackId) ??
        this.rawTracks.find((t) => t.id === entry.trackId);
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
          mediaKind: 'video',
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
          mediaKind: 'video',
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
      (t) => isQueueMusicTrack(t) && this.enabledSourceIds.has(t.sourceId)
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
    const playable = tracks.filter((t) => !isTrackImage(t));
    this.queue.syncPlaylistQueue(playable);
    this.notify();
  }

  insertSimilarTracksRandomly(tracks: Track[]): Track[] {
    const playable = tracks.filter((t) => isQueueMusicTrack(t));
    const inserted = this.queue.insertRandomly(playable, this.getActivePool());
    if (inserted.length > 0) {
      this.notify();
    }
    return inserted;
  }

  /**
   * Synchronous, zero-latency ranked search across the loaded catalog
   * (Local Files, Studio Reference, saved YouTube items, cached cloud tracks).
   */
  searchCatalogImmediate(query: string, sourceFilterId?: string | null): Track[] {
    const q = query.trim();
    const pool = sourceFilterId ? this.getTracksForSource(sourceFilterId) : this.allTracks;
    if (!q) return pool;
    return searchTracksSmart(pool, q, 500);
  }

  /**
   * Searches live remote discovery/server APIs asynchronously without blocking
   * instant local/catalog search results.
   */
  async searchRemoteSources(query: string, sourceFilterId?: string | null): Promise<Track[]> {
    const q = query.trim();
    if (!q) return [];
    const REMOTE_SEARCH_IDS = new Set(['audius', 'radio', 'internet-archive', 'subsonic']);
    const providers = Array.from(this.providers.values()).filter((p) => {
      if (p.authState() !== 'connected') return false;
      if (!REMOTE_SEARCH_IDS.has(p.descriptor.id)) return false;
      if (sourceFilterId && p.descriptor.id !== sourceFilterId) return false;
      return true;
    });
    if (providers.length === 0) return [];

    const results = await Promise.all(
      providers.map(async (p) => {
        try {
          return await p.search(q);
        } catch {
          return [];
        }
      })
    );
    return deduplicateTracks(results.flat());
  }

  async searchAllSources(query: string): Promise<Track[]> {
    const q = query.trim();
    if (!q) return this.allTracks;
    const local = this.searchCatalogImmediate(q);
    const remote = await this.searchRemoteSources(q);
    return deduplicateTracks([...local, ...remote]);
  }

  setMode(mode: PlayMode): void {
    this.queue.setMode(mode, this.getActivePool());
    this.notify();
  }

  applyOrderedQueue(tracks: Track[]): void {
    const nonImages = tracks.filter((t) => !isTrackImage(t));
    const audioOnly = nonImages.filter((t) => isQueueMusicTrack(t));
    // If music is currently playing (or loaded) and user sorts/randomizes the Videos tab,
    // only update the companion video list — NEVER disturb the active music queue!
    if (audioOnly.length === 0 && nonImages.length > 0 && nonImages.every((t) => this.isAnyVideoTrack(t))) {
      const cur = this.queue.getSnapshot().current;
      const musicActiveOrLoaded =
        this.isMusicCurrentlyPlaying() ||
        Boolean(cur && !this.isAnyVideoTrack(cur) && !this.isPrimaryVideoActive());
      if (musicActiveOrLoaded) {
        this.bgVideoList = deduplicateTracks(nonImages);
        return;
      }
    }
    // Unless the user explicitly ordered a video-only list, keep videos out of the music queue
    const playable = deduplicateTracks(audioOnly.length > 0 ? audioOnly : nonImages);
    if (playable.length === 0) return;
    this.queue.syncPlaylistQueue(playable);
    this.syncDeckLoopState();
    this.notify();
  }

  applyLibraryOrder(tracks: Track[], randomized: boolean): void {
    const nonImages = tracks.filter((t) => !isTrackImage(t));
    const audioOnly = nonImages.filter((t) => isQueueMusicTrack(t));
    if (audioOnly.length === 0 && nonImages.length > 0 && nonImages.every((t) => this.isAnyVideoTrack(t))) {
      const cur = this.queue.getSnapshot().current;
      const musicActiveOrLoaded =
        this.isMusicCurrentlyPlaying() ||
        Boolean(cur && !this.isAnyVideoTrack(cur) && !this.isPrimaryVideoActive());
      if (musicActiveOrLoaded) {
        this.bgVideoList = deduplicateTracks(nonImages);
        return;
      }
    }
    const playable = deduplicateTracks(audioOnly.length > 0 ? audioOnly : nonImages);
    if (playable.length === 0) return;
    this.queue.syncLibraryOrder(playable, randomized);
    this.syncDeckLoopState();
    this.notify();
  }

  async resolveTrackAudioUrl(
    track: Track
  ): Promise<{ url: string; revokeOnCleanup?: boolean } | null> {
    if (
      !track ||
      track.isLiveStream ||
      track.mediaKind === 'image' ||
      track.mediaKind === 'video' ||
      track.youtubeVideoId ||
      track.youtubePlaylistId
    ) {
      return null;
    }
    const provider = this.providers.get(track.sourceId);
    if (!provider || provider.authState() !== 'connected') return null;
    try {
      const res = await provider.getStreamUrl(track);
      if (!res?.url) return null;
      return { url: res.url, revokeOnCleanup: res.revokeOnCleanup };
    } catch {
      return null;
    }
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
    const ytBg = this.youtube.getSnapshot().backgroundVisualOnly;
    const ytMode: RepeatMode = this.jamLoopLocked
      ? 'off'
      : ytBg
        ? this.videoRepeatMode
        : effectiveMode;
    const ytLoopCount = ytBg ? this.videoLoopCount : loopCount;
    this.youtube.setLoopMode(ytMode, ytLoopCount);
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

  private isPrimaryVideoActive(): boolean {
    if (this.isYouTubePrimary()) return true;
    const audioSnap = this.audio.getSnapshot();
    return audioSnap.hasVideo && !audioSnap.bgVideoActive;
  }

  getVideoRepeatMode(): RepeatMode {
    return this.videoRepeatMode;
  }

  getVideoLoopCount(): number {
    return this.videoLoopCount;
  }

  setVideoRepeatMode(mode: RepeatMode): void {
    this.videoRepeatMode = mode;
    this.videoLoopsCompleted = 0;
    saveSettings({ videoRepeatMode: mode });
    if (this.isPrimaryVideoActive() && !this.jamLoopLocked) {
      if (mode === 'off') {
        this.queue.clearSelectionLoop();
      }
      this.queue.setRepeatMode(mode, this.getActivePool());
    }
    this.syncDeckLoopState();
    this.notify();
  }

  setVideoLoopCount(count: number): void {
    const clean = Number.isFinite(count) ? Math.max(0, Math.min(999, Math.floor(count))) : 0;
    this.videoLoopCount = clean;
    this.videoLoopsCompleted = 0;
    saveSettings({ videoLoopCount: clean });
    if (this.isPrimaryVideoActive() && !this.jamLoopLocked) {
      this.queue.setLoopCount(clean);
    }
    this.syncDeckLoopState();
    this.notify();
  }

  cycleVideoRepeatMode(): RepeatMode {
    const cur = this.videoRepeatMode;
    const next: RepeatMode = cur === 'off' ? 'all' : cur === 'all' ? 'one' : 'off';
    this.setVideoRepeatMode(next);
    return next;
  }

  getVideoEndAction(): 'stop' | 'next' | 'random' {
    return this.videoEndAction;
  }

  setVideoEndAction(action: 'stop' | 'next' | 'random'): void {
    this.videoEndAction = action;
    saveSettings({ videoEndAction: action });
    this.notify();
  }

  toggleVideoShuffle(): 'stop' | 'next' | 'random' {
    const next: 'stop' | 'next' | 'random' =
      this.videoEndAction === 'random' ? 'next' : 'random';
    this.setVideoEndAction(next);
    return next;
  }

  stopPlayback(): void {
    if (this.isYouTubePrimary()) {
      this.youtube.pause();
      this.youtube.seek(0);
    } else if (this.audio.hasLoadedMedia()) {
      this.audio.pause();
      this.audio.seek(0);
    }
    this.pendingResumePositionSec = 0;
    this.persistQueueState(true);
    this.notify();
  }

  private loadLastKnownFadeSeconds(): void {
    try {
      if (typeof window === 'undefined') return;
      const raw = window.localStorage.getItem(LAST_KNOWN_FADE_STORAGE_KEY);
      if (!raw) return;
      const parsed = Number(raw);
      if (Number.isFinite(parsed) && parsed >= 0.1 && parsed <= 15) {
        this.lastKnownFadeSeconds = Math.round(parsed * 100) / 100;
      }
    } catch {
      // ignore storage errors
    }
  }

  private rememberFadeSeconds(seconds: number): void {
    if (!Number.isFinite(seconds) || seconds < 0.1) return;
    const clamped = Math.round(Math.max(0.1, Math.min(15, seconds)) * 100) / 100;
    this.lastKnownFadeSeconds = clamped;
    try {
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(LAST_KNOWN_FADE_STORAGE_KEY, String(clamped));
      }
    } catch {
      // ignore storage errors
    }
  }

  /**
   * Returns the active non-zero fade duration, or the last known positive fade time if fade is currently 0/off.
   */
  getLastKnownFadeSeconds(): number {
    const current = this.audio.getSnapshot().crossfadeSeconds;
    if (Number.isFinite(current) && current >= 0.1) {
      if (Math.abs(current - this.lastKnownFadeSeconds) > 0.01) {
        this.rememberFadeSeconds(current);
      }
      return current;
    }
    return this.lastKnownFadeSeconds;
  }

  /**
   * Smoothly fades out the currently playing track (YouTube or Web Audio) and stops it,
   * defaulting to the exact last known fade duration.
   */
  fadeOutCurrent(fadeSeconds?: number): number {
    const dur =
      typeof fadeSeconds === 'number' && Number.isFinite(fadeSeconds)
        ? Math.max(0.2, Math.min(15, fadeSeconds))
        : this.getLastKnownFadeSeconds();

    if (this.isYouTubePrimary()) {
      this.youtube.fadeOutAndStop(dur);
    } else if (this.audio.hasLoadedMedia()) {
      this.audio.fadeOutAndStop(dur);
    }
    this.pendingResumePositionSec = 0;
    this.persistQueueState(true);
    this.notify();
    return dur;
  }

  /**
   * Smoothly fades into the next track in queue (crossfading if audio is currently playing,
   * or fading in cleanly from silence if paused/stopped).
   */
  async fadeInNext(fadeSeconds?: number): Promise<Track | null> {
    const audioSnap = this.audio.getSnapshot();
    const defaultDur =
      audioSnap.crossfadeSeconds >= 1.5 ? Math.min(6, audioSnap.crossfadeSeconds) : 2.5;
    const dur =
      typeof fadeSeconds === 'number' && Number.isFinite(fadeSeconds)
        ? Math.max(0.5, Math.min(10, fadeSeconds))
        : defaultDur;

    if (this.isYouTubePrimary() && this.youtube.hasNextInPlaylist()) {
      this.youtube.nextPlaylistVideo();
      this.notify();
      return this.queue.getSnapshot().current;
    }

    const nextTrack = this.queue.advance(this.getActivePool(), {
      isAutoAdvance: false,
      suppressLoop: this.jamLoopLocked,
    });
    this.syncDeckLoopState();
    this.notify();
    if (!nextTrack) return null;

    await this.playWithFallback(nextTrack, true, 0, {
      fadeDurationSec: dur,
      fadeInFromSilence: true,
    });
    return nextTrack;
  }

  setRepeatMode(mode: RepeatMode): void {
    if (mode === 'off') {
      this.queue.clearSelectionLoop();
    }
    this.queue.setRepeatMode(mode, this.getActivePool());
    if (this.isPrimaryVideoActive()) {
      this.videoRepeatMode = mode;
      this.videoLoopsCompleted = 0;
      saveSettings({ videoRepeatMode: mode });
    }
    this.syncDeckLoopState();
    this.notify();
  }

  setLoopCount(count: number): void {
    const clean = Number.isFinite(count) ? Math.max(0, Math.min(999, Math.floor(count))) : 0;
    this.queue.setLoopCount(clean);
    if (this.isPrimaryVideoActive()) {
      this.videoLoopCount = clean;
      this.videoLoopsCompleted = 0;
      saveSettings({ videoLoopCount: clean });
    }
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
    if (Number.isFinite(seconds) && seconds >= 0.1) {
      this.rememberFadeSeconds(seconds);
    }
    this.audio.setCrossfadeSeconds(seconds);
    this.youtube.setCrossfadeConfig(this.audio.getSnapshot().crossfadeEnabled, seconds);
  }

  setPlaybackSpeed(speed: number): void {
    this.audio.setPlaybackSpeed(speed);
  }

  setToneShift(semitones: number): void {
    this.audio.setToneShift(semitones);
  }

  setPreserveTone(preserve: boolean): void {
    this.audio.setPreserveTone(preserve);
  }

  setAutoBeatMatch(enabled: boolean): void {
    this.audio.setAutoBeatMatch(enabled);
  }

  setTargetBpm(bpm: number): void {
    this.audio.setTargetBpm(bpm);
  }

  resetMixdown(): void {
    this.audio.resetMixdown();
    const snap = this.audio.getSnapshot();
    this.youtube.setVolume(snap.volume);
    this.youtube.setMuted(snap.muted);
    this.youtube.setCrossfadeConfig(snap.crossfadeEnabled, snap.crossfadeSeconds);
    this.notify();
  }

  private isDirectVideoTrack(track: Track): boolean {
    return (
      track.mediaKind === 'video' ||
      /^(MP4|M4V|MOV|MKV|WEBM|OGV|AVI|WMV|FLV|F4V|MPG|MPEG|M2TS|MTS|TS|3GP|3G2|VOB|ASF|DIVX|RMVB)$/i.test(
        track.format ?? ''
      )
    );
  }

  private isYouTubePrimary(): boolean {
    const yt = this.youtube.getSnapshot();
    return yt.active && !yt.backgroundVisualOnly;
  }

  isVideoCurrentlyPlaying(): boolean {
    const audioSnap = this.audio.getSnapshot();
    const ytSnap = this.youtube.getSnapshot();
    if (audioSnap.hasVideo && audioSnap.playing) return true;
    if (audioSnap.bgVideoActive && audioSnap.bgVideoPlaying) return true;
    if (ytSnap.active && ytSnap.playing) return true;
    return false;
  }

  private isAnyVideoTrack(track: Track): boolean {
    return this.isDirectVideoTrack(track) || Boolean(track.youtubeVideoId || track.youtubePlaylistId);
  }

  private isMusicCurrentlyPlaying(): boolean {
    const audioSnap = this.audio.getSnapshot();
    return (audioSnap.playing || audioSnap.loading) && !audioSnap.hasVideo && !this.isYouTubePrimary();
  }

  private syncMusicDucking(): void {
    const audioSnap = this.audio.getSnapshot();
    const ytSnap = this.youtube.getSnapshot();
    const musicPlaying = audioSnap.playing && !audioSnap.hasVideo && !this.isYouTubePrimary();
    const companionVideoAudible =
      (audioSnap.bgVideoActive && audioSnap.bgVideoPlaying && !audioSnap.bgVideoMuted) ||
      (ytSnap.active && ytSnap.backgroundVisualOnly && ytSnap.playing && !ytSnap.videoMuted);
    this.audio.setMusicDucked(musicPlaying && companionVideoAudible);
  }

  private formatVideoLoopSummary(): string {
    if (this.jamLoopLocked || this.videoRepeatMode === 'off') return 'Loop Off';
    const base = this.videoRepeatMode === 'one' ? 'Loop 1' : 'Loop All';
    return this.videoLoopCount > 0 ? `${base} ×${this.videoLoopCount}` : `${base} ∞`;
  }

  private applySavedVideoLoopDefaultsForPrimary(pool: Track[]): void {
    if (this.jamLoopLocked) return;
    this.queue.setRepeatMode(this.videoRepeatMode, pool);
    this.queue.setLoopCount(this.videoLoopCount);
  }

  /**
   * Plays a video in its floating video player while music stays playing undisturbed:
   * - Video sound starts dodged (muted) so music stays clear.
   * - Video loop controls start at the last saved video loop defaults.
   */
  private async playVideoAlongsideMusic(videoTrack: Track, contextList?: Track[]): Promise<void> {
    this.videoLoopsCompleted = 0;
    const contextVideos = contextList
      ? deduplicateTracks(contextList.filter((t) => this.isAnyVideoTrack(t)))
      : [];
    this.bgVideoList = contextVideos;
    this.syncDeckLoopState();

    // YouTube companion video
    if (videoTrack.youtubeVideoId || videoTrack.youtubePlaylistId) {
      this.audio.stopBackgroundVideo();
      this.activeYouTubeTrack = videoTrack;
      const audioSnap = this.audio.getSnapshot();
      this.youtube.setCrossfadeConfig(audioSnap.crossfadeEnabled, audioSnap.crossfadeSeconds);
      this.youtube.setVolume(audioSnap.volume);
      this.youtube.setMuted(audioSnap.muted);
      this.youtube.setLoopMode(
        this.jamLoopLocked ? 'off' : this.videoRepeatMode,
        this.videoLoopCount
      );
      try {
        if (videoTrack.youtubeVideoId) {
          await this.youtube.playBackgroundVideo(videoTrack.youtubeVideoId, {
            title: videoTrack.title,
            muted: true,
          });
        } else if (videoTrack.youtubePlaylistId) {
          await this.youtube.playBackgroundPlaylist(videoTrack.youtubePlaylistId, {
            title: videoTrack.title,
            muted: true,
          });
        }
        this.history.record(videoTrack);
        this.emitNotice(
          `Playing "${videoTrack.title}" · Sound dodged · ${this.formatVideoLoopSummary()}`,
          'info'
        );
        this.syncMusicDucking();
        this.notify();
      } catch {
        this.emitNotice(`Unable to load YouTube video "${videoTrack.title}"`, 'error');
        this.notify();
      }
      return;
    }

    // Direct/local companion video
    if (this.youtube.getSnapshot().backgroundVisualOnly) {
      this.youtube.hardStop();
    }

    const alternates = findAlternateCopies(
      videoTrack,
      this.rawTracks.length > 0 ? this.rawTracks : this.allTracks
    );
    const candidates = [videoTrack, ...alternates];

    for (const candidate of candidates) {
      if (candidate.youtubeVideoId || candidate.youtubePlaylistId || candidate.mediaKind === 'image') {
        continue;
      }
      const provider = this.providers.get(candidate.sourceId);
      if (!provider || provider.authState() !== 'connected') continue;
      try {
        const res = await provider.getStreamUrl(candidate);
        this.activeDirectVideoTrack = candidate;
        await this.audio.playBackgroundVideo(res.url, {
          revokeOnCleanup: res.revokeOnCleanup,
          muted: true,
        });
        this.history.record(candidate);
        this.emitNotice(
          `Playing "${candidate.title}" · Sound dodged · ${this.formatVideoLoopSummary()}`,
          'info'
        );
        this.syncMusicDucking();
        this.notify();
        return;
      } catch {
        // Try alternate copy if available
      }
    }

    this.emitNotice(`Unable to play video "${videoTrack.title}"`, 'error');
    this.notify();
  }

  private async handleBackgroundVideoEnded(): Promise<void> {
    const repeatMode = this.jamLoopLocked ? 'off' : this.videoRepeatMode;
    const loopCount = this.videoLoopCount;

    if (this.videoEndAction === 'stop') {
      this.audio.stopBackgroundVideo();
      this.syncMusicDucking();
      this.notify();
      return;
    }

    if (repeatMode === 'one' && this.videoEndAction !== 'random') {
      if (loopCount > 0 && this.videoLoopsCompleted >= loopCount) {
        this.audio.stopBackgroundVideo();
        this.syncMusicDucking();
        this.notify();
        return;
      }
      this.videoLoopsCompleted += 1;
      await this.audio.restartBackgroundVideo();
      this.notify();
      return;
    }

    const poolSource =
      this.bgVideoList.length > 0
        ? this.bgVideoList.filter((t) => this.isDirectVideoTrack(t))
        : this.allTracks.filter((t) => this.isDirectVideoTrack(t));
    const videos =
      poolSource.length > 0
        ? poolSource
        : this.allTracks.filter((t) => this.isDirectVideoTrack(t));
    if (videos.length === 0) return;

    const curIdx = this.activeDirectVideoTrack
      ? videos.findIndex((v) => v.id === this.activeDirectVideoTrack!.id)
      : -1;

    let nextVideo: Track | null = null;
    if (this.videoEndAction === 'random') {
      if (videos.length === 1) {
        nextVideo = videos[0];
      } else {
        const others = videos.filter((v) => v.id !== this.activeDirectVideoTrack?.id);
        nextVideo = others[Math.floor(Math.random() * others.length)] ?? videos[0];
      }
    } else if (curIdx >= 0 && curIdx + 1 < videos.length) {
      nextVideo = videos[curIdx + 1];
    } else if (repeatMode === 'all' || this.videoEndAction === 'next') {
      if (repeatMode === 'all' && loopCount > 0 && this.videoLoopsCompleted >= loopCount) {
        this.audio.stopBackgroundVideo();
        this.syncMusicDucking();
        this.notify();
        return;
      }
      this.videoLoopsCompleted += 1;
      nextVideo = videos[0];
    }

    if (!nextVideo) {
      this.audio.stopBackgroundVideo();
      this.syncMusicDucking();
      this.notify();
      return;
    }
    if (this.activeDirectVideoTrack && nextVideo.id === this.activeDirectVideoTrack.id) {
      await this.audio.restartBackgroundVideo();
      this.notify();
      return;
    }

    const provider = this.providers.get(nextVideo.sourceId);
    if (!provider) return;
    try {
      const res = await provider.getStreamUrl(nextVideo);
      this.activeDirectVideoTrack = nextVideo;
      await this.audio.playBackgroundVideo(res.url, {
        revokeOnCleanup: res.revokeOnCleanup,
        muted: this.audio.getSnapshot().bgVideoMuted,
      });
      this.notify();
    } catch {
      // Ignore unplayable next background video
    }
  }

  private async handleBackgroundYouTubeEnded(): Promise<void> {
    const ytSnap = this.youtube.getSnapshot();
    if (!ytSnap.active || !ytSnap.backgroundVisualOnly) return;

    if (this.videoEndAction === 'stop') {
      this.youtube.hardStop();
      this.syncMusicDucking();
      this.notify();
      return;
    }

    const repeatMode = this.jamLoopLocked ? 'off' : this.videoRepeatMode;
    const loopCount = this.videoLoopCount;

    if (repeatMode === 'one' && this.videoEndAction !== 'random') {
      if (loopCount > 0 && this.videoLoopsCompleted >= loopCount) {
        this.youtube.hardStop();
        this.syncMusicDucking();
        this.notify();
        return;
      }
      this.videoLoopsCompleted += 1;
      this.youtube.restartCurrent();
      this.notify();
      return;
    }

    const poolSource =
      this.bgVideoList.length > 0
        ? this.bgVideoList.filter((t) => Boolean(t.youtubeVideoId || t.youtubePlaylistId))
        : this.allTracks.filter((t) => Boolean(t.youtubeVideoId || t.youtubePlaylistId));
    const videos =
      poolSource.length > 0
        ? poolSource
        : this.allTracks.filter((t) => Boolean(t.youtubeVideoId || t.youtubePlaylistId));
    if (videos.length === 0) return;

    const curIdx = this.activeYouTubeTrack
      ? videos.findIndex((v) => v.id === this.activeYouTubeTrack!.id)
      : -1;

    let nextVideo: Track | null = null;
    if (this.videoEndAction === 'random') {
      if (videos.length === 1) {
        nextVideo = videos[0];
      } else {
        const others = videos.filter((v) => v.id !== this.activeYouTubeTrack?.id);
        nextVideo = others[Math.floor(Math.random() * others.length)] ?? videos[0];
      }
    } else if (curIdx >= 0 && curIdx + 1 < videos.length) {
      nextVideo = videos[curIdx + 1];
    } else if (repeatMode === 'all' || this.videoEndAction === 'next') {
      if (repeatMode === 'all' && loopCount > 0 && this.videoLoopsCompleted >= loopCount) {
        this.youtube.hardStop();
        this.syncMusicDucking();
        this.notify();
        return;
      }
      this.videoLoopsCompleted += 1;
      nextVideo = videos[0];
    }

    if (!nextVideo) {
      this.youtube.hardStop();
      this.syncMusicDucking();
      this.notify();
      return;
    }
    if (this.activeYouTubeTrack && nextVideo.id === this.activeYouTubeTrack.id) {
      this.youtube.restartCurrent();
      this.notify();
      return;
    }

    const keepMuted = ytSnap.videoMuted;
    this.activeYouTubeTrack = nextVideo;
    try {
      if (nextVideo.youtubeVideoId) {
        await this.youtube.playBackgroundVideo(nextVideo.youtubeVideoId, {
          title: nextVideo.title,
          muted: keepMuted,
        });
      } else if (nextVideo.youtubePlaylistId) {
        await this.youtube.playBackgroundPlaylist(nextVideo.youtubePlaylistId, {
          title: nextVideo.title,
          muted: keepMuted,
        });
      }
      this.notify();
    } catch {
      // Ignore unplayable next YouTube companion video
    }
  }

  getActiveYouTubeTrack(): Track | null {
    return this.youtube.getSnapshot().active ? this.activeYouTubeTrack : null;
  }

  getActiveDirectVideoTrack(): Track | null {
    const snap = this.audio.getSnapshot();
    return snap.hasVideo || snap.bgVideoActive ? this.activeDirectVideoTrack : null;
  }

  async togglePlayPause(): Promise<void> {
    if (this.isYouTubePrimary()) {
      this.youtube.togglePlayPause();
      this.persistQueueState(true);
      return;
    }
    if (this.audio.hasLoadedMedia()) {
      await this.audio.togglePlayPause();
      this.persistQueueState(true);
      return;
    }
    const restoredCurrent = this.queue.getSnapshot().current;
    if (restoredCurrent) {
      const startAt = restoredCurrent.isLiveStream ? 0 : this.pendingResumePositionSec;
      this.pendingResumePositionSec = 0;
      await this.playWithFallback(restoredCurrent, false, startAt);
    }
  }

  seek(seconds: number): void {
    if (this.isYouTubePrimary()) {
      this.youtube.seek(seconds);
      this.persistQueueState(true);
      return;
    }
    if (this.audio.hasLoadedMedia()) {
      this.audio.seek(seconds);
      this.persistQueueState(true);
      return;
    }
    if (this.queue.getSnapshot().current) {
      this.pendingResumePositionSec = Math.max(0, seconds);
      this.notify();
    }
  }

  async playTrack(
    track: Track,
    options?: { crossfade?: boolean; startAt?: number; rethrowAutoplayError?: boolean }
  ): Promise<void> {
    if (this.isMusicCurrentlyPlaying() && this.isAnyVideoTrack(track)) {
      await this.playVideoAlongsideMusic(track);
      return;
    }
    const pool = this.getActivePool();
    if (this.isAnyVideoTrack(track)) {
      this.applySavedVideoLoopDefaultsForPrimary(pool);
    }
    this.queue.playNow(track, pool);
    this.syncDeckLoopState();
    this.notify();
    await this.playWithFallback(track, options?.crossfade, options?.startAt, {
      rethrowAutoplayError: options?.rethrowAutoplayError,
    });
  }

  async playFromQueue(track: Track, options?: { crossfade?: boolean; startAt?: number }): Promise<void> {
    if (track.mediaKind === 'image') return;
    if (this.isMusicCurrentlyPlaying() && this.isAnyVideoTrack(track)) {
      await this.playVideoAlongsideMusic(track);
      return;
    }
    const pool = this.getActivePool();
    if (this.isAnyVideoTrack(track)) {
      this.applySavedVideoLoopDefaultsForPrimary(pool);
    }
    this.queue.jumpToQueuedTrack(track, pool);
    this.syncDeckLoopState();
    this.notify();
    await this.playWithFallback(track, options?.crossfade, options?.startAt ?? 0);
  }

  /**
   * Bumps a track selected from search into the active playback slot while keeping
   * the existing queue, mode, and loop settings completely intact, honoring the Fade toggle.
   */
  async bumpAndFadeToTrack(track: Track): Promise<void> {
    if (track.mediaKind === 'image') return;
    if (this.isMusicCurrentlyPlaying() && this.isAnyVideoTrack(track)) {
      await this.playVideoAlongsideMusic(track);
      return;
    }
    const pool = this.getActivePool();
    if (this.isAnyVideoTrack(track)) {
      this.applySavedVideoLoopDefaultsForPrimary(pool);
    }
    this.queue.bumpAndPlayNow(track, pool);
    this.syncDeckLoopState();
    this.notify();
    await this.playWithFallback(track, this.audio.getSnapshot().crossfadeEnabled, 0);
  }

  /**
   * Plays a specific track while scoping the active queue to the surrounding list
   * (for example, all videos in the Video tab or all songs in a Genre/Playlist),
   * while PRESERVING the user's current playMode (shuffle/random/playlist/sources) & loop settings.
   */
  async playTrackInList(
    track: Track,
    list: Track[],
    options?: { forceMode?: PlayMode }
  ): Promise<void> {
    const isTargetVideo = this.isAnyVideoTrack(track);
    if (this.isMusicCurrentlyPlaying() && isTargetVideo) {
      const videoList = list.filter((t) => this.isAnyVideoTrack(t));
      await this.playVideoAlongsideMusic(track, videoList);
      return;
    }
    // Keep music sessions strictly audio-only and video sessions strictly videos
    const scoped = isTargetVideo
      ? list.filter((t) => this.isAnyVideoTrack(t))
      : list.filter((t) => isQueueMusicTrack(t));
    const idx = scoped.findIndex((t) => t.id === track.id);
    if (scoped.length > 0 && idx >= 0) {
      await this.playTrackList(scoped, idx, options);
      return;
    }
    await this.playTrack(track);
  }

  async playTrackList(
    tracks: Track[],
    startIndex = 0,
    options?: { forceMode?: PlayMode; rethrowAutoplayError?: boolean }
  ): Promise<void> {
    const rawPlayable = tracks.filter((t) => !isTrackImage(t));
    if (rawPlayable.length === 0) return;
    const requested = rawPlayable[Math.max(0, Math.min(startIndex, rawPlayable.length - 1))];
    const targetIsVideo = this.isAnyVideoTrack(requested);
    // Never leak videos into a music playback queue (or vice versa)
    const scopedRaw = targetIsVideo
      ? rawPlayable.filter((t) => this.isAnyVideoTrack(t))
      : rawPlayable.filter((t) => isQueueMusicTrack(t));
    const requestedKey = getTrackDedupeKey(requested);
    const playable = deduplicateTracks(scopedRaw.length > 0 ? scopedRaw : [requested]);
    const target =
      playable.find((t) => t.id === requested.id) ??
      playable.find((t) => getTrackDedupeKey(t) === requestedKey) ??
      playable[0];
    if (this.isMusicCurrentlyPlaying() && this.isAnyVideoTrack(target)) {
      await this.playVideoAlongsideMusic(target, playable);
      return;
    }
    this.queue.setManualQueue(playable);
    if (options?.forceMode) {
      this.queue.setMode(options.forceMode, playable);
    }
    if (this.isAnyVideoTrack(target)) {
      this.applySavedVideoLoopDefaultsForPrimary(playable);
    }
    this.queue.playNow(target, playable);
    this.syncDeckLoopState();
    this.notify();
    await this.playWithFallback(target, false, 0, {
      rethrowAutoplayError: options?.rethrowAutoplayError,
    });
  }

  /**
   * Updates the playhead & active queue when switching a Genre or Library list view:
   * - Does NOT alter playhead if the user drilled into an album or artist (`isDrilledIn`).
   * - If a video is currently playing and the user switches to an audio/music view, keeps the
   *   video playing undisturbed so it continues to the next video per the loop setting.
   * - NEVER alters the user's shuffle (`playMode`), `repeatMode`, or `loopCount` settings.
   * - Strictly keeps videos out of non-video views so videos never leak into the music queue.
   */
  async applyViewContext(
    tracks: Track[],
    options: { viewKind: 'audio' | 'video' | 'mixed'; isDrilledIn?: boolean }
  ): Promise<void> {
    if (options.isDrilledIn) return;
    if (this.isVideoCurrentlyPlaying() && options.viewKind !== 'video') {
      return;
    }
    if (options.viewKind === 'video') {
      // Cache the Videos tab order for companion video playback, but NEVER disturb playing music
      // or an active music queue simply by navigating to the Videos tab!
      const videoPool = deduplicateTracks(tracks.filter((t) => this.isAnyVideoTrack(t)));
      if (videoPool.length > 0) {
        this.bgVideoList = videoPool;
      }
      const cur = this.queue.getSnapshot().current;
      const musicActiveOrLoaded =
        this.isMusicCurrentlyPlaying() ||
        Boolean(cur && !this.isAnyVideoTrack(cur) && !this.isPrimaryVideoActive());
      if (musicActiveOrLoaded) {
        return;
      }
    }
    const playable = deduplicateTracks(
      options.viewKind === 'video'
        ? tracks.filter((t) => this.isAnyVideoTrack(t))
        : tracks.filter((t) => isQueueMusicTrack(t))
    );
    if (playable.length === 0) return;

    const audioSnap = this.audio.getSnapshot();
    const ytSnap = this.youtube.getSnapshot();
    const wasPlaying = audioSnap.playing || (ytSnap.active && ytSnap.playing);
    const cur = this.queue.getSnapshot().current;
    const curKey = cur ? getTrackDedupeKey(cur) : null;
    const curStillInView =
      Boolean(cur) &&
      playable.some((t) => t.id === cur!.id || (curKey !== null && getTrackDedupeKey(t) === curKey));

    // Scope queue pool to this view WITHOUT touching playMode / repeatMode / loopCount
    this.queue.syncViewPool(playable);

    if (curStillInView) {
      this.syncDeckLoopState();
      this.notify();
      return;
    }

    const mode = this.queue.getMode();
    const target =
      mode === 'random'
        ? (this.queue.getSnapshot().upNext[0] ?? playable[0])
        : playable[0];

    this.queue.playNow(target, playable);
    this.syncDeckLoopState();
    this.notify();

    if (wasPlaying) {
      const nextIsVideo =
        target.mediaKind === 'video' || Boolean(target.youtubeVideoId || target.youtubePlaylistId);
      await this.playWithFallback(
        target,
        nextIsVideo ? false : audioSnap.crossfadeEnabled,
        0
      );
    }
  }

  async next(useCrossfade?: boolean, isAutoAdvance = false): Promise<void> {
    if (isAutoAdvance && this.autoAdvanceInFlight) {
      return;
    }
    if (isAutoAdvance) {
      this.autoAdvanceInFlight = true;
    }
    try {
      // If manually pressing Next while playing a native YouTube playlist with more songs, step to the next song in that playlist
      if (!isAutoAdvance && this.isYouTubePrimary() && this.youtube.hasNextInPlaylist()) {
        this.youtube.nextPlaylistVideo();
        this.notify();
        return;
      }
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
        if (this.isYouTubePrimary() && (nextTrack.youtubeVideoId || nextTrack.youtubePlaylistId)) {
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
    const curTime = this.isYouTubePrimary()
      ? this.youtube.getSnapshot().currentTime
      : this.audio.getSnapshot().currentTime;
    if (curTime > 4) {
      this.seek(0);
      return;
    }
    if (this.isYouTubePrimary() && this.youtube.hasPrevInPlaylist()) {
      this.youtube.prevPlaylistVideo();
      this.notify();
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
    startAt = 0,
    fadeOptions?: {
      fadeDurationSec?: number;
      fadeInFromSilence?: boolean;
      rethrowAutoplayError?: boolean;
    }
  ): Promise<void> {
    this.pendingResumePositionSec = 0;
    this.pendingResumeDurationSec = primary.durationSec ?? 0;
    const audioSnap = this.audio.getSnapshot();
    const effectiveFadeSec =
      typeof fadeOptions?.fadeDurationSec === 'number' && Number.isFinite(fadeOptions.fadeDurationSec)
        ? Math.max(0, Math.min(15, fadeOptions.fadeDurationSec))
        : audioSnap.crossfadeSeconds;
    const shouldFade =
      Boolean(crossfade ?? audioSnap.crossfadeEnabled) && effectiveFadeSec >= 0.05;
    const fadeSec = shouldFade ? effectiveFadeSec : 0;

    // YouTube video or selected YouTube playlist track
    if (primary.youtubeVideoId || primary.youtubePlaylistId) {
      this.audio.stopBackgroundVideo();
      if (audioSnap.playing) {
        if (fadeSec > 0) this.audio.fadeOutAndStop(fadeSec);
        else this.audio.stop();
      }
      this.activeYouTubeTrack = primary;
      this.youtube.setCrossfadeConfig(audioSnap.crossfadeEnabled, audioSnap.crossfadeSeconds);
      this.youtube.setVolume(audioSnap.volume);
      this.youtube.setMuted(audioSnap.muted);

      try {
        // Play the exact videoId when present (individual video or expanded album track);
        // only fall back to native playlist player when there is no individual videoId.
        if (primary.youtubeVideoId) {
          await this.youtube.playVideo(primary.youtubeVideoId, {
            title: primary.title,
            startAt,
            fadeInSec: fadeSec,
          });
        } else if (primary.youtubePlaylistId) {
          await this.youtube.playPlaylist(primary.youtubePlaylistId, {
            title: primary.title,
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

    const primaryIsDirectVideo = this.isDirectVideoTrack(primary);
    let keptVideoMutedInBackground = false;

    // Switching from YouTube deck to Web Audio track:
    // - If the newly selected item is a music/audio track, keep the YouTube video playing
    //   visually while automatically triggering its mute speaker!
    // - If the newly selected item is another video, stop YouTube cleanly.
    if (this.youtube.getSnapshot().active) {
      if (primaryIsDirectVideo) {
        this.youtube.hardStop();
      } else {
        this.youtube.enterMutedVisualMode();
        keptVideoMutedInBackground = true;
      }
    }

    if (!primaryIsDirectVideo && audioSnap.hasVideo) {
      keptVideoMutedInBackground = true;
    }

    const alternates = findAlternateCopies(
      primary,
      this.rawTracks.length > 0 ? this.rawTracks : this.allTracks
    );
    const candidates = [primary, ...alternates];
    let lastErrMsg = '';

    for (let i = 0; i < candidates.length; i++) {
      const candidate = candidates[i];
      if (candidate.youtubeVideoId || candidate.youtubePlaylistId || candidate.mediaKind === 'image') continue;

      const provider = this.providers.get(candidate.sourceId);
      if (!provider || provider.authState() !== 'connected') continue;

      try {
        const res = await provider.getStreamUrl(candidate);
        const expectVideo = this.isDirectVideoTrack(candidate);
        if (expectVideo) {
          this.activeDirectVideoTrack = candidate;
        }
        await this.audio.play(res.url, {
          crossfade: shouldFade,
          fadeDurationSec: fadeOptions?.fadeDurationSec,
          fadeInFromSilence: fadeOptions?.fadeInFromSilence,
          startAt,
          revokeOnCleanup: res.revokeOnCleanup,
          isLiveStream: res.isLiveStream ?? candidate.isLiveStream,
          expectVideo,
        });

        this.history.record(candidate);
        if (keptVideoMutedInBackground) {
          this.emitNotice(
            `Video muted & continuing while "${candidate.title}" plays`,
            'info'
          );
        } else if (i > 0) {
          this.emitNotice(
            `Switched seamlessly to fallback copy on ${candidate.sourceName}`,
            'info'
          );
        }
        this.notify();
        return;
      } catch (err) {
        const errName = err instanceof Error ? err.name : '';
        lastErrMsg = err instanceof Error ? err.message : '';
        const isAutoplayBlocked =
          errName === 'NotAllowedError' ||
          /notallowederror|user didn't interact|autoplay/i.test(lastErrMsg);
        if (isAutoplayBlocked && fadeOptions?.rethrowAutoplayError) {
          this.notify();
          throw err;
        }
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

  private notifyListenersOnly(): void {
    for (const fn of this.listeners) fn();
  }

  private notify(): void {
    this.persistQueueState(true);
    this.notifyListenersOnly();
  }
}
