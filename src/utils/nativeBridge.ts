import type {
  AndroidStackPermissions,
  DetectedAppCategory,
  DetectedAppRecord,
  GuardianState,
} from '../types';
import { resolveThemeTokens, type ThemePaletteTokens } from './themeEngine';

export type PermissionKey = keyof AndroidStackPermissions;

export type PermissionEnvironment = 'android-apk' | 'web-browser';

export interface PermissionMeta {
  key: PermissionKey;
  title: string;
  shortTitle: string;
  detail: string;
  androidActionLabel: string;
  webActionLabel: string;
  androidOnly: boolean;
}

export const PERMISSION_ORDER: PermissionKey[] = [
  'notifications',
  'voiceInterruptEngine',
  'systemAlertOverlay',
  'usageStatsAccess',
  'accessibilityService',
];

export const PERMISSION_CATALOG: PermissionMeta[] = [
  {
    key: 'accessibilityService',
    title: 'Accessibility Service',
    shortTitle: 'Accessibility',
    detail: 'Reads active Reels, Shorts, and TikTok feeds so the AI sees what you are scrolling.',
    androidActionLabel: 'Enable in Android Accessibility',
    webActionLabel: 'Android APK Required',
    androidOnly: true,
  },
  {
    key: 'systemAlertOverlay',
    title: 'Display Over Other Apps',
    shortTitle: 'App Overlay',
    detail: 'Draws the full-screen lock sheet directly over Instagram, YouTube, or TikTok.',
    androidActionLabel: 'Allow Overlay in Settings',
    webActionLabel: 'Android APK Required',
    androidOnly: true,
  },
  {
    key: 'usageStatsAccess',
    title: 'Usage Stats Access',
    shortTitle: 'Usage Access',
    detail: 'Reads live daily screen-time minutes from Android to fuel accurate AI roasts.',
    androidActionLabel: 'Allow Usage Access',
    webActionLabel: 'Android APK Required',
    androidOnly: true,
  },
  {
    key: 'notifications',
    title: 'Notifications & Alerts',
    shortTitle: 'Notifications',
    detail: 'Keeps the foreground guardian active and alerts you before your 10-minute breach.',
    androidActionLabel: 'Allow Notifications',
    webActionLabel: 'Allow Browser Alerts',
    androidOnly: false,
  },
  {
    key: 'voiceInterruptEngine',
    title: 'Voice & Audio Interrupt',
    shortTitle: 'Voice & Audio',
    detail: 'Allows SnapOut to interrupt media audio and speak your live AI roast out loud.',
    androidActionLabel: 'Allow Audio & Mic',
    webActionLabel: 'Allow Audio Access',
    androidOnly: false,
  },
];

interface CapacitorSnapOutPlugin {
  getPermissionStatus: () => Promise<{
    environment?: string;
    accessibilityService?: boolean;
    usageStatsAccess?: boolean;
    systemAlertOverlay?: boolean;
    notifications?: boolean;
    voiceInterruptEngine?: boolean;
    batteryOptimizationExempt?: boolean;
  }>;
  requestRuntimePermissions: () => Promise<{ requestedCount?: number }>;
  requestPermission: (opts: { permission: string }) => Promise<{ launched?: boolean }>;
  getLiveForegroundContext: () => Promise<{
    serviceConnected?: boolean;
    packageName?: string;
    activeAppName?: string;
    activeCategory?: string;
    activeLimitMinutes?: number;
    remainingSeconds?: number;
    activityClass?: string;
    visibleText?: string;
    sessionSeconds?: number;
    detectedAppsJson?: string;
    todayUsageSecondsByPackage?: Record<string, number>;
  }>;
  setNativeThemeColors?: (opts: {
    statusBarColor: string;
    navBarColor: string;
    isLight: boolean;
  }) => Promise<{ applied?: boolean }>;
  saveProviderSecrets?: (opts: { payload: string }) => Promise<{ saved?: boolean }>;
  loadProviderSecrets?: () => Promise<{ payload?: string }>;
  getClipboardText?: () => Promise<{ text?: string }>;
  nativeHttpRequest?: (opts: {
    url: string;
    method?: string;
    headers?: Record<string, string>;
    body?: string;
    responseType?: 'text' | 'base64';
  }) => Promise<{
    status: number;
    ok: boolean;
    contentType: string;
    byteLength: number;
    body?: string;
    bodyBase64?: string;
  }>;
  playAudioBase64?: (opts: {
    base64: string;
    mimeType: string;
  }) => Promise<{ played: boolean; durationMs?: number }>;
  stopNativeAudio?: () => Promise<{ stopped: boolean }>;
  speakEngineVoice?: (opts: {
    text: string;
    personaId: string;
    rate?: number;
    pitch?: number;
  }) => Promise<{ spoken: boolean; voiceName?: string; estimatedDurationMs?: number }>;
  syncGuardianConfig?: (opts: { configJson: string }) => Promise<{ synced?: boolean }>;
  armQuickNativeTestLock?: (opts: {
    packageName: string;
    delaySeconds: number;
  }) => Promise<{ armed?: boolean; packageName?: string; delaySeconds?: number }>;
  showNativeLockOverlay?: (opts: {
    appName: string;
    packageName: string;
    sessionSeconds: number;
    totalDailySeconds: number;
    visibleScreenText?: string;
  }) => Promise<{ shown?: boolean }>;
  dismissNativeLockOverlay?: () => Promise<{ dismissed?: boolean }>;
}

