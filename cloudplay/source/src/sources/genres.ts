import { Track } from './types';

/**
 * Canonical, non-overlapping genre taxonomy & drilldown hygiene engine.
 *
 * Design goals:
 * 1. Eliminate genre bleeding: NEVER match loose keywords like "house", "rock",
 *    "soul", "dance", "piano", "game", "talk", "pop", or "country" inside song
 *    titles or artist names.
 * 2. Normalize messy ID3 / cloud provider tags into crisp canonical genres and
 *    reject junk values ("Other", "Unknown", "Uncategorized", "Misc", "None",
 *    numeric codes like 12/255, etc.).
 * 3. Protect Genre drilldowns from jarring flow interruptions by excluding
 *    numbered/untitled files, unknown-artist recordings, images, and "other"/
 *    uncategorized files.
 */

export const CANONICAL_GENRES = [
  'Hip-Hop & Rap',
  'R&B & Soul',
  'Jazz & Blues',
  'Rock',
  'Alternative & Indie',
  'Metal',
  'Pop',
  'Electronic & Dance',
  'Electronica',
  'Techno',
  'House',
  'Ambient',
  'New Age',
  'Lo-Fi & Chill',
  'Funk & Disco',
  'Folk & Country',
  'Reggae & Dub',
  'Latin & World',
  'Classical',
  'Soundtrack & Score',
  'Gospel & Spiritual',
  'Spoken & Podcast',
] as const;

export type CanonicalGenre = (typeof CANONICAL_GENRES)[number];

/**
 * Standard ID3v1 genre lookup table (indices 0-191).
 * Junk/ambiguous codes like 12 ("Other"), 126-191 misc noise map to null so
 * they never create "Other" categories or bleed into real music genres.
 */
