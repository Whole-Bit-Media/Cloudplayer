import * as THREE from 'three';
import {
  AvatarStyle,
  DEFAULT_ROOM_FURNITURE,
  PublicProfileDoc,
  RoomFurnitureItem,
} from '../social/types';
import {
  disposeObject3D,
  disposeThreeScene,
  getSafePixelRatio,
  getSafePowerPreference,
} from './threeCleanup';
import { AudioFrame, VisualizerContext, VisualizerPlugin, VisualizerQuality } from './types';

const _ndc = new THREE.Vector2();

export interface ProxyRoomSceneState {
  furniture: RoomFurnitureItem[];
  avatarStyle: AvatarStyle;
  avatarColor: string;
  visitors: PublicProfileDoc[];
  peekingProfile: PublicProfileDoc | null;
  onSelectVisitor?: (profile: PublicProfileDoc) => void;
}

// Shared reactive bridge so React room/avatar customizers update the live Three.js room
// without tearing down the WebGL context.
let currentProxyState: ProxyRoomSceneState = {
  furniture: DEFAULT_ROOM_FURNITURE,
  avatarStyle: 'silhouette',
  avatarColor: '#E08E45',
  visitors: [],
  peekingProfile: null,
};

const proxyListeners = new Set<(state: ProxyRoomSceneState) => void>();

export function updateProxyRoomSceneState(patch: Partial<ProxyRoomSceneState>): void {
  currentProxyState = { ...currentProxyState, ...patch };
  proxyListeners.forEach((fn) => fn(currentProxyState));
}

function getPaletteColors(palette: string): { primary: number; secondary: number; accent: number } {
  switch (palette) {
    case 'solar':
      return { primary: 0xf59e0b, secondary: 0xef4444, accent: 0xfde047 };
    case 'biolum':
      return { primary: 0x2dd4bf, secondary: 0x0ea5e9, accent: 0x34d399 };
    case 'ultraviolet':
      return { primary: 0xc084fc, secondary: 0x6366f1, accent: 0xf472b6 };
    case 'obsidian':
      return { primary: 0xe08e45, secondary: 0x94a3b8, accent: 0xfbbf24 };
    default:
      return { primary: 0x38bdf8, secondary: 0xe08e45, accent: 0x818cf8 };
  }
}

/**
 * Generates a vibrant cover-art collage CanvasTexture for an outside user silhouette.
 * If the user's nowPlayingArtwork can be loaded cross-origin, composites it into a tiled
 * collage; otherwise creates a distinctive album-mosaic pattern seeded by their name & song.
 */
