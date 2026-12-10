import { motion } from 'motion/react';
import {
  Accessibility,
  Activity,
  Bell,
  CheckCircle2,
  ChevronRight,
  Clock,
  ExternalLink,
  Layers,
  Minus,
  Plus,
  Radar,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  Volume2,
} from 'lucide-react';
import type {
  AutoDetectSettings,
  AutoTimerStrategy,
  DetectedAppRecord,
  GuardianState,
} from '../types';
import { ROAST_PERSONAS } from '../data/seedData';
import {
  computeDailyStats,
  formatDuration,
  formatMinutesReadable,
  getStackReadiness,
} from '../utils/guardianLogic';
import {
  CATEGORY_LABELS,
  classifyAppAndTimer,
} from '../utils/appClassifier';
import {
  PERMISSION_CATALOG,
  type NativeLiveContext,
  type PermissionEnvironment,
  type PermissionKey,
} from '../utils/nativeBridge';

interface ShieldDashboardProps {
  state: GuardianState;
  liveContext: NativeLiveContext | null;
  permissionEnv: PermissionEnvironment;
  permissionBusyKey: PermissionKey | 'all' | null;
  permissionNotice: string | null;
  onToggleShield: () => void;
  onUpdateAutoDetect: (next: AutoDetectSettings) => void;
  onToggleWhitelistPackage: (packageName: string) => void;
  onRequestPermission: (key: PermissionKey) => void;
  onOpenPermissionModal: () => void;
  onRefreshPermissions: () => void;
  onToggleApp: (appId: string) => void;
  onAdjustAppLimit: (appId: string, deltaMinutes: number) => void;
  onLaunchSimulator: (appId?: string) => void;
  onOpenVoiceStudio: () => void;
}

const SPRING_THUMB = { type: 'spring' as const, stiffness: 520, damping: 34 };

const PERMISSION_ICONS: Record<PermissionKey, typeof Accessibility> = {
  accessibilityService: Accessibility,
  usageStatsAccess: Activity,
  systemAlertOverlay: Layers,
  notifications: Bell,
  voiceInterruptEngine: Volume2,
};

const AUTO_STRATEGIES: { id: AutoTimerStrategy; label: string; hint: string }[] = [
  { id: 'smart', label: 'Smart (5m / 10m)', hint: '5m short-form · 10m other apps' },
  { id: '5m', label: '5m All Apps', hint: 'Strict 5 min on any active app' },
  { id: '10m', label: '10m All Apps', hint: 'Balanced 10 min on any app' },
  { id: 'custom', label: 'Custom', hint: 'Your exact short-form & app timers' },
];

const SAMPLE_AUTO_APPS: { packageName: string; appName: string; hint?: string }[] = [
  { packageName: 'com.snapchat.android', appName: 'Snapchat Spotlight', hint: 'short-form' },
  { packageName: 'com.reddit.frontpage', appName: 'Reddit Feed', hint: 'short-form' },
  { packageName: 'org.telegram.messenger', appName: 'Telegram', hint: 'social' },
  { packageName: 'com.android.chrome', appName: 'Chrome Browser', hint: 'browser' },
];