const ID3V1_GENRE_MAP: Record<number, CanonicalGenre | null> = {
  0: 'Jazz & Blues', // Blues
  1: 'Rock', // Classic Rock
  2: 'Folk & Country', // Country
  3: 'Electronic & Dance', // Dance
  4: 'Funk & Disco', // Disco
  5: 'Funk & Disco', // Funk
  6: 'Rock', // Grunge
  7: 'Hip-Hop & Rap', // Hip-Hop
  8: 'Jazz & Blues', // Jazz
  9: 'Metal', // Metal
  10: 'New Age', // New Age
  11: 'Pop', // Oldies
  12: null, // Other
  13: 'Pop', // Pop
  14: 'R&B & Soul', // R&B
  15: 'Hip-Hop & Rap', // Rap
  16: 'Reggae & Dub', // Reggae
  17: 'Rock', // Rock
  18: 'Techno', // Techno
  19: 'Electronic & Dance', // Industrial
  20: 'Alternative & Indie', // Alternative
  21: 'Reggae & Dub', // Ska
  22: 'Metal', // Death Metal
  23: null, // Pranks
  24: 'Soundtrack & Score', // Soundtrack
  25: 'Techno', // Euro-Techno
  26: 'Ambient', // Ambient
  27: 'Lo-Fi & Chill', // Trip-Hop
  28: 'Pop', // Vocal
  29: 'Jazz & Blues', // Jazz+Funk
  30: 'Jazz & Blues', // Fusion
  31: 'Electronic & Dance', // Trance
  32: 'Classical', // Classical
  33: null, // Instrumental (too ambiguous across genres)
  34: 'Techno', // Acid
  35: 'House', // House
  36: 'Soundtrack & Score', // Game
  37: null, // Sound Clip
  38: 'Gospel & Spiritual', // Gospel
  39: null, // Noise
  40: 'Alternative & Indie', // Alt. Rock
  41: 'Electronic & Dance', // Bass
  42: 'R&B & Soul', // Soul
  43: 'Rock', // Punk
  44: 'Ambient', // Space
  45: 'New Age', // Meditative
  46: 'Pop', // Instrumental Pop
  47: 'Rock', // Instrumental Rock
  48: 'Latin & World', // Ethnic
  49: 'Alternative & Indie', // Gothic
  50: 'Alternative & Indie', // Darkwave
  51: 'Techno', // Techno-Industrial
  52: 'Electronica', // Electronic
  53: 'Folk & Country', // Pop-Folk
  54: 'Electronic & Dance', // Eurodance
  55: 'New Age', // Dream
  56: 'Rock', // Southern Rock
  57: 'Spoken & Podcast', // Comedy
  58: null, // Cult
  59: 'Hip-Hop & Rap', // Gangsta
  60: 'Pop', // Top 40
  61: 'Gospel & Spiritual', // Christian Rap
  62: 'Funk & Disco', // Pop/Funk
  63: 'Electronic & Dance', // Jungle
  64: 'Latin & World', // Native American
  65: 'Pop', // Cabaret
  66: 'Alternative & Indie', // New Wave
  67: 'Rock', // Psychedelic
  68: 'Electronic & Dance', // Rave
  69: 'Soundtrack & Score', // Showtunes
  70: null, // Trailer
  71: 'Lo-Fi & Chill', // Lo-Fi
  72: 'Latin & World', // Tribal
  73: 'Rock', // Acid Punk
  74: 'Jazz & Blues', // Acid Jazz
  75: 'Latin & World', // Polka
  76: 'Pop', // Retro
  77: 'Soundtrack & Score', // Musical
  78: 'Rock', // Rock & Roll
  79: 'Rock', // Hard Rock
  80: 'Folk & Country', // Folk
  81: 'Folk & Country', // Folk-Rock
  82: 'Folk & Country', // National Folk
  83: 'Jazz & Blues', // Swing
  84: 'Jazz & Blues', // Fast Fusion
  85: 'Jazz & Blues', // Bebop
  86: 'Latin & World', // Latin
  87: 'Folk & Country', // Revival
  88: 'Latin & World', // Celtic
  89: 'Folk & Country', // Bluegrass
  90: 'Alternative & Indie', // Avantgarde
  91: 'Rock', // Gothic Rock
  92: 'Rock', // Progressive Rock
  93: 'Rock', // Psychedelic Rock
  94: 'Rock', // Symphonic Rock
  95: 'Rock', // Slow Rock
  96: 'Jazz & Blues', // Big Band
  97: 'Classical', // Chorus
  98: 'Lo-Fi & Chill', // Easy Listening
  99: 'Folk & Country', // Acoustic
  100: 'Spoken & Podcast', // Humour
  101: 'Spoken & Podcast', // Speech
  102: 'Latin & World', // Chanson
  103: 'Classical', // Opera
  104: 'Classical', // Chamber Music
  105: 'Classical', // Sonata
  106: 'Classical', // Symphony
  107: 'Funk & Disco', // Booty Bass
  108: 'Rock', // Primus
  109: 'Funk & Disco', // Porn Groove
  110: 'Spoken & Podcast', // Satire
  111: 'R&B & Soul', // Slow Jam
  112: 'Electronic & Dance', // Club
  113: 'Latin & World', // Tango
  114: 'Latin & World', // Samba
  115: 'Latin & World', // Folklore
  116: 'Pop', // Ballad
  117: 'Rock', // Power Ballad
  118: 'R&B & Soul', // Rhythmic Soul
  119: 'Electronic & Dance', // Freestyle
  120: 'Pop', // Duet
  121: 'Rock', // Punk Rock
  122: null, // Drum Solo
  123: 'Pop', // A capella
  124: 'Electronic & Dance', // Euro-House
  125: 'Electronic & Dance', // Dance Hall
  126: 'Electronic & Dance', // Goa
  127: 'Electronic & Dance', // Drum & Bass
  128: 'Electronic & Dance', // Club-House
  129: 'Metal', // Hardcore
  130: null, // Terror
  131: 'Alternative & Indie', // Indie
  132: 'Alternative & Indie', // BritPop
  134: 'Rock', // Polsk Punk
  135: 'Electronic & Dance', // Beat
  136: 'Gospel & Spiritual', // Christian Gangsta Rap
  137: 'Metal', // Heavy Metal
  138: 'Metal', // Black Metal
  139: null, // Crossover
  140: 'Gospel & Spiritual', // Contemporary Christian
  141: 'Gospel & Spiritual', // Christian Rock
  142: 'Latin & World', // Merengue
  143: 'Latin & World', // Salsa
  144: 'Metal', // Thrash Metal
  145: 'Soundtrack & Score', // Anime
  146: 'Pop', // JPop
  147: 'Pop', // Synthpop
  148: 'Ambient', // Abstract
  149: 'Rock', // Art Rock
  150: 'Classical', // Baroque
  151: 'Latin & World', // Bhangra
  152: 'Electronic & Dance', // Big Beat
  153: 'Electronic & Dance', // Breakbeat
  154: 'Lo-Fi & Chill', // Chillout
  155: 'Lo-Fi & Chill', // Downtempo
  156: 'Reggae & Dub', // Dub
  157: 'Electronic & Dance', // EBM
  158: null, // Eclectic
  159: 'Electronic & Dance', // Electro
  160: 'Rock', // Electroclash
  161: 'Rock', // Emo
  162: 'Alternative & Indie', // Experimental
  163: 'Rock', // Garage
  164: 'Latin & World', // Global
  165: 'Electronic & Dance', // IDM
  166: 'Ambient', // Illbient
  167: 'Metal', // Industro-Goth
  168: 'Rock', // Jam Band
  169: 'Rock', // Krautrock
  170: 'Electronic & Dance', // Leftfield
  171: 'Lo-Fi & Chill', // Lounge
  172: 'Rock', // Math Rock
  173: 'Alternative & Indie', // New Romantic
  174: 'Electronic & Dance', // Nu-Breakz
  175: 'Alternative & Indie', // Post-Punk
  176: 'Alternative & Indie', // Post-Rock
  177: 'Electronic & Dance', // Psytrance
  178: 'Alternative & Indie', // Shoegaze
  179: 'Rock', // Space Rock
  180: 'Rock', // Trop Rock
  181: 'Latin & World', // World Music
  182: 'Classical', // Neoclassical
  183: 'Spoken & Podcast', // Audiobook
  184: 'Spoken & Podcast', // Audio Theatre
  185: 'Alternative & Indie', // Neue Deutsche Welle
  186: 'Spoken & Podcast', // Podcast
  187: 'Alternative & Indie', // Indie-Rock
  188: 'Hip-Hop & Rap', // G-Funk
  189: 'Electronic & Dance', // Dubstep
  190: 'Electronic & Dance', // Garage Rock / UK Garage
  191: 'Ambient', // Psymbient
};

