import * as THREE from 'three';
import { ColladaLoader } from 'three/examples/jsm/loaders/ColladaLoader.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  BUILTIN_DANCE_CAPTURES,
  type DanceCaptureRecord,
  type DanceEnergyLevel,
} from '../muse/danceCaptureDatabase';
import {
  analyzeAndExtractMotionPattern,
  buildUniversalRigMap,
  type MotionAnalysisReport,
} from '../muse/skeletonRetargeter';
import type { SpecificSonicTrackType } from '../audio/sonicClassifier';

const DB_NAME = 'fazer_dance_capture_db_v1';
const DB_VERSION = 1;
const STORE_NAME = 'captures';

type VaultListener = (captures: DanceCaptureRecord[]) => void;

const listeners = new Set<VaultListener>();
let dbPromise: Promise<IDBDatabase> | null = null;

function openVaultDb(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB unavailable'));
  }
  if (dbPromise) return dbPromise;
  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      dbPromise = null;
      reject(req.error || new Error('Failed to open dance capture vault'));
    };
  });
  return dbPromise;
}

export async function listSavedDanceCaptures(): Promise<DanceCaptureRecord[]> {
  try {
    const db = await openVaultDb();
    return await new Promise<DanceCaptureRecord[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const rows = (req.result as DanceCaptureRecord[]) || [];
        rows.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        resolve(rows);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function getAllDanceCaptures(): Promise<DanceCaptureRecord[]> {
  const saved = await listSavedDanceCaptures();
  return [...saved, ...BUILTIN_DANCE_CAPTURES];
}

async function notifyListeners(): Promise<void> {
  const all = await getAllDanceCaptures();
  listeners.forEach((cb) => {
    try {
      cb(all);
    } catch {
      // ignore subscriber errors
    }
  });
}

export function subscribeDanceCaptureVault(cb: VaultListener): () => void {
  listeners.add(cb);
  void getAllDanceCaptures().then((all) => {
    if (listeners.has(cb)) cb(all);
  });
  return () => {
    listeners.delete(cb);
  };
}

export async function saveDanceCapture(record: DanceCaptureRecord): Promise<DanceCaptureRecord> {
  try {
    const db = await openVaultDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    await notifyListeners();
  } catch {
    // non-fatal if storage quota exceeded
  }
  return record;
}

export async function deleteDanceCapture(id: string): Promise<void> {
  if (id.startsWith('builtin-')) return;
  try {
    const db = await openVaultDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    await notifyListeners();
  } catch {
    // ignore
  }
}

function inferGenresFromNameAndBpm(
  label: string,
  bpm: number,
  kind: 'dance' | 'idle'
): SpecificSonicTrackType[] {
  if (kind === 'idle') {
    return ['ambient', 'chill', 'acoustic-classical', 'spoken'];
  }
  const lower = label.toLowerCase();
  const out: SpecificSonicTrackType[] = [];
  if (/hip|hop|rap|trap|bboy|break|popping|locking|krump/.test(lower)) out.push('hiphop');
  if (/house|techno|edm|shuffle|rave|club|dnb|electro|step/.test(lower)) out.push('electronic');
  if (/salsa|samba|afro|latin|twerk|reggae|bachata|pop/.test(lower)) out.push('pop-world');
  if (/funk|disco|soul|groove|jazz|swing|rnb/.test(lower)) out.push('rnb-jazz');
  if (/rock|headbang|mosh|indie|jump/.test(lower)) out.push('rock-indie');

  if (out.length === 0) {
    if (bpm >= 118) return ['electronic', 'pop-world'];
    if (bpm >= 88) return ['hiphop', 'rnb-jazz', 'pop-world'];
    return ['rnb-jazz', 'chill'];
  }
  return out;
}

/**
 * Converts a MotionAnalysisReport extracted from a dropped/network FBX, GLB, or DAE file
 * into a persistent DanceCaptureRecord ready for the database.
 */
export function buildDanceCaptureRecordFromReport(
  report: MotionAnalysisReport,
  fileName?: string
): DanceCaptureRecord | null {
  if (!report.hasMotion || report.classification === 'static' || !report.extractedFrames?.length) {
    return null;
  }

  const baseFile = (fileName || report.clipName || 'Motion Capture')
    .replace(/^.*[\\/]/, '')
    .replace(/\.[^.]+$/, '')
    .replace(/[_-]+/g, ' ')
    .trim();

  const clipClean =
    report.clipName && !/^(mixamo\.com|take 001|armatureaction|animation|scene)$/i.test(report.clipName.trim())
      ? report.clipName.replace(/[_-]+/g, ' ').trim()
      : '';

  const displayName = clipClean && baseFile && !baseFile.toLowerCase().includes(clipClean.toLowerCase())
    ? `${baseFile} · ${clipClean}`
    : baseFile || clipClean || 'Extracted Motion';

  const kind = report.classification === 'dance' ? 'dance' : 'idle';
  const energy: DanceEnergyLevel =
    kind === 'idle'
      ? 'chill'
      : report.motionEnergy > 0.58 || report.estimatedBpm >= 126
        ? 'peak'
        : 'groove';

  // Deterministic ID per filename+clipName so re-dropping the same FBX updates cleanly without duplicates
  const slug = `${displayName}-${report.skeletonFamily}-${kind}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 64);

  const beatsRaw = (report.durationSec * report.estimatedBpm) / 60;
  const beatsPerLoop = beatsRaw >= 6 ? 8 : 4;

  return {
    id: `fbx-${slug || Date.now()}`,
    name: displayName.slice(0, 56),
    kind,
    style:
      kind === 'dance'
        ? `${report.skeletonLabel} Capture`
        : `${report.skeletonLabel} Idle`,
    description: `Extracted from ${fileName || 'uploaded rig'} (${report.animatedBoneCount} mapped bones, ${Math.round(
      report.periodicity * 100
    )}% rhythm lock, ~${Math.round(report.estimatedBpm)} BPM).`,
    genres: inferGenresFromNameAndBpm(displayName, report.estimatedBpm, kind),
    nativeBpm: Math.round(report.estimatedBpm),
    beatsPerLoop,
    energy,
    source: 'extracted-fbx',
    originSkeleton: report.skeletonFamily,
    sourceFileName: fileName,
    createdAt: Date.now(),
    frames: report.extractedFrames,
  };
}

function disposeTempObject(obj: THREE.Object3D): void {
  obj.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    if (mesh.material) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      mats.forEach((m) => m.dispose());
    }
  });
}

/**
 * Offscreen FBX / GLB / GLTF / DAE motion pattern extractor.
 * Lets users batch-import Mixamo, Unreal, or mocap files straight into the Dance Capture Database
 * without even replacing their currently displayed stage avatar.
 */
export async function extractDanceCaptureFromFile(
  file: File
): Promise<{ record: DanceCaptureRecord | null; report: MotionAnalysisReport | null; error?: string }> {
  const lower = file.name.toLowerCase();
  const blobUrl = URL.createObjectURL(file);

  try {
    let root: THREE.Object3D | null = null;
    let embeddedClips: THREE.AnimationClip[] = [];

    if (lower.endsWith('.fbx')) {
      const loader = new FBXLoader();
      const group = await loader.loadAsync(blobUrl);
      root = group;
      embeddedClips = group.animations || [];
    } else if (lower.endsWith('.glb') || lower.endsWith('.gltf') || lower.endsWith('.vrm')) {
      const loader = new GLTFLoader();
      const gltf = await loader.loadAsync(blobUrl);
      root = gltf.scene;
      embeddedClips = gltf.animations || [];
    } else if (lower.endsWith('.dae')) {
      const loader = new ColladaLoader();
      const collada = await loader.loadAsync(blobUrl);
      root = collada?.scene ?? null;
      embeddedClips = collada?.scene?.animations || [];
    } else {
      return {
        record: null,
        report: null,
        error: 'Motion extraction supports rigged .fbx, .glb, .gltf, .vrm, or .dae files.',
      };
    }

    if (!root) {
      return { record: null, report: null, error: 'Could not read 3D scene from file.' };
    }

    const rigMap = buildUniversalRigMap(root, { embeddedClips });
    const report = analyzeAndExtractMotionPattern(rigMap, file.name);
    disposeTempObject(root);

    const record = buildDanceCaptureRecordFromReport(report, file.name);
    if (record) {
      await saveDanceCapture(record);
    }
    return { record, report };
  } catch (err) {
    return {
      record: null,
      report: null,
      error: err instanceof Error ? err.message : 'Failed to parse motion capture file.',
    };
  } finally {
    URL.revokeObjectURL(blobUrl);
  }
}

export function exportDanceCapturesPack(records: DanceCaptureRecord[]): string {
  return JSON.stringify(
    {
      format: 'fazer-dance-capture-pack-v1',
      exportedAt: new Date().toISOString(),
      count: records.length,
      captures: records,
    },
    null,
    2
  );
}

export async function importDanceCapturesPack(
  jsonText: string
): Promise<{ imported: number; error?: string }> {
  try {
    const parsed = JSON.parse(jsonText) as
      | { captures?: unknown[] }
      | DanceCaptureRecord[];
    const list = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.captures)
        ? parsed.captures
        : null;
    if (!list) {
      return { imported: 0, error: 'JSON file does not contain a captures array.' };
    }

    let imported = 0;
    for (const raw of list) {
      if (!raw || typeof raw !== 'object') continue;
      const item = raw as Partial<DanceCaptureRecord>;
      if (!item.name || !Array.isArray(item.frames) || item.frames.length < 4) continue;
      const id =
        typeof item.id === 'string' && !item.id.startsWith('builtin-')
          ? item.id
          : `imp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

      const clean: DanceCaptureRecord = {
        id,
        name: String(item.name).slice(0, 64),
        kind: item.kind === 'idle' ? 'idle' : 'dance',
        style: String(item.style || 'Imported Capture').slice(0, 40),
        description: String(item.description || 'Imported dance capture pattern').slice(0, 200),
        genres:
          Array.isArray(item.genres) && item.genres.length > 0
            ? (item.genres as SpecificSonicTrackType[])
            : ['electronic', 'pop-world'],
        nativeBpm:
          typeof item.nativeBpm === 'number' && item.nativeBpm >= 50 && item.nativeBpm <= 210
            ? Math.round(item.nativeBpm)
            : 120,
        beatsPerLoop: item.beatsPerLoop === 8 ? 8 : 4,
        energy:
          item.energy === 'chill' || item.energy === 'peak' ? item.energy : 'groove',
        source: 'imported-json',
        originSkeleton: item.originSkeleton || 'humanoid',
        sourceFileName: item.sourceFileName,
        createdAt: Date.now(),
        frames: item.frames,
      };
      await saveDanceCapture(clean);
      imported++;
    }

    if (imported === 0) {
      return { imported: 0, error: 'No valid dance capture records found in JSON pack.' };
    }
    return { imported };
  } catch (err) {
    return {
      imported: 0,
      error: err instanceof Error ? err.message : 'Invalid JSON pack.',
    };
  }
}
