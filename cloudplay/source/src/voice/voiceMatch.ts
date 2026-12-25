import type { Track } from '../sources/types';
import type { SavedPlaylist } from '../storage/stores';
import { normalizeSearchText } from '../sources/search';

const SPOKEN_FILLER_WORDS = new Set([
  'the',
  'a',
  'an',
  'by',
  'from',
  'of',
  'song',
  'track',
  'music',
  'some',
  'called',
  'titled',
  'named',
  'please',
  'now',
  'for',
  'me',
  'play',
  'playing',
  'feat',
  'featuring',
  'ft',
  'with',
  'on',
  'my',
  'library',
  'playlist',
  'cloudplay',
  'fazer',
]);

const SPOKEN_NUMBER_TO_DIGIT: Record<string, string> = {
  zero: '0',
  oh: '0',
  one: '1',
  won: '1',
  two: '2',
  to: '2',
  too: '2',
  three: '3',
  four: '4',
  for: '4',
  five: '5',
  six: '6',
  seven: '7',
  eight: '8',
  ate: '8',
  nine: '9',
  ten: '10',
  eleven: '11',
  twelve: '12',
  thirteen: '13',
  fourteen: '14',
  fifteen: '15',
  sixteen: '16',
  seventeen: '17',
  eighteen: '18',
  nineteen: '19',
  twenty: '20',
  thirty: '30',
  forty: '40',
  fifty: '50',
  sixty: '60',
  seventy: '70',
  eighty: '80',
  ninety: '90',
  hundred: '100',
  thousand: '1000',
};

const DIGIT_TO_SPOKEN_WORD: Record<string, string> = {
  '0': 'zero',
  '1': 'one',
  '2': 'two',
  '3': 'three',
  '4': 'four',
  '5': 'five',
  '6': 'six',
  '7': 'seven',
  '8': 'eight',
  '9': 'nine',
  '10': 'ten',
  '11': 'eleven',
  '12': 'twelve',
  '20': 'twenty',
  '24': 'twenty four',
  '50': 'fifty',
  '80': 'eighty',
  '99': 'ninety nine',
  '100': 'hundred',
};

/**
 * Cleans conversational voice lead-ins and trailing politeness from a spoken song query.
 * Example: "the song Billie Jean by Michael Jackson please" -> "Billie Jean by Michael Jackson"
 */
