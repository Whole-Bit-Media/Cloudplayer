export type VisualizerQuality = 'low' | 'med' | 'high';

export type VisualizerPaletteId = 'harmonic' | 'solar' | 'biolum' | 'ultraviolet' | 'obsidian';

export interface VisualizerCreativeParams {
  palette: VisualizerPaletteId;
  /** 0.3..2.2 — amplifies mathematical folding, curvature, gyroid ripple & IFS turbulence */
  chaosIntensity: number;
  /** 0.25..2.5 — controls forward tunnel traversal & advection speed */
  flowSpeed: number;
  /** 0.5..2.0 — scales audio-to-geometry responsiveness */
  reactivity: number;
  /** Live EQ band tilt (-1..+1) coupled directly from the 10-band EQ */
  eqLow: number;
  eqMid: number;
  eqHigh: number;
  /** Instantaneous user/game shockwave impulse (0..1, decays smoothly) */
  shockwave: number;
}

export const DEFAULT_CREATIVE_PARAMS: VisualizerCreativeParams = {
  palette: 'harmonic',
  chaosIntensity: 1.0,
  flowSpeed: 1.0,
  reactivity: 1.15,
  eqLow: 0,
  eqMid: 0,
  eqHigh: 0,
  shockwave: 0,
};

export interface AudioFrame {
  /** Reused FFT magnitude buffer (0..255), zero per-frame allocation */
  freq: Uint8Array<ArrayBuffer>;
  /** Reused time-domain waveform buffer (0..255), zero per-frame allocation */
  wave: Uint8Array<ArrayBuffer>;
  /** Root-mean-square amplitude (0..1) */
  rms: number;
  /** Peak sample amplitude (0..1) */
  peak: number;
  /** Smoothed sub-bass band (20-80 Hz), 0..1 */
  sub: number;
  /** Smoothed bass band (80-250 Hz), 0..1 */
  bass: number;
  /** Smoothed mid band (250-2000 Hz), 0..1 */
  mid: number;
  /** Smoothed high band (2000-16000 Hz), 0..1 */
  high: number;
  /** Instantaneous beat impulse (0..1, decays smoothly) */
  beat: number;
  /** True when active audio signal is present */
  hasSignal: boolean;
  /** Seconds since previous frame */
  delta: number;
  /** Total elapsed seconds */
  elapsed: number;
  /** Real-time creative & EQ-coupled modulation parameters */
  creative: VisualizerCreativeParams;
}

export interface VisualizerContext {
  container: HTMLElement;
  width: number;
  height: number;
  dpr: number;
  quality: VisualizerQuality;
}

export interface VisualizerPlugin {
  readonly id: string;
  readonly name: string;
  readonly kind: '2d' | '3d';
  readonly subtitle: string;
  mount(ctx: VisualizerContext): void;
  resize(width: number, height: number, dpr: number): void;
  update(frame: AudioFrame): void;
  dispose(): void;
}

/**
 * Reuses fixed typed arrays and computes smoothed frequency bands + adaptive beat impulse.
 */
export class AudioFrameProcessor {
  readonly freq = new Uint8Array(new ArrayBuffer(1024));
  readonly wave = new Uint8Array(new ArrayBuffer(1024));

  private sub = 0;
  private bass = 0;
  private mid = 0;
  private high = 0;
  private beat = 0;
  private avgEnergy = 0.08;
  private elapsed = 0;

  private readonly creative: VisualizerCreativeParams = { ...DEFAULT_CREATIVE_PARAMS };

  private readonly frame: AudioFrame = {
    freq: this.freq,
    wave: this.wave,
    rms: 0,
    peak: 0,
    sub: 0,
    bass: 0,
    mid: 0,
    high: 0,
    beat: 0,
    hasSignal: false,
    delta: 0.016,
    elapsed: 0,
    creative: this.creative,
  };

  triggerShockwave(strength = 1): void {
    this.creative.shockwave = Math.min(1.5, Math.max(this.creative.shockwave, strength));
  }

