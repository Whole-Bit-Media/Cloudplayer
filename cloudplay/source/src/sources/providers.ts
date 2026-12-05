import { getOrSynthesizeTrackUrl, STUDIO_COMPOSITIONS } from '../audio/synthGenerator';
import {
  MusicSourceProvider,
  SourceAuthState,
  SourceDescriptor,
  StreamResolution,
  Track,
} from './types';

/* -------------------------------------------------------------------------- */
/* 1. Local Files & Folders Provider                                          */
/* -------------------------------------------------------------------------- */

export interface ReadOnlyFileHandle {
  readonly kind: 'file';
  readonly name: string;
  getFile(): Promise<File>;
}

export interface ReadOnlyDirectoryHandle {
  readonly kind: 'directory';
  readonly name: string;
  values(): AsyncIterable<ReadOnlyFileHandle | ReadOnlyDirectoryHandle>;
}

const LOCAL_AUDIO_EXTS = /\.(mp3|flac|wav|ogg|opus|m4a|aac|webm|aiff|alac)$/i;

function parseLocalAudioPath(relPath: string, fileName: string): {
  title: string;
  artist: string;
  album: string;
  format: string;
} {
  const parts = relPath.split('/').filter(Boolean);
  const leaf = parts[parts.length - 1] || fileName;
  const folderAlbum = parts.length >= 2 ? parts[parts.length - 2] : 'Local Imports';
  const parentArtist =
    parts.length >= 3 &&
    !/^(itunes|itunes media|music|media|downloads|audio|songs)$/i.test(parts[parts.length - 3])
      ? parts[parts.length - 3]
      : null;

  const stem = leaf.replace(/\.[^.]+$/, '');
  const format = (leaf.match(/\.([^.]+)$/)?.[1] || 'AUDIO').toUpperCase();

  // Strip leading track numbers like "01 " or "1-04 "
  const cleanedStem = stem.replace(/^(?:\d+-)?\d{1,3}[\s._-]+(?=\S)/, '').trim() || stem;

  let artist = parentArtist || 'Unknown Artist';
  let title = cleanedStem;
  const dashParts = stem.split(/\s+-\s+/);
  if (dashParts.length >= 2) {
    if (/^\d+$/.test(dashParts[0].trim()) && dashParts.length >= 3) {
      artist = dashParts[1].trim();
      title = dashParts.slice(2).join(' - ').trim();
    } else if (!/^\d+$/.test(dashParts[0].trim())) {
      artist = dashParts[0].trim();
      title = dashParts.slice(1).join(' - ').trim();
    }
  }

  return { title, artist, album: folderAlbum, format };
}

export class LocalFileProvider implements MusicSourceProvider {
  readonly descriptor: SourceDescriptor = {
    id: 'local',
    name: 'Local Library',
    category: 'local',
    description: 'Play MP3, FLAC, WAV, OGG, M4A, and Opus files or folders directly from disk (read-only).',
    protocol: 'File API / Tauri FS',
    capabilities: ['Lossless FLAC/WAV', 'Read-Only Folder Scan', 'Zero Upload', 'Zero Latency'],
    desktopProxyRequired: false,
  };

  private files = new Map<string, File>();
  private handles = new Map<string, ReadOnlyFileHandle>();
  private tracks: Track[] = [];
  private trackIds = new Set<string>();

  authState(): SourceAuthState {
    return 'connected';
  }

  async authenticate(): Promise<boolean> {
    return true;
  }

  disconnect(): void {
    this.files.clear();
    this.handles.clear();
    this.tracks = [];
    this.trackIds.clear();
  }

  addFiles(fileList: FileList | File[]): Track[] {
    const added: Track[] = [];
    const arr = Array.from(fileList);

    for (const file of arr) {
      if (!file.type.startsWith('audio/') && !LOCAL_AUDIO_EXTS.test(file.name)) continue;

      const relPath = (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
      const id = `local:${relPath}:${file.size}:${file.lastModified}`;
      if (this.trackIds.has(id)) continue;

      const meta = parseLocalAudioPath(relPath, file.name);
      this.files.set(id, file);
      this.trackIds.add(id);

      const track: Track = {
        id,
        sourceId: this.descriptor.id,
        sourceName: this.descriptor.name,
        title: meta.title,
        artist: meta.artist,
        album: meta.album,
        format: meta.format,
      };
      this.tracks.push(track);
      added.push(track);
    }
    return added;
  }

  /**
   * Lazily scans a read-only FileSystemDirectoryHandle in non-blocking batches.
   * Stores lightweight handles (never uploads or reads audio bytes until a track is played),
   * keeping large 30,000+ track iTunes libraries responsive and low-memory.
   */
  async addDirectoryHandle(
    rootDir: ReadOnlyDirectoryHandle,
    onProgress?: (stats: { scannedFiles: number; addedTracks: number }) => void
  ): Promise<Track[]> {
    const added: Track[] = [];
    let scannedFiles = 0;
    let opsSinceYield = 0;

    const walk = async (dir: ReadOnlyDirectoryHandle, prefix: string): Promise<void> => {
      for await (const entry of dir.values()) {
        opsSinceYield += 1;
        if (opsSinceYield >= 120) {
          opsSinceYield = 0;
          onProgress?.({ scannedFiles, addedTracks: added.length });
          await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
        }

        const relPath = prefix ? `${prefix}/${entry.name}` : entry.name;
        if (entry.kind === 'directory') {
          // Skip hidden/system caches like .git, Album Artwork Cache, Previous iTunes Libraries
          if (entry.name.startsWith('.') || /^album artwork$/i.test(entry.name)) continue;
          await walk(entry, relPath);
        } else {
          scannedFiles += 1;
          if (!LOCAL_AUDIO_EXTS.test(entry.name)) continue;

          const id = `local-handle:${relPath}`;
          if (this.trackIds.has(id)) continue;

          const meta = parseLocalAudioPath(relPath, entry.name);
          this.handles.set(id, entry);
          this.trackIds.add(id);

          const track: Track = {
            id,
            sourceId: this.descriptor.id,
            sourceName: this.descriptor.name,
            title: meta.title,
            artist: meta.artist,
            album: meta.album,
            format: meta.format,
          };
          this.tracks.push(track);
          added.push(track);
        }
      }
    };

    await walk(rootDir, rootDir.name);
    onProgress?.({ scannedFiles, addedTracks: added.length });
    return added;
  }

  async listTracks(): Promise<Track[]> {
    return [...this.tracks];
  }

  async search(query: string): Promise<Track[]> {
    const q = query.toLowerCase();
    const out: Track[] = [];
    for (const t of this.tracks) {
      if (
        t.title.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q) ||
        t.album.toLowerCase().includes(q)
      ) {
        out.push(t);
        if (out.length >= 500) break;
      }
    }
    return out;
  }

