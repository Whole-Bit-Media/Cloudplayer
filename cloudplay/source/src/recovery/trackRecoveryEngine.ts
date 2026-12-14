import { readEmbeddedAudioTags } from '../sources/audioMetadata';
import {
  getTrackCleanGenre,
  hasUnknownOrGenericArtist,
  isTrackImage,
  isUntitledOrNumberedTrack,
} from '../sources/genres';
import { Track } from '../sources/types';

export type RecoveryKind =
  | 'library-duplicate'
  | 'sample-library'
  | 'beat-collection'
  | 'needs-external-id';

export interface AudioAnalysisFingerprint {
  byteHash?: string;
  isrc?: string;
  recoveredTags?: { title?: string; artist?: string; album?: string; genre?: string };
  durationSec: number;
  estimatedBpm: number;
  segmentVariance: number;
  bassRatio: number;
  brightness: number;
  vector: Float32Array;
}

export interface ExternalIdResult {
  classification: 'named_song' | 'sample_library' | 'beat_collection' | 'unknown_original';
  confidence: number;
  suggestedArtist: string;
  suggestedAlbum: string;
  suggestedTitle: string;
  detectedGenre: string;
  sampleLibraryDetected: boolean;
  sampleLibraryName?: string;
  isBeatCollectionWarning: boolean;
  reason: string;
  databaseMatch?: {
    verified: boolean;
    database: 'MusicBrainz' | 'iTunes' | null;
    title?: string;
    artist?: string;
    album?: string;
    genre?: string;
    artworkUrl?: string;
    releaseYear?: string;
    durationSec?: number;
  };
}

export interface RecoveryCandidate {
  suspect: Track;
  suspectReason: string;
  kind: RecoveryKind;
  /** Matched named track inside the user's own library, if found */
  matchedTrack?: Track;
  matchConfidence: number;
  matchMethod?: 'exact-hash' | 'acoustic-fingerprint' | 'embedded-tags' | 'duration-near';
  /** Safeguard flags for beat collections & sample packs */
  isBeatCollectionWarning: boolean;
  sampleLibraryDetected: boolean;
  sampleLibraryName: string;
  detectedGenre: string;
  estimatedBpm: number;
  segmentVariance: number;
  isrcHint?: string;
  /** Pre-populated editable label suggestion */
  suggestedArtist: string;
  suggestedAlbum: string;
  suggestedTitle: string;
  suggestedGenre: string;
  /** Populated when the user runs External Database ID */
  externalResult?: ExternalIdResult;
}

const SAMPLE_LIBRARY_BRANDS: Array<{ re: RegExp; label: string }> = [
  { re: /\bsplice\b/i, label: 'Splice Samples' },
  { re: /\bloopmasters\b/i, label: 'Loopmasters' },
  { re: /\bcymatics\b/i, label: 'Cymatics' },
  { re: /\bmaschine\b/i, label: 'Maschine Library' },
  { re: /\b(?:native\s*instruments|kontakt|komplete)\b/i, label: 'Native Instruments' },
  { re: /\b(?:akai|mpc)\b/i, label: 'MPC Expansion' },
  { re: /\bvengeance\b/i, label: 'Vengeance Samples' },
  { re: /\bsample\s*magic\b/i, label: 'Sample Magic' },
  { re: /\b(?:output|arcade)\b/i, label: 'Output Arcade' },
  { re: /\bkshmr\b/i, label: 'KSHMR Sample Pack' },
  { re: /\bblack\s*octopus\b/i, label: 'Black Octopus' },
  { re: /\bghosthack\b/i, label: 'Ghosthack' },
  { re: /\bdrum\s*broker\b/i, label: 'Drum Broker' },
  { re: /\bprime\s*loops\b/i, label: 'Prime Loops' },
  { re: /\bcapsun\b/i, label: 'Capsun ProAudio' },
];

const SAMPLE_KEYWORD_RE =
  /\b(sample\s*pack|sample\s*lib(?:rary)?|samples|one[\s_-]?shot|drum\s*kit|drum\s*loop|top\s*loop|perc\s*loop|bass\s*loop|synth\s*loop|melody\s*loop|loop\s*\d+|stem|stems|808|kick|snare|hi[\s_-]?hat|clap|rimshot|cymbal|foley|sfx|riser|downlifter|fx\s*\d+|wavpack|construction\s*kit)\b/i;

