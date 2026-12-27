import { PlaylistVibeNote } from '../social/playlistAi';
import { deduplicateTracks, getTrackDedupeKey } from '../sources/match';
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
          let cleanedAny = false;
          this.playlists = parsed
            .filter((item): item is SavedPlaylist => Boolean(item && typeof item === 'object' && typeof (item as SavedPlaylist).id === 'string'))
            .filter(
              (p) => !(p.id === FAVORITES_ID && p.builtIn && p.tracks.length === 0)
            )
            .map((p) => {
              const rawTracks = Array.isArray(p.tracks) ? p.tracks : [];
              const dedupedTracks = deduplicateTracks(rawTracks);
              if (dedupedTracks.length !== rawTracks.length) {
                cleanedAny = true;
              }
              return {
                ...p,
                builtIn: false,
                name: typeof p.name === 'string' && p.name.trim() ? p.name : 'Playlist',
                visibility: p.visibility === 'public' ? 'public' : 'private',
                tracks: dedupedTracks,
                vibeNote:
                  p.vibeNote && typeof p.vibeNote === 'object'
                    ? {
                        ...p.vibeNote,
                        genreTags: Array.isArray(p.vibeNote.genreTags) ? p.vibeNote.genreTags : [],
                      }
                    : undefined,
                updatedAt: typeof p.updatedAt === 'string' ? p.updatedAt : new Date().toISOString(),
              };
            });
          if (cleanedAny) {
            this.save();
          }
        }
      }
    } catch {
      this.playlists = [];
    }
  }

  private save(): void {
    try {
      localStorage.setItem(PLAYLISTS_KEY, JSON.stringify(this.playlists));
    } catch {
      // Fallback if oversized inline data-URI artwork exceeds localStorage quota:
      // strip large data: URLs only for persistence so the playlist tracks ALWAYS save.
      try {
        const compact = this.playlists.map((pl) => ({
          ...pl,
          tracks: pl.tracks.map((t) =>
            t.artworkUrl && t.artworkUrl.startsWith('data:') && t.artworkUrl.length > 24_000
              ? { ...t, artworkUrl: undefined }
              : t
          ),
        }));
        localStorage.setItem(PLAYLISTS_KEY, JSON.stringify(compact));
      } catch {
        // Ignore storage quota errors
      }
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
    const uniqueInitial: Track[] = [];
    for (const track of initialTracks) {
      if (!track || !track.id) continue;
      if (uniqueInitial.some((existing) => this.isSamePlaylistTrack(existing, track))) continue;
      uniqueInitial.push({ ...track });
    }
    const pl: SavedPlaylist = {
      id: `pl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: trimmed,
      visibility,
      tracks: uniqueInitial,
      updatedAt: new Date().toISOString(),
    };
    this.playlists.push(pl);
    this.save();
    return pl;
  }

  rename(id: string, name: string): boolean {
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
    const before = this.playlists.length;
    this.playlists = this.playlists.filter((p) => p.id !== id);
    if (this.playlists.length !== before) {
      this.save();
      return true;
    }
    return false;
  }

  private isSamePlaylistTrack(existing: Track, incoming: Track): boolean {
    if (existing.id === incoming.id) return true;
    if (existing.youtubeVideoId && incoming.youtubeVideoId) {
      return existing.youtubeVideoId === incoming.youtubeVideoId;
    }
    // Only consider tracks with different IDs duplicates when they have real, matching artist + title
    const aArtist = (existing.artist || '').trim().toLowerCase();
    const bArtist = (incoming.artist || '').trim().toLowerCase();
    const hasRealArtists =
      aArtist.length > 0 &&
      bArtist.length > 0 &&
      aArtist !== 'unknown artist' &&
      bArtist !== 'unknown artist' &&
      aArtist !== 'various artists' &&
      bArtist !== 'various artists';
    if (hasRealArtists && getTrackDedupeKey(existing) === getTrackDedupeKey(incoming)) {
      return true;
    }
    return false;
  }

  addTrack(playlistId: string, track: Track): boolean {
    const pl = this.playlists.find((p) => p.id === playlistId);
    if (!pl || !track || !track.id) return false;
    const alreadyExists = pl.tracks.some((t) => this.isSamePlaylistTrack(t, track));
    if (alreadyExists) {
      return false;
    }
    pl.tracks.push({ ...track });
    pl.updatedAt = new Date().toISOString();
    this.save();
    return true;
  }

  addTracks(playlistId: string, tracks: Track[]): number {
    const pl = this.playlists.find((p) => p.id === playlistId);
    if (!pl || tracks.length === 0) return 0;
    let addedCount = 0;
    for (const track of tracks) {
      if (!track || !track.id) continue;
      if (pl.tracks.some((t) => this.isSamePlaylistTrack(t, track))) continue;
      pl.tracks.push({ ...track });
      addedCount += 1;
    }
    if (addedCount > 0) {
      pl.updatedAt = new Date().toISOString();
      this.save();
    }
    return addedCount;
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

  containsTrack(playlistId: string, trackOrId: string | Track): boolean {
    const pl = this.get(playlistId);
    if (!pl) return false;
    if (typeof trackOrId === 'string') {
      return pl.tracks.some((t) => t.id === trackOrId);
    }
    return pl.tracks.some((t) => this.isSamePlaylistTrack(t, trackOrId));
  }

  toggleTrack(playlistId: string, track: Track): boolean {
    const pl = this.playlists.find((p) => p.id === playlistId);
    if (!pl || !track || !track.id) return false;
    const existing = pl.tracks.find((t) => this.isSamePlaylistTrack(t, track));
    if (existing) {
      this.removeTrack(playlistId, existing.id);
      return false;
    }
    return this.addTrack(playlistId, track);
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
  videoRepeatMode?: 'off' | 'all' | 'one';
  videoLoopCount?: number;
  videoEndAction?: 'stop' | 'next' | 'random';
  uiSizeMode?: 'compact' | 'standard' | 'large';
  eqCalibrationVersion?: number;
  queueFadeVersion?: number;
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
/* Persisted Queue State (survives reloads & crashes)                         */
/* -------------------------------------------------------------------------- */

const QUEUE_STATE_KEY = 'cloudplay_v08_queue_state';

export interface PersistedQueueState {
  version: 1;
  savedAt: number;
  mode: 'playlist' | 'random' | 'sources';
  repeatMode: 'off' | 'all' | 'one';
  loopCount: number;
  loopsCompleted: number;
  passTracksRemaining: number;
  current: Track | null;
  upNext: Track[];
  past: Track[];
  manualQueue: Track[];
  selectionLoopTracks: Track[] | null;
  currentTimeSec: number;
  durationSec: number;
  activeQueuePlaylistId: string | null;
  enabledSourceIds: string[];
}

function sanitizeTrackForQueueStorage(track: Track): Track {
  const artworkUrl =
    track.artworkUrl &&
    !track.artworkUrl.startsWith('blob:') &&
    (!track.artworkUrl.startsWith('data:') || track.artworkUrl.length <= 16_384)
      ? track.artworkUrl
      : undefined;
  const streamHint =
    track.streamHint && !track.streamHint.startsWith('blob:') ? track.streamHint : undefined;

  return {
    id: track.id,
    sourceId: track.sourceId,
    sourceName: track.sourceName,
    title: track.title,
    artist: track.artist,
    album: track.album,
    durationSec: track.durationSec,
    artworkUrl,
    genre: track.genre,
    genreSource: track.genreSource,
    format: track.format,
    bitrateKbps: track.bitrateKbps,
    mediaKind: track.mediaKind,
    isLiveStream: track.isLiveStream,
    addedAt: track.addedAt,
    fileModifiedAt: track.fileModifiedAt,
    releaseYear: track.releaseYear,
    createdAt: track.createdAt,
    streamHint,
    youtubeVideoId: track.youtubeVideoId,
    youtubePlaylistId: track.youtubePlaylistId,
    matchKey: track.matchKey,
    previewUrl: track.previewUrl && !track.previewUrl.startsWith('blob:') ? track.previewUrl : undefined,
    sourceOrigin: track.sourceOrigin,
    sourceUrl: track.sourceUrl,
    isVariousArtists: track.isVariousArtists,
    isUntitledOrNumbered: track.isUntitledOrNumbered,
  };
}

function isValidStoredTrack(value: unknown): value is Track {
  if (!value || typeof value !== 'object') return false;
  const t = value as Partial<Track>;
  return (
    typeof t.id === 'string' &&
    t.id.length > 0 &&
    typeof t.sourceId === 'string' &&
    typeof t.title === 'string'
  );
}

function sanitizeTrackList(tracks: Track[], maxLen: number): Track[] {
  return tracks.slice(0, maxLen).map(sanitizeTrackForQueueStorage);
}

export function saveQueueState(state: PersistedQueueState): void {
  const buildPayload = (caps: { upNext: number; manual: number; past: number; sel: number }) => ({
    version: 1 as const,
    savedAt: state.savedAt || Date.now(),
    mode: state.mode,
    repeatMode: state.repeatMode,
    loopCount: state.loopCount,
    loopsCompleted: state.loopsCompleted,
    passTracksRemaining: state.passTracksRemaining,
    current: state.current ? sanitizeTrackForQueueStorage(state.current) : null,
    upNext: sanitizeTrackList(state.upNext, caps.upNext),
    past: state.past.slice(-caps.past).map(sanitizeTrackForQueueStorage),
    manualQueue: sanitizeTrackList(state.manualQueue, caps.manual),
    selectionLoopTracks: state.selectionLoopTracks
      ? sanitizeTrackList(state.selectionLoopTracks, caps.sel)
      : null,
    currentTimeSec:
      Number.isFinite(state.currentTimeSec) && state.currentTimeSec > 0 ? state.currentTimeSec : 0,
    durationSec:
      Number.isFinite(state.durationSec) && state.durationSec > 0 ? state.durationSec : 0,
    activeQueuePlaylistId: state.activeQueuePlaylistId ?? null,
    enabledSourceIds: Array.isArray(state.enabledSourceIds) ? state.enabledSourceIds : [],
  });

  try {
    const primary = buildPayload({ upNext: 300, manual: 500, past: 40, sel: 300 });
    localStorage.setItem(QUEUE_STATE_KEY, JSON.stringify(primary));
  } catch {
    // Retry with smaller caps if browser localStorage quota is tight
    try {
      const compact = buildPayload({ upNext: 80, manual: 120, past: 15, sel: 80 });
      localStorage.setItem(QUEUE_STATE_KEY, JSON.stringify(compact));
    } catch {
      // Ignore storage quota errors
    }
  }
}

export function loadQueueState(): PersistedQueueState | null {
  try {
    const raw = localStorage.getItem(QUEUE_STATE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedQueueState>;
    if (!parsed || typeof parsed !== 'object') return null;

    const mode =
      parsed.mode === 'playlist' || parsed.mode === 'random' || parsed.mode === 'sources'
        ? parsed.mode
        : 'playlist';
    const repeatMode =
      parsed.repeatMode === 'off' || parsed.repeatMode === 'all' || parsed.repeatMode === 'one'
        ? parsed.repeatMode
        : 'all';

    const current = isValidStoredTrack(parsed.current) ? parsed.current : null;
    const upNext = Array.isArray(parsed.upNext) ? parsed.upNext.filter(isValidStoredTrack) : [];
    const past = Array.isArray(parsed.past) ? parsed.past.filter(isValidStoredTrack) : [];
    const manualQueue = Array.isArray(parsed.manualQueue)
      ? parsed.manualQueue.filter(isValidStoredTrack)
      : [];
    const selectionLoopTracks = Array.isArray(parsed.selectionLoopTracks)
      ? parsed.selectionLoopTracks.filter(isValidStoredTrack)
      : null;

    return {
      version: 1,
      savedAt: typeof parsed.savedAt === 'number' ? parsed.savedAt : Date.now(),
      mode,
      repeatMode,
      loopCount:
        typeof parsed.loopCount === 'number' && Number.isFinite(parsed.loopCount)
          ? Math.max(0, Math.min(999, Math.floor(parsed.loopCount)))
          : 0,
      loopsCompleted:
        typeof parsed.loopsCompleted === 'number' && Number.isFinite(parsed.loopsCompleted)
          ? Math.max(0, Math.floor(parsed.loopsCompleted))
          : 0,
      passTracksRemaining:
        typeof parsed.passTracksRemaining === 'number' && Number.isFinite(parsed.passTracksRemaining)
          ? Math.max(0, Math.floor(parsed.passTracksRemaining))
          : upNext.length,
      current,
      upNext,
      past,
      manualQueue,
      selectionLoopTracks:
        selectionLoopTracks && selectionLoopTracks.length > 0 ? selectionLoopTracks : null,
      currentTimeSec:
        typeof parsed.currentTimeSec === 'number' &&
        Number.isFinite(parsed.currentTimeSec) &&
        parsed.currentTimeSec > 0
          ? parsed.currentTimeSec
          : 0,
      durationSec:
        typeof parsed.durationSec === 'number' &&
        Number.isFinite(parsed.durationSec) &&
        parsed.durationSec > 0
          ? parsed.durationSec
          : 0,
      activeQueuePlaylistId:
        typeof parsed.activeQueuePlaylistId === 'string' ? parsed.activeQueuePlaylistId : null,
      enabledSourceIds: Array.isArray(parsed.enabledSourceIds)
        ? parsed.enabledSourceIds.filter((s): s is string => typeof s === 'string')
        : [],
    };
  } catch {
    return null;
  }
}

export function clearQueueState(): void {
  try {
    localStorage.removeItem(QUEUE_STATE_KEY);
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
