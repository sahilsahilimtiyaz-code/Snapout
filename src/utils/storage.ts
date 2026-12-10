import type { AiProviderId, GuardianState, TtsProviderId } from '../types';
import { INITIAL_GUARDIAN_STATE } from '../data/seedData';

const STORAGE_KEY = 'snapout_android_guardian_v2';
const PROVIDER_SECRETS_KEY = 'snapout_provider_secrets_v3';

export interface StoredProviderSecrets {
  aiKeysByProvider: Partial<Record<AiProviderId, string>>;
  ttsKeysByProvider: Partial<Record<TtsProviderId, string>>;
  voiceIdsByProvider?: Partial<Record<TtsProviderId, string>>;
  modelsByProvider?: Partial<Record<AiProviderId, string>>;
  modelIdsByProvider?: Partial<Record<TtsProviderId, string>>;
}

function asStringMap<K extends string>(value: unknown): Partial<Record<K, string>> {
  if (!value || typeof value !== 'object') return {};
  const result: Partial<Record<K, string>> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (typeof v === 'string') {
      result[k as K] = v;
    }
  }
  return result;
}

export function parseSecretsPayload(raw: string | null): StoredProviderSecrets {
  if (!raw) {
    return {
      aiKeysByProvider: {},
      ttsKeysByProvider: {},
      voiceIdsByProvider: {},
      modelsByProvider: {},
      modelIdsByProvider: {},
    };
  }
  try {
    const parsed = JSON.parse(raw) as Partial<StoredProviderSecrets>;
    return {
      aiKeysByProvider: asStringMap<AiProviderId>(parsed.aiKeysByProvider),
      ttsKeysByProvider: asStringMap<TtsProviderId>(parsed.ttsKeysByProvider),
      voiceIdsByProvider: asStringMap<TtsProviderId>(parsed.voiceIdsByProvider),
      modelsByProvider: asStringMap<AiProviderId>(parsed.modelsByProvider),
      modelIdsByProvider: asStringMap<TtsProviderId>(parsed.modelIdsByProvider),
    };
  } catch {
    return {
      aiKeysByProvider: {},
      ttsKeysByProvider: {},
      voiceIdsByProvider: {},
      modelsByProvider: {},
      modelIdsByProvider: {},
    };
  }
}

export function extractSecretsFromState(state: GuardianState): StoredProviderSecrets {
  const aiKeysByProvider: Partial<Record<AiProviderId, string>> = {
    ...(state.aiConfig.keysByProvider ?? {}),
    [state.aiConfig.provider]: state.aiConfig.apiKey,
  };
  const ttsKeysByProvider: Partial<Record<TtsProviderId, string>> = {
    ...(state.ttsConfig.keysByProvider ?? {}),
    [state.ttsConfig.provider]: state.ttsConfig.apiKey,
  };
  const voiceIdsByProvider: Partial<Record<TtsProviderId, string>> = {
    ...(state.ttsConfig.voiceIdsByProvider ?? {}),
    [state.ttsConfig.provider]: state.ttsConfig.voiceId,
  };
  const modelsByProvider: Partial<Record<AiProviderId, string>> = {
    ...(state.aiConfig.modelsByProvider ?? {}),
    [state.aiConfig.provider]: state.aiConfig.model,
  };
  const modelIdsByProvider: Partial<Record<TtsProviderId, string>> = {
    ...(state.ttsConfig.modelIdsByProvider ?? {}),
    [state.ttsConfig.provider]: state.ttsConfig.modelId,
  };

  return {
    aiKeysByProvider,
    ttsKeysByProvider,
    voiceIdsByProvider,
    modelsByProvider,
    modelIdsByProvider,
  };
}

export function serializeSecretsPayload(state: GuardianState): string {
  return JSON.stringify(extractSecretsFromState(state));
}

function mergeNonEmpty<K extends string>(
  base: Partial<Record<K, string>> | undefined,
  incoming: Partial<Record<K, string>> | undefined
): Partial<Record<K, string>> {
  const out: Partial<Record<K, string>> = { ...(base ?? {}) };
  if (!incoming) return out;
  for (const [k, v] of Object.entries(incoming) as [K, string | undefined][]) {
    if (typeof v === 'string' && v.length > 0 && !out[k]) {
      out[k] = v;
    }
  }
  return out;
}

