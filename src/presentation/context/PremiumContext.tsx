import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { E2eeClientStatusSnapshot, PremiumLocalState } from '../../application/ports';
import { buildExportPayload, resolveCloudRestoreSnapshot } from '../../application/dataPortability';
import type { SyncRunOutcome } from '../../application/premiumService';
import type { AdBlockClassification } from '../../domain/adContracts';
import {
  evaluateSensitiveSyncReadiness,
  type E2eeDeviceRecord,
} from '../../domain/e2eeContracts';
import {
  createPremiumAgeOfMajorityDeclaration,
} from '../../domain/eligibility';
import { evaluatePremiumExperience, type EvaluatedPremiumExperience } from '../../domain/entitlements';
import type { TermsAcceptanceProof } from '../../domain/legalConsent';
import type {
  AccountDeletionResponse,
  AuthenticatedAccount,
  AuthenticatedSessionInfo,
  BillingPublicConfig,
  CloudAccountExportPayload,
  CloudBackupMetadata,
  CloudBackupRestorePayload,
  DeviceRevokeResponse,
  EmailDeliveryUiState,
  LocalSyncConflictEntry,
  RegisteredDeviceInfo,
  ServerEntitlementSnapshot,
} from '../../domain/premiumContracts';
import { MAX_CLOUD_BACKUP_BYTES } from '../../domain/premiumContracts';
import {
  deriveSyncUserFacingStatus,
  type SyncUserFacingStatus,
  type XpIntegrityConflictEntry,
} from '../../domain/syncEngineContracts';
import { useApp } from './AppContext';

const ACCOUNT_BROADCAST_CHANNEL = 'vossan-account-state-v1';

function createFallbackE2eeStatus(): E2eeClientStatusSnapshot {
  return {
    loading: false,
    compatibility: null,
    serverState: null,
    localDeviceFingerprint: null,
    localDeviceSas: null,
    deviceKeypairPersisted: false,
    unlockedKeyVersions: [],
    readiness: evaluateSensitiveSyncReadiness({
      webCryptoSupported: false,
      deviceKeypairPersisted: false,
      accountInitialized: false,
      hasRecoveryBlob: false,
      deviceStatus: 'unregistered',
      currentKeyVersion: 0,
      hasCurrentKeyVersionUnlocked: false,
      rotationRequired: false,
    }),
  };
}

/**
 * Converts backend or runtime errors into plain consumer language without
 * exposing internal infrastructure details, error codes, or cryptographic diagnostics.
 */
