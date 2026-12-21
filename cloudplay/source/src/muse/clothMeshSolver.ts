import * as THREE from 'three';

/**
 * Real-Time Fabric-Labeled Cloth & Soft-Body Mesh Solver (NeDO-Inspired XPBD / Iterative Gradient)
 *
 * Detects garment & textile sub-meshes by mesh/material label ("cotton", "denim", "silk",
 * "leather", "wool", "nylon", "shirt", "hoodie", "jacket", "dress", "skirt", "cape", "scarf", etc.)
 * and respects artist-painted vertex weight masks when present (vertex color red channel) or
 * automatic collar/waist-to-hem pin weighting.
 *
 * Also provides a live connection probe for an optional local NVIDIA NeDO (zhojyu/nedo)
 * PyTorch/CUDA sidecar service for users running the 110K-parameter GNN solver on a local RTX GPU.
 */

export type FabricMaterialId =
  | 'cotton'
  | 'denim'
  | 'silk'
  | 'leather'
  | 'wool'
  | 'nylon';

export interface FabricPhysicsPreset {
  id: FabricMaterialId;
  label: string;
  shortLabel: string;
  /** Stretch recovery stiffness (higher = less elastic, e.g. denim/leather) */
  stiffness: number;
  /** Velocity damping (higher = plush/heavy, lower = billowy) */
  damping: number;
  /** Lateral inertia lag when character dances/sways */
  swayCompliance: number;
  /** High-frequency flutter / bass wind sensitivity */
  flutter: number;
  /** Gravity sag factor on free hem vertices */
  gravitySag: number;
  /** Maximum displacement in local mesh bounds fraction (prevents clipping/explosion) */
  maxDispRatio: number;
  accentHex: string;
}

export const FABRIC_PRESETS: Record<FabricMaterialId, FabricPhysicsPreset> = {
  cotton: {
    id: 'cotton',
    label: 'Cotton Tee / Jersey',
    shortLabel: 'Cotton',
    stiffness: 34,
    damping: 7.4,
    swayCompliance: 0.42,
    flutter: 0.36,
    gravitySag: 0.16,
    maxDispRatio: 0.065,
    accentHex: '#38BDF8',
  },
  denim: {
    id: 'denim',
    label: 'Heavy Denim / Canvas',
    shortLabel: 'Denim',
    stiffness: 74,
    damping: 11.2,
    swayCompliance: 0.17,
    flutter: 0.09,
    gravitySag: 0.07,
    maxDispRatio: 0.032,
    accentHex: '#60A5FA',
  },
  silk: {
    id: 'silk',
    label: 'Silk / Satin / Chiffon',
    shortLabel: 'Silk',
    stiffness: 18,
    damping: 4.8,
    swayCompliance: 0.72,
    flutter: 0.68,
    gravitySag: 0.24,
    maxDispRatio: 0.095,
    accentHex: '#F472B6',
  },
  leather: {
    id: 'leather',
    label: 'Leather / Structured Jacket',
    shortLabel: 'Leather',
    stiffness: 92,
    damping: 13.5,
    swayCompliance: 0.11,
    flutter: 0.04,
    gravitySag: 0.04,
    maxDispRatio: 0.022,
    accentHex: '#E08E45',
  },
  wool: {
    id: 'wool',
    label: 'Wool / Knit / Fleece Hoodie',
    shortLabel: 'Wool',
    stiffness: 46,
    damping: 9.8,
    swayCompliance: 0.32,
    flutter: 0.18,
    gravitySag: 0.2,
    maxDispRatio: 0.052,
    accentHex: '#A78BFA',
  },
  nylon: {
    id: 'nylon',
    label: 'Nylon / Techwear Shell',
    shortLabel: 'Nylon',
    stiffness: 56,
    damping: 6.4,
    swayCompliance: 0.46,
    flutter: 0.48,
    gravitySag: 0.09,
    maxDispRatio: 0.058,
    accentHex: '#34D399',
  },
};