function createSilhouetteCollageTexture(
  profile: PublicProfileDoc,
  isStillValid: () => boolean
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  if (!ctx) return tex;

  const seedStr = `${profile.displayName}|${profile.nowPlayingTitle}|${profile.nowPlayingArtist}`;
  let hash = 0;
  for (let i = 0; i < seedStr.length; i++) {
    hash = (hash * 31 + seedStr.charCodeAt(i)) | 0;
  }
  const h1 = Math.abs(hash) % 360;
  const h2 = (h1 + 52) % 360;
  const h3 = (h1 + 145) % 360;

  // Base dark silhouette backdrop
  ctx.fillStyle = '#0D1017';
  ctx.fillRect(0, 0, 256, 512);

  // Geometric vinyl-sleeve collage tiles inside the figure
  const tiles = [
    { x: 10, y: 18, w: 112, h: 112, c: `hsl(${h1} 65% 48%)` },
    { x: 132, y: 18, w: 114, h: 112, c: `hsl(${h2} 62% 44%)` },
    { x: 10, y: 140, w: 112, h: 112, c: `hsl(${h3} 58% 42%)` },
    { x: 132, y: 140, w: 114, h: 112, c: profile.avatarColor || '#E08E45' },
    { x: 10, y: 262, w: 236, h: 112, c: `hsl(${(h1 + 210) % 360} 55% 36%)` },
    { x: 10, y: 384, w: 112, h: 112, c: `hsl(${h2} 70% 42%)` },
    { x: 132, y: 384, w: 114, h: 112, c: `hsl(${h1} 68% 46%)` },
  ];

  for (const t of tiles) {
    ctx.fillStyle = t.c;
    ctx.fillRect(t.x, t.y, t.w, t.h);
    // Subtle vinyl groove circle on each cover tile
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(t.x + t.w / 2, t.y + t.h / 2, Math.min(t.w, t.h) * 0.34, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(11,12,14,0.55)';
    ctx.beginPath();
    ctx.arc(t.x + t.w / 2, t.y + t.h / 2, Math.min(t.w, t.h) * 0.11, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle rim vignette & song title strip
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillRect(0, 224, 256, 48);
  ctx.fillStyle = '#F3F4F6';
  ctx.font = 'bold 18px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText((profile.displayName || 'Listener').slice(0, 16), 128, 246);
  ctx.fillStyle = '#E08E45';
  ctx.font = '13px monospace';
  ctx.fillText((profile.nowPlayingTitle || 'Exploring').slice(0, 22), 128, 264);

  tex.needsUpdate = true;

  // Attempt live cross-origin load of their real current album art into collage tiles
  if (profile.nowPlayingArtwork && /^https?:\/\//.test(profile.nowPlayingArtwork)) {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (!isStillValid()) return;
      try {
        ctx.drawImage(img, 10, 18, 112, 112);
        ctx.drawImage(img, 132, 140, 114, 112);
        ctx.drawImage(img, 10, 384, 112, 112);
        tex.needsUpdate = true;
      } catch {
        // Canvas tainted — keep geometric cover collage
      }
    };
    img.src = profile.nowPlayingArtwork;
  }

  return tex;
}

function buildAvatarGroup(style: AvatarStyle, colorHex: string): THREE.Group {
  const g = new THREE.Group();
  const accent = new THREE.Color(colorHex || '#E08E45');
  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x1a1e28,
    emissive: accent,
    emissiveIntensity: 0.25,
    roughness: 0.35,
    metalness: 0.5,
  });
  const headMat = new THREE.MeshStandardMaterial({
    color: accent,
    emissive: accent,
    emissiveIntensity: 0.35,
    roughness: 0.28,
    metalness: 0.45,
  });

  if (style === 'monolith') {
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.65, 1.35, 0.36), bodyMat);
    torso.position.y = 0.72;
    const head = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), headMat);
    head.position.y = 1.66;
    g.add(torso, head);
  } else if (style === 'prisma') {
    const torso = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.25, 6), bodyMat);
    torso.position.y = 0.72;
    const head = new THREE.Mesh(new THREE.IcosahedronGeometry(0.26, 0), headMat);
    head.position.y = 1.62;
    g.add(torso, head);
  } else if (style === 'classic') {
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.34, 1.05, 16), bodyMat);
    torso.position.y = 0.85;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 18, 18), headMat);
    head.position.y = 1.62;
    const headphones = new THREE.Mesh(
      new THREE.TorusGeometry(0.26, 0.045, 8, 20, Math.PI),
      new THREE.MeshStandardMaterial({ color: 0xf3f4f6, roughness: 0.3, metalness: 0.8 })
    );
    headphones.position.y = 1.64;
    g.add(torso, head, headphones);
  } else {
    // Stylized listening silhouette
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 0.65, 8, 16), bodyMat);
    torso.position.y = 0.85;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.23, 18, 18), headMat);
    head.position.y = 1.6;
    g.add(torso, head);
  }

  // Subtle glowing floor aura ring
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.45, 0.56, 32),
    new THREE.MeshBasicMaterial({
      color: accent,
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide,
    })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.02;
  g.add(ring);

  return g;
}

