import * as THREE from 'three';
import type { VRM, VRMHumanBoneName } from '@pixiv/three-vrm';

/**
 * Canonical 19-bone humanoid rig used to store, exchange, and retarget
 * dance & casual idle motion captures across Mixamo, Unreal Engine (UE4/UE5),
 * VRM 0.x/1.0, ReadyPlayerMe, Blender Rigify, Biped, and generic rigs.
 */
export type CanonicalBoneName =
  | 'hips'
  | 'spine'
  | 'chest'
  | 'neck'
  | 'head'
  | 'leftShoulder'
  | 'leftUpperArm'
  | 'leftLowerArm'
  | 'leftHand'
  | 'rightShoulder'
  | 'rightUpperArm'
  | 'rightLowerArm'
  | 'rightHand'
  | 'leftUpperLeg'
  | 'leftLowerLeg'
  | 'leftFoot'
  | 'rightUpperLeg'
  | 'rightLowerLeg'
  | 'rightFoot';

export const CANONICAL_BONES: CanonicalBoneName[] = [
  'hips',
  'spine',
  'chest',
  'neck',
  'head',
  'leftShoulder',
  'leftUpperArm',
  'leftLowerArm',
  'leftHand',
  'rightShoulder',
  'rightUpperArm',
  'rightLowerArm',
  'rightHand',
  'leftUpperLeg',
  'leftLowerLeg',
  'leftFoot',
  'rightUpperLeg',
  'rightLowerLeg',
  'rightFoot',
];

export type SkeletonFamily =
  | 'mixamo'
  | 'unreal'
  | 'vrm'
  | 'rigify'
  | 'humanoid'
  | 'house-pack'
  | 'unrigged';

export interface MappedRigBone {
  canonical: CanonicalBoneName;
  node: THREE.Object3D;
  restQuat: THREE.Quaternion;
  restPos: THREE.Vector3;
  /** Local bone axis alignment sign adjustments for Unreal/Mixamo/VRM parity */
  axisSignX: number;
  axisSignY: number;
  axisSignZ: number;
  /** True when rest pose arms start near T-pose horizontal and need relaxed drop offset */
  isHorizontalArmRest?: boolean;
}

export interface UniversalRigMap {
  family: SkeletonFamily;
  familyLabel: string;
  totalBoneCount: number;
  mappedCount: number;
  bones: Partial<Record<CanonicalBoneName, MappedRigBone>>;
  hipsRestHeight: number;
  /** Native AnimationClips embedded inside the loaded FBX/GLB/DAE file */
  embeddedClips: THREE.AnimationClip[];
}

export interface CanonicalBoneFrame {
  /** Relative Euler rotation in radians [rx, ry, rz] from rest pose in canonical humanoid space */
  rot: [number, number, number];
}

export interface CanonicalPoseFrame {
  /** Normalized time 0..1 within the loop */
  t: number;
  /** Relative hips translation in meters [dx, dy, dz] scaled to ~1.75m character height */
  hipsOffset?: [number, number, number];
  /** Per-bone canonical delta Euler rotations [rx, ry, rz] (XYZ order, radians) */
  bones: Partial<Record<CanonicalBoneName, [number, number, number]>>;
}

export interface MotionAnalysisReport {
  hasMotion: boolean;
  classification: 'dance' | 'idle' | 'static';
  clipName: string;
  durationSec: number;
  estimatedBpm: number;
  /** 0..1 periodic rhythm strength */
  periodicity: number;
  /** 0..1 overall limb motion energy */
  motionEnergy: number;
  /** Number of canonical humanoid bones animated by the clip */
  animatedBoneCount: number;
  skeletonFamily: SkeletonFamily;
  skeletonLabel: string;
  /** Extracted canonical keyframe sequence (present when classification is 'dance' or 'idle') */
  extractedFrames?: CanonicalPoseFrame[];
}

// Pre-allocated scratch math helpers (zero GC inside animation loop)
const _scratchEuler = new THREE.Euler(0, 0, 0, 'XYZ');
const _scratchDeltaQ = new THREE.Quaternion();
const _scratchQuatA = new THREE.Quaternion();
const _scratchQuatB = new THREE.Quaternion();
const _scratchInvRest = new THREE.Quaternion();
const _scratchVecA = new THREE.Vector3();
const _scratchVecB = new THREE.Vector3();

/**
 * Strips common FBX/Mixamo/UE/Blender namespace prefixes and normalizes bone names
 * to lowercase alphanumeric tokens for reliable cross-skeleton matching.
 */
