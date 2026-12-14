import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  Atom,
  ChevronDown,
  ChevronUp,
  Compass,
  FlaskConical,
  GitBranch,
  Layers,
  Play,
  Plus,
  Radio,
  RefreshCw,
  Scissors,
  Search,
  Sliders,
  Sparkles,
  Square,
  Upload,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import {
  BIOSYNTHETIC_PATHWAYS,
  CHEMICAL_PROFILES,
  CHEM_CLASS_COLORS,
  ChemicalProfile,
  INSTRUMENT_FAMILY_META,
  InstrumentFamily,
  MixCompatibilityResult,
  ReactionRelation,
  evaluateChemicalMixCompatibility,
  getReactionBetween,
} from '../audio/neuroChemProfiles';
import {
  ActiveProximityLayer,
  ChemProximityAudioEngine,
  SliceConnection,
  SlicedBeatNode,
  generateProceduralKitBuffer,
  getResolvedProfile,
  sliceAudioBufferBpmMatched,
} from '../audio/chemBeatEngine';
import { JamRoomDoc, PublicProfileDoc } from '../social/types';

type ChemWorkspaceTab = 'world3d' | 'slicer' | 'profiles' | 'matrix';

export interface ChemWorld3DViewProps {
  jams: JamRoomDoc[];
  publicProfiles: PublicProfileDoc[];
  onSelectJam: (jamId: string) => void;
  onOpenProxyRoom: (profile?: PublicProfileDoc) => void;
  onNotify: (msg: string, tone?: 'info' | 'warning' | 'error') => void;
}

interface BondedEntry {
  clusterId: string;
  label: string;
  profile: ChemicalProfile;
  distance: number;
  compat: MixCompatibilityResult;
  isSlice: boolean;
}

interface RepelNotice {
  targetName: string;
  reason: string;
  at: number;
}

interface ReactionLogItem {
  id: string;
  text: string;
  kind: 'bond' | 'morph' | 'repel';
  xp: number;
}

interface ClusterEntity {
  id: string;
  label: string;
  profileId: string;
  group: THREE.Group;
  hitSphere: THREE.Mesh;
  basePos: THREE.Vector3;
  phase: number;
  isSlice: boolean;
  sliceNode?: SlicedBeatNode;
  jamId?: string;
  publicProfile?: PublicProfileDoc;
}

const PROXIMITY_RADIUS = 22;
const MORPH_RADIUS = 10.5;
const REPEL_RADIUS = 13.5;

const ATOM_WEIGHTS: Record<string, { mass: number; color: number }> = {
  C: { mass: 12.01, color: 0x4b5563 },
  H: { mass: 1.01, color: 0x38bdf8 },
  N: { mass: 14.01, color: 0x3b82f6 },
  O: { mass: 16.0, color: 0xef4444 },
  S: { mass: 32.06, color: 0xf59e0b },
};

const RELATION_STYLES: Record<
  ReactionRelation,
  { label: string; bg: string; text: string; border: string }
> = {
  DIRECT: {
    label: 'DIRECT',
    bg: 'bg-emerald-500/15',
    text: 'text-emerald-300',
    border: 'border-emerald-500/40',
  },
  CHAIN: {
    label: 'CHAIN',
    bg: 'bg-cyan-500/15',
    text: 'text-cyan-300',
    border: 'border-cyan-500/40',
  },
  SELF: {
    label: 'SELF',
    bg: 'bg-amber-500/15',
    text: 'text-amber-300',
    border: 'border-amber-500/40',
  },
  SYNERGY: {
    label: 'SYNERGY',
    bg: 'bg-violet-500/15',
    text: 'text-violet-300',
    border: 'border-violet-500/40',
  },
  HOMOLOG: {
    label: 'HOMOLOG',
    bg: 'bg-sky-500/15',
    text: 'text-sky-300',
    border: 'border-sky-500/40',
  },
  OPPOSE: {
    label: 'OPPOSE',
    bg: 'bg-rose-500/15',
    text: 'text-rose-300',
    border: 'border-rose-500/40',
  },
  NONE: {
    label: '—',
    bg: 'bg-white/[0.02]',
    text: 'text-[#4B5563]',
    border: 'border-white/[0.05]',
  },
};

function createLabelSprite(text: string, subText: string, accentHex: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 72;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = 'rgba(11, 12, 14, 0.84)';
    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(6, 8, 244, 56, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#F3F4F6';
    ctx.font = '600 18px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(text.slice(0, 18), 128, 32);

    ctx.fillStyle = accentHex;
    ctx.font = '500 13px ui-monospace, monospace';
    ctx.fillText(subText.slice(0, 24), 128, 52);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(8.2, 2.3, 1);
  return sprite;
}

/**
 * Builds a multi-part composite 3D molecule cluster (nucleus + mass-scaled atoms +
 * covalent bond wireframe + optional deployed-slice crystal halo + label).
 */
function buildMoleculeClusterMesh(
  profile: ChemicalProfile,
  label: string,
  subLabel: string,
  isSlice: boolean,
  isNetworkBeacon: boolean
): { group: THREE.Group; hitSphere: THREE.Mesh } {
  const group = new THREE.Group();
  const familyMeta = INSTRUMENT_FAMILY_META[profile.instrument.family];
  const accentColor = new THREE.Color(isSlice ? '#22D3EE' : familyMeta.color);

  // Nucleus core
  const coreGeo = new THREE.IcosahedronGeometry(isSlice ? 1.35 : 1.15, 1);
  const coreMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(profile.color),
    emissive: accentColor,
    emissiveIntensity: isSlice ? 0.55 : 0.3,
    roughness: 0.28,
    metalness: 0.35,
  });
  const coreMesh = new THREE.Mesh(coreGeo, coreMat);
  group.add(coreMesh);

  // Mass-scaled orbital atoms from chemical formula (capped for crisp 60fps geometry)
  const atomList: Array<{ el: string; pos: THREE.Vector3; radius: number; color: number }> = [];
  const entries = Object.entries(profile.atoms) as Array<[string, number | undefined]>;
  const expanded: string[] = [];
  for (const [el, count] of entries) {
    const n = Math.min(4, count || 0);
    for (let i = 0; i < n; i++) expanded.push(el);
  }
  const totalAtoms = Math.min(10, Math.max(4, expanded.length));
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));

  for (let i = 0; i < totalAtoms; i++) {
    const el = expanded[i % Math.max(1, expanded.length)] || 'C';
    const meta = ATOM_WEIGHTS[el] || ATOM_WEIGHTS.C;
    const y = 1 - (i / Math.max(1, totalAtoms - 1)) * 2;
    const radiusAtY = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = goldenAngle * i;
    const shellDist = 2.1 + (i % 3) * 0.45;
    const pos = new THREE.Vector3(
      Math.cos(theta) * radiusAtY * shellDist,
      y * shellDist,
      Math.sin(theta) * radiusAtY * shellDist
    );
    const atomR = Math.max(0.26, Math.min(0.62, 0.22 * Math.cbrt(meta.mass)));
    atomList.push({ el, pos, radius: atomR, color: meta.color });

    const atomGeo = new THREE.SphereGeometry(atomR, 12, 10);
    const atomMat = new THREE.MeshStandardMaterial({
      color: meta.color,
      emissive: el === 'H' ? 0x0284c7 : 0x000000,
      emissiveIntensity: el === 'H' ? 0.6 : 0.08,
      roughness: 0.35,
      metalness: 0.25,
    });
    const atomMesh = new THREE.Mesh(atomGeo, atomMat);
    atomMesh.position.copy(pos);
    group.add(atomMesh);
  }

  // Neon covalent bond cage connecting atoms & nucleus
  const bondPositions: number[] = [];
  for (let i = 0; i < atomList.length; i++) {
    const a = atomList[i].pos;
    bondPositions.push(0, 0, 0, a.x, a.y, a.z);
    const next = atomList[(i + 1) % atomList.length].pos;
    bondPositions.push(a.x, a.y, a.z, next.x, next.y, next.z);
  }
  const bondGeo = new THREE.BufferGeometry();
  bondGeo.setAttribute('position', new THREE.Float32BufferAttribute(bondPositions, 3));
  const bondMat = new THREE.LineBasicMaterial({
    color: isSlice ? 0x22d3ee : 0x38bdf8,
    transparent: true,
    opacity: isSlice ? 0.65 : 0.4,
  });
  const bondLines = new THREE.LineSegments(bondGeo, bondMat);
  group.add(bondLines);

  // Instrument-family equatorial ring
  const ringGeo = new THREE.TorusGeometry(2.85, isSlice ? 0.09 : 0.055, 8, 36);
  const ringMat = new THREE.MeshBasicMaterial({
    color: accentColor,
    transparent: true,
    opacity: isSlice ? 0.85 : 0.55,
  });
  const ringMesh = new THREE.Mesh(ringGeo, ringMat);
  ringMesh.rotation.x = Math.PI / 2;
  group.add(ringMesh);

  if (isSlice) {
    const crystalGeo = new THREE.OctahedronGeometry(3.5, 0);
    const crystalMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      wireframe: true,
      transparent: true,
      opacity: 0.45,
    });
    const crystal = new THREE.Mesh(crystalGeo, crystalMat);
    group.add(crystal);
  } else if (isNetworkBeacon) {
    const beaconGeo = new THREE.TorusGeometry(3.4, 0.07, 8, 32);
    const beaconMat = new THREE.MeshBasicMaterial({
      color: 0xe08e45,
      transparent: true,
      opacity: 0.72,
    });
    const beacon = new THREE.Mesh(beaconGeo, beaconMat);
    beacon.rotation.y = Math.PI / 4;
    group.add(beacon);
  }

  // Floating label
  const sprite = createLabelSprite(label, subLabel, isSlice ? '#22D3EE' : familyMeta.color);
  sprite.position.set(0, 4.15, 0);
  group.add(sprite);

  // Invisible raycast hit sphere for effortless clicking
  const hitGeo = new THREE.SphereGeometry(3.8, 10, 10);
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });
  const hitSphere = new THREE.Mesh(hitGeo, hitMat);
  group.add(hitSphere);

  return { group, hitSphere };
}

/**
 * Builds the composite User Chemical Pilot vessel (core + dual valence rings + satellites).
 */
function buildPilotMesh(profile: ChemicalProfile): THREE.Group {
  const pilotGroup = new THREE.Group();
  const famColor = new THREE.Color(INSTRUMENT_FAMILY_META[profile.instrument.family].color);

  const core = new THREE.Mesh(
    new THREE.IcosahedronGeometry(1.35, 2),
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(profile.color),
      emissive: famColor,
      emissiveIntensity: 0.75,
      roughness: 0.2,
      metalness: 0.5,
    })
  );
  pilotGroup.add(core);

  const ring1 = new THREE.Mesh(
    new THREE.TorusGeometry(2.35, 0.08, 10, 40),
    new THREE.MeshBasicMaterial({ color: 0xfef3c7, transparent: true, opacity: 0.85 })
  );
  ring1.name = 'pilotRing1';
  pilotGroup.add(ring1);

  const ring2 = new THREE.Mesh(
    new THREE.TorusGeometry(2.9, 0.06, 10, 40),
    new THREE.MeshBasicMaterial({ color: famColor, transparent: true, opacity: 0.75 })
  );
  ring2.rotation.x = Math.PI / 2.2;
  ring2.name = 'pilotRing2';
  pilotGroup.add(ring2);

  // 3 orbiting valence electrons
  for (let i = 0; i < 3; i++) {
    const angle = (i / 3) * Math.PI * 2;
    const sat = new THREE.Mesh(
      new THREE.SphereGeometry(0.32, 10, 10),
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0x38bdf8,
        emissiveIntensity: 0.9,
        roughness: 0.15,
      })
    );
    sat.position.set(Math.cos(angle) * 2.35, Math.sin(angle) * 0.7, Math.sin(angle) * 2.35);
    ring1.add(sat);
  }

  return pilotGroup;
}