export function toSafeConsumerMessage(err: unknown, fallback: string): string {
  const code = (err as { code?: string } | null)?.code;
  const status = (err as { status?: number } | null)?.status;

  if (code === 'EMAIL_DELIVERY_NOT_CONFIGURED') {
    return 'Email delivery is not configured in this environment yet.';
  }
  if (code === 'AUTH_REQUIRED' || status === 401) {
    return 'Your session has expired. Please sign in again to continue.';
  }
  if (code === 'DEVICE_REVOKED') {
    return 'This device has been revoked from your account. Your local data remains safe on this device.';
  }
  if (code === 'RATE_LIMITED' || status === 429) {
    return 'Too many attempts in a short time. Please wait a few minutes and try again.';
  }
  if (code === 'E2EE_STATE_CONFLICT') {
    return 'Your encryption key state changed on another device. We refreshed your status — please try again.';
  }
  if (code === 'KEY_ROTATION_REQUIRED') {
    return 'A device was recently revoked. Rotate your encryption key before approving new devices.';
  }
  if (code === 'INVALID_RECOVERY_PROOF') {
    return 'That Recovery Key could not be verified for this account. Please check each character and try again.';
  }
  if (code === 'INVALID_OR_EXPIRED_TOKEN') {
    return 'That code is invalid or has expired. Please request a new one.';
  }
  if (code === 'INVALID_CREDENTIALS') {
    return 'Incorrect email or password. Please check your details and try again.';
  }
  if (code === 'E2EE_ALREADY_INITIALIZED') {
    return 'Encrypted sync is already set up on this account. Approve this device from an existing device or restore with your Recovery Key.';
  }
  if (code === 'D1_NOT_CONFIGURED' || code === 'SYNC_COORDINATOR_UNAVAILABLE' || status === 503) {
    return 'Account services are temporarily unavailable. Your local workspace continues working normally.';
  }
  if (code === 'PREMIUM_AGE_DECLARATION_REQUIRED') {
    return 'Confirm that you have reached the age of majority applicable in your jurisdiction before continuing to checkout. This declaration is not proof of age; Stripe may require additional verification.';
  }

  if (err instanceof Error && err.message) {
    // Strip any accidental technical/infrastructure phrasing
    if (/\b(D1|Durable Object|SQLite|MERIDIAN_DB|UserSyncCoordinatorDO|stack|ECONNREFUSED)\b/i.test(err.message)) {
      return fallback;
    }
    return err.message;
  }
  return fallback;
}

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
  sessions: AuthenticatedSessionInfo[];
  sessionsLoading: boolean;
  emailVerificationState: EmailDeliveryUiState;
  emailVerificationMessage: string | null;
  passwordRecoveryState: EmailDeliveryUiState;
  passwordRecoveryMessage: string | null;
  e2eeStatus: E2eeClientStatusSnapshot;
  e2eeError: string | null;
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
    termsAcceptance: TermsAcceptanceProof;
    birthYear?: number;
    birthMonth?: number;
    guardianConsentAttested?: boolean;
  }) => Promise<void>;
  /**
   * CSRF-protected profile update (display name / bio / badge, health-data sync
   * consent, leaderboard opt-in) via `PremiumService.syncPublicProfileMetadata`.
   * Refreshes the cached `account` state from the server response.
   */
  updateAccountProfile: (patch: {
    displayName?: string;
    publicBio?: string;
    equippedBadgeId?: string | null;
    healthDataSyncConsented?: boolean;
    leaderboardOptedIn?: boolean;
  }) => Promise<void>;
  loginAccount: (params: {
    email: string;
    password: string;
  }) => Promise<void>;
  logoutAccount: () => Promise<void>;
  refreshDevices: () => Promise<void>;
  revokeDevice: (deviceId: string) => Promise<DeviceRevokeResponse | void>;
  refreshSessions: () => Promise<void>;
  revokeAllOtherSessions: () => Promise<number>;
  requestEmailVerification: () => Promise<void>;
  confirmEmailVerification: (token: string) => Promise<void>;
  requestPasswordRecovery: (email: string) => Promise<void>;
  confirmPasswordRecovery: (params: { token: string; newPassword: string }) => Promise<void>;
  resetPasswordRecoveryState: () => void;

  refreshE2eeState: () => Promise<void>;
  prepareE2eeEnrollment: () => Promise<{ recoveryKey: string; deviceFingerprint: string; deviceSas: string }>;
  completeE2eeEnrollment: (params: { recoveryKey: string; userConfirmedSaved: boolean }) => Promise<void>;
  requestE2eeDeviceEnrollment: () => Promise<{ deviceSas: string }>;
  approveE2eePendingDevice: (targetDevice: E2eeDeviceRecord) => Promise<void>;
  recoverE2eeWithRecoveryKey: (recoveryKey: string) => Promise<void>;
  prepareE2eeRotationRecoveryKey: () => string;
  rotateE2eeKeys: (params: { recoveryKey: string; userConfirmedSaved: boolean }) => Promise<void>;

  runSyncNow: () => Promise<SyncRunOutcome | null>;
  resolveConflict: (
    conflictId: string,
    choice: 'keep_local' | 'keep_server',
    customMergedPayload?: Record<string, unknown>,
  ) => Promise<void>;
  acknowledgeXpConflict: (conflictId: string) => Promise<void>;
  exportCloudAccount: () => Promise<CloudAccountExportPayload>;
  deleteCloudAccount: () => Promise<AccountDeletionResponse>;

  billingConfig: BillingPublicConfig | null;
  billingBusy: boolean;
  cloudBackups: CloudBackupMetadata[];
  backupsLoading: boolean;
  refreshBillingConfig: () => Promise<BillingPublicConfig | null>;
  startBillingCheckout: () => Promise<void>;
  openBillingPortal: () => Promise<void>;
  refreshCloudBackups: () => Promise<CloudBackupMetadata[]>;
  createCloudBackup: (params?: { backupType?: 'initial' | 'incremental'; parentBackupId?: string | null }) => Promise<CloudBackupMetadata>;
  previewCloudBackup: (backupId: string) => Promise<CloudBackupMetadata & { integrityVerified: boolean }>;
  restoreCloudBackup: (backupId: string) => Promise<CloudBackupRestorePayload>;
  deleteCloudBackup: (backupId: string) => Promise<void>;
}

const PremiumContext = createContext<PremiumContextValue | null>(null);

