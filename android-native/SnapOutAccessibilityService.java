package com.snapout.guardian;

import android.accessibilityservice.AccessibilityService;
import android.app.AppOpsManager;
import android.app.usage.UsageStats;
import android.app.usage.UsageStatsManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.Process;
import android.view.accessibility.AccessibilityEvent;
import android.view.accessibility.AccessibilityNodeInfo;
import java.util.Arrays;
import java.util.Calendar;
import java.util.HashSet;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Real-time Android AccessibilityService guardian with Smart Auto-App Detection.
 * Automatically identifies whichever user app is currently active in the foreground,
 * classifies it (short-form feed, social, video, game, browser, or general),
 * assigns a smart timer (e.g. 5 min for Reels/Shorts/TikTok, 10 min for general apps,
 * or user-configured strategy), excludes core system utilities & launchers,
 * and triggers SnapOutLockOverlayController directly over the active app when time is up.
 */
public class SnapOutAccessibilityService extends AccessibilityService {
    public static final String PREFS_NAME = "snapout_private_prefs";
    public static final String PREF_GUARDIAN_CONFIG_JSON = "guardian_config_json";
    public static final String PREF_DETECTED_APPS_JSON = "detected_apps_json";

    public static volatile boolean isServiceConnected = false;
    public static volatile String currentPackageName = "";
    public static volatile String currentAppName = "";
    public static volatile String currentCategory = "general";
    public static volatile int currentLimitMinutes = 0;
    public static volatile long currentGuardedSessionSeconds = 0L;
    public static volatile String currentActivityClass = "";
    public static volatile String currentVisibleText = "";
    public static volatile long lastEventTimestampMs = 0L;
    public static volatile long sessionStartMs = 0L;

    // Static reference to live service instance so overlay can call GLOBAL_ACTION_HOME
    private static volatile SnapOutAccessibilityService activeInstance = null;

    // Optional quick-test countdown armed from the SnapOut UI (e.g., 5 seconds after opening an app)
    private static volatile String quickTestTargetPackage = "";
    private static volatile int quickTestDelaySeconds = 0;
    private static volatile long quickTestExpiresAtMs = 0L;

    private static final Set<String> CORE_SYSTEM_EXACT = new HashSet<>(Arrays.asList(
            "com.android.systemui",
            "android",
            "com.android.settings",
            "com.android.phone",
            "com.android.server.telecom",
            "com.google.android.dialer",
            "com.samsung.android.dialer",
            "com.samsung.android.incallui",
            "com.android.incallui",
            "com.android.emergency",
            "com.android.packageinstaller",
            "com.google.android.packageinstaller",
            "com.android.permissioncontroller",
            "com.google.android.permissioncontroller",
            "com.android.vending",
            "com.android.deskclock",
            "com.google.android.deskclock",
            "com.sec.android.app.clockpackage",
            "com.android.calculator2",
            "com.google.android.calculator",
            "com.sec.android.app.popupcalculator",
            "com.android.camera",
            "com.android.camera2",
            "com.sec.android.app.camera",
            "com.google.android.googlecamera"
    ));

    private static final String[] CORE_SYSTEM_SUBSTRINGS = new String[]{
            "launcher",
            "inputmethod",
            "keyboard",
            "gboard",
            "honeyboard",
            "swiftkey",
            "systemui",
            "permissioncontroller",
            "packageinstaller",
            "telecom",
            "incallui",
            "emergency",
            "biometric",
            "miui.home"
    };

    private static final Set<String> SHORT_FORM_PACKAGES = new HashSet<>(Arrays.asList(
            "com.instagram.android",
            "com.zhiliaoapp.musically",
            "com.ss.android.ugc.trill",
            "com.snapchat.android",
            "com.instagram.barcelona",
            "com.facebook.katana",
            "com.facebook.lite",
            "com.reddit.frontpage",
            "com.twitter.android",
            "com.x.android",
            "com.pinterest"
    ));

