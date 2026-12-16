import { StudioThemeId } from '../social/types';

export type ThemeConceptGroupId =
  | 'kinetic-broadcast'
  | 'bioluminescent-fluid'
  | 'architectural-drafting'
  | 'celestial-observatory';

export interface ThemeConceptGroup {
  id: ThemeConceptGroupId;
  title: string;
  subtitle: string;
  motionFeel: string;
}

export const THEME_CONCEPT_GROUPS: ThemeConceptGroup[] = [
  {
    id: 'kinetic-broadcast',
    title: 'Kinetic Broadcast & Console',
    subtitle: 'High-impact studio mastering decks & infrared stage sweep motion.',
    motionFeel: 'Warm scanline & broadcast glow',
  },
  {
    id: 'bioluminescent-fluid',
    title: 'Bioluminescent & Prismatic Fluid',
    subtitle: 'Liquid abyssal gradients and iridescent foil waves across surfaces.',
    motionFeel: 'Fluid chromatic tide',
  },
  {
    id: 'architectural-drafting',
    title: 'Architectural & Topographic Grid',
    subtitle: 'Crisp precision corners, drafted hairlines, and survey contour drift.',
    motionFeel: 'Technical drafting parallax',
  },
  {
    id: 'celestial-observatory',
    title: 'Celestial & Cinema Noir',
    subtitle: 'Observatory starfield depth and high-contrast silver-halide framing.',
    motionFeel: 'Slow orbital luminance',
  },
];

export interface StudioThemeSpec {
  id: StudioThemeId;
  name: string;
  atlasFamily: string;
  conceptGroup: ThemeConceptGroupId;
  motionTag: string;
  tagline: string;
  canvasBg: string;
  canvasRgb: string;
  railBg: string;
  railRgb: string;
  surfaceBg: string;
  surface2Bg: string;
  accent: string;
  accentHover: string;
  accentRgb: string;
  accentOnText: string;
  borderTint: string;
  patternCss: string;
  patternSize: string;
  radiusCard: string;
  swatches: [string, string, string];
}

/**
 * Curated motion-graphic visual themes grouped by conceptual direction.
 * Switching themes updates global CSS custom properties that transform
 * canvases, rails, cards, borders, geometry, motion backdrops, and accents.
 */
