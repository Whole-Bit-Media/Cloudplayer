import { PlaylistVibeNote } from '../social/playlistAi';
import { NativeLikeSyncStatus, Track } from '../sources/types';

/* -------------------------------------------------------------------------- */
/* Saved Playlists Store (with non-deletable built-in Favorites)              */
/* -------------------------------------------------------------------------- */

export type PlaylistVisibility = 'public' | 'private';

export interface SavedPlaylist {
  id: string;
  name: string;
  builtIn?: boolean;
  visibility?: PlaylistVisibility;
  tracks: Track[];
  vibeNote?: PlaylistVibeNote;
  updatedAt: string;
}

const PLAYLISTS_KEY = 'cloudplay_v04_playlists';
const HISTORY_KEY = 'cloudplay_v04_history';
const DEVICE_ID_KEY = 'cloudplay_v04_device_id';
const SETTINGS_KEY = 'cloudplay_v04_settings';

export const FAVORITES_ID = 'favorites';

export function getOrCreateDeviceId(): string {
  try {
    let id = localStorage.getItem(DEVICE_ID_KEY);
    if (!id) {
      id = `win-${Math.random().toString(36).slice(2, 10)}`;
      localStorage.setItem(DEVICE_ID_KEY, id);
    }
    return id;
  } catch {
    return 'desktop-local';
  }
}

export class PlaylistStore {
  private playlists: SavedPlaylist[] = [];

  constructor() {
    this.load();
  }

  private load(): void {
    try {
      const raw = localStorage.getItem(PLAYLISTS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          this.playlists = parsed
            .filter((item): item is SavedPlaylist => Boolean(item && typeof item === 'object' && typeof (item as SavedPlaylist).id === 'string'))
            .map((p) => ({
              ...p,
              name: typeof p.name === 'string' && p.name.trim() ? p.name : 'Playlist',
              visibility: p.visibility === 'public' ? 'public' : 'private',
              tracks: Array.isArray(p.tracks) ? p.tracks : [],
              vibeNote:
                p.vibeNote && typeof p.vibeNote === 'object'
                  ? {
                      ...p.vibeNote,
                      genreTags: Array.isArray(p.vibeNote.genreTags) ? p.vibeNote.genreTags : [],
                    }
                  : undefined,
              updatedAt: typeof p.updatedAt === 'string' ? p.updatedAt : new Date().toISOString(),
            }));
        }
      }
    } catch {
      this.playlists = [];
    }

