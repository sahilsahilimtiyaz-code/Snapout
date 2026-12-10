import type {
  AutoDetectSettings,
  DetectedAppCategory,
  MonitoredApp,
} from '../types';

export interface ClassifiedAppTimer {
  packageName: string;
  appName: string;
  category: DetectedAppCategory;
  categoryLabel: string;
  shouldGuard: boolean;
  assignedLimitMinutes: number;
  reason: string;
}

const SYSTEM_EXCLUDE_EXACT = new Set([
  'com.snapout.guardian',
  'com.android.systemui',
  'android',
  'com.android.settings',
  'com.android.phone',
  'com.android.server.telecom',
  'com.google.android.dialer',
  'com.samsung.android.dialer',
  'com.samsung.android.incallui',
  'com.android.incallui',
  'com.android.emergency',
  'com.android.packageinstaller',
  'com.google.android.packageinstaller',
  'com.android.permissioncontroller',
  'com.google.android.permissioncontroller',
  'com.android.vending',
  'com.android.deskclock',
  'com.google.android.deskclock',
  'com.sec.android.app.clockpackage',
  'com.android.calculator2',
  'com.google.android.calculator',
  'com.sec.android.app.popupcalculator',
  'com.android.camera',
  'com.android.camera2',
  'com.sec.android.app.camera',
  'com.google.android.googlecamera',
  'com.google.android.apps.nexuslauncher',
  'com.sec.android.app.launcher',
  'com.miui.home',
  'com.oneplus.launcher',
  'com.oppo.launcher',
  'com.vivo.launcher',
  'com.huawei.android.launcher',
  'com.nothing.launcher',
]);

const SYSTEM_EXCLUDE_SUBSTRINGS = [
  'launcher',
  'inputmethod',
  'keyboard',
  'gboard',
  'honeyboard',
  'swiftkey',
  'systemui',
  'permissioncontroller',
  'packageinstaller',
  'telecom',
  'incallui',
  'emergency',
  'biometric',
];

const SHORT_FORM_PACKAGES = new Set([
  'com.instagram.android',
  'com.zhiliaoapp.musically',
  'com.ss.android.ugc.trill',
  'com.snapchat.android',
  'com.instagram.barcelona', // Threads
  'com.facebook.katana',
  'com.facebook.lite',
  'com.reddit.frontpage',
  'com.twitter.android',
  'com.x.android',
  'com.pinterest',
]);

const VIDEO_PACKAGES = new Set([
  'com.google.android.youtube',
  'com.netflix.mediaclient',
  'tv.twitch.android.app',
  'com.amazon.avod.thirdpartyclient',
  'in.startv.hotstar',
  'com.disney.disneyplus',
  'com.mxtech.videoplayer.ad',
  'com.vimeo.android.videoapp',
]);

const SOCIAL_PACKAGES = new Set([
  'org.telegram.messenger',
  'org.telegram.plus',
  'com.whatsapp',
  'com.discord',
  'com.facebook.orca',
  'com.linkedin.android',
  'com.tumblr',
  'com.vkontakte.android',
]);

const BROWSER_PACKAGES = new Set([
  'com.android.chrome',
  'com.chrome.beta',
  'org.mozilla.firefox',
  'com.brave.browser',
  'com.opera.browser',
  'com.microsoft.emmx',
  'com.sec.android.app.sbrowser',
]);

const SHORT_FORM_SCREEN_KEYWORDS = [
  'shorts',
  'reels',
  'for you',
  'spotlight',
  'remix',
  'swipe up',
  'original audio',
];

export const CATEGORY_LABELS: Record<DetectedAppCategory, string> = {
  'short-form': 'Short-Form Feed',
  social: 'Social & Messaging',
  video: 'Video & Streaming',
  game: 'Mobile Game',
  browser: 'Web Browser',
  general: 'Active App',
};

export function isSystemExcludedPackage(packageName: string): boolean {
  const pkg = (packageName || '').trim().toLowerCase();
  if (!pkg) return true;
  if (SYSTEM_EXCLUDE_EXACT.has(pkg)) return true;
  return SYSTEM_EXCLUDE_SUBSTRINGS.some((sub) => pkg.includes(sub));
}

