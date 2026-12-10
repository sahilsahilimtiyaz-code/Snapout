import type { AiProviderId, GuardianState, TtsProviderId } from '../types';
import { INITIAL_GUARDIAN_STATE } from '../data/seedData';

const STORAGE_KEY = 'snapout_android_guardian_v2';
const SESSION_KEYS_STORAGE = 'snapout_provider_session_keys_v2';

interface SessionProviderKeys {
  aiKeysByProvider: Partial<Record<AiProviderId, string>>;
  ttsKeysByProvider: Partial<Record<TtsProviderId, string>>;
}

function loadSessionKeys(): SessionProviderKeys {
  if (typeof window === 'undefined') {
    return { aiKeysByProvider: {}, ttsKeysByProvider: {} };
  }
  try {
    const raw = window.sessionStorage.getItem(SESSION_KEYS_STORAGE);
    if (!raw) return { aiKeysByProvider: {}, ttsKeysByProvider: {} };
    const parsed = JSON.parse(raw) as Partial<SessionProviderKeys>;
    return {
      aiKeysByProvider:
        parsed.aiKeysByProvider && typeof parsed.aiKeysByProvider === 'object'
          ? parsed.aiKeysByProvider
          : {},
      ttsKeysByProvider:
        parsed.ttsKeysByProvider && typeof parsed.ttsKeysByProvider === 'object'
          ? parsed.ttsKeysByProvider
          : {},
    };
  } catch {
    return { aiKeysByProvider: {}, ttsKeysByProvider: {} };
  }
}

export function loadGuardianState(): GuardianState {
  if (typeof window === 'undefined') {
    return INITIAL_GUARDIAN_STATE;
  }
  try {
    const sessionKeys = loadSessionKeys();
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const aiProvider = INITIAL_GUARDIAN_STATE.aiConfig.provider;
      const ttsProvider = INITIAL_GUARDIAN_STATE.ttsConfig.provider;
      return {
        ...INITIAL_GUARDIAN_STATE,
        aiConfig: {
          ...INITIAL_GUARDIAN_STATE.aiConfig,
          apiKey: sessionKeys.aiKeysByProvider[aiProvider] ?? '',
          keysByProvider: sessionKeys.aiKeysByProvider,
        },
        ttsConfig: {
          ...INITIAL_GUARDIAN_STATE.ttsConfig,
          apiKey: sessionKeys.ttsKeysByProvider[ttsProvider] ?? '',
          keysByProvider: sessionKeys.ttsKeysByProvider,
        },
      };
    }

    const parsed = JSON.parse(raw) as Partial<GuardianState>;
    if (!parsed || !Array.isArray(parsed.apps) || !parsed.permissions) {
      return INITIAL_GUARDIAN_STATE;
    }

    const aiProvider = parsed.aiConfig?.provider ?? INITIAL_GUARDIAN_STATE.aiConfig.provider;
    const ttsProvider = parsed.ttsConfig?.provider ?? INITIAL_GUARDIAN_STATE.ttsConfig.provider;

    return {
      ...INITIAL_GUARDIAN_STATE,
      ...parsed,
      permissions: {
        ...INITIAL_GUARDIAN_STATE.permissions,
      },
      aiConfig: {
        ...INITIAL_GUARDIAN_STATE.aiConfig,
        ...(parsed.aiConfig ?? {}),
        apiKey: sessionKeys.aiKeysByProvider[aiProvider] ?? '',
        keysByProvider: sessionKeys.aiKeysByProvider,
      },
      ttsConfig: {
        ...INITIAL_GUARDIAN_STATE.ttsConfig,
        ...(parsed.ttsConfig ?? {}),
        apiKey: sessionKeys.ttsKeysByProvider[ttsProvider] ?? '',
        keysByProvider: sessionKeys.ttsKeysByProvider,
      },
      screenAwareness: {
        ...INITIAL_GUARDIAN_STATE.screenAwareness,
        ...(parsed.screenAwareness ?? {}),
      },
      backendUrl: typeof parsed.backendUrl === 'string' ? parsed.backendUrl : '',
      displayFitMode:
        parsed.displayFitMode === 'compact' ||
        parsed.displayFitMode === 'comfort' ||
        parsed.displayFitMode === 'auto'
          ? parsed.displayFitMode
          : 'auto',
      apps: parsed.apps.length > 0 ? parsed.apps : INITIAL_GUARDIAN_STATE.apps,
      logs: Array.isArray(parsed.logs) ? parsed.logs : INITIAL_GUARDIAN_STATE.logs,
    };
  } catch {
    return INITIAL_GUARDIAN_STATE;
  }
}

export function saveGuardianState(state: GuardianState): void {
  if (typeof window === 'undefined') return;
  try {
    const aiKeysByProvider: Partial<Record<AiProviderId, string>> = {
      ...(state.aiConfig.keysByProvider ?? {}),
      [state.aiConfig.provider]: state.aiConfig.apiKey,
    };
    const ttsKeysByProvider: Partial<Record<TtsProviderId, string>> = {
      ...(state.ttsConfig.keysByProvider ?? {}),
      [state.ttsConfig.provider]: state.ttsConfig.apiKey,
    };

    const sanitizedForLocal: GuardianState = {
      ...state,
      aiConfig: {
        ...state.aiConfig,
        apiKey: '',
        keysByProvider: undefined,
      },
      ttsConfig: {
        ...state.ttsConfig,
        apiKey: '',
        keysByProvider: undefined,
      },
    };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(sanitizedForLocal));
    window.sessionStorage.setItem(
      SESSION_KEYS_STORAGE,
      JSON.stringify({ aiKeysByProvider, ttsKeysByProvider })
    );
  } catch {
    // Ignore storage quota errors
  }
}