interface CapacitorGlobal {
  isNativePlatform?: () => boolean;
  getPlatform?: () => string;
  Plugins?: {
    SnapOutGuardian?: CapacitorSnapOutPlugin;
  };
}

function getNativePlugin(): CapacitorSnapOutPlugin | null {
  if (typeof window === 'undefined') return null;
  const cap = (window as unknown as { Capacitor?: CapacitorGlobal }).Capacitor;
  return cap?.Plugins?.SnapOutGuardian ?? null;
}

export function detectPermissionEnvironment(): PermissionEnvironment {
  if (typeof window === 'undefined') return 'web-browser';
  const cap = (window as unknown as { Capacitor?: CapacitorGlobal }).Capacitor;
  if (cap?.Plugins?.SnapOutGuardian) {
    return 'android-apk';
  }
  if (cap?.isNativePlatform?.() && cap?.getPlatform?.() === 'android') {
    return 'android-apk';
  }
  return 'web-browser';
}

export interface RealPermissionSnapshot {
  environment: PermissionEnvironment;
  permissions: AndroidStackPermissions;
  missingKeys: PermissionKey[];
  allGranted: boolean;
}

export function getMissingPermissionKeys(
  permissions: AndroidStackPermissions,
  environment: PermissionEnvironment
): PermissionKey[] {
  return PERMISSION_ORDER.filter((key) => {
    const meta = PERMISSION_CATALOG.find((item) => item.key === key);
    if (environment === 'web-browser' && meta?.androidOnly) {
      return false;
    }
    return !permissions[key];
  });
}

export async function queryRealPermissions(): Promise<RealPermissionSnapshot> {
  const plugin = getNativePlugin();

  if (plugin) {
    try {
      const native = await plugin.getPermissionStatus();
      const permissions: AndroidStackPermissions = {
        accessibilityService: Boolean(native.accessibilityService),
        usageStatsAccess: Boolean(native.usageStatsAccess),
        systemAlertOverlay: Boolean(native.systemAlertOverlay),
        notifications: Boolean(native.notifications),
        voiceInterruptEngine: Boolean(native.voiceInterruptEngine),
      };
      const missingKeys = getMissingPermissionKeys(permissions, 'android-apk');
      return {
        environment: 'android-apk',
        permissions,
        missingKeys,
        allGranted: missingKeys.length === 0,
      };
    } catch {
      // Fall through to honest denied state if native bridge failed
    }
  }

  // Real Web Browser permission queries (never fake Android system permissions as granted)
  let notificationsGranted = false;
  if (typeof window !== 'undefined' && 'Notification' in window) {
    notificationsGranted = window.Notification.permission === 'granted';
  }

  let audioGranted = false;
  if (typeof navigator !== 'undefined' && navigator.permissions?.query) {
    try {
      const micStatus = await navigator.permissions.query({
        name: 'microphone' as PermissionName,
      });
      audioGranted = micStatus.state === 'granted';
    } catch {
      audioGranted = false;
    }
  }

  const permissions: AndroidStackPermissions = {
    accessibilityService: false,
    usageStatsAccess: false,
    systemAlertOverlay: false,
    notifications: notificationsGranted,
    voiceInterruptEngine: audioGranted,
  };

  const missingKeys = getMissingPermissionKeys(permissions, 'web-browser');
  return {
    environment: 'web-browser',
    permissions,
    missingKeys,
    allGranted: missingKeys.length === 0,
  };
}

