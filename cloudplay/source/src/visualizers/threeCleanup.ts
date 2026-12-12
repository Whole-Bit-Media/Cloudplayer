import * as THREE from 'three';
import { VisualizerQuality } from './types';

const TEXTURE_MATERIAL_KEYS = [
  'map',
  'emissiveMap',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'alphaMap',
  'aoMap',
  'bumpMap',
  'envMap',
  'lightMap',
  'specularMap',
  'displacementMap',
  'clearcoatMap',
  'clearcoatNormalMap',
  'clearcoatRoughnessMap',
  'sheenColorMap',
  'sheenRoughnessMap',
  'transmissionMap',
  'thicknessMap',
  'gradientMap',
] as const;

function disposeMaterialAndTextures(
  material: THREE.Material,
  seenMaterials: Set<THREE.Material>,
  seenTextures: Set<THREE.Texture>
): void {
  if (seenMaterials.has(material)) return;
  seenMaterials.add(material);

  const rec = material as unknown as Record<string, unknown>;
  for (const key of TEXTURE_MATERIAL_KEYS) {
    const val = rec[key];
    if (val && typeof val === 'object' && 'isTexture' in val && (val as THREE.Texture).isTexture) {
      const tex = val as THREE.Texture;
      if (!seenTextures.has(tex)) {
        seenTextures.add(tex);
        try {
          tex.dispose();
        } catch {
          // Ignore double-dispose errors
        }
      }
    }
  }

  try {
    material.dispose();
  } catch {
    // Ignore double-dispose errors
  }
}

/**
 * Recursively disposes every BufferGeometry, Material, and Texture inside an Object3D subtree.
 * Essential when rebuilding dynamic sub-groups (e.g., Proxy Room furniture, avatars, visitor silhouettes)
 * so CanvasTextures and GPU buffers never accumulate in WebView2 memory.
 */
export function disposeObject3D(root: THREE.Object3D | null | undefined): void {
  if (!root) return;
  const seenGeometries = new Set<THREE.BufferGeometry>();
  const seenMaterials = new Set<THREE.Material>();
  const seenTextures = new Set<THREE.Texture>();

  root.traverse((obj) => {
    const meshLike = obj as unknown as {
      geometry?: THREE.BufferGeometry;
      material?: THREE.Material | THREE.Material[];
    };

    if (meshLike.geometry && !seenGeometries.has(meshLike.geometry)) {
      seenGeometries.add(meshLike.geometry);
      try {
        meshLike.geometry.dispose();
      } catch {
        // Ignore
      }
    }

    if (meshLike.material) {
      if (Array.isArray(meshLike.material)) {
        for (const mat of meshLike.material) {
          if (mat) disposeMaterialAndTextures(mat, seenMaterials, seenTextures);
        }
      } else {
        disposeMaterialAndTextures(meshLike.material, seenMaterials, seenTextures);
      }
    }
  });
}

/**
 * Performs a complete, leak-free Three.js + WebGL context teardown:
 * 1. Traverses the scene to dispose all geometries, materials, and textures (including CanvasTextures).
 * 2. Disposes scene.environment / scene.background textures and any extra tracked resources.
 * 3. Clears the scene graph, flushes renderer renderLists, disposes the WebGLRenderer,
 *    forces WebGL context loss to immediately return VRAM/GPU contexts to WebView2,
 *    shrinks the canvas backing buffer to 0x0, and detaches it from the DOM.
 */
export function disposeThreeScene(
  scene: THREE.Scene | null,
  renderer: THREE.WebGLRenderer | null,
  extraDisposables?: Array<{ dispose: () => void }>
): void {
  if (scene) {
    disposeObject3D(scene);
    if (scene.environment && scene.environment.isTexture) {
      try {
        scene.environment.dispose();
      } catch {
        // Ignore
      }
      scene.environment = null;
    }
    if (
      scene.background &&
      typeof scene.background === 'object' &&
      'isTexture' in scene.background &&
      (scene.background as THREE.Texture).isTexture
    ) {
      try {
        (scene.background as THREE.Texture).dispose();
      } catch {
        // Ignore
      }
      scene.background = null;
    }
    scene.clear();
  }

  if (extraDisposables) {
    for (const d of extraDisposables) {
      try {
        d.dispose();
      } catch {
        // Ignore already-disposed resources
      }
    }
    extraDisposables.length = 0;
  }

  if (renderer) {
    const dom = renderer.domElement;
    try {
      renderer.renderLists?.dispose();
    } catch {
      // Ignore
    }
    try {
      renderer.dispose();
    } catch {
      // Ignore
    }
    try {
      // Immediately releases Chromium/WebView2 WebGL context slot & GPU memory
      const gl = renderer.getContext();
      if (gl && !gl.isContextLost()) {
        renderer.forceContextLoss();
      }
    } catch {
      // Ignore if context is already lost
    }
    try {
      dom.width = 0;
      dom.height = 0;
      dom.parentElement?.removeChild(dom);
    } catch {
      // Ignore DOM removal errors
    }
  }
}

/**
 * Caps WebGL pixel ratio safely based on quality setting and software-GL detection
 * to prevent oversized GPU framebuffer allocations on HiDPI Windows displays.
 */
export function getSafePixelRatio(
  dpr: number,
  quality: VisualizerQuality,
  isSoftGl = false
): number {
  if (isSoftGl || quality === 'low') return 1;
  if (quality === 'med') return Math.min(Math.max(1, dpr), 1.5);
  return Math.min(Math.max(1, dpr), 2);
}

/**
 * Selects WebGL powerPreference safely to avoid unnecessary dual-GPU cross-adapter
 * swapchain overhead (e.g. Intel UHD + discrete RTX on Windows WebView2) when not in High mode.
 */
export function getSafePowerPreference(
  quality: VisualizerQuality
): WebGLPowerPreference {
  if (quality === 'low') return 'low-power';
  if (quality === 'high') return 'high-performance';
  return 'default';
}
