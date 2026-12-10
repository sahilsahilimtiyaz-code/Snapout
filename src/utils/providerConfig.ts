import type {
  AiProviderId,
  AiProviderSettings,
  LivePhoneContext,
  ScreenAwarenessSettings,
  TtsProviderId,
  TtsProviderSettings,
} from '../types';

export interface AiProviderCatalogEntry {
  id: AiProviderId;
  label: string;
  vendor: string;
  requiresKey: boolean;
  defaultModel: string;
  suggestedModels: string[];
  keyPlaceholder: string;
  endpointDisplay: string;
  summary: string;
}

export interface TtsProviderCatalogEntry {
  id: TtsProviderId;
  label: string;
  vendor: string;
  requiresKey: boolean;
  requiresVoiceId: boolean;
  defaultModelId: string;
  voiceIdPlaceholder: string;
  keyPlaceholder: string;
  endpointDisplay: string;
  summary: string;
  suggestedModels?: string[];
  sampleVoicePresets?: { label: string; id: string }[];
}

export const AI_PROVIDER_CATALOG: AiProviderCatalogEntry[] = [
  {
    id: 'google',
    label: 'Google Gemini',
    vendor: 'Google AI',
    requiresKey: false,
    defaultModel: 'gemini-4-hydrogen',
    suggestedModels: ['gemini-4-hydrogen', 'gemini-3.5-flash-lite', 'gemini-2.5-flash'],
    keyPlaceholder: 'Optional custom Google AI key (built-in key active)',
    endpointDisplay: 'Built-in Gemini SDK',
    summary: 'Ready out of the box with built-in server key, or plug in your own key.',
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    vendor: 'OpenRouter Unified API',
    requiresKey: true,
    defaultModel: 'openai/gpt-4o-mini',
    suggestedModels: [
      'openai/gpt-4o-mini',
      'anthropic/claude-3.5-haiku',
      'meta-llama/llama-3.3-70b-instruct',
      'google/gemini-2.5-flash',
    ],
    keyPlaceholder: 'sk-or-v1-...',
    endpointDisplay: 'openrouter.ai/api/v1/chat/completions',
    summary: 'Route roasts through any frontier or open model via one key.',
  },
  {
    id: 'grok',
    label: 'Grok',
    vendor: 'xAI',
    requiresKey: true,
    defaultModel: 'grok-3-mini',
    suggestedModels: ['grok-3-mini', 'grok-3', 'grok-2-vision-1212'],
    keyPlaceholder: 'xai-...',
    endpointDisplay: 'api.x.ai/v1/chat/completions',
    summary: 'Unfiltered comedic punch and sharp timing directly from xAI.',
  },
  {
    id: 'opencode-zen',
    label: 'OpenCode Zen AI',
    vendor: 'OpenCode Zen',
    requiresKey: true,
    defaultModel: 'gpt-5-nano',
    suggestedModels: ['gpt-5-nano', 'claude-3-5-haiku', 'qwen3-coder', 'kimi-k2'],
    keyPlaceholder: 'zen-...',
    endpointDisplay: 'opencode.ai/zen/v1/chat/completions',
    summary: 'Ultra-low-latency OpenAI-compatible gateway built for rapid agents.',
  },
];

