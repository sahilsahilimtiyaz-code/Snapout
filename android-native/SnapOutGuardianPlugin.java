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
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.MediaPlayer;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.PowerManager;
import android.os.Process;
import android.provider.Settings;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;
import android.text.TextUtils;
import android.util.Base64;
import android.util.DisplayMetrics;
import android.graphics.Color;
import android.view.Window;
import androidx.core.app.ActivityCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Calendar;
import java.util.HashSet;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

@CapacitorPlugin(name = "SnapOutGuardian")
public class SnapOutGuardianPlugin extends Plugin {
    private static final int REQ_RUNTIME_PERMISSIONS = 4100;
    private static final String PREFS_NAME = "snapout_private_prefs";
    private static final String PREF_SECRETS_JSON = "provider_secrets_json";
    private static final Set<String> ALLOWED_API_HOSTS = new HashSet<>(Arrays.asList(
            "openrouter.ai",
            "api.x.ai",
            "opencode.ai",
            "generativelanguage.googleapis.com",
            "api.elevenlabs.io",
            "api.fish.audio"
    ));

    private final ExecutorService ioExecutor = Executors.newCachedThreadPool();
    private final Object mediaLock = new Object();
    private final Object ttsLock = new Object();
    private MediaPlayer activeMediaPlayer = null;
    private File activeAudioFile = null;
    private TextToSpeech neuralTts = null;
    private boolean neuralTtsReady = false;
    private AudioFocusRequest activeFocusRequest = null;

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
        ret.put("activeAppName", SnapOutAccessibilityService.currentAppName);
        ret.put("activeCategory", SnapOutAccessibilityService.currentCategory);
        ret.put("activeLimitMinutes", SnapOutAccessibilityService.currentLimitMinutes);
        ret.put("activityClass", SnapOutAccessibilityService.currentActivityClass);
        ret.put("visibleText", SnapOutAccessibilityService.currentVisibleText);
        ret.put("lastEventTimestampMs", SnapOutAccessibilityService.lastEventTimestampMs);

        long sessionSec = SnapOutAccessibilityService.currentGuardedSessionSeconds;
        if (sessionSec <= 0L && SnapOutAccessibilityService.sessionStartMs > 0L) {
            sessionSec = Math.max(0L, (System.currentTimeMillis() - SnapOutAccessibilityService.sessionStartMs) / 1000L);
        }
        ret.put("sessionSeconds", sessionSec);