export function decodeId3v1GenreCode(code: number): CanonicalGenre | null {
  if (!Number.isInteger(code) || code < 0 || code > 191) return null;
  return ID3V1_GENRE_MAP[code] ?? null;
}

const JUNK_GENRE_VALUES = new Set([
  '',
  'other',
  'others',
  'misc',
  'miscellaneous',
  'unknown',
  'unknown genre',
  'uncategorized',
  'unclassified',
  'untagged',
  'none',
  'n/a',
  'na',
  'null',
  'undefined',
  'various',
  'various artists',
  'general',
  'generic',
  'music',
  'audio',
  'song',
  'songs',
  'track',
  'tracks',
  'video',
  'videos',
  'images',
  'image',
  'photo',
  'photos',
  'local',
  'local imports',
  'downloads',
  'untitled',
  'default',
  'genre',
  'all',
  'all genres',
  'eclectic',
  'mixed',
  'mix',
  'mixes',
  'compilation',
  'compilations',
  'collection',
  'collections',
  'live radio',
  'radio',
  'playlist',
  'youtube',
  'youtube playlist',
  'audius',
  'soundcloud',
  'custom',
  'books & spoken',
  'data',
  'test',
]);

/**
 * Exact/anchored genre tag mapping (matched against cleaned genre tags ONLY —
 * never loose substrings inside arbitrary song titles).
 */