const BEAT_COLLECTION_KEYWORD_RE =
  /\b(beat\s*tape|beat\s*pack|beat\s*collection|beats|type\s*beat|riddim|instrumental\s*pack|instrumental\s*mix|medley|megamix|cypher\s*beat|freestyle\s*beat|prod\.?\s*by|beat\s*#?\d+|beatz)\b/i;

const GENRE_PATH_PATTERNS: Array<{ re: RegExp; genre: string }> = [
  { re: /\b(reggae|roots|dancehall|ska|rocksteady|riddim)\b/i, genre: 'Reggae' },
  { re: /\b(dub|dubplate)\b/i, genre: 'Dub' },
  { re: /\b(hip[\s_-]?hop|boom[\s_-]?bap|rap|trap|drill|grime)\b/i, genre: 'Hip-Hop' },
  { re: /\b(lo[\s_-]?fi|chillhop|downtempo|trip[\s_-]?hop)\b/i, genre: 'Lo-Fi' },
  { re: /\b(house|deep\s*house|tech\s*house|garage)\b/i, genre: 'House' },
  { re: /\b(techno|trance|acid|edm|electro|electronic|synthwave)\b/i, genre: 'Electronic' },
  { re: /\b(dnb|drum\s*&?\s*bass|jungle|breakbeat|breaks)\b/i, genre: 'Drum & Bass' },
  { re: /\b(funk|disco|boogie)\b/i, genre: 'Funk' },
  { re: /\b(jazz|soul|r&b|rnb|neo[\s_-]?soul)\b/i, genre: 'Jazz & Soul' },
  { re: /\b(ambient|drone|chill|meditation)\b/i, genre: 'Ambient' },
  { re: /\b(rock|punk|indie|metal|guitar)\b/i, genre: 'Rock' },
];

/**
 * Checks whether a track is unnamed, numbered, or obviously randomly named
 * (such as recovered iPod 4-letter codes, hex hashes, UUIDs, or high-entropy gibberish).
 */
export function inspectTrackNameSuspect(track: Track): { isSuspect: boolean; reason: string } {
  if (isTrackImage(track)) return { isSuspect: false, reason: '' };

  const title = (track.title || '').trim();
  const cleanTitle = title.replace(/\s*\([^)]{1,60}\)\s*$/, '').trim();
  const alnumOnly = cleanTitle.replace(/[^a-zA-Z0-9]/g, '');

  if (isUntitledOrNumberedTrack(track)) {
    return { isSuspect: true, reason: 'Untitled or numbered filename' };
  }

  // UUID pattern: e.g., 550e8400-e29b-41d4-a716-446655440000
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(cleanTitle)) {
    return { isSuspect: true, reason: 'Random UUID filename' };
  }

  // Pure hex hash (8+ hex chars, containing digits & a-f)
  if (/^[0-9a-f]{8,}$/i.test(alnumOnly) && /\d/.test(alnumOnly) && /[a-f]/i.test(alnumOnly)) {
    return { isSuspect: true, reason: 'Random hex / hash filename' };
  }

  // iPod / device recovery 4-letter uppercase gibberish (e.g., XFQT, KLMN, JQZX)
  if (
    /^[A-Z]{4}$/.test(cleanTitle) &&
    !/^(LOVE|LIFE|SOUL|FUNK|JAZZ|ROCK|BLUE|GOLD|FIRE|RAIN|TIME|HOME|STAR|MOON|LIVE|DUBS|BEAT|FREE|STAY|AWAY|DOWN|BACK|FAST|SLOW|HIGH|DEEP|DARK|WILD|REAL|TRUE|GOOD|WAIT|MINE|EYES|MIND|BODY|FLOW|WAVE|VIBE|KING|HERO|ZERO|NINE|FIVE|FOUR|ECHO|HALO|NOVA|AURA|LUNA|SOLO|DUSK|DAWN|RUSH|GLOW|FADE|MIST|HAZE|RIDE|WALK|TALK|PLAY|SING|SONG|TUNE)$/.test(
      cleanTitle
    ) &&
    hasUnknownOrGenericArtist(track.artist)
  ) {
    return { isSuspect: true, reason: 'Recovered random 4-letter code' };
  }

  // Random alphanumeric scramble (e.g., x7k9m2pq, tmp_98a72b, f03_k8z2, 92a8d1f0)
  const digitCount = (alnumOnly.match(/\d/g) || []).length;
  const vowelCount = (alnumOnly.match(/[aeiou]/gi) || []).length;
  const letterCount = (alnumOnly.match(/[a-z]/gi) || []).length;

  if (
    !/\s/.test(cleanTitle) &&
    alnumOnly.length >= 6 &&
    digitCount >= 2 &&
    letterCount >= 2 &&
    (digitCount / alnumOnly.length >= 0.35 || vowelCount / Math.max(1, letterCount) < 0.16)
  ) {
    return { isSuspect: true, reason: 'Random alphanumeric filename' };
  }

  // Consonant-soup single token with generic artist (e.g., "xkcdqzp", "qwrtplm")
  if (
    !/\s/.test(cleanTitle) &&
    letterCount >= 5 &&
    vowelCount === 0 &&
    hasUnknownOrGenericArtist(track.artist)
  ) {
    return { isSuspect: true, reason: 'Garbled / cryptic filename' };
  }

  // Generic prefix + random suffix like tmp_abc12, export_04a, bounce_22, render_7
  if (
    /^(?:tmp|temp|export|bounce|render|mixdown|master|final|demo|draft|untitled|new[\s_-]?file|download|file|clip|beat|loop|sample)[\s._#-]*[a-z0-9]{0,8}$/i.test(
      cleanTitle
    ) &&
    hasUnknownOrGenericArtist(track.artist)
  ) {
    return { isSuspect: true, reason: 'Generic export or placeholder name' };
  }

  // Generic / unknown artist paired with a short or cryptic title
  if (hasUnknownOrGenericArtist(track.artist) && cleanTitle.length <= 4) {
    return { isSuspect: true, reason: 'Missing artist & cryptic short title' };
  }

  return { isSuspect: false, reason: '' };
}