export function detectAppCategory(
  packageName: string,
  androidCategoryHint?: string,
  visibleScreenText?: string
): DetectedAppCategory {
  const pkg = (packageName || '').trim().toLowerCase();
  const screenLower = (visibleScreenText || '').toLowerCase();
  const hintLower = (androidCategoryHint || '').toLowerCase();

  // If the user is actively viewing Shorts/Reels/Spotlight inside YouTube or any app, prioritize short-form
  const viewingShortFormFeed = SHORT_FORM_SCREEN_KEYWORDS.some((kw) =>
    screenLower.includes(kw)
  );
  if (SHORT_FORM_PACKAGES.has(pkg)) {
    return 'short-form';
  }
  if (VIDEO_PACKAGES.has(pkg)) {
    return viewingShortFormFeed ? 'short-form' : 'video';
  }
  if (SOCIAL_PACKAGES.has(pkg)) {
    return viewingShortFormFeed ? 'short-form' : 'social';
  }
  if (BROWSER_PACKAGES.has(pkg)) {
    return viewingShortFormFeed ? 'short-form' : 'browser';
  }

  if (hintLower === 'game' || pkg.includes('game') || pkg.includes('pubg') || pkg.includes('supercell') || pkg.includes('roblox') || pkg.includes('miniclip')) {
    return 'game';
  }
  if (hintLower === 'social') return 'social';
  if (hintLower === 'video') return 'video';
  if (viewingShortFormFeed) return 'short-form';
  return 'general';
}

export function resolveAutoTimerMinutes(
  category: DetectedAppCategory,
  autoDetect: AutoDetectSettings
): number {
  const shortMins = Math.max(1, Math.min(30, Math.round(autoDetect.shortFormMinutes || 5)));
  const generalMins = Math.max(1, Math.min(60, Math.round(autoDetect.generalAppMinutes || 10)));

  switch (autoDetect.timerStrategy) {
    case '5m':
      return 5;
    case '10m':
      return 10;
    case 'custom':
      return category === 'short-form' ? shortMins : generalMins;
    case 'smart':
    default:
      // Smart Auto: 5 min for hyper-addictive short-form feeds (Reels/Shorts/TikTok/Spotlight),
      // 10 min for video, social, games, browsers, and general apps.
      return category === 'short-form' ? shortMins : generalMins;
  }
}

export function classifyAppAndTimer(opts: {
  packageName: string;
  appName: string;
  androidCategoryHint?: string;
  visibleScreenText?: string;
  autoDetect: AutoDetectSettings;
  manualApps: MonitoredApp[];
}): ClassifiedAppTimer {
  const pkg = opts.packageName.trim();
  const displayName = opts.appName.trim() || pkg;
  const category = detectAppCategory(pkg, opts.androidCategoryHint, opts.visibleScreenText);
  const categoryLabel = CATEGORY_LABELS[category];

  if (isSystemExcludedPackage(pkg)) {
    return {
      packageName: pkg,
      appName: displayName,
      category,
      categoryLabel,
      shouldGuard: false,
      assignedLimitMinutes: 0,
      reason: 'Core Android system utility — never locked.',
    };
  }

  // Respect explicit user whitelist
  const whitelisted = (opts.autoDetect.whitelistedPackages ?? []).some(
    (w) => w.toLowerCase() === pkg.toLowerCase()
  );
  if (whitelisted) {
    return {
      packageName: pkg,
      appName: displayName,
      category,
      categoryLabel,
      shouldGuard: false,
      assignedLimitMinutes: 0,
      reason: 'Whitelisted by user.',
    };
  }

  // Check manual per-app rule first
  const manual = opts.manualApps.find(
    (app) => app.packageName.toLowerCase() === pkg.toLowerCase()
  );
  if (manual) {
    if (!manual.enabled && !opts.autoDetect.enabled) {
      return {
        packageName: pkg,
        appName: manual.name,
        category,
        categoryLabel,
        shouldGuard: false,
        assignedLimitMinutes: manual.limitMinutes,
        reason: 'Manual guard disabled.',
      };
    }
    if (manual.enabled) {
      return {
        packageName: pkg,
        appName: manual.name,
        category,
        categoryLabel,
        shouldGuard: true,
        assignedLimitMinutes: Math.max(1, Math.round(manual.limitMinutes)),
        reason: `Manual rule active (${manual.limitMinutes}m limit).`,
      };
    }
  }

  if (!opts.autoDetect.enabled) {
    return {
      packageName: pkg,
      appName: displayName,
      category,
      categoryLabel,
      shouldGuard: false,
      assignedLimitMinutes: 0,
      reason: 'Auto-detect mode is off.',
    };
  }

  const assignedLimitMinutes = resolveAutoTimerMinutes(category, opts.autoDetect);
  return {
    packageName: pkg,
    appName: displayName,
    category,
    categoryLabel,
    shouldGuard: true,
    assignedLimitMinutes,
    reason: `Auto-detected ${categoryLabel} → ${assignedLimitMinutes}m timer armed.`,
  };
}
