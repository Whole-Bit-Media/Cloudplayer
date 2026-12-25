import {
  CANONICAL_BONES,
  type CanonicalBoneName,
  type CanonicalPoseFrame,
  type SkeletonFamily,
} from './skeletonRetargeter';
import {
  resolveTrackSonicClassification,
  type SpecificSonicTrackType,
} from '../audio/sonicClassifier';
import type { Track } from '../sources/types';

export type DanceCaptureKind = 'dance' | 'idle';
export type DanceCaptureSource = 'built-in' | 'extracted-fbx' | 'imported-json';
export type DanceEnergyLevel = 'chill' | 'groove' | 'peak';

export interface DanceCaptureRecord {
  id: string;
  name: string;
  kind: DanceCaptureKind;
  style: string;
  description: string;
  genres: SpecificSonicTrackType[];
  nativeBpm: number;
  /** Number of musical beats covered by one 0..1 loop cycle */
  beatsPerLoop: number;
  energy: DanceEnergyLevel;
  source: DanceCaptureSource;
  originSkeleton: SkeletonFamily;
  sourceFileName?: string;
  createdAt: number;
  frames: CanonicalPoseFrame[];
}

export interface CanonicalPoseBuffer {
  hipsOffset: [number, number, number];
  bones: Record<CanonicalBoneName, [number, number, number]>;
}

export interface TrackDanceContext {
  isDanceGenre: boolean;
  sonicType: SpecificSonicTrackType;
  genreLabel: string;
  effectiveBpm: number;
  energyHint: DanceEnergyLevel;
  reason: string;
}

export interface SongDanceRoutine {
  songKey: string;
  isDanceGenre: boolean;
  genreLabel: string;
  songBpm: number;
  /** Ordered sequence of 3-4 dance captures blended over the course of the song */
  danceSet: DanceCaptureRecord[];
  /** Paired casual idle capture(s) used for non-dance genres or paused state */
  idleSet: DanceCaptureRecord[];
  /** Number of beats each dance pattern holds before crossfading to the next */
  beatsPerPattern: number;
  /** Crossfade window length in beats */
  crossfadeBeats: number;
}

const TWO_PI = Math.PI * 2;
const BUILTIN_FRAME_COUNT = 32;

type FrameGenerator = (phase01: number) => CanonicalPoseFrame;

function buildFrames(gen: FrameGenerator, count = BUILTIN_FRAME_COUNT): CanonicalPoseFrame[] {
  const frames: CanonicalPoseFrame[] = [];
  for (let i = 0; i < count; i++) {
    const t = i / count;
    frames.push(gen(t));
  }
  return frames;
}

/**
 * Built-in Dance & Casual Idle Motion Capture Database (14 multi-bone loops).
 * Every capture is authored in canonical 19-bone humanoid space (radians relative to rest)
 * so it retargets cleanly onto Mixamo, Unreal Engine (UE4/UE5), VRM 0.x/1.0, Rigify,
 * GLB/GLTF/DAE rigs, and the built-in Stylized House Pack.
 */
