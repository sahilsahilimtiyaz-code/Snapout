import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '4mb' }));

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const ttsAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

// Strict server-side allowlist of official external provider endpoints
const OPENAI_COMPAT_ENDPOINTS: Record<string, string> = {
  openrouter: 'https://openrouter.ai/api/v1/chat/completions',
  grok: 'https://api.x.ai/v1/chat/completions',
  'opencode-zen': 'https://opencode.ai/zen/v1/chat/completions',
};

const SAFE_VOICE_ID_REGEX = /^[a-zA-Z0-9_-]{4,96}$/;
const SAFE_DATA_IMAGE_REGEX = /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/;

interface PersonaPromptSpec {
  name: string;
  voiceName: 'Fenrir' | 'Kore' | 'Puck' | 'Charon';
  voiceStyle: string;
  personaDirective: string;
}

const PERSONA_SPECS: Record<string, PersonaPromptSpec> = {
  drill: {
    name: 'Drill Sergeant',
    voiceName: 'Fenrir',
    voiceStyle: 'Intense, booming drill instructor, crisp rhythmic delivery, zero patience',
    personaDirective:
      'You are an intense, razor-sharp drill sergeant interrupting a recruit caught doomscrolling. Be punchy, loud in spirit, hilarious, and commanding.',
  },
  mom: {
    name: 'Disappointed Mom',
    voiceName: 'Kore',
    voiceStyle: 'Warm yet sharply disappointed mother, exasperated sighing cadence, dry guilt-trip timing',
    personaDirective:
      'You are a sharply disappointed, witty parent who just walked in and caught the user staring at short videos again. Use devastatingly relatable guilt-trip humor without being cruel.',
  },
  bestie: {
    name: 'Sarcastic Best Friend',
    voiceName: 'Puck',
    voiceStyle: 'Fast, deadpan sarcastic friend teasing mercilessly, punchy comedic timing',
    personaDirective:
      'You are the user’s brutally honest, sarcastic best friend roasting their screen-time addiction like a viral comedy clip.',
  },
  stoic: {
    name: 'Stoic Philosopher',
    voiceName: 'Charon',
    voiceStyle: 'Deep, calm, authoritative baritone, measured philosophical gravity with dry bite',
    personaDirective:
      'You are a modern stoic philosopher roasting the user for trading their finite mortal hours for 15-second dopamine clips. Calm, devastating, quotable.',
  },
};

const INTENSITY_GUIDANCE: Record<string, string> = {
  mild: 'Keep the roast playful, clever, and motivating—light teasing that snaps them awake.',
  savage: 'Make the roast sharp, hilarious, and viral-short-worthy. Call out their exact numbers and what they are watching ruthlessly.',
  nuclear: 'Go maximum comedic intensity—brutally funny, unforgettable, dramatic wake-up call (still safe, clean, no slurs or self-harm).',
};

function formatTimeForPrompt(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) return `${hrs} hour${hrs === 1 ? '' : 's'} and ${mins} minute${mins === 1 ? '' : 's'}`;
  if (mins > 0 && secs > 0) return `${mins} minutes and ${secs} seconds`;
  if (mins > 0) return `${mins} minutes`;
  return `${secs} seconds`;
}

function parseFriendlyErrorMessage(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed?.error?.message) return String(parsed.error.message);
      if (parsed?.detail?.message) return String(parsed.detail.message);
      if (typeof parsed?.detail === 'string') return parsed.detail;
      if (parsed?.message) return String(parsed.message);
    } catch {
      // Fall through to raw message
    }
  }
  return trimmed;
}

function isTransientError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err);
  return /503|UNAVAILABLE|overloaded|high demand|ECONNRESET|ETIMEDOUT/i.test(raw);
}

async function withRetry<T>(fn: () => Promise<T>, attempts = 2, baseDelayMs = 450): Promise<T> {
  let lastErr: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (!isTransientError(err) || i === attempts - 1) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, baseDelayMs * (i + 1)));
    }
  }
  throw lastErr;
}

