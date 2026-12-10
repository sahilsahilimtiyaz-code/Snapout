import type {
  AiProviderSettings,
  LivePhoneContext,
  RoastIntensity,
  RoastPersonaId,
  TtsProviderSettings,
} from '../types';
import { ROAST_PERSONAS } from '../data/seedData';
import {
  hasNativeHttpBridge,
  nativeHttpFetch,
} from './nativeBridge';
import { normalizeBackendUrl } from './providerConfig';

export interface RoastRequestPayload {
  appName: string;
  sessionSeconds: number;
  totalDailySeconds: number;
  reelsWatched: number;
  personaId: RoastPersonaId;
  intensity: RoastIntensity;
  localTime: string;
  screenContextSummary?: string;
  liveContext?: LivePhoneContext;
  aiConfig: AiProviderSettings;
  backendUrl?: string;
}

export interface RoastResponsePayload {
  roastText: string;
  personaName: string;
  voiceName: 'Fenrir' | 'Kore' | 'Puck' | 'Charon';
  voiceStyle: string;
  providerUsed: string;
  modelUsed: string;
}

export interface TtsResponsePayload {
  audioBase64: string;
  mimeType: string;
  voiceName: string;
  providerUsed: string;
}

export interface TestAiResponsePayload {
  ok: boolean;
  preview: string;
  provider: string;
  model: string;
}

const OPENAI_COMPAT_ENDPOINTS: Record<string, string> = {
  openrouter: 'https://openrouter.ai/api/v1/chat/completions',
  grok: 'https://api.x.ai/v1/chat/completions',
  'opencode-zen': 'https://opencode.ai/zen/v1/chat/completions',
};

const INTENSITY_GUIDANCE: Record<RoastIntensity, string> = {
  mild: 'Keep the roast playful, clever, and motivating—light teasing that snaps them awake.',
  savage:
    'Make the roast sharp, hilarious, and viral-short-worthy. Call out their exact numbers and what they are watching ruthlessly.',
  nuclear:
    'Go maximum comedic intensity—brutally funny, unforgettable, dramatic wake-up call (still safe, clean, no slurs or self-harm).',
};

function buildApiUrl(routePath: string, backendUrl?: string): string {
  if (!backendUrl) return routePath;
  const check = normalizeBackendUrl(backendUrl);
  if (!check.valid || !check.url) return routePath;
  return `${check.url}${routePath}`;
}

function parseProviderError(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return 'Provider returned an empty error response.';
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed?.error?.message) return String(parsed.error.message);
      if (parsed?.detail?.message) return String(parsed.detail.message);
      if (typeof parsed?.detail === 'string') return parsed.detail;
      if (parsed?.message) return String(parsed.message);
    } catch {
      // Fall through to raw text
    }
  }
  return trimmed.slice(0, 260);
}

export function extractOpenAiCompatText(rawBody: string, providerLabel: string): string {
  let data: {
    error?: { message?: string };
    choices?: Array<{
      message?: {
        content?: string | Array<{ text?: string }>;
        reasoning_content?: string;
      };
    }>;
  };
  try {
    data = JSON.parse(rawBody);
  } catch {
    throw new Error(`${providerLabel} returned invalid JSON.`);
  }

  if (data?.error?.message) {
    throw new Error(`${providerLabel}: ${data.error.message}`);
  }

  const msg = data?.choices?.[0]?.message;
  const rawContent = msg?.content;
  const text = Array.isArray(rawContent)
    ? rawContent.map((part) => part.text ?? '').join(' ').trim()
    : typeof rawContent === 'string'
      ? rawContent.trim()
      : '';

  if (text) return text;
  if (typeof msg?.reasoning_content === 'string' && msg.reasoning_content.trim()) {
    return msg.reasoning_content.trim();
  }
  throw new Error(`${providerLabel} returned an empty response.`);
}

async function parseJsonApiResponse<T>(
  res: Response,
  endpointLabel: string
): Promise<T> {
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  const rawText = await res.text();

  if (!contentType.includes('application/json')) {
    if (!res.ok) {
      throw new Error(`${endpointLabel} failed (HTTP ${res.status}): ${parseProviderError(rawText)}`);
    }
    throw new Error(
      `No API server responded for ${endpointLabel}. Paste your own provider API key in Settings or configure a Hosted API Server URL.`
    );
  }

  let data: Record<string, unknown>;
  try {
    data = JSON.parse(rawText) as Record<string, unknown>;
  } catch {
    throw new Error(`Invalid JSON received from ${endpointLabel}.`);
  }

  if (!res.ok) {
    const errMsg =
      typeof data.error === 'string' && data.error.trim()
        ? data.error
        : `${endpointLabel} failed (HTTP ${res.status}).`;
    throw new Error(errMsg);
  }

  return data as T;
}