const CANONICAL_GENRE_EXACT_RULES: Array<[RegExp, CanonicalGenre]> = [
  // Hip-Hop & Rap
  [
    /^(?:hip[\s-]?hop(?:[\s/&]+rap)?|rap(?:[\s/&]+hip[\s-]?hop)?|trap(?:\s+music)?|boom[\s-]?bap|grime|uk\s+drill|drill|gangsta(?:\s+rap)?|east\s+coast\s+rap|west\s+coast\s+rap|old[\s-]?school\s+(?:rap|hip[\s-]?hop)|underground\s+(?:rap|hip[\s-]?hop)|g[\s-]?funk|instrumental\s+hip[\s-]?hop|hip[\s-]?hop\s*&\s*rap)$/i,
    'Hip-Hop & Rap',
  ],
  // R&B & Soul (kept strictly distinct from Jazz and Pop)
  [
    /^(?:r\s*&\s*b|rnb|r&b[\s/&]+soul|rnb[\s/&]+soul|soul(?:[\s/&]+r&b)?|neo[\s-]?soul|contemporary\s+r&b|rhythm\s*(?:&|and)\s*blues|motown|quiet\s+storm|slow\s+jams?|alternative\s+r&b|urban|soul\s+music)$/i,
    'R&B & Soul',
  ],
  // Jazz & Blues
  [
    /^(?:jazz|jazz\s*&\s*blues|jazz[\s/&]+blues|blues|smooth\s+jazz|bebop|hard\s+bop|cool\s+jazz|modal\s+jazz|swing|big\s+band|bossa\s+nova|jazz\s+fusion|fusion|acid\s+jazz|nu[\s-]?jazz|vocal\s+jazz|contemporary\s+jazz|delta\s+blues|electric\s+blues|chicago\s+blues|blues\s+rock|soul\s+jazz)$/i,
    'Jazz & Blues',
  ],
  // Metal (strictly separated from Rock)
  [
    /^(?:metal|heavy\s+metal|thrash\s+metal|death\s+metal|black\s+metal|doom\s+metal|power\s+metal|progressive\s+metal|prog\s+metal|nu[\s-]?metal|metalcore|deathcore|sludge\s+metal|symphonic\s+metal|speed\s+metal|hardcore\s+metal|grindcore)$/i,
    'Metal',
  ],
  // Alternative & Indie
  [
    /^(?:alternative(?:\s+rock|\s+music)?|alt[\s-]?rock|indie(?:\s+rock|\s+pop|\s+music)?|alternative\s*&\s*indie|indie\s*&\s*alternative|post[\s-]?punk|post[\s-]?rock|shoegaze|new\s+wave|britpop|dream\s+pop|darkwave|gothic(?:\s+rock)?|emo|math\s+rock|noise\s+rock|college\s+rock|lo[\s-]?fi\s+indie|experimental(?:\s+rock)?)$/i,
    'Alternative & Indie',
  ],
  // Rock
  [
    /^(?:rock|classic\s+rock|hard\s+rock|soft\s+rock|rock\s*(?:&|and|n)\s*roll|punk(?:\s+rock)?|pop[\s-]?punk|grunge|psychedelic\s+rock|psych\s+rock|progressive\s+rock|prog\s+rock|garage\s+rock|southern\s+rock|arena\s+rock|glam\s+rock|folk[\s-]?rock|surf\s+rock|stoner\s+rock|art\s+rock|heartland\s+rock|rock\s+music|rock[\s/&]+pop)$/i,
    'Rock',
  ],
  // Techno (strictly separated from Ambient, House, and Electronica)
  [
    /^(?:techno(?:\s+music)?|minimal\s+techno|detroit\s+techno|dub\s+techno|acid\s+techno|ambient\s+techno|hard\s+techno|industrial\s+techno|melodic\s+techno|hypnotic\s+techno|berlin\s+techno|deep\s+techno|raw\s+techno|euro[\s-]?techno|techno[\s-]?industrial|schranz)$/i,
    'Techno',
  ],
  // House (strictly separated from Techno, Ambient, and New Age)
  [
    /^(?:house(?:\s+music)?|deep\s+house|tech\s+house|progressive\s+house|afro\s+house|electro\s+house|tropical\s+house|future\s+house|acid\s+house|ambient\s+house|chicago\s+house|organic\s+house|melodic\s+house|micro[\s-]?house|minimal\s+house|soulful\s+house|french\s+house|vocal\s+house|lo[\s-]?fi\s+house|garage\s+house|balearic(?:\s+house)?)$/i,
    'House',
  ],
  // Electronica (sequenced synth, IDM, breakbeat, ambient electronic)
  [
    /^(?:electronica|electronic(?:\s+music)?|ambient\s+electronic|ambient\s+dub|idm|intelligent\s+dance\s+music|electro|synthwave|retrowave|vaporwave|chillstep|future\s+bass|breakbeat|breaks|big\s+beat|glitch|braindance|leftfield|psybient|psymbient|psychill|indietronica|folktronica|berlin\s+school|kosmische)$/i,
    'Electronica',
  ],
  // Electronic & Dance (general EDM, trance, DnB, club, dubstep)
  [
    /^(?:electronic\s*&\s*dance|edm|dance(?:\s+music)?|dance[\s/&]+electronic|trance|psytrance|dubstep|drum\s*(?:&|and|n)\s*bass|dnb|jungle|uk\s+garage|2[\s-]?step|club(?:\s+music)?|rave|hardstyle|industrial|bass\s+music|jersey\s+club|eurodance|acid)$/i,
    'Electronic & Dance',
  ],
  // New Age (melodic/harmonic healing, spa, meditation, acoustic-atmospheric — strictly separated from Ambient & House)
  [
    /^(?:new[\s-]?age(?:\s+music)?|meditation(?:\s+music)?|meditative|healing(?:\s+music)?|spa(?:\s+music)?|reiki|chakra|yoga(?:\s+music)?|relaxation(?:\s+music)?|mindfulness|wellness|celtic\s+new\s+age|sound\s+bath|singing\s+bowls|zen(?:\s+music)?|therapeutic|nature\s+music)$/i,
    'New Age',
  ],
  // Ambient (true beatless/drone atmospheric — standalone category)
  [
    /^(?:ambient(?:\s+music)?|dark\s+ambient|drone(?:\s+music)?|space(?:\s+music|\s+ambient)?|atmospheric|minimalism|soundscape|soundscapes|illbient|abstract|sleep(?:\s+music)?|ambient\s*&\s*drone|lowercase|isolationist|tape\s+loops?)$/i,
    'Ambient',
  ],
  // Lo-Fi & Chill
  [
    /^(?:lo[\s-]?fi(?:\s+beats|\s+hip[\s-]?hop|\s+chill)?|lofi(?:\s+beats)?|lo[\s-]?fi\s*&\s*chill|ambient\s*&\s*lo[\s-]?fi|downtempo|chillout|chill[\s-]?out|chillwave|chill(?:\s+beats|\s+music)?|trip[\s-]?hop|lounge|easy\s+listening|study\s+beats)$/i,
    'Lo-Fi & Chill',
  ],
  // Funk & Disco
  [
    /^(?:funk|funk\s*&\s*disco|disco|nu[\s-]?disco|p[\s-]?funk|electro[\s-]?funk|boogie|funk[\s/&]+soul|funk\s+music|disco\s+music)$/i,
    'Funk & Disco',
  ],
  // Pop
  [
    /^(?:pop|pop\s+music|synth[\s-]?pop|electropop|dance[\s-]?pop|teen\s+pop|k[\s-]?pop|j[\s-]?pop|c[\s-]?pop|art\s+pop|hyperpop|bedroom\s+pop|chamber\s+pop|power\s+pop|adult\s+contemporary|top\s*40|pop[\s/&]+r&b|pop\s*&\s*r&b|vocal\s+pop|oldies)$/i,
    'Pop',
  ],
  // Folk & Country
  [
    /^(?:folk|folk\s*&\s*country|folk\s*&\s*acoustic|folk\s+music|indie\s+folk|acoustic(?:\s+music)?|singer[\s-]?songwriter|country|country\s+music|alt[\s-]?country|outlaw\s+country|country\s+rock|country\s+pop|bluegrass|americana|roots(?:\s+music)?|contemporary\s+folk)$/i,
    'Folk & Country',
  ],
  // Reggae & Dub
  [
    /^(?:reggae|reggae\s*&\s*dub|dub|roots\s+reggae|dancehall|ska|rocksteady|lovers\s+rock|reggae\s+fusion)$/i,
    'Reggae & Dub',
  ],
  // Latin & World
  [
    /^(?:latin|latin\s*&\s*world|latin\s+music|latin\s+pop|reggaeton|salsa|bachata|cumbia|merengue|tango|samba|mpb|mariachi|regional\s+mexican|corridos|urbano\s+latino|afrobeats?|amapiano|world(?:\s+music)?|african|celtic|flamenco|bollywood|bhangra|chanson|middle\s+eastern|global|international|ethnic)$/i,
    'Latin & World',
  ],
  // Classical
  [
    /^(?:classical|classical\s+music|orchestral|symphony|symphonic|chamber(?:\s+music)?|opera|baroque|romantic\s+classical|contemporary\s+classical|modern\s+classical|neoclassical|solo\s+piano|piano\s+classical|choral|sonata|concerto|string\s+quartet)$/i,
    'Classical',
  ],
  // Soundtrack & Score
  [
    /^(?:soundtrack|soundtracks|soundtrack\s*&\s*score|film\s+score|movie\s+score|original\s+score|score|ost|original\s+soundtrack|video\s+game(?:\s+music|\s+soundtrack)?|vgm|anime(?:\s+ost|\s+soundtrack)?|stage\s*&\s*screen|musical|broadway|showtunes|tv\s+soundtrack|cinematic)$/i,
    'Soundtrack & Score',
  ],
  // Gospel & Spiritual
  [
    /^(?:gospel|gospel\s*&\s*spiritual|christian(?:\s+music|\s+&\s*gospel)?|christian\s+rock|christian\s+rap|worship|praise\s*&\s*worship|contemporary\s+christian|ccm|spiritual|sacred|devotional|hymns?)$/i,
    'Gospel & Spiritual',
  ],
  // Spoken & Podcast
  [
    /^(?:podcast|podcasts|spoken(?:\s+word)?|spoken\s*&\s*podcast|audiobook|audiobooks|comedy|stand[\s-]?up|talk(?:\s+radio|\s+show)?|lecture|lectures|speech|news|interviews?|radio\s+drama|drama)$/i,
    'Spoken & Podcast',
  ],
];