export function mergeNativeSecretsIntoState(
  state: GuardianState,
  rawPayload: string | null
): GuardianState {
  if (!rawPayload) return state;
  const native = parseSecretsPayload(rawPayload);

  const mergedAiKeys = mergeNonEmpty(
    {
      ...(state.aiConfig.keysByProvider ?? {}),
      ...(state.aiConfig.apiKey ? { [state.aiConfig.provider]: state.aiConfig.apiKey } : {}),
    },
    native.aiKeysByProvider
  );
  const mergedTtsKeys = mergeNonEmpty(
    {
      ...(state.ttsConfig.keysByProvider ?? {}),
      ...(state.ttsConfig.apiKey ? { [state.ttsConfig.provider]: state.ttsConfig.apiKey } : {}),
    },
    native.ttsKeysByProvider
  );
  const mergedVoiceIds = mergeNonEmpty(
    {
      ...(state.ttsConfig.voiceIdsByProvider ?? {}),
      ...(state.ttsConfig.voiceId ? { [state.ttsConfig.provider]: state.ttsConfig.voiceId } : {}),
    },
    native.voiceIdsByProvider
  );
  const mergedModels = mergeNonEmpty(
    {
      ...(state.aiConfig.modelsByProvider ?? {}),
      ...(state.aiConfig.model ? { [state.aiConfig.provider]: state.aiConfig.model } : {}),
    },
    native.modelsByProvider
  );
  const mergedTtsModels = mergeNonEmpty(
    {
      ...(state.ttsConfig.modelIdsByProvider ?? {}),
      ...(state.ttsConfig.modelId ? { [state.ttsConfig.provider]: state.ttsConfig.modelId } : {}),
    },
    native.modelIdsByProvider
  );

  return {
    ...state,
    aiConfig: {
      ...state.aiConfig,
      apiKey: state.aiConfig.apiKey || mergedAiKeys[state.aiConfig.provider] || '',
      model: state.aiConfig.model || mergedModels[state.aiConfig.provider] || '',
      keysByProvider: mergedAiKeys,
      modelsByProvider: mergedModels,
    },
    ttsConfig: {
      ...state.ttsConfig,
      apiKey: state.ttsConfig.apiKey || mergedTtsKeys[state.ttsConfig.provider] || '',
      voiceId: state.ttsConfig.voiceId || mergedVoiceIds[state.ttsConfig.provider] || '',
      modelId: state.ttsConfig.modelId || mergedTtsModels[state.ttsConfig.provider] || '',
      keysByProvider: mergedTtsKeys,
      voiceIdsByProvider: mergedVoiceIds,
      modelIdsByProvider: mergedTtsModels,
    },
  };
}

export function loadStoredSecrets(): StoredProviderSecrets {
  if (typeof window === 'undefined') {
    return parseSecretsPayload(null);
  }
  try {
    const fromLocal = parseSecretsPayload(window.localStorage.getItem(PROVIDER_SECRETS_KEY));
    const fromSession = parseSecretsPayload(window.sessionStorage.getItem(PROVIDER_SECRETS_KEY));
    return {
      aiKeysByProvider: {
        ...fromLocal.aiKeysByProvider,
        ...fromSession.aiKeysByProvider,
      },
      ttsKeysByProvider: {
        ...fromLocal.ttsKeysByProvider,
        ...fromSession.ttsKeysByProvider,
      },
      voiceIdsByProvider: {
        ...fromLocal.voiceIdsByProvider,
        ...fromSession.voiceIdsByProvider,
      },
      modelsByProvider: {
        ...fromLocal.modelsByProvider,
        ...fromSession.modelsByProvider,
      },
      modelIdsByProvider: {
        ...fromLocal.modelIdsByProvider,
        ...fromSession.modelIdsByProvider,
      },
    };
  } catch {
    return parseSecretsPayload(null);
  }
}

export function saveStoredSecrets(secrets: StoredProviderSecrets): void {
  if (typeof window === 'undefined') return;
  try {
    const serialized = JSON.stringify(secrets);
    window.sessionStorage.setItem(PROVIDER_SECRETS_KEY, serialized);
    window.localStorage.setItem(PROVIDER_SECRETS_KEY, serialized);
  } catch {
    // Ignore storage quota errors
  }
}

