import { decodeId3v1GenreCode, normalizeGenreTag } from './genres';
import type { Track } from './types';

export interface ExtractedAudioTags {
  title?: string;
  artist?: string;
  album?: string;
  genre?: string;
  year?: number;
  createdAt?: number;
}

const CURRENT_MAX_YEAR = new Date().getFullYear() + 2;

export function parseTagDateToCreated(raw: string | undefined): { year?: number; createdAt?: number } {
  if (!raw) return {};
  const text = raw.trim();
  if (!text) return {};

  // Match YYYY-MM-DD or YYYY/MM/DD or YYYY-MM or standalone YYYY
  const iso = text.match(/\b((?:19|20)\d{2})(?:[-/.](\d{1,2})(?:[-/.](\d{1,2}))?)?\b/);
  if (!iso) return {};
  const year = Number(iso[1]);
  if (!Number.isFinite(year) || year < 1900 || year > CURRENT_MAX_YEAR) return {};
  const month = iso[2] ? Math.max(1, Math.min(12, Number(iso[2]))) : 1;
  const day = iso[3] ? Math.max(1, Math.min(31, Number(iso[3]))) : 1;
  const createdAt = Date.UTC(year, month - 1, day);
  return { year, createdAt };
}

export function extractYearFromText(text: string | undefined): number | undefined {
  if (!text) return undefined;
  // Prefer bracketed/parenthesized years like "(2024)", "[2021]" or leading "2023 - Album"
  const bracketed = text.match(/[\[(]\s*((?:19|20)\d{2})\s*[\])]/);
  if (bracketed) {
    const y = Number(bracketed[1]);
    if (y >= 1900 && y <= CURRENT_MAX_YEAR) return y;
  }
  const prefixed = text.match(/(?:^|[\\/])\s*((?:19|20)\d{2})\s*[-–—_\s]+/);
  if (prefixed) {
    const y = Number(prefixed[1]);
    if (y >= 1900 && y <= CURRENT_MAX_YEAR) return y;
  }
  const suffixed = text.match(/[-–—]\s*((?:19|20)\d{2})\s*$/);
  if (suffixed) {
    const y = Number(suffixed[1]);
    if (y >= 1900 && y <= CURRENT_MAX_YEAR) return y;
  }
  return undefined;
}

/**
 * Returns the canonical creation timestamp (epoch ms) for a track/album:
 * embedded creation date -> releaseYear -> album/folder year -> fileModifiedAt -> addedAt.
 */
export function getTrackCreationTimestamp(track: Pick<Track, 'createdAt' | 'releaseYear' | 'album' | 'sourceOrigin' | 'localRelativePath' | 'fileModifiedAt' | 'addedAt'>): number {
  if (typeof track.createdAt === 'number' && Number.isFinite(track.createdAt) && track.createdAt > 0) {
    return track.createdAt;
  }
  if (
    typeof track.releaseYear === 'number' &&
    Number.isFinite(track.releaseYear) &&
    track.releaseYear >= 1900 &&
    track.releaseYear <= CURRENT_MAX_YEAR
  ) {
    return Date.UTC(track.releaseYear, 0, 1);
  }
  const textYear =
    extractYearFromText(track.album) ??
    extractYearFromText(track.sourceOrigin) ??
    extractYearFromText(track.localRelativePath);
  if (textYear) {
    return Date.UTC(textYear, 0, 1);
  }
  if (typeof track.fileModifiedAt === 'number' && Number.isFinite(track.fileModifiedAt) && track.fileModifiedAt > 0) {
    return track.fileModifiedAt;
  }
  if (typeof track.addedAt === 'number' && Number.isFinite(track.addedAt) && track.addedAt > 0) {
    return track.addedAt;
  }
  return 0;
}

export function getTrackCreationYear(track: Pick<Track, 'createdAt' | 'releaseYear' | 'album' | 'sourceOrigin' | 'localRelativePath' | 'fileModifiedAt' | 'addedAt'>): number | undefined {
  if (
    typeof track.releaseYear === 'number' &&
    Number.isFinite(track.releaseYear) &&
    track.releaseYear >= 1900 &&
    track.releaseYear <= CURRENT_MAX_YEAR
  ) {
    return track.releaseYear;
  }
  const ts = getTrackCreationTimestamp(track);
  if (ts > 0) {
    const y = new Date(ts).getUTCFullYear();
    if (y >= 1900 && y <= CURRENT_MAX_YEAR) return y;
  }
  return undefined;
}