function extractErrorDetails(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  const friendly = parseFriendlyErrorMessage(raw);
  if (/API_KEY_INVALID|API key not valid|PERMISSION_DENIED|401|Unauthorized|invalid_api_key/i.test(raw)) {
    return {
      status: 401,
      message: friendly || 'API key was rejected by the selected provider. Check your key in Settings.',
    };
  }
  if (/RESOURCE_EXHAUSTED|429|quota|rate limit/i.test(raw)) {
    return {
      status: 429,
      message: friendly || 'Provider rate limit or quota reached. Wait a moment or check your provider plan.',
    };
  }
  if (/503|UNAVAILABLE|high demand/i.test(raw)) {
    return {
      status: 503,
      message: 'AI provider is briefly experiencing high demand. Tap Retry to try again.',
    };
  }
  return {
    status: 502,
    message: friendly || 'Unable to reach AI provider right now.',
  };
}

function parseSafeSnapshot(dataUrl: unknown): { mimeType: string; data: string; fullDataUrl: string } | null {
  if (typeof dataUrl !== 'string' || dataUrl.length === 0 || dataUrl.length > 2_800_000) {
    return null;
  }
  const match = SAFE_DATA_IMAGE_REGEX.exec(dataUrl);
  if (!match) return null;
  return {
    mimeType: match[1],
    data: match[2],
    fullDataUrl: dataUrl,
  };
}

async function generateRoastWithGoogle(params: {
  systemInstruction: string;
  userPrompt: string;
  model: string;
  customApiKey?: string;
  snapshot?: { mimeType: string; data: string } | null;
}): Promise<{ text: string; modelUsed: string }> {
  const effectiveKey = params.customApiKey?.trim() || process.env.GEMINI_API_KEY;
  if (!effectiveKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }

  const client = params.customApiKey?.trim()
    ? new GoogleGenAI({
        apiKey: params.customApiKey.trim(),
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      })
    : ai;

  const allowedBuiltinGoogleModels = new Set(['gemini-4-hydrogen', 'gemini-3.5-flash-lite']);
  const safeCustomModel = /^[a-zA-Z0-9._-]{3,80}$/.test(params.model.trim())
    ? params.model.trim()
    : 'gemini-2.5-flash';
  const primaryModel = params.customApiKey?.trim()
    ? safeCustomModel
    : allowedBuiltinGoogleModels.has(params.model)
      ? params.model
      : 'gemini-4-hydrogen';

  const contents = params.snapshot
    ? {
        parts: [
          {
            inlineData: {
              mimeType: params.snapshot.mimeType,
              data: params.snapshot.data,
            },
          },
          { text: params.userPrompt },
        ],
      }
    : params.userPrompt;

  try {
    const config: Record<string, unknown> = {
      systemInstruction: params.systemInstruction,
    };
    if (!params.customApiKey?.trim() || allowedBuiltinGoogleModels.has(primaryModel)) {
      config.thinkingConfig = {
        thinkingLevel:
          primaryModel === 'gemini-3.5-flash-lite'
            ? ThinkingLevel.MINIMAL
            : ThinkingLevel.LOW,
      };
    }
    const response = await withRetry(() =>
      client.models.generateContent({
        model: primaryModel,
        contents,
        config,
      })
    );
    return { text: (response.text ?? '').trim(), modelUsed: primaryModel };
  } catch (primaryErr) {
    if (!isTransientError(primaryErr) || primaryModel === 'gemini-3.5-flash-lite' || params.customApiKey?.trim()) {
      throw primaryErr;
    }
    const fallbackResponse = await withRetry(() =>
      client.models.generateContent({
        model: 'gemini-3.5-flash-lite',
        contents,
        config: {
          systemInstruction: params.systemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
        },
      })
    );
    return {
      text: (fallbackResponse.text ?? '').trim(),
      modelUsed: 'gemini-3.5-flash-lite',
    };
  }
}

