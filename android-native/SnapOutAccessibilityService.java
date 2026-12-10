package com.snapout.guardian;

import android.accessibilityservice.AccessibilityService;
import android.app.AppOpsManager;
import android.app.usage.UsageStats;
import android.app.usage.UsageStatsManager;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.Process;
import android.view.accessibility.AccessibilityEvent;
import android.view.accessibility.AccessibilityNodeInfo;
import java.util.Calendar;
import java.util.HashMap;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Real-time Android AccessibilityService guardian.
 * Tracks foreground guarded short-form apps (YouTube, Instagram, TikTok, X),
 * captures live visible screen text, enforces each app's continuous scroll limit
 * (or armed 5-second quick test countdown), and triggers the full-screen
 * SnapOutLockOverlayController directly over the offending app.
 */
public class SnapOutAccessibilityService extends AccessibilityService {
    public static final String PREFS_NAME = "snapout_private_prefs";
    public static final String PREF_GUARDIAN_CONFIG_JSON = "guardian_config_json";

    public static volatile boolean isServiceConnected = false;
    public static volatile String currentPackageName = "";
    public static volatile String currentActivityClass = "";
    public static volatile String currentVisibleText = "";
    public static volatile long lastEventTimestampMs = 0L;
    public static volatile long sessionStartMs = 0L;

    // Static reference to live service instance so overlay can call GLOBAL_ACTION_HOME
    private static volatile SnapOutAccessibilityService activeInstance = null;

    // Optional quick-test countdown armed from the SnapOut UI (e.g., 5 seconds after opening YouTube)
    private static volatile String quickTestTargetPackage = "";
    private static volatile int quickTestDelaySeconds = 0;
    private static volatile long quickTestExpiresAtMs = 0L;

    // Guarded foreground tracking
    private final Handler watchdogHandler = new Handler(Looper.getMainLooper());
    private volatile String activeGuardedPackage = "";
    private volatile String activeGuardedAppName = "";
    private volatile long guardedSessionSeconds = 0L;
    private volatile long lastGuardedSeenMs = 0L;
    private volatile long lockCooldownUntilMs = 0L;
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
        // Valid for the next 3 minutes so the user has plenty of time to switch apps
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

        // Ignore transient Android SystemUI / keyboard / overlay events so timer isn't reset
        if (isIgnoredSystemPackage(pkg)) {
            return;
        }

        long now = System.currentTimeMillis();
        if (!pkg.equals(currentPackageName)) {
            currentPackageName = pkg;
            sessionStartMs = now;
        }

        CharSequence cls = event.getClassName();
        if (cls != null && cls.length() > 0) {
            currentActivityClass = cls.toString();
        }
        lastEventTimestampMs = now;

        // Capture visible text from active window for AI context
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

        // Check if this foreground package is guarded (or targeted by Quick Test Lock)
        JSONObject config = loadGuardianConfig();
        GuardedAppRule rule = findRuleForPackage(config, pkg);
        boolean isQuickTarget = isQuickTestActiveFor(pkg, now);