function decodeText(bytes: Uint8Array, encodingByte: number): string {
  try {
    if (encodingByte === 0) {
      // ISO-8859-1 / Latin-1
      let out = '';
      for (let i = 0; i < bytes.length; i++) {
        if (bytes[i] === 0) break;
        out += String.fromCharCode(bytes[i]);
      }
      return out.trim();
    }
    if (encodingByte === 1 || encodingByte === 2) {
      // UTF-16 with BOM (1) or UTF-16BE (2)
      let start = 0;
      let label: 'utf-16le' | 'utf-16be' = encodingByte === 2 ? 'utf-16be' : 'utf-16le';
      if (bytes.length >= 2) {
        if (bytes[0] === 0xff && bytes[1] === 0xfe) {
          label = 'utf-16le';
          start = 2;
        } else if (bytes[0] === 0xfe && bytes[1] === 0xff) {
          label = 'utf-16be';
          start = 2;
        }
      }
      const decoded = new TextDecoder(label).decode(bytes.subarray(start));
      return decoded.replace(/\u0000+$/g, '').replace(/\u0000/g, ' / ').trim();
    }
    if (encodingByte === 3) {
      const decoded = new TextDecoder('utf-8').decode(bytes);
      return decoded.replace(/\u0000+$/g, '').replace(/\u0000/g, ' / ').trim();
    }
  } catch {
    // Fallback to UTF-8
  }
  return new TextDecoder('utf-8', { fatal: false })
    .decode(bytes)
    .replace(/\u0000+$/g, '')
    .trim();
}

function readSynchsafe32(view: DataView, offset: number): number {
  return (
    ((view.getUint8(offset) & 0x7f) << 21) |
    ((view.getUint8(offset + 1) & 0x7f) << 14) |
    ((view.getUint8(offset + 2) & 0x7f) << 7) |
    (view.getUint8(offset + 3) & 0x7f)
  );
}

function readAscii(bytes: Uint8Array, start: number, len: number): string {
  let out = '';
  const end = Math.min(bytes.length, start + len);
  for (let i = start; i < end; i++) {
    out += String.fromCharCode(bytes[i]);
  }
  return out;
}

