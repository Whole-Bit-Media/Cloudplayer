/**
 * Neuro-Chemical Instrumentation Profiles, Precursor Pathways & Reaction Matrix
 *
 * Synthesizes real-world amino acids, endogenous neurotransmitters, biosynthetic pathways,
 * and cross-reference reaction rules into interactive musical instrumentation profiles
 * placed in 3D Mix Proxy space (X: Psychedelic↔Conventional, Y: Ambience↔Contemporary,
 * Z: Instrumentation Layer & Chemical Valence).
 */

export type ChemCategory = 'amino' | 'neurotransmitter';

export type ChemClass =
  | 'nonpolar'
  | 'polar'
  | 'acidic'
  | 'basic'
  | 'catecholamine'
  | 'indolamine'
  | 'amino-nt'
  | 'peptide'
  | 'endocannabinoid'
  | 'purine'
  | 'gaseous';

export type InstrumentFamily =
  | 'drum-pulse'
  | 'sub-bass'
  | 'harmonic-pad'
  | 'melodic-lead'
  | 'fx-texture';

export type ReactionRelation =
  | 'DIRECT'
  | 'CHAIN'
  | 'SELF'
  | 'SYNERGY'
  | 'OPPOSE'
  | 'HOMOLOG'
  | 'NONE';

export interface AtomCounts {
  C?: number;
  H?: number;
  N?: number;
  O?: number;
  S?: number;
}

export interface InstrumentVoiceSpec {
  family: InstrumentFamily;
  roleLabel: string;
  waveform: OscillatorType;
  baseFreqHz: number;
  scaleOffsets: number[]; // semitones
  stepPattern: number[]; // 16-step velocity pattern (0..1)
  filterHz: number;
  bpmCenter: number;
  decaySec: number;
}

export interface ChemicalProfile {
  id: string;
  name: string;
  shortCode: string;
  formula: string;
  category: ChemCategory;
  chemClass: ChemClass;
  color: string;
  core7?: boolean;
  effect: 'excitatory' | 'inhibitory' | 'modulatory' | 'structural';
  atoms: AtomCounts;
  rGroupOrRoute: string;
  functions: string[];
  metaphors: string[];
  dramaticNote: string;
  precursorId?: string;
  /** Linked Mix Proxy Musical Gravitation Datapan domain ID */
  datapanDomainId: string;
  /** 3D position in musical-chemical spectrum: X (Psyche↔Conv), Y (Ambience↔Contemp), Z (Instrument Layer) */
  worldPos: [number, number, number];
  instrument: InstrumentVoiceSpec;
}

export interface BiosyntheticPathway {
  id: string;
  title: string;
  color: string;
  steps: Array<{
    compoundId?: string;
    name: string;
    formula: string;
    enzyme: string;
    note: string;
  }>;
  narrative: string;
}

export interface MixCompatibilityResult {
  compatible: boolean;
  relation: ReactionRelation;
  sameInstrumentFamily: boolean;
  affinityScore: number; // 0..100
  reason: string;
  morphTargetId?: string;
}

export const INSTRUMENT_FAMILY_META: Record<
  InstrumentFamily,
  { label: string; color: string; zBand: number; description: string }
> = {
  'drum-pulse': {
    label: 'Drum & Pulse',
    color: '#F59E0B',
    zBand: 1.4,
    description: 'Transient percussion, breakbeats, and kinetic drive',
  },
  'sub-bass': {
    label: 'Sub & Gate Bass',
    color: '#0891B2',
    zBand: -1.6,
    description: 'Low-end anchors, inhibitory gates, and dub pressure',
  },
  'harmonic-pad': {
    label: 'Harmonic Pad',
    color: '#7C3AED',
    zBand: -0.6,
    description: 'Ambient chords, warm swells, and emotional atmosphere',
  },
  'melodic-lead': {
    label: 'Melodic Signal',
    color: '#22C55E',
    zBand: 0.6,
    description: 'Arpeggios, lead hooks, and excitatory melodic motifs',
  },
  'fx-texture': {
    label: 'Diffusive Texture',
    color: '#94A3B8',
    zBand: 2.1,
    description: 'Air shimmer, retrograde delays, and experimental catalysts',
  },
};

export const CHEM_CLASS_COLORS: Record<ChemClass, string> = {
  nonpolar: '#64748B',
  polar: '#3B82F6',
  acidic: '#EF4444',
  basic: '#22C55E',
  catecholamine: '#F59E0B',
  indolamine: '#7C3AED',
  'amino-nt': '#0891B2',
  peptide: '#DB2777',
  endocannabinoid: '#16A34A',
  purine: '#2563EB',
  gaseous: '#94A3B8',
};

/**
 * Interactive Chemical & Instrumentation Profiles
 * Derived directly from the user's Neurochemistry Reference & Brain Sim data.
 */