  async getStreamUrl(track: Track): Promise<StreamResolution> {
    const handle = this.handles.get(track.id);
    if (handle) {
      const file = await handle.getFile();
      return {
        url: URL.createObjectURL(file),
        revokeOnCleanup: true,
      };
    }
    const file = this.files.get(track.id);
    if (!file) throw new Error('Local file handle expired; re-add folder to restore playback.');
    return {
      url: URL.createObjectURL(file),
      revokeOnCleanup: true,
    };
  }
}

/* -------------------------------------------------------------------------- */
/* 2. Built-in Studio Reference Deck (Instant Offline Lossless PCM)           */
/* -------------------------------------------------------------------------- */

export class StudioDeckProvider implements MusicSourceProvider {
  readonly descriptor: SourceDescriptor = {
    id: 'studio',
    name: 'Studio Reference',
    category: 'local',
    description: 'Built-in procedural PCM reference tracks for instant crossfade, EQ, and 3D visualizer testing.',
    protocol: 'Web Audio PCM',
    capabilities: ['Instant Playback', 'Crossfade Ready', 'Full FFT Spectrum', 'Offline'],
    desktopProxyRequired: false,
  };

  private tracks: Track[] = STUDIO_COMPOSITIONS.map((c) => ({
    id: `studio:${c.id}`,
    sourceId: 'studio',
    sourceName: 'Studio Reference',
    title: c.title,
    artist: c.artist,
    album: c.album,
    durationSec: c.durationSec,
    artworkUrl: c.artwork,
    format: 'PCM WAV',
    bitrateKbps: 705,
    streamHint: c.id,
  }));

  authState(): SourceAuthState {
    return 'connected';
  }

  async authenticate(): Promise<boolean> {
    return true;
  }

  disconnect(): void {
    // Always available built-in deck
  }

  async listTracks(): Promise<Track[]> {
    return [...this.tracks];
  }

  async search(query: string): Promise<Track[]> {
    const q = query.toLowerCase();
    return this.tracks.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q) ||
        t.album.toLowerCase().includes(q)
    );
  }

  async getStreamUrl(track: Track): Promise<StreamResolution> {
    const url = getOrSynthesizeTrackUrl(track.streamHint || track.id.replace('studio:', ''));
    return { url, revokeOnCleanup: false };
  }
}

/* -------------------------------------------------------------------------- */
/* 3. Audius Decentralized Cloud Catalog (Live Public API + CORS Streaming)   */
/* -------------------------------------------------------------------------- */

export class AudiusProvider implements MusicSourceProvider {
  readonly descriptor: SourceDescriptor = {
    id: 'audius',
    name: 'Audius',
    category: 'live-cloud',
    description: 'Open-protocol artist-owned music streaming with live catalog search and CORS-enabled audio.',
    protocol: 'Audius Discovery REST',
    capabilities: ['Live Search', 'Trending Catalog', 'CORS Web Audio', 'No Login Required'],
    desktopProxyRequired: false,
  };

  private host = 'https://discoveryprovider.audius.co';
  private cached: Track[] = [];
  private state: SourceAuthState = 'connected';

  authState(): SourceAuthState {
    return this.state;
  }

  async authenticate(): Promise<boolean> {
    this.state = 'connected';
    await this.listTracks();
    return true;
  }

  disconnect(): void {
    this.state = 'disconnected';
    this.cached = [];
  }

  private mapAudiusTrack(item: {
    id: string;
    title?: string;
    user?: { name?: string };
    genre?: string;
    duration?: number;
    artwork?: { '150x150'?: string; '480x480'?: string };
  }): Track {
    return {
      id: `audius:${item.id}`,
      sourceId: this.descriptor.id,
      sourceName: this.descriptor.name,
      title: item.title || 'Untitled',
      artist: item.user?.name || 'Audius Artist',
      album: item.genre ? `Audius · ${item.genre}` : 'Audius Cloud',
      durationSec: typeof item.duration === 'number' ? item.duration : undefined,
      artworkUrl: item.artwork?.['480x480'] || item.artwork?.['150x150'],
      format: 'MP3 320',
      bitrateKbps: 320,
      streamHint: `${this.host}/v1/tracks/${encodeURIComponent(item.id)}/stream?app_name=CloudPlay`,
    };
  }

  async listTracks(): Promise<Track[]> {
    if (this.state !== 'connected') return [];
    if (this.cached.length > 0) return this.cached;

    try {
      const res = await fetch(
        `${this.host}/v1/tracks/trending?app_name=CloudPlay&limit=14`,
        { signal: AbortSignal.timeout(7000) }
      );
      if (!res.ok) return [];
      const json = (await res.json()) as { data?: Array<Parameters<AudiusProvider['mapAudiusTrack']>[0]> };
      this.cached = (json.data ?? []).map((item) => this.mapAudiusTrack(item));
      return this.cached;
    } catch {
      return [];
    }
  }

