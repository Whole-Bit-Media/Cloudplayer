/**
 * Pure Web Audio API Engine for CloudPlay Chem World 3D & Beat Slicer
 *
 * - Zero external CDN dependencies (runs 100% natively in browser & Tauri WebView2).
 * - BPM-matched transient beat slicer with spectral ZCR/low-band chemical classifier.
 * - Procedural stem kit generator so users can slice & deploy beats immediately.
 * - Synchronized 16th-note proximity mixer combining pilot + up to 3 bonded chemicals
 *   or deployed audio slices in real time.
 */

import {
  CHEMICAL_PROFILES,
  ChemicalProfile,
  InstrumentFamily,
  getChemicalProfile,
} from './neuroChemProfiles';

export interface SlicedBeatNode {
  id: string;
  name: string;
  bufferId: string;
  sliceStart: number; // seconds
  sliceEnd: number; // seconds
  bufferDuration: number;
  /** 2D node-graph canvas coordinates */
  x: number;
  y: number;
  volume: number; // 0..1.5
  muted: boolean;
  chemicalId: string;
  instrumentFamily: InstrumentFamily;
  peakFreqHz: number;
  energy: number;
  deployed3D: boolean;
}

export interface SliceConnection {
  id: string;
  fromId: string;
  toId: string;
}

export interface ActiveProximityLayer {
  id: string;
  profile: ChemicalProfile;
  gain: number; // 0..1
  slice?: {
    buffer: AudioBuffer;
    start: number;
    end: number;
  };
}

/** Convert semitone offset from base frequency to Hz */
function freqAtSemitone(baseHz: number, semis: number): number {
  return baseHz * Math.pow(2, semis / 12);
}

/**
 * Classify a sliced audio segment by spectral zero-crossing rate, attack sharpness,
 * and RMS energy into an InstrumentFamily & matching ChemicalProfile.
 */
function classifySliceChemistry(
  channelData: Float32Array,
  sampleRate: number,
  startSample: number,
  endSample: number,
  index: number
): { family: InstrumentFamily; chemicalId: string; peakFreqHz: number; energy: number } {
  const len = Math.max(1, endSample - startSample);
  let sumSq = 0;
  let zeroCrossings = 0;
  let attackSq = 0;
  const attackLen = Math.min(len, Math.floor(sampleRate * 0.035));

  let prev = channelData[startSample] || 0;
  for (let i = startSample; i < endSample; i++) {
    const v = channelData[i] || 0;
    sumSq += v * v;
    if (i - startSample < attackLen) {
      attackSq += v * v;
    }
    if ((v >= 0 && prev < 0) || (v < 0 && prev >= 0)) {
      zeroCrossings++;
    }
    prev = v;
  }

  const rms = Math.sqrt(sumSq / len);
  const attackRms = Math.sqrt(attackSq / Math.max(1, attackLen));
  const durationSec = len / sampleRate;
  const estFreqHz = Math.round((zeroCrossings / Math.max(0.01, durationSec)) * 0.5);
  const transientRatio = attackRms / Math.max(0.0001, rms);

  let family: InstrumentFamily;
  if (estFreqHz < 165 && durationSec > 0.16) {
    family = 'sub-bass';
  } else if (transientRatio > 1.38 || (estFreqHz > 1400 && durationSec < 0.25)) {
    family = 'drum-pulse';
  } else if (estFreqHz > 1800) {
    family = 'fx-texture';
  } else if (durationSec > 0.42 && transientRatio < 1.2) {
    family = 'harmonic-pad';
  } else {
    family = 'melodic-lead';
  }

  const candidates = CHEMICAL_PROFILES.filter((p) => p.instrument.family === family);
  const picked = candidates[index % Math.max(1, candidates.length)] || CHEMICAL_PROFILES[0];

  return {
    family,
    chemicalId: picked.id,
    peakFreqHz: Math.max(40, Math.min(8000, estFreqHz)),
    energy: Math.min(1, rms * 3.2),
  };
}

/**
 * BPM-matched transient beat slicer ported from the user's Beat Slicer prototype.
 * Detects energy-threshold onsets, snaps or bounds slices cleanly, and maps each
 * slice to a chemical instrumentation profile.
 */