export const CHEMICAL_PROFILES: ChemicalProfile[] = [
  // ─── CORE SEVEN + KEY NEUROTRANSMITTERS ───
  {
    id: 'dopamine',
    name: 'Dopamine',
    shortCode: 'DA',
    formula: 'C₈H₁₁NO₂',
    category: 'neurotransmitter',
    chemClass: 'catecholamine',
    color: '#F59E0B',
    core7: true,
    effect: 'excitatory',
    atoms: { C: 8, H: 11, N: 1, O: 2 },
    rGroupOrRoute: 'Tyrosine → L-DOPA → Dopamine',
    functions: ['Motivation (wanting)', 'Reward prediction', 'Novelty detection', 'Goal pursuit'],
    metaphors: ['Desire', 'Ambition', 'Pursuit', 'The Hunt'],
    dramaticNote:
      'The protagonist drive — forward momentum and syncopated anticipation that propels the beat.',
    precursorId: 'tyrosine',
    datapanDomainId: 'techno',
    worldPos: [0.05, 0.08, 1.35],
    instrument: {
      family: 'drum-pulse',
      roleLabel: 'Drive Pulse & Syncopated Kick',
      waveform: 'sawtooth',
      baseFreqHz: 110,
      scaleOffsets: [0, 3, 7, 10, 12],
      stepPattern: [1, 0, 0.4, 0, 0.85, 0, 0.5, 0.3, 1, 0, 0.4, 0, 0.85, 0.35, 0.6, 0],
      filterHz: 1450,
      bpmCenter: 132,
      decaySec: 0.16,
    },
  },
  {
    id: 'norepinephrine',
    name: 'Norepinephrine',
    shortCode: 'NE',
    formula: 'C₈H₁₁NO₃',
    category: 'neurotransmitter',
    chemClass: 'catecholamine',
    color: '#EA580C',
    core7: true,
    effect: 'excitatory',
    atoms: { C: 8, H: 11, N: 1, O: 3 },
    rGroupOrRoute: 'Tyrosine → Dopamine → Norepinephrine',
    functions: ['Vigilance', 'Sustained attention', 'Threat detection', 'Mobilization'],
    metaphors: ['Alarm', 'Urgency', 'Stakes Rising'],
    dramaticNote:
      'Sharp rhythmic transients and tight breakbeat snare bursts that snap focus to the present beat.',
    precursorId: 'dopamine',
    datapanDomainId: 'breakbeat',
    worldPos: [-0.62, -0.05, 1.65],
    instrument: {
      family: 'drum-pulse',
      roleLabel: 'Vigilance Breakbeat Snare',
      waveform: 'square',
      baseFreqHz: 196,
      scaleOffsets: [0, 2, 7, 9, 14],
      stepPattern: [0.9, 0, 0.6, 0.8, 0, 0.5, 0.9, 0, 0.7, 0.4, 1, 0, 0.5, 0.8, 0, 0.6],
      filterHz: 2400,
      bpmCenter: 138,
      decaySec: 0.11,
    },
  },
  {
    id: 'epinephrine',
    name: 'Epinephrine',
    shortCode: 'EPI',
    formula: 'C₉H₁₃NO₃',
    category: 'neurotransmitter',
    chemClass: 'catecholamine',
    color: '#F97316',
    effect: 'excitatory',
    atoms: { C: 9, H: 13, N: 1, O: 3 },
    rGroupOrRoute: 'Norepinephrine → Epinephrine (PNMT)',
    functions: ['Fight-or-flight', 'Immediate action readiness', 'Peak surge'],
    metaphors: ['Crisis', 'Climax', 'All-or-Nothing'],
    dramaticNote: 'High-velocity hardcore percussion climax — short, explosive, unforgettable.',
    precursorId: 'norepinephrine',
    datapanDomainId: 'hardcore',
    worldPos: [0.22, 0.15, 1.85],
    instrument: {
      family: 'drum-pulse',
      roleLabel: 'Peak Surge Percussion',
      waveform: 'sawtooth',
      baseFreqHz: 146.8,
      scaleOffsets: [0, 1, 5, 7, 12],
      stepPattern: [1, 0.7, 0.9, 0.6, 1, 0.7, 0.9, 0.8, 1, 0.7, 0.9, 0.6, 1, 0.8, 1, 0.9],
      filterHz: 3100,
      bpmCenter: 158,
      decaySec: 0.09,
    },
  },
  {
    id: 'serotonin',
    name: 'Serotonin',
    shortCode: '5-HT',
    formula: 'C₁₀H₁₂N₂O',
    category: 'neurotransmitter',
    chemClass: 'indolamine',
    color: '#7C3AED',
    core7: true,
    effect: 'inhibitory',
    atoms: { C: 10, H: 12, N: 2, O: 1 },
    rGroupOrRoute: 'Tryptophan → 5-HTP → Serotonin',
    functions: ['Mood regulation', 'Patience', 'Emotional stability', 'Harmony'],
    metaphors: ['Acceptance', 'Harmony', 'Equilibrium', 'Belonging'],
    dramaticNote:
      'Warm suspended chords that let the current bar breathe without rushing toward the next drop.',
    precursorId: 'tryptophan',
    datapanDomainId: 'soul',
    worldPos: [0.18, -0.56, -0.65],
    instrument: {
      family: 'harmonic-pad',
      roleLabel: 'Equilibrium Warm Chord Pad',
      waveform: 'triangle',
      baseFreqHz: 220,
      scaleOffsets: [0, 4, 7, 11, 14],
      stepPattern: [0.85, 0, 0, 0, 0.55, 0, 0, 0, 0.75, 0, 0, 0, 0.5, 0, 0.35, 0],
      filterHz: 980,
      bpmCenter: 96,
      decaySec: 0.65,
    },
  },
  {
    id: 'melatonin',
    name: 'Melatonin',
    shortCode: 'MEL',
    formula: 'C₁₃H₁₆N₂O₂',
    category: 'neurotransmitter',
    chemClass: 'indolamine',
    color: '#6366F1',
    effect: 'inhibitory',
    atoms: { C: 13, H: 16, N: 2, O: 2 },
    rGroupOrRoute: 'Tryptophan → Serotonin → Melatonin',
    functions: ['Circadian cycles', 'Sleep onset', 'Deep recovery'],
    metaphors: ['Cycles', 'Closure', 'Nocturne'],
    dramaticNote: 'Slow ambient wash and nocturnal chord drift anchored deep in the Ambience hemisphere.',
    precursorId: 'serotonin',
    datapanDomainId: 'trip-hop',
    worldPos: [-0.66, -0.34, -0.95],
    instrument: {
      family: 'harmonic-pad',
      roleLabel: 'Nocturnal Ambient Wash',
      waveform: 'sine',
      baseFreqHz: 164.8,
      scaleOffsets: [0, 3, 7, 10, 14],
      stepPattern: [0.7, 0, 0, 0, 0, 0, 0, 0, 0.65, 0, 0, 0, 0, 0, 0, 0],
      filterHz: 620,
      bpmCenter: 82,
      decaySec: 0.95,
    },
  },
  {
    id: 'glutamate',
    name: 'Glutamate',
    shortCode: 'GLU',
    formula: 'C₅H₉NO₄',
    category: 'neurotransmitter',
    chemClass: 'amino-nt',
    color: '#06B6D4',
    core7: true,
    effect: 'excitatory',
    atoms: { C: 5, H: 9, N: 1, O: 4 },
    rGroupOrRoute: 'Glutamine → Glutamate (direct excitatory NT)',
    functions: ['Primary excitatory signal', 'Learning (LTP)', 'Synaptic plasticity'],
    metaphors: ['Information', 'Revelation', 'Discovery', 'Signal'],
    dramaticNote:
      'Crystalline melodic arpeggio — the bright information carrier that sparks learning across the mix.',
    precursorId: 'glutamine',
    datapanDomainId: 'trance',
    worldPos: [-0.36, 0.02, 0.65],
    instrument: {
      family: 'melodic-lead',
      roleLabel: 'Excitatory Synth Arp Lead',
      waveform: 'sawtooth',
      baseFreqHz: 329.6,
      scaleOffsets: [0, 2, 4, 7, 9, 12],
      stepPattern: [0.9, 0.5, 0.75, 0, 0.85, 0.4, 0.9, 0.5, 0.8, 0, 0.7, 0.6, 0.95, 0.4, 0.8, 0],
      filterHz: 2600,
      bpmCenter: 136,
      decaySec: 0.18,
    },
  },
  {
    id: 'gaba',
    name: 'GABA',
    shortCode: 'GABA',
    formula: 'C₄H₉NO₂',
    category: 'neurotransmitter',
    chemClass: 'amino-nt',
    color: '#0891B2',
    core7: true,
    effect: 'inhibitory',
    atoms: { C: 4, H: 9, N: 1, O: 2 },
    rGroupOrRoute: 'Glutamate → GABA (GAD + Vitamin B6)',
    functions: ['Primary inhibitory brake', 'Gamma rhythm control', 'Calm focus'],
    metaphors: ['Restraint', 'Form', 'The Pause', 'Controlled Silence'],
    dramaticNote:
      'Deep sub-bass pocket and rhythmic gate — the architecture of silence that gives every beat its shape.',
    precursorId: 'glutamic-acid',
    datapanDomainId: 'house',
    worldPos: [-0.14, -0.18, -1.55],
    instrument: {
      family: 'sub-bass',
      roleLabel: 'Inhibitory Sub-Bass Pocket',
      waveform: 'sine',
      baseFreqHz: 55,
      scaleOffsets: [0, 0, 5, 7, 12],
      stepPattern: [0.95, 0, 0, 0.45, 0.85, 0, 0, 0.4, 0.95, 0, 0.35, 0, 0.8, 0, 0.5, 0],
      filterHz: 240,
      bpmCenter: 124,
      decaySec: 0.32,
    },
  },
  {
    id: 'endorphins',
    name: 'Endorphins',
    shortCode: 'END',
    formula: 'C₁₅₈H₂₅₁N₃₉O₄₆S',
    category: 'neurotransmitter',
    chemClass: 'peptide',
    color: '#DB2777',
    core7: true,
    effect: 'inhibitory',
    atoms: { C: 14, H: 20, N: 4, O: 5, S: 1 },
    rGroupOrRoute: 'POMC precursor → β-Endorphin',
    functions: ['Earned euphoria', 'Endurance', 'Social bonding', 'Transcendence'],
    metaphors: ['Triumph', 'Transcendence', 'Earned Release'],
    dramaticNote: 'Soaring euphoric anthem swell that blooms after sustained groove momentum.',
    datapanDomainId: 'disco',
    worldPos: [0.02, 0.28, -0.35],
    instrument: {
      family: 'harmonic-pad',
      roleLabel: 'Euphoric String & Brass Swell',
      waveform: 'sawtooth',
      baseFreqHz: 261.6,
      scaleOffsets: [0, 4, 7, 11, 16],
      stepPattern: [0.9, 0, 0, 0.4, 0, 0, 0.75, 0, 0.85, 0, 0, 0.4, 0.7, 0, 0, 0],
      filterHz: 1650,
      bpmCenter: 122,
      decaySec: 0.52,
    },
  },
  {
    id: 'oxytocin',
    name: 'Oxytocin',
    shortCode: 'OT',
    formula: 'C₄₃H₆₆N₁₂O₁₂S₂',
    category: 'neurotransmitter',
    chemClass: 'peptide',
    color: '#EC4899',
    core7: true,
    effect: 'modulatory',
    atoms: { C: 12, H: 18, N: 4, O: 4, S: 2 },
    rGroupOrRoute: 'Hypothalamic PVN cyclic peptide',
    functions: ['Social bonding', 'Trust', 'Collective belonging'],
    metaphors: ['Alliance', 'Circle of Trust', 'Resonance'],
    dramaticNote: 'Collective warm harmonic voice that links multiuser rooms into shared resonance.',
    precursorId: 'cysteine',
    datapanDomainId: 'funk',
    worldPos: [0.74, -0.22, -0.45],
    instrument: {
      family: 'harmonic-pad',
      roleLabel: 'Warm Collective Chord Organ',
      waveform: 'triangle',
      baseFreqHz: 246.9,
      scaleOffsets: [0, 3, 7, 10, 14],
      stepPattern: [0.8, 0, 0.45, 0, 0, 0.6, 0, 0.4, 0.85, 0, 0, 0.5, 0.65, 0, 0.4, 0],
      filterHz: 1320,
      bpmCenter: 112,
      decaySec: 0.42,
    },
  },
  {
    id: 'anandamide',
    name: 'Anandamide',
    shortCode: 'AEA',
    formula: 'C₂₂H₃₇NO₂',
    category: 'neurotransmitter',
    chemClass: 'endocannabinoid',
    color: '#16A34A',
    effect: 'modulatory',
    atoms: { C: 11, H: 16, N: 1, O: 2 },
    rGroupOrRoute: 'Membrane phospholipid on-demand (NAPE-PLD)',
    functions: ['Present-moment bliss', 'Retrograde modulation', 'Fear extinction'],
    metaphors: ['Contentment', 'Freedom', 'Here & Now'],
    dramaticNote: 'Deep dub bassline and warm retrograde echo — slows time and softens harsh edges.',
    datapanDomainId: 'dub',
    worldPos: [0.46, 0.44, -1.45],
    instrument: {
      family: 'sub-bass',
      roleLabel: 'Dub Sub-Bass & Retrograde Echo',
      waveform: 'triangle',
      baseFreqHz: 65.4,
      scaleOffsets: [0, 3, 5, 7, 10],
      stepPattern: [0.95, 0, 0, 0.6, 0, 0, 0.8, 0, 0, 0.5, 0.9, 0, 0, 0.45, 0, 0],
      filterHz: 360,
      bpmCenter: 132,
      decaySec: 0.44,
    },
  },
  {
    id: 'adenosine',
    name: 'Adenosine',
    shortCode: 'ADO',
    formula: 'C₁₀H₁₃N₅O₄',
    category: 'neurotransmitter',
    chemClass: 'purine',
    color: '#2563EB',
    effect: 'inhibitory',
    atoms: { C: 10, H: 13, N: 5, O: 4 },
    rGroupOrRoute: 'ATP → ADP → AMP → Adenosine',
    functions: ['Time-pressure dampening', 'Rest signaling', 'Excitability brake'],
    metaphors: ['Entropy', 'Gravity', 'Slow Closing'],
    dramaticNote: 'Half-time sub-drone pulse that grounds high-tempo stems with deep gravitational weight.',
    datapanDomainId: 'acid-jazz',
    worldPos: [-0.36, -0.34, -1.85],
    instrument: {
      family: 'sub-bass',
      roleLabel: 'Gravitational Half-Time Sub',
      waveform: 'sine',
      baseFreqHz: 49,
      scaleOffsets: [0, 2, 5, 7],
      stepPattern: [0.9, 0, 0, 0, 0, 0, 0.55, 0, 0.85, 0, 0, 0, 0, 0, 0.4, 0],
      filterHz: 210,
      bpmCenter: 102,
      decaySec: 0.58,
    },
  },
  {
    id: 'atp',
    name: 'ATP',
    shortCode: 'ATP',
    formula: 'C₁₀H₁₆N₅O₁₃P₃',
    category: 'neurotransmitter',
    chemClass: 'purine',
    color: '#3B82F6',
    effect: 'excitatory',
    atoms: { C: 10, H: 14, N: 5, O: 9 },
    rGroupOrRoute: 'Cellular energy currency & co-transmitter',
    functions: ['Agency fuel', 'Co-transmitter spark', 'Rapid signaling'],
    metaphors: ['Fuel', 'Readiness', 'Kinetic Spark'],
    dramaticNote: 'Crisp hi-hat clockwork and kinetic transient fuel energizing every neighboring cluster.',
    datapanDomainId: 'jungle',
    worldPos: [0.22, 0.56, 1.55],
    instrument: {
      family: 'drum-pulse',
      roleLabel: 'Kinetic Hi-Hat & Chop Fuel',
      waveform: 'square',
      baseFreqHz: 440,
      scaleOffsets: [0, 7, 12, 19],
      stepPattern: [0.8, 0.4, 0.7, 0.4, 0.9, 0.5, 0.7, 0.5, 0.8, 0.4, 0.9, 0.4, 0.85, 0.6, 0.95, 0.5],
      filterHz: 4200,
      bpmCenter: 164,
      decaySec: 0.06,
    },
  },
  {
    id: 'nitric-oxide',
    name: 'Nitric Oxide',
    shortCode: 'NO',
    formula: 'NO',
    category: 'neurotransmitter',
    chemClass: 'gaseous',
    color: '#94A3B8',
    effect: 'modulatory',
    atoms: { N: 1, O: 1 },
    rGroupOrRoute: 'Arginine → Nitric Oxide (nNOS)',
    functions: ['Free diffusion', 'Retrograde plasticity', 'Pathway opening'],
    metaphors: ['Permission', 'Open Door', 'Bridge Between Cells'],
    dramaticNote:
      'Uncontained atmospheric shimmer that diffuses across boundaries to bridge distant musical domains.',
    precursorId: 'arginine',
    datapanDomainId: 'noise',
    worldPos: [-0.88, -0.18, 2.15],
    instrument: {
      family: 'fx-texture',
      roleLabel: 'Diffusive Shimmer & Air Veil',
      waveform: 'sine',
      baseFreqHz: 523.25,
      scaleOffsets: [0, 7, 11, 14, 19],
      stepPattern: [0.6, 0, 0.35, 0, 0.5, 0, 0.45, 0, 0.7, 0, 0.3, 0, 0.55, 0, 0.4, 0.3],
      filterHz: 3600,
      bpmCenter: 120,
      decaySec: 0.48,
    },
  },

  // ─── KEY AMINO ACIDS (PRECURSORS & DIRECT SUBSTRATES) ───
  {
    id: 'tyrosine',
    name: 'Tyrosine',
    shortCode: 'TYR',
    formula: 'C₉H₁₁NO₃',
    category: 'amino',
    chemClass: 'polar',
    color: '#F59E0B',
    effect: 'modulatory',
    atoms: { C: 9, H: 11, N: 1, O: 3 },
    rGroupOrRoute: 'Phenol (-CH₂C₆H₄OH) → Root of Catecholamines',
    functions: ['Dopamine precursor', 'Rate-limiting drive seed', 'Action potential'],
    metaphors: ['Origin of Action', 'Latent Drive', 'Ignition Seed'],
    dramaticNote: 'Percussive groove seed that morphs into Dopamine & Norepinephrine on reaction.',
    precursorId: 'phenylalanine',
    datapanDomainId: 'tribal',
    worldPos: [-0.62, -0.02, 1.2],
    instrument: {
      family: 'drum-pulse',
      roleLabel: 'Tribal Percussion Seed',
      waveform: 'triangle',
      baseFreqHz: 130.8,
      scaleOffsets: [0, 5, 7, 12],
      stepPattern: [0.9, 0, 0.5, 0.7, 0, 0.6, 0.8, 0, 0.9, 0.35, 0.6, 0, 0.75, 0, 0.5, 0.4],
      filterHz: 1200,
      bpmCenter: 126,
      decaySec: 0.14,
    },
  },
  {
    id: 'phenylalanine',
    name: 'Phenylalanine',
    shortCode: 'PHE',
    formula: 'C₉H₁₁NO₂',
    category: 'amino',
    chemClass: 'nonpolar',
    color: '#D97706',
    effect: 'structural',
    atoms: { C: 9, H: 11, N: 1, O: 2 },
    rGroupOrRoute: 'Benzyl aromatic ring → Tyrosine via PAH',
    functions: ['Catecholamine cascade entry', 'Aromatic stacking'],
    metaphors: ['Seed of Action', 'Unactivated Potential'],
    dramaticNote: 'Raw industrial pulse waiting for hydroxylation into kinetic rhythm.',
    datapanDomainId: 'industrial',
    worldPos: [0.68, 0.62, 1.5],
    instrument: {
      family: 'drum-pulse',
      roleLabel: 'Metallic Stomp & Seed Beat',
      waveform: 'sawtooth',
      baseFreqHz: 98,
      scaleOffsets: [0, 1, 6, 7],
      stepPattern: [1, 0, 0, 0.5, 0.85, 0, 0.4, 0, 1, 0, 0.45, 0, 0.9, 0.4, 0, 0.5],
      filterHz: 1800,
      bpmCenter: 130,
      decaySec: 0.15,
    },
  },
  {
    id: 'tryptophan',
    name: 'Tryptophan',
    shortCode: 'TRP',
    formula: 'C₁₁H₁₂N₂O₂',
    category: 'amino',
    chemClass: 'nonpolar',
    color: '#8B5CF6',
    effect: 'modulatory',
    atoms: { C: 11, H: 12, N: 2, O: 2 },
    rGroupOrRoute: 'Indole bicyclic ring → 5-HTP → Serotonin',
    functions: ['Sole Serotonin precursor', 'Melatonin seed', 'Mood depth'],
    metaphors: ['The Depth', 'Source of Meaning', 'Quiet Power'],
    dramaticNote: 'Deep resonant jazz-ambient chord seed; catalyzes Serotonin & Melatonin harmonies.',
    datapanDomainId: 'jazz',
    worldPos: [-0.88, -0.52, -0.75],
    instrument: {
      family: 'harmonic-pad',
      roleLabel: 'Indole Rhodes Chord Bed',
      waveform: 'sine',
      baseFreqHz: 196,
      scaleOffsets: [0, 3, 7, 10, 14],
      stepPattern: [0.85, 0, 0, 0.4, 0, 0, 0.65, 0, 0, 0.45, 0.75, 0, 0, 0, 0.5, 0],
      filterHz: 1100,
      bpmCenter: 108,
      decaySec: 0.55,
    },
  },
  {
    id: 'glutamic-acid',
    name: 'Glutamic Acid',
    shortCode: 'GLU-A',
    formula: 'C₅H₉NO₄',
    category: 'amino',
    chemClass: 'acidic',
    color: '#EF4444',
    effect: 'excitatory',
    atoms: { C: 5, H: 9, N: 1, O: 4 },
    rGroupOrRoute: 'Carboxylate (-CH₂CH₂COOH) · Both NT & GABA precursor',
    functions: ['Excitatory/Inhibitory hinge', 'Direct GABA precursor', 'Signal activation'],
    metaphors: ['The Activator', 'Root of Both Signal & Silence'],
    dramaticNote: 'Energetic melodic riff that can flip polarity straight into GABA sub-bass via GAD.',
    datapanDomainId: 'new-beat',
    worldPos: [0.14, -0.22, 0.75],
    instrument: {
      family: 'melodic-lead',
      roleLabel: 'Acidic Synth Hook',
      waveform: 'sawtooth',
      baseFreqHz: 293.7,
      scaleOffsets: [0, 3, 5, 7, 10],
      stepPattern: [0.9, 0, 0.7, 0.4, 0.85, 0, 0.6, 0, 0.9, 0.5, 0, 0.7, 0.8, 0, 0.65, 0.4],
      filterHz: 2150,
      bpmCenter: 118,
      decaySec: 0.2,
    },
  },
  {
    id: 'glutamine',
    name: 'Glutamine',
    shortCode: 'GLN',
    formula: 'C₅H₁₀N₂O₃',
    category: 'amino',
    chemClass: 'polar',
    color: '#38BDF8',
    effect: 'modulatory',
    atoms: { C: 5, H: 10, N: 2, O: 3 },
    rGroupOrRoute: 'Amide nitrogen carrier → Glutamate → GABA',
    functions: ['Glutamate/GABA recycling', 'Safe transport carrier'],
    metaphors: ['The Carrier', 'Responsible Intermediary'],
    dramaticNote: 'Smooth melodic sequence carrier linking bright leads to deep bass pockets.',
    datapanDomainId: 'ska',
    worldPos: [0.36, -0.18, 0.45],
    instrument: {
      family: 'melodic-lead',
      roleLabel: 'Upbeat Off-Beat Skank Pluck',
      waveform: 'triangle',
      baseFreqHz: 349.2,
      scaleOffsets: [0, 4, 7, 11, 12],
      stepPattern: [0, 0.8, 0, 0.75, 0, 0.85, 0, 0.7, 0, 0.8, 0, 0.75, 0, 0.9, 0, 0.65],
      filterHz: 1900,
      bpmCenter: 142,
      decaySec: 0.14,
    },
  },
  {
    id: 'glycine',
    name: 'Glycine',
    shortCode: 'GLY',
    formula: 'C₂H₅NO₂',
    category: 'amino',
    chemClass: 'nonpolar',
    color: '#94A3B8',
    effect: 'inhibitory',
    atoms: { C: 2, H: 5, N: 1, O: 2 },
    rGroupOrRoute: 'Single Hydrogen R-group · Direct Inhibitory NT & NMDA co-agonist',
    functions: ['Zero-noise inhibition', 'NMDA co-agonist', 'Minimal ground state'],
    metaphors: ['The Blank State', 'Pure Pause', 'Zero Noise'],
    dramaticNote: 'Minimalist sine sub-pulse — clean foundation that locks cleanly with GABA.',
    precursorId: 'serine',
    datapanDomainId: 'house',
    worldPos: [-0.04, -0.44, -1.7],
    instrument: {
      family: 'sub-bass',
      roleLabel: 'Minimal Sine Ground Bass',
      waveform: 'sine',
      baseFreqHz: 61.7,
      scaleOffsets: [0, 5, 7],
      stepPattern: [0.85, 0, 0, 0, 0.7, 0, 0, 0, 0.85, 0, 0, 0, 0.65, 0, 0, 0],
      filterHz: 260,
      bpmCenter: 120,
      decaySec: 0.35,
    },
  },
  {
    id: 'serine',
    name: 'Serine',
    shortCode: 'SER',
    formula: 'C₃H₇NO₃',
    category: 'amino',
    chemClass: 'polar',
    color: '#60A5FA',
    effect: 'modulatory',
    atoms: { C: 3, H: 7, N: 1, O: 3 },
    rGroupOrRoute: 'Hydroxyl (-CH₂OH) → D-Serine NMDA co-agonist & Glycine',
    functions: ['Synaptic plasticity pivot', 'NMDA co-activation', 'Glycine precursor'],
    metaphors: ['The Pivot', 'Signaling Hub'],
    dramaticNote: 'Bell-like harmonic pluck that co-activates Glutamate melodies into richer chords.',
    datapanDomainId: 'acid-jazz',
    worldPos: [-0.24, -0.3, 0.82],
    instrument: {
      family: 'melodic-lead',
      roleLabel: 'Crystalline Bell Pluck',
      waveform: 'sine',
      baseFreqHz: 392,
      scaleOffsets: [0, 2, 7, 9, 12],
      stepPattern: [0.75, 0, 0.5, 0, 0, 0.8, 0, 0.45, 0.7, 0, 0.55, 0, 0, 0.75, 0.5, 0],
      filterHz: 2800,
      bpmCenter: 106,
      decaySec: 0.25,
    },
  },
  {
    id: 'arginine',
    name: 'Arginine',
    shortCode: 'ARG',
    formula: 'C₆H₁₄N₄O₂',
    category: 'amino',
    chemClass: 'basic',
    color: '#22C55E',
    effect: 'modulatory',
    atoms: { C: 6, H: 14, N: 4, O: 2 },
    rGroupOrRoute: 'Guanidinium → Sole Nitric Oxide precursor (NOS)',
    functions: ['Nitric Oxide synthesis', 'Pathway dilation', 'Plasticity key'],
    metaphors: ['Permission Giver', 'The Key That Unlocks'],
    dramaticNote: 'Open resonant filter-sweep texture that unlocks cross-domain experimentation.',
    datapanDomainId: 'dub',
    worldPos: [0.34, 0.36, 2.05],
    instrument: {
      family: 'fx-texture',
      roleLabel: 'Resonant Filter-Sweep Catalyst',
      waveform: 'triangle',
      baseFreqHz: 440,
      scaleOffsets: [0, 5, 7, 12, 17],
      stepPattern: [0.7, 0, 0, 0.5, 0, 0.6, 0, 0, 0.75, 0, 0.4, 0, 0.55, 0, 0.45, 0],
      filterHz: 2900,
      bpmCenter: 128,
      decaySec: 0.38,
    },
  },
  {
    id: 'histidine',
    name: 'Histidine',
    shortCode: 'HIS',
    formula: 'C₆H₉N₃O₂',
    category: 'amino',
    chemClass: 'basic',
    color: '#E67E22',
    effect: 'excitatory',
    atoms: { C: 6, H: 9, N: 3, O: 2 },
    rGroupOrRoute: 'Imidazole ring → Histamine (wakefulness center)',
    functions: ['Wakefulness gatekeeper', 'Attention ignition', 'pH sensing'],
    metaphors: ['Threshold of Waking', 'Alert Spark'],
    dramaticNote: 'Punctuated punk-tempo lead stab — wakes up sleepy ambient textures.',
    datapanDomainId: 'punk',
    worldPos: [0.54, -0.38, 0.92],
    instrument: {
      family: 'melodic-lead',
      roleLabel: 'Wakeful Staccato Riff',
      waveform: 'square',
      baseFreqHz: 261.6,
      scaleOffsets: [0, 3, 5, 7, 10],
      stepPattern: [0.95, 0.4, 0.85, 0, 0.9, 0.5, 0.8, 0.4, 0.95, 0, 0.85, 0.5, 0.9, 0.4, 0.95, 0.6],
      filterHz: 2300,
      bpmCenter: 154,
      decaySec: 0.12,
    },
  },
  {
    id: 'cysteine',
    name: 'Cysteine',
    shortCode: 'CYS',
    formula: 'C₃H₇NO₂S',
    category: 'amino',
    chemClass: 'polar',
    color: '#14B8A6',
    effect: 'modulatory',
    atoms: { C: 3, H: 7, N: 1, O: 2, S: 1 },
    rGroupOrRoute: 'Thiol (-CH₂SH) → Glutathione, Taurine, H₂S, Disulfide Bridges',
    functions: ['Redox switching', 'Antioxidant shield', 'Oxytocin disulfide bond'],
    metaphors: ['Redox Switch', 'Protective Catalyst'],
    dramaticNote: 'Harmonic shimmer & phase-shifting texture that stabilizes intense rhythms.',
    datapanDomainId: 'trance',
    worldPos: [-0.28, 0.16, 1.95],
    instrument: {
      family: 'fx-texture',
      roleLabel: 'Phase-Shift Thiol Shimmer',
      waveform: 'sine',
      baseFreqHz: 493.9,
      scaleOffsets: [0, 4, 7, 11, 14],
      stepPattern: [0.65, 0, 0.45, 0, 0.6, 0, 0.5, 0.35, 0.7, 0, 0.4, 0, 0.6, 0.3, 0.5, 0],
      filterHz: 3200,
      bpmCenter: 130,
      decaySec: 0.4,
    },
  },
  {
    id: 'methionine',
    name: 'Methionine',
    shortCode: 'MET',
    formula: 'C₅H₁₁NO₂S',
    category: 'amino',
    chemClass: 'nonpolar',
    color: '#A855F7',
    effect: 'modulatory',
    atoms: { C: 5, H: 11, N: 1, O: 2, S: 1 },
    rGroupOrRoute: 'Thioether → SAM methyl donor (Melatonin & Epinephrine catalyst)',
    functions: ['Hidden methyl catalyst', 'Transforms Serotonin→Melatonin', 'Initiation codon'],
    metaphors: ['The Transformer', 'Hidden Catalyst'],
    dramaticNote: 'Universal catalyst grain — bridges incompatible families through subtle modulation.',
    datapanDomainId: 'noise',
    worldPos: [-0.52, 0.24, 2.2],
    instrument: {
      family: 'fx-texture',
      roleLabel: 'SAM Catalyst Granular Pulse',
      waveform: 'triangle',
      baseFreqHz: 369.99,
      scaleOffsets: [0, 3, 6, 10, 12],
      stepPattern: [0.6, 0.3, 0, 0.55, 0, 0.45, 0.65, 0, 0.5, 0, 0.6, 0.35, 0, 0.5, 0.4, 0],
      filterHz: 2700,
      bpmCenter: 124,
      decaySec: 0.32,
    },
  },
];

