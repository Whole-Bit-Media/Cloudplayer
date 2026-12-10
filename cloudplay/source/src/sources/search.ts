import { Track } from './types';

/**
 * Normalizes text for forgiving, accent- and punctuation-insensitive music search.
 * e.g. "Beyoncé — Don't Hurt Yourself (feat. Jack)" -> "beyonce don t hurt yourself feat jack"
 */
export function normalizeSearchText(input: string): string {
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

/**
 * Multi-token, accent- and punctuation-insensitive, relevance-ranked track search.
 * Supports queries combining artist + title + album + genre + format + source in any order.
 */
export function searchTracksSmart(tracks: Track[], query: string, maxResults = 500): Track[] {
  const normQuery = normalizeSearchText(query);
  if (!normQuery) return tracks.slice(0, maxResults);

  const tokens = normQuery.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return tracks.slice(0, maxResults);
  const compactQuery = compactSearchText(normQuery);

  const scored: Array<{ track: Track; score: number }> = [];

  for (const track of tracks) {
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

    let allMatch = true;
    let score = 0;

    for (const token of tokens) {
      if (title.includes(token)) {
        score += 20;
        if (title.startsWith(token) || title.includes(` ${token}`)) score += 8;
      } else if (artist.includes(token)) {
        score += 16;
        if (artist.startsWith(token) || artist.includes(` ${token}`)) score += 6;
      } else if (album.includes(token)) {
        score += 11;
      } else if (genre.includes(token)) {
        score += 9;
      } else if (
        sourceOrigin.includes(token) ||
        sourceName.includes(token) ||
        format.includes(token) ||
        ytId.includes(token)
      ) {
        score += 6;
      } else if (token.length >= 2 && compactCombined.includes(token)) {
        score += 7;
      } else {
        allMatch = false;
        break;
      }
    }

    if (!allMatch) {
      // Fallback: compact phrase match (e.g. "lofi" matching "Lo-Fi", "hiphop" matching "Hip-Hop")
      if (compactQuery.length >= 2 && compactCombined.includes(compactQuery)) {
        score += 15;
      } else {
        continue;
      }
    }

    // Phrase & exact match boosts
    if (title === normQuery) score += 140;
    else if (title.startsWith(normQuery)) score += 90;
    else if (title.includes(normQuery)) score += 55;

    if (artist === normQuery) score += 120;
    else if (artist.startsWith(normQuery)) score += 75;
    else if (artist.includes(normQuery)) score += 45;

    if (album === normQuery) score += 95;
    else if (album.startsWith(normQuery)) score += 50;
    else if (album.includes(normQuery)) score += 30;

    if (genre && genre === normQuery) score += 40;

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
