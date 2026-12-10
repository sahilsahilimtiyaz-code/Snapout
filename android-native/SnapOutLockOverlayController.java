package com.snapout.guardian;

import android.accessibilityservice.AccessibilityService;
import android.content.Context;
import android.graphics.Color;
import android.graphics.PixelFormat;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.MediaPlayer;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;
import android.text.InputType;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.Random;
import java.util.Set;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Draws a true full-screen Android system overlay (TYPE_APPLICATION_OVERLAY)
 * directly over YouTube, Instagram, TikTok, or X when the scroll limit is breached.
 * Blocks interaction with the underlying app, generates a live AI roast via the user's
 * saved AI provider, speaks it out loud (ducks background media), and enforces an
 * unlock challenge or lets the user exit straight to the Home screen.
 */
public final class SnapOutLockOverlayController {

    public interface OnOverlayClosedListener {
        void onClosed(String outcome, String roastText);
    }

    private static final Handler MAIN = new Handler(Looper.getMainLooper());
    private static final ExecutorService IO = Executors.newCachedThreadPool();
    private static final Object LOCK = new Object();

    private static volatile boolean isShowing = false;
    private static View overlayRootView = null;
    private static WindowManager windowManager = null;

    private static MediaPlayer activePlayer = null;
    private static File activeAudioFile = null;
    private static TextToSpeech activeTts = null;
    private static AudioFocusRequest activeFocusReq = null;

    private static String latestRoastText = "";
    private static boolean isCurrentlySpeaking = false;

    private SnapOutLockOverlayController() {
    }

    public static boolean isShowing() {
        return isShowing;
    }

    public static void dismiss(Context context) {
        MAIN.post(() -> removeOverlayOnMain(context));
    }

    public static boolean showLockOverlay(
            final Context context,
            final String appName,
            final String packageName,
            final long sessionSeconds,
            final long totalDailySeconds,
            final String visibleScreenText,
            final JSONObject config,
            final OnOverlayClosedListener listener
    ) {
        if (context == null) return false;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && !Settings.canDrawOverlays(context)) {
            return false;
        }

        synchronized (LOCK) {
            if (isShowing) {
                return true;
            }
            isShowing = true;
        }