    private static final Set<String> VIDEO_PACKAGES = new HashSet<>(Arrays.asList(
            "com.google.android.youtube",
            "com.netflix.mediaclient",
            "tv.twitch.android.app",
            "com.amazon.avod.thirdpartyclient",
            "in.startv.hotstar",
            "com.disney.disneyplus",
            "com.mxtech.videoplayer.ad",
            "com.vimeo.android.videoapp"
    ));

    private static final Set<String> SOCIAL_PACKAGES = new HashSet<>(Arrays.asList(
            "org.telegram.messenger",
            "org.telegram.plus",
            "com.whatsapp",
            "com.discord",
            "com.facebook.orca",
            "com.linkedin.android",
            "com.tumblr",
            "com.vkontakte.android"
    ));

    private static final Set<String> BROWSER_PACKAGES = new HashSet<>(Arrays.asList(
            "com.android.chrome",
            "com.chrome.beta",
            "org.mozilla.firefox",
            "com.brave.browser",
            "com.opera.browser",
            "com.microsoft.emmx",
            "com.sec.android.app.sbrowser"
    ));

    private static final String[] SHORT_FORM_SCREEN_KEYWORDS = new String[]{
            "shorts",
            "reels",
            "for you",
            "spotlight",
            "remix",
            "swipe up",
            "original audio"
    };

    // Guarded foreground tracking
    private final Handler watchdogHandler = new Handler(Looper.getMainLooper());
    private volatile String defaultLauncherPackage = "";
    private volatile String activeGuardedPackage = "";
    private volatile String activeGuardedAppName = "";
    private volatile String activeGuardedCategory = "general";
    private volatile int activeGuardedLimitMinutes = 10;
    private volatile long guardedSessionSeconds = 0L;
    private volatile long lastGuardedSeenMs = 0L;
    private volatile long lockCooldownUntilMs = 0L;
    private volatile long lastDetectedPersistMs = 0L;
    private volatile boolean watchdogRunning = false;

    private final Runnable watchdogTick = new Runnable() {
        @Override
        public void run() {
            if (!isServiceConnected) {
                watchdogRunning = false;
                return;
            }
            evaluateActiveGuardedApp();
            if (!activeGuardedPackage.isEmpty()) {
                watchdogHandler.postDelayed(this, 1000L);
            } else {
                watchdogRunning = false;
            }
        }
    };

    public static void armQuickTestLock(String targetPackage, int delaySeconds) {
        quickTestTargetPackage = targetPackage != null ? targetPackage.trim() : "";
        quickTestDelaySeconds = Math.max(2, Math.min(30, delaySeconds));
        quickTestExpiresAtMs = System.currentTimeMillis() + 180_000L;
    }

    public static void clearQuickTestLock() {
        quickTestTargetPackage = "";
        quickTestDelaySeconds = 0;
        quickTestExpiresAtMs = 0L;
    }

    public static void performHomeEscape() {
        SnapOutAccessibilityService svc = activeInstance;
        if (svc != null) {
            try {
                svc.performGlobalAction(GLOBAL_ACTION_HOME);
            } catch (Exception ignored) {
                // Ignore if accessibility action unavailable
            }
        }
    }

    @Override
    protected void onServiceConnected() {
        super.onServiceConnected();
        activeInstance = this;
        isServiceConnected = true;
        lastEventTimestampMs = System.currentTimeMillis();
        defaultLauncherPackage = resolveDefaultLauncherPackage();
    }

