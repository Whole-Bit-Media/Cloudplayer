import {
  AudioEngineEventMap,
  AudioEngineListener,
  AudioStateSnapshot,
  DEFAULT_EQ_GAINS,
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
  private preampGain: GainNode | null = null;
  private limiter: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private eqFilters: BiquadFilterNode[] = [];
  private toneLowShelf: BiquadFilterNode | null = null;
  private toneMidPeak: BiquadFilterNode | null = null;
  private toneHighShelf: BiquadFilterNode | null = null;
  private decks: [Deck, Deck];
  private activeIdx: 0 | 1 = 0;

  private playGeneration = 0;
  private fadeTimer: number | null = null;
  private isCrossfading = false;
  private crossfadeTriggeredForCurrent = false;
  private skipCrossfadeForCurrent = false;
  private seekGraceUntil = 0;

  private volume = 0.68;
  private muted = false;
  private crossfadeEnabled = true;
  private crossfadeSeconds = 0.5;
  private suppressCrossfade = false;
  private eqGains: number[] = [...DEFAULT_EQ_GAINS];
  private playbackSpeed = 1.0;
  private toneShift = 0; // -12 .. +12
  private preserveTone = true;
  private autoBeatMatch = false;
  private targetBpm = 120;
  private detectedBpm: number | null = null;
  private bpmCache = new Map<string, number>();
  private bpmEnergyHistory: number[] = [];
  private bpmOnsetTimes: number[] = [];
  private lastBpmSampleMs = 0;
  private bpmFreqBuf = new Uint8Array(64);
  private loading = false;
  private deckVideoMuted = false;

  // Dedicated standalone video element so a playing video can keep playing muted
  // visually while a music track takes over the dual-deck Web Audio engine.
  private bgVideoEl: HTMLVideoElement;
  private bgVideoUrl: string | null = null;
  private bgVideoRevokeOnCleanup = false;
  private bgVideoMuted = true;
  private musicDucked = false;

  private listeners: {
    [K in keyof AudioEngineEventMap]: Set<AudioEngineListener<K>>;
  } = {
    state: new Set(),
    timeupdate: new Set(),
    ended: new Set(),
    bgVideoEnded: new Set(),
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
    el.addEventListener('ended', () => {
      this.emit('bgVideoEnded', undefined);
      this.emitState();
    });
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

  private unlockedGesture = false;

  // Minimal 1-sample silent PCM WAV used only once inside a user click/tap
  // to mark idle <video> decks as user-activated for hands-free voice playback.
  private static readonly SILENT_WAV_DATA_URI =
    'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

  /**
   * Call inside any trusted user gesture (e.g. clicking the Voice Mic button)
   * so Chrome/Safari/Edge unlock AudioContext and HTMLMediaElement playback
   * before async SpeechRecognition callbacks trigger "play".
   */
  unlockFromUserGesture(): void {
    try {
      this.ensureAudioGraph();
      if (this.ctx) {
        if (this.ctx.state === 'suspended') {
          void this.ctx.resume().catch(() => {});
        }
        // Play a 1-sample silent Web Audio buffer to unlock iOS/Safari AudioContext immediately
        const buf = this.ctx.createBuffer(1, 1, 22050);
        const src = this.ctx.createBufferSource();
        src.buffer = buf;
        src.connect(this.ctx.destination);
        src.start(0);
      }
      if (!this.unlockedGesture) {
        this.unlockedGesture = true;
        for (const deck of this.decks) {
          if (deck.url) continue;
          const el = deck.el;
          const prevMuted = el.muted;
          el.muted = true;
          el.src = WebAudioEngine.SILENT_WAV_DATA_URI;
          const p = el.play();
          if (p && typeof p.then === 'function') {
            void p
              .then(() => {
                if (!deck.url) {
                  el.pause();
                  el.removeAttribute('src');
                  el.load();
                }
                el.muted = prevMuted;
              })
              .catch(() => {
                if (!deck.url) {
                  el.removeAttribute('src');
                }
                el.muted = prevMuted;
              });
          } else {
            el.muted = prevMuted;
          }
        }
      }
    } catch {
      // Never break UI gesture handlers if Web Audio is unavailable
    }
  }

  private ensureAudioGraph(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      return;
    }

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    this.ctx = ctx;

    // Preamp headroom stage: prevents hot modern masters and positive EQ boosts from clipping
    this.preampGain = ctx.createGain();
    this.preampGain.gain.value = this.computePreampLinearGain();

    // 10-band graphic EQ chain
    this.eqFilters = EQ_FREQUENCIES.map((freq, idx) => {
      const filter = ctx.createBiquadFilter();
      filter.type =
        idx === 0 ? 'lowshelf' : idx === EQ_FREQUENCIES.length - 1 ? 'highshelf' : 'peaking';
      filter.frequency.value = freq;
      filter.Q.value = idx === 0 || idx === EQ_FREQUENCIES.length - 1 ? 0.85 : 1.25;
      filter.gain.value = this.eqGains[idx] ?? 0;
      return filter;
    });

    for (let i = 0; i < this.eqFilters.length - 1; i++) {
      this.eqFilters[i].connect(this.eqFilters[i + 1]);
    }

    this.toneLowShelf = ctx.createBiquadFilter();
    this.toneLowShelf.type = 'lowshelf';
    this.toneLowShelf.frequency.value = 240;

    this.toneMidPeak = ctx.createBiquadFilter();
    this.toneMidPeak.type = 'peaking';
    this.toneMidPeak.frequency.value = 1100;
    this.toneMidPeak.Q.value = 0.8;

    this.toneHighShelf = ctx.createBiquadFilter();
    this.toneHighShelf.type = 'highshelf';
    this.toneHighShelf.frequency.value = 3000;

    // Transparent mastering safety limiter: catches transient peaks & crossfade sums cleanly
    this.limiter = ctx.createDynamicsCompressor();
    this.limiter.threshold.value = -2.5;
    this.limiter.knee.value = 8;
    this.limiter.ratio.value = 10;
    this.limiter.attack.value = 0.003;
    this.limiter.release.value = 0.16;

    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = this.computeMasterLinearGain();

    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 2048;
    this.analyser.smoothingTimeConstant = 0.78;

    this.preampGain.connect(this.eqFilters[0]);
    this.eqFilters[this.eqFilters.length - 1].connect(this.toneLowShelf);
    this.toneLowShelf.connect(this.toneMidPeak);
    this.toneMidPeak.connect(this.toneHighShelf);
    this.toneHighShelf.connect(this.limiter);
    this.limiter.connect(this.masterGain);
    this.masterGain.connect(this.analyser);
    this.analyser.connect(ctx.destination);

    this.applyToneFilters();

    // Connect both decks into preamp -> EQ input
    for (const deck of this.decks) {
      deck.source = ctx.createMediaElementSource(deck.el);
      deck.gain = ctx.createGain();
      deck.gain.gain.value = deck === this.decks[this.activeIdx] ? 1 : 0;
      deck.source.connect(deck.gain);
      deck.gain.connect(this.preampGain);
      this.applyDeckPlaybackSettings(deck);
    }
  }

  private attachDeckListeners(deckIdx: 0 | 1): void {
    const deck = this.decks[deckIdx];

    deck.el.addEventListener('timeupdate', () => {
      if (this.activeIdx !== deckIdx || !deck.url) return;
      const currentTime = deck.el.currentTime || 0;
      const duration = Number.isFinite(deck.el.duration) ? deck.el.duration : 0;

      this.emit('timeupdate', { currentTime, duration });

      // Lightweight real-time BPM estimation while playing audio so Auto Beat Match adapts automatically
      if (!deck.el.paused && !deck.isLiveStream) {
        this.sampleRealtimeBpm(deck);
      }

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
        this.crossfadeSeconds >= 0.1 &&
        !this.crossfadeTriggeredForCurrent &&
        currentTime > 0.5 &&
        duration > this.crossfadeSeconds * 2 + 0.5 &&
        duration - currentTime <= this.crossfadeSeconds &&
        !deck.el.paused
      ) {
        this.crossfadeTriggeredForCurrent = true;
        this.emit('crossfadeTrigger', undefined);
      }
    });

    deck.el.addEventListener('ended', () => {
      if (this.activeIdx !== deckIdx || !deck.url) return;
      const alreadyAdvancedByCrossfade = this.isCrossfading || this.crossfadeTriggeredForCurrent;
      this.crossfadeTriggeredForCurrent = false;
      this.skipCrossfadeForCurrent = false;
      if (!alreadyAdvancedByCrossfade) {
        this.emit('ended', undefined);
      }
      this.emitState();
    });

    deck.el.addEventListener('play', () => {
      if (this.activeIdx === deckIdx && deck.url) this.emitState();
    });

    deck.el.addEventListener('pause', () => {
      if (this.activeIdx === deckIdx && deck.url) this.emitState();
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

  async playBackgroundVideo(
    url: string,
    options: { revokeOnCleanup?: boolean; muted?: boolean } = {}
  ): Promise<void> {
    this.cleanupBackgroundVideoInternal();
    this.bgVideoUrl = url;
    this.bgVideoRevokeOnCleanup = Boolean(options.revokeOnCleanup);
    this.bgVideoMuted = options.muted ?? true;

    const bg = this.bgVideoEl;
    bg.muted = this.bgVideoMuted;
    bg.volume = this.muted ? 0 : this.volume;
    bg.playbackRate = 1;
    if (/^https?:\/\//i.test(url)) {
      bg.crossOrigin = 'anonymous';
    } else {
      bg.removeAttribute('crossorigin');
    }
    bg.src = url;
    bg.load();
    try {
      await bg.play();
    } catch {
      // Ignore autoplay restriction if any
    }
    this.emitState();
  }

  async restartBackgroundVideo(): Promise<void> {
    if (!this.bgVideoUrl) return;
    const bg = this.bgVideoEl;
    try {
      bg.currentTime = 0;
    } catch {
      // Ignore unseekable stream
    }
    try {
      await bg.play();
    } catch {
      // Ignore autoplay restriction if any
    }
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
      fadeDurationSec?: number;
      fadeInFromSilence?: boolean;
      revokeOnCleanup?: boolean;
      isLiveStream?: boolean;
      expectVideo?: boolean;
    } = {}
  ): Promise<void> {
    this.ensureAudioGraph();
    if (this.ctx && this.ctx.state === 'suspended') {
      try {
        await this.ctx.resume();
      } catch {
        // Continue so deck.el.play() can still report or play cleanly
      }
    }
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

    const effectiveFadeSec =
      typeof options.fadeDurationSec === 'number' && Number.isFinite(options.fadeDurationSec)
        ? Math.max(0, Math.min(15, options.fadeDurationSec))
        : this.crossfadeSeconds;

    const shouldFade =
      !promotedVideoToBg &&
      Boolean(options.crossfade ?? this.crossfadeEnabled) &&
      effectiveFadeSec >= 0.05 &&
      !prevDeck.el.paused &&
      Boolean(prevDeck.url);

    const shouldFadeInOnly =
      !shouldFade &&
      !promotedVideoToBg &&
      Boolean(options.fadeInFromSilence) &&
      effectiveFadeSec >= 0.05;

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
    // Reset BPM onset history for the incoming track; restore cached BPM if already analyzed
    this.bpmEnergyHistory = [];
    this.bpmOnsetTimes = [];
    this.detectedBpm = this.bpmCache.get(url) ?? null;
    this.applyDeckPlaybackSettings(nextDeck);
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
      const fadeDur = Math.max(0.05, effectiveFadeSec);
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
    } else if (shouldFadeInOnly && nextDeck.gain) {
      const fadeDur = Math.max(0.05, effectiveFadeSec);
      const steps = 32;
      const fadeInCurve = new Float32Array(steps);
      for (let i = 0; i < steps; i++) {
        fadeInCurve[i] = Math.sin((i / (steps - 1)) * Math.PI * 0.5);
      }
      nextDeck.gain.gain.cancelScheduledValues(now);
      nextDeck.gain.gain.setValueAtTime(0.0001, now);
      const otherDeck = this.decks[nextIdx === 0 ? 1 : 0];
      if (otherDeck.gain) {
        otherDeck.gain.gain.cancelScheduledValues(now);
        otherDeck.gain.gain.setValueAtTime(0, now);
      }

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
      this.fadeTimer = window.setTimeout(() => {
        if (myGen !== this.playGeneration) return;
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
    if (this.ctx && this.ctx.state === 'suspended') {
      try {
        await this.ctx.resume();
      } catch {
        // Ignore resume failure and let deck.el.play() report if blocked
      }
    }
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
    const otherDeck = this.decks[this.activeIdx === 0 ? 1 : 0];
    if (!deck.url || deck.el.paused || !deck.gain || !this.ctx || fadeSeconds <= 0.1) {
      this.stop();
      return;
    }

    const myGen = ++this.playGeneration;
    this.clearFadeTimer();
    const now = this.ctx.currentTime;
    const steps = 32;

    const applySmoothFade = (d: Deck) => {
      if (!d.url || !d.gain || !this.ctx) return;
      const startGain = Math.max(0.01, Math.min(1, Number.isFinite(d.gain.gain.value) ? d.gain.gain.value : 1));
      const curve = new Float32Array(steps);
      for (let i = 0; i < steps; i++) {
        curve[i] = startGain * Math.cos((i / (steps - 1)) * Math.PI * 0.5);
      }
      d.gain.gain.cancelScheduledValues(now);
      d.gain.gain.setValueAtTime(startGain, now);
      d.gain.gain.setValueCurveAtTime(curve, now, fadeSeconds);
    };

    applySmoothFade(deck);
    if (otherDeck.url && !otherDeck.el.paused) {
      applySmoothFade(otherDeck);
    }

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
    }, fadeSeconds * 1000 + 80);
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

  private computePreampLinearGain(): number {
    // Baseline -2.5 dB studio headroom plus automatic compensation for positive EQ / tone boosts
    const maxEqBoost = this.eqGains.reduce((acc, g) => Math.max(acc, g), 0);
    const toneBoostDb = Math.abs(this.toneShift) > 0 ? Math.abs(this.toneShift / 12) * 3.0 : 0;
    const trimDb = -2.5 - Math.max(0, maxEqBoost) * 0.55 - toneBoostDb;
    return Math.pow(10, Math.max(-14, trimDb) / 20);
  }

  private applyPreampGain(rampSec = 0.03): void {
    if (this.preampGain && this.ctx) {
      this.preampGain.gain.setTargetAtTime(
        this.computePreampLinearGain(),
        this.ctx.currentTime,
        rampSec
      );
    }
  }

  private computeMasterLinearGain(): number {
    if (this.muted || this.volume <= 0.001) return 0;
    // Perceptual volume curve (matches human hearing; prevents 60-80% slider from sounding overblown)
    const perceptual = Math.pow(Math.max(0, Math.min(1, this.volume)), 1.85);
    return perceptual * (this.musicDucked ? 0.22 : 1);
  }

  private applyMasterGain(rampSec = 0.02): void {
    const target = this.computeMasterLinearGain();
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, rampSec);
    }
    this.bgVideoEl.volume = this.muted ? 0 : Math.pow(Math.max(0, Math.min(1, this.volume)), 1.6);
  }

  setVolume(value: number): void {
    this.volume = Math.max(0, Math.min(1, value));
    this.applyMasterGain(0.02);
    this.emitState();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.applyMasterGain(0.02);
    this.emitState();
  }

  setMusicDucked(ducked: boolean): void {
    if (this.musicDucked === ducked) return;
    this.musicDucked = ducked;
    this.applyMasterGain(0.22);
    this.emitState();
  }

  setCrossfadeEnabled(enabled: boolean): void {
    this.crossfadeEnabled = enabled;
    if (!enabled && this.isCrossfading) {
      this.clearFadeTimer();
      const activeDeck = this.decks[this.activeIdx];
      const otherDeck = this.decks[this.activeIdx === 0 ? 1 : 0];
      if (this.ctx && activeDeck.gain) {
        const now = this.ctx.currentTime;
        activeDeck.gain.gain.cancelScheduledValues(now);
        activeDeck.gain.gain.setValueAtTime(1, now);
      }
      if (otherDeck.url) {
        this.cleanupDeck(otherDeck);
      }
      this.isCrossfading = false;
    }
    this.emitState();
  }

  setCrossfadeSeconds(seconds: number): void {
    const clamped = Number.isFinite(seconds) ? Math.max(0, Math.min(15, seconds)) : 0.5;
    this.crossfadeSeconds = Math.round(clamped * 100) / 100;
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
    this.applyPreampGain(0.03);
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
    this.applyPreampGain(0.03);
    this.emitState();
  }

  private computeEffectivePlaybackRate(isVideoDeck: boolean): number {
    if (isVideoDeck) {
      return Math.max(0.5, Math.min(2.0, this.playbackSpeed));
    }
    let rate = this.playbackSpeed;
    if (this.autoBeatMatch && this.detectedBpm && this.detectedBpm > 30) {
      // Match song tempo to target BPM, allowing half/double-time harmonic alignment
      let ratio = this.targetBpm / this.detectedBpm;
      while (ratio < 0.72) ratio *= 2;
      while (ratio > 1.42) ratio *= 0.5;
      rate = Math.max(0.55, Math.min(1.85, ratio * this.playbackSpeed));
    }
    if (!this.preserveTone && this.toneShift !== 0) {
      // When Key Lock is disabled, tape-style pitch shift scales playback rate smoothly
      rate *= Math.pow(2, this.toneShift / 12);
    }
    return Math.max(0.5, Math.min(2.0, Number(rate.toFixed(3))));
  }

  private applyToneFilters(): void {
    if (!this.ctx || !this.toneLowShelf || !this.toneMidPeak || !this.toneHighShelf) return;
    const now = this.ctx.currentTime;
    // Map toneShift (-12..+12) to warm-dark <-> crisp-bright tonal tilt without breaking key lock
    const norm = Math.max(-1, Math.min(1, this.toneShift / 12));
    this.toneLowShelf.gain.setTargetAtTime(-norm * 6.5, now, 0.03);
    this.toneMidPeak.gain.setTargetAtTime(norm * 2.4, now, 0.03);
    this.toneHighShelf.gain.setTargetAtTime(norm * 7.5, now, 0.03);
  }

  private applyDeckPlaybackSettings(deck: Deck): void {
    const el = deck.el as HTMLVideoElement & {
      preservesPitch?: boolean;
      mozPreservesPitch?: boolean;
      webkitPreservesPitch?: boolean;
    };
    // Always preserve original musical tone/key when Key Lock is enabled OR when Auto Beat Match is active
    const keepTone = this.preserveTone || this.autoBeatMatch;
    if ('preservesPitch' in el) el.preservesPitch = keepTone;
    if ('mozPreservesPitch' in el) el.mozPreservesPitch = keepTone;
    if ('webkitPreservesPitch' in el) el.webkitPreservesPitch = keepTone;
    const nextRate = this.computeEffectivePlaybackRate(this.isDeckVideo(deck));
    if (Math.abs((el.playbackRate || 1) - nextRate) > 0.002) {
      try {
        el.playbackRate = nextRate;
      } catch {
        // Ignore transient rate clamping errors on unready media
      }
    }
  }

  private applyAllDecksPlaybackSettings(): void {
    for (const deck of this.decks) {
      if (deck.url) this.applyDeckPlaybackSettings(deck);
    }
  }

  private sampleRealtimeBpm(deck: Deck): void {
    if (!this.analyser || !deck.url || this.isDeckVideo(deck)) return;
    const nowMs = performance.now();
    if (nowMs - this.lastBpmSampleMs < 65) return;
    this.lastBpmSampleMs = nowMs;

    this.analyser.getByteFrequencyData(this.bpmFreqBuf);
    // Measure sub-bass / kick energy (lowest ~12 bins)
    let bassSum = 0;
    for (let i = 0; i < 12; i++) bassSum += this.bpmFreqBuf[i];
    const bassEnergy = bassSum / 12;

    this.bpmEnergyHistory.push(bassEnergy);
    if (this.bpmEnergyHistory.length > 24) this.bpmEnergyHistory.shift();
    if (this.bpmEnergyHistory.length < 8) return;

    let avg = 0;
    for (let i = 0; i < this.bpmEnergyHistory.length; i++) avg += this.bpmEnergyHistory[i];
    avg /= this.bpmEnergyHistory.length;

    const lastOnset = this.bpmOnsetTimes[this.bpmOnsetTimes.length - 1] ?? 0;
    // Detect kick/beat onset above adaptive threshold with 240ms refractory window
    if (bassEnergy > Math.max(42, avg * 1.24) && nowMs - lastOnset > 240) {
      this.bpmOnsetTimes.push(nowMs);
      if (this.bpmOnsetTimes.length > 20) this.bpmOnsetTimes.shift();

      if (this.bpmOnsetTimes.length >= 6) {
        const currentRate = deck.el.playbackRate || 1;
        const intervals: number[] = [];
        for (let i = 1; i < this.bpmOnsetTimes.length; i++) {
          const dt = (this.bpmOnsetTimes[i] - this.bpmOnsetTimes[i - 1]) * currentRate;
          if (dt >= 250 && dt <= 1200) intervals.push(dt);
        }
        if (intervals.length >= 4) {
          intervals.sort((a, b) => a - b);
          const medianMs = intervals[Math.floor(intervals.length / 2)];
          let estBpm = 60000 / medianMs;
          while (estBpm < 72) estBpm *= 2;
          while (estBpm > 175) estBpm /= 2;
          const rounded = Math.round(estBpm);
          if (this.detectedBpm === null || Math.abs(this.detectedBpm - rounded) >= 2) {
            this.detectedBpm = rounded;
            if (this.bpmCache.size >= 64) {
              const firstKey = this.bpmCache.keys().next().value;
              if (firstKey) this.bpmCache.delete(firstKey);
            }
            this.bpmCache.set(deck.url, rounded);
            if (this.autoBeatMatch) {
              this.applyDeckPlaybackSettings(deck);
            }
            this.emitState();
          }
        }
      }
    }
  }

  setPlaybackSpeed(speed: number): void {
    const clamped = Math.max(0.5, Math.min(2.0, Number(speed.toFixed(2))));
    this.playbackSpeed = clamped;
    this.applyAllDecksPlaybackSettings();
    this.emitState();
  }

  setToneShift(semitones: number): void {
    const clamped = Math.max(-12, Math.min(12, Math.round(semitones * 2) / 2));
    this.toneShift = clamped;
    this.applyPreampGain(0.03);
    this.applyToneFilters();
    this.applyAllDecksPlaybackSettings();
    this.emitState();
  }

  setPreserveTone(preserve: boolean): void {
    this.preserveTone = preserve;
    this.applyAllDecksPlaybackSettings();
    this.emitState();
  }

  setAutoBeatMatch(enabled: boolean): void {
    this.autoBeatMatch = enabled;
    if (enabled) {
      // Automatically keep original tone when beat-matching songs of different BPMs
      this.preserveTone = true;
      if (this.detectedBpm && this.detectedBpm >= 60 && this.detectedBpm <= 200) {
        this.targetBpm = this.detectedBpm;
      }
    }
    this.applyAllDecksPlaybackSettings();
    this.emitState();
  }

  setTargetBpm(bpm: number): void {
    const clamped = Math.max(60, Math.min(200, Math.round(bpm)));
    this.targetBpm = clamped;
    this.applyAllDecksPlaybackSettings();
    this.emitState();
  }

  resetMixdown(): void {
    this.eqGains = [...DEFAULT_EQ_GAINS];
    for (let i = 0; i < this.eqFilters.length; i++) {
      if (this.ctx) {
        this.eqFilters[i].gain.setTargetAtTime(this.eqGains[i] ?? 0, this.ctx.currentTime, 0.02);
      }
    }
    this.playbackSpeed = 1.0;
    this.toneShift = 0;
    this.preserveTone = true;
    this.autoBeatMatch = false;
    this.targetBpm = 120;
    this.crossfadeEnabled = true;
    this.crossfadeSeconds = 0.5;
    this.volume = 0.68;
    this.muted = false;
    this.applyPreampGain(0.03);
    this.applyMasterGain(0.02);
    this.applyToneFilters();
    this.applyAllDecksPlaybackSettings();
    this.emitState();
  }

  getSnapshot(): AudioStateSnapshot {
    const deck = this.decks[this.activeIdx];
    const hasVideoFrames = deck.el.videoWidth > 0 && deck.el.videoHeight > 0;
    const bgVideoActive = Boolean(this.bgVideoUrl);
    const isVid = Boolean(deck.url) && (hasVideoFrames || deck.expectVideo);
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
      playbackSpeed: this.playbackSpeed,
      effectivePlaybackRate: this.computeEffectivePlaybackRate(isVid),
      toneShift: this.toneShift,
      preserveTone: this.preserveTone,
      autoBeatMatch: this.autoBeatMatch,
      targetBpm: this.targetBpm,
      detectedBpm: this.detectedBpm,
      hasVideo: isVid,
      videoMuted: bgVideoActive ? this.bgVideoMuted : this.deckVideoMuted,
      bgVideoActive,
      bgVideoPlaying: bgVideoActive && !this.bgVideoEl.paused && !this.bgVideoEl.ended,
      bgVideoMuted: this.bgVideoMuted,
      musicDucked: this.musicDucked,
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
