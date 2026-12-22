/**
 * Dedicated CloudPlay Artwork Cache Folder
 *
 * Stores compressed 320x320 JPEG cover thumbnails crawled from local audio files
 * and folders so album artwork loads instantaneously on restart without re-reading
 * large FLAC/MP3 files or triggering extra browser permission prompts.
 *
 * Storage layers (automatic, zero-prompt):
 *  1. Native Tauri Desktop: <AppLocalData>/CloudPlay/ArtworkCache/<key>.jpg
 *  2. Web Browser OPFS:     Origin Private File System -> CloudPlay/artwork/<key>.jpg
 *  3. IndexedDB fallback:   cloudplay-artwork-cache-v1 (when OPFS is unavailable)
 *  4. Optional visible OS folder mirror (user-linked CloudPlay/ArtworkCache folder)
 */

import {
  getNativeCloudPlayArtworkDir,
  isRunningInTauri,
  loadNativeCloudPlayArtwork,
  saveNativeCloudPlayArtwork,
} from '../utils/tauriWindow';

const IDB_NAME = 'cloudplay-artwork-cache-v1';
const IDB_VERSION = 1;
const IDB_STORE = 'artworks';
const MAX_MEM_URLS = 400;

interface CachedArtworkRecord {
  key: string;
  blob: Blob;
  updatedAt: number;
}

export interface CloudPlayCacheStats {
  cachedCount: number;
  storageBackend: 'tauri-folder' | 'opfs-cloudplay' | 'indexeddb';
  folderPathLabel: string;
  visibleMirrorName: string | null;
}

const memUrlCache = new Map<string, string>();
let visibleMirrorDirHandle: FileSystemDirectoryHandle | null = null;
const cacheListeners = new Set<() => void>();

function notifyCacheChanged(): void {
  for (const cb of cacheListeners) {
    try {
      cb();
    } catch {
      // Ignore subscriber errors
    }
  }
}

export function subscribeArtworkCache(cb: () => void): () => void {
  cacheListeners.add(cb);
  return () => {
    cacheListeners.delete(cb);
  };
}

/**
 * Generates a deterministic, filesystem-safe cache key for an album, folder, or track.
 * Strict `[a-z0-9_-]` output prevents any path traversal across OS/OPFS filesystems.
 */
export function makeArtworkCacheKey(input: {
  artist?: string;
  album?: string;
  folderPath?: string;
  trackId: string;
}): string {
  const norm = (s?: string) => (s || '').trim().toLowerCase().replace(/\s+/g, ' ');
  const folder = norm(input.folderPath);
  const album = norm(input.album);
  const artist = norm(input.artist);

  let basis = input.trackId;
  if (folder && folder !== 'local imports') {
    basis = `folder:${folder}`;
  } else if (album && album !== 'local imports' && album !== 'singles & loose tracks') {
    basis = `album:${artist || 'unknown'}::${album}`;
  }

  // FNV-1a 64-bit-ish dual 32-bit hash for compact, collision-resistant filename
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < basis.length; i++) {
    const c = basis.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + ((h1 >>> 0) & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const hex1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const hex2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `cp_art_${hex1}${hex2}`;
}

function setMemUrl(key: string, url: string): string {
  const existing = memUrlCache.get(key);
  if (existing && existing !== url) {
    if (existing.startsWith('blob:')) URL.revokeObjectURL(existing);
    memUrlCache.delete(key);
  } else if (existing) {
    memUrlCache.delete(key);
  }
  memUrlCache.set(key, url);
  while (memUrlCache.size > MAX_MEM_URLS) {
    const oldest = memUrlCache.keys().next().value;
    if (!oldest) break;
    const oldUrl = memUrlCache.get(oldest);
    memUrlCache.delete(oldest);
    if (oldUrl && oldUrl.startsWith('blob:')) {
      URL.revokeObjectURL(oldUrl);
    }
  }
  return url;
}

function openArtworkDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE, { keyPath: 'key' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function getOpfsArtworkDir(create: boolean): Promise<FileSystemDirectoryHandle | null> {
  try {
    const storage = navigator?.storage as
      | (StorageManager & { getDirectory?: () => Promise<FileSystemDirectoryHandle> })
      | undefined;
    if (!storage || typeof storage.getDirectory !== 'function') return null;
    const root = await storage.getDirectory();
    const cpDir = await root.getDirectoryHandle('CloudPlay', { create });
    return await cpDir.getDirectoryHandle('artwork', { create });
  } catch {
    return null;
  }
}

async function downscaleBlobToThumbnail(rawBlob: Blob, maxDim = 320): Promise<Blob> {
  // If already a tiny JPEG/WebP under 45 KB, keep directly without re-encoding
  if (
    rawBlob.size > 0 &&
    rawBlob.size <= 45 * 1024 &&
    (rawBlob.type === 'image/jpeg' || rawBlob.type === 'image/webp')
  ) {
    return rawBlob;
  }

  try {
    if (typeof createImageBitmap === 'function') {
      const bitmap = await createImageBitmap(rawBlob);
      try {
        const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height, 1));
        const w = Math.max(1, Math.round(bitmap.width * scale));
        const h = Math.max(1, Math.round(bitmap.height * scale));
        if (typeof OffscreenCanvas !== 'undefined') {
          const canvas = new OffscreenCanvas(w, h);
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(bitmap, 0, 0, w, h);
            return await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.82 });
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(bitmap, 0, 0, w, h);
          const blob = await new Promise<Blob | null>((resolve) =>
            canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.82)
          );
          if (blob) return blob;
        }
      } finally {
        bitmap.close();
      }
    }
  } catch {
    // Fallback to raw image blob if canvas/bitmap decode fails
  }

  return rawBlob;
}

