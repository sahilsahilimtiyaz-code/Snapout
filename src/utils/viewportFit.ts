import type { DisplayFitMode } from '../types';

export type ScreenTier =
  | 'compact-phone'
  | 'standard-phone'
  | 'large-phone'
  | 'tablet'
  | 'desktop';

export interface AdaptiveViewportMetrics {
  width: number;
  height: number;
  tier: ScreenTier;
  rootFontPx: number;
  simulatorHeightPx: number;
  isCompact: boolean;
  isMobile: boolean;
  densityLabel: string;
}

export function computeViewportFit(
  rawWidth: number,
  rawHeight: number,
  mode: DisplayFitMode = 'auto'
): AdaptiveViewportMetrics {
  const width = Math.max(280, Math.round(rawWidth || 390));
  const height = Math.max(480, Math.round(rawHeight || 844));

  let tier: ScreenTier;
  if (width < 365 || (width < 768 && height < 680)) {
    tier = 'compact-phone';
  } else if (width < 415) {
    tier = 'standard-phone';
  } else if (width < 768) {
    tier = 'large-phone';
  } else if (width < 1024) {
    tier = 'tablet';
  } else {
    tier = 'desktop';
  }

  let autoFontPx = 16;
  if (width < 340) {
    autoFontPx = 14;
  } else if (width < 375) {
    autoFontPx = 15;
  } else if (width < 430) {
    autoFontPx = 15.5;
  } else {
    autoFontPx = 16;
  }

  let rootFontPx = autoFontPx;
  if (mode === 'compact') {
    rootFontPx = Math.max(13.5, autoFontPx - 1);
  } else if (mode === 'comfort') {
    rootFontPx = Math.min(17, autoFontPx + 0.75);
  }

  const isMobile = width < 768;
  // On mobile, size the live short-form feed to fit comfortably inside the actual phone screen
  // between the top bar, bottom nav bar, and breathing room without vertical overflow.
  const simulatorHeightPx = isMobile
    ? Math.max(420, Math.min(640, Math.round(height - 190)))
    : Math.max(580, Math.min(680, Math.round(height - 210)));

  const tierLabels: Record<ScreenTier, string> = {
    'compact-phone': 'Compact Phone',
    'standard-phone': 'Standard Phone',
    'large-phone': 'Large Phone',
    tablet: 'Tablet',
    desktop: 'Desktop',
  };

  return {
    width,
    height,
    tier,
    rootFontPx,
    simulatorHeightPx,
    isCompact: tier === 'compact-phone' || mode === 'compact',
    isMobile,
    densityLabel: `${width}×${height} · ${tierLabels[tier]}`,
  };
}

export function applyViewportFitToDocument(metrics: AdaptiveViewportMetrics): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.style.fontSize = `${metrics.rootFontPx}px`;
  root.style.setProperty('--app-width', `${metrics.width}px`);
  root.style.setProperty('--app-height', `${metrics.height}px`);
  root.style.setProperty('--sim-height', `${metrics.simulatorHeightPx}px`);
  root.dataset.screenTier = metrics.tier;
}
