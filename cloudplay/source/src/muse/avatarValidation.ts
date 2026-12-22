/**
 * Parti 3-Avatar Limit & Format-Calibrated Rigged Character File Size Validator
 *
 * File size thresholds are calibrated around industry-standard rigged character
 * footprints for each supported format:
 *   - .vrm  : VRoid / VRM 0.x & 1.0 humanoid (typical 8–25 MB, max 35 MB)
 *   - .glb  : Binary glTF w/ embedded PBR textures & skeleton (typical 5–25 MB, max 40 MB)
 *   - .gltf : JSON glTF scene (typical 2–20 MB, max 35 MB)
 *   - .fbx  : Mixamo / Unity / Unreal rigged FBX w/ clips (typical 10–45 MB, max 65 MB)
 *   - .dae  : Collada XML rigged character (typical 10–40 MB, max 60 MB)
 *   - .obj  : Wavefront OBJ mesh (typical 3–25 MB, max 40 MB)
 *   - .stl  : STL sculpted mesh (typical 2–20 MB, max 35 MB)
 *   - .ply  : PLY mesh / point cloud (typical 3–25 MB, max 40 MB)
 *   - .png / .webp / .jpg / .jpeg : 2.5D character sheet (typical 0.3–5 MB, max 10 MB)
 */

export const PARTI_MAX_AVATARS = 3;

export interface AvatarFormatSizeSpec {
  ext: string;
  label: string;
  typicalMinMb: number;
  typicalMaxMb: number;
  maxBytes: number;
  maxLabel: string;
  minBytes: number;
  standardRangeLabel: string;
  rigNote: string;
}

const MB = 1024 * 1024;
const KB = 1024;

export const AVATAR_FORMAT_SIZE_SPECS: Record<string, AvatarFormatSizeSpec> = {
  '.vrm': {
    ext: '.vrm',
    label: 'VRM Humanoid',
    typicalMinMb: 8,
    typicalMaxMb: 25,
    maxBytes: 35 * MB,
    maxLabel: '35 MB',
    minBytes: 20 * KB,
    standardRangeLabel: '8–25 MB',
    rigNote: 'Standard rigged VRM 0.x/1.0 humanoid with SpringBones & blendshapes',
  },
  '.glb': {
    ext: '.glb',
    label: 'glTF Binary (.glb)',
    typicalMinMb: 5,
    typicalMaxMb: 25,
    maxBytes: 40 * MB,
    maxLabel: '40 MB',
    minBytes: 10 * KB,
    standardRangeLabel: '5–25 MB',
    rigNote: 'Standard rigged GLB with skeleton & embedded PBR textures',
  },
  '.gltf': {
    ext: '.gltf',
    label: 'glTF JSON (.gltf)',
    typicalMinMb: 2,
    typicalMaxMb: 20,
    maxBytes: 35 * MB,
    maxLabel: '35 MB',
    minBytes: 1 * KB,
    standardRangeLabel: '2–20 MB',
    rigNote: 'JSON glTF rigged character scene',
  },
  '.fbx': {
    ext: '.fbx',
    label: 'Autodesk FBX',
    typicalMinMb: 10,
    typicalMaxMb: 45,
    maxBytes: 65 * MB,
    maxLabel: '65 MB',
    minBytes: 15 * KB,
    standardRangeLabel: '10–45 MB',
    rigNote: 'Mixamo / Unity / Unreal rigged FBX with skeleton & embedded clips',
  },
  '.dae': {
    ext: '.dae',
    label: 'Collada (.dae)',
    typicalMinMb: 10,
    typicalMaxMb: 40,
    maxBytes: 60 * MB,
    maxLabel: '60 MB',
    minBytes: 5 * KB,
    standardRangeLabel: '10–40 MB',
    rigNote: 'Collada XML rigged humanoid & joints',
  },
  '.obj': {
    ext: '.obj',
    label: 'Wavefront OBJ',
    typicalMinMb: 3,
    typicalMaxMb: 25,
    maxBytes: 40 * MB,
    maxLabel: '40 MB',
    minBytes: 1 * KB,
    standardRangeLabel: '3–25 MB',
    rigNote: 'Wavefront OBJ character or prop mesh',
  },
  '.stl': {
    ext: '.stl',
    label: 'STL Mesh',
    typicalMinMb: 2,
    typicalMaxMb: 20,
    maxBytes: 35 * MB,
    maxLabel: '35 MB',
    minBytes: 1 * KB,
    standardRangeLabel: '2–20 MB',
    rigNote: 'STL sculpted figure mesh',
  },
  '.ply': {
    ext: '.ply',
    label: 'PLY Mesh / Cloud',
    typicalMinMb: 3,
    typicalMaxMb: 25,
    maxBytes: 40 * MB,
    maxLabel: '40 MB',
    minBytes: 1 * KB,
    standardRangeLabel: '3–25 MB',
    rigNote: 'PLY vertex-colored figure or scan',
  },
  '.png': {
    ext: '.png',
    label: '2.5D PNG Sheet',
    typicalMinMb: 0.3,
    typicalMaxMb: 5,
    maxBytes: 10 * MB,
    maxLabel: '10 MB',
    minBytes: 2 * KB,
    standardRangeLabel: '0.3–5 MB',
    rigNote: 'Transparent 2.5D character portrait or sprite sheet',
  },
  '.webp': {
    ext: '.webp',
    label: '2.5D WebP Sheet',
    typicalMinMb: 0.2,
    typicalMaxMb: 5,
    maxBytes: 10 * MB,
    maxLabel: '10 MB',
    minBytes: 2 * KB,
    standardRangeLabel: '0.2–5 MB',
    rigNote: 'Compressed 2.5D character sheet',
  },
  '.jpg': {
    ext: '.jpg',
    label: '2.5D JPEG Sheet',
    typicalMinMb: 0.2,
    typicalMaxMb: 5,
    maxBytes: 10 * MB,
    maxLabel: '10 MB',
    minBytes: 2 * KB,
    standardRangeLabel: '0.2–5 MB',
    rigNote: '2.5D character portrait image',
  },
  '.jpeg': {
    ext: '.jpeg',
    label: '2.5D JPEG Sheet',
    typicalMinMb: 0.2,
    typicalMaxMb: 5,
    maxBytes: 10 * MB,
    maxLabel: '10 MB',
    minBytes: 2 * KB,
    standardRangeLabel: '0.2–5 MB',
    rigNote: '2.5D character portrait image',
  },
};

