export type SourceAuthState = 'connected' | 'disconnected' | 'needs-desktop-proxy' | 'connecting';

export type SourceCategory = 'local' | 'live-cloud' | 'self-hosted' | 'cloud-drive' | 'streaming-bridge';

export interface Track {
  id: string;
  sourceId: string;
  sourceName: string;
  title: string;
  artist: string;
  album: string;
  durationSec?: number;
  artworkUrl?: string;
  format?: string;
  bitrateKbps?: number;
  isLiveStream?: boolean;
  /** Present when track plays through CloudPlay's YouTube video deck */
  youtubeVideoId?: string;
  /** Present when track represents a selected YouTube playlist link */
  youtubePlaylistId?: string;
  /** Optional direct URL or source-specific handle */
  streamHint?: string;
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
}
