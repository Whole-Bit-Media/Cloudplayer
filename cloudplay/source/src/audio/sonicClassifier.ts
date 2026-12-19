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
    description: 'Sustained pads, low transient flux, beatless or atmospheric — undisturbed cues',
    canonicalGenre: 'Ambient',
  },
  {
    id: 'electronic',
    label: 'Electronic & Dance',
    shortLabel: 'Electronic',
    description: 'Beat-driven club, house, techno, synth, IDM, DnB (strong periodic pulse)',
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

export type SonicProfileSource = 'dsp-audio' | 'live-fft' | 'sonic-prior' | 'tag';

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

const SONIC_PROFILES_STORAGE_KEY = 'fazer_sonic_profiles_v1';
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

export function saveSonicProfile(profile: TrackSonicProfile): void {
  const all = loadAllSonicProfiles();
  const prev = all[profile.trackId];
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
  // Keep storage bounded to 1,200 most recent analyzed tracks
  const keys = Object.keys(next);
  if (keys.length > 1200) {
    keys
      .sort((a, b) => (next[a].updatedAt || 0) - (next[b].updatedAt || 0))
      .slice(0, keys.length - 1200)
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
 * Curated acoustic artist priors for clearly Ambient / Drone / Atmospheric artists
 * that ID3 databases, iTunes, Bandcamp, and Discogs frequently mislabel as "Electronica" or "Electronic".
 */
const KNOWN_AMBIENT_ARTISTS_RE =
  /\b(brian\s+eno|stars\s+of\s+the\s+lid|tim\s+hecker|william\s+basinski|hiroshi\s+yoshimura|steve\s+roach|biosphere|harold\s+budd|loscil|grouper|julianna\s+barwick|chihei\s+hatakeyama|hammock|eluvium|rafael\s+anton\s+irisarri|celer|christina\s+vantzou|midori\s+takada|susumu\s+yokota|akira\s+rabelais|lawrence\s+english|kara[\s-]?lis\s+coverdale|abul\s+mogard|kali\s+malone|sarah\s+davachi|caterina\s+barbieri|kmru|huerco\s+s\.?|carbon\s+based\s+lifeforms|solar\s+fields|robert\s+rich|jon\s+hassell|klaus\s+schulze|tangerine\s+dream|vangelis|ryuichi\s+sakamoto|nils\s+frahm|max\s+richter|olafur\s+arnalds|ólafur\s+arnalds|johann\s+johannsson|jóhann\s+jóhannsson|a\s+winged\s+victory\s+for\s+the\s+sullen|bvdub|ben\s+frost|fennesz|alva\s+noto|ryoji\s+ikeda|gas\b|wolfgang\s+voigt|global\s+communication|future\s+sound\s+of\s+london|the\s+orb|higher\s+intelligence\s+agency|deepchord|echospace|cv313|rod\s+modell|stephen\s+hitchell|yagya|vidna\s+obmana|oöphoi|alio\s+die|jeff\s+greinke|pauline\s+oliveros|eliane\s+radigue|éliane\s+radigue|maryanne\s+amacher|morton\s+feldman|arvo\s+pärt|arvo\s+part|kaitlyn\s+aurelia\s+smith|visible\s+cloaks|green-house|morta\s+garson|mort\s+garson|inoyamaland|haruomi\s+hosono|satoshi\s+ashikawa|takashi\s+kokubo|meitei|h\s+takahashi|yutaka\s+hirose|su\s+tissue|malibu\b|ulla\s+straus|perila|roméo\s+poirier|romeo\s+poirier|jan\s+jelinek|vladislav\s+delay|luomo|mika\s+vainio|pan\s+sonic|pole\b|monolake|rhythm\s*&\s*sound|basic\s+channel|porter\s+ricks|lush\s+life|sigur\s+rós|sigur\s+ros|jonsi\s*&\s*alex|aphex\s+twin.*ambient|selected\s+ambient\s+works)\b/i;

const AMBIENT_STRUCTURAL_HINTS_RE =
  /\b(ambient|drone|soundscape|meditation|meditative|sleep\s+music|deep\s+sleep|disintegration\s+loops|tape\s+loops?|nocturne|reverie|stillness|drift|ethereal|atmospheric|field\s+recording|generative|music\s+for\s+airports|selected\s+ambient|substrata|microsound|lowercase|minimalist|space\s+music|astral|solitude|tranquil|contemplative|wind\s+chimes|rain\s+sounds|binaural|432\s*hz|528\s*hz)\b/i;

const KNOWN_CHILL_DOWNTEMPO_ARTISTS_RE =
  /\b(boards\s+of\s+canada|tycho|bonobo|emancipator|nujabes|j\s+dilla|khruangbin|air\b|zero\s+7|massive\s+attack|portishead|thievery\s+corporation|nightmares\s+on\s+wax|kruder\s*&\s*dorfmeister|four\s+tet|floating\s+points|caribou|bibio|ulrich\s+schnauss|marconi\s+union|tricky|morcheeba|rjd2|blockhead|gramatik|little\s+people|wax\s+tailor|nosaj\s+thing|teebs|flying\s+lotus|shlohmo|lapalux|mount\s+kimbie|burial|jamie\s+xx|toro\s+y\s+moi|washed\s+out|neon\s+indian|chilledcow|lofi\s+girl|kupla|idealism|jhove|jinsang|eevee)\b/i;

const KNOWN_ELECTRONIC_DANCE_ARTISTS_RE =
  /\b(daft\s+punk|chemical\s+brothers|prodigy|underworld|orbital|deadmau5|skrillex|calvin\s+harris|tiësto|tiesto|armin\s+van\s+buuren|disclosure|fred\s+again|bicep|peggy\s+gou|charlotte\s+de\s+witte|amelie\s+lens|carl\s+cox|richie\s+hawtin|jeff\s+mills|derrick\s+may|juan\s+atkins|kevin\s+saunderson|justice\b|gesaffelstein|eric\s+prydz|above\s*&\s*beyond|flume|odesza|porter\s+robinson|madeon|kaytranada|overmono|joy\s+orbison|four\s+tet.*club|nia\s+archives|pendulum|chase\s*&\s*status|sub\s+focus|noisia|goldie|ltj\s+bukem|calibre|photek)\b/i;

export function canonicalGenreToSonicType(genre: CanonicalGenre | null): Exclude<SonicTrackType, 'all'> | null {
  if (!genre) return null;
  switch (genre) {
    case 'Ambient':
      return 'ambient';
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

function isPodcastLike(track: Track): boolean {
  const src = String(track.sourceId || '').toLowerCase();
  if (src.includes('podcast') || src.includes('rss')) return true;
  const hay = `${track.genre || ''} ${track.album || ''} ${track.sourceName || ''} ${track.title || ''}`.toLowerCase();
  return /\b(podcast|podcasts|episode|ep\.?\s*\d+|talk\s*radio|interview|audiobook|spoken\s*word|lecture|broadcast|rss)\b/i.test(
    hay
  );
}

/**
 * Classifies a track's true Sonic Type WITHOUT blindly trusting flawed category tags.
 * Priority:
 *  1. Verified Web Audio DSP / Live FFT acoustic fingerprint (100% label-free!)
 *  2. Acoustic artist & structural priors (rescues ambient/downtempo mistagged as Electronica)
 *  3. Clean canonical genre fallback (when no audio fingerprint exists yet)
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

  // 3. Acoustic artist & structural priors — rescues Ambient & Chill artists mislabeled as "Electronica"
  const artistAlbum = `${track.artist || ''} ${track.album || ''}`.trim();
  const artistAlbumTitle = `${track.artist || ''} ${track.album || ''} ${track.title || ''}`.trim();

  if (KNOWN_AMBIENT_ARTISTS_RE.test(artistAlbum) || KNOWN_AMBIENT_ARTISTS_RE.test(artistAlbumTitle)) {
    return {
      type: 'ambient',
      canonicalGenre: 'Ambient',
      source: 'sonic-prior',
      confidence: 0.92,
    };
  }

  // Long, beatless-titled or atmospheric tracks tagged loosely as Electronic/Other -> Ambient
  const isLongAtmospheric =
    typeof track.durationSec === 'number' &&
    track.durationSec >= 380 &&
    (tagGenre === 'Electronic & Dance' || tagGenre === null) &&
    AMBIENT_STRUCTURAL_HINTS_RE.test(artistAlbumTitle);
  if (isLongAtmospheric || AMBIENT_STRUCTURAL_HINTS_RE.test(artistAlbum)) {
    return {
      type: 'ambient',
      canonicalGenre: 'Ambient',
      source: 'sonic-prior',
      confidence: 0.84,
    };
  }

  if (KNOWN_CHILL_DOWNTEMPO_ARTISTS_RE.test(artistAlbum)) {
    return {
      type: 'chill',
      canonicalGenre: 'Lo-Fi & Chill',
      source: 'sonic-prior',
      confidence: 0.88,
    };
  }

  if (KNOWN_ELECTRONIC_DANCE_ARTISTS_RE.test(artistAlbum)) {
    return {
      type: 'electronic',
      canonicalGenre: 'Electronic & Dance',
      source: 'sonic-prior',
      confidence: 0.88,
    };
  }

  // 4. Clean canonical genre tag fallback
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
 * Ambient-rescue priors (used by the Genre tab when True Sonic Mode is active).
 */
export function getTrackEffectiveGenre(track: Track, useSonicTrueType = true): CanonicalGenre | null {
  if (isTrackImage(track) || isTrackVideo(track)) return null;
  if (!useSonicTrueType) return getTrackCleanGenre(track);
  const res = resolveTrackSonicClassification(track, true);
  if (res.source === 'dsp-audio' || res.source === 'live-fft' || res.source === 'sonic-prior') {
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
 * spectral centroid, spectral flatness, and sub-bass/mid/treble balance) to a
 * label-free Sonic Track Type.
 *
 * Unlike naive waveform comparison, this analyzes frequency-domain texture + rhythmic
 * envelope stability — accurately separating Ambient/Drone from beat-driven Electronica.
 */
export function classifyFromAcousticFeatures(features: {
  onsetDensity: number;
  beatRegularity: number;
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
    spectralCentroidHz,
    spectralFlatness,
    bassRatio,
    midRatio,
    trebleRatio,
    crestFactor,
    silenceRatio,
    track,
  } = features;

  // 1. Spoken Word / Podcast: narrow vocal mid-band dominance, speech pauses, very low sub-bass & highs
  if (
    midRatio > 0.64 &&
    bassRatio < 0.17 &&
    trebleRatio < 0.16 &&
    silenceRatio > 0.14 &&
    beatRegularity < 0.34
  ) {
    return { trueType: 'spoken', canonicalGenre: 'Spoken & Podcast', confidence: 0.8 };
  }

  // 2. Ambient & Drone: smooth energy envelope, very low sharp onset density, weak/no periodic beat lock
  const ambientScore =
    (onsetDensity < 0.55 ? 0.45 : onsetDensity < 0.9 ? 0.2 : 0) +
    (beatRegularity < 0.3 ? 0.35 : beatRegularity < 0.42 ? 0.15 : 0) +
    (crestFactor < 3.6 ? 0.15 : 0) +
    (spectralFlatness < 0.35 ? 0.1 : 0);

  if (ambientScore >= 0.72) {
    // Distinguish pure Acoustic/Classical (warm harmonic acoustic timbre, low sub-bass, high mid purity)
    // vs Ambient/Drone (sustained pads/drones with warm low-end bloom)
    if (
      bassRatio < 0.2 &&
      spectralFlatness < 0.18 &&
      spectralCentroidHz > 750 &&
      spectralCentroidHz < 2400 &&
      crestFactor > 3.2
    ) {
      return {
        trueType: 'acoustic-classical',
        canonicalGenre: 'Classical',
        confidence: Math.min(0.88, 0.55 + ambientScore * 0.3),
      };
    }
    return {
      trueType: 'ambient',
      canonicalGenre: 'Ambient',
      confidence: Math.min(0.95, 0.55 + ambientScore * 0.4),
    };
  }

  // 3. Electronic & Dance: strong periodic beat regularity + sharp percussive onset density + synthetic highs/sub
  if (
    beatRegularity >= 0.48 &&
    onsetDensity >= 1.45 &&
    (bassRatio >= 0.28 || trebleRatio >= 0.24)
  ) {
    // Separate Hip-Hop (heavier sub-bass, darker highs, slightly lower onset rate) vs Electronic/Dance
    if (bassRatio >= 0.42 && trebleRatio < 0.22 && onsetDensity < 2.2) {
      return { trueType: 'hiphop', canonicalGenre: 'Hip-Hop & Rap', confidence: 0.76 };
    }
    return {
      trueType: 'electronic',
      canonicalGenre: 'Electronic & Dance',
      confidence: Math.min(0.92, 0.62 + beatRegularity * 0.28),
    };
  }

  // 4. Rock / Indie / Metal: dense mid-high energy + higher spectral flatness (guitars/cymbals)
  if (spectralFlatness >= 0.36 && midRatio >= 0.36 && onsetDensity >= 1.1) {
    return { trueType: 'rock-indie', canonicalGenre: 'Rock', confidence: 0.74 };
  }

  // 5. Hip-Hop & Beats: prominent low-end thump + moderate-strong pulse
  if (bassRatio >= 0.4 && beatRegularity >= 0.36) {
    return { trueType: 'hiphop', canonicalGenre: 'Hip-Hop & Rap', confidence: 0.72 };
  }

  // 6. Lo-Fi, Chill & Downtempo: gentle beat pulse, warm rolled-off treble, moderate onset density
  if (onsetDensity >= 0.5 && onsetDensity <= 1.55 && trebleRatio < 0.24) {
    return { trueType: 'chill', canonicalGenre: 'Lo-Fi & Chill', confidence: 0.72 };
  }

  // 7. Acoustic / Folk / Classical: clean tonal harmonicity, lower sub-bass
  if (bassRatio < 0.24 && spectralFlatness < 0.26) {
    return { trueType: 'acoustic-classical', canonicalGenre: 'Classical', confidence: 0.68 };
  }

  // 8. Warm vocal/mid balance -> R&B/Soul/Jazz or Pop fallback
  if (track) {
    const cleanTag = getTrackCleanGenre(track);
    const tagType = canonicalGenreToSonicType(cleanTag);
    if (tagType && tagType !== 'electronic') {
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
  const frameBass = new Float32Array(numFrames);
  const frameMid = new Float32Array(numFrames);
  const frameTreble = new Float32Array(numFrames);
  const frameZcr = new Float32Array(numFrames);

  let peakAbs = 0;
  let sumSqTotal = 0;
  let silentFrames = 0;

  // Simple 1-pole crossover filters to measure Bass (<220Hz), Mid (220Hz-2.5kHz), Treble (>2.5kHz)
  // without blocking the main thread with massive FFTs
  const dt = 1 / sr;
  const rcLow = 1 / (2 * Math.PI * 220);
  const alphaLow = dt / (rcLow + dt);
  const rcMid = 1 / (2 * Math.PI * 2500);
  const alphaMid = dt / (rcMid + dt);

  let lpLow = 0;
  let lpMid = 0;

  for (let f = 0; f < numFrames; f++) {
    const base = startSample + f * hopSize;
    let eSum = 0;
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

      lpLow += alphaLow * (sample - lpLow);
      lpMid += alphaMid * (sample - lpMid);
      const low = lpLow;
      const mid = lpMid - lpLow;
      const high = sample - lpMid;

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
  let sumB = 0;
  let sumM = 0;
  let sumT = 0;
  let sumZcr = 0;
  for (let f = 0; f < numFrames; f++) {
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

  // Positive onset flux envelope (measures sharp transient hits like kick/snare/hi-hat)
  const flux = new Float32Array(numFrames);
  let fluxSum = 0;
  for (let f = 1; f < numFrames; f++) {
    const diff =
      Math.max(0, frameEnergies[f] - frameEnergies[f - 1]) +
      Math.max(0, frameBass[f] - frameBass[f - 1]) * 1.4;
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

  // Beat regularity via normalized autocorrelation of the onset flux over 65-165 BPM lags
  const fps = sr / hopSize;
  const minLag = Math.max(2, Math.floor((60 / 165) * fps));
  const maxLag = Math.min(Math.floor(numFrames / 2), Math.ceil((60 / 65) * fps));
  let zeroLagEnergy = 0;
  for (let f = 0; f < numFrames; f++) {
    const v = flux[f] - meanFlux;
    zeroLagEnergy += v * v;
  }
  let bestCorr = 0;
  if (zeroLagEnergy > 1e-8) {
    for (let lag = minLag; lag <= maxLag; lag++) {
      let corr = 0;
      for (let f = 0; f < numFrames - lag; f++) {
        corr += (flux[f] - meanFlux) * (flux[f + lag] - meanFlux);
      }
      const norm = corr / zeroLagEnergy;
      if (norm > bestCorr) bestCorr = norm;
    }
  }
  const beatRegularity = Math.max(0, Math.min(1, bestCorr));

  const classified = classifyFromAcousticFeatures({
    onsetDensity,
    beatRegularity,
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
    const bassEnd = Math.min(bins - 1, Math.max(2, Math.round(220 / hzPerBin)));
    const midEnd = Math.min(bins - 1, Math.max(bassEnd + 2, Math.round(2500 / hzPerBin)));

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
    let bassAvg = 0;
    let midAvg = 0;
    let trebleAvg = 0;
    let centroidAvg = 0;
    let flatnessAvg = 0;
    let fluxAvg = 0;
    let rmsMax = 0;
    let rmsAvg = 0;

    for (const fr of this.frames) {
      bassAvg += fr.bass;
      midAvg += fr.mid;
      trebleAvg += fr.treble;
      centroidAvg += fr.centroidHz;
      flatnessAvg += fr.flatness;
      fluxAvg += fr.flux;
      rmsAvg += fr.rms;
      if (fr.rms > rmsMax) rmsMax = fr.rms;
    }
    bassAvg /= n;
    midAvg /= n;
    trebleAvg /= n;
    centroidAvg /= n;
    flatnessAvg /= n;
    fluxAvg /= n;
    rmsAvg /= n;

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
    if (zeroE > 1e-8) {
      for (let lag = 3; lag <= 8; lag++) {
        let c = 0;
        for (let i = 0; i < n - lag; i++) {
          c += (this.frames[i].flux - fluxAvg) * (this.frames[i + lag].flux - fluxAvg);
        }
        bestCorr = Math.max(bestCorr, c / zeroE);
      }
    }

    const classified = classifyFromAcousticFeatures({
      onsetDensity,
      beatRegularity: Math.max(0, Math.min(1, bestCorr)),
      spectralCentroidHz: Math.round(centroidAvg),
      spectralFlatness: flatnessAvg,
      bassRatio: bassAvg,
      midRatio: midAvg,
      trebleRatio: trebleAvg,
      crestFactor: Math.min(10, rmsMax / Math.max(0.01, rmsAvg) * 2.2),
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
      beatRegularity: Number(Math.max(0, Math.min(1, bestCorr)).toFixed(2)),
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