    if (!this.playlists.some((p) => p.id === FAVORITES_ID)) {
      this.playlists.unshift({
        id: FAVORITES_ID,
        name: 'Favorites',
        builtIn: true,
        visibility: 'private',
        tracks: [],
        updatedAt: new Date().toISOString(),
      });
      this.save();
    }
  }

  private save(): void {
    try {
      localStorage.setItem(PLAYLISTS_KEY, JSON.stringify(this.playlists));
    } catch {
      // Ignore storage quota errors
    }
  }

  list(): SavedPlaylist[] {
    return this.playlists.map((p) => ({
      ...p,
      visibility: p.visibility === 'public' ? 'public' : 'private',
      tracks: [...p.tracks],
      vibeNote: p.vibeNote ? { ...p.vibeNote, genreTags: [...p.vibeNote.genreTags] } : undefined,
    }));
  }

  get(id: string): SavedPlaylist | undefined {
    return this.playlists.find((p) => p.id === id);
  }

  create(
    name: string,
    initialTracks: Track[] = [],
    visibility: PlaylistVisibility = 'private'
  ): SavedPlaylist {
    const customCount = this.playlists.filter((p) => !p.builtIn).length;
    const trimmed = name.trim() || `Playlist ${customCount + 1}`;
    const pl: SavedPlaylist = {
      id: `pl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: trimmed,
      visibility,
      tracks: [...initialTracks],
      updatedAt: new Date().toISOString(),
    };
    this.playlists.push(pl);
    this.save();
    return pl;
  }

  rename(id: string, name: string): boolean {
    if (id === FAVORITES_ID) return false;
    const pl = this.playlists.find((p) => p.id === id);
    const trimmed = name.trim();
    if (!pl || !trimmed) return false;
    pl.name = trimmed;
    pl.updatedAt = new Date().toISOString();
    this.save();
    return true;
  }

  setVisibility(id: string, visibility: PlaylistVisibility): SavedPlaylist[] {
    const pl = this.playlists.find((p) => p.id === id);
    if (!pl) return this.list();
    pl.visibility = visibility;
    pl.updatedAt = new Date().toISOString();
    this.save();
    return this.list();
  }

  setVibeNote(id: string, vibeNote: PlaylistVibeNote | undefined): SavedPlaylist[] {
    const pl = this.playlists.find((p) => p.id === id);
    if (!pl) return this.list();
    pl.vibeNote = vibeNote;
    this.save();
    return this.list();
  }

  delete(id: string): boolean {
    if (id === FAVORITES_ID) return false;
    const before = this.playlists.length;
    this.playlists = this.playlists.filter((p) => p.id !== id);
    if (this.playlists.length !== before) {
      this.save();
      return true;
    }
    return false;
  }

  addTrack(playlistId: string, track: Track): boolean {
    const pl = this.playlists.find((p) => p.id === playlistId);
    if (!pl) return false;
    if (pl.tracks.some((t) => t.id === track.id)) return false;
    pl.tracks.push({ ...track });
    pl.updatedAt = new Date().toISOString();
    this.save();
    return true;
  }

  removeTrack(playlistId: string, trackId: string): boolean {
    const pl = this.playlists.find((p) => p.id === playlistId);
    if (!pl) return false;
    const before = pl.tracks.length;
    pl.tracks = pl.tracks.filter((t) => t.id !== trackId);
    if (pl.tracks.length !== before) {
      pl.updatedAt = new Date().toISOString();
      this.save();
      return true;
    }
    return false;
  }

  containsTrack(playlistId: string, trackId: string): boolean {
    const pl = this.get(playlistId);
    return Boolean(pl?.tracks.some((t) => t.id === trackId));
  }

  toggleTrack(playlistId: string, track: Track): boolean {
    if (this.containsTrack(playlistId, track.id)) {
      this.removeTrack(playlistId, track.id);
      return false;
    }
    this.addTrack(playlistId, track);
    return true;
  }

  isFavorite(trackId: string): boolean {
    const fav = this.get(FAVORITES_ID);
    return Boolean(fav?.tracks.some((t) => t.id === trackId));
  }

  toggleFavorite(track: Track): boolean {
    if (this.isFavorite(track.id)) {
      this.removeTrack(FAVORITES_ID, track.id);
      return false;
    }
    this.addTrack(FAVORITES_ID, track);
    return true;
  }
}

/* -------------------------------------------------------------------------- */
/* Per-Device JSONL Listening History Store (Drive-Sync Compatible)           */
/* -------------------------------------------------------------------------- */

export interface HistoryEntry {
  playedAt: string;
  deviceId: string;
  trackId: string;
  sourceId: string;
  title: string;
  artist: string;
  album: string;
  durationSec?: number;
}

export interface HistoryStore {
  record(track: Track): HistoryEntry;
  list(): HistoryEntry[];
  exportJsonl(): string;
  exportJson(): string;
  getDeviceFilename(): string;
  clear(): void;
}

export class LocalJsonlHistoryStore implements HistoryStore {
  private entries: HistoryEntry[] = [];
  readonly deviceId: string;

  constructor() {
    this.deviceId = getOrCreateDeviceId();
    this.load();
  }

  private load(): void {
    try {
      const raw = localStorage.getItem(HISTORY_KEY);
      if (raw) this.entries = JSON.parse(raw) as HistoryEntry[];
    } catch {
      this.entries = [];
    }
  }

  private save(): void {
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(this.entries.slice(-5000)));
    } catch {
      // Ignore quota errors
    }
  }

  record(track: Track): HistoryEntry {
    const entry: HistoryEntry = {
      playedAt: new Date().toISOString(),
      deviceId: this.deviceId,
      trackId: track.id,
      sourceId: track.sourceId,
      title: track.title,
      artist: track.artist,
      album: track.album,
      durationSec: track.durationSec,
    };
    this.entries.push(entry);
    if (this.entries.length > 5000) this.entries.shift();
    this.save();
    return entry;
  }

  list(): HistoryEntry[] {
    return [...this.entries].reverse();
  }

  getDeviceFilename(): string {
    return `CloudPlay/history/history-${this.deviceId}.jsonl`;
  }

  exportJsonl(): string {
    return this.entries.map((e) => JSON.stringify(e)).join('\n') + (this.entries.length ? '\n' : '');
  }

  exportJson(): string {
    return JSON.stringify(this.entries, null, 2);
  }

  clear(): void {
    this.entries = [];
    this.save();
  }
}

/* -------------------------------------------------------------------------- */
/* Persisted User Preferences                                                 */
/* -------------------------------------------------------------------------- */

export interface PersistedSettings {
  volume: number;
  crossfadeEnabled: boolean;
  crossfadeSeconds: number;
  eqGains: number[];
  visualizerId: string;
  visualizerQuality: 'low' | 'med' | 'high';
  playMode: 'playlist' | 'random' | 'sources';
  repeatMode?: 'off' | 'all' | 'one';
  loopCount?: number;
}

export function loadSettings(): Partial<PersistedSettings> {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    return raw ? (JSON.parse(raw) as Partial<PersistedSettings>) : {};
  } catch {
    return {};
  }
}

export function saveSettings(partial: Partial<PersistedSettings>): void {
  try {
    const merged = { ...loadSettings(), ...partial };
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(merged));
  } catch {
    // Ignore storage errors
  }
}

/* -------------------------------------------------------------------------- */
/* Native Source Like Sync Ledger (tracks sync state back to native sources)  */
/* -------------------------------------------------------------------------- */

export interface NativeLikeSyncRecord {
  trackId: string;
  sourceId: string;
  sourceName: string;
  status: NativeLikeSyncStatus;
  message: string;
  nativeUrl?: string;
  updatedAt: string;
}

const NATIVE_LIKES_KEY = 'cloudplay_v07_native_likes';

export class NativeLikeSyncStore {
  private map: Record<string, NativeLikeSyncRecord> = {};

  constructor() {
    this.load();
  }

  private load(): void {
    try {
      const raw = localStorage.getItem(NATIVE_LIKES_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          this.map = parsed as Record<string, NativeLikeSyncRecord>;
        }
      }
    } catch {
      this.map = {};
    }
  }

  private save(): void {
    try {
      localStorage.setItem(NATIVE_LIKES_KEY, JSON.stringify(this.map));
    } catch {
      // Ignore storage quota errors
    }
  }

  getAll(): Record<string, NativeLikeSyncRecord> {
    return { ...this.map };
  }

  get(trackId: string): NativeLikeSyncRecord | undefined {
    return this.map[trackId];
  }

  set(record: NativeLikeSyncRecord): Record<string, NativeLikeSyncRecord> {
    this.map[record.trackId] = record;
    this.save();
    return this.getAll();
  }

  remove(trackId: string): Record<string, NativeLikeSyncRecord> {
    if (trackId in this.map) {
      delete this.map[trackId];
      this.save();
    }
    return this.getAll();
  }
}

/* -------------------------------------------------------------------------- */
/* Personal Notes Store (Tracks, Albums & Artists — Persisted Locally)        */
/* -------------------------------------------------------------------------- */

export type LibraryNoteTargetType = 'track' | 'album' | 'artist';

export interface LibraryNoteEntry {
  key: string;
  targetType: LibraryNoteTargetType;
  targetId: string;
  title: string;
  subtitle: string;
  artistName?: string;
  albumName?: string;
  sourceName?: string;
  body: string;
  updatedAt: string;
}

const NOTES_KEY = 'cloudplay_v07_library_notes';

function normKeyPart(v: string): string {
  return v.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function makeTrackNoteKey(trackId: string): string {
  return `track:${trackId}`;
}

export function makeArtistNoteKey(artistName: string): string {
  return `artist:${normKeyPart(artistName || 'Unknown Artist')}`;
}

export function makeAlbumNoteKey(artistName: string, albumName: string): string {
  return `album:${normKeyPart(artistName || 'Unknown Artist')}::${normKeyPart(albumName || 'Singles & Loose Tracks')}`;
}

export class NotesStore {
  private map: Record<string, LibraryNoteEntry> = {};

  constructor() {
    this.load();
  }

  private load(): void {
    try {
      const raw = localStorage.getItem(NOTES_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          this.map = parsed as Record<string, LibraryNoteEntry>;
        }
      }
    } catch {
      this.map = {};
    }
  }

  private save(): void {
    try {
      localStorage.setItem(NOTES_KEY, JSON.stringify(this.map));
    } catch {
      // Ignore storage quota errors
    }
  }

  getAll(): Record<string, LibraryNoteEntry> {
    return { ...this.map };
  }

  list(): LibraryNoteEntry[] {
    return Object.values(this.map).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  get(key: string): LibraryNoteEntry | undefined {
    return this.map[key];
  }

  upsert(entry: Omit<LibraryNoteEntry, 'updatedAt'>): Record<string, LibraryNoteEntry> {
    const body = entry.body.trim();
    if (!body) {
      return this.remove(entry.key);
    }
    this.map[entry.key] = {
      ...entry,
      body,
      updatedAt: new Date().toISOString(),
    };
    this.save();
    return this.getAll();
  }

  remove(key: string): Record<string, LibraryNoteEntry> {
    if (key in this.map) {
      delete this.map[key];
      this.save();
    }
    return this.getAll();
  }
}