function buildFurnitureMesh(item: RoomFurnitureItem): THREE.Group {
  const g = new THREE.Group();
  const mainColor = new THREE.Color(item.color || '#E08E45');
  const darkMat = new THREE.MeshStandardMaterial({
    color: 0x161922,
    roughness: 0.65,
    metalness: 0.25,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: mainColor,
    roughness: 0.48,
    metalness: 0.25,
  });
  const glowMat = new THREE.MeshStandardMaterial({
    color: mainColor,
    emissive: mainColor,
    emissiveIntensity: 0.7,
    roughness: 0.25,
    metalness: 0.2,
  });

  switch (item.kind) {
    case 'sofa': {
      const base = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.42, 0.88), accentMat);
      base.position.y = 0.26;
      const back = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.52, 0.2), accentMat);
      back.position.set(0, 0.62, 0.34);
      const armL = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.55, 0.88), darkMat);
      armL.position.set(-1.02, 0.38, 0);
      const armR = armL.clone();
      armR.position.x = 1.02;
      g.add(base, back, armL, armR);
      break;
    }
    case 'monitors': {
      const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.22, 0.85, 12), darkMat);
      stand.position.y = 0.42;
      const cab = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.72, 0.42), darkMat);
      cab.position.y = 1.15;
      const woofer = new THREE.Mesh(new THREE.RingGeometry(0.08, 0.17, 20), glowMat);
      woofer.position.set(0, 1.06, 0.22);
      const tweeter = new THREE.Mesh(new THREE.CircleGeometry(0.06, 16), glowMat);
      tweeter.position.set(0, 1.34, 0.22);
      g.add(stand, cab, woofer, tweeter);
      break;
    }
    case 'lamp': {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.16, 1.95, 12), darkMat);
      pole.position.y = 0.98;
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 16), glowMat);
      bulb.position.y = 2.02;
      g.add(pole, bulb);
      break;
    }
    case 'vinyl-rack': {
      const cabinet = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.92, 0.46), darkMat);
      cabinet.position.y = 0.46;
      g.add(cabinet);
      for (let i = 0; i < 6; i++) {
        const sleeve = new THREE.Mesh(
          new THREE.BoxGeometry(0.06, 0.36, 0.36),
          new THREE.MeshStandardMaterial({
            color: new THREE.Color().setHSL((i * 0.15 + 0.08) % 1, 0.55, 0.48),
            roughness: 0.4,
          })
        );
        sleeve.position.set(-0.42 + i * 0.17, 1.1, 0);
        sleeve.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.07;
        g.add(sleeve);
      }
      break;
    }
    case 'synth-desk': {
      const top = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.08, 0.72), darkMat);
      top.position.y = 0.78;
      const legL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.78, 0.64), darkMat);
      legL.position.set(-0.74, 0.39, 0);
      const legR = legL.clone();
      legR.position.x = 0.74;
      const keys = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.09, 0.36), accentMat);
      keys.position.set(0, 0.86, 0.06);
      const strip = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.03, 0.04), glowMat);
      strip.position.set(0, 0.91, -0.09);
      g.add(top, legL, legR, keys, strip);
      break;
    }
    case 'rug': {
      const matMesh = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.025, 2.2), accentMat);
      matMesh.position.y = 0.015;
      g.add(matMesh);
      break;
    }
    case 'plant': {
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.18, 0.36, 12), darkMat);
      pot.position.y = 0.18;
      const foliage = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.36, 0),
        new THREE.MeshStandardMaterial({ color: 0x2dd4bf, roughness: 0.7 })
      );
      foliage.position.y = 0.65;
      g.add(pot, foliage);
      break;
    }
    case 'wall-art': {
      const frame = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.85, 0.08), darkMat);
      frame.position.y = 1.65;
      const canvas = new THREE.Mesh(new THREE.PlaneGeometry(1.16, 0.72), glowMat);
      canvas.position.set(0, 1.65, 0.045);
      g.add(frame, canvas);
      break;
    }
  }

  g.position.set(item.x, 0, item.z);
  g.rotation.y = item.rot;
  return g;
}

/**
 * 1. Low-Key Furnishable 3D Proxy Room + Cover-Art Silhouette Visitors Outside
 */
export class ProxyRoomVisualizerPlugin implements VisualizerPlugin {
  readonly id = '3d-proxy-room';
  readonly name = 'Proxy Room';
  readonly kind = '3d' as const;
  readonly subtitle = 'Furnishable low-key 3D room, custom avatar & outside cover-art silhouettes';
  readonly orbitable = true;

  private renderer: THREE.WebGLRenderer | null = null;
  private scene: THREE.Scene | null = null;
  private camera: THREE.PerspectiveCamera | null = null;
  private furnitureGroup = new THREE.Group();
  private avatarGroup: THREE.Group | null = null;
  private visitorsGroup = new THREE.Group();
  private visitorHitMeshes: Array<{ mesh: THREE.Object3D; profile: PublicProfileDoc }> = [];
  private beatLights: THREE.PointLight[] = [];
  private eqBars: THREE.Mesh[] = [];
  private unsubscribeBridge: (() => void) | null = null;
  private cleanupInput: (() => void) | null = null;
  private quality: VisualizerQuality = 'med';
  private rebuildGen = 0;

  private yaw = 0.0;
  private pitch = 0.24;
  private radius = 7.4;
  private targetYaw = 0.0;
  private targetPitch = 0.24;
  private targetRadius = 7.4;
  private t = 0;

