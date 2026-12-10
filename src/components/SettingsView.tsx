import { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  AudioWaveform,
  Brain,
  Check,
  CheckCircle2,
  ClipboardPaste,
  Eye,
  EyeOff,
  GitBranch,
  Play,
  ScanEye,
  Smartphone,
  Square,
  Trash2,
  Volume2,
} from 'lucide-react';
import type {
  AiProviderId,
  AiProviderSettings,
  DisplayFitMode,
  GuardianState,
  ScreenAwarenessSettings,
  ThemeSettings,
  TtsProviderId,
  TtsProviderSettings,
} from '../types';
import type { AdaptiveViewportMetrics } from '../utils/viewportFit';
import {
  AI_PROVIDER_CATALOG,
  TTS_PROVIDER_CATALOG,
  normalizeBackendUrl,
  switchAiProvider,
  switchTtsProvider,
  validateAiProviderConfig,
  validateTtsProviderConfig,
} from '../utils/providerConfig';
import { fetchRoastVoice, testAiProviderConnection } from '../utils/api';
import { createRoastAudioController } from '../utils/audioPlayer';
import {
  getPersonaProsody,
  speakWithNativeOrBrowserEngine,
  stopSnapOutEngineVoice,
} from '../utils/engineVoice';
import { hasNativeHttpBridge, readClipboardText } from '../utils/nativeBridge';
import { ThemeStudioSection } from './ThemeStudioSection';

interface SettingsViewProps {
  state: GuardianState;
  viewportMetrics: AdaptiveViewportMetrics;
  onUpdateTheme: (next: ThemeSettings) => void;
  onUpdateAiConfig: (next: AiProviderSettings) => void;
  onUpdateTtsConfig: (next: TtsProviderSettings) => void;
  onToggleFallbackEngineVoice: () => void;
  onUpdateScreenAwareness: (next: ScreenAwarenessSettings) => void;
  onUpdateBackendUrl: (url: string) => void;
  onUpdateDisplayFitMode: (mode: DisplayFitMode) => void;
  onOpenLiveTest: () => void;
}

const SPRING_THUMB = { type: 'spring' as const, stiffness: 520, damping: 34 };