export function formatAvatarBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < KB) return `${bytes} B`;
  if (bytes < MB) return `${(bytes / KB).toFixed(1)} KB`;
  return `${(bytes / MB).toFixed(1)} MB`;
}

export function extractAvatarExtension(fileName: string): string {
  const lower = (fileName || '').trim().toLowerCase();
  const dot = lower.lastIndexOf('.');
  if (dot < 0) return '';
  return lower.slice(dot);
}

export function getAvatarFormatSizeSpec(fileNameOrExt: string): AvatarFormatSizeSpec | null {
  const raw = (fileNameOrExt || '').trim().toLowerCase();
  const ext = raw.startsWith('.') && !raw.includes('/') && !raw.includes(' ')
    ? raw
    : extractAvatarExtension(raw);
  return AVATAR_FORMAT_SIZE_SPECS[ext] ?? null;
}

export interface AvatarFileValidationResult {
  ok: boolean;
  error?: string;
  warning?: string;
  spec?: AvatarFormatSizeSpec;
  sizeLabel: string;
}

/**
 * Validates an uploaded avatar file against format-specific rigged character
 * size budgets so oversized or malformed files are caught before loading into WebGL.
 */
export function validateAvatarModelFile(file: File): AvatarFileValidationResult {
  const sizeLabel = formatAvatarBytes(file.size);
  const spec = getAvatarFormatSizeSpec(file.name);

  if (!spec) {
    return {
      ok: false,
      sizeLabel,
      error:
        'Unsupported character format. Supported formats: .vrm (≤35 MB), .glb (≤40 MB), .gltf (≤35 MB), .fbx (≤65 MB), .dae (≤60 MB), .obj (≤40 MB), .stl (≤35 MB), .ply (≤40 MB), .png/.webp/.jpg (≤10 MB).',
    };
  }

  if (file.size < spec.minBytes) {
    return {
      ok: false,
      spec,
      sizeLabel,
      error: `"${file.name}" (${sizeLabel}) is too small to be a valid ${spec.label} file (minimum ${formatAvatarBytes(spec.minBytes)}).`,
    };
  }

  if (file.size > spec.maxBytes) {
    return {
      ok: false,
      spec,
      sizeLabel,
      error: `"${file.name}" (${sizeLabel}) exceeds the ${spec.maxLabel} max for rigged ${spec.ext} characters (standard range: ${spec.standardRangeLabel}). Optimize textures or mesh polycount before uploading.`,
    };
  }

  const heavyThresholdBytes = spec.typicalMaxMb * MB;
  if (file.size > heavyThresholdBytes) {
    return {
      ok: true,
      spec,
      sizeLabel,
      warning: `"${file.name}" (${sizeLabel}) is above typical rigged ${spec.ext} size (${spec.standardRangeLabel}, cap ${spec.maxLabel}). Loaded — heavy rigs may reduce FPS with 3 Parti avatars.`,
    };
  }

  return {
    ok: true,
    spec,
    sizeLabel,
  };
}

export interface PartiAvatarLimitResult {
  ok: boolean;
  remaining: number;
  error?: string;
}

/**
 * Enforces the 3-avatar Parti limit across saved/staged character uploads.
 */
export function checkPartiAvatarLimit(existingCount: number): PartiAvatarLimitResult {
  const safeCount = Math.max(0, Math.floor(existingCount));
  if (safeCount >= PARTI_MAX_AVATARS) {
    return {
      ok: false,
      remaining: 0,
      error: `Parti has a ${PARTI_MAX_AVATARS}-avatar limit (${safeCount}/${PARTI_MAX_AVATARS} saved). Delete one of your saved avatars before uploading another.`,
    };
  }
  return {
    ok: true,
    remaining: PARTI_MAX_AVATARS - safeCount,
  };
}

/**
 * Compact format budget lookup matching AVATAR_UPLOAD_FORMATS display entries.
 */
export function getFormatBudgetBadge(extLabel: string): string {
  const firstExt = extLabel.split('/')[0].trim().toLowerCase();
  const spec = getAvatarFormatSizeSpec(firstExt);
  if (!spec) return '';
  return `≤${spec.maxLabel} · std ${spec.standardRangeLabel}`;
}
