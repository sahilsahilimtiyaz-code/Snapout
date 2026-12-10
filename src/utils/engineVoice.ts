import type { RoastPersonaId } from '../types';
import { speakNativeEngineVoice, stopNativeAudio } from './nativeBridge';

export interface PersonaProsodyProfile {
  rate: number;
  pitch: number;
  studioLabel: string;
  preferredPatterns: string[];
}

export const PERSONA_PROSODY: Record<RoastPersonaId, PersonaProsodyProfile> = {
  drill: {
    rate: 1.06,
    pitch: 0.9,
    studioLabel: 'Neural Commander (Baritone)',
    preferredPatterns: [
      'microsoft guy online',
      'microsoft christopher online',
      'google uk english male',
      'daniel (enhanced)',
      'daniel',
      'google us english',
      'male',
    ],
  },
  mom: {
    rate: 0.97,
    pitch: 1.03,
    studioLabel: 'Neural Warm Alto',
    preferredPatterns: [
      'microsoft jenny online',
      'microsoft aria online',
      'google uk english female',
      'samantha (enhanced)',
      'samantha',
      'google us english',
      'female',
    ],
  },
  bestie: {
    rate: 1.08,
    pitch: 1.05,
    studioLabel: 'Neural Expressive Host',
    preferredPatterns: [
      'microsoft aria online',
      'microsoft andrew online',
      'microsoft ana online',
      'samantha (enhanced)',
      'google us english',
      'karen',
    ],
  },
  stoic: {
    rate: 0.9,
    pitch: 0.84,
    studioLabel: 'Neural Deep Baritone',
    preferredPatterns: [
      'microsoft ryan online',
      'microsoft steffan online',
      'google uk english male',
      'daniel (enhanced)',
      'arthur',
      'male',
    ],
  },
};

export function getPersonaProsody(personaId: RoastPersonaId): PersonaProsodyProfile {
  return PERSONA_PROSODY[personaId] ?? PERSONA_PROSODY.drill;
}

export function rankBrowserSpeechVoice(
  voice: { name: string; lang: string; localService?: boolean },
  personaId: RoastPersonaId
): number {
  const lang = (voice.lang || '').toLowerCase();
  if (!lang.startsWith('en')) return -1000;

  const name = (voice.name || '').toLowerCase();
  let score = 0;

  // Strongly prefer modern Neural / Natural / Enhanced / Google studio voices
  if (name.includes('natural') || name.includes('neural') || name.includes('wavenet')) {
    score += 140;
  }
  if (name.includes('online')) {
    score += 75;
  }
  if (name.includes('enhanced') || name.includes('premium') || name.includes('studio')) {
    score += 110;
  }
  if (name.includes('google')) {
    score += 85;
  }
  if (name.includes('microsoft')) {
    score += 50;
  }
  if (voice.localService === false) {
    score += 35;
  }

  if (lang === 'en-us' || lang === 'en-gb') {
    score += 25;
  }

  // Strongly penalize robotic legacy novelty voices
  const badPatterns = [
    'espeak',
    'compact',
    'zarvox',
    'fred',
    'albert',
    'bells',
    'boing',
    'bubbles',
    'whisper',
    'trinoids',
    'bad news',
    'good news',
    'hysterical',
    'pipe organ',
  ];
  if (badPatterns.some((bad) => name.includes(bad))) {
    score -= 250;
  }

  const profile = getPersonaProsody(personaId);
  for (let i = 0; i < profile.preferredPatterns.length; i++) {
    if (name.includes(profile.preferredPatterns[i])) {
      score += 90 - i * 10;
      break;
    }
  }

  return score;
}

export function pickBestBrowserVoice(
  voices: SpeechSynthesisVoice[],
  personaId: RoastPersonaId
): SpeechSynthesisVoice | null {
  if (!voices.length) return null;
  let best: SpeechSynthesisVoice | null = null;
  let bestScore = -9999;

  for (const voice of voices) {
    const s = rankBrowserSpeechVoice(voice, personaId);
    if (s > bestScore) {
      bestScore = s;
      best = voice;
    }
  }
  return bestScore > -500 ? best : voices[0];
}

function getVoicesReady(): Promise<SpeechSynthesisVoice[]> {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return Promise.resolve([]);
  }
  const existing = window.speechSynthesis.getVoices();
  if (existing.length > 0) {
    return Promise.resolve(existing);
  }
  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      resolve(window.speechSynthesis.getVoices());
    };
    window.speechSynthesis.onvoiceschanged = finish;
    window.setTimeout(finish, 450);
  });
}

let activeNativeTimer: number | null = null;

export function stopSnapOutEngineVoice(): void {
  if (activeNativeTimer !== null) {
    window.clearTimeout(activeNativeTimer);
    activeNativeTimer = null;
  }
  void stopNativeAudio();
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore speechSynthesis cancel errors
    }
  }
}

export interface EngineSpeakCallbacks {
  onStart?: () => void;
  onEnd?: () => void;
  onError?: (message: string) => void;
}

export async function speakWithNativeOrBrowserEngine(params: {
  text: string;
  personaId: RoastPersonaId;
  callbacks?: EngineSpeakCallbacks;
}): Promise<{ voiceName: string; mode: 'android-neural' | 'browser-neural' }> {
  stopSnapOutEngineVoice();
  const profile = getPersonaProsody(params.personaId);

  // 1. On Android APK: invoke our Pro Native Neural Voice Engine (Google Speech Services High-Quality Neural)
  try {
    const nativeRes = await speakNativeEngineVoice({
      text: params.text,
      personaId: params.personaId,
      rate: profile.rate,
      pitch: profile.pitch,
    });
    if (nativeRes?.spoken) {
      params.callbacks?.onStart?.();
      const duration = Math.max(2000, nativeRes.estimatedDurationMs ?? 4500);
      activeNativeTimer = window.setTimeout(() => {
        activeNativeTimer = null;
        params.callbacks?.onEnd?.();
      }, duration);
      return {
        voiceName: nativeRes.voiceName || profile.studioLabel,
        mode: 'android-neural',
      };
    }
  } catch {
    // Fall through to browser neural synthesis
  }

  // 2. Web / Browser Neural SpeechSynthesis fallback
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    const errMsg = 'Built-in speech synthesis is unavailable in this environment.';
    params.callbacks?.onError?.(errMsg);
    throw new Error(errMsg);
  }

  const voices = await getVoicesReady();
  const chosen = pickBestBrowserVoice(voices, params.personaId);
  const utterance = new SpeechSynthesisUtterance(params.text);
  if (chosen) {
    utterance.voice = chosen;
    utterance.lang = chosen.lang;
  } else {
    utterance.lang = 'en-US';
  }
  utterance.rate = profile.rate;
  utterance.pitch = profile.pitch;
  utterance.volume = 1;

  utterance.onstart = () => params.callbacks?.onStart?.();
  utterance.onend = () => params.callbacks?.onEnd?.();
  utterance.onerror = () => {
    params.callbacks?.onEnd?.();
  };

  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utterance);

  return {
    voiceName: chosen?.name || profile.studioLabel,
    mode: 'browser-neural',
  };
}
