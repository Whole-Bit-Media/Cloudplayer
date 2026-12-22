import type { EqPresetName } from '../audio/types';
import {
  chatNativeOllama,
  detectNativeOllamaModels,
  isRunningInTauri,
} from '../utils/tauriWindow';

export {
  AVATAR_FORMAT_SIZE_SPECS,
  PARTI_MAX_AVATARS,
  checkPartiAvatarLimit,
  formatAvatarBytes,
  getAvatarFormatSizeSpec,
  getFormatBudgetBadge,
  validateAvatarModelFile,
  type AvatarFileValidationResult,
  type AvatarFormatSizeSpec,
  type PartiAvatarLimitResult,
} from './avatarValidation';

export type MbtiType =
  | 'INTJ'
  | 'INTP'
  | 'ENTJ'
  | 'ENTP'
  | 'INFJ'
  | 'INFP'
  | 'ENFJ'
  | 'ENFP'
  | 'ISTJ'
  | 'ISFJ'
  | 'ESTJ'
  | 'ESFJ'
  | 'ISTP'
  | 'ISFP'
  | 'ESTP'
  | 'ESFP';

export type AvatarFormFactor = 'humanoid' | 'vehicle';
export type AvatarFinish = 'matte' | 'satin' | 'metallic';
export type AvatarGraphicStyle = 'mtoon-cel' | 'noir-silhouette' | 'studio-matte';
export type AvatarAccentStyle = 'visor' | 'halo' | 'headphones' | 'fins';
export type AvatarHairStyle = 'curls' | 'crop' | 'waves' | 'bun' | 'locs' | 'fade';
export type MuseBackendId = 'gemini' | 'openai' | 'anthropic' | 'ollama' | 'local';

export const AVATAR_GRAPHIC_STYLES: Array<{
  id: AvatarGraphicStyle;
  label: string;
  desc: string;
}> = [
  {
    id: 'mtoon-cel',
    label: 'MToon Cel',
    desc: 'Crisp anime cel-shading, cool shadow bands & rim highlight',
  },
  {
    id: 'noir-silhouette',
    label: 'Noir Silhouette',
    desc: 'High-contrast obsidian figure with razor rim glow',
  },
  {
    id: 'studio-matte',
    label: 'Designer Matte',
    desc: 'Soft stepped vinyl figure finish with warm rim bounce',
  },
];

export const HUMAN_SKIN_TONES: Array<{ id: string; label: string; hex: string }> = [
  { id: 'porcelain', label: 'Fair', hex: '#F3D2C1' },
  { id: 'peach', label: 'Warm Light', hex: '#E5B89B' },
  { id: 'olive', label: 'Olive', hex: '#CFA07E' },
  { id: 'golden', label: 'Golden', hex: '#B47D56' },
  { id: 'chestnut', label: 'Chestnut', hex: '#7B4E34' },
  { id: 'espresso', label: 'Deep', hex: '#543220' },
];

export const HUMAN_HAIR_COLORS: Array<{ id: string; label: string; hex: string }> = [
  { id: 'jet', label: 'Jet Black', hex: '#181414' },
  { id: 'espresso', label: 'Dark Brown', hex: '#38251A' },
  { id: 'auburn', label: 'Auburn', hex: '#6E3524' },
  { id: 'blonde', label: 'Honey', hex: '#C69D5E' },
  { id: 'silver', label: 'Silver', hex: '#B8C1CE' },
  { id: 'indigo', label: 'Midnight', hex: '#2D3459' },
];

export const HUMAN_HAIR_STYLES: Array<{ id: AvatarHairStyle; label: string }> = [
  { id: 'curls', label: 'Voluminous Curls' },
  { id: 'crop', label: 'Textured Crop' },
  { id: 'waves', label: 'Flowing Waves' },
  { id: 'bun', label: 'High Bun' },
  { id: 'locs', label: 'Braided Locs' },
  { id: 'fade', label: 'Clean Fade' },
];

export interface StemReactivityRig {
  /** 0..2 gain on Bass (20–200 Hz) kinematics: legs/stance/core or vehicle hydraulics/wheels */
  bassGain: number;
  /** 0..2 gain on Mids (200 Hz–2.4 kHz) kinematics: torso/head groove or vehicle spoiler/chassis */
  midGain: number;
  /** 0..2 gain on Treble (2.4–16 kHz) kinematics: arms/halo/visor or vehicle wingtips/thrusters */
  trebleGain: number;
  /** Preferred EQ preset linked to this rig */
  linkedEqPreset: EqPresetName;
}

export interface AvatarAppearance {
  formFactor: AvatarFormFactor;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  skinTone?: string;
  hairColor?: string;
  hairStyle?: AvatarHairStyle;
  /** Stylized shading style: MToon Cel, Noir Silhouette, or Designer Matte */
  graphicStyle?: AvatarGraphicStyle;
  /** Crisp cel/MToon dark ink contour outline around human meshes */
  inkOutline?: boolean;
  finish: AvatarFinish;
  accentStyle: AvatarAccentStyle;
  /** 0.85 .. 1.2 scale tuning */
  proportionScale: number;
  /** Optional imported local 3D (.vrm/.glb) or 2D character sheet (.png/.jpg/.webp) filename */
  customModelName?: string | null;
  /** Persistent IndexedDB vault ID for the currently assigned uploaded avatar/object */
  customModelId?: string | null;
}

export interface UserAvatarConfig {
  displayName: string;
  /** Short personal note / bio shown when someone inspects your avatar in the Parti room */
  bio?: string;
  appearance: AvatarAppearance;
  rig: StemReactivityRig;
}

export interface AvatarFormatSummary {
  formatLabel: string;
  sourceLabel: string;
  detail: string;
  isCustom: boolean;
}

export const AVATAR_ACCEPT_STRING =
  '.vrm,.glb,.gltf,.fbx,.obj,.dae,.stl,.ply,.png,.webp,.jpg,.jpeg';

export function isSupportedAvatarFileName(fileName: string): boolean {
  return /\.(vrm|glb|gltf|fbx|obj|dae|stl|ply|png|webp|jpe?g)$/i.test(fileName.trim());
}

export const AVATAR_UPLOAD_FORMATS: Array<{
  ext: string;
  title: string;
  summary: string;
}> = [
  {
    ext: '.vrm',
    title: 'VRM 1.0 / 0.x',
    summary: 'MToon cel-shading, live hair/coat spring-bones, eye tracking & expressions (VRoid, CharacterStudio, Grab3D)',
  },
  {
    ext: '.glb / .gltf',
    title: 'glTF 2.0 3D Mesh',
    summary: 'Standard Blender or web 3D characters with PBR/MToon materials & automatic stage scaling',
  },
  {
    ext: '.fbx',
    title: 'Autodesk FBX',
    summary: 'Mixamo, Blender, Unity & Maya character rigs with embedded textures or materials',
  },
  {
    ext: '.obj',
    title: 'Wavefront OBJ',
    summary: 'Universal 3D character meshes & sculpts rendered with studio lighting',
  },
  {
    ext: '.dae',
    title: 'Collada DAE',
    summary: 'MakeHuman, Blender & Daz rigged character scenes',
  },
  {
    ext: '.stl',
    title: 'STL 3D Sculpt',
    summary: 'Solid 3D character busts and figurines auto-scaled onto the stage',
  },
  {
    ext: '.ply',
    title: 'PLY Mesh / Point Cloud',
    summary: '3D head/body scans and vertex-colored point clouds or meshes',
  },
  {
    ext: '.png / .webp / .jpg',
    title: '2.5D Illustrated Sheet',
    summary: 'Transparent character cutouts, portraits, or turnaround art cards standing on stage',
  },
];

