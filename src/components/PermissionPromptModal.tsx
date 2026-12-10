import { AnimatePresence, motion } from 'motion/react';
import {
  Accessibility,
  Activity,
  Bell,
  CheckCircle2,
  ExternalLink,
  Layers,
  RefreshCw,
  ShieldAlert,
  Volume2,
  X,
} from 'lucide-react';
import type { AndroidStackPermissions } from '../types';
import {
  PERMISSION_CATALOG,
  type PermissionEnvironment,
  type PermissionKey,
} from '../utils/nativeBridge';

interface PermissionPromptModalProps {
  open: boolean;
  environment: PermissionEnvironment;
  permissions: AndroidStackPermissions;
  busyKey: PermissionKey | 'all' | null;
  statusMessage: string | null;
  onRequestSingle: (key: PermissionKey) => void;
  onRequestAll: () => void;
  onRefresh: () => void;
  onClose: () => void;
}

const ICONS: Record<PermissionKey, typeof Accessibility> = {
  accessibilityService: Accessibility,
  usageStatsAccess: Activity,
  systemAlertOverlay: Layers,
  notifications: Bell,
  voiceInterruptEngine: Volume2,
};

export function PermissionPromptModal({
  open,
  environment,
  permissions,
  busyKey,
  statusMessage,
  onRequestSingle,
  onRequestAll,
  onRefresh,
  onClose,
}: PermissionPromptModalProps) {
  const grantedCount = PERMISSION_CATALOG.filter((p) => permissions[p.key]).length;
  const totalCount = PERMISSION_CATALOG.length;
  const allAndroidGranted = grantedCount === totalCount;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-labelledby="permission-modal-title"
          data-testid="permission-prompt-modal"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.22 }}
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <motion.div
            initial={{ opacity: 0, y: 28, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.98 }}
            transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
            className="w-full sm:max-w-lg max-h-[90dvh] bg-[var(--snap-surface)] border-t sm:border border-[var(--snap-border-strong)] rounded-t-3xl sm:rounded-3xl flex flex-col overflow-hidden shadow-2xl safe-bottom"
          >
            {/* Header */}
            <div className="px-5 pt-5 pb-4 border-b border-[var(--snap-border)] flex items-start justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <div
                  className="w-10 h-10 rounded-2xl border flex items-center justify-center shrink-0"
                  style={{
                    backgroundColor: 'var(--snap-accent-soft)',
                    borderColor: 'var(--snap-accent-border)',
                  }}
                >
                  <ShieldAlert className="w-5 h-5 text-[var(--snap-accent)]" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <h2
                    id="permission-modal-title"
                    className="font-display text-lg font-extrabold text-[var(--snap-text)] leading-tight"
                  >
                    Grant Real Android Permissions
                  </h2>
                  <p className="text-xs text-[var(--snap-text-muted)] mt-1 leading-snug">
                    {environment === 'android-apk'
                      ? `${grantedCount} of ${totalCount} Android permissions active. Enable each one so SnapOut can detect apps and lock your screen.`
                      : 'Grant live browser permissions here, or install the Android APK to unlock Accessibility, Overlay, and Usage Access.'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close permissions setup"
                className="w-9 h-9 rounded-xl bg-[var(--snap-surface-alt)] border border-[var(--snap-border)] flex items-center justify-center text-[var(--snap-text-muted)] hover:text-[var(--snap-text)] shrink-0"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            {/* Scrollable Permission List */}
            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-2.5">
              {PERMISSION_CATALOG.map((item) => {
                const Icon = ICONS[item.key];
                const granted = permissions[item.key];
                const isApkOnlyOnWeb =
                  environment === 'web-browser' && item.androidOnly;
                const isBusy = busyKey === item.key || busyKey === 'all';

                return (
                  <div
                    key={item.key}
                    className={`p-3.5 rounded-2xl border flex items-center justify-between gap-3 ${
                      granted
                        ? 'bg-emerald-500/10 border-emerald-500/35'
                        : 'bg-[var(--snap-canvas)] border-[var(--snap-border)]'
                    }`}
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-xl bg-[var(--snap-surface-alt)] flex items-center justify-center shrink-0 mt-0.5">
                        <Icon
                          className={`w-4 h-4 ${
                            granted ? 'text-emerald-500 dark:text-emerald-400' : 'text-[var(--snap-accent)]'
                          }`}
                          aria-hidden="true"
                        />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[var(--snap-text)] leading-tight">
                          {item.title}
                        </p>
                        <p className="text-xs text-[var(--snap-text-muted)] mt-0.5 leading-snug">
                          {item.detail}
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
                        onClick={() => onRequestSingle(item.key)}
                        className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 ${
                          isApkOnlyOnWeb
                            ? 'bg-[var(--snap-surface-alt)] text-[var(--snap-text-muted)] border border-[var(--snap-border)]'
                            : 'bg-[var(--snap-accent)] hover:bg-[var(--snap-accent-hover)] text-[var(--snap-accent-fg)]'
                        }`}
                      >
                        <span>{isApkOnlyOnWeb ? 'APK Only' : 'Allow'}</span>
                        {!isApkOnlyOnWeb && item.androidOnly && (
                          <ExternalLink className="w-3 h-3" aria-hidden="true" />
                        )}
                      </motion.button>
                    )}
                  </div>
                );
              })}

              {statusMessage && (
                <p
                  role="status"
                  className="text-xs text-[var(--snap-text-secondary)] bg-[var(--snap-surface-alt)] border border-[var(--snap-border)] rounded-xl px-3.5 py-2.5 leading-relaxed"
                >
                  {statusMessage}
                </p>
              )}
            </div>

            {/* Sticky Footer CTAs */}
            <div className="px-5 py-4 border-t border-[var(--snap-border)] bg-[var(--snap-canvas)] flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
              {!allAndroidGranted && (
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.98 }}
                  disabled={busyKey !== null}
                  onClick={onRequestAll}
                  className="flex-1 min-h-[46px] px-4 py-2.5 rounded-2xl bg-[var(--snap-accent)] hover:bg-[var(--snap-accent-hover)] disabled:opacity-50 text-[var(--snap-accent-fg)] text-sm font-bold transition-colors"
                  style={{ boxShadow: '0 8px 22px -6px var(--snap-accent-glow)' }}
                >
                  {busyKey === 'all'
                    ? 'Requesting Permissions...'
                    : environment === 'android-apk'
                      ? 'Request Android Permissions'
                      : 'Request Browser Permissions'}
                </motion.button>
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onRefresh}
                  className="min-h-[46px] px-3.5 rounded-2xl bg-[var(--snap-surface-alt)] hover:bg-[var(--snap-surface-hover)] border border-[var(--snap-border-strong)] text-xs font-semibold text-[var(--snap-text-secondary)] inline-flex items-center justify-center gap-1.5"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Re-check</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="flex-1 sm:flex-none min-h-[46px] px-4 rounded-2xl bg-[var(--snap-surface-alt)] hover:bg-[var(--snap-surface-hover)] border border-[var(--snap-border-strong)] text-xs font-semibold text-[var(--snap-text)]"
                >
                  {allAndroidGranted ? 'Done' : 'Later'}
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