export const BIOSYNTHETIC_PATHWAYS: BiosyntheticPathway[] = [
  {
    id: 'catecholamine',
    title: 'Catecholamine Cascade (Action / Drive / Pulse)',
    color: '#F59E0B',
    steps: [
      {
        compoundId: 'phenylalanine',
        name: 'Phenylalanine',
        formula: 'C₉H₁₁NO₂',
        enzyme: 'PAH + BH4',
        note: 'Seed of action → industrial stomp beat',
      },
      {
        compoundId: 'tyrosine',
        name: 'Tyrosine',
        formula: 'C₉H₁₁NO₃',
        enzyme: 'Tyrosine Hydroxylase (TH)',
        note: 'Rate-limiting percussion seed',
      },
      {
        compoundId: 'dopamine',
        name: 'Dopamine',
        formula: 'C₈H₁₁NO₂',
        enzyme: 'AADC + Vitamin B6',
        note: 'Syncopated drive kick & anticipation',
      },
      {
        compoundId: 'norepinephrine',
        name: 'Norepinephrine',
        formula: 'C₈H₁₁NO₃',
        enzyme: 'DβH + Vitamin C',
        note: 'Alert breakbeat snare & focus',
      },
      {
        compoundId: 'epinephrine',
        name: 'Epinephrine',
        formula: 'C₉H₁₃NO₃',
        enzyme: 'PNMT + SAM',
        note: 'Peak surge hardcore percussion',
      },
    ],
    narrative:
      'Every catecholamine drum pulse begins with Phenylalanine and Tyrosine—stepping through hydroxylations from quiet potential to full percussive climax.',
  },
  {
    id: 'indolamine',
    title: 'Indolamine Chain (Mood / Harmony / Cycles)',
    color: '#7C3AED',
    steps: [
      {
        compoundId: 'tryptophan',
        name: 'Tryptophan',
        formula: 'C₁₁H₁₂N₂O₂',
        enzyme: 'TPH2 + BH4',
        note: 'Indole Rhodes chord bed',
      },
      {
        compoundId: 'serotonin',
        name: 'Serotonin (5-HT)',
        formula: 'C₁₀H₁₂N₂O',
        enzyme: 'AADC + Vitamin B6',
        note: 'Equilibrium warm harmonic pad',
      },
      {
        compoundId: 'melatonin',
        name: 'Melatonin',
        formula: 'C₁₃H₁₆N₂O₂',
        enzyme: 'AANAT + ASMT (SAM)',
        note: 'Nocturnal ambient chord wash',
      },
    ],
    narrative:
      'From Tryptophan’s indole ring, harmony resolves into Serotonin’s present-moment warmth and softens into Melatonin’s nocturnal ambient wash.',
  },
  {
    id: 'ei-axis',
    title: 'Excitatory / Inhibitory Axis (Signal ↔ Silence)',
    color: '#0891B2',
    steps: [
      {
        compoundId: 'glutamine',
        name: 'Glutamine',
        formula: 'C₅H₁₀N₂O₃',
        enzyme: 'Glutaminase',
        note: 'Safe carrier → upbeat melodic pluck',
      },
      {
        compoundId: 'glutamate',
        name: 'Glutamate',
        formula: 'C₅H₉NO₄',
        enzyme: 'Ionized Glutamic Acid',
        note: 'Primary excitatory melodic synth lead',
      },
      {
        compoundId: 'gaba',
        name: 'GABA',
        formula: 'C₄H₉NO₂',
        enzyme: 'GAD + Pyridoxal Phosphate (B6)',
        note: 'Primary inhibitory sub-bass pocket',
      },
    ],
    narrative:
      'One decarboxylation converts bright excitatory Glutamate leads directly into GABA’s deep inhibitory sub-bass—excitation contains its own groove pocket.',
  },
  {
    id: 'nitric-oxide',
    title: 'Nitric Oxide Pathway (Diffusion / Plasticity)',
    color: '#94A3B8',
    steps: [
      {
        compoundId: 'arginine',
        name: 'Arginine',
        formula: 'C₆H₁₄N₄O₂',
        enzyme: 'nNOS + Ca²⁺ + BH4',
        note: 'Filter-sweep permission key',
      },
      {
        compoundId: 'nitric-oxide',
        name: 'Nitric Oxide',
        formula: 'NO',
        enzyme: 'sGC → cGMP retrograde wave',
        note: 'Uncontained diffusive air shimmer',
      },
    ],
    narrative:
      'Arginine unlocks freely diffusing Nitric Oxide—bridging distant musical clusters across membranes without vesicle walls.',
  },
  {
    id: 'purine',
    title: 'ATP → Adenosine (Kinetic Fuel → Gravity)',
    color: '#2563EB',
    steps: [
      {
        compoundId: 'atp',
        name: 'ATP',
        formula: 'C₁₀H₁₆N₅O₁₃P₃',
        enzyme: 'ATPase',
        note: 'Rapid kinetic hi-hat fuel',
      },
      {
        compoundId: 'adenosine',
        name: 'Adenosine',
        formula: 'C₁₀H₁₃N₅O₄',
        enzyme: '5′-Nucleotidase',
        note: 'Gravitational half-time sub anchor',
      },
    ],
    narrative:
      'Fast kinetic ATP transients spend energy over time and settle into Adenosine’s heavy half-time gravitational bass.',
  },
];

