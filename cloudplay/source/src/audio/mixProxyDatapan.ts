import { IAudioEngine } from './types';
import { Track } from '../sources/types';

/**
 * Musical Gravitation Datapan — Mix Proxy Dimensional Engine
 *
 * Maps music, stems, beats, and live multiuser rooms into a 2D gravitational space:
 * - X-Axis: Psychedelic (-1) ↔ Conventional (+1)
 * - Y-Axis: Ambience (-1) ↔ Contemporary (+1)
 * - Rhythmic Equator: tilted percussive spine passing through House / Techno / Tribal / Trance
 *
 * Every stem or track entering the database is strictly capped to at most 3 domains,
 * led by a Strong Origin (primary) plus up to 2 secondary/bridge domains fueled by
 * experimentation across categories.
 */

export type DatapanPipelineMode = 'playback' | 'diffusion' | 'storage' | 'disassembly';

export interface DatapanDomain {
  id: string;
  label: string;
  color: string;
  strokeColor?: string;
  /** X coordinate: -1 (Psychedelic) to +1 (Conventional) */
  x: number;
  /** Y coordinate: -1 (Ambience) to +1 (Contemporary) */
  y: number;
  /** Optional bridge twin coordinate (e.g. Disco spans Contemporary & Ambience on the chart) */
  bridgeCoord?: { x: number; y: number };
  /** Characteristic tempo center & spread for lightspeed speed scoring */
  bpmCenter: number;
  bpmSpread: number;
  /** Target 4-band acoustic signature (subBass, rhythmPerc, harmonicMid, airTexture) */
  acousticProfile: {
    subBass: number;
    rhythmPerc: number;
    harmonicMid: number;
    airTexture: number;
    /** Target spectral flatness (0 = tonal/harmonic, 1 = noisy/experimental) */
    flatness: number;
    /** Target spectral flux (0 = ambient/still, 1 = rapid percussive transients) */
    flux: number;
  };
  keywords: string[];
}

export interface DomainAssignment {
  domainId: string;
  label: string;
  color: string;
  /** Normalized share across the <= 3 assigned domains (sums to 1.0) */
  weight: number;
  role: 'origin' | 'secondary' | 'catalyst';
}

export interface StemDisassemblyProfile {
  subBass: number;
  rhythmPerc: number;
  harmonicMid: number;
  airTexture: number;
  spectralCentroidHz: number;
  spectralFlatness: number;
  spectralFlux: number;
  rmsEnergy: number;
  estimatedBpm: number | null;
}

export interface ProxyClassification {
  /** Strictly 1 to 3 domains, index 0 is always the Strong Origin */
  domains: DomainAssignment[];
  primary: DomainAssignment;
  /** Gravitational position in the Datapan sphere: x (-1 Psychedelic..+1 Conventional), y (-1 Ambience..+1 Contemporary) */
  x: number;
  y: number;
  /** 0..1 measure of how strongly experimentation bridges distant domains */
  experimentationIndex: number;
  /** Distance from the Rhythmic Equator (0 = directly on equator) */
  equatorOffset: number;
  stemProfile: StemDisassemblyProfile;
  /** Measured classification compute time in milliseconds */
  computeMs: number;
  classifiedAt: number;
  source: 'live-acoustic' | 'metadata-fusion' | 'hybrid';
}

export interface StoredStemProxyRecord {
  id: string;
  title: string;
  artist: string;
  format?: string;
  isStemOrBeat: boolean;
  classification: ProxyClassification;
  lockedOriginId?: string;
  updatedAt: number;
}

/**
 * Exact 19 color-keyed genres from the Musical Gravitation Datapan chart,
 * positioned along the Ambience↔Contemporary and Psychedelic↔Conventional axes.
 */
