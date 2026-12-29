/**
 * Official YouTube IFrame Player controller with smooth volume crossfading
 * and multi-signal commercial / ad detection.
 */

export type CommercialFadeAction = 'fade-to-next' | 'duck-until-done' | 'off';

export interface YouTubeDeckSnapshot {
  active: boolean;
  playing: boolean;
  loading: boolean;
  videoId: string | null;
  playlistId: string | null;
  playlistIndex: number;
  playlistLength: number;
  currentVideoTitle: string | null;
  currentVideoAuthor: string | null;
  currentTime: number;
  duration: number;
  commercialDetected: boolean;
  commercialReason: string | null;
  fading: boolean;
  commercialAction: CommercialFadeAction;
  videoMuted: boolean;
  backgroundVisualOnly: boolean;
}

interface YTPlayerInstance {
  loadVideoById(args: { videoId: string; startSeconds?: number }): void;
  loadPlaylist(args: { list: string; listType?: 'playlist'; index?: number }): void;
  nextVideo?(): void;
  previousVideo?(): void;
  playVideoAt?(index: number): void;
  getPlaylist?(): string[] | null;
  getPlaylistIndex?(): number;
  playVideo(): void;
  pauseVideo(): void;
  stopVideo(): void;
  seekTo(seconds: number, allowSeekAhead?: boolean): void;
  setVolume(vol: number): void;
  getVolume(): number;
  mute(): void;
  unMute(): void;
  getCurrentTime(): number;
  getDuration(): number;
  getPlayerState(): number;
  getVideoData?(): { video_id?: string; title?: string; author?: string };
  getVideoUrl?(): string;
  setLoop?(loopPlaylists: boolean): void;
  destroy(): void;
}