  async search(query: string): Promise<Track[]> {
    if (this.state !== 'connected' || !query.trim()) return [];
    try {
      const res = await fetch(
        `${this.host}/v1/tracks/search?query=${encodeURIComponent(query)}&app_name=CloudPlay&limit=12`,
        { signal: AbortSignal.timeout(7000) }
      );
      if (!res.ok) return [];
      const json = (await res.json()) as { data?: Array<Parameters<AudiusProvider['mapAudiusTrack']>[0]> };
      return (json.data ?? []).map((item) => this.mapAudiusTrack(item));
    } catch {
      return [];
    }
  }

  async getStreamUrl(track: Track): Promise<StreamResolution> {
    if (!track.streamHint) throw new Error('Missing Audius stream endpoint');
    return { url: track.streamHint, revokeOnCleanup: false };
  }
}

/* -------------------------------------------------------------------------- */
/* 4. SomaFM & Radio Browser (Live Listener-Supported Internet Radio)         */
/* -------------------------------------------------------------------------- */

export class InternetRadioProvider implements MusicSourceProvider {
  readonly descriptor: SourceDescriptor = {
    id: 'radio',
    name: 'Internet Radio',
    category: 'live-cloud',
    description: 'Ad-free SomaFM ambient/electronic channels plus live global Radio Browser directory search.',
    protocol: 'Icecast / Radio Browser API',
    capabilities: ['24/7 Live Radio', 'Global Station Search', 'EQ & Visualizer Ready'],
    desktopProxyRequired: false,
  };

  private state: SourceAuthState = 'connected';
  private curatedStations: Track[] = [
    {
      id: 'radio:somafm-groovesalad',
      sourceId: 'radio',
      sourceName: 'Internet Radio',
      title: 'Groove Salad — Ambient & Downtempo',
      artist: 'SomaFM San Francisco',
      album: 'Live Radio Stream',
      format: 'AAC 128',
      bitrateKbps: 128,
      isLiveStream: true,
      artworkUrl: '/src/assets/images/album_nocturne_waves_1796338154417.jpg',
      streamHint: 'https://ice2.somafm.com/groovesalad-128-mp3',
    },
    {
      id: 'radio:somafm-dronezone',
      sourceId: 'radio',
      sourceName: 'Internet Radio',
      title: 'Drone Zone — Atmospheric Textures',
      artist: 'SomaFM San Francisco',
      album: 'Live Radio Stream',
      format: 'MP3 128',
      bitrateKbps: 128,
      isLiveStream: true,
      artworkUrl: '/src/assets/images/album_acoustic_monolith_1796338154174.jpg',
      streamHint: 'https://ice2.somafm.com/dronezone-128-mp3',
    },
    {
      id: 'radio:somafm-defcon',
      sourceId: 'radio',
      sourceName: 'Internet Radio',
      title: 'DEF CON Radio — Electronic & Synth',
      artist: 'SomaFM San Francisco',
      album: 'Live Radio Stream',
      format: 'MP3 128',
      bitrateKbps: 128,
      isLiveStream: true,
      artworkUrl: '/src/assets/images/album_analog_horizon_1796338155644.jpg',
      streamHint: 'https://ice2.somafm.com/defcon-128-mp3',
    },
    {
      id: 'radio:somafm-lush',
      sourceId: 'radio',
      sourceName: 'Internet Radio',
      title: 'Lush — Sensuous Vocals & Chill',
      artist: 'SomaFM San Francisco',
      album: 'Live Radio Stream',
      format: 'MP3 128',
      bitrateKbps: 128,
      isLiveStream: true,
      artworkUrl: '/src/assets/images/album_nocturne_waves_1796338154417.jpg',
      streamHint: 'https://ice2.somafm.com/lush-128-mp3',
    },
    {
      id: 'radio:somafm-spacestation',
      sourceId: 'radio',
      sourceName: 'Internet Radio',
      title: 'Space Station Soma — Mid-Tempo Electronica',
      artist: 'SomaFM San Francisco',
      album: 'Live Radio Stream',
      format: 'MP3 128',
      bitrateKbps: 128,
      isLiveStream: true,
      artworkUrl: '/src/assets/images/album_analog_horizon_1796338155644.jpg',
      streamHint: 'https://ice2.somafm.com/spacestation-128-mp3',
    },
  ];

  authState(): SourceAuthState {
    return this.state;
  }

  async authenticate(): Promise<boolean> {
    this.state = 'connected';
    return true;
  }

  disconnect(): void {
    this.state = 'disconnected';
  }

  async listTracks(): Promise<Track[]> {
    return this.state === 'connected' ? [...this.curatedStations] : [];
  }

  async search(query: string): Promise<Track[]> {
    if (this.state !== 'connected' || !query.trim()) return [];
    const localHits = this.curatedStations.filter(
      (s) =>
        s.title.toLowerCase().includes(query.toLowerCase()) ||
        s.artist.toLowerCase().includes(query.toLowerCase())
    );
    try {
      const res = await fetch(
        `https://de1.api.radio-browser.info/json/stations/byname/${encodeURIComponent(query)}?limit=8&hidebroken=true&order=votes&reverse=true`,
        { signal: AbortSignal.timeout(6000) }
      );
      if (!res.ok) return localHits;
      const items = (await res.json()) as Array<{
        stationuuid: string;
        name: string;
        country?: string;
        codec?: string;
        bitrate?: number;
        url_resolved?: string;
        favicon?: string;
      }>;
      const remote: Track[] = items
        .filter((st) => st.url_resolved && st.url_resolved.startsWith('https://'))
        .map((st) => ({
          id: `radio:rb-${st.stationuuid}`,
          sourceId: 'radio',
          sourceName: 'Internet Radio',
          title: st.name.trim(),
          artist: st.country || 'Global Radio',
          album: 'Radio Browser Live',
          format: st.codec || 'STREAM',
          bitrateKbps: st.bitrate || undefined,
          isLiveStream: true,
          streamHint: st.url_resolved,
        }));
      return [...localHits, ...remote];
    } catch {
      return localHits;
    }
  }

  async getStreamUrl(track: Track): Promise<StreamResolution> {
    if (!track.streamHint) throw new Error('Station URL unavailable');
    return { url: track.streamHint, isLiveStream: true };
  }
}