function parseId3v2(bytes: Uint8Array): ExtractedAudioTags {
  const tags: ExtractedAudioTags = {};
  if (bytes.length < 10) return tags;
  if (bytes[0] !== 0x49 || bytes[1] !== 0x44 || bytes[2] !== 0x33) return tags; // "ID3"

  const major = bytes[3];
  if (major < 2 || major > 4) return tags;
  const flags = bytes[5];
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tagSize = readSynchsafe32(view, 6);
  const limit = Math.min(bytes.length, 10 + tagSize);

  let pos = 10;
  // Skip optional extended header in ID3v2.3 / v2.4
  if (major >= 3 && (flags & 0x40) !== 0 && pos + 4 <= limit) {
    const extSize = major === 4 ? readSynchsafe32(view, pos) : view.getUint32(pos, false);
    pos += major === 4 ? Math.max(6, extSize) : 4 + extSize;
  }

  let framesRead = 0;
  while (pos < limit && framesRead < 80) {
    framesRead += 1;
    if (major === 2) {
      if (pos + 6 > limit) break;
      const frameId = readAscii(bytes, pos, 3);
      if (frameId === '\0\0\0' || !/^[A-Z0-9]{3}$/.test(frameId)) break;
      const frameSize = (bytes[pos + 3] << 16) | (bytes[pos + 4] << 8) | bytes[pos + 5];
      pos += 6;
      if (frameSize <= 0 || pos + frameSize > limit) break;
      const data = bytes.subarray(pos, pos + frameSize);
      pos += frameSize;
      if (data.length < 2) continue;
      const value = decodeText(data.subarray(1), data[0]);
      if (!value) continue;
      if (frameId === 'TT2' && !tags.title) tags.title = value;
      else if (frameId === 'TP1' && !tags.artist) tags.artist = value;
      else if (frameId === 'TAL' && !tags.album) tags.album = value;
      else if (frameId === 'TCO' && !tags.genre) tags.genre = value;
      else if ((frameId === 'TYE' || frameId === 'TRD') && !tags.createdAt) {
        const parsed = parseTagDateToCreated(value);
        if (parsed.year) tags.year = parsed.year;
        if (parsed.createdAt) tags.createdAt = parsed.createdAt;
      }
    } else {
      if (pos + 10 > limit) break;
      const frameId = readAscii(bytes, pos, 4);
      if (frameId === '\0\0\0\0' || !/^[A-Z0-9]{4}$/.test(frameId)) break;
      const frameSize =
        major === 4 ? readSynchsafe32(view, pos + 4) : view.getUint32(pos + 4, false);
      pos += 10;
      if (frameSize <= 0 || pos + frameSize > limit) break;
      if (
        frameId === 'TIT2' ||
        frameId === 'TPE1' ||
        frameId === 'TALB' ||
        frameId === 'TCON' ||
        frameId === 'TDRC' ||
        frameId === 'TYER' ||
        frameId === 'TDOR' ||
        frameId === 'TORY' ||
        frameId === 'TDRL'
      ) {
        const data = bytes.subarray(pos, pos + frameSize);
        if (data.length >= 2) {
          const value = decodeText(data.subarray(1), data[0]);
          if (value) {
            if (frameId === 'TIT2' && !tags.title) tags.title = value;
            else if (frameId === 'TPE1' && !tags.artist) tags.artist = value;
            else if (frameId === 'TALB' && !tags.album) tags.album = value;
            else if (frameId === 'TCON' && !tags.genre) tags.genre = value;
            else if (
              frameId === 'TDRC' ||
              frameId === 'TDOR' ||
              frameId === 'TDRL' ||
              frameId === 'TYER' ||
              frameId === 'TORY'
            ) {
              const parsed = parseTagDateToCreated(value);
              // Prefer more specific recording/release date (TDRC/TDRL) over bare year if available
              if (parsed.createdAt && (!tags.createdAt || frameId === 'TDRC')) {
                tags.createdAt = parsed.createdAt;
                if (parsed.year) tags.year = parsed.year;
              } else if (parsed.year && !tags.year) {
                tags.year = parsed.year;
              }
            }
          }
        }
      }
      pos += frameSize;
      if (tags.title && tags.artist && tags.album && tags.genre && tags.createdAt) break;
    }
  }

  return tags;
}

function parseId3v1(tail: Uint8Array): ExtractedAudioTags {
  const tags: ExtractedAudioTags = {};
  if (tail.length < 128) return tags;
  const start = tail.length - 128;
  if (tail[start] !== 0x54 || tail[start + 1] !== 0x41 || tail[start + 2] !== 0x47) {
    return tags; // "TAG"
  }
  const readTrim = (off: number, len: number) =>
    readAscii(tail, start + off, len).replace(/\u0000+$/g, '').trim();

  const title = readTrim(3, 30);
  const artist = readTrim(33, 30);
  const album = readTrim(63, 30);
  const yearStr = readTrim(93, 4);
  const genreByte = tail[start + 127];

  if (title) tags.title = title;
  if (artist) tags.artist = artist;
  if (album) tags.album = album;
  const parsedDate = parseTagDateToCreated(yearStr);
  if (parsedDate.year) tags.year = parsedDate.year;
  if (parsedDate.createdAt) tags.createdAt = parsedDate.createdAt;
  const decodedGenre = decodeId3v1GenreCode(genreByte);
  if (decodedGenre) tags.genre = decodedGenre;
  return tags;
}

