import { Track } from './types';

/**
 * Mirrors cloudplay-import/src/matcher.rs rules:
 * - Unicode NFD normalization & diacritic stripping across all languages
 * - Strips leading "The", "feat./ft.", and non-version bracketed tags like "(Remastered)"
 * - Preserves version words (live, remix, acoustic, instrumental, demo, karaoke, unplugged)
 *   so "Song (Live)" never substitutes for "Song", while "Song (2024 Remaster)" does.
 * - Cross-source fallback tries OTHER connected sources before same-source copies,
 *   and if either copy lacks artist metadata, durations must agree within 3 seconds.
 */

const VERSION_WORDS = [
  'live',
  'remix',
  'acoustic',
  'instrumental',
  'demo',
  'karaoke',
  'unplugged',
] as const;

export function foldUnicode(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function extractVersionTags(raw: string): string[] {
  const folded = foldUnicode(raw);
  const found = new Set<string>();

  // Inspect parenthetical, bracketed, or " - " suffix segments
  const bracketMatches = folded.match(/[\(\[]([^\)\]]+)[\)\]]/g) ?? [];
  const dashSplit = folded.split(/\s+-\s+/).slice(1);
  const inspectSegments = [...bracketMatches, ...dashSplit];

  for (const seg of inspectSegments) {
    for (const vw of VERSION_WORDS) {
      const re = new RegExp(`\\b${vw}\\b`, 'i');
      if (re.test(seg)) {
        found.add(vw);
      }
    }
  }

  return Array.from(found).sort();
}

function cleanCoreText(raw: string, stripLeadingThe: boolean): string {
  let s = foldUnicode(raw);
  // Remove bracketed sections (remastered, deluxe, explicit, etc.)
  s = s.replace(/[\(\[][^\)\]]*[\)\]]/g, ' ');
  // Remove trailing " - remastered / radio edit / version..." suffixes
  s = s.replace(/\s+-\s+(remaster(ed)?|deluxe|bonus|explicit|clean|live|remix|acoustic|instrumental|demo|karaoke|unplugged|version|mix|edit).*$/i, '');
  // Remove featuring credits
  s = s.replace(/\b(feat\.?|ft\.?|featuring)\b.*$/i, '');
  if (stripLeadingThe) {
    s = s.replace(/^the\s+/, '');
  }
  // Keep alphanumeric only
  s = s.replace(/[^a-z0-9]+/g, ' ').trim();
  return s;
}

export interface MatchKey {
  titleCore: string;
  artistCore: string;
  versions: string[];
  key: string;
}

export function computeMatchKey(title: string, artist: string): MatchKey {
  const versions = extractVersionTags(title);
  const titleCore = cleanCoreText(title, false);
  const artistCore = cleanCoreText(artist, true);
  const versionSuffix = versions.length > 0 ? `|v:${versions.join(',')}` : '';
  return {
    titleCore,
    artistCore,
    versions,
    key: `${artistCore}::${titleCore}${versionSuffix}`,
  };
}

export function tracksMatch(a: Pick<Track, 'title' | 'artist' | 'durationSec'>, b: Pick<Track, 'title' | 'artist' | 'durationSec'>): boolean {
  const ka = computeMatchKey(a.title, a.artist);
  const kb = computeMatchKey(b.title, b.artist);

  if (!ka.titleCore || ka.titleCore !== kb.titleCore) return false;
  if (ka.versions.join(',') !== kb.versions.join(',')) return false;

  if (ka.artistCore && kb.artistCore) {
    return ka.artistCore === kb.artistCore;
  }

  // If either copy has no artist, durations must agree within 3s (or skip if neither has duration)
  if (a.durationSec && b.durationSec) {
    return Math.abs(a.durationSec - b.durationSec) <= 3;
  }
  return false;
}

/**
 * Finds cross-source fallback copies of a track, prioritizing OTHER sources first
 * before alternate copies on the same source.
 */
export function findAlternateCopies(failedTrack: Track, allTracks: Track[]): Track[] {
  const otherSources: Track[] = [];
  const sameSource: Track[] = [];

  for (const candidate of allTracks) {
    if (candidate.id === failedTrack.id) continue;
    if (!tracksMatch(failedTrack, candidate)) continue;
    if (candidate.sourceId !== failedTrack.sourceId) {
      otherSources.push(candidate);
    } else {
      sameSource.push(candidate);
    }
  }

  return [...otherSources, ...sameSource];
}

/**
 * Deduplicates tracks across sources for Random and Sources shuffle modes,
 * keeping the first copy while retaining alternates in the full catalog as fallbacks.
 */
export function deduplicateTracks(tracks: Track[]): Track[] {
  const seen = new Set<string>();
  const unique: Track[] = [];
  for (const t of tracks) {
    const mk = computeMatchKey(t.title, t.artist);
    const dedupeKey = mk.artistCore ? mk.key : `${mk.titleCore}::${Math.round(t.durationSec ?? 0)}`;
    if (!seen.has(dedupeKey)) {
      seen.add(dedupeKey);
      unique.push(t);
    }
  }
  return unique;
}
