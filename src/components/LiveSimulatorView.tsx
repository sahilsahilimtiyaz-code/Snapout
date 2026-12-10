import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowDown,
  ArrowUp,
  Bookmark,
  Camera,
  Clock,
  FastForward,
  Flame,
  Heart,
  MessageCircle,
  Music2,
  RotateCcw,
  ScanEye,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Zap,
} from 'lucide-react';
import type {
  GuardianState,
  LivePhoneContext,
  RoastIntervention,
  UnlockChallenge,
} from '../types';
import { REEL_FEED_ITEMS, ROAST_PERSONAS } from '../data/seedData';
import {
  computeDailyStats,
  createUnlockChallenge,
  formatDuration,
  hasBreachedLimit,
} from '../utils/guardianLogic';
import {
  AI_PROVIDER_CATALOG,
  TTS_PROVIDER_CATALOG,
  buildScreenContextSummary,
} from '../utils/providerConfig';
import { fetchLiveRoast, fetchRoastVoice } from '../utils/api';
import { createRoastAudioController } from '../utils/audioPlayer';
import {
  speakWithNativeOrBrowserEngine,
  stopSnapOutEngineVoice,
} from '../utils/engineVoice';
import {
  armQuickNativeTestLock,
  detectPermissionEnvironment,
  hasNativeHttpBridge,
  serializeNativeGuardianConfig,
  showNativeLockOverlay,
  syncNativeGuardianConfig,
} from '../utils/nativeBridge';
import { LockScreenOverlay } from './LockScreenOverlay';

interface LiveSimulatorViewProps {
  state: GuardianState;
  initialAppId?: string;
  onRecordIntervention: (
    intervention: Omit<RoastIntervention, 'id' | 'timestamp' | 'savedMinutes'>
  ) => void;
  onArmShield: () => void;
  onOpenSettings: () => void;
  onExitToDashboard: () => void;
}

const ACTIVITY_LABELS: Record<string, string> = {
  reels: 'Reels Vertical Player',
  shorts: 'YouTube Shorts Shelf',
  tiktok: 'For You Video Feed',
  xfeed: 'For You Timeline Stream',
};

async function captureImageUrlToBase64(imageUrl: string): Promise<string | undefined> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        const maxW = 360;
        const scale = Math.min(1, maxW / img.naturalWidth);
        canvas.width = Math.round(img.naturalWidth * scale);
        canvas.height = Math.round(img.naturalHeight * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(undefined);
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.72));
      } catch {
        resolve(undefined);
      }
    };
    img.onerror = () => resolve(undefined);
    img.src = imageUrl;
  });
}