export const BUILTIN_DANCE_CAPTURES: DanceCaptureRecord[] = [
  // 1. Chicago House Jack (124 BPM, 4 beats)
  {
    id: 'builtin-house-jack',
    name: 'Chicago House Jack',
    kind: 'dance',
    style: 'House',
    description: 'Four-on-the-floor torso jacking wave with elastic knee groove and relaxed hand bounce.',
    genres: ['electronic', 'pop-world'],
    nativeBpm: 124,
    beatsPerLoop: 4,
    energy: 'groove',
    source: 'built-in',
    originSkeleton: 'humanoid',
    createdAt: 1734500000000,
    frames: buildFrames((t) => {
      const b1 = t * TWO_PI; // 4-beat bar
      const b4 = t * TWO_PI * 4; // every beat
      const b2 = t * TWO_PI * 2; // every 2 beats
      const bounce = (1 - Math.cos(b4)) * 0.5;
      const sway = Math.sin(b1);
      const jack = Math.sin(b4 - 0.55);
      return {
        t,
        hipsOffset: [sway * 0.055, -bounce * 0.068, Math.sin(b4) * 0.018],
        bones: {
          hips: [jack * 0.07, sway * 0.14, sway * 0.08],
          spine: [jack * 0.12, -sway * 0.06, -sway * 0.05],
          chest: [-jack * 0.14 + 0.04, Math.sin(b2) * 0.12, sway * 0.06],
          neck: [-jack * 0.06, -sway * 0.08, 0],
          head: [bounce * 0.12 - 0.03, Math.sin(b1 + 0.4) * 0.11, -sway * 0.06],
          leftShoulder: [0, 0, bounce * 0.08],
          rightShoulder: [0, 0, -bounce * 0.08],
          leftUpperArm: [-0.22 + Math.sin(b2) * 0.24, 0.12, 0.18 + sway * 0.12],
          leftLowerArm: [-0.72 - bounce * 0.22, 0.25, 0.12],
          rightUpperArm: [-0.22 - Math.sin(b2) * 0.24, -0.12, -0.18 + sway * 0.12],
          rightLowerArm: [-0.72 - bounce * 0.22, -0.25, -0.12],
          leftUpperLeg: [-bounce * 0.34 + Math.max(0, sway) * 0.08, 0, -sway * 0.06],
          leftLowerLeg: [bounce * 0.66, 0, 0],
          leftFoot: [-bounce * 0.24, 0, 0],
          rightUpperLeg: [-bounce * 0.34 + Math.max(0, -sway) * 0.08, 0, -sway * 0.06],
          rightLowerLeg: [bounce * 0.66, 0, 0],
          rightFoot: [-bounce * 0.24, 0, 0],
        },
      };
    }),
  },

  // 2. Boom-Bap Two-Step (94 BPM, 4 beats)
  {
    id: 'builtin-hiphop-twostep',
    name: 'Boom-Bap Two-Step',
    kind: 'dance',
    style: 'Hip-Hop',
    description: 'Grounded lateral two-step weight shift with heavy snare nod and low-slung shoulder pocket.',
    genres: ['hiphop', 'rnb-jazz'],
    nativeBpm: 94,
    beatsPerLoop: 4,
    energy: 'groove',
    source: 'built-in',
    originSkeleton: 'mixamo',
    createdAt: 1734500001000,
    frames: buildFrames((t) => {
      const b1 = t * TWO_PI;
      const b2 = t * TWO_PI * 2;
      const b4 = t * TWO_PI * 4;
      const step = Math.sin(b1);
      const dip = (1 - Math.cos(b2)) * 0.5;
      const snare = Math.pow(Math.max(0, Math.sin(b2 - Math.PI * 0.45)), 2);
      return {
        t,
        hipsOffset: [step * 0.09, -dip * 0.075, 0.015 * Math.cos(b2)],
        bones: {
          hips: [0.06 + dip * 0.05, step * 0.18, step * 0.09],
          spine: [0.08 + snare * 0.09, -step * 0.08, -step * 0.08],
          chest: [0.04 + snare * 0.08, step * 0.16, -step * 0.06],
          neck: [snare * 0.09, -step * 0.1, 0],
          head: [0.05 + snare * 0.2 + Math.sin(b4) * 0.04, -step * 0.12, step * 0.07],
          leftShoulder: [0, 0, Math.max(0, step) * 0.12 + snare * 0.08],
          rightShoulder: [0, 0, -Math.max(0, -step) * 0.12 - snare * 0.08],
          leftUpperArm: [-0.28 + step * 0.28, 0.15, 0.22 + dip * 0.08],
          leftLowerArm: [-0.88 - snare * 0.25, 0.32, 0.1],
          rightUpperArm: [-0.28 - step * 0.28, -0.15, -0.22 - dip * 0.08],
          rightLowerArm: [-0.88 - snare * 0.25, -0.32, -0.1],
          leftUpperLeg: [-dip * 0.36 - Math.max(0, -step) * 0.16, 0, -0.06 - step * 0.08],
          leftLowerLeg: [dip * 0.72 + Math.max(0, -step) * 0.24, 0, 0],
          leftFoot: [-dip * 0.28, 0, 0],
          rightUpperLeg: [-dip * 0.36 - Math.max(0, step) * 0.16, 0, 0.06 - step * 0.08],
          rightLowerLeg: [dip * 0.72 + Math.max(0, step) * 0.24, 0, 0],
          rightFoot: [-dip * 0.28, 0, 0],
        },
      };
    }),
  },

  // 3. Berlin Techno Drive (132 BPM, 4 beats)
  {
    id: 'builtin-techno-drive',
    name: 'Berlin Techno Drive',
    kind: 'dance',
    style: 'Techno',
    description: 'Tight industrial downbeat drive with crisp alternating shoulder pump and locked torso poise.',
    genres: ['electronic'],
    nativeBpm: 132,
    beatsPerLoop: 4,
    energy: 'peak',
    source: 'built-in',
    originSkeleton: 'unreal',
    createdAt: 1734500002000,
    frames: buildFrames((t) => {
      const b2 = t * TWO_PI * 2;
      const b4 = t * TWO_PI * 4;
      const kick = Math.pow(Math.max(0, Math.cos(b4)), 2);
      const alt = Math.sin(b2);
      return {
        t,
        hipsOffset: [alt * 0.025, -kick * 0.055, kick * 0.014],
        bones: {
          hips: [kick * 0.05, alt * 0.12, alt * 0.04],
          spine: [0.06 + kick * 0.07, -alt * 0.09, -alt * 0.03],
          chest: [kick * 0.08, alt * 0.15, alt * 0.04],
          neck: [kick * 0.06, -alt * 0.06, 0],
          head: [0.04 + kick * 0.16, -alt * 0.08, alt * 0.04],
          leftShoulder: [0, 0, alt * 0.1 + kick * 0.06],
          rightShoulder: [0, 0, alt * 0.1 - kick * 0.06],
          leftUpperArm: [-0.32 + alt * 0.26, 0.08, 0.16],
          leftLowerArm: [-0.95 - kick * 0.2, 0.18, 0.08],
          rightUpperArm: [-0.32 - alt * 0.26, -0.08, -0.16],
          rightLowerArm: [-0.95 - kick * 0.2, -0.18, -0.08],
          leftUpperLeg: [-kick * 0.28 + Math.max(0, alt) * 0.1, 0, -0.04],
          leftLowerLeg: [kick * 0.56, 0, 0],
          leftFoot: [-kick * 0.22, 0, 0],
          rightUpperLeg: [-kick * 0.28 + Math.max(0, -alt) * 0.1, 0, 0.04],
          rightLowerLeg: [kick * 0.56, 0, 0],
          rightFoot: [-kick * 0.22, 0, 0],
        },
      };
    }),
  },

  // 4. Disco Funk Strut (116 BPM, 8 beats)
  {
    id: 'builtin-funk-strut',
    name: 'Disco Funk Strut',
    kind: 'dance',
    style: 'Funk / Disco',
    description: 'Figure-eight hip groove with expressive alternating arm swings and upbeat chest pop.',
    genres: ['rnb-jazz', 'pop-world', 'electronic'],
    nativeBpm: 116,
    beatsPerLoop: 8,
    energy: 'groove',
    source: 'built-in',
    originSkeleton: 'mixamo',
    createdAt: 1734500003000,
    frames: buildFrames((t) => {
      const bar = t * TWO_PI; // 8 beats
      const half = t * TWO_PI * 2; // 4 beats
      const beat = t * TWO_PI * 4; // every 2 beats
      const hipX = Math.sin(half);
      const pop = (1 - Math.cos(beat)) * 0.5;
      return {
        t,
        hipsOffset: [hipX * 0.08, -pop * 0.055, Math.sin(beat) * 0.02],
        bones: {
          hips: [0.03 * Math.sin(beat), hipX * 0.22, hipX * 0.14],
          spine: [-0.04 + pop * 0.06, -hipX * 0.12, -hipX * 0.1],
          chest: [-pop * 0.09, Math.sin(bar) * 0.24, hipX * 0.08],
          neck: [0, -Math.sin(bar) * 0.12, 0],
          head: [pop * 0.1, Math.sin(half + 0.3) * 0.16, -hipX * 0.08],
          leftShoulder: [0, 0, Math.sin(bar) * 0.14],
          rightShoulder: [0, 0, Math.sin(bar) * 0.14],
          leftUpperArm: [-0.45 + Math.sin(bar) * 0.48, 0.22, 0.35 + Math.cos(half) * 0.18],
          leftLowerArm: [-0.78 - Math.sin(beat) * 0.24, 0.35, 0.15],
          rightUpperArm: [-0.45 - Math.sin(bar) * 0.48, -0.22, -0.35 - Math.cos(half) * 0.18],
          rightLowerArm: [-0.78 + Math.sin(beat) * 0.24, -0.35, -0.15],
          leftUpperLeg: [-pop * 0.3 + Math.sin(half) * 0.14, 0, -hipX * 0.09],
          leftLowerLeg: [pop * 0.62, 0, 0],
          leftFoot: [-pop * 0.22, 0, 0],
          rightUpperLeg: [-pop * 0.3 - Math.sin(half) * 0.14, 0, -hipX * 0.09],
          rightLowerLeg: [pop * 0.62, 0, 0],
          rightFoot: [-pop * 0.22, 0, 0],
        },
      };
    }),
  },

  // 5. Afrobeat / Latin Wave (108 BPM, 4 beats)
  {
    id: 'builtin-afro-wave',
    name: 'Afrobeat / Latin Wave',
    kind: 'dance',
    style: 'Afrobeat / Latin',
    description: 'Syncopated hip isolations with flowing torso counter-rotation and fluid arm waves.',
    genres: ['pop-world', 'rnb-jazz'],
    nativeBpm: 108,
    beatsPerLoop: 4,
    energy: 'groove',
    source: 'built-in',
    originSkeleton: 'humanoid',
    createdAt: 1734500004000,
    frames: buildFrames((t) => {
      const b1 = t * TWO_PI;
      const b2 = t * TWO_PI * 2;
      const b4 = t * TWO_PI * 4;
      const wave = Math.sin(b1);
      const syncop = Math.sin(b2 + 0.65);
      const dip = (1 - Math.cos(b4)) * 0.45;
      return {
        t,
        hipsOffset: [wave * 0.095, -dip * 0.06, Math.cos(b2) * 0.022],
        bones: {
          hips: [0.05 * Math.cos(b2), wave * 0.26, wave * 0.16],
          spine: [0.06 * Math.sin(b2), -wave * 0.16, -wave * 0.12],
          chest: [-0.05 * Math.sin(b2), syncop * 0.2, wave * 0.08],
          neck: [0, -syncop * 0.1, 0],
          head: [dip * 0.09, wave * 0.12, -wave * 0.09],
          leftShoulder: [0, 0, Math.sin(b2) * 0.15],
          rightShoulder: [0, 0, Math.sin(b2) * 0.15],
          leftUpperArm: [-0.36 + Math.sin(b1 + 0.5) * 0.34, 0.2, 0.34 + Math.cos(b2) * 0.16],
          leftLowerArm: [-0.66 - Math.sin(b2) * 0.26, 0.3, 0.14],
          rightUpperArm: [-0.36 - Math.sin(b1 + 0.5) * 0.34, -0.2, -0.34 + Math.cos(b2) * 0.16],
          rightLowerArm: [-0.66 + Math.sin(b2) * 0.26, -0.3, -0.14],
          leftUpperLeg: [-dip * 0.32 + Math.max(0, -wave) * 0.18, 0, -wave * 0.1],
          leftLowerLeg: [dip * 0.64 + Math.max(0, -wave) * 0.22, 0, 0],
          leftFoot: [-dip * 0.24, 0, 0],
          rightUpperLeg: [-dip * 0.32 + Math.max(0, wave) * 0.18, 0, -wave * 0.1],
          rightLowerLeg: [dip * 0.64 + Math.max(0, wave) * 0.22, 0, 0],
          rightFoot: [-dip * 0.24, 0, 0],
        },
      };
    }),
  },

  // 6. 808 Trap Bounce (140 BPM / half-time feel, 4 beats)
  {
    id: 'builtin-trap-bounce',
    name: '808 Trap Bounce',
    kind: 'dance',
    style: 'Trap / 808',
    description: 'Deep half-time sub-bass bounce with heavy shoulder lean and rhythmic forearm pulse.',
    genres: ['hiphop'],
    nativeBpm: 140,
    beatsPerLoop: 4,
    energy: 'peak',
    source: 'built-in',
    originSkeleton: 'mixamo',
    createdAt: 1734500005000,
    frames: buildFrames((t) => {
      const b1 = t * TWO_PI;
      const b2 = t * TWO_PI * 2;
      const drop = Math.pow((1 - Math.cos(b2)) * 0.5, 1.3);
      const lean = Math.sin(b1);
      return {
        t,
        hipsOffset: [lean * 0.06, -drop * 0.095, 0.02 * drop],
        bones: {
          hips: [0.08 + drop * 0.08, lean * 0.16, lean * 0.09],
          spine: [0.1 + drop * 0.1, -lean * 0.06, -lean * 0.09],
          chest: [0.06 + drop * 0.08, lean * 0.14, lean * 0.05],
          neck: [drop * 0.08, -lean * 0.08, 0],
          head: [0.08 + drop * 0.24, -lean * 0.1, lean * 0.06],
          leftShoulder: [0, 0, drop * 0.12 + lean * 0.08],
          rightShoulder: [0, 0, -drop * 0.12 + lean * 0.08],
          leftUpperArm: [-0.42 - drop * 0.16 + lean * 0.16, 0.22, 0.24],
          leftLowerArm: [-1.02 - drop * 0.26, 0.36, 0.08],
          rightUpperArm: [-0.42 - drop * 0.16 - lean * 0.16, -0.22, -0.24],
          rightLowerArm: [-1.02 - drop * 0.26, -0.36, -0.08],
          leftUpperLeg: [-drop * 0.44, 0, -0.08],
          leftLowerLeg: [drop * 0.86, 0, 0],
          leftFoot: [-drop * 0.32, 0, 0],
          rightUpperLeg: [-drop * 0.44, 0, 0.08],
          rightLowerLeg: [drop * 0.86, 0, 0],
          rightFoot: [-drop * 0.32, 0, 0],
        },
      };
    }),
  },

  // 7. Liquid DnB Skank (172 BPM, 8 beats)
  {
    id: 'builtin-liquid-dnb',
    name: 'Liquid DnB Skank',
    kind: 'dance',
    style: 'Drum & Bass',
    description: 'Agile half-time footwork bounce with sweeping open-arm counter-balance and swift pivots.',
    genres: ['electronic'],
    nativeBpm: 172,
    beatsPerLoop: 8,
    energy: 'peak',
    source: 'built-in',
    originSkeleton: 'unreal',
    createdAt: 1734500006000,
    frames: buildFrames((t) => {
      const b1 = t * TWO_PI; // 8 beats
      const b2 = t * TWO_PI * 2; // 4 beats
      const b4 = t * TWO_PI * 4; // 2 beats
      const skank = Math.sin(b2);
      const lift = (1 - Math.cos(b4)) * 0.5;
      return {
        t,
        hipsOffset: [skank * 0.085, -lift * 0.072, Math.sin(b2) * 0.025],
        bones: {
          hips: [0.04, skank * 0.25, skank * 0.1],
          spine: [0.06, -skank * 0.12, -skank * 0.08],
          chest: [-0.03 + lift * 0.06, Math.sin(b1) * 0.22, skank * 0.07],
          neck: [0, -Math.sin(b1) * 0.1, 0],
          head: [lift * 0.14, -skank * 0.14, -skank * 0.06],
          leftShoulder: [0, 0, skank * 0.12],
          rightShoulder: [0, 0, skank * 0.12],
          leftUpperArm: [-0.38 + Math.sin(b2) * 0.44, 0.18, 0.38 + lift * 0.14],
          leftLowerArm: [-0.74 - lift * 0.28, 0.28, 0.1],
          rightUpperArm: [-0.38 - Math.sin(b2) * 0.44, -0.18, -0.38 - lift * 0.14],
          rightLowerArm: [-0.74 - lift * 0.28, -0.28, -0.1],
          leftUpperLeg: [-lift * 0.36 - Math.max(0, skank) * 0.28, 0, -0.07],
          leftLowerLeg: [lift * 0.72 + Math.max(0, skank) * 0.44, 0, 0],
          leftFoot: [-lift * 0.26, 0, 0],
          rightUpperLeg: [-lift * 0.36 - Math.max(0, -skank) * 0.28, 0, 0.07],
          rightLowerLeg: [lift * 0.72 + Math.max(0, -skank) * 0.44, 0, 0],
          rightFoot: [-lift * 0.26, 0, 0],
        },
      };
    }),
  },

  // 8. Electro Shuffle Cut (126 BPM, 8 beats)
  {
    id: 'builtin-club-shuffle',
    name: 'Electro Shuffle Cut',
    kind: 'dance',
    style: 'Shuffle / EDM',
    description: 'High-energy cutting-shapes footwork cadence with alternating knee lifts and athletic arm swing.',
    genres: ['electronic', 'pop-world'],
    nativeBpm: 126,
    beatsPerLoop: 8,
    energy: 'peak',
    source: 'built-in',
    originSkeleton: 'mixamo',
    createdAt: 1734500007000,
    frames: buildFrames((t) => {
      const b2 = t * TWO_PI * 2;
      const b4 = t * TWO_PI * 4;
      const side = Math.sin(b2);
      const bounce = (1 - Math.cos(b4)) * 0.5;
      const leftKick = Math.max(0, Math.sin(b2));
      const rightKick = Math.max(0, -Math.sin(b2));
      return {
        t,
        hipsOffset: [side * 0.095, -bounce * 0.06 + (leftKick + rightKick) * 0.025, Math.cos(b4) * 0.02],
        bones: {
          hips: [0.04, side * 0.24, side * 0.11],
          spine: [0.05, -side * 0.14, -side * 0.08],
          chest: [-0.02, -side * 0.18, side * 0.06],
          neck: [0, side * 0.12, 0],
          head: [bounce * 0.11, side * 0.1, -side * 0.05],
          leftShoulder: [0, 0, rightKick * 0.14],
          rightShoulder: [0, 0, -leftKick * 0.14],
          leftUpperArm: [-0.35 + rightKick * 0.52 - leftKick * 0.25, 0.16, 0.34],
          leftLowerArm: [-0.82 - bounce * 0.2, 0.24, 0.1],
          rightUpperArm: [-0.35 + leftKick * 0.52 - rightKick * 0.25, -0.16, -0.34],
          rightLowerArm: [-0.82 - bounce * 0.2, -0.24, -0.1],
          leftUpperLeg: [-bounce * 0.24 - leftKick * 0.42, 0, -0.06 - side * 0.07],
          leftLowerLeg: [bounce * 0.48 + leftKick * 0.72, 0, 0],
          leftFoot: [-bounce * 0.2 - leftKick * 0.2, 0, 0],
          rightUpperLeg: [-bounce * 0.24 - rightKick * 0.42, 0, 0.06 - side * 0.07],
          rightLowerLeg: [bounce * 0.48 + rightKick * 0.72, 0, 0],
          rightFoot: [-bounce * 0.2 - rightKick * 0.2, 0, 0],
        },
      };
    }),
  },

  // 9. Neo-Soul Pocket (88 BPM, 4 beats)
  {
    id: 'builtin-neosoul-pocket',
    name: 'Neo-Soul Pocket',
    kind: 'dance',
    style: 'Neo-Soul / R&B',
    description: 'Velvety behind-the-beat sway with smooth chest roll and subtle finger-snap groove.',
    genres: ['rnb-jazz', 'chill'],
    nativeBpm: 88,
    beatsPerLoop: 4,
    energy: 'chill',
    source: 'built-in',
    originSkeleton: 'vrm',
    createdAt: 1734500008000,
    frames: buildFrames((t) => {
      const b1 = t * TWO_PI;
      const b2 = t * TWO_PI * 2;
      const sway = Math.sin(b1);
      const roll = Math.sin(b2 - 0.3);
      const dip = (1 - Math.cos(b2)) * 0.35;
      return {
        t,
        hipsOffset: [sway * 0.065, -dip * 0.042, Math.cos(b1) * 0.012],
        bones: {
          hips: [roll * 0.04, sway * 0.15, sway * 0.1],
          spine: [-roll * 0.04, -sway * 0.06, -sway * 0.08],
          chest: [roll * 0.07, sway * 0.1, sway * 0.05],
          neck: [0, -sway * 0.07, -sway * 0.04],
          head: [dip * 0.1 + 0.02, sway * 0.14, sway * 0.08],
          leftShoulder: [0, 0, sway * 0.08],
          rightShoulder: [0, 0, sway * 0.08],
          leftUpperArm: [-0.22 + sway * 0.14, 0.12, 0.18 + dip * 0.06],
          leftLowerArm: [-0.62 - dip * 0.18, 0.24, 0.1],
          rightUpperArm: [-0.22 - sway * 0.14, -0.12, -0.18 - dip * 0.06],
          rightLowerArm: [-0.62 - dip * 0.18, -0.24, -0.1],
          leftUpperLeg: [-dip * 0.24, 0, -sway * 0.06],
          leftLowerLeg: [dip * 0.48, 0, 0],
          leftFoot: [-dip * 0.18, 0, 0],
          rightUpperLeg: [-dip * 0.24, 0, -sway * 0.06],
          rightLowerLeg: [dip * 0.48, 0, 0],
          rightFoot: [-dip * 0.18, 0, 0],
        },
      };
    }),
  },

  // 10. Festival Anthem Groove (120 BPM, 4 beats)
  {
    id: 'builtin-festival-groove',
    name: 'Festival Anthem Groove',
    kind: 'dance',
    style: 'Indie / Pop Dance',
    description: 'Upbeat chorus bounce with alternating fist-pump cadence and energized shoulder twist.',
    genres: ['rock-indie', 'pop-world', 'electronic'],
    nativeBpm: 120,
    beatsPerLoop: 4,
    energy: 'groove',
    source: 'built-in',
    originSkeleton: 'humanoid',
    createdAt: 1734500009000,
    frames: buildFrames((t) => {
      const b1 = t * TWO_PI;
      const b2 = t * TWO_PI * 2;
      const b4 = t * TWO_PI * 4;
      const pulse = (1 - Math.cos(b4)) * 0.5;
      const twist = Math.sin(b1);
      return {
        t,
        hipsOffset: [twist * 0.05, -pulse * 0.062, 0],
        bones: {
          hips: [pulse * 0.05, twist * 0.16, twist * 0.07],
          spine: [pulse * 0.06, -twist * 0.08, -twist * 0.05],
          chest: [-pulse * 0.06, Math.sin(b2) * 0.14, twist * 0.05],
          neck: [pulse * 0.05, -twist * 0.06, 0],
          head: [pulse * 0.16, twist * 0.12, -twist * 0.05],
          leftShoulder: [0, 0, pulse * 0.1],
          rightShoulder: [0, 0, -pulse * 0.1],
          leftUpperArm: [-0.42 - pulse * 0.22 + twist * 0.18, 0.15, 0.28],
          leftLowerArm: [-0.9 - pulse * 0.22, 0.22, 0.08],
          rightUpperArm: [-0.42 - pulse * 0.22 - twist * 0.18, -0.15, -0.28],
          rightLowerArm: [-0.9 - pulse * 0.22, -0.22, -0.08],
          leftUpperLeg: [-pulse * 0.3, 0, -0.05],
          leftLowerLeg: [pulse * 0.6, 0, 0],
          leftFoot: [-pulse * 0.22, 0, 0],
          rightUpperLeg: [-pulse * 0.3, 0, 0.05],
          rightLowerLeg: [pulse * 0.6, 0, 0],
          rightFoot: [-pulse * 0.22, 0, 0],
        },
      };
    }),
  },

  // ==================== CASUAL IDLE PATTERNS (4) ====================

  // 11. Casual Lounge Stance
  {
    id: 'builtin-idle-lounge',
    name: 'Casual Lounge Stance',
    kind: 'idle',
    style: 'Casual Idle',
    description: 'Relaxed asymmetric hip shift with calm breathing and natural gaze drift for non-dance tracks.',
    genres: ['ambient', 'chill', 'acoustic-classical', 'spoken'],
    nativeBpm: 72,
    beatsPerLoop: 8,
    energy: 'chill',
    source: 'built-in',
    originSkeleton: 'humanoid',
    createdAt: 1734500010000,
    frames: buildFrames((t) => {
      const slow = t * TWO_PI;
      const breath = Math.sin(slow * 2);
      const shift = Math.sin(slow);
      return {
        t,
        hipsOffset: [shift * 0.022, breath * 0.006, 0],
        bones: {
          hips: [0.015, shift * 0.05, shift * 0.035],
          spine: [-0.01 + breath * 0.022, -shift * 0.03, -shift * 0.028],
          chest: [breath * 0.025, shift * 0.04, 0],
          neck: [-breath * 0.012, Math.sin(slow + 0.8) * 0.06, 0],
          head: [0.02 + Math.sin(slow * 2 + 0.4) * 0.03, Math.sin(slow + 1.1) * 0.11, shift * 0.03],
          leftShoulder: [0, 0, breath * 0.025],
          rightShoulder: [0, 0, -breath * 0.025],
          leftUpperArm: [-0.05 + breath * 0.03, 0.04, 0.09 + shift * 0.02],
          leftLowerArm: [-0.26 - breath * 0.04, 0.12, 0.04],
          rightUpperArm: [-0.06 - breath * 0.02, -0.04, -0.09 + shift * 0.02],
          rightLowerArm: [-0.24 - breath * 0.04, -0.12, -0.04],
          leftUpperLeg: [-0.03 - Math.max(0, shift) * 0.03, 0, -0.03],
          leftLowerLeg: [0.06 + Math.max(0, shift) * 0.06, 0, 0],
          rightUpperLeg: [-0.03 - Math.max(0, -shift) * 0.03, 0, 0.03],
          rightLowerLeg: [0.06 + Math.max(0, -shift) * 0.06, 0, 0],
        },
      };
    }),
  },

  // 12. Ambient Deep Breath
  {
    id: 'builtin-idle-ambient',
    name: 'Ambient Deep Breath',
    kind: 'idle',
    style: 'Ambient Idle',
    description: 'Serene slow diaphragm expansion and poised stillness for ambient, drone, and classical scores.',
    genres: ['ambient', 'acoustic-classical'],
    nativeBpm: 60,
    beatsPerLoop: 8,
    energy: 'chill',
    source: 'built-in',
    originSkeleton: 'vrm',
    createdAt: 1734500011000,
    frames: buildFrames((t) => {
      const slow = t * TWO_PI;
      const breath = Math.sin(slow);
      const sway = Math.cos(slow) * 0.5;
      return {
        t,
        hipsOffset: [sway * 0.012, breath * 0.008, 0],
        bones: {
          hips: [0, sway * 0.03, sway * 0.02],
          spine: [breath * 0.032, 0, -sway * 0.018],
          chest: [breath * 0.038, 0, 0],
          neck: [-breath * 0.018, Math.sin(slow + 0.5) * 0.04, 0],
          head: [-0.02 + breath * 0.035, Math.sin(slow + 0.9) * 0.07, sway * 0.025],
          leftShoulder: [0, 0, breath * 0.035],
          rightShoulder: [0, 0, -breath * 0.035],
          leftUpperArm: [-0.04, 0.03, 0.07 + breath * 0.025],
          leftLowerArm: [-0.2, 0.08, 0.03],
          rightUpperArm: [-0.04, -0.03, -0.07 - breath * 0.025],
          rightLowerArm: [-0.2, -0.08, -0.03],
          leftUpperLeg: [-0.02, 0, -0.02],
          leftLowerLeg: [0.04, 0, 0],
          rightUpperLeg: [-0.02, 0, 0.02],
          rightLowerLeg: [0.04, 0, 0],
        },
      };
    }),
  },

  // 13. Chill Headphone Listen
  {
    id: 'builtin-idle-headphone',
    name: 'Chill Headphone Sway',
    kind: 'idle',
    style: 'Chill Idle',
    description: 'Gentle meditative sway and subtle head nod for lo-fi beats, jazz, and quiet acoustic sets.',
    genres: ['chill', 'rnb-jazz', 'acoustic-classical'],
    nativeBpm: 78,
    beatsPerLoop: 8,
    energy: 'chill',
    source: 'built-in',
    originSkeleton: 'mixamo',
    createdAt: 1734500012000,
    frames: buildFrames((t) => {
      const s1 = t * TWO_PI;
      const s2 = t * TWO_PI * 2;
      const sway = Math.sin(s1);
      const nod = (1 - Math.cos(s2)) * 0.5;
      return {
        t,
        hipsOffset: [sway * 0.032, -nod * 0.014, 0],
        bones: {
          hips: [0.01, sway * 0.06, sway * 0.045],
          spine: [0.02, -sway * 0.03, -sway * 0.035],
          chest: [nod * 0.025, sway * 0.05, 0],
          neck: [nod * 0.02, -sway * 0.04, 0],
          head: [0.03 + nod * 0.08, Math.sin(s1 + 0.5) * 0.08, sway * 0.05],
          leftShoulder: [0, 0, sway * 0.03],
          rightShoulder: [0, 0, sway * 0.03],
          leftUpperArm: [-0.09 + sway * 0.05, 0.05, 0.11],
          leftLowerArm: [-0.36 - nod * 0.05, 0.15, 0.05],
          rightUpperArm: [-0.09 - sway * 0.05, -0.05, -0.11],
          rightLowerArm: [-0.36 - nod * 0.05, -0.15, -0.05],
          leftUpperLeg: [-nod * 0.07, 0, -0.03],
          leftLowerLeg: [nod * 0.14, 0, 0],
          rightUpperLeg: [-nod * 0.07, 0, 0.03],
          rightLowerLeg: [nod * 0.14, 0, 0],
        },
      };
    }),
  },

  // 14. Studio Stand-By
  {
    id: 'builtin-idle-studio',
    name: 'Studio Stand-By',
    kind: 'idle',
    style: 'Neutral Idle',
    description: 'Balanced conversational listening posture for podcasts, spoken word, and paused playback.',
    genres: ['spoken', 'ambient', 'acoustic-classical'],
    nativeBpm: 66,
    beatsPerLoop: 8,
    energy: 'chill',
    source: 'built-in',
    originSkeleton: 'unreal',
    createdAt: 1734500013000,
    frames: buildFrames((t) => {
      const s1 = t * TWO_PI;
      const b = Math.sin(s1 * 2);
      const look = Math.sin(s1);
      return {
        t,
        hipsOffset: [look * 0.015, b * 0.004, 0],
        bones: {
          hips: [0, look * 0.03, look * 0.02],
          spine: [b * 0.018, -look * 0.02, -look * 0.015],
          chest: [b * 0.02, look * 0.03, 0],
          neck: [0, look * 0.05, 0],
          head: [0.01 + Math.sin(s1 * 2) * 0.025, look * 0.13, -look * 0.03],
          leftUpperArm: [-0.07, 0.04, 0.08],
          leftLowerArm: [-0.3, 0.14, 0.04],
          rightUpperArm: [-0.07, -0.04, -0.08],
          rightLowerArm: [-0.3, -0.14, -0.04],
          leftUpperLeg: [-0.02, 0, -0.025],
          leftLowerLeg: [0.04, 0, 0],
          rightUpperLeg: [-0.02, 0, 0.025],
          rightLowerLeg: [0.04, 0, 0],
        },
      };
    }),
  },
];

