import { Track } from '../sources/types';

/* -------------------------------------------------------------------------- */
/* Saved Playlists Store (with non-deletable built-in Favorites)              */
/* -------------------------------------------------------------------------- */

export interface SavedPlaylist {
  id: string;
  name: string;
  builtIn?: boolean;
  tracks: Track[];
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
        this.playlists = JSON.parse(raw) as SavedPlaylist[];
      }
    } catch {
      this.playlists = [];
    }

    if (!this.playlists.some((p) => p.id === FAVORITES_ID)) {
      this.playlists.unshift({
        id: FAVORITES_ID,
        name: 'Favorites',
        builtIn: true,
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
    return this.playlists.map((p) => ({ ...p, tracks: [...p.tracks] }));
  }

  get(id: string): SavedPlaylist | undefined {
    return this.playlists.find((p) => p.id === id);
  }

  create(name: string, initialTracks: Track[] = []): SavedPlaylist {
    const trimmed = name.trim() || 'Untitled Playlist';
    const pl: SavedPlaylist = {
      id: `pl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: trimmed,
      tracks: [...initialTracks],
      updatedAt: new Date().toISOString(),
    };
    this.playlists.push(pl);
    this.save();
    return pl;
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
