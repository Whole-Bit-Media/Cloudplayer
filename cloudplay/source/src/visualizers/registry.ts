import { DualOscilloscopePlugin, PrecisionSpectrumPlugin } from './plugins2d';
import { HarmonicMonolith3DPlugin, OrbitalGyroscope3DPlugin } from './plugins3d';
import { VisualizerPlugin } from './types';

export interface VisualizerDescriptor {
  id: string;
  name: string;
  kind: '2d' | '3d';
  subtitle: string;
  create: () => VisualizerPlugin;
}

export const VISUALIZER_PLUGINS: VisualizerDescriptor[] = [
  {
    id: '3d-monolith',
    name: '3D Harmonic Monoliths',
    kind: '3d',
    subtitle: 'Architectural instanced acoustic array with studio PBR reflections',
    create: () => new HarmonicMonolith3DPlugin(),
  },
  {
    id: '3d-orbital',
    name: '3D Orbital Waveform',
    kind: '3d',
    subtitle: 'Concentric harmonic gyroscope with 96 orbiting frequency resonators',
    create: () => new OrbitalGyroscope3DPlugin(),
  },
  {
    id: '2d-spectrum',
    name: 'Precision Spectrum',
    kind: '2d',
    subtitle: 'Logarithmic 64-band FFT analyzer with ballistic peak hold',
    create: () => new PrecisionSpectrumPlugin(),
  },
  {
    id: '2d-oscilloscope',
    name: 'Dual Oscilloscope',
    kind: '2d',
    subtitle: 'Time-domain waveform monitor with sub-bass harmonic reticle',
    create: () => new DualOscilloscopePlugin(),
  },
];

export function createVisualizerById(id: string): VisualizerPlugin {
  const found = VISUALIZER_PLUGINS.find((v) => v.id === id) ?? VISUALIZER_PLUGINS[0];
  return found.create();
}
