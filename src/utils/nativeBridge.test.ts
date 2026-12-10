import assert from 'node:assert/strict';
import test from 'node:test';
import { INITIAL_GUARDIAN_STATE } from '../data/seedData';
import { computeViewportFit } from './viewportFit';
import {
  getMissingPermissionKeys,
  serializeNativeGuardianConfig,
} from './nativeBridge';

test('computeViewportFit scales cleanly across compact, standard, large phones, and desktop', () => {
  const compact = computeViewportFit(360, 740, 'auto');
  assert.equal(compact.tier, 'compact-phone');
  assert.equal(compact.isMobile, true);
  assert.equal(compact.isCompact, true);
  assert.equal(compact.rootFontPx, 15);
  assert.ok(compact.simulatorHeightPx >= 420 && compact.simulatorHeightPx <= 640);

  const tiny = computeViewportFit(320, 640, 'auto');
  assert.equal(tiny.tier, 'compact-phone');
  assert.equal(tiny.rootFontPx, 14);

  const standard = computeViewportFit(390, 844, 'auto');
  assert.equal(standard.tier, 'standard-phone');
  assert.equal(standard.isMobile, true);
  assert.equal(standard.rootFontPx, 15.5);

  const large = computeViewportFit(430, 932, 'auto');
  assert.equal(large.tier, 'large-phone');
  assert.equal(large.isMobile, true);
  assert.equal(large.rootFontPx, 16);

  const desktop = computeViewportFit(1440, 900, 'auto');
  assert.equal(desktop.tier, 'desktop');
  assert.equal(desktop.isMobile, false);
  assert.equal(desktop.rootFontPx, 16);
});

test('computeViewportFit respects compact and comfort display density overrides', () => {
  const standardCompact = computeViewportFit(390, 844, 'compact');
  assert.equal(standardCompact.isCompact, true);
  assert.equal(standardCompact.rootFontPx, 14.5);

  const standardComfort = computeViewportFit(390, 844, 'comfort');
  assert.equal(standardComfort.rootFontPx, 16.25);
});

test('getMissingPermissionKeys requires all 5 permissions on Android APK and only browser-supported ones on web', () => {
  const noneGranted = {
    accessibilityService: false,
    usageStatsAccess: false,
    systemAlertOverlay: false,
    notifications: false,
    voiceInterruptEngine: false,
  };

  const androidMissing = getMissingPermissionKeys(noneGranted, 'android-apk');
  assert.equal(androidMissing.length, 5);
  assert.ok(androidMissing.includes('accessibilityService'));
  assert.ok(androidMissing.includes('systemAlertOverlay'));
  assert.ok(androidMissing.includes('usageStatsAccess'));
  assert.ok(androidMissing.includes('notifications'));
  assert.ok(androidMissing.includes('voiceInterruptEngine'));

  const webMissing = getMissingPermissionKeys(noneGranted, 'web-browser');
  assert.deepEqual(webMissing, ['notifications', 'voiceInterruptEngine']);

  const allGranted = {
    accessibilityService: true,
    usageStatsAccess: true,
    systemAlertOverlay: true,
    notifications: true,
    voiceInterruptEngine: true,
  };
  assert.equal(getMissingPermissionKeys(allGranted, 'android-apk').length, 0);
});

test('serializeNativeGuardianConfig packages per-app limits and AI/TTS keys for Android AccessibilityService', () => {
  const customState = {
    ...INITIAL_GUARDIAN_STATE,
    shieldArmed: true,
    fallbackToEngineVoice: true,
    apps: INITIAL_GUARDIAN_STATE.apps.map((app) =>
      app.id === 'shorts' ? { ...app, limitMinutes: 2, enabled: true } : app
    ),
    aiConfig: {
      provider: 'openrouter' as const,
      model: 'openai/gpt-4o-mini',
      apiKey: 'sk-or-test-key',
    },
    ttsConfig: {
      provider: 'fish-audio' as const,
      apiKey: 'fish-key-123',
      voiceId: 'voice-id-999',
      modelId: 's2.1-pro-free',
    },
  };

  const parsed = JSON.parse(serializeNativeGuardianConfig(customState));
  assert.equal(parsed.shieldArmed, true);
  assert.equal(parsed.fallbackToEngineVoice, true);
  assert.equal(parsed.aiConfig.provider, 'openrouter');
  assert.equal(parsed.aiConfig.apiKey, 'sk-or-test-key');
  assert.equal(parsed.ttsConfig.modelId, 's2.1-pro-free');

  const yt = parsed.apps.find((a: { packageName: string }) => a.packageName === 'com.google.android.youtube');
  assert.ok(yt);
  assert.equal(yt.limitMinutes, 2);
  assert.equal(yt.enabled, true);
});
