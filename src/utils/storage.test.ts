import test from 'node:test';
import assert from 'node:assert/strict';
import { INITIAL_GUARDIAN_STATE } from '../data/seedData';
import {
  extractSecretsFromState,
  mergeNativeSecretsIntoState,
  parseSecretsPayload,
  serializeSecretsPayload,
} from './storage';

test('serializeSecretsPayload captures active AI key, TTS key, and Voice ID per provider', () => {
  const modified = {
    ...INITIAL_GUARDIAN_STATE,
    aiConfig: {
      ...INITIAL_GUARDIAN_STATE.aiConfig,
      provider: 'openrouter' as const,
      apiKey: 'sk-or-v1-test-key-123',
      model: 'openai/gpt-4o-mini',
      keysByProvider: { grok: 'xai-saved-key' },
    },
    ttsConfig: {
      ...INITIAL_GUARDIAN_STATE.ttsConfig,
      provider: 'elevenlabs' as const,
      apiKey: 'sk_eleven_999',
      voiceId: 'EXAVITQu4vr4xnSDxMaL',
      modelId: 'eleven_flash_v2_5',
      keysByProvider: { 'fish-audio': 'fish-key-777' },
      voiceIdsByProvider: { 'fish-audio': 'fish-ref-abc' },
    },
  };

  const json = serializeSecretsPayload(modified);
  const parsed = parseSecretsPayload(json);

  assert.equal(parsed.aiKeysByProvider.openrouter, 'sk-or-v1-test-key-123');
  assert.equal(parsed.aiKeysByProvider.grok, 'xai-saved-key');
  assert.equal(parsed.ttsKeysByProvider.elevenlabs, 'sk_eleven_999');
  assert.equal(parsed.ttsKeysByProvider['fish-audio'], 'fish-key-777');
  assert.equal(parsed.voiceIdsByProvider?.elevenlabs, 'EXAVITQu4vr4xnSDxMaL');
  assert.equal(parsed.voiceIdsByProvider?.['fish-audio'], 'fish-ref-abc');
});

test('mergeNativeSecretsIntoState restores Android SharedPreferences keys without clobbering active edits', () => {
  const nativePayload = JSON.stringify({
    aiKeysByProvider: {
      openrouter: 'sk-or-from-android-prefs',
      grok: 'xai-from-android-prefs',
    },
    ttsKeysByProvider: {
      elevenlabs: 'sk_el_from_prefs',
      'fish-audio': 'fish_from_prefs',
    },
    voiceIdsByProvider: {
      elevenlabs: 'pNInz6obpgDQGcFmaJgB',
      'fish-audio': 'fish_voice_ref_01',
    },
  });

  // Case 1: Empty active fields get hydrated from native Android prefs
  const hydrated = mergeNativeSecretsIntoState(
    {
      ...INITIAL_GUARDIAN_STATE,
      aiConfig: {
        ...INITIAL_GUARDIAN_STATE.aiConfig,
        provider: 'openrouter',
        apiKey: '',
      },
      ttsConfig: {
        ...INITIAL_GUARDIAN_STATE.ttsConfig,
        provider: 'elevenlabs',
        apiKey: '',
        voiceId: '',
      },
    },
    nativePayload
  );

  assert.equal(hydrated.aiConfig.apiKey, 'sk-or-from-android-prefs');
  assert.equal(hydrated.aiConfig.keysByProvider?.grok, 'xai-from-android-prefs');
  assert.equal(hydrated.ttsConfig.apiKey, 'sk_el_from_prefs');
  assert.equal(hydrated.ttsConfig.voiceId, 'pNInz6obpgDQGcFmaJgB');
  assert.equal(hydrated.ttsConfig.voiceIdsByProvider?.['fish-audio'], 'fish_voice_ref_01');

  // Case 2: Newly pasted active value is NOT overwritten by older native payload
  const preserved = mergeNativeSecretsIntoState(
    {
      ...INITIAL_GUARDIAN_STATE,
      aiConfig: {
        ...INITIAL_GUARDIAN_STATE.aiConfig,
        provider: 'openrouter',
        apiKey: 'sk-or-freshly-pasted',
      },
    },
    nativePayload
  );

  assert.equal(preserved.aiConfig.apiKey, 'sk-or-freshly-pasted');
  assert.equal(extractSecretsFromState(preserved).aiKeysByProvider.openrouter, 'sk-or-freshly-pasted');
});
