import { decodeId3v1GenreCode, normalizeGenreTag } from './genres';

export interface ExtractedAudioTags {
  title?: string;
  artist?: string;
  album?: string;
  genre?: string;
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
    } else {
      if (pos + 10 > limit) break;
      const frameId = readAscii(bytes, pos, 4);
      if (frameId === '\0\0\0\0' || !/^[A-Z0-9]{4}$/.test(frameId)) break;
      const frameSize =
        major === 4 ? readSynchsafe32(view, pos + 4) : view.getUint32(pos + 4, false);
      pos += 10;
      if (frameSize <= 0 || pos + frameSize > limit) break;
      if (frameId === 'TIT2' || frameId === 'TPE1' || frameId === 'TALB' || frameId === 'TCON') {
        const data = bytes.subarray(pos, pos + frameSize);
        if (data.length >= 2) {
          const value = decodeText(data.subarray(1), data[0]);
          if (value) {
            if (frameId === 'TIT2' && !tags.title) tags.title = value;
            else if (frameId === 'TPE1' && !tags.artist) tags.artist = value;
            else if (frameId === 'TALB' && !tags.album) tags.album = value;
            else if (frameId === 'TCON' && !tags.genre) tags.genre = value;
          }
        }
      }
      pos += frameSize;
      if (tags.title && tags.artist && tags.album && tags.genre) break;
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
  const genreByte = tail[start + 127];

  if (title) tags.title = title;
  if (artist) tags.artist = artist;
  if (album) tags.album = album;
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
    if (ext === 'mp3' && (!tags.title || !tags.artist || !tags.genre) && file.size >= 128) {
      const tailBuf = await file.slice(file.size - 128, file.size).arrayBuffer();
      const v1 = parseId3v1(new Uint8Array(tailBuf));
      tags = {
        title: tags.title || v1.title,
        artist: tags.artist || v1.artist,
        album: tags.album || v1.album,
        genre: tags.genre || v1.genre,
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