export async function requestRealPermission(
  key: PermissionKey
): Promise<{ granted: boolean; message: string; snapshot: RealPermissionSnapshot }> {
  const plugin = getNativePlugin();

  if (plugin) {
    await plugin.requestPermission({ permission: key });
    // Give Android runtime dialog / intent a moment; App resume listener will also re-sync
    await new Promise((resolve) => window.setTimeout(resolve, 350));
    const snapshot = await queryRealPermissions();
    const meta = PERMISSION_CATALOG.find((p) => p.key === key);
    return {
      granted: snapshot.permissions[key],
      message: snapshot.permissions[key]
        ? `${meta?.title ?? key} granted.`
        : `Complete "${meta?.title ?? key}" in the Android system screen, then return to SnapOut.`,
      snapshot,
    };
  }

  // Real browser permission prompts
  if (key === 'notifications') {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      try {
        const res = await window.Notification.requestPermission();
        const snapshot = await queryRealPermissions();
        return {
          granted: res === 'granted',
          message:
            res === 'granted'
              ? 'Browser notifications granted.'
              : 'Notification permission was blocked or dismissed by the browser.',
          snapshot,
        };
      } catch {
        const snapshot = await queryRealPermissions();
        return {
          granted: false,
          message: 'Browser blocked notification permission request in this context.',
          snapshot,
        };
      }
    }
  }

  if (key === 'voiceInterruptEngine') {
    if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        stream.getTracks().forEach((t) => t.stop());
        const snapshot = await queryRealPermissions();
        return {
          granted: true,
          message: 'Audio & microphone permission granted by browser.',
          snapshot: {
            ...snapshot,
            permissions: {
              ...snapshot.permissions,
              voiceInterruptEngine: true,
            },
          },
        };
      } catch {
        const snapshot = await queryRealPermissions();
        return {
          granted: false,
          message: 'Microphone/audio permission was declined or unavailable in this preview frame.',
          snapshot,
        };
      }
    }
  }

  const snapshot = await queryRealPermissions();
  const meta = PERMISSION_CATALOG.find((p) => p.key === key);
  return {
    granted: false,
    message: `${meta?.title ?? key} requires the installed Android APK. Push to GitHub to download SnapOut-latest.apk and grant it natively on Android.`,
    snapshot,
  };
}

export async function requestAllRuntimePermissions(): Promise<{
  snapshot: RealPermissionSnapshot;
  message: string;
}> {
  const plugin = getNativePlugin();
  if (plugin) {
    await plugin.requestRuntimePermissions();
    await new Promise((resolve) => window.setTimeout(resolve, 450));
    const snapshot = await queryRealPermissions();
    const nextSystem = snapshot.missingKeys.find((k) => {
      const meta = PERMISSION_CATALOG.find((p) => p.key === k);
      return meta?.androidOnly;
    });
    return {
      snapshot,
      message: nextSystem
        ? 'Runtime permissions requested. Now tap each Android system permission below to enable it in Android Settings.'
        : 'All permissions checked.',
    };
  }

  // On web, trigger real browser notification + audio requests sequentially
  await requestRealPermission('notifications');
  await requestRealPermission('voiceInterruptEngine');
  const snapshot = await queryRealPermissions();
  return {
    snapshot,
    message:
      'Browser permissions checked. Android Accessibility, Overlay, and Usage Access activate automatically when running the installed Android APK.',
  };
}

export interface NativeLiveContext {
  serviceConnected: boolean;
  packageName: string;
  activeAppName: string;
  activeCategory: DetectedAppCategory;
  activeLimitMinutes: number;
  remainingSeconds: number;
  activityClass: string;
  visibleText: string;
  sessionSeconds: number;
  detectedApps: DetectedAppRecord[];
  todayUsageSecondsByPackage: Record<string, number>;
}

function normalizeDetectedCategory(raw?: string): DetectedAppCategory {
  if (
    raw === 'short-form' ||
    raw === 'social' ||
    raw === 'video' ||
    raw === 'game' ||
    raw === 'browser' ||
    raw === 'general'
  ) {
    return raw;
  }
  return 'general';
}

