import { computeMatchKey, tracksMatch } from '../sources/match';
import { Track } from '../sources/types';

export type ImportedPlaylistFormat = 'm3u' | 'itunes-xml' | 'wpl' | 'ram' | 'opml' | 'soundcloud-json';

export interface ImportedEntry {
  rawTitle: string;
  rawArtist: string;
  rawAlbum?: string;
  durationSec?: number;
  location?: string;
  matchKey: string;
}

export interface MatchedImportRow {
  entry: ImportedEntry;
  matchedTrack: Track | null;
  alternates: Track[];
  status: 'matched' | 'unmatched';
}

export interface PlaylistImportResult {
  playlistName: string;
  format: ImportedPlaylistFormat;
  entries: ImportedEntry[];
  matchedRows: MatchedImportRow[];
  matchedCount: number;
}

function parseM3U(content: string): ImportedEntry[] {
  const lines = content.split(/\r?\n/);
  const entries: ImportedEntry[] = [];
  let pendingMeta: { durationSec?: number; title: string; artist: string } | null = null;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    if (line.startsWith('#EXTM3U')) continue;

    if (line.startsWith('#EXTINF:')) {
      const rest = line.slice('#EXTINF:'.length);
      const commaIdx = rest.indexOf(',');
      const durStr = commaIdx >= 0 ? rest.slice(0, commaIdx).trim() : '-1';
      const label = commaIdx >= 0 ? rest.slice(commaIdx + 1).trim() : '';
      const durNum = parseInt(durStr, 10);
      const dashParts = label.split(/\s+-\s+/);
      const artist = dashParts.length >= 2 ? dashParts[0].trim() : '';
      const title = dashParts.length >= 2 ? dashParts.slice(1).join(' - ').trim() : label;
      pendingMeta = {
        durationSec: Number.isFinite(durNum) && durNum > 0 ? durNum : undefined,
        artist,
        title,
      };
    } else if (!line.startsWith('#')) {
      const fileStem = decodeURIComponent(line.split(/[\\/]/).pop() || line).replace(/\.[^.]+$/, '');
      const title = pendingMeta?.title || fileStem;
      const artist = pendingMeta?.artist || '';
      entries.push({
        rawTitle: title,
        rawArtist: artist,
        durationSec: pendingMeta?.durationSec,
        location: line,
        matchKey: computeMatchKey(title, artist).key,
      });
      pendingMeta = null;
    }
  }
  return entries;
}

function parseItunesXml(content: string): ImportedEntry[] {
  const doc = new DOMParser().parseFromString(content, 'text/xml');
  const dicts = Array.from(doc.querySelectorAll('plist > dict > dict > dict'));
  const entries: ImportedEntry[] = [];

  for (const dict of dicts) {
    const children = Array.from(dict.children);
    const kv = new Map<string, string>();
    for (let i = 0; i < children.length - 1; i++) {
      if (children[i].tagName === 'key') {
        kv.set(children[i].textContent?.trim() || '', children[i + 1].textContent?.trim() || '');
      }
    }
    const title = kv.get('Name');
    if (!title) continue;
    const artist = kv.get('Artist') || '';
    const album = kv.get('Album') || undefined;
    const totalMs = Number(kv.get('Total Time'));
    entries.push({
      rawTitle: title,
      rawArtist: artist,
      rawAlbum: album,
      durationSec: Number.isFinite(totalMs) && totalMs > 0 ? Math.round(totalMs / 1000) : undefined,
      location: kv.get('Location'),
      matchKey: computeMatchKey(title, artist).key,
    });
  }
  return entries;
}

