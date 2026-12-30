import { Track } from './types';

/**
 * Normalizes text for forgiving, accent- and punctuation-insensitive music search.
 * e.g. "Beyoncé — Don't Hurt Yourself (feat. Jack)" -> "beyonce don t hurt yourself feat jack"
 */
export function normalizeSearchText(input: string): string {
  if (!input) return '';
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function compactSearchText(normalized: string): string {
  return normalized.replace(/\s+/g, '');
}

interface NormalizedTrackIndex {
  sig: string;
  title: string;
  artist: string;
  album: string;
  genre: string;
  sourceName: string;
  sourceOrigin: string;
  format: string;
  ytId: string;
  combined: string;
  compactCombined: string;
}

const trackIndexCache = new WeakMap<Track, NormalizedTrackIndex>();

function getTrackIndex(track: Track): NormalizedTrackIndex {
  const sig = `${track.title ?? ''}\0${track.artist ?? ''}\0${track.album ?? ''}\0${track.genre ?? ''}`;
  const cached = trackIndexCache.get(track);
  if (cached && cached.sig === sig) {
    return cached;
  }

  const title = normalizeSearchText(track.title || '');
  const artist = normalizeSearchText(track.artist || '');
  const album = normalizeSearchText(track.album || '');
  const genre = normalizeSearchText(track.genre || '');
  const sourceName = normalizeSearchText(track.sourceName || '');
  const sourceOrigin = normalizeSearchText(track.sourceOrigin || '');
  const format = normalizeSearchText(track.format || '');
  const ytId = (track.youtubeVideoId || track.youtubePlaylistId || '').toLowerCase();
  const combined = `${title} ${artist} ${album} ${genre} ${sourceName} ${sourceOrigin} ${format} ${ytId}`;
  const compactCombined = compactSearchText(combined);

  const entry: NormalizedTrackIndex = {
    sig,
    title,
    artist,
    album,
    genre,
    sourceName,
    sourceOrigin,
    format,
    ytId,
    combined,
    compactCombined,
  };
  trackIndexCache.set(track, entry);
  return entry;
}

/**
 * Multi-token, accent- and punctuation-insensitive, relevance-ranked track search.
 * Uses a per-Track WeakMap normalized index so typing is instantaneous even on 30,000+ tracks.
 */
export function searchTracksSmart(tracks: Track[], query: string, maxResults = 500): Track[] {
  const normQuery = normalizeSearchText(query);
  if (!normQuery) return tracks.slice(0, maxResults);

  const tokens = normQuery.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return tracks.slice(0, maxResults);
  const compactQuery = compactSearchText(normQuery);

  const scored: Array<{ track: Track; score: number }> = [];

  for (let i = 0; i < tracks.length; i++) {
    const track = tracks[i];
    const idx = getTrackIndex(track);

    // Ultra-fast single-pass rejection before per-field scoring
    let allMatch = true;
    let score = 0;

    for (let t = 0; t < tokens.length; t++) {
      const token = tokens[t];
      if (!idx.combined.includes(token)) {
        if (token.length >= 2 && idx.compactCombined.includes(token)) {
          score += 7;
          continue;
        }
        allMatch = false;
        break;
      }

      if (idx.title.includes(token)) {
        score += 20;
        if (idx.title.startsWith(token) || idx.title.includes(` ${token}`)) score += 8;
      } else if (idx.artist.includes(token)) {
        score += 16;
        if (idx.artist.startsWith(token) || idx.artist.includes(` ${token}`)) score += 6;
      } else if (idx.album.includes(token)) {
        score += 11;
      } else if (idx.genre.includes(token)) {
        score += 9;
      } else if (
        idx.sourceOrigin.includes(token) ||
        idx.sourceName.includes(token) ||
        idx.format.includes(token) ||
        idx.ytId.includes(token)
      ) {
        score += 6;
      } else {
        score += 5;
      }
    }

    if (!allMatch) {
      // Fallback: compact phrase match (e.g. "lofi" matching "Lo-Fi", "hiphop" matching "Hip-Hop")
      if (compactQuery.length >= 2 && idx.compactCombined.includes(compactQuery)) {
        score += 15;
      } else {
        continue;
      }
    }

    // Phrase & exact match boosts
    if (idx.title === normQuery) score += 140;
    else if (idx.title.startsWith(normQuery)) score += 90;
    else if (idx.title.includes(normQuery)) score += 55;

    if (idx.artist === normQuery) score += 120;
    else if (idx.artist.startsWith(normQuery)) score += 75;
    else if (idx.artist.includes(normQuery)) score += 45;

    if (idx.album === normQuery) score += 95;
    else if (idx.album.startsWith(normQuery)) score += 50;
    else if (idx.album.includes(normQuery)) score += 30;

    if (idx.genre && idx.genre === normQuery) score += 40;

    // Slight boost for user's local & saved YouTube library over generic discovery hits on ties
    if (track.sourceId === 'local' || track.sourceId === 'youtube') {
      score += 4;
    }

    scored.push({ track, score });
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return (a.track.title || '').localeCompare(b.track.title || '');
  });

  return scored.slice(0, maxResults).map((s) => s.track);
}