/** Pre-allocates a reusable pose buffer for zero-GC evaluation inside the WebGL animation loop. */
export function createCanonicalPoseBuffer(): CanonicalPoseBuffer {
  const bones = {} as Record<CanonicalBoneName, [number, number, number]>;
  for (const name of CANONICAL_BONES) {
    bones[name] = [0, 0, 0];
  }
  return {
    hipsOffset: [0, 0, 0],
    bones,
  };
}

/**
 * Samples a DanceCaptureRecord at normalized loop phase `phase01` (0..1) into `out` with zero allocations.
 */
export function sampleCaptureIntoBuffer(
  capture: DanceCaptureRecord,
  phase01: number,
  out: CanonicalPoseBuffer
): void {
  const frames = capture.frames;
  const count = frames.length;
  if (count === 0) {
    out.hipsOffset[0] = 0;
    out.hipsOffset[1] = 0;
    out.hipsOffset[2] = 0;
    for (let i = 0; i < CANONICAL_BONES.length; i++) {
      const dst = out.bones[CANONICAL_BONES[i]];
      dst[0] = 0;
      dst[1] = 0;
      dst[2] = 0;
    }
    return;
  }

  const wrapped = ((phase01 % 1) + 1) % 1;
  const scaled = wrapped * count;
  const i0 = Math.floor(scaled) % count;
  const i1 = (i0 + 1) % count;
  const frac = scaled - Math.floor(scaled);
  // Smoothstep interpolation avoids sharp frame corners at low sample counts
  const u = frac * frac * (3 - 2 * frac);

  const f0 = frames[i0];
  const f1 = frames[i1];

  const h0 = f0.hipsOffset;
  const h1 = f1.hipsOffset;
  out.hipsOffset[0] = (h0 ? h0[0] : 0) * (1 - u) + (h1 ? h1[0] : 0) * u;
  out.hipsOffset[1] = (h0 ? h0[1] : 0) * (1 - u) + (h1 ? h1[1] : 0) * u;
  out.hipsOffset[2] = (h0 ? h0[2] : 0) * (1 - u) + (h1 ? h1[2] : 0) * u;

  for (let i = 0; i < CANONICAL_BONES.length; i++) {
    const bone = CANONICAL_BONES[i];
    const r0 = f0.bones[bone];
    const r1 = f1.bones[bone];
    const dst = out.bones[bone];
    dst[0] = (r0 ? r0[0] : 0) * (1 - u) + (r1 ? r1[0] : 0) * u;
    dst[1] = (r0 ? r0[1] : 0) * (1 - u) + (r1 ? r1[1] : 0) * u;
    dst[2] = (r0 ? r0[2] : 0) * (1 - u) + (r1 ? r1[2] : 0) * u;
  }
}