function parseFlacVorbisComments(bytes: Uint8Array): ExtractedAudioTags {
  const tags: ExtractedAudioTags = {};
  if (bytes.length < 12) return tags;
  if (readAscii(bytes, 0, 4) !== 'fLaC') return tags;

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let pos = 4;
  while (pos + 4 <= bytes.length) {
    const header = bytes[pos];
    const isLast = (header & 0x80) !== 0;
    const blockType = header & 0x7f;
    const blockLen = (bytes[pos + 1] << 16) | (bytes[pos + 2] << 8) | bytes[pos + 3];
    pos += 4;
    if (pos + blockLen > bytes.length) break;

    if (blockType === 4) {
      // VORBIS_COMMENT
      let cPos = pos;
      if (cPos + 4 > pos + blockLen) break;
      const vendorLen = view.getUint32(cPos, true);
      cPos += 4 + vendorLen;
      if (cPos + 4 > pos + blockLen) break;
      const count = Math.min(200, view.getUint32(cPos, true));
      cPos += 4;
      const decoder = new TextDecoder('utf-8', { fatal: false });
      for (let i = 0; i < count; i++) {
        if (cPos + 4 > pos + blockLen) break;
        const len = view.getUint32(cPos, true);
        cPos += 4;
        if (cPos + len > pos + blockLen) break;
        const entry = decoder.decode(bytes.subarray(cPos, cPos + len));
        cPos += len;
        const eq = entry.indexOf('=');
        if (eq <= 0) continue;
        const key = entry.slice(0, eq).trim().toUpperCase();
        const val = entry.slice(eq + 1).trim();
        if (!val) continue;
        if (key === 'TITLE' && !tags.title) tags.title = val;
        else if ((key === 'ARTIST' || key === 'ALBUMARTIST') && !tags.artist) tags.artist = val;
        else if (key === 'ALBUM' && !tags.album) tags.album = val;
        else if (key === 'GENRE' && !tags.genre) tags.genre = val;
        else if (
          (key === 'DATE' ||
            key === 'ORIGINALDATE' ||
            key === 'YEAR' ||
            key === 'RELEASEDATE' ||
            key === 'CREATION_TIME') &&
          !tags.createdAt
        ) {
          const parsed = parseTagDateToCreated(val);
          if (parsed.year) tags.year = parsed.year;
          if (parsed.createdAt) tags.createdAt = parsed.createdAt;
        }
      }
      break;
    }

    pos += blockLen;
    if (isLast) break;
  }

  return tags;
}

function parseMp4Ilst(bytes: Uint8Array): ExtractedAudioTags {
  const tags: ExtractedAudioTags = {};
  if (bytes.length < 16) return tags;
  if (readAscii(bytes, 4, 4) !== 'ftyp') return tags;

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const decoder = new TextDecoder('utf-8', { fatal: false });

  const scanAtoms = (start: number, end: number, depth: number) => {
    if (depth > 8) return;
    let pos = start;
    while (pos + 8 <= end) {
      let size = view.getUint32(pos, false);
      const type = readAscii(bytes, pos + 4, 4);
      let headerSize = 8;
      if (size === 1 && pos + 16 <= end) {
        // 64-bit extended size (read lower 32 bits safely)
        size = view.getUint32(pos + 12, false);
        headerSize = 16;
      } else if (size === 0) {
        size = end - pos;
      }
      if (size < headerSize || pos + size > end) break;
      const bodyStart = pos + headerSize;
      const bodyEnd = pos + size;

      if (type === 'moov' || type === 'udta' || type === 'ilst') {
        scanAtoms(bodyStart, bodyEnd, depth + 1);
      } else if (type === 'meta') {
        // FullBox: 4 bytes version+flags before children
        if (bodyStart + 4 < bodyEnd) {
          scanAtoms(bodyStart + 4, bodyEnd, depth + 1);
        }
      } else if (
        type === '\u00a9nam' ||
        type === '\u00a9ART' ||
        type === '\u00a9alb' ||
        type === '\u00a9gen' ||
        type === '\u00a9day' ||
        type === 'gnre'
      ) {
        // Locate child 'data' atom inside tag atom
        let cPos = bodyStart;
        while (cPos + 16 <= bodyEnd) {
          const cSize = view.getUint32(cPos, false);
          const cType = readAscii(bytes, cPos + 4, 4);
          if (cSize < 16 || cPos + cSize > bodyEnd) break;
          if (cType === 'data') {
            const payload = bytes.subarray(cPos + 16, cPos + cSize);
            if (type === 'gnre' && payload.length >= 2) {
              // MP4 gnre is 1-indexed ID3v1 code
              const code = ((payload[0] << 8) | payload[1]) - 1;
              const decoded = decodeId3v1GenreCode(code);
              if (decoded && !tags.genre) tags.genre = decoded;
            } else {
              const text = decoder.decode(payload).replace(/\u0000+$/g, '').trim();
              if (text) {
                if (type === '\u00a9nam' && !tags.title) tags.title = text;
                else if (type === '\u00a9ART' && !tags.artist) tags.artist = text;
                else if (type === '\u00a9alb' && !tags.album) tags.album = text;
                else if (type === '\u00a9gen' && !tags.genre) tags.genre = text;
                else if (type === '\u00a9day' && !tags.createdAt) {
                  const parsed = parseTagDateToCreated(text);
                  if (parsed.year) tags.year = parsed.year;
                  if (parsed.createdAt) tags.createdAt = parsed.createdAt;
                }
              }
            }
            break;
          }
          cPos += cSize;
        }
      }

      pos = bodyEnd;
    }
  };

  scanAtoms(0, bytes.length, 0);
  return tags;
}