export function cleanSpokenSongQuery(raw: string): string {
  return (raw || '')
    .trim()
    .replace(/^[,.:;\s]+|[,.:;!?'"“”‘’\s]+$/g, '')
    .replace(/^(?:the\s+)?(?:song|track|tune|video|album|artist|band|playlist)\s+(?:called|named|titled)?\s*/i, '')
    .replace(/^(?:some|a\s+song\s+(?:called|by)?|some\s+music\s+(?:by)?)\s+/i, '')
    .replace(/\s+(?:please|now|for\s+me|right\s+now|in\s+my\s+library|from\s+my\s+library|on\s+cloud\s*play)$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Converts common spoken compound numbers & shorthand ("twenty four" -> "24", "u" -> "you", "&" -> "and")
 * so spoken speech-to-text transcripts line up with track metadata.
 */
function normalizeSpokenForms(normText: string): string {
  let s = normText
    .replace(/\b(?:twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)\s+(?:one|two|three|four|five|six|seven|eight|nine)\b/g, (m) => {
      const [tens, ones] = m.split(/\s+/);
      const tVal = Number(SPOKEN_NUMBER_TO_DIGIT[tens] ?? 0);
      const oVal = Number(SPOKEN_NUMBER_TO_DIGIT[ones] ?? 0);
      return String(tVal + oVal);
    })
    .replace(/\b(?:and|n)\b/g, 'and')
    .replace(/\bu\b/g, 'you')
    .replace(/\br\b/g, 'are')
    .replace(/\bpt\b/g, 'part')
    .replace(/\bvol\b/g, 'volume')
    .replace(/\bvs\b/g, 'versus');

  // Replace standalone spoken numbers (except ambiguous "for"/"to" unless part of a pattern)
  s = s
    .split(/\s+/)
    .map((tok) => {
      if (tok === 'for' || tok === 'to' || tok === 'too' || tok === 'won' || tok === 'ate' || tok === 'oh') {
        return tok;
      }
      return SPOKEN_NUMBER_TO_DIGIT[tok] ?? tok;
    })
    .join(' ');

  return s.replace(/\s+/g, ' ').trim();
}

/**
 * Lightweight phonetic skeleton tailored to English/international song & artist names.
 * Maps homophones and common speech-recognition confusions to the same key:
 * - "billie" / "billy" -> "bl"
 * - "jean" / "gene" -> "jn"
 * - "weeknd" / "weekend" -> "wknd"
 * - "rhapsody" / "rapsody" -> "rpsdt" -> "rpsd"
 * - "mack" / "mac" -> "mk"
 * - "deadmau5" / "dead mouse" -> "ddms"
 */
export function phoneticKey(word: string): string {
  let w = normalizeSearchText(word).replace(/\s+/g, '');
  if (!w) return '';

  // Common leetspeak / stylized artist spellings
  w = w
    .replace(/5/g, 's')
    .replace(/3/g, 'e')
    .replace(/4/g, 'a')
    .replace(/0/g, 'o')
    .replace(/1/g, 'i');

  // Sound-alike letter groups
  w = w
    .replace(/ph/g, 'f')
    .replace(/gh(?=[aeiou]|$)/g, '')
    .replace(/gh/g, 'g')
    .replace(/kn/g, 'n')
    .replace(/wr/g, 'r')
    .replace(/rh/g, 'r')
    .replace(/wh/g, 'w')
    .replace(/ck/g, 'k')
    .replace(/qu/g, 'kw')
    .replace(/x/g, 'ks')
    .replace(/sch/g, 'sh')
    .replace(/tch/g, 'ch')
    .replace(/dge/g, 'j')
    .replace(/ge(?=$)/g, 'j')
    .replace(/g(?=[eiy])/g, 'j')
    .replace(/c(?=[eiy])/g, 's')
    .replace(/c/g, 'k')
    .replace(/q/g, 'k')
    .replace(/z/g, 's')
    .replace(/v/g, 'f')
    .replace(/y/g, 'i')
    .replace(/(.)\1+/g, '$1');

  if (w.length <= 2) return w;

  // Keep leading character (even if vowel), strip interior vowels + silent h
  const first = w[0];
  const rest = w
    .slice(1)
    .replace(/[aeiouh]/g, '')
    .replace(/(.)\1+/g, '$1');
  return `${first}${rest}`;
}

function levenshtein(a: string, b: string, maxDist = 3): number {
  if (a === b) return 0;
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > maxDist) return maxDist + 1;
  if (la === 0) return lb;
  if (lb === 0) return la;

  let prev = new Uint16Array(lb + 1);
  let curr = new Uint16Array(lb + 1);
  for (let j = 0; j <= lb; j++) prev[j] = j;

  for (let i = 1; i <= la; i++) {
    curr[0] = i;
    let rowMin = i;
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= lb; j++) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      const del = prev[j] + 1;
      const ins = curr[j - 1] + 1;
      const sub = prev[j - 1] + cost;
      const val = del < ins ? (del < sub ? del : sub) : ins < sub ? ins : sub;
      curr[j] = val;
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > maxDist) return maxDist + 1;
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }
  return prev[lb];
}

function tokenize(text: string): string[] {
  return text.split(/\s+/).filter(Boolean);
}

interface IndexedField {
  norm: string;
  spoken: string;
  compact: string;
  tokens: string[];
  phoneticTokens: string[];
  phoneticCompact: string;
}

function buildIndexedField(raw: string): IndexedField {
  const norm = normalizeSearchText(raw || '');
  const spoken = normalizeSpokenForms(norm);
  const compact = spoken.replace(/\s+/g, '');
  const tokens = tokenize(spoken);
  const phoneticTokens = tokens.map((t) => phoneticKey(t));
  const phoneticCompact = phoneticKey(compact);
  return { norm, spoken, compact, tokens, phoneticTokens, phoneticCompact };
}

/**
 * Computes similarity score [0..1] between a single spoken token and a target token list.
 */
function bestTokenMatchScore(queryTok: string, queryPhon: string, field: IndexedField): number {
  if (!field.tokens.length) return 0;

  let best = 0;
  const altDigit = SPOKEN_NUMBER_TO_DIGIT[queryTok];
  const altWord = DIGIT_TO_SPOKEN_WORD[queryTok];

  for (let i = 0; i < field.tokens.length; i++) {
    const t = field.tokens[i];
    if (t === queryTok || (altDigit && t === altDigit) || (altWord && t === altWord)) {
      return 1.0;
    }
    if (queryTok.length >= 3 && (t.startsWith(queryTok) || queryTok.startsWith(t))) {
      const ratio = Math.min(queryTok.length, t.length) / Math.max(queryTok.length, t.length);
      best = Math.max(best, 0.72 + ratio * 0.22);
      continue;
    }
    if (queryTok.length >= 4 && t.includes(queryTok)) {
      best = Math.max(best, 0.78);
      continue;
    }

    // Phonetic match (e.g., "billy" <-> "billie", "gene" <-> "jean", "mack" <-> "mac")
    const tp = field.phoneticTokens[i];
    if (queryPhon.length >= 2 && tp === queryPhon) {
      best = Math.max(best, 0.9);
      continue;
    }

    // Edit distance match for typos/misheard vowels or consonants
    const maxLen = Math.max(queryTok.length, t.length);
    if (maxLen >= 4) {
      const allowed = maxLen >= 7 ? 2 : 1;
      const dist = levenshtein(queryTok, t, allowed);
      if (dist <= allowed) {
        const sim = 1 - dist / maxLen;
        best = Math.max(best, Math.max(0.66, sim * 0.92));
      } else if (queryPhon.length >= 3 && tp.length >= 3) {
        const pDist = levenshtein(queryPhon, tp, 1);
        if (pDist <= 1) {
          best = Math.max(best, 0.74);
        }
      }
    }
  }

  return best;
}

function scoreSingleQueryAgainstTrack(
  rawQuery: string,
  titleF: IndexedField,
  artistF: IndexedField,
  albumF: IndexedField,
  genreF: IndexedField,
  sourceId: string
): number {
  const cleaned = cleanSpokenSongQuery(rawQuery);
  const normRaw = normalizeSearchText(cleaned);
  if (!normRaw) return 0;

  const spokenFull = normalizeSpokenForms(normRaw);
  const compactFull = spokenFull.replace(/\s+/g, '');
  const phonCompactFull = phoneticKey(compactFull);

  // Detect explicit "<song> by <artist>" phrasing
  const bySplitMatch = cleaned.match(/^(.+?)\s+(?:by|from)\s+(.+)$/i);
  const byTitlePart = bySplitMatch ? normalizeSpokenForms(normalizeSearchText(bySplitMatch[1])) : '';
  const byArtistPart = bySplitMatch ? normalizeSpokenForms(normalizeSearchText(bySplitMatch[2])) : '';

  // Remove filler words unless ALL words are fillers (e.g. a song literally titled "The Song")
  const allTokens = tokenize(spokenFull);
  const meaningfulTokens = allTokens.filter((t) => !SPOKEN_FILLER_WORDS.has(t));
  const queryTokens = meaningfulTokens.length > 0 ? meaningfulTokens : allTokens;
  if (queryTokens.length === 0) return 0;

  let score = 0;

  // 1. Direct & compact phrase matches
  const qPhrase = queryTokens.join(' ');
  const qCompact = queryTokens.join('');
  const qPhonCompact = phoneticKey(qCompact);

  if (titleF.spoken === spokenFull || titleF.spoken === qPhrase) score += 170;
  else if (titleF.compact && (titleF.compact === compactFull || titleF.compact === qCompact)) score += 155;
  else if (titleF.spoken && (titleF.spoken.startsWith(qPhrase) || titleF.spoken.includes(qPhrase))) score += 100;
  else if (qCompact.length >= 4 && titleF.compact.includes(qCompact)) score += 92;
  else if (
    qPhonCompact.length >= 3 &&
    titleF.phoneticCompact &&
    (titleF.phoneticCompact === qPhonCompact || titleF.phoneticCompact === phonCompactFull)
  ) {
    score += 130;
  } else if (
    qCompact.length >= 5 &&
    titleF.compact.length >= 5 &&
    levenshtein(qCompact, titleF.compact, 2) <= 2
  ) {
    score += 115;
  }

  if (artistF.spoken === spokenFull || artistF.spoken === qPhrase) score += 145;
  else if (artistF.compact && (artistF.compact === compactFull || artistF.compact === qCompact)) score += 135;
  else if (artistF.spoken && (artistF.spoken.startsWith(qPhrase) || artistF.spoken.includes(qPhrase))) score += 85;
  else if (qCompact.length >= 4 && artistF.compact.includes(qCompact)) score += 78;
  else if (
    qPhonCompact.length >= 3 &&
    artistF.phoneticCompact &&
    (artistF.phoneticCompact === qPhonCompact || artistF.phoneticCompact === phonCompactFull)
  ) {
    score += 110;
  }

  if (albumF.spoken && (albumF.spoken === qPhrase || albumF.spoken.includes(qPhrase))) score += 58;
  if (genreF.spoken && (genreF.spoken === qPhrase || genreF.spoken.includes(qPhrase))) score += 45;

  // 2. Explicit "<title> by <artist>" bonus when both sides align
  if (byTitlePart && byArtistPart) {
    const tTokens = tokenize(byTitlePart).filter((t) => !SPOKEN_FILLER_WORDS.has(t));
    const aTokens = tokenize(byArtistPart).filter((t) => !SPOKEN_FILLER_WORDS.has(t));
    let tSum = 0;
    for (const tok of tTokens) {
      tSum += bestTokenMatchScore(tok, phoneticKey(tok), titleF);
    }
    let aSum = 0;
    for (const tok of aTokens) {
      aSum += bestTokenMatchScore(tok, phoneticKey(tok), artistF);
    }
    const tAvg = tTokens.length > 0 ? tSum / tTokens.length : 0;
    const aAvg = aTokens.length > 0 ? aSum / aTokens.length : 0;
    if (tAvg >= 0.65 && aAvg >= 0.65) {
      score += Math.round((tAvg + aAvg) * 95);
    }
  }

  // 3. Token-by-token fuzzy & phonetic scoring across fields
  let matchedCount = 0;
  let tokenScoreSum = 0;
  for (const tok of queryTokens) {
    const phon = phoneticKey(tok);
    const titleSim = bestTokenMatchScore(tok, phon, titleF);
    const artistSim = bestTokenMatchScore(tok, phon, artistF);
    const albumSim = bestTokenMatchScore(tok, phon, albumF);
    const genreSim = bestTokenMatchScore(tok, phon, genreF);

    const bestSim = Math.max(titleSim * 1.15, artistSim * 1.0, albumSim * 0.72, genreSim * 0.65);
    if (bestSim >= 0.62) {
      matchedCount += 1;
      tokenScoreSum += bestSim * 34;
    }
  }

  const coverage = matchedCount / queryTokens.length;
  // Require meaningful coverage so completely unrelated tracks don't accidentally play
  if (score === 0) {
    if (queryTokens.length === 1 && matchedCount === 0) return 0;
    if (queryTokens.length === 2 && matchedCount === 0) return 0;
    if (queryTokens.length >= 2 && coverage < 0.5) return 0;
  }

  score += tokenScoreSum * (0.45 + 0.55 * coverage);

  // Bonus for matching every spoken word
  if (matchedCount === queryTokens.length && queryTokens.length > 0) {
    score += 38;
  }

  // Slight tie-break boost for user's own local & YouTube library
  if (score > 0 && (sourceId === 'local' || sourceId === 'youtube')) {
    score += 4;
  }

  return score;
}

export interface VoiceTrackMatchResult {
  track: Track;
  score: number;
  matchedQuery: string;
}

/**
 * Evaluates one or more SpeechRecognition transcript alternatives against the playable catalog
 * using fuzzy, phonetic, number-normalized, and "<song> by <artist>" matching.
 */
export function findBestVoiceTrackMatches(
  tracks: Track[],
  queries: string[],
  maxResults = 25
): VoiceTrackMatchResult[] {
  const uniqueQueries: string[] = [];
  const seenQ = new Set<string>();
  for (const q of queries) {
    const cleaned = cleanSpokenSongQuery(q);
    const key = cleaned.toLowerCase();
    if (cleaned && !seenQ.has(key)) {
      seenQ.add(key);
      uniqueQueries.push(cleaned);
    }
  }
  if (uniqueQueries.length === 0 || tracks.length === 0) return [];

  const results: VoiceTrackMatchResult[] = [];

  for (const track of tracks) {
    if (track.mediaKind === 'image') continue;
    const titleF = buildIndexedField(track.title || '');
    const artistF = buildIndexedField(track.artist || '');
    const albumF = buildIndexedField(track.album || '');
    const genreF = buildIndexedField(track.genre || '');

    let bestScore = 0;
    let bestQuery = uniqueQueries[0];
    for (let qi = 0; qi < uniqueQueries.length; qi++) {
      const q = uniqueQueries[qi];
      // Slight preference (+3) for primary speech alternative on exact ties
      const rawScore = scoreSingleQueryAgainstTrack(
        q,
        titleF,
        artistF,
        albumF,
        genreF,
        track.sourceId
      );
      const weighted = rawScore > 0 ? rawScore + (qi === 0 ? 3 : 0) : 0;
      if (weighted > bestScore) {
        bestScore = weighted;
        bestQuery = q;
      }
    }

    if (bestScore >= 24) {
      results.push({ track, score: bestScore, matchedQuery: bestQuery });
    }
  }

  results.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return (a.track.title || '').localeCompare(b.track.title || '');
  });

  return results.slice(0, maxResults);
}