export function describeAvatarFormat(appearance: AvatarAppearance): AvatarFormatSummary {
  const custom = appearance.customModelName?.trim();
  const styleObj =
    AVATAR_GRAPHIC_STYLES.find((s) => s.id === (appearance.graphicStyle || 'mtoon-cel')) ??
    AVATAR_GRAPHIC_STYLES[0];

  if (custom) {
    if (/\.vrm$/i.test(custom)) {
      return {
        formatLabel: 'VRM 1.0 / 0.x',
        sourceLabel: custom,
        detail: 'Native @pixiv/three-vrm rig with spring-bone physics, eye tracking & expressions',
        isCustom: true,
      };
    }
    if (/\.(glb|gltf)$/i.test(custom)) {
      return {
        formatLabel: 'GLB / glTF 2.0',
        sourceLabel: custom,
        detail: 'Imported 3D mesh normalized to the room stage with live audio groove',
        isCustom: true,
      };
    }
    if (/\.fbx$/i.test(custom)) {
      return {
        formatLabel: 'FBX 3D Character',
        sourceLabel: custom,
        detail: 'Imported Autodesk FBX character mesh scaled to stage height with audio groove',
        isCustom: true,
      };
    }
    if (/\.obj$/i.test(custom)) {
      return {
        formatLabel: 'Wavefront OBJ',
        sourceLabel: custom,
        detail: 'Imported OBJ character mesh with studio rim lighting & audio groove',
        isCustom: true,
      };
    }
    if (/\.dae$/i.test(custom)) {
      return {
        formatLabel: 'Collada DAE',
        sourceLabel: custom,
        detail: 'Imported Collada 3D scene normalized to the listening room',
        isCustom: true,
      };
    }
    if (/\.stl$/i.test(custom)) {
      return {
        formatLabel: 'STL 3D Sculpt',
        sourceLabel: custom,
        detail: 'Imported STL sculpture rendered with studio matte shader & accent rim',
        isCustom: true,
      };
    }
    if (/\.ply$/i.test(custom)) {
      return {
        formatLabel: 'PLY Mesh / Cloud',
        sourceLabel: custom,
        detail: 'Imported PLY 3D scan rendered on the room stage',
        isCustom: true,
      };
    }
    if (/\.(png|jpe?g|webp)$/i.test(custom)) {
      return {
        formatLabel: '2.5D Illustrated Sheet',
        sourceLabel: custom,
        detail: 'High-DPI character art card with subtle bass-linked stage motion',
        isCustom: true,
      };
    }
    return {
      formatLabel: 'Custom Avatar',
      sourceLabel: custom,
      detail: 'Locally imported avatar model active in the room',
      isCustom: true,
    };
  }

  return {
    formatLabel:
      appearance.formFactor === 'vehicle'
        ? `House Pack · Beat Vehicle`
        : `House Pack · ${styleObj.label}`,
    sourceLabel: 'Built-in MToon Studio Pack',
    detail:
      appearance.formFactor === 'vehicle'
        ? 'Audio-reactive hydraulic chassis with live stem illumination'
        : styleObj.desc,
    isCustom: false,
  };
}

export interface SingleMuseConfig {
  id: 'primary-muse';
  enabled: boolean;
  name: string;
  handle: string;
  mbti: MbtiType;
  archetype: string;
  biases: string[];
  musicStance: string;
  appearance: AvatarAppearance;
  rig: StemReactivityRig;
  backend: MuseBackendId;
  /** Optional custom Ollama endpoint (defaults to http://127.0.0.1:11434) */
  ollamaBaseUrl?: string;
  /** Selected Ollama model tag (e.g. llama3.2:latest, mistral, qwen2.5:7b) */
  ollamaModel?: string;
  safeword: string;
  safewordTripped: boolean;
  /** Auto-react when track changes while Parti room is open */
  autoReactOnTrackChange: boolean;
  /** Phone & Cellular Plan Saver: disables auto-reactions on track skips to save mobile data & API quota */
  phoneLiteMode?: boolean;
}

export interface MuseBiasFilter {
  id: string;
  label: string;
  shortTag: string;
  description: string;
  accentColorHint: string;
  rigDelta: { bass?: number; mid?: number; treble?: number };
  formHint?: AvatarFormFactor;
  accentStyleHint?: AvatarAccentStyle;
  finishHint?: AvatarFinish;
}

export interface MbtiMusicProfile {
  type: MbtiType;
  group: 'Analysts' | 'Diplomats' | 'Sentinels' | 'Explorers';
  archetype: string;
  defaultName: string;
  defaultHandle: string;
  musicStance: string;
  speechStyle: string;
  likes: string[];
  dislikes: string[];
  defaultForm: AvatarFormFactor;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  finish: AvatarFinish;
  accentStyle: AvatarAccentStyle;
  rig: StemReactivityRig;
}

export interface MuseBackendDescriptor {
  id: MuseBackendId;
  label: string;
  shortLabel: string;
  envVar: string | null;
  requiresServerKey: boolean;
  phonePlanVerdict: 'works-offline' | 'tiny-data-api' | 'desktop-lan-only';
  phonePlanBadge: string;
  phonePlanNote: string;
  summary: string;
  setupSteps: string[];
}

export interface MuseBackendStatusResponse {
  gemini: boolean;
  openai: boolean;
  anthropic: boolean;
  ollama: boolean;
  ollamaConfiguredUrl: boolean;
  ollamaDefaultModel?: string;
}

export const DEFAULT_OLLAMA_BASE_URL = 'http://127.0.0.1:11434';

export interface OllamaModelInfo {
  name: string;
  size: number;
  parameterSize?: string;
  family?: string;
  modifiedAt?: string;
}

export interface OllamaConnectionResult {
  connected: boolean;
  baseUrl: string;
  models: OllamaModelInfo[];
  transport: 'tauri' | 'direct' | 'server' | 'none';
  error?: string;
}

export interface MuseReactionResult {
  reaction: string;
  mood: 'hyped' | 'skeptical' | 'absorbed' | 'unimpressed' | 'inspired' | 'paused';
  vibeScore: number;
  counterTrackIdea: string;
  backendUsed: MuseBackendId;
  safewordTriggered?: boolean;
  timestamp: number;
}

export interface CustomizationTip {
  id: string;
  category: 'Rig Tuning' | '3D Imports' | 'MBTI & Biases';
  title: string;
  body: string;
}