/**
 * Reads lightweight embedded audio tags (ID3v2, ID3v1, FLAC Vorbis Comment, MP4 ilst)
 * from header/tail byte slices of a local File without loading the full audio file.
 */
export async function readEmbeddedAudioTags(file: File): Promise<ExtractedAudioTags> {
  try {
    const ext = (file.name.match(/\.([^.]+)$/)?.[1] || '').toLowerCase();
    const isAudioExt = /^(mp3|flac|m4a|mp4|aac|alac|aiff|wav|ogg|opus)$/.test(ext);
    if (!isAudioExt && !file.type.startsWith('audio/')) {
      return {};
    }

    const headSize = Math.min(file.size, 131_072); // first 128 KB
    const headBuf = await file.slice(0, headSize).arrayBuffer();
    const headBytes = new Uint8Array(headBuf);

    let tags: ExtractedAudioTags = {};

    if (headBytes.length >= 4 && headBytes[0] === 0x49 && headBytes[1] === 0x44 && headBytes[2] === 0x33) {
      tags = parseId3v2(headBytes);
    } else if (headBytes.length >= 4 && readAscii(headBytes, 0, 4) === 'fLaC') {
      tags = parseFlacVorbisComments(headBytes);
    } else if (headBytes.length >= 8 && readAscii(headBytes, 4, 4) === 'ftyp') {
      tags = parseMp4Ilst(headBytes);
      // Some M4A files place 'moov' at the end of the file — check last 128 KB if needed
      if (!tags.genre && !tags.title && file.size > headSize) {
        const tailStart = Math.max(0, file.size - 131_072);
        const tailBuf = await file.slice(tailStart, file.size).arrayBuffer();
        const tailBytes = new Uint8Array(tailBuf);
        // Look for 'moov' box in tail slice
        const tailText = readAscii(tailBytes, 0, Math.min(tailBytes.length, 65536));
        const moovIdx = tailText.indexOf('moov');
        if (moovIdx >= 4) {
          const synthetic = new Uint8Array(8 + (tailBytes.length - (moovIdx - 4)));
          synthetic.set([0, 0, 0, 8, 0x66, 0x74, 0x79, 0x70], 0); // dummy 8-byte ftyp
          synthetic.set(tailBytes.subarray(moovIdx - 4), 8);
          const tailTags = parseMp4Ilst(synthetic);
          tags = { ...tailTags, ...tags };
        }
      }
    }

    // Fallback to ID3v1 tail (last 128 bytes) for MP3 files missing ID3v2 tags
    if (ext === 'mp3' && (!tags.title || !tags.artist || !tags.genre || !tags.createdAt) && file.size >= 128) {
      const tailBuf = await file.slice(file.size - 128, file.size).arrayBuffer();
      const v1 = parseId3v1(new Uint8Array(tailBuf));
      tags = {
        title: tags.title || v1.title,
        artist: tags.artist || v1.artist,
        album: tags.album || v1.album,
        genre: tags.genre || v1.genre,
        year: tags.year || v1.year,
        createdAt: tags.createdAt || v1.createdAt,
      };
    }

    // Normalize extracted genre strictly so "Other"/"12"/"Unknown" are dropped cleanly
    if (tags.genre) {
      tags.genre = normalizeGenreTag(tags.genre) ?? undefined;
    }

    return tags;
  } catch {
    return {};
  }
}

