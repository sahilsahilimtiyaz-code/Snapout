import { playNativeAudioBase64, stopNativeAudio } from './nativeBridge';

export function base64ToAudioBlob(base64: string, mimeType: string): Blob {
  const cleaned = base64.replace(/^data:[^;]+;base64,/i, '').replace(/\s+/g, '');
  if (!cleaned || cleaned.length < 64) {
    throw new Error('Voice provider returned empty or incomplete audio data.');
  }

  let binary: string;
  try {
    binary = window.atob(cleaned);
  } catch {
    throw new Error('Voice provider returned invalid base64 audio data.');
  }

  if (binary.length < 64) {
    throw new Error('Voice provider returned too few audio bytes to play.');
  }

  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }

  const safeMime =
    mimeType && mimeType.toLowerCase().startsWith('audio/')
      ? mimeType
      : 'audio/mpeg';

  return new Blob([bytes], { type: safeMime });
}

export interface AudioPlaybackCallbacks {
  onStart?: () => void;
  onEnd?: () => void;
  onAutoplayBlocked?: () => void;
  onError?: (message: string) => void;
}

export interface RoastAudioController {
  play: (
    base64: string,
    mimeType: string,
    callbacks?: AudioPlaybackCallbacks
  ) => Promise<void>;
  stop: () => void;
}

export function createRoastAudioController(): RoastAudioController {
  let activeAudio: HTMLAudioElement | null = null;
  let activeObjectUrl: string | null = null;
  let nativeEndTimer: number | null = null;

  const cleanupWebAudio = () => {
    if (activeAudio) {
      activeAudio.onplay = null;
      activeAudio.onended = null;
      activeAudio.onerror = null;
      try {
        activeAudio.pause();
        activeAudio.currentTime = 0;
      } catch {
        // Ignore pause errors
      }
      activeAudio = null;
    }
    if (activeObjectUrl) {
      URL.revokeObjectURL(activeObjectUrl);
      activeObjectUrl = null;
    }
  };

  const stop = () => {
    cleanupWebAudio();
    if (nativeEndTimer !== null) {
      window.clearTimeout(nativeEndTimer);
      nativeEndTimer = null;
    }
    void stopNativeAudio();
  };

  const play = async (
    base64: string,
    mimeType: string,
    callbacks?: AudioPlaybackCallbacks
  ): Promise<void> => {
    stop();

    if (!base64 || base64.trim().length < 64) {
      callbacks?.onError?.('No valid voice audio was returned by the provider.');
      return;
    }

    // 1. Prefer hardware-accelerated native Android MediaPlayer when running inside the APK
    try {
      const nativeRes = await playNativeAudioBase64(base64, mimeType);
      if (nativeRes?.played) {
        callbacks?.onStart?.();
        const duration =
          typeof nativeRes.durationMs === 'number' && nativeRes.durationMs > 250
            ? nativeRes.durationMs + 250
            : 6500;
        nativeEndTimer = window.setTimeout(() => {
          nativeEndTimer = null;
          callbacks?.onEnd?.();
        }, duration);
        return;
      }
    } catch {
      // Fall through to Blob HTMLAudioElement playback
    }

    // 2. Web / WebView Blob URL playback (much more reliable than raw data: URIs)
    let blob: Blob;
    try {
      blob = base64ToAudioBlob(base64, mimeType);
    } catch (err) {
      callbacks?.onError?.(
        err instanceof Error ? err.message : 'Unable to decode audio response.'
      );
      return;
    }

    const url = URL.createObjectURL(blob);
    activeObjectUrl = url;
    const audio = new Audio();
    audio.preload = 'auto';
    audio.src = url;
    activeAudio = audio;

    audio.onplay = () => {
      callbacks?.onStart?.();
    };
    audio.onended = () => {
      cleanupWebAudio();
      callbacks?.onEnd?.();
    };
    audio.onerror = () => {
      cleanupWebAudio();
      callbacks?.onError?.(
        'Audio format could not be decoded by this browser. Try Fish Audio model "s1" or "s3-pro" or replay in the Android APK.'
      );
    };

    try {
      await audio.play();
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotAllowedError') {
        callbacks?.onAutoplayBlocked?.();
      } else {
        cleanupWebAudio();
        callbacks?.onError?.(
          err instanceof Error
            ? `Audio playback failed: ${err.message}`
            : 'Audio playback failed in this browser.'
        );
      }
    }
  };

  return { play, stop };
}