function detectSampleAndBeatHints(
  track: Track,
  audio?: Partial<AudioAnalysisFingerprint>
): {
  sampleLibraryDetected: boolean;
  sampleLibraryName: string;
  isBeatCollectionWarning: boolean;
  detectedGenre: string;
} {
  const hay = `${track.title || ''} ${track.album || ''} ${track.artist || ''} ${track.sourceOrigin || ''} ${track.id || ''}`;
  let sampleLibraryName = '';
  for (const b of SAMPLE_LIBRARY_BRANDS) {
    if (b.re.test(hay)) {
      sampleLibraryName = b.label;
      break;
    }
  }

  const duration = audio?.durationSec || track.durationSec || 0;
  const hasSampleKeyword = SAMPLE_KEYWORD_RE.test(hay);
  const sampleLibraryDetected = Boolean(
    sampleLibraryName || hasSampleKeyword || (duration > 0 && duration < 22)
  );

  const hasBeatKeyword = BEAT_COLLECTION_KEYWORD_RE.test(hay);
  const highSegmentVariance = Boolean(
    audio?.segmentVariance && audio.segmentVariance >= 0.48 && duration >= 150
  );
  const isBeatCollectionWarning = Boolean(
    sampleLibraryDetected || hasBeatKeyword || highSegmentVariance || (duration >= 600 && hasUnknownOrGenericArtist(track.artist))
  );

  // Determine detected genre from tags, folder path, or acoustic heuristic
  let detectedGenre = getTrackCleanGenre(track) || '';
  if (!detectedGenre) {
    for (const gp of GENRE_PATH_PATTERNS) {
      if (gp.re.test(hay)) {
        detectedGenre = gp.genre;
        break;
      }
    }
  }
  if (!detectedGenre && audio) {
    const bpm = audio.estimatedBpm || 0;
    const bass = audio.bassRatio ?? 0.35;
    const bright = audio.brightness ?? 0.4;
    if (bpm >= 152 && bpm <= 182) {
      detectedGenre = 'Drum & Bass';
    } else if (bpm >= 118 && bpm <= 136 && bright > 0.38) {
      detectedGenre = 'House';
    } else if (bpm >= 68 && bpm <= 86 && bass > 0.42 && bright < 0.36) {
      detectedGenre = 'Reggae';
    } else if (bpm >= 82 && bpm <= 104 && bass > 0.36) {
      detectedGenre = 'Hip-Hop';
    } else if (bpm >= 136 && bpm <= 152 && bass > 0.4) {
      detectedGenre = 'Trap';
    } else if (bright < 0.25 && bass < 0.34) {
      detectedGenre = 'Ambient';
    } else {
      detectedGenre = 'Lo-Fi';
    }
  }

  return {
    sampleLibraryDetected,
    sampleLibraryName,
    isBeatCollectionWarning,
    detectedGenre: detectedGenre || 'Hip-Hop',
  };
}