function parseWpl(content: string): ImportedEntry[] {
  const doc = new DOMParser().parseFromString(content, 'text/xml');
  const mediaNodes = Array.from(doc.querySelectorAll('media'));
  return mediaNodes
    .map((node) => {
      const src = node.getAttribute('src') || '';
      const titleAttr = node.getAttribute('trackTitle') || '';
      const artistAttr = node.getAttribute('trackArtist') || '';
      const stem = decodeURIComponent(src.split(/[\\/]/).pop() || src).replace(/\.[^.]+$/, '');
      const dashParts = stem.split(/\s+-\s+/);
      const artist = artistAttr || (dashParts.length >= 2 ? dashParts[0].trim() : '');
      const title = titleAttr || (dashParts.length >= 2 ? dashParts.slice(1).join(' - ').trim() : stem);
      if (!title) return null;
      return {
        rawTitle: title,
        rawArtist: artist,
        location: src,
        matchKey: computeMatchKey(title, artist).key,
      } as ImportedEntry;
    })
    .filter((x): x is ImportedEntry => x !== null);
}

function parseRamRmp(content: string): ImportedEntry[] {
  if (content.includes('<TRACK') || content.includes('<TITLE')) {
    const doc = new DOMParser().parseFromString(content, 'text/xml');
    const tracks = Array.from(doc.querySelectorAll('TRACK'));
    return tracks
      .map((tr) => {
        const title = tr.querySelector('TITLE')?.textContent?.trim() || '';
        const artist = tr.querySelector('ARTIST')?.textContent?.trim() || '';
        const album = tr.querySelector('ALBUM')?.textContent?.trim() || undefined;
        const loc = tr.querySelector('FILENAME')?.textContent?.trim() || undefined;
        if (!title) return null;
        return {
          rawTitle: title,
          rawArtist: artist,
          rawAlbum: album,
          location: loc,
          matchKey: computeMatchKey(title, artist).key,
        } as ImportedEntry;
      })
      .filter((x): x is ImportedEntry => x !== null);
  }

  return content
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#') && !line.startsWith('--'))
    .map((url) => {
      const stem = decodeURIComponent(url.split(/[\\/]/).pop() || url).replace(/\.[^.]+$/, '');
      return {
        rawTitle: stem,
        rawArtist: '',
        location: url,
        matchKey: computeMatchKey(stem, '').key,
      };
    });
}

function parseOpml(content: string): ImportedEntry[] {
  const doc = new DOMParser().parseFromString(content, 'text/xml');
  const outlines = Array.from(doc.querySelectorAll('outline[xmlUrl]'));
  return outlines.map((o) => {
    const title = o.getAttribute('text') || o.getAttribute('title') || 'Podcast Feed';
    const xmlUrl = o.getAttribute('xmlUrl') || '';
    return {
      rawTitle: title,
      rawArtist: 'Podcast OPML',
      location: xmlUrl,
      matchKey: computeMatchKey(title, 'Podcast OPML').key,
    };
  });
}

function parseSoundCloudJson(content: string): ImportedEntry[] {
  try {
    const parsed = JSON.parse(content) as
      | { tracks?: Array<{ title?: string; user?: { username?: string }; duration?: number }> }
      | Array<{ title?: string; user?: { username?: string }; duration?: number }>;
    const list = Array.isArray(parsed) ? parsed : parsed.tracks ?? [];
    return list
      .filter((t) => Boolean(t.title))
      .map((t) => {
        const title = t.title || '';
        const artist = t.user?.username || '';
        return {
          rawTitle: title,
          rawArtist: artist,
          durationSec: t.duration ? Math.round(t.duration / 1000) : undefined,
          matchKey: computeMatchKey(title, artist).key,
        };
      });
  } catch {
    return [];
  }
}

export function detectFormat(fileName: string, content: string): ImportedPlaylistFormat {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.m3u') || lower.endsWith('.m3u8')) return 'm3u';
  if (lower.endsWith('.wpl')) return 'wpl';
  if (lower.endsWith('.ram') || lower.endsWith('.rmp')) return 'ram';
  if (lower.endsWith('.opml')) return 'opml';
  if (lower.endsWith('.json')) return 'soundcloud-json';
  if (lower.endsWith('.xml') || content.includes('<plist')) return 'itunes-xml';
  if (content.includes('<smil')) return 'wpl';
  if (content.includes('<opml')) return 'opml';
  if (content.trim().startsWith('{') || content.trim().startsWith('[')) return 'soundcloud-json';
  return 'm3u';
}