async function callNativeAiDirect(params: {
  aiConfig: AiProviderSettings;
  systemInstruction: string;
  userPrompt: string;
}): Promise<{ text: string; modelUsed: string }> {
  const { aiConfig, systemInstruction, userPrompt } = params;
  const key = aiConfig.apiKey.trim();
  const model = aiConfig.model.trim();

  if (aiConfig.provider === 'google') {
    if (!key) {
      throw new Error(
        'On the standalone Android APK, enter a Google AI Studio API key (or choose OpenRouter / Grok / OpenCode Zen with your key), or set a Hosted API Server URL in Settings.'
      );
    }
    const chosenModel = model || 'gemini-2.5-flash';
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(chosenModel)}:generateContent?key=${encodeURIComponent(key)}`;
    const nativeRes = await nativeHttpFetch({
      url,
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: systemInstruction }] },
        contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
      }),
      responseType: 'text',
    });
    if (!nativeRes) {
      throw new Error('Native Android network bridge unavailable.');
    }
    if (!nativeRes.ok) {
      throw new Error(
        `Google Gemini error (HTTP ${nativeRes.status}): ${parseProviderError(nativeRes.body || '')}`
      );
    }
    const parsed = JSON.parse(nativeRes.body || '{}') as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = (
      parsed?.candidates?.[0]?.content?.parts
        ?.map((p) => p.text ?? '')
        .join(' ') ?? ''
    ).trim();
    if (!text) {
      throw new Error('Google Gemini returned an empty response.');
    }
    return { text, modelUsed: chosenModel };
  }

  const endpoint = OPENAI_COMPAT_ENDPOINTS[aiConfig.provider];
  if (!endpoint) {
    throw new Error(`Unsupported AI provider: ${aiConfig.provider}`);
  }
  if (!key) {
    throw new Error(`Enter your ${aiConfig.provider} API key in Settings first.`);
  }
  if (!model) {
    throw new Error(`Enter a model ID for ${aiConfig.provider}.`);
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${key}`,
  };
  if (aiConfig.provider === 'openrouter') {
    headers['HTTP-Referer'] = 'https://snapout.app';
    headers['X-Title'] = 'SnapOut Anti-Doomscroll';
  }

  const nativeRes = await nativeHttpFetch({
    url: endpoint,
    method: 'POST',
    headers,
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: systemInstruction },
        { role: 'user', content: userPrompt },
      ],
      max_tokens: 180,
    }),
    responseType: 'text',
  });

  if (!nativeRes) {
    throw new Error('Native Android network bridge unavailable.');
  }
  if (!nativeRes.ok) {
    throw new Error(
      `${aiConfig.provider} error (HTTP ${nativeRes.status}): ${parseProviderError(nativeRes.body || '')}`
    );
  }

  const text = extractOpenAiCompatText(nativeRes.body || '', aiConfig.provider);
  return { text, modelUsed: model };
}