async function generateRoastWithOpenAiCompat(params: {
  provider: 'openrouter' | 'grok' | 'opencode-zen';
  apiKey: string;
  model: string;
  systemInstruction: string;
  userPrompt: string;
  snapshot?: { fullDataUrl: string } | null;
}): Promise<{ text: string; modelUsed: string }> {
  const endpoint = OPENAI_COMPAT_ENDPOINTS[params.provider];
  if (!endpoint) {
    throw new Error('Unsupported external AI provider.');
  }
  const key = params.apiKey.trim();
  if (!key) {
    throw new Error(`API key is required for ${params.provider}. Add it in Settings.`);
  }
  const model = params.model.trim();
  if (!model) {
    throw new Error(`Model ID is required for ${params.provider}.`);
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${key}`,
  };
  if (params.provider === 'openrouter') {
    headers['HTTP-Referer'] = process.env.APP_URL || 'http://localhost:3000';
    headers['X-Title'] = 'SnapOut Anti-Doomscroll';
  }

  const sendCompletion = async (includeImage: boolean) => {
    const content =
      includeImage && params.snapshot
        ? [
            { type: 'text', text: params.userPrompt },
            { type: 'image_url', image_url: { url: params.snapshot.fullDataUrl } },
          ]
        : params.userPrompt;

    return fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: params.systemInstruction },
          { role: 'user', content },
        ],
        max_tokens: 180,
      }),
    });
  };

  let response = await sendCompletion(Boolean(params.snapshot));
  if (!response.ok && params.snapshot && (response.status === 400 || response.status === 422)) {
    // Retry text-only when the selected external model does not support multimodal image input
    response = await sendCompletion(false);
  }

  const rawBody = await response.text();
  if (!response.ok) {
    const clean = parseFriendlyErrorMessage(rawBody);
    throw new Error(`${params.provider} returned HTTP ${response.status}: ${clean}`);
  }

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
    throw new Error(`Invalid JSON response received from ${params.provider}.`);
  }

  if (data?.error?.message) {
    throw new Error(`${params.provider}: ${data.error.message}`);
  }

  const msg = data?.choices?.[0]?.message;
  const rawContent = msg?.content;
  let text = Array.isArray(rawContent)
    ? rawContent.map((part) => part.text ?? '').join(' ').trim()
    : typeof rawContent === 'string'
      ? rawContent.trim()
      : '';

  if (!text && typeof msg?.reasoning_content === 'string') {
    text = msg.reasoning_content.trim();
  }

  if (!text) {
    throw new Error(`${params.provider} returned an empty response.`);
  }
  return { text, modelUsed: model };
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.post('/api/roast', async (req, res) => {
  try {
    const {
      appName = 'Instagram Reels',
      sessionSeconds = 605,
      totalDailySeconds = 2400,
      reelsWatched = 19,
      personaId = 'drill',
      intensity = 'savage',
      localTime = 'tonight',
      screenContextSummary = '',
      liveContext,
      aiConfig,
    } = req.body ?? {};

    const provider = String(aiConfig?.provider || 'google');
    const model = String(aiConfig?.model || 'gemini-4-hydrogen');
    const customApiKey = typeof aiConfig?.apiKey === 'string' ? aiConfig.apiKey : '';

    const spec = PERSONA_SPECS[String(personaId)] ?? PERSONA_SPECS.drill;
    const intensityNote = INTENSITY_GUIDANCE[String(intensity)] ?? INTENSITY_GUIDANCE.savage;

    const sessionStr = formatTimeForPrompt(Number(sessionSeconds));
    const dailyStr = formatTimeForPrompt(Number(totalDailySeconds));
    const watchedCount = Math.max(1, Math.floor(Number(reelsWatched) || 1));
    const snapshot = parseSafeSnapshot(liveContext?.snapshotDataUrl);

    const systemInstruction = [
      spec.personaDirective,
      intensityNote,
      'This roast will be read aloud immediately by a phone lock-screen voice interrupt.',
      'Rules: Output ONLY the spoken roast text as plain prose (no quotation marks, no stage directions, no hashtags, no emojis, no markdown).',
      'Length: 2 to 3 punchy sentences, 30 to 55 words total.',
      'Must reference the user’s live screen time numbers AND specifically call out what app/video/creator/activity is on their phone screen right now, then tell them the app is now locked until they pass the challenge.',
    ].join(' ');

    const contextLines = [
      `Target app just locked: ${String(appName)}.`,
      `Current uninterrupted scroll session: ${sessionStr} (${watchedCount} short clips swiped).`,
      `Total doomscroll screen time today across all apps: ${dailyStr}.`,
      `Local time context: ${String(localTime)}.`,
    ];

    if (typeof screenContextSummary === 'string' && screenContextSummary.trim()) {
      contextLines.push(`Live Phone Screen Awareness: ${screenContextSummary.trim()}`);
    } else if (liveContext && typeof liveContext === 'object') {
      contextLines.push(
        `Live Phone Screen Awareness: Active app ${String(liveContext.appName || appName)} (${String(liveContext.activityScreen || 'Feed')}), viewing ${String(liveContext.contentCreator || 'unknown creator')} — "${String(liveContext.contentTitle || '')}".`
      );
    }

    contextLines.push('Deliver the live voice roast now.');
    const userPrompt = contextLines.join('\n');

    let result: { text: string; modelUsed: string };
    if (provider === 'google') {
      result = await generateRoastWithGoogle({
        systemInstruction,
        userPrompt,
        model,
        customApiKey,
        snapshot,
      });
    } else if (
      provider === 'openrouter' ||
      provider === 'grok' ||
      provider === 'opencode-zen'
    ) {
      result = await generateRoastWithOpenAiCompat({
        provider,
        apiKey: customApiKey,
        model,
        systemInstruction,
        userPrompt,
        snapshot,
      });
    } else {
      res.status(400).json({ error: 'Unsupported AI provider selected.' });
      return;
    }

    if (!result.text) {
      res.status(502).json({ error: 'AI provider returned an empty roast response.' });
      return;
    }

    res.json({
      roastText: result.text,
      personaName: spec.name,
      voiceName: spec.voiceName,
      voiceStyle: spec.voiceStyle,
      providerUsed: provider,
      modelUsed: result.modelUsed,
    });
  } catch (err) {
    const { status, message } = extractErrorDetails(err);
    res.status(status).json({ error: message });
  }
});

app.post('/api/test-ai', async (req, res) => {
  try {
    const { provider = 'google', model = 'gemini-4-hydrogen', apiKey = '' } = req.body ?? {};
    const systemInstruction =
      'Respond with one sharp 12-word roast proving you are connected as an anti-doomscroll AI brain. Plain text only.';
    const userPrompt = 'User is testing their AI provider connection while opening Instagram Reels.';

    let result: { text: string; modelUsed: string };
    if (provider === 'google') {
      result = await generateRoastWithGoogle({
        systemInstruction,
        userPrompt,
        model: String(model),
        customApiKey: String(apiKey),
      });
    } else if (
      provider === 'openrouter' ||
      provider === 'grok' ||
      provider === 'opencode-zen'
    ) {
      result = await generateRoastWithOpenAiCompat({
        provider,
        apiKey: String(apiKey),
        model: String(model),
        systemInstruction,
        userPrompt,
      });
    } else {
      res.status(400).json({ error: 'Unsupported AI provider.' });
      return;
    }

    res.json({
      ok: true,
      preview: result.text,
      provider,
      model: result.modelUsed,
    });
  } catch (err) {
    const { status, message } = extractErrorDetails(err);
    res.status(status).json({ error: message });
  }
});

app.post('/api/tts', async (req, res) => {
  try {
    const {
      text,
      personaId = 'drill',
      voiceName,
      voiceStyle,
      ttsConfig,
    } = req.body ?? {};

    const trimmedText = typeof text === 'string' ? text.trim() : '';
    if (!trimmedText) {
      res.status(400).json({ error: 'Roast text is required for speech synthesis.' });
      return;
    }

    const provider = String(ttsConfig?.provider || 'gemini');
    const apiKey = typeof ttsConfig?.apiKey === 'string' ? ttsConfig.apiKey.trim() : '';
    const voiceId = typeof ttsConfig?.voiceId === 'string' ? ttsConfig.voiceId.trim() : '';
    const modelId = typeof ttsConfig?.modelId === 'string' ? ttsConfig.modelId.trim() : '';

    if (provider === 'elevenlabs') {
      if (!apiKey) {
        res.status(400).json({ error: 'ElevenLabs API key is required in Settings.' });
        return;
      }
      if (!SAFE_VOICE_ID_REGEX.test(voiceId)) {
        res.status(400).json({
          error: 'Enter a valid ElevenLabs Voice ID (4–96 alphanumeric/hyphen/underscore characters).',
        });
        return;
      }

      const url = `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}`;
      const upstream = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'audio/mpeg',
          'xi-api-key': apiKey,
        },
        body: JSON.stringify({
          text: trimmedText,
          model_id: modelId || 'eleven_turbo_v2_5',
          voice_settings: {
            stability: 0.45,
            similarity_boost: 0.78,
          },
        }),
      });

      if (!upstream.ok) {
        const errText = await upstream.text();
        res.status(upstream.status === 401 ? 401 : 502).json({
          error: `ElevenLabs error (${upstream.status}): ${parseFriendlyErrorMessage(errText)}`,
        });
        return;
      }

      const arrayBuf = await upstream.arrayBuffer();
      const contentType = (upstream.headers.get('content-type') || 'audio/mpeg').toLowerCase();
      if (arrayBuf.byteLength < 100 || contentType.includes('json') || contentType.includes('html')) {
        const previewErr = Buffer.from(arrayBuf).toString('utf8');
        res.status(502).json({
          error: `ElevenLabs did not return valid audio: ${parseFriendlyErrorMessage(previewErr) || 'empty response'}`,
        });
        return;
      }

      const base64Audio = Buffer.from(arrayBuf).toString('base64');
      res.json({
        audioBase64: base64Audio,
        mimeType: contentType.includes('wav') ? 'audio/wav' : 'audio/mpeg',
        voiceName: voiceId,
        providerUsed: 'elevenlabs',
      });
      return;
    }

    if (provider === 'fish-audio') {
      if (!apiKey) {
        res.status(400).json({ error: 'Fish Audio API key is required in Settings.' });
        return;
      }
      if (!SAFE_VOICE_ID_REGEX.test(voiceId)) {
        res.status(400).json({
          error: 'Enter a valid Fish Audio Voice / Reference ID (4–96 characters).',
        });
        return;
      }

      const sendFishRequest = (headerModel: string | null) => {
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
          Accept: 'audio/mpeg',
          Authorization: `Bearer ${apiKey}`,
        };
        if (headerModel) {
          headers.model = headerModel;
        }
        return fetch('https://api.fish.audio/v1/tts', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            text: trimmedText,
            reference_id: voiceId,
            format: 'mp3',
            latency: 'balanced',
          }),
        });
      };

      const requestedModel = modelId || 's2.1-pro-free';
      let upstream = await sendFishRequest(requestedModel);
      if (
        !upstream.ok &&
        requestedModel !== 's2.1-pro-free' &&
        (upstream.status === 402 || upstream.status === 400 || upstream.status === 404 || upstream.status === 422)
      ) {
        // Automatically switch to Fish Audio's free tier model when paid API credits aren't topped up
        upstream = await sendFishRequest('s2.1-pro-free');
      }

      if (!upstream.ok) {
        const errText = await upstream.text();
        res.status(upstream.status === 401 ? 401 : 502).json({
          error: `Fish Audio error (${upstream.status}): ${parseFriendlyErrorMessage(errText)}`,
        });
        return;
      }

      const arrayBuf = await upstream.arrayBuffer();
      const contentType = (upstream.headers.get('content-type') || 'audio/mpeg').toLowerCase();
      if (arrayBuf.byteLength < 100 || contentType.includes('json') || contentType.includes('html')) {
        const previewErr = Buffer.from(arrayBuf).toString('utf8');
        res.status(502).json({
          error: `Fish Audio returned non-audio output: ${parseFriendlyErrorMessage(previewErr) || 'empty response'}`,
        });
        return;
      }

      const base64Audio = Buffer.from(arrayBuf).toString('base64');
      res.json({
        audioBase64: base64Audio,
        mimeType: contentType.includes('wav') ? 'audio/wav' : 'audio/mpeg',
        voiceName: voiceId,
        providerUsed: 'fish-audio',
      });
      return;
    }

    // Default: Built-in Gemini TTS
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({
        error: 'GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets.',
      });
      return;
    }

    const spec = PERSONA_SPECS[String(personaId)] ?? PERSONA_SPECS.drill;
    const chosenVoice = voiceName || spec.voiceName;
    const chosenStyle = voiceStyle || spec.voiceStyle;

    const response = await withRetry(() =>
      ttsAi.models.generateContent({
        model: 'gemini-3.8-flash-lite-tts',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: trimmedText,
                speechMetadata: {
                  style: chosenStyle,
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: chosenVoice },
            },
          },
        },
      })
    );

    const base64Audio =
      response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;

    if (!base64Audio) {
      res.status(502).json({ error: 'Voice synthesis did not return audio data.' });
      return;
    }

    res.json({
      audioBase64: base64Audio,
      mimeType: 'audio/wav',
      voiceName: chosenVoice,
      providerUsed: 'gemini',
    });
  } catch (err) {
    const { status, message } = extractErrorDetails(err);
    res.status(status).json({ error: message });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SnapOut server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