/* -------------------------------------------------------------------------- */
/* 5. Subsonic / OpenSubsonic / Bandcamp / Navidrome Live Server Connector    */
/* -------------------------------------------------------------------------- */

export class SubsonicProvider implements MusicSourceProvider {
  readonly descriptor: SourceDescriptor = {
    id: 'subsonic',
    name: 'Subsonic / Bandcamp',
    category: 'self-hosted',
    description: 'Connect Bandcamp fan Subsonic feeds, Navidrome, Gonic, or Airsonic self-hosted lossless servers.',
    protocol: 'OpenSubsonic REST API',
    capabilities: ['Navidrome / Gonic', 'Bandcamp Subsonic', 'FLAC Direct Stream', 'Search'],
    desktopProxyRequired: false,
    configFields: [
      { key: 'serverUrl', label: 'Server URL', placeholder: 'https://music.yourdomain.com' },
      { key: 'username', label: 'Username', placeholder: 'listener' },
      { key: 'password', label: 'Password / Token', placeholder: '••••••••', secret: true },
    ],
  };

  private config: { serverUrl: string; username: string; password: string } | null = null;
  private tracks: Track[] = [];

  authState(): SourceAuthState {
    return this.config ? 'connected' : 'disconnected';
  }

  async authenticate(cfg?: Record<string, string>): Promise<boolean> {
    if (!cfg?.serverUrl || !cfg?.username || !cfg?.password) return false;
    const base = cfg.serverUrl.replace(/\/+$/, '');
    const params = new URLSearchParams({
      u: cfg.username,
      p: cfg.password,
      v: '1.16.1',
      c: 'CloudPlay',
      f: 'json',
    });

    try {
      const ping = await fetch(`${base}/rest/ping.view?${params.toString()}`, {
        signal: AbortSignal.timeout(7000),
      });
      if (!ping.ok) throw new Error('Server unreachable');
      const data = (await ping.json()) as { 'subsonic-response'?: { status?: string } };
      if (data['subsonic-response']?.status !== 'ok') {
        throw new Error('Authentication failed');
      }
      this.config = { serverUrl: base, username: cfg.username, password: cfg.password };
      await this.fetchRandomSongs();
      return true;
    } catch {
      return false;
    }
  }

  private async fetchRandomSongs(): Promise<void> {
    if (!this.config) return;
    const params = new URLSearchParams({
      u: this.config.username,
      p: this.config.password,
      v: '1.16.1',
      c: 'CloudPlay',
      f: 'json',
      size: '40',
    });
    const res = await fetch(`${this.config.serverUrl}/rest/getRandomSongs.view?${params.toString()}`);
    if (!res.ok) return;
    const data = (await res.json()) as {
      'subsonic-response'?: {
        randomSongs?: {
          song?: Array<{
            id: string;
            title: string;
            artist?: string;
            album?: string;
            duration?: number;
            suffix?: string;
            bitRate?: number;
          }>;
        };
      };
    };
    const songs = data['subsonic-response']?.randomSongs?.song ?? [];
    this.tracks = songs.map((s) => ({
      id: `subsonic:${s.id}`,
      sourceId: this.descriptor.id,
      sourceName: this.descriptor.name,
      title: s.title,
      artist: s.artist || 'Unknown Artist',
      album: s.album || 'Subsonic Library',
      durationSec: s.duration,
      format: s.suffix?.toUpperCase(),
      bitrateKbps: s.bitRate,
      streamHint: s.id,
    }));
  }

  disconnect(): void {
    this.config = null;
    this.tracks = [];
  }

  async listTracks(): Promise<Track[]> {
    return [...this.tracks];
  }

  async search(query: string): Promise<Track[]> {
    if (!this.config || !query.trim()) return [];
    const params = new URLSearchParams({
      u: this.config.username,
      p: this.config.password,
      v: '1.16.1',
      c: 'CloudPlay',
      f: 'json',
      query,
      songCount: '20',
    });
    try {
      const res = await fetch(`${this.config.serverUrl}/rest/search3.view?${params.toString()}`);
      if (!res.ok) return [];
      const data = (await res.json()) as {
        'subsonic-response'?: {
          searchResult3?: {
            song?: Array<{
              id: string;
              title: string;
              artist?: string;
              album?: string;
              duration?: number;
              suffix?: string;
              bitRate?: number;
            }>;
          };
        };
      };
      return (data['subsonic-response']?.searchResult3?.song ?? []).map((s) => ({
        id: `subsonic:${s.id}`,
        sourceId: this.descriptor.id,
        sourceName: this.descriptor.name,
        title: s.title,
        artist: s.artist || 'Unknown Artist',
        album: s.album || 'Subsonic Library',
        durationSec: s.duration,
        format: s.suffix?.toUpperCase(),
        bitrateKbps: s.bitRate,
        streamHint: s.id,
      }));
    } catch {
      return [];
    }
  }

  async getStreamUrl(track: Track): Promise<StreamResolution> {
    if (!this.config || !track.streamHint) throw new Error('Subsonic not connected');
    const params = new URLSearchParams({
      u: this.config.username,
      p: this.config.password,
      v: '1.16.1',
      c: 'CloudPlay',
      id: track.streamHint,
    });
    return { url: `${this.config.serverUrl}/rest/stream.view?${params.toString()}` };
  }
}

/* -------------------------------------------------------------------------- */
/* 6. Jellyfin / Emby Self-Hosted Music Server Connector                      */
/* -------------------------------------------------------------------------- */

export class JellyfinProvider implements MusicSourceProvider {
  readonly descriptor: SourceDescriptor = {
    id: 'jellyfin',
    name: 'Jellyfin / Emby',
    category: 'self-hosted',
    description: 'Stream FLAC, ALAC, and MP3 libraries directly from your personal Jellyfin or Emby server.',
    protocol: 'Jellyfin REST API',
    capabilities: ['Direct FLAC Stream', 'Album Metadata', 'Cross-Source Fallback'],
    desktopProxyRequired: false,
    configFields: [
      { key: 'serverUrl', label: 'Server URL', placeholder: 'https://jellyfin.yourdomain.com' },
      { key: 'apiKey', label: 'API Key', placeholder: '32-char API token', secret: true },
    ],
  };