/** Smoothly blends Pose A and Pose B by `alpha` (0..1) into `out` with zero allocations. */
export function blendPoseBuffers(
  a: CanonicalPoseBuffer,
  b: CanonicalPoseBuffer,
  alpha: number,
  out: CanonicalPoseBuffer
): void {
  const clamped = Math.max(0, Math.min(1, alpha));
  const w = clamped * clamped * (3 - 2 * clamped);
  const inv = 1 - w;

  out.hipsOffset[0] = a.hipsOffset[0] * inv + b.hipsOffset[0] * w;
  out.hipsOffset[1] = a.hipsOffset[1] * inv + b.hipsOffset[1] * w;
  out.hipsOffset[2] = a.hipsOffset[2] * inv + b.hipsOffset[2] * w;

  for (let i = 0; i < CANONICAL_BONES.length; i++) {
    const bone = CANONICAL_BONES[i];
    const ba = a.bones[bone];
    const bb = b.bones[bone];
    const dst = out.bones[bone];
    dst[0] = ba[0] * inv + bb[0] * w;
    dst[1] = ba[1] * inv + bb[1] * w;
    dst[2] = ba[2] * inv + bb[2] * w;
  }
}

const DANCE_GENRE_KEYWORDS_RE =
  /\b(house|techno|trance|edm|dance|club|disco|funk|hip[\s-]?hop|rap|trap|dnb|drum[\s&]*bass|jungle|garage|ukg|dubstep|electro|synthwave|afrobeat|reggaeton|salsa|latin|pop|r&b|rnb|soul|groove|boogie|breakbeat|nu[\s-]?disco|deep house|tech house|progressive|hardstyle|footwork|jersey|baile)\b/i;

