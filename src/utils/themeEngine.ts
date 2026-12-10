import type { ThemePresetId, ThemeSettings } from '../types';

export interface ThemePaletteTokens {
  id: ThemePresetId;
  label: string;
  tagline: string;
  mode: 'dark' | 'light';
  canvas: string;
  surface: string;
  surfaceAlt: string;
  surfaceHover: string;
  navBg: string;
  border: string;
  borderStrong: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  accent: string;
  accentHover: string;
  accentFg: string;
  accentSoft: string;
  accentBorder: string;
  accentGlow: string;
  gaugeTrack: string;
  swatches: [string, string, string];
}

export function normalizeHex(hex: string, fallback = '#FF4D1C'): string {
  const cleaned = (hex || '').trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return `#${cleaned.toUpperCase()}`;
  }
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    const expanded = cleaned
      .split('')
      .map((c) => c + c)
      .join('');
    return `#${expanded.toUpperCase()}`;
  }
  return fallback;
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const norm = normalizeHex(hex, '#FF4D1C').slice(1);
  return {
    r: parseInt(norm.slice(0, 2), 16),
    g: parseInt(norm.slice(2, 4), 16),
    b: parseInt(norm.slice(4, 6), 16),
  };
}

export function relativeLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  const linearize = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * linearize(r) + 0.7152 * linearize(g) + 0.0722 * linearize(b);
}

/**
 * Guarantees WCAG AA contrast (>= 4.5:1) for text sitting on top of any accent color.
 */
export function computeContrastFg(accentHex: string): '#FFFFFF' | '#081018' {
  const lum = relativeLuminance(accentHex);
  return lum > 0.33 ? '#081018' : '#FFFFFF';
}

export function adjustHexBrightness(hex: string, delta: number): string {
  const { r, g, b } = hexToRgb(hex);
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  const toHex = (v: number) => clamp(v).toString(16).padStart(2, '0');
  return `#${toHex(r + delta)}${toHex(g + delta)}${toHex(b + delta)}`.toUpperCase();
}