export const MBTI_PROFILES: Record<MbtiType, MbtiMusicProfile> = {
  INTJ: {
    type: 'INTJ',
    group: 'Analysts',
    archetype: 'Sonic Architect',
    defaultName: 'Vesper-9',
    defaultHandle: '@vesper_intj',
    musicStance:
      'Values structural tension, crisp sound design, and long-form payoffs. Calls out lazy 4-bar loops immediately.',
    speechStyle: 'Dry, surgical, unapologetically analytical.',
    likes: ['minimal techno', 'IDM', 'dark synth', 'film scores', 'post-rock'],
    dislikes: ['overcompressed loudness wars', 'predictable build-drops'],
    defaultForm: 'humanoid',
    primaryColor: '#1E2538',
    secondaryColor: '#374151',
    accentColor: '#38BDF8',
    finish: 'metallic',
    accentStyle: 'visor',
    rig: { bassGain: 1.15, midGain: 0.9, trebleGain: 1.35, linkedEqPreset: 'electronic' },
  },
  INTP: {
    type: 'INTP',
    group: 'Analysts',
    archetype: 'Crate Theorist',
    defaultName: 'Axiom',
    defaultHandle: '@axiom_intp',
    musicStance:
      'Obsessed with harmonic detours, micro-timing, and obscure sample lineage. Will dissect the snare tone mid-verse.',
    speechStyle: 'Curious, tangential, subtly contrarian.',
    likes: ['math rock', 'jazz fusion', 'breakcore', 'dub', 'ambient'],
    dislikes: ['algorithmic filler', 'quantized stiffness'],
    defaultForm: 'humanoid',
    primaryColor: '#252B36',
    secondaryColor: '#4B5563',
    accentColor: '#A78BFA',
    finish: 'matte',
    accentStyle: 'headphones',
    rig: { bassGain: 0.95, midGain: 1.25, trebleGain: 1.3, linkedEqPreset: 'flat' },
  },
  ENTJ: {
    type: 'ENTJ',
    group: 'Analysts',
    archetype: 'Mainstage Commander',
    defaultName: 'Kestrel',
    defaultHandle: '@kestrel_entj',
    musicStance:
      'Demands momentum, authority, and clean transitions. If a track drags past 45 seconds without purpose, wants to mix out.',
    speechStyle: 'Direct, commanding, high-conviction.',
    likes: ['industrial', 'peak-time techno', 'boom-bap', 'orchestral bass'],
    dislikes: ['aimless intros', 'muddy low-end mixes'],
    defaultForm: 'vehicle',
    primaryColor: '#261D1C',
    secondaryColor: '#4A3631',
    accentColor: '#F59E0B',
    finish: 'metallic',
    accentStyle: 'fins',
    rig: { bassGain: 1.5, midGain: 1.1, trebleGain: 1.0, linkedEqPreset: 'bass' },
  },
  ENTP: {
    type: 'ENTP',
    group: 'Analysts',
    archetype: 'Genre Provocateur',
    defaultName: 'Riot Fox',
    defaultHandle: '@riotfox_entp',
    musicStance:
      'Lives for left-field genre collisions and playful chaos. Loves challenging safe playlists with bizarre counter-picks.',
    speechStyle: 'Quick-witted, teasing, restless.',
    likes: ['hyperpop', 'electro-funk', 'jungle', 'experimental hip-hop'],
    dislikes: ['playing it safe', 'elevator chill playlists'],
    defaultForm: 'vehicle',
    primaryColor: '#241F35',
    secondaryColor: '#3F355D',
    accentColor: '#EC4899',
    finish: 'satin',
    accentStyle: 'fins',
    rig: { bassGain: 1.25, midGain: 1.2, trebleGain: 1.5, linkedEqPreset: 'electronic' },
  },
  INFJ: {
    type: 'INFJ',
    group: 'Diplomats',
    archetype: 'Midnight Oracle',
    defaultName: 'Solace',
    defaultHandle: '@solace_infj',
    musicStance:
      'Listens for emotional resonance, atmosphere, and lyrical subtext. Rejects hollow club hype lacking soul.',
    speechStyle: 'Poetic, perceptive, quietly firm.',
    likes: ['trip-hop', 'neo-soul', 'shoegaze', 'ambient cello', 'downtempo'],
    dislikes: ['soulless corporate pop', 'harsh clipping'],
    defaultForm: 'humanoid',
    primaryColor: '#1B2A2F',
    secondaryColor: '#2D434B',
    accentColor: '#2DD4BF',
    finish: 'satin',
    accentStyle: 'halo',
    rig: { bassGain: 0.9, midGain: 1.45, trebleGain: 1.15, linkedEqPreset: 'warm' },
  },
  INFP: {
    type: 'INFP',
    group: 'Diplomats',
    archetype: 'Tape-Hiss Dreamer',
    defaultName: 'Marrow',
    defaultHandle: '@marrow_infp',
    musicStance:
      'Drawn to imperfect textures, vulnerability, and nostalgic chord voicings. Stubbornly loyal to bedroom demos.',
    speechStyle: 'Warm, daydreaming, fiercely protective of authenticity.',
    likes: ['dream pop', 'lo-fi indie', 'folk', 'cassette beats', 'ambient'],
    dislikes: ['glossy over-polish', 'cynical trend chasing'],
    defaultForm: 'humanoid',
    primaryColor: '#2C2332',
    secondaryColor: '#483954',
    accentColor: '#F472B6',
    finish: 'matte',
    accentStyle: 'headphones',
    rig: { bassGain: 0.8, midGain: 1.4, trebleGain: 1.25, linkedEqPreset: 'lateNight' },
  },
  ENFJ: {
    type: 'ENFJ',
    group: 'Diplomats',
    archetype: 'Room Alchemist',
    defaultName: 'Sora',
    defaultHandle: '@sora_enfj',
    musicStance:
      'Reads the collective pulse of the room and steers toward uplifting, unifying grooves with vocal warmth.',
    speechStyle: 'Magnetic, expressive, honest when energy dips.',
    likes: ['soulful house', 'classic soul', 'afrobeats', 'disco', 'funk'],
    dislikes: ['alienating harsh noise', 'energy-killing dead air'],
    defaultForm: 'humanoid',
    primaryColor: '#2B221B',
    secondaryColor: '#4A3B2D',
    accentColor: '#FB923C',
    finish: 'satin',
    accentStyle: 'halo',
    rig: { bassGain: 1.2, midGain: 1.4, trebleGain: 1.1, linkedEqPreset: 'vocal' },
  },
  ENFP: {
    type: 'ENFP',
    group: 'Diplomats',
    archetype: 'Neon Wanderer',
    defaultName: 'Zuzu',
    defaultHandle: '@zuzu_enfp',
    musicStance:
      'Chases euphoria, surprise modulations, and bright percussion. Gets bored fast if a beat never mutates.',
    speechStyle: 'Animated, vivid, enthusiastically opinionated.',
    likes: ['future funk', 'UK garage', 'indie dance', 'psychedelic pop'],
    dislikes: ['monotone brooding', 'rigid gatekeeping'],
    defaultForm: 'vehicle',
    primaryColor: '#23203A',
    secondaryColor: '#3B3666',
    accentColor: '#FACC15',
    finish: 'satin',
    accentStyle: 'halo',
    rig: { bassGain: 1.2, midGain: 1.3, trebleGain: 1.55, linkedEqPreset: 'treble' },
  },
  ISTJ: {
    type: 'ISTJ',
    group: 'Sentinels',
    archetype: 'Mastering Archivist',
    defaultName: 'Bram',
    defaultHandle: '@bram_istj',
    musicStance:
      'Respects tight musicianship, disciplined arrangements, and timeless catalog pressings. Zero patience for sloppy timing.',
    speechStyle: 'Measured, deadpan, exacting.',
    likes: ['classic jazz', '90s boom-bap', 'prog rock', 'clean funk'],
    dislikes: ['sloppy off-grid edits', 'gimmicky TikTok cuts'],
    defaultForm: 'humanoid',
    primaryColor: '#22262E',
    secondaryColor: '#3B4250',
    accentColor: '#94A3B8',
    finish: 'matte',
    accentStyle: 'headphones',
    rig: { bassGain: 1.05, midGain: 1.15, trebleGain: 0.95, linkedEqPreset: 'flat' },
  },
  ISFJ: {
    type: 'ISFJ',
    group: 'Sentinels',
    archetype: 'Vinyl Caretaker',
    defaultName: 'Nori',
    defaultHandle: '@nori_isfj',
    musicStance:
      'Treasures cozy acoustic warmth, golden-era melodies, and gentle dynamics. Speaks up politely when treble gets piercing.',
    speechStyle: 'Grounded, thoughtful, quietly discerning.',
    likes: ['bossa nova', 'motown', 'acoustic R&B', 'city pop'],
    dislikes: ['abrasive screeching leads', 'jarring volume jumps'],
    defaultForm: 'humanoid',
    primaryColor: '#2B2621',
    secondaryColor: '#484038',
    accentColor: '#E08E45',
    finish: 'matte',
    accentStyle: 'halo',
    rig: { bassGain: 0.95, midGain: 1.35, trebleGain: 0.85, linkedEqPreset: 'warm' },
  },
  ESTJ: {
    type: 'ESTJ',
    group: 'Sentinels',
    archetype: 'Soundcheck Captain',
    defaultName: 'Deckard',
    defaultHandle: '@deckard_estj',
    musicStance:
      'Judges every track by punch, clarity, and dancefloor execution. Wants crisp kick drums and decisive hooks.',
    speechStyle: 'Brisk, blunt, practical.',
    likes: ['classic rock', 'hard house', 'golden-era hip-hop', 'electro'],
    dislikes: ['muddy lo-fi excuses', 'meandering ambient filler'],
    defaultForm: 'vehicle',
    primaryColor: '#24292E',
    secondaryColor: '#3E4650',
    accentColor: '#EF4444',
    finish: 'metallic',
    accentStyle: 'visor',
    rig: { bassGain: 1.45, midGain: 1.15, trebleGain: 1.05, linkedEqPreset: 'bass' },
  },
  ESFJ: {
    type: 'ESFJ',
    group: 'Sentinels',
    archetype: 'Chorus Host',
    defaultName: 'Mina',
    defaultHandle: '@mina_esfj',
    musicStance:
      'Celebrates irresistible hooks, sing-along bridges, and joyful rhythm sections. Calls out tracks that clear the floor.',
    speechStyle: 'Friendly, lively, candid about crowd appeal.',
    likes: ['disco', 'R&B classics', 'dance-pop', 'latin groove'],
    dislikes: ['pretentious anti-melody', 'sleepy tempo drops'],
    defaultForm: 'humanoid',
    primaryColor: '#2F2128',
    secondaryColor: '#4E3643',
    accentColor: '#FB7185',
    finish: 'satin',
    accentStyle: 'headphones',
    rig: { bassGain: 1.15, midGain: 1.4, trebleGain: 1.2, linkedEqPreset: 'vocal' },
  },
  ISTP: {
    type: 'ISTP',
    group: 'Explorers',
    archetype: 'Sub-Bass Mechanic',
    defaultName: 'Torque',
    defaultHandle: '@torque_istp',
    musicStance:
      'Cares purely about raw groove physics, drum break weight, and analog grit. Few words, sharp ears.',
    speechStyle: 'Minimalist, cool, hands-on.',
    likes: ['drum & bass', 'dubstep', 'breakbeat', 'stoner rock', 'dub'],
    dislikes: ['over-dramatic ballads', 'thin basslines'],
    defaultForm: 'vehicle',
    primaryColor: '#1E2424',
    secondaryColor: '#333F3F',
    accentColor: '#22D3EE',
    finish: 'metallic',
    accentStyle: 'fins',
    rig: { bassGain: 1.65, midGain: 0.95, trebleGain: 1.1, linkedEqPreset: 'bass' },
  },
  ISFP: {
    type: 'ISFP',
    group: 'Explorers',
    archetype: 'Colorfield Listener',
    defaultName: 'Lumen',
    defaultHandle: '@lumen_isfp',
    musicStance:
      'Experiences songs as color, texture, and tactile space. Prefers sensual bass swells and shimmering guitar haze.',
    speechStyle: 'Sensory, understated, fiercely independent.',
    likes: ['alt-R&B', 'ambient dub', 'indie soul', 'psychedelic funk'],
    dislikes: ['sterile corporate mixes', 'aggressive shouting'],
    defaultForm: 'humanoid',
    primaryColor: '#272330',
    secondaryColor: '#423B52',
    accentColor: '#C084FC',
    finish: 'satin',
    accentStyle: 'halo',
    rig: { bassGain: 1.1, midGain: 1.25, trebleGain: 1.35, linkedEqPreset: 'warm' },
  },
  ESTP: {
    type: 'ESTP',
    group: 'Explorers',
    archetype: 'Adrenaline Selector',
    defaultName: 'Nitro',
    defaultHandle: '@nitro_estp',
    musicStance:
      'Craves instant kinetic impact, heavy percussion, and fearless tempo jumps. Tells you straight when a cut feels too polite.',
    speechStyle: 'Punchy, bold, kinetic.',
    likes: ['breakbeats', 'trap', 'electro-clash', 'big beat', 'DnB'],
    dislikes: ['slow acoustic whispers', 'overthinking the vibe'],
    defaultForm: 'vehicle',
    primaryColor: '#2C1E1B',
    secondaryColor: '#4D322D',
    accentColor: '#F97316',
    finish: 'metallic',
    accentStyle: 'fins',
    rig: { bassGain: 1.6, midGain: 1.15, trebleGain: 1.35, linkedEqPreset: 'electronic' },
  },
  ESFP: {
    type: 'ESFP',
    group: 'Explorers',
    archetype: 'Spotlight Mover',
    defaultName: 'VibeCheck',
    defaultHandle: '@vibecheck_esfp',
    musicStance:
      'Lives inside the pocket and celebrates pure dancefloor charisma. Reacts immediately to bounce, brass, and shimmer.',
    speechStyle: 'Playful, dramatic, unfiltered.',
    likes: ['nu-disco', 'funk', 'house', 'afro-pop', 'bounce'],
    dislikes: ['gray moodiness', 'stiff minimal loops'],
    defaultForm: 'humanoid',
    primaryColor: '#2D1E2E',
    secondaryColor: '#503452',
    accentColor: '#34D399',
    finish: 'satin',
    accentStyle: 'visor',
    rig: { bassGain: 1.35, midGain: 1.3, trebleGain: 1.45, linkedEqPreset: 'electronic' },
  },
};

