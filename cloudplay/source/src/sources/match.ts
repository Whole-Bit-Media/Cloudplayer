import {
  getTrackCleanGenre,
  hasUnknownOrGenericArtist,
  isTrackImage,
  isUntitledOrNumberedTrack,
} from './genres';
import { Track } from './types';

/**
 * Canonical cross-source track matcher & duplicate-recording eliminator:
 * - Unicode NFD normalization & diacritic stripping across all languages
 * - Strips leading track/disc numbers ("01 - ", "1-02 ", "Track 03 - "),
 *   file extensions (".mp3", ".flac"), duplicate copy suffixes ("(1)", " - copy"),
 *   YouTube/streaming boilerplate ("Official Video", "Official Audio", "HD", "Lyrics"),
 *   leading "The", "feat./ft.", and non-version bracketed tags like "(Remastered)"
 * - Strips repeated artist prefix inside song titles ("Daft Punk - One More Time" -> "One More Time")
 * - Preserves true musical version words (live, remix, acoustic, instrumental, demo,
 *   karaoke, unplugged, acapella) so "Song (Live)" stays distinct from studio "Song"
 * - Scores duplicate recordings by metadata & playback quality so the cleanest,
 *   best-tagged recording wins and inherits missing artwork/genre/duration
 */

const VERSION_WORDS = [
  'live',
  'remix',
  'acoustic',
  'instrumental',
  'demo',
  'karaoke',
  'unplugged',
  'acapella',
] as const;

const MEDIA_EXT_SUFFIX_RE =
  /\.(mp3|flac|wav|ogg|opus|m4a|aac|aiff|alac|wma|oga|mp4|m4v|mov|mkv|webm|avi|wmv)$/i;

const LEADING_TRACK_NUM_RE =
  /^(?:(?:disc|cd)\s*\d+\s*[-._]?\s*)?(?:track\s*)?(?:\d{1,2}\s*[-.]\s*)?\d{1,3}(?:\s*[-._)\]]+\s*|\s+)(?=[a-z])/i;