function buildGenericLabel(
  sampleLibraryDetected: boolean,
  sampleLibraryName: string,
  isBeatCollectionWarning: boolean,
  detectedGenre: string,
  estimatedBpm: number,
  durationSec: number
): { artist: string; album: string; title: string; genre: string } {
  const cleanGenre = detectedGenre || 'Hip-Hop';
  const bpmSuffix = estimatedBpm >= 60 && estimatedBpm <= 200 ? ` (${Math.round(estimatedBpm)} BPM)` : '';

  if (sampleLibraryDetected) {
    const isShortOneShot = durationSec > 0 && durationSec < 6;
    return {
      artist: sampleLibraryName || 'Sample Library',
      album: 'Samples & Loops',
      title: `${cleanGenre} ${isShortOneShot ? 'One-Shot' : 'Loop'}${bpmSuffix}`,
      genre: cleanGenre,
    };
  }

  if (isBeatCollectionWarning) {
    const isMulti = durationSec >= 260;
    return {
      artist: 'Various',
      album: 'Beats',
      title: `${cleanGenre}${isMulti ? ' Beat Collection' : ' Beat'}${bpmSuffix}`,
      genre: cleanGenre,
    };
  }

  return {
    artist: 'Various',
    album: 'Beats',
    title: `${cleanGenre}${bpmSuffix}`,
    genre: cleanGenre,
  };
}

async function computeFastFileByteHash(file: File): Promise<string | undefined> {
  try {
    if (!crypto?.subtle) return undefined;
    const size = file.size;
    // Hash header + middle + tail slices (up to 64KB total) so large lossless files stay instant
    const chunkSize = 24 * 1024;
    const slices: Uint8Array[] = [];
    if (size <= chunkSize * 2) {
      slices.push(new Uint8Array(await file.arrayBuffer()));
    } else {
      const midStart = Math.max(0, Math.floor(size / 2) - Math.floor(chunkSize / 2));
      const [a, b, c] = await Promise.all([
        file.slice(0, chunkSize).arrayBuffer(),
        file.slice(midStart, midStart + chunkSize).arrayBuffer(),
        file.slice(Math.max(0, size - 16 * 1024), size).arrayBuffer(),
      ]);
      slices.push(new Uint8Array(a), new Uint8Array(b), new Uint8Array(c));
    }
    const total = slices.reduce((acc, s) => acc + s.byteLength, 0);
    const merged = new Uint8Array(total);
    let offset = 0;
    for (const s of slices) {
      merged.set(s, offset);
      offset += s.byteLength;
    }
    const digest = await crypto.subtle.digest('SHA-256', merged);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  } catch {
    return undefined;
  }
}

async function scanFileForIsrc(file: File): Promise<string | undefined> {
  try {
    const head = new Uint8Array(await file.slice(0, Math.min(file.size, 131_072)).arrayBuffer());
    const text = new TextDecoder('latin1').decode(head);
    const idx = text.indexOf('TSRC');
    if (idx >= 0) {
      const windowStr = text.slice(idx + 4, idx + 44);
      const m = windowStr.match(/[A-Z]{2}[A-Z0-9]{3}\d{7}/);
      if (m) return m[0];
    }
    const fallback = text.match(/\bISRC[\s:=]+([A-Z]{2}[A-Z0-9]{3}\d{7})\b/i);
    if (fallback) return fallback[1].toUpperCase();
  } catch {
    // Ignore scan failure
  }
  return undefined;
}

/**
 * Computes a compact 96-dimensional acoustic fingerprint + BPM + segment-shift variance
 * directly in the browser using Web Audio API.
 */