  getRenderer(): THREE.WebGLRenderer | null {
    return this.renderer;
  }

  mount(opts: VisualizerContext): void {
    this.quality = opts.quality;
    const renderer = new THREE.WebGLRenderer({
      antialias: opts.quality !== 'low',
      powerPreference: getSafePowerPreference(opts.quality),
      alpha: false,
    });
    renderer.setPixelRatio(getSafePixelRatio(opts.dpr, opts.quality));
    renderer.setSize(opts.width, opts.height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    opts.container.innerHTML = '';
    opts.container.appendChild(renderer.domElement);
    this.renderer = renderer;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#090B10');
    scene.fog = new THREE.FogExp2('#090B10', 0.042);
    this.scene = scene;

    const camera = new THREE.PerspectiveCamera(50, opts.width / Math.max(1, opts.height), 0.1, 80);
    this.camera = camera;

    // Three-point calibrated studio lighting
    scene.add(new THREE.AmbientLight(0xcbd5e1, 0.55));
    const keyLight = new THREE.DirectionalLight(0xffdfb8, 1.2);
    keyLight.position.set(4, 7, 5);
    scene.add(keyLight);

    const fillLight = new THREE.PointLight(0x38bdf8, 1.4, 14);
    fillLight.position.set(-3.2, 2.8, -1.5);
    const rimLight = new THREE.PointLight(0xe08e45, 1.8, 16);
    rimLight.position.set(2.8, 2.6, 2.0);
    scene.add(fillLight, rimLight);
    this.beatLights = [fillLight, rimLight];

    // Architectural listening room floor & open panoramic terrace
    const floor = new THREE.Mesh(
      new THREE.BoxGeometry(7.2, 0.18, 6.0),
      new THREE.MeshStandardMaterial({ color: 0x13161e, roughness: 0.72, metalness: 0.18 })
    );
    floor.position.y = -0.09;
    scene.add(floor);

    // Subtle floor grid trim
    const grid = new THREE.GridHelper(7.0, 14, 0x262b38, 0x181c26);
    grid.position.y = 0.005;
    scene.add(grid);

    // Left & right low acoustic side walls (keeping camera sightline clean)
    const wallMat = new THREE.MeshStandardMaterial({
      color: 0x11141c,
      roughness: 0.85,
      metalness: 0.1,
    });
    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.16, 3.0, 6.0), wallMat);
    leftWall.position.set(-3.6, 1.5, 0);
    const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.16, 3.0, 6.0), wallMat);
    rightWall.position.set(3.6, 1.5, 0);
    scene.add(leftWall, rightWall);

    // Panoramic glass frame looking outside to the terrace where other users appear
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x1e2430, roughness: 0.4, metalness: 0.7 });
    const topBeam = new THREE.Mesh(new THREE.BoxGeometry(7.36, 0.16, 0.2), frameMat);
    topBeam.position.set(0, 3.0, -3.0);
    const glassPane = new THREE.Mesh(
      new THREE.PlaneGeometry(7.0, 2.84),
      new THREE.MeshPhysicalMaterial({
        color: 0x94a3b8,
        transparent: true,
        opacity: 0.09,
        roughness: 0.12,
        metalness: 0.1,
      })
    );
    glassPane.position.set(0, 1.5, -2.98);
    scene.add(topBeam, glassPane);

    // Outside terrace deck for cover-art silhouette visitors
    const terrace = new THREE.Mesh(
      new THREE.BoxGeometry(16, 0.14, 10),
      new THREE.MeshStandardMaterial({ color: 0x0c0e14, roughness: 0.88, metalness: 0.15 })
    );
    terrace.position.set(0, -0.1, -8.2);
    scene.add(terrace);

    // Audio-reactive studio EQ light slats along the back window sill
    this.eqBars = [];
    for (let i = 0; i < 12; i++) {
      const bar = new THREE.Mesh(
        new THREE.BoxGeometry(0.28, 0.18, 0.08),
        new THREE.MeshStandardMaterial({
          color: 0xe08e45,
          emissive: 0xe08e45,
          emissiveIntensity: 0.75,
          roughness: 0.3,
        })
      );
      bar.position.set(-2.75 + i * 0.5, 0.12, -2.85);
      scene.add(bar);
      this.eqBars.push(bar);
    }

    scene.add(this.furnitureGroup);
    scene.add(this.visitorsGroup);

    const rebuildFromState = (st: ProxyRoomSceneState) => {
      if (!this.scene) return;
      const gen = ++this.rebuildGen;

      // Properly dispose old furniture meshes before rebuilding to prevent VRAM leaks
      while (this.furnitureGroup.children.length > 0) {
        const child = this.furnitureGroup.children[0];
        this.furnitureGroup.remove(child);
        disposeObject3D(child);
      }
      const activeItems = st.furniture.length > 0 ? st.furniture : DEFAULT_ROOM_FURNITURE;
      for (const item of activeItems) {
        this.furnitureGroup.add(buildFurnitureMesh(item));
      }

      // Properly dispose previous listener avatar before rebuilding
      if (this.avatarGroup) {
        this.scene.remove(this.avatarGroup);
        disposeObject3D(this.avatarGroup);
      }
      this.avatarGroup = buildAvatarGroup(st.avatarStyle, st.avatarColor);
      this.avatarGroup.position.set(0, 0, -0.35);
      this.scene.add(this.avatarGroup);

      // Properly dispose old outside visitor silhouettes & their CanvasTextures before rebuilding
      while (this.visitorsGroup.children.length > 0) {
        const child = this.visitorsGroup.children[0];
        this.visitorsGroup.remove(child);
        disposeObject3D(child);
      }
      this.visitorHitMeshes = [];

      const displayVisitors = st.visitors.slice(0, 8);
      displayVisitors.forEach((profile, idx) => {
        const angle = ((idx - (displayVisitors.length - 1) / 2) * 0.34);
        const vx = Math.sin(angle) * 5.6;
        const vz = -4.8 - Math.cos(angle) * 2.4;

        const visitorNode = new THREE.Group();
        visitorNode.position.set(vx, 0, vz);
        visitorNode.lookAt(0, 0.9, 0);

        const collageTex = createSilhouetteCollageTexture(profile, () => this.rebuildGen === gen && this.scene !== null);
        const silMat = new THREE.MeshStandardMaterial({
          map: collageTex,
          emissiveMap: collageTex,
          emissive: new THREE.Color(0xffffff),
          emissiveIntensity: 0.55,
          roughness: 0.35,
          metalness: 0.15,
        });

        const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.38, 1.05, 8, 18), silMat);
        body.position.y = 0.95;
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.28, 18, 18), silMat);
        head.position.y = 1.88;

        const statusColor =
          profile.status === 'here'
            ? 0x34d399
            : profile.status === 'busy'
              ? 0xf59e0b
              : profile.status === 'bot'
                ? 0x22d3ee
                : 0x6b7280;
        const statusDot = new THREE.Mesh(
          new THREE.SphereGeometry(0.08, 12, 12),
          new THREE.MeshBasicMaterial({ color: statusColor })
        );
        statusDot.position.set(0, 2.34, 0);

        const baseHalo = new THREE.Mesh(
          new THREE.RingGeometry(0.52, 0.64, 24),
          new THREE.MeshBasicMaterial({
            color: statusColor,
            transparent: true,
            opacity: 0.55,
            side: THREE.DoubleSide,
          })
        );
        baseHalo.rotation.x = -Math.PI / 2;
        baseHalo.position.y = 0.03;

        visitorNode.add(body, head, statusDot, baseHalo);
        this.visitorsGroup.add(visitorNode);
        this.visitorHitMeshes.push({ mesh: body, profile }, { mesh: head, profile });
      });
    };

    rebuildFromState(currentProxyState);
    proxyListeners.add(rebuildFromState);
    this.unsubscribeBridge = () => proxyListeners.delete(rebuildFromState);

    // Drag-to-orbit + click-to-inspect silhouette raycaster + WebGL context recovery
    const canvas = renderer.domElement;
    const raycaster = new THREE.Raycaster();
    let dragging = false;
    let moved = false;
    let lastX = 0;
    let lastY = 0;

    const onDown = (e: PointerEvent) => {
      dragging = true;
      moved = false;
      lastX = e.clientX;
      lastY = e.clientY;
    };
    const onMove = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      if (Math.abs(dx) + Math.abs(dy) > 3) moved = true;
      lastX = e.clientX;
      lastY = e.clientY;
      this.targetYaw -= dx * 0.006;
      this.targetPitch = Math.max(0.06, Math.min(1.1, this.targetPitch + dy * 0.005));
    };
    const onUp = (e: PointerEvent) => {
      if (dragging && !moved && this.camera && this.visitorHitMeshes.length > 0) {
        const rect = canvas.getBoundingClientRect();
        _ndc.set(
          ((e.clientX - rect.left) / rect.width) * 2 - 1,
          -((e.clientY - rect.top) / rect.height) * 2 + 1
        );
        raycaster.setFromCamera(_ndc, this.camera);
        const hits = raycaster.intersectObjects(this.visitorHitMeshes.map((v) => v.mesh), false);
        if (hits.length > 0) {
          const matched = this.visitorHitMeshes.find((v) => v.mesh === hits[0].object);
          if (matched && currentProxyState.onSelectVisitor) {
            currentProxyState.onSelectVisitor(matched.profile);
          }
        }
      }
      dragging = false;
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      this.targetRadius = Math.max(3.6, Math.min(13.5, this.targetRadius + e.deltaY * 0.004));
    };
    const onDblClick = () => {
      this.targetYaw = 0;
      this.targetPitch = 0.24;
      this.targetRadius = 7.4;
    };
    const onContextLost = (e: Event) => {
      e.preventDefault();
    };

    canvas.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    canvas.addEventListener('dblclick', onDblClick);
    canvas.addEventListener('webglcontextlost', onContextLost);

    this.cleanupInput = () => {
      canvas.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('dblclick', onDblClick);
      canvas.removeEventListener('webglcontextlost', onContextLost);
    };
  }

  resize(width: number, height: number, dpr: number): void {
    if (!this.renderer || !this.camera) return;
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(getSafePixelRatio(dpr, this.quality));
    this.renderer.setSize(width, height);
  }

  update(frame: AudioFrame): void {
    if (!this.renderer || !this.scene || !this.camera) return;
    const dt = Math.min(frame.delta, 0.05);
    this.t += dt * (frame.creative?.flowSpeed ?? 1);

    const pal = getPaletteColors(frame.creative?.palette ?? 'harmonic');
    this.yaw += (this.targetYaw - this.yaw) * 0.09;
    this.pitch += (this.targetPitch - this.pitch) * 0.09;
    this.radius += (this.targetRadius - this.radius) * 0.09;

    const camX = Math.sin(this.yaw) * Math.cos(this.pitch) * this.radius;
    const camY = 1.35 + Math.sin(this.pitch) * this.radius;
    const camZ = Math.cos(this.yaw) * Math.cos(this.pitch) * this.radius;
    this.camera.position.set(camX, camY, camZ);
    this.camera.lookAt(0, 1.15, -1.2);

    // Subtle music-reactive room glow & EQ window sill bars
    if (this.beatLights[0] && this.beatLights[1]) {
      this.beatLights[0].color.setHex(pal.primary);
      this.beatLights[0].intensity = 1.1 + frame.mid * 1.4;
      this.beatLights[1].color.setHex(pal.secondary);
      this.beatLights[1].intensity = 1.3 + frame.bass * 1.8 + frame.beat * 1.2;
    }

    this.eqBars.forEach((bar, i) => {
      const binIdx = Math.min(frame.freq.length - 1, Math.floor((i / this.eqBars.length) * 64));
      const energy = (frame.freq[binIdx] ?? 0) / 255;
      const h = 0.14 + energy * 1.45 + frame.beat * 0.25;
      bar.scale.y = h / 0.18;
      bar.position.y = h * 0.5;
      const mat = bar.material as THREE.MeshStandardMaterial;
      mat.color.setHex(i % 2 === 0 ? pal.primary : pal.secondary);
      mat.emissive.setHex(i % 2 === 0 ? pal.primary : pal.secondary);
    });

    if (this.avatarGroup) {
      this.avatarGroup.position.y = Math.abs(Math.sin(this.t * 3.1)) * (0.04 + frame.bass * 0.12);
      this.avatarGroup.rotation.y = Math.sin(this.t * 0.65) * 0.28;
    }

    // Gentle hover on outside cover-art silhouettes
    this.visitorsGroup.children.forEach((child, idx) => {
      child.position.y = Math.sin(this.t * 1.6 + idx * 1.1) * (0.05 + frame.rms * 0.08);
    });

    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.rebuildGen++;
    this.unsubscribeBridge?.();
    this.unsubscribeBridge = null;
    this.cleanupInput?.();
    this.cleanupInput = null;
    disposeThreeScene(this.scene, this.renderer);
    this.furnitureGroup = new THREE.Group();
    this.visitorsGroup = new THREE.Group();
    this.visitorHitMeshes = [];
    this.beatLights = [];
    this.eqBars = [];
    this.avatarGroup = null;
    this.renderer = null;
    this.scene = null;
    this.camera = null;
  }
}

