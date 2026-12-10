package com.snapout.guardian;

import android.Manifest;
import android.app.Activity;
import android.app.AppOpsManager;
import android.app.usage.UsageStats;
import android.app.usage.UsageStatsManager;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.os.Process;
import android.provider.Settings;
import android.text.TextUtils;
import android.util.DisplayMetrics;
import androidx.core.app.ActivityCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.List;
import java.util.Map;

@CapacitorPlugin(name = "SnapOutGuardian")
public class SnapOutGuardianPlugin extends Plugin {
    private static final int REQ_RUNTIME_PERMISSIONS = 4100;
    private static final String PREFS_NAME = "snapout_private_prefs";
    private static final String PREF_SECRETS_JSON = "provider_secrets_json";

    @PluginMethod
    public void getPermissionStatus(PluginCall call) {
        Context context = getContext();
        JSObject ret = new JSObject();
        ret.put("environment", "android-apk");
        ret.put("accessibilityService", isAccessibilityServiceEnabled(context));
        ret.put("usageStatsAccess", hasUsageStatsPermission(context));
        ret.put("systemAlertOverlay", hasOverlayPermission(context));
        ret.put("notifications", hasNotificationsPermission(context));
        ret.put("voiceInterruptEngine", hasMicrophonePermission(context));
        ret.put("batteryOptimizationExempt", isIgnoringBatteryOptimizations(context));

        DisplayMetrics dm = context.getResources().getDisplayMetrics();
        JSObject device = new JSObject();
        device.put("widthPx", dm.widthPixels);
        device.put("heightPx", dm.heightPixels);
        device.put("widthDp", Math.round(dm.widthPixels / dm.density));
        device.put("heightDp", Math.round(dm.heightPixels / dm.density));
        device.put("density", dm.density);
        device.put("sdkInt", Build.VERSION.SDK_INT);
        device.put("model", Build.MODEL);
        ret.put("deviceMetrics", device);

        call.resolve(ret);
    }