function extractAcousticMetricsFromBuffer(buffer: AudioBuffer): {
  durationSec: number;
  estimatedBpm: number;
  segmentVariance: number;
  bassRatio: number;
  brightness: number;
  vector: Float32Array;
} {
  const sr = buffer.sampleRate;
  const ch0 = buffer.getChannelData(0);
  const ch1 = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : null;
  const len = ch0.length;
  const durationSec = buffer.duration;

  // 8 temporal slices across the middle 80% of the track x 12 acoustic/spectral features = 96 floats
  const numSlices = 8;
  const featuresPerSlice = 12;
  const vector = new Float32Array(numSlices * featuresPerSlice);
  const sliceEnergies: number[] = [];
  const sliceZcr: number[] = [];
  let totalBass = 0;
  let totalHigh = 0;
  let totalAll = 0;

  const usableStart = Math.floor(len * 0.08);
  const usableLen = Math.max(1024, Math.floor(len * 0.84));
  const sliceStep = Math.floor(usableLen / numSlices);
  const sampleWindow = Math.min(4096, Math.max(512, Math.floor(sliceStep * 0.5)));

  for (let s = 0; s < numSlices; s++) {
    const start = Math.min(len - sampleWindow, usableStart + s * sliceStep);
    if (start < 0) continue;

    let rmsSum = 0;
    let zcr = 0;
    let prev = 0;
    let lp1 = 0;
    let lp2 = 0;
    let lowEnergy = 0;
    let midEnergy = 0;
    let highEnergy = 0;

    // 8 mini sub-envelope bins inside this slice for local rhythm/contour
    const subBins = new Float32Array(8);
    const subLen = Math.max(1, Math.floor(sampleWindow / 8));

    for (let i = 0; i < sampleWindow; i++) {
      const idx = start + i;
      const sample = ch1 ? (ch0[idx] + ch1[idx]) * 0.5 : ch0[idx];
      const abs = Math.abs(sample);
      rmsSum += sample * sample;
      if ((sample >= 0 && prev < 0) || (sample < 0 && prev >= 0)) zcr += 1;

      // Lightweight cascaded one-pole filters to separate bass / mid / high energy
      lp1 += 0.04 * (sample - lp1); // ~250 Hz low-pass
      lp2 += 0.24 * (sample - lp2); // ~1800 Hz mid-pass
      const bass = lp1;
      const mid = lp2 - lp1;
      const high = sample - lp2;
      lowEnergy += bass * bass;
      midEnergy += mid * mid;
      highEnergy += high * high;

      const sb = Math.min(7, Math.floor(i / subLen));
      subBins[sb] += abs;
      prev = sample;
    }

    const rms = Math.sqrt(rmsSum / sampleWindow);
    const zcrRate = zcr / sampleWindow;
    const tot = lowEnergy + midEnergy + highEnergy + 1e-9;
    const bassFrac = lowEnergy / tot;
    const midFrac = midEnergy / tot;
    const highFrac = highEnergy / tot;

    sliceEnergies.push(rms);
    sliceZcr.push(zcrRate);
    totalBass += lowEnergy;
    totalHigh += highEnergy;
    totalAll += tot;

    const base = s * featuresPerSlice;
    vector[base + 0] = rms;
    vector[base + 1] = bassFrac;
    vector[base + 2] = midFrac;
    vector[base + 3] = highFrac;
    for (let b = 0; b < 8; b++) {
      vector[base + 4 + b] = subBins[b] / subLen;
    }
  }

  // L2-normalize vector for cosine similarity
  let norm = 0;
  for (let i = 0; i < vector.length; i++) norm += vector[i] * vector[i];
  norm = Math.sqrt(norm) || 1;
  for (let i = 0; i < vector.length; i++) vector[i] /= norm;

  // Segment shift variance: high variance across slices indicates a multi-beat medley or sample collection
  const meanE = sliceEnergies.reduce((a, b) => a + b, 0) / Math.max(1, sliceEnergies.length);
  const stdE = Math.sqrt(
    sliceEnergies.reduce((acc, e) => acc + (e - meanE) * (e - meanE), 0) /
      Math.max(1, sliceEnergies.length)
  );
  const meanZ = sliceZcr.reduce((a, b) => a + b, 0) / Math.max(1, sliceZcr.length);
  const stdZ = Math.sqrt(
    sliceZcr.reduce((acc, z) => acc + (z - meanZ) * (z - meanZ), 0) / Math.max(1, sliceZcr.length)
  );
  const segmentVariance = Number(
    ((stdE / (meanE + 1e-4)) * 0.6 + (stdZ / (meanZ + 1e-4)) * 0.4).toFixed(3)
  );

  // Lightweight onset-envelope BPM estimation (analyze 12 seconds from ~25% into track)
  let estimatedBpm = 0;
  try {
    const hop = Math.max(256, Math.floor(sr / 100)); // ~100 frames/sec
    const winStart = Math.floor(len * 0.25);
    const winFrames = Math.min(1200, Math.floor((len - winStart) / hop));
    if (winFrames > 200) {
      const env = new Float32Array(winFrames);
      let prevE = 0;
      for (let f = 0; f < winFrames; f++) {
        let sum = 0;
        const pos = winStart + f * hop;
        for (let k = 0; k < hop; k += 4) {
          sum += Math.abs(ch0[pos + k] || 0);
        }
        const e = sum / (hop / 4);
        env[f] = Math.max(0, e - prevE);
        prevE = e;
      }
      const fps = sr / hop;
      const minLag = Math.floor((fps * 60) / 176);
      const maxLag = Math.min(Math.floor(winFrames / 2), Math.ceil((fps * 60) / 68));
      let bestLag = 0;
      let bestCorr = 0;
      for (let lag = minLag; lag <= maxLag; lag++) {
        let corr = 0;
        for (let i = 0; i < winFrames - lag; i++) {
          corr += env[i] * env[i + lag];
        }
        if (corr > bestCorr) {
          bestCorr = corr;
          bestLag = lag;
        }
      }
      if (bestLag > 0 && bestCorr > 0) {
        estimatedBpm = Math.round((fps * 60) / bestLag);
      }
    }
  } catch {
    estimatedBpm = 0;
  }

  return {
    durationSec,
    estimatedBpm,
    segmentVariance,
    bassRatio: totalBass / (totalAll + 1e-9),
    brightness: totalHigh / (totalAll + 1e-9),
    vector,
  };
}

