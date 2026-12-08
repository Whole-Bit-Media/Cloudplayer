import { StudioThemeId } from '../social/types';

export interface StudioThemeSpec {
  id: StudioThemeId;
  name: string;
  atlasFamily: string;
  tagline: string;
  canvasBg: string;
  canvasRgb: string;
  railBg: string;
  railRgb: string;
  surfaceBg: string;
  accent: string;
  accentHover: string;
  accentRgb: string;
  borderTint: string;
  patternCss: string;
  swatches: [string, string, string];
}

/**
 * Curated visual themes inspired by Futurepedia's AI Style Atlas families
 * (Light & Imaging, Data & Information, Dimensional, Cosmic, Classic Blueprint),
 * tuned for crisp studio readability and live Chameleon desktop glass.
 */
export const STUDIO_THEMES: StudioThemeSpec[] = [
  {
    id: 'studio-obsidian',
    name: 'Studio Obsidian',
    atlasFamily: 'Classic Mastering',
    tagline: 'Warm anodized amber over deep obsidian console slate.',
    canvasBg: '#0B0C0E',
    canvasRgb: '11, 12, 14',
    railBg: '#101216',
    railRgb: '16, 18, 22',
    surfaceBg: '#15181F',
    accent: '#E08E45',
    accentHover: '#EB9F59',
    accentRgb: '224, 142, 69',
    borderTint: 'rgba(255, 255, 255, 0.08)',
    patternCss: 'none',
    swatches: ['#0B0C0E', '#15181F', '#E08E45'],
  },
  {
    id: 'film-noir',
    name: '1940s Film Noir',
    atlasFamily: 'Light & Imaging',
    tagline: 'High-contrast silver-halide charcoal with tungsten ivory highlights.',
    canvasBg: '#08080A',
    canvasRgb: '8, 8, 10',
    railBg: '#111114',
    railRgb: '17, 17, 20',
    surfaceBg: '#18181D',
    accent: '#E5E7EB',
    accentHover: '#FFFFFF',
    accentRgb: '229, 231, 235',
    borderTint: 'rgba(255, 255, 255, 0.13)',
    patternCss:
      'radial-gradient(circle at 80% 0%, rgba(255,255,255,0.06), transparent 46%)',
    swatches: ['#08080A', '#18181D', '#E5E7EB'],
  },
  {
    id: 'bioluminescent',
    name: 'Bioluminescent Sea',
    atlasFamily: 'Light & Imaging',
    tagline: 'Abyssal marine slate lit by calm deep-water cyan phosphorescence.',
    canvasBg: '#050E14',
    canvasRgb: '5, 14, 20',
    railBg: '#091620',
    railRgb: '9, 22, 32',
    surfaceBg: '#0E202E',
    accent: '#2DD4BF',
    accentHover: '#5EEAD4',
    accentRgb: '45, 212, 191',
    borderTint: 'rgba(45, 212, 191, 0.16)',
    patternCss:
      'radial-gradient(ellipse at 20% 100%, rgba(45,212,191,0.09), transparent 55%)',
    swatches: ['#050E14', '#0E202E', '#2DD4BF'],
  },
  {
    id: 'blueprint',
    name: 'Architectural Blueprint',
    atlasFamily: 'Classic Drafting',
    tagline: 'Prussian drafting blue with crisp technical grid hairlines.',
    canvasBg: '#081529',
    canvasRgb: '8, 21, 41',
    railBg: '#0C1D38',
    railRgb: '12, 29, 56',
    surfaceBg: '#12284A',
    accent: '#60A5FA',
    accentHover: '#93C5FD',
    accentRgb: '96, 165, 250',
    borderTint: 'rgba(147, 197, 253, 0.18)',
    patternCss:
      'linear-gradient(rgba(147,197,253,0.05) 1px, transparent 1px), linear-gradient(90deg, rgba(147,197,253,0.05) 1px, transparent 1px)',
    swatches: ['#081529', '#12284A', '#60A5FA'],
  },
  {
    id: 'topographic',
    name: 'Topographic Survey',
    atlasFamily: 'Data & Information',
    tagline: 'Cartographic forest-slate terrain accented with survey ochre & sage.',
    canvasBg: '#0A120E',
    canvasRgb: '10, 18, 14',
    railBg: '#101B16',
    railRgb: '16, 27, 22',
    surfaceBg: '#172620',
    accent: '#A3E635',
    accentHover: '#BEF264',
    accentRgb: '163, 230, 53',
    borderTint: 'rgba(163, 230, 53, 0.15)',
    patternCss:
      'repeating-radial-gradient(circle at 85% 20%, rgba(163,230,53,0.04) 0 1px, transparent 1px 28px)',
    swatches: ['#0A120E', '#172620', '#A3E635'],
  },
  {
    id: 'cosmic-chart',
    name: 'Cosmic Star Chart',
    atlasFamily: 'Cosmic Atlas',
    tagline: 'Observatory indigo night sky with celestial brass & starlight.',
    canvasBg: '#09091A',
    canvasRgb: '9, 9, 26',
    railBg: '#10102A',
    railRgb: '16, 16, 42',
    surfaceBg: '#17183B',
    accent: '#FBBF24',
    accentHover: '#FCD34D',
    accentRgb: '251, 191, 36',
    borderTint: 'rgba(251, 191, 36, 0.16)',
    patternCss:
      'radial-gradient(rgba(255,255,255,0.14) 1px, transparent 1px)',
    swatches: ['#09091A', '#17183B', '#FBBF24'],
  },
  {
    id: 'holographic-graphite',
    name: 'Holographic Foil',
    atlasFamily: 'Dimensional',
    tagline: 'Brushed titanium graphite with prismatic violet-cyan sheen.',
    canvasBg: '#0D0E14',
    canvasRgb: '13, 14, 20',
    railBg: '#141620',
    railRgb: '20, 22, 32',
    surfaceBg: '#1B1E2C',
    accent: '#C084FC',
    accentHover: '#D8B4FE',
    accentRgb: '192, 132, 252',
    borderTint: 'rgba(192, 132, 252, 0.18)',
    patternCss:
      'linear-gradient(125deg, rgba(34,211,238,0.05), rgba(192,132,252,0.07) 50%, rgba(244,114,182,0.05))',
    swatches: ['#0D0E14', '#1B1E2C', '#C084FC'],
  },
  {
    id: 'thermal-dusk',
    name: 'Thermal Camera',
    atlasFamily: 'Light & Imaging',
    tagline: 'Infrared obsidian base pulsing with warm thermal coral & gold.',
    canvasBg: '#120911',
    canvasRgb: '18, 9, 17',
    railBg: '#1B0E1A',
    railRgb: '27, 14, 26',
    surfaceBg: '#261425',
    accent: '#FB7185',
    accentHover: '#FDA4AF',
    accentRgb: '251, 113, 133',
    borderTint: 'rgba(251, 113, 133, 0.18)',
    patternCss:
      'radial-gradient(ellipse at 90% 90%, rgba(251,113,133,0.10), transparent 55%)',
    swatches: ['#120911', '#261425', '#FB7185'],
  },
];