export const TTS_PROVIDER_CATALOG: TtsProviderCatalogEntry[] = [
  {
    id: 'snapout-engine',
    label: 'SnapOut Pro Engine',
    vendor: 'SnapOut Neural Voice',
    requiresKey: false,
    requiresVoiceId: false,
    defaultModelId: 'neural-studio-v1',
    voiceIdPlaceholder: 'Auto-tuned studio neural voice per persona',
    keyPlaceholder: '100% Free — No API key or billing needed',
    endpointDisplay: 'On-device Neural + Built-in Studio',
    summary: 'Free pro-grade neural voice engine tuned per persona—zero API keys or paid credits.',
  },
  {
    id: 'gemini',
    label: 'Built-in Gemini Voice',
    vendor: 'Google Gemini TTS',
    requiresKey: false,
    requiresVoiceId: false,
    defaultModelId: 'gemini-3.8-flash-lite-tts',
    voiceIdPlaceholder: 'Uses persona voice (Fenrir, Kore, Puck, Charon)',
    keyPlaceholder: 'Built-in voice stack active',
    endpointDisplay: 'Built-in Gemini TTS',
    summary: 'Expressive Gemini studio persona voices via hosted server.',
  },
  {
    id: 'fish-audio',
    label: 'Fish Audio',
    vendor: 'Fish Speech API',
    requiresKey: true,
    requiresVoiceId: true,
    defaultModelId: 's2.1-pro-free',
    suggestedModels: ['s2.1-pro-free', 's3-pro-free', 's1', 's3-pro'],
    voiceIdPlaceholder: 'Reference Voice / Model ID (e.g. 7f92f8afb8ec...)',
    keyPlaceholder: 'Fish Audio Bearer API Key',
    endpointDisplay: 'api.fish.audio/v1/tts',
    summary: 'Custom cloned character voices—defaults to free s2.1-pro-free model.',
  },
  {
    id: 'elevenlabs',
    label: 'ElevenLabs',
    vendor: 'ElevenLabs API',
    requiresKey: true,
    requiresVoiceId: true,
    defaultModelId: 'eleven_turbo_v2_5',
    suggestedModels: ['eleven_turbo_v2_5', 'eleven_flash_v2_5', 'eleven_multilingual_v2'],
    voiceIdPlaceholder: 'e.g. pNInz6obpgDQGcFmaJgB',
    keyPlaceholder: 'sk_... or xi-api-key',
    endpointDisplay: 'api.elevenlabs.io/v1/text-to-speech/:voiceId',
    summary: 'Studio cloned voices using your ElevenLabs API key and Voice ID.',
    sampleVoicePresets: [
      { label: 'Adam (Deep Narration)', id: 'pNInz6obpgDQGcFmaJgB' },
      { label: 'Rachel (Sharp & Clear)', id: '21m00Tcm4TlvDq8ikWAM' },
      { label: 'Antoni (Punchy Host)', id: 'ErXwobaYiN019PkySvjV' },
    ],
  },
];

export const SAFE_VOICE_ID_REGEX = /^[a-zA-Z0-9_-]{4,96}$/;

export function validateAiProviderConfig(config: AiProviderSettings): {
  valid: boolean;
  reason?: string;
} {
  const entry = AI_PROVIDER_CATALOG.find((p) => p.id === config.provider);
  if (!entry) {
    return { valid: false, reason: 'Unsupported AI provider selected.' };
  }
  if (!config.model.trim()) {
    return { valid: false, reason: `Enter a model ID for ${entry.label}.` };
  }
  if (entry.requiresKey && !config.apiKey.trim()) {
    return {
      valid: false,
      reason: `Enter your ${entry.label} API key to use ${entry.label} as the roast brain.`,
    };
  }
  return { valid: true };
}

export function validateTtsProviderConfig(config: TtsProviderSettings): {
  valid: boolean;
  reason?: string;
} {
  const entry = TTS_PROVIDER_CATALOG.find((p) => p.id === config.provider);
  if (!entry) {
    return { valid: false, reason: 'Unsupported voice provider selected.' };
  }
  if (entry.requiresKey && !config.apiKey.trim()) {
    return {
      valid: false,
      reason: `Enter your ${entry.label} API key to synthesize custom voice roasts.`,
    };
  }
  if (entry.requiresVoiceId) {
    const trimmedId = config.voiceId.trim();
    if (!trimmedId) {
      return {
        valid: false,
        reason: `Enter a ${entry.label} Voice ID so the app knows which voice to speak with.`,
      };
    }
    if (!SAFE_VOICE_ID_REGEX.test(trimmedId)) {
      return {
        valid: false,
        reason: 'Voice ID must be 4–96 characters using only letters, numbers, hyphens, or underscores.',
      };
    }
  }
  return { valid: true };
}