  private config: { serverUrl: string; apiKey: string } | null = null;
  private tracks: Track[] = [];

  authState(): SourceAuthState {
    return this.config ? 'connected' : 'disconnected';
  }

  async authenticate(cfg?: Record<string, string>): Promise<boolean> {
    if (!cfg?.serverUrl || !cfg?.apiKey) return false;
    const base = cfg.serverUrl.replace(/\/+$/, '');
    try {
      const res = await fetch(
        `${base}/Items?IncludeItemTypes=Audio&Recursive=true&Limit=50&api_key=${encodeURIComponent(cfg.apiKey)}`,
        { signal: AbortSignal.timeout(7000) }
      );
      if (!res.ok) return false;
      const data = (await res.json()) as {
        Items?: Array<{
          Id: string;
          Name: string;
          Artists?: string[];
          Album?: string;
          RunTimeTicks?: number;
        }>;
      };
      this.config = { serverUrl: base, apiKey: cfg.apiKey };
      this.tracks = (data.Items ?? []).map((item) => ({
        id: `jellyfin:${item.Id}`,
        sourceId: this.descriptor.id,
        sourceName: this.descriptor.name,
        title: item.Name,
        artist: item.Artists?.[0] || 'Unknown Artist',
        album: item.Album || 'Jellyfin Library',
        durationSec: item.RunTimeTicks ? Math.round(item.RunTimeTicks / 10_000_000) : undefined,
        format: 'STREAM',
        streamHint: item.Id,
      }));
      return true;
    } catch {
      return false;
    }
  }

  disconnect(): void {
    this.config = null;
    this.tracks = [];
  }

  async listTracks(): Promise<Track[]> {
    return [...this.tracks];
  }

  async search(query: string): Promise<Track[]> {
    const q = query.toLowerCase();
    return this.tracks.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q) ||
        t.album.toLowerCase().includes(q)
    );
  }

  async getStreamUrl(track: Track): Promise<StreamResolution> {
    if (!this.config || !track.streamHint) throw new Error('Jellyfin not connected');
    return {
      url: `${this.config.serverUrl}/Audio/${encodeURIComponent(track.streamHint)}/stream?static=true&api_key=${encodeURIComponent(this.config.apiKey)}`,
    };
  }
}

/* -------------------------------------------------------------------------- */
/* 7. Podcast RSS & Custom Direct Audio URL Provider                          */
/* -------------------------------------------------------------------------- */

export class PodcastRssProvider implements MusicSourceProvider {
  readonly descriptor: SourceDescriptor = {
    id: 'podcasts',
    name: 'Podcasts & RSS',
    category: 'live-cloud',
    description: 'Subscribe to any podcast RSS feed or paste direct audio stream URLs to play through the EQ.',
    protocol: 'RSS 2.0 / Enclosure Audio',
    capabilities: ['RSS Feed Parsing', 'OPML Import', 'Vocal EQ Preset Ready'],
    desktopProxyRequired: false,
    configFields: [
      { key: 'feedUrl', label: 'RSS Feed or Direct Audio URL', placeholder: 'https://feeds.example.com/podcast.xml' },
    ],
  };

  private tracks: Track[] = [];

  authState(): SourceAuthState {
    return this.tracks.length > 0 ? 'connected' : 'disconnected';
  }

  async authenticate(cfg?: Record<string, string>): Promise<boolean> {
    const url = cfg?.feedUrl?.trim();
    if (!url) return false;

    // Direct audio URL shortcut
    if (/\.(mp3|m4a|ogg|opus|wav|flac)(\?.*)?$/i.test(url)) {
      const name = decodeURIComponent(url.split('/').pop()?.split('?')[0] || 'Direct Stream');
      this.tracks.unshift({
        id: `podcasts:direct:${Date.now()}`,
        sourceId: this.descriptor.id,
        sourceName: this.descriptor.name,
        title: name.replace(/\.[^.]+$/, ''),
        artist: new URL(url).hostname,
        album: 'Direct Audio Stream',
        format: 'URL',
        streamHint: url,
      });
      return true;
    }

    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
      if (!res.ok) return false;
      const xmlText = await res.text();
      const doc = new DOMParser().parseFromString(xmlText, 'text/xml');
      const channelTitle = doc.querySelector('channel > title')?.textContent?.trim() || 'Podcast Feed';
      const items = Array.from(doc.querySelectorAll('item')).slice(0, 20);
      const parsed: Track[] = [];
      for (const item of items) {
        const enclosure = item.querySelector('enclosure');
        const audioUrl = enclosure?.getAttribute('url');
        if (!audioUrl) continue;
        const title = item.querySelector('title')?.textContent?.trim() || 'Episode';
        parsed.push({
          id: `podcasts:${audioUrl}`,
          sourceId: this.descriptor.id,
          sourceName: this.descriptor.name,
          title,
          artist: channelTitle,
          album: 'Podcast Episodes',
          format: 'PODCAST',
          streamHint: audioUrl,
        });
      }
      if (parsed.length === 0) return false;
      this.tracks = [...parsed, ...this.tracks];
      return true;
    } catch {
      return false;
    }
  }

  disconnect(): void {
    this.tracks = [];
  }

  async listTracks(): Promise<Track[]> {
    return [...this.tracks];
  }

  async search(query: string): Promise<Track[]> {
    const q = query.toLowerCase();
    return this.tracks.filter(
      (t) => t.title.toLowerCase().includes(q) || t.artist.toLowerCase().includes(q)
    );
  }

  async getStreamUrl(track: Track): Promise<StreamResolution> {
    if (!track.streamHint) throw new Error('Missing audio enclosure URL');
    return { url: track.streamHint };
  }
}

