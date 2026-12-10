export type NavTab = 'shield' | 'simulator' | 'voice' | 'log' | 'settings';

export type RoastPersonaId = 'drill' | 'mom' | 'bestie' | 'stoic';

export type RoastIntensity = 'mild' | 'savage' | 'nuclear';

export type ChallengeMode = 'math' | 'phrase' | 'memory' | 'random';

export type ResolvedChallengeType = 'math' | 'phrase' | 'memory';

export type AiProviderId = 'google' | 'openrouter' | 'grok' | 'opencode-zen';

export type TtsProviderId = 'snapout-engine' | 'gemini' | 'elevenlabs' | 'fish-audio';

export interface AiProviderSettings {
  provider: AiProviderId;
  model: string;
  apiKey: string;
  keysByProvider?: Partial<Record<AiProviderId, string>>;
  modelsByProvider?: Partial<Record<AiProviderId, string>>;
}

export interface TtsProviderSettings {
  provider: TtsProviderId;
  apiKey: string;
  voiceId: string;
  modelId: string;
  keysByProvider?: Partial<Record<TtsProviderId, string>>;
  voiceIdsByProvider?: Partial<Record<TtsProviderId, string>>;
  modelIdsByProvider?: Partial<Record<TtsProviderId, string>>;
}

export interface ScreenAwarenessSettings {
  enabled: boolean;
  readForegroundApp: boolean;
  readScreenText: boolean;
  includeVisualSnapshot: boolean;
  captureIntervalSeconds: number;
}

export interface LivePhoneContext {
  packageName: string;
  appName: string;
  activityScreen: string;
  contentCreator: string;
  contentTitle: string;
  contentCategory: string;
  audioTrack: string;
  scrollRatePerMin: number;
  capturedAt: string;
  snapshotDataUrl?: string;
}

export interface MonitoredApp {
  id: string;
  name: string;
  packageName: string;
  feedType: string;
  enabled: boolean;
  limitMinutes: number;
  todaySeconds: number;
  locksToday: number;
  accentHex: string;
}

export type DisplayFitMode = 'auto' | 'compact' | 'comfort';

export type AutoTimerStrategy = 'smart' | '5m' | '10m' | 'custom';

export type DetectedAppCategory =
  | 'short-form'
  | 'social'
  | 'video'
  | 'game'
  | 'browser'
  | 'general';

export interface AutoDetectSettings {
  enabled: boolean;
  timerStrategy: AutoTimerStrategy;
  shortFormMinutes: number;
  generalAppMinutes: number;
  whitelistedPackages: string[];
}

export interface DetectedAppRecord {
  packageName: string;
  appName: string;
  category: DetectedAppCategory;
  assignedLimitMinutes: number;
  sessionSeconds: number;
  todaySeconds: number;
  lastSeenMs: number;
}

export type ThemePresetId =
  | 'ember'
  | 'github'
  | 'violet'
  | 'white'
  | 'blue'
  | 'pink'
  | 'purple'
  | 'green'
  | 'skyblue'
  | 'telegram'
  | 'youtube'
  | 'custom';

export interface ThemeSettings {
  preset: ThemePresetId;
  customBase: 'dark' | 'light';
  customAccent: string;
  customCanvas: string;
}

export interface AndroidStackPermissions {
  accessibilityService: boolean;
  usageStatsAccess: boolean;
  systemAlertOverlay: boolean;
  notifications: boolean;
  voiceInterruptEngine: boolean;
}

export interface RoastPersonaConfig {
  id: RoastPersonaId;
  name: string;
  role: string;
  voiceName: 'Fenrir' | 'Kore' | 'Puck' | 'Charon';
  voiceStyle: string;
  sampleQuote: string;
  description: string;
}

export interface RoastIntervention {
  id: string;
  timestamp: string;
  appId: string;
  appName: string;
  sessionSeconds: number;
  totalDailySeconds: number;
  reelsWatched: number;
  personaId: RoastPersonaId;
  intensity: RoastIntensity;
  roastText: string;
  challengeType: ResolvedChallengeType;
  outcome: 'walked_away' | 'unlocked';
  savedMinutes: number;
  aiProviderUsed?: AiProviderId;
  ttsProviderUsed?: TtsProviderId;
  detectedActivity?: string;
}

export interface MathProblem {
  prompt: string;
  answer: number;
}

export interface UnlockChallenge {
  type: ResolvedChallengeType;
  mathProblems?: MathProblem[];
  targetPhrase?: string;
  memorySequence?: number[];
}

export interface ReelItem {
  id: string;
  appId: string;
  creator: string;
  handle: string;
  caption: string;
  audioTitle: string;
  likes: string;
  comments: string;
  durationSec: number;
  imageUrl: string;
  imageAlt: string;
  category: string;
}

export interface GuardianState {
  shieldArmed: boolean;
  dailyBudgetMinutes: number;
  personaId: RoastPersonaId;
  intensity: RoastIntensity;
  challengeMode: ChallengeMode;
  autoSpeakVoice: boolean;
  fallbackToEngineVoice: boolean;
  streakDays: number;
  totalMinutesSaved: number;
  permissions: AndroidStackPermissions;
  aiConfig: AiProviderSettings;
  ttsConfig: TtsProviderSettings;
  screenAwareness: ScreenAwarenessSettings;
  autoDetect: AutoDetectSettings;
  theme: ThemeSettings;
  backendUrl: string;
  displayFitMode: DisplayFitMode;
  apps: MonitoredApp[];
  logs: RoastIntervention[];
}