    @Override
    public void onAccessibilityEvent(AccessibilityEvent event) {
        if (event == null) {
            return;
        }

        CharSequence pkgSeq = event.getPackageName();
        if (pkgSeq == null || pkgSeq.length() == 0) {
            return;
        }
        String pkg = pkgSeq.toString();

        // Ignore transient overlays/keyboards/SystemUI so active timer isn't reset
        if (isTransientOverlayPackage(pkg)) {
            return;
        }

        long now = System.currentTimeMillis();
        boolean packageChanged = !pkg.equals(currentPackageName);
        if (packageChanged) {
            currentPackageName = pkg;
            sessionStartMs = now;
        }

        CharSequence cls = event.getClassName();
        if (cls != null && cls.length() > 0) {
            currentActivityClass = cls.toString();
        }
        lastEventTimestampMs = now;

        // Capture visible text from active window for AI context and short-form detection
        try {
            AccessibilityNodeInfo root = getRootInActiveWindow();
            if (root != null) {
                StringBuilder sb = new StringBuilder();
                collectVisibleText(root, sb, 0);
                root.recycle();
                String extracted = sb.toString().trim();
                if (!extracted.isEmpty()) {
                    currentVisibleText = extracted.length() > 360
                            ? extracted.substring(0, 360)
                            : extracted;
                }
            }
        } catch (Exception ignored) {
            // Accessibility window can transiently detach during fast scrolling
        }

        JSONObject config = loadGuardianConfig();
        boolean isQuickTarget = isQuickTestActiveFor(pkg, now);
        GuardedAppRule rule = resolveEffectiveRuleForPackage(config, pkg, currentVisibleText);

        if (rule != null) {
            currentAppName = rule.name;
            currentCategory = rule.category;
            currentLimitMinutes = rule.limitMinutes;
        } else {
            currentAppName = resolveInstalledAppLabel(pkg);
            currentCategory = "general";
            currentLimitMinutes = 0;
        }

        if ((rule != null && rule.enabled && isShieldArmed(config)) || isQuickTarget) {
            String resolvedName = rule != null ? rule.name : resolveInstalledAppLabel(pkg);
            String resolvedCategory = rule != null ? rule.category : detectPackageCategory(pkg, currentVisibleText);
            int resolvedLimit = rule != null ? rule.limitMinutes : 5;

            if (!pkg.equals(activeGuardedPackage)) {
                activeGuardedPackage = pkg;
                activeGuardedAppName = resolvedName;
                activeGuardedCategory = resolvedCategory;
                activeGuardedLimitMinutes = resolvedLimit;
                guardedSessionSeconds = 0L;
                currentGuardedSessionSeconds = 0L;
                recordDetectedApp(pkg, resolvedName, resolvedCategory, resolvedLimit, 0L, now);
            } else {
                // Dynamically refine limit if user entered Shorts/Reels inside YouTube or browser
                activeGuardedCategory = resolvedCategory;
                activeGuardedLimitMinutes = resolvedLimit;
            }
            lastGuardedSeenMs = now;
            ensureWatchdogStarted();
        } else if (!pkg.equals(getPackageName())) {
            // User switched to Home screen, Settings, Dialer, or a whitelisted app
            if (!activeGuardedPackage.isEmpty() && (now - lastGuardedSeenMs) > 4000L) {
                resetGuardedSession();
            }
        }
    }

    private void ensureWatchdogStarted() {
        if (!watchdogRunning) {
            watchdogRunning = true;
            watchdogHandler.removeCallbacks(watchdogTick);
            watchdogHandler.postDelayed(watchdogTick, 1000L);
        }
    }

    private void resetGuardedSession() {
        activeGuardedPackage = "";
        activeGuardedAppName = "";
        activeGuardedCategory = "general";
        activeGuardedLimitMinutes = 0;
        guardedSessionSeconds = 0L;
        currentGuardedSessionSeconds = 0L;
        lastGuardedSeenMs = 0L;
    }

