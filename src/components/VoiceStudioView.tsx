import { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  Check,
  Mic,
  Play,
  Square,
  Volume2,
} from 'lucide-react';
import type {
  ChallengeMode,
  GuardianState,
  RoastIntensity,
  RoastPersonaId,
} from '../types';
import { ROAST_PERSONAS } from '../data/seedData';
import { computeDailyStats, formatMinutesReadable } from '../utils/guardianLogic';
import { AI_PROVIDER_CATALOG, TTS_PROVIDER_CATALOG } from '../utils/providerConfig';
import { fetchLiveRoast, fetchRoastVoice } from '../utils/api';
import { createRoastAudioController } from '../utils/audioPlayer';
import {
  getPersonaProsody,
  speakWithNativeOrBrowserEngine,
  stopSnapOutEngineVoice,
} from '../utils/engineVoice';
import { hasNativeHttpBridge } from '../utils/nativeBridge';

interface VoiceStudioViewProps {
  state: GuardianState;
  onSelectPersona: (id: RoastPersonaId) => void;
  onSelectIntensity: (intensity: RoastIntensity) => void;
  onSelectChallengeMode: (mode: ChallengeMode) => void;
  onToggleAutoSpeak: () => void;
  onToggleUseEngineVoice: () => void;
  onToggleFallbackEngineVoice: () => void;
}

const SPRING_THUMB = { type: 'spring' as const, stiffness: 520, damping: 34 };

const INTENSITIES: { id: RoastIntensity; label: string; note: string }[] = [
  { id: 'mild', label: 'Mild', note: 'Clever nudge' },
  { id: 'savage', label: 'Savage', note: 'Viral-grade bite' },
  { id: 'nuclear', label: 'Nuclear', note: 'Maximum comedy' },
];

const CHALLENGES: { id: ChallengeMode; label: string; detail: string }[] = [
  { id: 'math', label: 'Mental Math', detail: 'Solve 3 rapid arithmetic checks' },
  { id: 'phrase', label: 'Focus Pledge', detail: 'Type an anti-scroll statement accurately' },
  { id: 'memory', label: 'Memory Grid', detail: 'Repeat a 4-tile illuminated pattern' },
  { id: 'random', label: 'Random Mix', detail: 'Rotates challenge on every lock' },
];

