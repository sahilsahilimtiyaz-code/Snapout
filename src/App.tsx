import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import type {
  AiProviderSettings,
  ChallengeMode,
  DisplayFitMode,
  GuardianState,
  NavTab,
  RoastIntensity,
  RoastIntervention,
  RoastPersonaId,
  ScreenAwarenessSettings,
  TtsProviderSettings,
} from './types';
import {
  loadGuardianState,
  mergeNativeSecretsIntoState,
  saveGuardianState,
  serializeSecretsPayload,
} from './utils/storage';
import { recordInterventionOutcome } from './utils/guardianLogic';
import {
  detectPermissionEnvironment,
  loadNativeProviderSecrets,
  type PermissionEnvironment,
  type PermissionKey,
  queryRealPermissions,
  readNativeLiveContext,
  requestAllRuntimePermissions,
  requestRealPermission,
  saveNativeProviderSecrets,
  serializeNativeGuardianConfig,
  syncNativeGuardianConfig,
} from './utils/nativeBridge';
import { useAdaptiveViewport } from './hooks/useAdaptiveViewport';
import {
  DesktopTopBar,
  MobileBottomNav,
  MobileTopBar,
} from './components/NavigationChrome';
import { SplashScreen } from './components/SplashScreen';
import { PermissionPromptModal } from './components/PermissionPromptModal';
import { ShieldDashboard } from './components/ShieldDashboard';
import { LiveSimulatorView } from './components/LiveSimulatorView';
import { VoiceStudioView } from './components/VoiceStudioView';
import { RoastLogView } from './components/RoastLogView';
import { SettingsView } from './components/SettingsView';

function shouldSkipSplash(): boolean {
  if (typeof window === 'undefined') return true;
  const params = new URLSearchParams(window.location.search);
  return params.get('autostart') === '1';
}