export async function readNativeLiveContext(): Promise<NativeLiveContext | null> {
  const plugin = getNativePlugin();
  if (!plugin) return null;
  try {
    const res = await plugin.getLiveForegroundContext();
    let detectedApps: DetectedAppRecord[] = [];
    if (typeof res.detectedAppsJson === 'string' && res.detectedAppsJson.trim()) {
      try {
        const parsed = JSON.parse(res.detectedAppsJson) as unknown[];
        if (Array.isArray(parsed)) {
          detectedApps = parsed
            .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
            .map((item) => ({
              packageName: String(item.packageName ?? ''),
              appName: String(item.appName ?? item.packageName ?? 'Active App'),
              category: normalizeDetectedCategory(String(item.category ?? 'general')),
              assignedLimitMinutes: Math.max(1, Number(item.assignedLimitMinutes ?? 10)),
              sessionSeconds: Math.max(0, Number(item.sessionSeconds ?? 0)),
              todaySeconds: Math.max(0, Number(item.todaySeconds ?? 0)),
              lastSeenMs: Number(item.lastSeenMs ?? 0),
            }))
            .filter((item) => item.packageName.length > 0);
        }
      } catch {
        detectedApps = [];
      }
    }

    return {
      serviceConnected: Boolean(res.serviceConnected),
      packageName: res.packageName ?? '',
      activeAppName: res.activeAppName ?? '',
      activeCategory: normalizeDetectedCategory(res.activeCategory),
      activeLimitMinutes: Math.max(0, Number(res.activeLimitMinutes ?? 0)),
      remainingSeconds: Math.max(0, Number(res.remainingSeconds ?? 0)),
      activityClass: res.activityClass ?? '',
      visibleText: res.visibleText ?? '',
      sessionSeconds: Number(res.sessionSeconds ?? 0),
      detectedApps,
      todayUsageSecondsByPackage: res.todayUsageSecondsByPackage ?? {},
    };
  } catch {
    return null;
  }
}

export async function setNativeThemeColors(tokens: ThemePaletteTokens): Promise<void> {
  const plugin = getNativePlugin();
  if (!plugin?.setNativeThemeColors) return;
  try {
    await plugin.setNativeThemeColors({
      statusBarColor: tokens.canvas,
      navBarColor: tokens.canvas,
      isLight: tokens.mode === 'light',
    });
  } catch {
    // Ignore native system bar theming errors
  }
}

export async function saveNativeProviderSecrets(payload: string): Promise<void> {
  const plugin = getNativePlugin();
  if (!plugin?.saveProviderSecrets) return;
  try {
    await plugin.saveProviderSecrets({ payload });
  } catch {
    // Ignore native storage errors
  }
}

export async function loadNativeProviderSecrets(): Promise<string | null> {
  const plugin = getNativePlugin();
  if (!plugin?.loadProviderSecrets) return null;
  try {
    const res = await plugin.loadProviderSecrets();
    return typeof res?.payload === 'string' && res.payload.trim() ? res.payload : null;
  } catch {
    return null;
  }
}

export async function readClipboardText(): Promise<string | null> {
  const plugin = getNativePlugin();
  if (plugin?.getClipboardText) {
    try {
      const res = await plugin.getClipboardText();
      if (typeof res?.text === 'string' && res.text.length > 0) {
        return res.text;
      }
    } catch {
      // Fall through to browser Clipboard API
    }
  }

  if (typeof navigator !== 'undefined' && navigator.clipboard?.readText) {
    try {
      const text = await navigator.clipboard.readText();
      return text || null;
    } catch {
      return null;
    }
  }
  return null;
}

export function hasNativeHttpBridge(): boolean {
  const plugin = getNativePlugin();
  return Boolean(plugin?.nativeHttpRequest);
}

export async function nativeHttpFetch(opts: {
  url: string;
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  responseType?: 'text' | 'base64';
}): Promise<{
  status: number;
  ok: boolean;
  contentType: string;
  byteLength: number;
  body?: string;
  bodyBase64?: string;
} | null> {
  const plugin = getNativePlugin();
  if (!plugin?.nativeHttpRequest) return null;
  return plugin.nativeHttpRequest(opts);
}

export async function playNativeAudioBase64(
  base64: string,
  mimeType: string
): Promise<{ played: boolean; durationMs?: number } | null> {
  const plugin = getNativePlugin();
  if (!plugin?.playAudioBase64) return null;
  return plugin.playAudioBase64({ base64, mimeType });
}