export function getStudioTheme(themeId?: StudioThemeId): StudioThemeSpec {
  return STUDIO_THEMES.find((t) => t.id === themeId) ?? STUDIO_THEMES[0];
}

export function applyStudioThemeToDom(
  themeId: StudioThemeId,
  chameleon: { enabled: boolean; opacity: number }
): void {
  if (typeof document === 'undefined') return;
  const spec = getStudioTheme(themeId);
  const root = document.documentElement;
  root.dataset.theme = spec.id;
  root.style.setProperty('--theme-canvas', spec.canvasBg);
  root.style.setProperty('--theme-canvas-rgb', spec.canvasRgb);
  root.style.setProperty('--theme-rail', spec.railBg);
  root.style.setProperty('--theme-rail-rgb', spec.railRgb);
  root.style.setProperty('--theme-surface', spec.surfaceBg);
  root.style.setProperty('--theme-accent', spec.accent);
  root.style.setProperty('--theme-accent-hover', spec.accentHover);
  root.style.setProperty('--theme-accent-rgb', spec.accentRgb);
  root.style.setProperty('--theme-border', spec.borderTint);
  root.style.setProperty('--theme-pattern', spec.patternCss);
  root.style.setProperty('--chameleon-alpha', String(Math.max(0.15, Math.min(0.95, chameleon.opacity))));

  if (chameleon.enabled) {
    root.classList.add('chameleon-active');
  } else {
    root.classList.remove('chameleon-active');
  }
}
