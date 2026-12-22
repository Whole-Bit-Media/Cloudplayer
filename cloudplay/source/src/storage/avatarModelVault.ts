/**
 * Persistent IndexedDB vault for user-uploaded 3D avatars and stage objects
 * (.vrm, .glb, .gltf, .fbx, .obj, .dae, .stl, .ply, .png, .webp, .jpg).
 *
 * Keeps uploaded files intact across app restarts/reloads and lets the user
 * inspect, re-apply, or permanently delete any uploaded avatar or 3D object.
 */

import {
  PARTI_MAX_AVATARS,
  checkPartiAvatarLimit,
  validateAvatarModelFile,
} from '../muse/avatarValidation';

const DB_NAME = 'fazer_avatar_model_vault_v1';
const DB_VERSION = 1;
const STORE_MODELS = 'models';
const STORE_SLOTS = 'slots';

export const MAX_PARTI_AVATARS = PARTI_MAX_AVATARS;

export type AvatarModelSlot = 'user' | 'muse' | 'guest';

export interface UploadedAvatarModelMeta {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  createdAt: number;
}

interface StoredAvatarModelRecord extends UploadedAvatarModelMeta {
  blob: Blob;
}

interface StoredSlotBinding {
  slot: AvatarModelSlot;
  modelId: string;
  updatedAt: number;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openVaultDb(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB is unavailable in this environment.'));
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_MODELS)) {
        db.createObjectStore(STORE_MODELS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_SLOTS)) {
        db.createObjectStore(STORE_SLOTS, { keyPath: 'slot' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      dbPromise = null;
      reject(req.error ?? new Error('Failed to open avatar model vault.'));
    };
  });

  return dbPromise;
}

