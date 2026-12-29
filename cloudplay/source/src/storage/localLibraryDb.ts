import { Track } from '../sources/types';

export interface ReadOnlyFileHandle {
  readonly kind: 'file';
  readonly name: string;
  getFile(): Promise<File>;
  queryPermission?: (desc?: { mode?: 'read' | 'readwrite' }) => Promise<'granted' | 'denied' | 'prompt'>;
  requestPermission?: (desc?: { mode?: 'read' | 'readwrite' }) => Promise<'granted' | 'denied' | 'prompt'>;
}

export interface ReadOnlyDirectoryHandle {
  readonly kind: 'directory';
  readonly name: string;
  values(): AsyncIterable<ReadOnlyFileHandle | ReadOnlyDirectoryHandle>;
  getDirectoryHandle?: (
    name: string,
    options?: { create?: boolean }
  ) => Promise<ReadOnlyDirectoryHandle>;
  getFileHandle?: (
    name: string,
    options?: { create?: boolean }
  ) => Promise<ReadOnlyFileHandle>;
  isSameEntry?: (other: ReadOnlyDirectoryHandle | ReadOnlyFileHandle) => Promise<boolean>;
  queryPermission?: (desc?: { mode?: 'read' | 'readwrite' }) => Promise<'granted' | 'denied' | 'prompt'>;
  requestPermission?: (desc?: { mode?: 'read' | 'readwrite' }) => Promise<'granted' | 'denied' | 'prompt'>;
}

export interface PersistedLocalTrackRecord {
  id: string;
  track: Track;
  handle?: ReadOnlyFileHandle;
  file?: File;
  folderKey?: string;
}

export interface PersistedLocalFolderRecord {
  key: string;
  name: string;
  handle: ReadOnlyDirectoryHandle;
}

const DB_NAME = 'cloudplay-local-library-v1';
const DB_VERSION = 1;
const STORE_TRACKS = 'tracks';
const STORE_FOLDERS = 'folders';

// Cap raw File blob persistence to 250 MB (handles take ~0 bytes and have no practical cap)
const MAX_STORED_RAW_FILE_BYTES = 250 * 1024 * 1024;

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_TRACKS)) {
          db.createObjectStore(STORE_TRACKS, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_FOLDERS)) {
          db.createObjectStore(STORE_FOLDERS, { keyPath: 'key' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function loadPersistedLocalLibrary(): Promise<{
  tracks: PersistedLocalTrackRecord[];
  folders: PersistedLocalFolderRecord[];
}> {
  const db = await openDb();
  if (!db) return { tracks: [], folders: [] };

  try {
    const readStore = <T,>(storeName: string): Promise<T[]> =>
      new Promise((resolve) => {
        try {
          const tx = db.transaction(storeName, 'readonly');
          const req = tx.objectStore(storeName).getAll();
          req.onsuccess = () => resolve((req.result as T[]) || []);
          req.onerror = () => resolve([]);
        } catch {
          resolve([]);
        }
      });

    const [tracks, folders] = await Promise.all([
      readStore<PersistedLocalTrackRecord>(STORE_TRACKS),
      readStore<PersistedLocalFolderRecord>(STORE_FOLDERS),
    ]);
    return { tracks, folders };
  } finally {
    db.close();
  }
}

export async function savePersistedFolder(record: PersistedLocalFolderRecord): Promise<void> {
  const db = await openDb();
  if (!db) return;
  try {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_FOLDERS, 'readwrite');
        tx.objectStore(STORE_FOLDERS).put(record);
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

export async function savePersistedTracks(records: PersistedLocalTrackRecord[]): Promise<void> {
  if (records.length === 0) return;
  const db = await openDb();
  if (!db) return;

  try {
    // Write in chunks of 400 so huge iTunes imports never stall IndexedDB
    let rawBytesQueued = 0;
    const CHUNK = 400;
    for (let i = 0; i < records.length; i += CHUNK) {
      const slice = records.slice(i, i + CHUNK);
      await new Promise<void>((resolve) => {
        try {
          const tx = db.transaction(STORE_TRACKS, 'readwrite');
          const store = tx.objectStore(STORE_TRACKS);
          for (const rec of slice) {
            if (rec.file && !rec.handle) {
              if (rawBytesQueued + rec.file.size > MAX_STORED_RAW_FILE_BYTES) {
                continue;
              }
              rawBytesQueued += rec.file.size;
            }
            store.put(rec);
          }
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        } catch {
          resolve();
        }
      });
    }
  } finally {
    db.close();
  }
}

export async function clearPersistedLocalLibrary(): Promise<void> {
  const db = await openDb();
  if (!db) return;
  try {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction([STORE_TRACKS, STORE_FOLDERS], 'readwrite');
        tx.objectStore(STORE_TRACKS).clear();
        tx.objectStore(STORE_FOLDERS).clear();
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
