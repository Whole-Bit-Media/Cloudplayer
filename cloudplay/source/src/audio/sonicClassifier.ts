import { CanonicalGenre, getTrackCleanGenre, isTrackImage, isTrackVideo } from '../sources/genres';
import { Track } from '../sources/types';

/**
 * Sonic Track Types — acoustic, label-independent music classifications
 * used by the Library Randomizer & Genre Hygiene engine so mislabeled
 * ambient artists don't get stuck inside "Electronica" and break queue flow.
 */
export type SonicTrackType =
  | 'all'
  | 'ambient'
  | 'new-age'
  | 'electronica'
  | 'techno'
  | 'house'
  | 'electronic'
  | 'chill'
  | 'hiphop'
  | 'rnb-jazz'
  | 'rock-indie'
  | 'acoustic-classical'
  | 'pop-world'
  | 'spoken';

export interface SonicTypeOption {
  id: SonicTrackType;
  label: string;
  shortLabel: string;
  description: string;
  canonicalGenre?: CanonicalGenre;
}

export const SONIC_TYPE_OPTIONS: SonicTypeOption[] = [
  {
    id: 'all',
    label: 'All Allowed Music',
    shortLabel: 'All Music',
    description: 'Every music type in this library view (keeps spoken/podcasts out unless on Podcasts)',
  },
  {
    id: 'ambient',
    label: 'Ambient & Drone',
    shortLabel: 'Ambient',
    description: 'Beatless pads, drones, dark/space ambient, minimal atmospheric soundscapes',
    canonicalGenre: 'Ambient',
  },
  {
    id: 'new-age',
    label: 'New Age & Meditative',
    shortLabel: 'New Age',
    description: 'Harmonic piano, harp, flute, chimes, healing, spa, celtic & meditative music',
    canonicalGenre: 'New Age',
  },
  {
    id: 'electronica',
    label: 'Electronica & IDM',
    shortLabel: 'Electronica',
    description: 'Sequenced synths, IDM, breakbeat, synthwave, ambient electronic & downtempo',
    canonicalGenre: 'Electronica',
  },
  {
    id: 'techno',
    label: 'Techno',
    shortLabel: 'Techno',
    description: 'Driving 126–152 BPM pulse, tight kick, Detroit, minimal, acid & dub techno',
    canonicalGenre: 'Techno',
  },
  {
    id: 'house',
    label: 'House',
    shortLabel: 'House',
    description: 'Groovy 114–128 BPM 4-on-the-floor bassline, deep, tech, soulful & ambient house',
    canonicalGenre: 'House',
  },
  {
    id: 'electronic',
    label: 'Electronic & Dance',
    shortLabel: 'Electronic',
    description: 'EDM, trance, drum & bass, dubstep, UK garage & general club dance',
    canonicalGenre: 'Electronic & Dance',
  },
  {
    id: 'chill',
    label: 'Lo-Fi, Chill & Downtempo',
    shortLabel: 'Lo-Fi / Chill',
    description: 'Warm mid-tempo grooves, trip-hop, chillwave, relaxed beats',
    canonicalGenre: 'Lo-Fi & Chill',
  },
  {
    id: 'hiphop',
    label: 'Hip-Hop, Rap & Beats',
    shortLabel: 'Hip-Hop',
    description: 'Heavy sub-bass, crisp snare cadence, boom-bap, trap, instrumental beats',
    canonicalGenre: 'Hip-Hop & Rap',
  },
  {
    id: 'rnb-jazz',
    label: 'R&B, Soul, Jazz & Funk',
    shortLabel: 'Soul / Jazz',
    description: 'Warm vocals, harmonic jazz chords, neo-soul, blues, funk & disco',
    canonicalGenre: 'R&B & Soul',
  },
  {
    id: 'rock-indie',
    label: 'Rock, Indie & Metal',
    shortLabel: 'Rock / Indie',
    description: 'Guitar-driven energy, alternative, shoegaze, post-rock, punk, metal',
    canonicalGenre: 'Rock',
  },
  {
    id: 'acoustic-classical',
    label: 'Acoustic, Folk & Classical',
    shortLabel: 'Acoustic / Classical',
    description: 'Organic strings, piano, folk, acoustic instruments, orchestral & scores',
    canonicalGenre: 'Classical',
  },
  {
    id: 'pop-world',
    label: 'Pop, Reggae, Latin & World',
    shortLabel: 'Pop / World',
    description: 'Pop hooks, dub/reggae, latin, afrobeats, global & spiritual',
    canonicalGenre: 'Pop',
  },
  {
    id: 'spoken',
    label: 'Podcasts & Spoken Word',
    shortLabel: 'Spoken',
    description: 'Voice-band cadence, podcasts, lectures, interviews, audiobooks',
    canonicalGenre: 'Spoken & Podcast',
  },
];

export type SonicProfileSource = 'user-override' | 'dsp-audio' | 'live-fft' | 'sonic-prior' | 'tag';

export interface TrackSonicProfile {
  trackId: string;
  trueType: Exclude<SonicTrackType, 'all'>;
  canonicalGenre: CanonicalGenre;
  confidence: number; // 0..1
  source: SonicProfileSource;
  /** Sharp percussive transients per second (Ambient < 0.55, Dance/Club > 1.5) */
  onsetDensity: number;
  /** Autocorrelation rhythmic beat lock 0..1 (Ambient < 0.30, Beat-driven > 0.50) */
  beatRegularity: number;
  /** Estimated tempo in BPM from autocorrelation peak lag (0 when beatless) */
  estimatedBpm?: number;
  /** 40–140 Hz kick-band transient pulse depth 0..1 (Ambient/New Age < 0.24, Techno/House > 0.34) */
  kickModulation?: number;
  /** Tonal/melodic harmonic purity 0..1 (New Age / acoustic piano/flute > 0.58) */
  harmonicPurity?: number;
  /** Brightness in Hz (rough spectral centroid) */
  spectralCentroidHz: number;
  /** Harmonic smoothness vs noise crunch 0..1 */
  spectralFlatness: number;
  /** Normalized sub-bass / mid / treble balance */
  bassRatio: number;
  midRatio: number;
  trebleRatio: number;
  updatedAt: number;
}

const SONIC_PROFILES_STORAGE_KEY = 'fazer_sonic_profiles_v2';
const ALBUM_GENRE_OVERRIDES_STORAGE_KEY = 'fazer_album_genre_overrides_v1';
const RANDOMIZER_PREFS_STORAGE_KEY = 'fazer_library_randomizer_prefs_v1';

export type SpecificSonicTrackType = Exclude<SonicTrackType, 'all'>;

export interface LibraryRandomizerPrefs {
  /** Legacy single-value field kept synced for backwards compatibility. */
  allowedType: SonicTrackType;
  /** Multi-select list of active sonic types. Empty array means All Allowed Music. */
  allowedTypes: SpecificSonicTrackType[];
  useSonicTrueType: boolean;
}

const VALID_SPECIFIC_TYPES = new Set<SpecificSonicTrackType>(
  SONIC_TYPE_OPTIONS.filter((o): o is SonicTypeOption & { id: SpecificSonicTrackType } => o.id !== 'all').map(
    (o) => o.id
  )
);

export function normalizeAllowedTypes(
  input?: SonicTrackType | readonly string[] | null
): SpecificSonicTrackType[] {
  if (!input || input === 'all') return [];
  if (typeof input === 'string') {
    return VALID_SPECIFIC_TYPES.has(input as SpecificSonicTrackType)
      ? [input as SpecificSonicTrackType]
      : [];
  }
  const seen = new Set<SpecificSonicTrackType>();
  const out: SpecificSonicTrackType[] = [];
  for (const item of input) {
    if (VALID_SPECIFIC_TYPES.has(item as SpecificSonicTrackType)) {
      const typed = item as SpecificSonicTrackType;
      if (!seen.has(typed)) {
        seen.add(typed);
        out.push(typed);
      }
    }
  }
  return out;
}

export function toggleAllowedSonicType(
  current: readonly SpecificSonicTrackType[],
  clicked: SonicTrackType
): SpecificSonicTrackType[] {
  if (clicked === 'all') return [];
  const clean = normalizeAllowedTypes(current);
  if (clean.includes(clicked)) {
    return clean.filter((t) => t !== clicked);
  }
  return [...clean, clicked];
}

export function formatAllowedTypesLabel(
  allowedTypes: readonly SpecificSonicTrackType[],
  compact = false
): string {
  const clean = normalizeAllowedTypes(allowedTypes);
  if (clean.length === 0) return 'All Music';
  if (clean.length === 1) {
    return SONIC_TYPE_OPTIONS.find((o) => o.id === clean[0])?.shortLabel ?? clean[0];
  }
  if (clean.length === 2 && !compact) {
    const a = SONIC_TYPE_OPTIONS.find((o) => o.id === clean[0])?.shortLabel ?? clean[0];
    const b = SONIC_TYPE_OPTIONS.find((o) => o.id === clean[1])?.shortLabel ?? clean[1];
    return `${a} + ${b}`;
  }
  const first = SONIC_TYPE_OPTIONS.find((o) => o.id === clean[0])?.shortLabel ?? clean[0];
  return compact ? `${first} +${clean.length - 1}` : `${first} + ${clean.length - 1} more`;
}

let cachedProfiles: Record<string, TrackSonicProfile> | null = null;
const profileListeners = new Set<() => void>();

function notifyProfileListeners(): void {
  for (const fn of profileListeners) {
    try {
      fn();
    } catch {
      // ignore
    }
  }
}