/**
 * Matches spoken playlist names (e.g. "play Favorites", "play Chill Vibes", "play workout playlist").
 */
export function findBestVoicePlaylistMatch(
  playlists: SavedPlaylist[],
  queries: string[]
): { playlist: SavedPlaylist; score: number } | null {
  let best: { playlist: SavedPlaylist; score: number } | null = null;
  for (const pl of playlists) {
    const playableCount = pl.tracks.filter((t) => t.mediaKind !== 'image').length;
    if (playableCount === 0) continue;
    const nameF = buildIndexedField(pl.name);
    if (!nameF.spoken) continue;

    for (const rawQ of queries) {
      const cleaned = cleanSpokenSongQuery(rawQ).replace(/\s+playlist$/i, '').trim();
      const norm = normalizeSpokenForms(normalizeSearchText(cleaned));
      if (!norm) continue;
      const compact = norm.replace(/\s+/g, '');
      const phon = phoneticKey(compact);

      let score = 0;
      if (nameF.spoken === norm || nameF.compact === compact) score = 200;
      else if (phon.length >= 3 && nameF.phoneticCompact === phon) score = 165;
      else if (compact.length >= 4 && nameF.compact.length >= 4 && levenshtein(compact, nameF.compact, 1) <= 1) {
        score = 155;
      } else if (norm.length >= 4 && nameF.spoken.startsWith(norm)) {
        score = 120;
      }

      if (score >= 120 && (!best || score > best.score)) {
        best = { playlist: pl, score };
      }
    }
  }
  return best;
}