async function callNativeTtsDirect(params: {
  text: string;
  ttsConfig: TtsProviderSettings;
}): Promise<TtsResponsePayload> {
  const { text, ttsConfig } = params;
  const apiKey = ttsConfig.apiKey.trim();
  const voiceId = ttsConfig.voiceId.trim();
  const modelId = ttsConfig.modelId.trim();

  if (ttsConfig.provider === 'elevenlabs') {
    if (!apiKey || !voiceId) {
      throw new Error('Enter both your ElevenLabs API key and Voice ID in Settings.');
    }
    const nativeRes = await nativeHttpFetch({
      url: `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}`,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'audio/mpeg',
        'xi-api-key': apiKey,
      },
      body: JSON.stringify({
        text,
        model_id: modelId || 'eleven_turbo_v2_5',
        voice_settings: { stability: 0.45, similarity_boost: 0.78 },
      }),
      responseType: 'base64',
    });
    if (!nativeRes) throw new Error('Native Android network bridge unavailable.');
    if (!nativeRes.ok) {
      throw new Error(
        `ElevenLabs error (HTTP ${nativeRes.status}): ${parseProviderError(nativeRes.body || '')}`
      );
    }
    const ct = (nativeRes.contentType || 'audio/mpeg').toLowerCase();
    if (!nativeRes.bodyBase64 || nativeRes.byteLength < 100 || ct.includes('json') || ct.includes('html')) {
      throw new Error('ElevenLabs did not return valid audio bytes. Check your Voice ID and plan quota.');
    }
    return {
      audioBase64: nativeRes.bodyBase64,
      mimeType: ct.includes('wav') ? 'audio/wav' : 'audio/mpeg',
      voiceName: voiceId,
      providerUsed: 'elevenlabs',
    };
  }

  if (ttsConfig.provider === 'fish-audio') {
    if (!apiKey || !voiceId) {
      throw new Error('Enter both your Fish Audio API key and Voice / Reference ID in Settings.');
    }

    const sendFish = async (headerModel: string | null) => {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Accept: 'audio/mpeg',
        Authorization: `Bearer ${apiKey}`,
      };
      if (headerModel) {
        headers.model = headerModel;
      }
      return nativeHttpFetch({
        url: 'https://api.fish.audio/v1/tts',
        method: 'POST',
        headers,
        body: JSON.stringify({
          text,
          reference_id: voiceId,
          format: 'mp3',
          latency: 'balanced',
        }),
        responseType: 'base64',
      });
    };

    const requestedModel = modelId || 's2.1-pro-free';
    let nativeRes = await sendFish(requestedModel);

    // If Fish Audio returns 402 (no paid API credit) or unknown model, automatically retry with their free s2.1-pro-free model!
    if (
      nativeRes &&
      !nativeRes.ok &&
      requestedModel !== 's2.1-pro-free' &&
      (nativeRes.status === 402 || nativeRes.status === 400 || nativeRes.status === 404 || nativeRes.status === 422)
    ) {
      nativeRes = await sendFish('s2.1-pro-free');
    }

    if (!nativeRes) throw new Error('Native Android network bridge unavailable.');
    if (!nativeRes.ok) {
      throw new Error(
        `Fish Audio error (HTTP ${nativeRes.status}): ${parseProviderError(nativeRes.body || '')}`
      );
    }
    const ct = (nativeRes.contentType || 'audio/mpeg').toLowerCase();
    if (!nativeRes.bodyBase64 || nativeRes.byteLength < 100 || ct.includes('json') || ct.includes('html')) {
      throw new Error('Fish Audio did not return valid audio bytes. Verify your Reference Voice ID.');
    }
    return {
      audioBase64: nativeRes.bodyBase64,
      mimeType: ct.includes('wav') ? 'audio/wav' : 'audio/mpeg',
      voiceName: voiceId,
      providerUsed: 'fish-audio',
    };
  }

  throw new Error(
    'Built-in Gemini Voice requires a Hosted API Server URL in Settings, or switch to SnapOut Pro Engine (Free) / Fish Audio s2.1-pro-free.'
  );
}

function formatDurationReadable(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return mins > 0 ? `${mins} minutes and ${secs} seconds` : `${secs} seconds`;
}

export async function fetchLiveRoast(
  payload: RoastRequestPayload
): Promise<RoastResponsePayload> {
  const { backendUrl, ...bodyPayload } = payload;
  const hasExplicitServer = Boolean(backendUrl && normalizeBackendUrl(backendUrl).url);

  // On standalone Android APK, call the user's configured AI provider directly via native Android HTTPS
  if (hasNativeHttpBridge() && !hasExplicitServer) {
    const persona =
      ROAST_PERSONAS.find((p) => p.id === payload.personaId) ?? ROAST_PERSONAS[0];
    const systemInstruction = [
      `You are ${persona.name} (${persona.role}) interrupting a user caught doomscrolling.`,
      INTENSITY_GUIDANCE[payload.intensity] ?? INTENSITY_GUIDANCE.savage,
      'Output ONLY the spoken roast text as plain prose (no quotes, no hashtags, no emojis, no markdown).',
      'Length: 2 to 3 punchy sentences, 30 to 55 words. Reference their screen time and what they are watching, and tell them the app is now locked.',
    ].join(' ');

    const userPrompt = [
      `Target app locked: ${payload.appName}.`,
      `Current scroll session: ${formatDurationReadable(payload.sessionSeconds)} (${payload.reelsWatched} clips).`,
      `Total doomscroll screen time today: ${formatDurationReadable(payload.totalDailySeconds)}.`,
      `Local time: ${payload.localTime}.`,
      payload.screenContextSummary
        ? `Live Phone Screen Awareness: ${payload.screenContextSummary}`
        : '',
      'Deliver the live voice roast now.',
    ]
      .filter(Boolean)
      .join('\n');

    const res = await callNativeAiDirect({
      aiConfig: payload.aiConfig,
      systemInstruction,
      userPrompt,
    });
    return {
      roastText: res.text,
      personaName: persona.name,
      voiceName: persona.voiceName,
      voiceStyle: persona.voiceStyle,
      providerUsed: payload.aiConfig.provider,
      modelUsed: res.modelUsed,
    };
  }

  const res = await fetch(buildApiUrl('/api/roast', backendUrl), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(bodyPayload),
  });
  const data = await parseJsonApiResponse<Partial<RoastResponsePayload>>(res, 'AI Roast');
  if (!data.roastText || !data.roastText.trim()) {
    throw new Error('AI provider returned an empty roast response.');
  }
  return data as RoastResponsePayload;
}