export const STUDIO_THEMES: StudioThemeSpec[] = [
  {
    id: 'studio-obsidian',
    name: 'Studio Obsidian',
    atlasFamily: 'Classic Mastering',
    conceptGroup: 'kinetic-broadcast',
    motionTag: 'Anodized Pulse',
    tagline: 'Warm anodized amber over deep obsidian mastering console slate.',
    canvasBg: '#0B0C0E',
    canvasRgb: '11, 12, 14',
    railBg: '#101216',
    railRgb: '16, 18, 22',
    surfaceBg: '#15181F',
    surface2Bg: '#1C2029',
    accent: '#E08E45',
    accentHover: '#EB9F59',
    accentRgb: '224, 142, 69',
    accentOnText: '#0B0C0E',
    borderTint: 'rgba(255, 255, 255, 0.09)',
    patternCss:
      'radial-gradient(ellipse at 18% 0%, rgba(224,142,69,0.08), transparent 48%)',
    patternSize: '100% 100%',
    radiusCard: '12px',
    swatches: ['#0B0C0E', '#15181F', '#E08E45'],
  },
  {
    id: 'thermal-dusk',
    name: 'Thermal Broadcast',
    atlasFamily: 'Infrared Motion',
    conceptGroup: 'kinetic-broadcast',
    motionTag: 'Infrared Sweep',
    tagline: 'Deep plum-obsidian stage bathed in vivid thermal coral & magenta heat.',
    canvasBg: '#180716',
    canvasRgb: '24, 7, 22',
    railBg: '#230A21',
    railRgb: '35, 10, 33',
    surfaceBg: '#300F2E',
    surface2Bg: '#3D153A',
    accent: '#FB7185',
    accentHover: '#FDA4AF',
    accentRgb: '251, 113, 133',
    accentOnText: '#1A0614',
    borderTint: 'rgba(251, 113, 133, 0.28)',
    patternCss:
      'radial-gradient(ellipse at 85% 15%, rgba(251,113,133,0.22), transparent 52%), radial-gradient(ellipse at 12% 92%, rgba(245,158,11,0.14), transparent 55%)',
    patternSize: '140% 140%',
    radiusCard: '14px',
    swatches: ['#180716', '#300F2E', '#FB7185'],
  },
  {
    id: 'bioluminescent',
    name: 'Bioluminescent Sea',
    atlasFamily: 'Fluid Phosphor',
    conceptGroup: 'bioluminescent-fluid',
    motionTag: 'Abyssal Tide',
    tagline: 'Deep oceanic teal hull illuminated by electric cyan phosphorescence.',
    canvasBg: '#03131C',
    canvasRgb: '3, 19, 28',
    railBg: '#061D2B',
    railRgb: '6, 29, 43',
    surfaceBg: '#0A2B3D',
    surface2Bg: '#10384F',
    accent: '#2DD4BF',
    accentHover: '#5EEAD4',
    accentRgb: '45, 212, 191',
    accentOnText: '#02181B',
    borderTint: 'rgba(45, 212, 191, 0.26)',
    patternCss:
      'radial-gradient(ellipse at 18% 88%, rgba(45,212,191,0.20), transparent 56%), radial-gradient(ellipse at 82% 10%, rgba(56,189,248,0.14), transparent 48%)',
    patternSize: '150% 150%',
    radiusCard: '16px',
    swatches: ['#03131C', '#0A2B3D', '#2DD4BF'],
  },
  {
    id: 'holographic-graphite',
    name: 'Holographic Foil',
    atlasFamily: 'Prismatic Motion',
    conceptGroup: 'bioluminescent-fluid',
    motionTag: 'Chromatic Sheen',
    tagline: 'Luminous violet-indigo chassis swept with iridescent cyan-magenta light.',
    canvasBg: '#100A22',
    canvasRgb: '16, 10, 34',
    railBg: '#181033',
    railRgb: '24, 16, 51',
    surfaceBg: '#231847',
    surface2Bg: '#2E205C',
    accent: '#C084FC',
    accentHover: '#E9D5FF',
    accentRgb: '192, 132, 252',
    accentOnText: '#140928',
    borderTint: 'rgba(192, 132, 252, 0.30)',
    patternCss:
      'linear-gradient(128deg, rgba(34,211,238,0.14) 0%, rgba(192,132,252,0.18) 48%, rgba(244,114,182,0.14) 100%)',
    patternSize: '200% 200%',
    radiusCard: '18px',
    swatches: ['#100A22', '#231847', '#C084FC'],
  },
  {
    id: 'blueprint',
    name: 'Architectural Blueprint',
    atlasFamily: 'Precision CAD',
    conceptGroup: 'architectural-drafting',
    motionTag: 'Drafting Grid',
    tagline: 'Saturated Prussian drafting cyan-blue with razor-sharp technical hairlines.',
    canvasBg: '#061B3A',
    canvasRgb: '6, 27, 58',
    railBg: '#0A264F',
    railRgb: '10, 38, 79',
    surfaceBg: '#0F356B',
    surface2Bg: '#154485',
    accent: '#60A5FA',
    accentHover: '#93C5FD',
    accentRgb: '96, 165, 250',
    accentOnText: '#041229',
    borderTint: 'rgba(147, 197, 253, 0.30)',
    patternCss:
      'linear-gradient(rgba(147,197,253,0.10) 1px, transparent 1px), linear-gradient(90deg, rgba(147,197,253,0.10) 1px, transparent 1px)',
    patternSize: '28px 28px',
    radiusCard: '4px',
    swatches: ['#061B3A', '#0F356B', '#60A5FA'],
  },
  {
    id: 'topographic',
    name: 'Topographic Survey',
    atlasFamily: 'Cartographic Data',
    conceptGroup: 'architectural-drafting',
    motionTag: 'Contour Drift',
    tagline: 'Deep pine-emerald terrain gridded with high-visibility survey lime.',
    canvasBg: '#071911',
    canvasRgb: '7, 25, 17',
    railBg: '#0D261A',
    railRgb: '13, 38, 26',
    surfaceBg: '#143827',
    surface2Bg: '#1C4B35',
    accent: '#A3E635',
    accentHover: '#D9F99D',
    accentRgb: '163, 230, 53',
    accentOnText: '#06160D',
    borderTint: 'rgba(163, 230, 53, 0.28)',
    patternCss:
      'repeating-radial-gradient(circle at 82% 20%, rgba(163,230,53,0.09) 0 1px, transparent 1px 26px)',
    patternSize: '100% 100%',
    radiusCard: '6px',
    swatches: ['#071911', '#143827', '#A3E635'],
  },
  {
    id: 'cosmic-chart',
    name: 'Cosmic Star Chart',
    atlasFamily: 'Observatory Atlas',
    conceptGroup: 'celestial-observatory',
    motionTag: 'Orbital Drift',
    tagline: 'Deep astral sapphire sky punctuated by brass meridian arcs & starlight.',
    canvasBg: '#090B26',
    canvasRgb: '9, 11, 38',
    railBg: '#11143D',
    railRgb: '17, 20, 61',
    surfaceBg: '#1A1E57',
    surface2Bg: '#232870',
    accent: '#FBBF24',
    accentHover: '#FDE68A',
    accentRgb: '251, 191, 36',
    accentOnText: '#120E04',
    borderTint: 'rgba(251, 191, 36, 0.28)',
    patternCss:
      'radial-gradient(rgba(253,230,138,0.22) 1px, transparent 1px), radial-gradient(ellipse at 50% 0%, rgba(99,102,241,0.22), transparent 60%)',
    patternSize: '34px 34px',
    radiusCard: '14px',
    swatches: ['#090B26', '#1A1E57', '#FBBF24'],
  },
  {
    id: 'film-noir',
    name: '1940s Film Noir',
    atlasFamily: 'Silver Halide',
    conceptGroup: 'celestial-observatory',
    motionTag: 'Cinema Halide',
    tagline: 'Stark monochrome charcoal spotlighted with crisp tungsten ivory contrast.',
    canvasBg: '#060607',
    canvasRgb: '6, 6, 7',
    railBg: '#121215',
    railRgb: '18, 18, 21',
    surfaceBg: '#1E1E24',
    surface2Bg: '#2A2A32',
    accent: '#F8FAFC',
    accentHover: '#FFFFFF',
    accentRgb: '248, 250, 252',
    accentOnText: '#09090B',
    borderTint: 'rgba(248, 250, 252, 0.22)',
    patternCss:
      'radial-gradient(ellipse at 78% 0%, rgba(255,255,255,0.13), transparent 48%), repeating-linear-gradient(0deg, rgba(255,255,255,0.02) 0 1px, transparent 1px 3px)',
    patternSize: '100% 100%',
    radiusCard: '2px',
    swatches: ['#060607', '#1E1E24', '#F8FAFC'],
  },
];

