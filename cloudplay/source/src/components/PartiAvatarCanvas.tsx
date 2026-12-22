import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { ColladaLoader } from 'three/examples/jsm/loaders/ColladaLoader.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { PLYLoader } from 'three/examples/jsm/loaders/PLYLoader.js';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import { MToonMaterial, VRM, VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';
import type { IAudioEngine } from '../audio/types';
import type {
  AvatarAppearance,
  AvatarGraphicStyle,
  StemReactivityRig,
} from '../muse/museEngine';
import {
  analyzeAndExtractMotionPattern,
  applyCanonicalPoseToRigMap,
  buildUniversalRigMap,
  type MotionAnalysisReport,
  type SkeletonFamily,
  type UniversalRigMap,
} from '../muse/skeletonRetargeter';
import {
  BUILTIN_DANCE_CAPTURES,
  blendPoseBuffers,
  classifyTrackForDance,
  computeTempoSyncRate,
  createCanonicalPoseBuffer,
  createSongDanceRoutine,
  sampleCaptureIntoBuffer,
  type CanonicalPoseBuffer,
  type DanceCaptureRecord,
  type SongDanceRoutine,
} from '../muse/danceCaptureDatabase';
import {
  buildDanceCaptureRecordFromReport,
  saveDanceCapture,
} from '../storage/danceCaptureVault';
import {
  overrideClothMeshFabric,
  resetAvatarClothRig,
  scanAndBuildClothRig,
  stepAvatarClothRig,
  type AvatarClothRig,
  type DetectedClothMeshSummary,
  type FabricMaterialId,
} from '../muse/clothMeshSolver';
import type { Track } from '../sources/types';

export type PartiMotionMode = 'auto' | 'dance' | 'idle';

export interface PartiMotionLiveStatus {
  primarySkeletonFamily: SkeletonFamily;
  primarySkeletonLabel: string;
  primaryMappedBones: number;
  museSkeletonFamily?: SkeletonFamily;
  museSkeletonLabel?: string;
  museMappedBones?: number;
  modeResolved: 'dance' | 'idle';
  genreLabel: string;
  songBpm: number;
  tempoSyncRate: number;
  activePatternName: string;
  nextPatternName: string | null;
  blendAlpha: number;
  routineNames: string[];
  lastExtractedName: string | null;
  clothMeshes: DetectedClothMeshSummary[];
  clothTotalVerts: number;
}

export interface PartiActorSpec {
  id: string;
  label: string;
  appearance: AvatarAppearance;
  rig: StemReactivityRig;
  customModelUrl?: string | null;
  mood?: 'hyped' | 'skeptical' | 'absorbed' | 'unimpressed' | 'inspired' | 'paused';
}

export interface PartiAvatarCanvasProps {
  engine: IAudioEngine;
  playing: boolean;
  mode: 'calibration' | 'parti-half' | 'parti-full';
  fullStageVariant?: 'abstraction' | 'beatmatch';
  /** Transparent WebGL background so the Visual Mix Circle shines behind the 3D avatars in the same room */
  transparentStage?: boolean;
  primaryActor: PartiActorSpec;
  museActor?: PartiActorSpec | null;
  /** Optional 3rd Parti room avatar (strictly capped at 3 total actors: primary + muse + guest) */
  guestActor?: PartiActorSpec | null;
  currentTrack?: Track | null;
  detectedBpm?: number | null;
  motionMode?: PartiMotionMode;
  pinnedCaptureId?: string | null;
  routineSeed?: number;
  danceCaptures?: DanceCaptureRecord[];
  clothPhysicsEnabled?: boolean;
  clothFabricOverrides?: Record<string, FabricMaterialId>;
  onMotionCaptured?: (capture: DanceCaptureRecord, report: MotionAnalysisReport) => void;
  onMotionStatus?: (status: PartiMotionLiveStatus) => void;
  onEnergyFrame?: (energy: { bass: number; mid: number; treble: number }) => void;
  className?: string;
}

interface SpringState {
  angleX: number;
  angleZ: number;
  velX: number;
  velZ: number;
}

interface RigHandles {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  torsoGroup?: THREE.Group;
  headGroup?: THREE.Group;
  hairSwayGroup?: THREE.Group;
  scarfSwayGroup?: THREE.Group;
  blinkShutters?: THREE.Mesh[];
  leftBrow?: THREE.Mesh;
  rightBrow?: THREE.Mesh;
  mouthMesh?: THREE.Mesh;
  leftArm?: THREE.Group;
  rightArm?: THREE.Group;
  leftForearm?: THREE.Group;
  rightForearm?: THREE.Group;
  leftThigh?: THREE.Group;
  rightThigh?: THREE.Group;
  leftShin?: THREE.Group;
  rightShin?: THREE.Group;
  bassCoreMat?: THREE.MeshStandardMaterial;
  accentMat?: THREE.MeshStandardMaterial;
  haloMesh?: THREE.Object3D;
  wheelMeshes?: THREE.Object3D[];
  spoilerMesh?: THREE.Object3D;
  thrusterMeshes?: THREE.Object3D[];
  /** Native @pixiv/three-vrm VRM 0.x / 1.0 instance with spring-bones & expressions */
  vrm?: VRM | null;
  vrmHipsBaseY?: number;
  /** Universal retargeting map across Mixamo, Unreal (UE4/UE5), VRM, Rigify & Humanoid rigs */
  rigMap?: UniversalRigMap | null;
  motionReport?: MotionAnalysisReport | null;
  /** Real-time NeDO-inspired fabric-labeled cloth mesh rig */
  clothRig?: AvatarClothRig | null;
  prevHipX?: number;
  prevHipY?: number;
  prevYaw?: number;
  isCustomModel?: boolean;
  hairSpring: SpringState;
  scarfSpring: SpringState;
  smoothNod: number;
  smoothBounce: number;
  smoothSway: number;
}

// Pre-allocated scratch colors to avoid allocations inside loops
const _scratchColor = new THREE.Color();
const _amberRimColor = new THREE.Color(0xe08e45);

function createCoolCelShadow(baseHex: string | number, factor = 0.44): THREE.Color {
  const base = new THREE.Color(baseHex);
  const coolShadow = new THREE.Color('#211A38');
  return base.clone().lerp(coolShadow, factor);
}

/**
 * Authentic @pixiv/three-vrm MToonMaterial factory for the built-in stylized House Pack.
 * Commits to intentional cel-shading / high-contrast rim silhouettes instead of
 * uncanny plastic PBR skin.
 */
function createStylizedMToonMaterial(
  baseHex: string | number,
  graphicStyle: AvatarGraphicStyle,
  rimAccentHex: string | number,
  options?: {
    map?: THREE.Texture;
    emissive?: string | number;
    emissiveIntensity?: number;
    isSkin?: boolean;
    isNoirHighlight?: boolean;
  }
): MToonMaterial {
  const isNoir = graphicStyle === 'noir-silhouette';
  const isMatte = graphicStyle === 'studio-matte';

  const baseColor = isNoir && !options?.isNoirHighlight
    ? new THREE.Color('#0B0E17')
    : new THREE.Color(baseHex);

  const shadeColor = isNoir && !options?.isNoirHighlight
    ? new THREE.Color('#04060B')
    : options?.isSkin
      ? new THREE.Color(baseHex).lerp(new THREE.Color('#6C3B47'), 0.36)
      : createCoolCelShadow(baseHex, isMatte ? 0.32 : 0.46);

  const rimColor = isNoir
    ? new THREE.Color(rimAccentHex)
    : isMatte
      ? new THREE.Color('#F5D7B5').lerp(new THREE.Color(rimAccentHex), 0.35)
      : new THREE.Color(rimAccentHex).lerp(new THREE.Color('#E0F2FE'), 0.32);

  return new MToonMaterial({
    color: baseColor,
    map: options?.map,
    shadeColorFactor: shadeColor,
    shadingToonyFactor: isNoir ? 0.94 : isMatte ? 0.46 : 0.88,
    shadingShiftFactor: isNoir ? -0.14 : isMatte ? -0.12 : -0.05,
    giEqualizationFactor: isNoir ? 0.1 : 0.48,
    parametricRimColorFactor: rimColor,
    parametricRimFresnelPowerFactor: isNoir ? 2.0 : isMatte ? 4.4 : 3.2,
    parametricRimLiftFactor: isNoir ? 0.34 : isMatte ? 0.08 : 0.16,
    rimLightingMixFactor: isNoir ? 0.1 : 0.32,
    emissive: options?.emissive ? new THREE.Color(options.emissive) : new THREE.Color(0x000000),
    emissiveIntensity: options?.emissiveIntensity ?? 0,
  });
}

/**
 * Generates a crisp 512x512 cel-shaded graphic face texture mapped cleanly onto the front
 * of the LatheGeometry head (eliminates protruding plastic sphere eyeballs & uncanny clay look).
 */