export async function fetchRoastVoice(payload: {
  text: string;
  personaId: RoastPersonaId;
  voiceName?: string;
  voiceStyle?: string;
  ttsConfig: TtsProviderSettings;
  backendUrl?: string;
}): Promise<TtsResponsePayload> {
  const { backendUrl, ...bodyPayload } = payload;
  const hasExplicitServer = Boolean(backendUrl && normalizeBackendUrl(backendUrl).url);

  // On standalone Android APK, call Fish Audio / ElevenLabs directly via native Android HTTPS
  if (
    hasNativeHttpBridge() &&
    payload.ttsConfig.provider !== 'snapout-engine' &&
    (!hasExplicitServer || payload.ttsConfig.provider !== 'gemini')
  ) {
    return callNativeTtsDirect({
      text: payload.text,
      ttsConfig: payload.ttsConfig,
    });
  }

  // On web, SnapOut Pro Engine uses our built-in studio neural TTS server (free, zero user key!)
  const serverTtsConfig =
    payload.ttsConfig.provider === 'snapout-engine'
      ? { ...payload.ttsConfig, provider: 'gemini' as const }
      : payload.ttsConfig;

  const res = await fetch(buildApiUrl('/api/tts', backendUrl), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...bodyPayload, ttsConfig: serverTtsConfig }),
  });
  const data = await parseJsonApiResponse<Partial<TtsResponsePayload>>(res, 'Voice Synthesis');
  if (!data.audioBase64 || data.audioBase64.trim().length < 64) {
    throw new Error('Voice provider did not return playable audio data.');
  }
  return {
    audioBase64: data.audioBase64,
    mimeType: data.mimeType || 'audio/mpeg',
    voiceName: data.voiceName || payload.ttsConfig.voiceId || 'Voice',
    providerUsed: data.providerUsed || payload.ttsConfig.provider,
  };
}

export async function testAiProviderConnection(
  aiConfig: AiProviderSettings,
  backendUrl?: string
): Promise<TestAiResponsePayload> {
  const hasExplicitServer = Boolean(backendUrl && normalizeBackendUrl(backendUrl).url);

  // On standalone Android APK, test the AI provider directly via native Android HTTPS
  if (hasNativeHttpBridge() && !hasExplicitServer) {
    const res = await callNativeAiDirect({
      aiConfig,
      systemInstruction:
        'Respond with one sharp 12-word roast proving you are connected as an anti-doomscroll AI brain. Plain text only.',
      userPrompt:
        'User is testing their AI provider connection while opening Instagram Reels.',
    });
    return {
      ok: true,
      preview: res.text,
      provider: aiConfig.provider,
      model: res.modelUsed,
    };
  }

  const res = await fetch(buildApiUrl('/api/test-ai', backendUrl), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(aiConfig),
  });
  const data = await parseJsonApiResponse<Partial<TestAiResponsePayload>>(
    res,
    'AI Connection Test'
  );
  if (!data.preview || !data.preview.trim()) {
    throw new Error('AI provider connected, but returned an empty test response.');
  }
  return {
    ok: true,
    preview: data.preview.trim(),
    provider: data.provider || aiConfig.provider,
    model: data.model || aiConfig.model,
  };
}
