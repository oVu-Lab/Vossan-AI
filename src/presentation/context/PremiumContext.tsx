import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { PremiumLocalState } from '../../application/ports';
import type { SyncRunOutcome } from '../../application/premiumService';
import type { AdBlockClassification } from '../../domain/adContracts';
import { evaluatePremiumExperience, type EvaluatedPremiumExperience } from '../../domain/entitlements';
import type {
  AccountDeletionResponse,
  AuthenticatedAccount,
  CloudAccountExportPayload,
  LocalSyncConflictEntry,
  RegisteredDeviceInfo,
  ServerEntitlementSnapshot,
} from '../../domain/premiumContracts';
import {
  deriveSyncUserFacingStatus,
  type SyncUserFacingStatus,
  type XpIntegrityConflictEntry,
} from '../../domain/syncEngineContracts';
import { useApp } from './AppContext';

export interface PremiumContextValue {
  localState: PremiumLocalState;
  experience: EvaluatedPremiumExperience;
  /** Authenticated account (null when signed out or in Free Mode) */
  account: AuthenticatedAccount | null;
  /** Server-verified entitlement snapshot (always separate from premiumModeEnabled) */
  entitlement: ServerEntitlementSnapshot | null;
  previewModeFreeForAll: boolean;
  authLoading: boolean;
  authError: string | null;
  modeBusy: boolean;
  devices: RegisteredDeviceInfo[];
  devicesLoading: boolean;
  syncing: boolean;
  syncError: string | null;
  syncUiStatus: SyncUserFacingStatus;
  outboxCount: number;
  conflicts: LocalSyncConflictEntry[];
  xpConflicts: XpIntegrityConflictEntry[];
  adClassification: AdBlockClassification | null;
  adChecking: boolean;

  setPremiumModeEnabled: (enabled: boolean) => Promise<void>;
  setAdConsentGranted: (granted: boolean) => void;
  updateSyncConsents: (patch: {
    multiDeviceSyncEnabled?: boolean;
    syncReflections?: boolean;
    syncCoachHistory?: boolean;
  }) => void;
  recheckAds: () => Promise<AdBlockClassification | null>;

  registerAccount: (params: {
    email: string;
    password: string;
    displayName: string;
    handle?: string;
  }) => Promise<void>;
  loginAccount: (params: { email: string; password: string }) => Promise<void>;
  logoutAccount: () => Promise<void>;
  refreshDevices: () => Promise<void>;
  revokeDevice: (deviceId: string) => Promise<void>;
  runSyncNow: () => Promise<SyncRunOutcome | null>;
  resolveConflict: (
    conflictId: string,
    choice: 'keep_local' | 'keep_server',
    customMergedPayload?: Record<string, unknown>,
  ) => Promise<void>;
  acknowledgeXpConflict: (conflictId: string) => Promise<void>;
  exportCloudAccount: () => Promise<CloudAccountExportPayload>;
  deleteCloudAccount: () => Promise<AccountDeletionResponse>;
}

const PremiumContext = createContext<PremiumContextValue | null>(null);