export const DATAPAN_DOMAINS: readonly DatapanDomain[] = [
  {
    id: 'funk',
    label: 'Funk',
    color: '#FFF585',
    x: 0.74,
    y: -0.24,
    bpmCenter: 108,
    bpmSpread: 14,
    acousticProfile: { subBass: 0.30, rhythmPerc: 0.32, harmonicMid: 0.26, airTexture: 0.12, flatness: 0.24, flux: 0.56 },
    keywords: ['funk', 'p-funk', 'boogie', 'groove', 'slap', 'electro-funk', 'nu-funk', 'parliament', 'bootsy'],
  },
  {
    id: 'jazz',
    label: 'Jazz',
    color: '#FFBC00',
    x: -0.80,
    y: -0.58,
    bpmCenter: 102,
    bpmSpread: 32,
    acousticProfile: { subBass: 0.16, rhythmPerc: 0.24, harmonicMid: 0.42, airTexture: 0.18, flatness: 0.20, flux: 0.36 },
    keywords: ['jazz', 'bebop', 'fusion', 'swing', 'bossa', 'saxophone', 'trumpet', 'quartet', 'blue note', 'cool jazz'],
  },
  {
    id: 'tribal',
    label: 'Tribal',
    color: '#46A800',
    x: -0.60,
    y: -0.06,
    bpmCenter: 124,
    bpmSpread: 10,
    acousticProfile: { subBass: 0.34, rhythmPerc: 0.38, harmonicMid: 0.18, airTexture: 0.10, flatness: 0.34, flux: 0.68 },
    keywords: ['tribal', 'afro', 'afrobeat', 'percussion', 'conga', 'ritual', 'drum circle', 'shaman', 'world beat'],
  },
  {
    id: 'acid-jazz',
    label: 'Acid Jazz',
    color: '#A84654',
    x: -0.36,
    y: -0.34,
    bpmCenter: 104,
    bpmSpread: 14,
    acousticProfile: { subBass: 0.26, rhythmPerc: 0.28, harmonicMid: 0.32, airTexture: 0.14, flatness: 0.25, flux: 0.44 },
    keywords: ['acid jazz', 'nu-jazz', 'lounge', 'chillhop', 'lofi', 'lo-fi', 'jazzhop', 'downtempo', 'rhodes'],
  },
  {
    id: 'house',
    label: 'House',
    color: '#0D1333',
    strokeColor: '#60A5FA',
    x: -0.14,
    y: -0.18,
    bpmCenter: 124,
    bpmSpread: 8,
    acousticProfile: { subBass: 0.35, rhythmPerc: 0.29, harmonicMid: 0.22, airTexture: 0.14, flatness: 0.28, flux: 0.58 },
    keywords: ['house', 'deep house', 'tech house', 'chicago', 'garage', 'ukg', 'club', 'progressive house', 'minimal'],
  },
  {
    id: 'trance',
    label: 'Trance',
    color: '#FF003B',
    x: -0.36,
    y: 0.04,
    bpmCenter: 136,
    bpmSpread: 10,
    acousticProfile: { subBass: 0.28, rhythmPerc: 0.24, harmonicMid: 0.24, airTexture: 0.24, flatness: 0.32, flux: 0.60 },
    keywords: ['trance', 'psytrance', 'goa', 'uplifting', 'eurotrance', 'arpeggio', 'euphoric', 'dream', 'synthwave'],
  },
  {
    id: 'techno',
    label: 'Techno',
    color: '#F21600',
    x: 0.0,
    y: 0.14,
    bpmCenter: 132,
    bpmSpread: 12,
    acousticProfile: { subBass: 0.38, rhythmPerc: 0.30, harmonicMid: 0.16, airTexture: 0.16, flatness: 0.42, flux: 0.72 },
    keywords: ['techno', 'detroit', 'acid', 'acid techno', 'electro', 'edm', 'electronic', 'rave', 'modular', 'warehouse'],
  },
  {
    id: 'trip-hop',
    label: 'Trip Hop',
    color: '#FF7B00',
    x: -0.60,
    y: -0.44,
    bpmCenter: 84,
    bpmSpread: 14,
    acousticProfile: { subBass: 0.38, rhythmPerc: 0.24, harmonicMid: 0.24, airTexture: 0.14, flatness: 0.26, flux: 0.32 },
    keywords: ['trip hop', 'triphop', 'hip hop', 'hip-hop', 'rap', 'boom bap', 'trap', 'ambient', 'chill', 'cinematic', 'beats'],
  },
  {
    id: 'hardcore',
    label: 'Hardcore',
    color: '#E60000',
    x: 0.24,
    y: 0.24,
    bpmCenter: 168,
    bpmSpread: 18,
    acousticProfile: { subBass: 0.36, rhythmPerc: 0.32, harmonicMid: 0.16, airTexture: 0.16, flatness: 0.56, flux: 0.88 },
    keywords: ['hardcore', 'gabber', 'hardstyle', 'happy hardcore', 'speedcore', 'metal', 'thrash', 'heavy'],
  },
  {
    id: 'breakbeat',
    label: 'Breakbeat',
    color: '#34B816',
    x: -0.52,
    y: 0.18,
    bpmCenter: 130,
    bpmSpread: 14,
    acousticProfile: { subBass: 0.30, rhythmPerc: 0.36, harmonicMid: 0.20, airTexture: 0.14, flatness: 0.36, flux: 0.74 },
    keywords: ['breakbeat', 'breaks', 'big beat', 'amen', 'b-boy', 'broken beat', 'electro breaks', 'scratch'],
  },
  {
    id: 'jungle',
    label: 'Jungle',
    color: '#526560',
    x: 0.22,
    y: 0.62,
    bpmCenter: 170,
    bpmSpread: 14,
    acousticProfile: { subBass: 0.40, rhythmPerc: 0.28, harmonicMid: 0.14, airTexture: 0.18, flatness: 0.44, flux: 0.84 },
    keywords: ['jungle', 'drum and bass', 'dnb', 'd&b', 'ragga jungle', 'liquid', 'neurofunk', 'footwork', 'juke'],
  },
  {
    id: 'dub',
    label: 'Dub',
    color: '#0D7D3E',
    x: 0.48,
    y: 0.50,
    bpmCenter: 78,
    bpmSpread: 16,
    acousticProfile: { subBass: 0.46, rhythmPerc: 0.24, harmonicMid: 0.18, airTexture: 0.12, flatness: 0.24, flux: 0.34 },
    keywords: ['dub', 'dubstep', 'reggae', 'roots', 'dub techno', 'echo', 'reverb', 'riddim', 'bass music', 'sound system'],
  },
  {
    id: 'industrial',
    label: 'Industrial',
    color: '#F54208',
    x: 0.70,
    y: 0.68,
    bpmCenter: 126,
    bpmSpread: 18,
    acousticProfile: { subBass: 0.28, rhythmPerc: 0.30, harmonicMid: 0.22, airTexture: 0.20, flatness: 0.68, flux: 0.78 },
    keywords: ['industrial', 'ebm', 'cyberpunk', 'darksynth', 'aggrotech', 'metallic', 'distortion', 'dark electro'],
  },
  {
    id: 'noise',
    label: 'Noise',
    color: '#BA5216',
    x: -0.84,
    y: -0.22,
    bpmCenter: 110,
    bpmSpread: 50,
    acousticProfile: { subBass: 0.20, rhythmPerc: 0.22, harmonicMid: 0.26, airTexture: 0.32, flatness: 0.85, flux: 0.76 },
    keywords: ['noise', 'experimental', 'glitch', 'drone', 'avant-garde', 'idm', 'shoegaze', 'psychedelic', 'feedback', 'abstract'],
  },
  {
    id: 'new-beat',
    label: 'New Beat',
    color: '#FA2A5A',
    x: 0.12,
    y: -0.26,
    bpmCenter: 114,
    bpmSpread: 10,
    acousticProfile: { subBass: 0.34, rhythmPerc: 0.28, harmonicMid: 0.24, airTexture: 0.14, flatness: 0.35, flux: 0.54 },
    keywords: ['new beat', 'new wave', 'synthpop', 'synth-pop', 'darkwave', 'coldwave', 'italo', 'post-punk', 'pop'],
  },
  {
    id: 'soul',
    label: 'Soul',
    color: '#5C1111',
    strokeColor: '#F87171',
    x: 0.18,
    y: -0.62,
    bpmCenter: 86,
    bpmSpread: 16,
    acousticProfile: { subBass: 0.22, rhythmPerc: 0.22, harmonicMid: 0.44, airTexture: 0.12, flatness: 0.16, flux: 0.28 },
    keywords: ['soul', 'r&b', 'rnb', 'neo-soul', 'motown', 'gospel', 'ballad', 'blues', 'folk', 'acoustic', 'vocal', 'classical'],
  },
  {
    id: 'disco',
    label: 'Disco',
    color: '#F7EC00',
    x: 0.04,
    y: 0.40,
    bridgeCoord: { x: -0.04, y: -0.50 },
    bpmCenter: 120,
    bpmSpread: 8,
    acousticProfile: { subBass: 0.28, rhythmPerc: 0.30, harmonicMid: 0.26, airTexture: 0.16, flatness: 0.22, flux: 0.56 },
    keywords: ['disco', 'nu-disco', 'dance', 'funky', 'boogie', 'studio 54', 'french house', 'indie dance'],
  },
  {
    id: 'punk',
    label: 'Punk',
    color: '#850A0A',
    strokeColor: '#F87171',
    x: 0.56,
    y: -0.44,
    bpmCenter: 165,
    bpmSpread: 22,
    acousticProfile: { subBass: 0.18, rhythmPerc: 0.30, harmonicMid: 0.36, airTexture: 0.16, flatness: 0.54, flux: 0.78 },
    keywords: ['punk', 'rock', 'alt-rock', 'alternative', 'indie', 'grunge', 'garage rock', 'pop punk', 'guitar'],
  },
  {
    id: 'ska',
    label: 'Ska',
    color: '#F56A00',
    x: 0.38,
    y: -0.18,
    bpmCenter: 138,
    bpmSpread: 18,
    acousticProfile: { subBass: 0.24, rhythmPerc: 0.32, harmonicMid: 0.30, airTexture: 0.14, flatness: 0.28, flux: 0.64 },
    keywords: ['ska', '2-tone', 'rocksteady', 'brass', 'horn', 'upbeat', 'latin', 'salsa', 'cumbia'],
  },
] as const;