const NON_DANCE_KEYWORDS_RE =
  /\b(ambient|drone|meditation|sleep|rain|nature|podcast|interview|lecture|audiobook|spoken|classical|orchestra|symphony|piano solo|string quartet|acoustic|folk|ballad|lullaby|soundscape|field recording|noise|new age|minimalist|choir)\b/i;

const SONIC_LABEL_MAP: Record<SpecificSonicTrackType, string> = {
  ambient: 'Ambient & Drone',
  'new-age': 'New Age & Meditative',
  electronica: 'Electronica & IDM',
  techno: 'Techno',
  house: 'House',
  electronic: 'Electronic & Dance',
  chill: 'Lo-Fi / Chill',
  hiphop: 'Hip-Hop & Rap',
  'rnb-jazz': 'Soul / Funk / R&B',
  'rock-indie': 'Rock / Indie',
  'acoustic-classical': 'Acoustic & Classical',
  'pop-world': 'Pop / Latin / Afro',
  spoken: 'Spoken / Podcast',
};

const DEFAULT_BPM_BY_SONIC: Record<SpecificSonicTrackType, number> = {
  techno: 132,
  house: 122,
  electronica: 114,
  electronic: 124,
  hiphop: 94,
  'pop-world': 114,
  'rnb-jazz': 102,
  'rock-indie': 120,
  chill: 84,
  'new-age': 68,
  ambient: 64,
  'acoustic-classical': 74,
  spoken: 68,
};