export function sliceAudioBufferBpmMatched(
  buffer: AudioBuffer,
  bpm: number,
  bufferId: string,
  baseName: string,
  canvasWidth = 640,
  canvasHeight = 280
): SlicedBeatNode[] {
  const sampleRate = buffer.sampleRate;
  const data = buffer.getChannelData(0);
  const totalSamples = data.length;
  const beatDurSec = 60 / Math.max(60, Math.min(200, bpm));
  const minSliceSec = Math.max(0.09, beatDurSec * 0.24);
  const maxSliceSec = beatDurSec * 2.0;

  // Frame-level RMS energy envelope (~10ms frames)
  const frameSize = Math.max(256, Math.floor(sampleRate * 0.01));
  const frameCount = Math.floor(totalSamples / frameSize);
  const energies = new Float32Array(frameCount);
  let avgEnergy = 0;
  for (let f = 0; f < frameCount; f++) {
    let sum = 0;
    const offset = f * frameSize;
    for (let i = 0; i < frameSize; i++) {
      const s = data[offset + i] || 0;
      sum += s * s;
    }
    const rms = Math.sqrt(sum / frameSize);
    energies[f] = rms;
    avgEnergy += rms;
  }
  avgEnergy /= Math.max(1, frameCount);

  const threshold = Math.max(0.025, avgEnergy * 1.15);
  const onsetTimes: number[] = [0];
  let lastOnset = 0;

  for (let f = 2; f < frameCount - 1; f++) {
    const t = (f * frameSize) / sampleRate;
    if (
      energies[f] > threshold &&
      energies[f] > energies[f - 1] * 1.32 &&
      t - lastOnset >= minSliceSec
    ) {
      onsetTimes.push(t);
      lastOnset = t;
    }
  }

  // Fallback to even BPM grid if audio is very smooth/ambient
  if (onsetTimes.length < 4) {
    onsetTimes.length = 0;
    const stepSec = Math.max(0.25, beatDurSec * 0.5);
    const maxSlices = 8;
    for (let i = 0; i < maxSlices; i++) {
      const t = i * stepSec;
      if (t < buffer.duration - 0.06) onsetTimes.push(t);
    }
  }

  // Limit to 12 crisp slices per uploaded clip so the node graph stays clean
  const cappedOnsets = onsetTimes.slice(0, 12);
  const nodes: SlicedBeatNode[] = [];
  const cols = Math.min(6, Math.max(3, Math.ceil(cappedOnsets.length / 2)));

  for (let i = 0; i < cappedOnsets.length; i++) {
    const startSec = cappedOnsets[i];
    const nextStart =
      i + 1 < cappedOnsets.length ? cappedOnsets[i + 1] : buffer.duration;
    const endSec = Math.min(buffer.duration, Math.min(nextStart, startSec + maxSliceSec));
    if (endSec - startSec < 0.05) continue;

    const startSample = Math.floor(startSec * sampleRate);
    const endSample = Math.min(totalSamples, Math.floor(endSec * sampleRate));
    const chem = classifySliceChemistry(data, sampleRate, startSample, endSample, i);

    const col = i % cols;
    const row = Math.floor(i / cols);
    const padX = 68;
    const padY = 66;
    const usableW = Math.max(200, canvasWidth - padX * 2);
    const usableH = Math.max(110, canvasHeight - padY * 2);

    const x = padX + (cols > 1 ? (col / (cols - 1)) * usableW : usableW * 0.5);
    const y = padY + (row === 0 ? usableH * 0.25 : usableH * 0.78);

    nodes.push({
      id: `${bufferId}-s${i}-${Math.random().toString(36).slice(2, 6)}`,
      name: `${baseName} #${i + 1}`,
      bufferId,
      sliceStart: Number(startSec.toFixed(3)),
      sliceEnd: Number(endSec.toFixed(3)),
      bufferDuration: buffer.duration,
      x: Math.round(x),
      y: Math.round(y),
      volume: 0.95,
      muted: false,
      chemicalId: chem.chemicalId,
      instrumentFamily: chem.family,
      peakFreqHz: chem.peakFreqHz,
      energy: chem.energy,
      deployed3D: false,
    });
  }

  return nodes;
}