function detectImageMimeFromMagic(bytes: Uint8Array, fallback?: string): string | null {
  if (bytes.length < 4) return null;
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'image/png';
  if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) return 'image/gif';
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }
  if (fallback && /^image\/(jpeg|jpg|png|webp|gif)$/i.test(fallback)) {
    return fallback.toLowerCase() === 'image/jpg' ? 'image/jpeg' : fallback.toLowerCase();
  }
  return null;
}

function findImageMagicOffset(bytes: Uint8Array, start: number, maxScan = 48): number {
  const limit = Math.min(bytes.length - 4, start + maxScan);
  for (let i = Math.max(0, start); i <= limit; i++) {
    if (
      (bytes[i] === 0xff && bytes[i + 1] === 0xd8 && bytes[i + 2] === 0xff) ||
      (bytes[i] === 0x89 && bytes[i + 1] === 0x50 && bytes[i + 2] === 0x4e && bytes[i + 3] === 0x47)
    ) {
      return i;
    }
  }
  return -1;
}

function extractId3v2Artwork(bytes: Uint8Array): Blob | null {
  if (bytes.length < 16) return null;
  if (bytes[0] !== 0x49 || bytes[1] !== 0x44 || bytes[2] !== 0x33) return null; // "ID3"

  const major = bytes[3];
  if (major < 2 || major > 4) return null;
  const flags = bytes[5];
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tagSize = readSynchsafe32(view, 6);
  const limit = Math.min(bytes.length, 10 + tagSize);

  let pos = 10;
  if (major >= 3 && (flags & 0x40) !== 0 && pos + 4 <= limit) {
    const extSize = major === 4 ? readSynchsafe32(view, pos) : view.getUint32(pos, false);
    pos += major === 4 ? Math.max(6, extSize) : 4 + extSize;
  }

  let fallbackBlob: Blob | null = null;
  let framesRead = 0;

  while (pos < limit && framesRead < 120) {
    framesRead += 1;
    if (major === 2) {
      if (pos + 6 > limit) break;
      const frameId = readAscii(bytes, pos, 3);
      if (frameId === '\0\0\0' || !/^[A-Z0-9]{3}$/.test(frameId)) break;
      const frameSize = (bytes[pos + 3] << 16) | (bytes[pos + 4] << 8) | bytes[pos + 5];
      pos += 6;
      if (frameSize <= 0 || pos + frameSize > limit) break;
      if (frameId === 'PIC' && frameSize > 16) {
        const frame = bytes.subarray(pos, pos + frameSize);
        const enc = frame[0];
        const fmt = readAscii(frame, 1, 3).toUpperCase();
        const picType = frame[4];
        let descEnd = 5;
        if (enc === 1 || enc === 2) {
          while (descEnd + 1 < frame.length && !(frame[descEnd] === 0 && frame[descEnd + 1] === 0)) {
            descEnd += 2;
          }
          descEnd += 2;
        } else {
          while (descEnd < frame.length && frame[descEnd] !== 0) descEnd += 1;
          descEnd += 1;
        }
        let imgStart = descEnd;
        const magicIdx = findImageMagicOffset(frame, Math.max(5, descEnd - 2), 32);
        if (magicIdx >= 0) imgStart = magicIdx;
        if (imgStart < frame.length - 16) {
          const imgBytes = frame.slice(imgStart);
          const mime =
            detectImageMimeFromMagic(
              imgBytes,
              fmt === 'PNG' ? 'image/png' : 'image/jpeg'
            ) || 'image/jpeg';
          const blob = new Blob([imgBytes], { type: mime });
          if (picType === 3) return blob;
          if (!fallbackBlob) fallbackBlob = blob;
        }
      }
      pos += frameSize;
    } else {
      if (pos + 10 > limit) break;
      const frameId = readAscii(bytes, pos, 4);
      if (frameId === '\0\0\0\0' || !/^[A-Z0-9]{4}$/.test(frameId)) break;
      let frameSize =
        major === 4 ? readSynchsafe32(view, pos + 4) : view.getUint32(pos + 4, false);
      // Fallback for non-compliant ID3v2.4 taggers that write raw uint32 sizes
      if (major === 4 && (frameSize <= 0 || pos + 10 + frameSize > limit)) {
        const rawSize = view.getUint32(pos + 4, false);
        if (rawSize > 0 && pos + 10 + rawSize <= limit) {
          frameSize = rawSize;
        }
      }
      pos += 10;
      if (frameSize <= 0 || pos + frameSize > limit) break;

      if (frameId === 'APIC' && frameSize > 24) {
        const frame = bytes.subarray(pos, pos + frameSize);
        const enc = frame[0];
        let mimeEnd = 1;
        while (mimeEnd < frame.length && frame[mimeEnd] !== 0) mimeEnd += 1;
        const mimeStr = readAscii(frame, 1, mimeEnd - 1).trim().toLowerCase();
        if (mimeStr !== '-->' && mimeEnd + 2 < frame.length) {
          const picType = frame[mimeEnd + 1];
          let descEnd = mimeEnd + 2;
          if (enc === 1 || enc === 2) {
            while (
              descEnd + 1 < frame.length &&
              !(frame[descEnd] === 0 && frame[descEnd + 1] === 0)
            ) {
              descEnd += 2;
            }
            descEnd += 2;
          } else {
            while (descEnd < frame.length && frame[descEnd] !== 0) descEnd += 1;
            descEnd += 1;
          }
          let imgStart = descEnd;
          const magicIdx = findImageMagicOffset(frame, Math.max(mimeEnd + 2, descEnd - 2), 40);
          if (magicIdx >= 0) imgStart = magicIdx;
          if (imgStart < frame.length - 16) {
            const imgBytes = frame.slice(imgStart);
            const mime = detectImageMimeFromMagic(imgBytes, mimeStr);
            if (mime) {
              const blob = new Blob([imgBytes], { type: mime });
              if (picType === 3) return blob;
              if (!fallbackBlob) fallbackBlob = blob;
            }
          }
        }
      }
      pos += frameSize;
    }
  }

  return fallbackBlob;
}