async function blobToBase64(blob: Blob): Promise<string> {
  const buf = await blob.arrayBuffer();
  const bytes = new Uint8Array(buf);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

/**
 * Saves an extracted or folder-crawled artwork Blob into the dedicated CloudPlay
 * artwork cache folder (Tauri OS folder, OPFS CloudPlay/artwork, and IndexedDB)
 * and returns a fast ready-to-render URL.
 */
export async function saveCloudPlayArtwork(key: string, rawBlob: Blob): Promise<string | null> {
  if (!key || !rawBlob || rawBlob.size === 0) return null;
  const safeKey = key.replace(/[^a-z0-9_-]/gi, '').slice(0, 64);
  if (!safeKey) return null;

  const thumbBlob = await downscaleBlobToThumbnail(rawBlob, 320);
  const objectUrl = setMemUrl(safeKey, URL.createObjectURL(thumbBlob));

  // 1. Native Tauri desktop dedicated OS folder (<AppLocalData>/CloudPlay/ArtworkCache)
  if (isRunningInTauri()) {
    try {
      const b64 = await blobToBase64(thumbBlob);
      await saveNativeCloudPlayArtwork(safeKey, b64);
    } catch {
      // Continue to browser cache layers
    }
  }

  // 2. Dedicated Browser OPFS folder: CloudPlay/artwork/<key>.jpg (zero permission prompts)
  try {
    const opfsDir = await getOpfsArtworkDir(true);
    if (opfsDir) {
      const fileHandle = await opfsDir.getFileHandle(`${safeKey}.jpg`, { create: true });
      const writable = await fileHandle.createWritable();
      await writable.write(thumbBlob);
      await writable.close();
    }
  } catch {
    // Fall back silently to IndexedDB below
  }

  // 3. IndexedDB index & blob store fallback (instant cross-browser retrieval)
  const db = await openArtworkDb();
  if (db) {
    try {
      await new Promise<void>((resolve) => {
        try {
          const tx = db.transaction(IDB_STORE, 'readwrite');
          tx.objectStore(IDB_STORE).put({
            key: safeKey,
            blob: thumbBlob,
            updatedAt: Date.now(),
          } satisfies CachedArtworkRecord);
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        } catch {
          resolve();
        }
      });
    } finally {
      db.close();
    }
  }

  // 4. Optional user-linked visible CloudPlay/ArtworkCache folder on drive
  if (visibleMirrorDirHandle) {
    try {
      const fileHandle = await visibleMirrorDirHandle.getFileHandle(`${safeKey}.jpg`, {
        create: true,
      });
      const writable = await fileHandle.createWritable();
      await writable.write(thumbBlob);
      await writable.close();
    } catch {
      // Ignore if permission was revoked
    }
  }

  notifyCacheChanged();
  return objectUrl;
}

/**
 * Retrieves cached artwork instantaneously from memory, OPFS CloudPlay/artwork,
 * native Tauri CloudPlay/ArtworkCache, or IndexedDB.
 */
export async function getCloudPlayArtworkUrl(key: string): Promise<string | null> {
  if (!key) return null;
  const safeKey = key.replace(/[^a-z0-9_-]/gi, '').slice(0, 64);
  if (!safeKey) return null;

  const mem = memUrlCache.get(safeKey);
  if (mem) return mem;

  // 1. Fast OPFS dedicated CloudPlay/artwork folder
  try {
    const opfsDir = await getOpfsArtworkDir(false);
    if (opfsDir) {
      const handle = await opfsDir.getFileHandle(`${safeKey}.jpg`);
      const file = await handle.getFile();
      if (file.size > 0) {
        return setMemUrl(safeKey, URL.createObjectURL(file));
      }
    }
  } catch {
    // Cache miss in OPFS
  }

  // 2. IndexedDB fallback
  const db = await openArtworkDb();
  if (db) {
    try {
      const rec = await new Promise<CachedArtworkRecord | null>((resolve) => {
        try {
          const tx = db.transaction(IDB_STORE, 'readonly');
          const req = tx.objectStore(IDB_STORE).get(safeKey);
          req.onsuccess = () => resolve((req.result as CachedArtworkRecord) || null);
          req.onerror = () => resolve(null);
        } catch {
          resolve(null);
        }
      });
      if (rec?.blob && rec.blob.size > 0) {
        return setMemUrl(safeKey, URL.createObjectURL(rec.blob));
      }
    } finally {
      db.close();
    }
  }

  // 3. Native Tauri desktop folder (<AppLocalData>/CloudPlay/ArtworkCache)
  if (isRunningInTauri()) {
    try {
      const dataUrl = await loadNativeCloudPlayArtwork(safeKey);
      if (dataUrl) {
        return setMemUrl(safeKey, dataUrl);
      }
    } catch {
      // Cache miss on disk
    }
  }

  return null;
}

/**
 * Allows web users to optionally link a visible OS folder (creating a dedicated
 * `CloudPlay/ArtworkCache` subfolder) and mirror all cached local artwork there.
 */
export async function linkVisibleCloudPlayFolder(): Promise<{
  folderName: string;
  exportedCount: number;
} | null> {
  const winPicker = window as Window & {
    showDirectoryPicker?: (opts?: { mode?: 'read' | 'readwrite' }) => Promise<FileSystemDirectoryHandle>;
  };
  if (typeof winPicker.showDirectoryPicker !== 'function') return null;

  const picked = await winPicker.showDirectoryPicker({ mode: 'readwrite' });
  const cpFolder =
    picked.name.toLowerCase() === 'cloudplay'
      ? picked
      : await picked.getDirectoryHandle('CloudPlay', { create: true });
  const cacheSubfolder = await cpFolder.getDirectoryHandle('ArtworkCache', { create: true });
  visibleMirrorDirHandle = cacheSubfolder;

  // Export all already-cached artwork blobs into the newly linked CloudPlay/ArtworkCache folder
  let exportedCount = 0;
  const db = await openArtworkDb();
  if (db) {
    try {
      const all = await new Promise<CachedArtworkRecord[]>((resolve) => {
        try {
          const tx = db.transaction(IDB_STORE, 'readonly');
          const req = tx.objectStore(IDB_STORE).getAll();
          req.onsuccess = () => resolve((req.result as CachedArtworkRecord[]) || []);
          req.onerror = () => resolve([]);
        } catch {
          resolve([]);
        }
      });
      for (const rec of all) {
        if (!rec.key || !rec.blob) continue;
        try {
          const fh = await cacheSubfolder.getFileHandle(`${rec.key}.jpg`, { create: true });
          const w = await fh.createWritable();
          await w.write(rec.blob);
          await w.close();
          exportedCount += 1;
        } catch {
          // Continue exporting remaining items
        }
      }
    } finally {
      db.close();
    }
  }

  notifyCacheChanged();
  return { folderName: `${picked.name}/CloudPlay/ArtworkCache`, exportedCount };
}

export async function getCloudPlayCacheStats(): Promise<CloudPlayCacheStats> {
  let cachedCount = 0;
  let storageBackend: CloudPlayCacheStats['storageBackend'] = 'indexeddb';
  let folderPathLabel = 'CloudPlay/artwork (App Cache)';

  const db = await openArtworkDb();
  if (db) {
    try {
      cachedCount = await new Promise<number>((resolve) => {
        try {
          const tx = db.transaction(IDB_STORE, 'readonly');
          const req = tx.objectStore(IDB_STORE).count();
          req.onsuccess = () => resolve(typeof req.result === 'number' ? req.result : 0);
          req.onerror = () => resolve(0);
        } catch {
          resolve(0);
        }
      });
    } finally {
      db.close();
    }
  }

  if (isRunningInTauri()) {
    const nativeDir = await getNativeCloudPlayArtworkDir();
    if (nativeDir) {
      storageBackend = 'tauri-folder';
      folderPathLabel = nativeDir;
    }
  } else {
    const opfsDir = await getOpfsArtworkDir(false);
    if (opfsDir) {
      storageBackend = 'opfs-cloudplay';
      folderPathLabel = 'CloudPlay/artwork (Private App Folder)';
    }
  }

  return {
    cachedCount: Math.max(cachedCount, memUrlCache.size),
    storageBackend,
    folderPathLabel,
    visibleMirrorName: visibleMirrorDirHandle ? 'CloudPlay/ArtworkCache' : null,
  };
}

export async function clearCloudPlayArtworkCache(): Promise<void> {
  for (const url of memUrlCache.values()) {
    if (url.startsWith('blob:')) URL.revokeObjectURL(url);
  }
  memUrlCache.clear();

  try {
    const opfsDir = await getOpfsArtworkDir(false);
    if (opfsDir) {
      const iterableDir = opfsDir as FileSystemDirectoryHandle & {
        keys?: () => AsyncIterable<string>;
      };
      if (typeof iterableDir.keys === 'function') {
        for await (const name of iterableDir.keys()) {
          await opfsDir.removeEntry(name).catch(() => {});
        }
      }
    }
  } catch {
    // Ignore OPFS cleanup error
  }

  const db = await openArtworkDb();
  if (db) {
    try {
      await new Promise<void>((resolve) => {
        try {
          const tx = db.transaction(IDB_STORE, 'readwrite');
          tx.objectStore(IDB_STORE).clear();
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        } catch {
          resolve();
        }
      });
    } finally {
      db.close();
    }
  }

  notifyCacheChanged();
}