    private void evaluateActiveGuardedApp() {
        long now = System.currentTimeMillis();
        if (activeGuardedPackage.isEmpty()) {
            return;
        }
        if (SnapOutLockOverlayController.isShowing()) {
            return;
        }
        if (now < lockCooldownUntilMs) {
            return;
        }

        if (!activeGuardedPackage.equals(currentPackageName)) {
            if ((now - lastGuardedSeenMs) > 5000L) {
                resetGuardedSession();
            }
            return;
        }

        JSONObject config = loadGuardianConfig();
        GuardedAppRule rule = resolveEffectiveRuleForPackage(config, activeGuardedPackage, currentVisibleText);
        boolean quickActive = isQuickTestActiveFor(activeGuardedPackage, now);

        if (!quickActive && (rule == null || !rule.enabled || !isShieldArmed(config))) {
            resetGuardedSession();
            return;
        }

        guardedSessionSeconds += 1L;
        currentGuardedSessionSeconds = guardedSessionSeconds;
        lastGuardedSeenMs = now;

        int limitMinutes = rule != null ? rule.limitMinutes : Math.max(1, activeGuardedLimitMinutes);
        activeGuardedLimitMinutes = limitMinutes;
        currentLimitMinutes = limitMinutes;
        if (rule != null) {
            activeGuardedCategory = rule.category;
            currentCategory = rule.category;
        }

        // Persist updated detected app usage every 10 seconds
        if (now - lastDetectedPersistMs >= 10_000L) {
            lastDetectedPersistMs = now;
            recordDetectedApp(
                    activeGuardedPackage,
                    !activeGuardedAppName.isEmpty() ? activeGuardedAppName : resolveInstalledAppLabel(activeGuardedPackage),
                    activeGuardedCategory,
                    limitMinutes,
                    guardedSessionSeconds,
                    now
            );
        }

        long thresholdSeconds = quickActive
                ? Math.max(2L, quickTestDelaySeconds)
                : Math.max(60L, limitMinutes * 60L);

        if (guardedSessionSeconds >= thresholdSeconds) {
            final String lockedPkg = activeGuardedPackage;
            final String lockedAppName = !activeGuardedAppName.isEmpty()
                    ? activeGuardedAppName
                    : resolveInstalledAppLabel(lockedPkg);
            final long reportedSessionSec = quickActive
                    ? Math.max(guardedSessionSeconds, Math.max(1, limitMinutes) * 60L)
                    : guardedSessionSeconds;
            final long todayTotalSec = queryTodayTotalSecondsForPackage(lockedPkg);
            final String screenText = currentVisibleText;

            if (quickActive) {
                clearQuickTestLock();
            }

            boolean shown = SnapOutLockOverlayController.showLockOverlay(
                    this,
                    lockedAppName,
                    lockedPkg,
                    reportedSessionSec,
                    todayTotalSec,
                    screenText,
                    config,
                    (outcome, roastText) -> {
                        guardedSessionSeconds = 0L;
                        currentGuardedSessionSeconds = 0L;
                        if ("walked_away".equals(outcome)) {
                            resetGuardedSession();
                            lockCooldownUntilMs = System.currentTimeMillis() + 5000L;
                        } else {
                            lockCooldownUntilMs = System.currentTimeMillis() + 5000L;
                        }
                    }
            );
            if (!shown) {
                lockCooldownUntilMs = now + 5000L;
            }
        }
    }

    private GuardedAppRule resolveEffectiveRuleForPackage(JSONObject config, String pkg, String visibleText) {
        if (pkg == null || pkg.trim().isEmpty()) return null;
        String pkgLower = pkg.trim().toLowerCase(Locale.US);

        // Never lock SnapOut itself, home launcher, dialer, emergency, camera, clock, settings, or keyboards
        if (isCoreSystemOrLauncherPackage(pkgLower)) {
            return null;
        }

        JSONObject autoDetect = config.optJSONObject("autoDetect");
        boolean autoEnabled = autoDetect == null || autoDetect.optBoolean("enabled", true);

        // Respect explicit user whitelist
        if (autoDetect != null) {
            JSONArray whitelist = autoDetect.optJSONArray("whitelistedPackages");
            if (whitelist != null) {
                for (int i = 0; i < whitelist.length(); i++) {
                    String w = whitelist.optString(i, "");
                    if (w.equalsIgnoreCase(pkg)) {
                        return null;
                    }
                }
            }
        }

        String category = detectPackageCategory(pkgLower, visibleText);

        // 1. Check explicit per-app manual rules first
        JSONArray apps = config.optJSONArray("apps");
        if (apps != null) {
            for (int i = 0; i < apps.length(); i++) {
                JSONObject item = apps.optJSONObject(i);
                if (item == null) continue;
                String itemPkg = item.optString("packageName", "");
                boolean match = itemPkg.equalsIgnoreCase(pkg)
                        || (isTikTokPackage(itemPkg) && isTikTokPackage(pkg))
                        || (isXPackage(itemPkg) && isXPackage(pkg));
                if (match) {
                    boolean manualEnabled = item.optBoolean("enabled", true);
                    if (manualEnabled) {
                        return new GuardedAppRule(
                                item.optString("name", resolveInstalledAppLabel(pkg)),
                                true,
                                Math.max(1, item.optInt("limitMinutes", 10)),
                                category
                        );
                    }
                    // If user disabled this specific manual rule and autoDetect is off, skip
                    if (!autoEnabled) {
                        return null;
                    }
                }
            }
        }

        // 2. Smart Auto-Detect Mode: automatically guard & time ANY user app!
        if (autoEnabled) {
            int autoLimit = resolveAutoTimerMinutes(category, autoDetect);
            String label = resolveInstalledAppLabel(pkg);
            return new GuardedAppRule(label, true, autoLimit, category);
        }

        // 3. Fallback defaults if config hasn't been synced yet
        if ("com.instagram.android".equals(pkgLower)
                || "com.google.android.youtube".equals(pkgLower)
                || isTikTokPackage(pkgLower)) {
            return new GuardedAppRule(resolveInstalledAppLabel(pkg), true, 5, "short-form");
        }
        return null;
    }