        if ((rule != null && rule.enabled && isShieldArmed(config)) || isQuickTarget) {
            if (!pkg.equals(activeGuardedPackage)) {
                activeGuardedPackage = pkg;
                activeGuardedAppName = rule != null ? rule.name : friendlyAppName(pkg);
                guardedSessionSeconds = 0L;
            }
            lastGuardedSeenMs = now;
            ensureWatchdogStarted();
        } else if (!pkg.equals(getPackageName())) {
            // User switched to a different, unguarded app (e.g. Home screen, Settings, Gmail)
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
        guardedSessionSeconds = 0L;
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

        // Verify the guarded app is still the foreground package
        if (!activeGuardedPackage.equals(currentPackageName)) {
            if ((now - lastGuardedSeenMs) > 5000L) {
                resetGuardedSession();
            }
            return;
        }

        JSONObject config = loadGuardianConfig();
        GuardedAppRule rule = findRuleForPackage(config, activeGuardedPackage);
        boolean quickActive = isQuickTestActiveFor(activeGuardedPackage, now);

        if (!quickActive && (rule == null || !rule.enabled || !isShieldArmed(config))) {
            resetGuardedSession();
            return;
        }

        guardedSessionSeconds += 1L;
        lastGuardedSeenMs = now;

        long thresholdSeconds = quickActive
                ? Math.max(2L, quickTestDelaySeconds)
                : Math.max(60L, (rule != null ? rule.limitMinutes : 10) * 60L);

        if (guardedSessionSeconds >= thresholdSeconds) {
            final String lockedPkg = activeGuardedPackage;
            final String lockedAppName = !activeGuardedAppName.isEmpty()
                    ? activeGuardedAppName
                    : friendlyAppName(lockedPkg);
            final long reportedSessionSec = quickActive
                    ? Math.max(guardedSessionSeconds, (rule != null ? rule.limitMinutes : 2) * 60L)
                    : guardedSessionSeconds;
            final long todayTotalSec = queryTodayTotalGuardedSeconds();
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
                        // Reset session timer after unlock or walk-away so user gets a clean cycle
                        guardedSessionSeconds = 0L;
                        if ("walked_away".equals(outcome)) {
                            resetGuardedSession();
                            lockCooldownUntilMs = System.currentTimeMillis() + 5000L;
                        } else {
                            // Unlocked after solving challenge -> reset continuous timer for this app
                            lockCooldownUntilMs = System.currentTimeMillis() + 5000L;
                        }
                    }
            );
            if (!shown) {
                // Retry in 5 seconds if overlay permission isn't enabled
                lockCooldownUntilMs = now + 5000L;
            }
        }
    }

    private boolean isQuickTestActiveFor(String pkg, long now) {
        if (quickTestDelaySeconds <= 0 || now > quickTestExpiresAtMs) {
            return false;
        }
        if (quickTestTargetPackage == null || quickTestTargetPackage.isEmpty()) {
            return isKnownShortFormPackage(pkg);
        }
        return pkg.equalsIgnoreCase(quickTestTargetPackage)
                || (isTikTokPackage(quickTestTargetPackage) && isTikTokPackage(pkg))
                || (isXPackage(quickTestTargetPackage) && isXPackage(pkg));
    }

    private boolean isIgnoredSystemPackage(String pkg) {
        if (pkg == null || pkg.isEmpty()) return true;
        if (pkg.equals(getPackageName())) return false;
        return pkg.equals("com.android.systemui")
                || pkg.equals("android")
                || pkg.contains("inputmethod")
                || pkg.contains("keyboard")
                || pkg.contains("gboard")
                || pkg.contains("honeyboard");
    }

    private boolean isKnownShortFormPackage(String pkg) {
        return "com.instagram.android".equals(pkg)
                || "com.google.android.youtube".equals(pkg)
                || isTikTokPackage(pkg)
                || isXPackage(pkg);
    }

    private boolean isTikTokPackage(String pkg) {
        return "com.zhiliaoapp.musically".equals(pkg)
                || "com.ss.android.ugc.trill".equals(pkg);
    }

    private boolean isXPackage(String pkg) {
        return "com.twitter.android".equals(pkg)
                || "com.x.android".equals(pkg);
    }

    private String friendlyAppName(String pkg) {
        if ("com.instagram.android".equals(pkg)) return "Instagram Reels";
        if ("com.google.android.youtube".equals(pkg)) return "YouTube Shorts";
        if (isTikTokPackage(pkg)) return "TikTok";
        if (isXPackage(pkg)) return "X Timeline";
        return "Guarded App";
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

    private GuardedAppRule findRuleForPackage(JSONObject config, String pkg) {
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
                    return new GuardedAppRule(
                            item.optString("name", friendlyAppName(pkg)),
                            item.optBoolean("enabled", true),
                            Math.max(1, item.optInt("limitMinutes", 10))
                    );
                }
            }
        }
        // Safe defaults if config hasn't been synced yet
        if ("com.instagram.android".equals(pkg)
                || "com.google.android.youtube".equals(pkg)
                || isTikTokPackage(pkg)) {
            return new GuardedAppRule(friendlyAppName(pkg), true, 10);
        }
        return null;
    }

    private long queryTodayTotalGuardedSeconds() {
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

            long total = 0L;
            String[] tracked = new String[]{
                    "com.instagram.android",
                    "com.google.android.youtube",
                    "com.zhiliaoapp.musically",
                    "com.ss.android.ugc.trill",
                    "com.twitter.android"
            };
            for (String p : tracked) {
                UsageStats us = stats.get(p);
                if (us != null) {
                    total += us.getTotalTimeInForeground() / 1000L;
                }
            }
            return total;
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

        GuardedAppRule(String name, boolean enabled, int limitMinutes) {
            this.name = name;
            this.enabled = enabled;
            this.limitMinutes = limitMinutes;
        }
    }
}