// Explicit biochemical reaction pairs ported from neurochemistry-reference_62f9ae94.html
const REACTION_PAIRS: Record<string, { relation: ReactionRelation; note: string; morphTo?: string }> = {
  'tyrosine|dopamine': {
    relation: 'DIRECT',
    note: 'Tyrosine hydroxylates directly into L-DOPA and Dopamine — igniting percussion drive.',
    morphTo: 'dopamine',
  },
  'tyrosine|norepinephrine': {
    relation: 'CHAIN',
    note: 'Catecholamine 3-step chain links Tyrosine seed rhythm to Norepinephrine breakbeats.',
  },
  'tyrosine|epinephrine': {
    relation: 'CHAIN',
    note: 'Full catecholamine escalation from Tyrosine to Epinephrine surge.',
  },
  'phenylalanine|tyrosine': {
    relation: 'DIRECT',
    note: 'Phenylalanine converts via PAH directly into Tyrosine.',
    morphTo: 'tyrosine',
  },
  'phenylalanine|dopamine': {
    relation: 'CHAIN',
    note: 'Phenylalanine initiates the catecholamine drum cascade through Tyrosine to Dopamine.',
  },
  'dopamine|norepinephrine': {
    relation: 'DIRECT',
    note: 'DβH converts Dopamine directly into Norepinephrine — action complex synergy.',
    morphTo: 'norepinephrine',
  },
  'norepinephrine|epinephrine': {
    relation: 'DIRECT',
    note: 'PNMT + SAM methylates Norepinephrine into peak Epinephrine.',
    morphTo: 'epinephrine',
  },
  'tryptophan|serotonin': {
    relation: 'DIRECT',
    note: 'Tryptophan hydroxylates via TPH2 directly into Serotonin harmonic equilibrium.',
    morphTo: 'serotonin',
  },
  'tryptophan|melatonin': {
    relation: 'CHAIN',
    note: 'Indolamine chain transforms Tryptophan chords into Melatonin nocturnal wash.',
  },
  'serotonin|melatonin': {
    relation: 'DIRECT',
    note: 'Darkness + Methionine SAM transforms Serotonin directly into Melatonin.',
    morphTo: 'melatonin',
  },
  'glutamine|glutamate': {
    relation: 'DIRECT',
    note: 'Glutaminase converts carrier Glutamine straight into excitatory Glutamate.',
    morphTo: 'glutamate',
  },
  'glutamine|gaba': {
    relation: 'CHAIN',
    note: 'Glutamine-glutamate cycle feeds GABA sub-bass synthesis.',
  },
  'glutamic-acid|glutamate': {
    relation: 'SELF',
    note: 'Glutamic Acid IS Glutamate ionized at physiological pH — pure unison resonance.',
  },
  'glutamic-acid|gaba': {
    relation: 'DIRECT',
    note: 'GAD + B6 decarboxylates Glutamic Acid directly into inhibitory GABA.',
    morphTo: 'gaba',
  },
  'arginine|nitric-oxide': {
    relation: 'DIRECT',
    note: 'nNOS turns Arginine straight into freely diffusing Nitric Oxide shimmer.',
    morphTo: 'nitric-oxide',
  },
  'serine|glycine': {
    relation: 'DIRECT',
    note: 'SHMT converts Serine directly into minimal Glycine.',
    morphTo: 'glycine',
  },
  'serine|glutamate': {
    relation: 'SYNERGY',
    note: 'D-Serine co-activates NMDA receptors alongside Glutamate — sharpens melodic clarity.',
  },
  'glycine|gaba': {
    relation: 'SYNERGY',
    note: 'Co-inhibitory Cl⁻ pocket — Glycine and GABA lock into a clean low-end groove.',
  },
  'glycine|glutamate': {
    relation: 'SYNERGY',
    note: 'Glycine acts as an NMDA co-agonist with Glutamate, bridging sub-bass and lead.',
  },
  'dopamine|endorphins': {
    relation: 'SYNERGY',
    note: 'Pursuit meets earned transcendence — Dopamine drive unlocks Endorphin swells.',
  },
  'serotonin|oxytocin': {
    relation: 'SYNERGY',
    note: '5-HT facilitates Oxytocin release — lush collective chord resonance.',
  },
  'serotonin|anandamide': {
    relation: 'SYNERGY',
    note: '5-HT2A and CB1 overlap — serene harmonic pads glide over dub bass.',
  },
  'anandamide|endorphins': {
    relation: 'SYNERGY',
    note: 'Runner’s high duo — dub sub-bass and euphoric swells reinforce each other.',
  },
  'glutamate|nitric-oxide': {
    relation: 'SYNERGY',
    note: 'NMDA Ca²⁺ influx activates nNOS → retrograde NO strengthens melodic memory (LTP).',
  },
  'cysteine|oxytocin': {
    relation: 'SYNERGY',
    note: 'Cysteine disulfide bridge stabilizes Oxytocin’s cyclic active conformation.',
  },
  'cysteine|dopamine': {
    relation: 'SYNERGY',
    note: 'Cysteine-derived glutathione shields intense Dopamine rhythms from clipping.',
  },
  'methionine|melatonin': {
    relation: 'SYNERGY',
    note: 'Methionine SAM donates the methyl group required for Melatonin synthesis.',
  },
  'methionine|epinephrine': {
    relation: 'SYNERGY',
    note: 'Methionine SAM catalyzes Norepinephrine → Epinephrine escalation.',
  },
  'phenylalanine|tryptophan': {
    relation: 'HOMOLOG',
    note: 'Aromatic amino acid homologs sharing the BBB transport channel.',
  },
  // Functional oppositions (repelled in 3D space unless catalyzed)
  'glutamate|gaba': {
    relation: 'OPPOSE',
    note: 'Excitatory Glutamate vs Inhibitory GABA — opposite polarities repel unless bridged via Glutamic Acid/GAD.',
  },
  'tyrosine|serotonin': {
    relation: 'OPPOSE',
    note: 'Tyrosine and Tryptophan/Serotonin compete at the blood-brain barrier — drive vs calm tension.',
  },
  'dopamine|serotonin': {
    relation: 'OPPOSE',
    note: 'Wanting (Dopamine) vs Contentment (Serotonin) — high drive repels still pads unless balanced.',
  },
  'glutamate|adenosine': {
    relation: 'OPPOSE',
    note: 'Adenosine A1 suppresses Glutamate excitation — fatigue brake resists high-energy leads.',
  },
  'histidine|melatonin': {
    relation: 'OPPOSE',
    note: 'Wakefulness (Histidine/Histamine) opposes circadian sleep (Melatonin).',
  },
  'histidine|gaba': {
    relation: 'OPPOSE',
    note: 'Histaminergic arousal resists GABAergic sedation.',
  },
  'histidine|adenosine': {
    relation: 'OPPOSE',
    note: 'Waking alertness opposes Adenosine sleep pressure.',
  },
  'cysteine|nitric-oxide': {
    relation: 'OPPOSE',
    note: 'Excess Nitric Oxide S-nitrosylates Cysteine thiols — redox clash.',
  },
  'atp|adenosine': {
    relation: 'OPPOSE',
    note: 'ATP kinetic excitation opposes its breakdown product Adenosine.',
  },
};