/**
 * Synthesize a 2-bar procedural stem buffer directly in memory so users can
 * test slicing, track-group chaining, and 3D chemical deployment in one click.
 */
export function generateProceduralKitBuffer(
  ctx: AudioContext,
  bpm: number,
  family: InstrumentFamily
): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const beatSec = 60 / Math.max(60, Math.min(200, bpm));
  const totalSec = beatSec * 4; // 1 full 4-beat bar (8 eighth-note slices)
  const length = Math.floor(sampleRate * totalSec);
  const buffer = ctx.createBuffer(1, length, sampleRate);
  const ch = buffer.getChannelData(0);

  const stepSec = beatSec * 0.5; // 8th-note steps (8 hits)
  const hitCount = 8;

  for (let hit = 0; hit < hitCount; hit++) {
    const startIdx = Math.floor(hit * stepSec * sampleRate);
    const hitSamples = Math.min(length - startIdx, Math.floor(stepSec * 0.92 * sampleRate));

    for (let i = 0; i < hitSamples; i++) {
      const t = i / sampleRate;
      const env = Math.exp(-t * (family === 'drum-pulse' ? 14 : family === 'harmonic-pad' ? 2.8 : 6.2));
      let val = 0;

      if (family === 'drum-pulse') {
        if (hit % 4 === 0) {
          // Punchy kick with pitch drop
          const f = 48 + 140 * Math.exp(-t * 32);
          val = Math.sin(2 * Math.PI * f * t) * Math.exp(-t * 11) * 0.92;
        } else if (hit % 4 === 2) {
          // Crisp snare transient + body
          const noise = (Math.random() * 2 - 1) * Math.exp(-t * 18);
          const body = Math.sin(2 * Math.PI * 195 * t) * Math.exp(-t * 22);
          val = (noise * 0.55 + body * 0.45) * 0.82;
        } else {
          // Syncopated hi-hat / rim tick
          const noise = (Math.random() * 2 - 1) * Math.exp(-t * 36);
          const metallic = Math.sin(2 * Math.PI * 3400 * t) * Math.exp(-t * 40);
          val = (noise * 0.45 + metallic * 0.25) * 0.65;
        }
      } else if (family === 'sub-bass') {
        const notes = [55, 55, 65.4, 55, 73.4, 65.4, 49, 55];
        const f = notes[hit % notes.length];
        val = (Math.sin(2 * Math.PI * f * t) * 0.8 + Math.sin(4 * Math.PI * f * t) * 0.2) * env * 0.85;
      } else if (family === 'harmonic-pad') {
        const roots = [220, 220, 261.6, 261.6, 196, 196, 246.9, 220];
        const f = roots[hit % roots.length];
        const attack = Math.min(1, t / 0.03);
        val =
          (Math.sin(2 * Math.PI * f * t) * 0.45 +
            Math.sin(2 * Math.PI * f * 1.25 * t) * 0.3 +
            Math.sin(2 * Math.PI * f * 1.5 * t) * 0.25) *
          attack *
          env *
          0.72;
      } else if (family === 'melodic-lead') {
        const notes = [329.6, 392, 440, 523.3, 493.9, 440, 392, 329.6];
        const f = notes[hit % notes.length];
        const saw = 2 * ((f * t) % 1) - 1;
        val = (saw * 0.45 + Math.sin(2 * Math.PI * f * t) * 0.55) * env * 0.68;
      } else {
        // fx-texture diffusive shimmer
        const f = 523.25 * Math.pow(2, ((hit * 3) % 12) / 12);
        const mod = Math.sin(2 * Math.PI * 12 * t) * 0.35 + 0.65;
        val = (Math.sin(2 * Math.PI * f * t) * 0.5 + (Math.random() * 2 - 1) * 0.14) * mod * env * 0.58;
      }

      ch[startIdx + i] = Math.max(-0.98, Math.min(0.98, ch[startIdx + i] + val));
    }
  }

  return buffer;
}

/**
 * Real-time Web Audio Proximity Mixer & Step Scheduler
 */