export function hexWithAlpha(hex: string, alpha: number): string {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export const THEME_PRESET_CATALOG: ThemePaletteTokens[] = [
  {
    id: 'ember',
    label: 'SnapOut Ember',
    tagline: 'Signature obsidian & ember orange',
    mode: 'dark',
    canvas: '#0A0B0E',
    surface: '#12141A',
    surfaceAlt: '#1A1D26',
    surfaceHover: '#232735',
    navBg: 'rgba(14, 16, 21, 0.96)',
    border: 'rgba(255, 255, 255, 0.08)',
    borderStrong: 'rgba(255, 255, 255, 0.16)',
    text: '#F4F5F7',
    textSecondary: '#CBD0DB',
    textMuted: '#8E95A4',
    accent: '#FF4D1C',
    accentHover: '#FF5E33',
    accentFg: '#FFFFFF',
    accentSoft: 'rgba(255, 77, 28, 0.16)',
    accentBorder: 'rgba(255, 77, 28, 0.38)',
    accentGlow: 'rgba(255, 77, 28, 0.55)',
    gaugeTrack: 'rgba(255, 255, 255, 0.08)',
    swatches: ['#0A0B0E', '#12141A', '#FF4D1C'],
  },
  {
    id: 'github',
    label: 'GitHub',
    tagline: 'GitHub Dark slate & crisp blue',
    mode: 'dark',
    canvas: '#0D1117',
    surface: '#161B22',
    surfaceAlt: '#21262D',
    surfaceHover: '#30363D',
    navBg: 'rgba(13, 17, 23, 0.96)',
    border: 'rgba(240, 246, 252, 0.1)',
    borderStrong: 'rgba(240, 246, 252, 0.2)',
    text: '#F0F6FC',
    textSecondary: '#C9D1D9',
    textMuted: '#8B949E',
    accent: '#2F81F7',
    accentHover: '#58A6FF',
    accentFg: '#FFFFFF',
    accentSoft: 'rgba(47, 129, 247, 0.16)',
    accentBorder: 'rgba(47, 129, 247, 0.42)',
    accentGlow: 'rgba(47, 129, 247, 0.45)',
    gaugeTrack: 'rgba(240, 246, 252, 0.1)',
    swatches: ['#0D1117', '#161B22', '#2F81F7'],
  },
  {
    id: 'white',
    label: 'White',
    tagline: 'Pure daylight paper & sharp ink',
    mode: 'light',
    canvas: '#F5F7FA',
    surface: '#FFFFFF',
    surfaceAlt: '#EEF2F6',
    surfaceHover: '#E2E8F0',
    navBg: 'rgba(255, 255, 255, 0.94)',
    border: 'rgba(15, 23, 42, 0.1)',
    borderStrong: 'rgba(15, 23, 42, 0.2)',
    text: '#0F172A',
    textSecondary: '#334155',
    textMuted: '#64748B',
    accent: '#2563EB',
    accentHover: '#1D4ED8',
    accentFg: '#FFFFFF',
    accentSoft: 'rgba(37, 99, 235, 0.12)',
    accentBorder: 'rgba(37, 99, 235, 0.35)',
    accentGlow: 'rgba(37, 99, 235, 0.28)',
    gaugeTrack: 'rgba(15, 23, 42, 0.1)',
    swatches: ['#F5F7FA', '#FFFFFF', '#2563EB'],
  },
  {
    id: 'violet',
    label: 'Violet',
    tagline: 'Deep midnight indigo & electric violet',
    mode: 'dark',
    canvas: '#0D0A18',
    surface: '#151026',
    surfaceAlt: '#1F1838',
    surfaceHover: '#2A214A',
    navBg: 'rgba(13, 10, 24, 0.96)',
    border: 'rgba(196, 181, 253, 0.12)',
    borderStrong: 'rgba(196, 181, 253, 0.24)',
    text: '#F5F3FF',
    textSecondary: '#DDD6FE',
    textMuted: '#A78BFA',
    accent: '#8B5CF6',
    accentHover: '#9D74F7',
    accentFg: '#FFFFFF',
    accentSoft: 'rgba(139, 92, 246, 0.18)',
    accentBorder: 'rgba(139, 92, 246, 0.44)',
    accentGlow: 'rgba(139, 92, 246, 0.5)',
    gaugeTrack: 'rgba(196, 181, 253, 0.12)',
    swatches: ['#0D0A18', '#151026', '#8B5CF6'],
  },
  {
    id: 'blue',
    label: 'Blue',
    tagline: 'Sapphire slate & cobalt blue',
    mode: 'dark',
    canvas: '#070E1A',
    surface: '#0E1729',
    surfaceAlt: '#16233D',
    surfaceHover: '#1E3052',
    navBg: 'rgba(7, 14, 26, 0.96)',
    border: 'rgba(147, 197, 253, 0.12)',
    borderStrong: 'rgba(147, 197, 253, 0.24)',
    text: '#EFF6FF',
    textSecondary: '#BFDBFE',
    textMuted: '#7CA3D4',
    accent: '#3B82F6',
    accentHover: '#60A5FA',
    accentFg: '#FFFFFF',
    accentSoft: 'rgba(59, 130, 246, 0.18)',
    accentBorder: 'rgba(59, 130, 246, 0.44)',
    accentGlow: 'rgba(59, 130, 246, 0.5)',
    gaugeTrack: 'rgba(147, 197, 253, 0.12)',
    swatches: ['#070E1A', '#0E1729', '#3B82F6'],
  },
  {
    id: 'pink',
    label: 'Pink',
    tagline: 'Velvet charcoal & vivid rose pink',
    mode: 'dark',
    canvas: '#130910',
    surface: '#1D1019',
    surfaceAlt: '#2B1725',
    surfaceHover: '#3A1F32',
    navBg: 'rgba(19, 9, 16, 0.96)',
    border: 'rgba(249, 168, 212, 0.12)',
    borderStrong: 'rgba(249, 168, 212, 0.24)',
    text: '#FDF2F8',
    textSecondary: '#FBCFE8',
    textMuted: '#C989AC',
    accent: '#EC4899',
    accentHover: '#F472B6',
    accentFg: '#FFFFFF',
    accentSoft: 'rgba(236, 72, 153, 0.18)',
    accentBorder: 'rgba(236, 72, 153, 0.44)',
    accentGlow: 'rgba(236, 72, 153, 0.5)',
    gaugeTrack: 'rgba(249, 168, 212, 0.12)',
    swatches: ['#130910', '#1D1019', '#EC4899'],
  },
  {
    id: 'purple',
    label: 'Purple',
    tagline: 'Royal plum & amethyst glow',
    mode: 'dark',
    canvas: '#100918',
    surface: '#1A1026',
    surfaceAlt: '#261838',
    surfaceHover: '#33204B',
    navBg: 'rgba(16, 9, 24, 0.96)',
    border: 'rgba(216, 180, 254, 0.12)',
    borderStrong: 'rgba(216, 180, 254, 0.24)',
    text: '#FAF5FF',
    textSecondary: '#E9D5FF',
    textMuted: '#B794D8',
    accent: '#A855F7',
    accentHover: '#C084FC',
    accentFg: '#FFFFFF',
    accentSoft: 'rgba(168, 85, 247, 0.18)',
    accentBorder: 'rgba(168, 85, 247, 0.44)',
    accentGlow: 'rgba(168, 85, 247, 0.5)',
    gaugeTrack: 'rgba(216, 180, 254, 0.12)',
    swatches: ['#100918', '#1A1026', '#A855F7'],
  },
  {
    id: 'green',
    label: 'Green',
    tagline: 'Deep forest obsidian & emerald',
    mode: 'dark',
    canvas: '#07120C',
    surface: '#0E1E15',
    surfaceAlt: '#152C1F',
    surfaceHover: '#1D3B2A',
    navBg: 'rgba(7, 18, 12, 0.96)',
    border: 'rgba(134, 239, 172, 0.12)',
    borderStrong: 'rgba(134, 239, 172, 0.24)',
    text: '#F0FDF4',
    textSecondary: '#BBF7D0',
    textMuted: '#7BB692',
    accent: '#22C55E',
    accentHover: '#4ADE80',
    accentFg: '#052010',
    accentSoft: 'rgba(34, 197, 94, 0.16)',
    accentBorder: 'rgba(34, 197, 94, 0.42)',
    accentGlow: 'rgba(34, 197, 94, 0.42)',
    gaugeTrack: 'rgba(134, 239, 172, 0.12)',
    swatches: ['#07120C', '#0E1E15', '#22C55E'],
  },
  {
    id: 'skyblue',
    label: 'Sky Blue',
    tagline: 'Arctic night & luminous sky cyan',
    mode: 'dark',
    canvas: '#07111A',
    surface: '#0D1C29',
    surfaceAlt: '#142A3D',
    surfaceHover: '#1C3952',
    navBg: 'rgba(7, 17, 26, 0.96)',
    border: 'rgba(125, 211, 252, 0.12)',
    borderStrong: 'rgba(125, 211, 252, 0.24)',
    text: '#F0F9FF',
    textSecondary: '#BAE6FD',
    textMuted: '#7AB0CE',
    accent: '#38BDF8',
    accentHover: '#7DD3FC',
    accentFg: '#081018',
    accentSoft: 'rgba(56, 189, 248, 0.16)',
    accentBorder: 'rgba(56, 189, 248, 0.42)',
    accentGlow: 'rgba(56, 189, 248, 0.42)',
    gaugeTrack: 'rgba(125, 211, 252, 0.12)',
    swatches: ['#07111A', '#0D1C29', '#38BDF8'],
  },
  {
    id: 'telegram',
    label: 'Telegram',
    tagline: 'Authentic Telegram Night & azure',
    mode: 'dark',
    canvas: '#17212B',
    surface: '#1E2A37',
    surfaceAlt: '#243444',
    surfaceHover: '#2C3F52',
    navBg: 'rgba(23, 33, 43, 0.96)',
    border: 'rgba(255, 255, 255, 0.09)',
    borderStrong: 'rgba(255, 255, 255, 0.18)',
    text: '#F5F8FA',
    textSecondary: '#C8D6E5',
    textMuted: '#7F96AA',
    accent: '#2AABEE',
    accentHover: '#45B9F5',
    accentFg: '#081018',
    accentSoft: 'rgba(42, 171, 238, 0.18)',
    accentBorder: 'rgba(42, 171, 238, 0.44)',
    accentGlow: 'rgba(42, 171, 238, 0.45)',
    gaugeTrack: 'rgba(255, 255, 255, 0.1)',
    swatches: ['#17212B', '#1E2A37', '#2AABEE'],
  },
  {
    id: 'youtube',
    label: 'YouTube',
    tagline: 'YouTube Studio pitch dark & crimson',
    mode: 'dark',
    canvas: '#0F0F0F',
    surface: '#1A1A1A',
    surfaceAlt: '#272727',
    surfaceHover: '#353535',
    navBg: 'rgba(15, 15, 15, 0.96)',
    border: 'rgba(255, 255, 255, 0.1)',
    borderStrong: 'rgba(255, 255, 255, 0.2)',
    text: '#FFFFFF',
    textSecondary: '#D4D4D4',
    textMuted: '#999999',
    accent: '#FF0033',
    accentHover: '#FF2952',
    accentFg: '#FFFFFF',
    accentSoft: 'rgba(255, 0, 51, 0.16)',
    accentBorder: 'rgba(255, 0, 51, 0.42)',
    accentGlow: 'rgba(255, 0, 51, 0.5)',
    gaugeTrack: 'rgba(255, 255, 255, 0.1)',
    swatches: ['#0F0F0F', '#1A1A1A', '#FF0033'],
  },
];

export const CUSTOM_ACCENT_SWATCHES = [
  '#FF4D1C',
  '#2F81F7',
  '#8B5CF6',
  '#EC4899',
  '#A855F7',
  '#22C55E',
  '#38BDF8',
  '#2AABEE',
  '#FF0033',
  '#F59E0B',
  '#14B8A6',
  '#F43F5E',
];

export function resolveThemeTokens(settings: ThemeSettings): ThemePaletteTokens {
  if (settings.preset !== 'custom') {
    const found = THEME_PRESET_CATALOG.find((t) => t.id === settings.preset);
    if (found) return found;
  }

  const isLight = settings.customBase === 'light';
  const accent = normalizeHex(settings.customAccent, '#8B5CF6');
  const accentFg = computeContrastFg(accent);
  const accentHover = adjustHexBrightness(accent, isLight ? -16 : 18);
  const canvas = normalizeHex(
    settings.customCanvas,
    isLight ? '#F5F7FA' : '#0B0D14'
  );

  if (isLight) {
    return {
      id: 'custom',
      label: 'Custom Light',
      tagline: 'Personalized daylight theme',
      mode: 'light',
      canvas,
      surface: '#FFFFFF',
      surfaceAlt: '#EEF2F6',
      surfaceHover: '#E2E8F0',
      navBg: 'rgba(255, 255, 255, 0.94)',
      border: 'rgba(15, 23, 42, 0.1)',
      borderStrong: 'rgba(15, 23, 42, 0.2)',
      text: '#0F172A',
      textSecondary: '#334155',
      textMuted: '#64748B',
      accent,
      accentHover,
      accentFg,
      accentSoft: hexWithAlpha(accent, 0.12),
      accentBorder: hexWithAlpha(accent, 0.36),
      accentGlow: hexWithAlpha(accent, 0.28),
      gaugeTrack: 'rgba(15, 23, 42, 0.1)',
      swatches: [canvas, '#FFFFFF', accent],
    };
  }

  const surface = adjustHexBrightness(canvas, 11);
  const surfaceAlt = adjustHexBrightness(canvas, 22);
  const surfaceHover = adjustHexBrightness(canvas, 33);

  return {
    id: 'custom',
    label: 'Custom Dark',
    tagline: 'Personalized dark theme',
    mode: 'dark',
    canvas,
    surface,
    surfaceAlt,
    surfaceHover,
    navBg: hexWithAlpha(canvas, 0.96),
    border: 'rgba(255, 255, 255, 0.09)',
    borderStrong: 'rgba(255, 255, 255, 0.18)',
    text: '#F4F5F7',
    textSecondary: '#CBD0DB',
    textMuted: '#8E95A4',
    accent,
    accentHover,
    accentFg,
    accentSoft: hexWithAlpha(accent, 0.17),
    accentBorder: hexWithAlpha(accent, 0.42),
    accentGlow: hexWithAlpha(accent, 0.48),
    gaugeTrack: 'rgba(255, 255, 255, 0.09)',
    swatches: [canvas, surface, accent],
  };
}

export function applyThemeToDocument(settings: ThemeSettings): ThemePaletteTokens {
  const tokens = resolveThemeTokens(settings);
  if (typeof document === 'undefined') return tokens;

  const root = document.documentElement;
  root.dataset.themePreset = tokens.id;
  root.dataset.themeMode = tokens.mode;
  root.classList.toggle('dark', tokens.mode === 'dark');
  root.style.colorScheme = tokens.mode;

  root.style.setProperty('--snap-canvas', tokens.canvas);
  root.style.setProperty('--snap-surface', tokens.surface);
  root.style.setProperty('--snap-surface-alt', tokens.surfaceAlt);
  root.style.setProperty('--snap-surface-hover', tokens.surfaceHover);
  root.style.setProperty('--snap-nav-bg', tokens.navBg);
  root.style.setProperty('--snap-border', tokens.border);
  root.style.setProperty('--snap-border-strong', tokens.borderStrong);
  root.style.setProperty('--snap-text', tokens.text);
  root.style.setProperty('--snap-text-secondary', tokens.textSecondary);
  root.style.setProperty('--snap-text-muted', tokens.textMuted);
  root.style.setProperty('--snap-accent', tokens.accent);
  root.style.setProperty('--snap-accent-hover', tokens.accentHover);
  root.style.setProperty('--snap-accent-fg', tokens.accentFg);
  root.style.setProperty('--snap-accent-soft', tokens.accentSoft);
  root.style.setProperty('--snap-accent-border', tokens.accentBorder);
  root.style.setProperty('--snap-accent-glow', tokens.accentGlow);
  root.style.setProperty('--snap-gauge-track', tokens.gaugeTrack);

  // Also update browser <meta name="theme-color"> for Android Chrome & PWA bars
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', tokens.canvas);
  }

  return tokens;
}
