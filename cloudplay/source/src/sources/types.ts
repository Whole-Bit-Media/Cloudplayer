export type SourceAuthState = 'connected' | 'disconnected' | 'needs-desktop-proxy' | 'connecting';

export type SourceCategory = 'local' | 'live-cloud' | 'self-hosted' | 'cloud-drive' | 'streaming-bridge';

export interface Track {
  id: string;
  sourceId: string;
  sourceName: string;
  title: string;
  artist: string;
  album: string;
  genre?: string;
  /** Origin of genre classification so verified tags/folders are trusted over legacy guesses */
  genreSource?: 'tag' | 'folder' | 'provider';
  mediaKind?: 'music' | 'video' | 'image';
  durationSec?: number;
  artworkUrl?: string;
  format?: string;
  bitrateKbps?: number;
  isLiveStream?: boolean;
  addedAt?: number;
  fileModifiedAt?: number;
  /** Four-digit release/creation year parsed from embedded tags, provider metadata, or album folder */
  releaseYear?: number;
  /** Song/album creation timestamp in epoch ms (from embedded release/recording date, year, or file date) */
  createdAt?: number;
  isUntitledOrNumbered?: boolean;
  isVariousArtists?: boolean;
  /** Present when track plays through CloudPlay's YouTube video deck */
  youtubeVideoId?: string;
  /** Present when track represents a selected YouTube playlist link */
  youtubePlaylistId?: string;
  /** Optional direct URL or source-specific handle */
  streamHint?: string;
  /** Optional canonical artist::title match key for cross-source & social song matching */
  matchKey?: string;
  /** Optional direct preview stream URL */
  previewUrl?: string;
  /** Human-readable origin label such as YouTube Playlist name, SoundCloud stream, or folder path */
  sourceOrigin?: string;
  /** Native web URL for opening the track directly in YouTube, SoundCloud, Audius, Archive.org, etc. */
  sourceUrl?: string;
  /** Absolute OS filesystem path when available (e.g. desktop runtime or user-linked native path) */
  localFilePath?: string;
  /** Relative folder/file path on disk (e.g. from folder import or webkitRelativePath) */
  localRelativePath?: string;
  /** Original local filename with extension (e.g. "01 - Track.flac", "clip.mp4", "cover.png") */
  localFileName?: string;
  /** Byte size of the local file when known */
  localFileSize?: number;
  /** MIME type of the local file when known */
  localMimeType?: string;
  /** Key pointing to a cached thumbnail inside the dedicated CloudPlay/artwork folder */
  artworkCacheKey?: string;
}

export type NativeLikeSyncStatus = 'synced' | 'queued-auth' | 'local-only' | 'error';

export interface NativeLikeResult {
  status: NativeLikeSyncStatus;
  message: string;
  nativeUrl?: string;
}

export interface StreamResolution {
  url: string;
  revokeOnCleanup?: boolean;
  isLiveStream?: boolean;
}

export interface SourceDescriptor {
  id: string;
  name: string;
  category: SourceCategory;
  description: string;
  protocol: string;
  capabilities: string[];
  desktopProxyRequired: boolean;
  configFields?: Array<{
    key: string;
    label: string;
    placeholder: string;
    secret?: boolean;
  }>;
}

export interface MusicSourceProvider {
  readonly descriptor: SourceDescriptor;
  authState(): SourceAuthState;
  authenticate(config?: Record<string, string>): Promise<boolean>;
  disconnect(): void;
  listTracks(): Promise<Track[]>;
  search(query: string): Promise<Track[]>;
  getStreamUrl(track: Track): Promise<StreamResolution>;
  /** Syncs a like/favorite action back to the native service when supported */
  setNativeLike?(track: Track, liked: boolean): Promise<NativeLikeResult>;
  /** Optional human-readable account/origin label shown in Connected Sources (e.g. @username) */
  getConnectionLabel?(): string | undefined;
}