function cosineSimilarity(a: Float32Array, b: Float32Array): number {
  const n = Math.min(a.length, b.length);
  let dot = 0;
  for (let i = 0; i < n; i++) dot += a[i] * b[i];
  return dot;
}

export async function analyzeFileForRecovery(file: File): Promise<AudioAnalysisFingerprint> {
  const [byteHash, isrc, recoveredTags] = await Promise.all([
    computeFastFileByteHash(file),
    scanFileForIsrc(file),
    readEmbeddedAudioTags(file).catch(() => ({})),
  ]);

  // Decode audio for acoustic fingerprint (only if file is <= 80MB so browser stays snappy)
  if (file.size <= 80 * 1024 * 1024) {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (AudioCtx) {
      const ctx = new AudioCtx();
      try {
        const arr = await file.arrayBuffer();
        const decoded = await ctx.decodeAudioData(arr.slice(0));
        const metrics = extractAcousticMetricsFromBuffer(decoded);
        return {
          byteHash,
          isrc,
          recoveredTags,
          ...metrics,
        };
      } catch {
        // Non-decodable or video-only fallback
      } finally {
        void ctx.close().catch(() => {});
      }
    }
  }

  return {
    byteHash,
    isrc,
    recoveredTags,
    durationSec: 0,
    estimatedBpm: 0,
    segmentVariance: 0,
    bassRatio: 0.35,
    brightness: 0.35,
    vector: new Float32Array(0),
  };
}

/**
 * Encodes a 12-second 8kHz mono 16-bit PCM WAV snippet (~192KB raw) from ~26% into the track
 * for fast, bandwidth-friendly external identification on /api/recovery/identify-track.
 */
export async function extractCompactWavSnippetBase64(file: File): Promise<string | null> {
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx || file.size > 90 * 1024 * 1024) return null;

  const ctx = new AudioCtx();
  try {
    const arr = await file.arrayBuffer();
    const decoded = await ctx.decodeAudioData(arr.slice(0));
    const targetRate = 8000;
    const clipSec = Math.min(12, Math.max(2, decoded.duration));
    const startSec = decoded.duration > 18 ? Math.min(decoded.duration - clipSec, decoded.duration * 0.26) : 0;

    const totalOutSamples = Math.floor(clipSec * targetRate);
    const offline = new OfflineAudioContext(1, totalOutSamples, targetRate);
    const src = offline.createBufferSource();
    src.buffer = decoded;
    src.connect(offline.destination);
    src.start(0, startSec, clipSec);
    const rendered = await offline.startRendering();
    const pcm = rendered.getChannelData(0);

    // Build 16-bit PCM WAV binary
    const dataBytes = pcm.length * 2;
    const wav = new ArrayBuffer(44 + dataBytes);
    const view = new DataView(wav);
    const writeStr = (off: number, str: string) => {
      for (let i = 0; i < str.length; i++) view.setUint8(off + i, str.charCodeAt(i));
    };
    writeStr(0, 'RIFF');
    view.setUint32(4, 36 + dataBytes, true);
    writeStr(8, 'WAVE');
    writeStr(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true); // PCM
    view.setUint16(22, 1, true); // mono
    view.setUint32(24, targetRate, true);
    view.setUint32(28, targetRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    writeStr(36, 'data');
    view.setUint32(40, dataBytes, true);

    let offset = 44;
    for (let i = 0; i < pcm.length; i++) {
      const clamped = Math.max(-1, Math.min(1, pcm[i]));
      view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
      offset += 2;
    }

    const bytes = new Uint8Array(wav);
    let binary = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
  } catch {
    return null;
  } finally {
    void ctx.close().catch(() => {});
  }
}

export interface CrawlProgress {
  phase: string;
  processed: number;
  total: number;
}

/**
 * Crawls the entire library for unnamed / randomly-named tracks, checks for exact & acoustic
 * duplicates among named library tracks, guards against sample libraries & beat collections,
 * and generates clean fallback labels (e.g. Various / Beats / Hip-Hop).
 */