export default function App() {
  const [state, setState] = useState<GuardianState>(() => loadGuardianState());
  const [activeTab, setActiveTab] = useState<NavTab>('shield');
  const [simulatorAppId, setSimulatorAppId] = useState<string>('reels');
  const [showSplash, setShowSplash] = useState<boolean>(() => !shouldSkipSplash());

  // Real OS / browser permission state
  const [permissionEnv, setPermissionEnv] = useState<PermissionEnvironment>(() =>
    detectPermissionEnvironment()
  );
  const [permissionModalOpen, setPermissionModalOpen] = useState(false);
  const [permissionBusyKey, setPermissionBusyKey] = useState<PermissionKey | 'all' | null>(null);
  const [permissionNotice, setPermissionNotice] = useState<string | null>(null);
  const promptedOnceRef = useRef(false);
  const latestStateRef = useRef<GuardianState>(state);
  latestStateRef.current = state;

  // Adaptive mobile screen sizing hook (stable across keyboard open/close)
  const viewportMetrics = useAdaptiveViewport(state.displayFitMode);

  // Hydrate Android OS-private SharedPreferences backup once on mount
  useEffect(() => {
    let active = true;
    void loadNativeProviderSecrets().then((payload) => {
      if (!active || !payload) return;
      setState((prev) => mergeNativeSecretsIntoState(prev, payload));
    });
    return () => {
      active = false;
    };
  }, []);

  // Debounced persistence + native Android AccessibilityService guardian rule sync
  useEffect(() => {
    const timer = window.setTimeout(() => {
      saveGuardianState(state);
      void saveNativeProviderSecrets(serializeSecretsPayload(state));
      void syncNativeGuardianConfig(serializeNativeGuardianConfig(state));
    }, 180);
    return () => window.clearTimeout(timer);
  }, [state]);

  useEffect(() => {
    const flushState = () => {
      const current = latestStateRef.current;
      saveGuardianState(current);
      void saveNativeProviderSecrets(serializeSecretsPayload(current));
      void syncNativeGuardianConfig(serializeNativeGuardianConfig(current));
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        flushState();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', flushState);
    window.addEventListener('beforeunload', flushState);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', flushState);
      window.removeEventListener('beforeunload', flushState);
    };
  }, []);

  const syncRealPermissions = useCallback(async () => {
    const snap = await queryRealPermissions();
    setPermissionEnv((prev) => (prev === snap.environment ? prev : snap.environment));
    setState((prev) => {
      const p = prev.permissions;
      const n = snap.permissions;
      if (
        p.accessibilityService === n.accessibilityService &&
        p.usageStatsAccess === n.usageStatsAccess &&
        p.systemAlertOverlay === n.systemAlertOverlay &&
        p.notifications === n.notifications &&
        p.voiceInterruptEngine === n.voiceInterruptEngine
      ) {
        return prev;
      }
      return {
        ...prev,
        permissions: n,
      };
    });

    // On native Android APK, pull real UsageStats screen-time if Usage Access is granted
    if (snap.environment === 'android-apk' && snap.permissions.usageStatsAccess) {
      const live = await readNativeLiveContext();
      if (live && Object.keys(live.todayUsageSecondsByPackage).length > 0) {
        setState((prev) => {
          let changed = false;
          const nextApps = prev.apps.map((app) => {
            const realSec = live.todayUsageSecondsByPackage[app.packageName];
            if (typeof realSec === 'number' && realSec >= 0) {
              const rounded = Math.round(realSec);
              if (rounded !== app.todaySeconds) {
                changed = true;
                return { ...app, todaySeconds: rounded };
              }
            }
            return app;
          });
          return changed ? { ...prev, apps: nextApps } : prev;
        });
      }
    }

    return snap;
  }, []);

  // Query real OS / browser permissions on mount + whenever user returns from Android Settings
  useEffect(() => {
    void syncRealPermissions();

    const handleResume = () => {
      if (document.visibilityState === 'visible') {
        void syncRealPermissions();
      }
    };
    const handleFocus = () => {
      void syncRealPermissions();
    };

    document.addEventListener('visibilitychange', handleResume);
    window.addEventListener('focus', handleFocus);
    document.addEventListener('resume', handleFocus);

    return () => {
      document.removeEventListener('visibilitychange', handleResume);
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('resume', handleFocus);
    };
  }, [syncRealPermissions]);

  // Automatically prompt for real permissions once right after splash completes if any are missing
  useEffect(() => {
    if (showSplash || promptedOnceRef.current || shouldSkipSplash()) return;
    promptedOnceRef.current = true;

    void syncRealPermissions().then((snap) => {
      if (!snap.allGranted) {
        setPermissionModalOpen(true);
      }
    });
  }, [showSplash, syncRealPermissions]);

  const handleSplashComplete = useCallback(() => {
    setShowSplash(false);
  }, []);

  const handleRequestPermission = useCallback(async (key: PermissionKey) => {
    setPermissionBusyKey(key);
    setPermissionNotice(null);
    try {
      const result = await requestRealPermission(key);
      setPermissionEnv(result.snapshot.environment);
      setState((prev) => ({
        ...prev,
        permissions: result.snapshot.permissions,
      }));
      setPermissionNotice(result.message);
    } finally {
      setPermissionBusyKey(null);
    }
  }, []);

  const handleRequestAllPermissions = useCallback(async () => {
    setPermissionBusyKey('all');
    setPermissionNotice(null);
    try {
      const result = await requestAllRuntimePermissions();
      setPermissionEnv(result.snapshot.environment);
      setState((prev) => ({
        ...prev,
        permissions: result.snapshot.permissions,
      }));
      setPermissionNotice(result.message);
    } finally {
      setPermissionBusyKey(null);
    }
  }, []);

  const handleRefreshPermissions = useCallback(() => {
    setPermissionNotice(null);
    void syncRealPermissions().then((snap) => {
      const count = Object.values(snap.permissions).filter(Boolean).length;
      setPermissionNotice(
        snap.allGranted
          ? 'All required permissions are granted.'
          : `${count} of ${Object.keys(snap.permissions).length} permissions currently granted.`
      );
    });
  }, [syncRealPermissions]);

  const handleToggleShield = () => {
    setState((prev) => ({ ...prev, shieldArmed: !prev.shieldArmed }));
  };

  const handleArmShield = () => {
    setState((prev) => ({ ...prev, shieldArmed: true }));
  };

  const handleToggleApp = (appId: string) => {
    setState((prev) => ({
      ...prev,
      apps: prev.apps.map((app) =>
        app.id === appId ? { ...app, enabled: !app.enabled } : app
      ),
    }));
  };

  const handleAdjustAppLimit = (appId: string, deltaMinutes: number) => {
    setState((prev) => ({
      ...prev,
      apps: prev.apps.map((app) =>
        app.id === appId
          ? {
              ...app,
              limitMinutes: Math.min(30, Math.max(1, app.limitMinutes + deltaMinutes)),
            }
          : app
      ),
    }));
  };

  const handleLaunchSimulator = (appId?: string) => {
    if (appId) {
      setSimulatorAppId(appId);
    }
    setActiveTab('simulator');
  };

  const handleQuickTest = () => {
    if (!state.shieldArmed) {
      setState((prev) => ({ ...prev, shieldArmed: true }));
    }
    setActiveTab('simulator');
  };

  const handleRecordIntervention = (
    intervention: Omit<RoastIntervention, 'id' | 'timestamp' | 'savedMinutes'>
  ) => {
    setState((prev) =>
      recordInterventionOutcome(prev, intervention, new Date().toISOString())
    );
  };

  const handleUpdateAiConfig = (aiConfig: AiProviderSettings) => {
    setState((prev) => ({ ...prev, aiConfig }));
  };

  const handleUpdateTtsConfig = (ttsConfig: TtsProviderSettings) => {
    setState((prev) => ({ ...prev, ttsConfig }));
  };

  const handleUpdateScreenAwareness = (screenAwareness: ScreenAwarenessSettings) => {
    setState((prev) => ({ ...prev, screenAwareness }));
  };

  const handleUpdateBackendUrl = (backendUrl: string) => {
    setState((prev) => ({ ...prev, backendUrl }));
  };

  const handleUpdateDisplayFitMode = (displayFitMode: DisplayFitMode) => {
    setState((prev) => ({ ...prev, displayFitMode }));
  };

  return (
    <MotionConfig reducedMotion="user">
      <SplashScreen visible={showSplash} onComplete={handleSplashComplete} />

      <PermissionPromptModal
        open={permissionModalOpen}
        environment={permissionEnv}
        permissions={state.permissions}
        busyKey={permissionBusyKey}
        statusMessage={permissionNotice}
        onRequestSingle={(key) => void handleRequestPermission(key)}
        onRequestAll={() => void handleRequestAllPermissions()}
        onRefresh={handleRefreshPermissions}
        onClose={() => setPermissionModalOpen(false)}
      />

      <div className="min-h-[var(--app-height,100dvh)] bg-[#0A0B0E] text-[#F4F5F7] flex flex-col w-full overflow-x-clip">
        <DesktopTopBar
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          shieldArmed={state.shieldArmed}
          onQuickTest={handleQuickTest}
        />

        <MobileTopBar
          activeTab={activeTab}
          shieldArmed={state.shieldArmed}
          onQuickTest={handleQuickTest}
        />

        <main className="flex-1 w-full max-w-6xl mx-auto px-3.5 sm:px-6 lg:px-10 py-4 sm:py-8 pb-[calc(5.25rem+env(safe-area-inset-bottom,0px))] md:pb-12 safe-x">
          <AnimatePresence mode="wait">
            <motion.div
              key={activeTab}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            >
              {activeTab === 'shield' && (
                <ShieldDashboard
                  state={state}
                  permissionEnv={permissionEnv}
                  permissionBusyKey={permissionBusyKey}
                  permissionNotice={permissionNotice}
                  onToggleShield={handleToggleShield}
                  onRequestPermission={(key) => void handleRequestPermission(key)}
                  onOpenPermissionModal={() => setPermissionModalOpen(true)}
                  onRefreshPermissions={handleRefreshPermissions}
                  onToggleApp={handleToggleApp}
                  onAdjustAppLimit={handleAdjustAppLimit}
                  onLaunchSimulator={handleLaunchSimulator}
                  onOpenVoiceStudio={() => setActiveTab('voice')}
                />
              )}

              {activeTab === 'simulator' && (
                <LiveSimulatorView
                  state={state}
                  initialAppId={simulatorAppId}
                  onRecordIntervention={handleRecordIntervention}
                  onArmShield={handleArmShield}
                  onOpenSettings={() => setActiveTab('settings')}
                  onExitToDashboard={() => setActiveTab('log')}
                />
              )}

              {activeTab === 'voice' && (
                <VoiceStudioView
                  state={state}
                  onSelectPersona={(personaId: RoastPersonaId) =>
                    setState((prev) => ({ ...prev, personaId }))
                  }
                  onSelectIntensity={(intensity: RoastIntensity) =>
                    setState((prev) => ({ ...prev, intensity }))
                  }
                  onSelectChallengeMode={(challengeMode: ChallengeMode) =>
                    setState((prev) => ({ ...prev, challengeMode }))
                  }
                  onToggleAutoSpeak={() =>
                    setState((prev) => ({
                      ...prev,
                      autoSpeakVoice: !prev.autoSpeakVoice,
                    }))
                  }
                  onToggleUseEngineVoice={() =>
                    setState((prev) => ({
                      ...prev,
                      ttsConfig:
                        prev.ttsConfig.provider === 'snapout-engine'
                          ? {
                              ...prev.ttsConfig,
                              provider: 'gemini',
                              modelId:
                                prev.ttsConfig.modelIdsByProvider?.gemini ||
                                'gemini-3.8-flash-lite-tts',
                            }
                          : {
                              ...prev.ttsConfig,
                              provider: 'snapout-engine',
                              modelId: 'neural-studio-v1',
                            },
                    }))
                  }
                  onToggleFallbackEngineVoice={() =>
                    setState((prev) => ({
                      ...prev,
                      fallbackToEngineVoice: !prev.fallbackToEngineVoice,
                    }))
                  }
                />
              )}

              {activeTab === 'log' && (
                <RoastLogView
                  state={state}
                  onStartSimulator={() => setActiveTab('simulator')}
                />
              )}

              {activeTab === 'settings' && (
                <SettingsView
                  state={state}
                  viewportMetrics={viewportMetrics}
                  onUpdateAiConfig={handleUpdateAiConfig}
                  onUpdateTtsConfig={handleUpdateTtsConfig}
                  onToggleFallbackEngineVoice={() =>
                    setState((prev) => ({
                      ...prev,
                      fallbackToEngineVoice: !prev.fallbackToEngineVoice,
                    }))
                  }
                  onUpdateScreenAwareness={handleUpdateScreenAwareness}
                  onUpdateBackendUrl={handleUpdateBackendUrl}
                  onUpdateDisplayFitMode={handleUpdateDisplayFitMode}
                  onOpenLiveTest={() => setActiveTab('simulator')}
                />
              )}
            </motion.div>
          </AnimatePresence>
        </main>

        <MobileBottomNav activeTab={activeTab} onSelectTab={setActiveTab} />
      </div>
    </MotionConfig>
  );
}