        long limitSec = Math.max(0L, SnapOutAccessibilityService.currentLimitMinutes * 60L);
        ret.put("remainingSeconds", limitSec > 0L ? Math.max(0L, limitSec - sessionSec) : 0L);

        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        ret.put(
                "detectedAppsJson",
                prefs.getString(SnapOutAccessibilityService.PREF_DETECTED_APPS_JSON, "[]")
        );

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
                        for (Map.Entry<String, UsageStats> entry : stats.entrySet()) {
                            UsageStats us = entry.getValue();
                            if (us != null && us.getTotalTimeInForeground() >= 30_000L) {
                                usageByPackage.put(entry.getKey(), us.getTotalTimeInForeground() / 1000L);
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
    public void setNativeThemeColors(PluginCall call) {
        final String statusBarHex = call.getString("statusBarColor", "#0A0B0E");
        final String navBarHex = call.getString("navBarColor", "#0A0B0E");
        final boolean isLight = Boolean.TRUE.equals(call.getBoolean("isLight", false));
        final Activity activity = getActivity();
        if (activity == null) {
            JSObject ret = new JSObject();
            ret.put("applied", false);
            call.resolve(ret);
            return;
        }
        activity.runOnUiThread(() -> {
            try {
                Window window = activity.getWindow();
                if (window != null) {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                        window.setStatusBarColor(Color.parseColor(statusBarHex));
                        window.setNavigationBarColor(Color.parseColor(navBarHex));
                    }
                    WindowInsetsControllerCompat controller = new WindowInsetsControllerCompat(
                            window,
                            window.getDecorView()
                    );
                    controller.setAppearanceLightStatusBars(isLight);
                    controller.setAppearanceLightNavigationBars(isLight);
                }
            } catch (Exception ignored) {
                // Ignore invalid color string
            }
            JSObject ret = new JSObject();
            ret.put("applied", true);
            call.resolve(ret);
        });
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
    public void syncGuardianConfig(PluginCall call) {
        String configJson = call.getString("configJson", "");
        try {
            SharedPreferences prefs = getContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            prefs.edit()
                    .putString(
                            SnapOutAccessibilityService.PREF_GUARDIAN_CONFIG_JSON,
                            configJson != null ? configJson : ""
                    )
                    .apply();
            JSObject ret = new JSObject();
            ret.put("synced", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Unable to sync guardian config: " + e.getMessage());
        }
    }

    @PluginMethod
    public void armQuickNativeTestLock(PluginCall call) {
        String packageName = call.getString("packageName", "");
        int delaySeconds = call.getInt("delaySeconds", 5);
        SnapOutAccessibilityService.armQuickTestLock(packageName, delaySeconds);
        JSObject ret = new JSObject();
        ret.put("armed", true);
        ret.put("packageName", packageName != null ? packageName : "");
        ret.put("delaySeconds", delaySeconds);
        call.resolve(ret);
    }

    @PluginMethod
    public void showNativeLockOverlay(PluginCall call) {
        final Context context = getContext();
        if (!hasOverlayPermission(context)) {
            call.reject("Display Over Other Apps permission is required to draw the full-screen phone lock.");
            return;
        }
        String appName = call.getString("appName", "Guarded App");
        String packageName = call.getString("packageName", "");
        int sessionSeconds = call.getInt("sessionSeconds", 600);
        int totalDailySeconds = call.getInt("totalDailySeconds", 1800);
        String visibleScreenText = call.getString("visibleScreenText", "");

        org.json.JSONObject config = new org.json.JSONObject();
        try {
            SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            String raw = prefs.getString(SnapOutAccessibilityService.PREF_GUARDIAN_CONFIG_JSON, "");
            if (raw != null && !raw.trim().isEmpty()) {
                config = new org.json.JSONObject(raw);
            }
        } catch (Exception ignored) {
            // Use default config
        }

        boolean shown = SnapOutLockOverlayController.showLockOverlay(
                context,
                appName != null ? appName : "Guarded App",
                packageName != null ? packageName : "",
                Math.max(0, sessionSeconds),
                Math.max(0, totalDailySeconds),
                visibleScreenText != null ? visibleScreenText : SnapOutAccessibilityService.currentVisibleText,
                config,
                null
        );

        JSObject ret = new JSObject();
        ret.put("shown", shown);
        call.resolve(ret);
    }

    @PluginMethod
    public void dismissNativeLockOverlay(PluginCall call) {
        SnapOutLockOverlayController.dismiss(getContext());
        JSObject ret = new JSObject();
        ret.put("dismissed", true);
        call.resolve(ret);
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

    @PluginMethod
    public void nativeHttpRequest(PluginCall call) {
        final String urlStr = call.getString("url", "");
        final String method = call.getString("method", "POST");
        final String body = call.getString("body", "");
        final String responseType = call.getString("responseType", "text");
        final JSObject headersObj = call.getObject("headers", new JSObject());

        if (urlStr == null || urlStr.trim().isEmpty()) {
            call.reject("Missing request URL");
            return;
        }

        ioExecutor.execute(() -> {
            HttpURLConnection conn = null;
            try {
                URL parsed = new URL(urlStr);
                String protocol = parsed.getProtocol();
                String host = parsed.getHost() != null ? parsed.getHost().toLowerCase() : "";
                if (!"https".equalsIgnoreCase(protocol) || !ALLOWED_API_HOSTS.contains(host)) {
                    call.reject("Host is not in the SnapOut official API allowlist: " + host);
                    return;
                }

                conn = (HttpURLConnection) parsed.openConnection();
                conn.setRequestMethod(method != null ? method : "POST");
                conn.setConnectTimeout(20000);
                conn.setReadTimeout(45000);
                conn.setDoInput(true);

                if (headersObj != null) {
                    Iterator<String> keys = headersObj.keys();
                    while (keys.hasNext()) {
                        String key = keys.next();
                        String val = headersObj.optString(key, "");
                        if (key != null && !key.isEmpty() && !val.isEmpty()) {
                            conn.setRequestProperty(key, val);
                        }
                    }
                }

                if ("POST".equalsIgnoreCase(method) || "PUT".equalsIgnoreCase(method)) {
                    conn.setDoOutput(true);
                    byte[] outBytes = (body != null ? body : "").getBytes(StandardCharsets.UTF_8);
                    try (OutputStream os = conn.getOutputStream()) {
                        os.write(outBytes);
                        os.flush();
                    }
                }

                int status = conn.getResponseCode();
                String contentType = conn.getContentType() != null ? conn.getContentType() : "";
                InputStream stream = status >= 400 ? conn.getErrorStream() : conn.getInputStream();

                ByteArrayOutputStream buffer = new ByteArrayOutputStream();
                if (stream != null) {
                    try (InputStream in = stream) {
                        byte[] chunk = new byte[8192];
                        int n;
                        while ((n = in.read(chunk)) != -1) {
                            buffer.write(chunk, 0, n);
                        }
                    }
                }
                byte[] bytes = buffer.toByteArray();
                boolean ok = status >= 200 && status < 300;

                JSObject ret = new JSObject();
                ret.put("status", status);
                ret.put("ok", ok);
                ret.put("contentType", contentType);
                ret.put("byteLength", bytes.length);

                if (ok && "base64".equalsIgnoreCase(responseType)) {
                    ret.put("bodyBase64", Base64.encodeToString(bytes, Base64.NO_WRAP));
                } else {
                    ret.put("body", new String(bytes, StandardCharsets.UTF_8));
                }
                call.resolve(ret);
            } catch (Exception e) {
                call.reject("Network request failed: " + e.getMessage());
            } finally {
                if (conn != null) {
                    conn.disconnect();
                }
            }
        });
    }

    @PluginMethod
    public void playAudioBase64(PluginCall call) {
        final String base64 = call.getString("base64", "");
        final String mimeType = call.getString("mimeType", "audio/mpeg");

        if (base64 == null || base64.trim().isEmpty()) {
            call.reject("Audio payload is empty.");
            return;
        }

        ioExecutor.execute(() -> {
            try {
                byte[] decoded = Base64.decode(base64.trim(), Base64.DEFAULT);
                if (decoded == null || decoded.length < 64) {
                    call.reject("Audio payload is too small or corrupted.");
                    return;
                }

                String ext = (mimeType != null && mimeType.toLowerCase().contains("wav")) ? ".wav" : ".mp3";
                File tempFile = new File(
                        getContext().getCacheDir(),
                        "snapout_voice_" + System.currentTimeMillis() + ext
                );
                try (FileOutputStream fos = new FileOutputStream(tempFile)) {
                    fos.write(decoded);
                    fos.flush();
                }

                synchronized (mediaLock) {
                    releaseActiveMediaLocked();
                    MediaPlayer mp = new MediaPlayer();
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                        mp.setAudioAttributes(
                                new AudioAttributes.Builder()
                                        .setUsage(AudioAttributes.USAGE_MEDIA)
                                        .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                                        .build()
                        );
                    }
                    mp.setDataSource(tempFile.getAbsolutePath());
                    mp.prepare();
                    final int durationMs = Math.max(0, mp.getDuration());

                    activeMediaPlayer = mp;
                    activeAudioFile = tempFile;

                    mp.setOnCompletionListener(player -> {
                        synchronized (mediaLock) {
                            releaseActiveMediaLocked();
                        }
                    });
                    mp.setOnErrorListener((player, what, extra) -> {
                        synchronized (mediaLock) {
                            releaseActiveMediaLocked();
                        }
                        return true;
                    });
                    mp.start();

                    JSObject ret = new JSObject();
                    ret.put("played", true);
                    ret.put("durationMs", durationMs);
                    call.resolve(ret);
                }
            } catch (Exception e) {
                call.reject("Android MediaPlayer failed: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void stopNativeAudio(PluginCall call) {
        synchronized (mediaLock) {
            releaseActiveMediaLocked();
        }
        synchronized (ttsLock) {
            if (neuralTts != null) {
                try {
                    neuralTts.stop();
                } catch (Exception ignored) {
                    // Ignore stop errors
                }
            }
        }
        abandonDuckAudioFocus();
        JSObject ret = new JSObject();
        ret.put("stopped", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void speakEngineVoice(PluginCall call) {
        final String text = call.getString("text", "");
        final String personaId = call.getString("personaId", "drill");
        final float rate = call.getFloat("rate", 1.0f);
        final float pitch = call.getFloat("pitch", 1.0f);

        if (text == null || text.trim().isEmpty()) {
            call.reject("Text is required for SnapOut Pro Engine voice.");
            return;
        }

        ioExecutor.execute(() -> {
            try {
                TextToSpeech tts = ensureNeuralTtsReady();
                if (tts == null) {
                    call.reject("Android Neural Speech Engine could not be initialized on this device.");
                    return;
                }

                synchronized (mediaLock) {
                    releaseActiveMediaLocked();
                }

                synchronized (ttsLock) {
                    tts.stop();
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                        tts.setAudioAttributes(
                                new AudioAttributes.Builder()
                                        .setUsage(AudioAttributes.USAGE_MEDIA)
                                        .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                                        .build()
                        );
                    }

                    Voice bestVoice = selectBestNeuralVoice(tts, personaId != null ? personaId : "drill");
                    String chosenName = "SnapOut Neural Studio";
                    if (bestVoice != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                        tts.setVoice(bestVoice);
                        chosenName = bestVoice.getName();
                    } else {
                        tts.setLanguage(Locale.US);
                    }

                    float clampedRate = Math.max(0.75f, Math.min(1.30f, rate));
                    float clampedPitch = Math.max(0.72f, Math.min(1.22f, pitch));
                    tts.setSpeechRate(clampedRate);
                    tts.setPitch(clampedPitch);

                    requestDuckAudioFocus();

                    String utteranceId = "snapout_eng_" + System.currentTimeMillis();
                    tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                        @Override
                        public void onStart(String id) {
                            // Speaking started
                        }

                        @Override
                        public void onDone(String id) {
                            abandonDuckAudioFocus();
                        }

                        @Override
                        public void onError(String id) {
                            abandonDuckAudioFocus();
                        }
                    });

                    Bundle params = new Bundle();
                    params.putInt(TextToSpeech.Engine.KEY_PARAM_STREAM, AudioManager.STREAM_MUSIC);
                    params.putFloat(TextToSpeech.Engine.KEY_PARAM_VOLUME, 1.0f);

                    int speakCode = tts.speak(
                            text.trim(),
                            TextToSpeech.QUEUE_FLUSH,
                            params,
                            utteranceId
                    );
                    if (speakCode != TextToSpeech.SUCCESS) {
                        abandonDuckAudioFocus();
                        call.reject("Android Neural Speech Engine could not start playback.");
                        return;
                    }

                    int wordCount = text.trim().split("\\s+").length;
                    int estDurationMs = Math.max(2200, Math.round((wordCount / 2.6f) * 1000f / clampedRate) + 600);

                    JSObject ret = new JSObject();
                    ret.put("spoken", true);
                    ret.put("voiceName", chosenName);
                    ret.put("estimatedDurationMs", estDurationMs);
                    call.resolve(ret);
                }
            } catch (Exception e) {
                abandonDuckAudioFocus();
                call.reject("SnapOut Neural Voice Engine error: " + e.getMessage());
            }
        });
    }

    private TextToSpeech ensureNeuralTtsReady() {
        synchronized (ttsLock) {
            if (neuralTts != null && neuralTtsReady) {
                return neuralTts;
            }
        }

        // Prefer Google Speech Services neural engine first, then default Android TTS engine
        TextToSpeech engine = initTtsInstance("com.google.android.tts");
        if (engine == null) {
            engine = initTtsInstance(null);
        }
        if (engine != null) {
            synchronized (ttsLock) {
                neuralTts = engine;
                neuralTtsReady = true;
            }
        }
        return engine;
    }

    private TextToSpeech initTtsInstance(String preferredEnginePkg) {
        final CountDownLatch latch = new CountDownLatch(1);
        final boolean[] ok = new boolean[]{false};
        final TextToSpeech[] holder = new TextToSpeech[1];

        try {
            TextToSpeech.OnInitListener listener = status -> {
                ok[0] = (status == TextToSpeech.SUCCESS);
                latch.countDown();
            };
            if (preferredEnginePkg != null) {
                holder[0] = new TextToSpeech(getContext().getApplicationContext(), listener, preferredEnginePkg);
            } else {
                holder[0] = new TextToSpeech(getContext().getApplicationContext(), listener);
            }
            latch.await(4, TimeUnit.SECONDS);
            if (ok[0] && holder[0] != null) {
                return holder[0];
            }
            if (holder[0] != null) {
                holder[0].shutdown();
            }
        } catch (Exception ignored) {
            if (holder[0] != null) {
                try {
                    holder[0].shutdown();
                } catch (Exception ignored2) {
                    // Ignore shutdown error
                }
            }
        }
        return null;
    }

    private Voice selectBestNeuralVoice(TextToSpeech tts, String personaId) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.LOLLIPOP) {
            return null;
        }
        Set<Voice> voices;
        try {
            voices = tts.getVoices();
        } catch (Exception e) {
            return null;
        }
        if (voices == null || voices.isEmpty()) {
            return null;
        }

        // Preferred Google Neural studio voice fingerprints per persona
        String[] preferredHints;
        switch (personaId) {
            case "mom":
                preferredHints = new String[]{"en-us-x-tpc", "en-us-x-sfg", "en-us-x-iob", "en-gb-x-gba", "female"};
                break;
            case "bestie":
                preferredHints = new String[]{"en-us-x-iom", "en-us-x-tpf", "en-us-x-iog", "en-au-x-aub", "en-us-x-sfg"};
                break;
            case "stoic":
                preferredHints = new String[]{"en-gb-x-rjs", "en-gb-x-gbd", "en-us-x-tpd", "en-au-x-aud", "male"};
                break;
            case "drill":
            default:
                preferredHints = new String[]{"en-us-x-tpd", "en-us-x-iol", "en-gb-x-gbd", "en-us-x-iom", "male"};
                break;
        }

        Voice best = null;
        int bestScore = Integer.MIN_VALUE;

        for (Voice v : voices) {
            if (v == null || v.getLocale() == null) continue;
            if (!"en".equalsIgnoreCase(v.getLocale().getLanguage())) continue;

            String name = v.getName() != null ? v.getName().toLowerCase(Locale.US) : "";
            int score = 0;

            int q = v.getQuality();
            if (q >= Voice.QUALITY_VERY_HIGH) {
                score += 140;
            } else if (q >= Voice.QUALITY_HIGH) {
                score += 95;
            } else if (q >= Voice.QUALITY_NORMAL) {
                score += 30;
            } else {
                score -= 100;
            }

            if (name.contains("network") || name.contains("neural") || name.contains("wavenet") || name.contains("studio")) {
                score += 65;
            } else if (name.contains("local") && q >= Voice.QUALITY_HIGH) {
                score += 45;
            }

            if ("US".equalsIgnoreCase(v.getLocale().getCountry()) || "GB".equalsIgnoreCase(v.getLocale().getCountry())) {
                score += 20;
            }

            for (int i = 0; i < preferredHints.length; i++) {
                if (name.contains(preferredHints[i])) {
                    score += (85 - i * 12);
                    break;
                }
            }

            if (v.getLatency() <= Voice.LATENCY_NORMAL) {
                score += 10;
            }

            if (score > bestScore) {
                bestScore = score;
                best = v;
            }
        }
        return best;
    }

    private void requestDuckAudioFocus() {
        try {
            AudioManager am = (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
            if (am == null) return;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                AudioFocusRequest req = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK)
                        .setAudioAttributes(
                                new AudioAttributes.Builder()
                                        .setUsage(AudioAttributes.USAGE_MEDIA)
                                        .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                                        .build()
                        )
                        .build();
                activeFocusRequest = req;
                am.requestAudioFocus(req);
            } else {
                //noinspection deprecation
                am.requestAudioFocus(null, AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK);
            }
        } catch (Exception ignored) {
            // Ignore audio focus failures
        }
    }

    private void abandonDuckAudioFocus() {
        try {
            AudioManager am = (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
            if (am == null) return;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && activeFocusRequest != null) {
                am.abandonAudioFocusRequest(activeFocusRequest);
                activeFocusRequest = null;
            }
        } catch (Exception ignored) {
            // Ignore cleanup errors
        }
    }

    private void releaseActiveMediaLocked() {
        if (activeMediaPlayer != null) {
            try {
                if (activeMediaPlayer.isPlaying()) {
                    activeMediaPlayer.stop();
                }
            } catch (Exception ignored) {
                // Ignore stop errors
            }
            try {
                activeMediaPlayer.release();
            } catch (Exception ignored) {
                // Ignore release errors
            }
            activeMediaPlayer = null;
        }
        if (activeAudioFile != null) {
            try {
                //noinspection ResultOfMethodCallIgnored
                activeAudioFile.delete();
            } catch (Exception ignored) {
                // Ignore cleanup errors
            }
            activeAudioFile = null;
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
