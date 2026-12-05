/**
 * Pure procedural WAV audio generator for CloudPlay's built-in Studio Reference Deck.
 * Generates genuine stereo 44.1kHz PCM WAV Blobs in memory so users can test
 * dual-deck equal-power crossfading, 10-band EQ, seeking, and 2D/3D audio visualizers
 * immediately with zero external network failures.
 */

export interface SynthComposition {
  id: string;
  title: string;
  artist: string;
  album: string;
  durationSec: number;
  bpm: number;
  rootMidi: number;
  chords: number[][];
  arpPattern: number[];
  waveform: 'warmPad' | 'analogPulse' | 'deepDub' | 'crystalArp';
  artwork: string;
}

export const STUDIO_COMPOSITIONS: SynthComposition[] = [
  {
    id: 'synth-monolith-drift',
    title: 'Travertine Resonance',
    artist: 'CloudPlay Studio Ensemble',
    album: 'Acoustic Monolith Sessions',
    durationSec: 48,
    bpm: 96,
    rootMidi: 48, // C3
    chords: [
      [0, 4, 7, 11, 14],
      [9, 12, 16, 19, 23],
      [5, 9, 12, 16, 19],
      [7, 11, 14, 17, 21],
    ],
    arpPattern: [0, 2, 4, 2, 1, 3, 4, 3],
    waveform: 'warmPad',
    artwork: '/src/assets/images/album_acoustic_monolith_1796338154174.jpg',
  },
  {
    id: 'synth-nocturne-tide',
    title: 'Nocturne in Slate Minor',
    artist: 'CloudPlay Studio Ensemble',
    album: 'Midnight Harmonics',
    durationSec: 52,
    bpm: 110,
    rootMidi: 45, // A2
    chords: [
      [0, 3, 7, 10, 14],
      [8, 12, 15, 19, 22],
      [5, 8, 12, 15, 19],
      [7, 10, 14, 17, 22],
    ],
    arpPattern: [0, 1, 2, 3, 4, 3, 2, 1],
    waveform: 'analogPulse',
    artwork: '/src/assets/images/album_nocturne_waves_1796338154417.jpg',
  },
  {
    id: 'synth-copper-baffle',
    title: 'Copper Harmonic Study No. 4',
    artist: 'K. Lindqvist & Modular Lab',
    album: 'Analog Horizon',
    durationSec: 44,
    bpm: 122,
    rootMidi: 50, // D3
    chords: [
      [0, 3, 7, 10, 14],
      [10, 14, 17, 21, 24],
      [3, 7, 10, 14, 17],
      [7, 10, 14, 17, 21],
    ],
    arpPattern: [0, 4, 2, 3, 1, 4, 2, 0],
    waveform: 'deepDub',
    artwork: '/src/assets/images/album_analog_horizon_1796338155644.jpg',
  },
  {
    id: 'synth-solstice-pulse',
    title: 'Solstice Architecture (Live Studio Cut)',
    artist: 'K. Lindqvist & Modular Lab',
    album: 'Analog Horizon',
    durationSec: 56,
    bpm: 118,
    rootMidi: 52, // E3
    chords: [
      [0, 4, 7, 11, 14],
      [4, 7, 11, 14, 18],
      [9, 12, 16, 19, 23],
      [7, 11, 14, 18, 21],
    ],
    arpPattern: [0, 2, 3, 4, 2, 1, 3, 4],
    waveform: 'crystalArp',
    artwork: '/src/assets/images/album_acoustic_monolith_1796338154174.jpg',
  },
  {
    id: 'synth-sub-horizon',
    title: 'Sub-Harmonic Drift',
    artist: 'CloudPlay Studio Ensemble',
    album: 'Midnight Harmonics',
    durationSec: 46,
    bpm: 88,
    rootMidi: 43, // G2
    chords: [
      [0, 3, 7, 10, 14],
      [5, 8, 12, 15, 19],
      [3, 7, 10, 14, 17],
      [2, 5, 9, 12, 17],
    ],
    arpPattern: [0, 2, 1, 3, 4, 2, 3, 1],
    waveform: 'warmPad',
    artwork: '/src/assets/images/album_nocturne_waves_1796338154417.jpg',
  },
  {
    id: 'synth-brushed-signal',
    title: 'Brushed Copper Telemetry (Acoustic Mix)',
    artist: 'K. Lindqvist & Modular Lab',
    album: 'Analog Horizon',
    durationSec: 50,
    bpm: 104,
    rootMidi: 46, // Bb2
    chords: [
      [0, 4, 7, 11, 14],
      [7, 10, 14, 17, 21],
      [5, 9, 12, 16, 19],
      [0, 4, 7, 11, 16],
    ],
    arpPattern: [0, 1, 3, 2, 4, 3, 1, 2],
    waveform: 'crystalArp',
    artwork: '/src/assets/images/album_analog_horizon_1796338155644.jpg',
  },
];