function normalizeBoneToken(rawName: string): string {
  // Strip namespace prefixes like "mixamorig1:", "Armature|", "SK_Mannequin:", "Character1_"
  const stripped = rawName
    .replace(/^.*[:|]/, '')
    .replace(/^mixamorig\d*_?/i, '')
    .replace(/^(def|org|mch|j_bip_c|j_bip|bip01|bip001|valvebiped_bip01|cc_base|genesis\d*)[_\-.]?/i, '');
  return stripped.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function detectSkeletonFamily(boneNames: string[], isVrm: boolean): {
  family: SkeletonFamily;
  label: string;
} {
  if (isVrm) return { family: 'vrm', label: 'VRM Humanoid' };
  const joined = boneNames.join(' ').toLowerCase();
  if (/mixamorig/.test(joined)) {
    return { family: 'mixamo', label: 'Mixamo Skeleton' };
  }
  if (
    /\bpelvis\b/.test(joined) &&
    (/\bupperarm_l\b|\bthigh_l\b|\bclavicle_l\b|\bspine_01\b|\bcalf_l\b/.test(joined))
  ) {
    return { family: 'unreal', label: 'Unreal Engine Skeleton' };
  }
  if (/\bdef[-_.]?upper_arm|\bdef[-_.]?thigh|\bdef[-_.]?spine|\brigify/.test(joined)) {
    return { family: 'rigify', label: 'Blender Rigify' };
  }
  if (boneNames.length >= 6) {
    return { family: 'humanoid', label: 'Humanoid Rig' };
  }
  return { family: 'unrigged', label: 'Static / Unrigged' };
}

/**
 * Pattern matchers mapping Mixamo, Unreal Engine (UE4/UE5 Mannequin & MetaHuman),
 * Blender Rigify, Unity Humanoid, ReadyPlayerMe, Biped (3dsMax), and VRM bone names
 * to CanonicalBoneName.
 */
const BONE_MATCHERS: Array<{ bone: CanonicalBoneName; patterns: RegExp[] }> = [
  {
    bone: 'hips',
    patterns: [
      /^(hips|pelvis|roothips|hip|cog|centerofgravity|center|waist)$/,
      /^(hips|pelvis)\d*$/,
    ],
  },
  {
    bone: 'spine',
    patterns: [
      /^(spine|spine01|spine1|abdomen|abdomenlower|torso|lowerback)$/,
    ],
  },
  {
    bone: 'chest',
    patterns: [
      /^(spine2|spine02|spine03|spine3|chest|upperchest|ribcage|thorax|abdomenupper|chestupper)$/,
    ],
  },
  {
    bone: 'neck',
    patterns: [/^(neck|neck01|neck1|necklower|neck02)$/],
  },
  {
    bone: 'head',
    patterns: [/^(head|headtop|cranium|skull)$/],
  },
  // Left Arm
  {
    bone: 'leftShoulder',
    patterns: [
      /^(leftshoulder|lshoulder|shoulderl|claviclel|lclavicle|leftclavicle|collarl|lcollar|leftcollar)$/,
    ],
  },
  {
    bone: 'leftUpperArm',
    patterns: [
      /^(leftarm|leftupperarm|upperarml|lupperarm|larms|arml|larm|shldrl|lshldr|leftshldr|upperarm01l)$/,
    ],
  },
  {
    bone: 'leftLowerArm',
    patterns: [
      /^(leftforearm|leftlowerarm|lowerarml|llowerarm|forearml|lforearm|elbow_?l|lelbow|leftelbow)$/,
    ],
  },
  {
    bone: 'leftHand',
    patterns: [/^(lefthand|handl|lhand|wristl|lwrist|leftwrist)$/],
  },
  // Right Arm
  {
    bone: 'rightShoulder',
    patterns: [
      /^(rightshoulder|rshoulder|shoulderr|clavicler|rclavicle|rightclavicle|collarr|rcollar|rightcollar)$/,
    ],
  },
  {
    bone: 'rightUpperArm',
    patterns: [
      /^(rightarm|rightupperarm|upperarmr|rupperarm|armr|rarm|shldrr|rshldr|rightshldr|upperarm01r)$/,
    ],
  },
  {
    bone: 'rightLowerArm',
    patterns: [
      /^(rightforearm|rightlowerarm|lowerarmr|rlowerarm|forearmr|rforearm|elbow_?r|relbow|rightelbow)$/,
    ],
  },
  {
    bone: 'rightHand',
    patterns: [/^(righthand|handr|rhand|wristr|rwrist|rightwrist)$/],
  },
  // Left Leg
  {
    bone: 'leftUpperLeg',
    patterns: [
      /^(leftupleg|leftupperleg|leftthigh|thighl|lthigh|upperlegl|lupperleg|uplegl|lupleg|hip_?l)$/,
    ],
  },
  {
    bone: 'leftLowerLeg',
    patterns: [
      /^(leftleg|leftlowerleg|leftcalf|leftshin|calfl|lcalf|shinl|lshin|lowerlegl|llowerleg|kneel|lknee)$/,
    ],
  },
  {
    bone: 'leftFoot',
    patterns: [/^(leftfoot|footl|lfoot|anklel|lankle|leftankle)$/],
  },
  // Right Leg
  {
    bone: 'rightUpperLeg',
    patterns: [
      /^(rightupleg|rightupperleg|rightthigh|thighr|rthigh|upperlegr|rupperleg|uplegr|rupleg|hip_?r)$/,
    ],
  },
  {
    bone: 'rightLowerLeg',
    patterns: [
      /^(rightleg|rightlowerleg|rightcalf|rightshin|calfr|rcalf|shinr|rshin|lowerlegr|rlowerleg|kneer|rknee)$/,
    ],
  },
  {
    bone: 'rightFoot',
    patterns: [/^(rightfoot|footr|rfoot|ankler|rankle|rightankle)$/],
  },
];

function matchCanonicalBoneName(rawName: string): CanonicalBoneName | null {
  const rawLower = rawName.toLowerCase();
  // Explicitly skip twist / helper / roll / end / ik / root motion dummy bones
  if (/(twist|roll|corrective|helper|ik_|_ik$|end$|_end|nub$|leaf$|target|pole|weapon|attach|finger|thumb|index|middle|ring|pinky|toe)/.test(rawLower)) {
    return null;
  }

  // Handle Unreal suffixes like upperarm_l / upperarm_r / spine_01 / neck_01 directly
  const token = normalizeBoneToken(rawName);
  if (!token) return null;

  for (const entry of BONE_MATCHERS) {
    for (const pat of entry.patterns) {
      if (pat.test(token)) {
        return entry.bone;
      }
    }
  }

  // Fallback substring heuristics for custom/exotic rigs (e.g., "Left_Arm_Upper", "Right_Leg_Lower")
  const isLeft = /(^|[_\-.\s])(l|left)([_\-.\s]|$)|_l$|\.l$|^l_/.test(rawLower);
  const isRight = /(^|[_\-.\s])(r|right)([_\-.\s]|$)|_r$|\.r$|^r_/.test(rawLower);
  if (isLeft && !isRight) {
    if (/clavicle|collar|shoulder/.test(rawLower) && !/arm/.test(rawLower)) return 'leftShoulder';
    if (/upper.?arm|bicep|arm/.test(rawLower) && !/fore|lower/.test(rawLower)) return 'leftUpperArm';
    if (/fore.?arm|lower.?arm|elbow/.test(rawLower)) return 'leftLowerArm';
    if (/hand|wrist/.test(rawLower)) return 'leftHand';
    if (/thigh|up.?leg|upper.?leg/.test(rawLower)) return 'leftUpperLeg';
    if (/calf|shin|lower.?leg|knee/.test(rawLower)) return 'leftLowerLeg';
    if (/foot|ankle/.test(rawLower)) return 'leftFoot';
  }
  if (isRight && !isLeft) {
    if (/clavicle|collar|shoulder/.test(rawLower) && !/arm/.test(rawLower)) return 'rightShoulder';
    if (/upper.?arm|bicep|arm/.test(rawLower) && !/fore|lower/.test(rawLower)) return 'rightUpperArm';
    if (/fore.?arm|lower.?arm|elbow/.test(rawLower)) return 'rightLowerArm';
    if (/hand|wrist/.test(rawLower)) return 'rightHand';
    if (/thigh|up.?leg|upper.?leg/.test(rawLower)) return 'rightUpperLeg';
    if (/calf|shin|lower.?leg|knee/.test(rawLower)) return 'rightLowerLeg';
    if (/foot|ankle/.test(rawLower)) return 'rightFoot';
  }
  if (/pelvis|hips/.test(rawLower)) return 'hips';
  if (/head/.test(rawLower)) return 'head';
  if (/neck/.test(rawLower)) return 'neck';
  if (/chest|spine.?2|spine.?02|spine.?03/.test(rawLower)) return 'chest';
  if (/spine/.test(rawLower)) return 'spine';

  return null;
}

/**
 * Inspects whether a character's upper arm bone starts in a horizontal T-pose
 * (common in Mixamo & VRM) vs. A-pose (Unreal Mannequin / Quinn).
 */
function detectHorizontalArmRest(
  upperArm: THREE.Object3D,
  lowerArm?: THREE.Object3D
): boolean {
  if (!lowerArm) return false;
  upperArm.updateWorldMatrix(true, false);
  lowerArm.updateWorldMatrix(true, false);
  upperArm.getWorldPosition(_scratchVecA);
  lowerArm.getWorldPosition(_scratchVecB);
  _scratchVecB.sub(_scratchVecA);
  const len = _scratchVecB.length();
  if (len < 0.001) return false;
  // Horizontal T-pose has |dy| / len < 0.35 (arm pointing mostly sideways)
  return Math.abs(_scratchVecB.y) / len < 0.38;
}

/**
 * Builds a UniversalRigMap for any loaded Three.js Object3D (FBX, GLB, GLTF, DAE)
 * or native @pixiv/three-vrm VRM instance. Captures exact rest poses so animations
 * always apply cleanly as rest-pose deltas without distorting proportions.
 */
export function buildUniversalRigMap(
  root: THREE.Object3D,
  options?: {
    vrm?: VRM | null;
    embeddedClips?: THREE.AnimationClip[];
  }
): UniversalRigMap {
  const vrm = options?.vrm ?? null;
  const embeddedClips = options?.embeddedClips ?? [];
  const bones: Partial<Record<CanonicalBoneName, MappedRigBone>> = {};
  const allBoneNodes: THREE.Object3D[] = [];

  root.updateMatrixWorld(true);

  if (vrm?.humanoid) {
    const vrmMap: Array<[CanonicalBoneName, VRMHumanBoneName]> = [
      ['hips', 'hips'],
      ['spine', 'spine'],
      ['chest', 'chest'],
      ['neck', 'neck'],
      ['head', 'head'],
      ['leftShoulder', 'leftShoulder'],
      ['leftUpperArm', 'leftUpperArm'],
      ['leftLowerArm', 'leftLowerArm'],
      ['leftHand', 'leftHand'],
      ['rightShoulder', 'rightShoulder'],
      ['rightUpperArm', 'rightUpperArm'],
      ['rightLowerArm', 'rightLowerArm'],
      ['rightHand', 'rightHand'],
      ['leftUpperLeg', 'leftUpperLeg'],
      ['leftLowerLeg', 'leftLowerLeg'],
      ['leftFoot', 'leftFoot'],
      ['rightUpperLeg', 'rightUpperLeg'],
      ['rightLowerLeg', 'rightLowerLeg'],
      ['rightFoot', 'rightFoot'],
    ];

    for (const [canonical, vrmBone] of vrmMap) {
      const node = vrm.humanoid.getNormalizedBoneNode(vrmBone);
      if (node) {
        allBoneNodes.push(node);
        bones[canonical] = {
          canonical,
          node,
          restQuat: node.quaternion.clone(),
          restPos: node.position.clone(),
          axisSignX: 1,
          axisSignY: 1,
          axisSignZ: 1,
          isHorizontalArmRest: canonical === 'leftUpperArm' || canonical === 'rightUpperArm',
        };
      }
    }

    const hipsNode = bones.hips?.node;
    const hipsRestHeight = hipsNode ? Math.max(0.4, Math.abs(hipsNode.position.y) || 0.92) : 0.92;
    return {
      family: 'vrm',
      familyLabel: 'VRM Humanoid',
      totalBoneCount: allBoneNodes.length,
      mappedCount: Object.keys(bones).length,
      bones,
      hipsRestHeight,
      embeddedClips,
    };
  }

  // Collect all Bone nodes (and SkinnedMesh skeleton bones)
  const boneSet = new Set<THREE.Object3D>();
  root.traverse((obj) => {
    if ((obj as THREE.Bone).isBone) {
      boneSet.add(obj);
    }
    const skinned = obj as THREE.SkinnedMesh;
    if (skinned.isSkinnedMesh && skinned.skeleton?.bones) {
      for (const b of skinned.skeleton.bones) {
        boneSet.add(b);
      }
    }
  });

  // Fallback for hierarchy rigs exported as empty Group joints without Bone type
  if (boneSet.size === 0) {
    root.traverse((obj) => {
      if (obj !== root && obj.name && matchCanonicalBoneName(obj.name)) {
        boneSet.add(obj);
      }
    });
  }

  const boneList = Array.from(boneSet);
  const { family, label } = detectSkeletonFamily(
    boneList.map((b) => b.name),
    false
  );

  for (const node of boneList) {
    const canonical = matchCanonicalBoneName(node.name);
    if (!canonical) continue;
    // Prefer exact match if already mapped? Keep first cleanly matched bone (usually spine01 before spine03)
    if (bones[canonical]) continue;

    // Unreal Engine Mannequin bones have mirrored local Z/X axes on limbs compared to Mixamo/VRM
    const isUnreal = family === 'unreal';
    const isRightLimb = canonical.startsWith('right');
    const isArm = canonical.includes('Arm') || canonical.includes('Shoulder') || canonical.includes('Hand');

    bones[canonical] = {
      canonical,
      node,
      restQuat: node.quaternion.clone(),
      restPos: node.position.clone(),
      axisSignX: isUnreal && isRightLimb && isArm ? -1 : 1,
      axisSignY: 1,
      axisSignZ: isUnreal && isArm ? -1 : 1,
    };
  }

  // Check if arms start in horizontal T-pose so we can relax them gently in idle/groove
  if (bones.leftUpperArm) {
    bones.leftUpperArm.isHorizontalArmRest = detectHorizontalArmRest(
      bones.leftUpperArm.node,
      bones.leftLowerArm?.node
    );
  }
  if (bones.rightUpperArm) {
    bones.rightUpperArm.isHorizontalArmRest = detectHorizontalArmRest(
      bones.rightUpperArm.node,
      bones.rightLowerArm?.node
    );
  }

  let hipsRestHeight = 0.92;
  if (bones.hips) {
    bones.hips.node.getWorldPosition(_scratchVecA);
    if (_scratchVecA.y > 0.15) {
      hipsRestHeight = _scratchVecA.y;
    }
  }

  return {
    family,
    familyLabel: label,
    totalBoneCount: boneList.length,
    mappedCount: Object.keys(bones).length,
    bones,
    hipsRestHeight,
    embeddedClips,
  };
}

/**
 * Evaluates a quaternion keyframe track at time `tSec` into `outQuat` using linear slerp.
 */
function sampleQuaternionTrack(
  track: THREE.KeyframeTrack,
  tSec: number,
  outQuat: THREE.Quaternion
): void {
  const times = track.times;
  const values = track.values;
  const n = times.length;
  if (n === 0) {
    outQuat.identity();
    return;
  }
  if (n === 1 || tSec <= times[0]) {
    outQuat.set(values[0], values[1], values[2], values[3]).normalize();
    return;
  }
  if (tSec >= times[n - 1]) {
    const o = (n - 1) * 4;
    outQuat.set(values[o], values[o + 1], values[o + 2], values[o + 3]).normalize();
    return;
  }
  // Binary search for interval
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (times[mid] <= tSec) lo = mid;
    else hi = mid;
  }
  const span = Math.max(1e-6, times[hi] - times[lo]);
  const alpha = THREE.MathUtils.clamp((tSec - times[lo]) / span, 0, 1);
  const oA = lo * 4;
  const oB = hi * 4;
  _scratchQuatA.set(values[oA], values[oA + 1], values[oA + 2], values[oA + 3]).normalize();
  _scratchQuatB.set(values[oB], values[oB + 1], values[oB + 2], values[oB + 3]).normalize();
  outQuat.copy(_scratchQuatA).slerp(_scratchQuatB, alpha);
}