export async function crawlLibraryForUnnamedDuplicates(
  catalog: Track[],
  resolveRawFile: (trackId: string) => Promise<File | null>,
  onProgress?: (progress: CrawlProgress) => void
): Promise<RecoveryCandidate[]> {
  const audioTracks = catalog.filter((t) => !isTrackImage(t));
  const suspects: Array<{ track: Track; reason: string }> = [];
  const namedTracks: Track[] = [];

  for (const t of audioTracks) {
    const check = inspectTrackNameSuspect(t);
    if (check.isSuspect) {
      suspects.push({ track: t, reason: check.reason });
    } else {
      namedTracks.push(t);
    }
  }

  if (suspects.length === 0) {
    onProgress?.({ phase: 'No unnamed or randomly-named tracks detected.', processed: 0, total: 0 });
    return [];
  }

  // Cache local file analyses so we never decode the same file twice during a crawl
  const analysisCache = new Map<string, AudioAnalysisFingerprint>();
  const getAnalysis = async (track: Track): Promise<AudioAnalysisFingerprint | null> => {
    if (analysisCache.has(track.id)) return analysisCache.get(track.id)!;
    if (track.sourceId !== 'local') return null;
    const file = await resolveRawFile(track.id);
    if (!file) return null;
    const res = await analyzeFileForRecovery(file);
    analysisCache.set(track.id, res);
    return res;
  };

  // Pre-hash local named tracks that share close durations with any suspect
  const hashToNamed = new Map<string, Track>();
  const suspectDurations = suspects.map((s) => s.track.durationSec || 0);
  const candidateNamedForHashing = namedTracks.filter((nt) => {
    if (nt.sourceId !== 'local') return false;
    const nd = nt.durationSec || 0;
    if (nd <= 0) return true;
    return suspectDurations.some((sd) => sd <= 0 || Math.abs(sd - nd) <= 3.5);
  });

  onProgress?.({
    phase: `Indexing ${candidateNamedForHashing.length} local reference tracks…`,
    processed: 0,
    total: suspects.length,
  });

  for (let i = 0; i < Math.min(candidateNamedForHashing.length, 140); i++) {
    const nt = candidateNamedForHashing[i];
    const file = await resolveRawFile(nt.id);
    if (!file) continue;
    const hash = await computeFastFileByteHash(file);
    if (hash && !hashToNamed.has(hash)) {
      hashToNamed.set(hash, nt);
    }
  }

  const results: RecoveryCandidate[] = [];

  for (let i = 0; i < suspects.length; i++) {
    const { track: suspect, reason: suspectReason } = suspects[i];
    onProgress?.({
      phase: `Analyzing "${suspect.title}" (${i + 1}/${suspects.length})…`,
      processed: i,
      total: suspects.length,
    });

    const analysis = await getAnalysis(suspect);
    const dur = analysis?.durationSec || suspect.durationSec || 0;
    const hints = detectSampleAndBeatHints(suspect, analysis ?? undefined);
    const generic = buildGenericLabel(
      hints.sampleLibraryDetected,
      hints.sampleLibraryName,
      hints.isBeatCollectionWarning,
      hints.detectedGenre,
      analysis?.estimatedBpm || 0,
      dur
    );

    let matchedTrack: Track | undefined;
    let matchConfidence = 0;
    let matchMethod: RecoveryCandidate['matchMethod'];

    // 1. Exact byte hash match against named library tracks (100% certain duplicate!)
    if (analysis?.byteHash && hashToNamed.has(analysis.byteHash)) {
      matchedTrack = hashToNamed.get(analysis.byteHash);
      matchConfidence = 99;
      matchMethod = 'exact-hash';
    }

    // 2. Embedded deep tag recovery (e.g., hidden ID3 title/artist that differs from random filename)
    if (
      !matchedTrack &&
      analysis?.recoveredTags?.title &&
      !isUntitledOrNumberedTrack({
        title: analysis.recoveredTags.title,
        artist: analysis.recoveredTags.artist || '',
      })
    ) {
      const recoveredTitleLower = analysis.recoveredTags.title.trim().toLowerCase();
      const matchingNamed = namedTracks.find(
        (nt) => nt.title.trim().toLowerCase() === recoveredTitleLower
      );
      if (matchingNamed) {
        matchedTrack = matchingNamed;
        matchConfidence = 95;
        matchMethod = 'embedded-tags';
      }
    }

    // 3. Acoustic fingerprint duplicate matching (only when duration >= 18s so short drum one-shots aren't mis-matched)
    if (!matchedTrack && analysis && analysis.vector.length > 0 && dur >= 18) {
      const durationPeers = namedTracks.filter((nt) => {
        const nd = nt.durationSec || 0;
        return nt.sourceId === 'local' && nd >= 18 && Math.abs(nd - dur) <= 2.5;
      });
      let bestSim = 0;
      let bestPeer: Track | undefined;
      for (const peer of durationPeers.slice(0, 12)) {
        const peerAnalysis = await getAnalysis(peer);
        if (!peerAnalysis || peerAnalysis.vector.length === 0) continue;
        const sim = cosineSimilarity(analysis.vector, peerAnalysis.vector);
        if (sim > bestSim) {
          bestSim = sim;
          bestPeer = peer;
        }
      }
      if (bestPeer && bestSim >= 0.88) {
        matchedTrack = bestPeer;
        matchConfidence = Math.min(97, Math.round(bestSim * 100));
        matchMethod = 'acoustic-fingerprint';
      }
    }

    // 4. Non-local duration + source-origin near-match fallback (lower confidence, prompts A/B ear check)
    if (!matchedTrack && dur >= 45 && !hints.sampleLibraryDetected) {
      const exactDurMatches = namedTracks.filter(
        (nt) =>
          nt.id !== suspect.id &&
          nt.durationSec &&
          Math.abs(nt.durationSec - dur) <= 0.6 &&
          (nt.bitrateKbps && suspect.bitrateKbps ? nt.bitrateKbps === suspect.bitrateKbps : true)
      );
      if (exactDurMatches.length === 1) {
        matchedTrack = exactDurMatches[0];
        matchConfidence = 72;
        matchMethod = 'duration-near';
      }
    }

    const kind: RecoveryKind = matchedTrack
      ? 'library-duplicate'
      : hints.sampleLibraryDetected
        ? 'sample-library'
        : hints.isBeatCollectionWarning
          ? 'beat-collection'
          : 'needs-external-id';

    const suggestedArtist = matchedTrack
      ? matchedTrack.artist
      : analysis?.recoveredTags?.artist && !hasUnknownOrGenericArtist(analysis.recoveredTags.artist)
        ? analysis.recoveredTags.artist
        : generic.artist;
    const suggestedAlbum = matchedTrack
      ? matchedTrack.album
      : analysis?.recoveredTags?.album || generic.album;
    const suggestedTitle = matchedTrack
      ? matchedTrack.title
      : analysis?.recoveredTags?.title &&
          !isUntitledOrNumberedTrack({
            title: analysis.recoveredTags.title,
            artist: suggestedArtist,
          })
        ? analysis.recoveredTags.title
        : generic.title;

    results.push({
      suspect,
      suspectReason,
      kind,
      matchedTrack,
      matchConfidence,
      matchMethod,
      isBeatCollectionWarning: hints.isBeatCollectionWarning && !matchedTrack,
      sampleLibraryDetected: hints.sampleLibraryDetected && !matchedTrack,
      sampleLibraryName: hints.sampleLibraryName,
      detectedGenre: hints.detectedGenre,
      estimatedBpm: analysis?.estimatedBpm || 0,
      segmentVariance: analysis?.segmentVariance || 0,
      isrcHint: analysis?.isrc,
      suggestedArtist,
      suggestedAlbum,
      suggestedTitle,
      suggestedGenre: matchedTrack?.genre || generic.genre,
    });
  }

  // Sort: Library Duplicates first (highest confidence), then Beats/Samples, then Needs External ID
  const orderWeight: Record<RecoveryKind, number> = {
    'library-duplicate': 0,
    'sample-library': 1,
    'beat-collection': 2,
    'needs-external-id': 3,
  };
  results.sort((a, b) => {
    const diff = orderWeight[a.kind] - orderWeight[b.kind];
    if (diff !== 0) return diff;
    return b.matchConfidence - a.matchConfidence;
  });

  onProgress?.({
    phase: `Finished scanning ${suspects.length} tracks.`,
    processed: suspects.length,
    total: suspects.length,
  });

  return results;
}