const DOMAIN_MAP = new Map<string, DatapanDomain>(DATAPAN_DOMAINS.map((d) => [d.id, d]));

export function getDatapanDomain(id: string): DatapanDomain | undefined {
  return DOMAIN_MAP.get(id);
}

/**
 * Signed perpendicular offset from the chart's tilted Rhythmic Equator line
 * passing from (-0.92, -0.22) through (0, 0.02) to (+0.92, +0.26).
 */
export function computeEquatorOffset(x: number, y: number): number {
  const equatorY = 0.26 * x + 0.02;
  return Math.max(-1, Math.min(1, y - equatorY));
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * Extracts a 4-band stem energy & spectral vector from live WebAudio FFT/waveform buffers
 * in < 0.15ms (lightspeed zero-allocation path).
 */
export function extractLiveAcousticProfile(
  freq: Uint8Array,
  wave: Uint8Array,
  prevFreq: Float32Array,
  sampleRate = 48000,
  estimatedBpm: number | null = null
): StemDisassemblyProfile {
  const n = freq.length;
  if (n === 0) {
    return {
      subBass: 0.25,
      rhythmPerc: 0.25,
      harmonicMid: 0.25,
      airTexture: 0.25,
      spectralCentroidHz: 1200,
      spectralFlatness: 0.3,
      spectralFlux: 0.3,
      rmsEnergy: 0,
      estimatedBpm,
    };
  }

  const nyquist = sampleRate * 0.5;
  const hzPerBin = nyquist / n;

  let subSum = 0;
  let subCnt = 0;
  let rhythmSum = 0;
  let rhythmCnt = 0;
  let midSum = 0;
  let midCnt = 0;
  let airSum = 0;
  let airCnt = 0;

  let magSum = 0;
  let weightedHzSum = 0;
  let logMagSum = 0;
  let fluxSum = 0;
  let nonZeroBins = 0;

  // Stride across 512 bins (~0..12kHz) for sub-0.15ms lightspeed analysis
  const limit = Math.min(n, 512);
  for (let i = 1; i < limit; i++) {
    const mag = freq[i] / 255;
    const hz = i * hzPerBin;

    if (hz < 160) {
      subSum += mag;
      subCnt++;
    } else if (hz < 700) {
      rhythmSum += mag;
      rhythmCnt++;
    } else if (hz < 3200) {
      midSum += mag;
      midCnt++;
    } else {
      airSum += mag;
      airCnt++;
    }

    magSum += mag;
    weightedHzSum += mag * hz;
    if (mag > 0.002) {
      logMagSum += Math.log(mag);
      nonZeroBins++;
    }

    const prev = i < prevFreq.length ? prevFreq[i] : 0;
    const diff = mag - prev;
    if (diff > 0) fluxSum += diff;
    if (i < prevFreq.length) prevFreq[i] = mag;
  }

  const subAvg = subCnt > 0 ? subSum / subCnt : 0;
  const rhythmAvg = rhythmCnt > 0 ? rhythmSum / rhythmCnt : 0;
  const midAvg = midCnt > 0 ? midSum / midCnt : 0;
  const airAvg = airCnt > 0 ? airSum / airCnt : 0;
  const bandTotal = subAvg + rhythmAvg + midAvg + airAvg + 1e-6;

  // Waveform RMS
  let sqSum = 0;
  const wLen = wave.length;
  for (let i = 0; i < wLen; i += 2) {
    const s = (wave[i] - 128) / 128;
    sqSum += s * s;
  }
  const rmsEnergy = wLen > 0 ? Math.min(1, Math.sqrt(sqSum / Math.max(1, wLen / 2)) * 2.2) : 0;

  const spectralCentroidHz = magSum > 0.01 ? weightedHzSum / magSum : 1000;
  const arithMean = nonZeroBins > 0 ? magSum / nonZeroBins : 0;
  const geomMean = nonZeroBins > 0 ? Math.exp(logMagSum / nonZeroBins) : 0;
  const spectralFlatness = arithMean > 0.004 ? clamp(geomMean / arithMean, 0, 1) : 0.25;
  const spectralFlux = clamp((fluxSum / Math.max(1, limit * 0.09)), 0, 1);

  return {
    subBass: subAvg / bandTotal,
    rhythmPerc: rhythmAvg / bandTotal,
    harmonicMid: midAvg / bandTotal,
    airTexture: airAvg / bandTotal,
    spectralCentroidHz: Math.round(spectralCentroidHz),
    spectralFlatness,
    spectralFlux,
    rmsEnergy,
    estimatedBpm,
  };
}

/**
 * Deterministic fast hash for subtle tie-breaking when a track has sparse metadata
 * so unlabelled files still spread organically across their matched region rather than stacking.
 */
function quickHash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 0xffffffff;
}