function extractFlacArtwork(bytes: Uint8Array): Blob | null {
  if (bytes.length < 32) return null;
  if (readAscii(bytes, 0, 4) !== 'fLaC') return null;

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let pos = 4;
  let fallbackBlob: Blob | null = null;

  while (pos + 4 <= bytes.length) {
    const header = bytes[pos];
    const isLast = (header & 0x80) !== 0;
    const blockType = header & 0x7f;
    const blockLen = (bytes[pos + 1] << 16) | (bytes[pos + 2] << 8) | bytes[pos + 3];
    pos += 4;
    if (pos + blockLen > bytes.length) break;

    if (blockType === 6 && blockLen > 32) {
      // METADATA_BLOCK_PICTURE
      let p = pos;
      const end = pos + blockLen;
      const picType = view.getUint32(p, false);
      p += 4;
      if (p + 4 > end) break;
      const mimeLen = view.getUint32(p, false);
      p += 4;
      if (p + mimeLen + 4 > end) break;
      const mimeStr = readAscii(bytes, p, mimeLen).trim().toLowerCase();
      p += mimeLen;
      const descLen = view.getUint32(p, false);
      p += 4 + descLen + 16; // skip description + width/height/depth/colors
      if (p + 4 <= end && mimeStr !== '-->') {
        const dataLen = view.getUint32(p, false);
        p += 4;
        if (dataLen > 16 && p + dataLen <= end) {
          const imgBytes = bytes.slice(p, p + dataLen);
          const mime = detectImageMimeFromMagic(imgBytes, mimeStr);
          if (mime) {
            const blob = new Blob([imgBytes], { type: mime });
            if (picType === 3) return blob;
            if (!fallbackBlob) fallbackBlob = blob;
          }
        }
      }
    }

    pos += blockLen;
    if (isLast) break;
  }

  return fallbackBlob;
}

