import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { detectSoftwareWebGL } from './plugins3d';
import { disposeThreeScene, getSafePixelRatio, getSafePowerPreference } from './threeCleanup';
import { AudioFrame, VisualizerContext, VisualizerPaletteId, VisualizerPlugin, VisualizerQuality } from './types';

const TAU = Math.PI * 2;

// Module-scope reusable math temporaries — zero per-frame GC allocations
const _v0 = new THREE.Vector3();
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _scale = new THREE.Vector3();
const _color = new THREE.Color();
const _colorB = new THREE.Color();

function setPaletteHSL(
  out: THREE.Color,
  palette: VisualizerPaletteId,
  rawHue: number,
  sat: number,
  light: number
): void {
  const h = ((rawHue % 1) + 1) % 1;
  switch (palette) {
    case 'solar':
      out.setHSL((0.02 + h * 0.14) % 1, Math.min(1, sat * 1.05), light);
      break;
    case 'biolum':
      out.setHSL((0.38 + h * 0.24) % 1, sat, light);
      break;
    case 'ultraviolet':
      out.setHSL((0.72 + h * 0.24) % 1, Math.min(1, sat * 1.04), light);
      break;
    case 'obsidian':
      out.setHSL((0.07 + h * 0.06) % 1, sat * 0.72, light * 0.96);
      break;
    default:
      out.setHSL(h, sat, light);
      break;
  }
}

/* -------------------------------------------------------------------------- */
/* Shared Studio Renderer, Procedural Glow Sprite & Interactive Orbit Rig     */
/* -------------------------------------------------------------------------- */

function createJourneyRenderer(
  container: HTMLElement,
  width: number,
  height: number,
  dpr: number,
  quality: VisualizerQuality
): { renderer: THREE.WebGLRenderer; isSoft: boolean } {
  const isSoft = detectSoftwareWebGL();
  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoft && quality !== 'low',
    powerPreference: getSafePowerPreference(quality),
    alpha: false,
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.16;
  renderer.setPixelRatio(getSafePixelRatio(dpr, quality, isSoft));
  renderer.setSize(Math.max(1, width), Math.max(1, height), false);
  renderer.shadowMap.enabled = false;
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.touchAction = 'none';
  renderer.domElement.style.cursor = 'grab';
  container.appendChild(renderer.domElement);
  return { renderer, isSoft };
}

function buildRoomEnv(scene: THREE.Scene, renderer: THREE.WebGLRenderer): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const roomEnv = new RoomEnvironment();
  const envTex = pmrem.fromScene(roomEnv, 0.04).texture;
  scene.environment = envTex;
  roomEnv.dispose();
  pmrem.dispose();
  return envTex;
}

function createGlowSpriteTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const g = canvas.getContext('2d')!;
  const half = size / 2;
  const grad = g.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0.0, 'rgba(255,255,255,1.0)');
  grad.addColorStop(0.22, 'rgba(255,244,230,0.85)');
  grad.addColorStop(0.52, 'rgba(180,220,255,0.28)');
  grad.addColorStop(1.0, 'rgba(0,0,0,0.0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

interface OrbitRigOptions {
  yaw?: number;
  pitch?: number;
  distance?: number;
  minDistance?: number;
  maxDistance?: number;
  autoYawSpeed?: number;
}

/**
 * Lightweight, zero-allocation pointer-drag orbit + scroll-wheel zoom + double-click reset rig.
 * Allows seamless 360-degree camera orbit around or inside traversing mathematical tunnels/knots.
 */
class OrbitCameraRig {
  private dom: HTMLElement;
  private isDragging = false;
  private lastX = 0;
  private lastY = 0;
  private userInteracted = false;

  readonly defaultYaw: number;
  readonly defaultPitch: number;
  readonly defaultDistance: number;
  readonly minDistance: number;
  readonly maxDistance: number;
  readonly autoYawSpeed: number;

  targetYaw: number;
  targetPitch: number;
  targetDistance: number;

  yaw: number;
  pitch: number;
  distance: number;

  private onPointerDown: (e: PointerEvent) => void;
  private onPointerMove: (e: PointerEvent) => void;
  private onPointerUp: (e: PointerEvent) => void;
  private onWheel: (e: WheelEvent) => void;
  private onDblClick: () => void;

  constructor(dom: HTMLElement, opts: OrbitRigOptions = {}) {
    this.dom = dom;
    this.defaultYaw = opts.yaw ?? 0;
    this.defaultPitch = opts.pitch ?? 0.14;
    this.defaultDistance = opts.distance ?? 7.5;
    this.minDistance = opts.minDistance ?? 1.8;
    this.maxDistance = opts.maxDistance ?? 22;
    this.autoYawSpeed = opts.autoYawSpeed ?? 0.12;

    this.targetYaw = this.defaultYaw;
    this.targetPitch = this.defaultPitch;
    this.targetDistance = this.defaultDistance;
    this.yaw = this.defaultYaw;
    this.pitch = this.defaultPitch;
    this.distance = this.defaultDistance;

    this.onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      this.isDragging = true;
      this.userInteracted = true;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      this.dom.style.cursor = 'grabbing';
      try {
        this.dom.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if capture is unsupported
      }
    };

    this.onPointerMove = (e: PointerEvent) => {
      if (!this.isDragging) return;
      const dx = e.clientX - this.lastX;
      const dy = e.clientY - this.lastY;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      this.targetYaw -= dx * 0.0065;
      this.targetPitch = THREE.MathUtils.clamp(this.targetPitch + dy * 0.0055, -1.32, 1.32);
    };

    this.onPointerUp = (e: PointerEvent) => {
      if (!this.isDragging) return;
      this.isDragging = false;
      this.dom.style.cursor = 'grab';
      try {
        this.dom.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
    };

    this.onWheel = (e: WheelEvent) => {
      e.preventDefault();
      this.userInteracted = true;
      const zoomFactor = 1 + Math.sign(e.deltaY) * Math.min(0.18, Math.abs(e.deltaY) * 0.0012);
      this.targetDistance = THREE.MathUtils.clamp(
        this.targetDistance * zoomFactor,
        this.minDistance,
        this.maxDistance
      );
    };

    this.onDblClick = () => {
      this.userInteracted = false;
      this.targetYaw = this.defaultYaw;
      this.targetPitch = this.defaultPitch;
      this.targetDistance = this.defaultDistance;
    };

    dom.addEventListener('pointerdown', this.onPointerDown);
    dom.addEventListener('pointermove', this.onPointerMove);
    dom.addEventListener('pointerup', this.onPointerUp);
    dom.addEventListener('pointercancel', this.onPointerUp);
    dom.addEventListener('wheel', this.onWheel, { passive: false });
    dom.addEventListener('dblclick', this.onDblClick);
  }

  step(dt: number, autoBoost = 0): void {
    if (!this.isDragging && !this.userInteracted && this.autoYawSpeed !== 0) {
      this.targetYaw += dt * (this.autoYawSpeed + autoBoost);
    }
    const lambda = 7.5;
    this.yaw = THREE.MathUtils.damp(this.yaw, this.targetYaw, lambda, dt);
    this.pitch = THREE.MathUtils.damp(this.pitch, this.targetPitch, lambda, dt);
    this.distance = THREE.MathUtils.damp(this.distance, this.targetDistance, lambda, dt);
  }

  applyOrbit(camera: THREE.PerspectiveCamera, target: THREE.Vector3, roll = 0): void {
    const cosP = Math.cos(this.pitch);
    const ox = Math.sin(this.yaw) * cosP * this.distance;
    const oy = Math.sin(this.pitch) * this.distance;
    const oz = Math.cos(this.yaw) * cosP * this.distance;
    camera.position.set(target.x + ox, target.y + oy, target.z + oz);
    camera.up.set(Math.sin(roll), Math.cos(roll), 0);
    camera.lookAt(target);
  }

  dispose(): void {
    this.dom.removeEventListener('pointerdown', this.onPointerDown);
    this.dom.removeEventListener('pointermove', this.onPointerMove);
    this.dom.removeEventListener('pointerup', this.onPointerUp);
    this.dom.removeEventListener('pointercancel', this.onPointerUp);
    this.dom.removeEventListener('wheel', this.onWheel);
    this.dom.removeEventListener('dblclick', this.onDblClick);
  }
}

/* -------------------------------------------------------------------------- */
/* 1. Hyperbolic Folded Space Tunnel ({p,q,r} Coxeter Chambers & Force Web)   */
/*    Inspired by drawHyperProxyTunnel, drawHyperCuspChamber3D & ForceWeb3D   */
/* -------------------------------------------------------------------------- */

export class HyperbolicTunnel3DPlugin implements VisualizerPlugin {
  readonly id = '3d-hyperbolic-tunnel';
  readonly name = 'Hyperbolic Space Tunnel';
  readonly kind = '3d' as const;
  readonly subtitle = 'Negatively-curved {p,q,r} Coxeter folded chambers, geodesic webs & horosphere cusps';

  private renderer: THREE.WebGLRenderer | null = null;
  private scene: THREE.Scene | null = null;
  private camera: THREE.PerspectiveCamera | null = null;
  private rig: OrbitCameraRig | null = null;
  private envTex: THREE.Texture | null = null;

  private layers = 26;
  private sides = 10;
  private tunnelLength = 52;
  private travel = 0;
  private beatPulse = 0;

  private linePositions!: Float32Array;
  private lineColors!: Float32Array;
  private lineGeo: THREE.BufferGeometry | null = null;

  private facePositions!: Float32Array;
  private faceColors!: Float32Array;
  private faceGeo: THREE.BufferGeometry | null = null;

  private spinePositions!: Float32Array;
  private spineGeo: THREE.BufferGeometry | null = null;

  private cuspNodes: THREE.InstancedMesh | null = null;
  private cuspCount = 0;

  private ringCache: Float32Array = new Float32Array(0);
  private disposables: Array<{ dispose: () => void }> = [];
  private contextLostHandler: ((e: Event) => void) | null = null;
  private quality: VisualizerQuality = 'med';

  mount(ctx: VisualizerContext): void {
    this.quality = ctx.quality;
    const { renderer, isSoft } = createJourneyRenderer(ctx.container, ctx.width, ctx.height, ctx.dpr, ctx.quality);
    this.renderer = renderer;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#06080E');
    scene.fog = new THREE.FogExp2('#06080E', 0.026);
    this.scene = scene;
    this.envTex = buildRoomEnv(scene, renderer);

    const camera = new THREE.PerspectiveCamera(62, Math.max(0.1, ctx.width / Math.max(1, ctx.height)), 0.1, 120);
    this.camera = camera;

    this.rig = new OrbitCameraRig(renderer.domElement, {
      yaw: 0,
      pitch: 0.06,
      distance: 11.5,
      minDistance: 2.2,
      maxDistance: 24,
      autoYawSpeed: 0.0,
    });

    scene.add(new THREE.HemisphereLight('#7AC8FF', '#190E24', 0.9));
    const key = new THREE.DirectionalLight('#FFD18C', 1.6);
    key.position.set(6, 9, 10);
    scene.add(key);

    this.layers = ctx.quality === 'low' ? 20 : ctx.quality === 'med' ? 26 : 32;
    this.sides = ctx.quality === 'low' ? 8 : 10;
    this.ringCache = new Float32Array(this.layers * this.sides * 3);

    // Geodesic wireframe segments: ring perimeter + axial struts + Coxeter diagonal fold struts
    const ringSegs = this.layers * this.sides;
    const axialSegs = (this.layers - 1) * this.sides;
    const diagSegs = (this.layers - 1) * Math.ceil(this.sides / 2);
    const totalSegs = ringSegs + axialSegs + diagSegs;

    this.linePositions = new Float32Array(totalSegs * 2 * 3);
    this.lineColors = new Float32Array(totalSegs * 2 * 3);
    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute('position', new THREE.BufferAttribute(this.linePositions, 3));
    lineGeo.setAttribute('color', new THREE.BufferAttribute(this.lineColors, 3));
    const lineMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const lineMesh = new THREE.LineSegments(lineGeo, lineMat);
    lineMesh.frustumCulled = false;
    scene.add(lineMesh);
    this.lineGeo = lineGeo;
    this.disposables.push(lineGeo, lineMat);

    // Translucent folded chamber facets (checkerboard hyperbolic cells)
    const maxQuads = (this.layers - 1) * Math.ceil(this.sides / 2);
    this.facePositions = new Float32Array(maxQuads * 6 * 3);
    this.faceColors = new Float32Array(maxQuads * 6 * 3);
    const faceGeo = new THREE.BufferGeometry();
    faceGeo.setAttribute('position', new THREE.BufferAttribute(this.facePositions, 3));
    faceGeo.setAttribute('color', new THREE.BufferAttribute(this.faceColors, 3));
    const faceMat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const faceMesh = new THREE.Mesh(faceGeo, faceMat);
    faceMesh.frustumCulled = false;
    scene.add(faceMesh);
    this.faceGeo = faceGeo;
    this.disposables.push(faceGeo, faceMat);

    // Central geodesic helical spine
    this.spinePositions = new Float32Array(this.layers * 3);
    const spineGeo = new THREE.BufferGeometry();
    spineGeo.setAttribute('position', new THREE.BufferAttribute(this.spinePositions, 3));
    const spineMat = new THREE.LineBasicMaterial({
      color: '#FFE2A8',
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
    });
    const spineLine = new THREE.Line(spineGeo, spineMat);
    spineLine.frustumCulled = false;
    scene.add(spineLine);
    this.spineGeo = spineGeo;
    this.disposables.push(spineGeo, spineMat);

    // Horosphere cusp vertex nodes (InstancedMesh)
    this.cuspCount = Math.ceil(this.layers / 2) * Math.ceil(this.sides / 2);
    const nodeGeo = new THREE.OctahedronGeometry(0.11, 0);
    const nodeMat = new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      emissive: '#38BDF8',
      emissiveIntensity: 0.75,
      roughness: 0.2,
      metalness: 0.85,
    });
    const cuspNodes = new THREE.InstancedMesh(nodeGeo, nodeMat, this.cuspCount);
    cuspNodes.frustumCulled = false;
    scene.add(cuspNodes);
    this.cuspNodes = cuspNodes;
    this.disposables.push(nodeGeo, nodeMat);

    if (!isSoft) renderer.compile(scene, camera);
    this.contextLostHandler = (e: Event) => e.preventDefault();
    renderer.domElement.addEventListener('webglcontextlost', this.contextLostHandler);
  }

  resize(width: number, height: number, dpr: number): void {
    if (!this.renderer || !this.camera) return;
    const isSoft = detectSoftwareWebGL();
    this.camera.aspect = Math.max(0.1, width / Math.max(1, height));
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(getSafePixelRatio(dpr, this.quality, isSoft));
    this.renderer.setSize(Math.max(1, width), Math.max(1, height), false);
  }

  update(frame: AudioFrame): void {
    if (!this.renderer || !this.scene || !this.camera || !this.rig || !this.lineGeo || !this.faceGeo || !this.spineGeo || !this.cuspNodes) {
      return;
    }

    const dt = frame.delta;
    const t = frame.elapsed;
    const sig = frame.hasSignal ? 1 : 0.35;
    const chaos = frame.creative.chaosIntensity;
    const flow = frame.creative.flowSpeed;
    const palette = frame.creative.palette;
    this.beatPulse = Math.max(frame.beat, THREE.MathUtils.damp(this.beatPulse, 0, 5.5, dt));

    // Continuous forward travel speed driven by sub/bass + flow speed control
    const speed = (1.65 + (frame.bass * 3.2 + frame.sub * 2.4 + this.beatPulse * 1.4) * sig) * flow;
    this.travel += dt * speed;

    const layers = this.layers;
    const sides = this.sides;
    const stepZ = this.tunnelLength / layers;
    const fracTravel = ((this.travel % 1) + 1) % 1;
    const layerOffset = Math.floor(this.travel);

    // Negative curvature |K| expands the hyperbolic throat on bass drops & chaos slider
    const curvature = (0.85 + frame.sub * 0.95 * sig + this.beatPulse * 0.35) * (0.65 + chaos * 0.35);
    const pOrder = 5;
    const qOrder = 4 + Math.floor(frame.mid * 3 * chaos);
    const jump = Math.max(1, Math.round(qOrder / 2));

    // 1. Compute 3D coordinates of all negatively-curved Coxeter rings
    for (let l = 0; l < layers; l++) {
      const worldLayer = l + layerOffset;
      const depth = l + (1 - fracTravel);
      const z = 12 - depth * stepZ;

      // Winding curved hyperbolic corridor centerline
      const bendX = Math.sin(worldLayer * 0.19 + t * 0.35) * (1.35 + frame.mid * 1.1) * chaos;
      const bendY = Math.cos(worldLayer * 0.14 - t * 0.28) * (1.05 + frame.bass * 0.8) * chaos;

      // Frequency bin mapped along tunnel depth so sound waves physically rush down the corridor
      const bin = Math.min(frame.freq.length - 1, 2 + ((worldLayer * 5) % 140));
      const fftVal = frame.hasSignal ? frame.freq[bin] / 255 : 0.22 + 0.14 * Math.sin(t * 2 + worldLayer * 0.4);

      // Exponential hyperbolic flare near front + rhythmic chamber expansion
      const flare = 1 + Math.pow(Math.max(0, 1 - depth / layers), 2.1) * 0.65;
      const baseRadius = (2.15 + curvature * 0.85 + fftVal * 1.25 * chaos + Math.sin(worldLayer * 0.55 + t) * 0.35) * flare;
      const twist = worldLayer * (TAU / (qOrder + 5)) * 0.52 * chaos + t * 0.22 + frame.high * 0.35;

      // Central harmonic spine point
      const spA = t * 1.2 + worldLayer * 0.48;
      const spR = (0.26 + fftVal * 0.42) * chaos;
      this.spinePositions[l * 3] = bendX + Math.cos(spA) * spR;
      this.spinePositions[l * 3 + 1] = bendY + Math.sin(spA) * spR;
      this.spinePositions[l * 3 + 2] = z;

      for (let k = 0; k < sides; k++) {
        const a = (k / sides) * TAU + twist;
        const ripple = 1 + (0.12 + fftVal * 0.16) * chaos * Math.sin(qOrder * a + t * 1.4 + worldLayer * 0.35);
        const zFold = Math.sin(pOrder * a + t) * (0.28 + frame.mid * 0.25) * chaos;
        const idx = (l * sides + k) * 3;
        this.ringCache[idx] = bendX + baseRadius * ripple * Math.cos(a);
        this.ringCache[idx + 1] = bendY + baseRadius * ripple * Math.sin(a);
        this.ringCache[idx + 2] = z + zFold;
      }
    }

    // 2. Populate geodesic line segments + folded translucent chamber faces
    let lp = 0;
    let lc = 0;
    let fp = 0;
    let fc = 0;
    let cuspIdx = 0;

    const pushSeg = (i0: number, i1: number, r: number, g: number, b: number) => {
      this.linePositions[lp++] = this.ringCache[i0];
      this.linePositions[lp++] = this.ringCache[i0 + 1];
      this.linePositions[lp++] = this.ringCache[i0 + 2];
      this.linePositions[lp++] = this.ringCache[i1];
      this.linePositions[lp++] = this.ringCache[i1 + 1];
      this.linePositions[lp++] = this.ringCache[i1 + 2];

      this.lineColors[lc++] = r;
      this.lineColors[lc++] = g;
      this.lineColors[lc++] = b;
      this.lineColors[lc++] = r * 0.85;
      this.lineColors[lc++] = g * 0.85;
      this.lineColors[lc++] = b * 0.92;
    };

    const pushTri = (a: number, b: number, c: number, cr: number, cg: number, cb: number) => {
      this.facePositions[fp++] = this.ringCache[a];
      this.facePositions[fp++] = this.ringCache[a + 1];
      this.facePositions[fp++] = this.ringCache[a + 2];
      this.facePositions[fp++] = this.ringCache[b];
      this.facePositions[fp++] = this.ringCache[b + 1];
      this.facePositions[fp++] = this.ringCache[b + 2];
      this.facePositions[fp++] = this.ringCache[c];
      this.facePositions[fp++] = this.ringCache[c + 1];
      this.facePositions[fp++] = this.ringCache[c + 2];
      for (let v = 0; v < 3; v++) {
        this.faceColors[fc++] = cr;
        this.faceColors[fc++] = cg;
        this.faceColors[fc++] = cb;
      }
    };

    for (let l = 0; l < layers; l++) {
      const worldLayer = l + layerOffset;
      const depthFade = Math.max(0.08, 1 - l / layers);
      const waveGlow = 0.5 + 0.5 * Math.sin(worldLayer * 0.45 - t * 3.2);

      for (let k = 0; k < sides; k++) {
        const i0 = (l * sides + k) * 3;
        const iNext = (l * sides + ((k + 1) % sides)) * 3;

        // Palette-mapped hyperbolic harmonic coloration
        const hue = (0.54 + (worldLayer * 0.025 + k / sides * 0.25 + t * 0.04 + frame.high * 0.14)) % 1;
        const sat = 0.85;
        const light = (0.44 + waveGlow * 0.22 + this.beatPulse * 0.16) * depthFade;
        setPaletteHSL(_color, palette, hue, sat, light);
        pushSeg(i0, iNext, _color.r, _color.g, _color.b);

        if (l < layers - 1) {
          const iDown = ((l + 1) * sides + k) * 3;
          setPaletteHSL(_colorB, palette, hue + 0.12, 0.88, light * 0.9);
          pushSeg(i0, iDown, _colorB.r, _colorB.g, _colorB.b);

          // Coxeter diagonal fold & translucent chamber facet on alternating cells
          if (((k + worldLayer) & 1) === 0) {
            const iDiag = ((l + 1) * sides + ((k + jump) % sides)) * 3;
            pushSeg(i0, iDiag, _color.r * 0.65, _color.g * 0.72, _color.b * 0.9);

            const iDownNext = ((l + 1) * sides + ((k + 1) % sides)) * 3;
            if (fp + 18 <= this.facePositions.length) {
              pushTri(i0, iNext, iDownNext, _color.r, _color.g, _color.b);
              pushTri(i0, iDownNext, iDown, _colorB.r, _colorB.g, _colorB.b);
            }
          }
        }

        // Horosphere cusp vertex nodes
        if ((l & 1) === 0 && (k & 1) === 0 && cuspIdx < this.cuspCount) {
          _v0.set(this.ringCache[i0], this.ringCache[i0 + 1], this.ringCache[i0 + 2]);
          _euler.set(t + l * 0.2, t * 0.8 + k * 0.4, 0);
          _quat.setFromEuler(_euler);
          const sc = (0.65 + frame.high * 0.95 + this.beatPulse * 0.45) * depthFade;
          _scale.setScalar(sc);
          _mat4.compose(_v0, _quat, _scale);
          this.cuspNodes.setMatrixAt(cuspIdx, _mat4);
          setPaletteHSL(_color, palette, hue + 0.08, 0.9, 0.66);
          this.cuspNodes.setColorAt(cuspIdx, _color);
          cuspIdx++;
        }
      }
    }

    // Zero any unused face vertices if alternating parity count varied by 1
    while (fp < this.facePositions.length) {
      this.facePositions[fp++] = 0;
      this.faceColors[fc++] = 0;
    }

    (this.lineGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.lineGeo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
    (this.faceGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.faceGeo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
    (this.spineGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    this.cuspNodes.instanceMatrix.needsUpdate = true;
    if (this.cuspNodes.instanceColor) this.cuspNodes.instanceColor.needsUpdate = true;

    // Orbit around the tunnel's forward throat (user can drag freely inside/around the tunnel)
    this.rig.step(dt, 0);
    _v1.set(
      Math.sin(t * 0.35) * 0.55,
      Math.cos(t * 0.28) * 0.45,
      -4.5
    );
    this.rig.applyOrbit(this.camera, _v1, Math.sin(t * 0.22) * 0.14);

    this.renderer.render(this.scene, this.camera);
  }

  getRenderer(): THREE.WebGLRenderer | null {
    return this.renderer;
  }

  dispose(): void {
    this.rig?.dispose();
    this.rig = null;
    if (this.renderer && this.contextLostHandler) {
      this.renderer.domElement.removeEventListener('webglcontextlost', this.contextLostHandler);
      this.contextLostHandler = null;
    }
    this.envTex?.dispose();
    this.envTex = null;
    disposeThreeScene(this.scene, this.renderer, this.disposables);
    this.lineGeo = null;
    this.faceGeo = null;
    this.spineGeo = null;
    this.cuspNodes = null;
    this.renderer = null;
    this.scene = null;
    this.camera = null;
  }
}

/* -------------------------------------------------------------------------- */
/* 2. Apophysis IFS Fractal Flame Tunnel                                      */
/*    Real-time 3D Chaos Game IFS (swirl/spherical/julia/horseshoe/spiral)    */
/* -------------------------------------------------------------------------- */

const APO_VARIATIONS = ['swirl', 'spherical', 'julia', 'horseshoe', 'hyperbolic', 'spiral'] as const;
type ApoVariation = (typeof APO_VARIATIONS)[number];

function applyApoVariation(v: ApoVariation, x: number, y: number, z: number, out: THREE.Vector3): void {
  const r2 = x * x + y * y + 1e-6;
  const r = Math.sqrt(r2);
  const theta = Math.atan2(y, x);
  switch (v) {
    case 'swirl': {
      const s = Math.sin(r2);
      const c = Math.cos(r2);
      out.set(x * s - y * c, x * c + y * s, z * 0.88 + 0.14 * Math.sin(r * 2.2));
      break;
    }
    case 'spherical': {
      const inv = 1 / (r2 + 0.14);
      out.set(x * inv, y * inv, z * 0.72 + 0.2 * Math.cos(theta * 2));
      break;
    }
    case 'julia': {
      const sr = Math.sqrt(r);
      const halfT = theta * 0.5 + (x + y > 0 ? 0 : Math.PI);
      out.set(sr * Math.cos(halfT), sr * Math.sin(halfT), z * 0.8 + 0.18 * Math.sin(theta * 3));
      break;
    }
    case 'horseshoe': {
      const inv = 1 / (r + 0.08);
      out.set((x - y) * (x + y) * inv, 2 * x * y * inv, z * 0.84 + 0.12 * Math.cos(r * 2.5));
      break;
    }
    case 'hyperbolic': {
      out.set(Math.sin(theta) / (r + 0.22), r * Math.cos(theta), z * 0.85 + 0.15 * Math.sin(x * 1.8));
      break;
    }
    case 'spiral': {
      const inv = 1 / (r + 0.12);
      out.set((Math.cos(theta) + Math.sin(r)) * inv, (Math.sin(theta) - Math.cos(r)) * inv, z * 0.82 + 0.16 * Math.cos(r * 2));
      break;
    }
  }
}

export class ApophysisIFSTunnel3DPlugin implements VisualizerPlugin {
  readonly id = '3d-apophysis-ifs';
  readonly name = 'Apophysis IFS Tunnel';
  readonly kind = '3d' as const;
  readonly subtitle = 'Real-time 3D Chaos Game IFS fractal flame corridor with morphing non-linear variations';

  private renderer: THREE.WebGLRenderer | null = null;
  private scene: THREE.Scene | null = null;
  private camera: THREE.PerspectiveCamera | null = null;
  private rig: OrbitCameraRig | null = null;

  private count = 14000;
  private positions!: Float32Array;
  private colors!: Float32Array;
  private zOffsets!: Float32Array;
  private branchIds!: Uint8Array;
  private pointsGeo: THREE.BufferGeometry | null = null;
  private pointsMat: THREE.PointsMaterial | null = null;
  private haloRings: THREE.Mesh[] = [];

  private varIdxA = 0;
  private varIdxB = 2;
  private varIdxC = 5;
  private morphTimer = 0;
  private beatEnergy = 0;
  private cursor = 0;
  private cx = 0.25;
  private cy = -0.3;
  private cz = 0.1;

  private disposables: Array<{ dispose: () => void }> = [];
  private contextLostHandler: ((e: Event) => void) | null = null;
  private quality: VisualizerQuality = 'med';

  mount(ctx: VisualizerContext): void {
    this.quality = ctx.quality;
    const { renderer, isSoft } = createJourneyRenderer(ctx.container, ctx.width, ctx.height, ctx.dpr, ctx.quality);
    this.renderer = renderer;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#05060B');
    scene.fog = new THREE.FogExp2('#05060B', 0.032);
    this.scene = scene;

    const camera = new THREE.PerspectiveCamera(58, Math.max(0.1, ctx.width / Math.max(1, ctx.height)), 0.1, 100);
    this.camera = camera;

    this.rig = new OrbitCameraRig(renderer.domElement, {
      yaw: 0.18,
      pitch: 0.08,
      distance: 10.2,
      minDistance: 2.5,
      maxDistance: 22,
      autoYawSpeed: 0.11,
    });

    this.count = ctx.quality === 'low' ? 9000 : ctx.quality === 'med' ? 15000 : 22000;
    this.positions = new Float32Array(this.count * 3);
    this.colors = new Float32Array(this.count * 3);
    this.zOffsets = new Float32Array(this.count);
    this.branchIds = new Uint8Array(this.count);

    // Seed initial Chaos Game attractor tunnel
    for (let i = 0; i < this.count; i++) {
      this.zOffsets[i] = (i / this.count) * 44 - 30;
      this.iterateChaosParticle(i, 0, 0.35, 0.35, 0.35);
    }

    const pointsGeo = new THREE.BufferGeometry();
    pointsGeo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    pointsGeo.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));

    const glowTex = createGlowSpriteTexture();
    const pointsMat = new THREE.PointsMaterial({
      size: ctx.quality === 'low' ? 0.24 : 0.2,
      map: glowTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    });

    const cloud = new THREE.Points(pointsGeo, pointsMat);
    cloud.frustumCulled = false;
    scene.add(cloud);
    this.pointsGeo = pointsGeo;
    this.pointsMat = pointsMat;
    this.disposables.push(pointsGeo, pointsMat, glowTex);

    // Subtle glowing fractal portal rings framing the IFS flame depth
    const ringGeo = new THREE.TorusGeometry(3.6, 0.022, 10, 84);
    const ringPalette = ['#54D6FF', '#FF73D2', '#FFD166', '#8B5CF6'];
    this.haloRings = [];
    for (let i = 0; i < 6; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: ringPalette[i % ringPalette.length],
        transparent: true,
        opacity: 0.28,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(ringGeo, mat);
      mesh.position.z = -i * 6.5 + 8;
      scene.add(mesh);
      this.haloRings.push(mesh);
      this.disposables.push(mat);
    }
    this.disposables.push(ringGeo);

    if (!isSoft) renderer.compile(scene, camera);
    this.contextLostHandler = (e: Event) => e.preventDefault();
    renderer.domElement.addEventListener('webglcontextlost', this.contextLostHandler);
  }

  private iterateChaosParticle(idx: number, t: number, bass: number, mid: number, high: number): void {
    // 3 weighted affine IFS transforms + Apophysis non-linear variation
    const pick = ((idx * 1664525 + 1013904223) >>> 0) % 100;
    const angleA = t * 0.45 + bass * 0.9;
    const angleB = -t * 0.62 + mid * 1.1;
    const angleC = t * 0.31 - high * 0.8;

    let nx = this.cx;
    let ny = this.cy;
    let nz = this.cz;
    let branch = 0;

    if (pick < 42) {
      branch = 0;
      const c = Math.cos(angleA);
      const s = Math.sin(angleA);
      const ax = (nx * c - ny * s) * (0.72 + bass * 0.14) + 0.42 * Math.cos(t * 0.5);
      const ay = (nx * s + ny * c) * (0.72 + bass * 0.14) + 0.42 * Math.sin(t * 0.5);
      applyApoVariation(APO_VARIATIONS[this.varIdxA], ax, ay, nz, _v0);
    } else if (pick < 76) {
      branch = 1;
      const c = Math.cos(angleB);
      const s = Math.sin(angleB);
      const ax = (nx * c - ny * s) * (0.64 + mid * 0.16) - 0.38 * Math.sin(t * 0.38);
      const ay = (nx * s + ny * c) * (0.64 + mid * 0.16) + 0.35 * Math.cos(t * 0.41);
      applyApoVariation(APO_VARIATIONS[this.varIdxB], ax, ay, nz, _v0);
    } else {
      branch = 2;
      const c = Math.cos(angleC);
      const s = Math.sin(angleC);
      const ax = (nx * c - ny * s) * (0.58 + high * 0.18) + 0.25;
      const ay = (nx * s + ny * c) * (0.58 + high * 0.18) - 0.32;
      applyApoVariation(APO_VARIATIONS[this.varIdxC], ax, ay, nz, _v0);
    }

    // Clamp escape radius smoothly onto a luminous tunnel wall
    const mag = Math.hypot(_v0.x, _v0.y);
    if (!Number.isFinite(mag) || mag > 3.6) {
      const ang = Math.atan2(_v0.y || 0.1, _v0.x || 0.1);
      this.cx = Math.cos(ang) * 1.35;
      this.cy = Math.sin(ang) * 1.35;
      this.cz = 0;
    } else {
      this.cx = _v0.x;
      this.cy = _v0.y;
      this.cz = THREE.MathUtils.clamp(_v0.z, -1.8, 1.8);
    }

    // Hollow out the tunnel center gently so the viewer flies through a rich fractal flame tube
    const r = Math.hypot(this.cx, this.cy) + 1e-4;
    const scaleR = (1.55 + r * 1.35 + bass * 0.55) / r;
    const zPos = this.zOffsets[idx];
    const twist = zPos * 0.12 + t * 0.35;
    const tc = Math.cos(twist);
    const ts = Math.sin(twist);
    const rx = this.cx * scaleR;
    const ry = this.cy * scaleR;

    const i3 = idx * 3;
    this.positions[i3] = rx * tc - ry * ts;
    this.positions[i3 + 1] = rx * ts + ry * tc;
    this.positions[i3 + 2] = zPos;
    this.branchIds[idx] = branch;

    // Apophysis flame palette (palette-shifted dynamically)
    const hueBase = branch === 0 ? 0.54 : branch === 1 ? 0.87 : 0.09;
    const hue = (hueBase + t * 0.03 + r * 0.07 + high * 0.1) % 1;
    const light = 0.48 + Math.min(0.32, r * 0.12 + high * 0.18);
    setPaletteHSL(_color, this.activePalette, hue, 0.92, light);
    this.colors[i3] = _color.r;
    this.colors[i3 + 1] = _color.g;
    this.colors[i3 + 2] = _color.b;
  }

  private activePalette: VisualizerPaletteId = 'harmonic';

  resize(width: number, height: number, dpr: number): void {
    if (!this.renderer || !this.camera) return;
    const isSoft = detectSoftwareWebGL();
    this.camera.aspect = Math.max(0.1, width / Math.max(1, height));
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(getSafePixelRatio(dpr, this.quality, isSoft));
    this.renderer.setSize(Math.max(1, width), Math.max(1, height), false);
  }

  update(frame: AudioFrame): void {
    if (!this.renderer || !this.scene || !this.camera || !this.rig || !this.pointsGeo || !this.pointsMat) return;

    const dt = frame.delta;
    const t = frame.elapsed;
    const sig = frame.hasSignal ? 1 : 0.4;
    const chaos = frame.creative.chaosIntensity;
    const flow = frame.creative.flowSpeed;
    this.activePalette = frame.creative.palette;
    this.beatEnergy = Math.max(frame.beat, THREE.MathUtils.damp(this.beatEnergy, 0, 5, dt));

    // Cycle Apophysis variation combinations periodically or on heavy beats
    this.morphTimer += (dt + frame.beat * 0.55) * (0.6 + chaos * 0.4);
    if (this.morphTimer > 9.5) {
      this.morphTimer = 0;
      this.varIdxA = (this.varIdxA + 1) % APO_VARIATIONS.length;
      this.varIdxB = (this.varIdxB + 2) % APO_VARIATIONS.length;
      this.varIdxC = (this.varIdxC + 1) % APO_VARIATIONS.length;
    }

    const advectSpeed = (6.8 + (frame.bass * 12 + frame.sub * 8 + this.beatEnergy * 7) * sig) * flow * dt;
    const swirlStep = dt * (0.28 + frame.mid * 0.75 * sig) * chaos;
    const cs = Math.cos(swirlStep);
    const sn = Math.sin(swirlStep);

    // Advect every flame particle forward down Z and recycle past the camera into new IFS chaos iterates
    for (let i = 0; i < this.count; i++) {
      const i3 = i * 3;
      let z = this.positions[i3 + 2] + advectSpeed;
      if (z > 14) {
        this.zOffsets[i] = -30 - (z - 14);
        this.iterateChaosParticle(i, t, frame.bass * sig * chaos, frame.mid * sig * chaos, frame.high * sig);
      } else {
        const px = this.positions[i3];
        const py = this.positions[i3 + 1];
        this.positions[i3] = px * cs - py * sn;
        this.positions[i3 + 1] = px * sn + py * cs;
        this.positions[i3 + 2] = z;
      }
    }

    // Continuously inject fresh Chaos Game flame points every frame so the attractor breathes organically
    const regenBatch = Math.min(750, Math.floor(this.count * 0.045));
    for (let k = 0; k < regenBatch; k++) {
      const idx = this.cursor;
      this.cursor = (this.cursor + 1) % this.count;
      this.zOffsets[idx] = this.positions[idx * 3 + 2];
      this.iterateChaosParticle(idx, t, frame.bass * sig * chaos, frame.mid * sig * chaos, frame.high * sig);
    }

    this.pointsMat.size = 0.17 + frame.high * 0.12 * sig + this.beatEnergy * 0.08;
    (this.pointsGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.pointsGeo.attributes.color as THREE.BufferAttribute).needsUpdate = true;

    // Advance luminous framing portal rings along the fractal corridor
    for (let i = 0; i < this.haloRings.length; i++) {
      const ring = this.haloRings[i];
      ring.position.z += advectSpeed * 0.85;
      if (ring.position.z > 12) ring.position.z -= 39;
      ring.rotation.z = t * (i % 2 === 0 ? 0.5 : -0.42) + i;
      ring.rotation.x = Math.sin(t * 0.4 + i) * 0.25;
      const sc = 0.92 + frame.sub * 0.35 + this.beatEnergy * 0.2;
      ring.scale.setScalar(sc);
    }

    this.rig.step(dt, frame.mid * 0.08 * sig);
    _v1.set(0, 0, -5.5);
    this.rig.applyOrbit(this.camera, _v1, Math.sin(t * 0.24) * 0.12);

    this.renderer.render(this.scene, this.camera);
  }

  getRenderer(): THREE.WebGLRenderer | null {
    return this.renderer;
  }

  dispose(): void {
    this.rig?.dispose();
    this.rig = null;
    if (this.renderer && this.contextLostHandler) {
      this.renderer.domElement.removeEventListener('webglcontextlost', this.contextLostHandler);
      this.contextLostHandler = null;
    }
    disposeThreeScene(this.scene, this.renderer, this.disposables);
    this.pointsGeo = null;
    this.pointsMat = null;
    this.haloRings = [];
    this.renderer = null;
    this.scene = null;
    this.camera = null;
  }
}