export function VoiceStudioView({
  state,
  onSelectPersona,
  onSelectIntensity,
  onSelectChallengeMode,
  onToggleAutoSpeak,
  onToggleUseEngineVoice,
  onToggleFallbackEngineVoice,
}: VoiceStudioViewProps) {
  const [auditionLoading, setAuditionLoading] = useState(false);
  const [auditionRoast, setAuditionRoast] = useState<string | null>(null);
  const [auditionError, setAuditionError] = useState<string | null>(null);
  const [voiceStatus, setVoiceStatus] = useState<string | null>(null);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [cachedAudio, setCachedAudio] = useState<{ base64: string; mimeType: string } | null>(null);

  const audioControllerRef = useRef(createRoastAudioController());
  const activePersona =
    ROAST_PERSONAS.find((p) => p.id === state.personaId) ?? ROAST_PERSONAS[0];
  const activeAiProvider =
    AI_PROVIDER_CATALOG.find((p) => p.id === state.aiConfig.provider) ??
    AI_PROVIDER_CATALOG[0];
  const activeTtsProvider =
    TTS_PROVIDER_CATALOG.find((p) => p.id === state.ttsConfig.provider) ??
    TTS_PROVIDER_CATALOG[0];
  const personaProsody = getPersonaProsody(state.personaId);
  const usingEngineVoice = state.ttsConfig.provider === 'snapout-engine';
  const daily = computeDailyStats(state.apps, state.dailyBudgetMinutes);

  const stopAudio = useCallback(() => {
    audioControllerRef.current.stop();
    stopSnapOutEngineVoice();
    setIsSpeaking(false);
  }, []);

  useEffect(() => {
    return () => stopAudio();
  }, [stopAudio]);

  const playAudio = useCallback((base64: string, mimeType: string) => {
    void audioControllerRef.current.play(base64, mimeType, {
      onStart: () => setIsSpeaking(true),
      onEnd: () => setIsSpeaking(false),
      onAutoplayBlocked: () => {
        setIsSpeaking(false);
        setVoiceStatus('Tap Play Voice to listen.');
      },
      onError: (msg) => {
        setIsSpeaking(false);
        setVoiceStatus(msg);
      },
    });
  }, []);

  const speakEngineFallback = useCallback(
    async (text: string, prefixNotice?: string) => {
      try {
        const res = await speakWithNativeOrBrowserEngine({
          text,
          personaId: state.personaId,
          callbacks: {
            onStart: () => setIsSpeaking(true),
            onEnd: () => setIsSpeaking(false),
            onError: (msg) => {
              setIsSpeaking(false);
              setVoiceStatus(msg);
            },
          },
        });
        setVoiceStatus(
          prefixNotice
            ? `${prefixNotice} Speaking via SnapOut Pro Engine (${res.voiceName}).`
            : `Speaking via SnapOut Pro Engine (${res.voiceName}).`
        );
      } catch (err) {
        setVoiceStatus(
          err instanceof Error ? err.message : 'Unable to start SnapOut Pro Engine voice.'
        );
      }
    },
    [state.personaId]
  );

  const handleTestEngineVoiceDirect = async () => {
    stopAudio();
    setAuditionError(null);
    const sampleText = auditionRoast || activePersona.sampleQuote;
    setAuditionRoast(sampleText);

    if (hasNativeHttpBridge()) {
      await speakEngineFallback(sampleText);
      return;
    }

    // On web preview, synthesize free studio neural audio first, falling back to browser neural speech
    setVoiceStatus('Synthesizing SnapOut Pro Engine voice...');
    try {
      const ttsRes = await fetchRoastVoice({
        text: sampleText,
        personaId: state.personaId,
        voiceName: activePersona.voiceName,
        voiceStyle: activePersona.voiceStyle,
        ttsConfig: { ...state.ttsConfig, provider: 'snapout-engine' },
        backendUrl: state.backendUrl,
      });
      setCachedAudio({ base64: ttsRes.audioBase64, mimeType: ttsRes.mimeType });
      setVoiceStatus(`SnapOut Pro Engine ready (${personaProsody.studioLabel}).`);
      playAudio(ttsRes.audioBase64, ttsRes.mimeType);
    } catch {
      await speakEngineFallback(sampleText);
    }
  };

  const handleAudition = async () => {
    stopAudio();
    setAuditionLoading(true);
    setAuditionError(null);
    setVoiceStatus(null);
    setCachedAudio(null);

    try {
      const localTime = new Date().toLocaleTimeString([], {
        hour: 'numeric',
        minute: '2-digit',
      });
      const roastRes = await fetchLiveRoast({
        appName: 'Instagram Reels',
        sessionSeconds: 618,
        totalDailySeconds: Math.max(daily.totalSecondsToday, 1800),
        reelsWatched: 26,
        personaId: state.personaId,
        intensity: state.intensity,
        localTime,
        screenContextSummary:
          'Active Android foreground app: Instagram Reels (com.instagram.android). Currently visible: late-night street food & sports car clips.',
        aiConfig: state.aiConfig,
        backendUrl: state.backendUrl,
      });

      setAuditionRoast(roastRes.roastText);

      // Direct Android native Neural Voice Engine when SnapOut Pro Engine is selected
      if (state.ttsConfig.provider === 'snapout-engine' && hasNativeHttpBridge()) {
        setAuditionLoading(false);
        await speakEngineFallback(roastRes.roastText);
        return;
      }

      setVoiceStatus(`Synthesizing voice via ${activeTtsProvider.label}...`);
      try {
        const ttsRes = await fetchRoastVoice({
          text: roastRes.roastText,
          personaId: state.personaId,
          voiceName: roastRes.voiceName,
          voiceStyle: roastRes.voiceStyle,
          ttsConfig: state.ttsConfig,
          backendUrl: state.backendUrl,
        });
        setCachedAudio({ base64: ttsRes.audioBase64, mimeType: ttsRes.mimeType });
        setVoiceStatus(null);
        setAuditionLoading(false);
        playAudio(ttsRes.audioBase64, ttsRes.mimeType);
      } catch (ttsErr) {
        setAuditionLoading(false);
        if (state.fallbackToEngineVoice || state.ttsConfig.provider === 'snapout-engine') {
          const shortReason =
            ttsErr instanceof Error ? ttsErr.message.slice(0, 90) : 'Voice provider unavailable';
          await speakEngineFallback(
            roastRes.roastText,
            state.ttsConfig.provider === 'snapout-engine'
              ? undefined
              : `Auto-fallback (${shortReason}).`
          );
        } else {
          setVoiceStatus(null);
          setAuditionError(
            ttsErr instanceof Error ? ttsErr.message : 'Unable to synthesize voice audio.'
          );
        }
      }
    } catch (err) {
      setAuditionLoading(false);
      setVoiceStatus(null);
      setAuditionError(
        err instanceof Error ? err.message : 'Unable to run live voice audition.'
      );
    }
  };

  return (
    <div className="space-y-8">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 7 Cols: Persona Cards */}
        <section className="lg:col-span-7 titanium-card rounded-3xl p-6 sm:p-8 space-y-6">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--snap-text)]">
              AI Roast Persona & Voice Stack
            </h1>
            <p className="text-sm text-[var(--snap-text-muted)] mt-1">
              Choose the voice that cuts across your media audio when you cross your
              short-form limit.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {ROAST_PERSONAS.map((persona) => {
              const selected = persona.id === state.personaId;
              return (
                <motion.button
                  key={persona.id}
                  type="button"
                  whileTap={{ scale: 0.985 }}
                  onClick={() => onSelectPersona(persona.id)}
                  aria-pressed={selected}
                  className={`text-left p-5 rounded-2xl border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--snap-accent)] ${
                    selected
                      ? 'bg-[var(--snap-surface-alt)] border-[var(--snap-accent)] shadow-[0_0_0_1px_var(--snap-accent)]'
                      : 'bg-[var(--snap-canvas)] border-[var(--snap-border)] hover:border-[var(--snap-border-strong)]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h2 className="font-display text-base font-bold text-[var(--snap-text)]">
                        {persona.name}
                      </h2>
                      <p className="text-xs text-[var(--snap-text-muted)] mt-0.5">
                        {persona.role} · Voice: {persona.voiceName}
                      </p>
                    </div>
                    {selected && (
                      <span className="w-6 h-6 rounded-full bg-[var(--snap-accent)] text-[var(--snap-accent-fg)] flex items-center justify-center shrink-0">
                        <Check className="w-3.5 h-3.5" aria-hidden="true" />
                      </span>
                    )}
                  </div>

                  <p className="text-xs text-[var(--snap-text-secondary)] mt-3 leading-relaxed">
                    “{persona.sampleQuote}”
                  </p>
                </motion.button>
              );
            })}
          </div>

          {/* Intensity & Auto-Speak */}
          <div className="pt-2 border-t border-[var(--snap-border)] space-y-5">
            <div className="space-y-2.5">
              <p className="text-xs font-medium text-[var(--snap-text-muted)]">Roast Intensity</p>
              <div className="grid grid-cols-3 gap-2 p-1 bg-[var(--snap-canvas)] border border-[var(--snap-border)] rounded-2xl">
                {INTENSITIES.map((item) => {
                  const active = state.intensity === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onSelectIntensity(item.id)}
                      aria-pressed={active}
                      className={`relative min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold transition-colors ${
                        active
                          ? 'text-[var(--snap-accent-fg)]'
                          : 'text-[var(--snap-text-muted)] hover:text-[var(--snap-text)]'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="intensity-active-bg"
                          transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                          className="absolute inset-0 rounded-xl bg-[var(--snap-accent)]"
                          style={{ boxShadow: '0 6px 16px -6px var(--snap-accent-glow)' }}
                          aria-hidden="true"
                        />
                      )}
                      <span className="relative z-10">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-semibold text-[var(--snap-text)]">
                  Auto-Speak Interrupt on Lock
                </p>
                <p className="text-xs text-[var(--snap-text-muted)] mt-0.5">
                  Automatically duck media audio and play the AI voice roast
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={state.autoSpeakVoice}
                aria-label="Toggle auto-speak interrupt on lock"
                onClick={onToggleAutoSpeak}
                className={`w-12 h-7 rounded-full p-1 transition-colors shrink-0 flex items-center ${
                  state.autoSpeakVoice
                    ? 'bg-[var(--snap-accent)]'
                    : 'bg-[var(--snap-surface-hover)]'
                }`}
              >
                <motion.span
                  initial={false}
                  animate={{ x: state.autoSpeakVoice ? 20 : 0 }}
                  transition={SPRING_THUMB}
                  className="block w-5 h-5 rounded-full bg-white shadow-sm"
                />
              </button>
            </div>

            {/* SnapOut Pro Voice Engine & Free Auto-Fallback Controls */}
            <div className="pt-4 border-t border-[var(--snap-border)] space-y-4">
              <div className="bg-[var(--snap-canvas)] border border-[var(--snap-border)] rounded-2xl p-4 space-y-3.5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-[var(--snap-text)]">
                      Use SnapOut Pro Engine Voice (Free)
                    </p>
                    <p className="text-xs text-[var(--snap-text-muted)] mt-0.5 leading-snug">
                      Built-in high-definition neural voice tuned for {activePersona.name} ({personaProsody.studioLabel}). No paid TTS credits needed.
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    data-testid="use-engine-voice-switch"
                    aria-checked={usingEngineVoice}
                    aria-label="Use SnapOut Pro Engine Voice"
                    onClick={onToggleUseEngineVoice}
                    className={`w-12 h-7 rounded-full p-1 transition-colors shrink-0 flex items-center ${
                      usingEngineVoice
                        ? 'bg-[var(--snap-accent)]'
                        : 'bg-[var(--snap-surface-hover)]'
                    }`}
                  >
                    <motion.span
                      initial={false}
                      animate={{ x: usingEngineVoice ? 20 : 0 }}
                      transition={SPRING_THUMB}
                      className="block w-5 h-5 rounded-full bg-white shadow-sm"
                    />
                  </button>
                </div>

                <div className="flex items-start justify-between gap-3 pt-3 border-t border-[var(--snap-border)]">
                  <div>
                    <p className="text-sm font-semibold text-[var(--snap-text)]">
                      Auto-Fallback to Engine Voice
                    </p>
                    <p className="text-xs text-[var(--snap-text-muted)] mt-0.5 leading-snug">
                      Automatically speak with SnapOut Pro Engine if Fish Audio or ElevenLabs runs out of credits or fails.
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    data-testid="fallback-engine-voice-switch"
                    aria-checked={state.fallbackToEngineVoice}
                    aria-label="Auto-Fallback to Engine Voice"
                    onClick={onToggleFallbackEngineVoice}
                    className={`w-12 h-7 rounded-full p-1 transition-colors shrink-0 flex items-center ${
                      state.fallbackToEngineVoice
                        ? 'bg-[var(--snap-accent)]'
                        : 'bg-[var(--snap-surface-hover)]'
                    }`}
                  >
                    <motion.span
                      initial={false}
                      animate={{ x: state.fallbackToEngineVoice ? 20 : 0 }}
                      transition={SPRING_THUMB}
                      className="block w-5 h-5 rounded-full bg-white shadow-sm"
                    />
                  </button>
                </div>

                <div className="pt-1 flex flex-wrap items-center gap-2">
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.97 }}
                    onClick={() => void handleTestEngineVoiceDirect()}
                    className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[var(--snap-surface-alt)] hover:bg-[var(--snap-surface-hover)] border border-[var(--snap-border-strong)] text-xs font-semibold text-[var(--snap-text)] inline-flex items-center gap-1.5 transition-colors"
                  >
                    <Volume2 className="w-3.5 h-3.5 text-[var(--snap-accent)]" aria-hidden="true" />
                    <span>Preview Engine Voice</span>
                  </motion.button>
                  {isSpeaking && (
                    <button
                      type="button"
                      onClick={stopAudio}
                      className="min-h-[40px] px-3 py-2 rounded-xl bg-[var(--snap-surface-alt)] border border-[var(--snap-border)] text-xs font-semibold text-[var(--snap-text-secondary)] hover:text-[var(--snap-text)] inline-flex items-center gap-1.5"
                    >
                      <Square className="w-3 h-3 fill-current" aria-hidden="true" />
                      <span>Stop</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Right 5 Cols: Live Voice Audition & Unlock Challenge */}
        <div className="lg:col-span-5 space-y-6">
          {/* Live Audition Card */}
          <section className="titanium-card rounded-3xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div
                  className="w-9 h-9 rounded-xl border flex items-center justify-center"
                  style={{
                    backgroundColor: 'var(--snap-accent-soft)',
                    borderColor: 'var(--snap-accent-border)',
                  }}
                >
                  <Mic className="w-4 h-4 text-[var(--snap-accent)]" aria-hidden="true" />
                </div>
                <div>
                  <h2 className="font-display text-base font-bold text-[var(--snap-text)]">
                    Live Voice Audition
                  </h2>
                  <p className="text-xs text-[var(--snap-text-muted)]">
                    {activePersona.name} · {formatMinutesReadable(daily.totalSecondsToday)} today
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1 h-4" aria-hidden="true">
                {[0, 1, 2, 3, 4].map((bar) => (
                  <span
                    key={bar}
                    className={`w-1 rounded-full bg-[var(--snap-accent)] ${
                      isSpeaking ? 'voice-bar h-4' : 'h-1.5 opacity-35'
                    }`}
                    style={
                      isSpeaking ? { animationDelay: `${bar * 85}ms` } : undefined
                    }
                  />
                ))}
              </div>
            </div>

            <div className="bg-[var(--snap-canvas)] border border-[var(--snap-border)] rounded-2xl p-4 min-h-[112px] flex flex-col justify-center">
              {auditionError ? (
                <div className="flex items-start gap-2 text-xs text-rose-500 dark:text-rose-300" role="alert">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{auditionError}</span>
                </div>
              ) : auditionRoast ? (
                <p
                  data-testid="audition-roast-output"
                  className="text-sm text-[var(--snap-text)] leading-relaxed"
                >
                  “{auditionRoast}”
                </p>
              ) : (
                <p className="text-xs text-[var(--snap-text-muted)] leading-relaxed">
                  Test how <strong className="text-[var(--snap-text)]">{activePersona.name}</strong> roasts
                  your real screen time right now using{' '}
                  <strong className="text-[var(--snap-text)]">{activeAiProvider.label}</strong> and{' '}
                  <strong className="text-[var(--snap-text)]">{activeTtsProvider.label}</strong>.
                </p>
              )}

              {voiceStatus && (
                <p className="text-xs text-[var(--snap-accent)] mt-2" role="status">
                  {voiceStatus}
                </p>
              )}
            </div>

            <div className="flex items-center gap-2.5">
              <motion.button
                type="button"
                whileTap={{ scale: 0.97 }}
                onClick={handleAudition}
                disabled={auditionLoading}
                className="flex-1 min-h-[46px] px-4 py-2.5 rounded-2xl bg-[var(--snap-accent)] hover:bg-[var(--snap-accent-hover)] disabled:opacity-50 text-[var(--snap-accent-fg)] text-sm font-bold flex items-center justify-center gap-2 transition-colors"
                style={{ boxShadow: '0 8px 22px -6px var(--snap-accent-glow)' }}
              >
                <Volume2 className="w-4 h-4" aria-hidden="true" />
                <span>
                  {auditionLoading ? 'Generating Roast...' : 'Test Live Roast'}
                </span>
              </motion.button>

              {cachedAudio && (
                <button
                  type="button"
                  onClick={
                    isSpeaking
                      ? stopAudio
                      : () => playAudio(cachedAudio.base64, cachedAudio.mimeType)
                  }
                  aria-label={isSpeaking ? 'Stop audio' : 'Play generated roast audio'}
                  className="min-h-[46px] min-w-[46px] px-3.5 rounded-2xl bg-[var(--snap-surface-alt)] border border-[var(--snap-border-strong)] text-[var(--snap-text)] flex items-center justify-center hover:bg-[var(--snap-surface-hover)] transition-colors"
                >
                  {isSpeaking ? (
                    <Square className="w-4 h-4 fill-current" aria-hidden="true" />
                  ) : (
                    <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                  )}
                </button>
              )}
            </div>
          </section>

          {/* Unlock Challenge Selector */}
          <section className="titanium-card rounded-3xl p-6 space-y-4">
            <div>
              <h2 className="font-display text-base font-bold text-[var(--snap-text)]">
                Unlock Challenge Gate
              </h2>
              <p className="text-xs text-[var(--snap-text-muted)] mt-0.5">
                Required to dismiss the Android lock screen once breached.
              </p>
            </div>

            <div className="space-y-2.5">
              {CHALLENGES.map((item) => {
                const active = state.challengeMode === item.id;
                return (
                  <motion.button
                    key={item.id}
                    type="button"
                    whileTap={{ scale: 0.985 }}
                    onClick={() => onSelectChallengeMode(item.id)}
                    aria-pressed={active}
                    className={`w-full text-left px-4 py-3 rounded-2xl border flex items-center justify-between gap-3 transition-colors ${
                      active
                        ? 'bg-[var(--snap-surface-alt)] border-[var(--snap-accent)]'
                        : 'bg-[var(--snap-canvas)] border-[var(--snap-border)] hover:border-[var(--snap-border-strong)]'
                    }`}
                  >
                    <div>
                      <p className="text-sm font-semibold text-[var(--snap-text)]">{item.label}</p>
                      <p className="text-xs text-[var(--snap-text-muted)] mt-0.5">{item.detail}</p>
                    </div>
                    {active && (
                      <Check className="w-4 h-4 text-[var(--snap-accent)] shrink-0" aria-hidden="true" />
                    )}
                  </motion.button>
                );
              })}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