function generateModelId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `mdl-${crypto.randomUUID()}`;
  }
  return `mdl-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function formatFileSizeShort(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Saves an uploaded avatar/object File into IndexedDB and optionally binds it
 * to the 'user', 'muse', or 'guest' Parti stage slot so it survives restarts.
 * Enforces format-calibrated rigged character size limits and the 3-avatar Parti cap.
 */
export async function saveUploadedAvatarModel(
  file: File,
  bindToSlot?: AvatarModelSlot
): Promise<UploadedAvatarModelMeta> {
  const fileCheck = validateAvatarModelFile(file);
  if (!fileCheck.ok) {
    throw new Error(fileCheck.error || 'Avatar file failed format/size validation.');
  }

  const db = await openVaultDb();
  const existingCount = await new Promise<number>((resolve, reject) => {
    const tx = db.transaction(STORE_MODELS, 'readonly');
    const req = tx.objectStore(STORE_MODELS).count();
    req.onsuccess = () => resolve(typeof req.result === 'number' ? req.result : 0);
    req.onerror = () => reject(req.error ?? new Error('Failed to check Parti avatar count.'));
  });

  const limitCheck = checkPartiAvatarLimit(existingCount);
  if (!limitCheck.ok) {
    throw new Error(limitCheck.error || `Parti avatar limit reached (${PARTI_MAX_AVATARS} max).`);
  }

  const meta: UploadedAvatarModelMeta = {
    id: generateModelId(),
    name: file.name,
    mimeType: file.type || 'application/octet-stream',
    size: file.size,
    createdAt: Date.now(),
  };

  const record: StoredAvatarModelRecord = {
    ...meta,
    blob: file,
  };

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(
      bindToSlot ? [STORE_MODELS, STORE_SLOTS] : [STORE_MODELS],
      'readwrite'
    );
    tx.objectStore(STORE_MODELS).put(record);
    if (bindToSlot) {
      const binding: StoredSlotBinding = {
        slot: bindToSlot,
        modelId: meta.id,
        updatedAt: Date.now(),
      };
      tx.objectStore(STORE_SLOTS).put(binding);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to save uploaded model.'));
    tx.onabort = () => reject(tx.error ?? new Error('Model save transaction aborted.'));
  });

  return meta;
}

/**
 * Lists metadata for all persisted uploaded avatars/objects (newest first).
 */
export async function listUploadedAvatarModels(): Promise<UploadedAvatarModelMeta[]> {
  try {
    const db = await openVaultDb();
    return await new Promise<UploadedAvatarModelMeta[]>((resolve, reject) => {
      const tx = db.transaction(STORE_MODELS, 'readonly');
      const req = tx.objectStore(STORE_MODELS).getAll();
      req.onsuccess = () => {
        const rows = (req.result as StoredAvatarModelRecord[] | undefined) ?? [];
        const metas: UploadedAvatarModelMeta[] = rows
          .filter((r) => Boolean(r && typeof r.id === 'string' && typeof r.name === 'string'))
          .map((r) => ({
            id: r.id,
            name: r.name,
            mimeType: r.mimeType || 'application/octet-stream',
            size: typeof r.size === 'number' ? r.size : r.blob?.size ?? 0,
            createdAt: typeof r.createdAt === 'number' ? r.createdAt : 0,
          }))
          .sort((a, b) => b.createdAt - a.createdAt);
        resolve(metas);
      };
      req.onerror = () => reject(req.error ?? new Error('Failed to list uploaded models.'));
    });
  } catch {
    return [];
  }
}

/**
 * Loads a stored model's Blob and returns a fresh object URL along with its metadata.
 */
export async function loadUploadedAvatarModel(
  modelId: string
): Promise<{ meta: UploadedAvatarModelMeta; url: string } | null> {
  try {
    const db = await openVaultDb();
    const record = await new Promise<StoredAvatarModelRecord | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_MODELS, 'readonly');
      const req = tx.objectStore(STORE_MODELS).get(modelId);
      req.onsuccess = () => resolve(req.result as StoredAvatarModelRecord | undefined);
      req.onerror = () => reject(req.error ?? new Error('Failed to read uploaded model.'));
    });
    if (!record || !record.blob) return null;
    const url = URL.createObjectURL(record.blob);
    return {
      meta: {
        id: record.id,
        name: record.name,
        mimeType: record.mimeType || 'application/octet-stream',
        size: typeof record.size === 'number' ? record.size : record.blob.size,
        createdAt: typeof record.createdAt === 'number' ? record.createdAt : 0,
      },
      url,
    };
  } catch {
    return null;
  }
}

/**
 * Binds an already-saved uploaded model ID to the 'user' or 'muse' stage slot.
 */
export async function bindUploadedAvatarModelToSlot(
  slot: AvatarModelSlot,
  modelId: string | null
): Promise<void> {
  try {
    const db = await openVaultDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_SLOTS, 'readwrite');
      const store = tx.objectStore(STORE_SLOTS);
      if (modelId) {
        const binding: StoredSlotBinding = {
          slot,
          modelId,
          updatedAt: Date.now(),
        };
        store.put(binding);
      } else {
        store.delete(slot);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to update avatar slot binding.'));
    });
  } catch {
    // Non-fatal if storage is blocked
  }
}

/**
 * Restores the currently bound avatar/object for a slot on app startup.
 */
export async function loadActiveSlotAvatarModel(
  slot: AvatarModelSlot
): Promise<{ meta: UploadedAvatarModelMeta; url: string } | null> {
  try {
    const db = await openVaultDb();
    const binding = await new Promise<StoredSlotBinding | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_SLOTS, 'readonly');
      const req = tx.objectStore(STORE_SLOTS).get(slot);
      req.onsuccess = () => resolve(req.result as StoredSlotBinding | undefined);
      req.onerror = () => reject(req.error ?? new Error('Failed to read slot binding.'));
    });
    if (!binding?.modelId) return null;
    return await loadUploadedAvatarModel(binding.modelId);
  } catch {
    return null;
  }
}

/**
 * Permanently deletes an uploaded avatar/object from IndexedDB and clears any
 * slot ('user' / 'muse') that was pointing to it.
 */
export async function deleteUploadedAvatarModel(
  modelId: string
): Promise<{ clearedSlots: AvatarModelSlot[] }> {
  const clearedSlots: AvatarModelSlot[] = [];
  try {
    const db = await openVaultDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_MODELS, STORE_SLOTS], 'readwrite');
      tx.objectStore(STORE_MODELS).delete(modelId);
      const slotStore = tx.objectStore(STORE_SLOTS);
      const slotsReq = slotStore.getAll();
      slotsReq.onsuccess = () => {
        const bindings = (slotsReq.result as StoredSlotBinding[] | undefined) ?? [];
        for (const b of bindings) {
          if (b.modelId === modelId) {
            slotStore.delete(b.slot);
            clearedSlots.push(b.slot);
          }
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to delete uploaded model.'));
    });
  } catch {
    // ignore storage errors
  }
  return { clearedSlots };
}
