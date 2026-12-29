import { getOrSynthesizeTrackUrl, STUDIO_COMPOSITIONS } from '../audio/synthGenerator';
import {
  clearPersistedLocalLibrary,
  loadPersistedLocalLibrary,
  PersistedLocalTrackRecord,
  ReadOnlyDirectoryHandle,
  ReadOnlyFileHandle,
  savePersistedFolder,
  savePersistedTracks,
} from '../storage/localLibraryDb';
import {
  extractYearFromText,
  getTrackCreationTimestamp,
  readEmbeddedAudioArtwork,
  readEmbeddedAudioTags,
} from './audioMetadata';
import {
  fetchAlbumArtworkFromWeb,
  getCachedWebAlbumArtwork,
  normalizeAlbumArtKey,
} from '../storage/artistArtworkStore';
import {
  getCloudPlayArtworkUrl,
  makeArtworkCacheKey,
  saveCloudPlayArtwork,
} from '../storage/cloudplayArtworkCache';
import { crawlNativeLocalFolderImage, isRunningInTauri } from '../utils/tauriWindow';
import {
  extractLocalRelPathFromTrackId,
  inferGenreFromFolderPath,
  isUntitledOrNumberedTrack,
  normalizeGenreTag,
} from './genres';
import { deduplicateTracks } from './match';
import { searchTracksSmart } from './search';
import {
  MusicSourceProvider,
  NativeLikeResult,
  SourceAuthState,
  SourceDescriptor,
  StreamResolution,
  Track,
} from './types';

export type { ReadOnlyDirectoryHandle, ReadOnlyFileHandle };

export interface LocalFileLocationInfo {
  trackId: string;
  fileName: string;
  extension: string;
  formatLabel: string;
  mediaKind: 'music' | 'video' | 'image';
  mimeType?: string;
  fileSize?: number;
  lastModified?: number;
  absolutePath?: string;
  relativePath?: string;
  folderPath?: string;
  rootFolderName?: string;
  hasActiveHandle: boolean;
  hasActiveFile: boolean;
  storageKind: 'native-path' | 'directory-handle' | 'file-handle' | 'file-upload' | 'metadata-only';
}

/* -------------------------------------------------------------------------- */
/* 1. Local Files & Folders Provider (Persisted via IndexedDB)                */
/* -------------------------------------------------------------------------- */

const LOCAL_AUDIO_EXTS = /\.(mp3|flac|wav|ogg|opus|m4a|aac|aiff|alac|wma|oga)$/i;
const LOCAL_VIDEO_EXTS = /\.(mp4|m4v|mov|mkv|webm|ogv|avi|wmv|flv|f4v|mpg|mpeg|m2ts|mts|ts|3gp|3g2|vob|asf|divx|rmvb)$/i;
const LOCAL_IMAGE_EXTS = /\.(jpg|jpeg|png|webp|gif|bmp|svg|avif|ico|tif|tiff|heic|heif)$/i;
const LOCAL_MEDIA_EXTS =
  /\.(mp3|flac|wav|ogg|opus|m4a|aac|aiff|alac|wma|oga|mp4|m4v|mov|mkv|webm|ogv|avi|wmv|flv|f4v|mpg|mpeg|m2ts|mts|ts|3gp|3g2|vob|asf|divx|rmvb|jpg|jpeg|png|webp|gif|bmp|svg|avif|ico|tif|tiff|heic|heif)$/i;

const GENERIC_ROOT_FOLDERS =
  /^(itunes|itunes media|music|media|downloads|audio|songs|videos|movies|my music|desktop|documents|local imports)$/i;
const VARIOUS_FOLDER_RE =
  /^(various artists?|compilations?|soundtracks?|ost|va|mixed|mixes|collections?|sampler|greatest hits)$/i;
