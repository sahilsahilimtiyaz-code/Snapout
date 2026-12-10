import { useEffect, useState } from 'react';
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

export function useAdaptiveViewport(mode: DisplayFitMode): AdaptiveViewportMetrics {
  const [metrics, setMetrics] = useState<AdaptiveViewportMetrics>(() => {
    const { width, height } = readLiveViewport();
    return computeViewportFit(width, height, mode);
  });

  useEffect(() => {
    const sync = () => {
      const { width, height } = readLiveViewport();
      const next = computeViewportFit(width, height, mode);
      setMetrics(next);
      applyViewportFitToDocument(next);
    };

    sync();

    window.addEventListener('resize', sync);
    window.addEventListener('orientationchange', sync);
    const vv = window.visualViewport;
    if (vv) {
      vv.addEventListener('resize', sync);
    }

    return () => {
      window.removeEventListener('resize', sync);
      window.removeEventListener('orientationchange', sync);
      if (vv) {
        vv.removeEventListener('resize', sync);
      }
    };
  }, [mode]);

  return metrics;
}