function createStylizedFaceTexture(
  skinHex: string,
  accentHex: string,
  graphicStyle: AvatarGraphicStyle,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const isNoir = graphicStyle === 'noir-silhouette';
    ctx.fillStyle = isNoir ? '#0B0E17' : skinHex;
    ctx.fillRect(0, 0, size, size);

    // Subtle soft graphic cheek warmth / cel blush (only in MToon Cel & Designer Matte)
    if (!isNoir) {
      for (const cx of [190, 322]) {
        const blush = ctx.createRadialGradient(cx, 290, 4, cx, 290, 36);
        blush.addColorStop(0, 'rgba(218, 108, 108, 0.22)');
        blush.addColorStop(1, 'rgba(218, 108, 108, 0)');
        ctx.fillStyle = blush;
        ctx.beginPath();
        ctx.arc(cx, 290, 36, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Center of front face on Three.js LatheGeometry sits at u = 0.25 or 0.5 depending on rotation;
    // we rotate cranium so u = 0.5 (x = 256) faces directly +Z toward the camera!
    const drawEye = (cx: number, flip: number) => {
      ctx.save();
      ctx.translate(cx, 250);
      ctx.scale(flip, 1);

      if (isNoir) {
        // High-contrast glowing graphic eye slits in Noir Silhouette style
        ctx.fillStyle = accentHex;
        ctx.beginPath();
        ctx.moveTo(-22, 2);
        ctx.quadraticCurveTo(0, -11, 22, -1);
        ctx.quadraticCurveTo(0, 8, -22, 2);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
        return;
      }

      // Clean almond sclera
      ctx.fillStyle = '#F8FAFC';
      ctx.beginPath();
      ctx.moveTo(-24, 3);
      ctx.quadraticCurveTo(-2, -15, 24, -1);
      ctx.quadraticCurveTo(0, 14, -24, 3);
      ctx.closePath();
      ctx.fill();

      // Stylized deep iris with accent lower bounce light
      ctx.save();
      ctx.clip();
      const irisGrad = ctx.createLinearGradient(0, -12, 0, 12);
      irisGrad.addColorStop(0, '#11131B');
      irisGrad.addColorStop(0.58, '#2C2333');
      irisGrad.addColorStop(1, accentHex);
      ctx.fillStyle = irisGrad;
      ctx.beginPath();
      ctx.ellipse(2, 0, 12.5, 13.5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Crisp dark pupil
      ctx.fillStyle = '#090A0F';
      ctx.beginPath();
      ctx.arc(2, 0, 5.6, 0, Math.PI * 2);
      ctx.fill();

      // Two graphic anime catchlights (gives instant life, zero dead-eye stare)
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(7, -5, 3.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(-3.5, 4.5, 1.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Sharp editorial upper lash ink stroke
      ctx.strokeStyle = '#111218';
      ctx.lineWidth = 5.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-25, 4);
      ctx.quadraticCurveTo(-2, -17, 26, -2);
      ctx.stroke();

      // Delicate lower lash accent
      ctx.strokeStyle = 'rgba(17, 18, 24, 0.45)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-14, 9);
      ctx.quadraticCurveTo(1, 13, 16, 7);
      ctx.stroke();

      ctx.restore();
    };

    drawEye(206, 1);
    drawEye(306, -1);

    // Subtle cel nose shadow wedge (sharp graphic nose read without uncanny bulbous geometry)
    if (!isNoir) {
      ctx.fillStyle = 'rgba(32, 20, 34, 0.24)';
      ctx.beginPath();
      ctx.moveTo(256, 264);
      ctx.lineTo(263, 296);
      ctx.lineTo(251, 300);
      ctx.closePath();
      ctx.fill();

      // Minimal graphic mouth line (resting calm smile)
      ctx.strokeStyle = 'rgba(64, 28, 36, 0.72)';
      ctx.lineWidth = 3.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(238, 336);
      ctx.quadraticCurveTo(256, 344, 274, 335);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  tex.needsUpdate = true;
  return tex;
}

function createStageFloorTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, 24, size / 2, size / 2, size / 2);
    grad.addColorStop(0, '#182032');
    grad.addColorStop(0.58, '#101522');
    grad.addColorStop(1, '#080B12');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    ctx.strokeStyle = 'rgba(34, 211, 238, 0.16)';
    ctx.lineWidth = 2;
    for (const r of [66, 130, 192, 244]) {
      ctx.beginPath();
      ctx.arc(size / 2, size / 2, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.strokeStyle = 'rgba(224, 142, 69, 0.1)';
    ctx.lineWidth = 1;
    for (let a = 0; a < 12; a++) {
      const ang = (a / 12) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(size / 2 + Math.cos(ang) * 44, size / 2 + Math.sin(ang) * 44);
      ctx.lineTo(size / 2 + Math.cos(ang) * 246, size / 2 + Math.sin(ang) * 246);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, 6, size / 2, size / 2, size / 2);
    grad.addColorStop(0, 'rgba(0,0,0,0.68)');
    grad.addColorStop(0.55, 'rgba(0,0,0,0.24)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  return new THREE.CanvasTexture(canvas);
}

/**
 * Helper to create tapered sculpted hair ribbon blades (replaces lumpy sphere clusters
 * with sharp, cel-shaded anime/editorial hair silhouettes).
 */
function createHairRibbonGeometry(
  points: THREE.Vector3[],
  radiusStart: number,
  radiusEnd: number,
  radialSegs = 6
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points);
  const tubularSegs = 12;
  const geo = new THREE.TubeGeometry(curve, tubularSegs, 1, radialSegs, false);
  const pos = geo.attributes.position;
  const ringVerts = radialSegs + 1;
  const center = new THREE.Vector3();
  const vert = new THREE.Vector3();

  for (let i = 0; i <= tubularSegs; i++) {
    const t = i / tubularSegs;
    curve.getPointAt(t, center);
    // Taper gently into a crisp sculpted tip
    const r = THREE.MathUtils.lerp(radiusStart, radiusEnd, Math.pow(t, 0.85));
    for (let j = 0; j < ringVerts; j++) {
      const idx = i * ringVerts + j;
      vert.fromBufferAttribute(pos, idx);
      vert.sub(center).multiplyScalar(r).add(center);
      pos.setXYZ(idx, vert.x, vert.y, vert.z);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds an art-directed, MToon cel-shaded stylized human avatar ("House Pack").
 * Uses authentic @pixiv/three-vrm MToonMaterial, crisp 2D-to-3D graphic face texture,
 * tapered sculpted hair ribbons with spring-lag physics, cropped streetwear jacket,
 * cuffed trousers, chunky grounded sneakers, and inverted-hull ink outlines.
 */
function buildStylizedHouseAvatar(
  appearance: AvatarAppearance,
  maxAnisotropy: number
): RigHandles {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const graphicStyle: AvatarGraphicStyle = appearance.graphicStyle || 'mtoon-cel';
  const isNoir = graphicStyle === 'noir-silhouette';
  const skinHex = appearance.skinTone || '#7B4E34';
  const hairHex = appearance.hairColor || '#181414';
  const hairStyle = appearance.hairStyle || 'curls';
  const useInkOutline = appearance.inkOutline !== false;

  const outlineMat = new THREE.MeshBasicMaterial({
    color: isNoir ? new THREE.Color(appearance.accentColor) : new THREE.Color('#0C0E14'),
    side: THREE.BackSide,
  });

  function addInkContour(mesh: THREE.Mesh, thickness = 1.036) {
    if (!useInkOutline) return;
    const outline = new THREE.Mesh(mesh.geometry, outlineMat);
    outline.scale.setScalar(isNoir ? thickness + 0.014 : thickness);
    mesh.add(outline);
  }

  const faceTex = createStylizedFaceTexture(
    skinHex,
    appearance.accentColor,
    graphicStyle,
    maxAnisotropy
  );

  const skinMat = createStylizedMToonMaterial(skinHex, graphicStyle, appearance.accentColor, {
    isSkin: true,
  });
  const faceMat = createStylizedMToonMaterial('#FFFFFF', graphicStyle, appearance.accentColor, {
    map: faceTex,
    isSkin: true,
    isNoirHighlight: isNoir,
  });
  const hairMat = createStylizedMToonMaterial(hairHex, graphicStyle, appearance.accentColor);
  const jacketMat = createStylizedMToonMaterial(
    appearance.primaryColor,
    graphicStyle,
    appearance.accentColor
  );
  const trouserMat = createStylizedMToonMaterial(
    appearance.secondaryColor,
    graphicStyle,
    appearance.accentColor
  );
  const soleMat = createStylizedMToonMaterial(
    isNoir ? '#151B2B' : '#EEF1F6',
    graphicStyle,
    appearance.accentColor
  );
  const innerTeeMat = createStylizedMToonMaterial(
    isNoir ? '#121826' : '#E5E7EB',
    graphicStyle,
    appearance.accentColor
  );

  const accentMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(appearance.accentColor),
    emissive: new THREE.Color(appearance.accentColor),
    emissiveIntensity: isNoir ? 1.15 : 0.72,
    roughness: 0.25,
    metalness: 0.28,
  });
  const bassCoreMat = accentMat.clone();

  // --- Articulated Tapered Streetwear Legs (grounded flush at y = 0) ---
  const thighProfile = [
    new THREE.Vector2(0.068, -0.37),
    new THREE.Vector2(0.076, -0.24),
    new THREE.Vector2(0.088, -0.1),
    new THREE.Vector2(0.094, 0.0),
    new THREE.Vector2(0.064, 0.03),
  ];
  const thighGeo = new THREE.LatheGeometry(thighProfile, 16);

  const calfProfile = [
    new THREE.Vector2(0.052, -0.36), // cuffed ankle hem
    new THREE.Vector2(0.074, -0.27), // relaxed streetwear drape
    new THREE.Vector2(0.076, -0.12),
    new THREE.Vector2(0.066, 0.0),
  ];
  const calfGeo = new THREE.LatheGeometry(calfProfile, 16);

  function buildSneaker(side: -1 | 1): THREE.Group {
    const shoe = new THREE.Group();
    // Chunky sculpted midsole flush at y = 0 (ankle pivot sits at y = 0.09 -> sole bottom at -0.09)
    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.114, 0.036, 0.248), soleMat);
    sole.position.set(0, -0.072, 0.044);
    sole.castShadow = true;
    addInkContour(sole, 1.045);

    const toeCap = new THREE.Mesh(new THREE.CapsuleGeometry(0.048, 0.11, 6, 12), trouserMat);
    toeCap.rotation.x = Math.PI / 2;
    toeCap.scale.set(1.12, 1.0, 0.78);
    toeCap.position.set(0, -0.038, 0.046);
    toeCap.castShadow = true;
    addInkContour(toeCap, 1.04);

    const highCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.054, 0.062, 12), jacketMat);
    highCollar.position.set(0, -0.01, -0.012);

    const accentStripe = new THREE.Mesh(new THREE.BoxGeometry(0.118, 0.014, 0.125), accentMat);
    accentStripe.position.set(side * 0.002, -0.052, 0.044);

    shoe.add(sole, toeCap, highCollar, accentStripe);
    return shoe;
  }

  function buildLeg(side: -1 | 1): { thigh: THREE.Group; shin: THREE.Group } {
    const thigh = new THREE.Group();
    thigh.position.set(side * 0.116, 0.84, 0);

    const thighMesh = new THREE.Mesh(thighGeo, trouserMat);
    thighMesh.castShadow = true;
    addInkContour(thighMesh, 1.036);
    thigh.add(thighMesh);

    const shin = new THREE.Group();
    shin.position.set(0, -0.37, 0);
    const calfMesh = new THREE.Mesh(calfGeo, trouserMat);
    calfMesh.castShadow = true;
    addInkContour(calfMesh, 1.036);
    shin.add(calfMesh);

    const shoe = buildSneaker(side);
    shoe.position.set(0, -0.38, 0);
    shin.add(shoe);

    thigh.add(shin);
    return { thigh, shin };
  }

  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);
  bodyPivot.add(leftLeg.thigh, rightLeg.thigh);

  // --- Stylized Cropped Studio Bomber / Coach Jacket Torso ---
  const torsoGroup = new THREE.Group();
  torsoGroup.position.set(0, 0.84, 0);

  const pelvis = new THREE.Mesh(new THREE.SphereGeometry(0.162, 16, 12), trouserMat);
  pelvis.scale.set(1.16, 0.65, 0.76);
  pelvis.position.set(0, 0.02, 0);
  torsoGroup.add(pelvis);

  const torsoProfile = [
    new THREE.Vector2(0.16, 0.02),
    new THREE.Vector2(0.148, 0.1),  // cropped jacket hem
    new THREE.Vector2(0.164, 0.25), // crisp mid-torso
    new THREE.Vector2(0.194, 0.42), // structured chest
    new THREE.Vector2(0.204, 0.5),  // sharp streetwear shoulders
    new THREE.Vector2(0.125, 0.565),
    new THREE.Vector2(0.072, 0.595),
  ];
  const torsoMesh = new THREE.Mesh(new THREE.LatheGeometry(torsoProfile, 22), jacketMat);
  torsoMesh.scale.set(1.18, 1.0, 0.72);
  torsoMesh.castShadow = true;
  addInkContour(torsoMesh, 1.034);
  torsoGroup.add(torsoMesh);

  // Crisp inner tee V-panel + upturned structured studio collar
  const teePanel = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.24, 0.025), innerTeeMat);
  teePanel.position.set(0, 0.43, 0.13);
  torsoGroup.add(teePanel);

  const poppedCollar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.096, 0.088, 0.072, 18, 1, true, Math.PI * 0.2, Math.PI * 1.6),
    jacketMat
  );
  poppedCollar.position.set(0, 0.585, -0.008);
  poppedCollar.rotation.y = Math.PI;
  addInkContour(poppedCollar, 1.045);
  torsoGroup.add(poppedCollar);

  // Secondary Spring-Lagged Scarf / Jacket Strap Group
  const scarfSwayGroup = new THREE.Group();
  scarfSwayGroup.position.set(0, 0.56, 0.01);
  const scarfRing = new THREE.Mesh(new THREE.TorusGeometry(0.088, 0.022, 8, 22), accentMat);
  scarfRing.rotation.x = Math.PI / 2 + 0.12;
  addInkContour(scarfRing, 1.06);
  const scarfRibbonGeo = createHairRibbonGeometry(
    [
      new THREE.Vector3(0.042, -0.01, 0.105),
      new THREE.Vector3(0.056, -0.1, 0.132),
      new THREE.Vector3(0.048, -0.21, 0.138),
    ],
    0.028,
    0.016,
    6
  );
  const scarfTail = new THREE.Mesh(scarfRibbonGeo, accentMat);
  addInkContour(scarfTail, 1.06);
  scarfSwayGroup.add(scarfRing, scarfTail);
  torsoGroup.add(scarfSwayGroup);

  // Minimal 3-bar sound-reactive chest lapel pin
  const emblemGroup = new THREE.Group();
  emblemGroup.position.set(-0.096, 0.44, 0.138);
  emblemGroup.rotation.y = -0.24;
  for (let i = 0; i < 3; i++) {
    const h = i === 1 ? 0.036 : 0.022;
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.007, h, 0.006), bassCoreMat);
    bar.position.set((i - 1) * 0.012, 0, 0);
    emblemGroup.add(bar);
  }
  torsoGroup.add(emblemGroup);
  bodyPivot.add(torsoGroup);

  // --- Articulated Relaxed Streetwear Arms (natural posture, zero robotic flapping) ---
  const upperArmGeo = new THREE.CapsuleGeometry(0.052, 0.21, 6, 12);
  const forearmGeo = new THREE.CapsuleGeometry(0.044, 0.19, 6, 12);

  function buildStylizedHand(): THREE.Group {
    const hand = new THREE.Group();
    const palm = new THREE.Mesh(new THREE.CapsuleGeometry(0.03, 0.052, 5, 10), skinMat);
    palm.scale.set(0.95, 1.0, 0.62);
    palm.position.set(0, -0.052, 0.006);
    addInkContour(palm, 1.045);
    hand.add(palm);
    return hand;
  }

  function buildArm(side: -1 | 1): { arm: THREE.Group; forearm: THREE.Group } {
    const arm = new THREE.Group();
    arm.position.set(side * 0.248, 0.485, 0.0);

    const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.068, 14, 12), jacketMat);
    shoulder.castShadow = true;
    addInkContour(shoulder, 1.04);
    arm.add(shoulder);

    const upperArm = new THREE.Mesh(upperArmGeo, jacketMat);
    upperArm.position.set(side * 0.012, -0.145, 0.0);
    upperArm.rotation.z = side * 0.06;
    upperArm.castShadow = true;
    addInkContour(upperArm, 1.038);
    arm.add(upperArm);

    const forearm = new THREE.Group();
    forearm.position.set(side * 0.022, -0.285, 0.0);

    const lowerLimb = new THREE.Mesh(forearmGeo, jacketMat);
    lowerLimb.position.set(0, -0.12, 0.0);
    lowerLimb.castShadow = true;
    addInkContour(lowerLimb, 1.038);
    forearm.add(lowerLimb);

    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.042, 0.008, 6, 14), accentMat);
    cuff.rotation.x = Math.PI / 2;
    cuff.position.set(0, -0.218, 0);
    forearm.add(cuff);

    const hand = buildStylizedHand();
    hand.position.set(0, -0.228, 0);
    forearm.add(hand);

    arm.add(forearm);
    return { arm, forearm };
  }

  const leftArmRig = buildArm(-1);
  const rightArmRig = buildArm(1);
  torsoGroup.add(leftArmRig.arm, rightArmRig.arm);

  // --- Sculpted Stylized Head + Graphic Face Texture + Animated Blink Shutters + Sculpted Hair Blades ---
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.615, 0.006);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.058, 0.1, 14), skinMat);
  neck.position.set(0, 0.018, -0.006);
  headGroup.add(neck);

  // Clean anime/editorial head silhouette via LatheGeometry
  const headProfile = [
    new THREE.Vector2(0.0, 0.045),
    new THREE.Vector2(0.042, 0.054), // crisp chin
    new THREE.Vector2(0.08, 0.095),  // sleek jawline
    new THREE.Vector2(0.106, 0.155), // cheekbones
    new THREE.Vector2(0.114, 0.218), // temples
    new THREE.Vector2(0.106, 0.272), // forehead
    new THREE.Vector2(0.072, 0.308), // crown
    new THREE.Vector2(0.0, 0.32),
  ];
  const headGeo = new THREE.LatheGeometry(headProfile, 28);
  const cranium = new THREE.Mesh(headGeo, faceMat);
  // Rotate so UV u=0.5 faces directly +Z (towards camera)
  cranium.rotation.y = -Math.PI / 2;
  cranium.scale.set(1.04, 1.0, 0.94);
  cranium.castShadow = true;
  addInkContour(cranium, 1.036);
  headGroup.add(cranium);

  // Minimal clean stylized ears
  const earGeo = new THREE.SphereGeometry(0.022, 10, 8);
  for (const side of [-1, 1] as const) {
    const ear = new THREE.Mesh(earGeo, skinMat);
    ear.scale.set(0.42, 1.24, 0.72);
    ear.position.set(side * 0.105, 0.175, -0.008);
    headGroup.add(ear);
  }

  // Conforming Blink Shutters (matches skin tone cleanly to close eyes during blink!)
  const blinkShutters: THREE.Mesh[] = [];
  const shutterGeo = new THREE.BoxGeometry(0.044, 0.026, 0.006);
  for (const side of [-1, 1] as const) {
    const shutter = new THREE.Mesh(shutterGeo, skinMat);
    shutter.position.set(side * 0.036, 0.194, 0.112);
    shutter.rotation.y = side * 0.24;
    shutter.scale.y = 0.001;
    shutter.visible = false;
    headGroup.add(shutter);
    blinkShutters.push(shutter);
  }

  // Crisp Graphic Eyebrows (tilt & raise dynamically with mood)
  const browGeo = new THREE.BoxGeometry(0.038, 0.007, 0.006);
  const browMat = isNoir ? accentMat : hairMat;
  const leftBrow = new THREE.Mesh(browGeo, browMat);
  leftBrow.position.set(-0.038, 0.222, 0.109);
  leftBrow.rotation.y = -0.22;
  const rightBrow = new THREE.Mesh(browGeo, browMat);
  rightBrow.position.set(0.038, 0.222, 0.109);
  rightBrow.rotation.y = 0.22;
  headGroup.add(leftBrow, rightBrow);

  // Subtle mood-reactive mouth accent strip (clean graphic line, opens subtly when hyped/inspired)
  const mouthMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.034, 0.006, 0.005),
    isNoir ? accentMat : new THREE.MeshBasicMaterial({ color: '#421C24' })
  );
  mouthMesh.position.set(0, 0.114, 0.105);
  mouthMesh.visible = false;
  headGroup.add(mouthMesh);

  // --- Sculpted Sweeping Hair Silhouette + Secondary Spring-Lagged Hair Group ---
  const hairBaseCap = new THREE.Mesh(
    new THREE.SphereGeometry(0.119, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.6),
    hairMat
  );
  hairBaseCap.scale.set(0.98, 1.06, 1.1);
  hairBaseCap.position.set(0, 0.218, -0.012);
  hairBaseCap.rotation.x = -0.18;
  hairBaseCap.castShadow = true;
  addInkContour(hairBaseCap, 1.04);
  headGroup.add(hairBaseCap);

  const hairSwayGroup = new THREE.Group();
  hairSwayGroup.position.set(0, 0.24, -0.02);

  if (hairStyle === 'curls' || hairStyle === 'waves') {
    // Sweeping sculpted anime/editorial hair blades framing face & back (replaces sphere snowmen!)
    const lockCount = hairStyle === 'curls' ? 9 : 7;
    for (let i = 0; i < lockCount; i++) {
      const t = i / (lockCount - 1);
      const ang = -Math.PI * 0.62 + t * Math.PI * 1.24; // left cheek -> back -> right cheek
      const sx = Math.sin(ang) * 0.112;
      const sz = -Math.cos(ang) * 0.108;
      const waveOut = hairStyle === 'curls' ? 0.048 : 0.032;
      const dropY = hairStyle === 'curls' ? -0.22 : -0.26;
      const geo = createHairRibbonGeometry(
        [
          new THREE.Vector3(sx * 0.78, 0.04, sz * 0.78),
          new THREE.Vector3(sx * 1.15 + Math.sin(ang) * waveOut, -0.05, sz * 1.15 - Math.cos(ang) * waveOut),
          new THREE.Vector3(sx * 1.05, dropY * 0.65, sz * 1.08),
          new THREE.Vector3(sx * 0.85, dropY, sz * 0.92),
        ],
        hairStyle === 'curls' ? 0.046 : 0.038,
        0.012,
        7
      );
      const blade = new THREE.Mesh(geo, hairMat);
      blade.castShadow = true;
      addInkContour(blade, 1.05);
      hairSwayGroup.add(blade);
    }
    // Sweeping crown volume & asymmetric side fringe
    const fringeGeo = createHairRibbonGeometry(
      [
        new THREE.Vector3(-0.04, 0.075, 0.06),
        new THREE.Vector3(0.02, 0.055, 0.118),
        new THREE.Vector3(0.088, -0.008, 0.105),
      ],
      0.036,
      0.01,
      6
    );
    const fringe = new THREE.Mesh(fringeGeo, hairMat);
    addInkContour(fringe, 1.05);
    hairSwayGroup.add(fringe);
  } else if (hairStyle === 'locs') {
    for (let i = 0; i < 10; i++) {
      const ang = -Math.PI * 0.65 + (i / 9) * Math.PI * 1.3;
      const sx = Math.sin(ang) * 0.11;
      const sz = -Math.cos(ang) * 0.106;
      const geo = createHairRibbonGeometry(
        [
          new THREE.Vector3(sx * 0.8, 0.045, sz * 0.8),
          new THREE.Vector3(sx * 1.06, -0.08, sz * 1.06),
          new THREE.Vector3(sx * 1.02, -0.24, sz * 1.02),
        ],
        0.022,
        0.015,
        6
      );
      const loc = new THREE.Mesh(geo, hairMat);
      addInkContour(loc, 1.055);
      hairSwayGroup.add(loc);
    }
  } else if (hairStyle === 'bun') {
    const bun = new THREE.Mesh(new THREE.SphereGeometry(0.064, 14, 12), hairMat);
    bun.position.set(0, 0.11, -0.035);
    addInkContour(bun, 1.05);
    const tie = new THREE.Mesh(new THREE.TorusGeometry(0.046, 0.009, 6, 16), accentMat);
    tie.rotation.x = Math.PI / 2 - 0.25;
    tie.position.set(0, 0.08, -0.026);
    hairSwayGroup.add(bun, tie);
  } else if (hairStyle === 'fade') {
    const topFade = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.098, 0.052, 16), hairMat);
    topFade.scale.set(0.98, 1.0, 1.12);
    topFade.position.set(0, 0.072, 0.018);
    addInkContour(topFade, 1.045);
    hairSwayGroup.add(topFade);
  } else {
    // Sharp angular streetwear crop with graphic bangs
    for (let i = -2; i <= 2; i++) {
      const geo = createHairRibbonGeometry(
        [
          new THREE.Vector3(i * 0.028, 0.075, 0.02),
          new THREE.Vector3(i * 0.034, 0.045, 0.115),
          new THREE.Vector3(i * 0.038 + 0.012, -0.012, 0.12),
        ],
        0.028,
        0.007,
        5
      );
      const spike = new THREE.Mesh(geo, hairMat);
      addInkContour(spike, 1.05);
      hairSwayGroup.add(spike);
    }
  }
  headGroup.add(hairSwayGroup);

  // --- Stylized Studio Accessory (Headphones / Wrap-Around Shades / Halo / Acoustic Cuffs) ---
  let haloMesh: THREE.Object3D | undefined;
  if (appearance.accentStyle === 'headphones') {
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.132, 0.014, 8, 24, Math.PI), jacketMat);
    band.position.set(0, 0.218, -0.006);
    addInkContour(band, 1.06);
    for (const side of [-1, 1] as const) {
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.046, 0.034, 16), jacketMat);
      cup.rotation.z = Math.PI / 2;
      cup.position.set(side * 0.128, 0.175, -0.006);
      addInkContour(cup, 1.05);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.006, 6, 18), accentMat);
      ring.rotation.y = Math.PI / 2;
      ring.position.set(side * 0.147, 0.175, -0.006);
      headGroup.add(cup, ring);
    }
    headGroup.add(band);
    haloMesh = band;
  } else if (appearance.accentStyle === 'halo') {
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.168, 0.011, 8, 32), accentMat);
    halo.rotation.x = Math.PI / 2;
    halo.position.set(0, 0.4, -0.01);
    headGroup.add(halo);
    haloMesh = halo;
  } else if (appearance.accentStyle === 'fins') {
    const cuffGeo = new THREE.ConeGeometry(0.017, 0.088, 6);
    const lFin = new THREE.Mesh(cuffGeo, accentMat);
    lFin.position.set(-0.122, 0.21, -0.01);
    lFin.rotation.z = 0.52;
    const rFin = new THREE.Mesh(cuffGeo, accentMat);
    rFin.position.set(0.122, 0.21, -0.01);
    rFin.rotation.z = -0.52;
    headGroup.add(lFin, rFin);
    haloMesh = lFin;
  } else {
    // Sharp wrap-around streetwear shades (glossy translucent lens + glowing rim)
    const lensMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(appearance.accentColor),
      emissive: new THREE.Color(appearance.accentColor),
      emissiveIntensity: isNoir ? 0.65 : 0.25,
      roughness: 0.12,
      metalness: 0.4,
      transparent: true,
      opacity: isNoir ? 0.85 : 0.56,
    });
    const lens = new THREE.Mesh(
      new THREE.CylinderGeometry(0.122, 0.122, 0.036, 16, 1, true, -Math.PI * 0.34, Math.PI * 0.68),
      lensMat
    );
    lens.position.set(0, 0.194, 0.004);
    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(0.123, 0.005, 6, 20, Math.PI * 0.68),
      accentMat
    );
    rim.rotation.x = Math.PI / 2;
    rim.rotation.z = -Math.PI * 0.84;
    rim.position.set(0, 0.212, 0.004);
    headGroup.add(lens, rim);
    haloMesh = rim;
  }

  torsoGroup.add(headGroup);
  root.scale.setScalar(appearance.proportionScale || 1);

  return {
    root,
    bodyPivot,
    torsoGroup,
    headGroup,
    hairSwayGroup,
    scarfSwayGroup,
    blinkShutters,
    leftBrow,
    rightBrow,
    mouthMesh,
    leftArm: leftArmRig.arm,
    rightArm: rightArmRig.arm,
    leftForearm: leftArmRig.forearm,
    rightForearm: rightArmRig.forearm,
    leftThigh: leftLeg.thigh,
    rightThigh: rightLeg.thigh,
    leftShin: leftLeg.shin,
    rightShin: rightLeg.shin,
    bassCoreMat,
    accentMat,
    haloMesh,
    hairSpring: { angleX: 0, angleZ: 0, velX: 0, velZ: 0 },
    scarfSpring: { angleX: 0, angleZ: 0, velX: 0, velZ: 0 },
    smoothNod: 0,
    smoothBounce: 0,
    smoothSway: 0,
  };
}