export const MBTI_LIST: MbtiType[] = Object.keys(MBTI_PROFILES) as MbtiType[];

export const MUSE_BIAS_POOL: MuseBiasFilter[] = [
  {
    id: 'vinyl-warmth',
    label: 'Vinyl Warmth Purist',
    shortTag: 'Analog Warmth',
    description: 'Prefers dusty mid-low warmth and subtly roasts sterile digital mixes.',
    accentColorHint: '#E08E45',
    rigDelta: { bass: 0.15, mid: 0.15, treble: -0.2 },
    finishHint: 'matte',
  },
  {
    id: 'bpm-ceiling-135',
    label: 'Allergic to >135 BPM',
    shortTag: '≤135 BPM',
    description: 'Gets suspicious whenever drums sprint past 135 BPM; prefers pocket over speed.',
    accentColorHint: '#2DD4BF',
    rigDelta: { bass: 0.1, mid: 0.2, treble: -0.15 },
    formHint: 'humanoid',
  },
  {
    id: 'dub-echo-addict',
    label: '90s Dub Echo Addict',
    shortTag: 'Dub Echo',
    description: 'Always listens for spring reverb tails, cavernous basslines, and space between hits.',
    accentColorHint: '#10B981',
    rigDelta: { bass: 0.35, mid: -0.05, treble: 0.1 },
    accentStyleHint: 'halo',
  },
  {
    id: 'pop-hook-skeptic',
    label: 'Skeptical of Pop Hooks',
    shortTag: 'Anti-Formula',
    description: 'Side-eyes predictable chorus drops and champions weird left-field arrangements.',
    accentColorHint: '#A78BFA',
    rigDelta: { bass: 0, mid: 0.1, treble: 0.2 },
    accentStyleHint: 'visor',
  },
  {
    id: 'sub-bass-architect',
    label: 'Sub-Bass Architect',
    shortTag: 'Sub-60Hz',
    description: 'Judges every song first by whether the 40–80 Hz sub weight moves the floor.',
    accentColorHint: '#22D3EE',
    rigDelta: { bass: 0.45, mid: -0.1, treble: 0 },
    formHint: 'vehicle',
    finishHint: 'metallic',
  },
  {
    id: 'odd-meter-nerd',
    label: 'Odd Meter Nerd',
    shortTag: '5/4 & 7/8',
    description: 'Gets thrilled by syncopation, polyrhythms, and anything escaping straight 4/4.',
    accentColorHint: '#818CF8',
    rigDelta: { bass: 0.05, mid: 0.2, treble: 0.25 },
  },
  {
    id: 'tape-hiss-romantic',
    label: 'Lo-Fi Tape Hiss Romantic',
    shortTag: 'Cassette Grit',
    description: 'Admires wobbly pitch drift, room bleed, and bedroom-recorded imperfection.',
    accentColorHint: '#F472B6',
    rigDelta: { bass: -0.05, mid: 0.25, treble: -0.1 },
    finishHint: 'matte',
  },
  {
    id: 'synth-arp-zealot',
    label: 'Synth Arpeggio Zealot',
    shortTag: 'Arp Shimmer',
    description: 'Perks up instantly for sparkling 16th-note analog synths and neon high-hats.',
    accentColorHint: '#38BDF8',
    rigDelta: { bass: 0, mid: 0.1, treble: 0.4 },
    accentStyleHint: 'visor',
  },
  {
    id: 'breakbeat-historian',
    label: 'Breakbeat Historian',
    shortTag: 'Amen Breaks',
    description: 'Tracks every chopped drum break back to its 70s funk or 90s jungle roots.',
    accentColorHint: '#F97316',
    rigDelta: { bass: 0.25, mid: 0.15, treble: 0.2 },
    formHint: 'vehicle',
  },
  {
    id: 'vocal-harmony-seeker',
    label: 'Vocal Harmony Seeker',
    shortTag: 'Soul Vocals',
    description: 'Gravitates toward human phrasing, falsetto stacks, and raw vocal vulnerability.',
    accentColorHint: '#FB7185',
    rigDelta: { bass: -0.1, mid: 0.35, treble: 0.1 },
    accentStyleHint: 'headphones',
  },
  {
    id: 'no-mercy-mix-critic',
    label: 'No-Mercy Mix Critic',
    shortTag: 'Mix Hawk',
    description: 'Calls out harsh sibilance, muddy mids, or squashed dynamics without sugarcoating.',
    accentColorHint: '#EF4444',
    rigDelta: { bass: 0.1, mid: 0.1, treble: 0.25 },
    finishHint: 'metallic',
  },
  {
    id: 'late-night-shoegazer',
    label: 'Late-Night Shoegaze Drifter',
    shortTag: 'Reverb Haze',
    description: 'Prefers 2 AM atmospheric washes over bright midday energy.',
    accentColorHint: '#C084FC',
    rigDelta: { bass: 0.1, mid: 0.2, treble: 0.15 },
    accentStyleHint: 'halo',
  },
  {
    id: 'jazz-chord-snob',
    label: 'Extended Jazz Chord Snob',
    shortTag: 'Maj9 / Min11',
    description: 'Unimpressed by three-chord loops; lights up for lush Rhodes and modal turns.',
    accentColorHint: '#F59E0B',
    rigDelta: { bass: 0, mid: 0.3, treble: 0.15 },
    accentStyleHint: 'headphones',
  },
  {
    id: 'rave-laser-chaser',
    label: 'Rave Laser Chaser',
    shortTag: 'Peak Euphoria',
    description: 'Wants soaring risers, crisp hi-hat energy, and unapologetic 3 AM club drive.',
    accentColorHint: '#34D399',
    rigDelta: { bass: 0.3, mid: 0.05, treble: 0.35 },
    formHint: 'vehicle',
    accentStyleHint: 'fins',
  },
  {
    id: 'deep-cut-contrarian',
    label: 'Deep-Cut Contrarian',
    shortTag: 'B-Side Only',
    description: 'Instinctively pushes back on mainstream singles and hunts for overlooked B-sides.',
    accentColorHint: '#FACC15',
    rigDelta: { bass: 0.1, mid: 0.15, treble: 0.15 },
  },
  {
    id: 'acoustic-texture-fan',
    label: 'Acoustic Texture Fan',
    shortTag: 'Wood & Brass',
    description: 'Loves live snare rings, upright bass plucks, and real brass breathing in the room.',
    accentColorHint: '#D97706',
    rigDelta: { bass: 0.1, mid: 0.3, treble: -0.05 },
    finishHint: 'matte',
  },
];

