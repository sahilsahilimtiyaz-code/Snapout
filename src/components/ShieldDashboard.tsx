import { motion } from 'motion/react';
import {
  Accessibility,
  Activity,
  ChevronRight,
  Layers,
  Minus,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Volume2,
} from 'lucide-react';
import type { AndroidStackPermissions, GuardianState } from '../types';
import { ROAST_PERSONAS } from '../data/seedData';
import {
  computeDailyStats,
  formatMinutesReadable,
  getStackReadiness,
} from '../utils/guardianLogic';

interface ShieldDashboardProps {
  state: GuardianState;
  onToggleShield: () => void;
  onTogglePermission: (key: keyof AndroidStackPermissions) => void;
  onToggleApp: (appId: string) => void;
  onAdjustAppLimit: (appId: string, deltaMinutes: number) => void;
  onLaunchSimulator: (appId?: string) => void;
  onOpenVoiceStudio: () => void;
}

const SPRING_THUMB = { type: 'spring' as const, stiffness: 520, damping: 34 };

const STACK_SERVICES: {
  key: keyof AndroidStackPermissions;
  title: string;
  detail: string;
  icon: typeof Accessibility;
}[] = [
  {
    key: 'accessibilityService',
    title: 'Accessibility Service',
    detail: 'Detects active Reels, Shorts, and TikTok scroll containers',
    icon: Accessibility,
  },
  {
    key: 'usageStatsAccess',
    title: 'Usage Stats Access',
    detail: 'Feeds live daily screen-time minutes into AI roasts',
    icon: Activity,
  },
  {
    key: 'systemAlertOverlay',
    title: 'Display Over Other Apps',
    detail: 'Locks the screen with a full-viewport challenge sheet',
    icon: Layers,
  },
  {
    key: 'voiceInterruptEngine',
    title: 'AI Voice Interrupt Stack',
    detail: 'Ducks media audio and speaks your roast out loud',
    icon: Volume2,
  },
];