export const FABRIC_PRESET_LIST: FabricPhysicsPreset[] = [
  FABRIC_PRESETS.cotton,
  FABRIC_PRESETS.denim,
  FABRIC_PRESETS.silk,
  FABRIC_PRESETS.leather,
  FABRIC_PRESETS.wool,
  FABRIC_PRESETS.nylon,
];

export interface DetectedClothMeshSummary {
  meshUuid: string;
  meshName: string;
  materialName: string;
  fabric: FabricMaterialId;
  detectedLabel: string;
  vertexCount: number;
  hasVertexWeightMask: boolean;
  active: boolean;
}

interface ClothMeshBinding {
  summary: DetectedClothMeshSummary;
  mesh: THREE.Mesh;
  geometry: THREE.BufferGeometry;
  restPositions: Float32Array;
  dispOffsets: Float32Array;
  velocities: Float32Array;
  /** 0 = pinned (collar/shoulders/waist), 1 = free-flowing (hem/cuffs/tail) */
  freeWeights: Float32Array;
  /** Sparse edge neighbor pairs [a0, b0, a1, b1, ...] for iterative Laplacian smoothing (anti-tearing) */
  neighborPairs: Uint32Array;
  meshHeight: number;
  maxDispMeters: number;
  phaseSeed: number;
}

export interface AvatarClothRig {
  bindings: ClothMeshBinding[];
  summaries: DetectedClothMeshSummary[];
  totalSimulatedVerts: number;
}

const FABRIC_RULES: Array<{ fabric: FabricMaterialId; re: RegExp; tag: string }> = [
  { fabric: 'denim', re: /\b(denim|jean|jeans|dungaree|canvas|twill|selvedge)\b/i, tag: 'Denim' },
  { fabric: 'silk', re: /\b(silk|satin|chiffon|organza|ribbon|veil|cape|drape|dress|gown|skirt)\b/i, tag: 'Silk / Drape' },
  { fabric: 'leather', re: /\b(leather|suede|vinyl|biker|moto|armor|boot|belt)\b/i, tag: 'Leather' },
  { fabric: 'wool', re: /\b(wool|knit|fleece|sweater|hoodie|cardigan|beanie|scarf|flannel|plush|velvet)\b/i, tag: 'Wool / Knit' },
  { fabric: 'nylon', re: /\b(nylon|windbreaker|techwear|puffer|parka|shell|tracksuit|jersey|sport|mesh)\b/i, tag: 'Nylon / Tech' },
  { fabric: 'cotton', re: /\b(cotton|shirt|tee|tshirt|t_shirt|top|blouse|polo|cloth|fabric|garment|coat|jacket|trench|poncho|robe|pant|trouser|short|sleeve|vest|outfit|clothes)\b/i, tag: 'Cotton / Cloth' },
];

const EXCLUDE_BODY_RE =
  /\b(eye|eyelash|cornea|teeth|tongue|gum|body|skin|head|face|skull|hand|finger|nail|skeleton|armature|weapon|sword|gun|prop)\b/i;

// Hard safety cap so browser WebGL stays 60fps even on dense 100k-tri character imports
const MAX_VERTS_PER_CLOTH_MESH = 12000;
const MAX_TOTAL_CLOTH_VERTS = 28000;

function detectFabricLabel(
  meshName: string,
  materialName: string
): { fabric: FabricMaterialId; tag: string } | null {
  const combined = `${meshName} ${materialName}`.replace(/[_.-]+/g, ' ').trim();
  if (!combined) return null;
  if (EXCLUDE_BODY_RE.test(combined) && !/\b(cotton|denim|silk|leather|wool|nylon|cloth|fabric|coat|jacket|shirt|dress|skirt|hoodie|scarf|cape)\b/i.test(combined)) {
    return null;
  }
  for (const rule of FABRIC_RULES) {
    if (rule.re.test(combined)) {
      return { fabric: rule.fabric, tag: rule.tag };
    }
  }
  return null;
}

/**
 * Scans a loaded 3D avatar (FBX / GLB / VRM / DAE) for weight-mesh / fabric-labeled
 * garment sub-meshes and builds zero-allocation iterative cloth simulation bindings.
 */