export async function stopNativeAudio(): Promise<void> {
  const plugin = getNativePlugin();
  if (!plugin?.stopNativeAudio) return;
  try {
    await plugin.stopNativeAudio();
  } catch {
    // Ignore native stop errors
  }
}

export async function speakNativeEngineVoice(opts: {
  text: string;
  personaId: string;
  rate?: number;
  pitch?: number;
}): Promise<{ spoken: boolean; voiceName?: string; estimatedDurationMs?: number } | null> {
  const plugin = getNativePlugin();
  if (!plugin?.speakEngineVoice) return null;
  return plugin.speakEngineVoice(opts);
}

/**
 * Pure serializer producing the exact JSON payload consumed by
 * SnapOutAccessibilityService and SnapOutLockOverlayController on Android.
 */
export function serializeNativeGuardianConfig(state: GuardianState): string {
  const themeTokens = resolveThemeTokens(state.theme);
  return JSON.stringify({
    shieldArmed: state.shieldArmed,
    dailyBudgetMinutes: state.dailyBudgetMinutes,
    personaId: state.personaId,
    intensity: state.intensity,
    challengeMode: state.challengeMode,
    autoSpeakVoice: state.autoSpeakVoice,
    fallbackToEngineVoice: state.fallbackToEngineVoice,
    autoDetect: {
      enabled: state.autoDetect.enabled,
      timerStrategy: state.autoDetect.timerStrategy,
      shortFormMinutes: Math.max(1, Math.round(state.autoDetect.shortFormMinutes)),
      generalAppMinutes: Math.max(1, Math.round(state.autoDetect.generalAppMinutes)),
      whitelistedPackages: state.autoDetect.whitelistedPackages ?? [],
    },
    theme: {
      preset: themeTokens.id,
      mode: themeTokens.mode,
      canvas: themeTokens.canvas,
      surface: themeTokens.surface,
      surfaceAlt: themeTokens.surfaceAlt,
      text: themeTokens.text,
      textSecondary: themeTokens.textSecondary,
      textMuted: themeTokens.textMuted,
      accent: themeTokens.accent,
      accentFg: themeTokens.accentFg,
    },
    aiConfig: {
      provider: state.aiConfig.provider,
      model: state.aiConfig.model,
      apiKey: state.aiConfig.apiKey,
    },
    ttsConfig: {
      provider: state.ttsConfig.provider,
      apiKey: state.ttsConfig.apiKey,
      voiceId: state.ttsConfig.voiceId,
      modelId: state.ttsConfig.modelId,
    },
    apps: state.apps.map((app) => ({
      id: app.id,
      name: app.name,
      packageName: app.packageName,
      enabled: app.enabled,
      limitMinutes: Math.max(1, Math.round(app.limitMinutes)),
    })),
  });
}

export async function syncNativeGuardianConfig(configJson: string): Promise<boolean> {
  const plugin = getNativePlugin();
  if (!plugin?.syncGuardianConfig) return false;
  try {
    const res = await plugin.syncGuardianConfig({ configJson });
    return Boolean(res?.synced);
  } catch {
    return false;
  }
}

export async function armQuickNativeTestLock(
  packageName: string,
  delaySeconds = 5
): Promise<boolean> {
  const plugin = getNativePlugin();
  if (!plugin?.armQuickNativeTestLock) return false;
  try {
    const res = await plugin.armQuickNativeTestLock({
      packageName,
      delaySeconds,
    });
    return Boolean(res?.armed);
  } catch {
    return false;
  }
}

export async function showNativeLockOverlay(opts: {
  appName: string;
  packageName: string;
  sessionSeconds: number;
  totalDailySeconds: number;
  visibleScreenText?: string;
}): Promise<boolean> {
  const plugin = getNativePlugin();
  if (!plugin?.showNativeLockOverlay) return false;
  try {
    const res = await plugin.showNativeLockOverlay(opts);
    return Boolean(res?.shown);
  } catch {
    return false;
  }
}

export async function dismissNativeLockOverlay(): Promise<void> {
  const plugin = getNativePlugin();
  if (!plugin?.dismissNativeLockOverlay) return;
  try {
    await plugin.dismissNativeLockOverlay();
  } catch {
    // Ignore native dismiss error
  }
}