    private int resolveAutoTimerMinutes(String category, JSONObject autoDetect) {
        String strategy = autoDetect != null ? autoDetect.optString("timerStrategy", "smart") : "smart";
        int shortMins = autoDetect != null ? Math.max(1, Math.min(30, autoDetect.optInt("shortFormMinutes", 5))) : 5;
        int generalMins = autoDetect != null ? Math.max(1, Math.min(60, autoDetect.optInt("generalAppMinutes", 10))) : 10;

        if ("5m".equalsIgnoreCase(strategy)) {
            return 5;
        }
        if ("10m".equalsIgnoreCase(strategy)) {
            return 10;
        }
        return "short-form".equals(category) ? shortMins : generalMins;
    }

    private String detectPackageCategory(String pkgLower, String visibleText) {
        String screenLower = visibleText != null ? visibleText.toLowerCase(Locale.US) : "";
        boolean viewingShortForm = false;
        for (String kw : SHORT_FORM_SCREEN_KEYWORDS) {
            if (screenLower.contains(kw)) {
                viewingShortForm = true;
                break;
            }
        }

        if (SHORT_FORM_PACKAGES.contains(pkgLower)) {
            return "short-form";
        }
        if (VIDEO_PACKAGES.contains(pkgLower)) {
            return viewingShortForm ? "short-form" : "video";
        }
        if (SOCIAL_PACKAGES.contains(pkgLower)) {
            return viewingShortForm ? "short-form" : "social";
        }
        if (BROWSER_PACKAGES.contains(pkgLower)) {
            return viewingShortForm ? "short-form" : "browser";
        }

        // Inspect Android ApplicationInfo.category (API 26+) for unknown installed apps
        try {
            PackageManager pm = getPackageManager();
            if (pm != null) {
                ApplicationInfo ai = pm.getApplicationInfo(pkgLower, 0);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    if (ai.category == ApplicationInfo.CATEGORY_GAME) return "game";
                    if (ai.category == ApplicationInfo.CATEGORY_SOCIAL) return viewingShortForm ? "short-form" : "social";
                    if (ai.category == ApplicationInfo.CATEGORY_VIDEO) return viewingShortForm ? "short-form" : "video";
                }
            }
        } catch (Exception ignored) {
            // Fall through to heuristic matching
        }