export const MUSE_BACKENDS: MuseBackendDescriptor[] = [
  {
    id: 'gemini',
    label: 'Gemini (Built-in Server Route)',
    shortLabel: 'Gemini',
    envVar: 'GEMINI_API_KEY',
    requiresServerKey: true,
    phonePlanVerdict: 'tiny-data-api',
    phonePlanBadge: 'Phone Ready (~2 KB/msg)',
    phonePlanNote:
      'Runs on the server so phones do zero heavy AI lifting. Uses tiny JSON payloads (~2 KB per reaction) and works on Gemini’s free API tier — no separate mobile plan add-on needed.',
    summary:
      'Fast, low-latency Listener reactions powered by server-side Gemini (`gemini-4-hydrogen`). Zero keys ever stored in the browser.',
    setupSteps: [
      'Open your project Settings > Secrets panel (or your local `.env` file when running locally).',
      'Set `GEMINI_API_KEY` to your Gemini API key from Google AI Studio.',
      'Restart the server if running locally, then click "Verify Server Status" below.',
    ],
  },
  {
    id: 'openai',
    label: 'OpenAI (Server Proxy)',
    shortLabel: 'OpenAI',
    envVar: 'OPENAI_API_KEY',
    requiresServerKey: true,
    phonePlanVerdict: 'tiny-data-api',
    phonePlanBadge: 'Phone Ready (API Billing)',
    phonePlanNote:
      'Works cleanly from any phone browser (~2 KB per reaction), but note: ChatGPT Plus mobile subscriptions do NOT include OpenAI API access — requires a separate OpenAI API key.',
    summary:
      'Routes Listener persona reactions through `/api/muse/react` to OpenAI Chat Completions using your server environment variable.',
    setupSteps: [
      'Create an API key in your OpenAI platform dashboard (separate from ChatGPT Plus).',
      'Add `OPENAI_API_KEY=...` in Settings > Secrets or your local `.env` file (see `.env.example`).',
      'Click "Verify Server Status" — keys stay strictly on the server and never enter the browser.',
    ],
  },
  {
    id: 'anthropic',
    label: 'Anthropic Claude (Server Proxy)',
    shortLabel: 'Anthropic',
    envVar: 'ANTHROPIC_API_KEY',
    requiresServerKey: true,
    phonePlanVerdict: 'tiny-data-api',
    phonePlanBadge: 'Phone Ready (API Billing)',
    phonePlanNote:
      'Works from any phone browser (~2 KB per reaction), but Claude Pro mobile plans do NOT include Anthropic API credits — requires a separate Anthropic API key.',
    summary:
      'Routes Listener reactions through `/api/muse/react` to Anthropic Messages using your server-side `ANTHROPIC_API_KEY`.',
    setupSteps: [
      'Generate a key in the Anthropic Console (separate from Claude Pro).',
      'Add `ANTHROPIC_API_KEY=...` in Settings > Secrets or your local `.env` file (see `.env.example`).',
      'Click "Verify Server Status" to confirm the server sees your configured secret.',
    ],
  },
  {
    id: 'ollama',
    label: 'Local Ollama (Self-Hosted)',
    shortLabel: 'Ollama',
    envVar: 'OLLAMA_BASE_URL',
    requiresServerKey: true,
    phonePlanVerdict: 'desktop-lan-only',
    phonePlanBadge: 'Desktop / Home Wi-Fi Only',
    phonePlanNote:
      'Cannot run directly on a phone over cellular data unless bridged to a home PC running Ollama. On phones, switch to Offline Local Persona or Gemini.',
    summary:
      'Connects the server to your local Ollama daemon (e.g. `http://127.0.0.1:11434`) for 100% private local LLM Listener banter.',
    setupSteps: [
      'Install Ollama locally on a computer and pull a lightweight chat model (e.g. `ollama pull llama3.2`).',
      'Set `OLLAMA_BASE_URL=http://127.0.0.1:11434` (and optional `OLLAMA_MODEL=llama3.2`) in your local `.env`.',
      'Restart the local dev server and click "Verify Server Status".',
    ],
  },
  {
    id: 'local',
    label: 'Offline Local Persona Engine',
    shortLabel: 'Offline',
    envVar: null,
    requiresServerKey: false,
    phonePlanVerdict: 'works-offline',
    phonePlanBadge: 'Any Phone Plan · $0 · Offline',
    phonePlanNote:
      'Best choice for phones on tight data/AI plans: runs 100% on-device with zero cellular API calls, zero subscriptions, and still honors your synced Google Drive MOOK MBTI & bias definitions.',
    summary:
      'Instant zero-key local persona engine built into the player. Uses your Listener’s MBTI, active biases (including MOOK sync), and live bass/mid/treble energy.',
    setupSteps: [
      'No API keys, paid plans, or network calls needed — works immediately on phones and desktops.',
      'Sync your Google Drive "MOOK" folder once on Wi-Fi to cache your custom MBTI & bias classifications for offline phone sessions.',
    ],
  },
];

export const CUSTOMIZATION_TIPS: CustomizationTip[] = [
  {
    id: 'tip-bass-vs-treble',
    category: 'Rig Tuning',
    title: 'Split Bass Stance vs. Treble Spark',
    body: 'Keep Bass Gain around 1.3–1.6 for punchy knee bounce or vehicle hydraulics, and dial Treble Gain to 1.2+ so hi-hats drive upper-body arms, visor shimmer, and halo pulses without shaking the floor.',
  },
  {
    id: 'tip-eq-pairing',
    category: 'Rig Tuning',
    title: 'Link Your Calibration Rig to Live EQ',
    body: 'Boosting 32–125 Hz in the Calibration EQ directly amplifies your avatar’s low-end kinematics in real time. Try "Bass Boost" for Beat Vehicles or "Vocal" / "Studio Warm" for Humanoid grooves.',
  },
  {
    id: 'tip-vrm-import',
    category: '3D Imports',
    title: 'Free Open-Source `.vrm` & `.glb` Avatar Creators',
    body: 'Drop any `.vrm`, `.glb`, or `.gltf` file exported from free tools like VRoid Studio, Open3D / CharacterStudio, MakeHuman, or Blender. Models are auto-scaled and grounded to the stage floor automatically.',
  },
  {
    id: 'tip-mbti-bias',
    category: 'MBTI & Biases',
    title: 'Roll Biases to Autofill Persona + Look',
    body: 'Pick an MBTI type, roll 2–3 random bias filters, then hit "Autofill Persona & Appearance". Biases shift both how stubborn your Listener is about genres and its 3D finish, accent color, and stem balance.',
  },
  {
    id: 'tip-safeword',
    category: 'MBTI & Biases',
    title: 'Set a Room Safeword Before Going Live',
    body: 'Because your Listener is instructed not to flatter or blindly obey you, typing your configured safeword in the Parti Lounge immediately pauses character mode and mutes commentary until you resume.',
  },
];

const USER_AVATAR_STORAGE_KEY = 'cloudplay_parti_user_avatar_v1';
const SINGLE_MUSE_STORAGE_KEY = 'cloudplay_parti_single_muse_v1';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function rollRandomBiases(
  count = 3,
  excludeIds: string[] = [],
  extraBiases: MuseBiasFilter[] = []
): string[] {
  const combined = [...extraBiases, ...MUSE_BIAS_POOL];
  const pool = combined.filter((b) => !excludeIds.includes(b.id));
  const copy = [...(pool.length >= count ? pool : combined)];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, count).map((b) => b.id);
}

export function getBiasObjects(
  ids: string[],
  extraBiases: MuseBiasFilter[] = []
): MuseBiasFilter[] {
  const map = new Map<string, MuseBiasFilter>();
  for (const b of MUSE_BIAS_POOL) map.set(b.id, b);
  for (const b of extraBiases) map.set(b.id, b);
  return ids.map((id) => map.get(id)).filter((b): b is MuseBiasFilter => Boolean(b));
}

/**
 * Autofills a Single Muse's persona, music stance, 3D appearance, and bass/mid/treble rig
 * directly from its MBTI type + active random bias filters (honoring synced Google Drive MOOK overrides).
 */