/**
 * Classifies whether the currently playing track is a danceable genre
 * (triggering tempo-synced blended dance patterns) or a non-dance genre
 * (triggering natural casual idle patterns).
 */
export function classifyTrackForDance(input: {
  track?: Track | null;
  title?: string;
  artist?: string;
  genre?: string;
  detectedBpm?: number | null;
}): TrackDanceContext {
  const { track, detectedBpm } = input;
  const genreText = `${input.genre ?? track?.genre ?? ''} ${input.title ?? track?.title ?? ''} ${input.artist ?? track?.artist ?? ''}`.trim();

  let sonicType: SpecificSonicTrackType = 'electronic';
  let beatRegularity = 0.55;

  if (track) {
    const resolved = resolveTrackSonicClassification(track, true);
    sonicType = resolved.type;
    if (resolved.profile) {
      beatRegularity = resolved.profile.beatRegularity;
    }
  } else if (/\btechno\b/i.test(genreText)) {
    sonicType = 'techno';
    beatRegularity = 0.78;
  } else if (/\bhouse\b/i.test(genreText)) {
    sonicType = 'house';
    beatRegularity = 0.76;
  } else if (/\b(electronica|idm|synthwave|breakbeat)\b/i.test(genreText)) {
    sonicType = 'electronica';
    beatRegularity = 0.58;
  } else if (/\b(new[\s-]?age|meditation|healing|reiki|spa|chakra)\b/i.test(genreText)) {
    sonicType = 'new-age';
    beatRegularity = 0.18;
  } else if (NON_DANCE_KEYWORDS_RE.test(genreText)) {
    sonicType = /\b(podcast|spoken|lecture|interview|audiobook)\b/i.test(genreText)
      ? 'spoken'
      : /\b(classical|piano|orchestra|acoustic|folk|symphony)\b/i.test(genreText)
        ? 'acoustic-classical'
        : 'ambient';
    beatRegularity = 0.2;
  } else if (/\b(hip[\s-]?hop|rap|trap|boom[\s-]?bap)\b/i.test(genreText)) {
    sonicType = 'hiphop';
  } else if (/\b(funk|disco|soul|r&b|rnb|jazz)\b/i.test(genreText)) {
    sonicType = 'rnb-jazz';
  } else if (/\b(afro|latin|reggae|pop|salsa)\b/i.test(genreText)) {
    sonicType = 'pop-world';
  } else if (/\b(lo[\s-]?fi|chill|downtempo|trip[\s-]?hop)\b/i.test(genreText)) {
    sonicType = 'chill';
  } else if (/\b(rock|indie|metal|punk)\b/i.test(genreText)) {
    sonicType = 'rock-indie';
  }

  const effectiveBpm =
    typeof detectedBpm === 'number' && Number.isFinite(detectedBpm) && detectedBpm >= 52 && detectedBpm <= 200
      ? Math.round(detectedBpm)
      : DEFAULT_BPM_BY_SONIC[sonicType];

  const isExplicitNonDance =
    sonicType === 'ambient' ||
    sonicType === 'acoustic-classical' ||
    sonicType === 'spoken' ||
    (NON_DANCE_KEYWORDS_RE.test(genreText) && !DANCE_GENRE_KEYWORDS_RE.test(genreText));

  let isDanceGenre = false;
  let reason = 'Casual idle matched to relaxed / non-dance genre';

  if (isExplicitNonDance) {
    isDanceGenre = false;
    reason = `${SONIC_LABEL_MAP[sonicType]} → Casual Idle`;
  } else if (
    sonicType === 'electronic' ||
    sonicType === 'hiphop' ||
    sonicType === 'pop-world'
  ) {
    isDanceGenre = beatRegularity >= 0.25;
    reason = `${SONIC_LABEL_MAP[sonicType]} · ${effectiveBpm} BPM dance sync`;
  } else if (sonicType === 'rnb-jazz' || sonicType === 'rock-indie') {
    isDanceGenre = effectiveBpm >= 84 || DANCE_GENRE_KEYWORDS_RE.test(genreText);
    reason = isDanceGenre
      ? `${SONIC_LABEL_MAP[sonicType]} · ${effectiveBpm} BPM groove`
      : `${SONIC_LABEL_MAP[sonicType]} · Slow ballad → Casual Idle`;
  } else if (sonicType === 'chill') {
    isDanceGenre = effectiveBpm >= 96 && beatRegularity >= 0.48;
    reason = isDanceGenre
      ? `Rhythmic Chill · ${effectiveBpm} BPM groove`
      : `Downtempo Chill → Casual Idle`;
  }

  const energyHint: DanceEnergyLevel =
    effectiveBpm >= 126 ? 'peak' : effectiveBpm >= 96 ? 'groove' : 'chill';

  return {
    isDanceGenre,
    sonicType,
    genreLabel: SONIC_LABEL_MAP[sonicType],
    effectiveBpm,
    energyHint,
    reason,
  };
}