export function ShieldDashboard({
  state,
  liveContext,
  permissionEnv,
  permissionBusyKey,
  permissionNotice,
  onToggleShield,
  onUpdateAutoDetect,
  onToggleWhitelistPackage,
  onRequestPermission,
  onOpenPermissionModal,
  onRefreshPermissions,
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

  const auto = state.autoDetect;
  const whitelistedSet = new Set(
    (auto.whitelistedPackages ?? []).map((p) => p.toLowerCase())
  );

  // Use real detected apps from Android AccessibilityService when available; otherwise show live classifier preview
  const detectedRows: {
    packageName: string;
    appName: string;
    categoryLabel: string;
    assignedLimitMinutes: number;
    whitelisted: boolean;
    isPinnedOverride: boolean;
    todaySeconds: number;
    isRealLive: boolean;
  }[] =
    liveContext && liveContext.detectedApps.length > 0
      ? liveContext.detectedApps.slice(0, 6).map((rec: DetectedAppRecord) => {
          const isWhitelisted = whitelistedSet.has(rec.packageName.toLowerCase());
          const classified = classifyAppAndTimer({
            packageName: rec.packageName,
            appName: rec.appName,
            androidCategoryHint: rec.category,
            autoDetect: auto,
            manualApps: state.apps,
          });
          return {
            packageName: rec.packageName,
            appName: rec.appName,
            categoryLabel: CATEGORY_LABELS[rec.category] ?? 'Active App',
            assignedLimitMinutes: classified.assignedLimitMinutes,
            whitelisted: isWhitelisted,
            isPinnedOverride: classified.reason.startsWith('Manual rule'),
            todaySeconds: rec.todaySeconds,
            isRealLive: true,
          };
        })
      : SAMPLE_AUTO_APPS.map((sample) => {
          const isWhitelisted = whitelistedSet.has(sample.packageName.toLowerCase());
          const classified = classifyAppAndTimer({
            packageName: sample.packageName,
            appName: sample.appName,
            androidCategoryHint: sample.hint,
            autoDetect: auto,
            manualApps: state.apps,
          });
          return {
            packageName: sample.packageName,
            appName: sample.appName,
            categoryLabel: classified.categoryLabel,
            assignedLimitMinutes: classified.assignedLimitMinutes,
            whitelisted: isWhitelisted,
            isPinnedOverride: classified.reason.startsWith('Manual rule'),
            todaySeconds: 0,
            isRealLive: false,
          };
        });

  const activeAutoSummary =
    auto.timerStrategy === '5m'
      ? '5m on every active app'
      : auto.timerStrategy === '10m'
        ? '10m on every active app'
        : `${auto.shortFormMinutes}m short-form · ${auto.generalAppMinutes}m general apps`;

  const handleAdjustAutoMinutes = (
    field: 'shortFormMinutes' | 'generalAppMinutes',
    delta: number
  ) => {
    const currentVal = auto[field];
    const maxVal = field === 'shortFormMinutes' ? 30 : 60;
    const nextVal = Math.max(1, Math.min(maxVal, currentVal + delta));
    onUpdateAutoDetect({
      ...auto,
      timerStrategy:
        auto.timerStrategy === '5m' || auto.timerStrategy === '10m'
          ? 'custom'
          : auto.timerStrategy,
      [field]: nextVal,
    });
  };

  return (
    <div className="space-y-6 sm:space-y-8">
      {/* Hero 2-Column Balanced Split */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-stretch">
        {/* Dominant Focal Anchor: Live Shield & Budget Dial */}
        <div className="lg:col-span-7 titanium-card rounded-3xl p-5 sm:p-8 flex flex-col justify-between gap-5 sm:gap-6">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1.5 min-w-0">
              <p className="text-xs font-medium text-[var(--snap-text-muted)]">
                Android Anti-Doomscroll Guardian · {activePersona.name}
              </p>
              <h1
                className="font-display text-2xl sm:text-4xl font-extrabold tracking-tight text-[var(--snap-text)] leading-[1.12]"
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
              className={`min-h-[42px] px-3.5 sm:px-4 py-2 rounded-2xl border text-xs sm:text-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--snap-accent)] ${
                state.shieldArmed
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                  : 'bg-[var(--snap-surface-alt)] border-[var(--snap-border-strong)] text-[var(--snap-text-secondary)]'
              }`}
            >
              {state.shieldArmed ? (
                <ShieldCheck className="w-4 h-4 text-emerald-500 dark:text-emerald-400" aria-hidden="true" />
              ) : (
                <ShieldAlert className="w-4 h-4 text-amber-500" aria-hidden="true" />
              )}
              <span>{state.shieldArmed ? 'Armed' : 'Paused'}</span>
            </motion.button>
          </div>

          <div className="flex flex-col sm:flex-row items-center gap-5 sm:gap-7 py-1">
            {/* Precision Circular Gauge */}
            <div className="relative w-36 h-36 sm:w-44 sm:h-44 shrink-0 flex items-center justify-center">
              <svg
                className="w-full h-full -rotate-90"
                viewBox="0 0 180 180"
                aria-hidden="true"
              >
                <circle
                  cx="90"
                  cy="90"
                  r={radius}
                  fill="none"
                  stroke="var(--snap-gauge-track)"
                  strokeWidth="12"
                />
                <motion.circle
                  cx="90"
                  cy="90"
                  r={radius}
                  fill="none"
                  stroke={daily.overBudget ? '#EF4444' : 'var(--snap-accent)'}
                  strokeWidth="12"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  initial={{ strokeDashoffset: circumference }}
                  animate={{ strokeDashoffset: dashOffset }}
                  transition={{ duration: 0.72, ease: [0.16, 1, 0.3, 1] }}
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="font-mono text-2xl sm:text-3xl font-bold text-[var(--snap-text)] tabular-nums tracking-tight">
                  {formatMinutesReadable(daily.totalSecondsToday)}
                </span>
                <span className="text-xs text-[var(--snap-text-muted)] mt-1 tabular-nums">
                  of {state.dailyBudgetMinutes}m budget
                </span>
              </div>
            </div>

            <div className="flex-1 space-y-4 w-full text-center sm:text-left">
              <div className="space-y-1.5">
                <p className="text-sm text-[var(--snap-text-secondary)] leading-relaxed">
                  {auto.enabled ? (
                    <>
                      Auto-detect is{' '}
                      <strong className="text-[var(--snap-text)] font-semibold">active</strong> (
                      {activeAutoSummary}). Whenever you exceed the timer on any app,{' '}
                      <strong className="text-[var(--snap-text)] font-semibold">
                        {activePersona.name}
                      </strong>{' '}
                      roasts you out loud and locks your screen.
                    </>
                  ) : (
                    <>
                      Manual guard mode active. Past your set minute limit on guarded feeds,{' '}
                      <strong className="text-[var(--snap-text)] font-semibold">
                        {activePersona.name}
                      </strong>{' '}
                      interrupts out loud and locks your screen.
                    </>
                  )}
                </p>
                <p className="text-xs text-[var(--snap-text-muted)] tabular-nums">
                  {daily.overBudget
                    ? 'Daily doomscroll budget exceeded · Strict lock mode active'
                    : `${formatMinutesReadable(daily.remainingSeconds)} left in today’s daily scroll budget`}
                </p>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 sm:gap-3">
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.97 }}
                  onClick={() => onLaunchSimulator('reels')}
                  className="min-h-[46px] px-4 py-2.5 rounded-2xl bg-[var(--snap-accent)] hover:bg-[var(--snap-accent-hover)] text-[var(--snap-accent-fg)] text-sm font-semibold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--snap-text)]"
                  style={{ boxShadow: '0 8px 22px -6px var(--snap-accent-glow)' }}
                >
                  Run Live Reels Test
                </motion.button>
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.97 }}
                  onClick={onOpenVoiceStudio}
                  className="min-h-[46px] px-4 py-2.5 rounded-2xl bg-[var(--snap-surface-alt)] hover:bg-[var(--snap-surface-hover)] border border-[var(--snap-border-strong)] text-[var(--snap-text)] text-sm font-medium transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--snap-accent)]"
                >
                  Voice Personas
                </motion.button>
              </div>
            </div>
          </div>
        </div>

        {/* Right Panel: Real Android Permission Stack */}
        <div
          data-testid="android-permission-stack"
          className="lg:col-span-5 titanium-card rounded-3xl p-5 sm:p-7 flex flex-col justify-start gap-4"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-bold text-[var(--snap-text)]">
                Android Permission Stack
              </h2>
              <p className="text-xs text-[var(--snap-text-muted)] mt-0.5 tabular-nums">
                {stack.readyCount} of {stack.totalCount} real permissions granted
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onRefreshPermissions}
                aria-label="Re-check real OS permissions"
                className="w-8 h-8 rounded-xl bg-[var(--snap-surface-alt)] border border-[var(--snap-border)] flex items-center justify-center text-[var(--snap-text-muted)] hover:text-[var(--snap-text)] transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <span
                className={`text-xs font-semibold ${
                  stack.allReady
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-amber-600 dark:text-amber-400'
                }`}
              >
                {stack.allReady ? 'Ready' : 'Setup required'}
              </span>
            </div>
          </div>

          <div className="divide-y divide-[var(--snap-border)] flex-1 flex flex-col justify-between">
            {PERMISSION_CATALOG.map((service) => {
              const Icon = PERMISSION_ICONS[service.key];
              const granted = state.permissions[service.key];
              const isApkOnlyOnWeb =
                permissionEnv === 'web-browser' && service.androidOnly;
              const isBusy =
                permissionBusyKey === service.key || permissionBusyKey === 'all';

              return (
                <div
                  key={service.key}
                  className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-[var(--snap-surface-alt)] border border-[var(--snap-border)] flex items-center justify-center shrink-0 mt-0.5">
                      <Icon
                        className={`w-4 h-4 ${
                          granted
                            ? 'text-emerald-500 dark:text-emerald-400'
                            : 'text-[var(--snap-accent)]'
                        }`}
                        aria-hidden="true"
                      />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[var(--snap-text)] truncate">
                        {service.title}
                      </p>
                      <p className="text-xs text-[var(--snap-text-muted)] leading-snug mt-0.5 line-clamp-2">
                        {service.detail}
                      </p>
                    </div>
                  </div>

                  {granted ? (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400 whitespace-nowrap shrink-0">
                      <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                      <span>Granted</span>
                    </span>
                  ) : (
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.96 }}
                      disabled={isBusy}
                      aria-label={`Grant ${service.title}`}
                      onClick={() => onRequestPermission(service.key)}
                      className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 inline-flex items-center gap-1 transition-colors disabled:opacity-50 ${
                        isApkOnlyOnWeb
                          ? 'bg-[var(--snap-surface-alt)] text-[var(--snap-text-muted)] border border-[var(--snap-border)] hover:text-[var(--snap-text)]'
                          : 'bg-[var(--snap-accent)] hover:bg-[var(--snap-accent-hover)] text-[var(--snap-accent-fg)]'
                      }`}
                    >
                      <span>{isApkOnlyOnWeb ? 'APK' : 'Grant'}</span>
                      {service.androidOnly && !isApkOnlyOnWeb && (
                        <ExternalLink className="w-3 h-3" aria-hidden="true" />
                      )}
                    </motion.button>
                  )}
                </div>
              );
            })}
          </div>

          {!stack.allReady && (
            <motion.button
              type="button"
              whileTap={{ scale: 0.98 }}
              onClick={onOpenPermissionModal}
              className="w-full min-h-[42px] px-4 py-2 rounded-2xl bg-[var(--snap-surface-alt)] hover:bg-[var(--snap-surface-hover)] border text-xs font-semibold text-[var(--snap-text)] transition-colors"
              style={{ borderColor: 'var(--snap-accent-border)' }}
            >
              Grant All Required Permissions
            </motion.button>
          )}

          {permissionNotice && (
            <p role="status" className="text-[11px] text-[var(--snap-text-secondary)] leading-relaxed">
              {permissionNotice}
            </p>
          )}
        </div>
      </section>

      {/* Smart Auto-App Detection & Automatic Timer Engine */}
      <section
        data-testid="smart-auto-detect-section"
        aria-label="Smart Auto-App Detection and Automatic Timer"
        className="titanium-card rounded-3xl p-5 sm:p-8 space-y-6"
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <div
              className="w-11 h-11 rounded-2xl border flex items-center justify-center shrink-0"
              style={{
                backgroundColor: 'var(--snap-accent-soft)',
                borderColor: 'var(--snap-accent-border)',
              }}
            >
              <Radar className="w-5 h-5 text-[var(--snap-accent)]" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-xl font-bold text-[var(--snap-text)]">
                Smart Auto-Detect & Auto-Timer
              </h2>
              <p className="text-xs sm:text-sm text-[var(--snap-text-muted)] mt-0.5 max-w-2xl">
                Automatically detects whichever app you open on Android and starts a 5 or 10 minute countdown automatically. System utilities (Home, Phone, Settings, Camera, Keyboard) are always excluded.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="text-xs font-semibold text-[var(--snap-text-secondary)]">
              {auto.enabled ? 'Auto-Detect On' : 'Auto-Detect Off'}
            </span>
            <button
              type="button"
              role="switch"
              data-testid="auto-detect-master-switch"
              aria-checked={auto.enabled}
              aria-label="Toggle Smart Auto-Detect Active App"
              onClick={() => onUpdateAutoDetect({ ...auto, enabled: !auto.enabled })}
              className={`w-12 h-7 rounded-full p-1 transition-colors shrink-0 flex items-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--snap-accent)] ${
                auto.enabled
                  ? 'bg-[var(--snap-accent)]'
                  : 'bg-[var(--snap-surface-hover)]'
              }`}
            >
              <motion.span
                initial={false}
                animate={{ x: auto.enabled ? 20 : 0 }}
                transition={SPRING_THUMB}
                className="block w-5 h-5 rounded-full bg-white shadow-sm"
              />
            </button>
          </div>
        </div>

        {/* Live Active Foreground App Strip (Android APK real-time readout) */}
        {liveContext?.serviceConnected && liveContext.activeAppName && (
          <div className="bg-[var(--snap-canvas)] border border-[var(--snap-border-strong)] rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <Clock className="w-4 h-4 text-[var(--snap-accent)] shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <p className="text-xs text-[var(--snap-text-muted)]">
                  Live Foreground App Detected
                </p>
                <p className="text-sm font-bold text-[var(--snap-text)] truncate">
                  {liveContext.activeAppName} ·{' '}
                  {CATEGORY_LABELS[liveContext.activeCategory] ?? 'Active App'}
                </p>
              </div>
            </div>
            <div className="font-mono text-xs font-bold text-[var(--snap-accent)] tabular-nums">
              {liveContext.activeLimitMinutes > 0
                ? `${formatDuration(liveContext.remainingSeconds)} left of ${liveContext.activeLimitMinutes}m`
                : 'System / Whitelisted'}
            </div>
          </div>
        )}

        {/* Strategy Selector: Smart (5m/10m) | 5m All | 10m All | Custom */}
        <div className="space-y-3">
          <p className="text-xs font-semibold text-[var(--snap-text-secondary)]">
            Automatic Timer Rule
          </p>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
            {AUTO_STRATEGIES.map((strat) => {
              const active = auto.timerStrategy === strat.id;
              return (
                <motion.button
                  key={strat.id}
                  type="button"
                  whileTap={{ scale: 0.98 }}
                  disabled={!auto.enabled}
                  data-testid={`auto-strategy-${strat.id}`}
                  aria-pressed={active}
                  onClick={() =>
                    onUpdateAutoDetect({
                      ...auto,
                      timerStrategy: strat.id,
                      ...(strat.id === 'smart'
                        ? { shortFormMinutes: 5, generalAppMinutes: 10 }
                        : {}),
                    })
                  }
                  className={`text-left p-3.5 rounded-2xl border transition-all disabled:opacity-45 min-h-[70px] ${
                    active
                      ? 'bg-[var(--snap-surface-alt)] border-[var(--snap-accent)] shadow-[0_0_0_1px_var(--snap-accent)]'
                      : 'bg-[var(--snap-canvas)] border-[var(--snap-border)] hover:border-[var(--snap-border-strong)]'
                  }`}
                >
                  <p className="font-display text-sm font-bold text-[var(--snap-text)]">
                    {strat.label}
                  </p>
                  <p className="text-[11px] text-[var(--snap-text-muted)] mt-0.5 leading-snug">
                    {strat.hint}
                  </p>
                </motion.button>
              );
            })}
          </div>
        </div>

        {/* Fine-tune Short-Form vs General App Minute Steppers */}
        {(auto.timerStrategy === 'smart' || auto.timerStrategy === 'custom') && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="bg-[var(--snap-canvas)] border border-[var(--snap-border)] rounded-2xl p-4 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[var(--snap-text)]">
                  Short-Form Feeds
                </p>
                <p className="text-xs text-[var(--snap-text-muted)]">
                  Reels, Shorts, TikTok, Spotlight
                </p>
              </div>
              <div className="flex items-center gap-1 bg-[var(--snap-surface)] border border-[var(--snap-border)] rounded-xl p-1 shrink-0">
                <button
                  type="button"
                  disabled={!auto.enabled || auto.shortFormMinutes <= 1}
                  aria-label="Decrease short-form auto timer"
                  onClick={() => handleAdjustAutoMinutes('shortFormMinutes', -1)}
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--snap-text-secondary)] hover:bg-[var(--snap-surface-alt)] disabled:opacity-35"
                >
                  <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
                <span
                  data-testid="auto-shortform-minutes"
                  className="font-mono text-xs font-bold text-[var(--snap-text)] px-2 tabular-nums min-w-[44px] text-center"
                >
                  {auto.shortFormMinutes}m
                </span>
                <button
                  type="button"
                  disabled={!auto.enabled || auto.shortFormMinutes >= 30}
                  aria-label="Increase short-form auto timer"
                  onClick={() => handleAdjustAutoMinutes('shortFormMinutes', 1)}
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--snap-text-secondary)] hover:bg-[var(--snap-surface-alt)] disabled:opacity-35"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="bg-[var(--snap-canvas)] border border-[var(--snap-border)] rounded-2xl p-4 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[var(--snap-text)]">
                  All Other Active Apps
                </p>
                <p className="text-xs text-[var(--snap-text-muted)]">
                  Social, Video, Games, Browsers
                </p>
              </div>
              <div className="flex items-center gap-1 bg-[var(--snap-surface)] border border-[var(--snap-border)] rounded-xl p-1 shrink-0">
                <button
                  type="button"
                  disabled={!auto.enabled || auto.generalAppMinutes <= 1}
                  aria-label="Decrease general app auto timer"
                  onClick={() => handleAdjustAutoMinutes('generalAppMinutes', -1)}
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--snap-text-secondary)] hover:bg-[var(--snap-surface-alt)] disabled:opacity-35"
                >
                  <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
                <span
                  data-testid="auto-general-minutes"
                  className="font-mono text-xs font-bold text-[var(--snap-text)] px-2 tabular-nums min-w-[44px] text-center"
                >
                  {auto.generalAppMinutes}m
                </span>
                <button
                  type="button"
                  disabled={!auto.enabled || auto.generalAppMinutes >= 60}
                  aria-label="Increase general app auto timer"
                  onClick={() => handleAdjustAutoMinutes('generalAppMinutes', 1)}
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--snap-text-secondary)] hover:bg-[var(--snap-surface-alt)] disabled:opacity-35"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Detected Apps & 1-Tap Whitelist Table */}
        <div className="space-y-2.5 pt-2 border-t border-[var(--snap-border)]">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-[var(--snap-text-secondary)]">
              {liveContext && liveContext.detectedApps.length > 0
                ? 'Recently Auto-Detected Apps on This Phone'
                : 'Live Auto-Timer Classification Preview'}
            </p>
            <span className="text-[11px] text-[var(--snap-text-muted)] tabular-nums">
              {auto.whitelistedPackages.length} whitelisted
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {detectedRows.map((row) => (
              <div
                key={row.packageName}
                className="bg-[var(--snap-canvas)] border border-[var(--snap-border)] rounded-2xl px-3.5 py-3 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[var(--snap-text)] truncate">
                    {row.appName}
                  </p>
                  <p className="text-[11px] text-[var(--snap-text-muted)] truncate tabular-nums">
                    {row.categoryLabel}
                    {row.whitelisted
                      ? ' · Whitelisted (No lock)'
                      : row.isPinnedOverride
                        ? ` · Pinned ${row.assignedLimitMinutes}m rule`
                        : auto.enabled && row.assignedLimitMinutes > 0
                          ? ` · Auto ${row.assignedLimitMinutes}m timer`
                          : ' · Not auto-timed'}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => onToggleWhitelistPackage(row.packageName)}
                  className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 border transition-colors ${
                    row.whitelisted
                      ? 'bg-[var(--snap-surface-alt)] border-[var(--snap-border-strong)] text-[var(--snap-text)]'
                      : 'bg-[var(--snap-surface)] border-[var(--snap-border)] text-[var(--snap-text-secondary)] hover:text-[var(--snap-text)]'
                  }`}
                >
                  {row.whitelisted ? (
                    <>
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
                      <span>Re-Guard</span>
                    </>
                  ) : (
                    <>
                      <ShieldOff className="w-3.5 h-3.5 text-[var(--snap-text-muted)]" aria-hidden="true" />
                      <span>Whitelist</span>
                    </>
                  )}
                </button>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Full-Width 4-Column Metric Strip */}
      <section
        aria-label="Daily focus metrics"
        className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4"
      >
        <div className="titanium-card rounded-2xl p-4 sm:p-5">
          <p className="text-xs font-medium text-[var(--snap-text-muted)]">Today’s Short-Form Time</p>
          <p className="font-mono text-xl sm:text-2xl font-bold text-[var(--snap-text)] mt-1.5 tabular-nums">
            {formatMinutesReadable(daily.totalSecondsToday)}
          </p>
          <p className="text-xs text-[var(--snap-text-muted)] mt-1">Across monitored apps</p>
        </div>
        <div className="titanium-card rounded-2xl p-4 sm:p-5">
          <p className="text-xs font-medium text-[var(--snap-text-muted)]">Locks Triggered Today</p>
          <p className="font-mono text-xl sm:text-2xl font-bold text-[var(--snap-text)] mt-1.5 tabular-nums">
            {daily.totalLocksToday}
          </p>
          <p className="text-xs text-[var(--snap-text-muted)] mt-1">Voice roast interventions</p>
        </div>
        <div className="titanium-card rounded-2xl p-4 sm:p-5">
          <p className="text-xs font-medium text-[var(--snap-text-muted)]">Time Reclaimed</p>
          <p className="font-mono text-xl sm:text-2xl font-bold text-[var(--snap-text)] mt-1.5 tabular-nums">
            {formatMinutesReadable(state.totalMinutesSaved * 60)}
          </p>
          <p className="text-xs text-[var(--snap-text-muted)] mt-1">Saved by closing feeds</p>
        </div>
        <div className="titanium-card rounded-2xl p-4 sm:p-5">
          <p className="text-xs font-medium text-[var(--snap-text-muted)]">Discipline Streak</p>
          <p className="font-mono text-xl sm:text-2xl font-bold text-[var(--snap-text)] mt-1.5 tabular-nums">
            {state.streakDays} days
          </p>
          <p className="text-xs text-[var(--snap-text-muted)] mt-1">Under daily ceiling</p>
        </div>
      </section>

      {/* Monitored Android Apps & Per-App Threshold Rules */}
      <section className="titanium-card rounded-3xl p-5 sm:p-8">
        <div className="flex flex-wrap items-end justify-between gap-3 mb-5 sm:mb-6">
          <div>
            <h2 className="font-display text-xl font-bold text-[var(--snap-text)]">
              Pinned App Overrides
            </h2>
            <p className="text-sm text-[var(--snap-text-muted)] mt-1">
              Override the auto-timer with custom minute limits for your top short-form apps.
            </p>
          </div>
          <p className="text-xs text-[var(--snap-text-muted)] tabular-nums">
            {state.apps.filter((a) => a.enabled).length} of {state.apps.length} feeds pinned
          </p>
        </div>

        <div className="divide-y divide-[var(--snap-border)]">
          {state.apps.map((app) => (
            <div
              key={app.id}
              className="py-4 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div
                  className="w-11 h-11 rounded-2xl flex items-center justify-center font-display text-base font-extrabold shrink-0"
                  style={{
                    backgroundColor: app.enabled ? `${app.accentHex}22` : 'var(--snap-surface-alt)',
                    border: `1px solid ${app.enabled ? `${app.accentHex}55` : 'var(--snap-border)'}`,
                    color: app.enabled ? app.accentHex : 'var(--snap-text-muted)',
                  }}
                  aria-hidden="true"
                >
                  {app.name.slice(0, 2).toUpperCase()}
                </div>

                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-semibold text-[var(--snap-text)] truncate">
                      {app.name}
                    </h3>
                  </div>
                  <p className="text-xs text-[var(--snap-text-muted)] mt-0.5 tabular-nums truncate">
                    {app.feedType} · {formatMinutesReadable(app.todaySeconds)} today ·{' '}
                    {app.locksToday} {app.locksToday === 1 ? 'lock' : 'locks'}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2.5 sm:gap-4">
                {/* Threshold Stepper */}
                <div className="flex items-center gap-1 bg-[var(--snap-canvas)] border border-[var(--snap-border)] rounded-xl p-1">
                  <button
                    type="button"
                    onClick={() => onAdjustAppLimit(app.id, -1)}
                    disabled={app.limitMinutes <= 1}
                    aria-label={`Decrease ${app.name} limit by 1 minute`}
                    className="w-9 h-9 rounded-lg flex items-center justify-center text-[var(--snap-text-secondary)] hover:bg-[var(--snap-surface-alt)] disabled:opacity-35 transition-colors"
                  >
                    <Minus className="w-4 h-4" aria-hidden="true" />
                  </button>
                  <span className="font-mono text-xs font-semibold text-[var(--snap-text)] px-2 tabular-nums min-w-[66px] text-center">
                    {app.limitMinutes}m limit
                  </span>
                  <button
                    type="button"
                    onClick={() => onAdjustAppLimit(app.id, 1)}
                    disabled={app.limitMinutes >= 30}
                    aria-label={`Increase ${app.name} limit by 1 minute`}
                    className="w-9 h-9 rounded-lg flex items-center justify-center text-[var(--snap-text-secondary)] hover:bg-[var(--snap-surface-alt)] disabled:opacity-35 transition-colors"
                  >
                    <Plus className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>

                {/* Test Shortcut */}
                <button
                  type="button"
                  onClick={() => onLaunchSimulator(app.id)}
                  className="min-h-[44px] px-3 py-2 rounded-xl text-xs font-medium text-[var(--snap-text-secondary)] hover:text-[var(--snap-text)] hover:bg-[var(--snap-surface-alt)] flex items-center gap-1 transition-colors whitespace-nowrap"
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
                  className={`w-12 h-7 rounded-full p-1 transition-colors shrink-0 flex items-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--snap-accent)] ${
                    app.enabled
                      ? 'bg-[var(--snap-accent)]'
                      : 'bg-[var(--snap-surface-hover)]'
                  }`}
                >
                  <motion.span
                    initial={false}
                    animate={{ x: app.enabled ? 20 : 0 }}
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