export function parseAndMatchPlaylist(
  fileName: string,
  content: string,
  catalog: Track[]
): PlaylistImportResult {
  const format = detectFormat(fileName, content);
  let entries: ImportedEntry[] = [];

  switch (format) {
    case 'm3u':
      entries = parseM3U(content);
      break;
    case 'itunes-xml':
      entries = parseItunesXml(content);
      break;
    case 'wpl':
      entries = parseWpl(content);
      break;
    case 'ram':
      entries = parseRamRmp(content);
      break;
    case 'opml':
      entries = parseOpml(content);
      break;
    case 'soundcloud-json':
      entries = parseSoundCloudJson(content);
      break;
  }

  const matchedRows: MatchedImportRow[] = entries.map((entry) => {
    const loc = entry.location?.trim() || '';
    const ytVidMatch = loc.match(
      /(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\?[^\s]*v=|embed\/|shorts\/|live\/|v\/))([a-zA-Z0-9_-]{11})/i
    );
    const ytListMatch = loc.match(/[?&]list=([a-zA-Z0-9_-]{10,})/i);
    if (ytVidMatch?.[1] || ytListMatch?.[1]) {
      const vid = ytVidMatch?.[1];
      const pl = ytListMatch?.[1];
      const existing = catalog.find(
        (t) =>
          (vid && t.youtubeVideoId === vid) ||
          (!vid && pl && t.youtubePlaylistId === pl)
      );
      const synthesized: Track =
        existing ?? {
          id: vid ? `youtube:${vid}` : `youtube-pl:${pl}`,
          sourceId: 'youtube',
          sourceName: 'YouTube',
          title:
            entry.rawTitle && !entry.rawTitle.startsWith('watch?') && entry.rawTitle !== vid
              ? entry.rawTitle
              : vid
                ? `YouTube Video (${vid})`
                : `YouTube Playlist (${pl?.slice(0, 12)})`,
          artist: entry.rawArtist || 'YouTube',
          album: pl ? `YouTube Playlist (${pl.slice(0, 10)})` : 'YouTube Video Deck',
          artworkUrl: vid ? `https://i.ytimg.com/vi/${vid}/hqdefault.jpg` : undefined,
          format: vid ? 'YT VIDEO' : 'YT PLAYLIST',
          mediaKind: 'video',
          youtubeVideoId: vid,
          youtubePlaylistId: pl,
          streamHint: vid || pl,
          sourceUrl: loc,
        };
      return {
        entry: {
          ...entry,
          rawTitle: synthesized.title,
          rawArtist: synthesized.artist,
        },
        matchedTrack: synthesized,
        alternates: [],
        status: 'matched',
      };
    }

    const matches = catalog.filter((track) =>
      tracksMatch(
        { title: entry.rawTitle, artist: entry.rawArtist, durationSec: entry.durationSec },
        track
      )
    );
    return {
      entry,
      matchedTrack: matches[0] ?? null,
      alternates: matches.slice(1),
      status: matches.length > 0 ? 'matched' : 'unmatched',
    };
  });

  const playlistName = fileName.replace(/\.[^.]+$/, '') || 'Imported Playlist';

  return {
    playlistName,
    format,
    entries,
    matchedRows,
    matchedCount: matchedRows.filter((r) => r.status === 'matched').length,
  };
}

export const SAMPLE_M3U_CONTENT = `#EXTM3U
#EXTINF:48,CloudPlay Studio Ensemble - Travertine Resonance (2025 Remaster)
/Music/Studio/01 - Travertine Resonance.flac
#EXTINF:52,CloudPlay Studio Ensemble - Nocturne in Slate Minor
/Music/Studio/02 - Nocturne in Slate Minor.mp3
#EXTINF:44,K. Lindqvist & Modular Lab - Copper Harmonic Study No. 4
/Music/Analog/Copper Harmonic Study No. 4.wav
#EXTINF:56,K. Lindqvist & Modular Lab - Solstice Architecture (Live Studio Cut)
/Music/Analog/Solstice Architecture (Live Studio Cut).flac
#EXTINF:210,Boards of Canada - Roygbiv
/Music/Archive/Roygbiv.mp3
`;