function buildBeatVehicleActor(appearance: AvatarAppearance): RigHandles {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const graphicStyle: AvatarGraphicStyle = appearance.graphicStyle || 'mtoon-cel';
  const primaryMat = createStylizedMToonMaterial(
    appearance.primaryColor,
    graphicStyle,
    appearance.accentColor
  );
  const secondaryMat = createStylizedMToonMaterial(
    appearance.secondaryColor,
    graphicStyle,
    appearance.accentColor
  );
  const canopyMat = createStylizedMToonMaterial('#0D1321', graphicStyle, appearance.accentColor);
  const accentMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(appearance.accentColor),
    emissive: new THREE.Color(appearance.accentColor),
    emissiveIntensity: 0.9,
    roughness: 0.24,
    metalness: 0.35,
  });
  const bassCoreMat = accentMat.clone();

  const wheelGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.16, 20);
  const rimGeo = new THREE.TorusGeometry(0.14, 0.022, 8, 20);
  const wheelCoords: Array<[number, number]> = [
    [-0.56, 0.54],
    [0.56, 0.54],
    [-0.58, -0.54],
    [0.58, -0.54],
  ];
  const wheelMeshes: THREE.Object3D[] = [];
  for (const [wx, wz] of wheelCoords) {
    const wheelGroup = new THREE.Group();
    wheelGroup.position.set(wx, 0.22, wz);
    const tire = new THREE.Mesh(wheelGeo, secondaryMat);
    tire.rotation.z = Math.PI / 2;
    tire.castShadow = true;
    const rim = new THREE.Mesh(rimGeo, bassCoreMat);
    rim.rotation.y = Math.PI / 2;
    rim.position.x = wx > 0 ? 0.082 : -0.082;
    wheelGroup.add(tire, rim);
    root.add(wheelGroup);
    wheelMeshes.push(wheelGroup);
  }

  const hull = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.34, 1.56), primaryMat);
  hull.position.set(0, 0.44, 0);
  hull.castShadow = true;
  bodyPivot.add(hull);

  const nose = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.2, 0.45), primaryMat);
  nose.position.set(0, 0.42, 0.84);
  nose.rotation.x = 0.22;
  nose.castShadow = true;
  bodyPivot.add(nose);

  const headlamp = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.065, 0.05), accentMat);
  headlamp.position.set(0, 0.43, 1.05);
  bodyPivot.add(headlamp);

  const canopy = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.28, 0.84), canopyMat);
  canopy.position.set(0, 0.72, -0.05);
  canopy.castShadow = true;
  bodyPivot.add(canopy);

  const spoilerGroup = new THREE.Group();
  spoilerGroup.position.set(0, 0.78, -0.7);
  const strutL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.22, 0.14), secondaryMat);
  strutL.position.set(-0.36, 0, 0);
  const strutR = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.22, 0.14), secondaryMat);
  strutR.position.set(0.36, 0, 0);
  const wing = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.06, 0.24), accentMat);
  wing.position.set(0, 0.12, -0.02);
  spoilerGroup.add(strutL, strutR, wing);
  bodyPivot.add(spoilerGroup);

  const thrusterGeo = new THREE.CylinderGeometry(0.11, 0.14, 0.18, 16);
  const thrusterL = new THREE.Mesh(thrusterGeo, bassCoreMat);
  thrusterL.rotation.x = Math.PI / 2;
  thrusterL.position.set(-0.28, 0.42, -0.82);
  const thrusterR = new THREE.Mesh(thrusterGeo, bassCoreMat);
  thrusterR.rotation.x = Math.PI / 2;
  thrusterR.position.set(0.28, 0.42, -0.82);
  bodyPivot.add(thrusterL, thrusterR);

  let haloMesh: THREE.Object3D | undefined;
  if (appearance.accentStyle === 'halo') {
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.025, 10, 32), accentMat);
    halo.rotation.x = Math.PI / 2;
    halo.position.set(0, 1.02, -0.05);
    bodyPivot.add(halo);
    haloMesh = halo;
  }

  root.scale.setScalar((appearance.proportionScale || 1) * 0.94);

  return {
    root,
    bodyPivot,
    bassCoreMat,
    accentMat,
    haloMesh,
    wheelMeshes,
    spoilerMesh: spoilerGroup,
    thrusterMeshes: [thrusterL, thrusterR],
    hairSpring: { angleX: 0, angleZ: 0, velX: 0, velZ: 0 },
    scarfSpring: { angleX: 0, angleZ: 0, velX: 0, velZ: 0 },
    smoothNod: 0,
    smoothBounce: 0,
    smoothSway: 0,
  };
}