/**
 * Calls server-side /api/recovery/identify-track with a compact 12-second WAV snippet
 * and acoustic telemetry to determine if the track is a published song (verified in
 * MusicBrainz / iTunes) or a sample library / beat collection.
 */
export async function identifyTrackExternally(
  candidate: RecoveryCandidate,
  resolveRawFile: (trackId: string) => Promise<File | null>
): Promise<ExternalIdResult> {
  let audioBase64 = '';
  if (candidate.suspect.sourceId === 'local') {
    const file = await resolveRawFile(candidate.suspect.id);
    if (file) {
      const encoded = await extractCompactWavSnippetBase64(file);
      if (encoded) audioBase64 = encoded;
    }
  }

  const res = await fetch('/api/recovery/identify-track', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      audioBase64: audioBase64 || undefined,
      mimeType: 'audio/wav',
      filename: candidate.suspect.title,
      folderPath: candidate.suspect.sourceOrigin || candidate.suspect.album || '',
      durationSec: candidate.suspect.durationSec || 0,
      estimatedBpm: candidate.estimatedBpm || 0,
      segmentVariance: candidate.segmentVariance || 0,
      isrcHint: candidate.isrcHint || '',
      detectedPackHint: candidate.sampleLibraryName || '',
      localGenreGuess: candidate.detectedGenre || '',
    }),
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || 'External track identification failed.');
  }
  return data as ExternalIdResult;
}