export class ChemProximityAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private timerId: number | null = null;
  private stepIndex = 0;
  private bpm = 124;
  private running = false;
  private layers: ActiveProximityLayer[] = [];
  private onStepCb: ((step: number) => void) | null = null;

  public ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -14;
      this.compressor.ratio.value = 4;
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.42;
      this.compressor.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  public setBpm(nextBpm: number): void {
    this.bpm = Math.max(70, Math.min(180, Math.round(nextBpm)));
    if (this.running) {
      this.restartScheduler();
    }
  }

  public getBpm(): number {
    return this.bpm;
  }

  public isRunning(): boolean {
    return this.running;
  }

  public setOnStep(cb: ((step: number) => void) | null): void {
    this.onStepCb = cb;
  }

  public setProximityLayers(nextLayers: ActiveProximityLayer[]): void {
    this.layers = nextLayers.slice(0, 4);
  }

  public start(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (this.running) return;
    this.running = true;
    this.stepIndex = 0;
    this.restartScheduler();
  }

  public stop(): void {
    this.running = false;
    if (this.timerId !== null) {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
  }

  private restartScheduler(): void {
    if (this.timerId !== null) {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
    const sixteenthMs = (60 / this.bpm / 4) * 1000;
    this.tickStep();
    this.timerId = window.setInterval(() => {
      this.tickStep();
    }, Math.max(45, sixteenthMs));
  }

  private tickStep(): void {
    if (!this.running || !this.ctx || !this.compressor) return;
    const step = this.stepIndex % 16;
    const now = this.ctx.currentTime;

    for (const layer of this.layers) {
      if (layer.gain <= 0.02) continue;
      const spec = layer.profile.instrument;
      const vel = spec.stepPattern[step % spec.stepPattern.length] || 0;
      if (vel <= 0.02) continue;

      if (layer.slice) {
        // Trigger sliced audio on accented steps (downbeats / pattern peaks)
        if (vel >= 0.65 || step % 4 === 0) {
          this.triggerSliceAt(
            layer.slice.buffer,
            layer.slice.start,
            layer.slice.end,
            layer.gain * vel * 0.72,
            now
          );
        }
      } else {
        this.triggerChemVoice(layer.profile, step, vel * layer.gain, now);
      }
    }

    if (this.onStepCb) {
      this.onStepCb(step);
    }
    this.stepIndex = (this.stepIndex + 1) % 16;
  }

  private triggerChemVoice(
    profile: ChemicalProfile,
    step: number,
    velocity: number,
    startTime: number
  ): void {
    if (!this.ctx || !this.compressor) return;
    const spec = profile.instrument;
    const scale = spec.scaleOffsets.length > 0 ? spec.scaleOffsets : [0];
    const semi = scale[step % scale.length];
    const freq = freqAtSemitone(spec.baseFreqHz, semi);
    const decay = Math.max(0.05, Math.min(1.1, spec.decaySec));

    const gainNode = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();
    filter.type = spec.family === 'fx-texture' ? 'bandpass' : 'lowpass';
    filter.frequency.setValueAtTime(Math.max(120, Math.min(7200, spec.filterHz)), startTime);
    filter.Q.value = spec.family === 'melodic-lead' ? 2.4 : 1.1;

    const osc = this.ctx.createOscillator();
    osc.type = spec.waveform;

    if (spec.family === 'drum-pulse') {
      // Pitch-drop percussion transient
      osc.frequency.setValueAtTime(freq * 1.9, startTime);
      osc.frequency.exponentialRampToValueAtTime(Math.max(36, freq * 0.55), startTime + Math.min(0.09, decay));
    } else {
      osc.frequency.setValueAtTime(freq, startTime);
    }

    const peakGain = Math.min(0.45, Math.max(0.03, velocity * 0.34));
    const attack = spec.family === 'harmonic-pad' ? 0.035 : 0.006;

    gainNode.gain.setValueAtTime(0.0001, startTime);
    gainNode.gain.linearRampToValueAtTime(peakGain, startTime + attack);
    gainNode.gain.exponentialRampToValueAtTime(0.0001, startTime + decay);

    osc.connect(filter);
    filter.connect(gainNode);
    gainNode.connect(this.compressor);

    osc.start(startTime);
    osc.stop(startTime + decay + 0.04);

    // Subtle fifth harmonic for pads so chords feel warm and lush
    if (spec.family === 'harmonic-pad') {
      const osc2 = this.ctx.createOscillator();
      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(freqAtSemitone(freq, 7), startTime);
      const padGain = this.ctx.createGain();
      padGain.gain.setValueAtTime(0.0001, startTime);
      padGain.gain.linearRampToValueAtTime(peakGain * 0.42, startTime + attack + 0.01);
      padGain.gain.exponentialRampToValueAtTime(0.0001, startTime + decay);
      osc2.connect(filter);
      osc2.start(startTime);
      osc2.stop(startTime + decay + 0.04);
    }
  }

  public triggerSliceAt(
    buffer: AudioBuffer,
    startSec: number,
    endSec: number,
    volume = 0.85,
    when?: number
  ): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.compressor) return;
    const t0 = when ?? ctx.currentTime;
    const clampedStart = Math.max(0, Math.min(buffer.duration - 0.02, startSec));
    const dur = Math.max(0.04, Math.min(buffer.duration - clampedStart, endSec - clampedStart));

    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const gain = ctx.createGain();
    const peak = Math.max(0.02, Math.min(1.2, volume));
    gain.gain.setValueAtTime(0.001, t0);
    gain.gain.linearRampToValueAtTime(peak, t0 + 0.006);
    gain.gain.setValueAtTime(peak, Math.max(t0 + 0.01, t0 + dur - 0.018));
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);

    src.connect(gain);
    gain.connect(this.compressor);
    src.start(t0, clampedStart, dur);
  }

  public auditionProfile(profile: ChemicalProfile): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const stepSec = 60 / Math.max(80, Math.min(170, profile.instrument.bpmCenter)) / 4;
    for (let s = 0; s < 8; s++) {
      const vel = profile.instrument.stepPattern[s % profile.instrument.stepPattern.length] || 0;
      if (vel > 0.05) {
        this.triggerChemVoice(profile, s, vel * 0.85, now + s * stepSec);
      }
    }
  }

  public playReactionStinger(kind: 'bond' | 'morph' | 'repel'): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.compressor) return;
    const now = ctx.currentTime;

    if (kind === 'bond') {
      // Crisp crystalline two-note harmonic chime
      [523.25, 783.99].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + idx * 0.055);
        g.gain.setValueAtTime(0.0001, now + idx * 0.055);
        g.gain.linearRampToValueAtTime(0.14, now + idx * 0.055 + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.055 + 0.28);
        osc.connect(g);
        g.connect(this.compressor!);
        osc.start(now + idx * 0.055);
        osc.stop(now + idx * 0.055 + 0.3);
      });
    } else if (kind === 'morph') {
      // Rising biosynthetic triad arpeggio
      [392, 493.88, 587.33, 783.99].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now + idx * 0.05);
        g.gain.setValueAtTime(0.0001, now + idx * 0.05);
        g.gain.linearRampToValueAtTime(0.16, now + idx * 0.05 + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.05 + 0.34);
        osc.connect(g);
        g.connect(this.compressor!);
        osc.start(now + idx * 0.05);
        osc.stop(now + idx * 0.05 + 0.36);
      });
    } else {
      // Soft damped antagonist repulsion thud
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(140, now);
      osc.frequency.exponentialRampToValueAtTime(52, now + 0.14);
      g.gain.setValueAtTime(0.16, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
      osc.connect(g);
      g.connect(this.compressor);
      osc.start(now);
      osc.stop(now + 0.18);
    }
  }

  public dispose(): void {
    this.stop();
    if (this.ctx) {
      void this.ctx.close().catch(() => undefined);
      this.ctx = null;
      this.masterGain = null;
      this.compressor = null;
    }
  }
}

export function getResolvedProfile(
  id: string,
  overrides: Record<string, Partial<ChemicalProfile['instrument']>>
): ChemicalProfile {
  const base = getChemicalProfile(id) || CHEMICAL_PROFILES[0];
  const patch = overrides[id];
  if (!patch) return base;
  return {
    ...base,
    instrument: {
      ...base.instrument,
      ...patch,
    },
  };
}