        if (pkgLower.contains("game") || pkgLower.contains("pubg") || pkgLower.contains("supercell")
                || pkgLower.contains("roblox") || pkgLower.contains("miniclip")) {
            return "game";
        }
        return viewingShortForm ? "short-form" : "general";
    }

    private String resolveInstalledAppLabel(String pkg) {
        if ("com.instagram.android".equalsIgnoreCase(pkg)) return "Instagram";
        if ("com.google.android.youtube".equalsIgnoreCase(pkg)) return "YouTube";
        if (isTikTokPackage(pkg)) return "TikTok";
        if (isXPackage(pkg)) return "X";
        try {
            PackageManager pm = getPackageManager();
            if (pm != null) {
                ApplicationInfo ai = pm.getApplicationInfo(pkg, 0);
                CharSequence label = pm.getApplicationLabel(ai);
                if (label != null && label.length() > 0) {
                    return label.toString().trim();
                }
            }
        } catch (Exception ignored) {
            // Fall back to formatted package tail
        }
        if (pkg != null && pkg.contains(".")) {
            String tail = pkg.substring(pkg.lastIndexOf('.') + 1);
            if (!tail.isEmpty()) {
                return Character.toUpperCase(tail.charAt(0)) + tail.substring(1);
            }
        }
        return "Active App";
    }

    private String resolveDefaultLauncherPackage() {
        try {
            Intent intent = new Intent(Intent.ACTION_MAIN);
            intent.addCategory(Intent.CATEGORY_HOME);
            ResolveInfo ri = getPackageManager().resolveActivity(intent, PackageManager.MATCH_DEFAULT_ONLY);
            if (ri != null && ri.activityInfo != null && ri.activityInfo.packageName != null) {
                return ri.activityInfo.packageName.toLowerCase(Locale.US);
            }
        } catch (Exception ignored) {
            // Ignore
        }
        return "";
    }

    private void recordDetectedApp(
            String pkg,
            String appName,
            String category,
            int limitMinutes,
            long sessionSec,
            long nowMs
    ) {
        try {
            SharedPreferences prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            String raw = prefs.getString(PREF_DETECTED_APPS_JSON, "[]");
            JSONArray existing = new JSONArray(raw != null && !raw.isEmpty() ? raw : "[]");
            JSONArray updated = new JSONArray();

            long todaySec = queryTodayTotalSecondsForPackage(pkg);

            JSONObject entry = new JSONObject();
            entry.put("packageName", pkg);
            entry.put("appName", appName);
            entry.put("category", category);
            entry.put("assignedLimitMinutes", limitMinutes);
            entry.put("sessionSeconds", sessionSec);
            entry.put("todaySeconds", Math.max(todaySec, sessionSec));
            entry.put("lastSeenMs", nowMs);
            updated.put(entry);

            for (int i = 0; i < existing.length() && updated.length() < 15; i++) {
                JSONObject prev = existing.optJSONObject(i);
                if (prev == null) continue;
                if (pkg.equalsIgnoreCase(prev.optString("packageName", ""))) continue;
                updated.put(prev);
            }

            prefs.edit().putString(PREF_DETECTED_APPS_JSON, updated.toString()).apply();
        } catch (Exception ignored) {
            // Ignore persistence errors
        }
    }

    private boolean isQuickTestActiveFor(String pkg, long now) {
        if (quickTestDelaySeconds <= 0 || now > quickTestExpiresAtMs) {
            return false;
        }
        if (quickTestTargetPackage == null || quickTestTargetPackage.isEmpty()) {
            return !isCoreSystemOrLauncherPackage(pkg.toLowerCase(Locale.US));
        }
        return pkg.equalsIgnoreCase(quickTestTargetPackage)
                || (isTikTokPackage(quickTestTargetPackage) && isTikTokPackage(pkg))
                || (isXPackage(quickTestTargetPackage) && isXPackage(pkg));
    }

    private boolean isTransientOverlayPackage(String pkg) {
        if (pkg == null || pkg.isEmpty()) return true;
        if (pkg.equals(getPackageName())) return false;
        String lower = pkg.toLowerCase(Locale.US);
        return lower.equals("com.android.systemui")
                || lower.equals("android")
                || lower.contains("inputmethod")
                || lower.contains("keyboard")
                || lower.contains("gboard")
                || lower.contains("honeyboard")
                || lower.contains("swiftkey");
    }

    private boolean isCoreSystemOrLauncherPackage(String pkgLower) {
        if (pkgLower == null || pkgLower.isEmpty()) return true;
        if (pkgLower.equalsIgnoreCase(getPackageName())) return true;
        if (!defaultLauncherPackage.isEmpty() && pkgLower.equals(defaultLauncherPackage)) return true;
        if (CORE_SYSTEM_EXACT.contains(pkgLower)) return true;
        for (String sub : CORE_SYSTEM_SUBSTRINGS) {
            if (pkgLower.contains(sub)) return true;
        }
        return false;
    }

    private boolean isTikTokPackage(String pkg) {
        return "com.zhiliaoapp.musically".equalsIgnoreCase(pkg)
                || "com.ss.android.ugc.trill".equalsIgnoreCase(pkg);
    }

    private boolean isXPackage(String pkg) {
        return "com.twitter.android".equalsIgnoreCase(pkg)
                || "com.x.android".equalsIgnoreCase(pkg);
    }

    private JSONObject loadGuardianConfig() {
        try {
            SharedPreferences prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            String raw = prefs.getString(PREF_GUARDIAN_CONFIG_JSON, "");
            if (raw != null && !raw.trim().isEmpty()) {
                return new JSONObject(raw);
            }
        } catch (Exception ignored) {
            // Fall through to defaults
        }
        return new JSONObject();
    }

    private boolean isShieldArmed(JSONObject config) {
        return config.optBoolean("shieldArmed", true);
    }

    private long queryTodayTotalSecondsForPackage(String targetPkg) {
        try {
            AppOpsManager appOps = (AppOpsManager) getSystemService(Context.APP_OPS_SERVICE);
            if (appOps == null) return 0L;
            int mode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
                    ? appOps.unsafeCheckOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), getPackageName())
                    : appOps.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), getPackageName());
            if (mode != AppOpsManager.MODE_ALLOWED) return 0L;

            UsageStatsManager usm = (UsageStatsManager) getSystemService(Context.USAGE_STATS_SERVICE);
            if (usm == null) return 0L;

            Calendar cal = Calendar.getInstance();
            cal.set(Calendar.HOUR_OF_DAY, 0);
            cal.set(Calendar.MINUTE, 0);
            cal.set(Calendar.SECOND, 0);
            cal.set(Calendar.MILLISECOND, 0);

            Map<String, UsageStats> stats = usm.queryAndAggregateUsageStats(
                    cal.getTimeInMillis(),
                    System.currentTimeMillis()
            );
            if (stats == null) return 0L;

            UsageStats direct = stats.get(targetPkg);
            if (direct != null && direct.getTotalTimeInForeground() > 0L) {
                return direct.getTotalTimeInForeground() / 1000L;
            }
            return 0L;
        } catch (Exception ignored) {
            return 0L;
        }
    }

    private void collectVisibleText(AccessibilityNodeInfo node, StringBuilder out, int depth) {
        if (node == null || depth > 8 || out.length() >= 360) {
            return;
        }
        CharSequence text = node.getText();
        if (text != null && text.length() > 1) {
            if (out.length() > 0) {
                out.append(" | ");
            }
            out.append(text);
        } else {
            CharSequence desc = node.getContentDescription();
            if (desc != null && desc.length() > 2) {
                if (out.length() > 0) {
                    out.append(" | ");
                }
                out.append(desc);
            }
        }
        int childCount = node.getChildCount();
        for (int i = 0; i < childCount && out.length() < 360; i++) {
            AccessibilityNodeInfo child = node.getChild(i);
            if (child != null) {
                collectVisibleText(child, out, depth + 1);
                child.recycle();
            }
        }
    }

    @Override
    public void onInterrupt() {
        // Required override
    }

    @Override
    public void onDestroy() {
        isServiceConnected = false;
        watchdogRunning = false;
        watchdogHandler.removeCallbacks(watchdogTick);
        if (activeInstance == this) {
            activeInstance = null;
        }
        super.onDestroy();
    }

    private static final class GuardedAppRule {
        final String name;
        final boolean enabled;
        final int limitMinutes;
        final String category;

        GuardedAppRule(String name, boolean enabled, int limitMinutes, String category) {
            this.name = name;
            this.enabled = enabled;
            this.limitMinutes = limitMinutes;
            this.category = category;
        }
    }
}