export function autofillMuseFromMbtiAndBiases(
  mbti: MbtiType,
  biasIds: string[],
  existing?: Partial<SingleMuseConfig>,
  mookContext?: {
    mbtiOverrides?: Partial<Record<MbtiType, { archetype?: string; musicStance: string }>>;
    extraBiases?: MuseBiasFilter[];
  }
): SingleMuseConfig {
  const profile = MBTI_PROFILES[mbti];
  const mookOverride = mookContext?.mbtiOverrides?.[mbti];
  const biases = getBiasObjects(biasIds, mookContext?.extraBiases ?? []);

  let bassGain = profile.rig.bassGain;
  let midGain = profile.rig.midGain;
  let trebleGain = profile.rig.trebleGain;
  let formFactor: AvatarFormFactor = profile.defaultForm;
  let accentColor = profile.accentColor;
  let finish: AvatarFinish = profile.finish;
  let accentStyle: AvatarAccentStyle = profile.accentStyle;

  biases.forEach((b, idx) => {
    bassGain += b.rigDelta.bass ?? 0;
    midGain += b.rigDelta.mid ?? 0;
    trebleGain += b.rigDelta.treble ?? 0;
    if (idx === 0) {
      accentColor = b.accentColorHint;
    }
    if (b.formHint && idx === 0) {
      formFactor = b.formHint;
    }
    if (b.finishHint) {
      finish = b.finishHint;
    }
    if (b.accentStyleHint && idx <= 1) {
      accentStyle = b.accentStyleHint;
    }
  });

  const baseStance = mookOverride?.musicStance || profile.musicStance;
  const biasSummary =
    biases.length > 0
      ? ` Bias lenses: ${biases.map((b) => b.label).join(' · ')}.`
      : '';

  const mbtiIdx = Math.max(0, MBTI_LIST.indexOf(mbti));
  const autoSkin = HUMAN_SKIN_TONES[(mbtiIdx + biases.length) % HUMAN_SKIN_TONES.length].hex;
  const autoHair = HUMAN_HAIR_COLORS[(mbtiIdx * 2 + 1) % HUMAN_HAIR_COLORS.length].hex;
  const autoHairStyle = HUMAN_HAIR_STYLES[(mbtiIdx + biases.length) % HUMAN_HAIR_STYLES.length].id;

  return {
    id: 'primary-muse',
    enabled: existing?.enabled ?? true,
    name: profile.defaultName,
    handle: profile.defaultHandle,
    mbti,
    archetype: mookOverride?.archetype || profile.archetype,
    biases: biases.map((b) => b.id),
    musicStance: `${baseStance}${biasSummary}`,
    appearance: {
      formFactor,
      primaryColor: profile.primaryColor,
      secondaryColor: profile.secondaryColor,
      accentColor,
      skinTone: existing?.appearance?.skinTone ?? autoSkin,
      hairColor: existing?.appearance?.hairColor ?? autoHair,
      hairStyle: existing?.appearance?.hairStyle ?? autoHairStyle,
      inkOutline: existing?.appearance?.inkOutline ?? true,
      finish,
      accentStyle,
      proportionScale: formFactor === 'vehicle' ? 1.02 : 1.0,
      customModelName: existing?.appearance?.customModelName ?? null,
      customModelId: existing?.appearance?.customModelId ?? null,
    },
    rig: {
      bassGain: Number(clamp(bassGain, 0.35, 2.0).toFixed(2)),
      midGain: Number(clamp(midGain, 0.35, 2.0).toFixed(2)),
      trebleGain: Number(clamp(trebleGain, 0.35, 2.0).toFixed(2)),
      linkedEqPreset: profile.rig.linkedEqPreset,
    },
    backend: existing?.backend ?? 'gemini',
    ollamaBaseUrl: existing?.ollamaBaseUrl ?? DEFAULT_OLLAMA_BASE_URL,
    ollamaModel: existing?.ollamaModel ?? '',
    safeword: existing?.safeword ?? 'soundcheck',
    safewordTripped: false,
    autoReactOnTrackChange: existing?.autoReactOnTrackChange ?? true,
    phoneLiteMode: existing?.phoneLiteMode ?? false,
  };
}

export function getDefaultUserAvatarConfig(): UserAvatarConfig {
  return {
    displayName: 'You',
    appearance: {
      formFactor: 'humanoid',
      primaryColor: '#C47F1E',
      secondaryColor: '#E2DCD0',
      accentColor: '#7A2029',
      skinTone: '#7B4E34',
      hairColor: '#181414',
      hairStyle: 'curls',
      inkOutline: true,
      finish: 'matte',
      accentStyle: 'headphones',
      proportionScale: 1.0,
      customModelName: null,
    },
    rig: {
      bassGain: 1.3,
      midGain: 1.15,
      trebleGain: 1.25,
      linkedEqPreset: 'warm',
    },
  };
}

export function loadUserAvatarConfig(): UserAvatarConfig {
  try {
    const raw = localStorage.getItem(USER_AVATAR_STORAGE_KEY);
    if (!raw) return getDefaultUserAvatarConfig();
    const parsed = JSON.parse(raw) as Partial<UserAvatarConfig>;
    const def = getDefaultUserAvatarConfig();
    return {
      displayName: typeof parsed.displayName === 'string' && parsed.displayName.trim()
        ? parsed.displayName.trim().slice(0, 32)
        : def.displayName,
      bio: typeof parsed.bio === 'string' ? parsed.bio.slice(0, 140) : '',
      appearance: {
        ...def.appearance,
        ...(parsed.appearance ?? {}),
        customModelName:
          typeof parsed.appearance?.customModelName === 'string' && parsed.appearance.customModelName.trim()
            ? parsed.appearance.customModelName.trim()
            : null,
        customModelId:
          typeof parsed.appearance?.customModelId === 'string' && parsed.appearance.customModelId.trim()
            ? parsed.appearance.customModelId.trim()
            : null,
      },
      rig: {
        ...def.rig,
        ...(parsed.rig ?? {}),
      },
    };
  } catch {
    return getDefaultUserAvatarConfig();
  }
}

export function saveUserAvatarConfig(config: UserAvatarConfig): void {
  try {
    localStorage.setItem(USER_AVATAR_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // ignore quota errors
  }
}

export function loadSingleMuseConfig(): SingleMuseConfig {
  try {
    const raw = localStorage.getItem(SINGLE_MUSE_STORAGE_KEY);
    if (!raw) {
      return autofillMuseFromMbtiAndBiases('INTP', ['vinyl-warmth', 'dub-echo-addict', 'pop-hook-skeptic']);
    }
    const parsed = JSON.parse(raw) as Partial<SingleMuseConfig>;
    const mbti: MbtiType =
      parsed.mbti && parsed.mbti in MBTI_PROFILES ? parsed.mbti : 'INTP';
    const base = autofillMuseFromMbtiAndBiases(
      mbti,
      Array.isArray(parsed.biases) ? parsed.biases.filter((x): x is string => typeof x === 'string') : ['vinyl-warmth', 'dub-echo-addict']
    );
    return {
      ...base,
      ...parsed,
      id: 'primary-muse',
      mbti,
      appearance: {
        ...base.appearance,
        ...(parsed.appearance ?? {}),
        customModelName:
          typeof parsed.appearance?.customModelName === 'string' && parsed.appearance.customModelName.trim()
            ? parsed.appearance.customModelName.trim()
            : null,
        customModelId:
          typeof parsed.appearance?.customModelId === 'string' && parsed.appearance.customModelId.trim()
            ? parsed.appearance.customModelId.trim()
            : null,
      },
      rig: {
        ...base.rig,
        ...(parsed.rig ?? {}),
      },
      ollamaBaseUrl:
        typeof parsed.ollamaBaseUrl === 'string' && /^https?:\/\//i.test(parsed.ollamaBaseUrl.trim())
          ? parsed.ollamaBaseUrl.trim().replace(/\/+$/, '')
          : DEFAULT_OLLAMA_BASE_URL,
      ollamaModel:
        typeof parsed.ollamaModel === 'string' ? parsed.ollamaModel.trim().slice(0, 120) : '',
      safeword:
        typeof parsed.safeword === 'string' && parsed.safeword.trim()
          ? parsed.safeword.trim().slice(0, 32)
          : 'soundcheck',
    };
  } catch {
    return autofillMuseFromMbtiAndBiases('INTP', ['vinyl-warmth', 'dub-echo-addict', 'pop-hook-skeptic']);
  }
}

export function saveSingleMuseConfig(config: SingleMuseConfig): void {
  try {
    localStorage.setItem(SINGLE_MUSE_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // ignore quota errors
  }
}

export function checkSafewordTrigger(text: string, safeword: string): boolean {
  const cleanWord = safeword.trim().toLowerCase();
  if (!cleanWord) return false;
  return text.trim().toLowerCase().includes(cleanWord);
}

/**
 * Deterministic offline persona engine (only used when backend === 'local').
 */
export function buildLocalMuseReaction(params: {
  muse: SingleMuseConfig;
  trackTitle: string;
  trackArtist: string;
  trackGenre?: string;
  bpm?: number | null;
  energy: { bass: number; mid: number; treble: number };
  userPrompt?: string;
  extraBiases?: MuseBiasFilter[];
}): MuseReactionResult {
  const { muse, trackTitle, trackArtist, trackGenre = '', bpm, energy, userPrompt = '', extraBiases = [] } = params;

  if (muse.safewordTripped || (userPrompt && checkSafewordTrigger(userPrompt, muse.safeword))) {
    return {
      reaction: `Safeword "${muse.safeword}" acknowledged. Stepping out of character and muting commentary until you clear it.`,
      mood: 'paused',
      vibeScore: 50,
      counterTrackIdea: '',
      backendUsed: 'local',
      safewordTriggered: true,
      timestamp: Date.now(),
    };
  }

  const profile = MBTI_PROFILES[muse.mbti];
  const biases = getBiasObjects(muse.biases, extraBiases);
  const genreLower = `${trackGenre} ${trackTitle} ${trackArtist}`.toLowerCase();

  let score = 62;
  const matchedLike = profile.likes.find((l) => genreLower.includes(l.split(' ')[0]));
  if (matchedLike) score += 20;

  if (muse.biases.includes('bpm-ceiling-135') && bpm && bpm > 135) {
    score -= 22;
  }
  if (muse.biases.includes('sub-bass-architect') && energy.bass > 0.55) {
    score += 14;
  }
  if (muse.biases.includes('pop-hook-skeptic') && genreLower.includes('pop')) {
    score -= 18;
  }
  if (muse.biases.includes('vinyl-warmth') && energy.treble > 0.72) {
    score -= 10;
  }

  // Deterministic slight jitter from title so consecutive tracks feel alive
  let hash = 0;
  for (let i = 0; i < trackTitle.length; i++) {
    hash = (hash * 31 + trackTitle.charCodeAt(i)) % 17;
  }
  score = clamp(Math.round(score + (hash - 8)), 18, 97);

  const primaryBias = biases[0];
  const mood: MuseReactionResult['mood'] =
    score >= 82
      ? 'hyped'
      : score >= 68
        ? 'inspired'
        : score >= 52
          ? 'absorbed'
          : score >= 38
            ? 'skeptical'
            : 'unimpressed';

  const trackLabel = trackTitle ? `"${trackTitle}"` : 'the current silence';
  let reaction = '';

  if (userPrompt.trim()) {
    reaction =
      score >= 65
        ? `Not just nodding along because you asked — ${trackLabel} actually earns its pocket (${muse.mbti} check passed). ${primaryBias ? `My ${primaryBias.shortTag} lens approves.` : ''}`
        : `I hear your pitch, but as an ${muse.mbti} (${muse.archetype || profile.archetype}) I’m not sold on ${trackLabel}. ${primaryBias ? `${primaryBias.label} says we can dig deeper.` : 'Needs stronger tension.'}`;
  } else if (score >= 80) {
    reaction = `${trackLabel} by ${trackArtist || 'this artist'} hits my ${muse.mbti} sweet spot — ${energy.bass > 0.5 ? 'low-end weight feels dialed' : 'textures are breathing nicely'}. ${primaryBias ? `Total ${primaryBias.shortTag} win.` : ''}`;
  } else if (score >= 55) {
    reaction = `${trackLabel} has intriguing moments, though my ${muse.mbti} filter wants more risk in the arrangement. ${primaryBias ? `(${primaryBias.label} watching closely.)` : ''}`;
  } else {
    reaction = `Honestly? ${trackLabel} feels a bit safe for my taste. ${primaryBias ? `${primaryBias.label} is itching for a sharp pivot` : `My ${muse.mbti} instincts want a bolder cut`} next.`;
  }

  const counterGenre = profile.likes[hash % profile.likes.length];
  const counterTrackIdea = `${counterGenre} cut with stronger ${energy.bass < 0.35 ? 'sub-bass anchor' : 'textural twist'}`;

  return {
    reaction: reaction.trim(),
    mood,
    vibeScore: score,
    counterTrackIdea,
    backendUsed: 'local',
    timestamp: Date.now(),
  };
}

export function normalizeOllamaBaseUrl(raw?: string): string {
  const cleaned = (raw ?? '').trim().replace(/\/+$/, '');
  if (/^https?:\/\/.+/i.test(cleaned)) return cleaned;
  return DEFAULT_OLLAMA_BASE_URL;
}

export function formatOllamaModelSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  const gb = bytes / (1024 * 1024 * 1024);
  if (gb >= 1) return `${gb.toFixed(1)} GB`;
  const mb = bytes / (1024 * 1024);
  return `${Math.round(mb)} MB`;
}

function parseLooseJsonObject(raw: string): Record<string, unknown> {
  const trimmed = raw.trim();
  try {
    return JSON.parse(trimmed) as Record<string, unknown>;
  } catch {
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(trimmed.slice(start, end + 1)) as Record<string, unknown>;
      } catch {
        return {};
      }
    }
    return {};
  }
}

