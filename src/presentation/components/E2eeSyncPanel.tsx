import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  KeyRound,
  Lock,
  RefreshCw,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { formatShortAuthString, type E2eeDeviceRecord } from '../../domain/e2eeContracts';
import { useApp } from '../context/AppContext';
import { usePremium } from '../context/PremiumContext';
import { ChamferPanel } from '../design-system/hud';
import { Button, Dialog, Input } from '../design-system/primitives';

/**
 * Consumer-Facing End-to-End Encrypted Sync Setup, Device Approval,
 * Recovery Key Restoration, Key Rotation, and Sensitive Sync Gate Panel (L3 Presentation).
 *
 * Security invariants:
 * - Never logs Recovery Keys or plaintext encryption keys.
 * - Never persists Recovery Keys in preferences or localStorage.
 * - Clears temporary Recovery Key strings from React state as soon as enrollment/rotation finishes or cancels.
 * - Never auto-approves pending devices.
 * - Keeps `Sync Reflections` and `Sync AI Coach History` disabled until all 7 E2EE prerequisites pass.
 */
export const E2eeSyncPanel: React.FC = () => {
  const { pushToast } = useApp();
  const {
    account,
    localState,
    experience,
    devices,
    e2eeStatus,
    e2eeError,
    updateSyncConsents,
    updateAccountProfile,
    refreshE2eeState,
    prepareE2eeEnrollment,
    completeE2eeEnrollment,
    requestE2eeDeviceEnrollment,
    approveE2eePendingDevice,
    recoverE2eeWithRecoveryKey,
    prepareE2eeRotationRecoveryKey,
    rotateE2eeKeys,
  } = usePremium();

  // Initial enrollment modal state
  const [enrollOpen, setEnrollOpen] = useState(false);
  const [generatedRecoveryKey, setGeneratedRecoveryKey] = useState('');
  const [savedConfirmed, setSavedConfirmed] = useState(false);
  const [copiedKey, setCopiedKey] = useState(false);
  const [enrollBusy, setEnrollBusy] = useState(false);
  const [enrollLocalError, setEnrollLocalError] = useState<string | null>(null);

  // Recovery modal / inline state
  const [recoveryOpen, setRecoveryOpen] = useState(false);
  const [recoveryInput, setRecoveryInput] = useState('');
  const [recoveryBusy, setRecoveryBusy] = useState(false);
  const [recoveryLocalError, setRecoveryLocalError] = useState<string | null>(null);

  // Pending device approval confirmation dialog
  const [deviceToApprove, setDeviceToApprove] = useState<E2eeDeviceRecord | null>(null);
  const [approveBusy, setApproveBusy] = useState(false);

  // Request approval busy state (for new/unapproved device)
  const [requestingApproval, setRequestingApproval] = useState(false);

  // Key rotation modal state
  const [rotateOpen, setRotateOpen] = useState(false);
  const [rotateUseNewKey, setRotateUseNewKey] = useState(true);
  const [rotateRecoveryKey, setRotateRecoveryKey] = useState('');
  const [rotateSavedConfirmed, setRotateSavedConfirmed] = useState(false);
  const [rotateCopied, setRotateCopied] = useState(false);
  const [rotateBusy, setRotateBusy] = useState(false);
  const [rotateLocalError, setRotateLocalError] = useState<string | null>(null);

  const deviceLabelMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const d of devices) {
      map.set(d.deviceId, d.label);
    }
    return map;
  }, [devices]);

  const serverState = e2eeStatus.serverState;
  const readiness = e2eeStatus.readiness;
  const sensitiveTogglesEnabled = Boolean(
    account &&
      experience.canRunMultiDeviceSync &&
      readiness.ready,
  );

  const pendingDevices = serverState?.pendingDevices ?? [];
  const isInitialized = Boolean(serverState?.initialized);
  const deviceStatus = serverState?.deviceStatus ?? 'unregistered';
  const rotationRequired = Boolean(serverState?.rotationRequired);

  // Health-data sync consent (PR 2, Item 4): routed through the CSRF-protected
  // PremiumContext profile-update pipeline (PATCH /api/auth/profile), never a
  // raw fetch. Ages 13–15 are hard-blocked by design (local on-device only).
  const [healthSyncBusy, setHealthSyncBusy] = useState(false);
  const isHealthSyncBlocked = account?.ageBand === '13_15';
  const handleHealthSyncToggle = async (next: boolean) => {
    if (!account || healthSyncBusy) return;
    setHealthSyncBusy(true);
    try {
      await updateAccountProfile({ healthDataSyncConsented: next });
      pushToast({
        title: next ? 'Health data sync enabled' : 'Health data sync disabled',
        description: next
          ? 'Workouts, nutrition, and wellbeing logs will sync across devices.'
          : 'Workouts, nutrition, and wellbeing logs stay on this device only.',
        tone: 'info',
      });
    } catch (err) {
      pushToast({
        title: 'Could not update health data sync',
        description: err instanceof Error ? err.message : 'Please try again.',
        tone: 'error',
      });
    } finally {
      setHealthSyncBusy(false);
    }
  };

  const statusBadge = (() => {
    if (!account) return { label: 'Sign in required', tone: 'muted' as const };
    if (e2eeStatus.loading) return { label: 'Checking...', tone: 'muted' as const };
    if (e2eeStatus.compatibility && !e2eeStatus.compatibility.supported) {
      return { label: 'Browser unsupported', tone: 'danger' as const };
    }
    if (deviceStatus === 'revoked') return { label: 'Device revoked', tone: 'danger' as const };
    if (rotationRequired) {
      return { label: `Key v${serverState?.currentKeyVersion ?? 1} · Rotation required`, tone: 'warning' as const };
    }
    if (readiness.ready) {
      return { label: `Active · Key v${serverState?.currentKeyVersion ?? 1}`, tone: 'success' as const };
    }
    if (isInitialized && deviceStatus === 'pending_approval') {
      return { label: 'Waiting for approval', tone: 'warning' as const };
    }
    if (isInitialized) {
      return { label: 'Approval or recovery needed', tone: 'warning' as const };
    }
    return { label: 'Not set up', tone: 'muted' as const };
  })();

  const copyToClipboard = async (text: string, onCopied: (val: boolean) => void) => {
    try {
      await navigator.clipboard.writeText(text);
      onCopied(true);
      pushToast({ title: 'Recovery Key copied', description: 'Store it somewhere safe outside this browser.', tone: 'info' });
      window.setTimeout(() => onCopied(false), 2500);
    } catch {
      pushToast({ title: 'Copy failed', description: 'Please select and copy the Recovery Key manually.', tone: 'error' });
    }
  };

  const handleOpenEnrollment = async () => {
    setEnrollLocalError(null);
    setSavedConfirmed(false);
    setCopiedKey(false);
    setEnrollBusy(true);
    try {
      const prep = await prepareE2eeEnrollment();
      setGeneratedRecoveryKey(prep.recoveryKey);
      setEnrollOpen(true);
    } catch (err) {
      pushToast({
        title: 'Unable to start encryption setup',
        description: err instanceof Error ? err.message : 'Please try again.',
        tone: 'error',
      });
    } finally {
      setEnrollBusy(false);
    }
  };

  const handleCloseEnrollment = () => {
    setEnrollOpen(false);
    setGeneratedRecoveryKey('');
    setSavedConfirmed(false);
    setCopiedKey(false);
    setEnrollLocalError(null);
  };

  const handleCompleteEnrollment = async () => {
    if (!savedConfirmed || !generatedRecoveryKey) return;
    setEnrollBusy(true);
    setEnrollLocalError(null);
    try {
      await completeE2eeEnrollment({
        recoveryKey: generatedRecoveryKey,
        userConfirmedSaved: true,
      });
      handleCloseEnrollment();
    } catch (err) {
      setEnrollLocalError(err instanceof Error ? err.message : 'Could not complete encrypted sync setup.');
    } finally {
      setEnrollBusy(false);
    }
  };

  const handleRequestApproval = async () => {
    setRequestingApproval(true);
    try {
      await requestE2eeDeviceEnrollment();
    } finally {
      setRequestingApproval(false);
    }
  };

  const handleConfirmApproveDevice = async () => {
    if (!deviceToApprove) return;
    setApproveBusy(true);
    try {
      await approveE2eePendingDevice(deviceToApprove);
      setDeviceToApprove(null);
    } catch {
      // Error surfaced via e2eeError & toast
    } finally {
      setApproveBusy(false);
    }
  };

  const handleCloseRecovery = () => {
    setRecoveryOpen(false);
    setRecoveryInput('');
    setRecoveryLocalError(null);
  };

  const handleSubmitRecovery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recoveryInput.trim()) return;
    setRecoveryBusy(true);
    setRecoveryLocalError(null);
    try {
      await recoverE2eeWithRecoveryKey(recoveryInput.trim());
      handleCloseRecovery();
    } catch (err) {
      setRecoveryLocalError(
        err instanceof Error
          ? err.message
          : 'That Recovery Key could not be verified. Please check each character and try again.',
      );
    } finally {
      setRecoveryBusy(false);
    }
  };

  const handleOpenRotate = () => {
    setRotateLocalError(null);
    setRotateUseNewKey(true);
    setRotateSavedConfirmed(false);
    setRotateCopied(false);
    try {
      setRotateRecoveryKey(prepareE2eeRotationRecoveryKey());
      setRotateOpen(true);
    } catch (err) {
      pushToast({
        title: 'Unable to start key rotation',
        description: err instanceof Error ? err.message : 'Please try again.',
        tone: 'error',
      });
    }
  };

  const handleCloseRotate = () => {
    setRotateOpen(false);
    setRotateRecoveryKey('');
    setRotateSavedConfirmed(false);
    setRotateCopied(false);
    setRotateLocalError(null);
  };

  const handleConfirmRotate = async () => {
    const keyToUse = rotateRecoveryKey.trim();
    if (!keyToUse) {
      setRotateLocalError('Please provide or generate a Recovery Key first.');
      return;
    }
    if (rotateUseNewKey && !rotateSavedConfirmed) {
      setRotateLocalError('Please confirm that you have saved your new Recovery Key.');
      return;
    }
    setRotateBusy(true);
    setRotateLocalError(null);
    try {
      await rotateE2eeKeys({
        recoveryKey: keyToUse,
        userConfirmedSaved: rotateUseNewKey ? rotateSavedConfirmed : true,
      });
      handleCloseRotate();
    } catch (err) {
      setRotateLocalError(
        err instanceof Error
          ? err.message
          : 'Key rotation could not be completed. Refresh and try again.',
      );
    } finally {
      setRotateBusy(false);
    }
  };

  return (
    <ChamferPanel chamfer="lg" className="p-6 space-y-5" data-testid="e2ee-sync-panel">
      {/* Header & Status Badge */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <Lock className="w-5 h-5 text-[var(--accent-primary)] shrink-0 mt-0.5" />
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="font-display text-sm font-semibold tracking-wide text-[var(--ink-primary)]">
                End-to-End Encrypted Private Sync
              </h3>
              <span
                data-testid="e2ee-status-badge"
                className={`px-2 py-0.5 chamfer-xs font-mono text-[10px] uppercase tracking-[0.1em] border ${
                  statusBadge.tone === 'success'
                    ? 'border-[var(--state-success)]/60 bg-[var(--surface-canvas)] text-[var(--state-success)]'
                    : statusBadge.tone === 'warning'
                      ? 'border-[var(--state-warning)]/60 bg-[var(--surface-canvas)] text-[var(--state-warning)]'
                      : statusBadge.tone === 'danger'
                        ? 'border-[var(--state-danger)]/60 bg-[var(--surface-canvas)] text-[var(--state-danger)]'
                        : 'border-[var(--border-subtle)] bg-[var(--surface-canvas)] text-[var(--ink-muted)]'
                }`}
              >
                {statusBadge.label}
              </span>
            </div>
            <p className="text-xs text-[var(--ink-secondary)] leading-relaxed max-w-2xl">
              Private reflections and AI Coach conversations are encrypted on your device before leaving your browser so Vossan AI servers can never read them.
            </p>
          </div>
        </div>
        {account && (
          <Button
            size="sm"
            variant="ghost"
            disabled={e2eeStatus.loading}
            onClick={() => void refreshE2eeState()}
            data-testid="e2ee-refresh-button"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${e2eeStatus.loading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        )}
      </div>

      {e2eeError && (
        <div
          role="alert"
          className="chamfer-xs border border-[var(--state-danger)]/60 bg-[var(--surface-canvas)] px-3.5 py-2.5 text-xs text-[var(--state-danger)]"
        >
          {e2eeError}
        </div>
      )}

      {/* Key Rotation Required Banner */}
      {account && rotationRequired && (
        <div
          data-testid="e2ee-rotation-banner"
          className="chamfer-sm border border-[var(--state-warning)]/70 bg-[var(--surface-canvas)] p-4 space-y-2.5"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-[var(--state-warning)] shrink-0 mt-0.5" />
            <div className="space-y-1 text-xs">
              <p className="font-semibold text-[var(--ink-primary)]">
                Encryption key rotation required (currently Key v{serverState?.currentKeyVersion ?? 1})
              </p>
              <p className="text-[var(--ink-secondary)] leading-relaxed">
                A previously authorized device was revoked. Rotating your encryption key ensures that future encrypted updates cannot be read by the revoked device. Revoking a device cannot erase data that was already copied on that device while it had access.
              </p>
            </div>
          </div>
          {deviceStatus === 'authorized' && (
            <div className="flex justify-end">
              <Button size="sm" variant="primary" onClick={handleOpenRotate} data-testid="e2ee-rotate-button">
                <KeyRound className="w-3.5 h-3.5" />
                Rotate Encryption Key
              </Button>
            </div>
          )}
        </div>
      )}

      {/* Account Signed In — Contextual Enrollment / Approval / Recovery Actions */}
      {account && !isInitialized && (
        <div
          data-testid="e2ee-initial-setup-card"
          className="chamfer-sm border border-[var(--border-subtle)] bg-[var(--surface-canvas)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="space-y-1 text-xs">
            <p className="font-semibold text-[var(--ink-primary)]">Set up your private encryption key</p>
            <p className="text-[var(--ink-secondary)] leading-relaxed">
              We&apos;ll generate a personal Recovery Key on this device. Save it safely — if you ever lose access to all of your devices, your Recovery Key is the only way to restore encrypted reflections and AI Coach history.
            </p>
          </div>
          <Button
            size="sm"
            variant="primary"
            disabled={enrollBusy || e2eeStatus.loading || e2eeStatus.compatibility?.supported === false}
            onClick={() => void handleOpenEnrollment()}
            data-testid="e2ee-start-enrollment-button"
          >
            <ShieldCheck className="w-4 h-4" />
            {enrollBusy ? 'Preparing...' : 'Set Up Encrypted Sync'}
          </Button>
        </div>
      )}

      {/* New / Unapproved Device Enrollment & Recovery Options */}
      {account && isInitialized && deviceStatus !== 'authorized' && deviceStatus !== 'revoked' && (
        <div
          data-testid="e2ee-new-device-card"
          className="chamfer-sm border border-[var(--border-subtle)] bg-[var(--surface-canvas)] p-4 space-y-3"
        >
          <div className="space-y-1 text-xs">
            <p className="font-semibold text-[var(--ink-primary)]">
              {deviceStatus === 'pending_approval'
                ? 'Approval requested — verify this device on an existing device'
                : 'Authorize this device for encrypted sync'}
            </p>
            <p className="text-[var(--ink-secondary)] leading-relaxed">
              {deviceStatus === 'pending_approval'
                ? 'Open Vossan AI on an already authorized device, confirm the verification code below matches, and approve this device. You can also unlock access immediately with your Recovery Key.'
                : 'Your account already uses encrypted sync. Request approval from an already authorized device or enter your Recovery Key to unlock this device.'}
            </p>
          </div>

          {deviceStatus === 'pending_approval' && e2eeStatus.localDeviceSas && (
            <div className="chamfer-xs border border-[var(--accent-primary)]/40 bg-[var(--surface-elevated)] px-3.5 py-2.5">
              <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">
                This Device Verification Code
              </p>
              <p
                data-testid="e2ee-local-sas"
                className="font-mono text-sm font-semibold tracking-wider text-[var(--ink-primary)] mt-1"
              >
                {e2eeStatus.localDeviceSas}
              </p>
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            {deviceStatus === 'unregistered' && (
              <Button
                size="sm"
                variant="primary"
                disabled={requestingApproval}
                onClick={() => void handleRequestApproval()}
                data-testid="e2ee-request-approval-button"
              >
                <Smartphone className="w-3.5 h-3.5" />
                {requestingApproval ? 'Requesting...' : 'Request Approval from Another Device'}
              </Button>
            )}
            {deviceStatus === 'pending_approval' && (
              <Button size="sm" variant="secondary" onClick={() => void refreshE2eeState()}>
                <RefreshCw className="w-3.5 h-3.5" />
                Check Approval Status
              </Button>
            )}
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setRecoveryOpen(true)}
              data-testid="e2ee-open-recovery-button"
            >
              <KeyRound className="w-3.5 h-3.5" />
              Restore with Recovery Key
            </Button>
          </div>
        </div>
      )}

      {/* Pending Device Requests Visible ONLY on Authorized Devices */}
      {account && deviceStatus === 'authorized' && pendingDevices.length > 0 && (
        <div
          data-testid="e2ee-pending-approvals"
          className="chamfer-sm border border-[var(--accent-primary)]/50 bg-[var(--surface-canvas)] p-4 space-y-3"
        >
          <div className="flex items-center gap-2">
            <Smartphone className="w-4 h-4 text-[var(--accent-primary)]" />
            <p className="text-xs font-semibold text-[var(--ink-primary)]">
              Pending Device Approval Requests ({pendingDevices.length})
            </p>
          </div>
          <p className="text-xs text-[var(--ink-secondary)]">
            Compare the verification code below with the code shown on your new device before approving. Never approve a device you do not recognize.
          </p>
          <div className="space-y-2">
            {pendingDevices.map((pending) => {
              const sas = formatShortAuthString(pending.publicKeyFingerprint);
              const friendlyName = deviceLabelMap.get(pending.deviceId) ?? 'New Device';
              return (
                <div
                  key={pending.deviceId}
                  data-testid={`e2ee-pending-device-${pending.deviceId}`}
                  className="p-3 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-elevated)] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                >
                  <div className="space-y-1">
                    <p className="font-medium text-[var(--ink-primary)]">{friendlyName}</p>
                    <p className="font-mono text-[11px] text-[var(--accent-primary)]">
                      Code: {sas}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="primary"
                    disabled={rotationRequired}
                    onClick={() => setDeviceToApprove(pending)}
                    data-testid={`e2ee-approve-button-${pending.deviceId}`}
                  >
                    Verify &amp; Approve
                  </Button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Active Key Summary + Manual Rotate Option on Authorized Device */}
      {account && isInitialized && deviceStatus === 'authorized' && !rotationRequired && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-canvas)] px-4 py-3 text-xs">
          <div className="flex items-center gap-2 text-[var(--ink-secondary)]">
            <CheckCircle2 className="w-4 h-4 text-[var(--state-success)] shrink-0" />
            <span>
              Encryption key <strong className="text-[var(--ink-primary)]">v{serverState?.currentKeyVersion ?? 1}</strong> is unlocked on this device.
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {!readiness.ready && (
              <Button size="sm" variant="secondary" onClick={() => setRecoveryOpen(true)}>
                <KeyRound className="w-3.5 h-3.5" />
                Restore with Recovery Key
              </Button>
            )}
            <Button size="sm" variant="ghost" onClick={handleOpenRotate} data-testid="e2ee-manual-rotate-button">
              <KeyRound className="w-3.5 h-3.5" />
              Rotate Key
            </Button>
          </div>
        </div>
      )}

      {/* Sensitive Sync Opt-In Toggles (Strictly Gated on All 7 Prerequisites) */}
      <div className="space-y-2.5">
        {!sensitiveTogglesEnabled && (
          <p className="text-xs text-[var(--ink-muted)]" data-testid="sensitive-sync-gate-reason">
            {!account
              ? 'Sign in and complete encrypted sync setup to opt in to syncing reflections or AI Coach history.'
              : !experience.canRunMultiDeviceSync
                ? 'Turn on Automatic Multi-Device Sync and complete encrypted sync setup before opting in to private encrypted sync.'
                : readiness.userSummary}
          </p>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <label
            className={`flex items-start justify-between gap-3 p-3.5 chamfer-sm border border-[var(--border-subtle)] bg-[var(--surface-canvas)] ${
              sensitiveTogglesEnabled ? 'cursor-pointer' : 'opacity-75 cursor-not-allowed'
            }`}
          >
            <div>
              <p className="text-sm font-medium text-[var(--ink-primary)] flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                Sync Reflections (Private · Encrypted)
              </p>
              <p className="text-xs text-[var(--ink-secondary)] mt-0.5">
                {sensitiveTogglesEnabled
                  ? 'Off by default. Encrypted on this device before upload so only your authorized devices can read them.'
                  : 'Off by default. Stays strictly on this device until end-to-end encryption setup is complete.'}
              </p>
            </div>
            <input
              type="checkbox"
              data-testid="toggle-reflection-sync"
              disabled={!sensitiveTogglesEnabled}
              checked={sensitiveTogglesEnabled && localState.syncReflections}
              onChange={(e) => updateSyncConsents({ syncReflections: e.target.checked })}
              className={`w-4 h-4 mt-1 accent-[var(--accent-primary)] ${
                sensitiveTogglesEnabled ? 'cursor-pointer' : 'cursor-not-allowed'
              }`}
            />
          </label>

          <label
            className={`flex items-start justify-between gap-3 p-3.5 chamfer-sm border border-[var(--border-subtle)] bg-[var(--surface-canvas)] ${
              sensitiveTogglesEnabled ? 'cursor-pointer' : 'opacity-75 cursor-not-allowed'
            }`}
          >
            <div>
              <p className="text-sm font-medium text-[var(--ink-primary)] flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                Sync AI Coach History (Private · Encrypted)
              </p>
              <p className="text-xs text-[var(--ink-secondary)] mt-0.5">
                {sensitiveTogglesEnabled
                  ? 'Off by default. Encrypted on this device before upload so only your authorized devices can read them.'
                  : 'Off by default. Stays strictly on this device until end-to-end encryption setup is complete.'}
              </p>
            </div>
            <input
              type="checkbox"
              data-testid="toggle-coach-sync"
              disabled={!sensitiveTogglesEnabled}
              checked={sensitiveTogglesEnabled && localState.syncCoachHistory}
              onChange={(e) => updateSyncConsents({ syncCoachHistory: e.target.checked })}
              className={`w-4 h-4 mt-1 accent-[var(--accent-primary)] ${
                sensitiveTogglesEnabled ? 'cursor-pointer' : 'cursor-not-allowed'
              }`}
            />
          </label>
        </div>

        {/* Health Data Sync consent (Workouts, Nutrition, Wellbeing) — server-side opt-in via the CSRF-protected profile pipeline. */}
        <label
          className={`flex items-start justify-between gap-3 p-3.5 chamfer-sm border border-[var(--border-subtle)] bg-[var(--surface-canvas)] ${
            account && !isHealthSyncBlocked ? 'cursor-pointer' : 'opacity-75 cursor-not-allowed'
          }`}
        >
          <div>
            <p className="text-sm font-medium text-[var(--ink-primary)] flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
              Sync Health Data (Workouts, Nutrition, Wellbeing)
            </p>
            <p className="text-xs text-[var(--ink-secondary)] mt-0.5">
              {!account
                ? 'Sign in to choose whether workouts, nutrition, and wellbeing logs sync across devices.'
                : isHealthSyncBlocked
                  ? 'Ages 13–15: health data stays local on-device only (cloud sync disabled by design).'
                  : 'Off by default. Optional separate opt-in consent; turn it off anytime to keep health data on this device only.'}
            </p>
          </div>
          <input
            type="checkbox"
            data-testid="toggle-health-data-sync"
            disabled={!account || isHealthSyncBlocked || healthSyncBusy}
            checked={Boolean(account?.healthDataSyncConsented)}
            onChange={(e) => void handleHealthSyncToggle(e.target.checked)}
            className={`w-4 h-4 mt-1 accent-[var(--accent-primary)] ${
              account && !isHealthSyncBlocked ? 'cursor-pointer' : 'cursor-not-allowed'
            }`}
          />
        </label>
      </div>

      {/* Dialog 1: Initial E2EE Enrollment & Recovery Key Save Confirmation */}
      <Dialog
        open={enrollOpen}
        onClose={handleCloseEnrollment}
        title="Save Your Recovery Key"
        description="Your Recovery Key unlocks your encrypted reflections and AI Coach history if you lose access to your devices. Vossan AI never sees or stores this key."
        maxWidthClass="max-w-lg"
      >
        <div className="space-y-4">
          <div className="chamfer-sm border border-[var(--accent-primary)]/50 bg-[var(--surface-canvas)] p-4 space-y-2.5">
            <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">
              Your Personal Recovery Key
            </p>
            <p
              data-testid="e2ee-generated-recovery-key"
              className="font-mono text-xs sm:text-sm break-all select-all text-[var(--ink-primary)] leading-relaxed"
            >
              {generatedRecoveryKey}
            </p>
            <div className="pt-1">
              <Button
                size="sm"
                variant="secondary"
                onClick={() => void copyToClipboard(generatedRecoveryKey, setCopiedKey)}
              >
                {copiedKey ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedKey ? 'Copied' : 'Copy Recovery Key'}
              </Button>
            </div>
          </div>

          <label className="flex items-start gap-2.5 text-xs text-[var(--ink-secondary)] cursor-pointer">
            <input
              type="checkbox"
              data-testid="e2ee-confirm-saved-checkbox"
              checked={savedConfirmed}
              onChange={(e) => setSavedConfirmed(e.target.checked)}
              className="w-4 h-4 mt-0.5 accent-[var(--accent-primary)] cursor-pointer"
            />
            <span>
              I have saved my Recovery Key in a password manager or secure place. I understand Vossan AI cannot recover my encrypted data if I lose both my devices and this key.
            </span>
          </label>

          {enrollLocalError && (
            <p role="alert" className="text-xs text-[var(--state-danger)]">
              {enrollLocalError}
            </p>
          )}

          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={handleCloseEnrollment} disabled={enrollBusy}>
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={!savedConfirmed || enrollBusy}
              onClick={() => void handleCompleteEnrollment()}
              data-testid="e2ee-complete-enrollment-button"
            >
              {enrollBusy ? 'Activating...' : 'Complete Encrypted Sync Setup'}
            </Button>
          </div>
        </div>
      </Dialog>

      {/* Dialog 2: Recovery Key Restoration */}
      <Dialog
        open={recoveryOpen}
        onClose={handleCloseRecovery}
        title="Restore Encrypted Sync with Recovery Key"
        description="Enter the Recovery Key you saved during initial setup. Your key is processed strictly on this device and never sent to Vossan AI servers."
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleSubmitRecovery} className="space-y-4">
          <Input
            label="Recovery Key"
            value={recoveryInput}
            onChange={(e) => setRecoveryInput(e.target.value)}
            placeholder="VOSN-XXXX-XXXX-..."
            autoComplete="off"
            spellCheck={false}
            data-testid="e2ee-recovery-key-input"
          />
          {recoveryLocalError && (
            <p role="alert" className="text-xs text-[var(--state-danger)]">
              {recoveryLocalError}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={handleCloseRecovery} disabled={recoveryBusy}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              disabled={!recoveryInput.trim() || recoveryBusy}
              data-testid="e2ee-submit-recovery-button"
            >
              {recoveryBusy ? 'Restoring...' : 'Restore Access'}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Dialog 3: Approve Pending Device Confirmation */}
      <Dialog
        open={Boolean(deviceToApprove)}
        onClose={() => setDeviceToApprove(null)}
        title="Approve New Device?"
        description="Only approve if the verification code matches what you see on your other device."
        maxWidthClass="max-w-md"
      >
        {deviceToApprove && (
          <div className="space-y-4">
            <div className="chamfer-sm border border-[var(--border-subtle)] bg-[var(--surface-canvas)] p-3.5 space-y-1.5 text-xs">
              <p className="font-semibold text-[var(--ink-primary)]">
                {deviceLabelMap.get(deviceToApprove.deviceId) ?? 'New Device'}
              </p>
              <p className="font-mono text-[11px] text-[var(--accent-primary)]">
                Verification Code: {formatShortAuthString(deviceToApprove.publicKeyFingerprint)}
              </p>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setDeviceToApprove(null)} disabled={approveBusy}>
                Cancel
              </Button>
              <Button
                variant="primary"
                disabled={approveBusy}
                onClick={() => void handleConfirmApproveDevice()}
                data-testid="e2ee-confirm-approve-device-button"
              >
                {approveBusy ? 'Approving...' : 'Yes, Approve Device'}
              </Button>
            </div>
          </div>
        )}
      </Dialog>

      {/* Dialog 4: Key Rotation */}
      <Dialog
        open={rotateOpen}
        onClose={handleCloseRotate}
        title="Rotate Encryption Key"
        description="Creates a new encryption key version for all active authorized devices and excludes any revoked devices from future updates."
        maxWidthClass="max-w-lg"
      >
        <div className="space-y-4">
          <div className="flex gap-2 text-xs">
            <Button
              size="sm"
              variant={rotateUseNewKey ? 'primary' : 'secondary'}
              onClick={() => {
                setRotateUseNewKey(true);
                setRotateSavedConfirmed(false);
                setRotateRecoveryKey(prepareE2eeRotationRecoveryKey());
              }}
            >
              Generate New Recovery Key
            </Button>
            <Button
              size="sm"
              variant={!rotateUseNewKey ? 'primary' : 'secondary'}
              onClick={() => {
                setRotateUseNewKey(false);
                setRotateRecoveryKey('');
              }}
            >
              Keep Existing Recovery Key
            </Button>
          </div>

          {rotateUseNewKey ? (
            <>
              <div className="chamfer-sm border border-[var(--accent-primary)]/50 bg-[var(--surface-canvas)] p-4 space-y-2.5">
                <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">
                  New Recovery Key (Replaces Previous Key)
                </p>
                <p className="font-mono text-xs break-all select-all text-[var(--ink-primary)]">
                  {rotateRecoveryKey}
                </p>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => void copyToClipboard(rotateRecoveryKey, setRotateCopied)}
                >
                  {rotateCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {rotateCopied ? 'Copied' : 'Copy New Recovery Key'}
                </Button>
              </div>
              <label className="flex items-start gap-2.5 text-xs text-[var(--ink-secondary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={rotateSavedConfirmed}
                  onChange={(e) => setRotateSavedConfirmed(e.target.checked)}
                  className="w-4 h-4 mt-0.5 accent-[var(--accent-primary)] cursor-pointer"
                />
                <span>I have saved this new Recovery Key in a safe place.</span>
              </label>
            </>
          ) : (
            <Input
              label="Existing Recovery Key"
              value={rotateRecoveryKey}
              onChange={(e) => setRotateRecoveryKey(e.target.value)}
              placeholder="VOSN-XXXX-XXXX-..."
              autoComplete="off"
              spellCheck={false}
            />
          )}

          {rotateLocalError && (
            <p role="alert" className="text-xs text-[var(--state-danger)]">
              {rotateLocalError}
            </p>
          )}

          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={handleCloseRotate} disabled={rotateBusy}>
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={rotateBusy || !rotateRecoveryKey.trim() || (rotateUseNewKey && !rotateSavedConfirmed)}
              onClick={() => void handleConfirmRotate()}
              data-testid="e2ee-confirm-rotate-button"
            >
              {rotateBusy ? 'Rotating...' : `Rotate to Key v${(serverState?.currentKeyVersion ?? 1) + 1}`}
            </Button>
          </div>
        </div>
      </Dialog>
    </ChamferPanel>
  );
};
