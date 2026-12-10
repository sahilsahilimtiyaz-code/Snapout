import type {
  AndroidStackPermissions,
  ChallengeMode,
  GuardianState,
  MathProblem,
  MonitoredApp,
  ResolvedChallengeType,
  RoastIntervention,
  UnlockChallenge,
} from '../types';

export const FOCUS_PHRASES: readonly string[] = [
  'My attention is worth more than another clip.',
  'Close the feed and build something real today.',
  'Infinite scroll steals hours I never get back.',
  'Put the phone down and win the next hour.',
];

export function formatDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hours > 0) {
    return `${hours}:${pad(minutes)}:${pad(seconds)}`;
  }
  return `${pad(minutes)}:${pad(seconds)}`;
}

export function formatMinutesReadable(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  if (hours > 0) {
    return `${hours}h ${minutes}m`;
  }
  return `${minutes}m`;
}

export function hasBreachedLimit(
  sessionSeconds: number,
  limitMinutes: number,
  shieldArmed: boolean,
  appEnabled: boolean
): boolean {
  if (!shieldArmed || !appEnabled) {
    return false;
  }
  const thresholdSeconds = Math.max(60, Math.floor(limitMinutes * 60));
  return sessionSeconds >= thresholdSeconds;
}

export function getStackReadiness(permissions: AndroidStackPermissions): {
  readyCount: number;
  totalCount: number;
  allReady: boolean;
} {
  const values = Object.values(permissions);
  const readyCount = values.filter(Boolean).length;
  return {
    readyCount,
    totalCount: values.length,
    allReady: readyCount === values.length,
  };
}

export function computeDailyStats(
  apps: MonitoredApp[],
  dailyBudgetMinutes: number
): {
  totalSecondsToday: number;
  totalLocksToday: number;
  budgetUsedPercent: number;
  remainingSeconds: number;
  overBudget: boolean;
} {
  const totalSecondsToday = apps.reduce((sum, app) => sum + Math.max(0, app.todaySeconds), 0);
  const totalLocksToday = apps.reduce((sum, app) => sum + Math.max(0, app.locksToday), 0);
  const budgetSeconds = Math.max(60, dailyBudgetMinutes * 60);
  const rawPercent = Math.round((totalSecondsToday / budgetSeconds) * 100);
  const remainingSeconds = Math.max(0, budgetSeconds - totalSecondsToday);
  return {
    totalSecondsToday,
    totalLocksToday,
    budgetUsedPercent: Math.min(100, rawPercent),
    remainingSeconds,
    overBudget: totalSecondsToday > budgetSeconds,
  };
}

export function resolveChallengeType(
  mode: ChallengeMode,
  seed: number
): ResolvedChallengeType {
  if (mode !== 'random') {
    return mode;
  }
  const options: ResolvedChallengeType[] = ['math', 'phrase', 'memory'];
  return options[Math.abs(Math.floor(seed)) % options.length];
}

export function generateMathProblems(seed: number, count = 3): MathProblem[] {
  const problems: MathProblem[] = [];
  let state = Math.abs(Math.floor(seed)) + 17;
  const nextInt = (min: number, max: number) => {
    state = (state * 1103515245 + 12345) & 0x7fffffff;
    return min + (state % (max - min + 1));
  };

  for (let i = 0; i < count; i++) {
    const opType = i % 3;
    if (opType === 0) {
      const a = nextInt(18, 69);
      const b = nextInt(14, 49);
      problems.push({ prompt: `${a} + ${b}`, answer: a + b });
    } else if (opType === 1) {
      const a = nextInt(54, 98);
      const b = nextInt(17, 46);
      problems.push({ prompt: `${a} - ${b}`, answer: a - b });
    } else {
      const a = nextInt(6, 13);
      const b = nextInt(4, 9);
      problems.push({ prompt: `${a} × ${b}`, answer: a * b });
    }
  }
  return problems;
}

export function generateMemorySequence(seed: number, length = 4): number[] {
  const result: number[] = [];
  let state = Math.abs(Math.floor(seed)) + 31;
  while (result.length < length) {
    state = (state * 1103515245 + 12345) & 0x7fffffff;
    const cell = state % 9;
    if (result[result.length - 1] !== cell) {
      result.push(cell);
    }
  }
  return result;
}

export function createUnlockChallenge(
  mode: ChallengeMode,
  seed: number
): UnlockChallenge {
  const type = resolveChallengeType(mode, seed);
  if (type === 'math') {
    return {
      type,
      mathProblems: generateMathProblems(seed, 3),
    };
  }
  if (type === 'phrase') {
    const phrase = FOCUS_PHRASES[Math.abs(Math.floor(seed)) % FOCUS_PHRASES.length];
    return {
      type,
      targetPhrase: phrase,
    };
  }
  return {
    type,
    memorySequence: generateMemorySequence(seed, 4),
  };
}

export function validateMathAnswer(input: string, expected: number): boolean {
  const trimmed = input.trim();
  if (!trimmed || !/^-?\d+$/.test(trimmed)) {
    return false;
  }
  return Number(trimmed) === expected;
}

export function validateFocusPhrase(input: string, target: string): {
  valid: boolean;
  reason?: string;
} {
  const normalizedInput = input.trim().replace(/\s+/g, ' ');
  const normalizedTarget = target.trim().replace(/\s+/g, ' ');
  if (!normalizedInput) {
    return { valid: false, reason: 'Type the focus pledge before unlocking.' };
  }
  if (normalizedInput.toLowerCase() !== normalizedTarget.toLowerCase()) {
    return { valid: false, reason: 'Text does not match the focus pledge yet.' };
  }
  return { valid: true };
}

export function validateMemoryStep(
  expectedSequence: number[],
  enteredSoFar: number[],
  nextTile: number
): 'correct_step' | 'completed' | 'wrong' {
  const stepIndex = enteredSoFar.length;
  if (stepIndex >= expectedSequence.length) {
    return 'completed';
  }
  if (expectedSequence[stepIndex] !== nextTile) {
    return 'wrong';
  }
  if (stepIndex + 1 === expectedSequence.length) {
    return 'completed';
  }
  return 'correct_step';
}

export function recordInterventionOutcome(
  state: GuardianState,
  intervention: Omit<RoastIntervention, 'id' | 'timestamp' | 'savedMinutes'>,
  nowIso: string
): GuardianState {
  const savedMinutes = intervention.outcome === 'walked_away' ? 15 : 5;
  const fullEntry: RoastIntervention = {
    ...intervention,
    id: `roast_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
    timestamp: nowIso,
    savedMinutes,
  };

  const updatedApps = state.apps.map((app) =>
    app.id === intervention.appId
      ? {
          ...app,
          todaySeconds: app.todaySeconds + intervention.sessionSeconds,
          locksToday: app.locksToday + 1,
        }
      : app
  );

  return {
    ...state,
    totalMinutesSaved: state.totalMinutesSaved + savedMinutes,
    apps: updatedApps,
    logs: [fullEntry, ...state.logs].slice(0, 30),
  };
}
