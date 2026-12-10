import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  CheckCircle2,
  Lock,
  RefreshCw,
  RotateCcw,
  Settings,
  ShieldAlert,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { RoastPersonaConfig, UnlockChallenge } from '../types';
import {
  formatDuration,
  formatMinutesReadable,
  validateFocusPhrase,
  validateMathAnswer,
  validateMemoryStep,
} from '../utils/guardianLogic';

interface LockScreenOverlayProps {
  appName: string;
  sessionSeconds: number;
  totalDailySeconds: number;
  reelsWatched: number;
  persona: RoastPersonaConfig;
  roastText: string | null;
  roastLoading: boolean;
  roastError: string | null;
  voiceLoading: boolean;
  voiceError: string | null;
  isSpeaking: boolean;
  hasAudio: boolean;
  challenge: UnlockChallenge;
  onReplayVoice: () => void;
  onStopVoice: () => void;
  onRetryRoast: () => void;
  onOpenSettings?: () => void;
  onWalkAway: () => void;
  onUnlockSuccess: () => void;
}

export function LockScreenOverlay({
  appName,
  sessionSeconds,
  totalDailySeconds,
  reelsWatched,
  persona,
  roastText,
  roastLoading,
  roastError,
  voiceLoading,
  voiceError,
  isSpeaking,
  hasAudio,
  challenge,
  onReplayVoice,
  onStopVoice,
  onRetryRoast,
  onOpenSettings,
  onWalkAway,
  onUnlockSuccess,
}: LockScreenOverlayProps) {
  const [mathIndex, setMathIndex] = useState(0);
  const [mathInput, setMathInput] = useState('');
  const [phraseInput, setPhraseInput] = useState('');
  const [memoryEntered, setMemoryEntered] = useState<number[]>([]);
  const [activeFlashTile, setActiveFlashTile] = useState<number | null>(null);
  const [isShowingPattern, setIsShowingPattern] = useState(false);
  const [challengeError, setChallengeError] = useState<string | null>(null);

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    const prevOverscroll = document.body.style.overscrollBehavior;
    document.body.style.overflow = 'hidden';
    document.body.style.overscrollBehavior = 'none';
    return () => {
      document.body.style.overflow = prevOverflow;
      document.body.style.overscrollBehavior = prevOverscroll;
    };
  }, []);

  const playMemorySequence = () => {
    if (challenge.type !== 'memory' || !challenge.memorySequence) return;
    setMemoryEntered([]);
    setChallengeError(null);
    setIsShowingPattern(true);
    const seq = challenge.memorySequence;

    seq.forEach((tile, idx) => {
      window.setTimeout(() => setActiveFlashTile(tile), idx * 550 + 200);
      window.setTimeout(() => setActiveFlashTile(null), idx * 550 + 520);
    });
    window.setTimeout(() => {
      setIsShowingPattern(false);
    }, seq.length * 550 + 300);
  };

  useEffect(() => {
    setMathIndex(0);
    setMathInput('');
    setPhraseInput('');
    setMemoryEntered([]);
    setChallengeError(null);
    if (challenge.type === 'memory') {
      playMemorySequence();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [challenge]);

  const handleMathSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const problems = challenge.mathProblems ?? [];
    const current = problems[mathIndex];
    if (!current) return;

    if (!validateMathAnswer(mathInput, current.answer)) {
      setChallengeError(`Not quite. Solve ${current.prompt} to continue.`);
      return;
    }

    setChallengeError(null);
    setMathInput('');
    if (mathIndex + 1 >= problems.length) {
      onUnlockSuccess();
    } else {
      setMathIndex((prev) => prev + 1);
    }
  };

  const handlePhraseSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const target = challenge.targetPhrase ?? '';
    const check = validateFocusPhrase(phraseInput, target);
    if (!check.valid) {
      setChallengeError(check.reason ?? 'Match the exact focus pledge.');
      return;
    }
    setChallengeError(null);
    onUnlockSuccess();
  };

  const handleMemoryTileClick = (tileIndex: number) => {
    if (isShowingPattern || !challenge.memorySequence) return;
    const outcome = validateMemoryStep(
      challenge.memorySequence,
      memoryEntered,
      tileIndex
    );
    if (outcome === 'wrong') {
      setChallengeError('Wrong tile order. Watch the sequence and try again.');
      setMemoryEntered([]);
      return;
    }
    setChallengeError(null);
    const nextEntered = [...memoryEntered, tileIndex];
    setMemoryEntered(nextEntered);
    if (outcome === 'completed') {
      onUnlockSuccess();
    }
  };

  const currentMath = challenge.mathProblems?.[mathIndex];

  const overlayContent = (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label={`${appName} locked by SnapOut`}
      data-testid="lock-screen-overlay"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
      className="fixed inset-0 z-[120] w-screen h-[100dvh] bg-[var(--snap-canvas)] text-[var(--snap-text)] overflow-y-auto overscroll-none"
      style={{
        paddingTop: 'max(1.25rem, env(safe-area-inset-top, 0px))',
        paddingBottom: 'max(1.5rem, env(safe-area-inset-bottom, 0px))',
      }}
    >
      {/* Subtle Top Alert Glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 h-56"
        style={{
          background:
            'linear-gradient(180deg, var(--snap-accent-soft) 0%, transparent 100%)',
        }}
      />

      <div className="relative z-10 min-h-full w-full max-w-lg mx-auto px-5 py-4 flex flex-col justify-between gap-6">
        {/* Top Lock Banner */}
        <div className="space-y-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div
                className="w-11 h-11 rounded-2xl border flex items-center justify-center shrink-0"
                style={{
                  backgroundColor: 'var(--snap-accent-soft)',
                  borderColor: 'var(--snap-accent-border)',
                }}
              >
                <Lock className="w-5 h-5 text-[var(--snap-accent)]" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-widest px-2 py-0.5 rounded-md bg-[var(--snap-accent)] text-[var(--snap-accent-fg)]">
                    Screen Locked
                  </span>
                </div>
                <h2 className="font-display text-base sm:text-xl font-extrabold tracking-tight text-[var(--snap-text)] truncate mt-1">
                  {appName}
                </h2>
              </div>
            </div>

            <motion.button
              type="button"
              whileTap={{ scale: 0.95 }}
              onClick={isSpeaking ? onStopVoice : onReplayVoice}
              disabled={voiceLoading || (!hasAudio && !roastText)}
              aria-label={isSpeaking ? 'Mute AI roast voice' : 'Play AI roast voice'}
              className="min-h-[44px] min-w-[44px] px-3.5 rounded-xl bg-[var(--snap-surface-alt)] border border-[var(--snap-border-strong)] text-[var(--snap-text)] text-xs font-semibold flex items-center gap-1.5 hover:bg-[var(--snap-surface-hover)] disabled:opacity-40 transition-colors shrink-0"
            >
              {isSpeaking ? (
                <VolumeX className="w-4 h-4 text-[var(--snap-accent)]" aria-hidden="true" />
              ) : (
                <Volume2 className="w-4 h-4 text-[var(--snap-accent)]" aria-hidden="true" />
              )}
              <span>{voiceLoading ? 'Voice...' : isSpeaking ? 'Mute' : 'Speak'}</span>
            </motion.button>
          </div>

          {/* Live Screen Time Telemetry Bar */}
          <div className="grid grid-cols-3 gap-2.5 bg-[var(--snap-surface)] border border-[var(--snap-border)] rounded-2xl p-3 text-center">
            <div>
              <p className="text-[11px] text-[var(--snap-text-muted)]">Session</p>
              <p className="font-mono text-sm sm:text-base font-bold text-[var(--snap-accent)] tabular-nums mt-0.5">
                {formatDuration(sessionSeconds)}
              </p>
            </div>
            <div className="border-x border-[var(--snap-border)]">
              <p className="text-[11px] text-[var(--snap-text-muted)]">Clips Watched</p>
              <p className="font-mono text-sm sm:text-base font-bold text-[var(--snap-text)] tabular-nums mt-0.5">
                {reelsWatched}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-[var(--snap-text-muted)]">Today Total</p>
              <p className="font-mono text-sm sm:text-base font-bold text-[var(--snap-text)] tabular-nums mt-0.5">
                {formatMinutesReadable(totalDailySeconds + sessionSeconds)}
              </p>
            </div>
          </div>

          {/* Live AI Roast Transcript & Waveform */}
          <div
            className="bg-[var(--snap-surface)] border rounded-2xl p-5 space-y-3"
            style={{ borderColor: 'var(--snap-accent-border)' }}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-[var(--snap-accent)]" aria-hidden="true" />
                <p className="text-xs font-semibold text-[var(--snap-accent)]">
                  {persona.name} · Voice Interrupt
                </p>
              </div>
              <div className="flex items-center gap-1 h-4" aria-hidden="true">
                {[0, 1, 2, 3, 4, 5].map((bar) => (
                  <span
                    key={bar}
                    className={`w-1 rounded-full bg-[var(--snap-accent)] ${
                      isSpeaking ? 'voice-bar h-4' : 'h-1.5 opacity-40'
                    }`}
                    style={
                      isSpeaking
                        ? { animationDelay: `${bar * 90}ms` }
                        : undefined
                    }
                  />
                ))}
              </div>
            </div>

            {roastLoading ? (
              <div className="space-y-2.5 py-1" aria-live="polite">
                <div className="h-3.5 bg-[var(--snap-surface-alt)] rounded w-11/12 animate-pulse" />
                <div className="h-3.5 bg-[var(--snap-surface-alt)] rounded w-4/5 animate-pulse" />
                <p className="text-xs text-[var(--snap-text-muted)]">
                  Analyzing your live screen time for a custom roast...
                </p>
              </div>
            ) : roastError ? (
              <div className="space-y-3" role="alert">
                <div className="flex items-start gap-2 text-xs text-rose-500 dark:text-rose-300">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{roastError}</span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={onRetryRoast}
                    className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-[var(--snap-surface-alt)] hover:bg-[var(--snap-surface-hover)] border border-[var(--snap-border)] text-xs font-medium text-[var(--snap-text)] inline-flex items-center gap-1.5 transition-colors"
                  >
                    <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Retry AI Roast</span>
                  </button>
                  {onOpenSettings && (
                    <button
                      type="button"
                      onClick={onOpenSettings}
                      className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-[var(--snap-surface-alt)] border border-[var(--snap-border)] hover:bg-[var(--snap-surface-hover)] text-xs font-medium text-[var(--snap-text-secondary)] hover:text-[var(--snap-text)] inline-flex items-center gap-1.5 transition-colors"
                    >
                      <Settings className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Open Settings</span>
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <p
                data-testid="roast-transcript"
                className="text-base sm:text-lg leading-relaxed text-[var(--snap-text)] font-medium"
              >
                “{roastText}”
              </p>
            )}

            {voiceError && !roastError && (
              <p className="text-xs text-amber-600 dark:text-amber-400" role="status">
                Audio note: {voiceError}
              </p>
            )}
          </div>

          {/* Unlock Challenge Section */}
          <div className="bg-[var(--snap-surface)] border border-[var(--snap-border-strong)] rounded-2xl p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-sm sm:text-base font-bold text-[var(--snap-text)]">
                {challenge.type === 'math' && 'Solve 3 Math Checks to Unlock'}
                {challenge.type === 'phrase' && 'Type Focus Pledge to Unlock'}
                {challenge.type === 'memory' && 'Repeat 4-Tile Pattern to Unlock'}
              </h3>
              {challenge.type === 'math' && challenge.mathProblems && (
                <span className="font-mono text-xs text-[var(--snap-text-muted)] tabular-nums">
                  {mathIndex + 1} / {challenge.mathProblems.length}
                </span>
              )}
              {challenge.type === 'memory' && challenge.memorySequence && (
                <button
                  type="button"
                  onClick={playMemorySequence}
                  disabled={isShowingPattern}
                  className="text-xs font-medium text-[var(--snap-accent)] hover:underline inline-flex items-center gap-1 disabled:opacity-40"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Replay</span>
                </button>
              )}
            </div>

            {challenge.type === 'math' && currentMath && (
              <form onSubmit={handleMathSubmit} className="space-y-3">
                <div className="flex items-center justify-between gap-3 bg-[var(--snap-canvas)] border border-[var(--snap-border)] rounded-xl px-4 py-3.5">
                  <span className="font-mono text-2xl font-bold text-[var(--snap-text)] tabular-nums">
                    {currentMath.prompt} =
                  </span>
                  <label htmlFor="math-unlock-input" className="sr-only">
                    Answer for {currentMath.prompt}
                  </label>
                  <input
                    id="math-unlock-input"
                    type="text"
                    inputMode="numeric"
                    autoComplete="off"
                    value={mathInput}
                    onChange={(e) => {
                      setMathInput(e.target.value);
                      if (challengeError) setChallengeError(null);
                    }}
                    placeholder="?"
                    className="w-28 bg-[var(--snap-surface-alt)] border border-[var(--snap-border-strong)] focus:border-[var(--snap-accent)] rounded-xl px-3 py-2.5 text-right font-mono text-xl font-bold text-[var(--snap-text)] focus:outline-none tabular-nums"
                  />
                </div>

                <motion.button
                  type="submit"
                  whileTap={{ scale: 0.98 }}
                  className="w-full min-h-[48px] rounded-xl bg-[var(--snap-text)] text-[var(--snap-canvas)] hover:opacity-90 text-sm font-bold transition-opacity"
                >
                  {mathIndex + 1 === (challenge.mathProblems?.length ?? 3)
                    ? 'Verify & Unlock App'
                    : 'Check Answer'}
                </motion.button>
              </form>
            )}

            {challenge.type === 'phrase' && challenge.targetPhrase && (
              <form onSubmit={handlePhraseSubmit} className="space-y-3">
                <p className="text-sm text-[var(--snap-text-secondary)] bg-[var(--snap-canvas)] border border-[var(--snap-border)] rounded-xl px-4 py-3 select-none">
                  {challenge.targetPhrase}
                </p>
                <label htmlFor="phrase-unlock-input" className="sr-only">
                  Type the focus pledge exactly
                </label>
                <input
                  id="phrase-unlock-input"
                  type="text"
                  autoComplete="off"
                  value={phraseInput}
                  onChange={(e) => {
                    setPhraseInput(e.target.value);
                    if (challengeError) setChallengeError(null);
                  }}
                  placeholder="Type the pledge above..."
                  className="w-full min-h-[48px] bg-[var(--snap-canvas)] border border-[var(--snap-border-strong)] focus:border-[var(--snap-accent)] rounded-xl px-4 py-3 text-sm text-[var(--snap-text)] placeholder:text-[var(--snap-text-muted)] focus:outline-none"
                />
                <motion.button
                  type="submit"
                  whileTap={{ scale: 0.98 }}
                  className="w-full min-h-[48px] rounded-xl bg-[var(--snap-text)] text-[var(--snap-canvas)] hover:opacity-90 text-sm font-bold transition-opacity"
                >
                  Verify Pledge & Unlock
                </motion.button>
              </form>
            )}

            {challenge.type === 'memory' && challenge.memorySequence && (
              <div className="space-y-3">
                <p className="text-xs text-[var(--snap-text-muted)] tabular-nums">
                  {isShowingPattern
                    ? 'Watch the highlighted tiles...'
                    : `Tap tiles in order (${memoryEntered.length} of ${challenge.memorySequence.length})`}
                </p>
                <div className="grid grid-cols-3 gap-2.5">
                  {Array.from({ length: 9 }).map((_, tile) => {
                    const isFlashing = activeFlashTile === tile;
                    const isPicked = memoryEntered.includes(tile);
                    return (
                      <button
                        key={tile}
                        type="button"
                        disabled={isShowingPattern}
                        aria-label={`Memory tile ${tile + 1}`}
                        onClick={() => handleMemoryTileClick(tile)}
                        className={`h-14 rounded-xl border font-mono text-base font-bold transition-all ${
                          isFlashing
                            ? 'bg-[var(--snap-accent)] border-[var(--snap-accent)] text-[var(--snap-accent-fg)] scale-[0.97]'
                            : isPicked
                              ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-600 dark:text-emerald-300'
                              : 'bg-[var(--snap-canvas)] border-[var(--snap-border-strong)] text-[var(--snap-text-muted)] hover:border-[var(--snap-accent)]'
                        }`}
                      >
                        {tile + 1}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {challengeError && (
              <p className="text-xs text-rose-500 dark:text-rose-300 font-medium" role="alert">
                {challengeError}
              </p>
            )}
          </div>
        </div>

        {/* Healthy Exit Primary CTA */}
        <div className="pt-2">
          <motion.button
            type="button"
            whileTap={{ scale: 0.98 }}
            onClick={onWalkAway}
            className="w-full min-h-[52px] rounded-2xl bg-[var(--snap-accent)] hover:bg-[var(--snap-accent-hover)] text-[var(--snap-accent-fg)] text-sm sm:text-base font-bold flex items-center justify-center gap-2 transition-colors"
            style={{ boxShadow: '0 10px 28px -6px var(--snap-accent-glow)' }}
          >
            <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
            <span>Close App & Bank +15m Streak</span>
          </motion.button>
        </div>
      </div>
    </motion.div>
  );

  if (typeof document !== 'undefined') {
    return createPortal(overlayContent, document.body);
  }
  return overlayContent;
}