function sampleVector3Track(
  track: THREE.KeyframeTrack,
  tSec: number,
  outVec: THREE.Vector3
): void {
  const times = track.times;
  const values = track.values;
  const n = times.length;
  if (n === 0) {
    outVec.set(0, 0, 0);
    return;
  }
  if (n === 1 || tSec <= times[0]) {
    outVec.set(values[0], values[1], values[2]);
    return;
  }
  if (tSec >= times[n - 1]) {
    const o = (n - 1) * 3;
    outVec.set(values[o], values[o + 1], values[o + 2]);
    return;
  }
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (times[mid] <= tSec) lo = mid;
    else hi = mid;
  }
  const span = Math.max(1e-6, times[hi] - times[lo]);
  const alpha = THREE.MathUtils.clamp((tSec - times[lo]) / span, 0, 1);
  const oA = lo * 3;
  const oB = hi * 3;
  outVec.set(
    THREE.MathUtils.lerp(values[oA], values[oB], alpha),
    THREE.MathUtils.lerp(values[oA + 1], values[oB + 1], alpha),
    THREE.MathUtils.lerp(values[oA + 2], values[oB + 2], alpha)
  );
}

/**
 * Estimates periodicity (0..1) and dominant tempo BPM from a 1D motion energy/bounce series
 * using normalized autocorrelation across plausible dance beat lags (72..160 BPM).
 */