  process(
    sample: { rms: number; peak: number; hasSignal: boolean },
    deltaSec: number,
    creativeOverrides?: Partial<VisualizerCreativeParams>
  ): AudioFrame {
    const dt = Math.min(0.1, Math.max(0.001, deltaSec));
    this.elapsed += dt;

    if (creativeOverrides) {
      if (creativeOverrides.palette !== undefined) this.creative.palette = creativeOverrides.palette;
      if (creativeOverrides.chaosIntensity !== undefined) this.creative.chaosIntensity = creativeOverrides.chaosIntensity;
      if (creativeOverrides.flowSpeed !== undefined) this.creative.flowSpeed = creativeOverrides.flowSpeed;
      if (creativeOverrides.reactivity !== undefined) this.creative.reactivity = creativeOverrides.reactivity;
      if (creativeOverrides.eqLow !== undefined) this.creative.eqLow = creativeOverrides.eqLow;
      if (creativeOverrides.eqMid !== undefined) this.creative.eqMid = creativeOverrides.eqMid;
      if (creativeOverrides.eqHigh !== undefined) this.creative.eqHigh = creativeOverrides.eqHigh;
    }

    // Decay user/game shockwave pulse smoothly
    this.creative.shockwave = Math.max(0, this.creative.shockwave - dt * 1.9);

    // Average FFT slices (at 44.1kHz / 2048 FFT, each bin is ~21.5 Hz)
    const react = this.creative.reactivity;
    const eqL = Math.max(0.4, 1 + this.creative.eqLow * 0.45);
    const eqM = Math.max(0.4, 1 + this.creative.eqMid * 0.45);
    const eqH = Math.max(0.4, 1 + this.creative.eqHigh * 0.45);

    const rawSub = Math.min(1.4, this.bandAverage(1, 4) * react * eqL);
    const rawBass = Math.min(1.4, this.bandAverage(4, 12) * react * eqL);
    const rawMid = Math.min(1.4, this.bandAverage(12, 92) * react * eqM);
    const rawHigh = Math.min(1.4, this.bandAverage(92, 420) * react * eqH);

    // Subtle idle ambient breathing when paused so 3D scenes never look dead
    const idlePulse = sample.hasSignal ? 0 : 0.06 + 0.03 * Math.sin(this.elapsed * 1.4);

    const smooth = 1 - Math.exp(-12 * dt);
    this.sub += (Math.max(rawSub, idlePulse) - this.sub) * smooth;
    this.bass += (Math.max(rawBass, idlePulse * 0.9) - this.bass) * smooth;
    this.mid += (Math.max(rawMid, idlePulse * 0.7) - this.mid) * smooth;
    this.high += (Math.max(rawHigh, idlePulse * 0.5) - this.high) * smooth;

    // Adaptive beat onset detector on sub+bass energy + manual shockwave trigger
    const lowEnergy = rawSub * 0.65 + rawBass * 0.35;
    this.avgEnergy = this.avgEnergy * 0.94 + lowEnergy * 0.06;
    if (sample.hasSignal && lowEnergy > Math.max(0.22, this.avgEnergy * 1.38)) {
      this.beat = Math.min(1, this.beat + 0.75);
    } else {
      this.beat = Math.max(0, this.beat - dt * 3.2);
    }

    this.frame.rms = sample.rms;
    this.frame.peak = sample.peak;
    this.frame.sub = this.sub;
    this.frame.bass = this.bass;
    this.frame.mid = this.mid;
    this.frame.high = this.high;
    this.frame.beat = Math.min(1.4, Math.max(this.beat, this.creative.shockwave));
    this.frame.hasSignal = sample.hasSignal;
    this.frame.delta = dt;
    this.frame.elapsed = this.elapsed;

    return this.frame;
  }

  private bandAverage(startBin: number, endBin: number): number {
    const hi = Math.min(endBin, this.freq.length);
    let sum = 0;
    const count = Math.max(1, hi - startBin);
    for (let i = startBin; i < hi; i++) {
      sum += this.freq[i];
    }
    return sum / (count * 255);
  }
}