/**
 * Octave-folds song BPM into a natural cadence relative to a capture's native BPM
 * so animations never look cartoonishly sped up or frozen.
 */
export function computeTempoSyncRate(songBpm: number, captureNativeBpm: number): number {
  const safeSong = Math.max(55, Math.min(200, songBpm || 120));
  const safeNative = Math.max(60, Math.min(180, captureNativeBpm || 120));
  let ratio = safeSong / safeNative;
  while (ratio > 1.48) ratio *= 0.5;
  while (ratio < 0.66) ratio *= 2.0;
  return Math.max(0.62, Math.min(1.52, ratio));
}

function hashString32(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Builds a fresh blended set of 3-4 dance patterns + casual idle patterns
 * whenever a new song starts (`songKey` changes) or the user remixes the set.
 * Prioritizes extracted FBX/GLB dance captures saved in the database alongside
 * genre- & BPM-matched built-in captures.
 */
export function createSongDanceRoutine(
  songKey: string,
  context: TrackDanceContext,
  allCaptures: DanceCaptureRecord[],
  seed = 0
): SongDanceRoutine {
  const pool = allCaptures.length > 0 ? allCaptures : BUILTIN_DANCE_CAPTURES;
  const dancePool = pool.filter((c) => c.kind === 'dance');
  const idlePool = pool.filter((c) => c.kind === 'idle');

  const rng = mulberry32(hashString32(`${songKey || 'default'}:${seed}:${context.sonicType}`));

  const scoreDance = (c: DanceCaptureRecord): number => {
    let score = 0;
    if (c.genres.includes(context.sonicType)) score += 3.2;
    if (c.source === 'extracted-fbx' || c.source === 'imported-json') {
      // Give user/network extracted FBX dance captures a strong boost so dropped dances shine in routines
      score += 2.6;
    }
    const bpmDiff = Math.min(
      Math.abs(c.nativeBpm - context.effectiveBpm),
      Math.abs(c.nativeBpm * 2 - context.effectiveBpm),
      Math.abs(c.nativeBpm * 0.5 - context.effectiveBpm)
    );
    score += Math.max(0, 2.2 - bpmDiff / 22);
    if (c.energy === context.energyHint) score += 0.9;
    // Per-song randomized jitter guarantees every new song picks a fresh blend
    score += rng() * 2.8;
    return score;
  };

  const rankedDance = [...dancePool]
    .map((c) => ({ c, s: scoreDance(c) }))
    .sort((a, b) => b.s - a.s)
    .map((x) => x.c);

  const setLength = Math.min(4, Math.max(1, rankedDance.length));
  const danceSet = rankedDance.slice(0, setLength);

  const rankedIdle = [...idlePool]
    .map((c) => ({
      c,
      s:
        (c.genres.includes(context.sonicType) ? 2.4 : 0) +
        (c.source === 'extracted-fbx' ? 1.8 : 0) +
        rng() * 2.2,
    }))
    .sort((a, b) => b.s - a.s)
    .map((x) => x.c);

  const idleSet = rankedIdle.slice(0, Math.min(2, Math.max(1, rankedIdle.length)));

  return {
    songKey,
    isDanceGenre: context.isDanceGenre,
    genreLabel: context.genreLabel,
    songBpm: context.effectiveBpm,
    danceSet: danceSet.length > 0 ? danceSet : BUILTIN_DANCE_CAPTURES.slice(0, 3),
    idleSet: idleSet.length > 0 ? idleSet : BUILTIN_DANCE_CAPTURES.filter((c) => c.kind === 'idle').slice(0, 2),
    beatsPerPattern: 16, // 4 bars per pattern before smoothly blending to the next
    crossfadeBeats: 2.5,
  };
}