    @PluginMethod
    public void requestRuntimePermissions(PluginCall call) {
        Activity activity = getActivity();
        Context context = getContext();
        if (activity == null) {
            call.reject("Activity unavailable");
            return;
        }

        List<String> toRequest = new ArrayList<>();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS)
                    != PackageManager.PERMISSION_GRANTED) {
                toRequest.add(Manifest.permission.POST_NOTIFICATIONS);
            }
        }
        if (ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO)
                != PackageManager.PERMISSION_GRANTED) {
            toRequest.add(Manifest.permission.RECORD_AUDIO);
        }

        if (!toRequest.isEmpty()) {
            ActivityCompat.requestPermissions(
                    activity,
                    toRequest.toArray(new String[0]),
                    REQ_RUNTIME_PERMISSIONS
            );
        }

        JSObject ret = new JSObject();
        ret.put("requestedCount", toRequest.size());
        call.resolve(ret);
    }

    @PluginMethod
    public void requestPermission(PluginCall call) {
        String permission = call.getString("permission", "");
        Activity activity = getActivity();
        Context context = getContext();
        if (activity == null) {
            call.reject("Activity unavailable");
            return;
        }

        try {
            switch (permission) {
                case "accessibilityService": {
                    Intent intent = new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS);
                    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    context.startActivity(intent);
                    break;
                }
                case "usageStatsAccess": {
                    Intent intent = new Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS);
                    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    context.startActivity(intent);
                    break;
                }
                case "systemAlertOverlay": {
                    Intent intent = new Intent(
                            Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                            Uri.parse("package:" + context.getPackageName())
                    );
                    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    context.startActivity(intent);
                    break;
                }
                case "notifications": {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                            && ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS)
                            != PackageManager.PERMISSION_GRANTED) {
                        ActivityCompat.requestPermissions(
                                activity,
                                new String[]{Manifest.permission.POST_NOTIFICATIONS},
                                REQ_RUNTIME_PERMISSIONS + 1
                        );
                    } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                        Intent intent = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
                        intent.putExtra(Settings.EXTRA_APP_PACKAGE, context.getPackageName());
                        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        context.startActivity(intent);
                    } else {
                        Intent intent = new Intent(
                                Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                                Uri.parse("package:" + context.getPackageName())
                        );
                        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        context.startActivity(intent);
                    }
                    break;
                }
                case "voiceInterruptEngine": {
                    if (ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO)
                            != PackageManager.PERMISSION_GRANTED) {
                        ActivityCompat.requestPermissions(
                                activity,
                                new String[]{Manifest.permission.RECORD_AUDIO},
                                REQ_RUNTIME_PERMISSIONS + 2
                        );
                    } else {
                        Intent intent = new Intent(
                                Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                                Uri.parse("package:" + context.getPackageName())
                        );
                        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        context.startActivity(intent);
                    }
                    break;
                }
                case "batteryOptimizationExempt": {
                    Intent intent = new Intent(
                            Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
                            Uri.parse("package:" + context.getPackageName())
                    );
                    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    context.startActivity(intent);
                    break;
                }
                default: {
                    Intent intent = new Intent(
                            Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                            Uri.parse("package:" + context.getPackageName())
                    );
                    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    context.startActivity(intent);
                    break;
                }
            }
            JSObject ret = new JSObject();
            ret.put("launched", true);
            ret.put("permission", permission);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Unable to launch Android permission screen: " + e.getMessage());
        }
    }

    @PluginMethod
    public void getLiveForegroundContext(PluginCall call) {
        Context context = getContext();
        JSObject ret = new JSObject();
        ret.put("serviceConnected", SnapOutAccessibilityService.isServiceConnected);
        ret.put("packageName", SnapOutAccessibilityService.currentPackageName);
        ret.put("activityClass", SnapOutAccessibilityService.currentActivityClass);
        ret.put("visibleText", SnapOutAccessibilityService.currentVisibleText);
        ret.put("lastEventTimestampMs", SnapOutAccessibilityService.lastEventTimestampMs);

        long sessionSec = 0L;
        if (SnapOutAccessibilityService.sessionStartMs > 0L) {
            sessionSec = Math.max(0L, (System.currentTimeMillis() - SnapOutAccessibilityService.sessionStartMs) / 1000L);
        }
        ret.put("sessionSeconds", sessionSec);

        JSObject usageByPackage = new JSObject();
        if (hasUsageStatsPermission(context)) {
            try {
                UsageStatsManager usm = (UsageStatsManager) context.getSystemService(Context.USAGE_STATS_SERVICE);
                if (usm != null) {
                    Calendar cal = Calendar.getInstance();
                    cal.set(Calendar.HOUR_OF_DAY, 0);
                    cal.set(Calendar.MINUTE, 0);
                    cal.set(Calendar.SECOND, 0);
                    cal.set(Calendar.MILLISECOND, 0);
                    Map<String, UsageStats> stats = usm.queryAndAggregateUsageStats(
                            cal.getTimeInMillis(),
                            System.currentTimeMillis()
                    );
                    if (stats != null) {
                        String[] tracked = new String[]{
                                "com.instagram.android",
                                "com.google.android.youtube",
                                "com.zhiliaoapp.musically",
                                "com.twitter.android"
                        };
                        for (String pkg : tracked) {
                            UsageStats us = stats.get(pkg);
                            if (us != null) {
                                usageByPackage.put(pkg, us.getTotalTimeInForeground() / 1000L);
                            }
                        }
                    }
                }
            } catch (Exception ignored) {
                // Ignore transient UsageStats errors
            }
        }
        ret.put("todayUsageSecondsByPackage", usageByPackage);
        call.resolve(ret);
    }

    @PluginMethod
    public void saveProviderSecrets(PluginCall call) {
        String payload = call.getString("payload", "");
        try {
            SharedPreferences prefs = getContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            prefs.edit().putString(PREF_SECRETS_JSON, payload != null ? payload : "").apply();
            JSObject ret = new JSObject();
            ret.put("saved", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Unable to save secrets: " + e.getMessage());
        }
    }

    @PluginMethod
    public void loadProviderSecrets(PluginCall call) {
        try {
            SharedPreferences prefs = getContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            String payload = prefs.getString(PREF_SECRETS_JSON, "");
            JSObject ret = new JSObject();
            ret.put("payload", payload != null ? payload : "");
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Unable to load secrets: " + e.getMessage());
        }
    }

    @PluginMethod
    public void getClipboardText(PluginCall call) {
        try {
            ClipboardManager clipboard = (ClipboardManager) getContext().getSystemService(Context.CLIPBOARD_SERVICE);
            String text = "";
            if (clipboard != null && clipboard.hasPrimaryClip()) {
                ClipData clip = clipboard.getPrimaryClip();
                if (clip != null && clip.getItemCount() > 0) {
                    CharSequence coerced = clip.getItemAt(0).coerceToText(getContext());
                    if (coerced != null) {
                        text = coerced.toString();
                    }
                }
            }
            JSObject ret = new JSObject();
            ret.put("text", text);
            call.resolve(ret);
        } catch (Exception e) {
            JSObject ret = new JSObject();
            ret.put("text", "");
            call.resolve(ret);
        }
    }

    private boolean isAccessibilityServiceEnabled(Context context) {
        if (SnapOutAccessibilityService.isServiceConnected) {
            return true;
        }
        try {
            int enabled = Settings.Secure.getInt(
                    context.getContentResolver(),
                    Settings.Secure.ACCESSIBILITY_ENABLED,
                    0
            );
            if (enabled != 1) {
                return false;
            }
            String settingValue = Settings.Secure.getString(
                    context.getContentResolver(),
                    Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES
            );
            if (settingValue == null) {
                return false;
            }
            ComponentName expected = new ComponentName(context, SnapOutAccessibilityService.class);
            TextUtils.SimpleStringSplitter splitter = new TextUtils.SimpleStringSplitter(':');
            splitter.setString(settingValue);
            while (splitter.hasNext()) {
                String comp = splitter.next();
                if (comp.equalsIgnoreCase(expected.flattenToString())
                        || comp.equalsIgnoreCase(expected.flattenToShortString())) {
                    return true;
                }
            }
        } catch (Exception ignored) {
            return false;
        }
        return false;
    }

    private boolean hasUsageStatsPermission(Context context) {
        try {
            AppOpsManager appOps = (AppOpsManager) context.getSystemService(Context.APP_OPS_SERVICE);
            if (appOps == null) {
                return false;
            }
            int mode;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                mode = appOps.unsafeCheckOpNoThrow(
                        AppOpsManager.OPSTR_GET_USAGE_STATS,
                        Process.myUid(),
                        context.getPackageName()
                );
            } else {
                mode = appOps.checkOpNoThrow(
                        AppOpsManager.OPSTR_GET_USAGE_STATS,
                        Process.myUid(),
                        context.getPackageName()
                );
            }
            return mode == AppOpsManager.MODE_ALLOWED;
        } catch (Exception ignored) {
            return false;
        }
    }

    private boolean hasOverlayPermission(Context context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            return Settings.canDrawOverlays(context);
        }
        return true;
    }

    private boolean hasNotificationsPermission(Context context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            return ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS)
                    == PackageManager.PERMISSION_GRANTED;
        }
        return NotificationManagerCompat.from(context).areNotificationsEnabled();
    }

    private boolean hasMicrophonePermission(Context context) {
        return ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO)
                == PackageManager.PERMISSION_GRANTED;
    }

    private boolean isIgnoringBatteryOptimizations(Context context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            PowerManager pm = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
            return pm != null && pm.isIgnoringBatteryOptimizations(context.getPackageName());
        }
        return true;
    }
}
