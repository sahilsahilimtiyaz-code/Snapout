import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeDailyStats,
  createUnlockChallenge,
  formatDuration,
  formatMinutesReadable,
  getStackReadiness,
  hasBreachedLimit,
  recordInterventionOutcome,
  validateFocusPhrase,
  validateMathAnswer,
  validateMemoryStep,
} from './guardianLogic';
import type { GuardianState } from '../types';

test('formatDuration formats mm:ss and h:mm:ss cleanly', () => {
  assert.equal(formatDuration(0), '00:00');
  assert.equal(formatDuration(65), '01:05');
  assert.equal(formatDuration(600), '10:00');
  assert.equal(formatDuration(3665), '1:01:05');
  assert.equal(formatDuration(-10), '00:00');
});

test('formatMinutesReadable handles under and over an hour', () => {
  assert.equal(formatMinutesReadable(540), '9m');
  assert.equal(formatMinutesReadable(4500), '1h 15m');
});

test('hasBreachedLimit only triggers when armed, enabled, and >= threshold', () => {
  assert.equal(hasBreachedLimit(599, 10, true, true), false);
  assert.equal(hasBreachedLimit(600, 10, true, true), true);
  assert.equal(hasBreachedLimit(720, 10, false, true), false);
  assert.equal(hasBreachedLimit(720, 10, true, false), false);
});

test('getStackReadiness reports accurate Android permission readiness', () => {
  const partial = getStackReadiness({
    accessibilityService: true,
    usageStatsAccess: true,
    systemAlertOverlay: false,
    notifications: true,
    voiceInterruptEngine: true,
  });
  assert.equal(partial.readyCount, 4);
  assert.equal(partial.totalCount, 5);
  assert.equal(partial.allReady, false);

  const full = getStackReadiness({
    accessibilityService: true,
    usageStatsAccess: true,
    systemAlertOverlay: true,
    notifications: true,
    voiceInterruptEngine: true,
  });
  assert.equal(full.allReady, true);
});

test('computeDailyStats calculates totals, remaining budget, and overflow flag', () => {
  const stats = computeDailyStats(
    [
      {
        id: 'reels',
        name: 'Instagram Reels',
        packageName: 'com.instagram.android',
        feedType: 'Reels',
        enabled: true,
        limitMinutes: 10,
        todaySeconds: 1800,
        locksToday: 2,
        accentHex: '#FF4D1C',
      },
      {
        id: 'shorts',
        name: 'YouTube Shorts',
        packageName: 'com.google.android.youtube',
        feedType: 'Shorts',
        enabled: true,
        limitMinutes: 10,
        todaySeconds: 900,
        locksToday: 1,
        accentHex: '#FF2D55',
      },
    ],
    45
  );

  assert.equal(stats.totalSecondsToday, 2700);
  assert.equal(stats.totalLocksToday, 3);
  assert.equal(stats.budgetUsedPercent, 100);
  assert.equal(stats.remainingSeconds, 0);
  assert.equal(stats.overBudget, false);
});

test('challenge generators and validators enforce strict unlock rules', () => {
  const mathChallenge = createUnlockChallenge('math', 42);
  assert.equal(mathChallenge.type, 'math');
  assert.equal(mathChallenge.mathProblems?.length, 3);
  const first = mathChallenge.mathProblems![0];
  assert.equal(validateMathAnswer(String(first.answer), first.answer), true);
  assert.equal(validateMathAnswer('wrong', first.answer), false);
  assert.equal(validateMathAnswer('', first.answer), false);

  const phraseChallenge = createUnlockChallenge('phrase', 1);
  assert.equal(phraseChallenge.type, 'phrase');
  const target = phraseChallenge.targetPhrase!;
  assert.equal(validateFocusPhrase('', target).valid, false);
  assert.equal(validateFocusPhrase('close enough', target).valid, false);
  assert.equal(validateFocusPhrase(target.toUpperCase(), target).valid, true);

  const memoryChallenge = createUnlockChallenge('memory', 9);
  assert.equal(memoryChallenge.type, 'memory');
  const seq = memoryChallenge.memorySequence!;
  assert.equal(seq.length, 4);
  assert.equal(validateMemoryStep(seq, [], seq[0]), 'correct_step');
  assert.equal(validateMemoryStep(seq, [], (seq[0] + 1) % 9), 'wrong');
  assert.equal(validateMemoryStep(seq, seq.slice(0, 3), seq[3]), 'completed');
});

test('recordInterventionOutcome appends roast log and updates app metrics', () => {
  const initialState: GuardianState = {
    shieldArmed: true,
    dailyBudgetMinutes: 45,
    personaId: 'drill',
    intensity: 'savage',
    challengeMode: 'math',
    autoSpeakVoice: true,
    fallbackToEngineVoice: true,
    streakDays: 6,
    totalMinutesSaved: 120,
    permissions: {
      accessibilityService: true,
      usageStatsAccess: true,
      systemAlertOverlay: true,
      notifications: true,
      voiceInterruptEngine: true,
    },
    aiConfig: {
      provider: 'google',
      model: 'gemini-4-hydrogen',
      apiKey: '',
    },
    ttsConfig: {
      provider: 'gemini',
      apiKey: '',
      voiceId: '',
      modelId: 'gemini-3.8-flash-lite-tts',
    },
    screenAwareness: {
      enabled: true,
      readForegroundApp: true,
      readScreenText: true,
      includeVisualSnapshot: true,
      captureIntervalSeconds: 3,
    },
    autoDetect: {
      enabled: true,
      timerStrategy: 'smart',
      shortFormMinutes: 5,
      generalAppMinutes: 10,
      whitelistedPackages: [],
    },
    theme: {
      preset: 'ember',
      customBase: 'dark',
      customAccent: '#8B5CF6',
      customCanvas: '#0D0A18',
    },
    backendUrl: '',
    displayFitMode: 'auto',
    apps: [
      {
        id: 'reels',
        name: 'Instagram Reels',
        packageName: 'com.instagram.android',
        feedType: 'Reels',
        enabled: true,
        limitMinutes: 10,
        todaySeconds: 600,
        locksToday: 1,
        accentHex: '#FF4D1C',
      },
    ],
    logs: [],
  };

  const next = recordInterventionOutcome(
    initialState,
    {
      appId: 'reels',
      appName: 'Instagram Reels',
      sessionSeconds: 612,
      totalDailySeconds: 1212,
      reelsWatched: 24,
      personaId: 'drill',
      intensity: 'savage',
      roastText: 'Drop the phone and do something productive.',
      challengeType: 'math',
      outcome: 'walked_away',
    },
    '2026-12-09T23:00:00.000Z'
  );

  assert.equal(next.logs.length, 1);
  assert.equal(next.totalMinutesSaved, 135);
  assert.equal(next.apps[0].locksToday, 2);
  assert.equal(next.apps[0].todaySeconds, 1212);
});