export function LiveSimulatorView({
  state,
  initialAppId = 'reels',
  onRecordIntervention,
  onArmShield,
  onOpenSettings,
  onExitToDashboard,
}: LiveSimulatorViewProps) {
  const [selectedAppId, setSelectedAppId] = useState(initialAppId);
  const [reelIndex, setReelIndex] = useState(0);
  const [swipeDir, setSwipeDir] = useState<1 | -1>(1);
  const [likedIds, setLikedIds] = useState<Record<string, boolean>>({});
  const [savedIds, setSavedIds] = useState<Record<string, boolean>>({});
  const [sessionSeconds, setSessionSeconds] = useState(14);
  const [reelsWatched, setReelsWatched] = useState(4);
  const [isLocked, setIsLocked] = useState(false);
  const [graceBanner, setGraceBanner] = useState<string | null>(null);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});

  // Optional user-captured real screen snapshot via getDisplayMedia
  const [capturedRealFrame, setCapturedRealFrame] = useState<string | null>(null);
  const [captureNote, setCaptureNote] = useState<string | null>(null);

  // Roast & TTS state
  const [roastText, setRoastText] = useState<string | null>(null);
  const [roastLoading, setRoastLoading] = useState(false);
  const [roastError, setRoastError] = useState<string | null>(null);
  const [voiceLoading, setVoiceLoading] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [audioData, setAudioData] = useState<{ base64: string; mimeType: string } | null>(null);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [challenge, setChallenge] = useState<UnlockChallenge>(() =>
    createUnlockChallenge(state.challengeMode, 101)
  );

  const audioControllerRef = useRef(createRoastAudioController());
  const lockTriggeredRef = useRef(false);

  const activeApp =
    state.apps.find((a) => a.id === selectedAppId) ?? state.apps[0];
  const activePersona =
    ROAST_PERSONAS.find((p) => p.id === state.personaId) ?? ROAST_PERSONAS[0];
  const activeAiProvider =
    AI_PROVIDER_CATALOG.find((p) => p.id === state.aiConfig.provider) ??
    AI_PROVIDER_CATALOG[0];
  const activeTtsProvider =
    TTS_PROVIDER_CATALOG.find((p) => p.id === state.ttsConfig.provider) ??
    TTS_PROVIDER_CATALOG[0];
  const daily = computeDailyStats(state.apps, state.dailyBudgetMinutes);
  const currentReel = REEL_FEED_ITEMS[reelIndex % REEL_FEED_ITEMS.length];
  const thresholdSeconds = Math.max(60, activeApp.limitMinutes * 60);
  const remainingToLock = Math.max(0, thresholdSeconds - sessionSeconds);

  const livePhoneContext: LivePhoneContext = {
    packageName: activeApp.packageName,
    appName: activeApp.name,
    activityScreen: ACTIVITY_LABELS[activeApp.id] ?? activeApp.feedType,
    contentCreator: `${currentReel.creator} (${currentReel.handle})`,
    contentTitle: currentReel.caption,
    contentCategory: currentReel.category,
    audioTrack: currentReel.audioTitle,
    scrollRatePerMin: Math.max(2, Math.round((reelsWatched / Math.max(1, sessionSeconds)) * 60)),
    capturedAt: new Date().toISOString(),
    snapshotDataUrl: capturedRealFrame ?? undefined,
  };

  useEffect(() => {
    if (initialAppId && state.apps.some((a) => a.id === initialAppId)) {
      setSelectedAppId(initialAppId);
    }
  }, [initialAppId, state.apps]);

  const stopAudio = useCallback(() => {
    audioControllerRef.current.stop();
    stopSnapOutEngineVoice();
    setIsSpeaking(false);
  }, []);

  const playBase64Audio = useCallback((base64: string, mimeType: string) => {
    setVoiceError(null);
    void audioControllerRef.current.play(base64, mimeType, {
      onStart: () => setIsSpeaking(true),
      onEnd: () => setIsSpeaking(false),
      onAutoplayBlocked: () => {
        setIsSpeaking(false);
        setVoiceError('Autoplay blocked by browser. Tap Speak to hear the roast.');
      },
      onError: (msg) => {
        setIsSpeaking(false);
        setVoiceError(msg);
      },
    });
  }, []);

  const handleCaptureRealScreen = async () => {
    setCaptureNote(null);
    if (!navigator.mediaDevices?.getDisplayMedia) {
      setCaptureNote(
        'Screen share API unavailable here; using active Android feed frame automatically.'
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: 5 },
        audio: false,
      });
      const video = document.createElement('video');
      video.srcObject = stream;
      video.muted = true;
      await video.play();

      const canvas = document.createElement('canvas');
      const maxW = 480;
      const scale = Math.min(1, maxW / (video.videoWidth || 480));
      canvas.width = Math.round((video.videoWidth || 480) * scale);
      canvas.height = Math.round((video.videoHeight || 800) * scale);
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        setCapturedRealFrame(canvas.toDataURL('image/jpeg', 0.72));
        setCaptureNote('Live screen snapshot captured and attached for the next AI roast.');
      }
      stream.getTracks().forEach((t) => t.stop());
    } catch {
      setCaptureNote('Screen capture canceled; falling back to active Android feed frame.');
    }
  };

  const runLiveRoastAndVoice = useCallback(
    async (breachSeconds: number, watchedCount: number) => {
      stopAudio();
      setRoastLoading(true);
      setRoastError(null);
      setVoiceError(null);
      setRoastText(null);
      setAudioData(null);

      try {
        const localTime = new Date().toLocaleTimeString([], {
          hour: 'numeric',
          minute: '2-digit',
        });

        let snapshotDataUrl = capturedRealFrame ?? undefined;
        if (
          !snapshotDataUrl &&
          state.screenAwareness.enabled &&
          state.screenAwareness.includeVisualSnapshot
        ) {
          snapshotDataUrl = await captureImageUrlToBase64(currentReel.imageUrl);
        }

        const enrichedContext: LivePhoneContext = {
          packageName: activeApp.packageName,
          appName: activeApp.name,
          activityScreen: ACTIVITY_LABELS[activeApp.id] ?? activeApp.feedType,
          contentCreator: `${currentReel.creator} (${currentReel.handle})`,
          contentTitle: currentReel.caption,
          contentCategory: currentReel.category,
          audioTrack: currentReel.audioTitle,
          scrollRatePerMin: Math.max(
            2,
            Math.round((watchedCount / Math.max(1, breachSeconds)) * 60)
          ),
          capturedAt: new Date().toISOString(),
          snapshotDataUrl,
        };

        const screenContextSummary = buildScreenContextSummary(
          enrichedContext,
          state.screenAwareness
        );

        const roastRes = await fetchLiveRoast({
          appName: activeApp.name,
          sessionSeconds: breachSeconds,
          totalDailySeconds: daily.totalSecondsToday + breachSeconds,
          reelsWatched: watchedCount,
          personaId: state.personaId,
          intensity: state.intensity,
          localTime,
          screenContextSummary,
          liveContext: state.screenAwareness.enabled ? enrichedContext : undefined,
          aiConfig: state.aiConfig,
          backendUrl: state.backendUrl,
        });

        setRoastText(roastRes.roastText);
        setRoastLoading(false);

        if (state.autoSpeakVoice) {
          if (state.ttsConfig.provider === 'snapout-engine' && hasNativeHttpBridge()) {
            try {
              await speakWithNativeOrBrowserEngine({
                text: roastRes.roastText,
                personaId: state.personaId,
                callbacks: {
                  onStart: () => setIsSpeaking(true),
                  onEnd: () => setIsSpeaking(false),
                  onError: (msg) => {
                    setIsSpeaking(false);
                    setVoiceError(msg);
                  },
                },
              });
            } catch (engErr) {
              setVoiceError(
                engErr instanceof Error
                  ? engErr.message
                  : 'Unable to speak using SnapOut Pro Engine.'
              );
            }
            return;
          }

          setVoiceLoading(true);
          try {
            const ttsRes = await fetchRoastVoice({
              text: roastRes.roastText,
              personaId: state.personaId,
              voiceName: roastRes.voiceName,
              voiceStyle: roastRes.voiceStyle,
              ttsConfig: state.ttsConfig,
              backendUrl: state.backendUrl,
            });
            setAudioData({
              base64: ttsRes.audioBase64,
              mimeType: ttsRes.mimeType,
            });
            setVoiceLoading(false);
            playBase64Audio(ttsRes.audioBase64, ttsRes.mimeType);
          } catch (voiceErr) {
            setVoiceLoading(false);
            if (state.fallbackToEngineVoice || state.ttsConfig.provider === 'snapout-engine') {
              try {
                await speakWithNativeOrBrowserEngine({
                  text: roastRes.roastText,
                  personaId: state.personaId,
                  callbacks: {
                    onStart: () => setIsSpeaking(true),
                    onEnd: () => setIsSpeaking(false),
                  },
                });
              } catch {
                setVoiceError(
                  voiceErr instanceof Error
                    ? voiceErr.message
                    : 'Unable to synthesize roast voice.'
                );
              }
            } else {
              setVoiceError(
                voiceErr instanceof Error
                  ? voiceErr.message
                  : 'Unable to synthesize roast voice.'
              );
            }
          }
        }
      } catch (err) {
        setRoastLoading(false);
        setRoastError(
          err instanceof Error
            ? err.message
            : 'Unable to generate AI roast right now.'
        );
      }
    },
    [
      activeApp.feedType,
      activeApp.id,
      activeApp.name,
      activeApp.packageName,
      capturedRealFrame,
      currentReel.audioTitle,
      currentReel.caption,
      currentReel.category,
      currentReel.creator,
      currentReel.handle,
      currentReel.imageUrl,
      daily.totalSecondsToday,
      playBase64Audio,
      state.aiConfig,
      state.autoSpeakVoice,
      state.backendUrl,
      state.fallbackToEngineVoice,
      state.intensity,
      state.personaId,
      state.screenAwareness,
      state.ttsConfig,
      stopAudio,
    ]
  );

  const triggerLockOverlay = useCallback(
    (breachSec: number, watched: number) => {
      if (lockTriggeredRef.current) return;
      lockTriggeredRef.current = true;
      setIsLocked(true);
      setGraceBanner(null);
      const nextChallenge = createUnlockChallenge(
        state.challengeMode,
        Date.now() + breachSec
      );
      setChallenge(nextChallenge);
      void runLiveRoastAndVoice(breachSec, watched);
    },
    [runLiveRoastAndVoice, state.challengeMode]
  );

  // Live ticking session timer while scrolling
  useEffect(() => {
    if (isLocked) return;
    const id = window.setInterval(() => {
      setSessionSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [isLocked]);

  // Monitor threshold breach via pure rule check
  useEffect(() => {
    if (isLocked) return;
    if (
      hasBreachedLimit(
        sessionSeconds,
        activeApp.limitMinutes,
        state.shieldArmed,
        activeApp.enabled
      )
    ) {
      triggerLockOverlay(sessionSeconds, reelsWatched);
    }
  }, [
    activeApp.enabled,
    activeApp.limitMinutes,
    isLocked,
    reelsWatched,
    sessionSeconds,
    state.shieldArmed,
    triggerLockOverlay,
  ]);

  useEffect(() => {
    return () => {
      stopAudio();
    };
  }, [stopAudio]);

  const handleNextReel = () => {
    if (isLocked) return;
    setSwipeDir(1);
    setReelIndex((prev) => (prev + 1) % REEL_FEED_ITEMS.length);
    setReelsWatched((prev) => prev + 1);
    setSessionSeconds((prev) => prev + 18);
  };

  const handlePrevReel = () => {
    if (isLocked) return;
    setSwipeDir(-1);
    setReelIndex(
      (prev) => (prev - 1 + REEL_FEED_ITEMS.length) % REEL_FEED_ITEMS.length
    );
  };

  const handleJumpNearLimit = () => {
    if (isLocked) return;
    const target = Math.max(0, thresholdSeconds - 5);
    setSessionSeconds(target);
    setReelsWatched((prev) => Math.max(prev, 22));
    const isApk = detectPermissionEnvironment() === 'android-apk';
    if (isApk) {
      void syncNativeGuardianConfig(serializeNativeGuardianConfig(state));
      void armQuickNativeTestLock(activeApp.packageName, 5);
      setGraceBanner(
        `Armed! Stay here OR switch to ${activeApp.name} now — SnapOut will lock your phone full-screen in 5 seconds.`
      );
    } else {
      setGraceBanner(
        `Jumped to ${formatDuration(target)} — 5 seconds until ${activeApp.name} locks full-screen.`
      );
    }
  };

  const handleArmRealAppLock = async () => {
    if (!state.shieldArmed) {
      onArmShield();
    }
    await syncNativeGuardianConfig(serializeNativeGuardianConfig({ ...state, shieldArmed: true }));
    const armed = await armQuickNativeTestLock(activeApp.packageName, 5);
    if (armed) {
      setGraceBanner(
        `Real phone lock armed for ${activeApp.name}! Switch to ${activeApp.name} right now — SnapOut will cover your entire phone screen in 5 seconds.`
      );
    } else {
      setGraceBanner(
        `On the installed Android APK, this arms a 5-second full-screen lock directly over ${activeApp.name}. Use "Trigger Roast & Lock Now" to test full-screen lock here.`
      );
    }
  };

  const handleTriggerNativeSystemOverlay = async () => {
    await syncNativeGuardianConfig(serializeNativeGuardianConfig({ ...state, shieldArmed: true }));
    const shown = await showNativeLockOverlay({
      appName: activeApp.name,
      packageName: activeApp.packageName,
      sessionSeconds: Math.max(sessionSeconds, thresholdSeconds),
      totalDailySeconds: daily.totalSecondsToday,
      visibleScreenText: `${currentReel.creator} — ${currentReel.caption}`,
    });
    if (!shown) {
      handleTriggerNow();
    }
  };

  const handleFastForward = () => {
    if (isLocked) return;
    setSessionSeconds((prev) => prev + 120);
    setReelsWatched((prev) => prev + 6);
  };

  const handleTriggerNow = () => {
    if (!state.shieldArmed) {
      onArmShield();
    }
    const breachSec = Math.max(sessionSeconds, thresholdSeconds + 2);
    const watched = Math.max(reelsWatched, 24);
    setSessionSeconds(breachSec);
    setReelsWatched(watched);
    triggerLockOverlay(breachSec, watched);
  };

  const handleResetSession = () => {
    stopAudio();
    lockTriggeredRef.current = false;
    setIsLocked(false);
    setSessionSeconds(0);
    setReelsWatched(1);
    setRoastText(null);
    setRoastError(null);
    setVoiceError(null);
    setAudioData(null);
    setGraceBanner(null);
  };

  const handleReplayOrFetchVoice = async () => {
    if (audioData) {
      playBase64Audio(audioData.base64, audioData.mimeType);
      return;
    }
    if (!roastText) return;
    if (state.ttsConfig.provider === 'snapout-engine' && hasNativeHttpBridge()) {
      await speakWithNativeOrBrowserEngine({
        text: roastText,
        personaId: state.personaId,
        callbacks: {
          onStart: () => setIsSpeaking(true),
          onEnd: () => setIsSpeaking(false),
        },
      });
      return;
    }
    setVoiceLoading(true);
    setVoiceError(null);
    try {
      const ttsRes = await fetchRoastVoice({
        text: roastText,
        personaId: state.personaId,
        voiceName: activePersona.voiceName,
        voiceStyle: activePersona.voiceStyle,
        ttsConfig: state.ttsConfig,
        backendUrl: state.backendUrl,
      });
      setAudioData({ base64: ttsRes.audioBase64, mimeType: ttsRes.mimeType });
      setVoiceLoading(false);
      playBase64Audio(ttsRes.audioBase64, ttsRes.mimeType);
    } catch (err) {
      setVoiceLoading(false);
      if (state.fallbackToEngineVoice || state.ttsConfig.provider === 'snapout-engine') {
        try {
          await speakWithNativeOrBrowserEngine({
            text: roastText,
            personaId: state.personaId,
            callbacks: {
              onStart: () => setIsSpeaking(true),
              onEnd: () => setIsSpeaking(false),
            },
          });
          return;
        } catch {
          // Fall through to error message
        }
      }
      setVoiceError(
        err instanceof Error ? err.message : 'Unable to synthesize audio.'
      );
    }
  };

  const finalizeIntervention = (outcome: 'walked_away' | 'unlocked') => {
    stopAudio();
    onRecordIntervention({
      appId: activeApp.id,
      appName: activeApp.name,
      sessionSeconds,
      totalDailySeconds: daily.totalSecondsToday + sessionSeconds,
      reelsWatched,
      personaId: state.personaId,
      intensity: state.intensity,
      roastText:
        roastText ||
        `Locked ${activeApp.name} after ${formatDuration(sessionSeconds)} continuous scroll.`,
      challengeType: challenge.type,
      outcome,
      aiProviderUsed: state.aiConfig.provider,
      ttsProviderUsed: state.ttsConfig.provider,
      detectedActivity: `${livePhoneContext.activityScreen} · ${currentReel.creator}`,
    });

    lockTriggeredRef.current = false;
    setIsLocked(false);
    setSessionSeconds(0);
    setReelsWatched(1);
    setAudioData(null);

    if (outcome === 'walked_away') {
      onExitToDashboard();
    } else {
      setGraceBanner(
        `Challenge cleared. ${activeApp.name} unlocked and timer reset.`
      );
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-8 items-start">
      {/* Left/Center Column: Full-Width Native Fit on Mobile, Phone Showcase Frame on Desktop */}
      <div className="lg:col-span-5 flex justify-center w-full">
        <div className="w-full lg:max-w-[390px] lg:bg-gradient-to-b lg:from-[#1A1D26] lg:to-[#0E1016] lg:border lg:border-white/[0.14] rounded-3xl lg:rounded-[38px] p-0 lg:p-2.5 lg:shadow-[0_28px_64px_-16px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.08)]">
          <div
            data-testid="live-feed-viewport"
            className="relative w-full h-[var(--sim-height,520px)] lg:h-auto lg:aspect-[9/17.5] lg:min-h-[610px] lg:max-h-[700px] rounded-3xl lg:rounded-[28px] overflow-hidden bg-[#0A0B0E] border border-white/[0.1] lg:border-0"
          >
            {/* Android Top Status Bar */}
            <div className="absolute top-0 inset-x-0 z-20 px-4 pt-3 pb-2 flex items-center justify-between text-[11px] font-medium text-white bg-gradient-to-b from-black/75 to-transparent">
              <span className="font-mono tabular-nums">10:42</span>
              <span className="truncate max-w-[160px] text-white/90 font-semibold">
                {activeApp.name}
              </span>
              <span className="font-mono tabular-nums text-white/80">5G · 84%</span>
            </div>

            {/* Live Accessibility Watch HUD */}
            <div className="absolute top-11 left-3.5 right-3.5 z-20 flex items-center justify-between gap-2">
              <div className="bg-black/70 backdrop-blur-md border border-white/[0.14] rounded-xl px-3 py-1.5 flex items-center gap-2">
                <Clock
                  className={`w-3.5 h-3.5 ${
                    remainingToLock <= 30 ? 'text-[#FF4D1C]' : 'text-[#CBD0DB]'
                  }`}
                  aria-hidden="true"
                />
                <span
                  data-testid="live-session-timer"
                  className="font-mono text-xs font-bold text-white tabular-nums"
                >
                  {formatDuration(sessionSeconds)}
                </span>
                <span className="font-mono text-[11px] text-white/60 tabular-nums">
                  / {formatDuration(thresholdSeconds)}
                </span>
              </div>

              <span className="bg-black/70 backdrop-blur-md border border-white/[0.14] rounded-xl px-2.5 py-1.5 font-mono text-[11px] text-white/85 tabular-nums">
                {reelsWatched} clips
              </span>
            </div>

            {/* Reel Visual Frame with smooth vertical swipe transition */}
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.div
                key={currentReel.id}
                initial={{ opacity: 0.25, y: swipeDir * 36 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0.25, y: swipeDir * -36 }}
                transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
                className="absolute inset-0"
              >
                {!brokenImages[currentReel.id] ? (
                  <img
                    src={currentReel.imageUrl}
                    alt={currentReel.imageAlt}
                    referrerPolicy="no-referrer"
                    onError={() =>
                      setBrokenImages((prev) => ({ ...prev, [currentReel.id]: true }))
                    }
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full bg-gradient-to-br from-[#1C1F2B] via-[#111319] to-[#0A0B0E] flex flex-col items-center justify-center p-6 text-center">
                    <Flame className="w-10 h-10 text-[#FF4D1C] mb-3" aria-hidden="true" />
                    <p className="font-display text-lg font-bold text-white">
                      {currentReel.creator}
                    </p>
                    <p className="text-xs text-[#9BA1AE] mt-1">{currentReel.caption}</p>
                  </div>
                )}
              </motion.div>
            </AnimatePresence>

            {/* Measured Scrim for Text Legibility */}
            <div
              aria-hidden="true"
              className="absolute inset-x-0 bottom-0 h-72 bg-gradient-to-t from-black/92 via-black/55 to-transparent pointer-events-none z-[5]"
            />

            {/* Right Rail Social Actions */}
            <div className="absolute right-3 bottom-24 z-10 flex flex-col items-center gap-3.5">
              <motion.button
                type="button"
                whileTap={{ scale: 0.88 }}
                onClick={() =>
                  setLikedIds((prev) => ({
                    ...prev,
                    [currentReel.id]: !prev[currentReel.id],
                  }))
                }
                aria-label={`Like clip by ${currentReel.creator}`}
                className="min-h-[44px] min-w-[44px] flex flex-col items-center justify-center gap-1 text-white"
              >
                <Heart
                  className={`w-6 h-6 transition-colors ${
                    likedIds[currentReel.id]
                      ? 'fill-[#FF4D1C] text-[#FF4D1C]'
                      : 'text-white'
                  }`}
                  aria-hidden="true"
                />
                <span className="text-[11px] font-medium tabular-nums">
                  {currentReel.likes}
                </span>
              </motion.button>

              <motion.button
                type="button"
                whileTap={{ scale: 0.9 }}
                onClick={handleNextReel}
                aria-label="Open next short clip"
                className="min-h-[44px] min-w-[44px] flex flex-col items-center justify-center gap-1 text-white"
              >
                <MessageCircle className="w-6 h-6" aria-hidden="true" />
                <span className="text-[11px] font-medium tabular-nums">
                  {currentReel.comments}
                </span>
              </motion.button>

              <motion.button
                type="button"
                whileTap={{ scale: 0.9 }}
                onClick={() =>
                  setSavedIds((prev) => ({
                    ...prev,
                    [currentReel.id]: !prev[currentReel.id],
                  }))
                }
                aria-label={`Bookmark clip by ${currentReel.creator}`}
                className="min-h-[44px] min-w-[44px] flex flex-col items-center justify-center gap-1 text-white"
              >
                <Bookmark
                  className={`w-6 h-6 ${
                    savedIds[currentReel.id] ? 'fill-white text-white' : 'text-white'
                  }`}
                  aria-hidden="true"
                />
                <span className="text-[11px] font-medium">Save</span>
              </motion.button>

              <motion.button
                type="button"
                whileTap={{ scale: 0.9 }}
                onClick={handlePrevReel}
                aria-label="Previous clip"
                className="w-10 h-10 rounded-full bg-black/55 border border-white/20 flex items-center justify-center text-white hover:bg-black/80 transition-colors"
              >
                <ArrowUp className="w-4 h-4" aria-hidden="true" />
              </motion.button>

              <motion.button
                type="button"
                whileTap={{ scale: 0.9 }}
                onClick={handleNextReel}
                aria-label="Swipe to next clip"
                className="w-10 h-10 rounded-full bg-[#FF4D1C] flex items-center justify-center text-white hover:bg-[#FF5E33] transition-colors shadow-[0_6px_16px_rgba(255,77,28,0.5)]"
              >
                <ArrowDown className="w-4 h-4" aria-hidden="true" />
              </motion.button>
            </div>

            {/* Bottom Caption Overlay */}
            <div className="absolute left-4 right-16 bottom-5 z-10 space-y-2">
              <div className="flex items-center gap-2">
                <p className="font-display text-sm font-bold text-white">
                  {currentReel.creator}
                </p>
                <span className="text-xs text-white/70">{currentReel.handle}</span>
              </div>
              <p className="text-xs sm:text-[13px] text-white/95 leading-snug line-clamp-2">
                {currentReel.caption}
              </p>
              <div className="flex items-center gap-1.5 text-[11px] text-white/80">
                <Music2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">{currentReel.audioTitle}</span>
              </div>
            </div>

            {/* Active Full-Screen Android Lock Overlay */}
            <AnimatePresence>
              {isLocked && (
                <LockScreenOverlay
                  appName={activeApp.name}
                  sessionSeconds={sessionSeconds}
                  totalDailySeconds={daily.totalSecondsToday}
                  reelsWatched={reelsWatched}
                  persona={activePersona}
                  roastText={roastText}
                  roastLoading={roastLoading}
                  roastError={roastError}
                  voiceLoading={voiceLoading}
                  voiceError={voiceError}
                  isSpeaking={isSpeaking}
                  hasAudio={Boolean(audioData)}
                  challenge={challenge}
                  onReplayVoice={handleReplayOrFetchVoice}
                  onStopVoice={stopAudio}
                  onRetryRoast={() =>
                    void runLiveRoastAndVoice(sessionSeconds, reelsWatched)
                  }
                  onOpenSettings={onOpenSettings}
                  onWalkAway={() => finalizeIntervention('walked_away')}
                  onUnlockSuccess={() => finalizeIntervention('unlocked')}
                />
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>

      {/* Right Column: Controls + What the AI Sees Live */}
      <div className="lg:col-span-7 space-y-6">
        <div className="titanium-card rounded-3xl p-6 sm:p-7 space-y-5">
          <div className="space-y-1.5">
            <p className="text-xs font-medium text-[var(--snap-text-muted)]">
              Live Android Accessibility & Voice Test
            </p>
            <h1
              className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--snap-text)]"
              style={{ textWrap: 'balance' }}
            >
              Experience the AI roast and full-screen lock live.
            </h1>
            <p className="text-sm text-[var(--snap-text-muted)] leading-relaxed">
              Swipe clips or cross{' '}
              <span className="text-[var(--snap-text)] font-semibold tabular-nums">
                {activeApp.limitMinutes}:00
              </span>
              . SnapOut reads what is on your screen, roasts you through{' '}
              <span className="text-[var(--snap-text)] font-semibold">{activeAiProvider.label}</span>, and
              speaks out loud via{' '}
              <span className="text-[var(--snap-text)] font-semibold">{activeTtsProvider.label}</span>.
            </p>
          </div>

          {!state.shieldArmed && (
            <div className="p-4 rounded-2xl bg-amber-500/12 border border-amber-500/35 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-sm text-amber-700 dark:text-amber-200">
                <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Shield is currently paused. Arm it to auto-lock on breach.</span>
              </div>
              <button
                type="button"
                onClick={onArmShield}
                className="min-h-[40px] px-4 rounded-xl bg-[var(--snap-accent)] text-[var(--snap-accent-fg)] text-xs font-semibold whitespace-nowrap"
              >
                Arm Shield Now
              </button>
            </div>
          )}

          {graceBanner && (
            <div
              role="status"
              className="p-3.5 rounded-2xl bg-[var(--snap-surface-alt)] border border-[var(--snap-border-strong)] text-xs text-[var(--snap-text-secondary)] flex items-center gap-2"
            >
              <ShieldCheck className="w-4 h-4 text-emerald-500 dark:text-emerald-400 shrink-0" aria-hidden="true" />
              <span>{graceBanner}</span>
            </div>
          )}

          {/* Target Feed Selector */}
          <div className="space-y-2">
            <p className="text-xs font-medium text-[var(--snap-text-muted)]">Target Short-Form App</p>
            <div className="flex flex-wrap gap-2">
              {state.apps.slice(0, 3).map((app) => {
                const selected = app.id === activeApp.id;
                return (
                  <button
                    key={app.id}
                    type="button"
                    disabled={isLocked}
                    onClick={() => {
                      setSelectedAppId(app.id);
                      setSessionSeconds(12);
                    }}
                    className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-40 ${
                      selected
                        ? 'bg-[var(--snap-text)] text-[var(--snap-canvas)]'
                        : 'bg-[var(--snap-surface-alt)] text-[var(--snap-text-secondary)] hover:text-[var(--snap-text)] border border-[var(--snap-border)]'
                    }`}
                  >
                    {app.name} ({app.limitMinutes}m)
                  </button>
                );
              })}
            </div>
          </div>

          {/* Live Threshold Progress Bar */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs tabular-nums">
              <span className="text-[var(--snap-text-muted)]">Time until voice interrupt & lock</span>
              <span className="font-mono font-semibold text-[var(--snap-text)]">
                {isLocked
                  ? 'BREACHED · LOCKED'
                  : `${formatDuration(remainingToLock)} remaining`}
              </span>
            </div>
            <div className="h-2.5 rounded-full bg-[var(--snap-surface-alt)] overflow-hidden">
              <div
                className="h-full bg-[var(--snap-accent)] transition-all duration-300"
                style={{
                  width: `${Math.min(100, (sessionSeconds / thresholdSeconds) * 100)}%`,
                }}
              />
            </div>
          </div>

          {/* Instant Trigger & Real Android Cross-App Lock Controls */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <motion.button
              type="button"
              whileTap={{ scale: 0.97 }}
              onClick={handleTriggerNow}
              disabled={isLocked}
              data-testid="trigger-lock-now-btn"
              className="min-h-[48px] px-4 py-3 rounded-2xl bg-[var(--snap-accent)] hover:bg-[var(--snap-accent-hover)] disabled:opacity-45 text-[var(--snap-accent-fg)] text-sm font-bold flex items-center justify-center gap-2 transition-colors"
              style={{ boxShadow: '0 8px 22px -6px var(--snap-accent-glow)' }}
            >
              <Zap className="w-4 h-4" aria-hidden="true" />
              <span>Trigger Full-Screen Lock Now</span>
            </motion.button>

            <motion.button
              type="button"
              whileTap={{ scale: 0.97 }}
              onClick={() => void handleArmRealAppLock()}
              disabled={isLocked}
              data-testid="arm-real-app-lock-btn"
              className="min-h-[48px] px-4 py-3 rounded-2xl bg-[var(--snap-surface-alt)] hover:bg-[var(--snap-surface-hover)] border disabled:opacity-45 text-[var(--snap-text)] text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
              style={{ borderColor: 'var(--snap-accent-border)' }}
            >
              <ShieldAlert className="w-4 h-4 text-[var(--snap-accent)]" aria-hidden="true" />
              <span>Arm 5s Lock Over Real {activeApp.feedType}</span>
            </motion.button>

            <motion.button
              type="button"
              whileTap={{ scale: 0.97 }}
              onClick={handleJumpNearLimit}
              disabled={isLocked}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[var(--snap-canvas)] hover:bg-[var(--snap-surface-alt)] border border-[var(--snap-border)] disabled:opacity-45 text-[var(--snap-text-secondary)] text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
            >
              <Clock className="w-4 h-4 text-[var(--snap-accent)]" aria-hidden="true" />
              <span>
                Jump to {formatDuration(Math.max(0, thresholdSeconds - 5))} (5s left)
              </span>
            </motion.button>

            {detectPermissionEnvironment() === 'android-apk' ? (
              <button
                type="button"
                onClick={() => void handleTriggerNativeSystemOverlay()}
                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[var(--snap-canvas)] hover:bg-[var(--snap-surface-alt)] border border-[var(--snap-border)] text-[var(--snap-text-secondary)] text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
              >
                <Zap className="w-4 h-4 text-[var(--snap-accent)]" aria-hidden="true" />
                <span>Test Android System Overlay</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleFastForward}
                disabled={isLocked}
                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[var(--snap-canvas)] hover:bg-[var(--snap-surface-alt)] border border-[var(--snap-border)] disabled:opacity-45 text-[var(--snap-text-secondary)] text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
              >
                <FastForward className="w-4 h-4" aria-hidden="true" />
                <span>Fast-Forward +2 Min</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleResetSession}
              className="sm:col-span-2 min-h-[42px] px-4 py-2 rounded-xl bg-[var(--snap-canvas)] hover:bg-[var(--snap-surface-alt)] border border-[var(--snap-border)] text-[var(--snap-text-muted)] hover:text-[var(--snap-text)] text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Reset Session Timer</span>
            </button>
          </div>
        </div>

        {/* Live Screen Vision Inspector: What the AI Sees Right Now */}
        <section
          aria-label="Live AI Screen Context"
          className="titanium-card rounded-3xl p-6 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div
                className="w-9 h-9 rounded-xl border flex items-center justify-center shrink-0"
                style={{
                  backgroundColor: 'var(--snap-accent-soft)',
                  borderColor: 'var(--snap-accent-border)',
                }}
              >
                <ScanEye className="w-4 h-4 text-[var(--snap-accent)]" aria-hidden="true" />
              </div>
              <div>
                <h2 className="font-display text-base font-bold text-[var(--snap-text)]">
                  What the AI Sees Right Now
                </h2>
                <p className="text-xs text-[var(--snap-text-muted)]">
                  {state.screenAwareness.enabled
                    ? 'Android Accessibility & visual context stream active'
                    : 'Screen awareness paused in Settings'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCaptureRealScreen()}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[var(--snap-surface-alt)] hover:bg-[var(--snap-surface-hover)] border border-[var(--snap-border-strong)] text-xs font-semibold text-[var(--snap-text)] inline-flex items-center gap-1.5 transition-colors"
              >
                <Camera className="w-3.5 h-3.5 text-[var(--snap-accent)]" aria-hidden="true" />
                <span>Snap Real Screen</span>
              </button>
              <button
                type="button"
                onClick={onOpenSettings}
                aria-label="Configure AI and Voice Providers"
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[var(--snap-canvas)] hover:bg-[var(--snap-surface-alt)] border border-[var(--snap-border)] text-xs font-medium text-[var(--snap-text-secondary)] inline-flex items-center gap-1.5 transition-colors"
              >
                <Settings className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Providers</span>
              </button>
            </div>
          </div>

          <div
            data-testid="live-screen-context-card"
            className="bg-[var(--snap-canvas)] border border-[var(--snap-border)] rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs"
          >
            <div>
              <p className="text-[var(--snap-text-muted)]">Foreground App & Activity</p>
              <p className="text-[var(--snap-text)] font-semibold mt-0.5">
                {livePhoneContext.appName} · {livePhoneContext.activityScreen}
              </p>
              <p className="font-mono text-[11px] text-[var(--snap-text-muted)] mt-0.5">
                {livePhoneContext.packageName}
              </p>
            </div>

            <div>
              <p className="text-[var(--snap-text-muted)]">Detected On-Screen Content</p>
              <p className="text-[var(--snap-text)] font-semibold mt-0.5">
                {currentReel.creator} ({currentReel.handle})
              </p>
              <p className="text-[var(--snap-text-secondary)] mt-0.5 line-clamp-1">
                {currentReel.caption}
              </p>
            </div>

            <div>
              <p className="text-[var(--snap-text-muted)]">Active AI Brain</p>
              <p className="text-[var(--snap-text)] font-semibold mt-0.5">
                {activeAiProvider.label} · {state.aiConfig.model}
              </p>
            </div>

            <div>
              <p className="text-[var(--snap-text-muted)]">Active Voice Stack</p>
              <p className="text-[var(--snap-text)] font-semibold mt-0.5">
                {activeTtsProvider.label}
                {state.ttsConfig.voiceId
                  ? ` · ${state.ttsConfig.voiceId.slice(0, 12)}`
                  : ` · ${activePersona.voiceName}`}
              </p>
            </div>
          </div>

          {captureNote && (
            <p className="text-xs text-[var(--snap-text-muted)]" role="status">
              {captureNote}
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