export function getStudioTheme(themeId?: StudioThemeId): StudioThemeSpec {
  return STUDIO_THEMES.find((t) => t.id === themeId) ?? STUDIO_THEMES[0];
}

export function applyStudioThemeToDom(
  themeId: StudioThemeId,
  chameleon: { enabled: boolean; opacity: number; compact?: boolean; clickThrough?: boolean }
): void {
  if (typeof document === 'undefined') return;
  const spec = getStudioTheme(themeId);
  const root = document.documentElement;
  root.dataset.theme = spec.id;
  root.dataset.themeGroup = spec.conceptGroup;
  root.style.setProperty('--theme-canvas', spec.canvasBg);
  root.style.setProperty('--theme-canvas-rgb', spec.canvasRgb);
  root.style.setProperty('--theme-rail', spec.railBg);
  root.style.setProperty('--theme-rail-rgb', spec.railRgb);
  root.style.setProperty('--theme-surface', spec.surfaceBg);
  root.style.setProperty('--theme-surface-2', spec.surface2Bg);
  root.style.setProperty('--theme-accent', spec.accent);
  root.style.setProperty('--theme-accent-hover', spec.accentHover);
  root.style.setProperty('--theme-accent-rgb', spec.accentRgb);
  root.style.setProperty('--theme-accent-on', spec.accentOnText);
  root.style.setProperty('--theme-border', spec.borderTint);
  root.style.setProperty('--theme-pattern', spec.patternCss);
  root.style.setProperty('--theme-pattern-size', spec.patternSize);
  root.style.setProperty('--theme-radius-card', spec.radiusCard);
  root.style.setProperty(
    '--chameleon-alpha',
    String(Math.max(0.15, Math.min(0.95, chameleon.opacity)))
  );

  if (chameleon.enabled) {
    root.classList.add('chameleon-active');
  } else {
    root.classList.remove('chameleon-active');
  }

  if (chameleon.enabled && chameleon.compact) {
    root.classList.add('chameleon-compact');
  } else {
    root.classList.remove('chameleon-compact');
  }

  if (chameleon.enabled && chameleon.clickThrough) {
    root.classList.add('chameleon-pass-through');
  } else {
    root.classList.remove('chameleon-pass-through');
  }
}