export function buildScreenContextSummary(
  context: LivePhoneContext | undefined,
  settings: ScreenAwarenessSettings
): string {
  if (!settings.enabled || !context) {
    return 'Live phone screen inspection is paused; only app timer telemetry is available.';
  }

  const lines: string[] = [];
  if (settings.readForegroundApp) {
    lines.push(
      `Active Android foreground app: ${context.appName} (${context.packageName}) on screen "${context.activityScreen}".`
    );
  }
  if (settings.readScreenText) {
    lines.push(
      `Currently visible on screen: ${context.contentCreator} — "${context.contentTitle}" (Topic: ${context.contentCategory}, Audio: ${context.audioTrack}).`
    );
    if (context.scrollRatePerMin > 0) {
      lines.push(`Detected thumb swipe speed: ~${context.scrollRatePerMin} clips per minute.`);
    }
  }
  if (settings.includeVisualSnapshot && context.snapshotDataUrl) {
    lines.push('A live screen snapshot frame is attached for visual inspection.');
  }

  return lines.length > 0
    ? lines.join(' ')
    : 'Live screen context is enabled with minimal fields.';
}

export function switchAiProvider(
  current: AiProviderSettings,
  nextProvider: AiProviderId
): AiProviderSettings {
  const entry =
    AI_PROVIDER_CATALOG.find((p) => p.id === nextProvider) ??
    AI_PROVIDER_CATALOG[0];
  const keysByProvider: Partial<Record<AiProviderId, string>> = {
    ...(current.keysByProvider ?? {}),
    [current.provider]: current.apiKey,
  };
  const modelsByProvider: Partial<Record<AiProviderId, string>> = {
    ...(current.modelsByProvider ?? {}),
    [current.provider]: current.model,
  };

  return {
    provider: nextProvider,
    apiKey: keysByProvider[nextProvider] ?? '',
    model: modelsByProvider[nextProvider] || entry.defaultModel,
    keysByProvider,
    modelsByProvider,
  };
}

export function switchTtsProvider(
  current: TtsProviderSettings,
  nextProvider: TtsProviderId
): TtsProviderSettings {
  const entry =
    TTS_PROVIDER_CATALOG.find((p) => p.id === nextProvider) ??
    TTS_PROVIDER_CATALOG[0];
  const keysByProvider: Partial<Record<TtsProviderId, string>> = {
    ...(current.keysByProvider ?? {}),
    [current.provider]: current.apiKey,
  };
  const voiceIdsByProvider: Partial<Record<TtsProviderId, string>> = {
    ...(current.voiceIdsByProvider ?? {}),
    [current.provider]: current.voiceId,
  };
  const modelIdsByProvider: Partial<Record<TtsProviderId, string>> = {
    ...(current.modelIdsByProvider ?? {}),
    [current.provider]: current.modelId,
  };

  return {
    provider: nextProvider,
    apiKey: keysByProvider[nextProvider] ?? '',
    voiceId: voiceIdsByProvider[nextProvider] ?? '',
    modelId: modelIdsByProvider[nextProvider] || entry.defaultModelId,
    keysByProvider,
    voiceIdsByProvider,
    modelIdsByProvider,
  };
}

export function normalizeBackendUrl(raw: string): {
  valid: boolean;
  url: string;
  reason?: string;
} {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: true, url: '' };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return {
        valid: false,
        url: '',
        reason: 'Backend URL must start with https://',
      };
    }
    return {
      valid: true,
      url: `${parsed.origin}${parsed.pathname.replace(/\/+$/, '')}`,
    };
  } catch {
    return {
      valid: false,
      url: '',
      reason: 'Enter a valid server URL (for example https://your-app.run.app).',
    };
  }
}