/**
 * 2. Low-Key Voxel-Tetris Endless Runner Visualizer
 * Stylized listening avatar cruising across an audio-reactive landscape of shifting tetromino blocks.
 */
export class VoxelRunnerVisualizerPlugin implements VisualizerPlugin {
  readonly id = '3d-voxel-runner';
  readonly name = 'Voxel Runner';
  readonly kind = '3d' as const;
  readonly subtitle = 'Ambient avatar cruising over moving Minecraft/Tetris audio-reactive blocks';
  readonly orbitable = true;

  private renderer: THREE.WebGLRenderer | null = null;
  private scene: THREE.Scene | null = null;
  private camera: THREE.PerspectiveCamera | null = null;
  private avatar: THREE.Group | null = null;
  private blocks: Array<{
    mesh: THREE.Mesh;
    laneX: number;
    baseY: number;
    phase: number;
    isCenter: boolean;
  }> = [];
  private cleanupInput: (() => void) | null = null;
  private centerBlockMat: THREE.MeshStandardMaterial | null = null;
  private sideBlockMat: THREE.MeshStandardMaterial | null = null;
  private quality: VisualizerQuality = 'med';

  private yaw = 0;
  private pitch = 0.28;
  private radius = 7.2;
  private t = 0;

  getRenderer(): THREE.WebGLRenderer | null {
    return this.renderer;
  }