function getRankTitle(xp: number): string {
  if (xp >= 1200) return 'Synaptic Architect';
  if (xp >= 700) return 'Neuro-Alchemist';
  if (xp >= 350) return 'Pathway Catalyst';
  if (xp >= 120) return 'Resonance Pilot';
  return 'Precursor Scout';
}

export function ChemWorld3DView({
  jams,
  publicProfiles,
  onSelectJam,
  onOpenProxyRoom,
  onNotify,
}: ChemWorld3DViewProps) {
  const [activeTab, setActiveTab] = useState<ChemWorkspaceTab>('world3d');
  const [pilotId, setPilotId] = useState<string>('dopamine');
  const [profileOverrides, setProfileOverrides] = useState<
    Record<string, Partial<ChemicalProfile['instrument']>>
  >({});
  const [audioRunning, setAudioRunning] = useState(false);
  const [bpm, setBpm] = useState(124);
  const [catalystBridge, setCatalystBridge] = useState(false);
  const [autoCruise, setAutoCruise] = useState(false);
  const [dockExpanded, setDockExpanded] = useState(true);
  const [dispersionSeed, setDispersionSeed] = useState(0);

  // Gamified synthesis progression
  const [synthXp, setSynthXp] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem('cloudplay_chem_xp') || '0');
      return Number.isFinite(saved) ? saved : 0;
    } catch {
      return 0;
    }
  });
  const [bondedEntries, setBondedEntries] = useState<BondedEntry[]>([]);
  const [repelNotice, setRepelNotice] = useState<RepelNotice | null>(null);
  const [reactionLog, setReactionLog] = useState<ReactionLogItem[]>([]);
  const [pilotCoords, setPilotCoords] = useState<[number, number, number]>([0, 0, 0]);
  const [lockedTargetLabel, setLockedTargetLabel] = useState<string | null>(null);
  const [morphCandidate, setMorphCandidate] = useState<{
    targetId: string;
    targetName: string;
    viaName: string;
  } | null>(null);

  // Beat Slicer state
  const buffersMapRef = useRef<Map<string, AudioBuffer>>(new Map());
  const [slices, setSlices] = useState<SlicedBeatNode[]>([]);
  const [connections, setConnections] = useState<SliceConnection[]>([]);
  const [selectedSliceId, setSelectedSliceId] = useState<string | null>(null);
  const [slicerPlaying, setSlicerPlaying] = useState(false);
  const [slicerStep, setSlicerStep] = useState(0);
  const [slicerBars, setSlicerBars] = useState(2);
  const [slicerGrid, setSlicerGrid] = useState<4 | 8 | 16>(8);
  const [connectSourceId, setConnectSourceId] = useState<string | null>(null);
  const slicerCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragSliceRef = useRef<{ id: string; dx: number; dy: number } | null>(null);
  const slicerTimerRef = useRef<number | null>(null);

  // Chem Profiles & Matrix UI filters
  const [profileSearch, setProfileSearch] = useState('');
  const [profileFilterClass, setProfileFilterClass] = useState<
    'all' | 'core7' | 'amino' | 'neurotransmitter'
  >('all');
  const [profileFilterFamily, setProfileFilterFamily] = useState<'all' | InstrumentFamily>('all');
  const [matrixSelection, setMatrixSelection] = useState<{ aminoId: string; ntId: string } | null>({
    aminoId: 'tyrosine',
    ntId: 'dopamine',
  });

  // Shared audio engine ref
  const audioEngineRef = useRef<ChemProximityAudioEngine | null>(null);
  useEffect(() => {
    const engine = new ChemProximityAudioEngine();
    audioEngineRef.current = engine;
    return () => {
      engine.dispose();
      audioEngineRef.current = null;
    };
  }, []);

  useEffect(() => {
    audioEngineRef.current?.setBpm(bpm);
  }, [bpm]);

  useEffect(() => {
    try {
      localStorage.setItem('cloudplay_chem_xp', String(synthXp));
    } catch {
      // ignore storage quota
    }
  }, [synthXp]);

  const resolvedProfiles = useMemo(
    () => CHEMICAL_PROFILES.map((p) => getResolvedProfile(p.id, profileOverrides)),
    [profileOverrides]
  );

  const pilotProfile = useMemo(
    () => getResolvedProfile(pilotId, profileOverrides),
    [pilotId, profileOverrides]
  );

  // Refs synced for Three.js animation loop (avoids stale closures & unnecessary WebGL rebuilds)
  const pilotProfileRef = useRef(pilotProfile);
  pilotProfileRef.current = pilotProfile;
  const resolvedProfilesRef = useRef(resolvedProfiles);
  resolvedProfilesRef.current = resolvedProfiles;
  const catalystBridgeRef = useRef(catalystBridge);
  catalystBridgeRef.current = catalystBridge;
  const autoCruiseRef = useRef(autoCruise);
  autoCruiseRef.current = autoCruise;
  const audioRunningRef = useRef(audioRunning);
  audioRunningRef.current = audioRunning;

  const deployedSlices = useMemo(() => slices.filter((s) => s.deployed3D), [slices]);

  // 3D world imperative controls
  const mountRef = useRef<HTMLDivElement | null>(null);
  const pilotPosRef = useRef<THREE.Vector3>(new THREE.Vector3(0, 0, 18));
  const pilotVelRef = useRef<THREE.Vector3>(new THREE.Vector3(0, 0, 0));
  const targetPosRef = useRef<THREE.Vector3 | null>(null);
  const awardedPairsRef = useRef<Set<string>>(new Set());
  const lastRepelSoundRef = useRef<number>(0);

  const toggleAudioEngine = useCallback(() => {
    const eng = audioEngineRef.current;
    if (!eng) return;
    if (eng.isRunning()) {
      eng.stop();
      setAudioRunning(false);
    } else {
      eng.setBpm(bpm);
      eng.setProximityLayers([{ id: 'pilot', profile: pilotProfileRef.current, gain: 0.55 }]);
      eng.start();
      setAudioRunning(true);
    }
  }, [bpm]);

  const addReactionXp = useCallback(
    (text: string, kind: 'bond' | 'morph' | 'repel', xp: number) => {
      if (xp > 0) {
        setSynthXp((prev) => prev + xp);
      }
      setReactionLog((prev) => [
        { id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, text, kind, xp },
        ...prev.slice(0, 5),
      ]);
    },
    []
  );

  const handleMorphTo = useCallback(
    (targetId: string, viaName: string) => {
      const next = getResolvedProfile(targetId, profileOverrides);
      setPilotId(next.id);
      setMorphCandidate(null);
      audioEngineRef.current?.playReactionStinger('morph');
      addReactionXp(`Synthesized ${next.name} via ${viaName}`, 'morph', 45);
      onNotify(`Biosynthetic morph complete: now piloting ${next.name} (${next.formula})`);
    },
    [profileOverrides, addReactionXp, onNotify]
  );

  const jumpToFamilyCluster = useCallback(
    (family: InstrumentFamily) => {
      const match = resolvedProfiles.find(
        (p) => p.instrument.family === family && p.id !== pilotId
      );
      if (!match) return;
      const zBand = INSTRUMENT_FAMILY_META[match.instrument.family].zBand;
      targetPosRef.current = new THREE.Vector3(
        match.worldPos[0] * 46,
        match.worldPos[1] * 34,
        zBand * 14
      );
      setLockedTargetLabel(`${match.name} (${INSTRUMENT_FAMILY_META[family].label})`);
    },
    [resolvedProfiles, pilotId]
  );

  const recenterPilot = useCallback(() => {
    pilotPosRef.current.set(0, 0, INSTRUMENT_FAMILY_META[pilotProfile.instrument.family].zBand * 14);
    pilotVelRef.current.set(0, 0, 0);
    targetPosRef.current = null;
    setLockedTargetLabel(null);
  }, [pilotProfile]);

  // ═══════════════════════════════════════════════════════════════════════════
  // THREE.JS 3D CHEMICAL FLIGHT WORLD
  // ═══════════════════════════════════════════════════════════════════════════
  useEffect(() => {
    if (activeTab !== 'world3d') return;
    const container = mountRef.current;
    if (!container) return;

    const width = Math.max(320, container.clientWidth);
    const height = Math.max(460, container.clientHeight);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x090b10);
    scene.fog = new THREE.FogExp2(0x090b10, 0.0062);

    const camera = new THREE.PerspectiveCamera(54, width / height, 0.5, 420);
    camera.position.set(0, 14, 48);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // Detect software WebGL for responsive frame pacing
    const gl = renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const glRenderer = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : '';
    const isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(glRenderer);

    // Studio PBR environment reflections
    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmrem.dispose();

    // Key + Rim lighting
    const hemi = new THREE.HemisphereLight(0xcbe8ff, 0x1e1b2e, 0.75);
    scene.add(hemi);
    const keyLight = new THREE.DirectionalLight(0xfff1db, 1.4);
    keyLight.position.set(40, 55, 45);
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.9);
    rimLight.position.set(-45, -20, -35);
    scene.add(rimLight);

    // Subtle Mix Proxy spatial reference floor & equatorial rings
    const floorGrid = new THREE.GridHelper(130, 18, 0x1e3a5f, 0x111827);
    floorGrid.position.y = -42;
    scene.add(floorGrid);

    const equatorRing = new THREE.Mesh(
      new THREE.TorusGeometry(54, 0.12, 8, 96),
      new THREE.MeshBasicMaterial({ color: 0x1e40af, transparent: true, opacity: 0.35 })
    );
    equatorRing.rotation.x = Math.PI / 2;
    scene.add(equatorRing);

    // Subtle distant ambient starfield particles
    const starCount = 260;
    const starPositions = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      starPositions[i * 3] = (Math.random() - 0.5) * 260;
      starPositions[i * 3 + 1] = (Math.random() - 0.5) * 180;
      starPositions[i * 3 + 2] = (Math.random() - 0.5) * 240;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    const starMat = new THREE.PointsMaterial({
      color: 0x64748b,
      size: 0.65,
      transparent: true,
      opacity: 0.5,
    });
    scene.add(new THREE.Points(starGeo, starMat));

    // Build all dispersed molecular clusters
    const clusters: ClusterEntity[] = [];
    const hitMeshes: THREE.Mesh[] = [];
    const hitMeshToCluster = new Map<THREE.Object3D, ClusterEntity>();

    const seedOffset = dispersionSeed * 1.37;

    resolvedProfilesRef.current.forEach((profile, idx) => {
      const famMeta = INSTRUMENT_FAMILY_META[profile.instrument.family];
      const jitterX = dispersionSeed > 0 ? Math.sin(idx * 3.1 + seedOffset) * 12 : 0;
      const jitterY = dispersionSeed > 0 ? Math.cos(idx * 2.7 + seedOffset) * 9 : 0;
      const basePos = new THREE.Vector3(
        profile.worldPos[0] * 46 + jitterX,
        profile.worldPos[1] * 34 + jitterY,
        famMeta.zBand * 14 + ((idx % 3) - 1) * 3.5
      );
      const { group, hitSphere } = buildMoleculeClusterMesh(
        profile,
        profile.name,
        `${profile.shortCode} · ${famMeta.label}`,
        false,
        false
      );
      group.position.copy(basePos);
      scene.add(group);
      const entity: ClusterEntity = {
        id: `chem-${profile.id}`,
        label: profile.name,
        profileId: profile.id,
        group,
        hitSphere,
        basePos,
        phase: idx * 0.65,
        isSlice: false,
      };
      clusters.push(entity);
      hitMeshes.push(hitSphere);
      hitMeshToCluster.set(hitSphere, entity);
    });

    // Add deployed beat slices from Beat Slicer as live 3D molecular instruments!
    deployedSlices.forEach((slice, idx) => {
      const prof = getResolvedProfile(slice.chemicalId, profileOverrides);
      const famMeta = INSTRUMENT_FAMILY_META[prof.instrument.family];
      const angle = (idx / Math.max(1, deployedSlices.length)) * Math.PI * 2;
      const basePos = new THREE.Vector3(
        prof.worldPos[0] * 44 + Math.cos(angle) * 9,
        prof.worldPos[1] * 32 + Math.sin(angle) * 7,
        famMeta.zBand * 14 + 4
      );
      const { group, hitSphere } = buildMoleculeClusterMesh(
        prof,
        slice.name,
        `SLICE · ${prof.shortCode}`,
        true,
        false
      );
      group.position.copy(basePos);
      scene.add(group);
      const entity: ClusterEntity = {
        id: `slice-${slice.id}`,
        label: slice.name,
        profileId: prof.id,
        group,
        hitSphere,
        basePos,
        phase: idx * 1.1,
        isSlice: true,
        sliceNode: slice,
      };
      clusters.push(entity);
      hitMeshes.push(hitSphere);
      hitMeshToCluster.set(hitSphere, entity);
    });

    // Add multiuser live Jam / Profile network beacons (wbms_network_3d_3 style)
    const networkLinkPoints: number[] = [];
    jams.slice(0, 6).forEach((jam, idx) => {
      const prof = resolvedProfilesRef.current[idx % resolvedProfilesRef.current.length];
      const famMeta = INSTRUMENT_FAMILY_META[prof.instrument.family];
      const basePos = new THREE.Vector3(
        prof.worldPos[0] * 38 + 11 * Math.cos(idx * 1.4),
        prof.worldPos[1] * 28 + 10 * Math.sin(idx * 1.4),
        famMeta.zBand * 13 - 6
      );
      const { group, hitSphere } = buildMoleculeClusterMesh(
        prof,
        `Jam: ${jam.title}`,
        `LIVE ROOM · ${prof.shortCode}`,
        false,
        true
      );
      group.position.copy(basePos);
      scene.add(group);
      const entity: ClusterEntity = {
        id: `jam-${jam.id}`,
        label: `Jam: ${jam.title}`,
        profileId: prof.id,
        group,
        hitSphere,
        basePos,
        phase: idx * 0.9,
        isSlice: false,
        jamId: jam.id,
      };
      clusters.push(entity);
      hitMeshes.push(hitSphere);
      hitMeshToCluster.set(hitSphere, entity);

      // Network filament to its host chemical
      const hostCluster = clusters.find((c) => c.id === `chem-${prof.id}`);
      if (hostCluster) {
        networkLinkPoints.push(
          basePos.x,
          basePos.y,
          basePos.z,
          hostCluster.basePos.x,
          hostCluster.basePos.y,
          hostCluster.basePos.z
        );
      }
    });

    publicProfiles.slice(0, 5).forEach((pub, idx) => {
      const prof =
        resolvedProfilesRef.current[(idx * 3 + 2) % resolvedProfilesRef.current.length];
      const famMeta = INSTRUMENT_FAMILY_META[prof.instrument.family];
      const basePos = new THREE.Vector3(
        prof.worldPos[0] * 40 - 11 * Math.sin(idx * 1.7),
        prof.worldPos[1] * 30 + 9 * Math.cos(idx * 1.7),
        famMeta.zBand * 13 + 6
      );
      const { group, hitSphere } = buildMoleculeClusterMesh(
        prof,
        pub.displayName,
        `@${pub.fazeHandle || 'proxy'} · ${prof.shortCode}`,
        false,
        true
      );
      group.position.copy(basePos);
      scene.add(group);
      const entity: ClusterEntity = {
        id: `profile-${pub.uid}`,
        label: pub.displayName,
        profileId: prof.id,
        group,
        hitSphere,
        basePos,
        phase: idx * 1.3,
        isSlice: false,
        publicProfile: pub,
      };
      clusters.push(entity);
      hitMeshes.push(hitSphere);
      hitMeshToCluster.set(hitSphere, entity);

      const hostCluster = clusters.find((c) => c.id === `chem-${prof.id}`);
      if (hostCluster) {
        networkLinkPoints.push(
          basePos.x,
          basePos.y,
          basePos.z,
          hostCluster.basePos.x,
          hostCluster.basePos.y,
          hostCluster.basePos.z
        );
      }
    });

    // Subtle network filaments between biosynthetic pathway steps & live rooms
    BIOSYNTHETIC_PATHWAYS.forEach((pw) => {
      for (let i = 0; i < pw.steps.length - 1; i++) {
        const a = clusters.find((c) => c.id === `chem-${pw.steps[i].compoundId}`);
        const b = clusters.find((c) => c.id === `chem-${pw.steps[i + 1].compoundId}`);
        if (a && b) {
          networkLinkPoints.push(
            a.basePos.x,
            a.basePos.y,
            a.basePos.z,
            b.basePos.x,
            b.basePos.y,
            b.basePos.z
          );
        }
      }
    });

    if (networkLinkPoints.length > 0) {
      const netGeo = new THREE.BufferGeometry();
      netGeo.setAttribute('position', new THREE.Float32BufferAttribute(networkLinkPoints, 3));
      const netMat = new THREE.LineBasicMaterial({
        color: 0x3b82f6,
        transparent: true,
        opacity: 0.16,
      });
      scene.add(new THREE.LineSegments(netGeo, netMat));
    }

    // Pilot molecule
    const pilotMesh = buildPilotMesh(pilotProfileRef.current);
    pilotMesh.position.copy(pilotPosRef.current);
    scene.add(pilotMesh);

    // Dynamic Proximity Tether Lines (up to 3 bonded clusters)
    const tetherPositions = new Float32Array(3 * 2 * 3);
    const tetherGeo = new THREE.BufferGeometry();
    tetherGeo.setAttribute('position', new THREE.BufferAttribute(tetherPositions, 3));
    const tetherMat = new THREE.LineBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.9,
    });
    const tetherLines = new THREE.LineSegments(tetherGeo, tetherMat);
    tetherLines.frustumCulled = false;
    scene.add(tetherLines);

    // Antagonist Repulsion Barrier Ring
    const repelRing = new THREE.Mesh(
      new THREE.TorusGeometry(4.2, 0.14, 10, 36),
      new THREE.MeshBasicMaterial({
        color: 0xf43f5e,
        transparent: true,
        opacity: 0,
      })
    );
    repelRing.visible = false;
    scene.add(repelRing);

    // Input state (WASD + Arrows + Mouse Orbit + Click Raycast)
    const keys = new Set<string>();
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        document.activeElement &&
        ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)
      ) {
        return;
      }
      const k = e.key.toLowerCase();
      if (['w', 'a', 's', 'd', 'q', 'e', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) {
        keys.add(k);
        targetPosRef.current = null;
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keys.delete(e.key.toLowerCase());
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    let orbitYaw = 0;
    let orbitPitch = 0.24;
    let camDist = 30;
    let dragging = false;
    let dragMoved = false;
    let lastX = 0;
    let lastY = 0;

    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();

    const onPointerDown = (e: PointerEvent) => {
      dragging = true;
      dragMoved = false;
      lastX = e.clientX;
      lastY = e.clientY;
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      if (Math.abs(dx) + Math.abs(dy) > 3) dragMoved = true;
      orbitYaw -= dx * 0.006;
      orbitPitch = Math.max(-0.9, Math.min(1.1, orbitPitch + dy * 0.005));
      lastX = e.clientX;
      lastY = e.clientY;
    };
    const onPointerUp = (e: PointerEvent) => {
      if (!dragging) return;
      dragging = false;
      if (!dragMoved) {
        const rect = renderer.domElement.getBoundingClientRect();
        pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(pointerNdc, camera);
        const hits = raycaster.intersectObjects(hitMeshes, false);
        if (hits.length > 0) {
          const hitEntity = hitMeshToCluster.get(hits[0].object);
          if (hitEntity) {
            targetPosRef.current = hitEntity.group.position.clone();
            setLockedTargetLabel(hitEntity.label);
            if (hitEntity.jamId) {
              onNotify(`Targeting live Jam room: ${hitEntity.label}`);
            } else if (hitEntity.publicProfile) {
              onNotify(`Targeting ${hitEntity.publicProfile.displayName}'s Proxy signature`);
            }
          }
        }
      }
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      camDist = Math.max(14, Math.min(72, camDist + e.deltaY * 0.025));
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('wheel', onWheel, { passive: false });

    const onResize = () => {
      if (!container) return;
      const w = Math.max(320, container.clientWidth);
      const h = Math.max(460, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    // Pre-allocated scratch vectors (zero GC churn per frame)
    const tmpForward = new THREE.Vector3();
    const tmpRight = new THREE.Vector3();
    const tmpUp = new THREE.Vector3(0, 1, 0);
    const tmpDir = new THREE.Vector3();
    const desiredCamPos = new THREE.Vector3();
    const lookTarget = new THREE.Vector3();

    let alive = true;
    let rafId = 0;
    let swTimerId: number | null = null;
    let lastTime = performance.now();
    let lastUiSync = 0;
    let repelAlpha = 0;

    const tick = () => {
      if (!alive) return;
      const now = performance.now();
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      const tSec = now * 0.001;

      const pPos = pilotPosRef.current;
      const pVel = pilotVelRef.current;

      // Camera basis for intuitive WASD flight
      tmpForward.set(-Math.sin(orbitYaw), 0, -Math.cos(orbitYaw)).normalize();
      tmpRight.crossVectors(tmpForward, tmpUp).normalize();

      const accel = 44;
      if (keys.has('w') || keys.has('arrowup')) pVel.addScaledVector(tmpForward, accel * dt);
      if (keys.has('s') || keys.has('arrowdown')) pVel.addScaledVector(tmpForward, -accel * dt);
      if (keys.has('d') || keys.has('arrowright')) pVel.addScaledVector(tmpRight, accel * dt);
      if (keys.has('a') || keys.has('arrowleft')) pVel.addScaledVector(tmpRight, -accel * dt);
      if (keys.has('e')) pVel.y += accel * 0.85 * dt;
      if (keys.has('q')) pVel.y -= accel * 0.85 * dt;

      // Click-to-gravitate autopilot
      if (targetPosRef.current) {
        tmpDir.subVectors(targetPosRef.current, pPos);
        const dist = tmpDir.length();
        if (dist > 4.2) {
          tmpDir.normalize();
          pVel.addScaledVector(tmpDir, Math.min(34, dist * 1.4) * dt);
        } else {
          targetPosRef.current = null;
        }
      } else if (autoCruiseRef.current && keys.size === 0) {
        // Gentle orbital cruise through the chemical space
        const cruiseX = Math.cos(tSec * 0.28) * 34;
        const cruiseY = Math.sin(tSec * 0.37) * 18;
        const cruiseZ =
          INSTRUMENT_FAMILY_META[pilotProfileRef.current.instrument.family].zBand * 14 +
          Math.sin(tSec * 0.21) * 12;
        tmpDir.set(cruiseX - pPos.x, cruiseY - pPos.y, cruiseZ - pPos.z);
        if (tmpDir.lengthSq() > 1) {
          tmpDir.normalize();
          pVel.addScaledVector(tmpDir, 18 * dt);
        }
      }

      // Smooth inertial damping & world bounds
      pVel.multiplyScalar(Math.pow(0.18, dt));
      pPos.addScaledVector(pVel, dt);
      pPos.x = Math.max(-72, Math.min(72, pPos.x));
      pPos.y = Math.max(-44, Math.min(44, pPos.y));
      pPos.z = Math.max(-52, Math.min(52, pPos.z));

      pilotMesh.position.copy(pPos);
      const r1 = pilotMesh.getObjectByName('pilotRing1');
      const r2 = pilotMesh.getObjectByName('pilotRing2');
      if (r1) r1.rotation.z = tSec * 1.4;
      if (r2) r2.rotation.y = -tSec * 1.1;

      // Animate clusters & evaluate proximity mixing
      const currentPilot = pilotProfileRef.current;
      const nearbyBonded: BondedEntry[] = [];
      let closestRepel: { entity: ClusterEntity; dist: number; compat: MixCompatibilityResult } | null =
        null;

      for (let i = 0; i < clusters.length; i++) {
        const c = clusters[i];
        c.group.position.x = c.basePos.x + Math.sin(tSec * 0.55 + c.phase) * 0.7;
        c.group.position.y = c.basePos.y + Math.cos(tSec * 0.45 + c.phase) * 0.9;
        c.group.rotation.y = tSec * 0.22 + c.phase;

        const dist = pPos.distanceTo(c.group.position);
        if (dist <= PROXIMITY_RADIUS) {
          const targetProf =
            resolvedProfilesRef.current.find((p) => p.id === c.profileId) ||
            resolvedProfilesRef.current[0];
          const compat = evaluateChemicalMixCompatibility(
            currentPilot,
            targetProf,
            catalystBridgeRef.current
          );
          if (compat.compatible) {
            nearbyBonded.push({
              clusterId: c.id,
              label: c.label,
              profile: targetProf,
              distance: dist,
              compat,
              isSlice: c.isSlice,
            });
          } else if (dist <= REPEL_RADIUS) {
            if (!closestRepel || dist < closestRepel.dist) {
              closestRepel = { entity: c, dist, compat };
            }
          }
        }
      }

      nearbyBonded.sort((a, b) => a.distance - b.distance);
      const topBonded = nearbyBonded.slice(0, 3);

      // Update glowing tether beams to top 3 compatible clusters
      const tetherAttr = tetherGeo.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < 3; i++) {
        const b = topBonded[i];
        const baseIdx = i * 6;
        if (b) {
          const ent = clusters.find((c) => c.id === b.clusterId);
          if (ent) {
            tetherPositions[baseIdx] = pPos.x;
            tetherPositions[baseIdx + 1] = pPos.y;
            tetherPositions[baseIdx + 2] = pPos.z;
            tetherPositions[baseIdx + 3] = ent.group.position.x;
            tetherPositions[baseIdx + 4] = ent.group.position.y;
            tetherPositions[baseIdx + 5] = ent.group.position.z;
          }
        } else {
          tetherPositions[baseIdx] = 0;
          tetherPositions[baseIdx + 1] = -999;
          tetherPositions[baseIdx + 2] = 0;
          tetherPositions[baseIdx + 3] = 0;
          tetherPositions[baseIdx + 4] = -999;
          tetherPositions[baseIdx + 5] = 0;
        }
      }
      tetherAttr.needsUpdate = true;

      // Apply elastic repulsion barrier when approaching incompatible instrument / antagonist
      if (closestRepel) {
        tmpDir.subVectors(pPos, closestRepel.entity.group.position);
        if (tmpDir.lengthSq() > 0.01) {
          tmpDir.normalize();
          const pushStrength = (REPEL_RADIUS - closestRepel.dist) * 2.2;
          pVel.addScaledVector(tmpDir, pushStrength * dt * 8);
          targetPosRef.current = null;

          repelRing.visible = true;
          repelRing.position.lerpVectors(pPos, closestRepel.entity.group.position, 0.5);
          repelRing.lookAt(pPos);
          repelAlpha = 0.85;

          if (now - lastRepelSoundRef.current > 1200) {
            lastRepelSoundRef.current = now;
            if (audioRunningRef.current) {
              audioEngineRef.current?.playReactionStinger('repel');
            }
            setRepelNotice({
              targetName: closestRepel.entity.label,
              reason: closestRepel.compat.reason,
              at: now,
            });
          }
        }
      }

      if (repelAlpha > 0.01) {
        repelAlpha = Math.max(0, repelAlpha - dt * 1.4);
        (repelRing.material as THREE.MeshBasicMaterial).opacity = repelAlpha;
        repelRing.visible = repelAlpha > 0.02;
      }

      // Smooth spring follow camera
      const horiz = Math.cos(orbitPitch) * camDist;
      desiredCamPos.set(
        pPos.x + Math.sin(orbitYaw) * horiz,
        pPos.y + Math.sin(orbitPitch) * camDist + 4,
        pPos.z + Math.cos(orbitYaw) * horiz
      );
      camera.position.lerp(desiredCamPos, Math.min(1, dt * 6));
      lookTarget.lerp(pPos, Math.min(1, dt * 10));
      camera.lookAt(lookTarget);

      // Update live Web Audio proximity mixer & throttled React HUD (~7Hz)
      if (now - lastUiSync > 140) {
        lastUiSync = now;
        setBondedEntries(topBonded);
        setPilotCoords([
          Number((pPos.x / 46).toFixed(2)),
          Number((pPos.y / 34).toFixed(2)),
          Number((pPos.z / 14).toFixed(2)),
        ]);

        // Check for ready biosynthetic pathway morph
        const morphHit = topBonded.find(
          (b) => b.compat.morphTargetId && b.distance <= MORPH_RADIUS
        );
        if (morphHit && morphHit.compat.morphTargetId) {
          const nextProf = resolvedProfilesRef.current.find(
            (p) => p.id === morphHit.compat.morphTargetId
          );
          if (nextProf && nextProf.id !== currentPilot.id) {
            setMorphCandidate({
              targetId: nextProf.id,
              targetName: nextProf.name,
              viaName: morphHit.label,
            });
          } else {
            setMorphCandidate(null);
          }
        } else {
          setMorphCandidate(null);
        }

        // Award first-time Synthesis XP for unique compatible reactions
        for (const b of topBonded) {
          if (b.distance < 15 && b.profile.id !== currentPilot.id) {
            const pairKey = [currentPilot.id, b.profile.id, b.isSlice ? 's' : 'c']
              .sort()
              .join('|');
            if (!awardedPairsRef.current.has(pairKey)) {
              awardedPairsRef.current.add(pairKey);
              const xpGain = b.compat.relation === 'DIRECT' ? 35 : b.isSlice ? 30 : 20;
              if (audioRunningRef.current) {
                audioEngineRef.current?.playReactionStinger('bond');
              }
              addReactionXp(
                `${currentPilot.shortCode} + ${b.label} (${b.compat.relation})`,
                'bond',
                xpGain
              );
            }
          }
        }

        // Feed live proximity audio engine
        const audioLayers: ActiveProximityLayer[] = [
          { id: 'pilot', profile: currentPilot, gain: 0.48 },
        ];
        for (const b of topBonded) {
          const proximityGain = Math.max(0.12, Math.min(0.95, 1 - b.distance / PROXIMITY_RADIUS));
          const ent = clusters.find((c) => c.id === b.clusterId);
          const sliceBuf = ent?.sliceNode
            ? buffersMapRef.current.get(ent.sliceNode.bufferId)
            : undefined;
          audioLayers.push({
            id: b.clusterId,
            profile: b.profile,
            gain: proximityGain * (ent?.sliceNode ? ent.sliceNode.volume : 0.8),
            slice:
              ent?.sliceNode && sliceBuf
                ? {
                    buffer: sliceBuf,
                    start: ent.sliceNode.sliceStart,
                    end: ent.sliceNode.sliceEnd,
                  }
                : undefined,
          });
        }
        audioEngineRef.current?.setProximityLayers(audioLayers);
      }

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        swTimerId = window.setTimeout(tick, 40);
      } else {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    if (isSoftwareGl) {
      swTimerId = window.setTimeout(tick, 16);
    } else {
      rafId = window.requestAnimationFrame(tick);
    }

    return () => {
      alive = false;
      if (rafId) window.cancelAnimationFrame(rafId);
      if (swTimerId !== null) window.clearTimeout(swTimerId);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('wheel', onWheel);

      // Strict GPU memory & context disposal (Tauri WebView2 safe)
      scene.traverse((obj) => {
        if ((obj as THREE.Mesh).geometry) {
          (obj as THREE.Mesh).geometry.dispose();
        }
        const mat = (obj as THREE.Mesh).material;
        if (mat) {
          const mats = Array.isArray(mat) ? mat : [mat];
          mats.forEach((m) => {
            const anyM = m as unknown as Record<string, unknown>;
            if (anyM.map && typeof (anyM.map as THREE.Texture).dispose === 'function') {
              (anyM.map as THREE.Texture).dispose();
            }
            m.dispose();
          });
        }
      });
      envTarget.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      container.innerHTML = '';
    };
  }, [
    activeTab,
    pilotId,
    dispersionSeed,
    deployedSlices,
    jams,
    publicProfiles,
    profileOverrides,
    addReactionXp,
    onNotify,
  ]);

  // ═══════════════════════════════════════════════════════════════════════════
  // BEAT SLICER LOGIC (Pure Web Audio API, Node Graph + Bar Sequencer)
  // ═══════════════════════════════════════════════════════════════════════════
  const handleLoadProceduralKit = useCallback(
    (family: InstrumentFamily) => {
      const ctx = audioEngineRef.current?.ensureContext();
      if (!ctx) return;
      const buf = generateProceduralKitBuffer(ctx, bpm, family);
      const bufferId = `kit-${family}-${Date.now()}`;
      buffersMapRef.current.set(bufferId, buf);
      const label = INSTRUMENT_FAMILY_META[family].label.split(' ')[0];
      const newNodes = sliceAudioBufferBpmMatched(buf, bpm, bufferId, `${label} Kit`, 680, 270);
      // Force family alignment with chosen kit
      const familyChems = resolvedProfiles.filter((p) => p.instrument.family === family);
      const alignedNodes = newNodes.map((n, idx) => ({
        ...n,
        instrumentFamily: family,
        chemicalId: familyChems[idx % Math.max(1, familyChems.length)]?.id || n.chemicalId,
      }));
      setSlices((prev) => [...prev, ...alignedNodes]);
      if (alignedNodes.length > 0) {
        setSelectedSliceId(alignedNodes[0].id);
        // Auto-chain first 4 slices into a ready-to-play track group
        const autoConns: SliceConnection[] = [];
        for (let i = 0; i < Math.min(3, alignedNodes.length - 1); i++) {
          autoConns.push({
            id: `c-${Date.now()}-${i}`,
            fromId: alignedNodes[i].id,
            toId: alignedNodes[i + 1].id,
          });
        }
        setConnections((prev) => [...prev, ...autoConns]);
      }
      onNotify(`Generated & sliced ${alignedNodes.length} ${label} beats (${bpm} BPM)`);
    },
    [bpm, resolvedProfiles, onNotify]
  );

  const handleUploadAudioFiles = useCallback(
    async (files: FileList | null) => {
      if (!files || files.length === 0) return;
      const ctx = audioEngineRef.current?.ensureContext();
      if (!ctx) return;
      let totalAdded = 0;
      for (const file of Array.from(files)) {
        try {
          const arrBuf = await file.arrayBuffer();
          const decoded = await ctx.decodeAudioData(arrBuf);
          const bufferId = `upload-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
          buffersMapRef.current.set(bufferId, decoded);
          const cleanName = file.name.replace(/\.[^/.]+$/, '').slice(0, 14);
          const newNodes = sliceAudioBufferBpmMatched(decoded, bpm, bufferId, cleanName, 680, 270);
          setSlices((prev) => [...prev, ...newNodes]);
          if (newNodes.length > 0) setSelectedSliceId(newNodes[0].id);
          totalAdded += newNodes.length;
        } catch {
          onNotify(`Could not decode ${file.name}`, 'warning');
        }
      }
      if (totalAdded > 0) {
        onNotify(`Sliced ${totalAdded} transient beats and mapped them to Chemical Profiles`);
      }
    },
    [bpm, onNotify]
  );

  // Build track groups (connected chains of slices)
  const trackGroups = useMemo(() => {
    const visited = new Set<string>();
    const groups: SlicedBeatNode[][] = [];
    const adj = new Map<string, string[]>();
    connections.forEach((c) => {
      adj.set(c.fromId, [...(adj.get(c.fromId) || []), c.toId]);
      adj.set(c.toId, [...(adj.get(c.toId) || []), c.fromId]);
    });

    for (const node of slices) {
      if (visited.has(node.id)) continue;
      const stack = [node.id];
      const component: SlicedBeatNode[] = [];
      while (stack.length > 0) {
        const cur = stack.pop()!;
        if (visited.has(cur)) continue;
        visited.add(cur);
        const found = slices.find((s) => s.id === cur);
        if (found) component.push(found);
        for (const nxt of adj.get(cur) || []) {
          if (!visited.has(nxt)) stack.push(nxt);
        }
      }
      component.sort((a, b) => a.x - b.x);
      if (component.length > 0) groups.push(component);
    }
    return groups;
  }, [slices, connections]);

  // Beat Slicer sequencer loop
  useEffect(() => {
    if (!slicerPlaying) {
      if (slicerTimerRef.current !== null) {
        window.clearInterval(slicerTimerRef.current);
        slicerTimerRef.current = null;
      }
      return;
    }
    const stepsPerBar = slicerGrid;
    const totalSteps = stepsPerBar * slicerBars;
    const stepMs = ((60 / bpm) * 4 * 1000) / stepsPerBar;
    let step = 0;

    const playStep = () => {
      setSlicerStep(step);
      trackGroups.forEach((group) => {
        if (group.length === 0) return;
        const node = group[step % group.length];
        if (!node || node.muted) return;
        const buf = buffersMapRef.current.get(node.bufferId);
        if (buf) {
          audioEngineRef.current?.triggerSliceAt(buf, node.sliceStart, node.sliceEnd, node.volume);
        }
      });
      step = (step + 1) % Math.max(1, totalSteps);
    };

    playStep();
    slicerTimerRef.current = window.setInterval(playStep, Math.max(60, stepMs));
    return () => {
      if (slicerTimerRef.current !== null) {
        window.clearInterval(slicerTimerRef.current);
        slicerTimerRef.current = null;
      }
    };
  }, [slicerPlaying, bpm, slicerGrid, slicerBars, trackGroups]);

  // Draw Beat Slicer interactive Node Graph canvas
  useEffect(() => {
    if (activeTab !== 'slicer') return;
    const canvas = slicerCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    // Subtle dark grid
    ctx.fillStyle = '#090B10';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(255,255,255,0.04)';
    ctx.lineWidth = 1;
    for (let gx = 0; gx < w; gx += 40) {
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, h);
      ctx.stroke();
    }
    for (let gy = 0; gy < h; gy += 40) {
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(w, gy);
      ctx.stroke();
    }

    // Draw connection lines
    connections.forEach((conn) => {
      const a = slices.find((s) => s.id === conn.fromId);
      const b = slices.find((s) => s.id === conn.toId);
      if (!a || !b) return;
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    });

    // Draw slice nodes
    slices.forEach((node) => {
      const prof = getResolvedProfile(node.chemicalId, profileOverrides);
      const famColor = INSTRUMENT_FAMILY_META[prof.instrument.family].color;
      const isSelected = node.id === selectedSliceId;
      const isConnectSource = node.id === connectSourceId;
      const r = 20 + node.volume * 6;

      ctx.beginPath();
      ctx.arc(node.x, node.y, r, 0, Math.PI * 2);
      ctx.fillStyle = node.muted ? '#1F2937' : '#131722';
      ctx.fill();
      ctx.lineWidth = isSelected || isConnectSource ? 3 : 2;
      ctx.strokeStyle = isConnectSource
        ? '#22D3EE'
        : node.deployed3D
          ? '#22C55E'
          : isSelected
            ? '#F3F4F6'
            : famColor;
      ctx.stroke();

      // Volume ring arc
      ctx.beginPath();
      ctx.arc(node.x, node.y, r + 4, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (node.volume / 1.5));
      ctx.strokeStyle = famColor;
      ctx.lineWidth = 2;
      ctx.stroke();

      // Short chemical code inside node
      ctx.fillStyle = node.muted ? '#6B7280' : '#F3F4F6';
      ctx.font = '600 11px ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(prof.shortCode, node.x, node.y + 4);

      // Slice name below node
      ctx.fillStyle = '#9CA3AF';
      ctx.font = '500 10px Inter, system-ui, sans-serif';
      ctx.fillText(node.name.slice(0, 14), node.x, node.y + r + 15);
    });
  }, [activeTab, slices, connections, selectedSliceId, connectSourceId, profileOverrides]);

  const handleSlicerPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = slicerCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * canvas.width;
    const y = ((e.clientY - rect.top) / rect.height) * canvas.height;

    const hit = slices.find((n) => Math.hypot(n.x - x, n.y - y) <= 28);
    if (hit) {
      if (e.shiftKey) {
        if (!connectSourceId) {
          setConnectSourceId(hit.id);
        } else if (connectSourceId !== hit.id) {
          const exists = connections.some(
            (c) =>
              (c.fromId === connectSourceId && c.toId === hit.id) ||
              (c.fromId === hit.id && c.toId === connectSourceId)
          );
          if (!exists) {
            setConnections((prev) => [
              ...prev,
              { id: `conn-${Date.now()}`, fromId: connectSourceId, toId: hit.id },
            ]);
          }
          setConnectSourceId(null);
        }
        return;
      }
      setConnectSourceId(null);
      setSelectedSliceId(hit.id);
      dragSliceRef.current = { id: hit.id, dx: hit.x - x, dy: hit.y - y };
      const buf = buffersMapRef.current.get(hit.bufferId);
      if (buf && !hit.muted) {
        audioEngineRef.current?.triggerSliceAt(buf, hit.sliceStart, hit.sliceEnd, hit.volume);
      }
      return;
    }

    // Click near a connection line to split it
    const lineHit = connections.find((conn) => {
      const a = slices.find((s) => s.id === conn.fromId);
      const b = slices.find((s) => s.id === conn.toId);
      if (!a || !b) return false;
      const lenSq = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
      if (lenSq < 1) return false;
      const t = Math.max(0, Math.min(1, ((x - a.x) * (b.x - a.x) + (y - a.y) * (b.y - a.y)) / lenSq));
      const px = a.x + t * (b.x - a.x);
      const py = a.y + t * (b.y - a.y);
      return Math.hypot(x - px, y - py) <= 9;
    });
    if (lineHit) {
      setConnections((prev) => prev.filter((c) => c.id !== lineHit.id));
    }
  };

  const handleSlicerPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragSliceRef.current;
    const canvas = slicerCanvasRef.current;
    if (!drag || !canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = Math.max(28, Math.min(canvas.width - 28, ((e.clientX - rect.left) / rect.width) * canvas.width + drag.dx));
    const y = Math.max(28, Math.min(canvas.height - 32, ((e.clientY - rect.top) / rect.height) * canvas.height + drag.dy));
    setSlices((prev) => prev.map((s) => (s.id === drag.id ? { ...s, x, y } : s)));
  };

  const handleSlicerPointerUp = () => {
    dragSliceRef.current = null;
  };

  const handleSlicerContextMenu = (e: React.MouseEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const canvas = slicerCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * canvas.width;
    const y = ((e.clientY - rect.top) / rect.height) * canvas.height;
    const hit = slices.find((n) => Math.hypot(n.x - x, n.y - y) <= 28);
    if (hit) {
      setSlices((prev) => prev.map((s) => (s.id === hit.id ? { ...s, muted: !s.muted } : s)));
    }
  };

  const handleSlicerWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    const canvas = slicerCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * canvas.width;
    const y = ((e.clientY - rect.top) / rect.height) * canvas.height;
    const hit = slices.find((n) => Math.hypot(n.x - x, n.y - y) <= 30);
    if (hit) {
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.1 : -0.1;
      setSlices((prev) =>
        prev.map((s) =>
          s.id === hit.id
            ? { ...s, volume: Number(Math.max(0.1, Math.min(1.5, s.volume + delta)).toFixed(2)) }
            : s
        )
      );
    }
  };

  const selectedSlice = useMemo(
    () => slices.find((s) => s.id === selectedSliceId) || null,
    [slices, selectedSliceId]
  );

  // Filtered Chem Profiles
  const filteredProfiles = useMemo(() => {
    const q = profileSearch.trim().toLowerCase();
    return resolvedProfiles.filter((p) => {
      if (profileFilterClass === 'core7' && !p.core7) return false;
      if (profileFilterClass === 'amino' && p.category !== 'amino') return false;
      if (profileFilterClass === 'neurotransmitter' && p.category !== 'neurotransmitter')
        return false;
      if (profileFilterFamily !== 'all' && p.instrument.family !== profileFilterFamily)
        return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.shortCode.toLowerCase().includes(q) ||
        p.instrument.roleLabel.toLowerCase().includes(q) ||
        p.metaphors.some((m) => m.toLowerCase().includes(q)) ||
        p.dramaticNote.toLowerCase().includes(q)
      );
    });
  }, [resolvedProfiles, profileSearch, profileFilterClass, profileFilterFamily]);

  const aminoList = useMemo(
    () => resolvedProfiles.filter((p) => p.category === 'amino'),
    [resolvedProfiles]
  );
  const ntList = useMemo(
    () => resolvedProfiles.filter((p) => p.category === 'neurotransmitter'),
    [resolvedProfiles]
  );

  const selectedMatrixCell = useMemo(() => {
    if (!matrixSelection) return null;
    const amino = resolvedProfiles.find((p) => p.id === matrixSelection.aminoId);
    const nt = resolvedProfiles.find((p) => p.id === matrixSelection.ntId);
    if (!amino || !nt) return null;
    return {
      amino,
      nt,
      compat: evaluateChemicalMixCompatibility(amino, nt, catalystBridge),
      rx: getReactionBetween(amino.id, nt.id),
    };
  }, [matrixSelection, resolvedProfiles, catalystBridge]);

  const updateInstrumentOverride = useCallback(
    (chemId: string, patch: Partial<ChemicalProfile['instrument']>) => {
      setProfileOverrides((prev) => ({
        ...prev,
        [chemId]: { ...(prev[chemId] || {}), ...patch },
      }));
    },
    []
  );

  return (
    <div className="flex flex-col h-full min-h-[620px] bg-[#0B0C0E] text-[#F3F4F6] border border-white/[0.08] rounded-xl overflow-hidden">
      {/* Compact Workspace Header */}
      <div className="px-4 py-2.5 bg-[#0F1218] border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {(
            [
              ['world3d', '3D Chem World', Atom],
              ['slicer', `Beat Slicer${slices.length > 0 ? ` (${slices.length})` : ''}`, Scissors],
              ['profiles', 'Chem Profiles', Sliders],
              ['matrix', 'Pathway Matrix', GitBranch],
            ] as Array<[ChemWorkspaceTab, string, React.ComponentType<{ className?: string }>]>
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                activeTab === id
                  ? 'bg-[#1D222E] text-[#F3F4F6] border border-white/15'
                  : 'text-[#9CA3AF] hover:text-white border border-transparent'
              }`}
            >
              <Icon className="w-3.5 h-3.5 text-[#E08E45]" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {/* Live Synthesis Progression & Master Audio Switch */}
        <div className="flex items-center gap-3 text-xs">
          <div className="hidden md:flex items-center gap-2 font-mono text-[11px] text-[#9CA3AF]">
            <span style={{ color: INSTRUMENT_FAMILY_META[pilotProfile.instrument.family].color }}>
              {pilotProfile.shortCode}
            </span>
            <span>·</span>
            <span className="text-[#F3F4F6] tabular-nums">{synthXp} XP</span>
            <span className="text-[#E08E45]">{getRankTitle(synthXp)}</span>
          </div>

          <button
            type="button"
            onClick={toggleAudioEngine}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
              audioRunning
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                : 'bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59]'
            }`}
          >
            {audioRunning ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
            <span>{audioRunning ? 'Proxy Audio Live' : 'Start Proxy Audio'}</span>
          </button>
        </div>
      </div>

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* TAB 1: 3D CHEMICAL FLIGHT WORLD                                     */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      {activeTab === 'world3d' && (
        <div className="relative flex-1 min-h-[540px] flex flex-col bg-[#090B10] overflow-hidden">
          {/* Dedicated empty Three.js WebGL canvas host */}
          <div
            ref={mountRef}
            className="flex-1 min-h-[480px] w-full cursor-grab active:cursor-grabbing"
          />

          {/* Minimal Top-Left Telemetry Readout (solid dark, zero backdrop-blur over WebGL) */}
          <div className="pointer-events-auto absolute top-3 left-3 w-72 max-w-[calc(100%-24px)] rounded-lg bg-[#0B0C0E]/92 border border-white/10 p-3 space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[10px] font-mono uppercase tracking-wider text-[#9CA3AF]">
                  Piloting Chemical
                </div>
                <div className="text-sm font-display font-semibold text-[#F3F4F6] truncate">
                  {pilotProfile.name}{' '}
                  <span className="font-mono text-[11px] text-[#9CA3AF]">
                    {pilotProfile.formula}
                  </span>
                </div>
              </div>
              <span
                className="text-[10px] font-mono px-1.5 py-0.5 rounded border shrink-0"
                style={{
                  color: INSTRUMENT_FAMILY_META[pilotProfile.instrument.family].color,
                  borderColor: `${INSTRUMENT_FAMILY_META[pilotProfile.instrument.family].color}55`,
                }}
              >
                {INSTRUMENT_FAMILY_META[pilotProfile.instrument.family].label}
              </span>
            </div>

            <div className="flex items-center justify-between text-[11px] font-mono text-[#9CA3AF] tabular-nums border-t border-white/[0.06] pt-1.5">
              <span>
                X:{pilotCoords[0]} Y:{pilotCoords[1]} Z:{pilotCoords[2]}
              </span>
              <span>{deployedSlices.length} slices in 3D</span>
            </div>

            {lockedTargetLabel && (
              <div className="text-[11px] text-cyan-300 truncate">
                Gravitating → {lockedTargetLabel}
              </div>
            )}

            {/* Active Bonded Mix Stack (up to 3 compatible chemicals) */}
            <div className="space-y-1 border-t border-white/[0.06] pt-1.5">
              <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-[#9CA3AF]">
                <span>Proximity Mix Stack ({bondedEntries.length}/3)</span>
                <span>WASD · Drag · Click</span>
              </div>

              {bondedEntries.length === 0 ? (
                <div className="text-[11px] text-[#6B7280]">
                  Fly near matching{' '}
                  <span
                    style={{ color: INSTRUMENT_FAMILY_META[pilotProfile.instrument.family].color }}
                  >
                    {INSTRUMENT_FAMILY_META[pilotProfile.instrument.family].label}
                  </span>{' '}
                  or reactive precursors to bond &amp; mix.
                </div>
              ) : (
                <div className="space-y-1">
                  {bondedEntries.map((entry) => (
                    <div
                      key={entry.clusterId}
                      className="flex items-center justify-between gap-2 text-[11px] bg-[#131722] rounded px-2 py-1 border border-cyan-500/25"
                    >
                      <span className="truncate text-[#F3F4F6]">
                        {entry.isSlice ? '♪ ' : ''}
                        {entry.label}
                      </span>
                      <span className="font-mono text-[10px] text-cyan-300 shrink-0 tabular-nums">
                        {entry.compat.relation} · {entry.compat.affinityScore}%
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Biosynthetic Morph Action when directly bonded to a precursor/product */}
            {morphCandidate && (
              <button
                type="button"
                onClick={() => handleMorphTo(morphCandidate.targetId, morphCandidate.viaName)}
                className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md bg-emerald-500 text-[#0B0C0E] font-semibold text-xs hover:bg-emerald-400 transition-colors"
              >
                <Zap className="w-3.5 h-3.5" />
                <span>Synthesize → {morphCandidate.targetName} (+45 XP)</span>
              </button>
            )}

            {/* Antagonist / Instrumentation Mismatch Repulsion Feedback */}
            {repelNotice && performance.now() - repelNotice.at < 4500 && (
              <div className="rounded bg-rose-950/85 border border-rose-500/40 px-2 py-1.5 text-[11px] text-rose-200 leading-snug">
                <strong className="text-rose-300">Repelled by {repelNotice.targetName}:</strong>{' '}
                {repelNotice.reason}
              </div>
            )}

            {/* Latest Reaction Feed (1 compact line) */}
            {reactionLog[0] && (
              <div className="text-[10px] font-mono text-emerald-300/90 truncate border-t border-white/[0.06] pt-1">
                +{reactionLog[0].xp} XP · {reactionLog[0].text}
              </div>
            )}
          </div>

          {/* Collapsible Bottom Control Dock (single unified drawer, unobstructed center) */}
          <div className="pointer-events-auto absolute bottom-3 left-3 right-3 flex flex-col items-center">
            <div className="w-full max-w-4xl rounded-lg bg-[#0B0C0E]/94 border border-white/12 overflow-hidden">
              <div className="px-3 py-1.5 flex items-center justify-between gap-2 border-b border-white/[0.06]">
                <div className="flex items-center gap-2 text-[11px] text-[#9CA3AF]">
                  <Compass className="w-3.5 h-3.5 text-[#E08E45]" />
                  <span>
                    Rule: Mixes only with <strong className="text-[#F3F4F6]">Like Instrumentation</strong> or{' '}
                    <strong className="text-cyan-300">Biochemical Reaction Partners</strong>
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setDockExpanded((v) => !v)}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[#D1D5DB] hover:text-white"
                >
                  <span>{dockExpanded ? 'Hide Controls' : 'Show Controls'}</span>
                  {dockExpanded ? (
                    <ChevronDown className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronUp className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>

              {dockExpanded && (
                <div className="p-2.5 space-y-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 text-[11px] text-[#9CA3AF]">
                      <span>Pilot:</span>
                      <select
                        value={pilotId}
                        onChange={(e) => setPilotId(e.target.value)}
                        className="rounded bg-[#141822] border border-white/15 px-2 py-1 text-xs text-[#F3F4F6] focus:outline-none focus:border-[#E08E45]"
                      >
                        {resolvedProfiles.map((p) => (
                          <option key={p.id} value={p.id} className="bg-[#111318]">
                            {p.name} ({INSTRUMENT_FAMILY_META[p.instrument.family].label})
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="inline-flex items-center gap-1.5 text-[11px] text-[#9CA3AF]">
                      <span>BPM</span>
                      <input
                        type="range"
                        min={80}
                        max={172}
                        value={bpm}
                        onChange={(e) => setBpm(Number(e.target.value))}
                        className="w-20 accent-[#E08E45]"
                      />
                      <span className="font-mono text-[#F3F4F6] w-7 tabular-nums">{bpm}</span>
                    </label>

                    <button
                      type="button"
                      onClick={() => setCatalystBridge((v) => !v)}
                      className={`px-2.5 py-1 rounded border text-[11px] font-medium transition-colors ${
                        catalystBridge
                          ? 'bg-violet-500/20 border-violet-400/50 text-violet-200'
                          : 'bg-[#141822] border-white/10 text-[#9CA3AF] hover:text-white'
                      }`}
                      title="Allow Diffusive Catalyst molecules (NO, SAM/Methionine) to bridge across instrument families"
                    >
                      Catalyst Bridge: {catalystBridge ? 'ON' : 'Strict'}
                    </button>

                    <button
                      type="button"
                      onClick={() => setAutoCruise((v) => !v)}
                      className={`px-2.5 py-1 rounded border text-[11px] font-medium transition-colors ${
                        autoCruise
                          ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200'
                          : 'bg-[#141822] border-white/10 text-[#9CA3AF] hover:text-white'
                      }`}
                    >
                      Auto-Cruise: {autoCruise ? 'ON' : 'OFF'}
                    </button>

                    <button
                      type="button"
                      onClick={recenterPilot}
                      className="px-2.5 py-1 rounded bg-[#141822] border border-white/10 text-[11px] text-[#D1D5DB] hover:text-white"
                    >
                      Recenter
                    </button>

                    <button
                      type="button"
                      onClick={() => setDispersionSeed((s) => s + 1)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#141822] border border-white/10 text-[11px] text-[#D1D5DB] hover:text-white"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>Disperse</span>
                    </button>
                  </div>

                  {/* Quick-gravitate Instrumentation Band selectors + Live Room buttons */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/[0.06]">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] font-mono uppercase text-[#6B7280] mr-1">
                        Fly to Band:
                      </span>
                      {(Object.keys(INSTRUMENT_FAMILY_META) as InstrumentFamily[]).map((fam) => {
                        const meta = INSTRUMENT_FAMILY_META[fam];
                        const isPilotFam = pilotProfile.instrument.family === fam;
                        return (
                          <button
                            key={fam}
                            type="button"
                            onClick={() => jumpToFamilyCluster(fam)}
                            className={`px-2 py-0.5 rounded text-[11px] border transition-colors ${
                              isPilotFam
                                ? 'bg-white/10 text-white font-medium'
                                : 'bg-[#12151E] text-[#9CA3AF] hover:text-white'
                            }`}
                            style={{ borderColor: `${meta.color}66` }}
                          >
                            <span style={{ color: meta.color }}>●</span> {meta.label}
                          </button>
                        );
                      })}
                    </div>

                    {jams.length > 0 && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onSelectJam(jams[0].id)}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#E08E45]/15 border border-[#E08E45]/40 text-[11px] text-[#E08E45] hover:bg-[#E08E45]/25"
                        >
                          <Radio className="w-3 h-3" />
                          <span>Enter {jams[0].title}</span>
                        </button>
                        {publicProfiles[0] && (
                          <button
                            type="button"
                            onClick={() => onOpenProxyRoom(publicProfiles[0])}
                            className="px-2 py-0.5 rounded bg-[#141822] border border-white/10 text-[11px] text-[#D1D5DB] hover:text-white"
                          >
                            Visit {publicProfiles[0].displayName}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* TAB 2: INTERACTIVE BEAT SLICER & 3D CHEMICAL DEPLOYER               */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      {activeTab === 'slicer' && (
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* Slicer Transport & Generator Bar */}
          <div className="rounded-lg bg-[#11141C] border border-white/[0.08] p-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#E08E45] text-[#0B0C0E] text-xs font-semibold hover:bg-[#EB9F59] cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>Upload Audio &amp; Slice</span>
                <input
                  type="file"
                  accept="audio/*"
                  multiple
                  className="hidden"
                  onChange={(e) => void handleUploadAudioFiles(e.target.files)}
                />
              </label>

              <div className="flex flex-wrap items-center gap-1">
                <span className="text-[11px] text-[#9CA3AF] px-1">Or generate stem:</span>
                {(
                  [
                    ['drum-pulse', 'Drum Kit'],
                    ['sub-bass', 'Sub-Bass'],
                    ['harmonic-pad', 'Chords'],
                    ['melodic-lead', 'Synth Lead'],
                    ['fx-texture', 'FX Shimmer'],
                  ] as Array<[InstrumentFamily, string]>
                ).map(([fam, label]) => (
                  <button
                    key={fam}
                    type="button"
                    onClick={() => handleLoadProceduralKit(fam)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[#181C26] border border-white/10 text-[11px] text-[#D1D5DB] hover:text-white hover:border-white/25"
                  >
                    <Plus className="w-3 h-3" style={{ color: INSTRUMENT_FAMILY_META[fam].color }} />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <button
                type="button"
                onClick={() => setSlicerPlaying((v) => !v)}
                disabled={slices.length === 0}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-semibold disabled:opacity-40 ${
                  slicerPlaying
                    ? 'bg-rose-500 text-white'
                    : 'bg-emerald-500 text-[#0B0C0E] hover:bg-emerald-400'
                }`}
              >
                {slicerPlaying ? <Square className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                <span>{slicerPlaying ? 'Stop Loop' : 'Play Sequence'}</span>
              </button>

              <select
                value={slicerGrid}
                onChange={(e) => setSlicerGrid(Number(e.target.value) as 4 | 8 | 16)}
                className="rounded bg-[#0B0C0E] border border-white/10 px-2 py-1.5 text-xs text-[#F3F4F6]"
                aria-label="Grid resolution"
              >
                <option value={4}>1/4 Grid</option>
                <option value={8}>1/8 Grid</option>
                <option value={16}>1/16 Grid</option>
              </select>

              <select
                value={slicerBars}
                onChange={(e) => setSlicerBars(Number(e.target.value))}
                className="rounded bg-[#0B0C0E] border border-white/10 px-2 py-1.5 text-xs text-[#F3F4F6]"
                aria-label="Bar count"
              >
                <option value={1}>1 Bar</option>
                <option value={2}>2 Bars</option>
                <option value={4}>4 Bars</option>
              </select>

              <button
                type="button"
                disabled={slices.length === 0}
                onClick={() => {
                  setSlices((prev) => prev.map((s) => ({ ...s, deployed3D: true })));
                  onNotify(
                    `Deployed ${slices.length} sliced beats into 3D Chem World — switching to 3D view`
                  );
                  setActiveTab('world3d');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-cyan-500/20 border border-cyan-400/50 text-cyan-200 hover:bg-cyan-500/30 font-medium disabled:opacity-40"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Deploy All to 3D World</span>
              </button>
            </div>
          </div>

          {/* Node-Graph Canvas + Selected Slice Inspector */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2 rounded-lg bg-[#11141C] border border-white/[0.08] p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#9CA3AF]">
                <span className="font-medium text-[#F3F4F6]">
                  Beat Slice Node Graph ({slices.length} slices · {trackGroups.length} track groups)
                </span>
                <span>
                  Drag nodes · <strong className="text-cyan-300">Shift+Click</strong> two nodes to chain · Click line to split · Right-click to mute · Wheel for volume
                </span>
              </div>

              <div className="relative rounded-md overflow-hidden border border-white/[0.08]">
                <canvas
                  ref={slicerCanvasRef}
                  width={720}
                  height={280}
                  onPointerDown={handleSlicerPointerDown}
                  onPointerMove={handleSlicerPointerMove}
                  onPointerUp={handleSlicerPointerUp}
                  onPointerLeave={handleSlicerPointerUp}
                  onContextMenu={handleSlicerContextMenu}
                  onWheel={handleSlicerWheel}
                  className="w-full h-[270px] block cursor-crosshair"
                />
                {slices.length === 0 && (
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center p-6 space-y-1">
                    <Scissors className="w-6 h-6 text-[#E08E45]" />
                    <div className="text-sm font-medium text-[#F3F4F6]">
                      No beat slices loaded yet
                    </div>
                    <p className="text-xs text-[#9CA3AF] max-w-md">
                      Upload any audio stem or click a procedural kit button above (e.g. Drum Kit or Sub-Bass) to auto-slice by transient energy and assign each slice to a neurochemical profile.
                    </p>
                  </div>
                )}
              </div>

              {/* Bar Sequencer Timeline */}
              {trackGroups.length > 0 && (
                <div className="space-y-1.5 pt-2 border-t border-white/[0.06]">
                  <div className="text-[11px] font-mono uppercase text-[#9CA3AF]">
                    Track-Group Bar Timeline (Step {slicerStep + 1}/{slicerGrid * slicerBars})
                  </div>
                  {trackGroups.map((group, gIdx) => (
                    <div key={`tg-${gIdx}`} className="flex items-center gap-2 text-[11px]">
                      <span className="w-16 font-mono text-[#9CA3AF] shrink-0">
                        Group {gIdx + 1}
                      </span>
                      <div className="flex-1 grid grid-cols-8 gap-1">
                        {Array.from({ length: 8 }).map((_, cellIdx) => {
                          const node = group[cellIdx % group.length];
                          const prof = getResolvedProfile(node.chemicalId, profileOverrides);
                          const isActive = slicerPlaying && slicerStep % 8 === cellIdx;
                          return (
                            <button
                              key={`cell-${gIdx}-${cellIdx}`}
                              type="button"
                              onClick={() => {
                                setSelectedSliceId(node.id);
                                const buf = buffersMapRef.current.get(node.bufferId);
                                if (buf) {
                                  audioEngineRef.current?.triggerSliceAt(
                                    buf,
                                    node.sliceStart,
                                    node.sliceEnd,
                                    node.volume
                                  );
                                }
                              }}
                              className={`px-1.5 py-1 rounded text-[10px] font-mono truncate border transition-colors ${
                                isActive
                                  ? 'bg-cyan-400 text-[#0B0C0E] border-cyan-300 font-bold'
                                  : node.muted
                                    ? 'bg-[#0B0C0E] text-[#4B5563] border-white/[0.05]'
                                    : 'bg-[#181C26] text-[#E5E7EB] border-white/10 hover:border-white/25'
                              }`}
                            >
                              {prof.shortCode}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Selected Slice Chemical Profile Inspector */}
            <div className="rounded-lg bg-[#11141C] border border-white/[0.08] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-display font-semibold text-[#F3F4F6]">
                  Slice Chemical Assignment
                </h3>
                {selectedSlice && (
                  <span className="font-mono text-[11px] text-cyan-300">
                    {selectedSlice.peakFreqHz} Hz
                  </span>
                )}
              </div>

              {!selectedSlice ? (
                <p className="text-xs text-[#6B7280]">
                  Click any beat slice node on the graph to trim its start/end bounds, inspect its spectral frequency, assign a Chemical Profile, and deploy it into the 3D Chem World.
                </p>
              ) : (
                <div className="space-y-3 text-xs">
                  <div>
                    <div className="font-medium text-[#F3F4F6]">{selectedSlice.name}</div>
                    <div className="text-[11px] text-[#9CA3AF] font-mono">
                      {selectedSlice.sliceStart.toFixed(2)}s → {selectedSlice.sliceEnd.toFixed(2)}s
                    </div>
                  </div>

                  <label className="block space-y-1">
                    <span className="text-[11px] text-[#9CA3AF]">Assigned Chemical Profile</span>
                    <select
                      value={selectedSlice.chemicalId}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        const prof = getResolvedProfile(nextId, profileOverrides);
                        setSlices((prev) =>
                          prev.map((s) =>
                            s.id === selectedSlice.id
                              ? {
                                  ...s,
                                  chemicalId: nextId,
                                  instrumentFamily: prof.instrument.family,
                                }
                              : s
                          )
                        );
                      }}
                      className="w-full rounded bg-[#0B0C0E] border border-white/15 px-2.5 py-1.5 text-xs text-[#F3F4F6]"
                    >
                      {resolvedProfiles.map((p) => (
                        <option key={p.id} value={p.id} className="bg-[#111318]">
                          {p.name} ({p.shortCode}) — {INSTRUMENT_FAMILY_META[p.instrument.family].label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block space-y-1">
                    <div className="flex justify-between text-[11px] text-[#9CA3AF]">
                      <span>Trim Start</span>
                      <span className="font-mono">{selectedSlice.sliceStart.toFixed(2)}s</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={Math.max(0.05, selectedSlice.sliceEnd - 0.05)}
                      step={0.01}
                      value={selectedSlice.sliceStart}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setSlices((prev) =>
                          prev.map((s) =>
                            s.id === selectedSlice.id ? { ...s, sliceStart: val } : s
                          )
                        );
                      }}
                      className="w-full accent-[#E08E45]"
                    />
                  </label>

                  <label className="block space-y-1">
                    <div className="flex justify-between text-[11px] text-[#9CA3AF]">
                      <span>Trim End</span>
                      <span className="font-mono">{selectedSlice.sliceEnd.toFixed(2)}s</span>
                    </div>
                    <input
                      type="range"
                      min={Math.min(selectedSlice.bufferDuration, selectedSlice.sliceStart + 0.05)}
                      max={selectedSlice.bufferDuration}
                      step={0.01}
                      value={selectedSlice.sliceEnd}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setSlices((prev) =>
                          prev.map((s) =>
                            s.id === selectedSlice.id ? { ...s, sliceEnd: val } : s
                          )
                        );
                      }}
                      className="w-full accent-[#E08E45]"
                    />
                  </label>

                  <label className="block space-y-1">
                    <div className="flex justify-between text-[11px] text-[#9CA3AF]">
                      <span>Volume</span>
                      <span className="font-mono">{Math.round(selectedSlice.volume * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0.1}
                      max={1.5}
                      step={0.05}
                      value={selectedSlice.volume}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setSlices((prev) =>
                          prev.map((s) =>
                            s.id === selectedSlice.id ? { ...s, volume: val } : s
                          )
                        );
                      }}
                      className="w-full accent-[#E08E45]"
                    />
                  </label>

                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        const buf = buffersMapRef.current.get(selectedSlice.bufferId);
                        if (buf) {
                          audioEngineRef.current?.triggerSliceAt(
                            buf,
                            selectedSlice.sliceStart,
                            selectedSlice.sliceEnd,
                            selectedSlice.volume
                          );
                        }
                      }}
                      className="flex-1 px-3 py-1.5 rounded-md bg-[#181C26] border border-white/10 text-[#F3F4F6] hover:border-white/25"
                    >
                      Audition Slice
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSlices((prev) =>
                          prev.map((s) =>
                            s.id === selectedSlice.id ? { ...s, deployed3D: !s.deployed3D } : s
                          )
                        );
                      }}
                      className={`flex-1 px-3 py-1.5 rounded-md font-semibold ${
                        selectedSlice.deployed3D
                          ? 'bg-emerald-500/20 border border-emerald-400/50 text-emerald-300'
                          : 'bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59]'
                      }`}
                    >
                      {selectedSlice.deployed3D ? 'In 3D World ✓' : 'Deploy to 3D'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* TAB 3: INTERACTIVE CHEMICAL INSTRUMENTATION PROFILES                */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      {activeTab === 'profiles' && (
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px] max-w-md">
              <Search className="w-3.5 h-3.5 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={profileSearch}
                onChange={(e) => setProfileSearch(e.target.value)}
                placeholder="Search chemical, metaphor, or instrument role…"
                className="w-full rounded-lg bg-[#11141C] border border-white/10 pl-8 pr-3 py-1.5 text-xs text-[#F3F4F6] placeholder-[#6B7280] focus:outline-none focus:border-[#E08E45]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              {(
                [
                  ['all', 'All'],
                  ['core7', 'Core 7'],
                  ['neurotransmitter', 'Neurotransmitters'],
                  ['amino', 'Amino Acids'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setProfileFilterClass(id)}
                  className={`px-2.5 py-1 rounded-md border text-[11px] ${
                    profileFilterClass === id
                      ? 'bg-[#1D222E] border-white/20 text-white'
                      : 'bg-[#11141C] border-white/[0.06] text-[#9CA3AF] hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}

              <select
                value={profileFilterFamily}
                onChange={(e) =>
                  setProfileFilterFamily(e.target.value as 'all' | InstrumentFamily)
                }
                className="rounded-md bg-[#11141C] border border-white/10 px-2.5 py-1 text-[11px] text-[#F3F4F6]"
              >
                <option value="all">All Instrument Bands</option>
                {(Object.keys(INSTRUMENT_FAMILY_META) as InstrumentFamily[]).map((fam) => (
                  <option key={fam} value={fam}>
                    {INSTRUMENT_FAMILY_META[fam].label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
            {filteredProfiles.map((prof) => {
              const famMeta = INSTRUMENT_FAMILY_META[prof.instrument.family];
              const isPilot = prof.id === pilotId;
              return (
                <div
                  key={prof.id}
                  className={`rounded-lg bg-[#11141C] border p-3.5 space-y-2.5 ${
                    isPilot ? 'border-[#E08E45]/70' : 'border-white/[0.08]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: CHEM_CLASS_COLORS[prof.chemClass] }}
                        />
                        <h4 className="text-sm font-display font-semibold text-[#F3F4F6] truncate">
                          {prof.name}
                        </h4>
                        <span className="font-mono text-[10px] text-[#9CA3AF]">{prof.formula}</span>
                      </div>
                      <div className="text-[11px] text-[#9CA3AF] mt-0.5 truncate">
                        {prof.instrument.roleLabel} · Domain: {prof.datapanDomainId}
                      </div>
                    </div>
                    <span className="font-mono text-[10px] text-[#9CA3AF] uppercase shrink-0">
                      {prof.category === 'amino' ? 'AA' : prof.core7 ? 'CORE 7' : 'NT'}
                    </span>
                  </div>

                  <p className="text-xs text-[#D1D5DB] leading-relaxed">{prof.dramaticNote}</p>

                  <div className="text-[11px] text-[#9CA3AF]">
                    <span className="text-[#6B7280]">Metaphors:</span> {prof.metaphors.join(' · ')}
                  </div>

                  {/* Interactive Instrumentation Tuner */}
                  <div className="grid grid-cols-2 gap-2 pt-2 border-t border-white/[0.06] text-[11px]">
                    <label className="space-y-1">
                      <span className="text-[#6B7280] block">Instrument Band</span>
                      <select
                        value={prof.instrument.family}
                        onChange={(e) =>
                          updateInstrumentOverride(prof.id, {
                            family: e.target.value as InstrumentFamily,
                          })
                        }
                        className="w-full rounded bg-[#0B0C0E] border border-white/10 px-2 py-1 text-[11px] text-[#F3F4F6]"
                      >
                        {(Object.keys(INSTRUMENT_FAMILY_META) as InstrumentFamily[]).map((fam) => (
                          <option key={fam} value={fam}>
                            {INSTRUMENT_FAMILY_META[fam].label}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="space-y-1">
                      <div className="flex justify-between text-[#6B7280]">
                        <span>Filter Cutoff</span>
                        <span className="font-mono text-[#D1D5DB]">{prof.instrument.filterHz}Hz</span>
                      </div>
                      <input
                        type="range"
                        min={180}
                        max={4800}
                        step={40}
                        value={prof.instrument.filterHz}
                        onChange={(e) =>
                          updateInstrumentOverride(prof.id, { filterHz: Number(e.target.value) })
                        }
                        className="w-full accent-[#E08E45]"
                      />
                    </label>
                  </div>

                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => audioEngineRef.current?.auditionProfile(prof)}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[#181C26] border border-white/10 text-xs text-[#F3F4F6] hover:border-white/25"
                    >
                      <Volume2 className="w-3.5 h-3.5" style={{ color: famMeta.color }} />
                      <span>Audition Voice</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPilotId(prof.id);
                        setActiveTab('world3d');
                        onNotify(`Now piloting ${prof.name} (${famMeta.label}) in 3D Chem World`);
                      }}
                      className={`flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-semibold ${
                        isPilot
                          ? 'bg-[#E08E45]/20 border border-[#E08E45]/50 text-[#E08E45]'
                          : 'bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59]'
                      }`}
                    >
                      <FlaskConical className="w-3.5 h-3.5" />
                      <span>{isPilot ? 'Active Pilot' : 'Pilot in 3D'}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* TAB 4: BIOSYNTHETIC PATHWAYS & REACTION MATRIX                      */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      {activeTab === 'matrix' && (
        <div className="flex-1 overflow-y-auto p-4 space-y-5">
          {/* 5 Biosynthetic Pathways */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-display font-semibold text-[#F3F4F6] flex items-center gap-2">
                <Layers className="w-4 h-4 text-[#E08E45]" />
                <span>Biosynthetic Musical Pathways (Click any compound to audition or pilot)</span>
              </h3>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              {BIOSYNTHETIC_PATHWAYS.map((pw) => (
                <div
                  key={pw.id}
                  className="rounded-lg bg-[#11141C] border border-white/[0.08] p-3.5 space-y-2.5"
                >
                  <div className="text-xs font-semibold" style={{ color: pw.color }}>
                    {pw.title}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {pw.steps.map((step, idx) => {
                      const prof = step.compoundId
                        ? resolvedProfiles.find((p) => p.id === step.compoundId)
                        : undefined;
                      return (
                        <React.Fragment key={`${pw.id}-${step.name}`}>
                          <button
                            type="button"
                            onClick={() => {
                              if (!prof) return;
                              audioEngineRef.current?.auditionProfile(prof);
                              setPilotId(prof.id);
                              onNotify(`Auditioned ${prof.name} and selected as Pilot`);
                            }}
                            className="px-2.5 py-1.5 rounded bg-[#0B0C0E] border border-white/10 hover:border-white/30 text-left transition-colors"
                          >
                            <div className="text-xs font-medium text-[#F3F4F6]">{step.name}</div>
                            <div className="text-[10px] font-mono text-[#9CA3AF]">
                              {step.enzyme}
                            </div>
                          </button>
                          {idx < pw.steps.length - 1 && (
                            <span className="text-[#6B7280] font-mono text-xs">→</span>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </div>
                  <p className="text-[11px] text-[#9CA3AF] leading-relaxed">{pw.narrative}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Amino Acid x Neurotransmitter Cross-Reference Reaction Matrix */}
          <div className="rounded-lg bg-[#11141C] border border-white/[0.08] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-display font-semibold text-[#F3F4F6]">
                  Amino Acid × Neurotransmitter Reaction &amp; Mix Matrix
                </h3>
                <p className="text-[11px] text-[#9CA3AF]">
                  Click any cell to inspect whether those two compounds attract &amp; blend or trigger an antagonist barrier in 3D space.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono">
                {(['DIRECT', 'CHAIN', 'SELF', 'SYNERGY', 'HOMOLOG', 'OPPOSE'] as ReactionRelation[]).map(
                  (rel) => (
                    <span
                      key={rel}
                      className={`px-1.5 py-0.5 rounded border ${RELATION_STYLES[rel].bg} ${RELATION_STYLES[rel].text} ${RELATION_STYLES[rel].border}`}
                    >
                      {rel}
                    </span>
                  )
                )}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-[11px]">
                <thead>
                  <tr>
                    <th className="text-left p-2 font-mono text-[#9CA3AF] border-b border-white/10">
                      Amino Acid ↓ / NT →
                    </th>
                    {ntList.map((nt) => (
                      <th
                        key={nt.id}
                        className="p-1.5 font-mono text-[#D1D5DB] border-b border-white/10 text-center whitespace-nowrap"
                      >
                        {nt.shortCode}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {aminoList.map((aa) => (
                    <tr key={aa.id} className="border-b border-white/[0.04]">
                      <td className="p-2 font-medium text-[#F3F4F6] whitespace-nowrap">
                        {aa.name}{' '}
                        <span className="font-mono text-[10px] text-[#6B7280]">{aa.shortCode}</span>
                      </td>
                      {ntList.map((nt) => {
                        const compat = evaluateChemicalMixCompatibility(aa, nt, catalystBridge);
                        const style = RELATION_STYLES[compat.relation];
                        const isSelected =
                          matrixSelection?.aminoId === aa.id && matrixSelection?.ntId === nt.id;
                        return (
                          <td key={`${aa.id}-${nt.id}`} className="p-1 text-center">
                            <button
                              type="button"
                              onClick={() => setMatrixSelection({ aminoId: aa.id, ntId: nt.id })}
                              className={`w-full px-1.5 py-1 rounded border font-mono text-[10px] transition-colors ${
                                style.bg
                              } ${style.text} ${
                                isSelected ? 'ring-1 ring-[#E08E45] border-[#E08E45]' : style.border
                              }`}
                            >
                              {compat.relation === 'NONE'
                                ? compat.sameInstrumentFamily
                                  ? 'BAND'
                                  : '·'
                                : compat.relation.slice(0, 3)}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {selectedMatrixCell && (
              <div className="rounded-lg bg-[#0B0C0E] border border-white/10 p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="space-y-1 max-w-2xl">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-[#F3F4F6]">
                      {selectedMatrixCell.amino.name} ({INSTRUMENT_FAMILY_META[selectedMatrixCell.amino.instrument.family].label})
                    </span>
                    <span className="text-[#6B7280]">×</span>
                    <span className="font-semibold text-[#F3F4F6]">
                      {selectedMatrixCell.nt.name} ({INSTRUMENT_FAMILY_META[selectedMatrixCell.nt.instrument.family].label})
                    </span>
                    <span
                      className={`font-mono text-[10px] px-1.5 py-0.5 rounded border ${
                        selectedMatrixCell.compat.compatible
                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/40'
                          : 'bg-rose-500/15 text-rose-300 border-rose-400/40'
                      }`}
                    >
                      {selectedMatrixCell.compat.compatible
                        ? `MIXES (${selectedMatrixCell.compat.affinityScore}%)`
                        : 'REPELS'}
                    </span>
                  </div>
                  <p className="text-[#9CA3AF] leading-relaxed">
                    {selectedMatrixCell.compat.reason}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setPilotId(selectedMatrixCell.amino.id);
                    setActiveTab('world3d');
                    const target = selectedMatrixCell.nt;
                    const zBand = INSTRUMENT_FAMILY_META[target.instrument.family].zBand;
                    targetPosRef.current = new THREE.Vector3(
                      target.worldPos[0] * 46,
                      target.worldPos[1] * 34,
                      zBand * 14
                    );
                    setLockedTargetLabel(target.name);
                  }}
                  className="px-3 py-1.5 rounded-md bg-[#E08E45] text-[#0B0C0E] font-semibold hover:bg-[#EB9F59] shrink-0"
                >
                  Test Reaction in 3D →
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
