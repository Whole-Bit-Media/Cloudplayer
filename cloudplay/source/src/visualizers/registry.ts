import { DualOscilloscopePlugin, PrecisionSpectrumPlugin } from './plugins2d';
import { HarmonicMonolith3DPlugin, OrbitalGyroscope3DPlugin } from './plugins3d';
import {
  ApophysisIFSTunnel3DPlugin,
  HyperbolicTunnel3DPlugin,
  KnotStreamers3DPlugin,
  OrganicTubeMaze3DPlugin,
  SpiroFractalVortex3DPlugin,
} from './pluginsJourney3d';
import {
  ProxyRoomVisualizerPlugin,
  VoxelRunnerVisualizerPlugin,
} from './pluginsSocial3d';
import { VisualizerPlugin } from './types';

export interface VisualizerDescriptor {
  id: string;
  name: string;
  kind: '2d' | '3d';
  subtitle: string;
  orbitable?: boolean;
  create: () => VisualizerPlugin;
}

export const VISUALIZER_PLUGINS: VisualizerDescriptor[] = [
  {
    id: '3d-proxy-room',
    name: 'Proxy Room',
    kind: '3d',
    orbitable: true,
    subtitle: 'Furnishable low-key 3D listening room with customizable avatar and cover-art silhouette visitors outside',
    create: () => new ProxyRoomVisualizerPlugin(),
  },
  {
    id: '3d-voxel-runner',
    name: 'Voxel Runner',
    kind: '3d',
    orbitable: true,
    subtitle: 'Ambient avatar cruising across an audio-reactive landscape of shifting voxel-tetris block formations',
    create: () => new VoxelRunnerVisualizerPlugin(),
  },
  {
    id: '3d-hyperbolic-tunnel',
    name: 'Hyperbolic Space',
    kind: '3d',
    orbitable: true,
    subtitle: 'Negatively-curved {p,q,r} Coxeter folded chambers, geodesic webs & horosphere cusps',
    create: () => new HyperbolicTunnel3DPlugin(),
  },
  {
    id: '3d-apophysis-ifs',
    name: 'Apophysis IFS',
    kind: '3d',
    orbitable: true,
    subtitle: '3D Chaos Game IFS fractal flame corridor with morphing swirl/julia/spiral variations',
    create: () => new ApophysisIFSTunnel3DPlugin(),
  },
  {
    id: '3d-organic-maze',
    name: 'Organic Gyroid Maze',
    kind: '3d',
    orbitable: true,
    subtitle: 'Winding organic arterial tube maze woven through a TPMS gyroid lattice',
    create: () => new OrganicTubeMaze3DPlugin(),
  },
  {
    id: '3d-knot-streamers',
    name: '3rd-Person Knots',
    kind: '3d',
    orbitable: true,
    subtitle: 'Morphing PNAS/torus knots traversing space with dual orbiting gold & cyan streamers',
    create: () => new KnotStreamers3DPlugin(),
  },
  {
    id: '3d-spiro-vortex',
    name: 'Spirograph Vortex',
    kind: '3d',
    orbitable: true,
    subtitle: 'Cascading multi-petal spiration portals & luminous iTunes-style swirling streamers',
    create: () => new SpiroFractalVortex3DPlugin(),
  },
  {
    id: '3d-monolith',
    name: '3D Monoliths',
    kind: '3d',
    subtitle: 'Architectural instanced acoustic array with studio PBR reflections',
    create: () => new HarmonicMonolith3DPlugin(),
  },
  {
    id: '3d-orbital',
    name: '3D Orbital',
    kind: '3d',
    subtitle: 'Concentric harmonic gyroscope with 96 orbiting frequency resonators',
    create: () => new OrbitalGyroscope3DPlugin(),
  },
  {
    id: '2d-spectrum',
    name: 'Spectrum',
    kind: '2d',
    subtitle: 'Logarithmic 64-band FFT analyzer with ballistic peak hold',
    create: () => new PrecisionSpectrumPlugin(),
  },
  {
    id: '2d-oscilloscope',
    name: 'Oscilloscope',
    kind: '2d',
    subtitle: 'Time-domain waveform monitor with sub-bass harmonic reticle',
    create: () => new DualOscilloscopePlugin(),
  },
];

export function createVisualizerById(id: string): VisualizerPlugin {
  const found = VISUALIZER_PLUGINS.find((v) => v.id === id) ?? VISUALIZER_PLUGINS[0];
  return found.create();
}