export function ShieldDashboard({
  state,
  onToggleShield,
  onTogglePermission,
  onToggleApp,
  onAdjustAppLimit,
  onLaunchSimulator,
  onOpenVoiceStudio,
}: ShieldDashboardProps) {
  const daily = computeDailyStats(state.apps, state.dailyBudgetMinutes);
  const stack = getStackReadiness(state.permissions);
  const activePersona =
    ROAST_PERSONAS.find((p) => p.id === state.personaId) ?? ROAST_PERSONAS[0];

  const radius = 78;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (daily.budgetUsedPercent / 100) * circumference;

  return (
    <div className="space-y-8">
      {/* Hero 2-Column Balanced Split */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Dominant Focal Anchor: Live Shield & Budget Dial */}
        <div className="lg:col-span-7 titanium-card rounded-3xl p-6 sm:p-8 flex flex-col justify-between gap-6">
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-1.5 min-w-0">
              <p className="text-xs font-medium text-[#9BA1AE]">
                Android Anti-Doomscroll Guardian · {activePersona.name}
              </p>
              <h1
                className="font-display text-2xl sm:text-4xl font-extrabold tracking-tight text-white leading-[1.12]"
                style={{ textWrap: 'balance' }}
              >
                {state.shieldArmed
                  ? 'Scroll shield is armed and watching.'
                  : 'Scroll shield is currently paused.'}
              </h1>
            </div>

            <motion.button
              type="button"
              role="switch"
              whileTap={{ scale: 0.96 }}
              aria-checked={state.shieldArmed}
              aria-label={state.shieldArmed ? 'Disarm Scroll Shield' : 'Arm Scroll Shield'}
              onClick={onToggleShield}
              className={`min-h-[44px] px-4 py-2 rounded-2xl border text-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF4D1C] ${
                state.shieldArmed
                  ? 'bg-[#18261E] border-[#22C55E]/35 text-[#86EFAC]'
                  : 'bg-[#1D1F27] border-white/[0.12] text-[#CBD0DB]'
              }`}
            >
              {state.shieldArmed ? (
                <ShieldCheck className="w-4 h-4 text-[#4ADE80]" aria-hidden="true" />
              ) : (
                <ShieldAlert className="w-4 h-4 text-[#F59E0B]" aria-hidden="true" />
              )}
              <span>{state.shieldArmed ? 'Armed' : 'Paused'}</span>
            </motion.button>
          </div>

          <div className="flex flex-col sm:flex-row items-center gap-6 sm:gap-7 py-1">
            {/* Precision Circular Gauge */}
            <div className="relative w-40 h-40 sm:w-44 sm:h-44 shrink-0 flex items-center justify-center">
              <svg
                className="w-full h-full -rotate-90"
                viewBox="0 0 180 180"
                aria-hidden="true"
              >
                <defs>
                  <linearGradient id="snapout-gauge-grad" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor={daily.overBudget ? '#FF3B30' : '#FF4D1C'} />
                    <stop offset="100%" stopColor={daily.overBudget ? '#FF6B4A' : '#FFB224'} />
                  </linearGradient>
                </defs>
                <circle
                  cx="90"
                  cy="90"
                  r={radius}
                  fill="none"
                  stroke="rgba(255,255,255,0.08)"
                  strokeWidth="12"
                />
                <motion.circle
                  cx="90"
                  cy="90"
                  r={radius}
                  fill="none"
                  stroke="url(#snapout-gauge-grad)"
                  strokeWidth="12"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  initial={{ strokeDashoffset: circumference }}
                  animate={{ strokeDashoffset: dashOffset }}
                  transition={{ duration: 0.72, ease: [0.16, 1, 0.3, 1] }}
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="font-mono text-3xl font-bold text-white tabular-nums tracking-tight">
                  {formatMinutesReadable(daily.totalSecondsToday)}
                </span>
                <span className="text-xs text-[#9BA1AE] mt-1 tabular-nums">
                  of {state.dailyBudgetMinutes}m budget
                </span>
              </div>
            </div>

            <div className="flex-1 space-y-4 w-full text-center sm:text-left">
              <div className="space-y-1.5">
                <p className="text-sm text-[#D1D5DF] leading-relaxed">
                  Past <strong className="text-white font-semibold">10 minutes</strong> on any
                  guarded short-form feed, <strong className="text-white font-semibold">{activePersona.name}</strong>{' '}
                  interrupts out loud using your live screen time and locks the app until you pass
                  the unlock challenge.
                </p>
                <p className="text-xs text-[#8E95A4] tabular-nums">
                  {daily.overBudget
                    ? 'Daily doomscroll budget exceeded · Strict lock mode active'
                    : `${formatMinutesReadable(daily.remainingSeconds)} left in today’s daily scroll budget`}
                </p>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.97 }}
                  onClick={() => onLaunchSimulator('reels')}
                  className="min-h-[46px] px-4 py-2.5 rounded-2xl bg-[#FF4D1C] hover:bg-[#FF5E33] text-white text-sm font-semibold transition-colors whitespace-nowrap shadow-[0_8px_22px_-6px_rgba(255,77,28,0.65)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                >
                  Run Live Reels Test
                </motion.button>
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.97 }}
                  onClick={onOpenVoiceStudio}
                  className="min-h-[46px] px-4 py-2.5 rounded-2xl bg-[#1A1D26] hover:bg-[#222633] border border-white/[0.1] text-[#E4E7EE] text-sm font-medium transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF4D1C]"
                >
                  Voice Personas
                </motion.button>
              </div>
            </div>
          </div>
        </div>

        {/* Right Panel: Android Accessibility & Voice Stack */}
        <div className="lg:col-span-5 titanium-card rounded-3xl p-6 sm:p-7 flex flex-col justify-start gap-5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-bold text-white">
                Android Permission Stack
              </h2>
              <p className="text-xs text-[#9BA1AE] mt-0.5 tabular-nums">
                {stack.readyCount} of {stack.totalCount} system hooks granted
              </p>
            </div>
            <span
              className={`text-xs font-semibold ${
                stack.allReady ? 'text-[#4ADE80]' : 'text-[#FBBF24]'
              }`}
            >
              {stack.allReady ? 'Ready' : 'Action needed'}
            </span>
          </div>

          <div className="divide-y divide-white/[0.06] flex-1 flex flex-col justify-between">
            {STACK_SERVICES.map((service) => {
              const Icon = service.icon;
              const enabled = state.permissions[service.key];
              return (
                <div
                  key={service.key}
                  className="py-3.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-[#1A1D26] border border-white/[0.06] flex items-center justify-center shrink-0 mt-0.5">
                      <Icon
                        className={`w-4 h-4 transition-colors ${
                          enabled ? 'text-[#FF4D1C]' : 'text-[#6B7280]'
                        }`}
                        aria-hidden="true"
                      />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-white">
                        {service.title}
                      </p>
                      <p className="text-xs text-[#8E95A4] leading-snug mt-0.5">
                        {service.detail}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={enabled}
                    aria-label={`Toggle ${service.title}`}
                    onClick={() => onTogglePermission(service.key)}
                    className={`w-12 h-7 rounded-full p-1 transition-colors shrink-0 flex items-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF4D1C] ${
                      enabled
                        ? 'bg-[#FF4D1C] justify-end'
                        : 'bg-[#252936] justify-start'
                    }`}
                  >
                    <motion.span
                      layout
                      transition={SPRING_THUMB}
                      className="block w-5 h-5 rounded-full bg-white shadow-sm"
                    />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Full-Width 4-Column Metric Strip */}
      <section
        aria-label="Daily focus metrics"
        className="grid grid-cols-2 lg:grid-cols-4 gap-4"
      >
        <div className="titanium-card rounded-2xl p-5">
          <p className="text-xs font-medium text-[#8E95A4]">Today’s Short-Form Time</p>
          <p className="font-mono text-2xl font-bold text-white mt-1.5 tabular-nums">
            {formatMinutesReadable(daily.totalSecondsToday)}
          </p>
          <p className="text-xs text-[#9BA1AE] mt-1">Across monitored apps</p>
        </div>
        <div className="titanium-card rounded-2xl p-5">
          <p className="text-xs font-medium text-[#8E95A4]">Locks Triggered Today</p>
          <p className="font-mono text-2xl font-bold text-white mt-1.5 tabular-nums">
            {daily.totalLocksToday}
          </p>
          <p className="text-xs text-[#9BA1AE] mt-1">Voice roast interventions</p>
        </div>
        <div className="titanium-card rounded-2xl p-5">
          <p className="text-xs font-medium text-[#8E95A4]">Time Reclaimed</p>
          <p className="font-mono text-2xl font-bold text-white mt-1.5 tabular-nums">
            {formatMinutesReadable(state.totalMinutesSaved * 60)}
          </p>
          <p className="text-xs text-[#9BA1AE] mt-1">Saved by closing feeds</p>
        </div>
        <div className="titanium-card rounded-2xl p-5">
          <p className="text-xs font-medium text-[#8E95A4]">Discipline Streak</p>
          <p className="font-mono text-2xl font-bold text-white mt-1.5 tabular-nums">
            {state.streakDays} days
          </p>
          <p className="text-xs text-[#9BA1AE] mt-1">Under daily ceiling</p>
        </div>
      </section>

      {/* Monitored Android Apps & Per-App Threshold Rules */}
      <section className="titanium-card rounded-3xl p-6 sm:p-8">
        <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
          <div>
            <h2 className="font-display text-xl font-bold text-white">
              Guarded Android Apps
            </h2>
            <p className="text-sm text-[#9BA1AE] mt-1">
              Set the continuous scroll limit for each short-form feed before the AI interrupts and
              locks the screen.
            </p>
          </div>
          <p className="text-xs text-[#8E95A4] tabular-nums">
            {state.apps.filter((a) => a.enabled).length} of {state.apps.length} feeds actively guarded
          </p>
        </div>

        <div className="divide-y divide-white/[0.06]">
          {state.apps.map((app) => (
            <div
              key={app.id}
              className="py-4 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div
                  className="w-11 h-11 rounded-2xl flex items-center justify-center font-display text-base font-extrabold text-white shrink-0"
                  style={{
                    backgroundColor: app.enabled ? `${app.accentHex}22` : '#1A1D26',
                    border: `1px solid ${app.enabled ? `${app.accentHex}55` : 'rgba(255,255,255,0.08)'}`,
                  }}
                  aria-hidden="true"
                >
                  {app.name.slice(0, 2).toUpperCase()}
                </div>

                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-semibold text-white truncate">{app.name}</h3>
                  </div>
                  <p className="text-xs text-[#8E95A4] mt-0.5 tabular-nums truncate">
                    {app.feedType} · {formatMinutesReadable(app.todaySeconds)} today ·{' '}
                    {app.locksToday} {app.locksToday === 1 ? 'lock' : 'locks'}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between sm:justify-end gap-3 sm:gap-4">
                {/* Threshold Stepper */}
                <div className="flex items-center gap-1.5 bg-[#181B23] border border-white/[0.08] rounded-xl p-1">
                  <button
                    type="button"
                    onClick={() => onAdjustAppLimit(app.id, -1)}
                    disabled={app.limitMinutes <= 1}
                    aria-label={`Decrease ${app.name} limit by 1 minute`}
                    className="w-9 h-9 rounded-lg flex items-center justify-center text-[#CBD0DB] hover:bg-white/[0.06] disabled:opacity-35 transition-colors"
                  >
                    <Minus className="w-4 h-4" aria-hidden="true" />
                  </button>
                  <span className="font-mono text-xs font-semibold text-white px-2 tabular-nums min-w-[68px] text-center">
                    {app.limitMinutes}m limit
                  </span>
                  <button
                    type="button"
                    onClick={() => onAdjustAppLimit(app.id, 1)}
                    disabled={app.limitMinutes >= 30}
                    aria-label={`Increase ${app.name} limit by 1 minute`}
                    className="w-9 h-9 rounded-lg flex items-center justify-center text-[#CBD0DB] hover:bg-white/[0.06] disabled:opacity-35 transition-colors"
                  >
                    <Plus className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>

                {/* Test Shortcut */}
                <button
                  type="button"
                  onClick={() => onLaunchSimulator(app.id)}
                  className="min-h-[44px] px-3 py-2 rounded-xl text-xs font-medium text-[#D1D5DF] hover:text-white hover:bg-white/[0.06] flex items-center gap-1 transition-colors whitespace-nowrap"
                >
                  <span>Simulate</span>
                  <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>

                {/* Guard Toggle */}
                <button
                  type="button"
                  role="switch"
                  aria-checked={app.enabled}
                  aria-label={`Guard ${app.name}`}
                  onClick={() => onToggleApp(app.id)}
                  className={`w-12 h-7 rounded-full p-1 transition-colors shrink-0 flex items-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF4D1C] ${
                    app.enabled
                      ? 'bg-[#FF4D1C] justify-end'
                      : 'bg-[#252936] justify-start'
                  }`}
                >
                  <motion.span
                    layout
                    transition={SPRING_THUMB}
                    className="block w-5 h-5 rounded-full bg-white shadow-sm"
                  />
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