function estimateMotionPeriodicityAndBpm(
  signal: number[],
  sampleRateHz: number
): { periodicity: number; estimatedBpm: number } {
  const n = signal.length;
  if (n < 12) return { periodicity: 0, estimatedBpm: 120 };

  let mean = 0;
  for (let i = 0; i < n; i++) mean += signal[i];
  mean /= n;

  const centered = new Float32Array(n);
  let energy = 0;
  for (let i = 0; i < n; i++) {
    const v = signal[i] - mean;
    centered[i] = v;
    energy += v * v;
  }
  if (energy < 1e-6) {
    return { periodicity: 0, estimatedBpm: 118 };
  }

  // Search lags corresponding to 72 BPM (0.833s/beat) through 160 BPM (0.375s/beat)
  const minLag = Math.max(2, Math.floor(sampleRateHz * (60 / 160)));
  const maxLag = Math.min(Math.floor(n * 0.65), Math.ceil(sampleRateHz * (60 / 72)));

  let bestCorr = 0;
  let bestLag = Math.round(sampleRateHz * 0.5); // default 120 BPM

  for (let lag = minLag; lag <= maxLag; lag++) {
    let sum = 0;
    let normA = 0;
    let normB = 0;
    const len = n - lag;
    for (let i = 0; i < len; i++) {
      const a = centered[i];
      const b = centered[i + lag];
      sum += a * b;
      normA += a * a;
      normB += b * b;
    }
    const denom = Math.sqrt(normA * normB);
    const corr = denom > 1e-6 ? sum / denom : 0;
    if (corr > bestCorr) {
      bestCorr = corr;
      bestLag = lag;
    }
  }

  let bpm = (60 * sampleRateHz) / Math.max(1, bestLag);
  while (bpm < 78) bpm *= 2;
  while (bpm > 158) bpm /= 2;

  return {
    periodicity: THREE.MathUtils.clamp(bestCorr, 0, 1),
    estimatedBpm: Math.round(bpm),
  };
}