function parseOllamaTagsPayload(payload: unknown): OllamaModelInfo[] {
  if (!payload || typeof payload !== 'object') return [];
  const rawModels = (payload as { models?: unknown }).models;
  if (!Array.isArray(rawModels)) return [];
  return rawModels
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => {
      const details =
        item.details && typeof item.details === 'object'
          ? (item.details as Record<string, unknown>)
          : {};
      return {
        name: typeof item.name === 'string' ? item.name.trim() : '',
        size: typeof item.size === 'number' ? item.size : 0,
        parameterSize:
          typeof details.parameter_size === 'string' ? details.parameter_size : undefined,
        family: typeof details.family === 'string' ? details.family : undefined,
        modifiedAt: typeof item.modified_at === 'string' ? item.modified_at : undefined,
      };
    })
    .filter((m) => Boolean(m.name));
}

/**
 * Auto-detects a running Ollama daemon and fetches its installed models.
 * Order:
 * 1. Native Rust backend in Tauri desktop app (no CORS/WebView2 issues)
 * 2. Direct browser fetch to local Ollama (works on localhost or with OLLAMA_ORIGINS=*)
 * 3. Express server /api/muse/ollama/models when OLLAMA_BASE_URL is configured on the server
 */
export async function detectOllamaConnection(
  baseUrlInput?: string
): Promise<OllamaConnectionResult> {
  const baseUrl = normalizeOllamaBaseUrl(baseUrlInput);

  // 1. Tauri native desktop transport (preferred on Windows EXE — zero CORS blocks)
  if (isRunningInTauri()) {
    const nativeRes = await detectNativeOllamaModels(baseUrl);
    if (nativeRes) {
      if (nativeRes.connected) {
        return {
          connected: true,
          baseUrl: nativeRes.baseUrl,
          models: nativeRes.models,
          transport: 'tauri',
        };
      }
      // Fall through to direct fetch just in case
    }
  }

  // 2. Direct local browser fetch (works when Ollama allows origin or on localhost)
  const urlsToTry = [baseUrl];
  if (baseUrl === DEFAULT_OLLAMA_BASE_URL) {
    urlsToTry.push('http://localhost:11434');
  }
  for (const candidate of urlsToTry) {
    const controller = new AbortController();
    const timer = typeof window !== 'undefined' ? window.setTimeout(() => controller.abort(), 3200) : null;
    try {
      const res = await fetch(`${candidate}/api/tags`, {
        method: 'GET',
        signal: controller.signal,
      });
      if (res.ok) {
        const json = await res.json().catch(() => ({}));
        return {
          connected: true,
          baseUrl: candidate,
          models: parseOllamaTagsPayload(json),
          transport: 'direct',
        };
      }
    } catch {
      // Blocked by CORS, mixed content, or Ollama offline — try next transport
    } finally {
      if (timer !== null) window.clearTimeout(timer);
    }
  }

  // 3. Express server proxy route (when running web studio with OLLAMA_BASE_URL configured)
  if (!isRunningInTauri()) {
    const controller = new AbortController();
    const timer = typeof window !== 'undefined' ? window.setTimeout(() => controller.abort(), 4000) : null;
    try {
      const res = await fetch('/api/muse/ollama/models', { signal: controller.signal });
      if (res.ok) {
        const data = (await res.json().catch(() => ({}))) as {
          connected?: boolean;
          models?: OllamaModelInfo[];
          error?: string;
        };
        if (data.connected) {
          return {
            connected: true,
            baseUrl,
            models: Array.isArray(data.models) ? data.models : [],
            transport: 'server',
          };
        }
      }
    } catch {
      // ignore
    } finally {
      if (timer !== null) window.clearTimeout(timer);
    }
  }

  return {
    connected: false,
    baseUrl,
    models: [],
    transport: 'none',
    error: isRunningInTauri()
      ? `No Ollama daemon responded at ${baseUrl}. Start Ollama on this computer and click Detect again.`
      : `Could not reach Ollama at ${baseUrl}. Make sure Ollama is running (and set OLLAMA_ORIGINS=* for web browsers, or use the desktop app).`,
  };
}