export const PremiumProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { services, data, refreshData, pushToast } = useApp();
  const premiumService = services.premiumService;

  const [localState, setLocalState] = useState<PremiumLocalState>(() => premiumService.getLocalState());
  const [account, setAccount] = useState<AuthenticatedAccount | null>(null);
  const [entitlement, setEntitlement] = useState<ServerEntitlementSnapshot | null>(null);
  const [previewModeFreeForAll, setPreviewModeFreeForAll] = useState(true);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [modeBusy, setModeBusy] = useState(false);

  const [devices, setDevices] = useState<RegisteredDeviceInfo[]>([]);
  const [devicesLoading, setDevicesLoading] = useState(false);

  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine !== false));
  const [outboxCount, setOutboxCount] = useState(() => premiumService.getOutboxCount());
  const [conflicts, setConflicts] = useState<LocalSyncConflictEntry[]>(() => premiumService.getUnresolvedConflicts());
  const [xpConflicts, setXpConflicts] = useState<XpIntegrityConflictEntry[]>(
    () => premiumService.getXpConflicts?.() ?? [],
  );
  const [engineUiStatus, setEngineUiStatus] = useState<SyncUserFacingStatus>(() =>
    premiumService.getSyncUiStatus?.({ authenticated: false, isOnline: true }) ??
    deriveSyncUserFacingStatus({
      premiumModeEnabled: false,
      authenticated: false,
      multiDeviceSyncEnabled: false,
      isOnline: true,
      phase: 'idle',
      deviceRevoked: false,
      accountDeleted: false,
      pendingUploadCount: 0,
      terminalFailureCount: 0,
      conflictCount: 0,
      xpConflictCount: 0,
      lastSyncedAtIso: null,
      attentionMessage: null,
    }),
  );

  const [adClassification, setAdClassification] = useState<AdBlockClassification | null>(null);
  const [adChecking, setAdChecking] = useState(false);

  const bgSyncTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Subscribe to cross-tab local preference synchronization and sync engine status
  useEffect(() => {
    const unsubLocal = premiumService.subscribeLocalState((next) => {
      setLocalState(next);
      setOutboxCount(premiumService.getOutboxCount());
      setConflicts(premiumService.getUnresolvedConflicts());
      setXpConflicts(premiumService.getXpConflicts?.() ?? []);
    });
    const unsubStatus = premiumService.subscribeSyncUiStatus?.((nextStatus) => {
      setEngineUiStatus(nextStatus);
      setOutboxCount(premiumService.getOutboxCount());
      setConflicts(premiumService.getUnresolvedConflicts());
      setXpConflicts(premiumService.getXpConflicts?.() ?? []);
    });
    return () => {
      unsubLocal();
      unsubStatus?.();
    };
  }, [premiumService]);

  const syncUiStatus = useMemo<SyncUserFacingStatus>(() => {
    if (premiumService.getSyncUiStatus) {
      return premiumService.getSyncUiStatus({
        authenticated: Boolean(account),
        isOnline,
      });
    }
    return engineUiStatus;
  }, [premiumService, account, isOnline, localState, syncing, outboxCount, conflicts, xpConflicts, engineUiStatus]);

  // Free Mode Zero-Cloud Guarantee: Only check backend session when Premium Mode is enabled
  const loadSessionAndEntitlement = useCallback(async () => {
    if (!localState.premiumModeEnabled) {
      setAuthLoading(false);
      setAuthError(null);
      return;
    }
    setAuthLoading(true);
    setAuthError(null);
    try {
      const session = await premiumService.checkSession();
      setPreviewModeFreeForAll(session.previewModeFreeForAll);
      setAccount(session.authenticated ? session.user : null);
      if (session.authenticated) {
        const [entRes, devList] = await Promise.all([
          premiumService.getEntitlements().catch(() => null),
          premiumService.listDevices().catch(() => []),
        ]);
        if (entRes?.entitlement) setEntitlement(entRes.entitlement);
        setDevices(devList);
      } else {
        setEntitlement(null);
        setDevices([]);
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to reach Vossan AI account service.');
    } finally {
      setAuthLoading(false);
    }
  }, [localState.premiumModeEnabled, premiumService]);

  useEffect(() => {
    if (localState.premiumModeEnabled) {
      void premiumService.hydrateSyncState?.().then(() => {
        setOutboxCount(premiumService.getOutboxCount());
        setConflicts(premiumService.getUnresolvedConflicts());
        setXpConflicts(premiumService.getXpConflicts?.() ?? []);
      });
      void loadSessionAndEntitlement();
    } else {
      // Stop Premium background timers when disabled; do NOT destroy local data or revoke identity
      if (bgSyncTimerRef.current !== null) {
        window.clearInterval(bgSyncTimerRef.current);
        bgSyncTimerRef.current = null;
      }
      setAdClassification(null);
    }
  }, [localState.premiumModeEnabled, loadSessionAndEntitlement, premiumService]);

  // Single privacy-respecting ad availability probe when Premium Mode is enabled (never in Free Mode)
  const recheckAds = useCallback(async (): Promise<AdBlockClassification | null> => {
    if (!localState.premiumModeEnabled) {
      setAdClassification(null);
      return null;
    }
    setAdChecking(true);
    try {
      const result = await services.adAvailability.probeAvailability({
        consentGranted: localState.adConsentGranted,
      });
      setAdClassification(result);
      return result;
    } finally {
      setAdChecking(false);
    }
  }, [localState.premiumModeEnabled, localState.adConsentGranted, services.adAvailability]);

  useEffect(() => {
    if (localState.premiumModeEnabled && !(entitlement?.hasPremiumEntitlement)) {
      void recheckAds();
    } else {
      setAdClassification(null);
    }
  }, [localState.premiumModeEnabled, localState.adConsentGranted, entitlement?.hasPremiumEntitlement, recheckAds]);

  const experience = useMemo(
    () =>
      evaluatePremiumExperience({
        premiumModeEnabled: localState.premiumModeEnabled,
        hasPremiumEntitlement: Boolean(entitlement?.hasPremiumEntitlement ?? account?.hasPremiumEntitlement ?? false),
        previewModeFreeForAll,
        isAuthenticated: Boolean(account),
        multiDeviceSyncEnabled: localState.multiDeviceSyncEnabled,
        reflectionSyncConsent: localState.syncReflections,
        coachHistorySyncConsent: localState.syncCoachHistory,
        adBlockRestricted: Boolean(adClassification?.shouldRestrictPremiumAdFeatures),
      }),
    [localState, entitlement, account, previewModeFreeForAll, adClassification],
  );

  const runSyncNow = useCallback(async (): Promise<SyncRunOutcome | null> => {
    if (!account || !localState.premiumModeEnabled || !localState.multiDeviceSyncEnabled) {
      return null;
    }
    setSyncing(true);
    setSyncError(null);
    try {
      const outcome = await premiumService.runSyncNow(account, { manualResume: true });
      setLocalState(premiumService.getLocalState());
      setOutboxCount(premiumService.getOutboxCount());
      setConflicts(premiumService.getUnresolvedConflicts());
      setXpConflicts(premiumService.getXpConflicts?.() ?? []);
      if (outcome.haltedReason === 'DEVICE_REVOKED' || outcome.haltedReason === 'ACCOUNT_DELETED') {
        setAccount(null);
        setDevices([]);
      } else {
        await refreshData();
        pushToast({
          title: 'Multi-device sync complete',
          description: `Synced ${outcome.pushedCount} local and ${outcome.pulledCount} cloud updates.`,
          tone: outcome.conflictCount > 0 ? 'info' : 'success',
        });
      }
      return outcome;
    } catch {
      const safeMsg =
        premiumService.getSyncUiStatus?.({ authenticated: Boolean(account), isOnline })?.description ??
        'Sync paused. Your changes remain safely saved on this device.';
      setSyncError(safeMsg);
      setOutboxCount(premiumService.getOutboxCount());
      pushToast({ title: 'Sync paused', description: safeMsg, tone: 'error' });
      return null;
    } finally {
      setSyncing(false);
    }
  }, [
    account,
    isOnline,
    localState.premiumModeEnabled,
    localState.multiDeviceSyncEnabled,
    premiumService,
    refreshData,
    pushToast,
  ]);

  const autoSyncTimerRef = useRef<number | null>(null);
  const syncInFlightRef = useRef(false);

  const runQuietBackgroundSync = useCallback(
    async (activeAccount: AuthenticatedAccount) => {
      if (syncInFlightRef.current || !navigator.onLine) return;
      syncInFlightRef.current = true;
      setSyncing(true);
      try {
        const outcome = await premiumService.runSyncNow(activeAccount);
        setLocalState(premiumService.getLocalState());
        setOutboxCount(premiumService.getOutboxCount());
        setConflicts(premiumService.getUnresolvedConflicts());
        setXpConflicts(premiumService.getXpConflicts?.() ?? []);
        setSyncError(null);
        if (outcome.haltedReason === 'DEVICE_REVOKED' || outcome.haltedReason === 'ACCOUNT_DELETED') {
          setAccount(null);
          setDevices([]);
        } else if (outcome.pulledCount > 0) {
          await refreshData();
        }
      } catch {
        const safeMsg =
          premiumService.getSyncUiStatus?.({ authenticated: true, isOnline })?.description ??
          'Sync paused — changes stay safely saved on this device.';
        setSyncError(safeMsg);
        setOutboxCount(premiumService.getOutboxCount());
      } finally {
        syncInFlightRef.current = false;
        setSyncing(false);
      }
    },
    [isOnline, premiumService, refreshData],
  );

  // Initial & periodic background sync ONLY when Premium Mode + authenticated + explicit multiDeviceSyncEnabled
  useEffect(() => {
    if (bgSyncTimerRef.current !== null) {
      window.clearInterval(bgSyncTimerRef.current);
      bgSyncTimerRef.current = null;
    }
    if (!experience.canRunMultiDeviceSync || !account) {
      return undefined;
    }
    void runQuietBackgroundSync(account);

    bgSyncTimerRef.current = window.setInterval(() => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        void runQuietBackgroundSync(account);
      }
    }, 120_000);

    const handleOnline = () => {
      void runQuietBackgroundSync(account);
    };
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('online', handleOnline);
      if (bgSyncTimerRef.current !== null) {
        window.clearInterval(bgSyncTimerRef.current);
        bgSyncTimerRef.current = null;
      }
    };
  }, [experience.canRunMultiDeviceSync, account, runQuietBackgroundSync]);

  // Debounced auto-sync when local workspace data changes (strictly ONLY when sync is explicitly enabled)
  useEffect(() => {
    if (!experience.canRunMultiDeviceSync || !account || !data) return undefined;
    if (autoSyncTimerRef.current !== null) {
      window.clearTimeout(autoSyncTimerRef.current);
    }
    autoSyncTimerRef.current = window.setTimeout(() => {
      autoSyncTimerRef.current = null;
      if (navigator.onLine) {
        void runQuietBackgroundSync(account);
      }
    }, 2_500);
    return () => {
      if (autoSyncTimerRef.current !== null) {
        window.clearTimeout(autoSyncTimerRef.current);
        autoSyncTimerRef.current = null;
      }
    };
  }, [data, experience.canRunMultiDeviceSync, account, runQuietBackgroundSync]);

  const setPremiumModeEnabled = useCallback(
    async (enabled: boolean) => {
      setModeBusy(true);
      try {
        const next = premiumService.setPremiumModeEnabled(enabled);
        setLocalState(next);
        pushToast({
          title: enabled ? 'Premium Mode enabled (Free Preview)' : 'Returned to Free Local-First Mode',
          description: enabled
            ? 'Premium features are unlocked for preview. Cloud sync remains off until you opt in.'
            : 'All local device data is preserved and Premium background sync is stopped.',
          tone: 'info',
        });
      } finally {
        setModeBusy(false);
      }
    },
    [premiumService, pushToast],
  );

  const setAdConsentGranted = useCallback(
    (granted: boolean) => {
      const next = premiumService.setAdConsentGranted(granted);
      setLocalState(next);
    },
    [premiumService],
  );

  const updateSyncConsents = useCallback(
    (patch: {
      multiDeviceSyncEnabled?: boolean;
      syncReflections?: boolean;
      syncCoachHistory?: boolean;
    }) => {
      const next = premiumService.updateSyncConsents(patch);
      setLocalState(next);
      if (patch.multiDeviceSyncEnabled && account && next.premiumModeEnabled) {
        void premiumService.activateDeviceForSync?.(account).catch(() => {});
      }
    },
    [account, premiumService],
  );

  const registerAccount = useCallback(
    async (params: { email: string; password: string; displayName: string; handle?: string }) => {
      setAuthLoading(true);
      setAuthError(null);
      try {
        const res = await premiumService.registerAccount(params);
        setAccount(res.user);
        setPreviewModeFreeForAll(res.previewModeFreeForAll);
        setLocalState(premiumService.getLocalState());
        const [entRes, devList] = await Promise.all([
          premiumService.getEntitlements().catch(() => null),
          premiumService.listDevices().catch(() => []),
        ]);
        if (entRes?.entitlement) setEntitlement(entRes.entitlement);
        setDevices(devList);
        pushToast({ title: 'Vossan AI account created', description: `Signed in as @${res.user.handle}`, tone: 'success' });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Account registration failed.';
        setAuthError(msg);
        throw err;
      } finally {
        setAuthLoading(false);
      }
    },
    [premiumService, pushToast],
  );

  const loginAccount = useCallback(
    async (params: { email: string; password: string }) => {
      setAuthLoading(true);
      setAuthError(null);
      try {
        const res = await premiumService.loginAccount(params);
        setAccount(res.user);
        setPreviewModeFreeForAll(res.previewModeFreeForAll);
        setLocalState(premiumService.getLocalState());
        const [entRes, devList] = await Promise.all([
          premiumService.getEntitlements().catch(() => null),
          premiumService.listDevices().catch(() => []),
        ]);
        if (entRes?.entitlement) setEntitlement(entRes.entitlement);
        setDevices(devList);
        pushToast({ title: 'Signed in', description: `Welcome back, ${res.user.displayName}`, tone: 'success' });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Sign in failed.';
        setAuthError(msg);
        throw err;
      } finally {
        setAuthLoading(false);
      }
    },
    [premiumService, pushToast],
  );

  const logoutAccount = useCallback(async () => {
    setAuthLoading(true);
    try {
      await premiumService.logoutAccount();
      setAccount(null);
      setEntitlement(null);
      setDevices([]);
      setLocalState(premiumService.getLocalState());
      pushToast({ title: 'Signed out', description: 'Local data remains on this device.', tone: 'info' });
    } finally {
      setAuthLoading(false);
    }
  }, [premiumService, pushToast]);

  const refreshDevices = useCallback(async () => {
    if (!account) return;
    setDevicesLoading(true);
    try {
      setDevices(await premiumService.listDevices());
    } finally {
      setDevicesLoading(false);
    }
  }, [account, premiumService]);

  const revokeDevice = useCallback(
    async (deviceId: string) => {
      await premiumService.revokeDevice(deviceId);
      await refreshDevices();
      pushToast({ title: 'Device revoked', description: 'That device can no longer sync with your account.', tone: 'info' });
    },
    [premiumService, refreshDevices, pushToast],
  );

  const resolveConflict = useCallback(
    async (
      conflictId: string,
      choice: 'keep_local' | 'keep_server',
      customMergedPayload?: Record<string, unknown>,
    ) => {
      if (!account) return;
      const remaining = await premiumService.resolveManualConflict(account, conflictId, choice, customMergedPayload);
      setConflicts(remaining);
      setOutboxCount(premiumService.getOutboxCount());
      await refreshData();
      pushToast({
        title: 'Conflict resolved',
        description: choice === 'keep_local' ? 'Kept your local version and queued sync.' : 'Applied the other device version locally.',
        tone: 'success',
      });
    },
    [account, premiumService, refreshData, pushToast],
  );

  const acknowledgeXpConflict = useCallback(
    async (conflictId: string) => {
      const updated = (await premiumService.acknowledgeXpConflict?.(conflictId)) ?? [];
      setXpConflicts(updated);
    },
    [premiumService],
  );

  const exportCloudAccount = useCallback(async () => {
    return premiumService.exportCloudAccount();
  }, [premiumService]);

  const deleteCloudAccount = useCallback(async () => {
    const receipt = await premiumService.deleteCloudAccount();
    setAccount(null);
    setEntitlement(null);
    setDevices([]);
    setConflicts([]);
    setXpConflicts([]);
    setOutboxCount(0);
    setLocalState(premiumService.getLocalState());
    pushToast({
      title: 'Cloud account deleted',
      description: 'Sessions, devices, and cloud records have been removed. Local device data was kept.',
      tone: 'info',
    });
    return receipt;
  }, [premiumService, pushToast]);

  const value: PremiumContextValue = {
    localState,
    experience,
    account,
    entitlement,
    previewModeFreeForAll,
    authLoading,
    authError,
    modeBusy,
    devices,
    devicesLoading,
    syncing,
    syncError,
    syncUiStatus,
    outboxCount,
    conflicts,
    xpConflicts,
    adClassification,
    adChecking,
    setPremiumModeEnabled,
    setAdConsentGranted,
    updateSyncConsents,
    recheckAds,
    registerAccount,
    loginAccount,
    logoutAccount,
    refreshDevices,
    revokeDevice,
    runSyncNow,
    resolveConflict,
    acknowledgeXpConflict,
    exportCloudAccount,
    deleteCloudAccount,
  };

  return <PremiumContext.Provider value={value}>{children}</PremiumContext.Provider>;
};

export function usePremium(): PremiumContextValue {
  const ctx = useContext(PremiumContext);
  if (!ctx) throw new Error('usePremium must be used within PremiumProvider');
  return ctx;
}
