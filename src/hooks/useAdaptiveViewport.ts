import { useEffect, useRef, useState } from 'react';
import type { DisplayFitMode } from '../types';
import {
  type AdaptiveViewportMetrics,
  applyViewportFitToDocument,
  computeViewportFit,
} from '../utils/viewportFit';

function readLiveViewport(): { width: number; height: number } {
  if (typeof window === 'undefined') {
    return { width: 390, height: 844 };
  }
  const vv = window.visualViewport;
  return {
    width: Math.round(vv?.width ?? window.innerWidth),
    height: Math.round(vv?.height ?? window.innerHeight),
  };
}

function isEditingTextField(): boolean {
  if (typeof document === 'undefined') return false;
  const el = document.activeElement;
  if (!el) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

export function useAdaptiveViewport(mode: DisplayFitMode): AdaptiveViewportMetrics {
  const [metrics, setMetrics] = useState<AdaptiveViewportMetrics>(() => {
    const { width, height } = readLiveViewport();
    return computeViewportFit(width, height, mode);
  });

  const lastAppliedRef = useRef<{ width: number; height: number; mode: DisplayFitMode }>({
    width: metrics.width,
    height: metrics.height,
    mode,
  });

  useEffect(() => {
    let rafId: number | null = null;

    const applySync = (force: boolean) => {
      const { width, height } = readLiveViewport();
      const prev = lastAppliedRef.current;

      // Ignore soft-keyboard vertical-only resize churn while typing in inputs on Android
      if (
        !force &&
        width === prev.width &&
        mode === prev.mode &&
        (isEditingTextField() || Math.abs(height - prev.height) < 24)
      ) {
        return;
      }

      const next = computeViewportFit(width, height, mode);
      const scaleChanged =
        force ||
        next.width !== prev.width ||
        mode !== prev.mode ||
        next.tier !== computeViewportFit(prev.width, prev.height, prev.mode).tier;

      lastAppliedRef.current = { width, height, mode };

      // Update CSS custom property smoothly without triggering a React re-render unless width/tier/mode changed
      applyViewportFitToDocument(next);
      if (scaleChanged) {
        setMetrics(next);
      }
    };

    const scheduleSync = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        applySync(false);
      });
    };

    applySync(true);

    window.addEventListener('resize', scheduleSync, { passive: true });
    window.addEventListener('orientationchange', scheduleSync, { passive: true });
    const vv = window.visualViewport;
    if (vv) {
      vv.addEventListener('resize', scheduleSync, { passive: true });
    }

    return () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
      window.removeEventListener('resize', scheduleSync);
      window.removeEventListener('orientationchange', scheduleSync);
      if (vv) {
        vv.removeEventListener('resize', scheduleSync);
      }
    };
  }, [mode]);

  return metrics;
}
