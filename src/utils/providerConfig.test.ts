import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildScreenContextSummary,
  normalizeBackendUrl,
  switchAiProvider,
  switchTtsProvider,
  validateAiProviderConfig,
  validateTtsProviderConfig,
} from './providerConfig';

test('validateAiProviderConfig allows built-in google without key and requires key for external providers', () => {
  assert.equal(
    validateAiProviderConfig({
      provider: 'google',
      model: 'gemini-4-hydrogen',
      apiKey: '',
    }).valid,
    true
  );

  const openRouterMissingKey = validateAiProviderConfig({
    provider: 'openrouter',
    model: 'openai/gpt-4o-mini',
    apiKey: '',
  });
  assert.equal(openRouterMissingKey.valid, false);

  const grokValid = validateAiProviderConfig({
    provider: 'grok',
    model: 'grok-3-mini',
    apiKey: 'xai-test-key-1234',
  });
  assert.equal(grokValid.valid, true);

  const zenMissingModel = validateAiProviderConfig({
    provider: 'opencode-zen',
    model: '   ',
    apiKey: 'zen-key-1234',
  });
  assert.equal(zenMissingModel.valid, false);
});

test('validateTtsProviderConfig enforces safe voice IDs and API keys for ElevenLabs and Fish Audio', () => {
  assert.equal(
    validateTtsProviderConfig({
      provider: 'gemini',
      apiKey: '',
      voiceId: '',
      modelId: 'gemini-3.8-flash-lite-tts',
    }).valid,
    true
  );

  const elevenMissingVoice = validateTtsProviderConfig({
    provider: 'elevenlabs',
    apiKey: 'sk_test_1234',
    voiceId: '',
    modelId: 'eleven_turbo_v2_5',
  });
  assert.equal(elevenMissingVoice.valid, false);

  const elevenBadVoiceId = validateTtsProviderConfig({
    provider: 'elevenlabs',
    apiKey: 'sk_test_1234',
    voiceId: '../admin/secret',
    modelId: 'eleven_turbo_v2_5',
  });
  assert.equal(elevenBadVoiceId.valid, false);

  const fishValid = validateTtsProviderConfig({
    provider: 'fish-audio',
    apiKey: 'fish-key-1234',
    voiceId: '7f92f8afb8ec43bf81429cc1c9199cb1',
    modelId: 's1',
  });
  assert.equal(fishValid.valid, true);
});

test('buildScreenContextSummary respects privacy switches and embeds live phone content', () => {
  const ctx = {
    packageName: 'com.instagram.android',
    appName: 'Instagram Reels',
    activityScreen: 'Reels Vertical Player',
    contentCreator: '@kenjinoodles',
    contentTitle: '3AM Shinjuku tonkotsu ramen',
    contentCategory: 'Food',
    audioTrack: 'Tokyo Alley Rain',
    scrollRatePerMin: 5,
    capturedAt: '2026-12-09T23:05:00.000Z',
  };

  const fullSummary = buildScreenContextSummary(ctx, {
    enabled: true,
    readForegroundApp: true,
    readScreenText: true,
    includeVisualSnapshot: false,
    captureIntervalSeconds: 3,
  });
  assert.match(fullSummary, /Instagram Reels/);
  assert.match(fullSummary, /@kenjinoodles/);
  assert.match(fullSummary, /3AM Shinjuku tonkotsu ramen/);

  const disabledSummary = buildScreenContextSummary(ctx, {
    enabled: false,
    readForegroundApp: true,
    readScreenText: true,
    includeVisualSnapshot: false,
    captureIntervalSeconds: 3,
  });
  assert.match(disabledSummary, /paused/i);
});

test('switchAiProvider and switchTtsProvider isolate keys and voice IDs per provider', () => {
  const afterOpenRouter = switchAiProvider(
    { provider: 'openrouter', model: 'anthropic/claude-3.5-haiku', apiKey: 'sk-or-secret' },
    'grok'
  );
  assert.equal(afterOpenRouter.provider, 'grok');
  assert.equal(afterOpenRouter.apiKey, '');
  assert.equal(afterOpenRouter.model, 'grok-3-mini');

  const backToOpenRouter = switchAiProvider(
    { ...afterOpenRouter, apiKey: 'xai-secret' },
    'openrouter'
  );
  assert.equal(backToOpenRouter.apiKey, 'sk-or-secret');
  assert.equal(backToOpenRouter.model, 'anthropic/claude-3.5-haiku');

  const afterEleven = switchTtsProvider(
    {
      provider: 'elevenlabs',
      apiKey: 'el-key',
      voiceId: 'pNInz6obpgDQGcFmaJgB',
      modelId: 'eleven_turbo_v2_5',
    },
    'fish-audio'
  );
  assert.equal(afterEleven.apiKey, '');
  assert.equal(afterEleven.voiceId, '');
  assert.equal(afterEleven.modelId, 's2.1-pro-free');

  const backToEleven = switchTtsProvider(
    { ...afterEleven, apiKey: 'fish-key', voiceId: 'fish_ref_1234' },
    'elevenlabs'
  );
  assert.equal(backToEleven.apiKey, 'el-key');
  assert.equal(backToEleven.voiceId, 'pNInz6obpgDQGcFmaJgB');
});

test('normalizeBackendUrl validates and trims hosted APK server URLs', () => {
  assert.deepEqual(normalizeBackendUrl(''), { valid: true, url: '' });
  assert.deepEqual(normalizeBackendUrl('https://snapout.run.app///'), {
    valid: true,
    url: 'https://snapout.run.app',
  });
  assert.equal(normalizeBackendUrl('javascript:alert(1)').valid, false);
  assert.equal(normalizeBackendUrl('not a url').valid, false);
});