  mount(opts: VisualizerContext): void {
    this.quality = opts.quality;
    const renderer = new THREE.WebGLRenderer({
      antialias: opts.quality !== 'low',
      powerPreference: getSafePowerPreference(opts.quality),
      alpha: false,
    });
    renderer.setPixelRatio(getSafePixelRatio(opts.dpr, opts.quality));
    renderer.setSize(opts.width, opts.height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    opts.container.innerHTML = '';
    opts.container.appendChild(renderer.domElement);
    this.renderer = renderer;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#090B10');
    scene.fog = new THREE.FogExp2('#090B10', 0.036);
    this.scene = scene;

    const camera = new THREE.PerspectiveCamera(56, opts.width / Math.max(1, opts.height), 0.1, 100);
    this.camera = camera;

    scene.add(new THREE.AmbientLight(0xdbeafe, 0.55));
    const dir = new THREE.DirectionalLight(0xffe0b2, 1.35);
    dir.position.set(6, 12, 8);
    scene.add(dir);
    const rim = new THREE.PointLight(0x38bdf8, 2.2, 24);
    rim.position.set(-4, 4, -6);
    scene.add(rim);

    // Runner Avatar
    this.avatar = buildAvatarGroup(currentProxyState.avatarStyle, currentProxyState.avatarColor);
    this.avatar.position.set(0, 0.5, 0);
    scene.add(this.avatar);

    // Shifting Minecraft/Tetris block landscape (2 shared materials instead of 216 duplicates)
    const blockGeo = new THREE.BoxGeometry(1.15, 1.15, 1.15);
    const centerMat = new THREE.MeshStandardMaterial({
      color: 0x1a202c,
      emissive: new THREE.Color(0xe08e45),
      emissiveIntensity: 0.16,
      roughness: 0.42,
      metalness: 0.3,
    });
    const sideMat = new THREE.MeshStandardMaterial({
      color: 0x131823,
      emissive: new THREE.Color(0x38bdf8),
      emissiveIntensity: 0.22,
      roughness: 0.42,
      metalness: 0.3,
    });
    this.centerBlockMat = centerMat;
    this.sideBlockMat = sideMat;

    const rows = opts.quality === 'low' ? 16 : 24;
    const lanes = [-5, -3.7, -2.4, -1.2, 0, 1.2, 2.4, 3.7, 5];
    this.blocks = [];

    for (let r = 0; r < rows; r++) {
      const z = 6 - r * 1.45;
      for (const laneX of lanes) {
        const isCenter = Math.abs(laneX) <= 1.25;
        // Tetromino cluster offset pattern
        const tetroStep = ((r + Math.round(laneX + 6)) % 4 === 0) ? 1.15 : 0;
        const baseY = isCenter ? -0.6 : -0.4 + tetroStep + (Math.abs(laneX) > 3 ? 0.9 : 0);
        const mesh = new THREE.Mesh(blockGeo, isCenter ? centerMat : sideMat);
        mesh.position.set(laneX, baseY, z);
        scene.add(mesh);
        this.blocks.push({
          mesh,
          laneX,
          baseY,
          phase: r * 0.45 + laneX * 0.7,
          isCenter,
        });
      }
    }

    const canvas = renderer.domElement;
    let dragging = false;
    let lastX = 0;
    let lastY = 0;
    const onDown = (e: PointerEvent) => {
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
    };
    const onMove = (e: PointerEvent) => {
      if (!dragging) return;
      this.yaw -= (e.clientX - lastX) * 0.006;
      this.pitch = Math.max(0.08, Math.min(1.0, this.pitch + (e.clientY - lastY) * 0.005));
      lastX = e.clientX;
      lastY = e.clientY;
    };
    const onUp = () => {
      dragging = false;
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      this.radius = Math.max(4.0, Math.min(14, this.radius + e.deltaY * 0.004));
    };
    const onDblClick = () => {
      this.yaw = 0;
      this.pitch = 0.28;
      this.radius = 7.2;
    };
    const onContextLost = (e: Event) => e.preventDefault();

    canvas.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    canvas.addEventListener('dblclick', onDblClick);
    canvas.addEventListener('webglcontextlost', onContextLost);

    this.cleanupInput = () => {
      canvas.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('dblclick', onDblClick);
      canvas.removeEventListener('webglcontextlost', onContextLost);
    };
  }

  resize(width: number, height: number, dpr: number): void {
    if (!this.renderer || !this.camera) return;
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(getSafePixelRatio(dpr, this.quality));
    this.renderer.setSize(width, height);
  }

  update(frame: AudioFrame): void {
    if (!this.renderer || !this.scene || !this.camera) return;
    const dt = Math.min(frame.delta, 0.05);
    const speed = (5.2 + frame.rms * 6.5) * (frame.creative?.flowSpeed ?? 1);
    const chaos = frame.creative?.chaosIntensity ?? 1;
    this.t += dt * (frame.creative?.flowSpeed ?? 1);

    const pal = getPaletteColors(frame.creative?.palette ?? 'harmonic');

    if (this.centerBlockMat) {
      this.centerBlockMat.emissive.setHex(pal.secondary);
      this.centerBlockMat.emissiveIntensity = 0.14 + frame.mid * 0.35;
    }
    if (this.sideBlockMat) {
      this.sideBlockMat.emissive.setHex(pal.primary);
      this.sideBlockMat.emissiveIntensity = 0.18 + frame.bass * 0.55;
    }

    // Scroll blocks forward endlessly and pulse tetromino side towers to the beat
    const loopDepth = 34.8;
    for (const b of this.blocks) {
      b.mesh.position.z += speed * dt;
      if (b.mesh.position.z > 7.5) {
        b.mesh.position.z -= loopDepth;
      }
      const wave = Math.sin(this.t * 2.2 + b.phase) * (b.isCenter ? 0.12 : 0.75 * chaos);
      const beatLift = b.isCenter ? frame.bass * 0.25 : frame.bass * 1.45 + frame.beat * 0.9;
      b.mesh.position.y = b.baseY + wave + beatLift;
    }

    // Smooth avatar stride & rhythmic hop
    if (this.avatar) {
      const stride = Math.abs(Math.sin(this.t * 7.2));
      this.avatar.position.y = 0.05 + stride * (0.28 + frame.bass * 0.55) + frame.beat * 0.25;
      this.avatar.position.x = Math.sin(this.t * 0.85) * 0.9;
      this.avatar.rotation.z = -Math.cos(this.t * 0.85) * 0.12;
      this.avatar.rotation.x = 0.16;
    }

    const camX = Math.sin(this.yaw) * this.radius;
    const camY = 2.6 + Math.sin(this.pitch) * this.radius * 0.75;
    const camZ = Math.cos(this.yaw) * this.radius;
    this.camera.position.set(camX, camY, camZ);
    this.camera.lookAt(0, 1.1, -6.5);

    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.cleanupInput?.();
    this.cleanupInput = null;
    disposeThreeScene(this.scene, this.renderer);
    this.blocks = [];
    this.avatar = null;
    this.centerBlockMat = null;
    this.sideBlockMat = null;
    this.renderer = null;
    this.scene = null;
    this.camera = null;
  }
}