function stepSpring(
  spring: SpringState,
  targetX: number,
  targetZ: number,
  stiffness: number,
  damping: number,
  dt: number
): void {
  const ax = (targetX - spring.angleX) * stiffness - spring.velX * damping;
  const az = (targetZ - spring.angleZ) * stiffness - spring.velZ * damping;
  spring.velX += ax * dt;
  spring.velZ += az * dt;
  spring.angleX += spring.velX * dt;
  spring.angleZ += spring.velZ * dt;
}

function disposeObject3D(obj: THREE.Object3D): void {
  obj.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.geometry) {
      mesh.geometry.dispose();
    }
    if (mesh.material) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        const std = m as THREE.MeshStandardMaterial;
        std.map?.dispose();
        std.emissiveMap?.dispose();
        std.normalMap?.dispose();
        std.roughnessMap?.dispose();
        std.metalnessMap?.dispose();
        m.dispose();
      }
    }
  });
}

let cachedSoftwareGl: boolean | null = null;
function detectSoftwareWebGL(): boolean {
  if (cachedSoftwareGl !== null) return cachedSoftwareGl;
  try {
    const probeGl = document.createElement('canvas').getContext('webgl2');
    let rendererStr = '';
    if (probeGl) {
      try {
        const ext = probeGl.getExtension('WEBGL_debug_renderer_info');
        rendererStr = String(
          ext
            ? probeGl.getParameter(ext.UNMASKED_RENDERER_WEBGL)
            : probeGl.getParameter(probeGl.RENDERER)
        );
      } catch {
        rendererStr = '';
      }
      probeGl.getExtension('WEBGL_lose_context')?.loseContext();
    }
    cachedSoftwareGl =
      !probeGl || /swiftshader|llvmpipe|softpipe|software|basic render/i.test(rendererStr);
  } catch {
    cachedSoftwareGl = true;
  }
  return cachedSoftwareGl;
}