/**
 * Strips optional decade prefixes like "80s ", "1990s ", "90's " from a genre tag
 * so "90s Hip-Hop" or "80s Rock" maps cleanly to its canonical genre.
 */
function stripDecadePrefix(s: string): string {
  return s.replace(/^(?:19|20)?\d0'?s\s+/i, '').trim();
}

function matchSingleGenreToken(token: string): CanonicalGenre | null {
  let clean = token.trim();
  if (!clean) return null;

  // Handle ID3v2 numeric prefix like "(17)" or "(17)Rock" or bare numeric ID3v1 code
  const parenCode = clean.match(/^\((\d{1,3})\)\s*(.*)$/);
  if (parenCode) {
    const remainder = parenCode[2].trim();
    if (remainder) {
      const fromText = matchSingleGenreToken(remainder);
      if (fromText) return fromText;
    }
    return decodeId3v1GenreCode(Number(parenCode[1]));
  }
  if (/^\d{1,3}$/.test(clean)) {
    return decodeId3v1GenreCode(Number(clean));
  }
  // Reject years like "2024" or long numeric strings
  if (/^\d{4,}$/.test(clean)) return null;

  // Normalize punctuation & whitespace
  clean = clean
    .replace(/^[-–—•·:;,\s]+|[-–—•·:;,\s]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (clean.length < 2) return null;
  const lower = clean.toLowerCase();
  if (JUNK_GENRE_VALUES.has(lower)) return null;

  // Try exact match first, then with decade prefix removed
  const candidates = [clean];
  const noDecade = stripDecadePrefix(clean);
  if (noDecade && noDecade !== clean) {
    candidates.push(noDecade);
  }

  for (const cand of candidates) {
    for (const [re, canonical] of CANONICAL_GENRE_EXACT_RULES) {
      if (re.test(cand)) return canonical;
    }
  }

  return null;
}

/**
 * Normalizes any raw genre string (from ID3 tags, Audius, SoundCloud, Subsonic,
 * Jellyfin, etc.) into a strict canonical genre, or `null` if the tag is "Other",
 * "Unknown", "Uncategorized", numeric garbage, or unrecognized noise.
 */
export function normalizeGenreTag(raw?: string | null): CanonicalGenre | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // 1. Try the whole string first (preserves compound genres like "R&B & Soul" or "Hip-Hop/Rap")
  const whole = matchSingleGenreToken(trimmed);
  if (whole) return whole;

  // 2. If delimited by slash, semicolon, pipe, or comma (e.g. "Hip-Hop; Rap" or "Electronic / House"),
  //    resolve the first valid canonical segment cleanly without bleeding.
  const parts = trimmed.split(/[;/|,]+/).map((p) => p.trim()).filter(Boolean);
  if (parts.length > 1) {
    for (const part of parts) {
      const matched = matchSingleGenreToken(part);
      if (matched) return matched;
    }
  }

  return null;
}

/**
 * Strict folder-only genre detection for local files that lack embedded tags.
 * Inspects ONLY parent directory names (never the song filename!), skips generic
 * root folders, and requires the folder name itself to explicitly name a genre
 * (e.g. "Jazz", "90s Hip-Hop", "Classic Rock", "Electronic Music").
 *
 * This guarantees that songs like "Our House.mp3", "Piano Man.mp3", "Rubber Soul",
 * or "01.mp3" inside artist/album folders NEVER bleed into wrong genre buckets.
 */
const SKIP_FOLDER_SEGMENTS =
  /^(?:itunes|itunes media|music|media|downloads|audio|songs|videos|movies|my music|desktop|documents|local imports|various artists?|compilations?|albums?|artists?|disc\s*\d+|cd\s*\d+|unknown artist|unknown album|unsorted|other|misc|temp|new folder|favorites|playlists?)$/i;

export function inferGenreFromFolderPath(relPath: string): CanonicalGenre | null {
  if (!relPath) return null;
  const parts = relPath.split(/[\\/]+/).filter(Boolean);
  // Drop the leaf filename completely — never infer genre from a song's filename
  const dirs = parts.slice(0, -1);
  if (dirs.length === 0) return null;

  // Walk from closest parent folder outward so an explicit genre folder wins
  for (let i = dirs.length - 1; i >= 0; i--) {
    const seg = dirs[i].trim();
    if (!seg || SKIP_FOLDER_SEGMENTS.test(seg)) continue;
    // Only match when the folder name itself IS a canonical genre name
    const normalized = normalizeGenreTag(seg);
    if (normalized) return normalized;
  }

  return null;
}

/**
 * Extracts the original relative path encoded inside a local Track ID
 * (`local-handle:<relPath>` or `local:<relPath>:<size>:<mtime>`).
 */
export function extractLocalRelPathFromTrackId(trackId: string): string | null {
  if (trackId.startsWith('local-handle:')) {
    return trackId.slice('local-handle:'.length);
  }
  if (trackId.startsWith('local:')) {
    const rest = trackId.slice('local:'.length);
    // Strip trailing `:<size>:<lastModified>`
    return rest.replace(/:\d+:\d+$/, '');
  }
  if (trackId.startsWith('local-file-handle:')) {
    const rest = trackId.slice('local-file-handle:'.length);
    return rest.replace(/:\d+:\d+$/, '');
  }
  return null;
}

/**
 * Detects numbered, untitled, voice-memo, camera-dump, or placeholder filenames/titles
 * that disrupt genre drilldowns and listening flow.
 */
const STRICT_UNTITLED_OR_NUMBERED_TITLE_RE =
  /^(?:(?:track|audio\s*track|untitled|unknown(?:\s+track)?|no\s*title|song|recording|voice(?:\s*memo)?|memo|clip|video|audio|sample|sound|cd\s*track|disc\s*\d+\s*track|file|new\s+recording|whatsapp\s+audio|ptt|aud|img|vid|mov|dsc|pxl|mvi|rec|snd)[\s._#-]*\d*(?:\s*\([^)]*\))?|\d{1,6}(?:[\s._-]+\d{1,5})*(?:\s*\([^)]*\))?)$/i;

const GENERIC_ARTIST_SET = new Set([
  '',
  'unknown',
  'unknown artist',
  'untitled',
  'untitled / numbered',
  'other',
  'none',
  'n/a',
  'na',
  'null',
  'local imports',
  'downloads',
  'my music',
  'music',
  'audio',
  'various',
  'compilations',
  'unsorted',
  'misc',
]);

export function hasUnknownOrGenericArtist(artist?: string | null): boolean {
  const clean = (artist ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (GENERIC_ARTIST_SET.has(clean)) return true;
  if (/^(?:track|audio|disc|cd|untitled|recording|memo|img|vid|mov|dsc|file)[\s._#-]*\d*$/i.test(clean)) {
    return true;
  }
  if (/^\d+(?:[\s._-]+\d+)*$/.test(clean)) return true;
  return false;
}

export function isUntitledOrNumberedTrack(
  track: Pick<Track, 'title' | 'artist' | 'isUntitledOrNumbered'>
): boolean {
  if (track.isUntitledOrNumbered) return true;
  const rawTitle = (track.title || '').trim();
  if (!rawTitle) return true;

  // Check raw title and title without trailing "(FolderName)" parenthetical added by legacy scanner
  const withoutTrailingParen = rawTitle.replace(/\s*\([^)]{1,60}\)\s*$/, '').trim();
  if (
    STRICT_UNTITLED_OR_NUMBERED_TITLE_RE.test(rawTitle) ||
    (withoutTrailingParen && STRICT_UNTITLED_OR_NUMBERED_TITLE_RE.test(withoutTrailingParen))
  ) {
    return true;
  }

  // Catch camera / device dump prefixes like IMG_4821, VID_20240101_123456, AUD-20230512-WA0001
  if (/^(?:img|vid|mov|dsc|pxl|mvi|aud|ptt|rec|voice|recording|whatsapp\s+audio)[\s_-]?\d{3,}/i.test(rawTitle)) {
    return true;
  }

  // Reject titles that contain NO alphabetic letters at all (only numbers/symbols)
  if (!/[a-zA-Z\u00C0-\u024F\u0400-\u04FF\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF]/.test(rawTitle)) {
    return true;
  }

  return false;
}

export function isTrackImage(t: Track): boolean {
  if (t.mediaKind === 'image') return true;
  return /^(JPG|JPEG|PNG|WEBP|GIF|BMP|SVG|AVIF|ICO|TIF|TIFF|HEIC|HEIF|IMAGE)$/i.test(t.format ?? '');
}

export function isTrackVideo(t: Track): boolean {
  if (isTrackImage(t)) return false;
  if (t.mediaKind === 'video') return true;
  if (t.youtubeVideoId || t.youtubePlaylistId) return true;
  return /^(MP4|M4V|MOV|MKV|WEBM|OGV|AVI|WMV|FLV|F4V|MPG|MPEG|M2TS|MTS|TS|3GP|3G2|VOB|ASF|DIVX|RMVB|YOUTUBE|YT VIDEO|YT PLAYLIST)$/i.test(
    t.format ?? ''
  );
}

/**
 * Returns true strictly for audio/music/podcast tracks that belong in automatic
 * or randomized music queues — excluding images, local videos, and YouTube videos
 * (including non-music YouTube items) so videos never randomly enter the music queue.
 */
export function isQueueMusicTrack(t: Track): boolean {
  return !isTrackImage(t) && !isTrackVideo(t);
}

/**
 * Returns the clean canonical genre for a track, or `null` if uncategorized /
 * "Other" / unknown / untitled.
 *
 * For legacy local tracks loaded from IndexedDB before strict genre rules existed,
 * verifies that a local track without a confirmed embedded tag (`genreSource !== 'tag'`)
 * actually comes from an explicit genre folder — preventing old polluted guesses like
 * `"Our House" -> "Electronic"` from persisting!
 */
export function getTrackCleanGenre(track: Track): CanonicalGenre | null {
  if (isTrackImage(track)) return null;

  // Legacy local files imported without embedded tags may carry old keyword-bled genres;
  // re-verify against folder path unless `genreSource === 'tag'`.
  if (track.sourceId === 'local' && track.genreSource !== 'tag') {
    const relPath = extractLocalRelPathFromTrackId(track.id);
    if (relPath) {
      const folderGenre = inferGenreFromFolderPath(relPath);
      return folderGenre;
    }
    // Single-file local import without folder path and without embedded tag -> do not trust old keyword guesses
    if (track.genreSource !== 'folder') {
      return null;
    }
  }

  return normalizeGenreTag(track.genre);
}

/**
 * Determines whether a track belongs in a clean Genre drilldown flow.
 * Excludes:
 * - Images & videos (local videos and YouTube videos)
 * - Numbered / untitled / voice-memo / camera files
 * - Unknown / generic-artist files (kept in Untitled / Various & All)
 * - Uncategorized / "Other" / non-genre files
 */
export function isGenreDrilldownEligible(track: Track): boolean {
  if (isTrackImage(track) || isTrackVideo(track)) return false;
  if (isUntitledOrNumberedTrack(track)) return false;
  if (hasUnknownOrGenericArtist(track.artist)) return false;

  const cleanGenre = getTrackCleanGenre(track);
  if (!cleanGenre) return false;

  return true;
}