export function getChemicalProfile(id: string): ChemicalProfile | undefined {
  return CHEMICAL_PROFILES.find((c) => c.id === id);
}

export function getReactionBetween(
  idA: string,
  idB: string
): { relation: ReactionRelation; note: string; morphTo?: string } {
  if (idA === idB) {
    return {
      relation: 'SELF',
      note: 'Identical chemical substrate — phase-locked unison amplification.',
    };
  }
  const direct = REACTION_PAIRS[`${idA}|${idB}`];
  if (direct) return direct;
  const rev = REACTION_PAIRS[`${idB}|${idA}`];
  if (rev) {
    return {
      relation: rev.relation,
      note: rev.note,
      morphTo: rev.morphTo === idB ? idB : undefined,
    };
  }
  return {
    relation: 'NONE',
    note: 'No direct enzymatic link between these two substrates.',
  };
}

/**
 * Core Rule:
 * Chemicals in 3D space ONLY mix with other like-instrumentation chemicals OR valid
 * biochemical reaction partners (DIRECT, CHAIN, SELF, SYNERGY, HOMOLOG).
 * Functional antagonists (OPPOSE) and unrelated instrumentation families repel on proximity!
 */
export function evaluateChemicalMixCompatibility(
  pilot: ChemicalProfile,
  target: ChemicalProfile,
  allowCatalystBridge = false
): MixCompatibilityResult {
  const rx = getReactionBetween(pilot.id, target.id);
  const sameInstrumentFamily = pilot.instrument.family === target.instrument.family;
  const famLabel = INSTRUMENT_FAMILY_META[pilot.instrument.family].label;
  const targetFamLabel = INSTRUMENT_FAMILY_META[target.instrument.family].label;

  // Explicit biochemical antagonism blocks mixing unless Catalyst Bridge mode is active
  if (rx.relation === 'OPPOSE' && !allowCatalystBridge) {
    return {
      compatible: false,
      relation: 'OPPOSE',
      sameInstrumentFamily,
      affinityScore: 12,
      reason: `Antagonist barrier: ${rx.note}`,
    };
  }

  // Direct biosynthetic pathway or Self unison -> highest affinity!
  if (rx.relation === 'DIRECT' || rx.relation === 'SELF') {
    return {
      compatible: true,
      relation: rx.relation,
      sameInstrumentFamily,
      affinityScore: 96,
      reason: rx.note,
      morphTargetId: rx.morphTo,
    };
  }

  // Same instrumentation family anywhere on the musical spectrum -> LIKE INSTRUMENTATION MIX!
  if (sameInstrumentFamily) {
    const bonus = rx.relation === 'SYNERGY' || rx.relation === 'CHAIN' ? 92 : 84;
    return {
      compatible: true,
      relation: rx.relation === 'NONE' ? 'HOMOLOG' : rx.relation,
      sameInstrumentFamily: true,
      affinityScore: bonus,
      reason:
        rx.relation !== 'NONE'
          ? `Like Instrumentation (${famLabel}) + ${rx.relation}: ${rx.note}`
          : `Like Instrumentation Lock: Both ${pilot.name} and ${target.name} share the ${famLabel} band.`,
    };
  }

  // Biochemical Synergy / Chain / Homolog bridges instrumentation layers cleanly
  if (rx.relation === 'SYNERGY' || rx.relation === 'CHAIN' || rx.relation === 'HOMOLOG') {
    return {
      compatible: true,
      relation: rx.relation,
      sameInstrumentFamily: false,
      affinityScore: rx.relation === 'SYNERGY' ? 88 : 78,
      reason: `${rx.relation} Bridge (${famLabel} + ${targetFamLabel}): ${rx.note}`,
    };
  }

  // Catalyst Bridge (SAM / Experimentation override) allows experimental fusion at lower affinity
  if (allowCatalystBridge && (pilot.instrument.family === 'fx-texture' || target.instrument.family === 'fx-texture')) {
    return {
      compatible: true,
      relation: 'SYNERGY',
      sameInstrumentFamily: false,
      affinityScore: 70,
      reason: `Diffusive Catalyst (${target.name}) bridges ${famLabel} with ${targetFamLabel}.`,
    };
  }

  // Otherwise: strictly enforces the like-instrumentation rule!
  return {
    compatible: false,
    relation: 'NONE',
    sameInstrumentFamily: false,
    affinityScore: 22,
    reason: `Instrumentation mismatch: ${pilot.name} (${famLabel}) only mixes with ${famLabel} or reactive partners — not ${targetFamLabel}.`,
  };
}