const COPY_SUFFIX_RE =
  /(?:\s*[\(\[]\s*(?:copy(?:\s*[-–—_#:.]*\s*\d+)?|#?\d+)\s*[\)\]]|(?:\s*[-–—_#:.]+\s*|\s+)\bcopy(?:\s*[-–—_#:.]*\s*\d+)?)\s*$/i;

const EXPLICIT_COPY_ONLY_RE =
  /(?:\s*(?:[\(\[]\s*(?:copy(?:\s*[-–—_#:.]*\s*\d+)?|#?\d+)\s*[\)\]]|(?:\s*[-–—_#:.]+\s*|\s+)\bcopy(?:\s*[-–—_#:.]*\s*\d+)?))+\s*$/i;

const TRAILING_BOILERPLATE_RE =
  /\s*(?:[-–—|]\s*(?:official\s+(?:music\s+)?video|official\s+audio|official\s+lyric\s+video|official\s+visualizer|lyric\s+video|lyrics|music\s+video|audio\s+only|audio|full\s+song|hd|4k|hq|remaster(?:ed)?(?:\s*\d{4})?|\d{4}\s+remaster(?:ed)?|deluxe(?:\s+edition)?|bonus(?:\s+track)?|explicit|clean|album\s+version|single\s+version|original\s+mix|radio\s+edit|stereo|mono|live|remix|acoustic|instrumental|demo|karaoke|unplugged|a\s*capella|acapella|version|mix|edit).*)+$/i;

/**
 * Iteratively strips explicit OS/download duplicate-copy suffixes ("Song (1)",
 * "Song [2]", "Song - copy", "Song copy 2", "Song (copy)") while leaving legitimate
 * numbered song titles ("Ambient 1", "Ambient 2", "Part 2", "Movement 3", "1999") intact.
 */
export function stripTrailingCopySuffixes(input: string): string {
  let current = input.trim();
  for (let i = 0; i < 6; i++) {
    const next = current.replace(COPY_SUFFIX_RE, '').trim();
    if (next === current) break;
    const alphaNumRemainder = next.replace(/[^a-z0-9]/gi, '');
    if (alphaNumRemainder.length < 2) break;
    current = next;
  }
  return current;
}

function hasTrailingCopySuffix(rawTitle: string): boolean {
  const withoutExt = foldUnicode(rawTitle || '').replace(MEDIA_EXT_SUFFIX_RE, '').trim();
  if (!withoutExt) return false;
  if (stripTrailingCopySuffixes(withoutExt) !== withoutExt) return true;
  const withoutBoilerplate = withoutExt
    .replace(/[\(\[][^\)\]]*[\)\]]/g, ' ')
    .replace(TRAILING_BOILERPLATE_RE, '')
    .trim();
  if (!withoutBoilerplate) return false;
  return stripTrailingCopySuffixes(withoutBoilerplate) !== withoutBoilerplate;
}

export function foldUnicode(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

const PART_DISTINGUISHER_RE =
  /\b(?:part|pt\.?|movement|mov\.?|chapter|ch\.?|act|vol\.?|disc|cd|side|suite|section|no\.?|reprise|outro|intro|interlude|prelude|extended|dub|club\s+mix|vip)\s*([0-9]+|[ivxlcdm]+)?\b/i;

const PURE_ROMAN_BRACKET_RE = /^[\(\[]\s*([ivxlcdm]{1,5})\s*[\)\]]$/i;

function extractVersionTags(raw: string): string[] {
  const folded = foldUnicode(raw).replace(/\ba\s+cappella\b|\ba\s+capella\b|\bacappella\b/g, 'acapella');
  const found = new Set<string>();

  // Inspect parenthetical, bracketed, or " - " / " | " suffix segments
  const bracketMatches = folded.match(/[\(\[]([^\)\]]+)[\)\]]/g) ?? [];
  const dashSplit = folded.split(/\s+[-–—|]\s+/).slice(1);
  const inspectSegments = [...bracketMatches, ...dashSplit];

  for (const seg of inspectSegments) {
    for (const vw of VERSION_WORDS) {
      const re = new RegExp(`\\b${vw}\\b`, 'i');
      if (re.test(seg)) {
        found.add(vw);
      }
    }
    // Preserve part/movement/reprise/roman-numeral tags inside brackets or dashes
    // so "Song (Part 1)" and "Song (Part 2)" or "Suite (I)" and "Suite (II)" stay distinct
    const partMatch = seg.match(PART_DISTINGUISHER_RE);
    if (partMatch) {
      const normPart = partMatch[0].replace(/[^a-z0-9]+/g, ' ').trim();
      if (normPart) found.add(`part:${normPart}`);
    } else {
      const romanMatch = seg.trim().match(PURE_ROMAN_BRACKET_RE);
      if (romanMatch?.[1]) {
        found.add(`roman:${romanMatch[1].toLowerCase()}`);
      }
    }
  }

  return Array.from(found).sort();
}

function cleanCoreText(raw: string, isArtist: boolean): string {
  let s = foldUnicode(raw || '');
  s = s.replace(MEDIA_EXT_SUFFIX_RE, '');

  if (isArtist) {
    // Strip YouTube auto-generated channel suffixes ("- Topic", "Official", "VEVO")
    s = s.replace(/\s*[-–—]\s*topic\s*$/i, '');
    s = s.replace(/\s+official\s*$/i, '');
    s = s.replace(/vevo$/i, '');
  } else {
    // Strip leading track numbers like "01 - ", "01. ", "1-04 " when followed by real title text
    s = s.replace(LEADING_TRACK_NUM_RE, '');
    // Strip explicit OS copy markers ("Song (1)", "Song copy 2") while keeping legitimate song numbers ("Ambient 2", "Part 2")
    s = stripTrailingCopySuffixes(s);
  }

  // Remove bracketed sections (remastered, deluxe, explicit, official video, (1), etc.)
  s = s.replace(/[\(\[][^\)\]]*[\)\]]/g, ' ');
  // Remove trailing boilerplate suffixes after " - " or " | "
  s = s.replace(TRAILING_BOILERPLATE_RE, '');
  // Remove featuring credits
  s = s.replace(/\b(feat\.?|ft\.?|featuring)\b.*$/i, '');
  if (!isArtist) {
    // Run a second pass after bracket/boilerplate removal (e.g. "Song copy 2 (Official Video)" -> "Song")
    s = stripTrailingCopySuffixes(s);
  }
  // Unify "&" and "+" with "and"
  s = s.replace(/\s*[&+]\s*/g, ' and ');
  if (isArtist) {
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
  const rawArtist = (artist || '').trim();
  const artistCore = hasUnknownOrGenericArtist(rawArtist) ? '' : cleanCoreText(rawArtist, true);
  let titleCore = cleanCoreText(title, false);

  // If a YouTube or filename title repeats the artist at the start
  // (e.g. title="Daft Punk - One More Time", artist="Daft Punk"), strip the duplicate artist prefix
  if (artistCore && artistCore.length >= 2 && titleCore.startsWith(`${artistCore} `)) {
    const remainder = titleCore.slice(artistCore.length + 1).trim();
    if (remainder.length >= 2) {
      titleCore = remainder;
    }
  }

  const versionSuffix = versions.length > 0 ? `|v:${versions.join(',')}` : '';
  return {
    titleCore,
    artistCore,
    versions,
    key: `${artistCore}::${titleCore}${versionSuffix}`,
  };
}

export function tracksMatch(
  a: Pick<Track, 'title' | 'artist' | 'durationSec'>,
  b: Pick<Track, 'title' | 'artist' | 'durationSec'>
): boolean {
  const ka = computeMatchKey(a.title, a.artist);
  const kb = computeMatchKey(b.title, b.artist);

  if (!ka.titleCore || ka.titleCore !== kb.titleCore) return false;
  if (ka.versions.join(',') !== kb.versions.join(',')) return false;

  if (ka.artistCore && kb.artistCore) {
    return ka.artistCore === kb.artistCore;
  }

  // If either copy has no artist, require matching duration (within 4s) or distinctive title (>= 5 chars)
  if (a.durationSec && b.durationSec) {
    return Math.abs(a.durationSec - b.durationSec) <= 4;
  }
  return ka.titleCore.length >= 5;
}

/**
 * Computes a stable canonical duplicate key for any track so queue & library views
 * can quickly detect if two Track objects represent the same recording.
 */
export function getTrackDedupeKey(track: Track): string {
  if (isTrackImage(track)) {
    return `img:${track.id}`;
  }
  if (track.youtubeVideoId) {
    // Prefer canonical artist+title key so YouTube and local copies share a dedupe key
    const mk = computeMatchKey(track.title, track.artist);
    if (mk.artistCore && mk.titleCore) {
      return `song:${mk.key}`;
    }
    if (mk.titleCore && mk.titleCore.length >= 3) {
      return `title:${mk.titleCore}|v:${mk.versions.join(',')}`;
    }
    return `yt:${track.youtubeVideoId}`;
  }
  if (isUntitledOrNumberedTrack(track)) {
    const rawAlbumKey = foldUnicode(track.album || '').replace(/[^a-z0-9]+/g, ' ').trim();
    const folderKey = foldUnicode(track.sourceOrigin || '')
      .replace(/[^a-z0-9/]+/g, ' ')
      .trim();
    const albumKey =
      !isGenericAlbumName(track.album) && rawAlbumKey
        ? rawAlbumKey
        : folderKey || rawAlbumKey;
    const titleKey = foldUnicode(track.title || '')
      .replace(MEDIA_EXT_SUFFIX_RE, '')
      .replace(EXPLICIT_COPY_ONLY_RE, '')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
    const durBucket = track.durationSec ? Math.round(track.durationSec / 3) : 0;
    return `untitled:${albumKey}::${titleKey}::${durBucket}`;
  }
  const mk = computeMatchKey(track.title, track.artist);
  if (mk.artistCore && mk.titleCore) {
    return `song:${mk.key}`;
  }
  if (mk.titleCore) {
    return `title:${mk.titleCore}|v:${mk.versions.join(',')}`;
  }
  return `id:${track.id}`;
}

/**
 * Scores a Track recording so when multiple copies of the same song exist across
 * local folders or cloud sources, the cleanest and highest-quality copy wins.
 */
function scoreTrackQuality(track: Track): number {
  let score = 0;

  // 1. Metadata cleanliness (known artist + clean unnumbered title)
  if (!hasUnknownOrGenericArtist(track.artist)) score += 45;
  if (!isUntitledOrNumberedTrack(track)) score += 20;

  const rawTitle = (track.title || '').trim();
  // Strongly prefer the clean unnumbered title ("Song") over numbered/copy variants ("Song 1", "Song (2)", "Song copy 2")
  if (!hasTrailingCopySuffix(rawTitle)) score += 35;
  if (!LEADING_TRACK_NUM_RE.test(foldUnicode(rawTitle))) score += 6;
  if (!/\b(official\s+(?:music\s+)?video|lyric\s+video|lyrics)\b/i.test(rawTitle)) score += 4;

  // 2. Source & audio fidelity preference
  if (track.sourceId === 'local') score += 22;
  else if (track.sourceId === 'studio') score += 18;
  else if (track.sourceId === 'subsonic' || track.sourceId === 'jellyfin') score += 16;
  else if (track.sourceId === 'audius' || track.sourceId === 'youtube') score += 12;

  if (/^(FLAC|WAV|ALAC|AIFF|PCM WAV)$/i.test(track.format || '')) score += 6;
  if (typeof track.bitrateKbps === 'number' && track.bitrateKbps > 0) {
    score += Math.min(5, track.bitrateKbps / 100);
  }

  // 3. Richness of tags & assets
  const cleanGenre = getTrackCleanGenre(track);
  if (cleanGenre) {
    score += 12;
    if (track.genreSource === 'tag') score += 5;
  }

  const albumLower = (track.album || '').trim().toLowerCase();
  if (
    albumLower &&
    albumLower !== 'local imports' &&
    albumLower !== 'singles & loose tracks' &&
    albumLower !== 'unknown album' &&
    albumLower !== 'youtube video' &&
    albumLower !== 'audius cloud'
  ) {
    score += 8;
  }

  if (track.artworkUrl) score += 7;
  if (typeof track.durationSec === 'number' && track.durationSec > 0) score += 5;

  return score;
}

function isGenericAlbumName(album?: string): boolean {
  const lower = (album || '').trim().toLowerCase();
  return (
    !lower ||
    lower === 'local imports' ||
    lower === 'singles & loose tracks' ||
    lower === 'unknown album' ||
    lower === 'youtube video' ||
    lower === 'audius cloud'
  );
}

/**
 * Merges helpful missing metadata (artwork, duration, clean genre, known artist,
 * real album, and unnumbered title) from a discarded duplicate copy onto the winning
 * canonical recording without mutating either input.
 */
function enrichWinnerFromDuplicate(winner: Track, loser: Track): Track {
  let patched: Track | null = null;
  const ensurePatch = () => {
    if (!patched) patched = { ...winner };
    return patched;
  };

  if (hasTrailingCopySuffix(winner.title) && !hasTrailingCopySuffix(loser.title) && loser.title.trim()) {
    ensurePatch().title = loser.title;
  }
  if (hasUnknownOrGenericArtist(winner.artist) && !hasUnknownOrGenericArtist(loser.artist)) {
    ensurePatch().artist = loser.artist;
  }
  if (isGenericAlbumName(winner.album) && !isGenericAlbumName(loser.album)) {
    ensurePatch().album = loser.album;
  }
  if (!winner.artworkUrl && loser.artworkUrl) {
    ensurePatch().artworkUrl = loser.artworkUrl;
  }
  if ((!winner.durationSec || winner.durationSec <= 0) && loser.durationSec && loser.durationSec > 0) {
    ensurePatch().durationSec = loser.durationSec;
  }
  if (!getTrackCleanGenre(winner)) {
    const loserGenre = getTrackCleanGenre(loser);
    if (loserGenre) {
      const p = ensurePatch();
      p.genre = loserGenre;
      if (loser.genreSource) p.genreSource = loser.genreSource;
    }
  }
  if (!winner.matchKey && loser.matchKey) {
    ensurePatch().matchKey = loser.matchKey;
  }
  const latestAddedAt = Math.max(winner.addedAt ?? 0, loser.addedAt ?? 0);
  if (latestAddedAt > (winner.addedAt ?? 0)) {
    ensurePatch().addedAt = latestAddedAt;
  }

  return patched ?? winner;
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

export interface DedupeResult {
  tracks: Track[];
  removedCount: number;
}

const GENERIC_COMMON_TITLES = new Set([
  'intro',
  'outro',
  'interlude',
  'prelude',
  'untitled',
  'skit',
  'bonus',
  'bonus track',
  'hidden track',
  'silence',
  'track',
  'untitled track',
  'theme',
  'overture',
  'epilogue',
  'prologue',
]);

function getNormalizedLocalFolder(track: Track): string {
  const raw = (track.sourceOrigin || '').trim();
  if (raw) return raw.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '').toLowerCase();
  const rel = (track.localRelativePath || '').replace(/\\/g, '/').trim();
  const slash = rel.lastIndexOf('/');
  return slash > 0 ? rel.slice(0, slash).toLowerCase() : '';
}

function getNormalizedLocalStem(track: Track): string {
  const name = (track.localFileName || track.localRelativePath?.split(/[/\\]/).pop() || '').trim();
  if (!name) return '';
  return foldUnicode(name)
    .replace(MEDIA_EXT_SUFFIX_RE, '')
    .replace(EXPLICIT_COPY_ONLY_RE, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Returns true when two local tracks sit side-by-side inside the same album folder
 * with distinct non-copy filenames (e.g. "01 - Drift I.mp3" vs "02 - Drift II.mp3"
 * or "01 - Space.flac" vs "08 - Space (Reprise).flac"), ensuring the deduplicator
 * never silently erases real tracks from an album folder.
 */
function areDistinctSameFolderLocalTracks(a: Track, b: Track): boolean {
  if (a.sourceId !== 'local' || b.sourceId !== 'local') return false;
  if (a.id === b.id) return false;
  const folderA = getNormalizedLocalFolder(a);
  const folderB = getNormalizedLocalFolder(b);
  if (!folderA || folderA !== folderB) return false;
  const stemA = getNormalizedLocalStem(a);
  const stemB = getNormalizedLocalStem(b);
  if (!stemA || !stemB) return false;
  // Identical stem (e.g. "Song.mp3" & "Song.flac", or "Song.mp3" & "Song (1).mp3") IS a genuine duplicate
  if (stemA === stemB) return false;
  return true;
}

/**
 * Eliminates duplicate recordings across local folders and cloud sources while
 * keeping the highest-quality copy in the first occurrence's slot (preserving
 * album & playlist ordering). Also collapses loose "Unknown Artist" copies into
 * their matching known-artist recording when title & version match.
 */
export function deduplicateTracksWithReport(tracks: Track[]): DedupeResult {
  if (tracks.length <= 1) {
    return { tracks: [...tracks], removedCount: 0 };
  }

  const slots: Array<{ track: Track; score: number; mk: MatchKey; isUntitled: boolean; isImg: boolean }> = [];
  const byId = new Map<string, number>();
  const byYtId = new Map<string, number>();
  const byExactSongKey = new Map<string, number[]>();
  // Map from `titleCore|v:...` -> slot index for collapsing Unknown Artist doubles with Known Artist copies
  const byTitleVersion = new Map<string, number[]>();

  let removedCount = 0;

  const registerExactKey = (key: string, idx: number) => {
    const arr = byExactSongKey.get(key);
    if (arr) {
      if (!arr.includes(idx)) arr.push(idx);
    } else {
      byExactSongKey.set(key, [idx]);
    }
  };

  const mergeIntoSlot = (slotIdx: number, candidate: Track, candScore: number, candMk: MatchKey) => {
    removedCount += 1;
    const existing = slots[slotIdx];
    if (candScore > existing.score) {
      existing.track = enrichWinnerFromDuplicate(candidate, existing.track);
      existing.score = scoreTrackQuality(existing.track);
      existing.mk = existing.isImg
        ? candMk
        : computeMatchKey(existing.track.title, existing.track.artist);
      // Register new winner's keys too
      byId.set(candidate.id, slotIdx);
      if (candidate.youtubeVideoId) byYtId.set(candidate.youtubeVideoId, slotIdx);
    } else {
      existing.track = enrichWinnerFromDuplicate(existing.track, candidate);
      existing.score = scoreTrackQuality(existing.track);
      if (!existing.isImg) {
        existing.mk = computeMatchKey(existing.track.title, existing.track.artist);
      }
    }
    if (!existing.isImg && existing.mk.artistCore && existing.mk.titleCore) {
      registerExactKey(existing.mk.key, slotIdx);
    }
  };

  for (const track of tracks) {
    const isImg = isTrackImage(track);
    const isUntitled = !isImg && isUntitledOrNumberedTrack(track);
    const mk = isImg ? { titleCore: '', artistCore: '', versions: [], key: '' } : computeMatchKey(track.title, track.artist);
    const score = scoreTrackQuality(track);

    // 1. Exact ID match
    const idSlot = byId.get(track.id);
    if (idSlot !== undefined) {
      mergeIntoSlot(idSlot, track, score, mk);
      continue;
    }

    // 2. Images: only deduplicate by exact ID or identical normalized folder+filename
    if (isImg) {
      const folderPart = getNormalizedLocalFolder(track);
      const imgKey = `img:${folderPart}::${stripTrailingCopySuffixes(foldUnicode(track.title || track.id).replace(MEDIA_EXT_SUFFIX_RE, ''))}`;
      const existingImg = byExactSongKey.get(imgKey)?.[0];
      if (existingImg !== undefined) {
        mergeIntoSlot(existingImg, track, score, mk);
        continue;
      }
      const idx = slots.length;
      slots.push({ track, score, mk, isUntitled: false, isImg: true });
      byId.set(track.id, idx);
      registerExactKey(imgKey, idx);
      continue;
    }

    // 3. Exact YouTube video ID match (same video imported twice or inside playlist + single)
    if (track.youtubeVideoId) {
      const ytSlot = byYtId.get(track.youtubeVideoId);
      if (ytSlot !== undefined) {
        mergeIntoSlot(ytSlot, track, score, mk);
        continue;
      }
    }

    // 4. Numbered/untitled tracks: only deduplicate same album/folder + same title + similar duration
    if (isUntitled) {
      const uKey = getTrackDedupeKey(track);
      const uCandidates = byExactSongKey.get(uKey);
      const uSlot = uCandidates?.find((sIdx) => !areDistinctSameFolderLocalTracks(track, slots[sIdx].track));
      if (uSlot !== undefined) {
        mergeIntoSlot(uSlot, track, score, mk);
        continue;
      }
      const idx = slots.length;
      slots.push({ track, score, mk, isUntitled: true, isImg: false });
      byId.set(track.id, idx);
      if (track.youtubeVideoId) byYtId.set(track.youtubeVideoId, idx);
      registerExactKey(uKey, idx);
      continue;
    }

    // 5. Canonical artist + title + version match (never collapse distinct files inside the same local album folder)
    if (mk.artistCore && mk.titleCore) {
      const songCandidates = byExactSongKey.get(mk.key);
      if (songCandidates && songCandidates.length > 0) {
        let matchedSlot: number | undefined;
        for (const sIdx of songCandidates) {
          const other = slots[sIdx];
          if (areDistinctSameFolderLocalTracks(track, other.track)) continue;
          // If both tracks have known durations that differ markedly (> 12s), keep both (e.g., radio edit vs album cut)
          const bothHaveDur =
            typeof track.durationSec === 'number' &&
            track.durationSec > 0 &&
            typeof other.track.durationSec === 'number' &&
            other.track.durationSec > 0;
          if (bothHaveDur && Math.abs(track.durationSec! - other.track.durationSec!) > 12) {
            continue;
          }
          matchedSlot = sIdx;
          break;
        }
        if (matchedSlot !== undefined) {
          mergeIntoSlot(matchedSlot, track, score, mk);
          continue;
        }
      }
    }

    // 6. Cross-unknown-artist match: collapse "Unknown Artist - Song (1)" with "Real Artist - Song"
    //    ONLY when they are not distinct same-folder tracks, not from different named albums, and not generic titles without matching duration
    const tvKey = mk.titleCore ? `${mk.titleCore}|v:${mk.versions.join(',')}` : '';
    if (tvKey && mk.titleCore.length >= 2) {
      const candidates = byTitleVersion.get(tvKey);
      if (candidates && candidates.length > 0) {
        const trackAlbLower = (track.album || '').trim().toLowerCase();
        const trackHasRealAlbum = !isGenericAlbumName(track.album);
        const isGenericTitle = GENERIC_COMMON_TITLES.has(mk.titleCore);
        let matchedSlot: number | undefined;
        for (const sIdx of candidates) {
          const other = slots[sIdx];
          if (other.isImg || other.isUntitled) continue;
          if (areDistinctSameFolderLocalTracks(track, other.track)) continue;
          // Only merge across artist mismatch when AT LEAST ONE copy lacks a known artist
          const oneLacksArtist = !mk.artistCore || !other.mk.artistCore;
          if (!oneLacksArtist) continue;
          // Never merge two tracks from different named albums!
          const otherAlbLower = (other.track.album || '').trim().toLowerCase();
          const otherHasRealAlbum = !isGenericAlbumName(other.track.album);
          if (trackHasRealAlbum && otherHasRealAlbum && trackAlbLower !== otherAlbLower) {
            continue;
          }
          const bothHaveDur =
            typeof track.durationSec === 'number' &&
            track.durationSec > 0 &&
            typeof other.track.durationSec === 'number' &&
            other.track.durationSec > 0;
          const durClose = bothHaveDur && Math.abs(track.durationSec! - other.track.durationSec!) <= 5;
          // Generic titles ("Intro", "Outro", "Interlude") require matching duration AND same album/folder
          if (isGenericTitle && !durClose) {
            continue;
          }
          // For very short titles (< 4 chars), require matching duration
          if (mk.titleCore.length < 4 && !durClose) {
            continue;
          }
          if (!bothHaveDur || durClose) {
            matchedSlot = sIdx;
            break;
          }
        }
        if (matchedSlot !== undefined) {
          mergeIntoSlot(matchedSlot, track, score, mk);
          continue;
        }
      }
    }

    // Register as a new unique recording
    const idx = slots.length;
    slots.push({ track, score, mk, isUntitled: false, isImg: false });
    byId.set(track.id, idx);
    if (track.youtubeVideoId) byYtId.set(track.youtubeVideoId, idx);
    if (mk.artistCore && mk.titleCore) {
      registerExactKey(mk.key, idx);
    }
    if (tvKey && mk.titleCore.length >= 2) {
      const arr = byTitleVersion.get(tvKey);
      if (arr) arr.push(idx);
      else byTitleVersion.set(tvKey, [idx]);
    }
  }

  return {
    tracks: slots.map((s) => s.track),
    removedCount,
  };
}

/**
 * Deduplicates tracks across sources & local folders, keeping the highest-quality
 * canonical recording while retaining alternates in the raw catalog as fallbacks.
 */
export function deduplicateTracks(tracks: Track[]): Track[] {
  return deduplicateTracksWithReport(tracks).tracks;
}