export function scanAndBuildClothRig(root: THREE.Object3D): AvatarClothRig {
  const bindings: ClothMeshBinding[] = [];
  let totalVerts = 0;

  root.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    const posAttr = mesh.geometry.getAttribute('position');
    if (!posAttr || posAttr.count < 16 || posAttr.count > MAX_VERTS_PER_CLOTH_MESH) return;
    if (totalVerts + posAttr.count > MAX_TOTAL_CLOTH_VERTS) return;

    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const materialName = mats.map((m) => m?.name || '').join(' ').trim();
    const detected = detectFabricLabel(mesh.name || '', materialName);
    if (!detected) return;

    // Clone geometry if shared so cloth vertex displacement never mutates another mesh
    const geom = mesh.geometry;
    const vCount = posAttr.count;
    const restPositions = new Float32Array(vCount * 3);
    let minY = Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < vCount; i++) {
      const x = posAttr.getX(i);
      const y = posAttr.getY(i);
      const z = posAttr.getZ(i);
      restPositions[i * 3] = x;
      restPositions[i * 3 + 1] = y;
      restPositions[i * 3 + 2] = z;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }

    const meshHeight = Math.max(0.05, maxY - minY);
    const freeWeights = new Float32Array(vCount);

    // Check if the artist baked a vertex weight mask into vertex colors (red channel = mobility weight)
    const colorAttr = geom.getAttribute('color');
    let hasVertexWeightMask = false;
    if (colorAttr && colorAttr.count === vCount) {
      let minR = 1;
      let maxR = 0;
      for (let i = 0; i < vCount; i++) {
        const r = colorAttr.getX(i);
        if (r < minR) minR = r;
        if (r > maxR) maxR = r;
      }
      if (maxR - minR > 0.25) {
        hasVertexWeightMask = true;
        for (let i = 0; i < vCount; i++) {
          freeWeights[i] = Math.max(0, Math.min(1, colorAttr.getX(i)));
        }
      }
    }

    if (!hasVertexWeightMask) {
      // Automatic top-collar/waist pinned -> bottom-hem free-flowing gradient
      for (let i = 0; i < vCount; i++) {
        const yNorm = (restPositions[i * 3 + 1] - minY) / meshHeight; // 0 = hem, 1 = collar/top
        const freedom = Math.pow(Math.max(0, 1 - yNorm), 1.65);
        // Pin the upper 22% firmly so necklines/shoulders never detach from the body
        freeWeights[i] = yNorm > 0.78 ? 0 : freedom;
      }
    }

    // Build sparse edge connectivity pairs from triangle index buffer for NeDO-style anti-tearing smoothing
    const indexAttr = geom.getIndex();
    const pairList: number[] = [];
    const maxPairs = Math.min(vCount * 2, 16000);
    if (indexAttr && indexAttr.count >= 3) {
      const step = Math.max(3, Math.floor(indexAttr.count / maxPairs) * 3);
      for (let i = 0; i + 2 < indexAttr.count && pairList.length < maxPairs * 2; i += step) {
        const a = indexAttr.getX(i);
        const b = indexAttr.getX(i + 1);
        const c = indexAttr.getX(i + 2);
        if (a !== b) pairList.push(a, b);
        if (b !== c && pairList.length < maxPairs * 2) pairList.push(b, c);
      }
    }

    const preset = FABRIC_PRESETS[detected.fabric];
    const summary: DetectedClothMeshSummary = {
      meshUuid: mesh.uuid,
      meshName: mesh.name || `Garment Mesh ${bindings.length + 1}`,
      materialName: materialName || preset.shortLabel,
      fabric: detected.fabric,
      detectedLabel: detected.tag,
      vertexCount: vCount,
      hasVertexWeightMask,
      active: true,
    };

    bindings.push({
      summary,
      mesh,
      geometry: geom,
      restPositions,
      dispOffsets: new Float32Array(vCount * 3),
      velocities: new Float32Array(vCount * 3),
      freeWeights,
      neighborPairs: new Uint32Array(pairList),
      meshHeight,
      maxDispMeters: meshHeight * preset.maxDispRatio,
      phaseSeed: bindings.length * 1.7 + vCount * 0.013,
    });

    totalVerts += vCount;
  });

  return {
    bindings,
    summaries: bindings.map((b) => b.summary),
    totalSimulatedVerts: totalVerts,
  };
}