/**
 * Jev-Like Lightspeed Classifier:
 * Combines live acoustic FFT features (Sound), BPM/flux (Speed), and track/stem metadata (Subject)
 * to assign strictly <= 3 domains (1 Strong Origin + up to 2 secondary/catalyst domains) in < 0.2ms.
 */
export function classifyForMixProxy(params: {
  track?: Track | null;
  acoustic?: StemDisassemblyProfile | null;
  lockedOriginId?: string;
}): ProxyClassification {
  const t0 = performance.now();
  const { track, acoustic, lockedOriginId } = params;

  const subjectText = track
    ? `${track.genre || ''} ${track.title || ''} ${track.artist || ''} ${track.album || ''} ${track.sourceOrigin || ''}`.toLowerCase()
    : '';
  const hasSubject = subjectText.trim().length > 0;
  const hasAcoustic = Boolean(acoustic && acoustic.rmsEnergy > 0.015);

  const metaBpmMatch = subjectText.match(/\b(\d{2,3})\s*bpm\b/i);
  const metaBpm = metaBpmMatch ? Number(metaBpmMatch[1]) : null;
  const bpm =
    acoustic?.estimatedBpm && acoustic.estimatedBpm > 35
      ? acoustic.estimatedBpm
      : metaBpm && metaBpm >= 45 && metaBpm <= 220
        ? metaBpm
        : null;

  const scores: Array<{ domain: DatapanDomain; score: number }> = [];

  for (const domain of DATAPAN_DOMAINS) {
    let acousticScore = 0;
    let speedScore = 0;
    let subjectScore = 0;

    // 1. Sound (acoustic 4-band + flatness + flux vector affinity)
    if (hasAcoustic && acoustic) {
      const p = domain.acousticProfile;
      const dSub = acoustic.subBass - p.subBass;
      const dRhy = acoustic.rhythmPerc - p.rhythmPerc;
      const dMid = acoustic.harmonicMid - p.harmonicMid;
      const dAir = acoustic.airTexture - p.airTexture;
      const dFlat = (acoustic.spectralFlatness - p.flatness) * 0.85;
      const dFlux = (acoustic.spectralFlux - p.flux) * 0.9;
      const distSq = dSub * dSub * 2.2 + dRhy * dRhy * 1.8 + dMid * dMid * 2.0 + dAir * dAir * 1.8 + dFlat * dFlat + dFlux * dFlux;
      acousticScore = Math.exp(-distSq * 4.4);
    }

    // 2. Speed (tempo / BPM proximity, accounting for half-time & double-time octave relations)
    if (bpm) {
      const dDirect = Math.abs(bpm - domain.bpmCenter);
      const dHalf = Math.abs(bpm * 0.5 - domain.bpmCenter) + 18;
      const dDouble = Math.abs(bpm * 2 - domain.bpmCenter) + 18;
      const bestDiff = Math.min(dDirect, dHalf, dDouble);
      const sigma = Math.max(10, domain.bpmSpread);
      speedScore = Math.exp(-(bestDiff * bestDiff) / (2 * sigma * sigma));
    }

    // 3. Subject / Genre semantic affinity
    if (hasSubject) {
      const exactLabel = domain.label.toLowerCase();
      if (track?.genre && track.genre.toLowerCase().includes(exactLabel)) {
        subjectScore += 1.35;
      }
      for (const kw of domain.keywords) {
        if (subjectText.includes(kw)) {
          subjectScore += kw === exactLabel ? 0.95 : 0.55;
        }
      }
      subjectScore = Math.min(1.6, subjectScore);
    }

    // Combine factors cleanly depending on available live vs stored signals
    let total = 0;
    if (hasAcoustic && hasSubject) {
      total = acousticScore * 0.52 + speedScore * 0.18 + subjectScore * 0.42;
    } else if (hasAcoustic) {
      total = acousticScore * 0.76 + speedScore * 0.24;
    } else if (hasSubject) {
      // Metadata-only storage indexing: combine subject + speed + deterministic neighborhood signature
      const h = quickHash(`${track?.id || subjectText}:${domain.id}`);
      total = subjectScore * 0.78 + speedScore * 0.22 + h * 0.16;
    } else {
      total = domain.id === 'house' ? 0.6 : 0.15;
    }

    if (lockedOriginId && domain.id === lockedOriginId) {
      total += 2.5;
    }

    scores.push({ domain, score: total });
  }

  scores.sort((a, b) => b.score - a.score);

  // Enforce strict <= 3 domain cap with Strong Origin at index 0
  const top1 = scores[0];
  const top2 = scores[1];
  const top3 = scores[2];

  const selected: Array<{ domain: DatapanDomain; raw: number }> = [
    { domain: top1.domain, raw: Math.max(0.45, top1.score) },
  ];

  if (top2 && top2.score > top1.score * 0.42) {
    selected.push({ domain: top2.domain, raw: top2.score * 0.68 });
  }
  if (top3 && selected.length === 2 && top3.score > top1.score * 0.34) {
    selected.push({ domain: top3.domain, raw: top3.score * 0.46 });
  }

  // Ensure Strong Origin always holds >= 46% gravitational mass
  const rawSum = selected.reduce((acc, s) => acc + s.raw, 0) || 1;
  let weights = selected.map((s) => s.raw / rawSum);
  if (weights.length > 1 && weights[0] < 0.46) {
    const restSum = weights.slice(1).reduce((a, b) => a + b, 0) || 1;
    const targetRest = 0.52;
    weights = [0.48, ...weights.slice(1).map((w) => (w / restSum) * targetRest)];
  }

  const domains: DomainAssignment[] = selected.map((s, idx) => ({
    domainId: s.domain.id,
    label: s.domain.label,
    color: s.domain.color,
    weight: Number(weights[idx].toFixed(3)),
    role: idx === 0 ? 'origin' : idx === 1 ? 'secondary' : 'catalyst',
  }));

  // Compute weighted gravitational (x, y) coordinates inside the Datapan sphere
  let gx = 0;
  let gy = 0;
  for (let i = 0; i < selected.length; i++) {
    gx += selected[i].domain.x * weights[i];
    gy += selected[i].domain.y * weights[i];
  }

  // Live acoustic micro-nudge along the two conceptual axes so playback visibly breathes
  if (hasAcoustic && acoustic) {
    const psychoPush = (0.35 - acoustic.spectralFlatness) * 0.14;
    const contempPush = (acoustic.spectralFlux - 0.45) * 0.14;
    gx = clamp(gx + psychoPush, -0.92, 0.92);
    gy = clamp(gy + contempPush, -0.92, 0.92);
  }

  // Experimentation Catalyst Index: spatial span between assigned domains across the proxy map
  let maxSpan = 0;
  for (let i = 0; i < selected.length; i++) {
    for (let j = i + 1; j < selected.length; j++) {
      const dx = selected[i].domain.x - selected[j].domain.x;
      const dy = selected[i].domain.y - selected[j].domain.y;
      maxSpan = Math.max(maxSpan, Math.hypot(dx, dy));
    }
  }
  const flatnessBoost = acoustic ? acoustic.spectralFlatness * 0.35 : 0;
  const experimentationIndex = clamp(
    (maxSpan / 1.45) * 0.72 + (selected.length - 1) * 0.14 + flatnessBoost,
    0,
    1
  );

  // Build synthetic stem profile from Strong Origin when classifying offline without live FFT
  const p = top1.domain.acousticProfile;
  const stemProfile: StemDisassemblyProfile = acoustic ?? {
    subBass: p.subBass,
    rhythmPerc: p.rhythmPerc,
    harmonicMid: p.harmonicMid,
    airTexture: p.airTexture,
    spectralCentroidHz: Math.round(600 + p.airTexture * 4200 + p.harmonicMid * 1600),
    spectralFlatness: p.flatness,
    spectralFlux: p.flux,
    rmsEnergy: 0.45,
    estimatedBpm: bpm ?? top1.domain.bpmCenter,
  };

  const computeMs = Math.max(0.01, Number((performance.now() - t0).toFixed(3)));

  return {
    domains,
    primary: domains[0],
    x: Number(gx.toFixed(3)),
    y: Number(gy.toFixed(3)),
    experimentationIndex: Number(experimentationIndex.toFixed(3)),
    equatorOffset: Number(computeEquatorOffset(gx, gy).toFixed(3)),
    stemProfile,
    computeMs,
    classifiedAt: Date.now(),
    source: hasAcoustic && hasSubject ? 'hybrid' : hasAcoustic ? 'live-acoustic' : 'metadata-fusion',
  };
}