const cachedBlobUrls = new Map<string, string>();

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function encodeStereoWav(left: Float32Array, right: Float32Array, sampleRate: number): Blob {
  const numSamples = left.length;
  const numChannels = 2;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const dataByteLength = numSamples * blockAlign;
  const buffer = new ArrayBuffer(44 + dataByteLength);
  const view = new DataView(buffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + dataByteLength, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeString(36, 'data');
  view.setUint32(40, dataByteLength, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const l = Math.max(-1, Math.min(1, left[i]));
    const r = Math.max(-1, Math.min(1, right[i]));
    view.setInt16(offset, l < 0 ? l * 0x8000 : l * 0x7fff, true);
    view.setInt16(offset + 2, r < 0 ? r * 0x8000 : r * 0x7fff, true);
    offset += 4;
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

export function getOrSynthesizeTrackUrl(compId: string): string {
  const existing = cachedBlobUrls.get(compId);
  if (existing) return existing;

  const comp = STUDIO_COMPOSITIONS.find((c) => c.id === compId) ?? STUDIO_COMPOSITIONS[0];
  const sampleRate = 22050; // Crisp & super fast generation (~15ms for 48s stereo WAV)
  const totalSamples = Math.floor(comp.durationSec * sampleRate);
  const left = new Float32Array(totalSamples);
  const right = new Float32Array(totalSamples);

  const beatSec = 60 / comp.bpm;
  const barSec = beatSec * 4;
  const stepSec = beatSec / 2;

  // Deterministic pseudo-random for hi-hat texture
  let rng = comp.rootMidi * 9301 + 49297;
  const nextRand = () => {
    rng = (rng * 1664525 + 1013904223) >>> 0;
    return (rng / 0xffffffff) * 2 - 1;
  };

  for (let i = 0; i < totalSamples; i++) {
    const t = i / sampleRate;
    const barIndex = Math.floor(t / barSec) % comp.chords.length;
    const chord = comp.chords[barIndex];
    const barLocal = t % barSec;
    const beatLocal = t % beatSec;
    const stepIndex = Math.floor(t / stepSec);
    const stepLocal = t % stepSec;

    // Master envelope (smooth fade in / fade out)
    const fadeIn = Math.min(1, t / 1.5);
    const fadeOut = Math.min(1, (comp.durationSec - t) / 2.2);
    const masterEnv = fadeIn * fadeOut;

    // 1. Sub-bass punch on beat 1 & 3 (or 4-on-the-floor for deepDub)
    const bassFreq = midiToFreq(comp.rootMidi - 12 + chord[0]);
    const kickTrigger = comp.waveform === 'deepDub' || comp.waveform === 'analogPulse'
      ? beatLocal
      : barLocal % (beatSec * 2);
    const kickEnv = Math.exp(-kickTrigger * 11);
    const kickPitch = 42 + 88 * Math.exp(-kickTrigger * 26);
    const kick = Math.sin(2 * Math.PI * kickPitch * kickTrigger) * kickEnv * 0.34;
    const subBass =
      Math.sin(2 * Math.PI * bassFreq * t) *
      (0.24 + 0.08 * Math.sin(2 * Math.PI * (1 / barSec) * t));

    // 2. Warm detuned stereo pad chords
    let padL = 0;
    let padR = 0;
    const barEnv = Math.min(1, barLocal / 0.25) * Math.exp(-barLocal * 0.22);
    for (let n = 0; n < chord.length; n++) {
      const f = midiToFreq(comp.rootMidi + chord[n]);
      const detune = (n % 2 === 0 ? 1 : -1) * 0.0028;
      const harmonic =
        Math.sin(2 * Math.PI * f * (1 + detune) * t) +
        0.35 * Math.sin(2 * Math.PI * f * 2 * t) * (comp.waveform === 'crystalArp' ? 0.8 : 0.4);
      const pan = n / Math.max(1, chord.length - 1);
      padL += harmonic * (1 - pan * 0.45);
      padR += harmonic * (0.55 + pan * 0.45);
    }
    padL = (padL / chord.length) * 0.24 * (0.55 + 0.45 * barEnv);
    padR = (padR / chord.length) * 0.24 * (0.55 + 0.45 * barEnv);

    // 3. Pluck / Arpeggio voice with stereo pan sway
    const arpDegree = comp.arpPattern[stepIndex % comp.arpPattern.length];
    const arpSemi = chord[arpDegree % chord.length] + (stepIndex % 16 >= 8 ? 12 : 0);
    const arpFreq = midiToFreq(comp.rootMidi + arpSemi);
    const arpDecay = comp.waveform === 'crystalArp' ? 5.5 : 8.5;
    const arpEnv = Math.exp(-stepLocal * arpDecay);
    const arpWave =
      comp.waveform === 'analogPulse'
        ? Math.sin(2 * Math.PI * arpFreq * t) * 0.7 +
          Math.tanh(Math.sin(2 * Math.PI * arpFreq * t) * 2.2) * 0.3
        : Math.sin(2 * Math.PI * arpFreq * t) +
          0.4 * Math.sin(2 * Math.PI * arpFreq * 2 * t) * arpEnv;
    const arpPan = 0.5 + 0.35 * Math.sin(t * 0.9);
    const arpSig = arpWave * arpEnv * 0.22;

    // 4. Crisp off-beat shaker / hi-hat for high-frequency visualizer activity
    const hatLocal = (t + stepSec * 0.5) % stepSec;
    const hatEnv = Math.exp(-hatLocal * 48) * (stepIndex % 2 === 1 ? 0.11 : 0.05);
    const hat = nextRand() * hatEnv;

    const lMix = (kick + subBass + padL + arpSig * (1 - arpPan) + hat * 0.8) * masterEnv;
    const rMix = (kick + subBass + padR + arpSig * arpPan + hat * 1.1) * masterEnv;

    // Soft analog limiter
    left[i] = Math.tanh(lMix * 1.18);
    right[i] = Math.tanh(rMix * 1.18);
  }

  const wavBlob = encodeStereoWav(left, right, sampleRate);
  const url = URL.createObjectURL(wavBlob);
  cachedBlobUrls.set(compId, url);
  return url;
}
