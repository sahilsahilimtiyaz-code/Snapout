import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  isSystemExcludedPackage,
  detectAppCategory,
  resolveAutoTimerMinutes,
  classifyAppAndTimer,
} from './appClassifier';
import type { AutoDetectSettings, MonitoredApp } from '../types';

const defaultAutoDetect: AutoDetectSettings = {
  enabled: true,
  timerStrategy: 'smart',
  shortFormMinutes: 5,
  generalAppMinutes: 10,
  whitelistedPackages: [],
};

const manualApps: MonitoredApp[] = [
  {
    id: 'instagram',
    name: 'Instagram',
    packageName: 'com.instagram.android',
    feedType: 'Reels',
    enabled: true,
    limitMinutes: 7,
    todaySeconds: 0,
    locksToday: 0,
    accentHex: '#E1306C',
  },
  {
    id: 'snapchat',
    name: 'Snapchat',
    packageName: 'com.snapchat.android',
    feedType: 'Spotlight',
    enabled: false,
    limitMinutes: 5,
    todaySeconds: 0,
    locksToday: 0,
    accentHex: '#FFFC00',
  },
];

describe('appClassifier', () => {
  it('excludes core Android system utilities, launchers, dialers, keyboards, and SnapOut', () => {
    assert.equal(isSystemExcludedPackage('com.snapout.guardian'), true);
    assert.equal(isSystemExcludedPackage('com.android.systemui'), true);
    assert.equal(isSystemExcludedPackage('com.android.settings'), true);
    assert.equal(isSystemExcludedPackage('com.google.android.dialer'), true);
    assert.equal(isSystemExcludedPackage('com.sec.android.app.launcher'), true);
    assert.equal(isSystemExcludedPackage('com.google.android.inputmethod.latin'), true);
    assert.equal(isSystemExcludedPackage('com.google.android.GoogleCamera'), true);
    assert.equal(isSystemExcludedPackage('com.android.emergency'), true);
    assert.equal(isSystemExcludedPackage(''), true);

    assert.equal(isSystemExcludedPackage('org.telegram.messenger'), false);
    assert.equal(isSystemExcludedPackage('com.google.android.youtube'), false);
    assert.equal(isSystemExcludedPackage('com.instagram.android'), false);
  });

  it('classifies short-form apps, YouTube Shorts vs long-form, social, browsers, games, and general apps', () => {
    assert.equal(detectAppCategory('com.instagram.android'), 'short-form');
    assert.equal(detectAppCategory('com.zhiliaoapp.musically'), 'short-form');
    assert.equal(detectAppCategory('com.google.android.youtube'), 'video');
    assert.equal(
      detectAppCategory('com.google.android.youtube', 'video', 'YouTube Shorts Swipe Up'),
      'short-form'
    );
    assert.equal(detectAppCategory('org.telegram.messenger'), 'social');
    assert.equal(detectAppCategory('com.android.chrome'), 'browser');
    assert.equal(detectAppCategory('com.supercell.clashroyale'), 'game');
    assert.equal(detectAppCategory('com.example.customgame', 'game'), 'game');
    assert.equal(detectAppCategory('com.example.notesapp'), 'general');
  });

  it('resolves smart (5m/10m), 5m all, 10m all, and custom strategies correctly', () => {
    assert.equal(resolveAutoTimerMinutes('short-form', defaultAutoDetect), 5);
    assert.equal(resolveAutoTimerMinutes('video', defaultAutoDetect), 10);
    assert.equal(resolveAutoTimerMinutes('social', defaultAutoDetect), 10);
    assert.equal(resolveAutoTimerMinutes('game', defaultAutoDetect), 10);
    assert.equal(resolveAutoTimerMinutes('general', defaultAutoDetect), 10);

    assert.equal(
      resolveAutoTimerMinutes('video', { ...defaultAutoDetect, timerStrategy: '5m' }),
      5
    );
    assert.equal(
      resolveAutoTimerMinutes('short-form', { ...defaultAutoDetect, timerStrategy: '10m' }),
      10
    );
    assert.equal(
      resolveAutoTimerMinutes('short-form', {
        ...defaultAutoDetect,
        timerStrategy: 'custom',
        shortFormMinutes: 3,
        generalAppMinutes: 15,
      }),
      3
    );
    assert.equal(
      resolveAutoTimerMinutes('browser', {
        ...defaultAutoDetect,
        timerStrategy: 'custom',
        shortFormMinutes: 3,
        generalAppMinutes: 15,
      }),
      15
    );
  });

  it('respects system exclusions, user whitelist, manual overrides, and auto-detect toggle', () => {
    const sys = classifyAppAndTimer({
      packageName: 'com.android.settings',
      appName: 'Settings',
      autoDetect: defaultAutoDetect,
      manualApps,
    });
    assert.equal(sys.shouldGuard, false);
    assert.equal(sys.assignedLimitMinutes, 0);

    const whitelisted = classifyAppAndTimer({
      packageName: 'org.telegram.messenger',
      appName: 'Telegram',
      autoDetect: {
        ...defaultAutoDetect,
        whitelistedPackages: ['org.telegram.messenger'],
      },
      manualApps,
    });
    assert.equal(whitelisted.shouldGuard, false);
    assert.equal(whitelisted.assignedLimitMinutes, 0);

    // Enabled manual rule overrides auto-detect duration
    const manualOverride = classifyAppAndTimer({
      packageName: 'com.instagram.android',
      appName: 'Instagram',
      autoDetect: defaultAutoDetect,
      manualApps,
    });
    assert.equal(manualOverride.shouldGuard, true);
    assert.equal(manualOverride.assignedLimitMinutes, 7);

    // Unknown/unlisted foreground app gets automatically guarded with 10m under smart mode
    const autoGeneral = classifyAppAndTimer({
      packageName: 'org.telegram.messenger',
      appName: 'Telegram',
      autoDetect: defaultAutoDetect,
      manualApps,
    });
    assert.equal(autoGeneral.shouldGuard, true);
    assert.equal(autoGeneral.assignedLimitMinutes, 10);
    assert.equal(autoGeneral.category, 'social');

    // YouTube Shorts dynamically tightens to 5m
    const autoShorts = classifyAppAndTimer({
      packageName: 'com.google.android.youtube',
      appName: 'YouTube',
      visibleScreenText: 'Shorts Subscribe',
      autoDetect: defaultAutoDetect,
      manualApps,
    });
    assert.equal(autoShorts.shouldGuard, true);
    assert.equal(autoShorts.assignedLimitMinutes, 5);
    assert.equal(autoShorts.category, 'short-form');

    // When auto-detect is disabled, unlisted apps are not guarded
    const disabled = classifyAppAndTimer({
      packageName: 'org.telegram.messenger',
      appName: 'Telegram',
      autoDetect: { ...defaultAutoDetect, enabled: false },
      manualApps,
    });
    assert.equal(disabled.shouldGuard, false);
  });
});
