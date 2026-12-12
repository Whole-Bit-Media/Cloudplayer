import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { disposeThreeScene, getSafePixelRatio, getSafePowerPreference } from './threeCleanup';
import { AudioFrame, VisualizerContext, VisualizerPlugin, VisualizerQuality } from './types';

// Reusable module-scope math objects — zero GC allocation in the render loop
const _mat4 = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _scale = new THREE.Vector3();
const _color = new THREE.Color();
const _baseCopper = new THREE.Color('#E08E45');
const _warmGold = new THREE.Color('#F5CFA0');
const _slateMetal = new THREE.Color('#3B4252');

let cachedSoftwareGl: boolean | null = null;

export function detectSoftwareWebGL(): boolean {
  if (cachedSoftwareGl !== null) return cachedSoftwareGl;
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) {
      cachedSoftwareGl = true;
      return true;
    }
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    cachedSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    return cachedSoftwareGl;
  } catch {
    cachedSoftwareGl = true;
    return true;
  }
}

function createStudioRenderer(
  container: HTMLElement,
  width: number,
  height: number,
  dpr: number,
  quality: VisualizerQuality
) {
  const isSoft = detectSoftwareWebGL();
  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoft && quality !== 'low',
    powerPreference: getSafePowerPreference(quality),
    alpha: false,
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.setPixelRatio(getSafePixelRatio(dpr, quality, isSoft));
  renderer.setSize(width, height, false);
  renderer.shadowMap.enabled = !isSoft && quality !== 'low';
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.style.display = 'block';
  container.appendChild(renderer.domElement);
  return { renderer, isSoft };
}

function buildStudioEnvironment(scene: THREE.Scene, renderer: THREE.WebGLRenderer): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const roomEnv = new RoomEnvironment();
  const envTex = pmrem.fromScene(roomEnv, 0.04).texture;
  scene.environment = envTex;
  roomEnv.dispose();
  pmrem.dispose();
  return envTex;
}

function createRadialContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(size / 2, size / 2, 12, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(0,0,0,0.68)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.28)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/* -------------------------------------------------------------------------- */
/* 3D Plugin 1: Harmonic Monolith Amphitheater                                */
/* -------------------------------------------------------------------------- */

export class HarmonicMonolith3DPlugin implements VisualizerPlugin {
  readonly id = '3d-monolith';
  readonly name = '3D Harmonic Monoliths';
  readonly kind = '3d' as const;
  readonly subtitle = 'Three.js architectural instanced acoustic array with PBR studio reflections';

  private renderer: THREE.WebGLRenderer | null = null;
  private scene: THREE.Scene | null = null;
  private camera: THREE.PerspectiveCamera | null = null;
  private envTex: THREE.Texture | null = null;
  private barsMesh: THREE.InstancedMesh | null = null;
  private coreGroup: THREE.Group | null = null;
  private outerRing: THREE.Mesh | null = null;
  private innerRing: THREE.Mesh | null = null;
  private barHeights = new Float32Array(64);
  private barCount = 64;
  private radius = 5.4;
  private camAngle = 0;
  private disposables: Array<{ dispose: () => void }> = [];
  private contextLostHandler: ((e: Event) => void) | null = null;
  private quality: VisualizerQuality = 'med';

