import * as THREE from 'three/webgpu';
import { color, mix, positionLocal, time, uniform, vec3 } from 'three/tsl';
import type { AudioFrame, VisualizerContext, VisualizerPlugin } from './types';

/**
 * Native WebGPU + TSL VisualizerPlugin for Tauri 2.0 Windows WebView2
 * (Three.js automatically falls back to WebGL 2 backend on macOS/Android if WebGPU is absent).
 */
export class WebGpuMonolithPlugin implements VisualizerPlugin {
  readonly id = 'webgpu-monolith';
  readonly name = '3D WebGPU Monoliths (TSL)';
  readonly kind = '3d' as const;
  readonly subtitle = 'Three.js WebGPURenderer + TSL node shader with automatic WebGL 2 fallback';

  private renderer: THREE.WebGPURenderer | null = null;
  private scene: THREE.Scene | null = null;
  private camera: THREE.PerspectiveCamera | null = null;
  private ready = false;

  private uSub = uniform(0);
  private uBass = uniform(0);
  private uBeat = uniform(0);

  mount(ctx: VisualizerContext): void {
    const renderer = new THREE.WebGPURenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(ctx.dpr, 2));
    renderer.setSize(ctx.width, ctx.height, false);
    ctx.container.appendChild(renderer.domElement);
    this.renderer = renderer;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0B0C0E');
    this.scene = scene;

    const camera = new THREE.PerspectiveCamera(45, ctx.width / Math.max(1, ctx.height), 0.1, 80);
    camera.position.set(0, 4.5, 10.5);
    camera.lookAt(0, 0.8, 0);
    this.camera = camera;

    scene.add(new THREE.HemisphereLight('#9DB4D4', '#1A1512', 0.8));
    const key = new THREE.DirectionalLight('#FFE4C4', 2.2);
    key.position.set(6, 10, 6);
    scene.add(key);

    // TSL-driven reactive acoustic resonator material
    const mat = new THREE.MeshStandardNodeMaterial({ roughness: 0.25, metalness: 0.82 });
    const pulse = positionLocal.y.mul(0.5).add(0.5).add(this.uBeat.mul(0.45)).clamp(0, 1);
    mat.colorNode = mix(color('#2A313D'), color('#E08E45'), pulse);
    mat.emissiveNode = color('#E08E45').mul(this.uSub.mul(0.55));
    const waveY = positionLocal.x.mul(2.5).add(time.mul(2.2)).sin().mul(this.uBass.mul(0.35));
    mat.positionNode = positionLocal.add(vec3(0, waveY, 0));

    const mesh = new THREE.Mesh(new THREE.TorusKnotGeometry(1.7, 0.42, 140, 28), mat);
    mesh.position.y = 1.4;
    scene.add(mesh);

    void renderer.init().then(() => {
      this.ready = true;
    });
  }

  resize(width: number, height: number, dpr: number): void {
    if (!this.renderer || !this.camera) return;
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(Math.min(dpr, 2));
    this.renderer.setSize(width, height, false);
  }

  update(frame: AudioFrame): void {
    if (!this.ready || !this.renderer || !this.scene || !this.camera) return;
    this.uSub.value = frame.sub;
    this.uBass.value = frame.bass;
    this.uBeat.value = frame.beat;
    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.ready = false;
    if (this.scene) {
      this.scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        mesh.geometry?.dispose();
        const mats = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
        for (const m of mats) m?.dispose();
      });
      this.scene.clear();
      this.scene = null;
    }
    this.camera = null;
    if (this.renderer) {
      this.renderer.dispose();
      this.renderer.domElement?.remove();
      this.renderer = null;
    }
  }
}