export const PremiumProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { services, data, refreshData, pushToast } = useApp();
  const premiumService = services.premiumService;
  const e2eeService = services.e2eeService;

  const [localState, setLocalState] = useState<PremiumLocalState>(() => premiumService.getLocalState());
  const [account, setAccount] = useState<AuthenticatedAccount | null>(null);
  const [entitlement, setEntitlement] = useState<ServerEntitlementSnapshot | null>(null);
  const [billingConfig, setBillingConfig] = useState<BillingPublicConfig | null>(null);
  const [billingBusy, setBillingBusy] = useState(false);
  const [cloudBackups, setCloudBackups] = useState<CloudBackupMetadata[]>([]);
  const [backupsLoading, setBackupsLoading] = useState(false);
  const [previewModeFreeForAll, setPreviewModeFreeForAll] = useState(true);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [modeBusy, setModeBusy] = useState(false);

  const [devices, setDevices] = useState<RegisteredDeviceInfo[]>([]);
  const [devicesLoading, setDevicesLoading] = useState(false);
  const [sessions, setSessions] = useState<AuthenticatedSessionInfo[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(false);

  const [emailVerificationState, setEmailVerificationState] = useState<EmailDeliveryUiState>('idle');
  const [emailVerificationMessage, setEmailVerificationMessage] = useState<string | null>(null);
  const [passwordRecoveryState, setPasswordRecoveryState] = useState<EmailDeliveryUiState>('idle');
  const [passwordRecoveryMessage, setPasswordRecoveryMessage] = useState<string | null>(null);

  const [e2eeStatus, setE2eeStatus] = useState<E2eeClientStatusSnapshot>(
    () => e2eeService?.getStatus() ?? createFallbackE2eeStatus(),
  );
  const [e2eeError, setE2eeError] = useState<string | null>(null);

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
  const accountChannelRef = useRef<BroadcastChannel | null>(null);

  const broadcastAccountChange = useCallback((reason: string) => {
    try {
      accountChannelRef.current?.postMessage({ type: 'ACCOUNT_STATE_CHANGED', reason, at: Date.now() });
    } catch {
      // ignore channel closed errors
    }
  }, []);

  const handleAuthExpiration = useCallback(
    (err: unknown): boolean => {
      const code = (err as { code?: string } | null)?.code;
      const status = (err as { status?: number } | null)?.status;
      if (status === 401 || code === 'AUTH_REQUIRED' || code === 'DEVICE_REVOKED' || code === 'ACCOUNT_DELETED') {
        setAccount(null);
        setEntitlement(null);
        setDevices([]);
        setSessions([]);
        void e2eeService?.clearInMemoryState();
        setAuthError(toSafeConsumerMessage(err, 'Your session expired. Please sign in again.'));
        return true;
      }
      return false;
    },
    [e2eeService],
  );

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

  // Subscribe to local preference sync, sync engine status, and E2EE status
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
    const unsubE2ee = e2eeService?.subscribe((nextE2ee) => {
      setE2eeStatus(nextE2ee);
    });
    return () => {
      unsubLocal();
      unsubStatus?.();
      unsubE2ee?.();
    };
  }, [premiumService, e2eeService]);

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
      if (session.authenticated && session.user) {
        setEmailVerificationState(session.user.emailVerifiedAtIso ? 'verified' : 'idle');
        const activeDeviceId = session.deviceId || premiumService.getLocalState().deviceId;
        const [entRes, devList, sessList] = await Promise.all([
          premiumService.getEntitlements().catch(() => null),
          premiumService.listDevices().catch(() => []),
          premiumService.listSessions?.().catch(() => []) ?? Promise.resolve([]),
        ]);
        if (entRes?.entitlement) setEntitlement(entRes.entitlement);
        setDevices(devList);
        setSessions(sessList);
        if (e2eeService) {
          await e2eeService.refreshState(session.user, activeDeviceId).catch((err) => {
            setE2eeError(toSafeConsumerMessage(err, 'Unable to load encryption status right now.'));
          });
        }
      } else {
        setEntitlement(null);
        setDevices([]);
        setSessions([]);
        setEmailVerificationState('idle');
        await e2eeService?.clearInMemoryState();
      }
    } catch (err) {
      setAuthError(toSafeConsumerMessage(err, 'Unable to reach Vossan AI account service right now.'));
    } finally {
      setAuthLoading(false);
    }
  }, [localState.premiumModeEnabled, premiumService, e2eeService]);

  // Cross-tab account state consistency via BroadcastChannel
  useEffect(() => {
    if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') return undefined;
    try {
      const ch = new BroadcastChannel(ACCOUNT_BROADCAST_CHANNEL);
      accountChannelRef.current = ch;
      ch.onmessage = () => {
        if (premiumService.getLocalState().premiumModeEnabled) {
          void loadSessionAndEntitlement();
        }
      };
      return () => {
        ch.close();
        accountChannelRef.current = null;
      };
    } catch {
      return undefined;
    }
  }, [loadSessionAndEntitlement, premiumService]);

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
      void e2eeService?.clearInMemoryState();
    }
  }, [localState.premiumModeEnabled, loadSessionAndEntitlement, premiumService, e2eeService]);

  const hasPaidEntitlement = Boolean(
    entitlement?.hasPremiumEntitlement ?? account?.hasPremiumEntitlement ?? false,
  );

  // Single privacy-respecting ad availability probe when Premium Mode is enabled (never in Free Mode or Paid Premium)
  const recheckAds = useCallback(async (): Promise<AdBlockClassification | null> => {
    if (!services.ads.enabled || !localState.premiumModeEnabled || hasPaidEntitlement) {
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
  }, [
    services.ads.enabled,
    localState.premiumModeEnabled,
    hasPaidEntitlement,
    localState.adConsentGranted,
    services.adAvailability,
  ]);

  useEffect(() => {
    if (services.ads.enabled && localState.premiumModeEnabled && !hasPaidEntitlement) {
      void recheckAds();
    } else {
      setAdClassification(null);
    }
  }, [
    services.ads.enabled,
    localState.premiumModeEnabled,
    localState.adConsentGranted,
    hasPaidEntitlement,
    recheckAds,
  ]);

  const sensitiveReady = Boolean(e2eeStatus.readiness.ready && (premiumService.isSensitiveSyncReady?.() ?? false));

  const experience = useMemo(
    () =>
      evaluatePremiumExperience({
        premiumModeEnabled: localState.premiumModeEnabled,
        hasPremiumEntitlement: hasPaidEntitlement,
        previewModeFreeForAll,
        isAuthenticated: Boolean(account),
        multiDeviceSyncEnabled: localState.multiDeviceSyncEnabled,
        reflectionSyncConsent: sensitiveReady && localState.syncReflections,
        coachHistorySyncConsent: sensitiveReady && localState.syncCoachHistory,
        adBlockRestricted: Boolean(adClassification?.shouldRestrictPremiumAdFeatures),
      }),
    [localState, hasPaidEntitlement, account, previewModeFreeForAll, adClassification, sensitiveReady],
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
        setSessions([]);
        await e2eeService?.clearInMemoryState();
        broadcastAccountChange(outcome.haltedReason);
      } else {
        await refreshData();
        pushToast({
          title: 'Multi-device sync complete',
          description: `Synced ${outcome.pushedCount} local and ${outcome.pulledCount} cloud updates.`,
          tone: outcome.conflictCount > 0 ? 'info' : 'success',
        });
      }
      return outcome;
    } catch (err) {
      handleAuthExpiration(err);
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
    e2eeService,
    refreshData,
    pushToast,
    broadcastAccountChange,
    handleAuthExpiration,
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
          setSessions([]);
          await e2eeService?.clearInMemoryState();
          broadcastAccountChange(outcome.haltedReason);
        } else if (outcome.pulledCount > 0) {
          await refreshData();
        }
      } catch (err) {
        handleAuthExpiration(err);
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
    [isOnline, premiumService, e2eeService, refreshData, broadcastAccountChange, handleAuthExpiration],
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
        broadcastAccountChange(enabled ? 'premium_enabled' : 'premium_disabled');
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
    [premiumService, pushToast, broadcastAccountChange],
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
        void premiumService.activateDeviceForSync?.(account).catch((err) => {
          handleAuthExpiration(err);
        });
      }
    },
    [account, premiumService, handleAuthExpiration],
  );

  const registerAccount = useCallback(
    async (params: {
      email: string;
      password: string;
      displayName: string;
      handle?: string;
      termsAcceptance: TermsAcceptanceProof;
      birthYear?: number;
      birthMonth?: number;
      guardianConsentAttested?: boolean;
    }) => {
      setAuthLoading(true);
      setAuthError(null);
      try {
        const res = await premiumService.registerAccount({
          ...params,
        });
        setAccount(res.user);
        setPreviewModeFreeForAll(res.previewModeFreeForAll);
        setLocalState(premiumService.getLocalState());
        setEmailVerificationState(res.user.emailVerifiedAtIso ? 'verified' : 'idle');
        const [entRes, devList, sessList] = await Promise.all([
          premiumService.getEntitlements().catch(() => null),
          premiumService.listDevices().catch(() => []),
          premiumService.listSessions?.().catch(() => []) ?? Promise.resolve([]),
        ]);
        if (entRes?.entitlement) setEntitlement(entRes.entitlement);
        setDevices(devList);
        setSessions(sessList);
        if (e2eeService) {
          await e2eeService.refreshState(res.user, res.deviceId).catch(() => {});
        }
        broadcastAccountChange('registered');
        pushToast({ title: 'Vossan AI account created', description: `Signed in as @${res.user.handle}`, tone: 'success' });
      } catch (err) {
        const msg = toSafeConsumerMessage(err, 'Account registration could not be completed. Please check your details.');
        setAuthError(msg);
        throw new Error(msg);
      } finally {
        setAuthLoading(false);
      }
    },
    [
      premiumService,
      e2eeService,
      pushToast,
      broadcastAccountChange,
    ],
  );

  const updateAccountProfile = useCallback(
    async (patch: {
      displayName?: string;
      publicBio?: string;
      equippedBadgeId?: string | null;
      healthDataSyncConsented?: boolean;
      leaderboardOptedIn?: boolean;
    }) => {
      setAuthLoading(true);
      setAuthError(null);
      try {
        const updated = await premiumService.syncPublicProfileMetadata(patch);
        setAccount(updated);
      } catch (err) {
        const msg = toSafeConsumerMessage(err, 'Profile update could not be completed. Please try again.');
        setAuthError(msg);
        throw new Error(msg);
      } finally {
        setAuthLoading(false);
      }
    },
    [premiumService],
  );

  const loginAccount = useCallback(
    async (params: {
      email: string;
      password: string;
    }) => {
      setAuthLoading(true);
      setAuthError(null);
      try {
        const res = await premiumService.loginAccount({
          ...params,
        });
        setAccount(res.user);
        setPreviewModeFreeForAll(res.previewModeFreeForAll);
        setLocalState(premiumService.getLocalState());
        setEmailVerificationState(res.user.emailVerifiedAtIso ? 'verified' : 'idle');
        const [entRes, devList, sessList] = await Promise.all([
          premiumService.getEntitlements().catch(() => null),
          premiumService.listDevices().catch(() => []),
          premiumService.listSessions?.().catch(() => []) ?? Promise.resolve([]),
        ]);
        if (entRes?.entitlement) setEntitlement(entRes.entitlement);
        setDevices(devList);
        setSessions(sessList);
        if (e2eeService) {
          await e2eeService.refreshState(res.user, res.deviceId).catch(() => {});
        }
        broadcastAccountChange('logged_in');
        pushToast({ title: 'Signed in', description: `Welcome back, ${res.user.displayName}`, tone: 'success' });
      } catch (err) {
        const msg = toSafeConsumerMessage(err, 'Sign in failed. Please check your email and password.');
        setAuthError(msg);
        throw new Error(msg);
      } finally {
        setAuthLoading(false);
      }
    },
    [
      premiumService,
      e2eeService,
      pushToast,
      broadcastAccountChange,
    ],
  );

  const logoutAccount = useCallback(async () => {
    setAuthLoading(true);
    try {
      await premiumService.logoutAccount();
      setAccount(null);
      setEntitlement(null);
      setDevices([]);
      setSessions([]);
      setEmailVerificationState('idle');
      setEmailVerificationMessage(null);
      setE2eeError(null);
      await e2eeService?.clearInMemoryState();
      await services.pwaLifecycle?.purgeNonStaticCachesOnLogout();
      setLocalState(premiumService.getLocalState());
      broadcastAccountChange('logged_out');
      pushToast({ title: 'Signed out', description: 'Local data remains on this device.', tone: 'info' });
    } finally {
      setAuthLoading(false);
    }
  }, [premiumService, e2eeService, services.pwaLifecycle, pushToast, broadcastAccountChange]);

  const refreshDevices = useCallback(async () => {
    if (!account) return;
    setDevicesLoading(true);
    try {
      setDevices(await premiumService.listDevices());
    } catch (err) {
      handleAuthExpiration(err);
    } finally {
      setDevicesLoading(false);
    }
  }, [account, premiumService, handleAuthExpiration]);

  const refreshSessions = useCallback(async () => {
    if (!account || !premiumService.listSessions) return;
    setSessionsLoading(true);
    try {
      setSessions(await premiumService.listSessions());
    } catch (err) {
      handleAuthExpiration(err);
    } finally {
      setSessionsLoading(false);
    }
  }, [account, premiumService, handleAuthExpiration]);

  const revokeAllOtherSessions = useCallback(async (): Promise<number> => {
    if (!account || !premiumService.revokeAllOtherSessions) return 0;
    setSessionsLoading(true);
    try {
      const res = await premiumService.revokeAllOtherSessions();
      await refreshSessions();
      broadcastAccountChange('sessions_revoked_all');
      pushToast({
        title: 'Other sessions signed out',
        description:
          res.revokedOtherSessions > 0
            ? `Signed out ${res.revokedOtherSessions} other active session${res.revokedOtherSessions === 1 ? '' : 's'}.`
            : 'No other active sessions were signed in.',
        tone: 'info',
      });
      return res.revokedOtherSessions;
    } catch (err) {
      handleAuthExpiration(err);
      const msg = toSafeConsumerMessage(err, 'Unable to sign out other sessions right now.');
      pushToast({ title: 'Session update failed', description: msg, tone: 'error' });
      throw new Error(msg);
    } finally {
      setSessionsLoading(false);
    }
  }, [account, premiumService, refreshSessions, broadcastAccountChange, pushToast, handleAuthExpiration]);

  const revokeDevice = useCallback(
    async (deviceId: string): Promise<DeviceRevokeResponse | void> => {
      try {
        const res = await premiumService.revokeDevice(deviceId);
        const isSelf = premiumService.getLocalState().deviceId === deviceId;
        if (isSelf) {
          setAccount(null);
          setDevices([]);
          setSessions([]);
          await e2eeService?.clearInMemoryState({ deleteLocalDeviceKey: true, deviceId });
          broadcastAccountChange('self_device_revoked');
          pushToast({
            title: 'This device was disconnected',
            description: 'Your local data remains safe on this device.',
            tone: 'info',
          });
        } else {
          await Promise.all([refreshDevices(), refreshSessions()]);
          if (account && e2eeService) {
            await e2eeService.refreshState(account, premiumService.getLocalState().deviceId).catch(() => {});
          }
          broadcastAccountChange('device_revoked');
          pushToast({
            title: 'Device revoked',
            description: res?.rotationRequired
              ? 'That device can no longer sync. Rotate your encryption key next to protect future updates.'
              : 'That device can no longer sync with your account.',
            tone: 'info',
          });
        }
        return res;
      } catch (err) {
        handleAuthExpiration(err);
        const msg = toSafeConsumerMessage(err, 'Could not revoke that device right now.');
        pushToast({ title: 'Device revocation failed', description: msg, tone: 'error' });
        throw new Error(msg);
      }
    },
    [account, premiumService, e2eeService, refreshDevices, refreshSessions, broadcastAccountChange, pushToast, handleAuthExpiration],
  );

  const requestEmailVerification = useCallback(async () => {
    if (!account || !premiumService.requestEmailVerification) return;
    setEmailVerificationState('pending');
    setEmailVerificationMessage(null);
    try {
      await premiumService.requestEmailVerification(account.email);
      setEmailVerificationState('requested');
      setEmailVerificationMessage('Verification email sent. Check your inbox and enter the verification code below.');
      pushToast({ title: 'Verification email requested', tone: 'success' });
    } catch (err) {
      const code = (err as { code?: string } | null)?.code;
      if (code === 'EMAIL_DELIVERY_NOT_CONFIGURED') {
        setEmailVerificationState('unavailable');
        setEmailVerificationMessage(
          'Email delivery is not configured in this environment yet. Verification emails will be available once an email provider is connected.',
        );
      } else {
        setEmailVerificationState('idle');
        setEmailVerificationMessage(toSafeConsumerMessage(err, 'Could not request a verification email right now.'));
      }
    }
  }, [account, premiumService, pushToast]);

  const confirmEmailVerification = useCallback(
    async (token: string) => {
      if (!premiumService.confirmEmailVerification) return;
      setEmailVerificationState('pending');
      setEmailVerificationMessage(null);
      try {
        await premiumService.confirmEmailVerification(token);
        setEmailVerificationState('verified');
        setEmailVerificationMessage('Your email address is verified.');
        await loadSessionAndEntitlement();
        pushToast({ title: 'Email verified', tone: 'success' });
      } catch (err) {
        setEmailVerificationState('requested');
        setEmailVerificationMessage(toSafeConsumerMessage(err, 'That verification code is invalid or expired.'));
        throw new Error(toSafeConsumerMessage(err, 'That verification code is invalid or expired.'));
      }
    },
    [premiumService, loadSessionAndEntitlement, pushToast],
  );

  const requestPasswordRecovery = useCallback(
    async (emailAddr: string) => {
      if (!premiumService.requestPasswordRecovery) return;
      setPasswordRecoveryState('pending');
      setPasswordRecoveryMessage(null);
      try {
        await premiumService.requestPasswordRecovery(emailAddr);
        setPasswordRecoveryState('recovery_requested');
        setPasswordRecoveryMessage(
          'If an account exists for that email, a password recovery message has been sent. Enter the code below with your new password.',
        );
      } catch (err) {
        const code = (err as { code?: string } | null)?.code;
        if (code === 'EMAIL_DELIVERY_NOT_CONFIGURED') {
          setPasswordRecoveryState('unavailable');
          setPasswordRecoveryMessage(
            'Password recovery emails are unavailable because email delivery is not configured in this environment yet.',
          );
        } else {
          setPasswordRecoveryState('idle');
          setPasswordRecoveryMessage(toSafeConsumerMessage(err, 'Unable to start password recovery right now.'));
        }
      }
    },
    [premiumService],
  );

  const confirmPasswordRecovery = useCallback(
    async (params: { token: string; newPassword: string }) => {
      if (!premiumService.confirmPasswordRecovery) return;
      setPasswordRecoveryState('pending');
      setPasswordRecoveryMessage(null);
      try {
        await premiumService.confirmPasswordRecovery(params);
        setPasswordRecoveryState('verified');
        setPasswordRecoveryMessage('Password updated. All previous sessions were signed out — you can sign in now.');
        pushToast({ title: 'Password updated', description: 'Please sign in with your new password.', tone: 'success' });
      } catch (err) {
        const msg = toSafeConsumerMessage(err, 'Could not reset password. Check your recovery code and try again.');
        setPasswordRecoveryState('recovery_requested');
        setPasswordRecoveryMessage(msg);
        throw new Error(msg);
      }
    },
    [premiumService, pushToast],
  );

  const resetPasswordRecoveryState = useCallback(() => {
    setPasswordRecoveryState('idle');
    setPasswordRecoveryMessage(null);
  }, []);

  /* ------------------------- E2EE Enrollment, Approval, Recovery & Rotation ------------------------- */

  const refreshE2eeState = useCallback(async () => {
    if (!account || !e2eeService) return;
    setE2eeError(null);
    try {
      await e2eeService.refreshState(account, premiumService.getLocalState().deviceId);
    } catch (err) {
      if (!handleAuthExpiration(err)) {
        setE2eeError(toSafeConsumerMessage(err, 'Unable to refresh encryption status right now.'));
      }
    }
  }, [account, e2eeService, premiumService, handleAuthExpiration]);

  const prepareE2eeEnrollment = useCallback(async () => {
    if (!account || !e2eeService) {
      throw new Error('Sign in to set up encrypted sync.');
    }
    setE2eeError(null);
    return e2eeService.prepareInitialEnrollment(account, premiumService.getLocalState().deviceId);
  }, [account, e2eeService, premiumService]);

  const completeE2eeEnrollment = useCallback(
    async (params: { recoveryKey: string; userConfirmedSaved: boolean }) => {
      if (!account || !e2eeService) throw new Error('Sign in to finish encrypted sync setup.');
      setE2eeError(null);
      try {
        await e2eeService.completeInitialEnrollment({
          account,
          deviceId: premiumService.getLocalState().deviceId,
          recoveryKey: params.recoveryKey,
          userConfirmedSaved: params.userConfirmedSaved,
        });
        broadcastAccountChange('e2ee_enrolled');
        pushToast({
          title: 'Encrypted sync enabled',
          description: 'This device is now authorized for end-to-end encrypted sync.',
          tone: 'success',
        });
      } catch (err) {
        const msg = toSafeConsumerMessage(err, 'Could not complete encrypted sync setup.');
        setE2eeError(msg);
        throw new Error(msg);
      }
    },
    [account, e2eeService, premiumService, broadcastAccountChange, pushToast],
  );

  const requestE2eeDeviceEnrollment = useCallback(async () => {
    if (!account || !e2eeService) throw new Error('Sign in to request device approval.');
    setE2eeError(null);
    try {
      const res = await e2eeService.requestDeviceEnrollment(account, premiumService.getLocalState().deviceId);
      broadcastAccountChange('e2ee_enrollment_requested');
      pushToast({
        title: 'Approval requested',
        description: 'Verify the short code on an already authorized device to finish setup.',
        tone: 'info',
      });
      return { deviceSas: res.deviceSas };
    } catch (err) {
      const msg = toSafeConsumerMessage(err, 'Could not request approval for this device.');
      setE2eeError(msg);
      throw new Error(msg);
    }
  }, [account, e2eeService, premiumService, broadcastAccountChange, pushToast]);

  const approveE2eePendingDevice = useCallback(
    async (targetDevice: E2eeDeviceRecord) => {
      if (!account || !e2eeService) throw new Error('Sign in to approve devices.');
      setE2eeError(null);
      try {
        await e2eeService.approvePendingDevice({
          account,
          approverDeviceId: premiumService.getLocalState().deviceId,
          targetDevice,
        });
        broadcastAccountChange('e2ee_device_approved');
        pushToast({
          title: 'Device approved',
          description: 'That device can now decrypt your end-to-end encrypted sync data.',
          tone: 'success',
        });
      } catch (err) {
        const msg = toSafeConsumerMessage(err, 'Could not approve that device right now.');
        setE2eeError(msg);
        throw new Error(msg);
      }
    },
    [account, e2eeService, premiumService, broadcastAccountChange, pushToast],
  );

  const recoverE2eeWithRecoveryKey = useCallback(
    async (recoveryKey: string) => {
      if (!account || !e2eeService) throw new Error('Sign in to recover encrypted sync.');
      setE2eeError(null);
      try {
        await e2eeService.recoverWithRecoveryKey({
          account,
          deviceId: premiumService.getLocalState().deviceId,
          recoveryKey,
        });
        broadcastAccountChange('e2ee_recovered');
        pushToast({
          title: 'Encrypted sync restored',
          description: 'This device is now authorized using your Recovery Key.',
          tone: 'success',
        });
      } catch (err) {
        const msg = toSafeConsumerMessage(err, 'Recovery could not be completed. Please check your Recovery Key.');
        setE2eeError(msg);
        throw new Error(msg);
      }
    },
    [account, e2eeService, premiumService, broadcastAccountChange, pushToast],
  );

  const prepareE2eeRotationRecoveryKey = useCallback(() => {
    if (!e2eeService) throw new Error('Encryption service is unavailable.');
    return e2eeService.prepareKeyRotationRecoveryKey();
  }, [e2eeService]);

  const rotateE2eeKeys = useCallback(
    async (params: { recoveryKey: string; userConfirmedSaved: boolean }) => {
      if (!account || !e2eeService) throw new Error('Sign in to rotate encryption keys.');
      setE2eeError(null);
      try {
        await e2eeService.rotateAccountKeys({
          account,
          actorDeviceId: premiumService.getLocalState().deviceId,
          recoveryKey: params.recoveryKey,
          userConfirmedSaved: params.userConfirmedSaved,
        });
        broadcastAccountChange('e2ee_rotated');
        pushToast({
          title: 'Encryption key rotated',
          description: 'Active devices now use the updated key version.',
          tone: 'success',
        });
      } catch (err) {
        const msg = toSafeConsumerMessage(err, 'Could not rotate the encryption key right now.');
        setE2eeError(msg);
        throw new Error(msg);
      }
    },
    [account, e2eeService, premiumService, broadcastAccountChange, pushToast],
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

  const refreshBillingConfig = useCallback(async () => {
    if (!localState.premiumModeEnabled || !premiumService.getBillingConfig) return null;
    try {
      const cfg = await premiumService.getBillingConfig();
      setBillingConfig(cfg);
      return cfg;
    } catch {
      return null;
    }
  }, [localState.premiumModeEnabled, premiumService]);

  const refreshCloudBackups = useCallback(async () => {
    if (!localState.premiumModeEnabled || !account || !premiumService.listCloudBackups) {
      setCloudBackups([]);
      return [];
    }
    setBackupsLoading(true);
    try {
      const list = await premiumService.listCloudBackups(20);
      setCloudBackups(list);
      return list;
    } catch {
      return [];
    } finally {
      setBackupsLoading(false);
    }
  }, [localState.premiumModeEnabled, account, premiumService]);

  useEffect(() => {
    if (!localState.premiumModeEnabled) {
      setBillingConfig(null);
      setCloudBackups([]);
      return;
    }
    void refreshBillingConfig();
  }, [localState.premiumModeEnabled, refreshBillingConfig]);

  useEffect(() => {
    if (!localState.premiumModeEnabled || !account) {
      setCloudBackups([]);
      return;
    }
    void refreshCloudBackups();
  }, [localState.premiumModeEnabled, account, refreshCloudBackups]);

  const startBillingCheckout = useCallback(async () => {
    if (!premiumService.createBillingCheckout) return;
    setBillingBusy(true);
    try {
      const returnUrl = typeof window !== 'undefined' ? `${window.location.origin}/profile` : undefined;
      const res = await premiumService.createBillingCheckout({
        ...(returnUrl ? { returnUrl } : {}),
        premiumAgeDeclaration: createPremiumAgeOfMajorityDeclaration(),
      });
      if (typeof window !== 'undefined' && res.checkoutUrl) {
        window.location.assign(res.checkoutUrl);
      }
    } catch (err) {
      pushToast({
        title: 'Unable to start checkout',
        description: toSafeConsumerMessage(err, 'Paid Premium checkout is currently unavailable.'),
        tone: 'error',
      });
    } finally {
      setBillingBusy(false);
    }
  }, [premiumService, pushToast]);

  const openBillingPortal = useCallback(async () => {
    if (!premiumService.createBillingPortal) return;
    setBillingBusy(true);
    try {
      const returnUrl = typeof window !== 'undefined' ? `${window.location.origin}/profile` : undefined;
      const res = await premiumService.createBillingPortal(returnUrl);
      if (typeof window !== 'undefined' && res.portalUrl) {
        window.location.assign(res.portalUrl);
      }
    } catch (err) {
      pushToast({
        title: 'Unable to open billing portal',
        description: toSafeConsumerMessage(err, 'Billing management is currently unavailable.'),
        tone: 'error',
      });
    } finally {
      setBillingBusy(false);
    }
  }, [premiumService, pushToast]);

  const createCloudBackup = useCallback(
    async (params?: { backupType?: 'initial' | 'incremental'; parentBackupId?: string | null }) => {
      if (!premiumService.createCloudBackup) {
        throw new Error('Cloud backup is not available.');
      }
      if (!data) {
        throw new Error('Local workspace data is still loading. Try again in a moment.');
      }
      // Export through the sanitizer so credential-like fields can never reach
      // cloud storage, and keep the versioned envelope for restore validation.
      const exportPayload = buildExportPayload(data);
      const serialized = JSON.stringify(exportPayload);
      const byteSize = new TextEncoder().encode(serialized).byteLength;
      if (byteSize > MAX_CLOUD_BACKUP_BYTES) {
        throw new Error(
          `Backup is ${Math.ceil(byteSize / 1024)} KB, above the ${Math.floor(
            MAX_CLOUD_BACKUP_BYTES / 1024,
          )} KB cloud limit. Export a local JSON backup or remove large AI history.`,
        );
      }
      const backupType = params?.backupType ?? (cloudBackups.length > 0 ? 'incremental' : 'initial');
      const parentBackupId =
        backupType === 'incremental'
          ? (params?.parentBackupId ?? cloudBackups[0]?.backupId ?? null)
          : null;
      const created = await premiumService.createCloudBackup({
        backupType,
        parentBackupId,
        schemaVersion: exportPayload.schemaVersion,
        encrypted: false,
        payload: exportPayload as unknown as Record<string, unknown>,
      });
      await refreshCloudBackups();
      pushToast({
        title: 'Cloud backup created',
        description: `Backup v${created.backupVersion} saved (${Math.max(1, Math.round(created.byteSize / 1024))} KB).`,
        tone: 'success',
      });
      return created;
    },
    [premiumService, data, cloudBackups, refreshCloudBackups, pushToast],
  );

  const previewCloudBackup = useCallback(
    async (backupId: string) => {
      if (!premiumService.getCloudBackup) {
        throw new Error('Cloud backup preview is not available.');
      }
      return (await premiumService.getCloudBackup(backupId, { preview: true })) as CloudBackupMetadata & {
        integrityVerified: boolean;
      };
    },
    [premiumService],
  );

  const restoreCloudBackup = useCallback(
    async (backupId: string) => {
      if (!premiumService.getCloudBackup) {
        throw new Error('Cloud backup restore is not available.');
      }
      const restored = (await premiumService.getCloudBackup(backupId, { preview: false })) as CloudBackupRestorePayload;
      if (!data) {
        throw new Error('Local workspace data is still loading. Try again in a moment.');
      }
      // Validate the verified payload completely before the atomic replace.
      const snapshot = resolveCloudRestoreSnapshot(restored.payload, data);
      await services.repository.replaceAllData(snapshot);
      await services.xpService.reconcileSessions();
      await refreshData();
      pushToast({
        title: 'Cloud backup restored',
        description: `Backup v${restored.backupVersion} restored successfully (${Object.keys(restored.entityCounts).length} collections).`,
        tone: 'success',
      });
      return restored;
    },
    [premiumService, data, services, refreshData, pushToast],
  );

  const deleteCloudBackup = useCallback(
    async (backupId: string) => {
      if (!premiumService.deleteCloudBackup) return;
      await premiumService.deleteCloudBackup(backupId);
      await refreshCloudBackups();
      pushToast({
        title: 'Cloud backup deleted',
        description: 'The selected cloud backup was removed.',
        tone: 'info',
      });
    },
    [premiumService, refreshCloudBackups, pushToast],
  );

  const deleteCloudAccount = useCallback(async () => {
    const receipt = await premiumService.deleteCloudAccount();
    setAccount(null);
    setEntitlement(null);
    setDevices([]);
    setSessions([]);
    setConflicts([]);
    setXpConflicts([]);
    setOutboxCount(0);
    setEmailVerificationState('idle');
    setEmailVerificationMessage(null);
    await e2eeService?.clearInMemoryState({ deleteLocalDeviceKey: true });
    await services.pwaLifecycle?.purgeNonStaticCachesOnLogout();
    setLocalState(premiumService.getLocalState());
    broadcastAccountChange('account_deleted');
    pushToast({
      title: 'Cloud account deleted',
      description: 'Sessions, devices, and cloud records have been removed. Local device data was kept.',
      tone: 'info',
    });
    return receipt;
  }, [premiumService, e2eeService, services.pwaLifecycle, pushToast, broadcastAccountChange]);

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
    sessions,
    sessionsLoading,
    emailVerificationState,
    emailVerificationMessage,
    passwordRecoveryState,
    passwordRecoveryMessage,
    e2eeStatus,
    e2eeError,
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
    updateAccountProfile,
    loginAccount,
    logoutAccount,
    refreshDevices,
    revokeDevice,
    refreshSessions,
    revokeAllOtherSessions,
    requestEmailVerification,
    confirmEmailVerification,
    requestPasswordRecovery,
    confirmPasswordRecovery,
    resetPasswordRecoveryState,
    refreshE2eeState,
    prepareE2eeEnrollment,
    completeE2eeEnrollment,
    requestE2eeDeviceEnrollment,
    approveE2eePendingDevice,
    recoverE2eeWithRecoveryKey,
    prepareE2eeRotationRecoveryKey,
    rotateE2eeKeys,
    runSyncNow,
    resolveConflict,
    acknowledgeXpConflict,
    exportCloudAccount,
    deleteCloudAccount,
    billingConfig,
    billingBusy,
    cloudBackups,
    backupsLoading,
    refreshBillingConfig,
    startBillingCheckout,
    openBillingPortal,
    refreshCloudBackups,
    createCloudBackup,
    previewCloudBackup,
    restoreCloudBackup,
    deleteCloudBackup,
  };

  return <PremiumContext.Provider value={value}>{children}</PremiumContext.Provider>;
};

export function usePremium(): PremiumContextValue {
  const ctx = useContext(PremiumContext);
  if (!ctx) throw new Error('usePremium must be used within PremiumProvider');
  return ctx;
}
