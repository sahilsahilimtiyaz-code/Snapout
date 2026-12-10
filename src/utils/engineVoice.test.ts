import test from 'node:test';
import assert from 'node:assert/strict';
import { getPersonaProsody, rankBrowserSpeechVoice } from './engineVoice';
import { TTS_PROVIDER_CATALOG } from './providerConfig';

test('rankBrowserSpeechVoice ranks Neural/Natural/Enhanced studio voices far above robotic voices', () => {
  const neuralMale = rankBrowserSpeechVoice(
    { name: 'Microsoft Guy Online (Natural) - English (United States)', lang: 'en-US', localService: false },
    'drill'
  );
  const roboticLegacy = rankBrowserSpeechVoice(
    { name: 'eSpeak en-us compact', lang: 'en-US', localService: true },
    'drill'
  );
  const noveltyVoice = rankBrowserSpeechVoice(
    { name: 'Zarvox', lang: 'en-US', localService: true },
    'drill'
  );

  assert.ok(neuralMale > roboticLegacy + 200);
  assert.ok(neuralMale > noveltyVoice + 200);
});

test('getPersonaProsody provides distinct studio tuning per persona', () => {
  const drill = getPersonaProsody('drill');
  const stoic = getPersonaProsody('stoic');
  const mom = getPersonaProsody('mom');

  assert.ok(drill.rate > stoic.rate);
  assert.ok(mom.pitch > stoic.pitch);
});

test('TTS catalog includes free SnapOut Pro Engine and defaults Fish Audio to s2.1-pro-free', () => {
  const engine = TTS_PROVIDER_CATALOG.find((p) => p.id === 'snapout-engine');
  const fish = TTS_PROVIDER_CATALOG.find((p) => p.id === 'fish-audio');

  assert.ok(engine);
  assert.equal(engine.requiresKey, false);
  assert.ok(fish);
  assert.equal(fish.defaultModelId, 's2.1-pro-free');
  assert.ok(fish.suggestedModels?.includes('s2.1-pro-free'));
});