export interface VoiceAlbumMatchResult {
  album: string;
  artist: string;
  tracks: Track[];
  score: number;
  matchedQuery: string;
}

/**
 * Matches spoken album names (e.g. "play entire album Selected Ambient Works",
 * "play full album Dark Side of the Moon", "queue album Discovery") and returns
 * every playable track on the best-matching album in natural order.
 */
export function findBestVoiceAlbumMatch(
  tracks: Track[],
  queries: string[]
): VoiceAlbumMatchResult | null {
  const uniqueQueries: string[] = [];
  const seenQ = new Set<string>();
  for (const rawQ of queries) {
    const cleaned = cleanSpokenSongQuery(rawQ)
      .replace(/^(?:the\s+)?(?:entire|whole|full|complete)\s+album\s+/i, '')
      .replace(/^album\s+/i, '')
      .replace(/\s+album$/i, '')
      .trim();
    const key = cleaned.toLowerCase();
    if (cleaned && !seenQ.has(key)) {
      seenQ.add(key);
      uniqueQueries.push(cleaned);
    }
  }
  if (uniqueQueries.length === 0 || tracks.length === 0) return null;

  const albumMap = new Map<string, { album: string; artist: string; tracks: Track[] }>();
  for (const t of tracks) {
    if (t.mediaKind === 'image') continue;
    const alb = (t.album || '').trim();
    if (!alb || /^(singles\s*&\s*loose\s*tracks|local\s*imports|unknown\s*album|listening\s*history)$/i.test(alb)) {
      continue;
    }
    const key = alb.toLowerCase();
    let entry = albumMap.get(key);
    if (!entry) {
      entry = { album: alb, artist: (t.artist || 'Unknown Artist').trim(), tracks: [] };
      albumMap.set(key, entry);
    }
    entry.tracks.push(t);
  }

  let best: VoiceAlbumMatchResult | null = null;
  for (const entry of albumMap.values()) {
    const albumF = buildIndexedField(entry.album);
    const artistF = buildIndexedField(entry.artist);
    if (!albumF.spoken) continue;

    for (let qi = 0; qi < uniqueQueries.length; qi++) {
      const q = uniqueQueries[qi];
      const bySplit = q.match(/^(.+?)\s+by\s+(.+)$/i);
      const qAlbumPart = bySplit ? bySplit[1].trim() : q;
      const qArtistPart = bySplit ? bySplit[2].trim() : '';

      const normAlb = normalizeSpokenForms(normalizeSearchText(qAlbumPart));
      if (!normAlb) continue;
      const compactAlb = normAlb.replace(/\s+/g, '');
      const phonAlb = phoneticKey(compactAlb);

      let score = 0;
      if (albumF.spoken === normAlb || albumF.compact === compactAlb) {
        score = 220;
      } else if (phonAlb.length >= 3 && albumF.phoneticCompact === phonAlb) {
        score = 175;
      } else if (
        compactAlb.length >= 4 &&
        albumF.compact.length >= 4 &&
        levenshtein(compactAlb, albumF.compact, 2) <= (compactAlb.length >= 8 ? 2 : 1)
      ) {
        score = 160;
      } else if (normAlb.length >= 3 && albumF.spoken.includes(normAlb)) {
        score = 135;
      } else {
        const qTokens = normAlb.split(/\s+/).filter((t) => t.length > 1);
        if (qTokens.length > 0) {
          let hits = 0;
          for (const qt of qTokens) {
            const qp = phoneticKey(qt);
            if (
              albumF.tokens.some(
                (at) =>
                  at === qt ||
                  at.startsWith(qt) ||
                  (qp.length >= 2 && phoneticKey(at) === qp)
              )
            ) {
              hits += 1;
            }
          }
          const ratio = hits / qTokens.length;
          if (ratio >= 0.6) {
            score = Math.round(95 + ratio * 55);
          }
        }
      }

      if (score > 0 && qArtistPart) {
        const normArt = normalizeSpokenForms(normalizeSearchText(qArtistPart));
        if (normArt && (artistF.spoken.includes(normArt) || normArt.includes(artistF.spoken))) {
          score += 45;
        }
      }

      // Bonus for multi-track albums and primary speech alternative
      if (score > 0) {
        if (entry.tracks.length > 1) score += 8;
        if (qi === 0) score += 3;
      }

      if (score >= 95 && (!best || score > best.score)) {
        best = {
          album: entry.album,
          artist: entry.artist,
          tracks: entry.tracks,
          score,
          matchedQuery: q,
        };
      }
    }
  }

  return best;
}