declare global {
  interface Window {
    YT?: {
      Player: new (
        element: HTMLElement | string,
        options: {
          width?: string | number;
          height?: string | number;
          videoId?: string;
          playerVars?: Record<string, string | number>;
          events?: {
            onReady?: () => void;
            onStateChange?: (e: { data: number }) => void;
            onError?: (e: { data: number }) => void;
          };
        }
      ) => YTPlayerInstance;
      PlayerState?: {
        UNSTARTED: number;
        ENDED: number;
        PLAYING: number;
        PAUSED: number;
        BUFFERING: number;
        CUED: number;
      };
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

let ytApiPromise: Promise<void> | null = null;

function loadYouTubeIframeApi(): Promise<void> {
  if (window.YT && typeof window.YT.Player === 'function') {
    return Promise.resolve();
  }
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise<void>((resolve, reject) => {
    const prevCallback = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prevCallback?.();
      resolve();
    };

    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://www.youtube.com/iframe_api"]'
    );
    if (!existing) {
      const tag = document.createElement('script');
      tag.src = 'https://www.youtube.com/iframe_api';
      tag.async = true;
      tag.onerror = () => {
        ytApiPromise = null;
        reject(new Error('Failed to load YouTube IFrame API'));
      };
      document.head.appendChild(tag);
    }

    window.setTimeout(() => {
      if (window.YT && typeof window.YT.Player === 'function') {
        resolve();
      }
    }, 6000);
  });

  return ytApiPromise;
}

export class YouTubeDeckController {
  private container: HTMLElement | null = null;
  private player: YTPlayerInstance | null = null;
  private playerReady = false;
  private pendingPlay:
    | {
        kind: 'video';
        videoId: string;
        startAt: number;
        fadeSec: number;
        backgroundVisualOnly?: boolean;
        muted?: boolean;
      }
    | {
        kind: 'playlist';
        playlistId: string;
        startIndex: number;
        fadeSec: number;
        backgroundVisualOnly?: boolean;
        muted?: boolean;
      }
    | null = null;

  private active = false;
  private playing = false;
  private loading = false;
  private videoId: string | null = null;
  private playlistId: string | null = null;
  private playlistIndex = 0;
  private playlistLength = 0;
  private currentVideoTitle: string | null = null;
  private currentVideoAuthor: string | null = null;
  private expectedTitle: string | null = null;
  private knownMainDuration = 0;
  private currentTime = 0;
  private duration = 0;
  private masterVolume = 0.8;
  private muted = false;
  private videoMuted = false;
  private backgroundVisualOnly = false;
  private fading = false;
  private fadeFrame = 0;

  private commercialDetected = false;
  private commercialReason: string | null = null;
  private commercialAction: CommercialFadeAction = 'fade-to-next';
  private crossfadeTriggered = false;
  private skipCrossfadeForCurrent = false;
  private seekGraceUntil = 0;
  private crossfadeSeconds = 0.5;
  private crossfadeEnabled = true;
  private suppressCrossfade = false;
  private singleLoop = false;
  private loopAll = true;

  private pollTimer: number | null = null;
  private listeners = new Set<() => void>();
  private onEndedCb: (() => void) | null = null;
  private onBackgroundEndedCb: (() => void) | null = null;
  private onCrossfadeTriggerCb: (() => void) | null = null;
  private onCommercialFadeToNextCb: ((reason: string) => void) | null = null;
  private onNoticeCb: ((msg: string, tone: 'info' | 'warning' | 'error') => void) | null = null;

  setCallbacks(cbs: {
    onEnded: () => void;
    onBackgroundEnded?: () => void;
    onCrossfadeTrigger: () => void;
    onCommercialFadeToNext: (reason: string) => void;
    onNotice: (msg: string, tone: 'info' | 'warning' | 'error') => void;
  }): void {
    this.onEndedCb = cbs.onEnded;
    this.onBackgroundEndedCb = cbs.onBackgroundEnded ?? null;
    this.onCrossfadeTriggerCb = cbs.onCrossfadeTrigger;
    this.onCommercialFadeToNextCb = cbs.onCommercialFadeToNext;
    this.onNoticeCb = cbs.onNotice;
  }

  attachContainer(el: HTMLElement | null): void {
    if (!el) return;
    if (this.container === el) return;
    this.container = el;
    if (this.pendingPlay) {
      void this.ensurePlayer().then(() => {
        if (this.pendingPlay) {
          const p = this.pendingPlay;
          this.pendingPlay = null;
          const bgOpts = p.backgroundVisualOnly
            ? { backgroundVisualOnly: true, muted: p.muted ?? true }
            : undefined;
          if (p.kind === 'playlist') {
            this.startLoadedPlaylist(p.playlistId, p.startIndex, p.fadeSec, bgOpts);
          } else {
            this.startLoadedVideo(p.videoId, p.startAt, p.fadeSec, bgOpts);
          }
        }
      });
    }
  }

  private async ensurePlayer(): Promise<void> {
    if (this.player && this.playerReady) return;
    await loadYouTubeIframeApi();
    if (this.player && this.playerReady) return;

    if (!this.container) {
      throw new Error('YouTube video viewport is not mounted yet');
    }

    // Create dedicated inner div so React never collides with YouTube's iframe swap
    this.container.innerHTML = '';
    const slot = document.createElement('div');
    slot.style.width = '100%';
    slot.style.height = '100%';
    this.container.appendChild(slot);

    await new Promise<void>((resolve) => {
      this.player = new window.YT!.Player(slot, {
        width: '100%',
        height: '100%',
        playerVars: {
          autoplay: 1,
          controls: 1,
          rel: 0,
          modestbranding: 1,
          playsinline: 1,
          origin: window.location.origin,
        },
        events: {
          onReady: () => {
            this.playerReady = true;
            resolve();
          },
          onStateChange: (e) => this.handleStateChange(e.data),
          onError: (e) => {
            this.loading = false;
            this.playing = false;
            if (this.playlistId && this.hasNextInPlaylist()) {
              this.onNoticeCb?.(
                `Skipping unavailable playlist video (code ${e.data}) — playing next track in playlist…`,
                'warning'
              );
              this.nextPlaylistVideo();
              return;
            }
            if (!this.backgroundVisualOnly) {
              this.onNoticeCb?.(
                `YouTube video unavailable for embedded playback (code ${e.data}) — advancing…`,
                'warning'
              );
              this.notify();
              this.onEndedCb?.();
            } else {
              this.notify();
            }
          },
        },
      });
    });
  }

  private syncPlaylistMetadata(): void {
    if (!this.player || !this.playerReady) return;
    try {
      const data = this.player.getVideoData?.();
      const activeId = data?.video_id?.trim() || null;
      if (data?.title?.trim()) {
        this.currentVideoTitle = data.title.trim();
      }
      if (data?.author?.trim()) {
        this.currentVideoAuthor = data.author.trim();
      }
      if (this.playlistId) {
        const list = this.player.getPlaylist?.();
        const idx = this.player.getPlaylistIndex?.();
        if (Array.isArray(list) && list.length > 0) {
          this.playlistLength = list.length;
        }
        if (typeof idx === 'number' && idx >= 0) {
          if (idx !== this.playlistIndex) {
            // Advanced to a new song inside the YouTube playlist — reset per-track state
            this.playlistIndex = idx;
            this.knownMainDuration = 0;
            this.crossfadeTriggered = false;
            this.commercialDetected = false;
            this.commercialReason = null;
          }
        }
        // Keep videoId synced with the active playlist track so song #2+ is never mistaken for an ad
        if (activeId) {
          const inList = !Array.isArray(list) || list.length === 0 || list.includes(activeId);
          if (inList) {
            if (this.videoId !== activeId) {
              this.knownMainDuration = 0;
              this.crossfadeTriggered = false;
            }
            this.videoId = activeId;
          }
        }
      }
    } catch {
      // Ignore transient iframe errors
    }
  }

  hasNextInPlaylist(): boolean {
    if (!this.active || !this.playlistId || !this.player || !this.playerReady) return false;
    try {
      const list = this.player.getPlaylist?.();
      const idx = this.player.getPlaylistIndex?.();
      if (Array.isArray(list) && list.length > 1 && typeof idx === 'number' && idx >= 0) {
        return idx < list.length - 1;
      }
    } catch {
      // Ignore
    }
    return this.playlistLength > 1 && this.playlistIndex < this.playlistLength - 1;
  }

  hasPrevInPlaylist(): boolean {
    if (!this.active || !this.playlistId || !this.player || !this.playerReady) return false;
    try {
      const idx = this.player.getPlaylistIndex?.();
      if (typeof idx === 'number' && idx > 0) return true;
    } catch {
      // Ignore
    }
    return this.playlistIndex > 0;
  }

  nextPlaylistVideo(): boolean {
    if (!this.active || !this.playlistId || !this.player || !this.playerReady) return false;
    try {
      this.knownMainDuration = 0;
      this.crossfadeTriggered = false;
      this.commercialDetected = false;
      this.commercialReason = null;
      this.loading = true;
      this.player.nextVideo?.();
      this.notify();
      return true;
    } catch {
      return false;
    }
  }

  prevPlaylistVideo(): boolean {
    if (!this.active || !this.playlistId || !this.player || !this.playerReady) return false;
    try {
      this.knownMainDuration = 0;
      this.crossfadeTriggered = false;
      this.commercialDetected = false;
      this.commercialReason = null;
      this.loading = true;
      this.player.previousVideo?.();
      this.notify();
      return true;
    } catch {
      return false;
    }
  }

  private handleStateChange(state: number): void {
    // 0=ENDED, 1=PLAYING, 2=PAUSED, 3=BUFFERING
    if (!this.active) return;

    if (state === 1) {
      this.loading = false;
      this.playing = true;
      this.syncPlaylistMetadata();
      if (!this.backgroundVisualOnly) {
        this.inspectForCommercials();
      }
    } else if (state === 2) {
      this.playing = false;
    } else if (state === 3) {
      this.loading = true;
      this.syncPlaylistMetadata();
    } else if (state === 0) {
      this.playing = false;
      this.loading = false;
      this.syncPlaylistMetadata();

      // Inside a multi-track YouTube playlist, do NOT abandon the playlist when track 1..N-1 ends!
      if (this.playlistId && this.hasNextInPlaylist()) {
        const endedIdx = this.playlistIndex;
        window.setTimeout(() => {
          if (!this.active || !this.playlistId || !this.player || !this.playerReady) return;
          try {
            const st = this.player.getPlayerState();
            const curIdx = this.player.getPlaylistIndex?.() ?? endedIdx;
            if ((st === 0 || st === 5 || st === -1) && curIdx === endedIdx) {
              this.nextPlaylistVideo();
            }
          } catch {
            // Ignore
          }
        }, 450);
        this.notify();
        return;
      }

      const alreadyAdvanced = this.crossfadeTriggered;
      this.crossfadeTriggered = false;
      if (this.backgroundVisualOnly) {
        this.onBackgroundEndedCb?.();
      } else if (!alreadyAdvanced) {
        this.onEndedCb?.();
      }
    }
    this.notify();
  }

  private startLoadedVideo(
    videoId: string,
    startAt: number,
    fadeInSec: number,
    bgOpts?: { backgroundVisualOnly?: boolean; muted?: boolean }
  ): void {
    if (!this.player) return;
    const isBg = Boolean(bgOpts?.backgroundVisualOnly);
    const startMuted = isBg ? (bgOpts?.muted ?? true) : false;
    this.videoId = videoId;
    this.playlistId = null;
    this.playlistIndex = 0;
    this.playlistLength = 0;
    this.currentVideoTitle = this.expectedTitle;
    this.currentVideoAuthor = null;
    this.knownMainDuration = 0;
    this.commercialDetected = false;
    this.commercialReason = null;
    this.crossfadeTriggered = false;
    this.skipCrossfadeForCurrent = false;
    this.active = true;
    this.loading = true;
    this.backgroundVisualOnly = isBg;
    this.videoMuted = startMuted;

    this.cancelFade();
    const effectivelyMuted = this.muted || this.videoMuted;
    const targetVol = effectivelyMuted ? 0 : Math.round(this.masterVolume * 100);
    this.player.setVolume(fadeInSec > 0 && !effectivelyMuted ? 0 : targetVol);
    if (effectivelyMuted) this.player.mute();
    else this.player.unMute();

    this.player.loadVideoById({ videoId, startSeconds: startAt });
    if (fadeInSec > 0 && targetVol > 0 && !effectivelyMuted) {
      this.rampVolume(0, targetVol, fadeInSec * 1000);
    }

    this.startPolling();
    this.notify();
  }

  private startLoadedPlaylist(
    playlistId: string,
    startIndex: number,
    fadeInSec: number,
    bgOpts?: { backgroundVisualOnly?: boolean; muted?: boolean }
  ): void {
    if (!this.player) return;
    const isBg = Boolean(bgOpts?.backgroundVisualOnly);
    const startMuted = isBg ? (bgOpts?.muted ?? true) : false;
    this.playlistId = playlistId;
    this.playlistIndex = Math.max(0, startIndex);
    this.playlistLength = 0;
    this.videoId = null;
    this.currentVideoTitle = this.expectedTitle;
    this.currentVideoAuthor = null;
    this.knownMainDuration = 0;
    this.commercialDetected = false;
    this.commercialReason = null;
    this.crossfadeTriggered = false;
    this.skipCrossfadeForCurrent = false;
    this.active = true;
    this.loading = true;
    this.backgroundVisualOnly = isBg;
    this.videoMuted = startMuted;

    this.cancelFade();
    const effectivelyMuted = this.muted || this.videoMuted;
    const targetVol = effectivelyMuted ? 0 : Math.round(this.masterVolume * 100);
    this.player.setVolume(fadeInSec > 0 && !effectivelyMuted ? 0 : targetVol);
    if (effectivelyMuted) this.player.mute();
    else this.player.unMute();

    this.player.loadPlaylist({ list: playlistId, listType: 'playlist', index: Math.max(0, startIndex) });
    try {
      this.player.setLoop?.(this.loopAll);
    } catch {
      // Ignore if setLoop unsupported
    }
    if (fadeInSec > 0 && targetVol > 0 && !effectivelyMuted) {
      this.rampVolume(0, targetVol, fadeInSec * 1000);
    }

    this.startPolling();
    this.notify();
  }

  async playVideo(
    videoId: string,
    options: { title?: string; startAt?: number; fadeInSec?: number } = {}
  ): Promise<void> {
    this.expectedTitle = options.title ?? null;
    this.active = true;
    this.videoId = videoId;
    this.playlistId = null;
    this.playlistIndex = 0;
    this.playlistLength = 0;
    this.currentVideoTitle = options.title ?? null;
    this.backgroundVisualOnly = false;
    this.videoMuted = false;
    this.loading = true;
    this.notify();

    if (!this.container) {
      this.pendingPlay = {
        kind: 'video',
        videoId,
        startAt: options.startAt ?? 0,
        fadeSec: options.fadeInSec ?? 0,
      };
      return;
    }

    await this.ensurePlayer();
    this.startLoadedVideo(videoId, options.startAt ?? 0, options.fadeInSec ?? 0);
  }

  async playBackgroundVideo(
    videoId: string,
    options: { title?: string; startAt?: number; muted?: boolean } = {}
  ): Promise<void> {
    const startMuted = options.muted ?? true;
    this.expectedTitle = options.title ?? null;
    this.active = true;
    this.videoId = videoId;
    this.playlistId = null;
    this.playlistIndex = 0;
    this.playlistLength = 0;
    this.currentVideoTitle = options.title ?? null;
    this.backgroundVisualOnly = true;
    this.videoMuted = startMuted;
    this.loading = true;
    this.notify();

    if (!this.container) {
      this.pendingPlay = {
        kind: 'video',
        videoId,
        startAt: options.startAt ?? 0,
        fadeSec: 0,
        backgroundVisualOnly: true,
        muted: startMuted,
      };
      return;
    }

    await this.ensurePlayer();
    this.startLoadedVideo(videoId, options.startAt ?? 0, 0, {
      backgroundVisualOnly: true,
      muted: startMuted,
    });
  }

  async playPlaylist(
    playlistId: string,
    options: { title?: string; startIndex?: number; fadeInSec?: number } = {}
  ): Promise<void> {
    this.expectedTitle = options.title ?? null;
    this.active = true;
    this.playlistId = playlistId;
    this.playlistIndex = Math.max(0, options.startIndex ?? 0);
    this.playlistLength = 0;
    this.videoId = null;
    this.currentVideoTitle = options.title ?? null;
    this.backgroundVisualOnly = false;
    this.videoMuted = false;
    this.loading = true;
    this.notify();

    if (!this.container) {
      this.pendingPlay = {
        kind: 'playlist',
        playlistId,
        startIndex: Math.max(0, options.startIndex ?? 0),
        fadeSec: options.fadeInSec ?? 0,
      };
      return;
    }

    await this.ensurePlayer();
    this.startLoadedPlaylist(playlistId, options.startIndex ?? 0, options.fadeInSec ?? 0);
  }

  async playBackgroundPlaylist(
    playlistId: string,
    options: { title?: string; startIndex?: number; muted?: boolean } = {}
  ): Promise<void> {
    const startMuted = options.muted ?? true;
    this.expectedTitle = options.title ?? null;
    this.active = true;
    this.playlistId = playlistId;
    this.playlistIndex = Math.max(0, options.startIndex ?? 0);
    this.playlistLength = 0;
    this.videoId = null;
    this.currentVideoTitle = options.title ?? null;
    this.backgroundVisualOnly = true;
    this.videoMuted = startMuted;
    this.loading = true;
    this.notify();

    if (!this.container) {
      this.pendingPlay = {
        kind: 'playlist',
        playlistId,
        startIndex: Math.max(0, options.startIndex ?? 0),
        fadeSec: 0,
        backgroundVisualOnly: true,
        muted: startMuted,
      };
      return;
    }

    await this.ensurePlayer();
    this.startLoadedPlaylist(playlistId, options.startIndex ?? 0, 0, {
      backgroundVisualOnly: true,
      muted: startMuted,
    });
  }

  pause(): void {
    if (!this.active || !this.player || !this.playerReady) return;
    this.cancelFade();
    this.player.pauseVideo();
    this.playing = false;
    this.notify();
  }

  resume(): void {
    if (!this.active || !this.player || !this.playerReady) return;
    this.player.playVideo();
    this.playing = true;
    this.notify();
  }

  togglePlayPause(): void {
    if (this.playing) this.pause();
    else this.resume();
  }

  seek(seconds: number): void {
    if (!this.active || !this.player || !this.playerReady) return;
    this.cancelFade();
    const target = Math.max(0, seconds);
    const dur = this.player.getDuration() || this.duration || 0;
    this.player.seekTo(target, true);
    this.currentTime = target;
    this.crossfadeTriggered = false;
    this.seekGraceUntil = performance.now() + 1800;
    this.skipCrossfadeForCurrent = dur > 0 && dur - target <= this.crossfadeSeconds + 1.5;
    const effectivelyMuted = this.muted || this.videoMuted;
    const targetVol = effectivelyMuted ? 0 : Math.round(this.masterVolume * 100);
    if (!effectivelyMuted) this.player.setVolume(targetVol);
    this.notify();
  }

  setVolume(val: number): void {
    this.masterVolume = Math.max(0, Math.min(1, val));
    if (
      this.active &&
      this.player &&
      this.playerReady &&
      !this.fading &&
      !this.commercialDetected
    ) {
      const effectivelyMuted = this.muted || this.videoMuted;
      this.player.setVolume(effectivelyMuted ? 0 : Math.round(this.masterVolume * 100));
    }
    this.notify();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.active && this.player && this.playerReady) {
      const effectivelyMuted = this.muted || this.videoMuted;
      if (effectivelyMuted) {
        this.player.mute();
      } else {
        this.player.unMute();
        this.player.setVolume(Math.round(this.masterVolume * 100));
      }
    }
    this.notify();
  }

  /**
   * Keeps the YouTube video playing visually while triggering its mute speaker
   * so a newly selected music track can play cleanly on the audio deck.
   */
  enterMutedVisualMode(): void {
    if (!this.active) return;
    this.cancelFade();
    this.backgroundVisualOnly = true;
    this.videoMuted = true;
    this.commercialDetected = false;
    this.commercialReason = null;
    if (this.player && this.playerReady) {
      try {
        this.player.mute();
        this.player.setVolume(0);
      } catch {
        // Ignore transient iframe errors
      }
    }
    this.notify();
  }

  setVideoMuted(muted: boolean): void {
    this.videoMuted = muted;
    if (this.active && this.player && this.playerReady) {
      const effectivelyMuted = this.muted || this.videoMuted;
      try {
        if (effectivelyMuted) {
          this.player.mute();
          this.player.setVolume(0);
        } else {
          this.player.unMute();
          this.player.setVolume(Math.round(this.masterVolume * 100));
        }
      } catch {
        // Ignore transient iframe errors
      }
    }
    this.notify();
  }

  toggleVideoMute(): void {
    this.setVideoMuted(!this.videoMuted);
  }

  setCrossfadeConfig(enabled: boolean, seconds: number): void {
    this.crossfadeEnabled = enabled;
    this.crossfadeSeconds = Math.max(0, Math.min(15, seconds));
  }

  setSuppressCrossfade(suppress: boolean): void {
    this.suppressCrossfade = suppress;
  }

  setLoopMode(mode: 'off' | 'all' | 'one', loopCount = 0): void {
    this.singleLoop = mode === 'one';
    this.loopAll = mode === 'all' && loopCount === 0;
    if (this.playlistId && this.player && this.playerReady) {
      try {
        this.player.setLoop?.(this.loopAll);
      } catch {
        // Ignore
      }
    }
  }

  restartCurrent(): void {
    if (!this.active || !this.player || !this.playerReady) return;
    this.cancelFade();
    this.crossfadeTriggered = false;
    this.skipCrossfadeForCurrent = false;
    this.seekGraceUntil = performance.now() + 1800;
    this.currentTime = 0;
    this.playing = true;
    this.loading = false;
    const effectivelyMuted = this.muted || this.videoMuted;
    const targetVol = effectivelyMuted ? 0 : Math.round(this.masterVolume * 100);
    this.player.setVolume(targetVol);
    if (effectivelyMuted) this.player.mute();
    else this.player.unMute();
    this.player.seekTo(0, true);
    this.player.playVideo();
    // Safety nudge if YouTube IFrame ignores playVideo on the exact ENDED tick
    window.setTimeout(() => {
      try {
        if (this.active && this.player && this.player.getPlayerState() === 0) {
          this.player.seekTo(0, true);
          this.player.playVideo();
        }
      } catch {
        // Ignore
      }
    }, 220);
    this.startPolling();
    this.notify();
  }

  setCommercialAction(action: CommercialFadeAction): void {
    this.commercialAction = action;
    this.notify();
  }

  fadeOutAndStop(fadeSec: number): void {
    if (!this.active) return;
    this.stopPolling();
    const player = this.player;
    const startVol = player && this.playerReady ? player.getVolume() : 0;

    if (!player || !this.playerReady || fadeSec <= 0.1 || startVol <= 1) {
      this.hardStop();
      return;
    }

    this.active = false;
    this.playing = false;
    this.backgroundVisualOnly = false;
    this.videoMuted = false;
    this.notify();

    this.rampVolume(startVol, 0, fadeSec * 1000, () => {
      if (!this.active && this.player && this.playerReady) {
        this.player.stopVideo();
        try {
          this.player.setVolume(Math.round(this.masterVolume * 100));
        } catch {
          // ignore
        }
      }
    });
  }

  hardStop(): void {
    this.cancelFade();
    this.stopPolling();
    this.active = false;
    this.playing = false;
    this.loading = false;
    this.backgroundVisualOnly = false;
    this.videoMuted = false;
    this.commercialDetected = false;
    this.commercialReason = null;
    if (this.player && this.playerReady) {
      try {
        this.player.stopVideo();
      } catch {
        // Ignore teardown race
      }
    }
    this.notify();
  }

  /**
   * Triggers the exact commercial-detection fade pipeline on demand so users can verify
   * how CloudPlay smoothly fades commercials into the next upcoming track (or ducks them).
   */
  simulateCommercialDetected(): void {
    if (!this.active) return;
    this.handleCommercialStart('Commercial break detected');
  }

  private startPolling(): void {
    this.stopPolling();
    this.pollTimer = window.setInterval(() => {
      if (!this.active || !this.player || !this.playerReady) return;
      try {
        const cur = this.player.getCurrentTime() || 0;
        const dur = this.player.getDuration() || 0;
        this.currentTime = cur;
        this.duration = dur;

        this.syncPlaylistMetadata();

        if (!this.commercialDetected && dur > 35 && this.knownMainDuration === 0) {
          this.knownMainDuration = dur;
        }

        if (!this.backgroundVisualOnly) {
          this.inspectForCommercials();
        }

        // End-of-track crossfade trigger into next upcoming track
        // NEVER exit a multi-track YouTube playlist before its remaining tracks play!
        const withinSeekGrace = performance.now() < this.seekGraceUntil;
        const moreTracksInPlaylist = Boolean(this.playlistId && this.hasNextInPlaylist());
        if (
          !this.backgroundVisualOnly &&
          !moreTracksInPlaylist &&
          !this.commercialDetected &&
          !this.singleLoop &&
          !this.suppressCrossfade &&
          !this.skipCrossfadeForCurrent &&
          !withinSeekGrace &&
          this.crossfadeEnabled &&
          this.crossfadeSeconds >= 0.1 &&
          !this.crossfadeTriggered &&
          this.playing &&
          cur > 0.5 &&
          dur > this.crossfadeSeconds * 2 + 0.5 &&
          dur - cur <= this.crossfadeSeconds
        ) {
          this.crossfadeTriggered = true;
          this.onCrossfadeTriggerCb?.();
        }

        this.notify();
      } catch {
        // Player transiently unavailable
      }
    }, 250);
  }

  private stopPolling(): void {
    if (this.pollTimer !== null) {
      window.clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }

  /**
   * Multi-signal commercial / ad detection:
   * 1. Active video_id mismatches the queued track's videoId (pre-roll / mid-roll ad creative).
   * 2. Active duration abruptly collapses to a 5–35s commercial spot while main video is >60s.
   * 3. Active video URL diverges from queued videoId during playback.
   */
  private inspectForCommercials(): void {
    if (
      !this.active ||
      this.backgroundVisualOnly ||
      !this.player ||
      !this.videoId ||
      this.commercialAction === 'off'
    ) {
      return;
    }
    const state = this.player.getPlayerState();
    if (state !== 1 && state !== 3) return;

    const data = this.player.getVideoData?.();
    const activeId = data?.video_id?.trim();
    const activeUrl = this.player.getVideoUrl?.() ?? '';
    const dur = this.player.getDuration() || 0;

    let reason: string | null = null;

    if (this.playlistId) {
      // In playlist mode, tracks change naturally from song 1 -> song 2 -> song 3.
      // Only flag an ad if the active video is genuinely unlisted or absent from a loaded playlist.
      const list = this.player.getPlaylist?.();
      const confirmedOutsidePlaylist =
        Array.isArray(list) && list.length > 0 && Boolean(activeId) && !list.includes(activeId!);
      if (confirmedOutsidePlaylist) {
        reason = 'Ad creative ID mismatch detected';
      } else if (data?.title === '' && dur > 0 && dur <= 35 && state === 1) {
        reason = 'Unlisted commercial interstitial detected';
      }
    } else if (activeId && activeId !== this.videoId) {
      reason = 'Ad creative ID mismatch detected';
    } else if (activeUrl && activeUrl.includes('v=') && !activeUrl.includes(this.videoId)) {
      reason = 'Commercial stream redirection detected';
    } else if (
      this.knownMainDuration > 60 &&
      dur > 0 &&
      dur <= 35 &&
      Math.abs(dur - this.knownMainDuration) > 30
    ) {
      reason = `Mid-roll commercial spot (${Math.round(dur)}s) detected`;
    } else if (
      this.expectedTitle &&
      data?.title === '' &&
      dur > 0 &&
      dur <= 35 &&
      state === 1
    ) {
      reason = 'Unlisted commercial interstitial detected';
    }

    if (reason && !this.commercialDetected) {
      this.handleCommercialStart(reason);
    } else if (!reason && this.commercialDetected && this.commercialAction === 'duck-until-done') {
      this.handleCommercialEnded();
    }
  }

  private handleCommercialStart(reason: string): void {
    this.commercialDetected = true;
    this.commercialReason = reason;
    this.notify();

    if (this.commercialAction === 'fade-to-next') {
      this.onNoticeCb?.(
        `${reason} — fading out commercial into next track`,
        'warning'
      );
      this.onCommercialFadeToNextCb?.(reason);
    } else if (this.commercialAction === 'duck-until-done') {
      this.onNoticeCb?.(
        `${reason} — smoothly fading audio down until music resumes`,
        'info'
      );
      const curVol = this.player && this.playerReady ? this.player.getVolume() : 0;
      this.rampVolume(curVol, 0, 1200);
    }
  }

  private handleCommercialEnded(): void {
    this.commercialDetected = false;
    this.commercialReason = null;
    this.onNoticeCb?.('Commercial ended — fading music back in', 'info');
    const targetVol = this.muted ? 0 : Math.round(this.masterVolume * 100);
    this.rampVolume(0, targetVol, 1600);
    this.notify();
  }

  private cancelFade(): void {
    if (this.fadeFrame) {
      cancelAnimationFrame(this.fadeFrame);
      this.fadeFrame = 0;
    }
    this.fading = false;
  }

  private rampVolume(from: number, to: number, durationMs: number, onDone?: () => void): void {
    this.cancelFade();
    if (!this.player || !this.playerReady) {
      onDone?.();
      return;
    }

    this.fading = true;
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / Math.max(100, durationMs));
      // Equal-power sinusoidal ramp
      const eased = from > to ? Math.cos(t * Math.PI * 0.5) : Math.sin(t * Math.PI * 0.5);
      const vol = from > to ? to + (from - to) * eased : from + (to - from) * eased;
      try {
        this.player?.setVolume(Math.max(0, Math.min(100, Math.round(vol))));
      } catch {
        // Ignore if player disposed
      }

      if (t < 1) {
        this.fadeFrame = requestAnimationFrame(step);
      } else {
        this.fadeFrame = 0;
        this.fading = false;
        this.notify();
        onDone?.();
      }
    };
    this.fadeFrame = requestAnimationFrame(step);
  }

  getSnapshot(): YouTubeDeckSnapshot {
    return {
      active: this.active,
      playing: this.playing,
      loading: this.loading,
      videoId: this.videoId,
      playlistId: this.playlistId,
      playlistIndex: this.playlistIndex,
      playlistLength: this.playlistLength,
      currentVideoTitle: this.currentVideoTitle,
      currentVideoAuthor: this.currentVideoAuthor,
      currentTime: this.currentTime,
      duration: this.duration,
      commercialDetected: this.commercialDetected,
      commercialReason: this.commercialReason,
      fading: this.fading,
      commercialAction: this.commercialAction,
      videoMuted: this.videoMuted || this.muted,
      backgroundVisualOnly: this.backgroundVisualOnly,
    };
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private notify(): void {
    for (const fn of this.listeners) fn();
  }
}