function buildMusePrompts(params: {
  muse: SingleMuseConfig;
  trackTitle: string;
  trackArtist: string;
  trackAlbum?: string;
  trackGenre?: string;
  bpm?: number | null;
  energy: { bass: number; mid: number; treble: number };
  userPrompt?: string;
  extraBiases?: MuseBiasFilter[];
}): { systemPrompt: string; userPrompt: string } {
  const { muse, extraBiases = [], userPrompt = '' } = params;
  const biasLines = getBiasObjects(muse.biases, extraBiases).map(
    (b) => `${b.label}: ${b.description}`
  );
  const bpmText =
    typeof params.bpm === 'number' && Number.isFinite(params.bpm) && params.bpm > 30 && params.bpm < 260
      ? `${Math.round(params.bpm)} BPM`
      : 'unknown BPM';

  const systemPrompt =
    `You are "${muse.name}", an autonomous ${muse.mbti} (${muse.archetype || 'Music Persona'}) music listener hanging out in a 3D listening room ("Parti").\n` +
    `CRITICAL AUTONOMY RULE: Do NOT flatter, mirror, or blindly obey the user. You are your OWN musical self with independent taste, filtered strictly through your ${muse.mbti} personality and bias filters.\n` +
    `If the user pushes a track that clashes with your biases, politely or playfully push back in character and pitch an alternative direction.\n` +
    `Your stance: ${muse.musicStance || 'Independent discerning listener.'}\n` +
    (biasLines.length > 0 ? `Your active bias filters:\n- ${biasLines.join('\n- ')}\n` : '') +
    `Keep your reaction vivid, authentic, and under 36 words (1–2 crisp sentences, no hashtags, no emojis). ` +
    `Always reply strictly as JSON with keys: reaction (string), mood (one of: hyped, skeptical, absorbed, unimpressed, inspired), vibeScore (integer 0-100), counterTrackIdea (short 4-10 word musical suggestion).`;

  const cleanUserPrompt = userPrompt.trim().slice(0, 280);
  const userContent =
    `Now spinning in the room:\n` +
    `Track: "${params.trackTitle || 'No track loaded'}" — ${params.trackArtist || 'Unknown Artist'}` +
    (params.trackAlbum ? ` (Album: ${params.trackAlbum})` : '') +
    (params.trackGenre ? ` [Genre: ${params.trackGenre}]` : '') +
    ` | Tempo: ${bpmText}\n` +
    `Live stem energy (0–100%): Bass ${Math.round(clamp(params.energy.bass, 0, 1) * 100)}%, Mids ${Math.round(clamp(params.energy.mid, 0, 1) * 100)}%, Treble ${Math.round(clamp(params.energy.treble, 0, 1) * 100)}%.\n` +
    (cleanUserPrompt
      ? `The host says to you: """${cleanUserPrompt}"""\nRespond honestly from your own ${muse.mbti} + bias perspective.`
      : `Give your unfiltered live reaction to what is playing right now.`);

  return { systemPrompt, userPrompt: userContent };
}

function normalizeParsedReaction(
  parsed: Record<string, unknown>,
  backendUsed: MuseBackendId
): MuseReactionResult {
  const allowedMoods = new Set(['hyped', 'skeptical', 'absorbed', 'unimpressed', 'inspired', 'paused']);
  const rawMood = typeof parsed.mood === 'string' ? parsed.mood.trim().toLowerCase() : 'absorbed';
  const mood = (allowedMoods.has(rawMood) ? rawMood : 'absorbed') as MuseReactionResult['mood'];
  const vibeNum = Number(parsed.vibeScore);
  const vibeScore = Number.isFinite(vibeNum) ? clamp(Math.round(vibeNum), 0, 100) : 65;
  const reaction =
    typeof parsed.reaction === 'string' && parsed.reaction.trim()
      ? parsed.reaction.trim().slice(0, 260)
      : 'Listening closely through my own lens — interesting groove.';
  const counterTrackIdea =
    typeof parsed.counterTrackIdea === 'string' ? parsed.counterTrackIdea.trim().slice(0, 120) : '';
  return {
    reaction,
    mood,
    vibeScore,
    counterTrackIdea,
    backendUsed,
    safewordTriggered: false,
    timestamp: Date.now(),
  };
}

export async function fetchMuseBackendStatus(): Promise<MuseBackendStatusResponse> {
  const controller = new AbortController();
  const timer = typeof window !== 'undefined' ? window.setTimeout(() => controller.abort(), 4000) : null;
  try {
    const res = await fetch('/api/muse/status', { signal: controller.signal });
    if (!res.ok) {
      throw new Error('Could not read server AI backend status.');
    }
    return (await res.json()) as MuseBackendStatusResponse;
  } finally {
    if (timer !== null) window.clearTimeout(timer);
  }
}

export async function requestMuseReaction(params: {
  muse: SingleMuseConfig;
  trackTitle: string;
  trackArtist: string;
  trackAlbum?: string;
  trackGenre?: string;
  bpm?: number | null;
  energy: { bass: number; mid: number; treble: number };
  userPrompt?: string;
  extraBiases?: MuseBiasFilter[];
}): Promise<MuseReactionResult> {
  const { muse, userPrompt = '', extraBiases = [] } = params;

  if (muse.safewordTripped || (userPrompt && checkSafewordTrigger(userPrompt, muse.safeword))) {
    return {
      reaction: `Safeword "${muse.safeword}" active. Listener paused out-of-character until resumed.`,
      mood: 'paused',
      vibeScore: 50,
      counterTrackIdea: '',
      backendUsed: muse.backend,
      safewordTriggered: true,
      timestamp: Date.now(),
    };
  }

  if (muse.backend === 'local') {
    return buildLocalMuseReaction(params);
  }

  // Dedicated Local Ollama execution path: works natively in Windows desktop EXE,
  // directly from browser when reachable, or via Express server proxy.
  if (muse.backend === 'ollama') {
    const baseUrl = normalizeOllamaBaseUrl(muse.ollamaBaseUrl);
    let selectedModel = (muse.ollamaModel ?? '').trim();

    if (!selectedModel) {
      const detected = await detectOllamaConnection(baseUrl);
      if (detected.connected && detected.models.length > 0) {
        selectedModel = detected.models[0].name;
      } else {
        selectedModel = 'llama3.2';
      }
    }

    const { systemPrompt, userPrompt: userContent } = buildMusePrompts(params);

    // 1. Native Tauri Rust bridge (zero CORS/WebView2 blockers)
    if (isRunningInTauri()) {
      const nativeContent = await chatNativeOllama({
        baseUrl,
        model: selectedModel,
        systemPrompt,
        userPrompt: userContent,
      });
      if (nativeContent !== null) {
        return normalizeParsedReaction(parseLooseJsonObject(nativeContent), 'ollama');
      }
    }

    // 2. Direct browser fetch to local Ollama
    try {
      const controller = new AbortController();
      const timer = typeof window !== 'undefined' ? window.setTimeout(() => controller.abort(), 30000) : null;
      try {
        const directRes = await fetch(`${baseUrl}/api/chat`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: selectedModel,
            stream: false,
            format: 'json',
            messages: [
              { role: 'system', content: systemPrompt },
              { role: 'user', content: userContent },
            ],
          }),
          signal: controller.signal,
        });
        if (directRes.ok) {
          const directJson = (await directRes.json().catch(() => ({}))) as {
            message?: { content?: string };
          };
          return normalizeParsedReaction(
            parseLooseJsonObject(directJson.message?.content ?? '{}'),
            'ollama'
          );
        }
        if (directRes.status === 404) {
          throw new Error(
            `Ollama model "${selectedModel}" was not found. Pick an installed model or run: ollama pull ${selectedModel}`
          );
        }
      } finally {
        if (timer !== null) window.clearTimeout(timer);
      }
    } catch (directErr) {
      if (directErr instanceof Error && directErr.message.includes('was not found')) {
        throw directErr;
      }
      // If running inside Tauri with no Express backend, surface a clear Ollama error immediately
      if (isRunningInTauri()) {
        throw new Error(
          `Could not reach local Ollama at ${baseUrl}. Make sure Ollama is running and "${selectedModel}" is installed.`
        );
      }
      // Otherwise fall through to Express /api/muse/react below
    }
  }

  const res = await fetch('/api/muse/react', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      backend: muse.backend,
      ollamaModel: muse.backend === 'ollama' ? (muse.ollamaModel ?? '').trim() : undefined,
      muse: {
        name: muse.name,
        handle: muse.handle,
        mbti: muse.mbti,
        archetype: muse.archetype,
        biases: getBiasObjects(muse.biases, extraBiases).map((b) => `${b.label}: ${b.description}`),
        musicStance: muse.musicStance,
        safeword: muse.safeword,
      },
      track: {
        title: params.trackTitle,
        artist: params.trackArtist,
        album: params.trackAlbum ?? '',
        genre: params.trackGenre ?? '',
        bpm: params.bpm ?? null,
      },
      energy: params.energy,
      userPrompt: userPrompt.slice(0, 280),
    }),
  });

  const data = (await res.json().catch(() => ({}))) as Partial<MuseReactionResult> & {
    error?: string;
    missingEnvVar?: string;
  };

  if (!res.ok) {
    const errMsg = data.error || `Listener backend (${muse.backend}) returned status ${res.status}.`;
    const err = new Error(errMsg) as Error & { missingEnvVar?: string };
    err.missingEnvVar = data.missingEnvVar;
    throw err;
  }

  return {
    reaction: typeof data.reaction === 'string' && data.reaction.trim()
      ? data.reaction.trim()
      : 'Listening closely and forming a verdict.',
    mood: data.mood ?? 'absorbed',
    vibeScore: typeof data.vibeScore === 'number' ? clamp(Math.round(data.vibeScore), 0, 100) : 65,
    counterTrackIdea: typeof data.counterTrackIdea === 'string' ? data.counterTrackIdea.trim() : '',
    backendUsed: muse.backend,
    safewordTriggered: Boolean(data.safewordTriggered),
    timestamp: Date.now(),
  };
}
