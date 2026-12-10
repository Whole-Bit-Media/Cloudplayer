import {
  AudioEngineEventMap,
  AudioEngineListener,
  AudioStateSnapshot,
  EQ_FREQUENCIES,
  IAudioEngine,
} from './types';

interface Deck {
  id: 'A' | 'B';
  el: HTMLVideoElement;
  source: MediaElementAudioSourceNode | null;
  gain: GainNode | null;
  url: string | null;
  revokeOnCleanup: boolean;
  isLiveStream: boolean;
  expectVideo: boolean;
}

/**
 * CloudPlay Dual-Deck Web Audio Engine (v0.4)
 * Implements all locked-in v0.3 fixes:
 * - Generation counter guards AudioEngine.play() against reentrant race conditions
 * - Safe fade timer cleanup prevents a finishing fade from stopping a newly loading track
 * - URL leak protection revokes object URLs on failed load or deck cleanup
 * - Pausing during a crossfade pauses BOTH decks cleanly
 * - External media pauses (headset buttons) keep state events synchronized
 * - Mid-song cloud resume waits until stream seek completes before fading in
 */
export class WebAudioEngine implements IAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private eqFilters: BiquadFilterNode[] = [];
  private decks: [Deck, Deck];
  private activeIdx: 0 | 1 = 0;

  private playGeneration = 0;
  private fadeTimer: number | null = null;
  private isCrossfading = false;
  private crossfadeTriggeredForCurrent = false;
  private skipCrossfadeForCurrent = false;
  private seekGraceUntil = 0;

  private volume = 0.8;
  private muted = false;
  private crossfadeEnabled = true;
  private crossfadeSeconds = 6;
  private suppressCrossfade = false;
  private eqGains: number[] = EQ_FREQUENCIES.map(() => 0);
  private loading = false;
  private deckVideoMuted = false;

  // Dedicated standalone video element so a playing video can keep playing muted
  // visually while a music track takes over the dual-deck Web Audio engine.
  private bgVideoEl: HTMLVideoElement;
  private bgVideoUrl: string | null = null;
  private bgVideoRevokeOnCleanup = false;
  private bgVideoMuted = true;

  private listeners: {
    [K in keyof AudioEngineEventMap]: Set<AudioEngineListener<K>>;
  } = {
    state: new Set(),
    timeupdate: new Set(),
    ended: new Set(),
    crossfadeTrigger: new Set(),
    error: new Set(),
  };

  constructor() {
    this.decks = [this.createDeck('A'), this.createDeck('B')];
    this.bgVideoEl = this.createBackgroundVideoElement();
    this.attachDeckListeners(0);
    this.attachDeckListeners(1);
  }

  private createBackgroundVideoElement(): HTMLVideoElement {
    const el = document.createElement('video');
    el.preload = 'auto';
    el.playsInline = true;
    el.muted = true;
    el.setAttribute('playsinline', '');
    el.addEventListener('play', () => this.emitState());
    el.addEventListener('pause', () => this.emitState());
    el.addEventListener('ended', () => this.emitState());
    el.addEventListener('loadedmetadata', () => this.emitState());
    el.addEventListener('volumechange', () => this.emitState());
    return el;
  }

  private createDeck(id: 'A' | 'B'): Deck {
    const el = document.createElement('video');
    el.preload = 'auto';
    el.playsInline = true;
    el.setAttribute('playsinline', '');
    return {
      id,
      el,
      source: null,
      gain: null,
      url: null,
      revokeOnCleanup: false,
      isLiveStream: false,
      expectVideo: false,
    };
  }

  getActiveVideoElement(): HTMLVideoElement {
    return this.decks[this.activeIdx].el;
  }

  getBackgroundVideoElement(): HTMLVideoElement {
    return this.bgVideoEl;
  }

  hasLoadedMedia(): boolean {
    return Boolean(this.decks[this.activeIdx].url);
  }

  private ensureAudioGraph(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    this.ctx = ctx;

    // 10-band graphic EQ chain
    this.eqFilters = EQ_FREQUENCIES.map((freq, idx) => {
      const filter = ctx.createBiquadFilter();
      filter.type =
        idx === 0 ? 'lowshelf' : idx === EQ_FREQUENCIES.length - 1 ? 'highshelf' : 'peaking';
      filter.frequency.value = freq;
      filter.Q.value = 1.4;
      filter.gain.value = this.eqGains[idx] ?? 0;
      return filter;
    });

    for (let i = 0; i < this.eqFilters.length - 1; i++) {
      this.eqFilters[i].connect(this.eqFilters[i + 1]);
    }

    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : this.volume;

    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 2048;
    this.analyser.smoothingTimeConstant = 0.78;

    this.eqFilters[this.eqFilters.length - 1].connect(this.masterGain);
    this.masterGain.connect(this.analyser);
    this.analyser.connect(ctx.destination);

    // Connect both decks into EQ input
    for (const deck of this.decks) {
      deck.source = ctx.createMediaElementSource(deck.el);
      deck.gain = ctx.createGain();
      deck.gain.gain.value = deck === this.decks[this.activeIdx] ? 1 : 0;
      deck.source.connect(deck.gain);
      deck.gain.connect(this.eqFilters[0]);
    }
  }

  private attachDeckListeners(deckIdx: 0 | 1): void {
    const deck = this.decks[deckIdx];

    deck.el.addEventListener('timeupdate', () => {
      if (this.activeIdx !== deckIdx) return;
      const currentTime = deck.el.currentTime || 0;
      const duration = Number.isFinite(deck.el.duration) ? deck.el.duration : 0;

      this.emit('timeupdate', { currentTime, duration });

      // Trigger crossfade near end of audio track if track is at least 2x fade length.
      // Never cut off video playback, Loop One items, or tracks right after a manual playhead seek.
      const isVideoDeck = deck.expectVideo || deck.el.videoWidth > 0;
      const withinSeekGrace = performance.now() < this.seekGraceUntil;
      if (
        !deck.isLiveStream &&
        !isVideoDeck &&
        !this.suppressCrossfade &&
        !this.skipCrossfadeForCurrent &&
        !withinSeekGrace &&
        this.crossfadeEnabled &&
        !this.crossfadeTriggeredForCurrent &&
        currentTime > 0.5 &&
        duration > this.crossfadeSeconds * 2 &&
        duration - currentTime <= this.crossfadeSeconds &&
        !deck.el.paused
      ) {
        this.crossfadeTriggeredForCurrent = true;
        this.emit('crossfadeTrigger', undefined);
      }
    });

    deck.el.addEventListener('ended', () => {
      if (this.activeIdx !== deckIdx) return;
      const alreadyAdvancedByCrossfade = this.isCrossfading || this.crossfadeTriggeredForCurrent;
      this.crossfadeTriggeredForCurrent = false;
      this.skipCrossfadeForCurrent = false;
      if (!alreadyAdvancedByCrossfade) {
        this.emit('ended', undefined);
      }
      this.emitState();
    });

    deck.el.addEventListener('play', () => {
      if (this.activeIdx === deckIdx) this.emitState();
    });

    deck.el.addEventListener('pause', () => {
      if (this.activeIdx === deckIdx) this.emitState();
    });

    deck.el.addEventListener('loadedmetadata', () => {
      if (this.activeIdx === deckIdx) this.emitState();
    });

    deck.el.addEventListener('loadeddata', () => {
      if (this.activeIdx === deckIdx) this.emitState();
    });

    deck.el.addEventListener('resize', () => {
      if (this.activeIdx === deckIdx) this.emitState();
    });
  }

  private clearFadeTimer(): void {
    if (this.fadeTimer !== null) {
      window.clearTimeout(this.fadeTimer);
      this.fadeTimer = null;
    }
    this.isCrossfading = false;
  }

  private cleanupDeck(deck: Deck): void {
    deck.el.pause();
    deck.el.removeAttribute('src');
    deck.el.load();
    if (deck.url && deck.revokeOnCleanup && deck.url.startsWith('blob:')) {
      URL.revokeObjectURL(deck.url);
    }
    deck.url = null;
    deck.revokeOnCleanup = false;
    deck.isLiveStream = false;
    deck.expectVideo = false;
  }

  private isDeckVideo(deck: Deck): boolean {
    return Boolean(deck.url) && (deck.expectVideo || (deck.el.videoWidth > 0 && deck.el.videoHeight > 0));
  }

  private promoteDeckToMutedBackground(deck: Deck): void {
    if (!deck.url) return;
    const url = deck.url;
    const revoke = deck.revokeOnCleanup;
    const resumeTime = Number.isFinite(deck.el.currentTime) ? deck.el.currentTime : 0;
    const wasPlaying = !deck.el.paused && !deck.el.ended;
    const rate = deck.el.playbackRate || 1;

    // Transfer URL ownership so cleanupDeck(prevDeck) does not revoke a live blob URL
    deck.revokeOnCleanup = false;
    this.cleanupBackgroundVideoInternal();

    this.bgVideoUrl = url;
    this.bgVideoRevokeOnCleanup = revoke;
    this.bgVideoMuted = true;

    const bg = this.bgVideoEl;
    bg.muted = true;
    bg.volume = this.muted ? 0 : this.volume;
    bg.playbackRate = rate;
    if (/^https?:\/\//i.test(url)) {
      bg.crossOrigin = 'anonymous';
    } else {
      bg.removeAttribute('crossorigin');
    }
    bg.src = url;

    const startFromOffset = () => {
      try {
        if (resumeTime > 0.05 && Number.isFinite(bg.duration) && resumeTime < bg.duration - 0.1) {
          bg.currentTime = resumeTime;
        }
      } catch {
        // Ignore seek errors on unseekable streams
      }
      bg.muted = this.bgVideoMuted;
      if (wasPlaying) {
        void bg.play().catch(() => {
          // Ignore autoplay restriction if any
        });
      }
      this.emitState();
    };

    if (bg.readyState >= 1) {
      startFromOffset();
    } else {
      bg.addEventListener('loadedmetadata', startFromOffset, { once: true });
      bg.load();
    }
  }

  private cleanupBackgroundVideoInternal(): void {
    this.bgVideoEl.pause();
    this.bgVideoEl.removeAttribute('src');
    this.bgVideoEl.load();
    if (this.bgVideoUrl && this.bgVideoRevokeOnCleanup && this.bgVideoUrl.startsWith('blob:')) {
      URL.revokeObjectURL(this.bgVideoUrl);
    }
    this.bgVideoUrl = null;
    this.bgVideoRevokeOnCleanup = false;
    this.bgVideoMuted = true;
  }

  stopBackgroundVideo(): void {
    if (!this.bgVideoUrl) return;
    this.cleanupBackgroundVideoInternal();
    this.emitState();
  }

  async toggleBackgroundVideoPlayPause(): Promise<void> {
    if (!this.bgVideoUrl) return;
    if (this.bgVideoEl.paused) {
      if (this.bgVideoEl.ended) {
        try {
          this.bgVideoEl.currentTime = 0;
        } catch {
          // Ignore
        }
      }
      await this.bgVideoEl.play();
    } else {
      this.bgVideoEl.pause();
    }
    this.emitState();
  }

  setVideoMuted(muted: boolean): void {
    if (this.bgVideoUrl) {
      this.bgVideoMuted = muted;
      this.bgVideoEl.muted = muted;
      this.bgVideoEl.volume = this.muted ? 0 : this.volume;
      this.emitState();
      return;
    }

    const deck = this.decks[this.activeIdx];
    if (!this.isDeckVideo(deck)) return;
    this.deckVideoMuted = muted;
    deck.el.muted = muted;
    if (deck.gain && this.ctx) {
      deck.gain.gain.setTargetAtTime(muted ? 0 : 1, this.ctx.currentTime, 0.02);
    }
    this.emitState();
  }

  toggleVideoMute(): void {
    if (this.bgVideoUrl) {
      this.setVideoMuted(!this.bgVideoMuted);
      return;
    }
    const deck = this.decks[this.activeIdx];
    if (this.isDeckVideo(deck)) {
      this.setVideoMuted(!this.deckVideoMuted);
    }
  }

  async play(
    url: string,
    options: {
      startAt?: number;
      crossfade?: boolean;
      revokeOnCleanup?: boolean;
      isLiveStream?: boolean;
      expectVideo?: boolean;
    } = {}
  ): Promise<void> {
    this.ensureAudioGraph();
    const myGen = ++this.playGeneration;
    this.loading = true;

    const prevIdx = this.activeIdx;
    const prevDeck = this.decks[prevIdx];
    const prevWasVideo = this.isDeckVideo(prevDeck);
    let promotedVideoToBg = false;

    if (options.expectVideo) {
      // Starting a new video replaces any muted background video
      if (this.bgVideoUrl) {
        this.cleanupBackgroundVideoInternal();
      }
    } else if (prevWasVideo && prevDeck.url) {
      // A music track was selected while a video is active: keep the video playing visually with mute triggered!
      this.promoteDeckToMutedBackground(prevDeck);
      promotedVideoToBg = true;
    }

    this.deckVideoMuted = false;
    this.emitState();

    const shouldFade =
      !promotedVideoToBg &&
      Boolean(options.crossfade ?? this.crossfadeEnabled) &&
      !prevDeck.el.paused &&
      Boolean(prevDeck.url);

    const nextIdx: 0 | 1 = shouldFade ? (prevIdx === 0 ? 1 : 0) : prevIdx;
    const nextDeck = this.decks[nextIdx];

    // Cancel any stale fade timer immediately so it cannot kill our new deck
    this.clearFadeTimer();

    if (!shouldFade) {
      // Stop the inactive deck too if it was fading
      const otherDeck = this.decks[nextIdx === 0 ? 1 : 0];
      if (otherDeck.url) this.cleanupDeck(otherDeck);
      if (nextDeck.url) this.cleanupDeck(nextDeck);
    } else if (nextDeck.url) {
      this.cleanupDeck(nextDeck);
    }

    nextDeck.url = url;
    nextDeck.revokeOnCleanup = Boolean(options.revokeOnCleanup);
    nextDeck.isLiveStream = Boolean(options.isLiveStream);
    nextDeck.expectVideo = Boolean(options.expectVideo);
    nextDeck.el.muted = false;
    if (/^https?:\/\//i.test(url)) {
      nextDeck.el.crossOrigin = 'anonymous';
    } else {
      nextDeck.el.removeAttribute('crossorigin');
    }
    nextDeck.el.src = url;

    // Wait for media to become playable (or fail)
    try {
      await new Promise<void>((resolve, reject) => {
        const onCanPlay = () => {
          cleanup();
          resolve();
        };
        const onError = () => {
          cleanup();
          const msg = nextDeck.expectVideo
            ? 'Video codec unsupported by browser/WebView2 (supported natively: MP4 H.264/AAC, WebM, MOV, M4V, OGV; legacy AVI/WMV/DivX/AC-3 MKV need MP4/WebM)'
            : 'Media stream failed to decode or was blocked by CORS';
          reject(new Error(msg));
        };
        const timer = window.setTimeout(() => {
          cleanup();
          if (nextDeck.el.readyState >= 2) {
            resolve();
          } else {
            reject(new Error('Media stream load timeout'));
          }
        }, 12000);

        const cleanup = () => {
          window.clearTimeout(timer);
          nextDeck.el.removeEventListener('canplay', onCanPlay);
          nextDeck.el.removeEventListener('error', onError);
        };

        nextDeck.el.addEventListener('canplay', onCanPlay, { once: true });
        nextDeck.el.addEventListener('error', onError, { once: true });
        nextDeck.el.load();
      });
    } catch (err) {
      // If a newer play() superseded us, silently clean up our own URL and exit
      if (myGen !== this.playGeneration) {
        if (options.revokeOnCleanup && url.startsWith('blob:')) {
          URL.revokeObjectURL(url);
        }
        return;
      }
      this.cleanupDeck(nextDeck);
      this.loading = false;
      this.emitState();
      this.emit('error', {
        message: err instanceof Error ? err.message : 'Unable to load audio',
        recoverable: true,
      });
      throw err;
    }

    // Reentrancy guard: abort if another track was requested while we were loading
    if (myGen !== this.playGeneration) {
      this.cleanupDeck(nextDeck);
      return;
    }

    // Mid-song seek before starting playback or fade
    if (options.startAt && options.startAt > 0 && !nextDeck.isLiveStream) {
      try {
        nextDeck.el.currentTime = options.startAt;
        await new Promise<void>((resolve) => {
          const done = () => resolve();
          nextDeck.el.addEventListener('seeked', done, { once: true });
          window.setTimeout(done, 700);
        });
      } catch {
        // Ignore seek errors on unseekable streams
      }
    }

    if (myGen !== this.playGeneration) {
      this.cleanupDeck(nextDeck);
      return;
    }

    const ctx = this.ctx!;
    const now = ctx.currentTime;

    if (shouldFade && prevDeck.gain && nextDeck.gain) {
      const fadeDur = Math.max(0.5, this.crossfadeSeconds);
      const steps = 32;
      const fadeInCurve = new Float32Array(steps);
      const fadeOutCurve = new Float32Array(steps);
      for (let i = 0; i < steps; i++) {
        const x = i / (steps - 1);
        // Equal-power sinusoidal crossfade
        fadeInCurve[i] = Math.sin(x * Math.PI * 0.5);
        fadeOutCurve[i] = Math.cos(x * Math.PI * 0.5);
      }

      nextDeck.gain.gain.cancelScheduledValues(now);
      prevDeck.gain.gain.cancelScheduledValues(now);
      nextDeck.gain.gain.setValueAtTime(0.0001, now);

      this.activeIdx = nextIdx;
      this.crossfadeTriggeredForCurrent = false;
      this.skipCrossfadeForCurrent = false;
      this.isCrossfading = true;

      try {
        await nextDeck.el.play();
      } catch (err) {
        this.isCrossfading = false;
        this.loading = false;
        this.emitState();
        throw err;
      }

      if (myGen !== this.playGeneration) {
        this.cleanupDeck(nextDeck);
        return;
      }

      const start = ctx.currentTime;
      nextDeck.gain.gain.setValueCurveAtTime(fadeInCurve, start, fadeDur);
      prevDeck.gain.gain.setValueCurveAtTime(fadeOutCurve, start, fadeDur);

      this.fadeTimer = window.setTimeout(() => {
        if (myGen !== this.playGeneration) return;
        this.cleanupDeck(prevDeck);
        this.isCrossfading = false;
        this.fadeTimer = null;
        this.emitState();
      }, fadeDur * 1000 + 80);
    } else {
      if (nextDeck.gain) {
        nextDeck.gain.gain.cancelScheduledValues(now);
        nextDeck.gain.gain.setValueAtTime(1, now);
      }
      const otherDeck = this.decks[nextIdx === 0 ? 1 : 0];
      if (otherDeck.gain) {
        otherDeck.gain.gain.cancelScheduledValues(now);
        otherDeck.gain.gain.setValueAtTime(0, now);
      }

      this.activeIdx = nextIdx;
      this.crossfadeTriggeredForCurrent = false;
      this.skipCrossfadeForCurrent = false;

      await nextDeck.el.play();
    }

    this.loading = false;
    this.emitState();
  }

  pause(): void {
    // v0.3 fix: pausing during crossfade pauses BOTH decks
    for (const deck of this.decks) {
      if (!deck.el.paused) {
        deck.el.pause();
      }
    }
    this.clearFadeTimer();
    this.emitState();
  }

  async resume(): Promise<void> {
    this.ensureAudioGraph();
    const deck = this.decks[this.activeIdx];
    if (!deck.url) return;
    if (deck.gain && this.ctx) {
      deck.gain.gain.cancelScheduledValues(this.ctx.currentTime);
      const gainTarget = this.isDeckVideo(deck) && this.deckVideoMuted ? 0 : 1;
      deck.gain.gain.setValueAtTime(gainTarget, this.ctx.currentTime);
    }
    await deck.el.play();
    this.emitState();
  }

  /**
   * Restarts the active deck cleanly from 0:00 without unloading or revoking
   * its media stream — ideal for Loop One and single-video repeat.
   */
  async restartCurrent(): Promise<void> {
    this.ensureAudioGraph();
    if (this.ctx && this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }
    const deck = this.decks[this.activeIdx];
    if (!deck.url) {
      throw new Error('No active deck media to restart');
    }
    const otherDeck = this.decks[this.activeIdx === 0 ? 1 : 0];
    this.clearFadeTimer();
    if (otherDeck.url) {
      this.cleanupDeck(otherDeck);
    }
    if (deck.gain && this.ctx) {
      deck.gain.gain.cancelScheduledValues(this.ctx.currentTime);
      const gainTarget = this.isDeckVideo(deck) && this.deckVideoMuted ? 0 : 1;
      deck.gain.gain.setValueAtTime(gainTarget, this.ctx.currentTime);
    }
    if (otherDeck.gain && this.ctx) {
      otherDeck.gain.gain.cancelScheduledValues(this.ctx.currentTime);
      otherDeck.gain.gain.setValueAtTime(0, this.ctx.currentTime);
    }
    this.crossfadeTriggeredForCurrent = false;
    this.skipCrossfadeForCurrent = false;
    this.seekGraceUntil = performance.now() + 1200;

    // Pause before rewinding so ended <video>/<audio> decks in WebView2/Chrome cleanly reset
    try {
      if (!deck.el.paused) {
        deck.el.pause();
      }
    } catch {
      // Ignore pause error
    }

    // If the deck unloaded its buffer after ending, reload the existing URL first
    if (deck.el.readyState < 2) {
      await new Promise<void>((resolve, reject) => {
        const onReady = () => {
          cleanup();
          resolve();
        };
        const onErr = () => {
          cleanup();
          reject(new Error('Deck reload failed during loop restart'));
        };
        const timer = window.setTimeout(() => {
          cleanup();
          if (deck.el.readyState >= 2) resolve();
          else reject(new Error('Deck reload timeout during loop restart'));
        }, 4000);
        const cleanup = () => {
          window.clearTimeout(timer);
          deck.el.removeEventListener('canplay', onReady);
          deck.el.removeEventListener('error', onErr);
        };
        deck.el.addEventListener('canplay', onReady, { once: true });
        deck.el.addEventListener('error', onErr, { once: true });
        deck.el.load();
      });
    }

    try {
      deck.el.currentTime = 0;
      await new Promise<void>((resolve) => {
        const done = () => resolve();
        deck.el.addEventListener('seeked', done, { once: true });
        window.setTimeout(done, 250);
      });
    } catch {
      // Ignore if unseekable
    }
    await deck.el.play();
    this.emitState();
  }

  async togglePlayPause(): Promise<void> {
    const deck = this.decks[this.activeIdx];
    if (!deck.url) return;
    if (deck.el.paused) {
      await this.resume();
    } else {
      this.pause();
    }
  }

  stop(): void {
    this.playGeneration++;
    this.clearFadeTimer();
    for (const deck of this.decks) {
      if (deck.url) this.cleanupDeck(deck);
    }
    this.loading = false;
    this.emitState();
  }

  fadeOutAndStop(fadeSeconds: number): void {
    const deck = this.decks[this.activeIdx];
    if (!deck.url || deck.el.paused || !deck.gain || !this.ctx || fadeSeconds <= 0.1) {
      this.stop();
      return;
    }

    const myGen = ++this.playGeneration;
    this.clearFadeTimer();
    const now = this.ctx.currentTime;
    const steps = 24;
    const curve = new Float32Array(steps);
    for (let i = 0; i < steps; i++) {
      curve[i] = Math.cos((i / (steps - 1)) * Math.PI * 0.5);
    }
    deck.gain.gain.cancelScheduledValues(now);
    deck.gain.gain.setValueCurveAtTime(curve, now, fadeSeconds);
    this.isCrossfading = true;
    this.emitState();

    this.fadeTimer = window.setTimeout(() => {
      if (myGen !== this.playGeneration) return;
      for (const d of this.decks) {
        if (d.url) this.cleanupDeck(d);
      }
      this.isCrossfading = false;
      this.fadeTimer = null;
      this.emitState();
    }, fadeSeconds * 1000 + 60);
  }

  seek(seconds: number): void {
    const deck = this.decks[this.activeIdx];
    if (!deck.url || deck.isLiveStream) return;
    const dur = Number.isFinite(deck.el.duration) ? deck.el.duration : 0;
    if (dur <= 0) return;

    // Cancel any premature crossfade or in-flight crossfade load when user seeks manually
    if (this.isCrossfading || this.loading) {
      this.playGeneration++;
      this.loading = false;
      this.clearFadeTimer();
      const otherDeck = this.decks[this.activeIdx === 0 ? 1 : 0];
      if (otherDeck.url) this.cleanupDeck(otherDeck);
      if (deck.gain && this.ctx) {
        deck.gain.gain.cancelScheduledValues(this.ctx.currentTime);
        deck.gain.gain.setValueAtTime(1, this.ctx.currentTime);
      }
      this.emitState();
    }

    const target = Math.max(0, Math.min(dur, seconds));
    deck.el.currentTime = target;
    this.crossfadeTriggeredForCurrent = false;
    // Prevent premature crossfade immediately after seeking or when seeking into the outro tail
    this.seekGraceUntil = performance.now() + 1800;
    this.skipCrossfadeForCurrent = dur - target <= this.crossfadeSeconds + 1.5;
    this.emit('timeupdate', { currentTime: deck.el.currentTime, duration: dur });
  }

  setVolume(value: number): void {
    this.volume = Math.max(0, Math.min(1, value));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        this.muted ? 0 : this.volume,
        this.ctx.currentTime,
        0.02
      );
    }
    this.bgVideoEl.volume = this.muted ? 0 : this.volume;
    this.emitState();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        this.muted ? 0 : this.volume,
        this.ctx.currentTime,
        0.02
      );
    }
    this.bgVideoEl.volume = this.muted ? 0 : this.volume;
    this.emitState();
  }

  setCrossfadeEnabled(enabled: boolean): void {
    this.crossfadeEnabled = enabled;
    this.emitState();
  }

  setCrossfadeSeconds(seconds: number): void {
    this.crossfadeSeconds = Math.max(1, Math.min(15, Math.round(seconds)));
    this.emitState();
  }

  setSuppressCrossfade(suppress: boolean): void {
    this.suppressCrossfade = suppress;
  }

  setEqBand(index: number, gainDb: number): void {
    if (index < 0 || index >= this.eqGains.length) return;
    const clamped = Math.max(-12, Math.min(12, gainDb));
    this.eqGains[index] = clamped;
    if (this.eqFilters[index] && this.ctx) {
      this.eqFilters[index].gain.setTargetAtTime(clamped, this.ctx.currentTime, 0.02);
    }
    this.emitState();
  }

  setEqGains(gains: number[]): void {
    for (let i = 0; i < this.eqGains.length; i++) {
      const clamped = Math.max(-12, Math.min(12, gains[i] ?? 0));
      this.eqGains[i] = clamped;
      if (this.eqFilters[i] && this.ctx) {
        this.eqFilters[i].gain.setTargetAtTime(clamped, this.ctx.currentTime, 0.02);
      }
    }
    this.emitState();
  }

  getSnapshot(): AudioStateSnapshot {
    const deck = this.decks[this.activeIdx];
    const hasVideoFrames = deck.el.videoWidth > 0 && deck.el.videoHeight > 0;
    const bgVideoActive = Boolean(this.bgVideoUrl);
    return {
      playing: Boolean(deck.url) && !deck.el.paused,
      loading: this.loading,
      currentTime: deck.el.currentTime || 0,
      duration: Number.isFinite(deck.el.duration) ? deck.el.duration : 0,
      volume: this.volume,
      muted: this.muted,
      crossfadeEnabled: this.crossfadeEnabled,
      crossfadeSeconds: this.crossfadeSeconds,
      isCrossfading: this.isCrossfading,
      activeDeck: deck.id,
      eqGains: [...this.eqGains],
      hasVideo: Boolean(deck.url) && (hasVideoFrames || deck.expectVideo),
      videoMuted: bgVideoActive ? this.bgVideoMuted : this.deckVideoMuted,
      bgVideoActive,
      bgVideoPlaying: bgVideoActive && !this.bgVideoEl.paused && !this.bgVideoEl.ended,
      bgVideoMuted: this.bgVideoMuted,
    };
  }

  getAnalysis(
    freqOut: Uint8Array<ArrayBuffer>,
    waveOut: Uint8Array<ArrayBuffer>
  ): { rms: number; peak: number; hasSignal: boolean } {
    if (!this.analyser) {
      freqOut.fill(0);
      waveOut.fill(128);
      return { rms: 0, peak: 0, hasSignal: false };
    }

    this.analyser.getByteFrequencyData(freqOut);
    this.analyser.getByteTimeDomainData(waveOut);

    let sumSq = 0;
    let peak = 0;
    for (let i = 0; i < waveOut.length; i++) {
      const v = (waveOut[i] - 128) / 128;
      const abs = Math.abs(v);
      if (abs > peak) peak = abs;
      sumSq += v * v;
    }
    const rms = Math.sqrt(sumSq / waveOut.length);
    return { rms, peak, hasSignal: rms > 0.0015 };
  }

  on<K extends keyof AudioEngineEventMap>(
    event: K,
    listener: AudioEngineListener<K>
  ): () => void {
    this.listeners[event].add(listener);
    return () => {
      this.listeners[event].delete(listener);
    };
  }

  private emit<K extends keyof AudioEngineEventMap>(
    event: K,
    payload: AudioEngineEventMap[K]
  ): void {
    for (const listener of this.listeners[event]) {
      listener(payload);
    }
  }

  private emitState(): void {
    this.emit('state', this.getSnapshot());
  }

  dispose(): void {
    this.stop();
    this.cleanupBackgroundVideoInternal();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