/* -------------------------------------------------------------------------- */
/* 3. Organic Tube Maze & Gyroid TPMS Manifold Conduit                        */
/*    Inspired by Manifold Lab (sin(x)cos(y)+sin(y)cos(z)+sin(z)cos(x))       */
/* -------------------------------------------------------------------------- */

function sampleMazePath(s: number, out: THREE.Vector3): void {
  const x = Math.sin(s * 0.24) * 3.6 + Math.cos(s * 0.11) * 1.8;
  const y = Math.cos(s * 0.19) * 2.5 + Math.sin(s * 0.31) * 1.15;
  const z = -s * 2.2;
  out.set(x, y, z);
}

export class OrganicTubeMaze3DPlugin implements VisualizerPlugin {
  readonly id = '3d-organic-maze';
  readonly name = 'Organic Gyroid Maze';
  readonly kind = '3d' as const;
  readonly subtitle = 'Winding organic arterial tube maze woven through a TPMS gyroid lattice with bioluminescent spores';

  private renderer: THREE.WebGLRenderer | null = null;
  private scene: THREE.Scene | null = null;
  private camera: THREE.PerspectiveCamera | null = null;
  private rig: OrbitCameraRig | null = null;
  private envTex: THREE.Texture | null = null;

  private rings = 56;
  private radSegs = 20;
  private tubePositions!: Float32Array;
  private tubeColors!: Float32Array;
  private tubeGeo: THREE.BufferGeometry | null = null;