const DANCE_NAME_HINT =
  /(dance|dancing|hip.?hop|house|shuffle|groove|salsa|samba|break|bboy|rumba|twerk|twist|macarena|boogie|disco|funk|rave|club|step|swing|wave|thriller|gangnam|floss|emote|party|parti|vibe|popping|locking|tutting|kpop|afro|latin|bounce)/i;

const IDLE_NAME_HINT =
  /(idle|breathe|breathing|stand|standing|wait|waiting|listen|relax|chill|calm|rest|look|neutral)/i;

/**
 * Inspects an FBX/GLB/DAE model's embedded AnimationClips to:
 * 1) Detect whether real skeletal motion exists (vs. static T-pose/bind mesh),
 * 2) Determine whether the motion is a rhythmic dance pattern vs. a casual idle pattern,
 * 3) Estimate the pattern's native BPM and periodicity,
 * 4) Extract a skeleton-agnostic CanonicalPoseFrame[] sequence that can be stored in the
 *    Dance Capture Database and retargeted onto Unreal, Mixamo, VRM, and other rigs.
 */
export function analyzeAndExtractMotionPattern(
  rigMap: UniversalRigMap,
  fileName?: string | null
): MotionAnalysisReport {
  const clips = rigMap.embeddedClips;
  if (!clips || clips.length === 0) {
    return {
      hasMotion: false,
      classification: 'static',
      clipName: '',
      durationSec: 0,
      estimatedBpm: 120,
      periodicity: 0,
      motionEnergy: 0,
      animatedBoneCount: 0,
      skeletonFamily: rigMap.family,
      skeletonLabel: rigMap.familyLabel,
    };
  }

  // Pick the richest/longest meaningful clip (skip empty 0s take clips)
  const clip = [...clips].sort((a, b) => {
    const scoreA = (a.duration > 0.25 ? 10 : 0) + a.tracks.length + (DANCE_NAME_HINT.test(a.name) ? 25 : 0);
    const scoreB = (b.duration > 0.25 ? 10 : 0) + b.tracks.length + (DANCE_NAME_HINT.test(b.name) ? 25 : 0);
    return scoreB - scoreA;
  })[0];

  const durationSec = Math.max(0, clip.duration);
  if (durationSec < 0.2 || clip.tracks.length === 0) {
    return {
      hasMotion: false,
      classification: 'static',
      clipName: clip.name || '',
      durationSec,
      estimatedBpm: 120,
      periodicity: 0,
      motionEnergy: 0,
      animatedBoneCount: 0,
      skeletonFamily: rigMap.family,
      skeletonLabel: rigMap.familyLabel,
    };
  }

  // Map quaternion tracks & hips position track to canonical bone names
  const quatTracks: Partial<Record<CanonicalBoneName, THREE.KeyframeTrack>> = {};
  let hipsPosTrack: THREE.KeyframeTrack | null = null;

  for (const track of clip.tracks) {
    const dotIdx = track.name.lastIndexOf('.');
    if (dotIdx <= 0) continue;
    const rawBoneName = track.name.slice(0, dotIdx);
    const prop = track.name.slice(dotIdx + 1);
    const canonical = matchCanonicalBoneName(rawBoneName);
    if (!canonical) continue;

    if (prop === 'quaternion' && track.values.length >= 4 && !quatTracks[canonical]) {
      quatTracks[canonical] = track;
    } else if (canonical === 'hips' && prop === 'position' && track.values.length >= 3 && !hipsPosTrack) {
      hipsPosTrack = track;
    }
  }

  const mappedTrackBones = Object.keys(quatTracks) as CanonicalBoneName[];
  if (mappedTrackBones.length === 0) {
    return {
      hasMotion: false,
      classification: 'static',
      clipName: clip.name || '',
      durationSec,
      estimatedBpm: 120,
      periodicity: 0,
      motionEnergy: 0,
      animatedBoneCount: 0,
      skeletonFamily: rigMap.family,
      skeletonLabel: rigMap.familyLabel,
    };
  }

  // Sample up to 8 seconds of the clip at 16–20 FPS (clean loop capture for DB storage)
  const captureDuration = Math.min(durationSec, 8.0);
  const sampleCount = THREE.MathUtils.clamp(Math.round(captureDuration * 18), 24, 96);
  const sampleRateHz = sampleCount / Math.max(0.25, captureDuration);

  // Measure per-bone rest/reference quaternion (first frame or mapped rig rest pose)
  const boneRefQuats: Partial<Record<CanonicalBoneName, THREE.Quaternion>> = {};
  for (const bone of mappedTrackBones) {
    const mapped = rigMap.bones[bone];
    if (mapped) {
      boneRefQuats[bone] = mapped.restQuat.clone();
    } else {
      const q0 = new THREE.Quaternion();
      sampleQuaternionTrack(quatTracks[bone]!, 0, q0);
      boneRefQuats[bone] = q0;
    }
  }

  const hipsBasePos = new THREE.Vector3();
  if (hipsPosTrack) {
    sampleVector3Track(hipsPosTrack, 0, hipsBasePos);
  }
  // Estimate scale factor from source hips height (cm in FBX vs meters in GLB)
  const hipsPosScale =
    hipsPosTrack && Math.abs(hipsBasePos.y) > 12 ? 0.01 : 1.0;

  const frames: CanonicalPoseFrame[] = [];
  const motionSignal: number[] = [];
  const bonePeakDelta: Partial<Record<CanonicalBoneName, number>> = {};

  const prevBoneQuats: Partial<Record<CanonicalBoneName, THREE.Quaternion>> = {};
  let totalAngularVelocity = 0;

  for (let i = 0; i < sampleCount; i++) {
    const normT = i / Math.max(1, sampleCount - 1);
    const tSec = normT * captureDuration;
    const frameBones: Partial<Record<CanonicalBoneName, [number, number, number]>> = {};
    let frameAngularSpeed = 0;

    for (const bone of mappedTrackBones) {
      const track = quatTracks[bone]!;
      const sampledQ = new THREE.Quaternion();
      sampleQuaternionTrack(track, tSec, sampledQ);

      const refQ = boneRefQuats[bone]!;
      _scratchInvRest.copy(refQ).invert();
      _scratchDeltaQ.copy(_scratchInvRest).multiply(sampledQ).normalize();

      // Convert delta quaternion to canonical XYZ Euler radians, normalized for cross-rig parity
      _scratchEuler.setFromQuaternion(_scratchDeltaQ, 'XYZ');
      const mapped = rigMap.bones[bone];
      const sx = mapped?.axisSignX ?? 1;
      const sy = mapped?.axisSignY ?? 1;
      const sz = mapped?.axisSignZ ?? 1;

      const rx = Math.round(_scratchEuler.x * sx * 1000) / 1000;
      const ry = Math.round(_scratchEuler.y * sy * 1000) / 1000;
      const rz = Math.round(_scratchEuler.z * sz * 1000) / 1000;

      frameBones[bone] = [rx, ry, rz];

      const angleFromRest = 2 * Math.acos(THREE.MathUtils.clamp(Math.abs(_scratchDeltaQ.w), 0, 1));
      bonePeakDelta[bone] = Math.max(bonePeakDelta[bone] ?? 0, angleFromRest);

      const prevQ = prevBoneQuats[bone];
      if (prevQ) {
        const stepAngle = 2 * Math.acos(THREE.MathUtils.clamp(Math.abs(prevQ.dot(sampledQ)), 0, 1));
        frameAngularSpeed += stepAngle;
      }
      prevBoneQuats[bone] = sampledQ;
    }

    let hipsOffset: [number, number, number] | undefined;
    let hipsBounce = 0;
    if (hipsPosTrack) {
      sampleVector3Track(hipsPosTrack, tSec, _scratchVecA);
      const dx = THREE.MathUtils.clamp((_scratchVecA.x - hipsBasePos.x) * hipsPosScale, -0.35, 0.35);
      const dy = THREE.MathUtils.clamp((_scratchVecA.y - hipsBasePos.y) * hipsPosScale, -0.3, 0.3);
      const dz = THREE.MathUtils.clamp((_scratchVecA.z - hipsBasePos.z) * hipsPosScale, -0.35, 0.35);
      hipsOffset = [
        Math.round(dx * 1000) / 1000,
        Math.round(dy * 1000) / 1000,
        Math.round(dz * 1000) / 1000,
      ];
      hipsBounce = dy;
    }

    totalAngularVelocity += frameAngularSpeed;
    // Combine hips bounce + multi-joint angular speed for rhythm periodicity detection
    motionSignal.push(hipsBounce * 5.0 + frameAngularSpeed);

    frames.push({
      t: Math.round(normT * 10000) / 10000,
      hipsOffset,
      bones: frameBones,
    });
  }

  let animatedBoneCount = 0;
  let upperBodyActive = 0;
  let lowerBodyActive = 0;
  for (const bone of mappedTrackBones) {
    const peak = bonePeakDelta[bone] ?? 0;
    if (peak > 0.055) {
      animatedBoneCount++;
      if (bone.includes('Arm') || bone.includes('Shoulder') || bone === 'chest' || bone === 'spine') {
        upperBodyActive++;
      }
      if (bone.includes('Leg') || bone === 'hips' || bone.includes('Foot')) {
        lowerBodyActive++;
      }
    }
  }

  const avgStepVelocity = totalAngularVelocity / Math.max(1, sampleCount * Math.max(1, animatedBoneCount));
  const motionEnergy = THREE.MathUtils.clamp(avgStepVelocity * 5.2, 0, 1);
  const { periodicity, estimatedBpm } = estimateMotionPeriodicityAndBpm(motionSignal, sampleRateHz);

  const combinedName = `${fileName || ''} ${clip.name || ''}`;
  const hasDanceHint = DANCE_NAME_HINT.test(combinedName);
  const hasIdleHint = IDLE_NAME_HINT.test(combinedName);

  const hasMotion = animatedBoneCount >= 2 && motionEnergy > 0.04;
  let classification: 'dance' | 'idle' | 'static' = 'static';
  if (hasMotion) {
    const strongRhythmicBody =
      (animatedBoneCount >= 5 && motionEnergy >= 0.14 && (periodicity >= 0.24 || lowerBodyActive >= 2)) ||
      (upperBodyActive >= 2 && lowerBodyActive >= 1 && motionEnergy >= 0.18);
    if (hasDanceHint && !hasIdleHint) {
      classification = 'dance';
    } else if (hasIdleHint && motionEnergy < 0.22) {
      classification = 'idle';
    } else if (strongRhythmicBody) {
      classification = 'dance';
    } else {
      classification = 'idle';
    }
  }

  return {
    hasMotion,
    classification,
    clipName: clip.name || (fileName ? fileName.replace(/\.[^.]+$/, '') : 'Captured Motion'),
    durationSec,
    estimatedBpm,
    periodicity,
    motionEnergy,
    animatedBoneCount,
    skeletonFamily: rigMap.family,
    skeletonLabel: rigMap.familyLabel,
    extractedFrames: hasMotion ? frames : undefined,
  };
}

