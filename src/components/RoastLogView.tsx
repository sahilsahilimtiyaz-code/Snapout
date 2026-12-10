import { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  Check,
  Copy,
  Flame,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { GuardianState, RoastIntervention } from '../types';
import { ROAST_PERSONAS } from '../data/seedData';
import { formatDuration, formatMinutesReadable } from '../utils/guardianLogic';
import { AI_PROVIDER_CATALOG, TTS_PROVIDER_CATALOG } from '../utils/providerConfig';
import { fetchRoastVoice } from '../utils/api';

interface RoastLogViewProps {
  state: GuardianState;
  onStartSimulator: () => void;
}

type LogFilter = 'all' | 'walked_away' | 'unlocked';

export function RoastLogView({ state, onStartSimulator }: RoastLogViewProps) {
  const [filter, setFilter] = useState<LogFilter>('all');
  const [selectedId, setSelectedId] = useState<string | null>(
    state.logs[0]?.id ?? null
  );
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [loadingVoiceId, setLoadingVoiceId] = useState<string | null>(null);
  const [voiceError, setVoiceError] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);

  const filteredLogs = state.logs.filter((log) => {
    if (filter === 'all') return true;
    return log.outcome === filter;
  });

  const activeLog: RoastIntervention | undefined =
    filteredLogs.find((l) => l.id === selectedId) ?? filteredLogs[0];

  const stopAudio = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current = null;
    }
    setPlayingId(null);
  }, []);

  useEffect(() => {
    return () => stopAudio();
  }, [stopAudio]);

  const handleCopyRoast = async (log: RoastIntervention) => {
    const shareText = `SnapOut caught me scrolling ${log.appName} for ${formatDuration(log.sessionSeconds)} (${log.reelsWatched} clips):\n"${log.roastText}"`;
    try {
      await navigator.clipboard.writeText(shareText);
      setCopiedId(log.id);
      window.setTimeout(() => setCopiedId(null), 2000);
    } catch {
      setCopiedId(log.id);
      window.setTimeout(() => setCopiedId(null), 2000);
    }
  };

  const handlePlayRoast = async (log: RoastIntervention) => {
    if (playingId === log.id) {
      stopAudio();
      return;
    }
    stopAudio();
    setLoadingVoiceId(log.id);
    setVoiceError(null);

    try {
      const persona =
        ROAST_PERSONAS.find((p) => p.id === log.personaId) ?? ROAST_PERSONAS[0];
      const tts = await fetchRoastVoice({
        text: log.roastText,
        personaId: log.personaId,
        voiceName: persona.voiceName,
        voiceStyle: persona.voiceStyle,
        ttsConfig: state.ttsConfig,
        backendUrl: state.backendUrl,
      });

      const audio = new Audio(`data:${tts.mimeType};base64,${tts.audioBase64}`);
      audioRef.current = audio;
      audio.onplay = () => {
        setLoadingVoiceId(null);
        setPlayingId(log.id);
      };
      audio.onended = () => setPlayingId(null);
      audio.onerror = () => {
        setLoadingVoiceId(null);
        setPlayingId(null);
        setVoiceError('Audio playback failed in this browser.');
      };
      await audio.play();
    } catch (err) {
      setLoadingVoiceId(null);
      setPlayingId(null);
      setVoiceError(
        err instanceof Error ? err.message : 'Unable to play roast audio.'
      );
    }
  };

  if (state.logs.length === 0) {
    return (
      <div className="titanium-card rounded-3xl p-10 text-center space-y-4">
        <Flame className="w-8 h-8 text-[#FF4D1C] mx-auto" aria-hidden="true" />
        <h1 className="font-display text-2xl font-bold text-white">
          No roasts logged yet
        </h1>
        <p className="text-sm text-[#9BA1AE] max-w-md mx-auto">
          Trigger a live Reels or Shorts lock to record your first AI voice
          intervention and shareable roast receipt.
        </p>
        <button
          type="button"
          onClick={onStartSimulator}
          className="min-h-[46px] px-5 py-2.5 rounded-2xl bg-[#FF4D1C] text-white text-sm font-semibold"
        >
          Launch Live Scroll Test
        </button>
      </div>
    );
  }

  const activeAiLabel = activeLog?.aiProviderUsed
    ? AI_PROVIDER_CATALOG.find((p) => p.id === activeLog.aiProviderUsed)?.label
    : null;
  const activeTtsLabel = activeLog?.ttsProviderUsed
    ? TTS_PROVIDER_CATALOG.find((p) => p.id === activeLog.ttsProviderUsed)?.label
    : null;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left 7 Cols: Filterable Roast History */}
      <section className="lg:col-span-7 titanium-card rounded-3xl p-6 sm:p-8 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-extrabold tracking-tight text-white">
              Intervention History
            </h1>
            <p className="text-xs text-[#9BA1AE] mt-1 tabular-nums">
              {state.logs.length} recorded roasts · {state.totalMinutesSaved}m total
              reclaimed
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-[#0A0B0E] border border-white/[0.08] rounded-xl">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'walked_away', label: 'Closed App' },
                { id: 'unlocked', label: 'Unlocked' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                  filter === tab.id
                    ? 'bg-[#1D212D] text-white'
                    : 'text-[#8E95A4] hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {filteredLogs.length === 0 ? (
          <p className="text-sm text-[#8E95A4] py-8 text-center">
            No interventions match this filter yet.
          </p>
        ) : (
          <div className="divide-y divide-white/[0.06]">
            {filteredLogs.map((log) => {
              const persona =
                ROAST_PERSONAS.find((p) => p.id === log.personaId) ??
                ROAST_PERSONAS[0];
              const isSelected = activeLog?.id === log.id;
              return (
                <button
                  key={log.id}
                  type="button"
                  onClick={() => setSelectedId(log.id)}
                  className={`w-full text-left py-4 px-3 -mx-3 rounded-2xl transition-colors space-y-2 ${
                    isSelected ? 'bg-[#181B24]' : 'hover:bg-white/[0.03]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-white">
                      {log.appName} · {formatDuration(log.sessionSeconds)}
                    </span>
                    <span
                      className={`font-medium tabular-nums ${
                        log.outcome === 'walked_away'
                          ? 'text-[#4ADE80]'
                          : 'text-[#9BA1AE]'
                      }`}
                    >
                      {log.outcome === 'walked_away'
                        ? `Walked away (+${log.savedMinutes}m)`
                        : 'Unlocked via challenge'}
                    </span>
                  </div>

                  <p className="text-sm text-[#D1D5DF] line-clamp-2 leading-relaxed">
                    “{log.roastText}”
                  </p>

                  <p className="text-xs text-[#8E95A4] tabular-nums">
                    {persona.name} · {log.reelsWatched} clips ·{' '}
                    {new Date(log.timestamp).toLocaleTimeString([], {
                      hour: 'numeric',
                      minute: '2-digit',
                    })}
                  </p>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Right 5 Cols: Shareable Viral Roast Receipt */}
      {activeLog && (
        <aside className="lg:col-span-5 titanium-card rounded-3xl p-6 sm:p-7 space-y-5">
          <div className="flex items-center justify-between">
            <p className="font-display text-sm font-bold text-[#FF7A54]">
              Viral Roast Receipt
            </p>
            <span className="font-mono text-xs text-[#8E95A4] tabular-nums">
              {new Date(activeLog.timestamp).toLocaleDateString([], {
                month: 'short',
                day: 'numeric',
              })}
            </span>
          </div>

          <motion.div
            key={activeLog.id}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="bg-[#0A0B0E] border border-white/[0.1] rounded-2xl p-5 space-y-4"
          >
            <div className="flex items-start justify-between gap-3 border-b border-white/[0.08] pb-3.5">
              <div className="min-w-0">
                <p className="font-display text-lg font-extrabold text-white">
                  Caught on {activeLog.appName}
                </p>
                <p className="text-xs text-[#9BA1AE] mt-0.5 tabular-nums">
                  {formatDuration(activeLog.sessionSeconds)} uninterrupted ·{' '}
                  {activeLog.reelsWatched} clips swiped
                </p>
              </div>
              <span className="font-mono text-sm font-bold text-[#FF4D1C] tabular-nums shrink-0">
                {formatMinutesReadable(activeLog.totalDailySeconds)}
              </span>
            </div>

            <blockquote className="text-base font-medium text-white leading-relaxed">
              “{activeLog.roastText}”
            </blockquote>

            {(activeLog.detectedActivity || activeAiLabel || activeTtsLabel) && (
              <div className="text-[11px] text-[#8E95A4] space-y-1 pt-1">
                {activeLog.detectedActivity && (
                  <p className="truncate">
                    Seen on screen:{' '}
                    <span className="text-[#CBD0DB]">{activeLog.detectedActivity}</span>
                  </p>
                )}
                {(activeAiLabel || activeTtsLabel) && (
                  <p className="truncate">
                    Stack:{' '}
                    <span className="text-[#CBD0DB]">
                      {[activeAiLabel, activeTtsLabel].filter(Boolean).join(' · ')}
                    </span>
                  </p>
                )}
              </div>
            )}

            <div className="pt-2 border-t border-white/[0.08] flex items-center justify-between text-xs text-[#8E95A4]">
              <span>
                {(
                  ROAST_PERSONAS.find((p) => p.id === activeLog.personaId) ??
                  ROAST_PERSONAS[0]
                ).name}{' '}
                · {activeLog.intensity}
              </span>
              <span className="tabular-nums">
                {activeLog.outcome === 'walked_away'
                  ? `Saved +${activeLog.savedMinutes}m`
                  : 'Passed challenge'}
              </span>
            </div>
          </motion.div>

          {voiceError && (
            <div
              role="alert"
              className="flex items-start gap-2 text-xs text-[#FCA5A5]"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{voiceError}</span>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <motion.button
              type="button"
              whileTap={{ scale: 0.97 }}
              onClick={() => void handlePlayRoast(activeLog)}
              disabled={loadingVoiceId === activeLog.id}
              className="min-h-[46px] px-4 py-2.5 rounded-2xl bg-[#FF4D1C] hover:bg-[#FF5E33] disabled:opacity-50 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-colors shadow-[0_8px_22px_-6px_rgba(255,77,28,0.65)]"
            >
              {playingId === activeLog.id ? (
                <VolumeX className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Volume2 className="w-4 h-4" aria-hidden="true" />
              )}
              <span>
                {loadingVoiceId === activeLog.id
                  ? 'Loading...'
                  : playingId === activeLog.id
                    ? 'Stop Voice'
                    : 'Play AI Voice'}
              </span>
            </motion.button>

            <motion.button
              type="button"
              whileTap={{ scale: 0.97 }}
              onClick={() => void handleCopyRoast(activeLog)}
              className="min-h-[46px] px-4 py-2.5 rounded-2xl bg-[#1A1D26] hover:bg-[#232735] border border-white/[0.1] text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
            >
              {copiedId === activeLog.id ? (
                <Check className="w-4 h-4 text-[#4ADE80]" aria-hidden="true" />
              ) : (
                <Copy className="w-4 h-4" aria-hidden="true" />
              )}
              <span>{copiedId === activeLog.id ? 'Copied' : 'Copy Receipt'}</span>
            </motion.button>
          </div>
        </aside>
      )}
    </div>
  );
}