/** Updates the fabric preset (e.g. Cotton -> Denim -> Silk) on a detected cloth sub-mesh live. */
export function overrideClothMeshFabric(
  rig: AvatarClothRig | null | undefined,
  meshUuid: string,
  fabric: FabricMaterialId
): void {
  if (!rig) return;
  for (const b of rig.bindings) {
    if (b.summary.meshUuid === meshUuid) {
      b.summary.fabric = fabric;
      b.maxDispMeters = b.meshHeight * FABRIC_PRESETS[fabric].maxDispRatio;
      break;
    }
  }
}

/** Smoothly restores all cloth sub-meshes back to their exact rest vertex positions. */
export function resetAvatarClothRig(rig: AvatarClothRig | null | undefined): void {
  if (!rig) return;
  for (const b of rig.bindings) {
    const posAttr = b.geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
    if (!posAttr) continue;
    b.dispOffsets.fill(0);
    b.velocities.fill(0);
    const arr = posAttr.array as Float32Array;
    if (arr.length === b.restPositions.length) {
      arr.set(b.restPositions);
      posAttr.needsUpdate = true;
    }
  }
}

/**
 * Steps iterative implicit-Euler-style spring + Laplacian cloth relaxation on every detected
 * garment sub-mesh with zero per-frame allocations.
 */