/**
 * Strictly finds the best single/title track match (emphasizing exact/fuzzy song title
 * over album name, so "play title track <name>" plays only that song rather than the album).
 */
export function findBestVoiceTitleTrackMatch(
  tracks: Track[],
  queries: string[]
): VoiceTrackMatchResult | null {
  const cleanedQueries = queries
    .map((q) =>
      cleanSpokenSongQuery(q)
        .replace(/^(?:the\s+)?(?:title\s+track|single\s+track|track\s+only|song\s+only|only)\s+/i, '')
        .replace(/\s+(?:title\s+track|track\s+only|song\s+only|only)$/i, '')
        .trim()
    )
    .filter(Boolean);

  if (cleanedQueries.length === 0 || tracks.length === 0) return null;

  const candidates = findBestVoiceTrackMatches(tracks, cleanedQueries, 20);
  if (candidates.length === 0) return null;

  // Prefer tracks whose TITLE itself directly matches the query (not just matching via album name)
  let best = candidates[0];
  let bestAdj = -1;
  for (const cand of candidates) {
    const titleF = buildIndexedField(cand.track.title || '');
    const albumF = buildIndexedField(cand.track.album || '');
    let adj = cand.score;
    for (const q of cleanedQueries) {
      const norm = normalizeSpokenForms(normalizeSearchText(q));
      if (!norm) continue;
      if (titleF.spoken === norm || titleF.compact === norm.replace(/\s+/g, '')) {
        adj += 90;
      } else if (titleF.spoken.includes(norm)) {
        adj += 45;
      }
      if (titleF.spoken === albumF.spoken && titleF.spoken.includes(norm)) {
        adj += 20; // Genuine title track of the album
      }
    }
    if (adj > bestAdj) {
      bestAdj = adj;
      best = cand;
    }
  }
  return best;
}