  mount(ctx: VisualizerContext): void {
    this.quality = ctx.quality;
    const { renderer, isSoft } = createStudioRenderer(ctx.container, ctx.width, ctx.height, ctx.dpr, ctx.quality);
    this.renderer = renderer;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0B0C0E');
    scene.fog = new THREE.FogExp2('#0B0C0E', 0.042);
    this.scene = scene;

    this.envTex = buildStudioEnvironment(scene, renderer);

    const camera = new THREE.PerspectiveCamera(44, Math.max(0.1, ctx.width / Math.max(1, ctx.height)), 0.1, 80);
    camera.position.set(0, 5.2, 11.4);
    camera.lookAt(0, 0.9, 0);
    this.camera = camera;

    // 3-point warm/cool studio lighting rig
    const hemi = new THREE.HemisphereLight('#9DB4D4', '#1A1512', 0.65);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight('#FFE4C4', 2.2);
    keyLight.position.set(7, 11, 6);
    keyLight.castShadow = !isSoft;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.left = -9;
    keyLight.shadow.camera.right = 9;
    keyLight.shadow.camera.top = 9;
    keyLight.shadow.camera.bottom = -9;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#6B93C4', 1.25);
    rimLight.position.set(-8, 6, -7);
    scene.add(rimLight);

    // Grounded architectural stage floor + contact shadow
    const floorGeo = new THREE.CylinderGeometry(18, 18, 0.2, 64);
    const floorMat = new THREE.MeshStandardMaterial({
      color: '#111317',
      roughness: 0.72,
      metalness: 0.18,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.position.y = -0.1;
    floor.receiveShadow = true;
    scene.add(floor);
    this.disposables.push(floorGeo, floorMat);

    const shadowTex = createRadialContactShadowTexture();
    const shadowGeo = new THREE.PlaneGeometry(14, 14);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.55,
    });
    const shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = 0.01;
    scene.add(shadowPlane);
    this.disposables.push(shadowTex, shadowGeo, shadowMat);

    // Composite 5-part central acoustic resonator sculpture (THREE.Group)
    const coreGroup = new THREE.Group();
    coreGroup.position.set(0, 0, 0);

    // 1) Machined dark plinth (grounded flush at y=0)
    const plinthGeo = new THREE.CylinderGeometry(1.75, 2.05, 0.42, 48);
    const plinthMat = new THREE.MeshStandardMaterial({
      color: '#191C22',
      roughness: 0.55,
      metalness: 0.4,
    });
    const plinth = new THREE.Mesh(plinthGeo, plinthMat);
    plinth.position.y = 0.21;
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    coreGroup.add(plinth);
    this.disposables.push(plinthGeo, plinthMat);

    // 2) Precision copper collar ring
    const collarGeo = new THREE.TorusGeometry(1.72, 0.06, 20, 64);
    const copperMat = new THREE.MeshStandardMaterial({
      color: '#E08E45',
      roughness: 0.22,
      metalness: 0.92,
    });
    const collar = new THREE.Mesh(collarGeo, copperMat);
    collar.rotation.x = Math.PI / 2;
    collar.position.y = 0.43;
    coreGroup.add(collar);
    this.disposables.push(collarGeo, copperMat);

    // 3) Central brushed titanium acoustic core (LatheGeometry silhouette)
    const lathePts = [
      new THREE.Vector2(0.01, 0),
      new THREE.Vector2(0.55, 0.1),
      new THREE.Vector2(0.85, 0.7),
      new THREE.Vector2(0.72, 1.45),
      new THREE.Vector2(0.32, 1.95),
      new THREE.Vector2(0.01, 2.15),
    ];
    const spindleGeo = new THREE.LatheGeometry(lathePts, 40);
    const titaniumMat = new THREE.MeshStandardMaterial({
      color: '#2A2F3A',
      roughness: 0.28,
      metalness: 0.85,
    });
    const spindle = new THREE.Mesh(spindleGeo, titaniumMat);
    spindle.position.y = 0.42;
    spindle.castShadow = true;
    coreGroup.add(spindle);
    this.disposables.push(spindleGeo, titaniumMat);

    // 4) Outer tilted copper harmonic gimbal ring
    const outerRingGeo = new THREE.TorusGeometry(2.25, 0.055, 20, 72);
    const outerRing = new THREE.Mesh(outerRingGeo, copperMat);
    outerRing.position.y = 1.65;
    coreGroup.add(outerRing);
    this.outerRing = outerRing;
    this.disposables.push(outerRingGeo);

    // 5) Inner counter-rotating brushed silver acoustic ring
    const innerRingGeo = new THREE.TorusGeometry(1.45, 0.045, 18, 56);
    const silverMat = new THREE.MeshStandardMaterial({
      color: '#D5DAE2',
      roughness: 0.18,
      metalness: 0.94,
    });
    const innerRing = new THREE.Mesh(innerRingGeo, silverMat);
    innerRing.position.y = 1.65;
    coreGroup.add(innerRing);
    this.innerRing = innerRing;
    this.disposables.push(innerRingGeo, silverMat);

    scene.add(coreGroup);
    this.coreGroup = coreGroup;

    // Radial InstancedMesh of frequency monoliths (pivoted at bottom y=0)
    this.barCount = ctx.quality === 'low' ? 40 : ctx.quality === 'med' ? 56 : 72;
    this.barHeights = new Float32Array(this.barCount).fill(0.3);

    const barGeo = new THREE.BoxGeometry(0.26, 1, 0.42);
    barGeo.translate(0, 0.5, 0); // Bottom-center pivot so monoliths sit flush on floor!
    const barMat = new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      roughness: 0.26,
      metalness: 0.78,
    });
    const barsMesh = new THREE.InstancedMesh(barGeo, barMat, this.barCount);
    barsMesh.castShadow = !isSoft;
    barsMesh.receiveShadow = true;
    barsMesh.frustumCulled = false;

    for (let i = 0; i < this.barCount; i++) {
      barsMesh.setColorAt(i, _slateMetal);
    }
    if (barsMesh.instanceColor) barsMesh.instanceColor.needsUpdate = true;

    scene.add(barsMesh);
    this.barsMesh = barsMesh;
    this.disposables.push(barGeo, barMat);

    if (!isSoft) {
      renderer.compile(scene, camera);
    }

    this.contextLostHandler = (e: Event) => {
      e.preventDefault();
    };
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
    if (!this.renderer || !this.scene || !this.camera || !this.barsMesh) return;

    const dt = frame.delta;

    // Smooth camera orbit gently accelerated by mid/beat energy
    this.camAngle += dt * (0.14 + frame.mid * 0.16);
    const targetDist = 11.4 - frame.sub * 1.1 - frame.beat * 0.35;
    const camX = Math.sin(this.camAngle) * targetDist;
    const camZ = Math.cos(this.camAngle) * targetDist;
    const camY = 4.6 + Math.sin(frame.elapsed * 0.35) * 0.7 + frame.bass * 0.5;
    this.camera.position.set(camX, camY, camZ);
    this.camera.lookAt(0, 1.15, 0);

    // Animate central acoustic gyroscope rings
    if (this.outerRing && this.innerRing && this.coreGroup) {
      this.outerRing.rotation.x = Math.sin(frame.elapsed * 0.8) * 0.75 + frame.sub * 0.5;
      this.outerRing.rotation.y += dt * (0.45 + frame.bass * 1.4);
      const ringPulse = 1 + frame.beat * 0.12 + frame.sub * 0.08;
      this.outerRing.scale.setScalar(
        THREE.MathUtils.damp(this.outerRing.scale.x, ringPulse, 10, dt)
      );

      this.innerRing.rotation.z = Math.cos(frame.elapsed * 1.1) * 0.9;
      this.innerRing.rotation.y -= dt * (0.7 + frame.high * 1.8);
    }

    // Update radial monolith heights & copper emissive tint
    const minBin = 1;
    const maxBin = Math.min(440, frame.freq.length - 1);

    for (let i = 0; i < this.barCount; i++) {
      const ratio = i / this.barCount;
      // Symmetric arc mapping so bass hits both front & rear gracefully
      const foldedRatio = ratio <= 0.5 ? ratio * 2 : (1 - ratio) * 2;
      const bin = Math.floor(minBin * Math.pow(maxBin / minBin, foldedRatio));
      const mag = frame.hasSignal
        ? frame.freq[bin] / 255
        : 0.12 + 0.08 * Math.sin(frame.elapsed * 1.8 + i * 0.35);

      const targetH = 0.28 + Math.pow(mag, 1.25) * 4.4 + frame.beat * 0.25;
      const h = THREE.MathUtils.damp(this.barHeights[i], targetH, 12, dt);
      this.barHeights[i] = h;

      const angle = ratio * Math.PI * 2;
      _pos.set(Math.cos(angle) * this.radius, 0, Math.sin(angle) * this.radius);
      _euler.set(0, -angle, 0);
      _quat.setFromEuler(_euler);
      _scale.set(1, h, 1 + mag * 0.35);
      _mat4.compose(_pos, _quat, _scale);
      this.barsMesh.setMatrixAt(i, _mat4);

      _color.copy(_slateMetal).lerp(_baseCopper, Math.min(1, mag * 1.25));
      if (mag > 0.65) {
        _color.lerp(_warmGold, (mag - 0.65) * 1.8);
      }
      this.barsMesh.setColorAt(i, _color);
    }

    this.barsMesh.instanceMatrix.needsUpdate = true;
    if (this.barsMesh.instanceColor) this.barsMesh.instanceColor.needsUpdate = true;

    this.renderer.render(this.scene, this.camera);
  }

  getRenderer(): THREE.WebGLRenderer | null {
    return this.renderer;
  }

  dispose(): void {
    if (this.renderer && this.contextLostHandler) {
      this.renderer.domElement.removeEventListener('webglcontextlost', this.contextLostHandler);
      this.contextLostHandler = null;
    }
    this.envTex?.dispose();
    this.envTex = null;
    disposeThreeScene(this.scene, this.renderer, this.disposables);
    this.barsMesh = null;
    this.coreGroup = null;
    this.outerRing = null;
    this.innerRing = null;
    this.renderer = null;
    this.scene = null;
    this.camera = null;
  }
}