/**
 * Applies a canonical bone delta pose onto ANY mapped skeleton (Mixamo, Unreal UE4/UE5,
 * VRM, ReadyPlayerMe, Rigify, Generic) smoothly relative to its exact rest pose,
 * with zero per-frame allocations.
 */
export function applyCanonicalPoseToRigMap(
  rigMap: UniversalRigMap,
  boneDeltas: Partial<Record<CanonicalBoneName, [number, number, number]>>,
  hipsOffset: [number, number, number],
  blendWeight = 1.0
): void {
  const w = THREE.MathUtils.clamp(blendWeight, 0, 1);

  for (let i = 0; i < CANONICAL_BONES.length; i++) {
    const boneName = CANONICAL_BONES[i];
    const mapped = rigMap.bones[boneName];
    if (!mapped) continue;

    const delta = boneDeltas[boneName];
    if (delta) {
      let rx = delta[0] * mapped.axisSignX;
      const ry = delta[1] * mapped.axisSignY;
      let rz = delta[2] * mapped.axisSignZ;

      // If target rig's rest pose is horizontal T-pose (VRM / Mixamo), drop arms gently from T-pose
      if (mapped.isHorizontalArmRest) {
        if (boneName === 'leftUpperArm') {
          rz += rigMap.family === 'vrm' ? 1.05 : -1.05;
        } else if (boneName === 'rightUpperArm') {
          rz += rigMap.family === 'vrm' ? -1.05 : 1.05;
        }
        rx += 0.04;
      }

      _scratchEuler.set(rx, ry, rz, 'XYZ');
      _scratchDeltaQ.setFromEuler(_scratchEuler);
      _scratchQuatA.copy(mapped.restQuat).multiply(_scratchDeltaQ);
      if (w >= 0.999) {
        mapped.node.quaternion.copy(_scratchQuatA);
      } else {
        mapped.node.quaternion.copy(mapped.restQuat).slerp(_scratchQuatA, w);
      }
    } else if (mapped.isHorizontalArmRest) {
      // Relax horizontal T-pose arms even on bones without explicit delta
      const dropZ =
        boneName === 'leftUpperArm'
          ? rigMap.family === 'vrm'
            ? 1.12
            : -1.12
          : rigMap.family === 'vrm'
            ? -1.12
            : 1.12;
      _scratchEuler.set(0.06, 0, dropZ, 'XYZ');
      _scratchDeltaQ.setFromEuler(_scratchEuler);
      _scratchQuatA.copy(mapped.restQuat).multiply(_scratchDeltaQ);
      mapped.node.quaternion.copy(_scratchQuatA);
    }

    if (boneName === 'hips') {
      // Scale canonical meter offset to the rig's local hips coordinate scale (e.g. cm in FBX vs m in VRM)
      const localUnitScale = Math.abs(mapped.restPos.y) > 12 ? 100 : 1;
      mapped.node.position.set(
        mapped.restPos.x + hipsOffset[0] * localUnitScale * w,
        mapped.restPos.y + hipsOffset[1] * localUnitScale * w,
        mapped.restPos.z + hipsOffset[2] * localUnitScale * w
      );
    }
  }
}