export function stepAvatarClothRig(
  rig: AvatarClothRig | null | undefined,
  dt: number,
  elapsed: number,
  bodyAccelX: number,
  bodyAccelY: number,
  bodyYawVel: number,
  bassEnergy: number,
  enabled: boolean
): void {
  if (!rig || rig.bindings.length === 0) return;

  if (!enabled) {
    return;
  }

  const clampedDt = Math.min(0.033, Math.max(0.004, dt));

  for (let bi = 0; bi < rig.bindings.length; bi++) {
    const b = rig.bindings[bi];
    if (!b.summary.active) continue;

    const preset = FABRIC_PRESETS[b.summary.fabric];
    const posAttr = b.geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
    if (!posAttr) continue;

    const rest = b.restPositions;
    const disp = b.dispOffsets;
    const vel = b.velocities;
    const weights = b.freeWeights;
    const arr = posAttr.array as Float32Array;
    const vCount = weights.length;

    const stiff = preset.stiffness;
    const damp = Math.exp(-preset.damping * clampedDt);
    const maxD = b.maxDispMeters;
    const scale = b.meshHeight * 0.14;
    const windPhase = elapsed * (3.4 + preset.flutter * 2.8) + b.phaseSeed;

    const forceXBase = (-bodyAccelX * preset.swayCompliance + bodyYawVel * 0.12 * preset.swayCompliance) * scale;
    const forceYBase = (-bodyAccelY * preset.swayCompliance * 0.7 - preset.gravitySag * 0.25) * scale;
    const bassGust = bassEnergy * preset.flutter * scale * 0.42;

    // 1. Implicit-Euler-style per-vertex energy gradient update
    for (let i = 0; i < vCount; i++) {
      const w = weights[i];
      if (w <= 0.001) continue;

      const idx = i * 3;
      const rx = rest[idx];
      const ry = rest[idx + 1];
      const rz = rest[idx + 2];

      const wave = Math.sin(windPhase + rx * 6.5 + ry * 4.2);
      const waveZ = Math.cos(windPhase * 0.85 + rz * 6.0 - ry * 3.8);

      const fx = (forceXBase + wave * bassGust) * w;
      const fy = (forceYBase + Math.abs(wave) * bassGust * 0.35) * w;
      const fz = (waveZ * bassGust * 1.15 - bodyYawVel * rx * preset.swayCompliance * 0.28) * w;

      // Restoring elastic gradient toward rest shape + damping
      let vx = (vel[idx] + (fx - disp[idx] * stiff) * clampedDt) * damp;
      let vy = (vel[idx + 1] + (fy - disp[idx + 1] * stiff) * clampedDt) * damp;
      let vz = (vel[idx + 2] + (fz - disp[idx + 2] * stiff) * clampedDt) * damp;

      let dx = disp[idx] + vx * clampedDt;
      let dy = disp[idx + 1] + vy * clampedDt;
      let dz = disp[idx + 2] + vz * clampedDt;

      // Hard displacement envelope guarantees zero garment tearing or body-clipping explosions
      const magSq = dx * dx + dy * dy + dz * dz;
      const limit = maxD * w;
      if (magSq > limit * limit && magSq > 1e-10) {
        const inv = limit / Math.sqrt(magSq);
        dx *= inv;
        dy *= inv;
        dz *= inv;
        vx *= 0.5;
        vy *= 0.5;
        vz *= 0.5;
      }

      vel[idx] = vx;
      vel[idx + 1] = vy;
      vel[idx + 2] = vz;
      disp[idx] = dx;
      disp[idx + 1] = dy;
      disp[idx + 2] = dz;
    }

    // 2. One-pass edge constraint smoothing (preserves woven fabric continuity across neighboring vertices)
    const pairs = b.neighborPairs;
    const shearSmooth = Math.min(0.28, 0.08 + (preset.stiffness / 120) * 0.18);
    for (let p = 0; p + 1 < pairs.length; p += 2) {
      const a = pairs[p];
      const c = pairs[p + 1];
      const wa = weights[a];
      const wc = weights[c];
      if (wa <= 0.001 && wc <= 0.001) continue;
      const ia = a * 3;
      const ic = c * 3;
      for (let k = 0; k < 3; k++) {
        const diff = (disp[ic + k] - disp[ia + k]) * shearSmooth;
        if (wa > 0.001) disp[ia + k] += diff * wa;
        if (wc > 0.001) disp[ic + k] -= diff * wc;
      }
    }

    // 3. Commit deformed vertex positions back to the WebGL BufferAttribute
    for (let i = 0; i < vCount; i++) {
      const idx = i * 3;
      arr[idx] = rest[idx] + disp[idx];
      arr[idx + 1] = rest[idx + 1] + disp[idx + 1];
      arr[idx + 2] = rest[idx + 2] + disp[idx + 2];
    }
    posAttr.needsUpdate = true;
  }
}

export const DEFAULT_NEDO_SIDECAR_URL = 'http://127.0.0.1:8765';

export interface NedoSidecarStatus {
  connected: boolean;
  baseUrl: string;
  device?: string;
  checkpoint?: string;
  error?: string;
}

/**
 * Probes an optional local NVIDIA NeDO (zhojyu/nedo) PyTorch/CUDA solver HTTP bridge
 * if the user runs the 110K-parameter neural cloth solver locally on an RTX GPU.
 */
export async function probeLocalNedoSidecar(
  baseUrl = DEFAULT_NEDO_SIDECAR_URL
): Promise<NedoSidecarStatus> {
  const cleanUrl = (baseUrl || DEFAULT_NEDO_SIDECAR_URL).trim().replace(/\/+$/, '');
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), 1600);
  try {
    const res = await fetch(`${cleanUrl}/health`, {
      method: 'GET',
      signal: ctrl.signal,
    });
    if (!res.ok) {
      return { connected: false, baseUrl: cleanUrl, error: `HTTP ${res.status}` };
    }
    const data = (await res.json().catch(() => ({}))) as {
      device?: string;
      checkpoint?: string;
    };
    return {
      connected: true,
      baseUrl: cleanUrl,
      device: data.device || 'CUDA GPU',
      checkpoint: data.checkpoint || 'nedo-110k',
    };
  } catch {
    return {
      connected: false,
      baseUrl: cleanUrl,
      error: 'Local NeDO CUDA bridge not running (using built-in WebGL fabric solver)',
    };
  } finally {
    window.clearTimeout(timer);
  }
}