  private branchLines: THREE.LineSegments | null = null;
  private branchPos!: Float32Array;
  private branchCol!: Float32Array;

  private junctionRings: THREE.InstancedMesh | null = null;
  private junctionCount = 28;

  private sporesGeo: THREE.BufferGeometry | null = null;
  private sporePos!: Float32Array;
  private sporeMeta!: Float32Array; // [sOffset, angle, radiusFrac, speed]
  private sporeCount = 520;

  private travelS = 0;
  private beatPulse = 0;
  private disposables: Array<{ dispose: () => void }> = [];
  private contextLostHandler: ((e: Event) => void) | null = null;
  private quality: VisualizerQuality = 'med';

  mount(ctx: VisualizerContext): void {
    this.quality = ctx.quality;
    const { renderer, isSoft } = createJourneyRenderer(ctx.container, ctx.width, ctx.height, ctx.dpr, ctx.quality);
    this.renderer = renderer;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#050A0C');
    scene.fog = new THREE.FogExp2('#050A0C', 0.025);
    this.scene = scene;
    this.envTex = buildRoomEnv(scene, renderer);

    const camera = new THREE.PerspectiveCamera(60, Math.max(0.1, ctx.width / Math.max(1, ctx.height)), 0.1, 130);
    this.camera = camera;

    this.rig = new OrbitCameraRig(renderer.domElement, {
      yaw: 0.0,
      pitch: 0.12,
      distance: 9.2,
      minDistance: 2.0,
      maxDistance: 22,
      autoYawSpeed: 0.0,
    });

    scene.add(new THREE.HemisphereLight('#5EEAD4', '#160E20', 0.9));
    const key = new THREE.DirectionalLight('#FFD6A5', 1.8);
    key.position.set(8, 10, 8);
    scene.add(key);

    this.rings = ctx.quality === 'low' ? 40 : ctx.quality === 'med' ? 54 : 68;
    this.radSegs = ctx.quality === 'low' ? 16 : 22;

    // 1. Dynamic organic arterial tube mesh (updated smoothly in-place every frame)
    const vertCount = this.rings * this.radSegs;
    this.tubePositions = new Float32Array(vertCount * 3);
    this.tubeColors = new Float32Array(vertCount * 3);
    const indices: number[] = [];
    for (let r = 0; r < this.rings - 1; r++) {
      for (let s = 0; s < this.radSegs; s++) {
        const sNext = (s + 1) % this.radSegs;
        const a = r * this.radSegs + s;
        const b = r * this.radSegs + sNext;
        const c = (r + 1) * this.radSegs + sNext;
        const d = (r + 1) * this.radSegs + s;
        indices.push(a, b, c, a, c, d);
      }
    }
    const tubeGeo = new THREE.BufferGeometry();
    tubeGeo.setAttribute('position', new THREE.BufferAttribute(this.tubePositions, 3));
    tubeGeo.setAttribute('color', new THREE.BufferAttribute(this.tubeColors, 3));
    tubeGeo.setIndex(indices);

    const tubeMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.34,
      metalness: 0.35,
      wireframe: true,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
    });
    const tubeMesh = new THREE.Mesh(tubeGeo, tubeMat);
    tubeMesh.frustumCulled = false;
    scene.add(tubeMesh);
    this.tubeGeo = tubeGeo;
    this.disposables.push(tubeGeo, tubeMat);

    // 2. Branching Gyroid TPMS lateral labyrinth conduits (LineSegments)
    const branchCount = this.rings * 4;
    this.branchPos = new Float32Array(branchCount * 2 * 3);
    this.branchCol = new Float32Array(branchCount * 2 * 3);
    const branchGeo = new THREE.BufferGeometry();
    branchGeo.setAttribute('position', new THREE.BufferAttribute(this.branchPos, 3));
    branchGeo.setAttribute('color', new THREE.BufferAttribute(this.branchCol, 3));
    const branchMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.62,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const branchLines = new THREE.LineSegments(branchGeo, branchMat);
    branchLines.frustumCulled = false;
    scene.add(branchLines);
    this.branchLines = branchLines;
    this.disposables.push(branchGeo, branchMat);

    // 3. Organic ribbed peristaltic junction rings (InstancedMesh)
    this.junctionCount = Math.floor(this.rings / 2);
    const jGeo = new THREE.TorusGeometry(1.0, 0.045, 10, 32);
    const jMat = new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      emissive: '#14B8A6',
      emissiveIntensity: 0.45,
      roughness: 0.28,
      metalness: 0.72,
    });
    const junctionRings = new THREE.InstancedMesh(jGeo, jMat, this.junctionCount);
    junctionRings.frustumCulled = false;
    scene.add(junctionRings);
    this.junctionRings = junctionRings;
    this.disposables.push(jGeo, jMat);

    // 4. Bioluminescent spores streaming through the organic tube maze
    this.sporeCount = ctx.quality === 'low' ? 320 : ctx.quality === 'med' ? 520 : 760;
    this.sporePos = new Float32Array(this.sporeCount * 3);
    this.sporeMeta = new Float32Array(this.sporeCount * 4);
    for (let i = 0; i < this.sporeCount; i++) {
      this.sporeMeta[i * 4] = Math.random() * 26;
      this.sporeMeta[i * 4 + 1] = Math.random() * TAU;
      this.sporeMeta[i * 4 + 2] = 0.25 + Math.random() * 0.72;
      this.sporeMeta[i * 4 + 3] = 0.6 + Math.random() * 1.4;
    }
    const sporesGeo = new THREE.BufferGeometry();
    sporesGeo.setAttribute('position', new THREE.BufferAttribute(this.sporePos, 3));
    const glowTex = createGlowSpriteTexture();
    const sporeMat = new THREE.PointsMaterial({
      size: 0.26,
      map: glowTex,
      color: '#8CF7E2',
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const spores = new THREE.Points(sporesGeo, sporeMat);
    spores.frustumCulled = false;
    scene.add(spores);
    this.sporesGeo = sporesGeo;
    this.disposables.push(sporesGeo, sporeMat, glowTex);

    if (!isSoft) renderer.compile(scene, camera);
    this.contextLostHandler = (e: Event) => e.preventDefault();
    renderer.domElement.addEventListener('webglcontextlost', this.contextLostHandler);
  }

  resize(width: number, height: number, dpr: number): void {
    if (!this.renderer || !this.camera) return;
    const isSoft = detectSoftwareWebGL();
    this.camera.aspect = Math.max(0.1, width / Math.max(1, height));
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(getSafePixelRatio(dpr, this.quality, isSoft));
    this.renderer.setSize(Math.max(1, width), Math.max(1, height), false);
  }

  update(frame: AudioFrame): void {
    if (!this.renderer || !this.scene || !this.camera || !this.rig || !this.tubeGeo || !this.branchLines || !this.junctionRings || !this.sporesGeo) {
      return;
    }

    const dt = frame.delta;
    const t = frame.elapsed;
    const sig = frame.hasSignal ? 1 : 0.38;
    const chaos = frame.creative.chaosIntensity;
    const flow = frame.creative.flowSpeed;
    const palette = frame.creative.palette;
    this.beatPulse = Math.max(frame.beat, THREE.MathUtils.damp(this.beatPulse, 0, 5.2, dt));

    this.travelS += dt * (2.2 + (frame.bass * 2.8 + frame.sub * 2.1 + this.beatPulse * 1.5) * sig) * flow;
    const sStep = 0.56;
    const baseS = this.travelS - 4.5;

    let bp = 0;
    let bc = 0;
    let jIdx = 0;

    for (let r = 0; r < this.rings; r++) {
      const s = baseS + r * sStep;
      sampleMazePath(s, _v0);
      sampleMazePath(s + 0.12, _v1);
      // Tangent, normal, binormal Frenet frame
      _v1.sub(_v0).normalize();
      _v2.crossVectors(_v1, _up);
      if (_v2.lengthSq() < 1e-4) _v2.set(1, 0, 0);
      _v2.normalize();
      _v3.crossVectors(_v1, _v2).normalize();

      const bin = Math.min(frame.freq.length - 1, 2 + ((Math.floor(s * 2) % 120) + 120) % 120);
      const fft = frame.hasSignal ? frame.freq[bin] / 255 : 0.24 + 0.12 * Math.sin(t * 1.9 + s * 0.45);
      const baseRadius = 2.05 + fft * 1.05 * chaos + this.beatPulse * 0.24;

      for (let k = 0; k < this.radSegs; k++) {
        const theta = (k / this.radSegs) * TAU;
        const ct = Math.cos(theta);
        const st = Math.sin(theta);

        // Gyroid TPMS field modulation: sin(x)cos(y) + sin(y)cos(z) + sin(z)cos(x)
        const gx = ct * 2.1 + s * 0.42;
        const gy = st * 2.1 + t * 0.55;
        const gz = s * 0.65;
        const gyroid =
          Math.sin(gx) * Math.cos(gy) +
          Math.sin(gy) * Math.cos(gz) +
          Math.sin(gz) * Math.cos(gx);

        const rad = baseRadius + gyroid * (0.36 + frame.mid * 0.45 * sig) * chaos;
        const px = _v0.x + (_v2.x * ct + _v3.x * st) * rad;
        const py = _v0.y + (_v2.y * ct + _v3.y * st) * rad;
        const pz = _v0.z + (_v2.z * ct + _v3.z * st) * rad;

        const vi = (r * this.radSegs + k) * 3;
        this.tubePositions[vi] = px;
        this.tubePositions[vi + 1] = py;
        this.tubePositions[vi + 2] = pz;

        // Palette-mapped organic gyroid gradient
        const hue = (0.44 + gyroid * 0.08 + fft * 0.22 + s * 0.012) % 1;
        setPaletteHSL(_color, palette, hue, 0.82, 0.36 + fft * 0.32);
        this.tubeColors[vi] = _color.r;
        this.tubeColors[vi + 1] = _color.g;
        this.tubeColors[vi + 2] = _color.b;
      }

      // 4 branching maze offshoot tendrils radiating out of the gyroid tube wall
      for (let b = 0; b < 4; b++) {
        const ba = b * (TAU / 4) + s * 0.35 + Math.sin(s * 0.2) * 0.5;
        const cb = Math.cos(ba);
        const sb = Math.sin(ba);
        const sx = _v0.x + (_v2.x * cb + _v3.x * sb) * baseRadius;
        const sy = _v0.y + (_v2.y * cb + _v3.y * sb) * baseRadius;
        const sz = _v0.z + (_v2.z * cb + _v3.z * sb) * baseRadius;

        const reach = 1.6 + fft * 2.1 + Math.sin(s * 0.7 + b) * 0.7;
        const ex = sx + (_v2.x * cb + _v3.x * sb) * reach + _v1.x * 0.8;
        const ey = sy + (_v2.y * cb + _v3.y * sb) * reach + _v1.y * 0.8;
        const ez = sz + (_v2.z * cb + _v3.z * sb) * reach + _v1.z * 0.8;

        this.branchPos[bp++] = sx;
        this.branchPos[bp++] = sy;
        this.branchPos[bp++] = sz;
        this.branchPos[bp++] = ex;
        this.branchPos[bp++] = ey;
        this.branchPos[bp++] = ez;

        _color.setHSL((0.48 + b * 0.14 + frame.high * 0.16) % 1, 0.86, 0.55);
        this.branchCol[bc++] = _color.r;
        this.branchCol[bc++] = _color.g;
        this.branchCol[bc++] = _color.b;
        this.branchCol[bc++] = _color.r * 0.25;
        this.branchCol[bc++] = _color.g * 0.3;
        this.branchCol[bc++] = _color.b * 0.4;
      }

      // Peristaltic junction collar every 2nd ring
      if ((r & 1) === 0 && jIdx < this.junctionCount) {
        _mat4.makeBasis(_v2, _v3, _v1);
        _quat.setFromRotationMatrix(_mat4);
        const ringScale = baseRadius * (0.98 + Math.sin(s * 0.9 - t * 3) * 0.06);
        _scale.set(ringScale, ringScale, 1 + frame.bass * 0.6);
        _mat4.compose(_v0, _quat, _scale);
        this.junctionRings.setMatrixAt(jIdx, _mat4);
        _color.setHSL((0.46 + fft * 0.32) % 1, 0.85, 0.52);
        this.junctionRings.setColorAt(jIdx, _color);
        jIdx++;
      }
    }

    (this.tubeGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.tubeGeo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
    (this.branchLines.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.branchLines.geometry.attributes.color as THREE.BufferAttribute).needsUpdate = true;
    this.junctionRings.instanceMatrix.needsUpdate = true;
    if (this.junctionRings.instanceColor) this.junctionRings.instanceColor.needsUpdate = true;

    // Update bioluminescent spores flowing through the conduit
    for (let i = 0; i < this.sporeCount; i++) {
      const m = i * 4;
      this.sporeMeta[m] -= dt * this.sporeMeta[m + 3] * (2.6 + frame.mid * 3.5);
      if (this.sporeMeta[m] < -2) this.sporeMeta[m] += 30;
      const s = this.travelS + this.sporeMeta[m];
      sampleMazePath(s, _v0);
      const ang = this.sporeMeta[m + 1] + t * 0.65;
      const rad = this.sporeMeta[m + 2] * (1.85 + frame.sub * 0.5);
      this.sporePos[i * 3] = _v0.x + Math.cos(ang) * rad;
      this.sporePos[i * 3 + 1] = _v0.y + Math.sin(ang) * rad;
      this.sporePos[i * 3 + 2] = _v0.z;
    }
    (this.sporesGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;

    // Anchor orbit target smoothly ahead on the winding maze spline
    sampleMazePath(this.travelS + 3.2, _v0);
    this.rig.step(dt, 0);
    this.rig.applyOrbit(this.camera, _v0, Math.sin(t * 0.35) * 0.16);

    this.renderer.render(this.scene, this.camera);
  }

  getRenderer(): THREE.WebGLRenderer | null {
    return this.renderer;
  }

  dispose(): void {
    this.rig?.dispose();
    this.rig = null;
    if (this.renderer && this.contextLostHandler) {
      this.renderer.domElement.removeEventListener('webglcontextlost', this.contextLostHandler);
      this.contextLostHandler = null;
    }
    this.envTex?.dispose();
    this.envTex = null;
    disposeThreeScene(this.scene, this.renderer, this.disposables);
    this.tubeGeo = null;
    this.branchLines = null;
    this.junctionRings = null;
    this.sporesGeo = null;
    this.renderer = null;
    this.scene = null;
    this.camera = null;
  }
}

/* -------------------------------------------------------------------------- */
/* 4. Third-Person Music-Synced Knots & Follower Streamers                    */
/*    Inspired by pnasKnotParam3D (A/B/C/E), 2:5 Torus Knot & Gold/Cyan Trails*/
/* -------------------------------------------------------------------------- */

function evalKnotVariant(variant: number, u: number, phase: number, out: THREE.Vector3): void {
  const t = u * TAU;
  if (variant === 0) {
    // PNAS Folded Knot A
    const a = 2 * t + 0.24 * Math.sin(3 * t + phase);
    const r = 1.65 + 0.68 * Math.cos(3 * t - phase) + 0.2 * Math.sin(6 * t + phase);
    out.set(
      r * Math.cos(a) + 0.36 * Math.cos(t - phase),
      0.88 * r * Math.sin(a) + 0.3 * Math.sin(4 * t + phase),
      1.05 * Math.sin(3 * t + phase) + 0.36 * Math.sin(6 * t - phase)
    );
  } else if (variant === 1) {
    // 2:5 Torus Knot with harmonic phase weave
    const a = 2 * t + phase * 0.25;
    const r = 1.75 + 0.72 * Math.cos(5 * t + phase);
    out.set(r * Math.cos(a), r * Math.sin(a), 0.95 * Math.sin(5 * t + phase));
  } else if (variant === 2) {
    // PNAS Knot B (asymmetric lissajous braid)
    out.set(
      1.78 * Math.sin(2 * t + phase) + 0.66 * Math.sin(5 * t - phase) + 0.22 * Math.cos(t),
      1.64 * Math.sin(3 * t + phase * 0.6) + 0.45 * Math.cos(2 * t - phase),
      1.26 * Math.cos(3 * t + phase) - 0.5 * Math.sin(5 * t + phase * 0.2)
    );
  } else {
    // Woven Nexus / Figure-Eight Folded Knot
    out.set(
      1.95 * Math.sin(2 * t + phase) + 0.84 * Math.sin(t - phase),
      1.62 * Math.sin(3 * t + phase * 0.5) + 0.48 * Math.sin(6 * t + phase),
      1.08 * Math.cos(5 * t + phase) + 0.46 * Math.sin(2 * t)
    );
  }
}

function buildDynamicRibbonGeo(segments: number): {
  geo: THREE.BufferGeometry;
  pos: Float32Array;
  col: Float32Array;
} {
  const pos = new Float32Array((segments + 1) * 2 * 3);
  const col = new Float32Array((segments + 1) * 2 * 3);
  const indices: number[] = [];
  for (let i = 0; i < segments; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices.push(a, b, c, b, d, c);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setIndex(indices);
  return { geo, pos, col };
}

export class KnotStreamers3DPlugin implements VisualizerPlugin {
  readonly id = '3d-knot-streamers';
  readonly name = '3rd-Person Knot Streamers';
  readonly kind = '3d' as const;
  readonly subtitle = 'Morphing PNAS/torus knots traversing folded space with dual orbiting gold & cyan streamers';

  private renderer: THREE.WebGLRenderer | null = null;
  private scene: THREE.Scene | null = null;
  private camera: THREE.PerspectiveCamera | null = null;
  private rig: OrbitCameraRig | null = null;
  private envTex: THREE.Texture | null = null;

  private knotGroup: THREE.Group | null = null;
  private spineSegs = 160;
  private tubeRadSegs = 12;
  private knotPos!: Float32Array;
  private knotCol!: Float32Array;
  private knotGeo: THREE.BufferGeometry | null = null;

  private streamerSegs = 88;
  private goldRibbon!: { geo: THREE.BufferGeometry; pos: Float32Array; col: Float32Array };
  private cyanRibbon!: { geo: THREE.BufferGeometry; pos: Float32Array; col: Float32Array };
  private goldOrb: THREE.Mesh | null = null;
  private cyanOrb: THREE.Mesh | null = null;

  // Background star-tunnel streaks rushing past the traversing knot
  private starCount = 900;
  private starPos!: Float32Array;
  private starGeo: THREE.BufferGeometry | null = null;

  // Tunnel waypoint rings passing by in third-person perspective
  private gateRings: THREE.Mesh[] = [];

  private morphTime = 0;
  private variantA = 0;
  private variantB = 1;
  private beatPulse = 0;

  private disposables: Array<{ dispose: () => void }> = [];
  private contextLostHandler: ((e: Event) => void) | null = null;
  private quality: VisualizerQuality = 'med';

  mount(ctx: VisualizerContext): void {
    this.quality = ctx.quality;
    const { renderer, isSoft } = createJourneyRenderer(ctx.container, ctx.width, ctx.height, ctx.dpr, ctx.quality);
    this.renderer = renderer;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#07080F');
    scene.fog = new THREE.FogExp2('#07080F', 0.022);
    this.scene = scene;
    this.envTex = buildRoomEnv(scene, renderer);

    const camera = new THREE.PerspectiveCamera(52, Math.max(0.1, ctx.width / Math.max(1, ctx.height)), 0.1, 140);
    this.camera = camera;

    this.rig = new OrbitCameraRig(renderer.domElement, {
      yaw: 0.42,
      pitch: 0.22,
      distance: 8.8,
      minDistance: 3.4,
      maxDistance: 19,
      autoYawSpeed: 0.18,
    });

    scene.add(new THREE.HemisphereLight('#9BC8FF', '#1E1418', 0.85));
    const key = new THREE.DirectionalLight('#FFE4B8', 2.2);
    key.position.set(7, 10, 8);
    scene.add(key);
    const rim = new THREE.DirectionalLight('#38BDF8', 1.4);
    rim.position.set(-8, -5, -7);
    scene.add(rim);

    const knotGroup = new THREE.Group();
    scene.add(knotGroup);
    this.knotGroup = knotGroup;

    // 1. Dynamic banded metallic knot tube geometry
    this.spineSegs = ctx.quality === 'low' ? 110 : ctx.quality === 'med' ? 150 : 190;
    this.tubeRadSegs = ctx.quality === 'low' ? 10 : 12;

    const vCount = (this.spineSegs + 1) * this.tubeRadSegs;
    this.knotPos = new Float32Array(vCount * 3);
    this.knotCol = new Float32Array(vCount * 3);
    const indices: number[] = [];
    for (let i = 0; i < this.spineSegs; i++) {
      for (let j = 0; j < this.tubeRadSegs; j++) {
        const jNext = (j + 1) % this.tubeRadSegs;
        const a = i * this.tubeRadSegs + j;
        const b = i * this.tubeRadSegs + jNext;
        const c = (i + 1) * this.tubeRadSegs + jNext;
        const d = (i + 1) * this.tubeRadSegs + j;
        indices.push(a, b, c, a, c, d);
      }
    }
    const knotGeo = new THREE.BufferGeometry();
    knotGeo.setAttribute('position', new THREE.BufferAttribute(this.knotPos, 3));
    knotGeo.setAttribute('color', new THREE.BufferAttribute(this.knotCol, 3));
    knotGeo.setIndex(indices);
    const knotMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.24,
      metalness: 0.84,
      side: THREE.DoubleSide,
    });
    const knotMesh = new THREE.Mesh(knotGeo, knotMat);
    knotMesh.frustumCulled = false;
    knotGroup.add(knotMesh);
    this.knotGeo = knotGeo;
    this.disposables.push(knotGeo, knotMat);

    // 2. Twin orbiting follower streamer ribbons (Gold + Electric Cyan/Magenta)
    this.streamerSegs = ctx.quality === 'low' ? 64 : 92;
    this.goldRibbon = buildDynamicRibbonGeo(this.streamerSegs);
    this.cyanRibbon = buildDynamicRibbonGeo(this.streamerSegs);

    const ribbonMatA = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ribbonMatB = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const goldMesh = new THREE.Mesh(this.goldRibbon.geo, ribbonMatA);
    const cyanMesh = new THREE.Mesh(this.cyanRibbon.geo, ribbonMatB);
    goldMesh.frustumCulled = false;
    cyanMesh.frustumCulled = false;
    knotGroup.add(goldMesh, cyanMesh);
    this.disposables.push(this.goldRibbon.geo, this.cyanRibbon.geo, ribbonMatA, ribbonMatB);

    // Leading luminous tracer orbs at the head of each follower streamer
    const orbGeo = new THREE.SphereGeometry(0.16, 16, 16);
    const goldOrbMat = new THREE.MeshBasicMaterial({ color: '#FFE082' });
    const cyanOrbMat = new THREE.MeshBasicMaterial({ color: '#7CF0FF' });
    this.goldOrb = new THREE.Mesh(orbGeo, goldOrbMat);
    this.cyanOrb = new THREE.Mesh(orbGeo, cyanOrbMat);
    knotGroup.add(this.goldOrb, this.cyanOrb);
    this.disposables.push(orbGeo, goldOrbMat, cyanOrbMat);

    // 3. Passing geometric portal gates + star-field streaks showing active traversal through space
    const gateGeo = new THREE.TorusGeometry(6.8, 0.032, 8, 64);
    this.gateRings = [];
    for (let i = 0; i < 8; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? '#3B82F6' : '#E08E45',
        transparent: true,
        opacity: 0.22,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const gate = new THREE.Mesh(gateGeo, mat);
      gate.position.z = -i * 9 + 12;
      scene.add(gate);
      this.gateRings.push(gate);
      this.disposables.push(mat);
    }
    this.disposables.push(gateGeo);

    this.starCount = ctx.quality === 'low' ? 500 : 950;
    this.starPos = new Float32Array(this.starCount * 3);
    for (let i = 0; i < this.starCount; i++) {
      const a = Math.random() * TAU;
      const r = 4.2 + Math.random() * 14;
      this.starPos[i * 3] = Math.cos(a) * r;
      this.starPos[i * 3 + 1] = Math.sin(a) * r;
      this.starPos[i * 3 + 2] = Math.random() * 80 - 60;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(this.starPos, 3));
    const glowTex = createGlowSpriteTexture();
    const starMat = new THREE.PointsMaterial({
      size: 0.22,
      map: glowTex,
      color: '#BBD7FF',
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const stars = new THREE.Points(starGeo, starMat);
    stars.frustumCulled = false;
    scene.add(stars);
    this.starGeo = starGeo;
    this.disposables.push(starGeo, starMat, glowTex);

    if (!isSoft) renderer.compile(scene, camera);
    this.contextLostHandler = (e: Event) => e.preventDefault();
    renderer.domElement.addEventListener('webglcontextlost', this.contextLostHandler);
  }

  private evalBlendedKnot(u: number, phase: number, blend: number, out: THREE.Vector3): void {
    evalKnotVariant(this.variantA, u, phase, out);
    if (blend > 0.001) {
      evalKnotVariant(this.variantB, u, phase, _v3);
      out.lerp(_v3, blend);
    }
  }

  private updateStreamerRibbon(
    ribbon: { geo: THREE.BufferGeometry; pos: Float32Array; col: Float32Array },
    orb: THREE.Mesh,
    headU: number,
    phase: number,
    blend: number,
    orbitOffset: number,
    orbitRadius: number,
    hueStart: number,
    hueEnd: number,
    t: number,
    energy: number
  ): void {
    const segs = this.streamerSegs;
    const tailLen = 0.28 + energy * 0.14;
    for (let i = 0; i <= segs; i++) {
      const frac = i / segs; // 0 = head, 1 = tail tip
      const u = ((headU - frac * tailLen) % 1 + 1) % 1;
      this.evalBlendedKnot(u, phase, blend, _v0);
      this.evalBlendedKnot((u + 0.004) % 1, phase, blend, _v1);
      _v1.sub(_v0).normalize();
      _v2.crossVectors(_v1, _up);
      if (_v2.lengthSq() < 1e-4) _v2.set(1, 0, 0);
      _v2.normalize();
      _v3.crossVectors(_v1, _v2).normalize();

      const swirl = u * TAU * 4 + orbitOffset + t * 2.4;
      const rOff = orbitRadius * (1 + Math.sin(frac * Math.PI) * 0.35);
      const cx = _v0.x + (_v2.x * Math.cos(swirl) + _v3.x * Math.sin(swirl)) * rOff;
      const cy = _v0.y + (_v2.y * Math.cos(swirl) + _v3.y * Math.sin(swirl)) * rOff;
      const cz = _v0.z + (_v2.z * Math.cos(swirl) + _v3.z * Math.sin(swirl)) * rOff;

      if (i === 0) {
        orb.position.set(cx, cy, cz);
      }

      const halfW = (0.14 + energy * 0.1) * Math.pow(1 - frac, 0.72);
      const bx = _v2.x * halfW;
      const by = _v2.y * halfW;
      const bz = _v2.z * halfW;

      const idx = i * 6;
      ribbon.pos[idx] = cx - bx;
      ribbon.pos[idx + 1] = cy - by;
      ribbon.pos[idx + 2] = cz - bz;
      ribbon.pos[idx + 3] = cx + bx;
      ribbon.pos[idx + 4] = cy + by;
      ribbon.pos[idx + 5] = cz + bz;

      const fade = Math.pow(1 - frac, 1.35);
      _color.setHSL(THREE.MathUtils.lerp(hueStart, hueEnd, frac), 0.95, 0.58 * fade + 0.08);
      ribbon.col[idx] = _color.r * fade;
      ribbon.col[idx + 1] = _color.g * fade;
      ribbon.col[idx + 2] = _color.b * fade;
      ribbon.col[idx + 3] = _color.r * fade;
      ribbon.col[idx + 4] = _color.g * fade;
      ribbon.col[idx + 5] = _color.b * fade;
    }
    (ribbon.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (ribbon.geo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
  }

  resize(width: number, height: number, dpr: number): void {
    if (!this.renderer || !this.camera) return;
    const isSoft = detectSoftwareWebGL();
    this.camera.aspect = Math.max(0.1, width / Math.max(1, height));
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(getSafePixelRatio(dpr, this.quality, isSoft));
    this.renderer.setSize(Math.max(1, width), Math.max(1, height), false);
  }

  update(frame: AudioFrame): void {
    if (!this.renderer || !this.scene || !this.camera || !this.rig || !this.knotGeo || !this.knotGroup || !this.goldOrb || !this.cyanOrb || !this.starGeo) {
      return;
    }

    const dt = frame.delta;
    const t = frame.elapsed;
    const sig = frame.hasSignal ? 1 : 0.42;
    const chaos = frame.creative.chaosIntensity;
    const flow = frame.creative.flowSpeed;
    const palette = frame.creative.palette;
    this.beatPulse = Math.max(frame.beat, THREE.MathUtils.damp(this.beatPulse, 0, 5.5, dt));

    // Smoothly morph between PNAS/Torus/Woven knot topologies every ~12 seconds
    this.morphTime += dt * (0.14 + frame.mid * 0.08 * sig) * flow;
    if (this.morphTime >= 1) {
      this.morphTime -= 1;
      this.variantA = this.variantB;
      this.variantB = (this.variantB + 1) % 4;
    }
    // Smoothstep hold then blend during the last 35% of each cycle
    const blendRaw = THREE.MathUtils.clamp((this.morphTime - 0.65) / 0.35, 0, 1);
    const blend = blendRaw * blendRaw * (3 - 2 * blendRaw);
    const phase = t * 0.45 * flow + frame.sub * 0.4 * chaos;

    // 1. Rebuild dynamic banded knot tube vertices in-place
    const segs = this.spineSegs;
    const radSegs = this.tubeRadSegs;
    for (let i = 0; i <= segs; i++) {
      const u = i / segs;
      this.evalBlendedKnot(u, phase, blend, _v0);
      this.evalBlendedKnot((u + 0.004) % 1, phase, blend, _v1);
      _v1.sub(_v0).normalize();
      _v2.crossVectors(_v1, _up);
      if (_v2.lengthSq() < 1e-4) _v2.set(1, 0, 0);
      _v2.normalize();
      _v3.crossVectors(_v1, _v2).normalize();

      const bin = Math.min(frame.freq.length - 1, 2 + Math.floor(u * 160));
      const fft = frame.hasSignal ? frame.freq[bin] / 255 : 0.22 + 0.12 * Math.sin(u * TAU * 4 + t * 2);

      // Rhythmic taper banding amplified by Chaos/Fold slider
      const taper = 0.72 + 0.28 * Math.sin(u * TAU * 6 - t * 2.2) * Math.min(1.4, chaos);
      const radius = (0.16 + fft * 0.16 * chaos + this.beatPulse * 0.06) * taper;

      // Palette-mapped harmonic banding
      const bandHue = (0.08 + 0.48 * (0.5 + 0.5 * Math.sin(u * TAU * 3 + t * 0.7)) + frame.high * 0.1) % 1;
      setPaletteHSL(_color, palette, bandHue, 0.78, 0.42 + fft * 0.28);

      for (let j = 0; j < radSegs; j++) {
        const a = (j / radSegs) * TAU;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        const vi = (i * radSegs + j) * 3;
        this.knotPos[vi] = _v0.x + (_v2.x * ca + _v3.x * sa) * radius;
        this.knotPos[vi + 1] = _v0.y + (_v2.y * ca + _v3.y * sa) * radius;
        this.knotPos[vi + 2] = _v0.z + (_v2.z * ca + _v3.z * sa) * radius;
        this.knotCol[vi] = _color.r;
        this.knotCol[vi + 1] = _color.g;
        this.knotCol[vi + 2] = _color.b;
      }
    }
    (this.knotGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.knotGeo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
    this.knotGeo.computeVertexNormals();

    // 2. Update Gold + Cyan orbiting follower streamers traversing the knot
    const streamSpeed = t * (0.28 + frame.mid * 0.14 * sig) * flow;
    this.updateStreamerRibbon(
      this.goldRibbon,
      this.goldOrb,
      streamSpeed,
      phase,
      blend,
      0,
      (0.34 + frame.bass * 0.18) * chaos,
      0.11,
      0.04,
      t,
      frame.bass * sig + this.beatPulse * 0.5
    );
    this.updateStreamerRibbon(
      this.cyanRibbon,
      this.cyanOrb,
      streamSpeed + 0.5,
      phase,
      blend,
      Math.PI,
      (0.38 + frame.high * 0.18) * chaos,
      0.52,
      0.78,
      t,
      frame.high * sig + this.beatPulse * 0.5
    );

    // Subtle organic banking/traversal bob of the living knot group
    this.knotGroup.rotation.y = Math.sin(t * 0.32) * 0.35;
    this.knotGroup.rotation.x = Math.cos(t * 0.25) * 0.2;
    this.knotGroup.position.x = Math.sin(t * 0.45) * 0.45;
    this.knotGroup.position.y = Math.cos(t * 0.38) * 0.32;

    // 3. Rush background star-field & spatial gates past the knot to give exhilarating forward motion
    const warp = (11 + (frame.bass * 18 + this.beatPulse * 14) * sig) * flow * dt;
    for (let i = 0; i < this.starCount; i++) {
      const iz = i * 3 + 2;
      this.starPos[iz] += warp;
      if (this.starPos[iz] > 18) this.starPos[iz] -= 80;
    }
    (this.starGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;

    for (let i = 0; i < this.gateRings.length; i++) {
      const gate = this.gateRings[i];
      gate.position.z += warp * 0.72;
      if (gate.position.z > 14) gate.position.z -= 72;
      gate.rotation.z = t * 0.25 * (i % 2 === 0 ? 1 : -1) + i * 0.4;
      gate.scale.setScalar(1 + frame.sub * 0.18 + this.beatPulse * 0.12);
    }

    // Third-person chase orbit centered on the traversing knot
    this.rig.step(dt, frame.mid * 0.1 * sig);
    this.rig.applyOrbit(this.camera, this.knotGroup.position, Math.sin(t * 0.2) * 0.08);

    this.renderer.render(this.scene, this.camera);
  }

  getRenderer(): THREE.WebGLRenderer | null {
    return this.renderer;
  }

  dispose(): void {
    this.rig?.dispose();
    this.rig = null;
    if (this.renderer && this.contextLostHandler) {
      this.renderer.domElement.removeEventListener('webglcontextlost', this.contextLostHandler);
      this.contextLostHandler = null;
    }
    this.envTex?.dispose();
    this.envTex = null;
    disposeThreeScene(this.scene, this.renderer, this.disposables);
    this.knotGroup = null;
    this.knotGeo = null;
    this.goldOrb = null;
    this.cyanOrb = null;
    this.starGeo = null;
    this.gateRings = [];
    this.renderer = null;
    this.scene = null;
    this.camera = null;
  }
}

/* -------------------------------------------------------------------------- */
/* 5. Spirograph Spiraloid Vortex & iTunes Fractal Streamers                  */
/*    Inspired by Spirograph Lab (spirationPoint) + iTunes luminous streamers */
/* -------------------------------------------------------------------------- */

const _spiroOut: [number, number] = [0, 0];

function evalSpiration2D(
  theta: number,
  preset: number,
  petals: number,
  winding: number,
  radial: number,
  phase: number,
  out: [number, number] = _spiroOut
): void {
  if (preset === 0) {
    // Four-petal rose cross
    const a = theta + 0.22 * Math.sin(winding * theta + phase);
    const rr = 0.65 + 0.48 * Math.abs(Math.cos(petals * 0.5 * theta + phase));
    out[0] = rr * Math.cos(a) + 0.14 * Math.sin((radial + 1) * theta + phase);
    out[1] = rr * Math.sin(a) - 0.14 * Math.cos((radial - 1) * theta - phase);
  } else if (preset === 1) {
    // Triskelion vortex weave
    const a = theta + 0.34 * Math.sin(2 * theta + phase);
    const rr = 0.55 + 0.55 * (0.5 + 0.5 * Math.sin(petals * theta + phase));
    out[0] = rr * Math.cos(a);
    out[1] = rr * Math.sin(a);
  } else {
    // Saddle-square harmonic rosette
    const a = theta + 0.2 * Math.sin(winding * theta + phase);
    const rr = 0.92 + 0.24 * Math.sin(radial * theta + phase);
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    out[0] = Math.sign(ca) * Math.pow(Math.abs(ca), 0.62) * rr;
    out[1] = Math.sign(sa) * Math.pow(Math.abs(sa), 0.62) * rr;
  }
}

export class SpiroFractalVortex3DPlugin implements VisualizerPlugin {
  readonly id = '3d-spiro-vortex';
  readonly name = 'Spirograph Fractal Vortex';
  readonly kind = '3d' as const;
  readonly subtitle = 'Cascading multi-petal spiration portals & luminous iTunes-style swirling energy streamers';

  private renderer: THREE.WebGLRenderer | null = null;
  private scene: THREE.Scene | null = null;
  private camera: THREE.PerspectiveCamera | null = null;
  private rig: OrbitCameraRig | null = null;

  private portalCount = 26;
  private portalPts = 72;
  private portals: Array<{ line: THREE.LineLoop; pos: Float32Array; col: Float32Array; z: number; idx: number }> = [];

  private streamerCount = 6;
  private streamerSegs = 90;
  private streamers: Array<{ geo: THREE.BufferGeometry; pos: Float32Array; col: Float32Array; arm: number }> = [];

  private sparkCount = 460;
  private sparkPos!: Float32Array;
  private sparkCol!: Float32Array;
  private sparkGeo: THREE.BufferGeometry | null = null;

  private beatPulse = 0;
  private presetTimer = 0;
  private activePreset = 0;
  private disposables: Array<{ dispose: () => void }> = [];
  private contextLostHandler: ((e: Event) => void) | null = null;
  private quality: VisualizerQuality = 'med';

  mount(ctx: VisualizerContext): void {
    this.quality = ctx.quality;
    const { renderer, isSoft } = createJourneyRenderer(ctx.container, ctx.width, ctx.height, ctx.dpr, ctx.quality);
    this.renderer = renderer;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#05050B');
    scene.fog = new THREE.FogExp2('#05050B', 0.024);
    this.scene = scene;

    const camera = new THREE.PerspectiveCamera(60, Math.max(0.1, ctx.width / Math.max(1, ctx.height)), 0.1, 130);
    this.camera = camera;

    this.rig = new OrbitCameraRig(renderer.domElement, {
      yaw: 0.0,
      pitch: 0.08,
      distance: 10.6,
      minDistance: 2.2,
      maxDistance: 24,
      autoYawSpeed: 0.0,
    });

    this.portalCount = ctx.quality === 'low' ? 18 : ctx.quality === 'med' ? 24 : 30;
    this.portalPts = ctx.quality === 'low' ? 56 : 72;
    this.portals = [];

    // 1. Cascading parametric spiration portal loops rushing down the vortex
    for (let i = 0; i < this.portalCount; i++) {
      const pos = new Float32Array(this.portalPts * 3);
      const col = new Float32Array(this.portalPts * 3);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      const mat = new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const line = new THREE.LineLoop(geo, mat);
      line.frustumCulled = false;
      scene.add(line);
      this.portals.push({
        line,
        pos,
        col,
        z: 10 - (i / this.portalCount) * 52,
        idx: i,
      });
      this.disposables.push(geo, mat);
    }

    // 2. 6 continuous luminous iTunes-style swirling fractal energy streamer ribbons
    this.streamerCount = ctx.quality === 'low' ? 4 : 6;
    this.streamerSegs = ctx.quality === 'low' ? 68 : 96;
    this.streamers = [];
    for (let a = 0; a < this.streamerCount; a++) {
      const r = buildDynamicRibbonGeo(this.streamerSegs);
      const mat = new THREE.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.78,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(r.geo, mat);
      mesh.frustumCulled = false;
      scene.add(mesh);
      this.streamers.push({ ...r, arm: a });
      this.disposables.push(r.geo, mat);
    }

    // 3. Swirling iridescent harmonic dust sparks
    this.sparkCount = ctx.quality === 'low' ? 280 : 520;
    this.sparkPos = new Float32Array(this.sparkCount * 3);
    this.sparkCol = new Float32Array(this.sparkCount * 3);
    for (let i = 0; i < this.sparkCount; i++) {
      const a = Math.random() * TAU;
      const rad = 1.6 + Math.random() * 4.5;
      this.sparkPos[i * 3] = Math.cos(a) * rad;
      this.sparkPos[i * 3 + 1] = Math.sin(a) * rad;
      this.sparkPos[i * 3 + 2] = Math.random() * 54 - 42;
      _color.setHSL(Math.random(), 0.9, 0.65);
      this.sparkCol[i * 3] = _color.r;
      this.sparkCol[i * 3 + 1] = _color.g;
      this.sparkCol[i * 3 + 2] = _color.b;
    }
    const sparkGeo = new THREE.BufferGeometry();
    sparkGeo.setAttribute('position', new THREE.BufferAttribute(this.sparkPos, 3));
    sparkGeo.setAttribute('color', new THREE.BufferAttribute(this.sparkCol, 3));
    const glowTex = createGlowSpriteTexture();
    const sparkMat = new THREE.PointsMaterial({
      size: 0.24,
      map: glowTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const sparks = new THREE.Points(sparkGeo, sparkMat);
    sparks.frustumCulled = false;
    scene.add(sparks);
    this.sparkGeo = sparkGeo;
    this.disposables.push(sparkGeo, sparkMat, glowTex);

    if (!isSoft) renderer.compile(scene, camera);
    this.contextLostHandler = (e: Event) => e.preventDefault();
    renderer.domElement.addEventListener('webglcontextlost', this.contextLostHandler);
  }

  resize(width: number, height: number, dpr: number): void {
    if (!this.renderer || !this.camera) return;
    const isSoft = detectSoftwareWebGL();
    this.camera.aspect = Math.max(0.1, width / Math.max(1, height));
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(getSafePixelRatio(dpr, this.quality, isSoft));
    this.renderer.setSize(Math.max(1, width), Math.max(1, height), false);
  }

  update(frame: AudioFrame): void {
    if (!this.renderer || !this.scene || !this.camera || !this.rig || !this.sparkGeo) return;

    const dt = frame.delta;
    const t = frame.elapsed;
    const sig = frame.hasSignal ? 1 : 0.4;
    const chaos = frame.creative.chaosIntensity;
    const flow = frame.creative.flowSpeed;
    const palette = frame.creative.palette;
    this.beatPulse = Math.max(frame.beat, THREE.MathUtils.damp(this.beatPulse, 0, 5.2, dt));

    this.presetTimer += (dt + frame.beat * 0.4) * (0.65 + chaos * 0.35);
    if (this.presetTimer > 12) {
      this.presetTimer = 0;
      this.activePreset = (this.activePreset + 1) % 3;
    }

    const speed = (9.5 + (frame.bass * 15 + frame.sub * 10 + this.beatPulse * 11) * sig) * flow * dt;
    const petals = 4 + (this.activePreset === 1 ? 1 : 0);
    const winding = (3 + frame.mid * 2.4 * sig) * (0.7 + chaos * 0.3);
    const radial = (5 + frame.high * 2.2 * sig) * (0.7 + chaos * 0.3);

    // 1. Update cascading Spirograph portal loops
    for (let p = 0; p < this.portals.length; p++) {
      const portal = this.portals[p];
      portal.z += speed;
      if (portal.z > 12) portal.z -= 52;

      const depthNorm = THREE.MathUtils.clamp((12 - portal.z) / 52, 0, 1);
      const fade = Math.sin(depthNorm * Math.PI);
      const bin = Math.min(frame.freq.length - 1, 2 + Math.floor(depthNorm * 140));
      const fft = frame.hasSignal ? frame.freq[bin] / 255 : 0.24 + 0.14 * Math.sin(t * 2 + p * 0.45);

      const scale = (2.15 + fft * 1.45 * chaos + this.beatPulse * 0.35) * (0.75 + 0.45 * (1 - depthNorm));
      const twist = portal.z * 0.11 * chaos + t * 0.65 * flow;
      const ct = Math.cos(twist);
      const st = Math.sin(twist);
      const bendX = Math.sin(portal.z * 0.09 + t * 0.5) * 1.3 * chaos;
      const bendY = Math.cos(portal.z * 0.08 - t * 0.42) * 1.1 * chaos;

      for (let k = 0; k < this.portalPts; k++) {
        const u = k / this.portalPts;
        const theta = u * TAU;
        evalSpiration2D(theta, this.activePreset, petals, winding, radial, t * 0.9 + p * 0.22, _spiroOut);
        const sx = _spiroOut[0];
        const sy = _spiroOut[1];
        const rx = (sx * ct - sy * st) * scale;
        const ry = (sx * st + sy * ct) * scale;

        const i3 = k * 3;
        portal.pos[i3] = bendX + rx;
        portal.pos[i3 + 1] = bendY + ry;
        portal.pos[i3 + 2] = portal.z;

        const hue = (u + depthNorm * 0.55 + t * 0.07) % 1;
        setPaletteHSL(_color, palette, hue, 0.92, (0.48 + fft * 0.24) * Math.max(0.15, fade));
        portal.col[i3] = _color.r;
        portal.col[i3 + 1] = _color.g;
        portal.col[i3 + 2] = _color.b;
      }
      (portal.line.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      (portal.line.geometry.attributes.color as THREE.BufferAttribute).needsUpdate = true;
    }

    // 2. Update 6 twisted iTunes-style luminous energy streamer ribbons down the vortex
    for (let sIdx = 0; sIdx < this.streamers.length; sIdx++) {
      const stObj = this.streamers[sIdx];
      const armAngle = (stObj.arm / this.streamerCount) * TAU;
      for (let i = 0; i <= this.streamerSegs; i++) {
        const frac = i / this.streamerSegs;
        const z = 11 - frac * 50;
        const bendX = Math.sin(z * 0.09 + t * 0.5) * 1.3 * chaos;
        const bendY = Math.cos(z * 0.08 - t * 0.42) * 1.1 * chaos;

        const bin = Math.min(frame.freq.length - 1, 2 + Math.floor(frac * 150));
        const fft = frame.hasSignal ? frame.freq[bin] / 255 : 0.26 + 0.14 * Math.sin(t * 2.4 + frac * 6);

        const swirl = armAngle + frac * TAU * (1.8 + frame.mid * 0.8) * chaos - t * (1.45 + frame.bass * 0.6) * flow;
        const rad = 1.65 + fft * 1.7 * chaos + Math.sin(frac * TAU * 3 - t * 3 + stObj.arm) * 0.45 * chaos;
        const cx = bendX + Math.cos(swirl) * rad;
        const cy = bendY + Math.sin(swirl) * rad;

        const ribW = (0.14 + fft * 0.24 + this.beatPulse * 0.12) * Math.sin(frac * Math.PI);
        const nx = -Math.sin(swirl) * ribW;
        const ny = Math.cos(swirl) * ribW;

        const idx = i * 6;
        stObj.pos[idx] = cx - nx;
        stObj.pos[idx + 1] = cy - ny;
        stObj.pos[idx + 2] = z;
        stObj.pos[idx + 3] = cx + nx;
        stObj.pos[idx + 4] = cy + ny;
        stObj.pos[idx + 5] = z;

        const fade = Math.sin(frac * Math.PI);
        const hue = (stObj.arm / this.streamerCount + frac * 0.45 + t * 0.09) % 1;
        setPaletteHSL(_color, palette, hue, 0.95, (0.52 + fft * 0.2) * fade);
        stObj.col[idx] = _color.r;
        stObj.col[idx + 1] = _color.g;
        stObj.col[idx + 2] = _color.b;
        stObj.col[idx + 3] = _color.r;
        stObj.col[idx + 4] = _color.g;
        stObj.col[idx + 5] = _color.b;
      }
      (stObj.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      (stObj.geo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
    }

    // 3. Advect swirling harmonic sparks
    const rotSpark = dt * (0.55 + frame.high * 1.2 * sig);
    const cs = Math.cos(rotSpark);
    const sn = Math.sin(rotSpark);
    for (let i = 0; i < this.sparkCount; i++) {
      const i3 = i * 3;
      const px = this.sparkPos[i3];
      const py = this.sparkPos[i3 + 1];
      this.sparkPos[i3] = px * cs - py * sn;
      this.sparkPos[i3 + 1] = px * sn + py * cs;
      this.sparkPos[i3 + 2] += speed * 1.15;
      if (this.sparkPos[i3 + 2] > 12) this.sparkPos[i3 + 2] -= 54;
    }
    (this.sparkGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;

    this.rig.step(dt, 0);
    _v1.set(Math.sin(t * 0.5) * 0.55, Math.cos(t * 0.42) * 0.45, -6.5);
    this.rig.applyOrbit(this.camera, _v1, Math.sin(t * 0.3) * 0.18);

    this.renderer.render(this.scene, this.camera);
  }

  getRenderer(): THREE.WebGLRenderer | null {
    return this.renderer;
  }

  dispose(): void {
    this.rig?.dispose();
    this.rig = null;
    if (this.renderer && this.contextLostHandler) {
      this.renderer.domElement.removeEventListener('webglcontextlost', this.contextLostHandler);
      this.contextLostHandler = null;
    }
    disposeThreeScene(this.scene, this.renderer, this.disposables);
    this.portals = [];
    this.streamers = [];
    this.sparkGeo = null;
    this.renderer = null;
    this.scene = null;
    this.camera = null;
  }
}