/* -------------------------------------------------------------------------- */
/* 7b. YouTube Video Queue Provider (Plays as Tracks + Commercial Fade)       */
/* -------------------------------------------------------------------------- */

export function extractYouTubeVideoId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  // Bare 11-character video ID
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) {
    return trimmed;
  }

  try {
    const url = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
    const host = url.hostname.replace(/^www\./, '').toLowerCase();
    if (host === 'youtu.be') {
      const seg = url.pathname.split('/').filter(Boolean)[0];
      return seg && /^[a-zA-Z0-9_-]{11}$/.test(seg) ? seg : null;
    }
    if (host.endsWith('youtube.com') || host.endsWith('youtube-nocookie.com')) {
      const v = url.searchParams.get('v');
      if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;
      const parts = url.pathname.split('/').filter(Boolean);
      const idx = parts.findIndex((p) => p === 'embed' || p === 'shorts' || p === 'live' || p === 'v');
      if (idx >= 0 && parts[idx + 1] && /^[a-zA-Z0-9_-]{11}$/.test(parts[idx + 1])) {
        return parts[idx + 1];
      }
    }
  } catch {
    return null;
  }
  return null;
}

export function extractYouTubePlaylistId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  if (/^(PL|OLAK5uy_|UU|LL|RD)[a-zA-Z0-9_-]{8,}$/.test(trimmed)) {
    return trimmed;
  }
  try {
    const url = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
    const host = url.hostname.replace(/^www\./, '').toLowerCase();
    if (host.endsWith('youtube.com') || host.endsWith('youtu.be') || host.endsWith('youtube-nocookie.com')) {
      const list = url.searchParams.get('list');
      if (list && /^[a-zA-Z0-9_-]{10,}$/.test(list)) return list;
    }
  } catch {
    return null;
  }
  return null;
}

const YT_STORAGE_KEY = 'cloudplay_v04_youtube_tracks';

const DEFAULT_YOUTUBE_TRACKS: Track[] = [
  {
    id: 'youtube:jfKfPfyJRdk',
    sourceId: 'youtube',
    sourceName: 'YouTube',
    title: 'lofi hip hop radio — beats to relax/study to',
    artist: 'Lofi Girl',
    album: 'YouTube Live & Video',
    artworkUrl: 'https://i.ytimg.com/vi/jfKfPfyJRdk/hqdefault.jpg',
    format: 'YT VIDEO',
    isLiveStream: true,
    youtubeVideoId: 'jfKfPfyJRdk',
    streamHint: 'jfKfPfyJRdk',
  },
  {
    id: 'youtube:4xDzrJKXOOY',
    sourceId: 'youtube',
    sourceName: 'YouTube',
    title: 'synthwave radio — beats to chill/game to',
    artist: 'Lofi Girl',
    album: 'YouTube Live & Video',
    artworkUrl: 'https://i.ytimg.com/vi/4xDzrJKXOOY/hqdefault.jpg',
    format: 'YT VIDEO',
    isLiveStream: true,
    youtubeVideoId: '4xDzrJKXOOY',
    streamHint: '4xDzrJKXOOY',
  },
  {
    id: 'youtube:n61ULEU7CO0',
    sourceId: 'youtube',
    sourceName: 'YouTube',
    title: 'Best of Lofi Hip Hop — Instrumental Mix',
    artist: 'Lofi Girl',
    album: 'YouTube Video Deck',
    artworkUrl: 'https://i.ytimg.com/vi/n61ULEU7CO0/hqdefault.jpg',
    format: 'YT VIDEO',
    youtubeVideoId: 'n61ULEU7CO0',
    streamHint: 'n61ULEU7CO0',
  },
];

export class YouTubeProvider implements MusicSourceProvider {
  readonly descriptor: SourceDescriptor = {
    id: 'youtube',
    name: 'YouTube',
    category: 'live-cloud',
    description:
      'Queue YouTube videos, selected playlist links, or imported watch history as upcoming tracks with automatic commercial detection & fade.',
    protocol: 'YouTube IFrame API + Ad Fade',
    capabilities: ['Video & Playlist Links', 'Watch History Import', 'Auto Commercial Fade', 'PiP Video'],
    desktopProxyRequired: false,
    configFields: [
      {
        key: 'videoUrl',
        label: 'YouTube Video or Playlist URL',
        placeholder: 'https://www.youtube.com/watch?v=... or .../playlist?list=PL...',
      },
    ],
  };

  private tracks: Track[] = [];
  private state: SourceAuthState = 'connected';

  constructor() {
    this.loadSaved();
  }

  private loadSaved(): void {
    try {
      const raw = localStorage.getItem(YT_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Track[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          this.tracks = parsed;
          return;
        }
      }
    } catch {
      // Ignore storage errors
    }
    this.tracks = [...DEFAULT_YOUTUBE_TRACKS];
  }

  private save(): void {
    try {
      localStorage.setItem(YT_STORAGE_KEY, JSON.stringify(this.tracks));
    } catch {
      // Ignore quota errors
    }
  }

  authState(): SourceAuthState {
    return this.state;
  }