function extractMp4Artwork(bytes: Uint8Array): Blob | null {
  if (bytes.length < 32) return null;
  if (readAscii(bytes, 4, 4) !== 'ftyp') return null;

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let foundBlob: Blob | null = null;

  const scanAtoms = (start: number, end: number, depth: number) => {
    if (depth > 8 || foundBlob) return;
    let pos = start;
    while (pos + 8 <= end && !foundBlob) {
      let size = view.getUint32(pos, false);
      const type = readAscii(bytes, pos + 4, 4);
      let headerSize = 8;
      if (size === 1 && pos + 16 <= end) {
        size = view.getUint32(pos + 12, false);
        headerSize = 16;
      } else if (size === 0) {
        size = end - pos;
      }
      if (size < headerSize || pos + size > end) break;
      const bodyStart = pos + headerSize;
      const bodyEnd = pos + size;

      if (type === 'moov' || type === 'udta' || type === 'ilst') {
        scanAtoms(bodyStart, bodyEnd, depth + 1);
      } else if (type === 'meta') {
        if (bodyStart + 4 < bodyEnd) {
          scanAtoms(bodyStart + 4, bodyEnd, depth + 1);
        }
      } else if (type === 'covr') {
        let cPos = bodyStart;
        while (cPos + 16 <= bodyEnd) {
          const cSize = view.getUint32(cPos, false);
          const cType = readAscii(bytes, cPos + 4, 4);
          if (cSize < 16 || cPos + cSize > bodyEnd) break;
          if (cType === 'data') {
            const dataTypeFlag = view.getUint32(cPos + 8, false);
            const imgBytes = bytes.slice(cPos + 16, cPos + cSize);
            const fallbackMime =
              dataTypeFlag === 14 ? 'image/png' : dataTypeFlag === 13 ? 'image/jpeg' : undefined;
            const mime = detectImageMimeFromMagic(imgBytes, fallbackMime);
            if (mime && imgBytes.length > 16) {
              foundBlob = new Blob([imgBytes], { type: mime });
              return;
            }
          }
          cPos += cSize;
        }
      }

      pos = bodyEnd;
    }
  };

  scanAtoms(0, bytes.length, 0);
  return foundBlob;
}

/**
 * Extracts embedded album cover artwork (MP3 ID3v2 APIC/PIC, FLAC PICTURE,
 * M4A/MP4/ALAC covr) from a local audio file slice without loading the full file.
 */
export async function readEmbeddedAudioArtwork(file: File): Promise<Blob | null> {
  try {
    const ext = (file.name.match(/\.([^.]+)$/)?.[1] || '').toLowerCase();
    const isAudioExt = /^(mp3|flac|m4a|mp4|aac|alac|aiff)$/.test(ext);
    if (!isAudioExt && !file.type.startsWith('audio/')) {
      return null;
    }

    // Read up to 2.5 MB header slice so high-res embedded album covers parse completely
    const headSize = Math.min(file.size, 2_500_000);
    const headBuf = await file.slice(0, headSize).arrayBuffer();
    const headBytes = new Uint8Array(headBuf);

    if (
      headBytes.length >= 4 &&
      headBytes[0] === 0x49 &&
      headBytes[1] === 0x44 &&
      headBytes[2] === 0x33
    ) {
      return extractId3v2Artwork(headBytes);
    }

    if (headBytes.length >= 4 && readAscii(headBytes, 0, 4) === 'fLaC') {
      return extractFlacArtwork(headBytes);
    }

    if (headBytes.length >= 8 && readAscii(headBytes, 4, 4) === 'ftyp') {
      const fromHead = extractMp4Artwork(headBytes);
      if (fromHead) return fromHead;

      // Some M4A files place 'moov' (containing covr) at the end of the file
      if (file.size > headSize) {
        const tailLen = Math.min(file.size, 2_000_000);
        const tailBuf = await file.slice(file.size - tailLen, file.size).arrayBuffer();
        const tailBytes = new Uint8Array(tailBuf);
        // Locate 'moov' box in the tail slice
        for (let i = 4; i < tailBytes.length - 4; i++) {
          if (
            tailBytes[i] === 0x6d &&
            tailBytes[i + 1] === 0x6f &&
            tailBytes[i + 2] === 0x6f &&
            tailBytes[i + 3] === 0x76
          ) {
            const synthetic = new Uint8Array(8 + (tailBytes.length - (i - 4)));
            synthetic.set([0, 0, 0, 8, 0x66, 0x74, 0x79, 0x70], 0);
            synthetic.set(tailBytes.subarray(i - 4), 8);
            const fromTail = extractMp4Artwork(synthetic);
            if (fromTail) return fromTail;
          }
        }
      }
    }

    return null;
  } catch {
    return null;
  }
}