/* -------------------------------------------------------------------------- */
/* 3D Plugin 2: Orbital Waveform Gyroscope                                    */
/* -------------------------------------------------------------------------- */

export class OrbitalGyroscope3DPlugin implements VisualizerPlugin {
  readonly id = '3d-orbital';
  readonly name = '3D Orbital Waveform';
  readonly kind = '3d' as const;
  readonly subtitle = 'Three.js concentric harmonic rings with 96 orbiting frequency resonators';

  private renderer: THREE.WebGLRenderer | null = null;
  private scene: THREE.Scene | null = null;
  private camera: THREE.PerspectiveCamera | null = null;
  private envTex: THREE.Texture | null = null;
  private nodesMesh: THREE.InstancedMesh | null = null;
  private gyroGroup: THREE.Group | null = null;
  private rings: THREE.Mesh[] = [];
  private nodeCount = 96;
  private disposables: Array<{ dispose: () => void }> = [];
  private contextLostHandler: ((e: Event) => void) | null = null;
  private quality: VisualizerQuality = 'med';

  mount(ctx: VisualizerContext): void {
    this.quality = ctx.quality;
    const { renderer, isSoft } = createStudioRenderer(ctx.container, ctx.width, ctx.height, ctx.dpr, ctx.quality);
    this.renderer = renderer;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0B0C0E');
    scene.fog = new THREE.FogExp2('#0B0C0E', 0.036);
    this.scene = scene;

    this.envTex = buildStudioEnvironment(scene, renderer);

    const camera = new THREE.PerspectiveCamera(42, Math.max(0.1, ctx.width / Math.max(1, ctx.height)), 0.1, 80);
    camera.position.set(0, 2.2, 10.5);
    camera.lookAt(0, 0.2, 0);
    this.camera = camera;

    scene.add(new THREE.HemisphereLight('#8CA4C8', '#1C1612', 0.7));
    const key = new THREE.DirectionalLight('#FFE5C8', 2.1);
    key.position.set(6, 9, 8);
    scene.add(key);
    const rim = new THREE.DirectionalLight('#5B84B8', 1.3);
    rim.position.set(-7, -3, -6);
    scene.add(rim);

    // Composite 6-part central precision acoustic orb
    const gyroGroup = new THREE.Group();
    const coreMat = new THREE.MeshStandardMaterial({
      color: '#181B21',
      roughness: 0.32,
      metalness: 0.84,
    });
    const copperMat = new THREE.MeshStandardMaterial({
      color: '#E08E45',
      roughness: 0.2,
      metalness: 0.94,
    });
    const steelMat = new THREE.MeshStandardMaterial({
      color: '#B8C1CE',
      roughness: 0.22,
      metalness: 0.92,
    });

    const coreGeo = new THREE.IcosahedronGeometry(1.15, 2);
    const core = new THREE.Mesh(coreGeo, coreMat);
    gyroGroup.add(core);
    this.disposables.push(coreGeo, coreMat, copperMat, steelMat);

    const ringSpecs = [
      { r: 1.85, tube: 0.045, mat: copperMat },
      { r: 2.55, tube: 0.038, mat: steelMat },
      { r: 3.35, tube: 0.032, mat: copperMat },
    ];
    this.rings = ringSpecs.map((spec) => {
      const geo = new THREE.TorusGeometry(spec.r, spec.tube, 18, 84);
      const mesh = new THREE.Mesh(geo, spec.mat);
      gyroGroup.add(mesh);
      this.disposables.push(geo);
      return mesh;
    });

    // Grounded architectural base disc below orb
    const baseGeo = new THREE.CylinderGeometry(3.6, 4.1, 0.16, 64);
    const baseMat = new THREE.MeshStandardMaterial({
      color: '#13161B',
      roughness: 0.6,
      metalness: 0.35,
    });
    const base = new THREE.Mesh(baseGeo, baseMat);
    base.position.y = -3.1;
    scene.add(base);
    this.disposables.push(baseGeo, baseMat);

    scene.add(gyroGroup);
    this.gyroGroup = gyroGroup;

    // 96 orbiting frequency resonator nodes (InstancedMesh)
    this.nodeCount = ctx.quality === 'low' ? 56 : ctx.quality === 'med' ? 80 : 108;
    const nodeGeo = new THREE.OctahedronGeometry(0.11, 0);
    const nodeMat = new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      roughness: 0.22,
      metalness: 0.85,
    });
    const nodesMesh = new THREE.InstancedMesh(nodeGeo, nodeMat, this.nodeCount);
    nodesMesh.frustumCulled = false;
    scene.add(nodesMesh);
    this.nodesMesh = nodesMesh;
    this.disposables.push(nodeGeo, nodeMat);

    if (!isSoft) {
      renderer.compile(scene, camera);
    }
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
    if (!this.renderer || !this.scene || !this.camera || !this.nodesMesh || !this.gyroGroup) return;

    const dt = frame.delta;
    const t = frame.elapsed;

    // Beat-responsive breathing of the central gyroscope
    const targetScale = 1 + frame.sub * 0.22 + frame.beat * 0.14;
    const s = THREE.MathUtils.damp(this.gyroGroup.scale.x, targetScale, 12, dt);
    this.gyroGroup.scale.setScalar(s);

    this.rings[0].rotation.x += dt * (0.65 + frame.sub * 1.8);
    this.rings[0].rotation.y += dt * 0.4;
    this.rings[1].rotation.y -= dt * (0.5 + frame.mid * 1.5);
    this.rings[1].rotation.z += dt * 0.35;
    this.rings[2].rotation.x -= dt * 0.3;
    this.rings[2].rotation.z -= dt * (0.45 + frame.high * 1.6);

    // Update orbiting harmonic resonator ribbon
    for (let i = 0; i < this.nodeCount; i++) {
      const frac = i / this.nodeCount;
      const angle = frac * Math.PI * 2 + t * 0.25;
      const waveIdx = Math.floor(frac * (frame.wave.length - 1));
      const waveVal = frame.hasSignal
        ? (frame.wave[waveIdx] - 128) / 128
        : Math.sin(t * 1.8 + frac * Math.PI * 4) * 0.15;
      const freqIdx = Math.floor(frac * 260) + 2;
      const freqVal = frame.hasSignal ? frame.freq[freqIdx] / 255 : 0.18;

      const r = 4.1 + freqVal * 1.45;
      const y = waveVal * 2.1 + Math.sin(angle * 3 + t) * 0.28;
      _pos.set(Math.cos(angle) * r, y, Math.sin(angle) * r);
      _euler.set(t + i * 0.1, angle, 0);
      _quat.setFromEuler(_euler);
      const sc = 0.65 + freqVal * 1.35 + frame.beat * 0.3;
      _scale.setScalar(sc);
      _mat4.compose(_pos, _quat, _scale);
      this.nodesMesh.setMatrixAt(i, _mat4);

      _color.copy(_slateMetal).lerp(_baseCopper, Math.min(1, freqVal * 1.4));
      if (freqVal > 0.6) _color.lerp(_warmGold, (freqVal - 0.6) * 2);
      this.nodesMesh.setColorAt(i, _color);
    }

    this.nodesMesh.instanceMatrix.needsUpdate = true;
    if (this.nodesMesh.instanceColor) this.nodesMesh.instanceColor.needsUpdate = true;

    this.camera.position.x = Math.sin(t * 0.18) * 2.4;
    this.camera.position.y = 2.0 + Math.cos(t * 0.22) * 0.7;
    this.camera.lookAt(0, 0, 0);

    this.renderer.render(this.scene, this.camera);
  }

  getRenderer(): THREE.WebGLRenderer | null {
    return this.renderer;
  }

  dispose(): void {
    if (this.renderer && this.contextLostHandler) {
      this.renderer.domElement.removeEventListener('webglcontextlost', this.contextLostHandler);
      this.contextLostHandler = null;
    }
    this.envTex?.dispose();
    this.envTex = null;
    disposeThreeScene(this.scene, this.renderer, this.disposables);
    this.nodesMesh = null;
    this.gyroGroup = null;
    this.rings = [];
    this.renderer = null;
    this.scene = null;
    this.camera = null;
  }
}