const UNTITLED_OR_NUMBERED_RE =
  /^(?:(?:track|audio\s*track|untitled|unknown(?:\s+track)?|no\s*title|song|recording|voice(?:\s*memo)?|memo|clip|video|audio|sample|sound|img|vid|mov|dsc|pxl|mvi|aud|ptt|rec|whatsapp\s+audio|cd\s*track|disc\s*\d+\s*track)[\s._#-]*\d*|\d{1,6}(?:[\s._-]+\d{1,5})*)$/i;

const ARTWORK_SUBFOLDER_RE =
  /^(artwork|album\s*artwork|covers?|scans?|images?|art|booklet|pics|photos)$/i;
const MULTI_DISC_FOLDER_RE = /^(?:cd|disc|disk|side)[\s._-]*\d+[a-z]?$/i;

function scoreFolderCoverFileName(fileName: string, hint?: string): number {
  const stem = fileName.replace(/\.[^.]+$/, '').trim().toLowerCase();
  let score = 20;
  if (/^(cover|folder|front|albumart|album_art|album-art)$/.test(stem)) score = 100;
  else if (/^(cover|folder|front|album|artwork)/.test(stem)) score = 85;
  else if (/^(art|jacket|sleeve|booklet|cd|disc|thumb|thumbnail)/.test(stem)) score = 65;
  else if (/(cover|front|folder|artwork|album)/.test(stem)) score = 50;

  const cleanHint = (hint || '').trim().toLowerCase();
  if (cleanHint.length >= 2 && cleanHint !== 'local imports' && cleanHint !== 'singles & loose tracks') {
    if (stem === cleanHint) {
      score += 95;
    } else if (stem.includes(cleanHint) || (stem.length >= 3 && cleanHint.includes(stem))) {
      score += 55;
    }
  }
  return score;
}

function dataUrlToBlob(dataUrl: string): Blob | null {
  try {
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx < 0) return null;
    const header = dataUrl.slice(0, commaIdx);
    const mime = header.match(/data:([^;]+)/i)?.[1] || 'image/jpeg';
    const b64 = dataUrl.slice(commaIdx + 1);
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new Blob([bytes], { type: mime });
  } catch {
    return null;
  }
}

function getParentFolderPath(relPath?: string): string {
  if (!relPath) return '';
  const norm = relPath.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
  const idx = norm.lastIndexOf('/');
  return idx > 0 ? norm.slice(0, idx) : '';
}

function getTrackArtworkCacheKey(track: Track): string {
  if (track.artworkCacheKey) return track.artworkCacheKey;
  const folderPath = track.sourceOrigin || getParentFolderPath(track.localRelativePath);
  return makeArtworkCacheKey({
    artist: track.artist,
    album: track.album,
    folderPath,
    trackId: track.id,
  });
}

function parseLocalAudioPath(relPath: string, fileName: string, mimeType = ''): {
  title: string;
  artist: string;
  album: string;
  genre?: string;
  genreSource?: 'tag' | 'folder';
  releaseYear?: number;
  createdAt?: number;
  format: string;
  mediaKind: 'music' | 'video' | 'image';
  isUntitledOrNumbered: boolean;
  isVariousArtists: boolean;
} {
  const parts = relPath.split('/').filter(Boolean);
  const leaf = parts[parts.length - 1] || fileName;
  const rawFolderAlbum = parts.length >= 2 ? parts[parts.length - 2] : 'Local Imports';
  const rawParentArtist =
    parts.length >= 3 && !GENERIC_ROOT_FOLDERS.test(parts[parts.length - 3])
      ? parts[parts.length - 3]
      : null;

  const isImage = LOCAL_IMAGE_EXTS.test(leaf) || mimeType.startsWith('image/');
  const isVideo = !isImage && (LOCAL_VIDEO_EXTS.test(leaf) || mimeType.startsWith('video/'));
  const mediaKind: 'music' | 'video' | 'image' = isImage ? 'image' : isVideo ? 'video' : 'music';
  const rawStem = leaf.replace(/\.[^.]+$/, '').trim();
  // Strip OS duplicate copy suffixes like " (1)" or " - Copy" when real words precede them
  const copyStrippedStem = rawStem.replace(/\s*(?:\(\d{1,2}\)|\[\d{1,2}\]|-\s*copy(?:\s*\d+)?)\s*$/i, '').trim();
  const stem = copyStrippedStem.length >= 2 ? copyStrippedStem : rawStem;
  const format = (
    leaf.match(/\.([^.]+)$/)?.[1] || (isImage ? 'IMAGE' : isVideo ? 'VIDEO' : 'AUDIO')
  ).toUpperCase();

  // Detect purely numbered or untitled filenames before stripping track numbers
  const strippedLeadingNum = stem.replace(/^(?:\d+-)?\d{1,3}[\s._-]+(?=\S)/, '').trim();
  const isPureNumberOrUntitled =
    UNTITLED_OR_NUMBERED_RE.test(stem) ||
    !strippedLeadingNum ||
    UNTITLED_OR_NUMBERED_RE.test(strippedLeadingNum) ||
    /^(?:img|vid|mov|dsc|pxl|mvi|aud|ptt|rec|whatsapp\s+audio)[\s_-]?\d{3,}/i.test(stem);

  let isVarious = Boolean(
    (rawParentArtist && VARIOUS_FOLDER_RE.test(rawParentArtist)) ||
      VARIOUS_FOLDER_RE.test(rawFolderAlbum) ||
      /\bvarious\s+artists?\b/i.test(relPath)
  );

  let artist = rawParentArtist || (isVarious ? 'Various Artists' : 'Unknown Artist');
  let title = isPureNumberOrUntitled ? stem : strippedLeadingNum || stem;

  // Extract "Artist - Title" or "01 - Artist - Title" when present (especially helpful inside Various Artists folders)
  const dashParts = stem.split(/\s+-\s+/);
  if (!isPureNumberOrUntitled && dashParts.length >= 2) {
    const first = dashParts[0].trim();
    if (/^\d{1,3}$/.test(first) && dashParts.length >= 3) {
      const candidateArtist = dashParts[1].trim();
      const candidateTitle = dashParts.slice(2).join(' - ').trim();
      if (!UNTITLED_OR_NUMBERED_RE.test(candidateArtist)) {
        artist = candidateArtist;
      }
      if (candidateTitle) title = candidateTitle;
    } else if (!/^\d{1,3}$/.test(first) && !UNTITLED_OR_NUMBERED_RE.test(first)) {
      artist = first;
      title = dashParts.slice(1).join(' - ').trim() || title;
    }
  }

  // Normalize Various Artists variants cleanly
  if (VARIOUS_FOLDER_RE.test(artist)) {
    artist = 'Various Artists';
    isVarious = true;
  }

  // Friendly fallback title for purely numbered/untitled tracks so they stay identifiable
  if (isPureNumberOrUntitled) {
    const cleanNum = stem.replace(/^0+(?=\d)/, '');
    const contextLabel = !GENERIC_ROOT_FOLDERS.test(rawFolderAlbum) ? rawFolderAlbum : '';
    title = /^\d+$/.test(stem)
      ? contextLabel
        ? `Track ${cleanNum} (${contextLabel})`
        : `Track ${cleanNum}`
      : contextLabel && !stem.toLowerCase().includes(contextLabel.toLowerCase())
        ? `${stem} (${contextLabel})`
        : stem;
    if (artist === 'Unknown Artist') {
      artist = contextLabel && !VARIOUS_FOLDER_RE.test(contextLabel) ? contextLabel : 'Untitled / Numbered';
    }
  }

  // Strict folder-only genre detection — NEVER bleed keywords from song titles or artist names
  const folderGenre = mediaKind === 'music' ? inferGenreFromFolderPath(relPath) : null;
  const inferredYear = extractYearFromText(rawFolderAlbum) ?? extractYearFromText(relPath);

  return {
    title,
    artist,
    album: rawFolderAlbum,
    genre: folderGenre ?? undefined,
    genreSource: folderGenre ? 'folder' : undefined,
    releaseYear: inferredYear,
    createdAt: inferredYear ? Date.UTC(inferredYear, 0, 1) : undefined,
    format,
    mediaKind,
    isUntitledOrNumbered: isPureNumberOrUntitled,
    isVariousArtists: isVarious || artist === 'Various Artists',
  };
}

export class LocalFileProvider implements MusicSourceProvider {
  readonly descriptor: SourceDescriptor = {
    id: 'local',
    name: 'Local Library',
    category: 'local',
    description:
      'Import and play audio, video, and image files directly from disk without copying or displacing existing items.',
    protocol: 'File API / IndexedDB / Tauri FS',
    capabilities: [
      'Audio, Video & Images',
      'Zero File Copy',
      'Duplicate-Safe Multi-Add',
      'Persists on Restart',
    ],
    desktopProxyRequired: false,
  };

  private static readonly MAX_IMAGE_OBJECT_URLS = 48;

  private files = new Map<string, File>();
  private handles = new Map<string, ReadOnlyFileHandle>();
  private imageObjectUrls = new Map<string, string>();
  private trackFolderKeys = new Map<string, string>();
  private folderHandles = new Map<string, ReadOnlyDirectoryHandle>();
  /** Best cover image file/handle discovered per normalized folder path */
  private folderCoverFiles = new Map<string, { score: number; file: File }>();
  private folderCoverHandles = new Map<string, { score: number; handle: ReadOnlyFileHandle }>();
  private tracks: Track[] = [];
  private trackIds = new Set<string>();
  /** Content/path fingerprints to prevent duplicate copies when re-adding files or folders */
  private fileFingerprints = new Set<string>();
  private hydrated = false;
  private onMetadataUpdatedCb: (() => void) | null = null;
  private enrichmentGen = 0;
  private inFlightFolderCrawls = new Map<string, Promise<string | null>>();
  private emptyFolderCrawls = new Set<string>();
  private periodicWebCrawledAlbums = new Set<string>();
  private periodicCrawlTimer: number | null = null;
  private periodicCrawlKickoffTimer: number | null = null;
  private periodicCrawlRunning = false;
  private folderLastCrawledAt = new Map<string, number>();
  private lastFullFolderRescanAt = 0;
  private inFlightFolderRescan: Promise<{
    rescanned: boolean;
    addedCount: number;
    repairedCount: number;
  }> | null = null;

  private cacheImageObjectUrl(id: string, url: string): string {
    const existing = this.imageObjectUrls.get(id);
    if (existing && existing !== url) {
      URL.revokeObjectURL(existing);
      this.imageObjectUrls.delete(id);
    } else if (existing) {
      this.imageObjectUrls.delete(id);
    }
    this.imageObjectUrls.set(id, url);
    while (this.imageObjectUrls.size > LocalFileProvider.MAX_IMAGE_OBJECT_URLS) {
      const oldestKey = this.imageObjectUrls.keys().next().value;
      if (!oldestKey) break;
      const oldestUrl = this.imageObjectUrls.get(oldestKey);
      this.imageObjectUrls.delete(oldestKey);
      if (oldestUrl) {
        URL.revokeObjectURL(oldestUrl);
      }
    }
    return url;
  }

  setOnMetadataUpdated(cb: (() => void) | null): void {
    this.onMetadataUpdatedCb = cb;
  }

  private registerFolderCoverCandidate(
    folderPath: string,
    fileName: string,
    source: { file?: File; handle?: ReadOnlyFileHandle }
  ): void {
    const normFolder = folderPath.trim().toLowerCase();
    if (!normFolder) return;
    const score = scoreFolderCoverFileName(fileName);
    if (source.file) {
      const prev = this.folderCoverFiles.get(normFolder);
      if (!prev || score > prev.score) {
        this.folderCoverFiles.set(normFolder, { score, file: source.file });
      }
    }
    if (source.handle) {
      const prev = this.folderCoverHandles.get(normFolder);
      if (!prev || score > prev.score) {
        this.folderCoverHandles.set(normFolder, { score, handle: source.handle });
      }
    }
  }

  /**
   * Silently resolves a folder cover image Blob for a given folder path without ever
   * triggering browser permission prompts.
   */
  private async resolveFolderCoverBlob(folderPath: string, hint?: string): Promise<Blob | null> {
    const normFolder = folderPath.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '').trim().toLowerCase();
    if (!normFolder) return null;

    const candidateFolders = [normFolder];
    const leafName = normFolder.split('/').pop() || '';
    if (MULTI_DISC_FOLDER_RE.test(leafName)) {
      const parentOfDisc = getParentFolderPath(normFolder).toLowerCase();
      if (parentOfDisc) candidateFolders.push(parentOfDisc);
    }

    for (const folder of candidateFolders) {
      const directFile = this.folderCoverFiles.get(folder);
      if (directFile?.file && directFile.file.size > 0) {
        return directFile.file;
      }

      const directHandle = this.folderCoverHandles.get(folder);
      if (directHandle?.handle) {
        try {
          if (directHandle.handle.queryPermission) {
            const perm = await directHandle.handle.queryPermission({ mode: 'read' });
            if (perm !== 'granted') continue;
          }
          const f = await directHandle.handle.getFile();
          if (f.size > 0) return f;
        } catch {
          // Ignore unreadable handle
        }
      }
    }

    // Fallback: inspect already-imported sibling image tracks in the exact same folder (or disc parent / artwork subfolder)
    let bestImg: { score: number; trackId: string } | null = null;
    for (const candidate of this.tracks) {
      if (candidate.mediaKind !== 'image') continue;
      const candFolder = (
        candidate.sourceOrigin || getParentFolderPath(candidate.localRelativePath)
      )
        .replace(/\\/g, '/')
        .replace(/^\/+|\/+$/g, '')
        .trim()
        .toLowerCase();
      if (!candFolder) continue;
      const isDirectMatch = candidateFolders.includes(candFolder);
      const isArtworkSubfolder =
        candFolder.startsWith(`${normFolder}/`) &&
        ARTWORK_SUBFOLDER_RE.test(candFolder.slice(normFolder.length + 1));
      if (!isDirectMatch && !isArtworkSubfolder) continue;
      const score = scoreFolderCoverFileName(candidate.localFileName || candidate.title, hint);
      if (!bestImg || score > bestImg.score) {
        bestImg = { score, trackId: candidate.id };
      }
    }
    if (!bestImg) return null;

    const siblingFile = this.files.get(bestImg.trackId);
    if (siblingFile && siblingFile.size > 0) return siblingFile;

    const siblingHandle = this.handles.get(bestImg.trackId);
    if (siblingHandle) {
      try {
        if (siblingHandle.queryPermission) {
          const perm = await siblingHandle.queryPermission({ mode: 'read' });
          if (perm !== 'granted') return null;
        }
        const f = await siblingHandle.getFile();
        if (f.size > 0) return f;
      } catch {
        // Ignore
      }
    }
    return null;
  }

  /**
   * Navigates a persisted ReadOnlyDirectoryHandle straight to a local track's folder
   * (plus common artwork subfolders and disc parent folders) and extracts the best cover image.
   * Strictly non-prompting: only reads handles whose read permission is already granted.
   */
  private async crawlLiveDirectoryHandleForTrack(
    track: Track,
    hint?: string
  ): Promise<Blob | null> {
    const rawRel =
      track.localRelativePath ||
      extractLocalRelPathFromTrackId(track.id) ||
      (track.sourceOrigin ? `${track.sourceOrigin}/${track.localFileName || ''}` : '');
    const normRel = rawRel.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
    const segments = normRel.split('/').filter(Boolean);

    const folderKey = this.trackFolderKeys.get(track.id);
    let rootDir = folderKey ? this.folderHandles.get(folderKey) : undefined;
    if (!rootDir && segments.length > 0) {
      const firstLower = segments[0].toLowerCase();
      for (const candidateRoot of this.folderHandles.values()) {
        if (candidateRoot.name.toLowerCase() === firstLower) {
          rootDir = candidateRoot;
          break;
        }
      }
    }
    if (!rootDir && this.folderHandles.size === 1) {
      rootDir = this.folderHandles.values().next().value;
    }
    if (!rootDir) return null;

    try {
      if (typeof rootDir.queryPermission === 'function') {
        const perm = await rootDir.queryPermission({ mode: 'read' });
        if (perm !== 'granted') return null;
      }
    } catch {
      return null;
    }

    // Determine directory path segments below rootDir (exclude rootDir name and leaf filename)
    const dirSegments = segments.length > 1 ? segments.slice(0, -1) : [];
    const startIdx =
      dirSegments.length > 0 && dirSegments[0].toLowerCase() === rootDir.name.toLowerCase() ? 1 : 0;
    const subSegments = dirSegments.slice(startIdx);

    const resolveChildDir = async (
      parent: ReadOnlyDirectoryHandle,
      segName: string
    ): Promise<ReadOnlyDirectoryHandle | null> => {
      if (typeof parent.getDirectoryHandle === 'function') {
        try {
          return await parent.getDirectoryHandle(segName);
        } catch {
          // Fall back to case-insensitive scan below
        }
      }
      try {
        const lower = segName.toLowerCase();
        for await (const entry of parent.values()) {
          if (entry.kind === 'directory' && entry.name.toLowerCase() === lower) {
            return entry;
          }
        }
      } catch {
        // Ignore unreadable directory
      }
      return null;
    };

    let currentDir: ReadOnlyDirectoryHandle = rootDir;
    let parentOfTargetDir: ReadOnlyDirectoryHandle | null = null;
    for (const seg of subSegments) {
      const next = await resolveChildDir(currentDir, seg);
      if (!next) break;
      parentOfTargetDir = currentDir;
      currentDir = next;
    }

    const scanSingleDir = async (
      dir: ReadOnlyDirectoryHandle,
      allowSubfolderScan: boolean
    ): Promise<{ score: number; handle: ReadOnlyFileHandle } | null> => {
      let best: { score: number; handle: ReadOnlyFileHandle } | null = null;
      const artworkSubdirs: ReadOnlyDirectoryHandle[] = [];
      try {
        for await (const entry of dir.values()) {
          if (entry.kind === 'file') {
            if (!LOCAL_IMAGE_EXTS.test(entry.name)) continue;
            const score = scoreFolderCoverFileName(entry.name, hint);
            if (!best || score > best.score) {
              best = { score, handle: entry };
            }
          } else if (allowSubfolderScan && ARTWORK_SUBFOLDER_RE.test(entry.name)) {
            artworkSubdirs.push(entry);
          }
        }
      } catch {
        return best;
      }

      if (!best && artworkSubdirs.length > 0) {
        for (const sub of artworkSubdirs) {
          const subBest = await scanSingleDir(sub, false);
          if (subBest && (!best || subBest.score > best.score)) {
            best = subBest;
          }
        }
      }
      return best;
    };

    let winner = await scanSingleDir(currentDir, true);
    if (!winner && parentOfTargetDir && MULTI_DISC_FOLDER_RE.test(currentDir.name)) {
      winner = await scanSingleDir(parentOfTargetDir, true);
    }

    if (!winner) return null;

    const folderPath = track.sourceOrigin || getParentFolderPath(track.localRelativePath);
    if (folderPath) {
      this.registerFolderCoverCandidate(folderPath, winner.handle.name, { handle: winner.handle });
    }

    try {
      const file = await winner.handle.getFile();
      return file.size > 0 ? file : null;
    } catch {
      return null;
    }
  }

  /**
   * Crawls the chosen local song's folder (and artwork subfolders / disc parent / embedded tags)
   * on demand, caches the cover thumbnail in the dedicated CloudPlay folder, and propagates
   * the artwork to the song and its folder/album siblings immediately.
   */
  async crawlFolderArtworkForTrack(trackOrId: Track | string): Promise<string | null> {
    const id = typeof trackOrId === 'string' ? trackOrId : trackOrId.id;
    const storedTrack = this.tracks.find((t) => t.id === id) ?? (typeof trackOrId === 'string' ? null : trackOrId);
    if (!storedTrack || storedTrack.sourceId !== 'local' || storedTrack.mediaKind === 'image') {
      return null;
    }
    if (storedTrack.artworkUrl) {
      return storedTrack.artworkUrl;
    }

    const cacheKey = getTrackArtworkCacheKey(storedTrack);
    const folderPath = storedTrack.sourceOrigin || getParentFolderPath(storedTrack.localRelativePath);
    const crawlKey = `${cacheKey}::${folderPath.toLowerCase()}`;

    if (this.emptyFolderCrawls.has(crawlKey)) {
      return null;
    }
    const existingPromise = this.inFlightFolderCrawls.get(crawlKey);
    if (existingPromise) {
      return existingPromise;
    }

    const run = (async (): Promise<string | null> => {
      const dirtyRecords: PersistedLocalTrackRecord[] = [];
      const applyAndNotify = (url: string): string => {
        storedTrack.artworkUrl = url;
        storedTrack.artworkCacheKey = cacheKey;
        this.applyArtworkToSiblings(cacheKey, url, dirtyRecords);
        // Also propagate to sibling local tracks in the exact same album & artist
        const normAlbum = (storedTrack.album || '').trim().toLowerCase();
        const normArtist = (storedTrack.artist || '').trim().toLowerCase();
        if (normAlbum && normAlbum !== 'local imports' && normAlbum !== 'singles & loose tracks') {
          for (const sib of this.tracks) {
            if (sib.mediaKind === 'image' || sib.artworkUrl) continue;
            if (
              (sib.album || '').trim().toLowerCase() === normAlbum &&
              (!normArtist || (sib.artist || '').trim().toLowerCase() === normArtist)
            ) {
              sib.artworkUrl = url;
              sib.artworkCacheKey = cacheKey;
              dirtyRecords.push({
                id: sib.id,
                track: { ...sib, artworkUrl: undefined },
                handle: this.handles.get(sib.id),
                file: this.files.get(sib.id),
                folderKey: this.trackFolderKeys.get(sib.id),
              });
            }
          }
        }
        if (dirtyRecords.length > 0) {
          void savePersistedTracks(dirtyRecords);
        }
        this.onMetadataUpdatedCb?.();
        return url;
      };

      // 1. Instant lookup from dedicated CloudPlay artwork cache
      const cachedUrl = await getCloudPlayArtworkUrl(cacheKey);
      if (cachedUrl) {
        return applyAndNotify(cachedUrl);
      }

      const hint =
        storedTrack.album && storedTrack.album !== 'Local Imports'
          ? storedTrack.album
          : storedTrack.title;

      // 2. Check already-indexed folder cover files/handles and sibling imported images
      let rawBlob: Blob | null = folderPath
        ? await this.resolveFolderCoverBlob(folderPath, hint)
        : null;

      // 3. Live crawl of the track's folder via its persisted ReadOnlyDirectoryHandle
      if (!rawBlob) {
        rawBlob = await this.crawlLiveDirectoryHandleForTrack(storedTrack, hint);
      }

      // 4. Native Tauri desktop OS folder crawl when an absolute disk path is known
      if (!rawBlob && isRunningInTauri() && storedTrack.localFilePath) {
        const nativeDataUrl = await crawlNativeLocalFolderImage(storedTrack.localFilePath, hint);
        if (nativeDataUrl) {
          rawBlob = dataUrlToBlob(nativeDataUrl);
        }
      }

      // 5. Fallback: silently extract embedded MP3/FLAC/M4A cover art from the chosen file
      if (!rawBlob) {
        let fileObj = this.files.get(storedTrack.id) ?? null;
        const handle = this.handles.get(storedTrack.id);
        if (!fileObj && handle) {
          try {
            if (!handle.queryPermission || (await handle.queryPermission({ mode: 'read' })) === 'granted') {
              fileObj = await handle.getFile();
            }
          } catch {
            fileObj = null;
          }
        }
        if (fileObj) {
          rawBlob = await readEmbeddedAudioArtwork(fileObj);
        }
      }

      if (!rawBlob) {
        this.emptyFolderCrawls.add(crawlKey);
        return null;
      }

      const savedUrl = await saveCloudPlayArtwork(cacheKey, rawBlob);
      if (!savedUrl) return null;
      return applyAndNotify(savedUrl);
    })();

    this.inFlightFolderCrawls.set(crawlKey, run);
    try {
      return await run;
    } finally {
      this.inFlightFolderCrawls.delete(crawlKey);
    }
  }

  /**
   * Crawls local folder(s) for an image whenever a local album is selected anywhere in the app.
   */
  async crawlFolderArtworkForAlbum(
    artistName: string | null | undefined,
    albumName: string | null | undefined
  ): Promise<string | null> {
    const targetAlbum = (albumName || '').trim().toLowerCase();
    if (!targetAlbum) return null;
    const targetArtist = (artistName || '').trim().toLowerCase();
    const isGenericArtist =
      !targetArtist ||
      targetArtist === 'various artists' ||
      targetArtist === 'various' ||
      targetArtist === 'unknown artist';

    const matchesTrack = (t: Track, strictArtist: boolean) => {
      if (t.mediaKind === 'image') return false;
      const alb = (t.album || 'Singles & Loose Tracks').trim().toLowerCase();
      const orig = (t.sourceOrigin || '').trim().toLowerCase();
      const folderLeaf = orig.split('/').pop() || '';
      const albumHit =
        alb === targetAlbum || orig === targetAlbum || (folderLeaf.length > 0 && folderLeaf === targetAlbum);
      if (!albumHit) return false;
      if (!strictArtist || isGenericArtist) return true;
      const tArtist = (t.artist || '').trim().toLowerCase();
      return tArtist === targetArtist || tArtist.includes(targetArtist) || targetArtist.includes(tArtist);
    };

    let albumTracks = this.tracks.filter((t) => matchesTrack(t, true));
    if (albumTracks.length === 0) {
      albumTracks = this.tracks.filter((t) => matchesTrack(t, false));
    }
    if (albumTracks.length === 0) return null;

    // If any track in this album already has artwork, propagate to any sibling missing artwork
    const existingArt = albumTracks.find((t) => Boolean(t.artworkUrl));
    if (existingArt?.artworkUrl) {
      let updated = false;
      for (const t of albumTracks) {
        if (!t.artworkUrl) {
          t.artworkUrl = existingArt.artworkUrl;
          t.artworkCacheKey = existingArt.artworkCacheKey ?? t.artworkCacheKey;
          updated = true;
        }
      }
      if (updated) this.onMetadataUpdatedCb?.();
      return existingArt.artworkUrl;
    }

    // Try crawling representative tracks from each distinct folder belonging to this album
    const seenFolders = new Set<string>();
    const candidates: Track[] = [];
    for (const t of albumTracks) {
      const folder = (t.sourceOrigin || getParentFolderPath(t.localRelativePath)).toLowerCase();
      if (!seenFolders.has(folder)) {
        seenFolders.add(folder);
        candidates.push(t);
      }
    }
    // Also include up to 2 extra tracks in case the first file had no embedded cover
    for (const t of albumTracks) {
      if (candidates.length >= 4) break;
      if (!candidates.includes(t)) candidates.push(t);
    }

    for (const candidate of candidates) {
      const foundUrl = await this.crawlFolderArtworkForTrack(candidate);
      if (foundUrl) {
        let updated = false;
        for (const t of albumTracks) {
          if (!t.artworkUrl) {
            t.artworkUrl = foundUrl;
            updated = true;
          }
        }
        if (updated) this.onMetadataUpdatedCb?.();
        return foundUrl;
      }
    }

    return null;
  }

  /**
   * Silently crawls local folders for albums belonging to a chosen artist that are missing cover images.
   */
  async crawlFolderArtworkForArtist(artistName: string, maxAlbums = 6): Promise<void> {
    const targetArtist = artistName.trim().toLowerCase();
    if (!targetArtist) return;
    const albumsToCrawl = new Set<string>();
    for (const t of this.tracks) {
      if (t.mediaKind === 'image' || t.artworkUrl) continue;
      if ((t.artist || '').trim().toLowerCase() !== targetArtist) continue;
      const alb = (t.album || t.sourceOrigin || '').trim();
      if (alb) albumsToCrawl.add(alb);
      if (albumsToCrawl.size >= maxAlbums) break;
    }
    for (const alb of albumsToCrawl) {
      await this.crawlFolderArtworkForAlbum(artistName, alb);
    }
  }

  /**
   * Immediately restores cached artwork URLs from the dedicated CloudPlay folder
   * without touching the original local audio files or prompting for permissions.
   */
  private async hydrateCachedArtworkUrls(): Promise<void> {
    const resolvedByKey = new Map<string, string>();
    const checkedKeys = new Set<string>();
    let updated = 0;

    for (const track of this.tracks) {
      if (track.mediaKind !== 'music' || track.artworkUrl) continue;
      const cacheKey = getTrackArtworkCacheKey(track);
      const hit = resolvedByKey.get(cacheKey);
      if (hit) {
        track.artworkUrl = hit;
        track.artworkCacheKey = cacheKey;
        updated += 1;
        continue;
      }
      if (checkedKeys.has(cacheKey)) continue;
      checkedKeys.add(cacheKey);
      const url = await getCloudPlayArtworkUrl(cacheKey);
      if (url) {
        resolvedByKey.set(cacheKey, url);
        track.artworkUrl = url;
        track.artworkCacheKey = cacheKey;
        updated += 1;
      }
    }

    if (updated > 0) {
      this.onMetadataUpdatedCb?.();
    }
  }

  /**
   * Propagates a freshly cached cover URL to all sibling tracks sharing the same cache key.
   */
  private applyArtworkToSiblings(
    cacheKey: string,
    artworkUrl: string,
    dirtyRecords: PersistedLocalTrackRecord[]
  ): number {
    let propagated = 0;
    for (const t of this.tracks) {
      if (t.mediaKind !== 'music') continue;
      if (getTrackArtworkCacheKey(t) !== cacheKey) continue;
      const needsKey = t.artworkCacheKey !== cacheKey;
      const needsUrl = t.artworkUrl !== artworkUrl;
      if (!needsKey && !needsUrl) continue;
      t.artworkUrl = artworkUrl;
      t.artworkCacheKey = cacheKey;
      propagated += 1;
      if (needsKey) {
        dirtyRecords.push({
          id: t.id,
          track: { ...t, artworkUrl: undefined },
          handle: this.handles.get(t.id),
          file: this.files.get(t.id),
          folderKey: this.trackFolderKeys.get(t.id),
        });
      }
    }
    return propagated;
  }

  /**
   * Clears in-memory local artwork URLs on music tracks after the CloudPlay cache is cleared.
   */
  clearCachedArtworkUrls(): void {
    this.emptyFolderCrawls.clear();
    let changed = false;
    for (const t of this.tracks) {
      if (t.mediaKind === 'music' && t.artworkUrl) {
        t.artworkUrl = undefined;
        changed = true;
      }
    }
    if (changed) {
      this.onMetadataUpdatedCb?.();
    }
  }

  /**
   * On-demand silent crawl over all imported/permitted local music files & folders.
   * Extracts embedded MP3/FLAC/M4A cover art and folder images without prompting for
   * permissions and saves thumbnails to the dedicated CloudPlay artwork cache folder.
   */
  async crawlLocalArtworkNow(): Promise<{
    scanned: number;
    cached: number;
    alreadyCached: number;
  }> {
    const musicTargets = this.tracks.filter((t) => t.mediaKind === 'music');
    let scanned = 0;
    let cached = 0;
    let alreadyCached = 0;

    const checkedKeys = new Set<string>();
    const resolvedByKey = new Map<string, string>();
    const dirtyRecords: PersistedLocalTrackRecord[] = [];

    for (let i = 0; i < musicTargets.length; i++) {
      if (i > 0 && i % 10 === 0) {
        await new Promise<void>((resolve) => window.setTimeout(resolve, 16));
      }

      const track = musicTargets[i];
      const cacheKey = getTrackArtworkCacheKey(track);

      if (resolvedByKey.has(cacheKey)) {
        const url = resolvedByKey.get(cacheKey)!;
        if (track.artworkUrl !== url || track.artworkCacheKey !== cacheKey) {
          track.artworkUrl = url;
          track.artworkCacheKey = cacheKey;
        }
        continue;
      }

      if (checkedKeys.has(cacheKey)) continue;
      checkedKeys.add(cacheKey);
      scanned += 1;

      const existingCached = await getCloudPlayArtworkUrl(cacheKey);
      if (existingCached) {
        resolvedByKey.set(cacheKey, existingCached);
        this.applyArtworkToSiblings(cacheKey, existingCached, dirtyRecords);
        alreadyCached += 1;
        continue;
      }

      // 1. Prefer folder cover image (cover.jpg, folder.jpg, front.png, album-name match, etc.)
      const folderPath = track.sourceOrigin || getParentFolderPath(track.localRelativePath);
      const hint = track.album && track.album !== 'Local Imports' ? track.album : track.title;
      let rawArtBlob: Blob | null = folderPath
        ? await this.resolveFolderCoverBlob(folderPath, hint)
        : null;
      if (!rawArtBlob) {
        rawArtBlob = await this.crawlLiveDirectoryHandleForTrack(track, hint);
      }
      if (!rawArtBlob && isRunningInTauri() && track.localFilePath) {
        const nativeDataUrl = await crawlNativeLocalFolderImage(track.localFilePath, hint);
        if (nativeDataUrl) {
          rawArtBlob = dataUrlToBlob(nativeDataUrl);
        }
      }

      // 2. Otherwise inspect embedded MP3/FLAC/M4A cover art silently (no prompts)
      if (!rawArtBlob) {
        let fileObj = this.files.get(track.id) ?? null;
        const handle = this.handles.get(track.id);
        if (!fileObj && handle) {
          try {
            if (handle.queryPermission) {
              const perm = await handle.queryPermission({ mode: 'read' });
              if (perm === 'granted') {
                fileObj = await handle.getFile();
              }
            } else {
              fileObj = await handle.getFile();
            }
          } catch {
            fileObj = null;
          }
        }
        if (fileObj) {
          rawArtBlob = await readEmbeddedAudioArtwork(fileObj);
        }
      }

      if (rawArtBlob) {
        const savedUrl = await saveCloudPlayArtwork(cacheKey, rawArtBlob);
        if (savedUrl) {
          resolvedByKey.set(cacheKey, savedUrl);
          this.applyArtworkToSiblings(cacheKey, savedUrl, dirtyRecords);
          cached += 1;
        }
      }
    }

    if (dirtyRecords.length > 0) {
      void savePersistedTracks(dirtyRecords);
    }
    if (cached > 0 || alreadyCached > 0) {
      this.onMetadataUpdatedCb?.();
    }

    return { scanned, cached, alreadyCached };
  }

  /**
   * Starts a proactive periodic background artwork crawler that targets the ~100 most recent
   * un-imaged albums every 10 minutes automatically (regardless of whether any user search is
   * initiated), checking local folder art, embedded audio art, and public web album covers.
   */
  startPeriodicArtworkCrawler(intervalMs = 600_000): void {
    if (typeof window === 'undefined') return;
    if (this.periodicCrawlKickoffTimer === null) {
      this.periodicCrawlKickoffTimer = window.setTimeout(() => {
        this.periodicCrawlKickoffTimer = null;
        void this.runPeriodicArtworkBatch(100);
      }, 4500);
    }
    if (this.periodicCrawlTimer !== null) return;
    this.periodicCrawlTimer = window.setInterval(() => {
      void this.runPeriodicArtworkBatch(100);
    }, Math.max(60_000, intervalMs));
  }

  stopPeriodicArtworkCrawler(): void {
    if (typeof window === 'undefined') return;
    if (this.periodicCrawlKickoffTimer !== null) {
      window.clearTimeout(this.periodicCrawlKickoffTimer);
      this.periodicCrawlKickoffTimer = null;
    }
    if (this.periodicCrawlTimer !== null) {
      window.clearInterval(this.periodicCrawlTimer);
      this.periodicCrawlTimer = null;
    }
  }

  private async runPeriodicArtworkBatch(maxAlbumsPerTick = 100): Promise<number> {
    if (this.periodicCrawlRunning) return 0;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return 0;
    if (this.tracks.length === 0) return 0;

    // Group ALL un-imaged local music albums and prioritize the most recently created albums first
    interface AlbumCrawlCandidate {
      albumKey: string;
      crawlKey: string;
      artist: string;
      album: string;
      representative: Track;
      tracks: Track[];
      albumCreatedAt: number;
      latestAddedAt: number;
    }

    const albumMap = new Map<string, AlbumCrawlCandidate>();
    for (const track of this.tracks) {
      if (track.sourceId !== 'local' || track.mediaKind === 'image' || track.artworkUrl) continue;
      const artist = (track.artist || 'Unknown Artist').trim();
      const album = (track.album || 'Singles & Loose Tracks').trim();
      const cacheKey = getTrackArtworkCacheKey(track);
      const folderPath = track.sourceOrigin || getParentFolderPath(track.localRelativePath);
      const crawlKey = `${cacheKey}::${folderPath.toLowerCase()}`;
      const albumKey = normalizeAlbumArtKey(artist, album);
      const groupKey = `${albumKey}::${folderPath.toLowerCase()}`;
      if (this.emptyFolderCrawls.has(crawlKey) && this.periodicWebCrawledAlbums.has(albumKey)) {
        continue;
      }
      const createdTs = getTrackCreationTimestamp(track);
      const addedTs = track.addedAt ?? track.fileModifiedAt ?? 0;
      const existing = albumMap.get(groupKey);
      if (!existing) {
        albumMap.set(groupKey, {
          albumKey,
          crawlKey,
          artist,
          album,
          representative: track,
          tracks: [track],
          albumCreatedAt: createdTs,
          latestAddedAt: addedTs,
        });
      } else {
        existing.tracks.push(track);
        if (createdTs > existing.albumCreatedAt) {
          existing.albumCreatedAt = createdTs;
          existing.representative = track;
        }
        if (addedTs > existing.latestAddedAt) {
          existing.latestAddedAt = addedTs;
        }
      }
    }

    const targets = Array.from(albumMap.values())
      .sort((a, b) => {
        if (b.albumCreatedAt !== a.albumCreatedAt) return b.albumCreatedAt - a.albumCreatedAt;
        return b.latestAddedAt - a.latestAddedAt;
      })
      .slice(0, maxAlbumsPerTick);

    if (targets.length === 0) return 0;

    this.periodicCrawlRunning = true;
    let found = 0;
    const dirtyRecords: PersistedLocalTrackRecord[] = [];
    try {
      for (let i = 0; i < targets.length; i++) {
        if (typeof document !== 'undefined' && document.visibilityState === 'hidden') break;
        const candidate = targets[i];
        let resolvedUrl: string | null = null;

        // 1. Instant cached web album artwork check
        const cachedWeb = getCachedWebAlbumArtwork(candidate.artist, candidate.album);
        if (cachedWeb) {
          resolvedUrl = cachedWeb;
        }

        // 2. Local folder / Tauri OS / embedded audio artwork crawl (strictly zero-prompt)
        if (!resolvedUrl && !this.emptyFolderCrawls.has(candidate.crawlKey)) {
          resolvedUrl = await this.crawlFolderArtworkForTrack(candidate.representative);
        }

        // 3. Public web album artwork fallback (paced gently so we never spam external APIs)
        if (!resolvedUrl && !this.periodicWebCrawledAlbums.has(candidate.albumKey)) {
          this.periodicWebCrawledAlbums.add(candidate.albumKey);
          resolvedUrl = await fetchAlbumArtworkFromWeb(candidate.artist, candidate.album);
          if (i + 1 < targets.length) {
            await new Promise<void>((resolve) => window.setTimeout(resolve, 260));
          }
        } else if (i + 1 < targets.length) {
          await new Promise<void>((resolve) => window.setTimeout(resolve, 24));
        }

        if (resolvedUrl) {
          found += 1;
          for (const sib of candidate.tracks) {
            if (sib.artworkUrl) continue;
            sib.artworkUrl = resolvedUrl;
            dirtyRecords.push({
              id: sib.id,
              track: { ...sib, artworkUrl: resolvedUrl.startsWith('blob:') ? undefined : resolvedUrl },
              handle: this.handles.get(sib.id),
              file: this.files.get(sib.id),
              folderKey: this.trackFolderKeys.get(sib.id),
            });
          }
          if (found % 6 === 0) {
            if (dirtyRecords.length > 0) {
              void savePersistedTracks(dirtyRecords.splice(0, dirtyRecords.length));
            }
            this.onMetadataUpdatedCb?.();
          }
        }
      }

      if (dirtyRecords.length > 0) {
        void savePersistedTracks(dirtyRecords);
      }
      if (found > 0) {
        this.onMetadataUpdatedCb?.();
      }
    } finally {
      this.periodicCrawlRunning = false;
    }
    return found;
  }

  /**
   * Non-blocking background pass that reads embedded ID3/MP4/FLAC tags AND silently crawls
   * embedded + folder cover artwork from local audio files/handles (never prompting for
   * permissions), caching thumbnails into the dedicated CloudPlay folder for instant retrieval.
   */
  private enrichTracksInBackground(targets: Track[]): void {
    const musicTargets = targets.filter(
      (t) =>
        t.mediaKind === 'music' &&
        (!t.artworkUrl ||
          !t.createdAt ||
          t.genreSource !== 'tag' ||
          t.isUntitledOrNumbered ||
          t.artist === 'Unknown Artist' ||
          t.artist === 'Untitled / Numbered')
    );
    if (musicTargets.length === 0) return;

    const gen = ++this.enrichmentGen;
    void (async () => {
      // Let initial render & WebView2 startup settle before background tag & art I/O
      await new Promise<void>((resolve) => window.setTimeout(resolve, 1200));
      if (this.enrichmentGen !== gen) return;

      const BATCH_PERSIST_SIZE = 32;
      const dirtyRecords: PersistedLocalTrackRecord[] = [];
      const checkedArtKeys = new Set<string>();
      const resolvedArtByKey = new Map<string, string>();
      let totalChanged = 0;

      for (let i = 0; i < musicTargets.length; i++) {
        if (this.enrichmentGen !== gen) return;
        if (i > 0 && i % 10 === 0) {
          if (dirtyRecords.length >= BATCH_PERSIST_SIZE) {
            void savePersistedTracks(dirtyRecords.splice(0, dirtyRecords.length));
            this.onMetadataUpdatedCb?.();
          }
          await new Promise<void>((resolve) => window.setTimeout(resolve, 35));
        }

        const track = musicTargets[i];
        const needsTags =
          !track.createdAt ||
          track.genreSource !== 'tag' ||
          track.isUntitledOrNumbered ||
          track.artist === 'Unknown Artist' ||
          track.artist === 'Untitled / Numbered';

        // Step A: Fast zero-disk-I/O check against the dedicated CloudPlay artwork cache
        const initialCacheKey = getTrackArtworkCacheKey(track);
        if (!track.artworkUrl) {
          const memHit = resolvedArtByKey.get(initialCacheKey);
          if (memHit) {
            track.artworkUrl = memHit;
            track.artworkCacheKey = initialCacheKey;
            totalChanged += 1;
          } else if (!checkedArtKeys.has(initialCacheKey)) {
            const cachedUrl = await getCloudPlayArtworkUrl(initialCacheKey);
            if (cachedUrl) {
              checkedArtKeys.add(initialCacheKey);
              resolvedArtByKey.set(initialCacheKey, cachedUrl);
              this.applyArtworkToSiblings(initialCacheKey, cachedUrl, dirtyRecords);
              totalChanged += 1;
            }
          }
        }

        const stillNeedsArt = !track.artworkUrl && !checkedArtKeys.has(initialCacheKey);
        if (!needsTags && !stillNeedsArt) continue;

        let changed = false;

        // Step B: If artwork is still missing, try folder cover image before opening audio file
        if (stillNeedsArt) {
          const folderPath = track.sourceOrigin || getParentFolderPath(track.localRelativePath);
          if (folderPath) {
            const folderBlob = await this.resolveFolderCoverBlob(folderPath);
            if (folderBlob) {
              checkedArtKeys.add(initialCacheKey);
              const savedUrl = await saveCloudPlayArtwork(initialCacheKey, folderBlob);
              if (savedUrl) {
                resolvedArtByKey.set(initialCacheKey, savedUrl);
                this.applyArtworkToSiblings(initialCacheKey, savedUrl, dirtyRecords);
                totalChanged += 1;
              }
            }
          }
        }

        const needsAudioRead = needsTags || (!track.artworkUrl && !checkedArtKeys.has(initialCacheKey));
        if (!needsAudioRead) continue;

        let fileObj = this.files.get(track.id) ?? null;
        const handle = this.handles.get(track.id);
        if (!fileObj && handle) {
          try {
            // Only read when permission is already granted; never trigger a browser prompt
            if (handle.queryPermission) {
              const perm = await handle.queryPermission({ mode: 'read' });
              if (perm !== 'granted') continue;
            }
            fileObj = await handle.getFile();
          } catch {
            continue;
          }
        }
        if (!fileObj) continue;

        if (needsTags) {
          const tags = await readEmbeddedAudioTags(fileObj);
          if (tags.title && (track.isUntitledOrNumbered || /^track\s+\d+/i.test(track.title))) {
            track.title = tags.title;
            track.isUntitledOrNumbered = isUntitledOrNumberedTrack(track);
            changed = true;
          }
          if (
            tags.artist &&
            (track.artist === 'Unknown Artist' ||
              track.artist === 'Untitled / Numbered' ||
              track.artist === 'Local Imports')
          ) {
            track.artist = tags.artist;
            changed = true;
          }
          if (tags.album && (track.album === 'Local Imports' || !track.album)) {
            track.album = tags.album;
            changed = true;
          }
          if (tags.genre) {
            track.genre = tags.genre;
            track.genreSource = 'tag';
            changed = true;
          }
          if (tags.year && track.releaseYear !== tags.year) {
            track.releaseYear = tags.year;
            changed = true;
          }
          if (tags.createdAt && track.createdAt !== tags.createdAt) {
            track.createdAt = tags.createdAt;
            changed = true;
          }
          if (!track.fileModifiedAt && fileObj.lastModified) {
            track.fileModifiedAt = fileObj.lastModified;
            changed = true;
          }
        }

        // Step C: Silently extract embedded MP3/FLAC/M4A album artwork into CloudPlay cache
        const finalCacheKey = getTrackArtworkCacheKey(track);
        if (!track.artworkUrl && !checkedArtKeys.has(finalCacheKey)) {
          checkedArtKeys.add(finalCacheKey);
          const embeddedArt = await readEmbeddedAudioArtwork(fileObj);
          if (embeddedArt) {
            const savedUrl = await saveCloudPlayArtwork(finalCacheKey, embeddedArt);
            if (savedUrl) {
              resolvedArtByKey.set(finalCacheKey, savedUrl);
              track.artworkUrl = savedUrl;
              track.artworkCacheKey = finalCacheKey;
              this.applyArtworkToSiblings(finalCacheKey, savedUrl, dirtyRecords);
              changed = true;
            }
          }
        }

        if (changed) {
          totalChanged += 1;
          const folderKey = this.trackFolderKeys.get(track.id);
          dirtyRecords.push({
            id: track.id,
            track: { ...track, artworkUrl: undefined },
            handle,
            file: this.files.get(track.id),
            folderKey,
          });
        }
      }

      if (this.enrichmentGen !== gen) return;
      if (dirtyRecords.length > 0) {
        void savePersistedTracks(dirtyRecords);
      }
      if (totalChanged > 0) {
        this.onMetadataUpdatedCb?.();
      }
    })();
  }

  private makeFingerprint(
    name: string,
    size?: number,
    lastModified?: number,
    relPath?: string
  ): string {
    const normName = name.trim().toLowerCase();
    if (typeof size === 'number' && size > 0 && typeof lastModified === 'number' && lastModified > 0) {
      return `sig:${normName}:${size}:${lastModified}`;
    }
    if (relPath && relPath.trim()) {
      return `path:${relPath.replace(/\\/g, '/').trim().toLowerCase()}`;
    }
    return `name:${normName}`;
  }

  authState(): SourceAuthState {
    return 'connected';
  }

  async authenticate(): Promise<boolean> {
    return true;
  }

  disconnect(): void {
    this.stopPeriodicArtworkCrawler();
    for (const url of this.imageObjectUrls.values()) {
      URL.revokeObjectURL(url);
    }
    this.imageObjectUrls.clear();
    this.files.clear();
    this.handles.clear();
    this.trackFolderKeys.clear();
    this.folderHandles.clear();
    this.folderCoverFiles.clear();
    this.folderCoverHandles.clear();
    this.emptyFolderCrawls.clear();
    this.inFlightFolderCrawls.clear();
    this.folderLastCrawledAt.clear();
    this.lastFullFolderRescanAt = 0;
    this.inFlightFolderRescan = null;
    this.tracks = [];
    this.trackIds.clear();
    this.fileFingerprints.clear();
    void clearPersistedLocalLibrary();
  }

  /**
   * Restores previously linked local files and folder handles from IndexedDB on app startup.
   */
  async hydrateFromStorage(): Promise<{ trackCount: number; folderCount: number }> {
    if (this.hydrated) {
      return { trackCount: this.tracks.length, folderCount: this.folderHandles.size };
    }
    this.hydrated = true;

    const { tracks, folders } = await loadPersistedLocalLibrary();
    for (const folder of folders) {
      this.folderHandles.set(folder.key, folder.handle);
    }

    let restored = 0;
    for (const rec of tracks) {
      if (this.trackIds.has(rec.id)) continue;
      if (!rec.handle && !rec.file) continue;
      const storedName = rec.handle?.name || rec.file?.name || rec.track.localFileName || rec.track.title || '';
      if (storedName.startsWith('._')) continue;

      // Backfill enriched metadata on tracks saved from earlier versions
      const extHint = rec.track.format ? `.${rec.track.format}` : '';
      const inferredKind: 'music' | 'video' | 'image' =
        rec.track.mediaKind ??
        (LOCAL_IMAGE_EXTS.test(extHint)
          ? 'image'
          : LOCAL_VIDEO_EXTS.test(extHint)
            ? 'video'
            : 'music');
      // Avoid eager URL.createObjectURL for every persisted image at startup (reduces WebView2 BlobStorage RAM);
      // local image URLs resolve lazily through resolveImageUrl() with bounded LRU eviction.
      const artworkUrl =
        rec.track.artworkUrl && !rec.track.artworkUrl.startsWith('blob:')
          ? rec.track.artworkUrl
          : undefined;
      // Re-verify genre cleanly on hydration so legacy keyword-bled genres are purified
      let cleanGenre: string | undefined;
      let cleanGenreSource: 'tag' | 'folder' | 'provider' | undefined = rec.track.genreSource;
      if (inferredKind === 'music') {
        if (rec.track.genreSource === 'tag') {
          cleanGenre = normalizeGenreTag(rec.track.genre) ?? undefined;
        } else {
          const relPath = extractLocalRelPathFromTrackId(rec.id);
          const folderGenre = relPath ? inferGenreFromFolderPath(relPath) : null;
          cleanGenre = folderGenre ?? undefined;
          cleanGenreSource = folderGenre ? 'folder' : undefined;
        }
      }

      const track: Track = {
        ...rec.track,
        mediaKind: inferredKind,
        artworkUrl,
        genre: cleanGenre,
        genreSource: cleanGenreSource,
        isVariousArtists: rec.track.isVariousArtists ?? VARIOUS_FOLDER_RE.test(rec.track.artist),
        isUntitledOrNumbered:
          rec.track.isUntitledOrNumbered ??
          isUntitledOrNumberedTrack({
            title: rec.track.title,
            artist: rec.track.artist,
            isUntitledOrNumbered: rec.track.isUntitledOrNumbered,
          }),
      };

      this.trackIds.add(rec.id);
      if (rec.file) {
        this.fileFingerprints.add(this.makeFingerprint(rec.file.name, rec.file.size, rec.file.lastModified));
      } else if (rec.handle) {
        const storedRelPath =
          rec.track.localRelativePath || extractLocalRelPathFromTrackId(rec.id) || undefined;
        this.fileFingerprints.add(this.makeFingerprint(rec.handle.name, undefined, undefined, storedRelPath));
      }
      this.tracks.push(track);
      if (rec.handle) this.handles.set(rec.id, rec.handle);
      if (rec.file) this.files.set(rec.id, rec.file);
      if (rec.folderKey) this.trackFolderKeys.set(rec.id, rec.folderKey);
      restored += 1;
    }

    if (this.tracks.length > 0) {
      // 1. Instantly hydrate cached artwork from the dedicated CloudPlay folder (zero prompts)
      void this.hydrateCachedArtworkUrls();
      // 2. Silently crawl any remaining un-cached local artwork & tags in paced batches
      this.enrichTracksInBackground([...this.tracks]);
      // 3. Keep a gentle periodic artwork crawler running so imagery fills in automatically over time
      this.startPeriodicArtworkCrawler();
    }

    return { trackCount: restored, folderCount: folders.length };
  }

  addFiles(fileList: FileList | File[]): { added: Track[]; skippedDuplicates: number } {
    const added: Track[] = [];
    let skippedDuplicates = 0;
    const toPersist: PersistedLocalTrackRecord[] = [];
    const arr = Array.from(fileList);
    const now = Date.now();

    for (const file of arr) {
      if (file.name.startsWith('._')) continue;
      const isMedia =
        file.type.startsWith('audio/') ||
        file.type.startsWith('video/') ||
        file.type.startsWith('image/') ||
        LOCAL_MEDIA_EXTS.test(file.name);
      if (!isMedia) continue;

      const relPath = (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
      const nativePath =
        typeof (file as File & { path?: string }).path === 'string'
          ? (file as File & { path?: string }).path?.trim() || undefined
          : undefined;
      const id = `local:${relPath}:${file.size}:${file.lastModified}`;
      const fp = this.makeFingerprint(file.name, file.size, file.lastModified);

      if (this.trackIds.has(id) || this.fileFingerprints.has(fp)) {
        skippedDuplicates += 1;
        continue;
      }

      const meta = parseLocalAudioPath(relPath, file.name, file.type);
      if (meta.mediaKind === 'image') {
        const parentFolder = getParentFolderPath(relPath);
        if (parentFolder) {
          this.registerFolderCoverCandidate(parentFolder, file.name, { file });
        }
      }
      this.files.set(id, file);
      this.trackIds.add(id);
      this.fileFingerprints.add(fp);

      let artworkUrl: string | undefined;
      if (meta.mediaKind === 'image' && this.imageObjectUrls.size < LocalFileProvider.MAX_IMAGE_OBJECT_URLS) {
        artworkUrl = this.cacheImageObjectUrl(id, URL.createObjectURL(file));
      }

      const track: Track = {
        id,
        sourceId: this.descriptor.id,
        sourceName: this.descriptor.name,
        title: meta.title,
        artist: meta.artist,
        album: meta.album,
        genre: meta.genre,
        genreSource: meta.genreSource,
        format: meta.format,
        mediaKind: meta.mediaKind,
        artworkUrl,
        addedAt: now,
        fileModifiedAt: file.lastModified || now,
        releaseYear: meta.releaseYear,
        createdAt: meta.createdAt,
        isUntitledOrNumbered: meta.isUntitledOrNumbered,
        isVariousArtists: meta.isVariousArtists,
        localFilePath: nativePath,
        localRelativePath: relPath,
        localFileName: file.name,
        localFileSize: file.size || undefined,
        localMimeType: file.type || undefined,
        sourceOrigin: relPath.includes('/') ? relPath.slice(0, relPath.lastIndexOf('/')) : undefined,
      };
      this.tracks.push(track);
      added.push(track);
      toPersist.push({ id, track: { ...track, artworkUrl: undefined }, file });
    }

    if (toPersist.length > 0) {
      void savePersistedTracks(toPersist);
    }
    if (added.length > 0) {
      this.emptyFolderCrawls.clear();
      this.periodicWebCrawledAlbums.clear();
      // Enrich embedded ID3 / MP4 / FLAC tags sequentially in paced batches to prevent parallel ArrayBuffer spikes
      this.enrichTracksInBackground(added);
      this.startPeriodicArtworkCrawler();
    }
    return { added, skippedDuplicates };
  }

  /**
   * Adds multiple FileSystemFileHandles picked via showOpenFilePicker (zero file copying,
   * appends cleanly without displacing existing tracks, and deduplicates by file size + modified time).
   */
  async addFileHandles(
    fileHandles: ReadOnlyFileHandle[]
  ): Promise<{ added: Track[]; skippedDuplicates: number }> {
    const added: Track[] = [];
    let skippedDuplicates = 0;
    const toPersist: PersistedLocalTrackRecord[] = [];
    const now = Date.now();

    for (const handle of fileHandles) {
      if (handle.name.startsWith('._')) continue;
      if (!LOCAL_MEDIA_EXTS.test(handle.name)) continue;

      // Read lightweight metadata (size + lastModified) without copying audio bytes
      let size = 0;
      let lastModified = 0;
      let fileObj: File | null = null;
      try {
        fileObj = await handle.getFile();
        size = fileObj.size;
        lastModified = fileObj.lastModified;
      } catch {
        // Fallback to handle name only if metadata cannot be read immediately
      }

      const id =
        size > 0
          ? `local-file-handle:${handle.name}:${size}:${lastModified}`
          : `local-file-handle:${handle.name}`;
      const fp = this.makeFingerprint(handle.name, size, lastModified);

      if (this.trackIds.has(id) || this.fileFingerprints.has(fp)) {
        skippedDuplicates += 1;
        continue;
      }

      const meta = parseLocalAudioPath(handle.name, handle.name, fileObj?.type ?? '');
      const embedded = fileObj && meta.mediaKind === 'music' ? await readEmbeddedAudioTags(fileObj) : {};
      const resolvedTitle = embedded.title || meta.title;
      const resolvedArtist =
        embedded.artist ||
        (meta.artist !== 'Unknown Artist' && meta.artist !== 'Untitled / Numbered' ? meta.artist : meta.artist);
      const resolvedAlbum = embedded.album || meta.album;
      const resolvedGenre = embedded.genre ?? meta.genre;
      const resolvedGenreSource: 'tag' | 'folder' | undefined = embedded.genre
        ? 'tag'
        : meta.genreSource;
      const resolvedUntitled = isUntitledOrNumberedTrack({
        title: resolvedTitle,
        artist: resolvedArtist,
        isUntitledOrNumbered: embedded.title ? false : meta.isUntitledOrNumbered,
      });

      this.handles.set(id, handle);
      this.trackIds.add(id);
      this.fileFingerprints.add(fp);

      let artworkUrl: string | undefined;
      if (
        meta.mediaKind === 'image' &&
        fileObj &&
        this.imageObjectUrls.size < LocalFileProvider.MAX_IMAGE_OBJECT_URLS
      ) {
        artworkUrl = this.cacheImageObjectUrl(id, URL.createObjectURL(fileObj));
      }

      const nativePath =
        fileObj && typeof (fileObj as File & { path?: string }).path === 'string'
          ? (fileObj as File & { path?: string }).path?.trim() || undefined
          : undefined;

      const track: Track = {
        id,
        sourceId: this.descriptor.id,
        sourceName: this.descriptor.name,
        title: resolvedTitle,
        artist: resolvedArtist,
        album: resolvedAlbum,
        genre: resolvedGenre,
        genreSource: resolvedGenreSource,
        format: meta.format,
        mediaKind: meta.mediaKind,
        artworkUrl,
        addedAt: now,
        fileModifiedAt: lastModified || now,
        releaseYear: embedded.year ?? meta.releaseYear,
        createdAt: embedded.createdAt ?? meta.createdAt,
        isUntitledOrNumbered: resolvedUntitled,
        isVariousArtists: meta.isVariousArtists,
        localFilePath: nativePath,
        localRelativePath: handle.name,
        localFileName: handle.name,
        localFileSize: size || undefined,
        localMimeType: fileObj?.type || undefined,
      };
      this.tracks.push(track);
      added.push(track);
      toPersist.push({ id, track: { ...track, artworkUrl: undefined }, handle });
    }

    if (toPersist.length > 0) {
      void savePersistedTracks(toPersist);
    }
    if (added.length > 0) {
      this.emptyFolderCrawls.clear();
      this.periodicWebCrawledAlbums.clear();
      this.enrichTracksInBackground(added);
      this.startPeriodicArtworkCrawler();
    }
    return { added, skippedDuplicates };
  }

  private async resolveFolderKey(rootDir: ReadOnlyDirectoryHandle): Promise<string> {
    const baseKey = `folder:${rootDir.name}`;
    const existing = this.folderHandles.get(baseKey);
    if (!existing) return baseKey;
    if (typeof existing.isSameEntry === 'function') {
      try {
        if (await existing.isSameEntry(rootDir)) return baseKey;
      } catch {
        // Fall through to check other entries
      }
      for (const [k, handle] of this.folderHandles.entries()) {
        if (k === baseKey || typeof handle.isSameEntry !== 'function') continue;
        try {
          if (await handle.isSameEntry(rootDir)) return k;
        } catch {
          // Ignore
        }
      }
      // Different folder with the same leaf name: preserve both handles without overwriting
      let suffix = 2;
      while (this.folderHandles.has(`${baseKey}#${suffix}`)) {
        suffix += 1;
      }
      return `${baseKey}#${suffix}`;
    }
    return baseKey;
  }

  /**
   * Resiliently walks a ReadOnlyDirectoryHandle with per-directory error isolation so a single
   * locked or unreadable subfolder never aborts the scan or drops subsequent albums/tracks.
   * Also repairs missing file handles on previously persisted tracks when re-crawling.
   */
  private async scanDirectoryHandle(
    rootDir: ReadOnlyDirectoryHandle,
    folderKey: string,
    options?: {
      onProgress?: (stats: { scannedFiles: number; addedTracks: number }) => void;
      repairExisting?: boolean;
    }
  ): Promise<{ added: Track[]; repairedCount: number; scannedFiles: number }> {
    const added: Track[] = [];
    const toPersist: PersistedLocalTrackRecord[] = [];
    const now = Date.now();
    let scannedFiles = 0;
    let repairedCount = 0;
    let opsSinceYield = 0;
    const FLUSH_BATCH = 250;

    const flushPersistBatch = () => {
      if (toPersist.length > 0) {
        void savePersistedTracks(toPersist.splice(0, toPersist.length));
      }
    };

    const walk = async (dir: ReadOnlyDirectoryHandle, prefix: string): Promise<void> => {
      let iter: AsyncIterator<ReadOnlyFileHandle | ReadOnlyDirectoryHandle> | null = null;
      try {
        iter = dir.values()[Symbol.asyncIterator]();
      } catch (err) {
        console.warn('[CloudPlay] Skipping unreadable folder during scan:', prefix, err);
        return;
      }

      while (true) {
        let step: IteratorResult<ReadOnlyFileHandle | ReadOnlyDirectoryHandle>;
        try {
          step = await iter.next();
        } catch (err) {
          console.warn('[CloudPlay] Folder iteration interrupted; continuing remaining folders:', prefix, err);
          break;
        }
        if (step.done) break;
        const entry = step.value;

        opsSinceYield += 1;
        if (opsSinceYield >= 120) {
          opsSinceYield = 0;
          options?.onProgress?.({ scannedFiles, addedTracks: added.length });
          await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
        }

        const relPath = prefix ? `${prefix}/${entry.name}` : entry.name;
        if (entry.kind === 'directory') {
          if (entry.name.startsWith('.') || /^album artwork$/i.test(entry.name)) continue;
          try {
            await walk(entry, relPath);
          } catch (err) {
            console.warn('[CloudPlay] Skipping subfolder after error:', relPath, err);
          }
          continue;
        }

        scannedFiles += 1;
        if (entry.name.startsWith('._')) continue;
        if (!LOCAL_MEDIA_EXTS.test(entry.name)) continue;

        const id = `local-handle:${relPath}`;
        if (this.trackIds.has(id)) {
          if (options?.repairExisting) {
            const hadHandle = this.handles.has(id);
            const existingTrack = this.tracks.find((t) => t.id === id);
            this.handles.set(id, entry);
            this.trackFolderKeys.set(id, folderKey);
            let repairedTrack = !hadHandle;
            if (existingTrack) {
              if (!existingTrack.localRelativePath) {
                existingTrack.localRelativePath = relPath;
                repairedTrack = true;
              }
              if (!existingTrack.localFileName) {
                existingTrack.localFileName = entry.name;
                repairedTrack = true;
              }
              if (!existingTrack.sourceOrigin && relPath.includes('/')) {
                existingTrack.sourceOrigin = relPath.slice(0, relPath.lastIndexOf('/'));
                repairedTrack = true;
              }
              if (repairedTrack) {
                repairedCount += 1;
                toPersist.push({
                  id,
                  track: { ...existingTrack, artworkUrl: undefined },
                  handle: entry,
                  folderKey,
                });
                if (toPersist.length >= FLUSH_BATCH) flushPersistBatch();
              }
            }
          }
          continue;
        }

        const meta = parseLocalAudioPath(relPath, entry.name);
        if (meta.mediaKind === 'image') {
          const parentFolder = getParentFolderPath(relPath);
          if (parentFolder) {
            this.registerFolderCoverCandidate(parentFolder, entry.name, { handle: entry });
          }
        }
        this.handles.set(id, entry);
        this.trackFolderKeys.set(id, folderKey);
        this.trackIds.add(id);
        this.fileFingerprints.add(this.makeFingerprint(entry.name, undefined, undefined, relPath));

        const track: Track = {
          id,
          sourceId: this.descriptor.id,
          sourceName: this.descriptor.name,
          title: meta.title,
          artist: meta.artist,
          album: meta.album,
          genre: meta.genre,
          genreSource: meta.genreSource,
          format: meta.format,
          mediaKind: meta.mediaKind,
          addedAt: now,
          releaseYear: meta.releaseYear,
          createdAt: meta.createdAt,
          isUntitledOrNumbered: meta.isUntitledOrNumbered,
          isVariousArtists: meta.isVariousArtists,
          localRelativePath: relPath,
          localFileName: entry.name,
          sourceOrigin: relPath.includes('/') ? relPath.slice(0, relPath.lastIndexOf('/')) : rootDir.name,
        };
        this.tracks.push(track);
        added.push(track);
        toPersist.push({ id, track, handle: entry, folderKey });
        if (toPersist.length >= FLUSH_BATCH) {
          flushPersistBatch();
        }
      }
    };

    await walk(rootDir, rootDir.name);
    this.folderLastCrawledAt.set(folderKey, Date.now());
    options?.onProgress?.({ scannedFiles, addedTracks: added.length });
    flushPersistBatch();
    return { added, repairedCount, scannedFiles };
  }

  /**
   * Lazily scans a read-only FileSystemDirectoryHandle in non-blocking batches and persists
   * the folder & file handles in IndexedDB without copying files or displacing existing tracks.
   */
  async addDirectoryHandle(
    rootDir: ReadOnlyDirectoryHandle,
    onProgress?: (stats: { scannedFiles: number; addedTracks: number }) => void
  ): Promise<Track[]> {
    const folderKey = await this.resolveFolderKey(rootDir);
    this.folderHandles.set(folderKey, rootDir);
    void savePersistedFolder({ key: folderKey, name: rootDir.name, handle: rootDir });

    const { added, repairedCount } = await this.scanDirectoryHandle(rootDir, folderKey, {
      onProgress,
      repairExisting: true,
    });
    this.lastFullFolderRescanAt = Date.now();

    if (added.length > 0 || repairedCount > 0) {
      this.emptyFolderCrawls.clear();
      this.periodicWebCrawledAlbums.clear();
      if (added.length > 0) {
        this.enrichTracksInBackground(added);
      }
      this.startPeriodicArtworkCrawler();
      if (repairedCount > 0 && added.length === 0) {
        this.onMetadataUpdatedCb?.();
      }
    }
    return deduplicateTracks(added);
  }

  /**
   * Silently re-crawls persisted local folders (strictly zero-prompt: only folders whose
   * read permission is already granted) when they haven't been crawled within `cooldownMs`.
   * Discovers newly added or previously missed files and repairs stale file handles.
   */
  async rescanPersistedFoldersIfStale(options?: {
    cooldownMs?: number;
    force?: boolean;
  }): Promise<{ rescanned: boolean; addedCount: number; repairedCount: number }> {
    if (this.folderHandles.size === 0) {
      return { rescanned: false, addedCount: 0, repairedCount: 0 };
    }
    if (this.inFlightFolderRescan) {
      return this.inFlightFolderRescan;
    }

    const cooldownMs = options?.cooldownMs ?? 180_000;
    const force = Boolean(options?.force);
    const now = Date.now();
    if (!force && this.lastFullFolderRescanAt > 0 && now - this.lastFullFolderRescanAt < cooldownMs) {
      return { rescanned: false, addedCount: 0, repairedCount: 0 };
    }

    const run = (async () => {
      let rescanned = false;
      const allAdded: Track[] = [];
      let totalRepaired = 0;

      for (const [folderKey, rootDir] of this.folderHandles.entries()) {
        const lastAt = this.folderLastCrawledAt.get(folderKey) ?? 0;
        if (!force && lastAt > 0 && Date.now() - lastAt < cooldownMs) {
          continue;
        }
        try {
          if (typeof rootDir.queryPermission === 'function') {
            const perm = await rootDir.queryPermission({ mode: 'read' });
            if (perm !== 'granted') continue;
          }
        } catch {
          continue;
        }

        rescanned = true;
        const { added, repairedCount } = await this.scanDirectoryHandle(rootDir, folderKey, {
          repairExisting: true,
        });
        if (added.length > 0) allAdded.push(...added);
        totalRepaired += repairedCount;
      }

      if (rescanned) {
        this.lastFullFolderRescanAt = Date.now();
      }
      if (allAdded.length > 0 || totalRepaired > 0) {
        this.emptyFolderCrawls.clear();
        this.periodicWebCrawledAlbums.clear();
        if (allAdded.length > 0) {
          this.enrichTracksInBackground(allAdded);
        }
        this.onMetadataUpdatedCb?.();
      }

      return {
        rescanned,
        addedCount: allAdded.length,
        repairedCount: totalRepaired,
      };
    })();

    this.inFlightFolderRescan = run;
    try {
      return await run;
    } finally {
      this.inFlightFolderRescan = null;
    }
  }

  async listTracks(): Promise<Track[]> {
    return deduplicateTracks(this.tracks);
  }

  async search(query: string): Promise<Track[]> {
    return searchTracksSmart(deduplicateTracks(this.tracks), query, 500);
  }

  private async ensureHandleReadPermission(
    trackId: string,
    fileHandle: ReadOnlyFileHandle
  ): Promise<void> {
    // Prefer requesting read permission on the parent folder handle once so every song in the folder unlocks together
    const folderKey = this.trackFolderKeys.get(trackId);
    const parentHandle = folderKey ? this.folderHandles.get(folderKey) : undefined;
    const target = parentHandle ?? fileHandle;

    if (typeof target.queryPermission === 'function') {
      const state = await target.queryPermission({ mode: 'read' });
      if (state === 'granted') return;
      if (typeof target.requestPermission === 'function') {
        const next = await target.requestPermission({ mode: 'read' });
        if (next !== 'granted') {
          throw new Error('Read permission was declined for this local music folder.');
        }
        // Newly granted folder permission unlocks sibling artwork crawling on the next periodic sweep!
        this.emptyFolderCrawls.clear();
        this.startPeriodicArtworkCrawler();
      }
    }
  }

  async resolveImageUrl(track: Track): Promise<string | null> {
    if (track.artworkUrl && !track.artworkUrl.startsWith('blob:')) return track.artworkUrl;
    const cached = this.imageObjectUrls.get(track.id);
    if (cached) {
      // Refresh LRU recency
      this.imageObjectUrls.delete(track.id);
      this.imageObjectUrls.set(track.id, cached);
      return cached;
    }
    if (track.streamHint && /^https?:\/\//i.test(track.streamHint)) return track.streamHint;
    try {
      const res = await this.getStreamUrl(track);
      return this.cacheImageObjectUrl(track.id, res.url);
    } catch {
      return null;
    }
  }

  /**
   * Attempts to re-locate a local file handle inside persisted ReadOnlyDirectoryHandles
   * when an individual file handle is missing or went stale (e.g. restored session or moved folder).
   */
  private async relocateFileHandleFromFolders(
    track: Track,
    allowPermissionRequest: boolean
  ): Promise<ReadOnlyFileHandle | null> {
    if (this.folderHandles.size === 0) return null;

    const rawRel =
      track.localRelativePath ||
      extractLocalRelPathFromTrackId(track.id) ||
      (track.sourceOrigin && track.localFileName
        ? `${track.sourceOrigin}/${track.localFileName}`
        : track.localFileName || '');
    const normRel = rawRel.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
    const segments = normRel.split('/').filter(Boolean);
    const targetFileName = (track.localFileName || segments[segments.length - 1] || '').trim();
    if (!targetFileName) return null;

    const candidateRoots: Array<{ key: string; handle: ReadOnlyDirectoryHandle }> = [];
    const knownFolderKey = this.trackFolderKeys.get(track.id);
    if (knownFolderKey) {
      const h = this.folderHandles.get(knownFolderKey);
      if (h) candidateRoots.push({ key: knownFolderKey, handle: h });
    }
    for (const [k, h] of this.folderHandles.entries()) {
      if (k === knownFolderKey) continue;
      if (segments.length > 1 && h.name.toLowerCase() === segments[0].toLowerCase()) {
        candidateRoots.unshift({ key: k, handle: h });
      } else {
        candidateRoots.push({ key: k, handle: h });
      }
    }

    const resolveDirChild = async (
      parent: ReadOnlyDirectoryHandle,
      seg: string
    ): Promise<ReadOnlyDirectoryHandle | null> => {
      if (typeof parent.getDirectoryHandle === 'function') {
        try {
          return await parent.getDirectoryHandle(seg);
        } catch {
          // Fall back to case-insensitive scan
        }
      }
      try {
        const lower = seg.toLowerCase();
        for await (const entry of parent.values()) {
          if (entry.kind === 'directory' && entry.name.toLowerCase() === lower) {
            return entry;
          }
        }
      } catch {
        // Ignore unreadable folder
      }
      return null;
    };

    const resolveFileChild = async (
      dir: ReadOnlyDirectoryHandle,
      fileName: string
    ): Promise<ReadOnlyFileHandle | null> => {
      if (typeof dir.getFileHandle === 'function') {
        try {
          return await dir.getFileHandle(fileName);
        } catch {
          // Fall back to case-insensitive scan
        }
      }
      try {
        const lower = fileName.toLowerCase();
        for await (const entry of dir.values()) {
          if (entry.kind === 'file' && entry.name.toLowerCase() === lower) {
            return entry;
          }
        }
      } catch {
        // Ignore
      }
      return null;
    };

    for (const root of candidateRoots) {
      try {
        if (typeof root.handle.queryPermission === 'function') {
          let perm = await root.handle.queryPermission({ mode: 'read' });
          if (
            perm !== 'granted' &&
            allowPermissionRequest &&
            typeof root.handle.requestPermission === 'function'
          ) {
            perm = await root.handle.requestPermission({ mode: 'read' });
          }
          if (perm !== 'granted') continue;
        }
      } catch {
        continue;
      }

      const dirSegments = segments.length > 1 ? segments.slice(0, -1) : [];
      const startIdx =
        dirSegments.length > 0 && dirSegments[0].toLowerCase() === root.handle.name.toLowerCase()
          ? 1
          : 0;
      let curDir: ReadOnlyDirectoryHandle | null = root.handle;
      for (let i = startIdx; i < dirSegments.length; i++) {
        curDir = await resolveDirChild(curDir, dirSegments[i]);
        if (!curDir) break;
      }
      if (!curDir) continue;

      const found = await resolveFileChild(curDir, targetFileName);
      if (found) {
        this.handles.set(track.id, found);
        this.trackFolderKeys.set(track.id, root.key);
        const storedTrack = this.tracks.find((t) => t.id === track.id);
        if (storedTrack) {
          void savePersistedTracks([
            {
              id: track.id,
              track: { ...storedTrack, artworkUrl: undefined },
              handle: found,
              folderKey: root.key,
            },
          ]);
        }
        return found;
      }
    }
    return null;
  }

  /**
   * Resolves the raw local File object for live peer-to-peer streaming to another online FAZE user.
   */
  async resolveRawFile(trackId: string): Promise<File | null> {
    const direct = this.files.get(trackId);
    if (direct) return direct;
    let handle = this.handles.get(trackId);
    const storedTrack = this.tracks.find((t) => t.id === trackId);
    if (handle) {
      try {
        await this.ensureHandleReadPermission(trackId, handle);
        return await handle.getFile();
      } catch {
        handle = undefined;
      }
    }
    if (!handle && storedTrack) {
      const relocated = await this.relocateFileHandleFromFolders(storedTrack, false);
      if (relocated) {
        try {
          return await relocated.getFile();
        } catch {
          return null;
        }
      }
    }
    return null;
  }

  /**
   * Resolves rich on-disk location details for any local track (audio, video, or image),
   * including tracks imported via folders, file handles, direct uploads, or native desktop paths.
   */
  async getLocalFileLocation(track: Track): Promise<LocalFileLocationInfo> {
    const storedTrack = this.tracks.find((t) => t.id === track.id) ?? track;
    const directFile = this.files.get(track.id);
    const handle = this.handles.get(track.id);
    const folderKey = this.trackFolderKeys.get(track.id);
    const folderHandle = folderKey ? this.folderHandles.get(folderKey) : undefined;

    let liveFile: File | null = directFile ?? null;
    if (!liveFile && handle) {
      try {
        if (!handle.queryPermission || (await handle.queryPermission({ mode: 'read' })) === 'granted') {
          liveFile = await handle.getFile();
        }
      } catch {
        // Keep metadata fallback without forcing a permission popup
      }
    }

    const parsedFromId = extractLocalRelPathFromTrackId(track.id) ?? undefined;
    const relativePath =
      storedTrack.localRelativePath ||
      (directFile as (File & { webkitRelativePath?: string }) | undefined)?.webkitRelativePath ||
      parsedFromId ||
      storedTrack.localFileName ||
      handle?.name ||
      directFile?.name ||
      `${storedTrack.title}${storedTrack.format ? `.${storedTrack.format.toLowerCase()}` : ''}`;

    const normalizedRel = relativePath.replace(/\\/g, '/');
    const slashIdx = normalizedRel.lastIndexOf('/');
    const fileName =
      storedTrack.localFileName ||
      handle?.name ||
      liveFile?.name ||
      (slashIdx >= 0 ? normalizedRel.slice(slashIdx + 1) : normalizedRel);

    const folderPath =
      slashIdx >= 0
        ? normalizedRel.slice(0, slashIdx)
        : folderHandle?.name ||
          (folderKey ? folderKey.replace(/^folder:/, '') : undefined) ||
          storedTrack.sourceOrigin ||
          undefined;

    const liveNativePath =
      liveFile && typeof (liveFile as File & { path?: string }).path === 'string'
        ? (liveFile as File & { path?: string }).path?.trim() || undefined
        : undefined;
    const absolutePath = storedTrack.localFilePath || liveNativePath || undefined;

    const extMatch = fileName.match(/\.([^.]+)$/);
    const extension = (extMatch?.[1] || storedTrack.format || 'FILE').toUpperCase();
    const mediaKind: 'music' | 'video' | 'image' =
      storedTrack.mediaKind ??
      (LOCAL_IMAGE_EXTS.test(fileName)
        ? 'image'
        : LOCAL_VIDEO_EXTS.test(fileName)
          ? 'video'
          : 'music');

    const storageKind: LocalFileLocationInfo['storageKind'] = absolutePath
      ? 'native-path'
      : folderHandle || track.id.startsWith('local-handle:')
        ? 'directory-handle'
        : handle
          ? 'file-handle'
          : directFile
            ? 'file-upload'
            : 'metadata-only';

    return {
      trackId: track.id,
      fileName,
      extension,
      formatLabel: storedTrack.format || extension,
      mediaKind,
      mimeType: liveFile?.type || storedTrack.localMimeType || undefined,
      fileSize: liveFile?.size || storedTrack.localFileSize || undefined,
      lastModified: liveFile?.lastModified || storedTrack.fileModifiedAt || undefined,
      absolutePath,
      relativePath: normalizedRel,
      folderPath,
      rootFolderName: folderHandle?.name || (folderKey ? folderKey.replace(/^folder:/, '') : undefined),
      hasActiveHandle: Boolean(handle),
      hasActiveFile: Boolean(liveFile),
      storageKind,
    };
  }

  /**
   * Saves a verified native disk path on a local track so Explorer/Finder can
   * open directly to it on subsequent clicks.
   */
  saveTrackAbsolutePath(trackId: string, absolutePath: string): Track | null {
    const cleaned = absolutePath.trim();
    const target = this.tracks.find((t) => t.id === trackId);
    if (!target) return null;
    target.localFilePath = cleaned || undefined;
    this.emptyFolderCrawls.clear();
    const handle = this.handles.get(trackId);
    const file = this.files.get(trackId);
    const folderKey = this.trackFolderKeys.get(trackId);
    void savePersistedTracks([
      {
        id: trackId,
        track: { ...target, artworkUrl: undefined },
        handle,
        file,
        folderKey,
      },
    ]);
    this.onMetadataUpdatedCb?.();
    return { ...target };
  }

  /**
   * Re-links a local track (audio, video, or image) to a newly located File or
   * FileSystemFileHandle on drive without changing its track ID or playlist entries.
   */
  relinkLocalFile(
    trackId: string,
    file: File,
    handle?: ReadOnlyFileHandle,
    explicitAbsolutePath?: string
  ): Track | null {
    const target = this.tracks.find((t) => t.id === trackId);
    if (!target) return null;

    if (handle) {
      this.handles.set(trackId, handle);
    }
    this.files.set(trackId, file);

    const nativePath =
      explicitAbsolutePath?.trim() ||
      (typeof (file as File & { path?: string }).path === 'string'
        ? (file as File & { path?: string }).path?.trim()
        : undefined) ||
      target.localFilePath;

    const relPath =
      (file as File & { webkitRelativePath?: string }).webkitRelativePath ||
      target.localRelativePath ||
      file.name;
    const ext = file.name.match(/\.([^.]+)$/)?.[1]?.toUpperCase();

    target.localFileName = file.name;
    target.localRelativePath = relPath;
    target.localFileSize = file.size || target.localFileSize;
    target.localMimeType = file.type || target.localMimeType;
    target.fileModifiedAt = file.lastModified || target.fileModifiedAt;
    if (ext) target.format = ext;
    if (nativePath) target.localFilePath = nativePath;

    const folderKey = this.trackFolderKeys.get(trackId);
    void savePersistedTracks([
      {
        id: trackId,
        track: { ...target, artworkUrl: undefined },
        handle: handle ?? this.handles.get(trackId),
        file,
        folderKey,
      },
    ]);
    this.onMetadataUpdatedCb?.();
    return { ...target };
  }

  async getStreamUrl(track: Track): Promise<StreamResolution> {
    const storedTrack = this.tracks.find((t) => t.id === track.id) ?? track;
    let handle = this.handles.get(track.id);
    if (handle) {
      try {
        await this.ensureHandleReadPermission(track.id, handle);
        const file = await handle.getFile();
        // Folder read permission is now guaranteed; silently crawl its folder for cover art if missing
        if (storedTrack.mediaKind !== 'image' && !storedTrack.artworkUrl) {
          const cacheKey = getTrackArtworkCacheKey(storedTrack);
          const folderPath = storedTrack.sourceOrigin || getParentFolderPath(storedTrack.localRelativePath);
          this.emptyFolderCrawls.delete(`${cacheKey}::${folderPath.toLowerCase()}`);
          void this.crawlFolderArtworkForTrack(storedTrack);
        }
        return {
          url: URL.createObjectURL(file),
          revokeOnCleanup: true,
        };
      } catch (err) {
        // Attempt silent relocation from persisted folder handle before failing
        const relocated = await this.relocateFileHandleFromFolders(storedTrack, true);
        if (relocated) {
          const file = await relocated.getFile();
          return {
            url: URL.createObjectURL(file),
            revokeOnCleanup: true,
          };
        }
        throw err;
      }
    }
    const file = this.files.get(track.id);
    if (file) {
      if (storedTrack.mediaKind !== 'image' && !storedTrack.artworkUrl) {
        void this.crawlFolderArtworkForTrack(storedTrack);
      }
      return {
        url: URL.createObjectURL(file),
        revokeOnCleanup: true,
      };
    }
    // Final fallback: attempt to locate the file directly inside persisted local folders
    handle = (await this.relocateFileHandleFromFolders(storedTrack, true)) ?? undefined;
    if (handle) {
      const recoveredFile = await handle.getFile();
      return {
        url: URL.createObjectURL(recoveredFile),
        revokeOnCleanup: true,
      };
    }
    throw new Error('Local file handle expired; re-add folder to restore playback.');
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
    genre: c.waveform === 'warmPad' ? 'Ambient' : c.waveform === 'deepDub' ? 'Lo-Fi & Chill' : 'Electronic & Dance',
    genreSource: 'provider',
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
    return searchTracksSmart(this.tracks, query, 100);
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
    permalink?: string;
    user?: { name?: string };
    genre?: string;
    duration?: number;
    artwork?: { '150x150'?: string; '480x480'?: string };
  }): Track {
    const cleanGenre = normalizeGenreTag(item.genre) ?? undefined;
    return {
      id: `audius:${item.id}`,
      sourceId: this.descriptor.id,
      sourceName: this.descriptor.name,
      title: item.title || 'Untitled',
      artist: item.user?.name || 'Audius Artist',
      album: cleanGenre ? `Audius · ${cleanGenre}` : 'Audius Cloud',
      genre: cleanGenre,
      genreSource: cleanGenre ? 'provider' : undefined,
      durationSec: typeof item.duration === 'number' ? item.duration : undefined,
      artworkUrl: item.artwork?.['480x480'] || item.artwork?.['150x150'],
      format: 'MP3 320',
      bitrateKbps: 320,
      streamHint: `${this.host}/v1/tracks/${encodeURIComponent(item.id)}/stream?app_name=CloudPlay`,
      sourceOrigin: cleanGenre ? `Audius · ${cleanGenre}` : 'Audius Stream',
      sourceUrl: item.permalink ? `https://audius.co${item.permalink}` : 'https://audius.co',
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
    const localHits = searchTracksSmart(this.cached, query, 20);
    try {
      const res = await fetch(
        `${this.host}/v1/tracks/search?query=${encodeURIComponent(query)}&app_name=CloudPlay&limit=12`,
        { signal: AbortSignal.timeout(4000) }
      );
      if (!res.ok) return localHits;
      const json = (await res.json()) as { data?: Array<Parameters<AudiusProvider['mapAudiusTrack']>[0]> };
      const remote = (json.data ?? []).map((item) => this.mapAudiusTrack(item));
      const seen = new Set(localHits.map((t) => t.id));
      return [...localHits, ...remote.filter((t) => !seen.has(t.id))];
    } catch {
      return localHits;
    }
  }

  async getStreamUrl(track: Track): Promise<StreamResolution> {
    if (!track.streamHint) throw new Error('Missing Audius stream endpoint');
    return { url: track.streamHint, revokeOnCleanup: false };
  }

  async setNativeLike(track: Track, liked: boolean): Promise<NativeLikeResult> {
    return {
      status: 'queued-auth',
      message: liked
        ? 'Saved in Favorites · Audius likes require signing in on audius.co'
        : 'Removed from Favorites',
      nativeUrl: track.sourceUrl || 'https://audius.co',
    };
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
      genre: 'Ambient',
      genreSource: 'provider',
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
      genre: 'Ambient',
      genreSource: 'provider',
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
      genre: 'Electronic & Dance',
      genreSource: 'provider',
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
      genre: 'Lo-Fi & Chill',
      genreSource: 'provider',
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
      genre: 'Electronic & Dance',
      genreSource: 'provider',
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
    const localHits = searchTracksSmart(this.curatedStations, query, 20);
    try {
      const res = await fetch(
        `https://de1.api.radio-browser.info/json/stations/byname/${encodeURIComponent(query)}?limit=8&hidebroken=true&order=votes&reverse=true`,
        { signal: AbortSignal.timeout(4000) }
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
    name: 'Navidrome / Subsonic (Free)',
    category: 'self-hosted',
    description:
      'Connect a free self-hosted Navidrome, Gonic, or Airsonic server pointing at your iTunes/FLAC folders (not Bandcamp.com logins).',
    protocol: 'OpenSubsonic REST API',
    capabilities: ['100% Free & Open-Source', 'Navidrome / Gonic', 'FLAC Direct Stream', 'Search'],
    desktopProxyRequired: false,
    configFields: [
      { key: 'serverUrl', label: 'Server URL', placeholder: 'http://localhost:4533' },
      { key: 'username', label: 'Username', placeholder: 'admin' },
      { key: 'password', label: 'Password', placeholder: '••••••••', secret: true },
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

  async setNativeLike(track: Track, liked: boolean): Promise<NativeLikeResult> {
    if (!this.config || !track.streamHint) {
      return {
        status: 'queued-auth',
        message: liked ? 'Saved in Favorites · Reconnect Subsonic/Navidrome to star natively' : 'Removed from Favorites',
      };
    }
    const endpoint = liked ? 'star.view' : 'unstar.view';
    const params = new URLSearchParams({
      u: this.config.username,
      p: this.config.password,
      v: '1.16.1',
      c: 'CloudPlay',
      f: 'json',
      id: track.streamHint,
    });
    try {
      const res = await fetch(`${this.config.serverUrl}/rest/${endpoint}?${params.toString()}`, {
        signal: AbortSignal.timeout(6000),
      });
      if (res.ok) {
        return {
          status: 'synced',
          message: liked
            ? 'Saved in Favorites & starred natively on Navidrome/Subsonic'
            : 'Removed from Favorites & unstarred on Navidrome/Subsonic',
        };
      }
      return {
        status: 'error',
        message: `Saved in Favorites · Subsonic returned ${res.status}`,
      };
    } catch {
      return {
        status: 'error',
        message: 'Saved in Favorites · Could not reach Subsonic server to sync star',
      };
    }
  }
}

/* -------------------------------------------------------------------------- */
/* 6. Jellyfin / Emby Self-Hosted Music Server Connector                      */
/* -------------------------------------------------------------------------- */

export class JellyfinProvider implements MusicSourceProvider {
  readonly descriptor: SourceDescriptor = {
    id: 'jellyfin',
    name: 'Jellyfin (Free) / Emby',
    category: 'self-hosted',
    description:
      'Jellyfin is 100% free & open-source. Point Jellyfin at your iTunes/Music folder to stream FLAC/ALAC/MP3 to PC & Android.',
    protocol: 'Jellyfin REST API',
    capabilities: ['Jellyfin 100% Free', 'Direct FLAC Stream', 'PC & Android Streaming'],
    desktopProxyRequired: false,
    configFields: [
      { key: 'serverUrl', label: 'Server URL', placeholder: 'http://localhost:8096' },
      { key: 'apiKey', label: 'API Key (Dashboard → API Keys)', placeholder: '32-char API key', secret: true },
    ],
  };

  private config: { serverUrl: string; apiKey: string; userId?: string } | null = null;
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
      let userId: string | undefined;
      try {
        const uRes = await fetch(`${base}/Users?api_key=${encodeURIComponent(cfg.apiKey)}`, {
          signal: AbortSignal.timeout(4000),
        });
        if (uRes.ok) {
          const users = (await uRes.json()) as Array<{ Id?: string }>;
          userId = users[0]?.Id;
        }
      } catch {
        // Optional user lookup for native favorites sync
      }
      this.config = { serverUrl: base, apiKey: cfg.apiKey, userId };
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
        sourceOrigin: item.Album ? `Jellyfin · ${item.Album}` : 'Jellyfin Server',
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
    return searchTracksSmart(this.tracks, query, 200);
  }

  async getStreamUrl(track: Track): Promise<StreamResolution> {
    if (!this.config || !track.streamHint) throw new Error('Jellyfin not connected');
    return {
      url: `${this.config.serverUrl}/Audio/${encodeURIComponent(track.streamHint)}/stream?static=true&api_key=${encodeURIComponent(this.config.apiKey)}`,
    };
  }

  async setNativeLike(track: Track, liked: boolean): Promise<NativeLikeResult> {
    if (!this.config || !this.config.userId || !track.streamHint) {
      return {
        status: 'queued-auth',
        message: liked ? 'Saved in Favorites · Reconnect Jellyfin to sync favorite natively' : 'Removed from Favorites',
      };
    }
    try {
      const res = await fetch(
        `${this.config.serverUrl}/Users/${encodeURIComponent(this.config.userId)}/FavoriteItems/${encodeURIComponent(track.streamHint)}?api_key=${encodeURIComponent(this.config.apiKey)}`,
        { method: liked ? 'POST' : 'DELETE', signal: AbortSignal.timeout(6000) }
      );
      if (res.ok) {
        return {
          status: 'synced',
          message: liked
            ? 'Saved in Favorites & liked natively on Jellyfin'
            : 'Removed from Favorites & unliked on Jellyfin',
        };
      }
      return { status: 'error', message: `Saved in Favorites · Jellyfin returned ${res.status}` };
    } catch {
      return { status: 'error', message: 'Saved in Favorites · Could not reach Jellyfin to sync like' };
    }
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

    // Direct media URL shortcut (audio, video, or image)
    const directMediaMatch = url.match(
      /\.(mp3|m4a|ogg|opus|wav|flac|mp4|m4v|mov|webm|ogv|mkv|jpg|jpeg|png|webp|gif|svg|avif)(\?.*)?$/i
    );
    if (directMediaMatch) {
      const ext = directMediaMatch[1].toLowerCase();
      const isVid = /^(mp4|m4v|mov|webm|ogv|mkv)$/.test(ext);
      const isImg = /^(jpg|jpeg|png|webp|gif|svg|avif)$/.test(ext);
      const name = decodeURIComponent(url.split('/').pop()?.split('?')[0] || 'Direct Media');
      this.tracks.unshift({
        id: `podcasts:direct:${Date.now()}`,
        sourceId: this.descriptor.id,
        sourceName: this.descriptor.name,
        title: name.replace(/\.[^.]+$/, ''),
        artist: new URL(url).hostname,
        album: isImg ? 'Direct Image URL' : isVid ? 'Direct Video Stream' : 'Direct Audio Stream',
        format: ext.toUpperCase(),
        mediaKind: isImg ? 'image' : isVid ? 'video' : 'music',
        artworkUrl: isImg ? url : undefined,
        streamHint: url,
        sourceUrl: url,
        sourceOrigin: isImg ? 'Direct Image URL' : isVid ? 'Direct Video URL' : 'Direct Audio URL',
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
    return searchTracksSmart(this.tracks, query, 200);
  }

  async getStreamUrl(track: Track): Promise<StreamResolution> {
    if (!track.streamHint) throw new Error('Missing audio enclosure URL');
    return { url: track.streamHint };
  }
}

/* -------------------------------------------------------------------------- */
/* 7b. YouTube Video Queue Provider (Plays as Tracks + Commercial Fade)       */
/* -------------------------------------------------------------------------- */

function cleanYouTubeToken(input: string): string {
  return input
    .trim()
    .replace(/^[<(\[{"']+/, '')
    .replace(/[>)\]}"',.;!?]+$/, '')
    .replace(/&amp;/g, '&')
    .trim();
}

export function extractYouTubeVideoId(input: string): string | null {
  const trimmed = cleanYouTubeToken(input);
  if (!trimmed) return null;

  // Bare 11-character video ID
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) {
    return trimmed;
  }

  try {
    const url = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
    const host = url.hostname.replace(/^(?:www\.|m\.|music\.)/i, '').toLowerCase();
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
    // Fallback regex for pasted strings with odd query characters
    const m = trimmed.match(
      /(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\?[^\s]*v=|embed\/|shorts\/|live\/|v\/))([a-zA-Z0-9_-]{11})/i
    );
    if (m?.[1]) return m[1];
  }
  return null;
}

export function extractYouTubePlaylistId(input: string): string | null {
  const trimmed = cleanYouTubeToken(input);
  if (!trimmed) return null;
  if (/^(PL|OLAK5uy_|UU|LL|RD|FL)[a-zA-Z0-9_-]{6,120}$/.test(trimmed)) {
    return trimmed;
  }
  try {
    const url = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
    const host = url.hostname.replace(/^(?:www\.|m\.|music\.)/i, '').toLowerCase();
    if (host.endsWith('youtube.com') || host === 'youtu.be' || host.endsWith('youtube-nocookie.com')) {
      const list = url.searchParams.get('list');
      if (list && /^[a-zA-Z0-9_-]{8,128}$/.test(list)) return list;
    }
  } catch {
    const m = trimmed.match(/[?&]list=([a-zA-Z0-9_-]{8,128})/i);
    if (m?.[1]) return m[1];
  }
  return null;
}

export interface YouTubeResolvedInput {
  tracks: Track[];
  playlistTitle: string | null;
  playlistId: string | null;
  startIndex: number;
}

interface ServerYtResolveResponse {
  kind: 'playlist' | 'video';
  playlistId?: string;
  videoId?: string | null;
  title?: string;
  artist?: string;
  artworkUrl?: string | null;
  items?: Array<{
    videoId: string;
    title: string;
    artist: string;
    durationSec?: number;
    artworkUrl?: string;
  }>;
}

async function resolveYouTubeViaServer(params: {
  videoId?: string | null;
  playlistId?: string | null;
}): Promise<ServerYtResolveResponse | null> {
  try {
    const qs = new URLSearchParams();
    if (params.playlistId) qs.set('playlistId', params.playlistId);
    if (params.videoId) qs.set('videoId', params.videoId);
    if (!qs.toString()) return null;
    const res = await fetch(`/api/youtube/resolve?${qs.toString()}`, {
      signal: AbortSignal.timeout(14000),
    });
    if (!res.ok) return null;
    return (await res.json()) as ServerYtResolveResponse;
  } catch {
    return null;
  }
}

/**
 * Client-side CORS-friendly fallback for standalone Desktop (Tauri) builds where
 * the local Express `/api/youtube/resolve` server is not running.
 */
async function resolveYouTubePlaylistClientFallback(
  playlistId: string
): Promise<ServerYtResolveResponse | null> {
  if (!/^[a-zA-Z0-9_-]{8,128}$/.test(playlistId)) return null;
  const pipedBases = [
    'https://api.piped.private.coffee',
    'https://pipedapi.kavin.rocks',
  ];
  for (const base of pipedBases) {
    try {
      const res = await fetch(`${base}/playlists/${encodeURIComponent(playlistId)}`, {
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) continue;
      const data = (await res.json()) as {
        name?: string;
        uploader?: string;
        thumbnailUrl?: string;
        relatedStreams?: Array<{
          url?: string;
          title?: string;
          uploaderName?: string;
          duration?: number;
          thumbnail?: string;
        }>;
      };
      if (!Array.isArray(data.relatedStreams) || data.relatedStreams.length === 0) continue;
      const items: NonNullable<ServerYtResolveResponse['items']> = [];
      const seen = new Set<string>();
      for (const stream of data.relatedStreams) {
        if (items.length >= 200) break;
        const vidMatch =
          typeof stream.url === 'string'
            ? stream.url.match(/[?&]v=([a-zA-Z0-9_-]{11})/) ||
              stream.url.match(/\/([a-zA-Z0-9_-]{11})(?:$|[?&])/)
            : null;
        const vid = vidMatch?.[1];
        if (!vid || seen.has(vid)) continue;
        seen.add(vid);
        const fallbackThumb = `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`;
        const thumb =
          typeof stream.thumbnail === 'string' && stream.thumbnail.startsWith('https://')
            ? stream.thumbnail
            : fallbackThumb;
        items.push({
          videoId: vid,
          title: stream.title?.trim() || `YouTube Track (${vid})`,
          artist: (stream.uploaderName || data.uploader || 'YouTube')
            .replace(/\s*-\s*Topic$/i, '')
            .trim() || 'YouTube',
          durationSec:
            typeof stream.duration === 'number' && stream.duration > 0
              ? Math.round(stream.duration)
              : undefined,
          artworkUrl: thumb,
        });
      }
      if (items.length > 0) {
        return {
          kind: 'playlist',
          playlistId,
          videoId: items[0].videoId,
          title:
            data.name?.replace(/^Album\s*[-–—:]\s*/i, '').trim() ||
            `YouTube Playlist (${playlistId.slice(0, 12)})`,
          artist: (data.uploader || items[0].artist || 'YouTube Playlist')
            .replace(/\s*-\s*Topic$/i, '')
            .trim(),
          artworkUrl:
            typeof data.thumbnailUrl === 'string' && data.thumbnailUrl.startsWith('https://')
              ? data.thumbnailUrl
              : items[0].artworkUrl,
          items,
        };
      }
    } catch {
      // Try next public Piped instance
    }
  }
  return null;
}

function extractYouTubeTokensFromRawText(rawInput: string): string[] {
  const results: string[] = [];
  const seen = new Set<string>();
  const push = (val: string) => {
    const cleaned = cleanYouTubeToken(val);
    if (!cleaned || seen.has(cleaned)) return;
    seen.add(cleaned);
    results.push(cleaned);
  };

  // 1. Pull full URLs even when embedded inside copied chat messages or share text
  const urlRegex =
    /(?:https?:\/\/)?(?:www\.|m\.|music\.)?(?:youtube\.com\/(?:watch\?[^\s"'<>]+|playlist\?[^\s"'<>]+|shorts\/[a-zA-Z0-9_-]{11}[^\s"'<>]*|live\/[a-zA-Z0-9_-]{11}[^\s"'<>]*|embed\/[a-zA-Z0-9_-]{11}[^\s"'<>]*)|youtu\.be\/[a-zA-Z0-9_-]{11}[^\s"'<>]*)/gi;
  for (const m of rawInput.matchAll(urlRegex)) {
    if (m[0]) push(m[0]);
  }

  // 2. Also inspect whitespace/comma-separated tokens for bare 11-char IDs or playlist IDs
  for (const part of rawInput.split(/[\r\n\s,]+/)) {
    const cleaned = cleanYouTubeToken(part);
    if (!cleaned) continue;
    if (
      /^[a-zA-Z0-9_-]{11}$/.test(cleaned) ||
      /^(PL|OLAK5uy_|UU|LL|RD|FL)[a-zA-Z0-9_-]{8,}$/.test(cleaned)
    ) {
      push(cleaned);
    }
  }

  return results;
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
    mediaKind: 'video',
    isLiveStream: true,
    youtubeVideoId: 'jfKfPfyJRdk',
    streamHint: 'jfKfPfyJRdk',
    sourceOrigin: 'YouTube Live',
    sourceUrl: 'https://www.youtube.com/watch?v=jfKfPfyJRdk',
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
    mediaKind: 'video',
    isLiveStream: true,
    youtubeVideoId: '4xDzrJKXOOY',
    streamHint: '4xDzrJKXOOY',
    sourceOrigin: 'YouTube Live',
    sourceUrl: 'https://www.youtube.com/watch?v=4xDzrJKXOOY',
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
    mediaKind: 'video',
    youtubeVideoId: 'n61ULEU7CO0',
    streamHint: 'n61ULEU7CO0',
    sourceOrigin: 'YouTube Video',
    sourceUrl: 'https://www.youtube.com/watch?v=n61ULEU7CO0',
  },
];

export class YouTubeProvider implements MusicSourceProvider {
  readonly descriptor: SourceDescriptor = {
    id: 'youtube',
    name: 'YouTube',
    category: 'live-cloud',
    description:
      'Paste individual YouTube video links, album playlists (OLAK5uy_/PL), or imported watch history — expands album playlists into playable tracks with automatic commercial fade.',
    protocol: 'YouTube IFrame API + Album Expander',
    capabilities: ['Video & Album Playlist Links', 'Full Tracklist Expansion', 'Auto Commercial Fade', 'Native Like Sync (OAuth)'],
    desktopProxyRequired: false,
    configFields: [
      {
        key: 'videoUrl',
        label: 'YouTube Video or Album / Playlist URL(s)',
        placeholder: 'https://www.youtube.com/watch?v=... or .../playlist?list=OLAK5uy_... / PL...',
      },
      {
        key: 'oauthToken',
        label: 'Optional YouTube OAuth Token (for native Likes sync)',
        placeholder: 'ya29.a0... (leave blank for instant zero-login playback)',
        secret: true,
      },
    ],
  };

  private tracks: Track[] = [];
  private state: SourceAuthState = 'connected';
  private oauthToken: string | null = null;

  constructor() {
    this.loadSaved();
  }

  private loadSaved(): void {
    try {
      const raw = localStorage.getItem(YT_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Track[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          this.tracks = parsed.map((t) => ({ ...t, mediaKind: 'video' as const }));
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

  private upsertTrack(track: Track): Track {
    const idx = this.tracks.findIndex((t) => t.id === track.id);
    if (idx >= 0) {
      const prev = this.tracks[idx];
      const nextAddedAt = Math.max(prev.addedAt ?? 0, track.addedAt ?? 0) || Date.now();
      const merged: Track = {
        ...prev,
        ...track,
        title:
          track.title && !track.title.startsWith('YouTube Video (')
            ? track.title
            : prev.title,
        artist:
          track.artist && track.artist !== 'YouTube'
            ? track.artist
            : prev.artist,
        artworkUrl: track.artworkUrl || prev.artworkUrl,
        durationSec: track.durationSec ?? prev.durationSec,
        addedAt: nextAddedAt,
      };
      this.tracks.splice(idx, 1);
      this.tracks.unshift(merged);
      return merged;
    }
    const stamped: Track = {
      ...track,
      addedAt: track.addedAt ?? Date.now(),
    };
    this.tracks.unshift(stamped);
    return stamped;
  }

  authState(): SourceAuthState {
    return this.state;
  }

  /**
   * Expands a YouTube album or playlist link into all of its individual playable tracks
   * via `/api/youtube/resolve`, falling back to a native YouTube playlist entry only if
   * the playlist cannot be enumerated.
   */
  async addPlaylistTracksFromUrl(
    input: string,
    options: { preferredVideoId?: string | null; customTitle?: string } = {}
  ): Promise<{ tracks: Track[]; playlistTitle: string; playlistId: string; startIndex: number } | null> {
    const playlistId = extractYouTubePlaylistId(input);
    if (!playlistId) return null;

    const preferredVideoId = options.preferredVideoId ?? extractYouTubeVideoId(input);
    let resolved = await resolveYouTubeViaServer({
      playlistId,
      videoId: preferredVideoId,
    });
    if (!resolved || !Array.isArray(resolved.items) || resolved.items.length === 0) {
      const clientFallback = await resolveYouTubePlaylistClientFallback(playlistId);
      if (clientFallback && Array.isArray(clientFallback.items) && clientFallback.items.length > 0) {
        resolved = clientFallback;
      }
    }

    if (resolved && resolved.kind === 'playlist' && Array.isArray(resolved.items) && resolved.items.length > 0) {
      const albumTitle =
        options.customTitle?.trim() ||
        resolved.title?.trim() ||
        `YouTube Album (${playlistId.slice(0, 12)})`;
      const albumArtist = resolved.artist?.trim() || 'YouTube';
      const now = Date.now();
      const builtTracks: Track[] = [];

      // Insert in reverse so unshift preserves original track 1..N ordering at the top of the catalog
      for (let i = resolved.items.length - 1; i >= 0; i--) {
        const item = resolved.items[i];
        const t: Track = {
          id: `youtube:${item.videoId}`,
          sourceId: this.descriptor.id,
          sourceName: this.descriptor.name,
          title: item.title || `Track ${i + 1}`,
          artist: item.artist || albumArtist,
          album: albumTitle,
          durationSec: item.durationSec,
          artworkUrl: item.artworkUrl || `https://i.ytimg.com/vi/${item.videoId}/hqdefault.jpg`,
          format: 'YT VIDEO',
          mediaKind: 'video',
          youtubeVideoId: item.videoId,
          youtubePlaylistId: playlistId,
          streamHint: item.videoId,
          sourceOrigin: albumTitle,
          sourceUrl: `https://www.youtube.com/watch?v=${item.videoId}&list=${playlistId}`,
          addedAt: now - i,
        };
        builtTracks.unshift(this.upsertTrack(t));
      }

      // Remove any legacy single-entry placeholder for this playlistId now that we have the real tracks
      this.tracks = this.tracks.filter((t) => t.id !== `youtube-pl:${playlistId}`);
      this.state = 'connected';
      this.save();

      const startIndex = preferredVideoId
        ? Math.max(0, builtTracks.findIndex((t) => t.youtubeVideoId === preferredVideoId))
        : 0;

      return {
        tracks: builtTracks,
        playlistTitle: albumTitle,
        playlistId,
        startIndex,
      };
    }

    // Fallback: create or reuse a native playlist track (still plays all tracks sequentially in YouTubeDeck)
    const fallbackTrack = await this.addPlaylistFromUrl(input, options.customTitle);
    if (!fallbackTrack) return null;
    return {
      tracks: [fallbackTrack],
      playlistTitle: fallbackTrack.title,
      playlistId,
      startIndex: 0,
    };
  }

  async addPlaylistFromUrl(input: string, customTitle?: string): Promise<Track | null> {
    const playlistId = extractYouTubePlaylistId(input);
    if (!playlistId) return null;

    const existing = this.tracks.find(
      (t) => t.id === `youtube-pl:${playlistId}` || (t.youtubePlaylistId === playlistId && !t.youtubeVideoId)
    );
    if (existing) {
      const refreshed = this.upsertTrack({ ...existing, addedAt: Date.now() });
      this.state = 'connected';
      this.save();
      return refreshed;
    }

    let title = customTitle?.trim() || `YouTube Playlist (${playlistId.slice(0, 12)})`;
    let artist = 'YouTube Playlist';
    let artworkUrl: string | undefined;

    const serverMeta = await resolveYouTubeViaServer({ playlistId });
    if (serverMeta) {
      if (serverMeta.title) title = serverMeta.title;
      if (serverMeta.artist) artist = serverMeta.artist;
      if (serverMeta.artworkUrl) artworkUrl = serverMeta.artworkUrl;
    } else {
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
    }

    const track: Track = {
      id: `youtube-pl:${playlistId}`,
      sourceId: this.descriptor.id,
      sourceName: this.descriptor.name,
      title,
      artist,
      album: title,
      artworkUrl,
      format: 'YT PLAYLIST',
      mediaKind: 'video',
      youtubePlaylistId: playlistId,
      streamHint: playlistId,
      sourceOrigin: `YT Playlist · ${title}`,
      sourceUrl: `https://www.youtube.com/playlist?list=${playlistId}`,
      addedAt: Date.now(),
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
    const hasGenericTitle = !existing || existing.title.startsWith('YouTube Video (');

    let title = customTitle?.trim() || existing?.title || `YouTube Video (${videoId})`;
    let artist = customArtist?.trim() || existing?.artist || 'YouTube';
    let artworkUrl = existing?.artworkUrl || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

    if (!customTitle && hasGenericTitle) {
      const serverMeta = await resolveYouTubeViaServer({ videoId });
      if (serverMeta && serverMeta.title) {
        title = serverMeta.title;
        if (serverMeta.artist) artist = serverMeta.artist;
        if (serverMeta.artworkUrl) artworkUrl = serverMeta.artworkUrl;
      } else {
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
    }

    const plId = extractYouTubePlaylistId(input);
    const track: Track = {
      id: `youtube:${videoId}`,
      sourceId: this.descriptor.id,
      sourceName: this.descriptor.name,
      title,
      artist,
      album: existing?.album || (plId ? `YouTube Playlist (${plId.slice(0, 10)})` : 'YouTube Video Deck'),
      artworkUrl,
      format: 'YT VIDEO',
      mediaKind: 'video',
      youtubeVideoId: videoId,
      youtubePlaylistId: plId || existing?.youtubePlaylistId || undefined,
      streamHint: videoId,
      sourceOrigin: existing?.sourceOrigin || 'YouTube Video',
      sourceUrl: `https://www.youtube.com/watch?v=${videoId}`,
      addedAt: Date.now(),
    };

    this.state = 'connected';
    const saved = this.upsertTrack(track);
    this.save();
    return saved;
  }

  /**
   * Accepts one or many pasted YouTube individual video links OR album/playlist links.
   * Expands album/playlist links (OLAK5uy_, PL, etc.) into their full tracklist so every song plays!
   */
  async addFromInputDetailed(rawInput: string): Promise<YouTubeResolvedInput> {
    const tokens = extractYouTubeTokensFromRawText(rawInput);
    const added: Track[] = [];
    const seenIds = new Set<string>();
    let playlistTitle: string | null = null;
    let resolvedPlaylistId: string | null = null;
    let startIndex = 0;

    const pushUnique = (t: Track) => {
      if (seenIds.has(t.id)) return;
      seenIds.add(t.id);
      added.push(t);
    };

    for (const token of tokens) {
      const playlistId = extractYouTubePlaylistId(token);
      const videoId = extractYouTubeVideoId(token);

      // Expand any valid YouTube playlist / album / mix link (PL, OLAK5uy_, UU, LL, RD, FL, or list=...)
      if (playlistId) {
        const expanded = await this.addPlaylistTracksFromUrl(token, {
          preferredVideoId: videoId,
        });
        if (expanded && expanded.tracks.length > 0) {
          if (added.length === 0) {
            playlistTitle = expanded.playlistTitle;
            resolvedPlaylistId = expanded.playlistId;
            startIndex = expanded.startIndex;
          }
          for (const t of expanded.tracks) pushUnique(t);
          continue;
        }
      }

      if (videoId) {
        const vid = await this.addVideoFromUrl(token);
        if (vid) pushUnique(vid);
      } else if (playlistId) {
        const pl = await this.addPlaylistFromUrl(token);
        if (pl) {
          if (added.length === 0) {
            playlistTitle = pl.title;
            resolvedPlaylistId = playlistId;
          }
          pushUnique(pl);
        }
      }
    }

    return {
      tracks: added,
      playlistTitle,
      playlistId: resolvedPlaylistId,
      startIndex,
    };
  }

  /**
   * Backwards-compatible wrapper returning all added/resolved tracks.
   */
  async addFromInput(rawInput: string): Promise<Track[]> {
    const res = await this.addFromInputDetailed(rawInput);
    return res.tracks;
  }

  /**
   * Imports Google Takeout YouTube `watch-history.json`, `watch-history.html`,
   * or a plain list of YouTube video/playlist links.
   */
  importYouTubeHistoryContent(content: string, limit = 60): Track[] {
    const added: Track[] = [];
    const seen = new Set<string>(this.tracks.map((t) => t.youtubeVideoId || t.youtubePlaylistId || ''));
    const now = Date.now();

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
            mediaKind: 'video',
            youtubeVideoId: vid,
            streamHint: vid,
            sourceUrl: `https://www.youtube.com/watch?v=${vid}`,
            addedAt: now - added.length,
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
          mediaKind: 'video',
          youtubeVideoId: vid,
          streamHint: vid,
          sourceUrl: `https://www.youtube.com/watch?v=${vid}`,
          addedAt: now - added.length,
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
          mediaKind: 'video',
          youtubePlaylistId: pl,
          streamHint: pl,
          sourceUrl: `https://www.youtube.com/playlist?list=${pl}`,
          addedAt: now - added.length,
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
    if (cfg?.oauthToken?.trim()) {
      this.oauthToken = cfg.oauthToken.trim();
    }
    if (cfg?.videoUrl?.trim()) {
      const added = await this.addFromInput(cfg.videoUrl);
      return added.length > 0 || Boolean(this.oauthToken);
    }
    return true;
  }

  disconnect(): void {
    this.state = 'disconnected';
    this.oauthToken = null;
  }

  async listTracks(): Promise<Track[]> {
    return this.state === 'connected' ? [...this.tracks] : [];
  }

  async search(query: string): Promise<Track[]> {
    if (this.state !== 'connected') return [];
    return searchTracksSmart(this.tracks, query, 300);
  }

  async getStreamUrl(track: Track): Promise<StreamResolution> {
    if (track.youtubePlaylistId && !track.youtubeVideoId) {
      return { url: `youtube-playlist://${track.youtubePlaylistId}`, isLiveStream: false };
    }
    const vid = track.youtubeVideoId || track.streamHint;
    if (!vid) throw new Error('Missing YouTube video ID');
    return { url: `youtube://${vid}`, isLiveStream: track.isLiveStream };
  }

  async setNativeLike(track: Track, liked: boolean): Promise<NativeLikeResult> {
    const vid = track.youtubeVideoId;
    const nativeUrl =
      track.sourceUrl ||
      (vid
        ? `https://www.youtube.com/watch?v=${vid}`
        : track.youtubePlaylistId
          ? `https://www.youtube.com/playlist?list=${track.youtubePlaylistId}`
          : 'https://www.youtube.com');

    if (!vid || !this.oauthToken) {
      return {
        status: 'queued-auth',
        message: liked
          ? 'Saved in Favorites · Add YouTube OAuth token in Sources (or open YouTube) to sync native Like'
          : 'Removed from Favorites',
        nativeUrl,
      };
    }

    try {
      const res = await fetch(
        `https://www.googleapis.com/youtube/v3/videos/rate?id=${encodeURIComponent(vid)}&rating=${liked ? 'like' : 'none'}`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${this.oauthToken}` },
          signal: AbortSignal.timeout(7000),
        }
      );
      if (res.ok) {
        return {
          status: 'synced',
          message: liked
            ? 'Saved in Favorites & liked natively on YouTube'
            : 'Removed from Favorites & unliked on YouTube',
          nativeUrl,
        };
      }
      return {
        status: 'queued-auth',
        message: `Saved in Favorites · YouTube API returned ${res.status} (check YouTube OAuth scope)`,
        nativeUrl,
      };
    } catch {
      return {
        status: 'error',
        message: 'Saved in Favorites · Could not reach YouTube API to sync Like',
        nativeUrl,
      };
    }
  }
}

/* -------------------------------------------------------------------------- */
/* 8. Internet Archive Live Free Audio Connector (Zero Account Needed)        */
/* -------------------------------------------------------------------------- */

export class InternetArchiveProvider implements MusicSourceProvider {
  readonly descriptor: SourceDescriptor = {
    id: 'internet-archive',
    name: 'Internet Archive (Free)',
    category: 'live-cloud',
    description:
      'Stream millions of free live concerts, jazz, ambient, and public-domain recordings directly from Archive.org.',
    protocol: 'Archive.org Public API',
    capabilities: ['100% Free', 'Zero Account Needed', 'Live Concerts & Vinyl', 'Global Search'],
    desktopProxyRequired: false,
  };

  private state: SourceAuthState = 'disconnected';
  private tracks: Track[] = [];

  authState(): SourceAuthState {
    return this.state;
  }

  async authenticate(): Promise<boolean> {
    this.state = 'connected';
    try {
      const hits = await this.search('jazz ambient');
      if (hits.length > 0) this.tracks = hits;
    } catch {
      // keep connected even if initial search times out
    }
    return true;
  }

  disconnect(): void {
    this.state = 'disconnected';
    this.tracks = [];
  }

  async listTracks(): Promise<Track[]> {
    return this.state === 'connected' ? [...this.tracks] : [];
  }

  async search(query: string): Promise<Track[]> {
    if (this.state !== 'connected' || !query.trim()) return [];
    try {
      const q = encodeURIComponent(`(${query}) AND mediatype:(audio)`);
      const url = `https://archive.org/advancedsearch.php?q=${q}&fl[]=identifier&fl[]=title&fl[]=creator&sort[]=downloads+desc&rows=8&page=1&output=json`;
      const res = await fetch(url, { signal: AbortSignal.timeout(4000) });
      if (!res.ok) return [];
      const data = (await res.json()) as {
        response?: { docs?: Array<{ identifier: string; title?: string; creator?: string | string[] }> };
      };
      const docs = data.response?.docs ?? [];
      return docs.map((d) => ({
        id: `archive:${d.identifier}`,
        sourceId: this.descriptor.id,
        sourceName: this.descriptor.name,
        title: d.title || d.identifier,
        artist: Array.isArray(d.creator) ? d.creator[0] || 'Internet Archive' : d.creator || 'Internet Archive',
        album: 'Archive.org Audio',
        format: 'MP3 / OGG',
        streamHint: d.identifier,
        sourceOrigin: 'Internet Archive',
        sourceUrl: `https://archive.org/details/${encodeURIComponent(d.identifier)}`,
      }));
    } catch {
      return [];
    }
  }

  async getStreamUrl(track: Track): Promise<StreamResolution> {
    const identifier = track.streamHint;
    if (!identifier) throw new Error('Missing Archive.org identifier');
    const metaRes = await fetch(`https://archive.org/metadata/${encodeURIComponent(identifier)}`, {
      signal: AbortSignal.timeout(7000),
    });
    if (!metaRes.ok) throw new Error('Could not load Archive.org item metadata');
    const meta = (await metaRes.json()) as {
      files?: Array<{ name?: string; format?: string }>;
    };
    const audioFile = (meta.files ?? []).find(
      (f) => f.name && /\.(mp3|ogg|flac|m4a|wav)$/i.test(f.name)
    );
    if (!audioFile?.name) {
      throw new Error('No playable audio file found in this Archive.org item');
    }
    return {
      url: `https://archive.org/download/${encodeURIComponent(identifier)}/${encodeURIComponent(audioFile.name)}`,
    };
  }
}

/* -------------------------------------------------------------------------- */
/* 9. Cloud & OAuth Services (Direct Token + Desktop Rust Loopback Proxy)     */
/* -------------------------------------------------------------------------- */

export class GoogleDriveProvider implements MusicSourceProvider {
  readonly descriptor: SourceDescriptor = {
    id: 'gdrive',
    name: 'Google Drive',
    category: 'cloud-drive',
    description:
      'Connect your Google Drive audio library using an OAuth 2.0 Bearer access token (or desktop Rust loopback proxy + OS keyring).',
    protocol: 'Google Drive v3 OAuth + Loopback',
    capabilities: ['MP3 / FLAC / M4A in Drive', 'Search', 'Per-Device History Sync'],
    desktopProxyRequired: true,
    configFields: [
      {
        key: 'accessToken',
        label: 'Google OAuth Access Token',
        placeholder: 'ya29.a0... (from Google OAuth Playground or Tauri Keyring)',
        secret: true,
      },
    ],
  };

  private token: string | null = null;
  private tracks: Track[] = [];

  authState(): SourceAuthState {
    return this.token ? 'connected' : 'needs-desktop-proxy';
  }

  async authenticate(cfg?: Record<string, string>): Promise<boolean> {
    const token = cfg?.accessToken?.trim();
    if (!token) return false;
    try {
      const q = encodeURIComponent("mimeType contains 'audio/' and trashed = false");
      const res = await fetch(
        `https://www.googleapis.com/drive/v3/files?q=${q}&pageSize=50&fields=files(id,name,mimeType,size)`,
        {
          headers: { Authorization: `Bearer ${token}` },
          signal: AbortSignal.timeout(8000),
        }
      );
      if (!res.ok) return false;
      const data = (await res.json()) as {
        files?: Array<{ id: string; name: string; mimeType?: string }>;
      };
      this.token = token;
      this.tracks = (data.files ?? []).map((f) => {
        const meta = parseLocalAudioPath(f.name, f.name);
        return {
          id: `gdrive:${f.id}`,
          sourceId: this.descriptor.id,
          sourceName: this.descriptor.name,
          title: meta.title,
          artist: meta.artist,
          album: 'Google Drive',
          format: meta.format,
          streamHint: f.id,
        };
      });
      return true;
    } catch {
      return false;
    }
  }

  disconnect(): void {
    this.token = null;
    this.tracks = [];
  }

  async listTracks(): Promise<Track[]> {
    return [...this.tracks];
  }

  async search(query: string): Promise<Track[]> {
    return searchTracksSmart(this.tracks, query, 200);
  }

  async getStreamUrl(track: Track): Promise<StreamResolution> {
    if (!this.token || !track.streamHint) throw new Error('Google Drive not connected');
    const res = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(track.streamHint)}?alt=media`,
      { headers: { Authorization: `Bearer ${this.token}` } }
    );
    if (!res.ok) throw new Error(`Google Drive stream failed (${res.status})`);
    const blob = await res.blob();
    return { url: URL.createObjectURL(blob), revokeOnCleanup: true };
  }
}

export class DesktopProxyServiceStub implements MusicSourceProvider {
  readonly descriptor: SourceDescriptor;
  private savedConfig: Record<string, string> | null = null;
  private tracks: Track[] = [];
  private externalConnected = false;
  private accountLabel?: string;

  constructor(descriptor: SourceDescriptor) {
    this.descriptor = descriptor;
    this.hydratePersistedState();
  }

  private get storageKey(): string {
    return `cloudplay_linked_source_v1_${this.descriptor.id}`;
  }

  private hydratePersistedState(): void {
    if (typeof window === 'undefined') return;
    try {
      const raw = window.localStorage.getItem(this.storageKey);
      if (!raw) return;
      const parsed = JSON.parse(raw) as {
        connected?: boolean;
        accountLabel?: string;
        tracks?: Track[];
      };
      if (parsed.connected) {
        this.externalConnected = true;
      }
      if (typeof parsed.accountLabel === 'string' && parsed.accountLabel.trim()) {
        this.accountLabel = parsed.accountLabel.trim();
      }
      if (Array.isArray(parsed.tracks) && parsed.tracks.length > 0) {
        this.tracks = parsed.tracks.filter((t) => Boolean(t && t.id && t.title));
        this.externalConnected = true;
      }
    } catch {
      // Ignore corrupt localStorage entries
    }
  }

  private persistExternalState(): void {
    if (typeof window === 'undefined') return;
    try {
      if (!this.externalConnected && this.tracks.length === 0) {
        window.localStorage.removeItem(this.storageKey);
        return;
      }
      window.localStorage.setItem(
        this.storageKey,
        JSON.stringify({
          connected: this.externalConnected,
          accountLabel: this.accountLabel,
          tracks: this.tracks.slice(0, 500),
        })
      );
    } catch {
      // Ignore quota errors
    }
  }

  getConnectionLabel(): string | undefined {
    return this.accountLabel;
  }

  /**
   * Marks this source connected (or disconnected) from an external OAuth or
   * importer workflow (such as SoundCloud OAuth 2.0 or Bandcamp Purchases/Playlists).
   */
  markExternalConnected(connected: boolean, accountLabel?: string): void {
    this.externalConnected = connected;
    if (connected) {
      if (accountLabel?.trim()) {
        this.accountLabel = accountLabel.trim();
      }
    } else {
      this.savedConfig = null;
      this.accountLabel = undefined;
      this.tracks = [];
    }
    this.persistExternalState();
  }

  /**
   * Merges tracks imported from SoundCloud OAuth or Bandcamp Purchases/Playlists
   * directly into this provider so they appear under Connected Sources, count
   * toward source totals, and participate in library filtering & Checked Only shuffle.
   */
  ingestExternalTracks(incoming: Track[], accountLabel?: string): number {
    this.externalConnected = true;
    if (accountLabel?.trim()) {
      this.accountLabel = accountLabel.trim();
    }
    const byId = new Map<string, Track>();
    for (const existing of this.tracks) {
      byId.set(existing.id, existing);
    }
    for (const t of incoming) {
      if (!t || !t.id) continue;
      byId.set(t.id, {
        ...t,
        sourceId: this.descriptor.id,
        sourceName: t.sourceName || this.descriptor.name,
      });
    }
    this.tracks = Array.from(byId.values());
    this.persistExternalState();
    return this.tracks.length;
  }

  authState(): SourceAuthState {
    return this.savedConfig || this.externalConnected ? 'connected' : 'needs-desktop-proxy';
  }

  async authenticate(cfg?: Record<string, string>): Promise<boolean> {
    if (!cfg) return false;
    const values = Object.values(cfg).map((v) => v.trim());
    if (values.length === 0 || values.some((v) => !v)) return false;

    // Live Plex verification when Plex Server URL + Token are entered
    if (this.descriptor.id === 'plex' && cfg.serverUrl && cfg.token) {
      try {
        const base = cfg.serverUrl.replace(/\/+$/, '');
        const res = await fetch(
          `${base}/library/sections?X-Plex-Token=${encodeURIComponent(cfg.token)}`,
          { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(7000) }
        );
        if (!res.ok) return false;
        this.savedConfig = { ...cfg };
        return true;
      } catch {
        return false;
      }
    }

    // Live SoundCloud OAuth token verification against api.soundcloud.com/me/tracks
    if (this.descriptor.id === 'soundcloud' && cfg.accessToken) {
      try {
        const res = await fetch('https://api.soundcloud.com/me/tracks?limit=30', {
          headers: { Authorization: `OAuth ${cfg.accessToken.trim()}` },
          signal: AbortSignal.timeout(7000),
        });
        if (!res.ok) return false;
        const items = (await res.json()) as Array<{
          id: number;
          title?: string;
          genre?: string;
          permalink_url?: string;
          duration?: number;
          user?: { username?: string };
          artwork_url?: string;
        }>;
        this.savedConfig = { ...cfg };
        this.externalConnected = true;
        this.tracks = (Array.isArray(items) ? items : []).map((t) => {
          const cleanGenre = normalizeGenreTag(t.genre) ?? undefined;
          return {
            id: `soundcloud:${t.id}`,
            sourceId: this.descriptor.id,
            sourceName: this.descriptor.name,
            title: t.title || `SoundCloud Track ${t.id}`,
            artist: t.user?.username || 'SoundCloud Artist',
            album: cleanGenre ? `SoundCloud · ${cleanGenre}` : 'SoundCloud',
            genre: cleanGenre,
            genreSource: cleanGenre ? 'provider' : undefined,
            durationSec: t.duration ? Math.round(t.duration / 1000) : undefined,
            artworkUrl: t.artwork_url,
            format: 'STREAM',
            streamHint: String(t.id),
            sourceOrigin: 'SoundCloud',
            sourceUrl: t.permalink_url || 'https://soundcloud.com',
          };
        });
        this.persistExternalState();
        return true;
      } catch {
        return false;
      }
    }

    // Save desktop loopback proxy credentials for Dropbox / WebDAV / S3
    this.savedConfig = { ...cfg };
    return true;
  }

  disconnect(): void {
    this.savedConfig = null;
    this.externalConnected = false;
    this.accountLabel = undefined;
    this.tracks = [];
    this.persistExternalState();
  }

  async listTracks(): Promise<Track[]> {
    return [...this.tracks];
  }

  async search(query: string): Promise<Track[]> {
    return searchTracksSmart(this.tracks, query, 200);
  }

  async getStreamUrl(track: Track): Promise<StreamResolution> {
    if (track.streamHint && /^https:\/\//i.test(track.streamHint)) {
      return { url: track.streamHint, revokeOnCleanup: false };
    }
    throw new Error(
      `${this.descriptor.name}: direct stream URL unavailable for this item. Open it on ${this.descriptor.name} or import downloaded audio files.`
    );
  }

  async setNativeLike(track: Track, liked: boolean): Promise<NativeLikeResult> {
    const nativeId = track.streamHint || track.id.replace(`${this.descriptor.id}:`, '');
    if (this.descriptor.id === 'soundcloud') {
      const token = this.savedConfig?.accessToken?.trim();
      const nativeUrl = track.sourceUrl || 'https://soundcloud.com';
      if (!token) {
        return {
          status: 'queued-auth',
          message: liked
            ? 'Saved in Favorites · Connect SoundCloud OAuth in Sources to sync Like natively'
            : 'Removed from Favorites',
          nativeUrl,
        };
      }
      try {
        const res = await fetch(
          `https://api.soundcloud.com/likes/tracks/${encodeURIComponent(nativeId)}`,
          {
            method: liked ? 'POST' : 'DELETE',
            headers: { Authorization: `OAuth ${token}` },
            signal: AbortSignal.timeout(7000),
          }
        );
        if (res.ok) {
          return {
            status: 'synced',
            message: liked
              ? 'Saved in Favorites & liked natively on SoundCloud'
              : 'Removed from Favorites & unliked on SoundCloud',
            nativeUrl,
          };
        }
        return {
          status: 'queued-auth',
          message: `Saved in Favorites · SoundCloud returned ${res.status}`,
          nativeUrl,
        };
      } catch {
        return {
          status: 'queued-auth',
          message: 'Saved in Favorites · SoundCloud browser CORS blocked direct write (desktop proxy supported)',
          nativeUrl,
        };
      }
    }

    if (this.descriptor.id === 'plex' && this.savedConfig?.serverUrl && this.savedConfig?.token) {
      try {
        const base = this.savedConfig.serverUrl.replace(/\/+$/, '');
        const rating = liked ? 10 : -1;
        const res = await fetch(
          `${base}/:/rate?key=${encodeURIComponent(nativeId)}&identifier=com.plexapp.plugins.library&rating=${rating}&X-Plex-Token=${encodeURIComponent(this.savedConfig.token)}`,
          { method: 'PUT', signal: AbortSignal.timeout(6000) }
        );
        if (res.ok) {
          return {
            status: 'synced',
            message: liked
              ? 'Saved in Favorites & rated natively on Plex'
              : 'Removed from Favorites & cleared rating on Plex',
          };
        }
      } catch {
        // Fall through
      }
    }

    return {
      status: 'local-only',
      message: liked ? `Saved in Favorites (${this.descriptor.name})` : 'Removed from Favorites',
      nativeUrl: track.sourceUrl,
    };
  }
}

export function createDesktopCloudStubs(): MusicSourceProvider[] {
  return [
    new GoogleDriveProvider(),
    new DesktopProxyServiceStub({
      id: 'soundcloud',
      name: 'SoundCloud',
      category: 'streaming-bridge',
      description:
        'Connect via SoundCloud OAuth 2.0 access token (SoundCloud blocks plain email/password logins) or import SoundCloud JSON playlists below.',
      protocol: 'OAuth 2.0 PKCE + Rust Loopback',
      capabilities: ['OAuth Token Auth', 'Single-Use Refresh Guard', 'Playlist JSON Import'],
      desktopProxyRequired: true,
      configFields: [
        {
          key: 'accessToken',
          label: 'SoundCloud OAuth Access Token',
          placeholder: '2-29xxxx-... (requires SoundCloud OAuth token)',
          secret: true,
        },
      ],
    }),
    new DesktopProxyServiceStub({
      id: 'plex',
      name: 'Plex Media Server',
      category: 'self-hosted',
      description:
        'Connect your personal Plex music server (free for local streaming) using your Plex server URL and X-Plex-Token.',
      protocol: 'Plex Token API + Loopback Proxy',
      capabilities: ['Lossless Direct Play', 'Smart Collections', 'Multi-Library'],
      desktopProxyRequired: true,
      configFields: [
        { key: 'serverUrl', label: 'Plex Server URL', placeholder: 'http://localhost:32400' },
        { key: 'token', label: 'X-Plex-Token', placeholder: 'Your Plex auth token', secret: true },
      ],
    }),
    new DesktopProxyServiceStub({
      id: 'dropbox',
      name: 'Dropbox & OneDrive',
      category: 'cloud-drive',
      description:
        'Mount audio folders from Dropbox, Microsoft OneDrive, or Nextcloud WebDAV through the desktop loopback proxy.',
      protocol: 'OAuth 2.0 / WebDAV + Loopback',
      capabilities: ['Folder Sync', 'Byte-Range Seeking', 'Keyring Token Vault'],
      desktopProxyRequired: true,
      configFields: [
        { key: 'serverUrl', label: 'WebDAV URL (or dropbox://)', placeholder: 'https://cloud.example.com/remote.php/dav/files/user' },
        { key: 'token', label: 'OAuth Token / App Password', placeholder: '••••••••', secret: true },
      ],
    }),
    new DesktopProxyServiceStub({
      id: 'bandcamp-local',
      name: 'Bandcamp & Hi-Res Buckets',
      category: 'streaming-bridge',
      description:
        'Bandcamp has no public streaming login API—download your Bandcamp FLAC/MP3 purchases into your Local Folder or Navidrome/Jellyfin for instant lossless playback.',
      protocol: 'Local FLAC / S3 / B2 Bridge',
      capabilities: ['Lossless FLAC Downloads', '24-bit/192kHz Ready', 'Zero Subscription'],
      desktopProxyRequired: true,
      configFields: [
        { key: 'bucketUrl', label: 'Optional S3 / B2 / WebDAV URL', placeholder: 'https://music-bucket.example.com' },
        { key: 'token', label: 'Access Token', placeholder: 'Optional bearer token', secret: true },
      ],
    }),
  ];
}