export function subscribeSonicProfiles(listener: () => void): () => void {
  profileListeners.add(listener);
  return () => {
    profileListeners.delete(listener);
  };
}

export function loadAllSonicProfiles(): Record<string, TrackSonicProfile> {
  if (cachedProfiles) return cachedProfiles;
  try {
    const raw = window.localStorage.getItem(SONIC_PROFILES_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, TrackSonicProfile>;
      if (parsed && typeof parsed === 'object') {
        cachedProfiles = parsed;
        return cachedProfiles;
      }
    }
  } catch {
    // ignore
  }
  cachedProfiles = {};
  return cachedProfiles;
}

let cachedAlbumGenreOverrides: Record<string, CanonicalGenre> | null = null;

function normalizeAlbumPart(raw: string | null | undefined): string {
  return (raw || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function makeAlbumGenreKey(artist: string | null | undefined, album: string): string {
  const a = normalizeAlbumPart(artist);
  const alb = normalizeAlbumPart(album);
  const isGenericArtist =
    !a || a === 'various' || a === 'various artists' || a === 'unknown artist' || a === 'unknown';
  return `${isGenericArtist ? '' : a}::${alb}`;
}

export function loadAllAlbumGenreOverrides(): Record<string, CanonicalGenre> {
  if (cachedAlbumGenreOverrides) return cachedAlbumGenreOverrides;
  try {
    const raw = window.localStorage.getItem(ALBUM_GENRE_OVERRIDES_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, CanonicalGenre>;
      if (parsed && typeof parsed === 'object') {
        cachedAlbumGenreOverrides = parsed;
        return cachedAlbumGenreOverrides;
      }
    }
  } catch {
    // ignore
  }
  cachedAlbumGenreOverrides = {};
  return cachedAlbumGenreOverrides;
}

export function getAlbumGenreOverride(
  artist: string | null | undefined,
  album: string | null | undefined
): CanonicalGenre | null {
  const alb = normalizeAlbumPart(album);
  if (!alb) return null;
  const all = loadAllAlbumGenreOverrides();
  const exactKey = makeAlbumGenreKey(artist, alb);
  if (all[exactKey]) return all[exactKey];
  const anyArtistKey = `::${alb}`;
  if (all[anyArtistKey]) return all[anyArtistKey];
  return null;
}

export function getTrackManualGenreOverride(track: Track): CanonicalGenre | null {
  const profiles = loadAllSonicProfiles();
  const saved = profiles[track.id];
  if (saved && saved.source === 'user-override' && saved.canonicalGenre) {
    return saved.canonicalGenre;
  }
  if (track.album) {
    const albumOverride = getAlbumGenreOverride(track.artist, track.album);
    if (albumOverride) return albumOverride;
  }
  return null;
}

export function setAlbumGenreOverride(
  artist: string | null | undefined,
  album: string,
  genre: CanonicalGenre | null,
  albumTracks?: Track[]
): void {
  const alb = normalizeAlbumPart(album);
  if (!alb) return;

  const exactKey = makeAlbumGenreKey(artist, album);
  const allAlbumOverrides = { ...loadAllAlbumGenreOverrides() };
  if (genre) {
    allAlbumOverrides[exactKey] = genre;
    // Also clean out stale artist-less key if setting a specific artist key, or vice versa
    if (exactKey !== `::${alb}` && allAlbumOverrides[`::${alb}`]) {
      delete allAlbumOverrides[`::${alb}`];
    }
  } else {
    delete allAlbumOverrides[exactKey];
    delete allAlbumOverrides[`::${alb}`];
  }

  cachedAlbumGenreOverrides = allAlbumOverrides;
  try {
    window.localStorage.setItem(ALBUM_GENRE_OVERRIDES_STORAGE_KEY, JSON.stringify(allAlbumOverrides));
  } catch {
    // ignore quota errors
  }

  if (albumTracks && albumTracks.length > 0) {
    const allProfiles = { ...loadAllSonicProfiles() };
    const now = Date.now();
    const mappedType = genre ? (canonicalGenreToSonicType(genre) ?? 'pop-world') : null;
    for (const t of albumTracks) {
      if (genre && mappedType) {
        const prev = allProfiles[t.id];
        allProfiles[t.id] = {
          trackId: t.id,
          trueType: mappedType,
          canonicalGenre: genre,
          confidence: 1,
          source: 'user-override',
          onsetDensity: prev?.onsetDensity ?? 0,
          beatRegularity: prev?.beatRegularity ?? 0,
          estimatedBpm: prev?.estimatedBpm,
          kickModulation: prev?.kickModulation,
          harmonicPurity: prev?.harmonicPurity,
          spectralCentroidHz: prev?.spectralCentroidHz ?? 0,
          spectralFlatness: prev?.spectralFlatness ?? 0,
          bassRatio: prev?.bassRatio ?? 0,
          midRatio: prev?.midRatio ?? 0,
          trebleRatio: prev?.trebleRatio ?? 0,
          updatedAt: now,
        };
      } else if (allProfiles[t.id]?.source === 'user-override') {
        delete allProfiles[t.id];
      }
    }
    cachedProfiles = allProfiles;
    try {
      window.localStorage.setItem(SONIC_PROFILES_STORAGE_KEY, JSON.stringify(allProfiles));
    } catch {
      // ignore quota errors
    }
  }

  notifyProfileListeners();
}

export function saveSonicProfile(profile: TrackSonicProfile): void {
  const all = loadAllSonicProfiles();
  const prev = all[profile.trackId];
  // Never overwrite an explicit user genre assignment with automated DSP/FFT analysis
  if (prev && prev.source === 'user-override' && profile.source !== 'user-override') {
    return;
  }
  // Never overwrite a high-confidence decoded DSP fingerprint with a weaker live-fft sample
  if (
    prev &&
    prev.source === 'dsp-audio' &&
    profile.source === 'live-fft' &&
    prev.confidence >= profile.confidence
  ) {
    return;
  }
  const next: Record<string, TrackSonicProfile> = {
    ...all,
    [profile.trackId]: profile,
  };
  // Keep storage bounded to 1,200 most recent analyzed tracks (always preserving manual user overrides)
  const keys = Object.keys(next);
  if (keys.length > 1200) {
    keys
      .filter((k) => next[k].source !== 'user-override')
      .sort((a, b) => (next[a].updatedAt || 0) - (next[b].updatedAt || 0))
      .slice(0, Math.max(0, keys.length - 1200))
      .forEach((k) => delete next[k]);
  }
  cachedProfiles = next;
  try {
    window.localStorage.setItem(SONIC_PROFILES_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore quota errors
  }
  notifyProfileListeners();
}

export function loadLibraryRandomizerPrefs(): LibraryRandomizerPrefs {
  try {
    const raw = window.localStorage.getItem(RANDOMIZER_PREFS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<LibraryRandomizerPrefs>;
      const allowedTypes = Array.isArray(parsed.allowedTypes)
        ? normalizeAllowedTypes(parsed.allowedTypes)
        : normalizeAllowedTypes(parsed.allowedType);
      const allowedType: SonicTrackType =
        allowedTypes.length === 1 ? allowedTypes[0] : 'all';
      return {
        allowedType,
        allowedTypes,
        useSonicTrueType: parsed.useSonicTrueType !== false,
      };
    }
  } catch {
    // ignore
  }
  return { allowedType: 'all', allowedTypes: [], useSonicTrueType: true };
}

const randomizerPrefListeners = new Set<(prefs: LibraryRandomizerPrefs) => void>();

export function subscribeLibraryRandomizerPrefs(
  fn: (prefs: LibraryRandomizerPrefs) => void
): () => void {
  randomizerPrefListeners.add(fn);
  return () => {
    randomizerPrefListeners.delete(fn);
  };
}

export function saveLibraryRandomizerPrefs(
  prefs: Pick<LibraryRandomizerPrefs, 'useSonicTrueType'> & {
    allowedTypes?: SpecificSonicTrackType[];
    allowedType?: SonicTrackType;
  }
): LibraryRandomizerPrefs {
  const allowedTypes =
    prefs.allowedTypes !== undefined
      ? normalizeAllowedTypes(prefs.allowedTypes)
      : normalizeAllowedTypes(prefs.allowedType);
  const normalized: LibraryRandomizerPrefs = {
    allowedType: allowedTypes.length === 1 ? allowedTypes[0] : 'all',
    allowedTypes,
    useSonicTrueType: prefs.useSonicTrueType !== false,
  };
  try {
    window.localStorage.setItem(RANDOMIZER_PREFS_STORAGE_KEY, JSON.stringify(normalized));
  } catch {
    // ignore
  }
  for (const fn of randomizerPrefListeners) {
    try {
      fn(normalized);
    } catch {
      // ignore
    }
  }
  return normalized;
}

/**
 * Strictly separated acoustic artist & structural priors so true Ambient, New Age,
 * Electronica, Techno, and House are NEVER lumped together even if every file
 * in a folder carries an "Ambient" or "Electronic" ID3 tag.
 */
const KNOWN_AMBIENT_ARTISTS_RE =
  /\b(brian\s+eno|roger\s+eno|stars\s+of\s+the\s+lid|tim\s+hecker|william\s+basinski|hiroshi\s+yoshimura|steve\s+roach|biosphere|harold\s+budd|loscil|grouper|julianna\s+barwick|chihei\s+hatakeyama|hammock|eluvium|rafael\s+anton\s+irisarri|celer|christina\s+vantzou|midori\s+takada|akira\s+rabelais|lawrence\s+english|kara[\s-]?lis\s+coverdale|abul\s+mogard|kali\s+malone|sarah\s+davachi|kmru|huerco\s+s\.?|robert\s+rich|jon\s+hassell|ryuichi\s+sakamoto|nils\s+frahm|max\s+richter|olafur\s+arnalds|ólafur\s+arnalds|johann\s+johannsson|jóhann\s+jóhannsson|a\s+winged\s+victory\s+for\s+the\s+sullen|bvdub|ben\s+frost|fennesz|alva\s+noto|ryoji\s+ikeda|gas\b|wolfgang\s+voigt|vidna\s+obmana|oöphoi|alio\s+die|jeff\s+greinke|pauline\s+oliveros|eliane\s+radigue|éliane\s+radigue|maryanne\s+amacher|morton\s+feldman|arvo\s+pärt|arvo\s+part|visible\s+cloaks|inoyamaland|satoshi\s+ashikawa|takashi\s+kokubo|meitei|h\s+takahashi|yutaka\s+hirose|malibu\b|ulla\s+straus|perila|roméo\s+poirier|romeo\s+poirier|lustmord|atrium\s+carceri|cryo\s+chamber|laraaji|thom\s+brennan|mathias\s+grassow|tetsu\s+inoue|pete\s+namlook|benoit\s+pioulard|taylor\s+deupree|goldmund|marcus\s+fischer|sigur\s+rós|sigur\s+ros|jonsi\s*&\s*alex|selected\s+ambient\s+works\s*(?:vol\.?\s*)?(?:ii|2))\b/i;

const AMBIENT_STRUCTURAL_HINTS_RE =
  /\b(dark\s+ambient|drone|soundscape|disintegration\s+loops|tape\s+loops?|nocturne|reverie|stillness|drift|ethereal|atmospheric|field\s+recording|generative|music\s+for\s+airports|substrata|microsound|lowercase|minimalist|space\s+ambient|space\s+music|isolationist|deep\s+listening|sleep\s+music|deep\s+sleep)\b/i;

const KNOWN_NEW_AGE_ARTISTS_RE =
  /\b(enya|yanni|kitaro|vangelis|george\s+winston|deuter|karunesh|steven\s+halpern|suzanne\s+ciani|andreas\s+vollenweider|david\s+arkenstone|secret\s+garden|loreena\s+mckennitt|kevin\s+kern|paul\s+winter|ray\s+lynch|patrick\s+o'?hearn|michael\s+stearns|constance\s+demby|windham\s+hill|liquid\s+mind|snatam\s+kaur|deva\s+premal|anugama|gandalf|medwyn\s+goodall|aeoliah|dan\s+gibson|solitudes|tim\s+janis|david\s+lanz|jim\s+brickman|ludovico\s+einaudi|yiruma|marconi\s+union|kitarō|ernesto\s+cortazar|omar\s+akram|peter\s+kater|r\.?\s*carlos\s+nakai|deva\s+premal|manose|sacred\s+earth|parijat|llewellyn|jonn\s+serrie|merlin'?s\s+magic|paul\s+collier|michel\s+pepe|michel\s+pépé)\b/i;

const NEW_AGE_STRUCTURAL_HINTS_RE =
  /\b(new[\s-]?age|meditation|meditative|chakra|reiki|healing(?:\s+music|\s+frequency)?|spa(?:\s+music)?|yoga(?:\s+music)?|wind\s+chimes|singing\s+bowls?|tibetan\s+bowls?|crystal\s+bowls?|binaural|432\s*hz|528\s*hz|solfeggio|zen(?:\s+garden|\s+music)?|celtic\s+harp|native\s+(?:american\s+)?flute|pan\s+flute|panpipe|sound\s+bath|guided\s+relaxation|mindfulness|tai\s+chi|feng\s+shui|angelic|sacred\s+flute|ocean\s+waves|forest\s+rain|rain\s+sounds|birdsong|nature\s+sounds|ayurveda|kundalini|mantra|relaxation\s+music|wellness)\b/i;

const KNOWN_TECHNO_ARTISTS_RE =
  /\b(carl\s+cox|jeff\s+mills|richie\s+hawtin|plastikman|derrick\s+may|juan\s+atkins|kevin\s+saunderson|robert\s+hood|surgeon|regis\b|blawan|ben\s+klock|marcel\s+dettmann|charlotte\s+de\s+witte|amelie\s+lens|nina\s+kraviz|helena\s+hauff|adam\s+beyer|chris\s+liebing|luke\s+slater|dave\s+clarke|rødhåd|rodhad|dax\s+j|paula\s+temple|rebekah\b|i\s+hate\s+models|kobosil|basic\s+channel|maurizio\b|rhythm\s*&\s*sound|monolake|deepchord|echospace|rod\s+modell|stephen\s+hitchell|cv313|yagya|porter\s+ricks|pole\b|vainqueur|shed\b|modeselektor|tale\s+of\s+us|maceo\s+plex|stephan\s+bodzin|extrawelt|paul\s+kalkbrenner|boris\s+brejcha|sven\s+väth|sven\s+vath|ellen\s+allien|pan[\s-]?pot|dubfire|shifted\b|kangding\s+ray|rrose|function\b|oscar\s+mulero|laurent\s+garnier|pan\s+sonic|mika\s+vainio|vladislav\s+delay|karenn|perc\b|ansome|fjader|fjaak|spfdj|klangkuenstler|nico\s+moreno|indira\s+paganotto|999999999|reign|vitalic|gesaffelstein)\b/i;

const TECHNO_STRUCTURAL_HINTS_RE =
  /\b(techno|dub\s+techno|ambient\s+techno|minimal\s+techno|detroit\s+techno|acid\s+techno|hard\s+techno|industrial\s+techno|melodic\s+techno|berlin\s+techno|hypnotic\s+techno|deep\s+techno|raw\s+techno|tb[\s-]?303|tr[\s-]?909|303\s+acid|warehouse\s+mix|schranz|rave\s+mix)\b/i;

const KNOWN_HOUSE_ARTISTS_RE =
  /\b(frankie\s+knuckles|larry\s+heard|mr\.?\s+fingers|marshall\s+jefferson|kerri\s+chandler|moodymann|theo\s+parrish|ron\s+trent|joe\s+claussell|françois\s+k|francois\s+k|louie\s+vega|masters\s+at\s+work|armand\s+van\s+helden|todd\s+terry|marc\s+kinchen|disclosure|peggy\s+gou|fred\s+again|bicep|ross\s+from\s+friends|mall\s+grab|dj\s+seinfeld|chaos\s+in\s+the\s+cbd|folamour|purple\s+disco\s+machine|daft\s+punk|cassius|stardust|kaytranada|black\s+coffee|keinemusik|&me\b|rampa\b|adam\s+port|solomun|dixon\b|âme\b|innervisions|defected|anjunadeep|ben\s+böhmer|ben\s+bohmer|lane\s+8|rufus\s+du\s+sol|rüfüs\s+du\s+sol|zhu\b|chris\s+lake|dom\s+dolla|john\s+summit|honey\s+dijon|jamie\s+jones|hot\s+since\s+82|maya\s+jane\s+coles|dusky\b|st\s+germain|the\s+orb|luomo|motor\s+city\s+drum\s+ensemble|floating\s+points.*club|dj\s+koze|peggy\s+gou|channel\s+tres|sg\s+lewis|barry\s+can'?t\s+swim|salute\b|interplanetary\s+criminal|dennis\s+ferrer|green\s+velvet|claude\s+vonstroke|fisher\b)\b/i;

const HOUSE_STRUCTURAL_HINTS_RE =
  /\b(house\s+music|deep\s+house|tech\s+house|progressive\s+house|acid\s+house|ambient\s+house|afro\s+house|organic\s+house|melodic\s+house|chicago\s+house|french\s+house|soulful\s+house|vocal\s+house|lo[\s-]?fi\s+house|micro[\s-]?house|minimal\s+house|garage\s+house|balearic|club\s+mix|extended\s+club|12["”']?\s*(?:inch\s+)?mix|dub\s+mix|house\s+mix)\b/i;

const KNOWN_ELECTRONICA_ARTISTS_RE =
  /\b(aphex\s+twin|autechre|boards\s+of\s+canada|squarepusher|plaid\b|µ[\s-]?ziq|u[\s-]?ziq|clark\b|luke\s+vibert|four\s+tet|caribou|daphni|floating\s+points|bonobo|tycho|ulrich\s+schnauss|jon\s+hopkins|rival\s+consoles|max\s+cooper|amon\s+tobin|flying\s+lotus|orbital|underworld|chemical\s+brothers|leftfield|röyskopp|royksopp|kraftwerk|jean[\s-]?michel\s+jarre|tangerine\s+dream|klaus\s+schulze|future\s+sound\s+of\s+london|fsol|global\s+communication|higher\s+intelligence\s+agency|shpongle|ott\b|tipper\b|carbon\s+based\s+lifeforms|solar\s+fields|aes\s+dana|h\.?u\.?v\.?a\.?\s+network|emancipator|kiasmos|moderat|apparat|jamie\s+xx|flume|odesza|madeon|porter\s+robinson|com\s+truise|kavinsky|perturbator|carpenter\s+brut|oneohtrix\s+point\s+never|caterina\s+barbieri|burial|overmono|kelly\s+lee\s+owens|tourist\b|maribou\s+state|christian\s+löffler|christian\s+loffler|parra\s+for\s+cuva|susumu\s+yokota|jan\s+jelinek|mort\s+garson|kaitlyn\s+aurelia\s+smith|haruomi\s+hosono|the\s+flashbulb|venetian\s+snares|bogdan\s+raczynski|telefon\s+tel\s+aviv|lusine|kettel|secède|secede|bluetech|entheogenic|asura|cell\b|sync24|vibrasphere)\b/i;

const ELECTRONICA_STRUCTURAL_HINTS_RE =
  /\b(electronica|ambient\s+electronic|ambient\s+dub|idm|breakbeat|breaks|synthwave|retrowave|vaporwave|glitch|braindance|leftfield|psybient|psymbient|psychill|arpeggio|sequencer|modular\s+synth|berlin\s+school|kosmische|indietronica|folktronica|electro[\s-]?pop|downtempo\s+electronic|vip\s+mix|club\s+edit|remix)\b/i;

const KNOWN_CHILL_DOWNTEMPO_ARTISTS_RE =
  /\b(nujabes|j\s+dilla|khruangbin|air\b|zero\s+7|massive\s+attack|portishead|thievery\s+corporation|nightmares\s+on\s+wax|kruder\s*&\s*dorfmeister|bibio|tricky|morcheeba|rjd2|blockhead|gramatik|little\s+people|wax\s+tailor|nosaj\s+thing|teebs|shlohmo|lapalux|mount\s+kimbie|toro\s+y\s+moi|washed\s+out|neon\s+indian|chilledcow|lofi\s+girl|kupla|idealism|jhove|jinsang|eevee)\b/i;

const KNOWN_ELECTRONIC_DANCE_ARTISTS_RE =
  /\b(prodigy|deadmau5|skrillex|calvin\s+harris|tiësto|tiesto|armin\s+van\s+buuren|justice\b|eric\s+prydz|above\s*&\s*beyond|joy\s+orbison|nia\s+archives|pendulum|chase\s*&\s*status|sub\s+focus|noisia|goldie|ltj\s+bukem|calibre|photek|martin\s+garrix|avicii|marshmello|illenium|excision|rexx|subtronics|paul\s+van\s+dyk|ferry\s+corsten|infected\s+mushroom)\b/i;

export function canonicalGenreToSonicType(genre: CanonicalGenre | null): Exclude<SonicTrackType, 'all'> | null {
  if (!genre) return null;
  switch (genre) {
    case 'Ambient':
      return 'ambient';
    case 'New Age':
      return 'new-age';
    case 'Electronica':
      return 'electronica';
    case 'Techno':
      return 'techno';
    case 'House':
      return 'house';
    case 'Electronic & Dance':
      return 'electronic';
    case 'Lo-Fi & Chill':
      return 'chill';
    case 'Hip-Hop & Rap':
      return 'hiphop';
    case 'R&B & Soul':
    case 'Jazz & Blues':
    case 'Funk & Disco':
      return 'rnb-jazz';
    case 'Rock':
    case 'Alternative & Indie':
    case 'Metal':
      return 'rock-indie';
    case 'Classical':
    case 'Folk & Country':
    case 'Soundtrack & Score':
      return 'acoustic-classical';
    case 'Pop':
    case 'Reggae & Dub':
    case 'Latin & World':
    case 'Gospel & Spiritual':
      return 'pop-world';
    case 'Spoken & Podcast':
      return 'spoken';
    default:
      return null;
  }
}

export function sonicTypeToCanonicalGenre(type: Exclude<SonicTrackType, 'all'>): CanonicalGenre {
  switch (type) {
    case 'ambient':
      return 'Ambient';
    case 'new-age':
      return 'New Age';
    case 'electronica':
      return 'Electronica';
    case 'techno':
      return 'Techno';
    case 'house':
      return 'House';
    case 'electronic':
      return 'Electronic & Dance';
    case 'chill':
      return 'Lo-Fi & Chill';
    case 'hiphop':
      return 'Hip-Hop & Rap';
    case 'rnb-jazz':
      return 'R&B & Soul';
    case 'rock-indie':
      return 'Rock';
    case 'acoustic-classical':
      return 'Classical';
    case 'pop-world':
      return 'Pop';
    case 'spoken':
      return 'Spoken & Podcast';
  }
}

/**
 * Matches a spoken voice genre phrase (e.g. "ambient", "new age", "techno", "deep house",
 * "electronica", "all genres") to a SonicTrackType option.
 */
export function matchSpokenGenreToSonicType(
  rawPhrase: string
): { type: SonicTrackType; label: string } | null {
  const q = rawPhrase.trim().toLowerCase().replace(/[^a-z0-9\s&-]/g, ' ').replace(/\s+/g, ' ');
  if (!q) return null;
  if (/^(all|any|everything|all\s+music|all\s+genres?|clear|reset|none|off)$/i.test(q)) {
    return { type: 'all', label: 'All Music' };
  }
  const rules: Array<[RegExp, SpecificSonicTrackType]> = [
    [/\b(new\s*age|meditation|meditative|healing|spa|reiki|chakra|zen|wellness)\b/i, 'new-age'],
    [/\b(techno|dub\s*techno|minimal\s*techno|detroit\s*techno|acid\s*techno)\b/i, 'techno'],
    [/\b(house|deep\s*house|tech\s*house|progressive\s*house|afro\s*house|acid\s*house|balearic)\b/i, 'house'],
    [/\b(electronica|idm|synthwave|retrowave|vaporwave|breakbeat|breaks|glitch|psybient|electro)\b/i, 'electronica'],
    [/\b(ambient|ambience|drone|soundscape|dark\s*ambient|space\s*ambient|atmospheric|sleep)\b/i, 'ambient'],
    [/\b(electronic|edm|dance|trance|dubstep|drum\s*and\s*bass|dnb|jungle|club|rave)\b/i, 'electronic'],
    [/\b(lo\s*fi|lofi|chill|chillout|downtempo|trip\s*hop|lounge)\b/i, 'chill'],
    [/\b(hip\s*hop|rap|trap|boom\s*bap|beats)\b/i, 'hiphop'],
    [/\b(r\s*&?\s*b|rnb|soul|jazz|blues|funk|disco)\b/i, 'rnb-jazz'],
    [/\b(rock|indie|alternative|metal|punk|shoegaze|grunge)\b/i, 'rock-indie'],
    [/\b(classical|acoustic|folk|country|piano|orchestra|soundtrack|score)\b/i, 'acoustic-classical'],
    [/\b(pop|reggae|dub|latin|world|afrobeats|gospel|spiritual)\b/i, 'pop-world'],
    [/\b(spoken|podcast|podcasts|audiobook|talk|comedy|lecture)\b/i, 'spoken'],
  ];
  for (const [re, type] of rules) {
    if (re.test(q)) {
      const opt = SONIC_TYPE_OPTIONS.find((o) => o.id === type);
      return { type, label: opt?.shortLabel ?? type };
    }
  }
  return null;
}

function isPodcastLike(track: Track): boolean {
  const src = String(track.sourceId || '').toLowerCase();
  if (src.includes('podcast') || src.includes('rss')) return true;
  const hay = `${track.genre || ''} ${track.album || ''} ${track.sourceName || ''} ${track.title || ''}`.toLowerCase();
  return /\b(podcast|podcasts|episode|ep\.?\s*\d+|talk\s*radio|interview|audiobook|spoken\s*word|lecture|broadcast|rss)\b/i.test(
    hay
  );
}

/**
 * Inspects non-genre cues (artist, album, title, folder path, raw genre sub-terms)
 * to discern Techno vs House vs Electronica vs New Age vs pure Ambient even when
 * the ID3 genre tag lazily says "Ambient" or "Electronic".
 */
function inferElectronicAmbientPrior(
  track: Track
): { type: SpecificSonicTrackType; confidence: number } | null {
  const rawGenre = (track.genre || '').trim();
  const folderHint = (track.sourceOrigin || track.localRelativePath || '').replace(/[\\/._-]+/g, ' ');
  const artistAlbum = `${track.artist || ''} ${track.album || ''}`.trim();
  const fullContext = `${track.artist || ''} ${track.album || ''} ${track.title || ''} ${rawGenre} ${folderHint}`.trim();

  // Check specific rhythmic/electronic & New Age signals BEFORE accepting a broad "Ambient" tag!
  if (KNOWN_TECHNO_ARTISTS_RE.test(artistAlbum) || TECHNO_STRUCTURAL_HINTS_RE.test(fullContext)) {
    return { type: 'techno', confidence: 0.9 };
  }

  if (KNOWN_HOUSE_ARTISTS_RE.test(artistAlbum) || HOUSE_STRUCTURAL_HINTS_RE.test(fullContext)) {
    return { type: 'house', confidence: 0.9 };
  }

  if (KNOWN_NEW_AGE_ARTISTS_RE.test(artistAlbum) || NEW_AGE_STRUCTURAL_HINTS_RE.test(fullContext)) {
    return { type: 'new-age', confidence: 0.9 };
  }

  // Pure beatless Ambient artists (checked before generic Electronica so e.g. Selected Ambient Works Vol II stays Ambient)
  if (KNOWN_AMBIENT_ARTISTS_RE.test(artistAlbum) || KNOWN_AMBIENT_ARTISTS_RE.test(fullContext)) {
    // Unless the specific track title explicitly marks a club/techno/house remix!
    if (TECHNO_STRUCTURAL_HINTS_RE.test(track.title || '')) {
      return { type: 'techno', confidence: 0.85 };
    }
    if (HOUSE_STRUCTURAL_HINTS_RE.test(track.title || '')) {
      return { type: 'house', confidence: 0.85 };
    }
    return { type: 'ambient', confidence: 0.92 };
  }

  if (KNOWN_ELECTRONICA_ARTISTS_RE.test(artistAlbum) || ELECTRONICA_STRUCTURAL_HINTS_RE.test(fullContext)) {
    return { type: 'electronica', confidence: 0.88 };
  }

  if (KNOWN_CHILL_DOWNTEMPO_ARTISTS_RE.test(artistAlbum)) {
    return { type: 'chill', confidence: 0.88 };
  }

  if (KNOWN_ELECTRONIC_DANCE_ARTISTS_RE.test(artistAlbum)) {
    return { type: 'electronic', confidence: 0.88 };
  }

  // Pure Ambient structural cues (beatless/drone/soundscape/sleep)
  if (AMBIENT_STRUCTURAL_HINTS_RE.test(artistAlbum) || AMBIENT_STRUCTURAL_HINTS_RE.test(folderHint)) {
    return { type: 'ambient', confidence: 0.84 };
  }

  return null;
}

/**
 * Classifies a track's true Sonic Type WITHOUT blindly trusting flawed category tags.
 * Priority:
 *  1. Verified Web Audio DSP / Live FFT acoustic fingerprint (100% label-free!)
 *  2. Spoken / podcast guard
 *  3. Separated Techno / House / New Age / Electronica / Ambient priors (overrides mislabeled "Ambient" tags!)
 *  4. Tempo (BPM) override when a track is generically tagged "Ambient" but carries a club BPM
 *  5. Clean canonical genre fallback
 */
export function resolveTrackSonicClassification(
  track: Track,
  useSonicTrueType = true
): {
  type: Exclude<SonicTrackType, 'all'>;
  canonicalGenre: CanonicalGenre | null;
  source: SonicProfileSource;
  confidence: number;
  profile?: TrackSonicProfile;
} {
  // 0. Explicit user-assigned genre (album or track) ALWAYS wins over tags, priors, and DSP
  const manualGenre = getTrackManualGenreOverride(track);
  if (manualGenre) {
    return {
      type: canonicalGenreToSonicType(manualGenre) ?? 'pop-world',
      canonicalGenre: manualGenre,
      source: 'user-override',
      confidence: 1,
    };
  }

  const tagGenre = getTrackCleanGenre(track);
  const tagType = canonicalGenreToSonicType(tagGenre);

  if (!useSonicTrueType) {
    const resolvedType = tagType ?? (isPodcastLike(track) ? 'spoken' : 'pop-world');
    return {
      type: resolvedType,
      canonicalGenre: tagGenre,
      source: 'tag',
      confidence: tagGenre ? 0.65 : 0.25,
    };
  }

  // 1. Check persisted real acoustic DSP / Live FFT audio fingerprint first!
  const profiles = loadAllSonicProfiles();
  const saved = profiles[track.id];
  if (saved && saved.confidence >= 0.48) {
    return {
      type: saved.trueType,
      canonicalGenre: saved.canonicalGenre,
      source: saved.source,
      confidence: saved.confidence,
      profile: saved,
    };
  }

  // 2. Spoken / podcast guard
  if (isPodcastLike(track)) {
    return {
      type: 'spoken',
      canonicalGenre: 'Spoken & Podcast',
      source: 'sonic-prior',
      confidence: 0.9,
    };
  }

  // 3. Acoustic artist & structural priors — rescues Techno, House, New Age, Electronica, and true Ambient
  //    even when every file in the user's folder is tagged "Ambient" or "Electronic"!
  const prior = inferElectronicAmbientPrior(track);
  if (prior) {
    return {
      type: prior.type,
      canonicalGenre: sonicTypeToCanonicalGenre(prior.type),
      source: 'sonic-prior',
      confidence: prior.confidence,
    };
  }

  // 4. Long, beatless-titled or atmospheric tracks tagged loosely as Electronic/Other -> Ambient
  const artistAlbumTitle = `${track.artist || ''} ${track.album || ''} ${track.title || ''}`.trim();
  if (
    typeof track.durationSec === 'number' &&
    track.durationSec >= 380 &&
    (tagGenre === 'Electronic & Dance' || tagGenre === 'Electronica' || tagGenre === null) &&
    AMBIENT_STRUCTURAL_HINTS_RE.test(artistAlbumTitle)
  ) {
    return {
      type: 'ambient',
      canonicalGenre: 'Ambient',
      source: 'sonic-prior',
      confidence: 0.84,
    };
  }

  // 5. BPM metadata rescue: if a track is tagged "Ambient" or "Electronic" with explicit club BPM
  const rawTrackBpm = (track as Track & { bpm?: number }).bpm;
  const titleBpmMatch = `${track.title || ''} ${track.genre || ''}`.match(/\b(8\d|9\d|1\d\d|200)\s*bpm\b/i);
  const bpm =
    typeof rawTrackBpm === 'number' && Number.isFinite(rawTrackBpm)
      ? rawTrackBpm
      : titleBpmMatch
        ? Number(titleBpmMatch[1])
        : 0;
  if (bpm >= 85 && (tagType === 'ambient' || tagType === 'electronic' || tagType === null)) {
    if (bpm >= 127 && bpm <= 155) {
      return {
        type: 'techno',
        canonicalGenre: 'Techno',
        source: 'sonic-prior',
        confidence: 0.78,
      };
    }
    if (bpm >= 114 && bpm < 127) {
      return {
        type: 'house',
        canonicalGenre: 'House',
        source: 'sonic-prior',
        confidence: 0.78,
      };
    }
    if (bpm >= 88 && bpm < 114 && tagType === 'ambient') {
      return {
        type: 'electronica',
        canonicalGenre: 'Electronica',
        source: 'sonic-prior',
        confidence: 0.72,
      };
    }
  }

  // 6. Clean canonical genre tag fallback
  if (tagType && tagGenre) {
    return {
      type: tagType,
      canonicalGenre: tagGenre,
      source: 'tag',
      confidence: 0.65,
    };
  }

  // Default gentle music bucket for untagged audio
  return {
    type: 'chill',
    canonicalGenre: tagGenre,
    source: 'tag',
    confidence: 0.3,
  };
}

/**
 * Returns the resolved CanonicalGenre respecting acoustic DSP fingerprints and
 * Ambient/New Age/Electronica/Techno/House separation priors.
 */
export function getTrackEffectiveGenre(track: Track, useSonicTrueType = true): CanonicalGenre | null {
  if (isTrackImage(track) || isTrackVideo(track)) return null;
  const manualGenre = getTrackManualGenreOverride(track);
  if (manualGenre) return manualGenre;
  if (!useSonicTrueType) return getTrackCleanGenre(track);
  const res = resolveTrackSonicClassification(track, true);
  if (
    res.source === 'user-override' ||
    res.source === 'dsp-audio' ||
    res.source === 'live-fft' ||
    res.source === 'sonic-prior'
  ) {
    return res.canonicalGenre;
  }
  return getTrackCleanGenre(track);
}

/**
 * Checks whether a track matches the currently selected Allowed Track Types (single or multi-select).
 * Passing `'all'` or an empty array `[]` allows all non-spoken music (or spoken too when allowSpokenInAll is true).
 */
export function trackMatchesAllowedType(
  track: Track,
  allowedTypeOrTypes: SonicTrackType | readonly SpecificSonicTrackType[],
  useSonicTrueType = true,
  options?: { allowSpokenInAll?: boolean }
): boolean {
  if (isTrackImage(track)) return false;
  const activeTypes = Array.isArray(allowedTypeOrTypes)
    ? normalizeAllowedTypes(allowedTypeOrTypes)
    : allowedTypeOrTypes === 'all'
      ? []
      : normalizeAllowedTypes(allowedTypeOrTypes);

  if (activeTypes.length === 0) {
    if (options?.allowSpokenInAll) return true;
    const cls = resolveTrackSonicClassification(track, useSonicTrueType);
    return cls.type !== 'spoken';
  }
  const cls = resolveTrackSonicClassification(track, useSonicTrueType);
  return activeTypes.includes(cls.type);
}

/**
 * Maps real acoustic DSP features (onset flux density, rhythmic beat regularity,
 * estimated BPM, 40–140Hz kick modulation depth, harmonic purity, spectral centroid,
 * spectral flatness, and sub-bass/mid/treble balance) to a label-free Sonic Track Type.
 *
 * Explicitly separates:
 *  - True Ambient / Drone (beatless, low kick modulation, sustained warm/dark pads)
 *  - New Age (beatless/gentle, high harmonic purity, mid-bright melodic piano/flute/chimes, low sub-bass)
 *  - Techno (steady 4-on-the-floor kick pulse, driving 126–155 BPM or crisp mechanical transients)
 *  - House (steady 4-on-the-floor groovy kick pulse, 114–127 BPM, warm low-mid groove)
 *  - Electronica (sequenced/arpeggiated/breakbeat/IDM electronic rhythm & synth transients)
 */
export function classifyFromAcousticFeatures(features: {
  onsetDensity: number;
  beatRegularity: number;
  estimatedBpm?: number;
  kickModulation?: number;
  harmonicPurity?: number;
  spectralCentroidHz: number;
  spectralFlatness: number;
  bassRatio: number;
  midRatio: number;
  trebleRatio: number;
  crestFactor: number;
  silenceRatio: number;
  track?: Track;
}): {
  trueType: Exclude<SonicTrackType, 'all'>;
  canonicalGenre: CanonicalGenre;
  confidence: number;
} {
  const {
    onsetDensity,
    beatRegularity,
    estimatedBpm = 0,
    kickModulation = 0,
    spectralCentroidHz,
    spectralFlatness,
    bassRatio,
    midRatio,
    trebleRatio,
    crestFactor,
    silenceRatio,
    track,
  } = features;

  const harmonicPurity =
    typeof features.harmonicPurity === 'number'
      ? features.harmonicPurity
      : Math.max(0, Math.min(1, (1 - spectralFlatness) * (0.55 + midRatio * 0.45)));

  const prior = track ? inferElectronicAmbientPrior(track) : null;

  // 1. Spoken Word / Podcast: narrow vocal mid-band dominance, speech pauses, very low sub-bass & highs
  if (
    midRatio > 0.64 &&
    bassRatio < 0.17 &&
    trebleRatio < 0.16 &&
    silenceRatio > 0.14 &&
    beatRegularity < 0.34 &&
    kickModulation < 0.2
  ) {
    return { trueType: 'spoken', canonicalGenre: 'Spoken & Podcast', confidence: 0.82 };
  }

  // 2. Beatless / Non-Percussive Territory: True Ambient vs New Age vs Acoustic/Classical
  const beatlessScore =
    (onsetDensity < 0.58 ? 0.38 : onsetDensity < 0.92 ? 0.16 : 0) +
    (beatRegularity < 0.3 ? 0.32 : beatRegularity < 0.4 ? 0.12 : 0) +
    (kickModulation < 0.24 ? 0.24 : kickModulation < 0.34 ? 0.1 : 0) +
    (crestFactor < 3.8 ? 0.08 : 0);

  if (beatlessScore >= 0.7) {
    // If artist/title strongly signals New Age AND audio is genuinely beatless -> New Age
    if (prior?.type === 'new-age') {
      return {
        trueType: 'new-age',
        canonicalGenre: 'New Age',
        confidence: Math.min(0.94, 0.62 + beatlessScore * 0.3),
      };
    }

    // Pure Acoustic / Classical: very clean harmonicity, crisp dynamic peaks (high crest), very low sub-bass
    if (
      bassRatio < 0.19 &&
      spectralFlatness < 0.17 &&
      spectralCentroidHz > 750 &&
      spectralCentroidHz < 2400 &&
      crestFactor > 3.9
    ) {
      return {
        trueType: 'acoustic-classical',
        canonicalGenre: 'Classical',
        confidence: Math.min(0.88, 0.56 + beatlessScore * 0.3),
      };
    }

    // New Age vs True Ambient acoustic split:
    // New Age has brighter melodic mid/upper-mid harmonic purity (piano, harp, flute, chimes, airy pads)
    // with low sub-bass rumble (< 0.24) and gentle tonal clarity (harmonicPurity >= 0.56).
    // True Ambient has deeper low-end/drone bloom OR darker/smoother sustained pad texture.
    const looksNewAge =
      prior?.type !== 'ambient' &&
      bassRatio < 0.24 &&
      harmonicPurity >= 0.58 &&
      spectralCentroidHz >= 820 &&
      spectralCentroidHz <= 2850 &&
      spectralFlatness < 0.24 &&
      crestFactor >= 2.35;

    if (looksNewAge) {
      return {
        trueType: 'new-age',
        canonicalGenre: 'New Age',
        confidence: Math.min(0.88, 0.56 + beatlessScore * 0.28),
      };
    }

    return {
      trueType: 'ambient',
      canonicalGenre: 'Ambient',
      confidence: Math.min(0.95, 0.58 + beatlessScore * 0.36),
    };
  }

  // 3. Steady 4-on-the-Floor Club / Driving Kick Territory: Techno vs House vs Hip-Hop vs Electronic & Dance
  const strongFourOnFloor =
    beatRegularity >= 0.42 &&
    (kickModulation >= 0.3 || (onsetDensity >= 1.35 && bassRatio >= 0.26));

  if (strongFourOnFloor) {
    // Hip-Hop guard: heavier sub-bass, slower tempo (< 108 BPM), darker highs
    if (
      bassRatio >= 0.42 &&
      trebleRatio < 0.22 &&
      ((estimatedBpm > 0 && estimatedBpm < 108) || onsetDensity < 1.9)
    ) {
      return { trueType: 'hiphop', canonicalGenre: 'Hip-Hop & Rap', confidence: 0.78 };
    }

    // Explicit House vs Techno tie-break from tempo, brightness, and kick tightness
    const isTechnoTempo = estimatedBpm >= 128 && estimatedBpm <= 160;
    const isHouseTempo = estimatedBpm >= 112 && estimatedBpm <= 127;

    if (prior?.type === 'techno' || (isTechnoTempo && prior?.type !== 'house')) {
      return {
        trueType: 'techno',
        canonicalGenre: 'Techno',
        confidence: Math.min(0.93, 0.64 + beatRegularity * 0.26),
      };
    }

    if (prior?.type === 'house' || isHouseTempo) {
      return {
        trueType: 'house',
        canonicalGenre: 'House',
        confidence: Math.min(0.93, 0.64 + beatRegularity * 0.26),
      };
    }

    // When BPM wasn't cleanly resolved (e.g., short live FFT), separate Techno (sharper highs / higher flatness / faster onsets)
    // vs House (warmer mid-bass groove, cleaner chord harmonics)
    if (onsetDensity >= 2.05 || (trebleRatio >= 0.27 && spectralFlatness >= 0.26)) {
      return {
        trueType: 'techno',
        canonicalGenre: 'Techno',
        confidence: Math.min(0.88, 0.6 + beatRegularity * 0.24),
      };
    }

    if (bassRatio >= 0.28 && midRatio >= 0.3 && spectralCentroidHz < 2250) {
      return {
        trueType: 'house',
        canonicalGenre: 'House',
        confidence: Math.min(0.88, 0.6 + beatRegularity * 0.24),
      };
    }

    return {
      trueType: 'electronic',
      canonicalGenre: 'Electronic & Dance',
      confidence: Math.min(0.9, 0.6 + beatRegularity * 0.25),
    };
  }

  // 4. Rhythmic / Sequenced Electronica (breaks, IDM, synthwave, arpeggiated electronic — NOT beatless Ambient!)
  if (
    (onsetDensity >= 0.85 || beatRegularity >= 0.34 || kickModulation >= 0.26) &&
    (prior?.type === 'electronica' ||
      prior?.type === 'techno' ||
      prior?.type === 'house' ||
      (spectralFlatness < 0.36 && (trebleRatio >= 0.2 || bassRatio >= 0.26)))
  ) {
    if (prior?.type === 'techno' && beatRegularity >= 0.35) {
      return { trueType: 'techno', canonicalGenre: 'Techno', confidence: 0.8 };
    }
    if (prior?.type === 'house' && beatRegularity >= 0.35) {
      return { trueType: 'house', canonicalGenre: 'House', confidence: 0.8 };
    }
    // Check if it's actually Rock/Metal before claiming Electronica
    if (!(spectralFlatness >= 0.38 && midRatio >= 0.38 && onsetDensity >= 1.2)) {
      return {
        trueType: 'electronica',
        canonicalGenre: 'Electronica',
        confidence: Math.min(0.86, 0.58 + Math.max(beatRegularity, kickModulation) * 0.26),
      };
    }
  }

  // 5. Rock / Indie / Metal: dense mid-high energy + higher spectral flatness (guitars/cymbals)
  if (spectralFlatness >= 0.36 && midRatio >= 0.36 && onsetDensity >= 1.1) {
    return { trueType: 'rock-indie', canonicalGenre: 'Rock', confidence: 0.74 };
  }

  // 6. Hip-Hop & Beats: prominent low-end thump + moderate-strong pulse
  if (bassRatio >= 0.4 && beatRegularity >= 0.36) {
    return { trueType: 'hiphop', canonicalGenre: 'Hip-Hop & Rap', confidence: 0.72 };
  }

  // 7. Lo-Fi, Chill & Downtempo: gentle beat pulse, warm rolled-off treble, moderate onset density
  if (onsetDensity >= 0.5 && onsetDensity <= 1.55 && trebleRatio < 0.24) {
    return { trueType: 'chill', canonicalGenre: 'Lo-Fi & Chill', confidence: 0.72 };
  }

  // 8. Acoustic / Folk / Classical vs New Age: clean tonal harmonicity, lower sub-bass
  if (bassRatio < 0.24 && spectralFlatness < 0.26) {
    if (prior?.type === 'new-age' || (crestFactor < 3.4 && harmonicPurity >= 0.6)) {
      return { trueType: 'new-age', canonicalGenre: 'New Age', confidence: 0.7 };
    }
    return { trueType: 'acoustic-classical', canonicalGenre: 'Classical', confidence: 0.68 };
  }

  // 9. Prior / Tag fallback (never blindly revert rhythmic audio back to Ambient!)
  if (prior && (prior.type !== 'ambient' || onsetDensity < 0.9)) {
    return {
      trueType: prior.type,
      canonicalGenre: sonicTypeToCanonicalGenre(prior.type),
      confidence: 0.66,
    };
  }

  if (track) {
    const cleanTag = getTrackCleanGenre(track);
    const tagType = canonicalGenreToSonicType(cleanTag);
    if (tagType && tagType !== 'electronic' && !(tagType === 'ambient' && onsetDensity >= 0.95)) {
      return {
        trueType: tagType,
        canonicalGenre: cleanTag ?? sonicTypeToCanonicalGenre(tagType),
        confidence: 0.6,
      };
    }
  }

  if (midRatio >= 0.44) {
    return { trueType: 'rnb-jazz', canonicalGenre: 'R&B & Soul', confidence: 0.62 };
  }
  return { trueType: 'pop-world', canonicalGenre: 'Pop', confidence: 0.58 };
}

/**
 * Computes acoustic features directly from a decoded Web Audio `AudioBuffer`
 * (analyzes a representative 12-second slice from the track's middle section
 * using windowed time-frequency energy envelopes, onset flux, and beat autocorrelation).
 */
export function analyzeAudioBufferSonicProfile(
  track: Track,
  buffer: AudioBuffer
): TrackSonicProfile {
  const sr = buffer.sampleRate || 44100;
  const ch0 = buffer.getChannelData(0);
  const ch1 = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : null;
  const totalSamples = ch0.length;

  // Analyze up to 12 seconds starting ~25% into the track (skips silent intros)
  const sliceDurationSec = Math.min(12, buffer.duration * 0.7);
  const sliceLen = Math.min(totalSamples, Math.max(sr * 2, Math.floor(sliceDurationSec * sr)));
  const startSample =
    totalSamples > sliceLen * 1.5 ? Math.floor((totalSamples - sliceLen) * 0.3) : 0;

  const hopSize = 1024;
  const frameSize = 1024;
  const numFrames = Math.max(8, Math.floor((sliceLen - frameSize) / hopSize));

  const frameEnergies = new Float32Array(numFrames);
  const frameKick = new Float32Array(numFrames);
  const frameBass = new Float32Array(numFrames);
  const frameMid = new Float32Array(numFrames);
  const frameTreble = new Float32Array(numFrames);
  const frameZcr = new Float32Array(numFrames);

  let peakAbs = 0;
  let sumSqTotal = 0;
  let silentFrames = 0;

  // 1-pole crossover filters: Kick (<135Hz), Bass (<220Hz), Mid (220Hz-2.5kHz), Treble (>2.5kHz)
  const dt = 1 / sr;
  const rcKick = 1 / (2 * Math.PI * 135);
  const alphaKick = dt / (rcKick + dt);
  const rcLow = 1 / (2 * Math.PI * 220);
  const alphaLow = dt / (rcLow + dt);
  const rcMid = 1 / (2 * Math.PI * 2500);
  const alphaMid = dt / (rcMid + dt);

  let lpKick = 0;
  let lpLow = 0;
  let lpMid = 0;

  for (let f = 0; f < numFrames; f++) {
    const base = startSample + f * hopSize;
    let eSum = 0;
    let kSum = 0;
    let bSum = 0;
    let mSum = 0;
    let tSum = 0;
    let zc = 0;
    let prev = 0;

    for (let i = 0; i < frameSize; i++) {
      const idx = base + i;
      const sample = ch1 ? (ch0[idx] + ch1[idx]) * 0.5 : ch0[idx];
      const absS = Math.abs(sample);
      if (absS > peakAbs) peakAbs = absS;
      eSum += sample * sample;

      lpKick += alphaKick * (sample - lpKick);
      lpLow += alphaLow * (sample - lpLow);
      lpMid += alphaMid * (sample - lpMid);
      const low = lpLow;
      const mid = lpMid - lpLow;
      const high = sample - lpMid;

      kSum += lpKick * lpKick;
      bSum += low * low;
      mSum += mid * mid;
      tSum += high * high;

      if (i > 0 && ((sample >= 0 && prev < 0) || (sample < 0 && prev >= 0))) {
        zc++;
      }
      prev = sample;
    }

    const rms = Math.sqrt(eSum / frameSize);
    frameEnergies[f] = rms;
    frameKick[f] = Math.sqrt(kSum / frameSize);
    frameBass[f] = Math.sqrt(bSum / frameSize);
    frameMid[f] = Math.sqrt(mSum / frameSize);
    frameTreble[f] = Math.sqrt(tSum / frameSize);
    frameZcr[f] = zc / frameSize;
    sumSqTotal += eSum;
    if (rms < 0.012) silentFrames++;
  }

  const globalRms = Math.sqrt(sumSqTotal / Math.max(1, numFrames * frameSize)) || 0.001;
  const crestFactor = Math.min(12, peakAbs / globalRms);
  const silenceRatio = silentFrames / numFrames;

  // Spectral band energy ratios
  let sumK = 0;
  let sumB = 0;
  let sumM = 0;
  let sumT = 0;
  let sumZcr = 0;
  for (let f = 0; f < numFrames; f++) {
    sumK += frameKick[f];
    sumB += frameBass[f];
    sumM += frameMid[f];
    sumT += frameTreble[f];
    sumZcr += frameZcr[f];
  }
  const bandTotal = sumB + sumM + sumT || 1;
  const bassRatio = sumB / bandTotal;
  const midRatio = sumM / bandTotal;
  const trebleRatio = sumT / bandTotal;
  const avgZcr = sumZcr / numFrames;
  const spectralCentroidHz = Math.round(avgZcr * (sr * 0.5));
  const spectralFlatness = Math.min(1, avgZcr * 2.8);
  const harmonicPurity = Math.max(0, Math.min(1, (1 - spectralFlatness) * (0.55 + midRatio * 0.45)));

  // Kick-band (40–135Hz) transient pulse modulation depth (distinguishes 4-on-the-floor kick from smooth sub drones)
  const meanKick = sumK / numFrames;
  let kickDeltaSum = 0;
  for (let f = 1; f < numFrames; f++) {
    const dk = frameKick[f] - frameKick[f - 1];
    if (dk > 0) kickDeltaSum += dk;
  }
  const kickModulation =
    meanKick > 0.004
      ? Math.max(0, Math.min(1, (kickDeltaSum / Math.max(1, numFrames - 1)) / (meanKick * 0.52)))
      : 0;

  // Positive onset flux envelope (measures sharp transient hits like kick/snare/hi-hat)
  const flux = new Float32Array(numFrames);
  let fluxSum = 0;
  for (let f = 1; f < numFrames; f++) {
    const diff =
      Math.max(0, frameEnergies[f] - frameEnergies[f - 1]) +
      Math.max(0, frameKick[f] - frameKick[f - 1]) * 1.5;
    flux[f] = diff;
    fluxSum += diff;
  }
  const meanFlux = fluxSum / Math.max(1, numFrames - 1);
  let fluxVar = 0;
  for (let f = 1; f < numFrames; f++) {
    const d = flux[f] - meanFlux;
    fluxVar += d * d;
  }
  const fluxStd = Math.sqrt(fluxVar / Math.max(1, numFrames - 1));
  const onsetThreshold = meanFlux + fluxStd * 1.35 + globalRms * 0.14;

  let onsetCount = 0;
  let lastOnsetFrame = -10;
  const minGapFrames = Math.max(2, Math.round((0.14 * sr) / hopSize));
  for (let f = 1; f < numFrames - 1; f++) {
    if (
      flux[f] > onsetThreshold &&
      flux[f] >= flux[f - 1] &&
      flux[f] >= flux[f + 1] &&
      f - lastOnsetFrame >= minGapFrames
    ) {
      onsetCount++;
      lastOnsetFrame = f;
    }
  }
  const analyzedSec = (numFrames * hopSize) / sr;
  const onsetDensity = onsetCount / Math.max(1, analyzedSec);

  // Beat regularity & estimated BPM via normalized autocorrelation of onset flux over 65–165 BPM lags
  const fps = sr / hopSize;
  const minLag = Math.max(2, Math.floor((60 / 165) * fps));
  const maxLag = Math.min(Math.floor(numFrames / 2), Math.ceil((60 / 65) * fps));
  let zeroLagEnergy = 0;
  for (let f = 0; f < numFrames; f++) {
    const v = flux[f] - meanFlux;
    zeroLagEnergy += v * v;
  }
  let bestCorr = 0;
  let bestLag = 0;
  if (zeroLagEnergy > 1e-8) {
    for (let lag = minLag; lag <= maxLag; lag++) {
      let corr = 0;
      for (let f = 0; f < numFrames - lag; f++) {
        corr += (flux[f] - meanFlux) * (flux[f + lag] - meanFlux);
      }
      const norm = corr / zeroLagEnergy;
      if (norm > bestCorr) {
        bestCorr = norm;
        bestLag = lag;
      }
    }
  }
  const beatRegularity = Math.max(0, Math.min(1, bestCorr));
  let estimatedBpm = bestLag > 0 && beatRegularity >= 0.3 ? Math.round((60 * fps) / bestLag) : 0;
  // Normalize half-time detections on strong kick-driven tracks into danceable 100–155 BPM range
  if (estimatedBpm > 0 && estimatedBpm < 82 && kickModulation >= 0.34) {
    estimatedBpm *= 2;
  }

  const classified = classifyFromAcousticFeatures({
    onsetDensity,
    beatRegularity,
    estimatedBpm,
    kickModulation,
    harmonicPurity,
    spectralCentroidHz,
    spectralFlatness,
    bassRatio,
    midRatio,
    trebleRatio,
    crestFactor,
    silenceRatio,
    track,
  });

  return {
    trackId: track.id,
    trueType: classified.trueType,
    canonicalGenre: classified.canonicalGenre,
    confidence: classified.confidence,
    source: 'dsp-audio',
    onsetDensity: Number(onsetDensity.toFixed(2)),
    beatRegularity: Number(beatRegularity.toFixed(2)),
    estimatedBpm,
    kickModulation: Number(kickModulation.toFixed(2)),
    harmonicPurity: Number(harmonicPurity.toFixed(2)),
    spectralCentroidHz,
    spectralFlatness: Number(spectralFlatness.toFixed(2)),
    bassRatio: Number(bassRatio.toFixed(2)),
    midRatio: Number(midRatio.toFixed(2)),
    trebleRatio: Number(trebleRatio.toFixed(2)),
    updatedAt: Date.now(),
  };
}

/**
 * Decodes an audio File or URL into a Web Audio AudioBuffer and computes its true
 * acoustic Sonic Profile (safe timeout, cleans up AudioContext).
 */
export async function scanTrackAudioUrlSonicProfile(
  track: Track,
  audioUrl: string
): Promise<TrackSonicProfile | null> {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 9000);
  try {
    const res = await fetch(audioUrl, { signal: controller.signal });
    if (!res.ok) return null;
    const arrayBuf = await res.arrayBuffer();
    if (!arrayBuf || arrayBuf.byteLength < 2048) return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    try {
      const decoded = await ctx.decodeAudioData(arrayBuf.slice(0));
      const profile = analyzeAudioBufferSonicProfile(track, decoded);
      saveSonicProfile(profile);
      return profile;
    } finally {
      void ctx.close().catch(() => {});
    }
  } catch {
    return null;
  } finally {
    window.clearTimeout(timeoutId);
  }
}

/**
 * Lightweight live-playback FFT accumulator: passively learns the true sonic type
 * of whichever track is currently playing using the existing AnalyserNode (zero extra
 * network requests or file decodes needed).
 */
export class LiveSonicSampler {
  private trackId: string | null = null;
  private frames: Array<{
    kick: number;
    bass: number;
    mid: number;
    treble: number;
    flux: number;
    centroidHz: number;
    flatness: number;
    rms: number;
  }> = [];
  private prevBins: Float32Array | null = null;
  private finalizedForTrack = false;

  reset(trackId: string | null): void {
    this.trackId = trackId;
    this.frames = [];
    this.prevBins = null;
    this.finalizedForTrack = false;
  }

  sample(
    track: Track,
    freq: Uint8Array,
    wave: Uint8Array,
    sampleRate = 44100
  ): TrackSonicProfile | null {
    if (this.trackId !== track.id) {
      this.reset(track.id);
    }
    if (this.finalizedForTrack) return null;

    const bins = freq.length;
    if (bins < 32) return null;

    // RMS from time-domain wave
    let sq = 0;
    for (let i = 0; i < wave.length; i++) {
      const v = (wave[i] - 128) / 128;
      sq += v * v;
    }
    const rms = Math.sqrt(sq / wave.length);
    if (rms < 0.015) return null; // ignore silence / intro

    const nyquist = sampleRate / 2;
    const hzPerBin = nyquist / bins;
    const kickEnd = Math.min(bins - 1, Math.max(1, Math.round(140 / hzPerBin)));
    const bassEnd = Math.min(bins - 1, Math.max(2, Math.round(220 / hzPerBin)));
    const midEnd = Math.min(bins - 1, Math.max(bassEnd + 2, Math.round(2500 / hzPerBin)));

    let kSum = 0;
    let bSum = 0;
    let mSum = 0;
    let tSum = 0;
    let weightedHz = 0;
    let magSum = 0;
    let logMagSum = 0;
    let flux = 0;

    if (!this.prevBins || this.prevBins.length !== bins) {
      this.prevBins = new Float32Array(bins);
    }

    for (let i = 1; i < bins; i++) {
      const m = freq[i] / 255;
      magSum += m;
      logMagSum += Math.log(m + 1e-4);
      weightedHz += m * i * hzPerBin;
      if (i <= kickEnd) kSum += m;
      if (i <= bassEnd) bSum += m;
      else if (i <= midEnd) mSum += m;
      else tSum += m;
      const diff = m - this.prevBins[i];
      if (diff > 0) flux += diff;
      this.prevBins[i] = m;
    }

    const totalBands = bSum + mSum + tSum || 1;
    const geomMean = Math.exp(logMagSum / (bins - 1));
    const arithMean = magSum / (bins - 1) || 1e-4;
    const flatness = Math.min(1, geomMean / arithMean);
    const centroidHz = magSum > 0.01 ? weightedHz / magSum : 1000;

    this.frames.push({
      kick: kSum / Math.max(1, kickEnd),
      bass: bSum / totalBands,
      mid: mSum / totalBands,
      treble: tSum / totalBands,
      flux: flux / bins,
      centroidHz,
      flatness,
      rms,
    });

    // After ~60 samples (~7.2 seconds at 120ms cadence), classify & persist!
    if (this.frames.length < 60) return null;
    this.finalizedForTrack = true;

    const n = this.frames.length;
    let kickAvg = 0;
    let kickDeltaSum = 0;
    let bassAvg = 0;
    let midAvg = 0;
    let trebleAvg = 0;
    let centroidAvg = 0;
    let flatnessAvg = 0;
    let fluxAvg = 0;
    let rmsMax = 0;
    let rmsAvg = 0;

    for (let i = 0; i < n; i++) {
      const fr = this.frames[i];
      kickAvg += fr.kick;
      if (i > 0) {
        const dk = fr.kick - this.frames[i - 1].kick;
        if (dk > 0) kickDeltaSum += dk;
      }
      bassAvg += fr.bass;
      midAvg += fr.mid;
      trebleAvg += fr.treble;
      centroidAvg += fr.centroidHz;
      flatnessAvg += fr.flatness;
      fluxAvg += fr.flux;
      rmsAvg += fr.rms;
      if (fr.rms > rmsMax) rmsMax = fr.rms;
    }
    kickAvg /= n;
    bassAvg /= n;
    midAvg /= n;
    trebleAvg /= n;
    centroidAvg /= n;
    flatnessAvg /= n;
    fluxAvg /= n;
    rmsAvg /= n;

    const kickModulation =
      kickAvg > 0.02
        ? Math.max(0, Math.min(1, (kickDeltaSum / Math.max(1, n - 1)) / (kickAvg * 0.45)))
        : 0;
    const harmonicPurity = Math.max(0, Math.min(1, (1 - flatnessAvg) * (0.55 + midAvg * 0.45)));

    let fluxVar = 0;
    for (const fr of this.frames) {
      const d = fr.flux - fluxAvg;
      fluxVar += d * d;
    }
    const fluxStd = Math.sqrt(fluxVar / n);
    const thresh = fluxAvg + fluxStd * 1.15;
    let peaks = 0;
    for (let i = 1; i < n - 1; i++) {
      if (
        this.frames[i].flux > thresh &&
        this.frames[i].flux >= this.frames[i - 1].flux &&
        this.frames[i].flux >= this.frames[i + 1].flux
      ) {
        peaks++;
      }
    }

    const durationSec = n * 0.12;
    const onsetDensity = peaks / Math.max(1, durationSec);

    // Autocorrelation over beat lags (0.36s..0.96s -> 3..8 frames at 120ms)
    let zeroE = 0;
    for (let i = 0; i < n; i++) {
      const v = this.frames[i].flux - fluxAvg;
      zeroE += v * v;
    }
    let bestCorr = 0;
    let bestLag = 0;
    if (zeroE > 1e-8) {
      for (let lag = 3; lag <= 8; lag++) {
        let c = 0;
        for (let i = 0; i < n - lag; i++) {
          c += (this.frames[i].flux - fluxAvg) * (this.frames[i + lag].flux - fluxAvg);
        }
        const norm = c / zeroE;
        if (norm > bestCorr) {
          bestCorr = norm;
          bestLag = lag;
        }
      }
    }
    const beatRegularity = Math.max(0, Math.min(1, bestCorr));
    const estimatedBpm =
      bestLag > 0 && beatRegularity >= 0.35 ? Math.round(60 / (bestLag * 0.12)) : 0;

    const classified = classifyFromAcousticFeatures({
      onsetDensity,
      beatRegularity,
      estimatedBpm,
      kickModulation,
      harmonicPurity,
      spectralCentroidHz: Math.round(centroidAvg),
      spectralFlatness: flatnessAvg,
      bassRatio: bassAvg,
      midRatio: midAvg,
      trebleRatio: trebleAvg,
      crestFactor: Math.min(10, (rmsMax / Math.max(0.01, rmsAvg)) * 2.2),
      silenceRatio: 0,
      track,
    });

    const profile: TrackSonicProfile = {
      trackId: track.id,
      trueType: classified.trueType,
      canonicalGenre: classified.canonicalGenre,
      confidence: Math.min(0.84, classified.confidence),
      source: 'live-fft',
      onsetDensity: Number(onsetDensity.toFixed(2)),
      beatRegularity: Number(beatRegularity.toFixed(2)),
      estimatedBpm,
      kickModulation: Number(kickModulation.toFixed(2)),
      harmonicPurity: Number(harmonicPurity.toFixed(2)),
      spectralCentroidHz: Math.round(centroidAvg),
      spectralFlatness: Number(flatnessAvg.toFixed(2)),
      bassRatio: Number(bassAvg.toFixed(2)),
      midRatio: Number(midAvg.toFixed(2)),
      trebleRatio: Number(trebleAvg.toFixed(2)),
      updatedAt: Date.now(),
    };
    saveSonicProfile(profile);
    return profile;
  }
}