export const PartiAvatarCanvas: React.FC<PartiAvatarCanvasProps> = ({
  engine,
  playing,
  mode,
  fullStageVariant = 'abstraction',
  transparentStage = false,
  primaryActor,
  museActor = null,
  guestActor = null,
  currentTrack = null,
  detectedBpm = null,
  motionMode = 'auto',
  pinnedCaptureId = null,
  routineSeed = 0,
  danceCaptures,
  clothPhysicsEnabled = true,
  clothFabricOverrides,
  onMotionCaptured,
  onMotionStatus,
  onEnergyFrame,
  className = '',
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const playingRef = useRef(playing);
  const primaryRef = useRef(primaryActor);
  const museRef = useRef(museActor);
  const guestRef = useRef(guestActor);
  const variantRef = useRef(fullStageVariant);
  const trackRef = useRef(currentTrack);
  const bpmRef = useRef(detectedBpm);
  const motionModeRef = useRef<PartiMotionMode>(motionMode);
  const pinnedCaptureIdRef = useRef<string | null>(pinnedCaptureId);
  const routineSeedRef = useRef(routineSeed);
  const danceCapturesRef = useRef<DanceCaptureRecord[]>(
    danceCaptures && danceCaptures.length > 0 ? danceCaptures : BUILTIN_DANCE_CAPTURES
  );
  const clothEnabledRef = useRef(clothPhysicsEnabled);
  const clothOverridesRef = useRef<Record<string, FabricMaterialId>>(clothFabricOverrides ?? {});
  const onMotionCapturedRef = useRef(onMotionCaptured);
  const onMotionStatusRef = useRef(onMotionStatus);
  const onEnergyRef = useRef(onEnergyFrame);

  playingRef.current = playing;
  primaryRef.current = primaryActor;
  museRef.current = museActor;
  guestRef.current = guestActor;
  variantRef.current = fullStageVariant;
  trackRef.current = currentTrack;
  bpmRef.current = detectedBpm;
  motionModeRef.current = motionMode;
  pinnedCaptureIdRef.current = pinnedCaptureId;
  routineSeedRef.current = routineSeed;
  danceCapturesRef.current =
    danceCaptures && danceCaptures.length > 0 ? danceCaptures : BUILTIN_DANCE_CAPTURES;
  clothEnabledRef.current = clothPhysicsEnabled;
  clothOverridesRef.current = clothFabricOverrides ?? {};
  onMotionCapturedRef.current = onMotionCaptured;
  onMotionStatusRef.current = onMotionStatus;
  onEnergyRef.current = onEnergyFrame;

  const actorSignature = JSON.stringify({
    mode,
    transparentStage,
    primary: primaryActor.appearance,
    primaryModel: primaryActor.customModelUrl ?? null,
    muse: museActor ? museActor.appearance : null,
    museModel: museActor?.customModelUrl ?? null,
    guest: guestActor ? guestActor.appearance : null,
    guestModel: guestActor?.customModelUrl ?? null,
  });

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let disposed = false;
    let rafId = 0;
    let timeoutId = 0;

    const width = Math.max(240, container.clientWidth || 640);
    const height = Math.max(180, container.clientHeight || 320);

    const isSoftwareGl = detectSoftwareWebGL();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: transparentStage,
        powerPreference: 'high-performance',
      });
    } catch {
      return;
    }
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    if (!isSoftwareGl) {
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    }
    if (transparentStage) {
      renderer.setClearColor(0x000000, 0);
    }

    const handleContextLost = (e: Event) => {
      e.preventDefault();
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();

    const scene = new THREE.Scene();
    const bgHex = mode === 'calibration' ? 0x0b0f18 : 0x080b13;
    if (!transparentStage) {
      scene.background = new THREE.Color(bgHex);
      scene.fog = new THREE.Fog(bgHex, 6.5, 19);
    }

    let envTarget: THREE.WebGLRenderTarget | null = null;
    if (!isSoftwareGl) {
      try {
        const pmrem = new THREE.PMREMGenerator(renderer);
        const roomEnv = new RoomEnvironment();
        envTarget = pmrem.fromScene(roomEnv, 0.04);
        scene.environment = envTarget.texture;
        roomEnv.dispose();
        pmrem.dispose();
      } catch {
        envTarget = null;
      }
    }

    const camera = new THREE.PerspectiveCamera(
      mode === 'calibration' ? 35 : mode === 'parti-half' ? 36 : 39,
      width / height,
      0.1,
      60
    );
    if (mode === 'calibration') {
      camera.position.set(0, 1.32, 3.45);
    } else if (mode === 'parti-half') {
      camera.position.set(0, 1.24, 3.85);
    } else {
      camera.position.set(0, 1.54, 4.85);
    }

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enablePan = false;
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.minDistance = 2.0;
    controls.maxDistance = 8.5;
    controls.minPolarAngle = 0.35;
    controls.maxPolarAngle = Math.PI / 2 - 0.04;
    controls.target.set(0, 1.0, 0);
    controls.update();

    // Three-Point Graphic Lighting: Warm Key + Cool Fill Hemisphere + Sharp Cyan Rim
    const hemi = new THREE.HemisphereLight(0xcbe2ff, 0x1b1629, 0.95);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff1de, 1.85);
    keyLight.position.set(3.2, 5.4, 4.6);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 1.15);
    rimLight.position.set(-3.6, 3.2, -3.4);
    scene.add(rimLight);

    // Stage Deck Floor
    const floorTex = createStageFloorTexture();
    const floorMat = new THREE.MeshStandardMaterial({
      map: floorTex,
      roughness: 0.62,
      metalness: 0.24,
      transparent: transparentStage,
      opacity: transparentStage ? 0.28 : 1.0,
    });
    const floorMesh = new THREE.Mesh(
      new THREE.CircleGeometry(transparentStage ? 2.6 : 6.4, 64),
      floorMat
    );
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.receiveShadow = true;
    scene.add(floorMesh);

    const deckRimMat = new THREE.MeshStandardMaterial({
      color: 0x263248,
      emissive: 0x22d3ee,
      emissiveIntensity: transparentStage ? 0.28 : 0.12,
      roughness: 0.42,
      metalness: 0.55,
    });
    const deckRim = new THREE.Mesh(
      new THREE.TorusGeometry(transparentStage ? 2.5 : 3.4, 0.022, 8, 64),
      deckRimMat
    );
    deckRim.rotation.x = Math.PI / 2;
    deckRim.position.y = 0.02;
    scene.add(deckRim);

    const contactTex = createContactShadowTexture();
    const contactMat = new THREE.MeshBasicMaterial({
      map: contactTex,
      transparent: true,
      depthWrite: false,
    });

    function addContactShadow(x: number, z: number, radius = 0.72) {
      const disc = new THREE.Mesh(new THREE.PlaneGeometry(radius * 2, radius * 2), contactMat);
      disc.rotation.x = -Math.PI / 2;
      disc.position.set(x, 0.008, z);
      scene.add(disc);
    }

    // Build Primary Actor (User) — supports up to 3 total Parti avatars (primary + muse + guest)
    const activeExtraCount = (museActor ? 1 : 0) + (guestActor ? 1 : 0);
    const isTrio = activeExtraCount === 2;
    const isDuo = activeExtraCount === 1;

    const primaryHandles: RigHandles =
      primaryActor.appearance.formFactor === 'vehicle'
        ? buildBeatVehicleActor(primaryActor.appearance)
        : buildStylizedHouseAvatar(primaryActor.appearance, maxAnisotropy);

    const primaryX = isTrio ? -1.24 : isDuo ? -0.96 : 0;
    const primaryZ = isTrio ? 0.14 : 0;
    primaryHandles.root.position.set(primaryX, 0, primaryZ);
    if (isTrio) {
      primaryHandles.root.rotation.y = 0.26;
    } else if (isDuo) {
      primaryHandles.root.rotation.y = 0.22;
    }
    scene.add(primaryHandles.root);
    addContactShadow(primaryX, primaryZ, primaryActor.appearance.formFactor === 'vehicle' ? 1.15 : 0.58);

    // Build Single Muse Actor (when Parti-ers are active)
    let museHandles: RigHandles | null = null;
    if (museActor) {
      museHandles =
        museActor.appearance.formFactor === 'vehicle'
          ? buildBeatVehicleActor(museActor.appearance)
          : buildStylizedHouseAvatar(museActor.appearance, maxAnisotropy);
      const museX = isTrio ? 1.24 : 0.96;
      const museZ = isTrio ? 0.14 : 0;
      museHandles.root.position.set(museX, 0, museZ);
      museHandles.root.rotation.y = isTrio ? -0.26 : -0.22;
      scene.add(museHandles.root);
      addContactShadow(museX, museZ, museActor.appearance.formFactor === 'vehicle' ? 1.15 : 0.58);
    }

    // Build 3rd Parti Guest Actor (strict 3-avatar Parti cap)
    let guestHandles: RigHandles | null = null;
    if (guestActor) {
      guestHandles =
        guestActor.appearance.formFactor === 'vehicle'
          ? buildBeatVehicleActor(guestActor.appearance)
          : buildStylizedHouseAvatar(guestActor.appearance, maxAnisotropy);
      const guestX = isTrio ? 0 : 0.96;
      const guestZ = isTrio ? -0.34 : 0;
      guestHandles.root.position.set(guestX, 0, guestZ);
      guestHandles.root.rotation.y = isTrio ? 0 : -0.22;
      scene.add(guestHandles.root);
      addContactShadow(guestX, guestZ, guestActor.appearance.formFactor === 'vehicle' ? 1.15 : 0.58);
    }

    // Native @pixiv/three-vrm VRM 0.x & 1.0 Loader + GLB / FBX / OBJ / DAE / STL / PLY / 2.5D Sheet Support
    const loader = new GLTFLoader();
    loader.register((parser) => new VRMLoaderPlugin(parser));
    const fbxLoader = new FBXLoader();
    const objLoader = new OBJLoader();
    const colladaLoader = new ColladaLoader();
    const stlLoader = new STLLoader();
    const plyLoader = new PLYLoader();
    const texLoader = new THREE.TextureLoader();
    const loadedCustomObjects: THREE.Object3D[] = [];
    const loadedVrms: VRM[] = [];

    let lastExtractedCaptureName: string | null = null;
    let forceRoutineRebuild = false;

    function inferNameFromUrl(url: string, fallback?: string | null): string {
      if (fallback && fallback.trim()) return fallback.trim();
      try {
        const pathname = new URL(url, window.location.href).pathname;
        const seg = pathname.split('/').filter(Boolean).pop();
        if (seg) return decodeURIComponent(seg);
      } catch {
        // ignore URL parse failure on blob URLs
      }
      return '';
    }

    function bindUniversalRigAndCloth(
      target: RigHandles,
      modelRoot: THREE.Object3D,
      resolvedName: string,
      options?: { vrm?: VRM | null; embeddedClips?: THREE.AnimationClip[] }
    ) {
      const rigMap = buildUniversalRigMap(modelRoot, {
        vrm: options?.vrm ?? null,
        embeddedClips: options?.embeddedClips ?? [],
      });
      target.rigMap = rigMap;

      // Scan garment / textile sub-meshes (cotton, denim, silk, leather, wool, nylon, etc.)
      target.clothRig = scanAndBuildClothRig(modelRoot);

      // Detect embedded dance/idle motion patterns in dropped/network FBX, GLB, or DAE files
      if (rigMap.embeddedClips.length > 0 && rigMap.mappedCount >= 3) {
        const report = analyzeAndExtractMotionPattern(rigMap, resolvedName);
        target.motionReport = report;
        if (report.hasMotion && report.classification !== 'static' && report.extractedFrames?.length) {
          const record = buildDanceCaptureRecordFromReport(report, resolvedName);
          if (record) {
            lastExtractedCaptureName = record.name;
            // Immediately make the extracted capture available in the active ref pool
            if (!danceCapturesRef.current.some((c) => c.id === record.id)) {
              danceCapturesRef.current = [record, ...danceCapturesRef.current];
              forceRoutineRebuild = true;
            }
            void saveDanceCapture(record);
            onMotionCapturedRef.current?.(record, report);
          }
        }
      }
    }

    function mountNormalizedObject(
      target: RigHandles,
      model: THREE.Object3D,
      resolvedName = '',
      embeddedClips: THREE.AnimationClip[] = []
    ) {
      const box = new THREE.Box3().setFromObject(model);
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      const maxDim = Math.max(0.01, size.y, size.x, size.z);
      const normScale = 1.78 / maxDim;

      model.scale.multiplyScalar(normScale);
      model.position.set(
        -center.x * normScale,
        -box.min.y * normScale,
        -center.z * normScale
      );
      model.traverse((node: THREE.Object3D) => {
        const m = node as THREE.Mesh;
        if (m.isMesh) {
          m.frustumCulled = false;
          if (!m.material) {
            m.material = new THREE.MeshStandardMaterial({
              color: 0xd1d5db,
              roughness: 0.52,
              metalness: 0.14,
            });
          }
          if (!isSoftwareGl) {
            m.castShadow = true;
            m.receiveShadow = true;
          }
        }
      });

      while (target.root.children.length > 0) {
        const c = target.root.children[0];
        target.root.remove(c);
        disposeObject3D(c);
      }
      const pivot = new THREE.Group();
      pivot.add(model);
      target.root.add(pivot);
      target.bodyPivot = pivot;
      target.vrm = null;
      target.rigMap = null;
      target.clothRig = null;
      target.isCustomModel = true;
      loadedCustomObjects.push(model);

      // Update world matrices before sampling rest poses for skeleton retargeting & cloth weights
      target.root.updateMatrixWorld(true);
      bindUniversalRigAndCloth(target, model, resolvedName, { embeddedClips });
    }

    function attachCustomModel(target: RigHandles, url: string, fileName?: string | null) {
      const resolvedName = inferNameFromUrl(url, fileName);
      const lowerName = resolvedName.toLowerCase();
      const isImageSheet = /\.(png|jpe?g|webp)$/i.test(lowerName);
      if (isImageSheet) {
        texLoader.load(
          url,
          (texture) => {
            if (disposed) {
              texture.dispose();
              return;
            }
            texture.colorSpace = THREE.SRGBColorSpace;
            texture.anisotropy = Math.min(8, maxAnisotropy);
            const img = texture.image as { width?: number; height?: number } | undefined;
            const aspect = img && img.width && img.height ? img.width / img.height : 0.72;
            const cardH = 1.78;
            const cardW = Math.min(1.65, Math.max(0.75, cardH * aspect));

            const cardGeo = new THREE.PlaneGeometry(cardW, cardH);
            const cardMat = new THREE.MeshStandardMaterial({
              map: texture,
              transparent: true,
              alphaTest: 0.08,
              roughness: 0.55,
              metalness: 0.05,
              side: THREE.DoubleSide,
            });
            const cardMesh = new THREE.Mesh(cardGeo, cardMat);
            cardMesh.position.y = cardH / 2 + 0.02;

            while (target.root.children.length > 0) {
              const c = target.root.children[0];
              target.root.remove(c);
              disposeObject3D(c);
            }
            const pivot = new THREE.Group();
            pivot.add(cardMesh);
            target.root.add(pivot);
            target.bodyPivot = pivot;
            target.vrm = null;
            target.rigMap = null;
            target.clothRig = null;
            target.isCustomModel = true;
            loadedCustomObjects.push(cardMesh);
          },
          undefined,
          () => {}
        );
        return;
      }

      if (lowerName.endsWith('.fbx')) {
        fbxLoader.load(
          url,
          (group) => {
            if (disposed) {
              disposeObject3D(group);
              return;
            }
            mountNormalizedObject(target, group, resolvedName, group.animations || []);
          },
          undefined,
          () => {}
        );
        return;
      }

      if (lowerName.endsWith('.obj')) {
        objLoader.load(
          url,
          (group) => {
            if (disposed) {
              disposeObject3D(group);
              return;
            }
            group.traverse((node: THREE.Object3D) => {
              const m = node as THREE.Mesh;
              if (m.isMesh) {
                m.material = new THREE.MeshStandardMaterial({
                  color: 0xdbe4f0,
                  roughness: 0.48,
                  metalness: 0.16,
                });
              }
            });
            mountNormalizedObject(target, group, resolvedName, []);
          },
          undefined,
          () => {}
        );
        return;
      }

      if (lowerName.endsWith('.dae')) {
        colladaLoader.load(
          url,
          (collada) => {
            if (!collada?.scene) return;
            if (disposed) {
              disposeObject3D(collada.scene);
              return;
            }
            mountNormalizedObject(
              target,
              collada.scene,
              resolvedName,
              collada.scene.animations || []
            );
          },
          undefined,
          () => {}
        );
        return;
      }

      if (lowerName.endsWith('.stl')) {
        stlLoader.load(
          url,
          (geometry) => {
            if (disposed) {
              geometry.dispose();
              return;
            }
            geometry.computeVertexNormals();
            const mesh = new THREE.Mesh(
              geometry,
              new THREE.MeshStandardMaterial({
                color: 0xd8dee9,
                roughness: 0.44,
                metalness: 0.22,
              })
            );
            mountNormalizedObject(target, mesh);
          },
          undefined,
          () => {}
        );
        return;
      }

      if (lowerName.endsWith('.ply')) {
        plyLoader.load(
          url,
          (geometry) => {
            if (disposed) {
              geometry.dispose();
              return;
            }
            const hasColor = Boolean(geometry.getAttribute('color'));
            const hasIndex = Boolean(geometry.index && geometry.index.count > 0);
            let obj: THREE.Object3D;
            if (hasIndex) {
              geometry.computeVertexNormals();
              obj = new THREE.Mesh(
                geometry,
                new THREE.MeshStandardMaterial({
                  color: hasColor ? 0xffffff : 0xd8dee9,
                  vertexColors: hasColor,
                  roughness: 0.5,
                  metalness: 0.15,
                })
              );
            } else {
              obj = new THREE.Points(
                geometry,
                new THREE.PointsMaterial({
                  size: 0.025,
                  color: hasColor ? 0xffffff : 0x22d3ee,
                  vertexColors: hasColor,
                })
              );
            }
            mountNormalizedObject(target, obj);
          },
          undefined,
          () => {}
        );
        return;
      }

      loader.load(
        url,
        (gltf) => {
          if (disposed) {
            const vrmTmp = gltf.userData?.vrm as VRM | undefined;
            if (vrmTmp) VRMUtils.deepDispose(vrmTmp.scene);
            else disposeObject3D(gltf.scene);
            return;
          }

          const vrm = (gltf.userData?.vrm as VRM | undefined) ?? null;

          if (vrm) {
            // Optimize & normalize VRM 0.x / 1.0 (CharacterStudio / three-vrm best practice)
            try {
              VRMUtils.removeUnnecessaryVertices(gltf.scene);
              VRMUtils.combineSkeletons(gltf.scene);
              VRMUtils.rotateVRM0(vrm);
            } catch {
              // Proceed cleanly even if an older VRM skips optimization
            }

            const model = vrm.scene;
            model.traverse((node: THREE.Object3D) => {
              const m = node as THREE.Mesh;
              if (m.isMesh) {
                m.frustumCulled = false;
                if (!isSoftwareGl) {
                  m.castShadow = true;
                  m.receiveShadow = true;
                }
              }
            });

            const box = new THREE.Box3().setFromObject(model);
            const size = box.getSize(new THREE.Vector3());
            const center = box.getCenter(new THREE.Vector3());
            const maxDim = Math.max(0.01, size.y);
            const normScale = 1.78 / maxDim;
            model.scale.setScalar(normScale);
            model.position.set(
              -center.x * normScale,
              -box.min.y * normScale,
              -center.z * normScale
            );

            // Set initial relaxed listening-lounge arm posture (kills stiff T-pose immediately!)
            const lUpper = vrm.humanoid?.getNormalizedBoneNode('leftUpperArm');
            const rUpper = vrm.humanoid?.getNormalizedBoneNode('rightUpperArm');
            const lLower = vrm.humanoid?.getNormalizedBoneNode('leftLowerArm');
            const rLower = vrm.humanoid?.getNormalizedBoneNode('rightLowerArm');
            if (lUpper) {
              lUpper.rotation.z = 1.18;
              lUpper.rotation.x = 0.08;
            }
            if (rUpper) {
              rUpper.rotation.z = -1.18;
              rUpper.rotation.x = 0.08;
            }
            if (lLower) lLower.rotation.y = 0.24;
            if (rLower) rLower.rotation.y = -0.24;

            if (vrm.lookAt) {
              vrm.lookAt.target = camera;
            }

            while (target.root.children.length > 0) {
              const c = target.root.children[0];
              target.root.remove(c);
              disposeObject3D(c);
            }
            const pivot = new THREE.Group();
            pivot.add(model);
            target.root.add(pivot);
            target.bodyPivot = pivot;
            target.vrm = vrm;
            const hips = vrm.humanoid?.getNormalizedBoneNode('hips');
            target.vrmHipsBaseY = hips ? hips.position.y : 0;
            target.isCustomModel = true;
            loadedVrms.push(vrm);
            target.root.updateMatrixWorld(true);
            bindUniversalRigAndCloth(target, model, resolvedName, {
              vrm,
              embeddedClips: gltf.animations || [],
            });
            return;
          }

          // Standard non-VRM .glb / .gltf fallback (supports Mixamo, Unreal, ReadyPlayerMe, Rigify skeletons!)
          mountNormalizedObject(target, gltf.scene, resolvedName, gltf.animations || []);
        },
        undefined,
        () => {}
      );
    }

    if (primaryActor.customModelUrl) {
      attachCustomModel(
        primaryHandles,
        primaryActor.customModelUrl,
        primaryActor.appearance.customModelName
      );
    }
    if (museHandles && museActor?.customModelUrl) {
      attachCustomModel(
        museHandles,
        museActor.customModelUrl,
        museActor.appearance.customModelName
      );
    }
    if (guestHandles && guestActor?.customModelUrl) {
      attachCustomModel(
        guestHandles,
        guestActor.customModelUrl,
        guestActor.appearance.customModelName
      );
    }

    // Full-Stage 3-Stem Rings
    const stemGroup = new THREE.Group();
    const bassRingMat = new THREE.MeshStandardMaterial({
      color: 0xe08e45,
      emissive: 0xe08e45,
      emissiveIntensity: 0.9,
      roughness: 0.3,
      metalness: 0.4,
    });
    const midRingMat = new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: 0x22d3ee,
      emissiveIntensity: 0.85,
      roughness: 0.3,
      metalness: 0.4,
    });
    const trebleRingMat = new THREE.MeshStandardMaterial({
      color: 0xa78bfa,
      emissive: 0xa78bfa,
      emissiveIntensity: 0.95,
      roughness: 0.3,
      metalness: 0.4,
    });

    const bassRing = new THREE.Mesh(new THREE.TorusGeometry(2.05, 0.024, 8, 64), bassRingMat);
    bassRing.rotation.x = Math.PI / 2;
    bassRing.position.y = 0.07;

    const midRing = new THREE.Mesh(new THREE.TorusGeometry(1.62, 0.018, 8, 64), midRingMat);
    midRing.rotation.x = Math.PI / 2;
    midRing.position.y = 0.94;

    const trebleRing = new THREE.Mesh(new THREE.TorusGeometry(1.22, 0.014, 8, 64), trebleRingMat);
    trebleRing.rotation.x = Math.PI / 2;
    trebleRing.position.y = 1.68;

    const deckConsole = new THREE.Group();
    const consoleBase = new THREE.Mesh(
      new THREE.CylinderGeometry(0.4, 0.48, 0.62, 24),
      new THREE.MeshStandardMaterial({ color: 0x161b26, roughness: 0.55, metalness: 0.45 })
    );
    consoleBase.position.y = 0.31;
    const platterL = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.04, 24), bassRingMat);
    platterL.position.set(-0.21, 0.64, 0.04);
    const platterR = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.04, 24), midRingMat);
    platterR.position.set(0.21, 0.64, 0.04);
    deckConsole.add(consoleBase, platterL, platterR);
    deckConsole.position.set(0, 0, 0.35);

    stemGroup.add(bassRing, midRing, trebleRing);
    scene.add(stemGroup);
    scene.add(deckConsole);

    // Pre-allocated FFT buffers (zero GC in render loop)
    const freqBuf = new Uint8Array(new ArrayBuffer(256));
    const waveBuf = new Uint8Array(new ArrayBuffer(256));

    let smoothBass = 0.1;
    let smoothMid = 0.1;
    let smoothTreble = 0.1;
    let lastReportTime = 0;
    let lastMotionStatusTime = 0;
    const clock = new THREE.Clock();

    // Per-song tempo-synced dance & casual idle choreographer state (zero per-frame GC!)
    const dancePoseBufA: CanonicalPoseBuffer = createCanonicalPoseBuffer();
    const dancePoseBufB: CanonicalPoseBuffer = createCanonicalPoseBuffer();
    const dancePoseBlended: CanonicalPoseBuffer = createCanonicalPoseBuffer();
    const idlePoseBuf: CanonicalPoseBuffer = createCanonicalPoseBuffer();
    const finalPoseBuf: CanonicalPoseBuffer = createCanonicalPoseBuffer();

    let activeRoutineKey = '';
    let activeRoutine: SongDanceRoutine = createSongDanceRoutine(
      'init',
      classifyTrackForDance({ track: trackRef.current, detectedBpm: bpmRef.current }),
      danceCapturesRef.current,
      routineSeedRef.current
    );
    let songBeatClock = 0;
    let danceBlendWeight = 0;
    let prevClothEnabled = clothEnabledRef.current;

    function resolveActiveChoreography(dt: number, phaseBeatOffset: number): {
      pose: CanonicalPoseBuffer;
      modeResolved: 'dance' | 'idle';
      activePatternName: string;
      nextPatternName: string | null;
      blendAlpha: number;
      tempoSyncRate: number;
    } {
      const trk = trackRef.current;
      const curCaptures = danceCapturesRef.current;
      const curSeed = routineSeedRef.current;
      const nextKey = `${trk?.id || trk?.title || 'lounge-session'}|${curSeed}|${curCaptures.length}`;

      if (nextKey !== activeRoutineKey || forceRoutineRebuild) {
        activeRoutineKey = nextKey;
        forceRoutineRebuild = false;
        const danceCtx = classifyTrackForDance({
          track: trk,
          detectedBpm: bpmRef.current,
        });
        activeRoutine = createSongDanceRoutine(
          trk?.id || trk?.title || 'lounge-session',
          danceCtx,
          curCaptures,
          curSeed
        );
        songBeatClock = 0;
      }

      const modeSetting = motionModeRef.current;
      const isPlaying = playingRef.current;
      const pinnedId = pinnedCaptureIdRef.current;
      const pinnedCapture = pinnedId ? curCaptures.find((c) => c.id === pinnedId) ?? null : null;

      const wantDance = pinnedCapture
        ? pinnedCapture.kind === 'dance'
        : modeSetting === 'dance'
          ? true
          : modeSetting === 'idle'
            ? false
            : isPlaying && activeRoutine.isDanceGenre;

      const targetWeight = wantDance ? 1 : 0;
      danceBlendWeight = THREE.MathUtils.damp(danceBlendWeight, targetWeight, 3.6, dt);

      const songBpm =
        typeof bpmRef.current === 'number' && bpmRef.current >= 52 && bpmRef.current <= 200
          ? bpmRef.current
          : activeRoutine.songBpm;

      // Advance beat clock smoothly (even when paused, idle breathing still ticks gently)
      const activeTempoBpm = wantDance || isPlaying ? songBpm : 66;
      const beatIncrement = (dt * activeTempoBpm) / 60;
      if (phaseBeatOffset === 0) {
        songBeatClock += beatIncrement;
      }
      const localBeat = songBeatClock + phaseBeatOffset;

      // 1) Evaluate Dance Layer (blending across the song's 3-4 pattern set every 4 bars / 16 beats)
      let activeDanceCap: DanceCaptureRecord =
        pinnedCapture && pinnedCapture.kind === 'dance'
          ? pinnedCapture
          : activeRoutine.danceSet[0];
      let nextDanceCap: DanceCaptureRecord | null = null;
      let crossfadeAlpha = 0;

      if (!pinnedCapture && activeRoutine.danceSet.length > 1) {
        const setLen = activeRoutine.danceSet.length;
        const slotBeats = activeRoutine.beatsPerPattern;
        const slotIndex = Math.floor(localBeat / slotBeats) % setLen;
        const nextIndex = (slotIndex + 1) % setLen;
        const beatInSlot = localBeat % slotBeats;
        activeDanceCap = activeRoutine.danceSet[slotIndex];
        nextDanceCap = activeRoutine.danceSet[nextIndex];

        const fadeStart = slotBeats - activeRoutine.crossfadeBeats;
        if (beatInSlot > fadeStart) {
          crossfadeAlpha = Math.max(
            0,
            Math.min(1, (beatInSlot - fadeStart) / activeRoutine.crossfadeBeats)
          );
        }
      }

      const tempoRateA = computeTempoSyncRate(songBpm, activeDanceCap.nativeBpm);
      const phaseA = (localBeat * tempoRateA) / Math.max(1, activeDanceCap.beatsPerLoop);
      sampleCaptureIntoBuffer(activeDanceCap, phaseA, dancePoseBufA);

      if (nextDanceCap && crossfadeAlpha > 0.001) {
        const tempoRateB = computeTempoSyncRate(songBpm, nextDanceCap.nativeBpm);
        const phaseB = (localBeat * tempoRateB) / Math.max(1, nextDanceCap.beatsPerLoop);
        sampleCaptureIntoBuffer(nextDanceCap, phaseB, dancePoseBufB);
        blendPoseBuffers(dancePoseBufA, dancePoseBufB, crossfadeAlpha, dancePoseBlended);
      } else {
        blendPoseBuffers(dancePoseBufA, dancePoseBufA, 0, dancePoseBlended);
      }

      // 2) Evaluate Casual Idle Layer (used for Ambient, Classical, Spoken, Chill, or Paused)
      const idleCap =
        pinnedCapture && pinnedCapture.kind === 'idle'
          ? pinnedCapture
          : activeRoutine.idleSet[0] || BUILTIN_DANCE_CAPTURES[10];
      const idlePhase = localBeat / Math.max(4, idleCap.beatsPerLoop * 1.15);
      sampleCaptureIntoBuffer(idleCap, idlePhase, idlePoseBuf);

      // 3) Smoothly blend Casual Idle <-> Tempo-Synced Dance Set
      blendPoseBuffers(idlePoseBuf, dancePoseBlended, danceBlendWeight, finalPoseBuf);

      const modeResolved: 'dance' | 'idle' = danceBlendWeight >= 0.45 ? 'dance' : 'idle';
      return {
        pose: finalPoseBuf,
        modeResolved,
        activePatternName: modeResolved === 'dance' ? activeDanceCap.name : idleCap.name,
        nextPatternName:
          modeResolved === 'dance' && nextDanceCap && nextDanceCap.id !== activeDanceCap.id
            ? nextDanceCap.name
            : null,
        blendAlpha: crossfadeAlpha,
        tempoSyncRate: tempoRateA,
      };
    }

    function applyFabricOverridesAndStepCloth(
      handles: RigHandles,
      dt: number,
      elapsed: number,
      hipX: number,
      hipY: number,
      yaw: number,
      bass: number
    ) {
      const clothRig = handles.clothRig;
      if (!clothRig || clothRig.bindings.length === 0) return;

      const overrides = clothOverridesRef.current;
      for (let i = 0; i < clothRig.bindings.length; i++) {
        const uuid = clothRig.bindings[i].summary.meshUuid;
        const ov = overrides[uuid];
        if (ov && clothRig.bindings[i].summary.fabric !== ov) {
          overrideClothMeshFabric(clothRig, uuid, ov);
        }
      }

      const enabled = clothEnabledRef.current;
      if (!enabled) {
        if (prevClothEnabled) {
          resetAvatarClothRig(clothRig);
        }
        return;
      }

      const prevX = handles.prevHipX ?? hipX;
      const prevY = handles.prevHipY ?? hipY;
      const prevYaw = handles.prevYaw ?? yaw;
      const invDt = 1 / Math.max(0.01, dt);
      const accelX = THREE.MathUtils.clamp((hipX - prevX) * invDt, -4, 4);
      const accelY = THREE.MathUtils.clamp((hipY - prevY) * invDt, -4, 4);
      const yawVel = THREE.MathUtils.clamp((yaw - prevYaw) * invDt, -5, 5);
      handles.prevHipX = hipX;
      handles.prevHipY = hipY;
      handles.prevYaw = yaw;

      stepAvatarClothRig(clothRig, dt, elapsed, accelX, accelY, yawVel, bass, true);
    }

    /**
     * Universal tempo-synced dance choreographer + casual idle + audio-IK accents.
     * Drives Mixamo FBX, Unreal Engine (UE4/UE5) FBX, VRM 0.x/1.0, Rigify, GLB/DAE rigs,
     * and the built-in Stylized MToon House Pack seamlessly.
     */
    function animateActor(
      handles: RigHandles,
      rig: StemReactivityRig,
      elapsed: number,
      dt: number,
      bass: number,
      mid: number,
      treble: number,
      phaseOffset: number,
      mood: PartiActorSpec['mood'] = 'absorbed',
      pose: CanonicalPoseBuffer
    ) {
      const pausedMood = mood === 'paused';
      const damp = pausedMood ? 0.22 : 1.0;
      const b = Math.min(1.4, bass * rig.bassGain * damp);
      const m = Math.min(1.4, mid * rig.midGain * damp);
      const t = Math.min(1.4, treble * rig.trebleGain * damp);

      // Smoothly damp groove envelopes for subtle live audio-IK accents layered over the dance capture
      const beatPulse = Math.max(0, Math.sin(elapsed * 4.2 + phaseOffset));
      const targetBounce = Math.min(0.18, 0.015 + b * 0.11 * (0.45 + 0.55 * beatPulse));
      const targetNod =
        0.025 + Math.sin(elapsed * 4.2 + phaseOffset) * (0.02 + b * 0.075 + m * 0.045);
      const targetSway = Math.sin(elapsed * 1.45 + phaseOffset) * (0.022 + m * 0.042);

      handles.smoothBounce = THREE.MathUtils.damp(handles.smoothBounce, targetBounce, 11, dt);
      handles.smoothNod = THREE.MathUtils.damp(handles.smoothNod, targetNod, 12, dt);
      handles.smoothSway = THREE.MathUtils.damp(handles.smoothSway, targetSway, 7, dt);

      const hipOff = pose.hipsOffset;
      const pHips = pose.bones.hips;
      const pSpine = pose.bones.spine;
      const pChest = pose.bones.chest;
      const pHead = pose.bones.head;
      const pLArm = pose.bones.leftUpperArm;
      const pRArm = pose.bones.rightUpperArm;
      const pLFore = pose.bones.leftLowerArm;
      const pRFore = pose.bones.rightLowerArm;
      const pLThigh = pose.bones.leftUpperLeg;
      const pRThigh = pose.bones.rightUpperLeg;
      const pLShin = pose.bones.leftLowerLeg;
      const pRShin = pose.bones.rightLowerLeg;

      // 1) Universal Retargeted Humanoid Skeleton (Mixamo FBX, Unreal UE4/UE5 FBX, VRM, Rigify, GLB, DAE)
      if (handles.rigMap && handles.rigMap.mappedCount >= 3) {
        const audioGain = 0.85 + Math.min(0.35, (b + m) * 0.22);
        applyCanonicalPoseToRigMap(handles.rigMap, pose.bones, pose.hipsOffset, Math.min(1.15, audioGain));

        // Ground-contact sway accent on outer pivot so unrooted rigs feel alive without floating
        handles.bodyPivot.position.x = hipOff[0] * 0.35;
        handles.bodyPivot.position.y = Math.min(0.05, hipOff[1] * 0.25 - handles.smoothBounce * 0.06);

        // If VRM is loaded, preserve authentic facial expressions, blink cycle & spring-bones
        if (handles.vrm) {
          const vrm = handles.vrm;
          if (vrm.expressionManager) {
            const blinkCycle = (elapsed + phaseOffset * 1.7) % 4.3;
            const blinkVal =
              blinkCycle > 4.14 ? Math.sin(((blinkCycle - 4.14) / 0.16) * Math.PI) : 0;
            vrm.expressionManager.setValue('blink', Math.max(0, Math.min(1, blinkVal)));
            vrm.expressionManager.setValue(
              'happy',
              mood === 'hyped' ? 0.65 : danceBlendWeight > 0.5 ? 0.32 : mood === 'inspired' ? 0.42 : 0.08
            );
            vrm.expressionManager.setValue('relaxed', mood === 'absorbed' ? 0.35 : 0);
            vrm.expressionManager.setValue('surprised', mood === 'inspired' ? 0.28 : 0);
          }
          vrm.update(dt);
        }

        applyFabricOverridesAndStepCloth(
          handles,
          dt,
          elapsed,
          hipOff[0],
          hipOff[1],
          pHips[1] + pChest[1],
          b
        );
        return;
      }

      // 2) Unrigged custom .glb / .obj / .stl / .ply / 2.5D character sheet (still rides dance/idle groove)
      if (handles.isCustomModel) {
        handles.bodyPivot.position.x = hipOff[0] * 0.75;
        handles.bodyPivot.position.y = hipOff[1] * 0.85 - handles.smoothBounce * 0.12;
        handles.bodyPivot.rotation.z = pHips[2] * 0.9 + handles.smoothSway * 0.35;
        handles.bodyPivot.rotation.y = pHips[1] * 0.85;
        handles.bodyPivot.rotation.x = pSpine[0] * 0.45 + handles.smoothNod * 0.18;
        applyFabricOverridesAndStepCloth(
          handles,
          dt,
          elapsed,
          hipOff[0],
          hipOff[1],
          pHips[1],
          b
        );
        return;
      }

      // 3) Beat Vehicle
      if (handles.wheelMeshes) {
        handles.bodyPivot.position.y = b * 0.14 + Math.sin(elapsed * 3.2 + phaseOffset) * 0.018;
        handles.bodyPivot.rotation.z = handles.smoothSway * 1.4;
        handles.bodyPivot.rotation.x = -b * 0.06;
        for (const w of handles.wheelMeshes) {
          w.scale.y = 1 + b * 0.07;
        }
        if (handles.spoilerMesh) {
          handles.spoilerMesh.scale.y = 1 + m * 0.32;
          handles.spoilerMesh.rotation.x = -m * 0.16;
        }
        if (handles.thrusterMeshes) {
          for (const th of handles.thrusterMeshes) {
            th.scale.setScalar(1 + t * 0.28);
          }
        }
      } else {
        // 4) Stylized MToon House Pack — Driven by the exact same Dance/Casual Idle Blender + Spring-Bones!
        handles.bodyPivot.position.y = hipOff[1] * 1.15 - handles.smoothBounce * 0.14;
        handles.bodyPivot.position.x = hipOff[0] * 1.25 + handles.smoothSway * 0.18;

        if (handles.leftThigh && handles.rightThigh && handles.leftShin && handles.rightShin) {
          handles.leftThigh.rotation.x = pLThigh[0] * 0.95 - handles.smoothBounce * 0.35;
          handles.leftThigh.rotation.z = pLThigh[2] * 0.7;
          handles.rightThigh.rotation.x = pRThigh[0] * 0.95 - handles.smoothBounce * 0.35;
          handles.rightThigh.rotation.z = pRThigh[2] * 0.7;
          handles.leftShin.rotation.x = Math.max(0, pLShin[0] * 0.95 + handles.smoothBounce * 0.65);
          handles.rightShin.rotation.x = Math.max(0, pRShin[0] * 0.95 + handles.smoothBounce * 0.65);
        }

        const breath = Math.sin(elapsed * 1.6 + phaseOffset) * 0.011;
        if (handles.torsoGroup) {
          handles.torsoGroup.rotation.x = (pSpine[0] + pChest[0]) * 0.75;
          handles.torsoGroup.rotation.y = (pHips[1] + pChest[1]) * 0.95 + handles.smoothSway * 0.35;
          handles.torsoGroup.rotation.z = (pHips[2] + pSpine[2]) * 0.85 + handles.smoothSway * 0.2;
          handles.torsoGroup.scale.set(1 + breath, 1 + breath * 0.4, 1 + breath * 1.1);
        }

        if (handles.headGroup) {
          handles.headGroup.rotation.x = pHead[0] * 0.95 + handles.smoothNod * 0.55;
          handles.headGroup.rotation.y = pHead[1] * 0.95 + Math.sin(elapsed * 0.85 + phaseOffset) * 0.06;
          handles.headGroup.rotation.z = pHead[2] * 0.9 + Math.cos(elapsed * 1.45 + phaseOffset) * (0.015 + m * 0.025);
        }

        // Secondary spring-bone physics for sculpted hair blades & scarf tail
        stepSpring(
          handles.hairSpring,
          -(pHead[0] + handles.smoothNod * 0.6) * 0.9 - handles.smoothBounce * 0.45,
          -(pHips[2] + handles.smoothSway) * 1.25,
          82,
          9.5,
          dt
        );
        if (handles.hairSwayGroup) {
          handles.hairSwayGroup.rotation.x = THREE.MathUtils.clamp(handles.hairSpring.angleX, -0.24, 0.24);
          handles.hairSwayGroup.rotation.z = THREE.MathUtils.clamp(handles.hairSpring.angleZ, -0.2, 0.2);
        }

        stepSpring(
          handles.scarfSpring,
          (-hipOff[1] * 4.5 + handles.smoothBounce) * 0.95 + handles.smoothNod * 0.45,
          -(pHips[1] + handles.smoothSway) * 1.45,
          68,
          7.8,
          dt
        );
        if (handles.scarfSwayGroup) {
          handles.scarfSwayGroup.rotation.x = THREE.MathUtils.clamp(handles.scarfSpring.angleX, -0.28, 0.32);
          handles.scarfSwayGroup.rotation.z = THREE.MathUtils.clamp(handles.scarfSpring.angleZ, -0.24, 0.24);
        }

        // Expressive dance & casual idle arms from canonical retarget pose
        if (handles.leftArm && handles.rightArm) {
          handles.leftArm.rotation.x = pLArm[0] * 0.85 - t * 0.06;
          handles.leftArm.rotation.z = 0.08 + pLArm[2] * 0.85;
          handles.rightArm.rotation.x = pRArm[0] * 0.85 - t * 0.06;
          handles.rightArm.rotation.z = -0.08 + pRArm[2] * 0.85;
        }
        if (handles.leftForearm && handles.rightForearm) {
          handles.leftForearm.rotation.x = pLFore[0] * 0.72 - t * 0.1;
          handles.rightForearm.rotation.x = pRFore[0] * 0.72 - t * 0.1;
        }

        // Mood-reactive crisp graphic brows & mouth accent
        if (handles.leftBrow && handles.rightBrow) {
          if (mood === 'skeptical') {
            handles.leftBrow.position.y = 0.219;
            handles.rightBrow.position.y = 0.228;
            handles.leftBrow.rotation.z = 0.14;
            handles.rightBrow.rotation.z = 0.18;
          } else if (mood === 'unimpressed') {
            handles.leftBrow.position.y = 0.217;
            handles.rightBrow.position.y = 0.217;
            handles.leftBrow.rotation.z = 0.1;
            handles.rightBrow.rotation.z = -0.1;
          } else if (mood === 'hyped' || mood === 'inspired') {
            handles.leftBrow.position.y = 0.228 + m * 0.004;
            handles.rightBrow.position.y = 0.228 + m * 0.004;
            handles.leftBrow.rotation.z = -0.12;
            handles.rightBrow.rotation.z = 0.12;
          } else {
            handles.leftBrow.position.y = 0.222;
            handles.rightBrow.position.y = 0.222;
            handles.leftBrow.rotation.z = -0.05;
            handles.rightBrow.rotation.z = 0.05;
          }
        }
        if (handles.mouthMesh) {
          const expressive = mood === 'hyped' || mood === 'inspired';
          handles.mouthMesh.visible = expressive;
          if (expressive) {
            handles.mouthMesh.scale.set(1.1, 1.3 + m * 1.4, 1);
          }
        }

        // Crisp periodic eyelid shutter blink every ~4.1s
        if (handles.blinkShutters) {
          const blinkCycle = (elapsed + phaseOffset * 1.4) % 4.1;
          const blinking = blinkCycle > 3.96;
          const amt = blinking ? Math.sin(((blinkCycle - 3.96) / 0.14) * Math.PI) : 0;
          for (const sh of handles.blinkShutters) {
            sh.visible = blinking && amt > 0.05;
            sh.scale.y = Math.max(0.01, amt);
          }
        }
      }

      if (handles.haloMesh) {
        if (handles.haloMesh instanceof THREE.Mesh && handles.haloMesh.geometry instanceof THREE.TorusGeometry) {
          handles.haloMesh.scale.setScalar(1 + t * 0.1);
        }
      }
      if (handles.bassCoreMat) {
        handles.bassCoreMat.emissiveIntensity = 0.45 + b * 1.35;
      }
      if (handles.accentMat) {
        handles.accentMat.emissiveIntensity = 0.48 + (m * 0.45 + t * 0.85);
      }
    }

    const gl = renderer.getContext() as WebGL2RenderingContext;
    function afterDraw(fn: () => void) {
      if (isSoftwareGl && typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            timeoutId = window.setTimeout(poll, 8);
          } else {
            if (sync) gl.deleteSync(sync);
            timeoutId = window.setTimeout(fn, 80);
          }
        };
        timeoutId = window.setTimeout(poll, 8);
      } else if (isSoftwareGl) {
        timeoutId = window.setTimeout(fn, 80);
      } else {
        rafId = requestAnimationFrame(fn);
      }
    }

    function tick() {
      if (disposed) return;

      const dt = Math.min(0.05, Math.max(0.001, clock.getDelta()));
      const elapsed = clock.elapsedTime;
      const analysis = engine.getAnalysis(freqBuf, waveBuf);

      let rawBass = 0;
      let rawMid = 0;
      let rawTreble = 0;

      if (analysis.hasSignal) {
        let sumB = 0;
        for (let i = 0; i < 12; i++) sumB += freqBuf[i];
        rawBass = sumB / (12 * 255);

        let sumM = 0;
        for (let i = 12; i < 68; i++) sumM += freqBuf[i];
        rawMid = sumM / (56 * 255);

        let sumT = 0;
        for (let i = 68; i < 180; i++) sumT += freqBuf[i];
        rawTreble = sumT / (112 * 255);
      } else if (playingRef.current) {
        const beat = Math.pow(Math.max(0, Math.sin(elapsed * 4.2)), 4);
        rawBass = 0.2 + beat * 0.48;
        rawMid = 0.22 + Math.abs(Math.sin(elapsed * 2.5 + 0.8)) * 0.34;
        rawTreble = 0.16 + Math.abs(Math.sin(elapsed * 7.2)) * 0.36;
      } else {
        rawBass = 0.06 + Math.sin(elapsed * 1.3) * 0.03;
        rawMid = 0.06 + Math.cos(elapsed * 1.1) * 0.03;
        rawTreble = 0.05 + Math.sin(elapsed * 1.6) * 0.025;
      }

      smoothBass = THREE.MathUtils.damp(smoothBass, rawBass, 14, dt);
      smoothMid = THREE.MathUtils.damp(smoothMid, rawMid, 14, dt);
      smoothTreble = THREE.MathUtils.damp(smoothTreble, rawTreble, 14, dt);

      // Subtle rim color pulse with music energy
      _scratchColor.setHex(0x38bdf8).lerp(_amberRimColor, smoothBass * 0.35);
      rimLight.color.copy(_scratchColor);

      const primaryChoreo = resolveActiveChoreography(dt, 0);
      const pActor = primaryRef.current;
      animateActor(
        primaryHandles,
        pActor.rig,
        elapsed,
        dt,
        smoothBass,
        smoothMid,
        smoothTreble,
        0,
        pActor.mood ?? 'absorbed',
        primaryChoreo.pose
      );

      if (museHandles && museRef.current) {
        // Give the paired Listener avatar a 2-beat offset so duo dancing feels organic rather than robotic clones
        const museChoreo = resolveActiveChoreography(dt, 2.0);
        animateActor(
          museHandles,
          museRef.current.rig,
          elapsed,
          dt,
          smoothBass,
          smoothMid,
          smoothTreble,
          1.45,
          museRef.current.mood ?? 'absorbed',
          museChoreo.pose
        );
      }

      if (guestHandles && guestRef.current) {
        const guestChoreo = resolveActiveChoreography(dt, 1.0);
        animateActor(
          guestHandles,
          guestRef.current.rig,
          elapsed,
          dt,
          smoothBass,
          smoothMid,
          smoothTreble,
          0.72,
          guestRef.current.mood ?? 'absorbed',
          guestChoreo.pose
        );
      }

      prevClothEnabled = clothEnabledRef.current;

      const isFull = mode === 'parti-full';
      const isBeatmatch = isFull && variantRef.current === 'beatmatch';
      const isAbstraction = isFull && variantRef.current === 'abstraction';

      stemGroup.visible = !transparentStage && mode !== 'calibration';
      deckConsole.visible = isBeatmatch;

      bassRing.scale.setScalar(1 + smoothBass * (isAbstraction ? 0.34 : 0.12));
      midRing.scale.setScalar(1 + smoothMid * (isAbstraction ? 0.3 : 0.1));
      midRing.rotation.z = elapsed * (isAbstraction ? 0.6 : 0.18);
      midRing.rotation.x = Math.PI / 2 + (isAbstraction ? Math.sin(elapsed * 0.9) * 0.32 : 0);
      trebleRing.scale.setScalar(1 + smoothTreble * (isAbstraction ? 0.38 : 0.12));
      trebleRing.rotation.z = -elapsed * (isAbstraction ? 1.05 : 0.32);
      trebleRing.rotation.y = isAbstraction ? Math.cos(elapsed * 1.1) * 0.36 : 0;

      if (isBeatmatch) {
        platterL.rotation.y = elapsed * (1.8 + smoothBass * 2.0);
        platterR.rotation.y = -elapsed * (1.8 + smoothMid * 2.0);
        platterL.position.y = 0.64 + smoothBass * 0.05;
        platterR.position.y = 0.64 + smoothMid * 0.05;
      }

      deckRim.rotation.z = elapsed * 0.18;

      controls.update();
      renderer.render(scene, camera);

      const nowMs = performance.now();
      if (onEnergyRef.current && nowMs - lastReportTime > 90) {
        lastReportTime = nowMs;
        onEnergyRef.current({
          bass: smoothBass,
          mid: smoothMid,
          treble: smoothTreble,
        });
      }

      if (onMotionStatusRef.current && nowMs - lastMotionStatusTime > 260) {
        lastMotionStatusTime = nowMs;
        const primaryCloth = primaryHandles.clothRig?.summaries ?? [];
        const museCloth = museHandles?.clothRig?.summaries ?? [];
        const guestCloth = guestHandles?.clothRig?.summaries ?? [];
        const combinedCloth = [...primaryCloth, ...museCloth, ...guestCloth];
        onMotionStatusRef.current({
          primarySkeletonFamily: primaryHandles.rigMap?.family ?? (primaryHandles.isCustomModel ? 'unrigged' : 'house-pack'),
          primarySkeletonLabel: primaryHandles.rigMap?.familyLabel ?? (primaryHandles.isCustomModel ? 'Custom Mesh' : 'Stylized House Rig'),
          primaryMappedBones: primaryHandles.rigMap?.mappedCount ?? (primaryHandles.isCustomModel ? 0 : 12),
          museSkeletonFamily: museHandles?.rigMap?.family ?? (museHandles ? (museHandles.isCustomModel ? 'unrigged' : 'house-pack') : undefined),
          museSkeletonLabel: museHandles?.rigMap?.familyLabel ?? (museHandles ? (museHandles.isCustomModel ? 'Custom Mesh' : 'Stylized House Rig') : undefined),
          museMappedBones: museHandles?.rigMap?.mappedCount ?? (museHandles ? (museHandles.isCustomModel ? 0 : 12) : undefined),
          modeResolved: primaryChoreo.modeResolved,
          genreLabel: activeRoutine.genreLabel,
          songBpm:
            typeof bpmRef.current === 'number' && bpmRef.current >= 52 && bpmRef.current <= 200
              ? Math.round(bpmRef.current)
              : activeRoutine.songBpm,
          tempoSyncRate: primaryChoreo.tempoSyncRate,
          activePatternName: primaryChoreo.activePatternName,
          nextPatternName: primaryChoreo.nextPatternName,
          blendAlpha: primaryChoreo.blendAlpha,
          routineNames: activeRoutine.danceSet.map((c) => c.name),
          lastExtractedName: lastExtractedCaptureName,
          clothMeshes: combinedCloth,
          clothTotalVerts:
            (primaryHandles.clothRig?.totalSimulatedVerts ?? 0) +
            (museHandles?.clothRig?.totalSimulatedVerts ?? 0) +
            (guestHandles?.clothRig?.totalSimulatedVerts ?? 0),
        });
      }

      afterDraw(tick);
    }

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(200, Math.round(entry.contentRect.width));
        const h = Math.max(150, Math.round(entry.contentRect.height));
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      }
    });
    ro.observe(container);

    rafId = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      window.clearTimeout(timeoutId);
      ro.disconnect();
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      controls.dispose();
      loadedVrms.forEach((v) => {
        try {
          VRMUtils.deepDispose(v.scene);
        } catch {
          disposeObject3D(v.scene);
        }
      });
      loadedCustomObjects.forEach(disposeObject3D);
      disposeObject3D(scene);
      envTarget?.dispose();
      floorTex.dispose();
      contactTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [actorSignature, engine, mode, transparentStage]);

  return (
    <div
      ref={mountRef}
      className={`w-full h-full overflow-hidden select-none ${className}`}
      aria-label="3D MToon and VRM Parti Avatar Stage"
    />
  );
};