/**
 * Diffusion / Proximity Distance between two Datapan coordinates (0 = identical, ~2 = opposite edges)
 */
export function datapanDistance(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/**
 * Classifies a text descriptor (like a user's musicPreference or a Jam's genre)
 * into a gravitational point on the Datapan for multiuser plotting.
 */
export function classifyMultiuserText(label: string, seedKey: string): ProxyClassification {
  const syntheticTrack: Track = {
    id: `proxy-node:${seedKey}`,
    sourceId: 'local',
    sourceName: 'Mix Proxy',
    title: label,
    artist: '',
    album: '',
    genre: label,
  };
  return classifyForMixProxy({ track: syntheticTrack });
}

/* -------------------------------------------------------------------------- */
/* Persisted Stem / Beat 3-Domain Datapan Database (Storage Mode)             */
/* -------------------------------------------------------------------------- */

const DATAPAN_STORE_KEY = 'cloudplay_mix_proxy_datapan_v1';
const MAX_STORED_RECORDS = 400;

export function loadStoredDatapanRecords(): Record<string, StoredStemProxyRecord> {
  try {
    const raw = localStorage.getItem(DATAPAN_STORE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, StoredStemProxyRecord>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveStoredDatapanRecords(records: Record<string, StoredStemProxyRecord>): void {
  try {
    const entries = Object.entries(records);
    const trimmed =
      entries.length > MAX_STORED_RECORDS
        ? Object.fromEntries(
            entries
              .sort((a, b) => b[1].updatedAt - a[1].updatedAt)
              .slice(0, MAX_STORED_RECORDS)
          )
        : records;
    localStorage.setItem(DATAPAN_STORE_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore localStorage quota limits cleanly
  }
}

export function detectIsStemOrBeat(track: Track): boolean {
  const hay = `${track.title} ${track.album || ''} ${track.genre || ''}`.toLowerCase();
  return /\b(stem|stems|beat|beats|loop|loops|drum|bassline|acapella|instrumental|break|sample)\b/.test(
    hay
  );
}

/**
 * Helper to create reusable zero-allocation FFT/Wave buffers for the Jev-like lightspeed listener.
 */
export function createLightspeedListenerBuffers(audio: IAudioEngine) {
  const freq = new Uint8Array(new ArrayBuffer(1024));
  const wave = new Uint8Array(new ArrayBuffer(1024));
  const prevFreq = new Float32Array(512);
  return {
    sample: (track: Track | null, lockedOriginId?: string): ProxyClassification | null => {
      const snap = audio.getSnapshot();
      const analysis = audio.getAnalysis(freq, wave);
      if (!analysis.hasSignal && !track) return null;
      const profile = analysis.hasSignal
        ? extractLiveAcousticProfile(freq, wave, prevFreq, 48000, snap.detectedBpm)
        : null;
      return classifyForMixProxy({
        track,
        acoustic: profile,
        lockedOriginId,
      });
    },
  };
}
