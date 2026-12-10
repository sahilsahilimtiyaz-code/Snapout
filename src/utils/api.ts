import type {
  AiProviderSettings,
  LivePhoneContext,
  RoastIntensity,
  RoastPersonaId,
  TtsProviderSettings,
} from '../types';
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

function buildApiUrl(routePath: string, backendUrl?: string): string {
  if (!backendUrl) return routePath;
  const check = normalizeBackendUrl(backendUrl);
  if (!check.valid || !check.url) return routePath;
  return `${check.url}${routePath}`;
}

export async function fetchLiveRoast(
  payload: RoastRequestPayload
): Promise<RoastResponsePayload> {
  const { backendUrl, ...bodyPayload } = payload;
  const res = await fetch(buildApiUrl('/api/roast', backendUrl), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(bodyPayload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Roast request failed (${res.status}).`);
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
  const res = await fetch(buildApiUrl('/api/tts', backendUrl), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(bodyPayload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Voice synthesis failed (${res.status}).`);
  }
  return data as TtsResponsePayload;
}

export async function testAiProviderConnection(
  aiConfig: AiProviderSettings,
  backendUrl?: string
): Promise<TestAiResponsePayload> {
  const res = await fetch(buildApiUrl('/api/test-ai', backendUrl), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(aiConfig),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Connection test failed (${res.status}).`);
  }
  return data as TestAiResponsePayload;
}