export function loadGuardianState(): GuardianState {
  if (typeof window === 'undefined') {
    return INITIAL_GUARDIAN_STATE;
  }
  try {
    const secrets = loadStoredSecrets();
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const aiProvider = INITIAL_GUARDIAN_STATE.aiConfig.provider;
      const ttsProvider = INITIAL_GUARDIAN_STATE.ttsConfig.provider;
      return {
        ...INITIAL_GUARDIAN_STATE,
        aiConfig: {
          ...INITIAL_GUARDIAN_STATE.aiConfig,
          apiKey: secrets.aiKeysByProvider[aiProvider] ?? '',
          keysByProvider: secrets.aiKeysByProvider,
          modelsByProvider: secrets.modelsByProvider,
        },
        ttsConfig: {
          ...INITIAL_GUARDIAN_STATE.ttsConfig,
          apiKey: secrets.ttsKeysByProvider[ttsProvider] ?? '',
          voiceId: secrets.voiceIdsByProvider?.[ttsProvider] ?? '',
          keysByProvider: secrets.ttsKeysByProvider,
          voiceIdsByProvider: secrets.voiceIdsByProvider,
          modelIdsByProvider: secrets.modelIdsByProvider,
        },
      };
    }

    const parsed = JSON.parse(raw) as Partial<GuardianState>;
    if (!parsed || !Array.isArray(parsed.apps) || !parsed.permissions) {
      return INITIAL_GUARDIAN_STATE;
    }

    const aiProvider = parsed.aiConfig?.provider ?? INITIAL_GUARDIAN_STATE.aiConfig.provider;
    const ttsProvider = parsed.ttsConfig?.provider ?? INITIAL_GUARDIAN_STATE.ttsConfig.provider;
    const savedVoiceIds: Partial<Record<TtsProviderId, string>> = {
      ...(secrets.voiceIdsByProvider ?? {}),
      ...(parsed.ttsConfig?.voiceIdsByProvider ?? {}),
    };
    const savedModels: Partial<Record<AiProviderId, string>> = {
      ...(secrets.modelsByProvider ?? {}),
      ...(parsed.aiConfig?.modelsByProvider ?? {}),
    };
    const savedTtsModels: Partial<Record<TtsProviderId, string>> = {
      ...(secrets.modelIdsByProvider ?? {}),
      ...(parsed.ttsConfig?.modelIdsByProvider ?? {}),
    };

    return {
      ...INITIAL_GUARDIAN_STATE,
      ...parsed,
      permissions: {
        ...INITIAL_GUARDIAN_STATE.permissions,
      },
      aiConfig: {
        ...INITIAL_GUARDIAN_STATE.aiConfig,
        ...(parsed.aiConfig ?? {}),
        model:
          savedModels[aiProvider] ||
          parsed.aiConfig?.model ||
          INITIAL_GUARDIAN_STATE.aiConfig.model,
        apiKey: secrets.aiKeysByProvider[aiProvider] ?? '',
        keysByProvider: secrets.aiKeysByProvider,
        modelsByProvider: savedModels,
      },
      ttsConfig: {
        ...INITIAL_GUARDIAN_STATE.ttsConfig,
        ...(parsed.ttsConfig ?? {}),
        voiceId:
          savedVoiceIds[ttsProvider] ??
          parsed.ttsConfig?.voiceId ??
          '',
        modelId:
          savedTtsModels[ttsProvider] ||
          parsed.ttsConfig?.modelId ||
          INITIAL_GUARDIAN_STATE.ttsConfig.modelId,
        apiKey: secrets.ttsKeysByProvider[ttsProvider] ?? '',
        keysByProvider: secrets.ttsKeysByProvider,
        voiceIdsByProvider: savedVoiceIds,
        modelIdsByProvider: savedTtsModels,
      },
      screenAwareness: {
        ...INITIAL_GUARDIAN_STATE.screenAwareness,
        ...(parsed.screenAwareness ?? {}),
      },
      autoDetect: {
        ...INITIAL_GUARDIAN_STATE.autoDetect,
        ...(parsed.autoDetect ?? {}),
        whitelistedPackages: Array.isArray(parsed.autoDetect?.whitelistedPackages)
          ? parsed.autoDetect.whitelistedPackages.filter((p): p is string => typeof p === 'string')
          : [],
      },
      theme: {
        ...INITIAL_GUARDIAN_STATE.theme,
        ...(parsed.theme ?? {}),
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
    const secrets = extractSecretsFromState(state);

    const sanitizedForLocal: GuardianState = {
      ...state,
      aiConfig: {
        ...state.aiConfig,
        apiKey: '',
        keysByProvider: undefined,
        modelsByProvider: secrets.modelsByProvider,
      },
      ttsConfig: {
        ...state.ttsConfig,
        apiKey: '',
        keysByProvider: undefined,
        voiceIdsByProvider: secrets.voiceIdsByProvider,
        modelIdsByProvider: secrets.modelIdsByProvider,
      },
    };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(sanitizedForLocal));
    saveStoredSecrets(secrets);
  } catch {
    // Ignore storage quota errors
  }
}