  async addPlaylistFromUrl(input: string, customTitle?: string): Promise<Track | null> {
    const playlistId = extractYouTubePlaylistId(input);
    if (!playlistId) return null;

    const existing = this.tracks.find((t) => t.youtubePlaylistId === playlistId);
    if (existing) return existing;

    let title = customTitle?.trim() || `YouTube Playlist (${playlistId.slice(0, 12)})`;
    let artist = 'YouTube Playlist';
    let artworkUrl: string | undefined;

    try {
      const res = await fetch(
        `https://www.youtube.com/oembed?url=${encodeURIComponent(
          `https://www.youtube.com/playlist?list=${playlistId}`
        )}&format=json`,
        { signal: AbortSignal.timeout(5000) }
      );
      if (res.ok) {
        const meta = (await res.json()) as {
          title?: string;
          author_name?: string;
          thumbnail_url?: string;
        };
        if (meta.title) title = meta.title;
        if (meta.author_name) artist = meta.author_name;
        if (meta.thumbnail_url) artworkUrl = meta.thumbnail_url;
      }
    } catch {
      // Fallback to direct playlist ID metadata
    }

    const track: Track = {
      id: `youtube-pl:${playlistId}`,
      sourceId: this.descriptor.id,
      sourceName: this.descriptor.name,
      title,
      artist,
      album: 'YouTube Playlist Link',
      artworkUrl,
      format: 'YT PLAYLIST',
      youtubePlaylistId: playlistId,
      streamHint: playlistId,
    };

    this.state = 'connected';
    this.tracks.unshift(track);
    this.save();
    return track;
  }

  async addVideoFromUrl(input: string, customTitle?: string, customArtist?: string): Promise<Track | null> {
    const videoId = extractYouTubeVideoId(input);
    if (!videoId) return null;

    const existing = this.tracks.find((t) => t.youtubeVideoId === videoId);
    if (existing) return existing;

    let title = customTitle?.trim() || `YouTube Video (${videoId})`;
    let artist = customArtist?.trim() || 'YouTube';
    let artworkUrl = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

    if (!customTitle) {
      try {
        const res = await fetch(
          `https://www.youtube.com/oembed?url=${encodeURIComponent(
            `https://www.youtube.com/watch?v=${videoId}`
          )}&format=json`,
          { signal: AbortSignal.timeout(5000) }
        );
        if (res.ok) {
          const meta = (await res.json()) as {
            title?: string;
            author_name?: string;
            thumbnail_url?: string;
          };
          if (meta.title) title = meta.title;
          if (meta.author_name) artist = meta.author_name;
          if (meta.thumbnail_url) artworkUrl = meta.thumbnail_url;
        }
      } catch {
        // Fallback to direct videoId metadata
      }
    }

    const track: Track = {
      id: `youtube:${videoId}`,
      sourceId: this.descriptor.id,
      sourceName: this.descriptor.name,
      title,
      artist,
      album: 'YouTube Video Deck',
      artworkUrl,
      format: 'YT VIDEO',
      youtubeVideoId: videoId,
      streamHint: videoId,
    };

    this.state = 'connected';
    this.tracks.unshift(track);
    this.save();
    return track;
  }

  /**
   * Accepts one or many pasted YouTube video links or selected YouTube playlist links.
   */
  async addFromInput(rawInput: string): Promise<Track[]> {
    const tokens = rawInput
      .split(/[\r\n\s,]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    const added: Track[] = [];
    for (const token of tokens) {
      const playlistId = extractYouTubePlaylistId(token);
      const videoId = extractYouTubeVideoId(token);
      // If it's a pure playlist link (no videoId) OR explicitly `/playlist?list=...`, add playlist
      if (playlistId && (!videoId || token.includes('/playlist'))) {
        const pl = await this.addPlaylistFromUrl(token);
        if (pl) added.push(pl);
      } else if (videoId) {
        const vid = await this.addVideoFromUrl(token);
        if (vid) added.push(vid);
        // Also save the associated playlist link if `&list=PL...` was included
        if (playlistId && playlistId.startsWith('PL')) {
          const pl = await this.addPlaylistFromUrl(token);
          if (pl) added.push(pl);
        }
      }
    }
    return added;
  }

  /**
   * Imports Google Takeout YouTube `watch-history.json`, `watch-history.html`,
   * or a plain list of YouTube video/playlist links.
   */
  importYouTubeHistoryContent(content: string, limit = 60): Track[] {
    const added: Track[] = [];
    const seen = new Set<string>(this.tracks.map((t) => t.youtubeVideoId || t.youtubePlaylistId || ''));

    // 1. Google Takeout watch-history.json
    if (content.trim().startsWith('[')) {
      try {
        const items = JSON.parse(content) as Array<{
          title?: string;
          titleUrl?: string;
          subtitles?: Array<{ name?: string }>;
        }>;
        for (const item of items) {
          if (added.length >= limit) break;
          if (!item.titleUrl) continue;
          const vid = extractYouTubeVideoId(item.titleUrl);
          if (!vid || seen.has(vid)) continue;
          seen.add(vid);
          const cleanTitle = (item.title || `YouTube Video (${vid})`).replace(/^Watched\s+/i, '').trim();
          const artist = item.subtitles?.[0]?.name || 'YouTube History';
          const track: Track = {
            id: `youtube:${vid}`,
            sourceId: this.descriptor.id,
            sourceName: this.descriptor.name,
            title: cleanTitle,
            artist,
            album: 'YouTube Watch History',
            artworkUrl: `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
            format: 'YT VIDEO',
            youtubeVideoId: vid,
            streamHint: vid,
          };
          this.tracks.unshift(track);
          added.push(track);
        }
        if (added.length > 0) {
          this.state = 'connected';
          this.save();
          return added;
        }
      } catch {
        // Fall through to URL extraction
      }
    }

    // 2. Takeout watch-history.html or any text/HTML containing YouTube URLs
    const urlMatches = content.match(/https?:\/\/(?:www\.|music\.|m\.)?(?:youtube\.com\/(?:watch\?[^\s"'<>]+|playlist\?[^\s"'<>]+|shorts\/[a-zA-Z0-9_-]{11})|youtu\.be\/[a-zA-Z0-9_-]{11})/g) ?? [];
    for (const rawUrl of urlMatches) {
      if (added.length >= limit) break;
      const decoded = rawUrl.replace(/&amp;/g, '&');
      const vid = extractYouTubeVideoId(decoded);
      const pl = extractYouTubePlaylistId(decoded);
      if (vid && !seen.has(vid)) {
        seen.add(vid);
        const track: Track = {
          id: `youtube:${vid}`,
          sourceId: this.descriptor.id,
          sourceName: this.descriptor.name,
          title: `YouTube Track (${vid})`,
          artist: 'YouTube History',
          album: 'YouTube Watch History',
          artworkUrl: `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
          format: 'YT VIDEO',
          youtubeVideoId: vid,
          streamHint: vid,
        };
        this.tracks.unshift(track);
        added.push(track);
      } else if (pl && !seen.has(pl)) {
        seen.add(pl);
        const track: Track = {
          id: `youtube-pl:${pl}`,
          sourceId: this.descriptor.id,
          sourceName: this.descriptor.name,
          title: `YouTube Playlist (${pl.slice(0, 12)})`,
          artist: 'YouTube Playlist',
          album: 'YouTube Playlist Link',
          format: 'YT PLAYLIST',
          youtubePlaylistId: pl,
          streamHint: pl,
        };
        this.tracks.unshift(track);
        added.push(track);
      }
    }

    if (added.length > 0) {
      this.state = 'connected';
      this.save();
    }
    return added;
  }

  async authenticate(cfg?: Record<string, string>): Promise<boolean> {
    this.state = 'connected';
    if (cfg?.videoUrl) {
      const added = await this.addFromInput(cfg.videoUrl);
      return added.length > 0;
    }
    return true;
  }

  disconnect(): void {
    this.state = 'disconnected';
  }

  async listTracks(): Promise<Track[]> {
    return this.state === 'connected' ? [...this.tracks] : [];
  }

  async search(query: string): Promise<Track[]> {
    if (this.state !== 'connected') return [];
    const q = query.toLowerCase();
    return this.tracks.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q) ||
        (t.youtubeVideoId?.toLowerCase().includes(q) ?? false) ||
        (t.youtubePlaylistId?.toLowerCase().includes(q) ?? false)
    );
  }

  async getStreamUrl(track: Track): Promise<StreamResolution> {
    if (track.youtubePlaylistId) {
      return { url: `youtube-playlist://${track.youtubePlaylistId}`, isLiveStream: false };
    }
    const vid = track.youtubeVideoId || track.streamHint;
    if (!vid) throw new Error('Missing YouTube video ID');
    return { url: `youtube://${vid}`, isLiveStream: track.isLiveStream };
  }
}

/* -------------------------------------------------------------------------- */
/* 8. Desktop Loopback-Proxy Cloud Services (Wired in Tauri Rust Backend)     */
/* -------------------------------------------------------------------------- */

export class DesktopProxyServiceStub implements MusicSourceProvider {
  readonly descriptor: SourceDescriptor;

  constructor(descriptor: SourceDescriptor) {
    this.descriptor = descriptor;
  }

  authState(): SourceAuthState {
    return 'needs-desktop-proxy';
  }

  async authenticate(): Promise<boolean> {
    return false;
  }

  disconnect(): void {}

  async listTracks(): Promise<Track[]> {
    return [];
  }

  async search(): Promise<Track[]> {
    return [];
  }

  async getStreamUrl(): Promise<StreamResolution> {
    throw new Error(
      `${this.descriptor.name} streams via the Rust loopback proxy (127.0.0.1) in the Tauri desktop build.`
    );
  }
}

export function createDesktopCloudStubs(): DesktopProxyServiceStub[] {
  return [
    new DesktopProxyServiceStub({
      id: 'gdrive',
      name: 'Google Drive',
      category: 'cloud-drive',
      description:
        'Streams Drive audio via 127.0.0.1 loopback proxy with HTTP Range seeking and per-device JSONL history sync.',
      protocol: 'OAuth 2.0 + Rust Loopback + Keyring',
      capabilities: ['HTTP Range Seek', 'Per-Device JSONL History', 'Playlist Cloud Sync'],
      desktopProxyRequired: true,
    }),
    new DesktopProxyServiceStub({
      id: 'soundcloud',
      name: 'SoundCloud',
      category: 'streaming-bridge',
      description:
        'OAuth 2.0 PKCE streaming with tokio::sync::Mutex single-use refresh token guard and CORS header injection.',
      protocol: 'OAuth 2.0 PKCE + Mutex Refresh',
      capabilities: ['Single-Use Token Lock', 'Cross-Source Crossfade', 'Likes & Playlists'],
      desktopProxyRequired: true,
    }),
    new DesktopProxyServiceStub({
      id: 'plex',
      name: 'Plex Media Server',
      category: 'self-hosted',
      description: 'Connect personal Plex music libraries with direct lossless FLAC playback through CloudPlay EQ.',
      protocol: 'Plex Token API + Loopback Proxy',
      capabilities: ['Lossless Direct Play', 'Smart Collections', 'Multi-Library'],
      desktopProxyRequired: true,
    }),
    new DesktopProxyServiceStub({
      id: 'dropbox',
      name: 'Dropbox & OneDrive',
      category: 'cloud-drive',
      description: 'Mount audio folders from Dropbox, Microsoft OneDrive, or Nextcloud WebDAV directly into the library.',
      protocol: 'OAuth 2.0 / WebDAV + Loopback',
      capabilities: ['Folder Sync', 'Byte-Range Seeking', 'Keyring Token Vault'],
      desktopProxyRequired: true,
    }),
    new DesktopProxyServiceStub({
      id: 'internet-archive',
      name: 'Internet Archive',
      category: 'live-cloud',
      description: 'Live concert tapes, etree lossless shows, and public domain recordings via Archive.org metadata API.',
      protocol: 'Archive.org REST + Loopback',
      capabilities: ['Live Concert Tapes', 'FLAC / VBR MP3', 'Zero Account Needed'],
      desktopProxyRequired: true,
    }),
    new DesktopProxyServiceStub({
      id: 'hires-bridge',
      name: 'Qobuz / TIDAL / WebDAV',
      category: 'streaming-bridge',
      description: 'Extensible hi-res adapter slot for Qobuz, TIDAL, or S3/Backblaze B2 personal FLAC buckets.',
      protocol: 'MusicSourceProvider Trait',
      capabilities: ['24-bit/192kHz Ready', 'S3 / B2 Presigned URLs', 'Plugin Architecture'],
      desktopProxyRequired: true,
    }),
  ];
}