export function SettingsView({
  state,
  viewportMetrics,
  onUpdateTheme,
  onUpdateAiConfig,
  onUpdateTtsConfig,
  onToggleFallbackEngineVoice,
  onUpdateScreenAwareness,
  onUpdateBackendUrl,
  onUpdateDisplayFitMode,
  onOpenLiveTest,
}: SettingsViewProps) {
  const [showAiKey, setShowAiKey] = useState(false);
  const [showTtsKey, setShowTtsKey] = useState(false);

  const [aiTestLoading, setAiTestLoading] = useState(false);
  const [aiTestResult, setAiTestResult] = useState<string | null>(null);
  const [aiTestError, setAiTestError] = useState<string | null>(null);

  const [ttsTestLoading, setTtsTestLoading] = useState(false);
  const [ttsTestSuccess, setTtsTestSuccess] = useState<string | null>(null);
  const [ttsTestError, setTtsTestError] = useState<string | null>(null);
  const [testAudio, setTestAudio] = useState<{ base64: string; mimeType: string } | null>(null);
  const [isSpeaking, setIsSpeaking] = useState(false);

  const [backendDraft, setBackendDraft] = useState(state.backendUrl);
  const [backendError, setBackendError] = useState<string | null>(null);
  const [backendSaved, setBackendSaved] = useState(false);

  const audioControllerRef = useRef(createRoastAudioController());

  useEffect(() => {
    setBackendDraft(state.backendUrl);
  }, [state.backendUrl]);

  const selectedAiEntry =
    AI_PROVIDER_CATALOG.find((p) => p.id === state.aiConfig.provider) ??
    AI_PROVIDER_CATALOG[0];
  const selectedTtsEntry =
    TTS_PROVIDER_CATALOG.find((p) => p.id === state.ttsConfig.provider) ??
    TTS_PROVIDER_CATALOG[0];

  const stopAudio = useCallback(() => {
    audioControllerRef.current.stop();
    stopSnapOutEngineVoice();
    setIsSpeaking(false);
  }, []);

  useEffect(() => {
    return () => stopAudio();
  }, [stopAudio]);

  const playTestAudio = useCallback(
    (base64: string, mimeType: string) => {
      setTtsTestError(null);
      void audioControllerRef.current.play(base64, mimeType, {
        onStart: () => setIsSpeaking(true),
        onEnd: () => setIsSpeaking(false),
        onAutoplayBlocked: () => {
          setIsSpeaking(false);
          setTtsTestSuccess('Voice audio generated. Tap Replay to listen.');
        },
        onError: (msg) => {
          setIsSpeaking(false);
          setTtsTestError(msg);
        },
      });
    },
    []
  );

  const handleSelectAiProvider = (providerId: AiProviderId) => {
    setAiTestResult(null);
    setAiTestError(null);
    onUpdateAiConfig(switchAiProvider(state.aiConfig, providerId));
  };

  const handleUpdateAiKey = (value: string) => {
    setAiTestError(null);
    onUpdateAiConfig({
      ...state.aiConfig,
      apiKey: value,
      keysByProvider: {
        ...(state.aiConfig.keysByProvider ?? {}),
        [state.aiConfig.provider]: value,
      },
    });
  };

  const handleUpdateAiModel = (value: string) => {
    onUpdateAiConfig({
      ...state.aiConfig,
      model: value,
      modelsByProvider: {
        ...(state.aiConfig.modelsByProvider ?? {}),
        [state.aiConfig.provider]: value,
      },
    });
  };

  const handleSelectTtsProvider = (providerId: TtsProviderId) => {
    setTtsTestSuccess(null);
    setTtsTestError(null);
    setTestAudio(null);
    stopAudio();
    onUpdateTtsConfig(switchTtsProvider(state.ttsConfig, providerId));
  };

  const handleUpdateTtsKey = (value: string) => {
    setTtsTestError(null);
    onUpdateTtsConfig({
      ...state.ttsConfig,
      apiKey: value,
      keysByProvider: {
        ...(state.ttsConfig.keysByProvider ?? {}),
        [state.ttsConfig.provider]: value,
      },
    });
  };

  const handleUpdateTtsVoiceId = (value: string) => {
    setTtsTestError(null);
    onUpdateTtsConfig({
      ...state.ttsConfig,
      voiceId: value,
      voiceIdsByProvider: {
        ...(state.ttsConfig.voiceIdsByProvider ?? {}),
        [state.ttsConfig.provider]: value,
      },
    });
  };

  const handleUpdateTtsModelId = (value: string) => {
    onUpdateTtsConfig({
      ...state.ttsConfig,
      modelId: value,
      modelIdsByProvider: {
        ...(state.ttsConfig.modelIdsByProvider ?? {}),
        [state.ttsConfig.provider]: value,
      },
    });
  };

  const handlePasteIntoField = async (target: 'aiKey' | 'ttsKey' | 'ttsVoiceId') => {
    const pasted = await readClipboardText();
    if (!pasted) return;
    const cleaned = pasted.trim();
    if (!cleaned) return;
    if (target === 'aiKey') {
      handleUpdateAiKey(cleaned);
    } else if (target === 'ttsKey') {
      handleUpdateTtsKey(cleaned);
    } else {
      handleUpdateTtsVoiceId(cleaned);
    }
  };

  const handleSaveBackendUrl = () => {
    setBackendSaved(false);
    const check = normalizeBackendUrl(backendDraft);
    if (!check.valid) {
      setBackendError(check.reason ?? 'Enter a valid server URL.');
      return;
    }
    setBackendError(null);
    onUpdateBackendUrl(check.url);
    setBackendDraft(check.url);
    setBackendSaved(true);
    window.setTimeout(() => setBackendSaved(false), 2200);
  };

  const handleTestAi = async () => {
    setAiTestResult(null);
    setAiTestError(null);
    const validation = validateAiProviderConfig(state.aiConfig);
    if (!validation.valid) {
      setAiTestError(validation.reason ?? 'Check your AI provider settings.');
      return;
    }

    setAiTestLoading(true);
    try {
      const res = await testAiProviderConnection(state.aiConfig, state.backendUrl);
      setAiTestResult(res.preview);
    } catch (err) {
      setAiTestError(
        err instanceof Error ? err.message : 'Unable to connect to AI provider.'
      );
    } finally {
      setAiTestLoading(false);
    }
  };

  const speakWithEngineDirect = async (sampleText: string, prefixNotice?: string) => {
    try {
      const res = await speakWithNativeOrBrowserEngine({
        text: sampleText,
        personaId: state.personaId,
        callbacks: {
          onStart: () => setIsSpeaking(true),
          onEnd: () => setIsSpeaking(false),
          onError: (msg) => {
            setIsSpeaking(false);
            setTtsTestError(msg);
          },
        },
      });
      setTtsTestSuccess(
        prefixNotice
          ? `${prefixNotice} Speaking via SnapOut Pro Engine (${res.voiceName}).`
          : `SnapOut Pro Engine active (${res.voiceName}).`
      );
    } catch (err) {
      setTtsTestError(
        err instanceof Error ? err.message : 'Unable to start SnapOut Pro Engine voice.'
      );
    }
  };

  const handleTestTts = async () => {
    stopAudio();
    setTtsTestSuccess(null);
    setTtsTestError(null);
    setTestAudio(null);

    const sampleLine =
      'Put the phone down. Five minutes on Reels is enough—SnapOut voice lock is live.';

    if (state.ttsConfig.provider === 'snapout-engine' && hasNativeHttpBridge()) {
      await speakWithEngineDirect(sampleLine);
      return;
    }

    const validation = validateTtsProviderConfig(state.ttsConfig);
    if (!validation.valid) {
      setTtsTestError(validation.reason ?? 'Check your voice provider settings.');
      return;
    }

    setTtsTestLoading(true);
    try {
      const res = await fetchRoastVoice({
        text: sampleLine,
        personaId: state.personaId,
        ttsConfig: state.ttsConfig,
        backendUrl: state.backendUrl,
      });
      setTestAudio({ base64: res.audioBase64, mimeType: res.mimeType });
      const prosodyLabel = getPersonaProsody(state.personaId).studioLabel;
      setTtsTestSuccess(
        state.ttsConfig.provider === 'snapout-engine'
          ? `SnapOut Pro Engine ready (${prosodyLabel}).`
          : `Connected to ${selectedTtsEntry.label} (${res.voiceName}).`
      );
      playTestAudio(res.audioBase64, res.mimeType);
    } catch (err) {
      const errMsg =
        err instanceof Error ? err.message : 'Unable to test custom voice.';
      if (state.ttsConfig.provider === 'snapout-engine') {
        await speakWithEngineDirect(sampleLine);
      } else if (state.fallbackToEngineVoice) {
        setTtsTestError(errMsg);
        await speakWithEngineDirect(
          sampleLine,
          `${selectedTtsEntry.label} unavailable — fallback triggered.`
        );
      } else {
        setTtsTestError(errMsg);
      }
    } finally {
      setTtsTestLoading(false);
    }
  };

  return (
    <div className="space-y-7 sm:space-y-8">
      {/* Page Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs font-medium text-[var(--snap-text-muted)]">
            Theme Studio · AI Brain · Custom Voice Stack · Android APK
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--snap-text)]">
            Settings & Theme Studio
          </h1>
        </div>
        <motion.button
          type="button"
          whileTap={{ scale: 0.97 }}
          onClick={onOpenLiveTest}
          className="min-h-[44px] px-4 py-2 rounded-2xl bg-[var(--snap-surface-alt)] hover:bg-[var(--snap-surface-hover)] border border-[var(--snap-border-strong)] text-sm font-semibold text-[var(--snap-text)] whitespace-nowrap transition-colors"
        >
          Test in Live Simulator
        </motion.button>
      </div>

      {/* 0. Theme Studio (12 Themes + Custom Builder) */}
      <ThemeStudioSection theme={state.theme} onUpdateTheme={onUpdateTheme} />

      {/* Main 2-Column Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 7 Cols: AI Brain Provider + Custom Voice TTS Provider */}
        <div className="lg:col-span-7 space-y-6">
          {/* 1. AI Brain Provider */}
          <section className="titanium-card rounded-3xl p-6 sm:p-7 space-y-6">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div
                  className="w-10 h-10 rounded-2xl border flex items-center justify-center shrink-0"
                  style={{
                    backgroundColor: 'var(--snap-accent-soft)',
                    borderColor: 'var(--snap-accent-border)',
                  }}
                >
                  <Brain className="w-5 h-5 text-[var(--snap-accent)]" aria-hidden="true" />
                </div>
                <div>
                  <h2 className="font-display text-lg font-bold text-[var(--snap-text)]">
                    AI Roast Brain Provider
                  </h2>
                  <p className="text-xs text-[var(--snap-text-muted)] mt-0.5">
                    Pick the AI model that inspects your phone activity and writes live roasts.
                  </p>
                </div>
              </div>
              <span className="text-xs font-semibold text-[var(--snap-text-secondary)] whitespace-nowrap">
                {selectedAiEntry.label}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {AI_PROVIDER_CATALOG.map((item) => {
                const active = state.aiConfig.provider === item.id;
                const hasSavedKey = Boolean(
                  item.id === state.aiConfig.provider
                    ? state.aiConfig.apiKey
                    : state.aiConfig.keysByProvider?.[item.id]
                );
                return (
                  <motion.button
                    key={item.id}
                    type="button"
                    whileTap={{ scale: 0.985 }}
                    aria-pressed={active}
                    onClick={() => handleSelectAiProvider(item.id)}
                    className={`text-left p-4 rounded-2xl border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--snap-accent)] ${
                      active
                        ? 'bg-[var(--snap-surface-alt)] border-[var(--snap-accent)] shadow-[0_0_0_1px_var(--snap-accent)]'
                        : 'bg-[var(--snap-canvas)] border-[var(--snap-border)] hover:border-[var(--snap-border-strong)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display text-sm font-bold text-[var(--snap-text)]">
                        {item.label}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {hasSavedKey && !active && (
                          <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                            Key set
                          </span>
                        )}
                        {active && (
                          <Check className="w-4 h-4 text-[var(--snap-accent)]" aria-hidden="true" />
                        )}
                      </div>
                    </div>
                    <p className="text-xs text-[var(--snap-text-muted)] mt-1 leading-snug">
                      {item.summary}
                    </p>
                  </motion.button>
                );
              })}
            </div>

            {/* Provider Credentials & Model Form */}
            <div className="space-y-4 pt-2 border-t border-[var(--snap-border)]">
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <label
                      htmlFor="ai-provider-key"
                      className="text-xs font-semibold text-[var(--snap-text-secondary)] truncate"
                    >
                      {selectedAiEntry.label} API Key{' '}
                      {selectedAiEntry.requiresKey ? '(Required)' : '(Optional)'}
                    </label>
                    {state.aiConfig.apiKey.trim().length > 0 && (
                      <span
                        data-testid="ai-key-saved-status"
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 shrink-0"
                      >
                        <Check className="w-3 h-3" aria-hidden="true" />
                        Saved
                      </span>
                    )}
                  </div>
                  <span className="font-mono text-[11px] text-[var(--snap-text-muted)] truncate max-w-[180px] hidden sm:inline">
                    {selectedAiEntry.endpointDisplay}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <div className="relative flex-1 min-w-0">
                    <input
                      id="ai-provider-key"
                      type={showAiKey ? 'text' : 'password'}
                      autoComplete="off"
                      autoCorrect="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      value={state.aiConfig.apiKey}
                      onChange={(e) => handleUpdateAiKey(e.target.value)}
                      placeholder={selectedAiEntry.keyPlaceholder}
                      className="w-full min-h-[44px] bg-[var(--snap-canvas)] border border-[var(--snap-border-strong)] focus:border-[var(--snap-accent)] rounded-xl pl-3.5 pr-11 py-2.5 text-sm font-mono text-[var(--snap-text)] placeholder:text-[var(--snap-text-muted)] focus:outline-none transition-colors"
                    />
                    <button
                      type="button"
                      onClick={() => setShowAiKey((v) => !v)}
                      aria-label={showAiKey ? 'Hide AI API key' : 'Show AI API key'}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 w-9 h-9 rounded-lg flex items-center justify-center text-[var(--snap-text-muted)] hover:text-[var(--snap-text)]"
                    >
                      {showAiKey ? (
                        <EyeOff className="w-4 h-4" aria-hidden="true" />
                      ) : (
                        <Eye className="w-4 h-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => void handlePasteIntoField('aiKey')}
                    aria-label="Paste AI API key from clipboard"
                    className="min-h-[44px] px-3 rounded-xl bg-[var(--snap-surface-alt)] hover:bg-[var(--snap-surface-hover)] border border-[var(--snap-border-strong)] inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--snap-text-secondary)] hover:text-[var(--snap-text)] transition-colors shrink-0"
                  >
                    <ClipboardPaste className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Paste</span>
                  </button>

                  {state.aiConfig.apiKey && (
                    <button
                      type="button"
                      onClick={() => handleUpdateAiKey('')}
                      aria-label="Clear AI API key"
                      className="min-h-[44px] min-w-[44px] rounded-xl bg-[var(--snap-surface-alt)] border border-[var(--snap-border)] flex items-center justify-center text-[var(--snap-text-muted)] hover:text-[var(--snap-text)] transition-colors shrink-0"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  )}
                </div>
                <p className="text-[11px] text-[var(--snap-text-muted)]">
                  Saved privately on this device per provider and sent exclusively to {selectedAiEntry.vendor}.
                </p>
              </div>

              <div className="space-y-2">
                <label
                  htmlFor="ai-provider-model"
                  className="text-xs font-semibold text-[var(--snap-text-secondary)]"
                >
                  Model ID
                </label>
                <input
                  id="ai-provider-model"
                  type="text"
                  autoComplete="off"
                  value={state.aiConfig.model}
                  onChange={(e) => handleUpdateAiModel(e.target.value)}
                  placeholder={selectedAiEntry.defaultModel}
                  className="w-full min-h-[44px] bg-[var(--snap-canvas)] border border-[var(--snap-border-strong)] focus:border-[var(--snap-accent)] rounded-xl px-3.5 py-2.5 text-sm font-mono text-[var(--snap-text)] placeholder:text-[var(--snap-text-muted)] focus:outline-none transition-colors"
                />
                <div className="flex flex-wrap gap-2 pt-1">
                  {selectedAiEntry.suggestedModels.map((modelId) => {
                    const isPicked = state.aiConfig.model === modelId;
                    return (
                      <button
                        key={modelId}
                        type="button"
                        onClick={() => handleUpdateAiModel(modelId)}
                        className={`min-h-[34px] px-3 py-1 rounded-lg font-mono text-xs transition-colors ${
                          isPicked
                            ? 'bg-[var(--snap-text)] text-[var(--snap-canvas)] font-semibold'
                            : 'bg-[var(--snap-surface-alt)] text-[var(--snap-text-muted)] hover:text-[var(--snap-text)] border border-[var(--snap-border)]'
                        }`}
                      >
                        {modelId}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.97 }}
                  onClick={() => void handleTestAi()}
                  disabled={aiTestLoading}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[var(--snap-accent)] hover:bg-[var(--snap-accent-hover)] disabled:opacity-50 text-[var(--snap-accent-fg)] text-sm font-semibold transition-colors whitespace-nowrap"
                  style={{ boxShadow: '0 6px 18px -6px var(--snap-accent-glow)' }}
                >
                  {aiTestLoading ? 'Testing AI Brain...' : 'Test AI Brain'}
                </motion.button>
              </div>

              {aiTestError && (
                <div
                  role="alert"
                  className="p-3.5 rounded-xl bg-rose-500/12 border border-rose-500/35 flex items-start gap-2 text-xs text-rose-600 dark:text-rose-300"
                >
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{aiTestError}</span>
                </div>
              )}

              {aiTestResult && (
                <div
                  role="status"
                  data-testid="ai-test-success"
                  className="p-3.5 rounded-xl bg-emerald-500/12 border border-emerald-500/35 space-y-1 text-xs"
                >
                  <div className="flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-300">
                    <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                    <span>Connected to {selectedAiEntry.label}</span>
                  </div>
                  <p className="text-[var(--snap-text)]">“{aiTestResult}”</p>
                </div>
              )}
            </div>
          </section>

          {/* 2. Custom Voice TTS Provider */}
          <section className="titanium-card rounded-3xl p-6 sm:p-7 space-y-6">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div
                  className="w-10 h-10 rounded-2xl border flex items-center justify-center shrink-0"
                  style={{
                    backgroundColor: 'var(--snap-accent-soft)',
                    borderColor: 'var(--snap-accent-border)',
                  }}
                >
                  <AudioWaveform className="w-5 h-5 text-[var(--snap-accent)]" aria-hidden="true" />
                </div>
                <div>
                  <h2 className="font-display text-lg font-bold text-[var(--snap-text)]">
                    Custom Voice TTS Provider
                  </h2>
                  <p className="text-xs text-[var(--snap-text-muted)] mt-0.5">
                    Use SnapOut Pro Engine (Free), Gemini Voice, Fish Audio (free s2.1-pro-free), or ElevenLabs.
                  </p>
                </div>
              </div>
              <span className="text-xs font-semibold text-[var(--snap-text-secondary)] whitespace-nowrap">
                {selectedTtsEntry.label}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {TTS_PROVIDER_CATALOG.map((item) => {
                const active = state.ttsConfig.provider === item.id;
                return (
                  <motion.button
                    key={item.id}
                    type="button"
                    whileTap={{ scale: 0.985 }}
                    aria-pressed={active}
                    onClick={() => handleSelectTtsProvider(item.id)}
                    className={`text-left p-4 rounded-2xl border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--snap-accent)] ${
                      active
                        ? 'bg-[var(--snap-surface-alt)] border-[var(--snap-accent)] shadow-[0_0_0_1px_var(--snap-accent)]'
                        : 'bg-[var(--snap-canvas)] border-[var(--snap-border)] hover:border-[var(--snap-border-strong)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display text-sm font-bold text-[var(--snap-text)]">
                        {item.label}
                      </span>
                      {active && (
                        <Check className="w-4 h-4 text-[var(--snap-accent)] shrink-0" aria-hidden="true" />
                      )}
                    </div>
                    <p className="text-xs text-[var(--snap-text-muted)] mt-1 leading-snug">
                      {item.summary}
                    </p>
                  </motion.button>
                );
              })}
            </div>

            {selectedTtsEntry.requiresKey && (
              <div className="space-y-4 pt-2 border-t border-[var(--snap-border)]">
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <label
                        htmlFor="tts-provider-key"
                        className="text-xs font-semibold text-[var(--snap-text-secondary)] truncate"
                      >
                        {selectedTtsEntry.label} API Key
                      </label>
                      {state.ttsConfig.apiKey.trim().length > 0 && (
                        <span
                          data-testid="tts-key-saved-status"
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 shrink-0"
                        >
                          <Check className="w-3 h-3" aria-hidden="true" />
                          Saved
                        </span>
                      )}
                    </div>
                    <span className="font-mono text-[11px] text-[var(--snap-text-muted)] truncate max-w-[180px] hidden sm:inline">
                      {selectedTtsEntry.endpointDisplay}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <div className="relative flex-1 min-w-0">
                      <input
                        id="tts-provider-key"
                        type={showTtsKey ? 'text' : 'password'}
                        autoComplete="off"
                        autoCorrect="off"
                        autoCapitalize="none"
                        spellCheck={false}
                        value={state.ttsConfig.apiKey}
                        onChange={(e) => handleUpdateTtsKey(e.target.value)}
                        placeholder={selectedTtsEntry.keyPlaceholder}
                        className="w-full min-h-[44px] bg-[var(--snap-canvas)] border border-[var(--snap-border-strong)] focus:border-[var(--snap-accent)] rounded-xl pl-3.5 pr-11 py-2.5 text-sm font-mono text-[var(--snap-text)] placeholder:text-[var(--snap-text-muted)] focus:outline-none transition-colors"
                      />
                      <button
                        type="button"
                        onClick={() => setShowTtsKey((v) => !v)}
                        aria-label={showTtsKey ? 'Hide TTS API key' : 'Show TTS API key'}
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 w-9 h-9 rounded-lg flex items-center justify-center text-[var(--snap-text-muted)] hover:text-[var(--snap-text)]"
                      >
                        {showTtsKey ? (
                          <EyeOff className="w-4 h-4" aria-hidden="true" />
                        ) : (
                          <Eye className="w-4 h-4" aria-hidden="true" />
                        )}
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => void handlePasteIntoField('ttsKey')}
                      aria-label="Paste TTS API key from clipboard"
                      className="min-h-[44px] px-3 rounded-xl bg-[var(--snap-surface-alt)] hover:bg-[var(--snap-surface-hover)] border border-[var(--snap-border-strong)] inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--snap-text-secondary)] hover:text-[var(--snap-text)] transition-colors shrink-0"
                    >
                      <ClipboardPaste className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Paste</span>
                    </button>

                    {state.ttsConfig.apiKey && (
                      <button
                        type="button"
                        onClick={() => handleUpdateTtsKey('')}
                        aria-label="Clear TTS API key"
                        className="min-h-[44px] min-w-[44px] rounded-xl bg-[var(--snap-surface-alt)] border border-[var(--snap-border)] flex items-center justify-center text-[var(--snap-text-muted)] hover:text-[var(--snap-text)] transition-colors shrink-0"
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="tts-voice-id"
                        className="text-xs font-semibold text-[var(--snap-text-secondary)] truncate"
                      >
                        {state.ttsConfig.provider === 'fish-audio'
                          ? 'Fish Audio Voice / Reference ID'
                          : 'ElevenLabs Voice ID'}
                      </label>
                      {state.ttsConfig.voiceId.trim().length > 0 && (
                        <span
                          data-testid="tts-voice-saved-status"
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 shrink-0"
                        >
                          <Check className="w-3 h-3" aria-hidden="true" />
                          Saved
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        id="tts-voice-id"
                        type="text"
                        autoComplete="off"
                        autoCorrect="off"
                        autoCapitalize="none"
                        spellCheck={false}
                        value={state.ttsConfig.voiceId}
                        onChange={(e) => handleUpdateTtsVoiceId(e.target.value)}
                        placeholder={selectedTtsEntry.voiceIdPlaceholder}
                        className="flex-1 min-w-0 min-h-[44px] bg-[var(--snap-canvas)] border border-[var(--snap-border-strong)] focus:border-[var(--snap-accent)] rounded-xl px-3.5 py-2.5 text-sm font-mono text-[var(--snap-text)] placeholder:text-[var(--snap-text-muted)] focus:outline-none transition-colors"
                      />
                      <button
                        type="button"
                        onClick={() => void handlePasteIntoField('ttsVoiceId')}
                        aria-label="Paste Voice ID from clipboard"
                        className="min-h-[44px] px-3 rounded-xl bg-[var(--snap-surface-alt)] hover:bg-[var(--snap-surface-hover)] border border-[var(--snap-border-strong)] inline-flex items-center gap-1 text-xs font-semibold text-[var(--snap-text-secondary)] hover:text-[var(--snap-text)] transition-colors shrink-0"
                      >
                        <ClipboardPaste className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <label
                      htmlFor="tts-model-id"
                      className="text-xs font-semibold text-[var(--snap-text-secondary)]"
                    >
                      Voice Model
                    </label>
                    <input
                      id="tts-model-id"
                      type="text"
                      autoComplete="off"
                      autoCorrect="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      value={state.ttsConfig.modelId}
                      onChange={(e) => handleUpdateTtsModelId(e.target.value)}
                      placeholder={selectedTtsEntry.defaultModelId}
                      className="w-full min-h-[44px] bg-[var(--snap-canvas)] border border-[var(--snap-border-strong)] focus:border-[var(--snap-accent)] rounded-xl px-3.5 py-2.5 text-sm font-mono text-[var(--snap-text)] placeholder:text-[var(--snap-text-muted)] focus:outline-none transition-colors"
                    />
                  </div>
                </div>

                {selectedTtsEntry.suggestedModels && (
                  <div className="space-y-1.5">
                    <p className="text-[11px] text-[var(--snap-text-muted)]">
                      {state.ttsConfig.provider === 'fish-audio'
                        ? 'Quick Fish Audio models (s2.1-pro-free & s3-pro-free require zero paid credits)'
                        : 'Recommended voice models'}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {selectedTtsEntry.suggestedModels.map((modelOpt) => (
                        <button
                          key={modelOpt}
                          type="button"
                          onClick={() => handleUpdateTtsModelId(modelOpt)}
                          className={`min-h-[34px] px-3 py-1 rounded-lg font-mono text-xs transition-colors ${
                            state.ttsConfig.modelId === modelOpt
                              ? 'bg-[var(--snap-text)] text-[var(--snap-canvas)] font-semibold'
                              : 'bg-[var(--snap-surface-alt)] text-[var(--snap-text-secondary)] hover:text-[var(--snap-text)] border border-[var(--snap-border)]'
                          }`}
                        >
                          {modelOpt}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {selectedTtsEntry.sampleVoicePresets && (
                  <div className="space-y-1.5">
                    <p className="text-[11px] text-[var(--snap-text-muted)]">
                      Quick starter ElevenLabs Voice IDs
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {selectedTtsEntry.sampleVoicePresets.map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => handleUpdateTtsVoiceId(preset.id)}
                          className={`min-h-[34px] px-3 py-1 rounded-lg text-xs transition-colors ${
                            state.ttsConfig.voiceId === preset.id
                              ? 'bg-[var(--snap-text)] text-[var(--snap-canvas)] font-semibold'
                              : 'bg-[var(--snap-surface-alt)] text-[var(--snap-text-secondary)] hover:text-[var(--snap-text)] border border-[var(--snap-border)]'
                          }`}
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Auto-Fallback to SnapOut Pro Engine Voice */}
            <div className="flex items-center justify-between gap-4 pt-3 border-t border-[var(--snap-border)]">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[var(--snap-text)]">
                  Auto-Fallback to SnapOut Pro Engine
                </p>
                <p className="text-xs text-[var(--snap-text-muted)] mt-0.5 leading-snug">
                  If Fish Audio or ElevenLabs hits a credit limit or fails, automatically roast using SnapOut’s free neural voice engine.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={state.fallbackToEngineVoice}
                aria-label="Toggle auto-fallback to SnapOut Pro Engine voice"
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

            <div className="flex flex-wrap items-center gap-3">
              <motion.button
                type="button"
                whileTap={{ scale: 0.97 }}
                onClick={() => void handleTestTts()}
                disabled={ttsTestLoading}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[var(--snap-accent)] hover:bg-[var(--snap-accent-hover)] disabled:opacity-50 text-[var(--snap-accent-fg)] text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap"
                style={{ boxShadow: '0 6px 18px -6px var(--snap-accent-glow)' }}
              >
                <Volume2 className="w-4 h-4" aria-hidden="true" />
                <span>
                  {ttsTestLoading ? 'Synthesizing Voice...' : 'Test Voice Output'}
                </span>
              </motion.button>

              {testAudio && (
                <button
                  type="button"
                  onClick={
                    isSpeaking
                      ? stopAudio
                      : () => playTestAudio(testAudio.base64, testAudio.mimeType)
                  }
                  aria-label={isSpeaking ? 'Stop test audio' : 'Play test audio'}
                  className="min-h-[44px] px-4 rounded-xl bg-[var(--snap-surface-alt)] border border-[var(--snap-border-strong)] text-[var(--snap-text)] text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  {isSpeaking ? (
                    <Square className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                  ) : (
                    <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                  )}
                  <span>{isSpeaking ? 'Stop' : 'Replay'}</span>
                </button>
              )}
            </div>

            {ttsTestError && (
              <div
                role="alert"
                className="p-3.5 rounded-xl bg-rose-500/12 border border-rose-500/35 flex items-start gap-2 text-xs text-rose-600 dark:text-rose-300"
              >
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{ttsTestError}</span>
              </div>
            )}

            {ttsTestSuccess && (
              <div
                role="status"
                className="p-3.5 rounded-xl bg-emerald-500/12 border border-emerald-500/35 flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-300"
              >
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{ttsTestSuccess}</span>
              </div>
            )}
          </section>
        </div>

        {/* Right 5 Cols: Live Phone Screen Vision + Android APK Build & Server Sync */}
        <aside className="lg:col-span-5 space-y-6">
          <section className="titanium-card rounded-3xl p-6 sm:p-7 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div
                  className="w-10 h-10 rounded-2xl border flex items-center justify-center shrink-0"
                  style={{
                    backgroundColor: 'var(--snap-accent-soft)',
                    borderColor: 'var(--snap-accent-border)',
                  }}
                >
                  <ScanEye className="w-5 h-5 text-[var(--snap-accent)]" aria-hidden="true" />
                </div>
                <div>
                  <h2 className="font-display text-lg font-bold text-[var(--snap-text)]">
                    Live Phone Screen Vision
                  </h2>
                  <p className="text-xs text-[var(--snap-text-muted)] mt-0.5">
                    Let the AI see which app and content you are actively scrolling.
                  </p>
                </div>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={state.screenAwareness.enabled}
                aria-label="Toggle live phone screen awareness"
                onClick={() =>
                  onUpdateScreenAwareness({
                    ...state.screenAwareness,
                    enabled: !state.screenAwareness.enabled,
                  })
                }
                className={`w-12 h-7 rounded-full p-1 transition-colors shrink-0 flex items-center ${
                  state.screenAwareness.enabled
                    ? 'bg-[var(--snap-accent)]'
                    : 'bg-[var(--snap-surface-hover)]'
                }`}
              >
                <motion.span
                  initial={false}
                  animate={{ x: state.screenAwareness.enabled ? 20 : 0 }}
                  transition={SPRING_THUMB}
                  className="block w-5 h-5 rounded-full bg-white shadow-sm"
                />
              </button>
            </div>

            <div className="divide-y divide-[var(--snap-border)]">
              {[
                {
                  key: 'readForegroundApp' as const,
                  title: 'Foreground App & Activity',
                  detail:
                    'Detects any active Android app (Reels, Shorts, TikTok, Telegram, Games, Browsers) automatically.',
                },
                {
                  key: 'readScreenText' as const,
                  title: 'On-Screen Caption & Creator',
                  detail:
                    'Reads visible Accessibility text nodes so the AI roasts the exact video you are watching.',
                },
                {
                  key: 'includeVisualSnapshot' as const,
                  title: 'Visual Screen Frame Capture',
                  detail:
                    'Attaches a live frame snapshot at lock time for multimodal vision-aware roasts.',
                },
              ].map((toggle) => {
                const checked =
                  state.screenAwareness[toggle.key] && state.screenAwareness.enabled;
                return (
                  <div
                    key={toggle.key}
                    className="py-3.5 first:pt-0 last:pb-0 flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[var(--snap-text)]">
                        {toggle.title}
                      </p>
                      <p className="text-xs text-[var(--snap-text-muted)] leading-snug mt-0.5">
                        {toggle.detail}
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      disabled={!state.screenAwareness.enabled}
                      aria-checked={checked}
                      aria-label={`Toggle ${toggle.title}`}
                      onClick={() =>
                        onUpdateScreenAwareness({
                          ...state.screenAwareness,
                          [toggle.key]: !state.screenAwareness[toggle.key],
                        })
                      }
                      className={`w-11 h-6 rounded-full p-0.5 transition-colors shrink-0 disabled:opacity-35 flex items-center ${
                        checked
                          ? 'bg-[var(--snap-accent)]'
                          : 'bg-[var(--snap-surface-hover)]'
                      }`}
                    >
                      <motion.span
                        initial={false}
                        animate={{ x: checked ? 20 : 0 }}
                        transition={SPRING_THUMB}
                        className="block w-5 h-5 rounded-full bg-white shadow-sm"
                      />
                    </button>
                  </div>
                );
              })}
            </div>

            {/* Inspection Cadence */}
            <div className="space-y-2 pt-2 border-t border-[var(--snap-border)]">
              <p className="text-xs font-semibold text-[var(--snap-text-secondary)]">
                Foreground Poll Interval
              </p>
              <div className="grid grid-cols-4 gap-2">
                {[2, 3, 5, 10].map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    disabled={!state.screenAwareness.enabled}
                    onClick={() =>
                      onUpdateScreenAwareness({
                        ...state.screenAwareness,
                        captureIntervalSeconds: sec,
                      })
                    }
                    className={`min-h-[40px] rounded-xl font-mono text-xs font-semibold tabular-nums transition-colors disabled:opacity-40 ${
                      state.screenAwareness.captureIntervalSeconds === sec
                        ? 'bg-[var(--snap-text)] text-[var(--snap-canvas)]'
                        : 'bg-[var(--snap-canvas)] text-[var(--snap-text-muted)] border border-[var(--snap-border)] hover:text-[var(--snap-text)]'
                    }`}
                  >
                    {sec}s
                  </button>
                ))}
              </div>
            </div>

            {/* Sample Payload Preview */}
            <div className="bg-[var(--snap-canvas)] border border-[var(--snap-border)] rounded-2xl p-4 space-y-2">
              <p className="text-xs font-semibold text-[var(--snap-accent)]">
                What the AI receives on breach
              </p>
              <dl className="space-y-1.5 text-xs">
                <div className="flex justify-between gap-2">
                  <dt className="text-[var(--snap-text-muted)]">Foreground App</dt>
                  <dd className="font-mono text-[var(--snap-text)] text-right truncate">
                    {state.screenAwareness.enabled && state.screenAwareness.readForegroundApp
                      ? 'Auto-detected active app'
                      : 'Hidden'}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[var(--snap-text-muted)]">On-Screen Feed</dt>
                  <dd className="text-[var(--snap-text)] text-right truncate">
                    {state.screenAwareness.enabled && state.screenAwareness.readScreenText
                      ? 'Creator, caption & audio track'
                      : 'Hidden'}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[var(--snap-text-muted)]">Vision Snapshot</dt>
                  <dd className="text-[var(--snap-text)] text-right">
                    {state.screenAwareness.enabled &&
                    state.screenAwareness.includeVisualSnapshot
                      ? 'Attached at lock'
                      : 'Off'}
                  </dd>
                </div>
              </dl>
            </div>
          </section>

          {/* 3. Android APK Auto-Build & Server Sync */}
          <section
            data-testid="android-apk-card"
            className="titanium-card rounded-3xl p-6 sm:p-7 space-y-4"
          >
            <div className="flex items-start gap-3">
              <div
                className="w-10 h-10 rounded-2xl border flex items-center justify-center shrink-0"
                style={{
                  backgroundColor: 'var(--snap-accent-soft)',
                  borderColor: 'var(--snap-accent-border)',
                }}
              >
                <Smartphone className="w-5 h-5 text-[var(--snap-accent)]" aria-hidden="true" />
              </div>
              <div>
                <h2 className="font-display text-lg font-bold text-[var(--snap-text)]">
                  Android APK Build & Sync
                </h2>
                <p className="text-xs text-[var(--snap-text-muted)] mt-0.5">
                  Push this repo to GitHub to generate an installable Android APK automatically.
                </p>
              </div>
            </div>

            <div className="bg-[var(--snap-canvas)] border border-[var(--snap-border)] rounded-2xl p-4 space-y-2.5 text-xs">
              <div className="flex items-center gap-2 font-semibold text-[var(--snap-text)]">
                <GitBranch className="w-4 h-4 text-[var(--snap-accent)] shrink-0" aria-hidden="true" />
                <span>GitHub Actions APK Pipeline Ready</span>
              </div>
              <p className="text-[var(--snap-text-muted)] leading-relaxed">
                Every push to <span className="font-mono text-[var(--snap-text)]">main</span> runs{' '}
                <span className="font-mono text-[var(--snap-text)]">.github/workflows/build-apk.yml</span>,
                packages SnapOut via Capacitor 7, and uploads{' '}
                <span className="font-mono text-[var(--snap-accent)]">SnapOut-latest.apk</span> under
                your repository’s Actions tab.
              </p>
            </div>

            <div className="space-y-2 pt-1">
              <label
                htmlFor="apk-backend-url"
                className="text-xs font-semibold text-[var(--snap-text-secondary)]"
              >
                Hosted API Server URL (Optional for standalone APK)
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="apk-backend-url"
                  type="url"
                  autoComplete="off"
                  value={backendDraft}
                  onChange={(e) => {
                    setBackendDraft(e.target.value);
                    setBackendError(null);
                  }}
                  placeholder="https://your-snapout-server.run.app"
                  className="flex-1 min-h-[44px] bg-[var(--snap-canvas)] border border-[var(--snap-border-strong)] focus:border-[var(--snap-accent)] rounded-xl px-3.5 py-2 text-xs font-mono text-[var(--snap-text)] placeholder:text-[var(--snap-text-muted)] focus:outline-none transition-colors"
                />
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.96 }}
                  onClick={handleSaveBackendUrl}
                  className="min-h-[44px] px-4 rounded-xl bg-[var(--snap-surface-alt)] hover:bg-[var(--snap-surface-hover)] border border-[var(--snap-border-strong)] text-xs font-semibold text-[var(--snap-text)] whitespace-nowrap transition-colors"
                >
                  {backendSaved ? 'Saved' : 'Save'}
                </motion.button>
              </div>
              <p className="text-[11px] text-[var(--snap-text-muted)]">
                Your own AI and voice API keys connect directly from the Android APK with no extra server required.
              </p>

              {backendError && (
                <p role="alert" className="text-xs text-rose-500 dark:text-rose-300">
                  {backendError}
                </p>
              )}
            </div>

            <div className="space-y-2 pt-3 border-t border-[var(--snap-border)]">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[var(--snap-text-secondary)]">
                  Mobile Screen Auto-Fit
                </p>
                <span
                  data-testid="viewport-fit-label"
                  className="font-mono text-[11px] text-[var(--snap-text-muted)] tabular-nums"
                >
                  {viewportMetrics.densityLabel}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2 p-1 bg-[var(--snap-canvas)] border border-[var(--snap-border)] rounded-xl">
                {(
                  [
                    { id: 'auto', label: 'Auto-Fit' },
                    { id: 'compact', label: 'Compact' },
                    { id: 'comfort', label: 'Comfort' },
                  ] as const
                ).map((opt) => {
                  const active = state.displayFitMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onUpdateDisplayFitMode(opt.id)}
                      className={`min-h-[38px] rounded-lg text-xs font-semibold transition-colors ${
                        active
                          ? 'bg-[var(--snap-text)] text-[var(--snap-canvas)]'
                          : 'text-[var(--snap-text-muted)] hover:text-[var(--snap-text)]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] text-[var(--snap-text-muted)]">
                Automatically scales typography, padding, and safe-area insets to match your Android phone screen dimensions.
              </p>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