        MAIN.post(() -> buildAndAttachOverlay(
                context.getApplicationContext(),
                appName,
                packageName,
                sessionSeconds,
                totalDailySeconds,
                visibleScreenText,
                config != null ? config : new JSONObject(),
                listener
        ));
        return true;
    }

    private static void buildAndAttachOverlay(
            final Context appContext,
            final String appName,
            final String packageName,
            final long sessionSeconds,
            final long totalDailySeconds,
            final String visibleScreenText,
            final JSONObject config,
            final OnOverlayClosedListener listener
    ) {
        try {
            removeOverlayOnMain(appContext);
            synchronized (LOCK) {
                isShowing = true;
            }

            final WindowManager wm = (WindowManager) appContext.getSystemService(Context.WINDOW_SERVICE);
            if (wm == null) {
                synchronized (LOCK) {
                    isShowing = false;
                }
                return;
            }
            windowManager = wm;

            final String personaId = config.optString("personaId", "drill");
            final String intensity = config.optString("intensity", "savage");
            final String challengeMode = config.optString("challengeMode", "math");
            final boolean autoSpeak = config.optBoolean("autoSpeakVoice", true);
            final boolean fallbackToEngine = config.optBoolean("fallbackToEngineVoice", true);

            // Sync Theme Studio palette (supports all 12 themes including White Light Mode & Custom)
            JSONObject themeObj = config.optJSONObject("theme");
            final boolean isLightTheme = themeObj != null && "light".equalsIgnoreCase(themeObj.optString("mode", "dark"));
            final int colCanvas = parseThemeColor(themeObj, "canvas", isLightTheme ? "#F5F7FA" : "#0A0B0E");
            final int colSurface = parseThemeColor(themeObj, "surface", isLightTheme ? "#FFFFFF" : "#141720");
            final int colSurfaceAlt = parseThemeColor(themeObj, "surfaceAlt", isLightTheme ? "#EEF2F6" : "#1A1E29");
            final int colText = parseThemeColor(themeObj, "text", isLightTheme ? "#0F172A" : "#FFFFFF");
            final int colTextSecondary = parseThemeColor(themeObj, "textSecondary", isLightTheme ? "#334155" : "#A3AAB8");
            final int colTextMuted = parseThemeColor(themeObj, "textMuted", isLightTheme ? "#64748B" : "#8E95A4");
            final int colAccent = parseThemeColor(themeObj, "accent", "#FF4D1C");
            final int colAccentFg = parseThemeColor(themeObj, "accentFg", "#FFFFFF");
            final int colBorder = isLightTheme ? Color.parseColor("#220F172A") : Color.parseColor("#26FFFFFF");
            final int colInputBg = isLightTheme ? Color.parseColor("#F1F5F9") : Color.parseColor("#0A0B0E");
            final int colRoastBorder = (colAccent & 0x00FFFFFF) | 0x66000000;
            final int colRootBg = (colCanvas & 0x00FFFFFF) | 0xFA000000;

            // Root full-screen interceptor frame that swallows Back key presses
            final FrameLayout root = new FrameLayout(appContext) {
                @Override
                public boolean dispatchKeyEvent(KeyEvent event) {
                    if (event != null && event.getKeyCode() == KeyEvent.KEYCODE_BACK) {
                        return true;
                    }
                    return super.dispatchKeyEvent(event);
                }
            };
            root.setBackgroundColor(colRootBg);
            root.setClickable(true);
            root.setFocusable(true);
            root.setFocusableInTouchMode(true);
            root.setFitsSystemWindows(true);

            final ScrollView scrollView = new ScrollView(appContext);
            scrollView.setFillViewport(true);
            FrameLayout.LayoutParams scrollLp = new FrameLayout.LayoutParams(
                    FrameLayout.LayoutParams.MATCH_PARENT,
                    FrameLayout.LayoutParams.MATCH_PARENT
            );
            root.addView(scrollView, scrollLp);

            final LinearLayout container = new LinearLayout(appContext);
            container.setOrientation(LinearLayout.VERTICAL);
            container.setGravity(Gravity.CENTER_VERTICAL);
            int padH = dp(appContext, 22);
            int padTop = dp(appContext, 48);
            int padBottom = dp(appContext, 36);
            container.setPadding(padH, padTop, padH, padBottom);
            scrollView.addView(container, new ScrollView.LayoutParams(
                    ScrollView.LayoutParams.MATCH_PARENT,
                    ScrollView.LayoutParams.WRAP_CONTENT
            ));

            // Top Brand & Lock Status Row
            LinearLayout headerRow = new LinearLayout(appContext);
            headerRow.setOrientation(LinearLayout.HORIZONTAL);
            headerRow.setGravity(Gravity.CENTER_VERTICAL);

            TextView badge = new TextView(appContext);
            badge.setText("LOCKED");
            badge.setTextColor(colAccentFg);
            badge.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11);
            badge.setTypeface(Typeface.DEFAULT_BOLD);
            badge.setPadding(dp(appContext, 10), dp(appContext, 5), dp(appContext, 10), dp(appContext, 5));
            badge.setBackground(makeRoundedBg(colAccent, colAccent, dp(appContext, 10)));
            headerRow.addView(badge);

            TextView appTitle = new TextView(appContext);
            appTitle.setText("  " + appName + " Blocked");
            appTitle.setTextColor(colText);
            appTitle.setTextSize(TypedValue.COMPLEX_UNIT_SP, 20);
            appTitle.setTypeface(Typeface.DEFAULT_BOLD);
            LinearLayout.LayoutParams titleLp = new LinearLayout.LayoutParams(
                    0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f
            );
            headerRow.addView(appTitle, titleLp);

            final Button speakBtn = new Button(appContext);
            speakBtn.setText("Mute");
            speakBtn.setAllCaps(false);
            speakBtn.setTextColor(colText);
            speakBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
            speakBtn.setPadding(dp(appContext, 14), dp(appContext, 8), dp(appContext, 14), dp(appContext, 8));
            speakBtn.setBackground(makeRoundedBg(colSurfaceAlt, colBorder, dp(appContext, 12)));
            headerRow.addView(speakBtn);

            container.addView(headerRow, makeMarginLp(appContext, 0, 0, 0, 10));

            // Live Screen Time Summary Line
            TextView statsLine = new TextView(appContext);
            statsLine.setText(
                    "Session: " + formatDuration(sessionSeconds)
                            + "   •   Today: " + formatMinutesReadable(totalDailySeconds + sessionSeconds)
                            + "   •   SnapOut Guardian Active"
            );
            statsLine.setTextColor(colTextSecondary);
            statsLine.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
            container.addView(statsLine, makeMarginLp(appContext, 0, 0, 0, 18));

            // AI Roast Card
            LinearLayout roastCard = new LinearLayout(appContext);
            roastCard.setOrientation(LinearLayout.VERTICAL);
            roastCard.setPadding(dp(appContext, 18), dp(appContext, 18), dp(appContext, 18), dp(appContext, 18));
            roastCard.setBackground(makeRoundedBg(colSurface, colRoastBorder, dp(appContext, 18)));

            TextView personaHeader = new TextView(appContext);
            personaHeader.setText(personaDisplayName(personaId) + "  •  AI Voice Interrupt");
            personaHeader.setTextColor(colAccent);
            personaHeader.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
            personaHeader.setTypeface(Typeface.DEFAULT_BOLD);
            roastCard.addView(personaHeader, makeMarginLp(appContext, 0, 0, 0, 8));

            final TextView roastBody = new TextView(appContext);
            roastBody.setText("Analyzing your live screen time on " + appName + "...");
            roastBody.setTextColor(colText);
            roastBody.setTextSize(TypedValue.COMPLEX_UNIT_SP, 17);
            roastBody.setLineSpacing(dp(appContext, 4), 1.0f);
            roastCard.addView(roastBody);

            final TextView voiceStatus = new TextView(appContext);
            voiceStatus.setText("Preparing voice interrupt...");
            voiceStatus.setTextColor(colTextMuted);
            voiceStatus.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11);
            roastCard.addView(voiceStatus, makeMarginLp(appContext, 0, 10, 0, 0));

            container.addView(roastCard, makeMarginLp(appContext, 0, 0, 0, 18));

            // Unlock Challenge Card
            LinearLayout challengeCard = new LinearLayout(appContext);
            challengeCard.setOrientation(LinearLayout.VERTICAL);
            challengeCard.setPadding(dp(appContext, 18), dp(appContext, 18), dp(appContext, 18), dp(appContext, 18));
            challengeCard.setBackground(makeRoundedBg(colSurface, colBorder, dp(appContext, 18)));

            final boolean usePhrase = "phrase".equalsIgnoreCase(challengeMode);
            final TextView challengeHeader = new TextView(appContext);
            challengeHeader.setTextColor(colText);
            challengeHeader.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
            challengeHeader.setTypeface(Typeface.DEFAULT_BOLD);
            challengeCard.addView(challengeHeader, makeMarginLp(appContext, 0, 0, 0, 10));

            final TextView promptView = new TextView(appContext);
            promptView.setTextColor(colText);
            promptView.setBackground(makeRoundedBg(colInputBg, colBorder, dp(appContext, 12)));
            promptView.setPadding(dp(appContext, 14), dp(appContext, 12), dp(appContext, 14), dp(appContext, 12));
            challengeCard.addView(promptView, makeMarginLp(appContext, 0, 0, 0, 12));

            final EditText answerInput = new EditText(appContext);
            answerInput.setTextColor(colText);
            answerInput.setHintTextColor(colTextMuted);
            answerInput.setTextSize(TypedValue.COMPLEX_UNIT_SP, 16);
            answerInput.setPadding(dp(appContext, 14), dp(appContext, 12), dp(appContext, 14), dp(appContext, 12));
            answerInput.setBackground(makeRoundedBg(colInputBg, colBorder, dp(appContext, 12)));
            answerInput.setSingleLine(true);
            challengeCard.addView(answerInput, makeMarginLp(appContext, 0, 0, 0, 10));

            final TextView errorText = new TextView(appContext);
            errorText.setTextColor(isLightTheme ? Color.parseColor("#DC2626") : Color.parseColor("#FCA5A5"));
            errorText.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
            errorText.setVisibility(View.GONE);
            challengeCard.addView(errorText, makeMarginLp(appContext, 0, 0, 0, 8));

            final Button verifyBtn = new Button(appContext);
            verifyBtn.setAllCaps(false);
            verifyBtn.setTextColor(isLightTheme ? Color.WHITE : Color.parseColor("#0A0B0E"));
            verifyBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
            verifyBtn.setTypeface(Typeface.DEFAULT_BOLD);
            verifyBtn.setPadding(dp(appContext, 16), dp(appContext, 13), dp(appContext, 16), dp(appContext, 13));
            verifyBtn.setBackground(makeRoundedBg(
                    isLightTheme ? Color.parseColor("#0F172A") : Color.WHITE,
                    isLightTheme ? Color.parseColor("#0F172A") : Color.WHITE,
                    dp(appContext, 14)
            ));
            challengeCard.addView(verifyBtn, new LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.MATCH_PARENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT
            ));

            container.addView(challengeCard, makeMarginLp(appContext, 0, 0, 0, 18));

            // Setup Challenge Data (Math 3 steps OR Focus Pledge)
            final Random rng = new Random(System.currentTimeMillis());
            final String[] pledges = new String[]{
                    "I choose focus over endless scrolling",
                    "My time is worth more than short clips",
                    "I am closing this feed and reclaiming my day"
            };
            final String targetPledge = pledges[rng.nextInt(pledges.length)];
            final int[][] mathPairs = new int[3][3];
            for (int i = 0; i < 3; i++) {
                int a = 14 + rng.nextInt(38);
                int b = 12 + rng.nextInt(35);
                mathPairs[i][0] = a;
                mathPairs[i][1] = b;
                mathPairs[i][2] = a + b;
            }
            final int[] stepIndex = new int[]{0};

            if (usePhrase) {
                challengeHeader.setText("Type Focus Pledge to Unlock");
                promptView.setText(targetPledge);
                promptView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
                answerInput.setInputType(InputType.TYPE_CLASS_TEXT);
                answerInput.setHint("Type the exact pledge above...");
                verifyBtn.setText("Verify Pledge & Unlock");
            } else {
                challengeHeader.setText("Solve 3 Math Checks to Unlock  (1 / 3)");
                promptView.setText(mathPairs[0][0] + " + " + mathPairs[0][1] + " = ?");
                promptView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 22);
                promptView.setTypeface(Typeface.MONOSPACE, Typeface.BOLD);
                answerInput.setInputType(InputType.TYPE_CLASS_NUMBER);
                answerInput.setHint("Enter answer...");
                verifyBtn.setText("Check Answer");
            }

            verifyBtn.setOnClickListener(v -> {
                String entered = answerInput.getText() != null ? answerInput.getText().toString().trim() : "";
                if (usePhrase) {
                    if (entered.equalsIgnoreCase(targetPledge)) {
                        stopAllAudio(appContext);
                        removeOverlayOnMain(appContext);
                        if (listener != null) {
                            listener.onClosed("unlocked", latestRoastText);
                        }
                    } else {
                        errorText.setText("Type the exact focus pledge above to unlock.");
                        errorText.setVisibility(View.VISIBLE);
                    }
                } else {
                    int idx = stepIndex[0];
                    int expected = mathPairs[idx][2];
                    int parsed = -999999;
                    try {
                        parsed = Integer.parseInt(entered);
                    } catch (Exception ignored) {
                        // Invalid integer
                    }
                    if (parsed == expected) {
                        errorText.setVisibility(View.GONE);
                        answerInput.setText("");
                        stepIndex[0] = idx + 1;
                        if (stepIndex[0] >= 3) {
                            stopAllAudio(appContext);
                            removeOverlayOnMain(appContext);
                            if (listener != null) {
                                listener.onClosed("unlocked", latestRoastText);
                            }
                        } else {
                            int next = stepIndex[0];
                            challengeHeader.setText("Solve 3 Math Checks to Unlock  (" + (next + 1) + " / 3)");
                            promptView.setText(mathPairs[next][0] + " + " + mathPairs[next][1] + " = ?");
                            verifyBtn.setText(next == 2 ? "Verify & Unlock App" : "Check Answer");
                        }
                    } else {
                        errorText.setText("Not quite. Solve " + mathPairs[idx][0] + " + " + mathPairs[idx][1] + " to continue.");
                        errorText.setVisibility(View.VISIBLE);
                    }
                }
            });

            // Primary Healthy Exit CTA — kicks straight to Android Home screen!
            Button closeAppBtn = new Button(appContext);
            closeAppBtn.setText("Close " + appName + " & Walk Away (+15m Streak)");
            closeAppBtn.setAllCaps(false);
            closeAppBtn.setTextColor(colAccentFg);
            closeAppBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
            closeAppBtn.setTypeface(Typeface.DEFAULT_BOLD);
            closeAppBtn.setPadding(dp(appContext, 18), dp(appContext, 15), dp(appContext, 18), dp(appContext, 15));
            closeAppBtn.setBackground(makeRoundedBg(colAccent, colAccent, dp(appContext, 16)));
            closeAppBtn.setOnClickListener(v -> {
                stopAllAudio(appContext);
                removeOverlayOnMain(appContext);
                SnapOutAccessibilityService.performHomeEscape();
                if (listener != null) {
                    listener.onClosed("walked_away", latestRoastText);
                }
            });
            container.addView(closeAppBtn, new LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.MATCH_PARENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT
            ));

            speakBtn.setOnClickListener(v -> {
                if (isCurrentlySpeaking) {
                    stopAllAudio(appContext);
                    speakBtn.setText("Speak");
                    voiceStatus.setText("Voice muted.");
                } else if (latestRoastText != null && !latestRoastText.isEmpty()) {
                    speakBtn.setText("Mute");
                    voiceStatus.setText("Speaking roast...");
                    IO.execute(() -> speakRoastAudio(
                            appContext,
                            latestRoastText,
                            personaId,
                            config,
                            fallbackToEngine,
                            voiceStatus,
                            speakBtn
                    ));
                }
            });

            // Full-Screen WindowManager LayoutParams covering 100% of the Android screen
            int windowType = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                    ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
                    : WindowManager.LayoutParams.TYPE_PHONE;

            WindowManager.LayoutParams params = new WindowManager.LayoutParams(
                    WindowManager.LayoutParams.MATCH_PARENT,
                    WindowManager.LayoutParams.MATCH_PARENT,
                    windowType,
                    WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN
                            | WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
                            | WindowManager.LayoutParams.FLAG_WATCH_OUTSIDE_TOUCH,
                    PixelFormat.TRANSLUCENT
            );
            params.gravity = Gravity.TOP | Gravity.START;
            params.softInputMode = WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                params.layoutInDisplayCutoutMode =
                        WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            }

            wm.addView(root, params);
            overlayRootView = root;

            // Immediately request transient audio focus so YouTube / Reels / TikTok pauses or ducks
            requestAudioFocus(appContext);

            // Generate live AI roast + speak it in background thread
            IO.execute(() -> {
                String roast = generateLiveNativeRoast(
                        appName,
                        packageName,
                        sessionSeconds,
                        totalDailySeconds,
                        visibleScreenText,
                        personaId,
                        intensity,
                        config
                );
                latestRoastText = roast;

                MAIN.post(() -> {
                    roastBody.setText("“" + roast + "”");
                    voiceStatus.setText(autoSpeak ? "Speaking roast out loud..." : "Auto-speak paused. Tap Speak.");
                });

                if (autoSpeak) {
                    speakRoastAudio(
                            appContext,
                            roast,
                            personaId,
                            config,
                            fallbackToEngine,
                            voiceStatus,
                            speakBtn
                    );
                } else {
                    MAIN.post(() -> speakBtn.setText("Speak"));
                }
            });
        } catch (Exception e) {
            synchronized (LOCK) {
                isShowing = false;
            }
        }
    }

    private static void removeOverlayOnMain(Context context) {
        stopAllAudio(context);
        if (overlayRootView != null && windowManager != null) {
            try {
                windowManager.removeViewImmediate(overlayRootView);
            } catch (Exception ignored) {
                try {
                    windowManager.removeView(overlayRootView);
                } catch (Exception ignored2) {
                    // Ignore detach errors
                }
            }
        }
        overlayRootView = null;
        synchronized (LOCK) {
            isShowing = false;
        }
    }

    private static String generateLiveNativeRoast(
            String appName,
            String packageName,
            long sessionSeconds,
            long totalDailySeconds,
            String visibleScreenText,
            String personaId,
            String intensity,
            JSONObject config
    ) {
        String fallbackRoast = buildFallbackRoast(appName, sessionSeconds, totalDailySeconds, personaId);
        try {
            JSONObject aiCfg = config.optJSONObject("aiConfig");
            if (aiCfg == null) {
                return fallbackRoast;
            }
            String provider = aiCfg.optString("provider", "google");
            String apiKey = aiCfg.optString("apiKey", "").trim();
            String model = aiCfg.optString("model", "").trim();
            if (apiKey.isEmpty()) {
                return fallbackRoast;
            }

            String snippet = (visibleScreenText != null && !visibleScreenText.trim().isEmpty())
                    ? visibleScreenText.trim()
                    : "scrolling short-form videos";
            if (snippet.length() > 180) {
                snippet = snippet.substring(0, 180);
            }

            String systemPrompt = "You are " + personaDisplayName(personaId)
                    + ", an AI anti-doomscroll voice interrupting a user on Android. "
                    + "Roast intensity: " + intensity + ". "
                    + "Respond in 2 punchy spoken sentences (under 42 words total), no markdown, no hashtags, no emojis. "
                    + "Directly reference their live screen time and what they were watching, then order them to put the phone down.";

            String userPrompt = "App: " + appName + " (" + packageName + "). "
                    + "Continuous session: " + formatDuration(sessionSeconds) + ". "
                    + "Total today: " + formatMinutesReadable(totalDailySeconds + sessionSeconds) + ". "
                    + "Live screen text detected: " + snippet + ". "
                    + "Deliver the spoken roast now.";

            if ("google".equalsIgnoreCase(provider)) {
                String modelId = model.isEmpty() ? "gemini-2.5-flash" : model;
                String url = "https://generativelanguage.googleapis.com/v1beta/models/"
                        + modelId + ":generateContent?key=" + apiKey;
                JSONObject payload = new JSONObject();
                JSONObject sysInst = new JSONObject();
                sysInst.put("parts", new JSONArray().put(new JSONObject().put("text", systemPrompt)));
                payload.put("systemInstruction", sysInst);
                JSONObject userContent = new JSONObject();
                userContent.put("role", "user");
                userContent.put("parts", new JSONArray().put(new JSONObject().put("text", userPrompt)));
                payload.put("contents", new JSONArray().put(userContent));

                String resp = postJson(url, payload.toString(), null, null);
                if (resp != null) {
                    JSONObject json = new JSONObject(resp);
                    JSONArray candidates = json.optJSONArray("candidates");
                    if (candidates != null && candidates.length() > 0) {
                        JSONObject content = candidates.getJSONObject(0).optJSONObject("content");
                        if (content != null) {
                            JSONArray parts = content.optJSONArray("parts");
                            if (parts != null && parts.length() > 0) {
                                String text = parts.getJSONObject(0).optString("text", "").trim();
                                if (!text.isEmpty()) {
                                    return cleanSpokenText(text);
                                }
                            }
                        }
                    }
                }
                return fallbackRoast;
            }

            String endpoint;
            String defaultModel;
            if ("openrouter".equalsIgnoreCase(provider)) {
                endpoint = "https://openrouter.ai/api/v1/chat/completions";
                defaultModel = "openai/gpt-4o-mini";
            } else if ("grok".equalsIgnoreCase(provider)) {
                endpoint = "https://api.x.ai/v1/chat/completions";
                defaultModel = "grok-3-mini";
            } else if ("opencode-zen".equalsIgnoreCase(provider)) {
                endpoint = "https://opencode.ai/zen/v1/chat/completions";
                defaultModel = "big-pickle";
            } else {
                return fallbackRoast;
            }

            JSONObject payload = new JSONObject();
            payload.put("model", model.isEmpty() ? defaultModel : model);
            payload.put("temperature", 0.9);
            payload.put("max_tokens", 120);
            JSONArray messages = new JSONArray();
            messages.put(new JSONObject().put("role", "system").put("content", systemPrompt));
            messages.put(new JSONObject().put("role", "user").put("content", userPrompt));
            payload.put("messages", messages);

            String resp = postJson(endpoint, payload.toString(), "Bearer " + apiKey, provider);
            if (resp != null) {
                JSONObject json = new JSONObject(resp);
                JSONArray choices = json.optJSONArray("choices");
                if (choices != null && choices.length() > 0) {
                    JSONObject msg = choices.getJSONObject(0).optJSONObject("message");
                    if (msg != null) {
                        String text = msg.optString("content", "").trim();
                        if (!text.isEmpty()) {
                            return cleanSpokenText(text);
                        }
                    }
                }
            }
        } catch (Exception ignored) {
            // Fall through to instant local persona roast
        }
        return fallbackRoast;
    }

    private static void speakRoastAudio(
            Context context,
            String text,
            String personaId,
            JSONObject config,
            boolean fallbackToEngine,
            TextView voiceStatus,
            Button speakBtn
    ) {
        JSONObject ttsCfg = config.optJSONObject("ttsConfig");
        String provider = ttsCfg != null ? ttsCfg.optString("provider", "snapout-engine") : "snapout-engine";
        String apiKey = ttsCfg != null ? ttsCfg.optString("apiKey", "").trim() : "";
        String voiceId = ttsCfg != null ? ttsCfg.optString("voiceId", "").trim() : "";
        String modelId = ttsCfg != null ? ttsCfg.optString("modelId", "").trim() : "";

        // Try Fish Audio or ElevenLabs if selected and key is present
        if ("fish-audio".equalsIgnoreCase(provider) && !apiKey.isEmpty()) {
            byte[] mp3 = fetchFishAudioMp3(text, apiKey, voiceId, modelId.isEmpty() ? "s2.1-pro-free" : modelId);
            if (mp3 != null && mp3.length > 128) {
                if (playMp3Bytes(context, mp3, voiceStatus, speakBtn, "Fish Audio")) {
                    return;
                }
            }
        } else if ("elevenlabs".equalsIgnoreCase(provider) && !apiKey.isEmpty() && !voiceId.isEmpty()) {
            byte[] mp3 = fetchElevenLabsMp3(text, apiKey, voiceId, modelId.isEmpty() ? "eleven_turbo_v2_5" : modelId);
            if (mp3 != null && mp3.length > 128) {
                if (playMp3Bytes(context, mp3, voiceStatus, speakBtn, "ElevenLabs")) {
                    return;
                }
            }
        }

        // Default or fallback: Built-in SnapOut Pro Neural Voice Engine (always free!)
        if ("snapout-engine".equalsIgnoreCase(provider) || fallbackToEngine || apiKey.isEmpty()) {
            speakWithAndroidNeuralEngine(context, text, personaId, voiceStatus, speakBtn);
        } else {
            MAIN.post(() -> {
                voiceStatus.setText("External TTS unavailable. Enable Engine Fallback in Settings.");
                speakBtn.setText("Speak");
            });
        }
    }

    private static byte[] fetchFishAudioMp3(String text, String apiKey, String voiceId, String modelId) {
        byte[] attempt = callFishAudio(text, apiKey, voiceId, modelId);
        if (attempt != null) return attempt;
        if (!"s2.1-pro-free".equalsIgnoreCase(modelId)) {
            return callFishAudio(text, apiKey, voiceId, "s2.1-pro-free");
        }
        return null;
    }

    private static byte[] callFishAudio(String text, String apiKey, String voiceId, String modelHeader) {
        HttpURLConnection conn = null;
        try {
            URL url = new URL("https://api.fish.audio/v1/tts");
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("POST");
            conn.setConnectTimeout(15000);
            conn.setReadTimeout(25000);
            conn.setDoOutput(true);
            conn.setRequestProperty("Authorization", "Bearer " + apiKey);
            conn.setRequestProperty("Content-Type", "application/json");
            conn.setRequestProperty("model", modelHeader);

            JSONObject body = new JSONObject();
            body.put("text", text);
            body.put("format", "mp3");
            body.put("mp3_bitrate", 128);
            if (voiceId != null && !voiceId.isEmpty()) {
                body.put("reference_id", voiceId);
            }

            try (OutputStream os = conn.getOutputStream()) {
                os.write(body.toString().getBytes(StandardCharsets.UTF_8));
            }
            int code = conn.getResponseCode();
            if (code >= 200 && code < 300) {
                return readAllBytes(conn.getInputStream());
            }
        } catch (Exception ignored) {
            // Fall through to free retry / neural engine
        } finally {
            if (conn != null) conn.disconnect();
        }
        return null;
    }

    private static byte[] fetchElevenLabsMp3(String text, String apiKey, String voiceId, String modelId) {
        HttpURLConnection conn = null;
        try {
            URL url = new URL("https://api.elevenlabs.io/v1/text-to-speech/" + voiceId + "?output_format=mp3_44100_128");
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("POST");
            conn.setConnectTimeout(15000);
            conn.setReadTimeout(25000);
            conn.setDoOutput(true);
            conn.setRequestProperty("xi-api-key", apiKey);
            conn.setRequestProperty("Content-Type", "application/json");
            conn.setRequestProperty("Accept", "audio/mpeg");

            JSONObject body = new JSONObject();
            body.put("text", text);
            body.put("model_id", modelId);

            try (OutputStream os = conn.getOutputStream()) {
                os.write(body.toString().getBytes(StandardCharsets.UTF_8));
            }
            int code = conn.getResponseCode();
            if (code >= 200 && code < 300) {
                return readAllBytes(conn.getInputStream());
            }
        } catch (Exception ignored) {
            // Fall through to neural engine
        } finally {
            if (conn != null) conn.disconnect();
        }
        return null;
    }

    private static boolean playMp3Bytes(
            Context context,
            byte[] bytes,
            TextView voiceStatus,
            Button speakBtn,
            String providerLabel
    ) {
        try {
            stopAllAudio(context);
            File temp = new File(context.getCacheDir(), "snapout_lock_voice_" + System.currentTimeMillis() + ".mp3");
            try (FileOutputStream fos = new FileOutputStream(temp)) {
                fos.write(bytes);
                fos.flush();
            }
            MediaPlayer mp = new MediaPlayer();
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                mp.setAudioAttributes(
                        new AudioAttributes.Builder()
                                .setUsage(AudioAttributes.USAGE_MEDIA)
                                .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                                .build()
                );
            }
            mp.setDataSource(temp.getAbsolutePath());
            mp.prepare();
            activePlayer = mp;
            activeAudioFile = temp;
            isCurrentlySpeaking = true;

            MAIN.post(() -> {
                voiceStatus.setText("Speaking via " + providerLabel + "...");
                speakBtn.setText("Mute");
            });

            mp.setOnCompletionListener(player -> {
                isCurrentlySpeaking = false;
                abandonAudioFocus(context);
                MAIN.post(() -> {
                    voiceStatus.setText("Roast delivered via " + providerLabel + ".");
                    speakBtn.setText("Speak");
                });
            });
            mp.start();
            return true;
        } catch (Exception e) {
            isCurrentlySpeaking = false;
            return false;
        }
    }

    private static void speakWithAndroidNeuralEngine(
            Context context,
            String text,
            String personaId,
            TextView voiceStatus,
            Button speakBtn
    ) {
        final CountDownLatch latch = new CountDownLatch(1);
        final boolean[] ok = new boolean[]{false};
        final TextToSpeech[] holder = new TextToSpeech[1];

        try {
            TextToSpeech.OnInitListener initListener = status -> {
                ok[0] = (status == TextToSpeech.SUCCESS);
                latch.countDown();
            };
            holder[0] = new TextToSpeech(context, initListener, "com.google.android.tts");
            latch.await(3, TimeUnit.SECONDS);

            if (!ok[0]) {
                if (holder[0] != null) holder[0].shutdown();
                final CountDownLatch latch2 = new CountDownLatch(1);
                holder[0] = new TextToSpeech(context, status -> {
                    ok[0] = (status == TextToSpeech.SUCCESS);
                    latch2.countDown();
                });
                latch2.await(3, TimeUnit.SECONDS);
            }

            if (!ok[0] || holder[0] == null) {
                MAIN.post(() -> {
                    voiceStatus.setText("Voice engine unavailable on device.");
                    speakBtn.setText("Speak");
                });
                return;
            }

            TextToSpeech tts = holder[0];
            activeTts = tts;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                tts.setAudioAttributes(
                        new AudioAttributes.Builder()
                                .setUsage(AudioAttributes.USAGE_MEDIA)
                                .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                                .build()
                );
                Voice best = pickNeuralVoice(tts, personaId);
                if (best != null) {
                    tts.setVoice(best);
                } else {
                    tts.setLanguage(Locale.US);
                }
            } else {
                tts.setLanguage(Locale.US);
            }

            float rate = 1.04f;
            float pitch = 0.96f;
            if ("drill".equals(personaId)) {
                rate = 1.07f;
                pitch = 0.88f;
            } else if ("mom".equals(personaId)) {
                rate = 0.95f;
                pitch = 1.04f;
            } else if ("bestie".equals(personaId)) {
                rate = 1.09f;
                pitch = 1.08f;
            } else if ("stoic".equals(personaId)) {
                rate = 0.90f;
                pitch = 0.84f;
            }
            tts.setSpeechRate(rate);
            tts.setPitch(pitch);

            isCurrentlySpeaking = true;
            MAIN.post(() -> {
                voiceStatus.setText("Speaking via SnapOut Pro Neural Engine...");
                speakBtn.setText("Mute");
            });

            tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                @Override
                public void onStart(String utteranceId) {
                    isCurrentlySpeaking = true;
                }

                @Override
                public void onDone(String utteranceId) {
                    isCurrentlySpeaking = false;
                    abandonAudioFocus(context);
                    MAIN.post(() -> {
                        voiceStatus.setText("Roast delivered via SnapOut Pro Engine.");
                        speakBtn.setText("Speak");
                    });
                }

                @Override
                public void onError(String utteranceId) {
                    isCurrentlySpeaking = false;
                    abandonAudioFocus(context);
                    MAIN.post(() -> speakBtn.setText("Speak"));
                }
            });

            Bundle params = new Bundle();
            params.putInt(TextToSpeech.Engine.KEY_PARAM_STREAM, AudioManager.STREAM_MUSIC);
            params.putFloat(TextToSpeech.Engine.KEY_PARAM_VOLUME, 1.0f);
            tts.speak(text, TextToSpeech.QUEUE_FLUSH, params, "snapout_lock_" + System.currentTimeMillis());
        } catch (Exception e) {
            isCurrentlySpeaking = false;
            MAIN.post(() -> speakBtn.setText("Speak"));
        }
    }

    private static Voice pickNeuralVoice(TextToSpeech tts, String personaId) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.LOLLIPOP) return null;
        try {
            Set<Voice> voices = tts.getVoices();
            if (voices == null || voices.isEmpty()) return null;
            Voice best = null;
            int bestScore = Integer.MIN_VALUE;
            for (Voice v : voices) {
                if (v == null || v.getLocale() == null) continue;
                if (!"en".equalsIgnoreCase(v.getLocale().getLanguage())) continue;
                String name = v.getName() != null ? v.getName().toLowerCase(Locale.US) : "";
                int score = 0;
                if (v.getQuality() >= Voice.QUALITY_VERY_HIGH) score += 140;
                else if (v.getQuality() >= Voice.QUALITY_HIGH) score += 90;
                if (name.contains("network") || name.contains("neural") || name.contains("studio")) score += 60;
                if ("mom".equals(personaId) && (name.contains("tpc") || name.contains("sfg") || name.contains("iob"))) score += 70;
                if ("drill".equals(personaId) && (name.contains("tpd") || name.contains("iol") || name.contains("gbd"))) score += 70;
                if ("stoic".equals(personaId) && (name.contains("rjs") || name.contains("gbd") || name.contains("tpd"))) score += 70;
                if ("bestie".equals(personaId) && (name.contains("iom") || name.contains("tpf") || name.contains("iog"))) score += 70;
                if (score > bestScore) {
                    bestScore = score;
                    best = v;
                }
            }
            return best;
        } catch (Exception ignored) {
            return null;
        }
    }

    private static void stopAllAudio(Context context) {
        isCurrentlySpeaking = false;
        if (activePlayer != null) {
            try {
                if (activePlayer.isPlaying()) activePlayer.stop();
                activePlayer.release();
            } catch (Exception ignored) {
                // Ignore
            }
            activePlayer = null;
        }
        if (activeAudioFile != null) {
            try {
                //noinspection ResultOfMethodCallIgnored
                activeAudioFile.delete();
            } catch (Exception ignored) {
                // Ignore
            }
            activeAudioFile = null;
        }
        if (activeTts != null) {
            try {
                activeTts.stop();
                activeTts.shutdown();
            } catch (Exception ignored) {
                // Ignore
            }
            activeTts = null;
        }
        abandonAudioFocus(context);
    }

    private static void requestAudioFocus(Context context) {
        try {
            AudioManager am = (AudioManager) context.getSystemService(Context.AUDIO_SERVICE);
            if (am == null) return;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                AudioFocusRequest req = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
                        .setAudioAttributes(
                                new AudioAttributes.Builder()
                                        .setUsage(AudioAttributes.USAGE_MEDIA)
                                        .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                                        .build()
                        )
                        .build();
                activeFocusReq = req;
                am.requestAudioFocus(req);
            } else {
                //noinspection deprecation
                am.requestAudioFocus(null, AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN_TRANSIENT);
            }
        } catch (Exception ignored) {
            // Ignore
        }
    }

    private static void abandonAudioFocus(Context context) {
        try {
            if (context == null) return;
            AudioManager am = (AudioManager) context.getSystemService(Context.AUDIO_SERVICE);
            if (am == null) return;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && activeFocusReq != null) {
                am.abandonAudioFocusRequest(activeFocusReq);
                activeFocusReq = null;
            }
        } catch (Exception ignored) {
            // Ignore
        }
    }

    private static String postJson(String urlStr, String body, String authHeader, String provider) {
        HttpURLConnection conn = null;
        try {
            URL url = new URL(urlStr);
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("POST");
            conn.setConnectTimeout(12000);
            conn.setReadTimeout(20000);
            conn.setDoOutput(true);
            conn.setRequestProperty("Content-Type", "application/json");
            if (authHeader != null && !authHeader.isEmpty()) {
                conn.setRequestProperty("Authorization", authHeader);
            }
            if ("openrouter".equalsIgnoreCase(provider)) {
                conn.setRequestProperty("HTTP-Referer", "https://snapout.guardian.app");
                conn.setRequestProperty("X-Title", "SnapOut Guardian");
            }
            try (OutputStream os = conn.getOutputStream()) {
                os.write(body.getBytes(StandardCharsets.UTF_8));
            }
            int code = conn.getResponseCode();
            if (code >= 200 && code < 300) {
                byte[] bytes = readAllBytes(conn.getInputStream());
                return new String(bytes, StandardCharsets.UTF_8);
            }
        } catch (Exception ignored) {
            // Fall through
        } finally {
            if (conn != null) conn.disconnect();
        }
        return null;
    }

    private static byte[] readAllBytes(InputStream in) throws Exception {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        try (InputStream stream = in) {
            byte[] buf = new byte[8192];
            int n;
            while ((n = stream.read(buf)) != -1) {
                out.write(buf, 0, n);
            }
        }
        return out.toByteArray();
    }

    private static String cleanSpokenText(String raw) {
        return raw.replace("\"", "").replace("*", "").replace("#", "").replaceAll("\\s+", " ").trim();
    }

    private static String buildFallbackRoast(String appName, long sessionSeconds, long totalDailySeconds, String personaId) {
        String dur = formatDuration(sessionSeconds);
        String total = formatMinutesReadable(totalDailySeconds + sessionSeconds);
        if ("mom".equals(personaId)) {
            return "You have spent " + dur + " nonstop on " + appName + " and " + total + " today. Put the phone down right now and go do something real.";
        }
        if ("bestie".equals(personaId)) {
            return "Bestie, " + dur + " straight on " + appName + " with " + total + " today is wild. Close the app before your brain turns into background noise.";
        }
        if ("stoic".equals(personaId)) {
            return "You just traded " + dur + " of your finite day to " + appName + ", reaching " + total + " today. Reclaim your attention and close this feed.";
        }
        return "Drop the phone right now! " + dur + " straight on " + appName + " and " + total + " wasted today. Close the app or solve the challenge to prove you are awake.";
    }

    private static String personaDisplayName(String personaId) {
        if ("mom".equals(personaId)) return "Disappointed Mom";
        if ("bestie".equals(personaId)) return "Sarcastic Best Friend";
        if ("stoic".equals(personaId)) return "Stoic Philosopher";
        return "Drill Sergeant";
    }

    private static String formatDuration(long sec) {
        long safe = Math.max(0L, sec);
        long mins = safe / 60L;
        long rem = safe % 60L;
        return String.format(Locale.US, "%02d:%02d", mins, rem);
    }

    private static String formatMinutesReadable(long sec) {
        long mins = Math.max(0L, sec / 60L);
        long h = mins / 60L;
        long m = mins % 60L;
        if (h > 0) {
            return h + "h " + m + "m";
        }
        return m + "m";
    }

    private static GradientDrawable makeRoundedBg(int fillColor, int strokeColor, int radiusPx) {
        GradientDrawable gd = new GradientDrawable();
        gd.setColor(fillColor);
        gd.setCornerRadius(radiusPx);
        gd.setStroke(2, strokeColor);
        return gd;
    }

    private static LinearLayout.LayoutParams makeMarginLp(Context ctx, int l, int t, int r, int b) {
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
        );
        lp.setMargins(dp(ctx, l), dp(ctx, t), dp(ctx, r), dp(ctx, b));
        return lp;
    }

    private static int dp(Context ctx, int value) {
        return Math.round(value * ctx.getResources().getDisplayMetrics().density);
    }

    private static int parseThemeColor(JSONObject themeObj, String key, String fallbackHex) {
        if (themeObj != null) {
            String raw = themeObj.optString(key, "").trim();
            if (!raw.isEmpty()) {
                try {
                    return Color.parseColor(raw);
                } catch (Exception ignored) {
                    // Fall through to fallback
                }
            }
        }
        return Color.parseColor(fallbackHex);
    }
}
