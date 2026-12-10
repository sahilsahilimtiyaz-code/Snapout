import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  CheckCircle2,
  Lock,
  RefreshCw,
  RotateCcw,
  Settings,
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
  // Math state
  const [mathIndex, setMathIndex] = useState(0);
  const [mathInput, setMathInput] = useState('');

  // Focus phrase state
  const [phraseInput, setPhraseInput] = useState('');

  // Memory pattern state
  const [memoryEntered, setMemoryEntered] = useState<number[]>([]);
  const [activeFlashTile, setActiveFlashTile] = useState<number | null>(null);
  const [isShowingPattern, setIsShowingPattern] = useState(false);

  // Shared validation error message
  const [challengeError, setChallengeError] = useState<string | null>(null);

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

  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label={`${appName} locked by SnapOut`}
      data-testid="lock-screen-overlay"
      initial={{ opacity: 0, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.98 }}
      transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
      className="absolute inset-0 z-30 bg-[#0A0B0E]/96 backdrop-blur-2xl flex flex-col justify-between p-5 overflow-y-auto"
    >
      {/* Top Lock Banner */}
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#FF4D1C]/20 border border-[#FF4D1C]/40 flex items-center justify-center shrink-0">
              <Lock className="w-4 h-4 text-[#FF4D1C]" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="font-display text-sm font-extrabold tracking-tight text-white truncate">
                {appName} Locked
              </p>
              <p className="text-[11px] text-[#9BA1AE] tabular-nums whitespace-nowrap">
                {formatDuration(sessionSeconds)} · {reelsWatched} clips ·{' '}
                {formatMinutesReadable(totalDailySeconds + sessionSeconds)} today
              </p>
            </div>
          </div>

          <motion.button
            type="button"
            whileTap={{ scale: 0.95 }}
            onClick={isSpeaking ? onStopVoice : onReplayVoice}
            disabled={voiceLoading || (!hasAudio && !roastText)}
            aria-label={isSpeaking ? 'Mute AI roast voice' : 'Play AI roast voice'}
            className="min-h-[40px] min-w-[40px] px-3 rounded-xl bg-[#181B23] border border-white/[0.1] text-white text-xs font-medium flex items-center gap-1.5 hover:bg-[#222633] disabled:opacity-40 transition-colors shrink-0"
          >
            {isSpeaking ? (
              <VolumeX className="w-4 h-4 text-[#FF4D1C]" aria-hidden="true" />
            ) : (
              <Volume2 className="w-4 h-4 text-[#FF4D1C]" aria-hidden="true" />
            )}
            <span>{voiceLoading ? 'Voice...' : isSpeaking ? 'Mute' : 'Speak'}</span>
          </motion.button>
        </div>

        {/* Live AI Roast Transcript & Waveform */}
        <div className="bg-[#14171F] border border-white/[0.1] rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-[#FF7A54]">
              {persona.name} · Voice Interrupt
            </p>
            <div className="flex items-center gap-1 h-4" aria-hidden="true">
              {[0, 1, 2, 3, 4, 5].map((bar) => (
                <span
                  key={bar}
                  className={`w-1 rounded-full bg-[#FF4D1C] ${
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
            <div className="space-y-2 py-1" aria-live="polite">
              <div className="h-3.5 bg-white/[0.08] rounded w-11/12" />
              <div className="h-3.5 bg-white/[0.08] rounded w-4/5" />
              <p className="text-xs text-[#8E95A4]">
                Analyzing your live screen time for a custom roast...
              </p>
            </div>
          ) : roastError ? (
            <div className="space-y-2.5" role="alert">
              <div className="flex items-start gap-2 text-xs text-[#FCA5A5]">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{roastError}</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={onRetryRoast}
                  className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-xs font-medium text-white inline-flex items-center gap-1.5 transition-colors"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Retry AI Roast</span>
                </button>
                {onOpenSettings && (
                  <button
                    type="button"
                    onClick={onOpenSettings}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#1A1D26] border border-white/[0.1] hover:bg-[#232735] text-xs font-medium text-[#CBD0DB] hover:text-white inline-flex items-center gap-1.5 transition-colors"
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
              className="text-sm sm:text-[15px] leading-relaxed text-white font-medium"
            >
              “{roastText}”
            </p>
          )}

          {voiceError && !roastError && (
            <p className="text-[11px] text-[#FBBF24]" role="status">
              Audio note: {voiceError}
            </p>
          )}
        </div>

        {/* Unlock Challenge Section */}
        <div className="bg-[#12141A] border border-white/[0.08] rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-sm font-bold text-white">
              {challenge.type === 'math' && 'Solve 3 Math Checks to Unlock'}
              {challenge.type === 'phrase' && 'Type Focus Pledge to Unlock'}
              {challenge.type === 'memory' && 'Repeat 4-Tile Pattern to Unlock'}
            </h3>
            {challenge.type === 'math' && challenge.mathProblems && (
              <span className="font-mono text-xs text-[#9BA1AE] tabular-nums">
                {mathIndex + 1} / {challenge.mathProblems.length}
              </span>
            )}
            {challenge.type === 'memory' && challenge.memorySequence && (
              <button
                type="button"
                onClick={playMemorySequence}
                disabled={isShowingPattern}
                className="text-xs font-medium text-[#FF7A54] hover:text-white inline-flex items-center gap-1 disabled:opacity-40"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Replay</span>
              </button>
            )}
          </div>

          {challenge.type === 'math' && currentMath && (
            <form onSubmit={handleMathSubmit} className="space-y-3">
              <div className="flex items-center justify-between gap-3 bg-[#0A0B0E] border border-white/[0.08] rounded-xl px-4 py-3">
                <span className="font-mono text-xl font-bold text-white tabular-nums">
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
                  className="w-24 bg-[#181B23] border border-white/[0.14] focus:border-[#FF4D1C] rounded-lg px-3 py-2 text-right font-mono text-lg font-bold text-white focus:outline-none tabular-nums"
                />
              </div>

              <motion.button
                type="submit"
                whileTap={{ scale: 0.98 }}
                className="w-full min-h-[44px] rounded-xl bg-white text-[#0A0B0E] hover:bg-[#E5E7EB] text-sm font-bold transition-colors"
              >
                {mathIndex + 1 === (challenge.mathProblems?.length ?? 3)
                  ? 'Verify & Unlock App'
                  : 'Check Answer'}
              </motion.button>
            </form>
          )}

          {challenge.type === 'phrase' && challenge.targetPhrase && (
            <form onSubmit={handlePhraseSubmit} className="space-y-3">
              <p className="text-xs text-[#CBD0DB] bg-[#0A0B0E] border border-white/[0.08] rounded-xl px-3.5 py-2.5 select-none">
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
                className="w-full min-h-[44px] bg-[#0A0B0E] border border-white/[0.14] focus:border-[#FF4D1C] rounded-xl px-3.5 py-2.5 text-sm text-white placeholder:text-[#6B7280] focus:outline-none"
              />
              <motion.button
                type="submit"
                whileTap={{ scale: 0.98 }}
                className="w-full min-h-[44px] rounded-xl bg-white text-[#0A0B0E] hover:bg-[#E5E7EB] text-sm font-bold transition-colors"
              >
                Verify Pledge & Unlock
              </motion.button>
            </form>
          )}

          {challenge.type === 'memory' && challenge.memorySequence && (
            <div className="space-y-2.5">
              <p className="text-xs text-[#9BA1AE] tabular-nums">
                {isShowingPattern
                  ? 'Watch the highlighted tiles...'
                  : `Tap tiles in order (${memoryEntered.length} of ${challenge.memorySequence.length})`}
              </p>
              <div className="grid grid-cols-3 gap-2">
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
                      className={`h-12 rounded-xl border font-mono text-sm font-bold transition-all ${
                        isFlashing
                          ? 'bg-[#FF4D1C] border-[#FF7A54] text-white scale-[0.97]'
                          : isPicked
                            ? 'bg-[#22C55E]/25 border-[#4ADE80]/50 text-[#86EFAC]'
                            : 'bg-[#0A0B0E] border-white/[0.1] text-[#8E95A4] hover:border-white/30'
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
            <p className="text-xs text-[#FCA5A5] font-medium" role="alert">
              {challengeError}
            </p>
          )}
        </div>
      </div>

      {/* Healthy Exit Primary CTA */}
      <div className="pt-4">
        <motion.button
          type="button"
          whileTap={{ scale: 0.98 }}
          onClick={onWalkAway}
          className="w-full min-h-[48px] rounded-2xl bg-[#FF4D1C] hover:bg-[#FF5E33] text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors shadow-[0_8px_22px_-6px_rgba(255,77,28,0.65)]"
        >
          <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
          <span>Close App & Bank +15m Streak</span>
        </motion.button>
      </div>
    </motion.div>
  );
}
