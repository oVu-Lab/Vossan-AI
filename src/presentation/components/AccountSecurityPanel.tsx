import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Laptop,
  LogOut,
  Mail,
  MonitorSmartphone,
  Shield,
  Trash2,
} from 'lucide-react';
import type { RegisteredDeviceInfo } from '../../domain/premiumContracts';
import { useApp } from '../context/AppContext';
import { usePremium } from '../context/PremiumContext';
import { ChamferPanel } from '../design-system/hud';
import { Button, Dialog, Input } from '../design-system/primitives';

function formatPlatformLabel(platform: RegisteredDeviceInfo['platform']): string {
  if (platform === 'pwa_desktop') return 'Desktop App';
  if (platform === 'pwa_mobile') return 'Mobile App';
  return 'Web Browser';
}

/**
 * Consumer-Facing Account Security, Email Verification, Devices, Active Sessions,
 * Cloud Data Export, and Permanent Account Deletion Panel (L3 Presentation).
 *
 * Security & UX invariants:
 * - Never displays raw session hashes, internal IDs, tokens, or cryptographic secrets.
 * - Requires explicit confirmation dialogs for all destructive actions (device revocation,
 *   revoke-all other sessions, and permanent account deletion).
 * - Honestly surfaces Email Delivery status (including unavailable when provider is unconfigured).
 */
export const AccountSecurityPanel: React.FC = () => {
  const { pushToast } = useApp();
  const {
    account,
    devices,
    devicesLoading,
    sessions,
    sessionsLoading,
    emailVerificationState,
    emailVerificationMessage,
    e2eeStatus,
    refreshDevices,
    revokeDevice,
    refreshSessions,
    revokeAllOtherSessions,
    requestEmailVerification,
    confirmEmailVerification,
    exportCloudAccount,
    deleteCloudAccount,
  } = usePremium();

  const [verifyCodeOpen, setVerifyCodeOpen] = useState(false);
  const [verifyToken, setVerifyToken] = useState('');
  const [verifyingCode, setVerifyingCode] = useState(false);

  const [deviceToRevoke, setDeviceToRevoke] = useState<RegisteredDeviceInfo | null>(null);
  const [revokingDevice, setRevokingDevice] = useState(false);

  const [confirmRevokeSessionsOpen, setConfirmRevokeSessionsOpen] = useState(false);
  const [revokingSessions, setRevokingSessions] = useState(false);

  const [exportingCloud, setExportingCloud] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);

  const deviceNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const d of devices) {
      map.set(d.deviceId, d.label);
    }
    return map;
  }, [devices]);

  const e2eeStatusByDeviceId = useMemo(() => {
    const map = new Map<string, 'authorized' | 'pending_approval'>();
    for (const d of e2eeStatus.serverState?.authorizedDevices ?? []) {
      map.set(d.deviceId, 'authorized');
    }
    for (const d of e2eeStatus.serverState?.pendingDevices ?? []) {
      map.set(d.deviceId, 'pending_approval');
    }
    return map;
  }, [e2eeStatus.serverState]);

  if (!account) {
    return null;
  }

  const activeSessions = sessions.filter((s) => !s.revokedAtIso);
  const otherActiveSessionCount = activeSessions.filter((s) => !s.isCurrentSession).length;
  const isEmailVerified = Boolean(account.emailVerifiedAtIso) || emailVerificationState === 'verified';

  const handleConfirmEmailToken = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!verifyToken.trim()) return;
    setVerifyingCode(true);
    try {
      await confirmEmailVerification(verifyToken.trim());
      setVerifyToken('');
      setVerifyCodeOpen(false);
    } catch {
      // Safe message shown via emailVerificationMessage
    } finally {
      setVerifyingCode(false);
    }
  };

  const handleConfirmRevokeDevice = async () => {
    if (!deviceToRevoke) return;
    setRevokingDevice(true);
    try {
      await revokeDevice(deviceToRevoke.deviceId);
      setDeviceToRevoke(null);
    } finally {
      setRevokingDevice(false);
    }
  };

  const handleConfirmRevokeAllSessions = async () => {
    setRevokingSessions(true);
    try {
      await revokeAllOtherSessions();
      setConfirmRevokeSessionsOpen(false);
    } finally {
      setRevokingSessions(false);
    }
  };

  const handleExportCloud = async () => {
    setExportingCloud(true);
    try {
      const payload = await exportCloudAccount();
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `vossan-account-${payload.account.handle}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      pushToast({ title: 'Cloud account backup downloaded', tone: 'success' });
    } catch (err) {
      pushToast({
        title: 'Cloud export failed',
        description: err instanceof Error ? err.message : 'Please try again.',
        tone: 'error',
      });
    } finally {
      setExportingCloud(false);
    }
  };

  const handleDeleteCloudAccount = async () => {
    if (deleteConfirmText.trim().toUpperCase() !== 'DELETE') return;
    setDeletingAccount(true);
    try {
      await deleteCloudAccount();
      setConfirmDeleteOpen(false);
      setDeleteConfirmText('');
    } catch (err) {
      pushToast({
        title: 'Account deletion failed',
        description: err instanceof Error ? err.message : 'Please try again.',
        tone: 'error',
      });
    } finally {
      setDeletingAccount(false);
    }
  };

  return (
    <div className="space-y-4" data-testid="account-security-panel">
      {/* 1. Email Verification Status */}
      <ChamferPanel chamfer="md" className="p-6 space-y-3" data-testid="email-verification-panel">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Mail className="w-4 h-4 text-[var(--accent-primary)] shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="font-display text-sm font-semibold text-[var(--ink-primary)]">
                  Email Verification
                </h3>
                <span
                  data-testid="email-verification-badge"
                  className={`px-2 py-0.5 chamfer-xs font-mono text-[10px] uppercase tracking-[0.1em] border ${
                    isEmailVerified
                      ? 'border-[var(--state-success)]/60 text-[var(--state-success)]'
                      : emailVerificationState === 'unavailable'
                        ? 'border-[var(--state-warning)]/60 text-[var(--state-warning)]'
                        : 'border-[var(--border-subtle)] text-[var(--ink-muted)]'
                  }`}
                >
                  {isEmailVerified
                    ? 'Verified'
                    : emailVerificationState === 'requested'
                      ? 'Verification Sent'
                      : emailVerificationState === 'pending'
                        ? 'Sending...'
                        : emailVerificationState === 'unavailable'
                          ? 'Email Delivery Unavailable'
                          : 'Not Verified'}
                </span>
              </div>
              <p className="text-xs text-[var(--ink-secondary)]">
                {isEmailVerified
                  ? `${account.email} is verified.`
                  : emailVerificationMessage ??
                    `Verify ${account.email} to keep account recovery up to date.`}
              </p>
            </div>
          </div>

          {!isEmailVerified && (
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="secondary"
                disabled={emailVerificationState === 'pending'}
                onClick={() => void requestEmailVerification()}
                data-testid="request-email-verification-button"
              >
                {emailVerificationState === 'pending' ? 'Requesting...' : 'Send Verification Email'}
              </Button>
              {emailVerificationState === 'requested' && (
                <Button size="sm" variant="ghost" onClick={() => setVerifyCodeOpen((v) => !v)}>
                  Enter Code
                </Button>
              )}
            </div>
          )}
        </div>

        {verifyCodeOpen && !isEmailVerified && (
          <form onSubmit={handleConfirmEmailToken} className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-[var(--border-subtle)]">
            <div className="flex-1">
              <Input
                label="Verification Code"
                value={verifyToken}
                onChange={(e) => setVerifyToken(e.target.value)}
                placeholder="Paste the code from your email"
              />
            </div>
            <div className="self-end">
              <Button type="submit" size="sm" disabled={verifyingCode || !verifyToken.trim()}>
                <CheckCircle2 className="w-3.5 h-3.5" />
                {verifyingCode ? 'Verifying...' : 'Confirm'}
              </Button>
            </div>
          </form>
        )}
      </ChamferPanel>

      {/* 2. Registered Devices */}
      <ChamferPanel chamfer="md" className="p-6 space-y-4" data-testid="registered-devices-panel">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Laptop className="w-4 h-4 text-[var(--accent-primary)]" />
            <h3 className="font-display text-sm font-semibold text-[var(--ink-primary)]">
              Signed-In Devices ({devices.length})
            </h3>
          </div>
          <Button size="sm" variant="ghost" onClick={() => void refreshDevices()} disabled={devicesLoading}>
            Refresh
          </Button>
        </div>
        {devices.length === 0 ? (
          <p className="text-xs text-[var(--ink-muted)]">No devices connected yet.</p>
        ) : (
          <div className="space-y-2">
            {devices.map((d) => {
              const e2eeState = e2eeStatusByDeviceId.get(d.deviceId);
              return (
                <div
                  key={d.deviceId}
                  data-testid={`device-row-${d.deviceId}`}
                  className="p-3 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-canvas)] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                >
                  <div className="space-y-0.5">
                    <p className="font-medium text-[var(--ink-primary)] flex items-center gap-1.5 flex-wrap">
                      <span>{d.label}</span>
                      <span className="font-mono text-[10px] uppercase text-[var(--ink-muted)]">
                        · {formatPlatformLabel(d.platform)}
                      </span>
                      {d.isCurrentDevice && (
                        <span className="font-mono text-[10px] uppercase text-[var(--accent-primary)]">
                          (This device)
                        </span>
                      )}
                      {d.revokedAtIso ? (
                        <span className="font-mono text-[10px] uppercase text-[var(--state-danger)]">
                          (Revoked)
                        </span>
                      ) : e2eeState === 'authorized' ? (
                        <span className="font-mono text-[10px] uppercase text-[var(--state-success)]">
                          (Encrypted Sync Authorized)
                        </span>
                      ) : e2eeState === 'pending_approval' ? (
                        <span className="font-mono text-[10px] uppercase text-[var(--state-warning)]">
                          (Pending Approval)
                        </span>
                      ) : null}
                    </p>
                    <p className="text-[var(--ink-muted)] text-[11px]">
                      Added {new Date(d.registeredAtIso).toLocaleDateString()} · Last synced:{' '}
                      {d.lastSyncAtIso ? new Date(d.lastSyncAtIso).toLocaleString() : 'Not yet synced'}
                    </p>
                  </div>
                  {!d.revokedAtIso && (
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() => setDeviceToRevoke(d)}
                      data-testid={`revoke-device-button-${d.deviceId}`}
                    >
                      Revoke Access
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </ChamferPanel>

      {/* 3. Active Sessions & Revoke All Other Sessions */}
      <ChamferPanel chamfer="md" className="p-6 space-y-4" data-testid="active-sessions-panel">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <MonitorSmartphone className="w-4 h-4 text-[var(--accent-primary)]" />
            <h3 className="font-display text-sm font-semibold text-[var(--ink-primary)]">
              Active Sessions ({activeSessions.length})
            </h3>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="ghost" onClick={() => void refreshSessions()} disabled={sessionsLoading}>
              Refresh
            </Button>
            {otherActiveSessionCount > 0 && (
              <Button
                size="sm"
                variant="danger"
                onClick={() => setConfirmRevokeSessionsOpen(true)}
                data-testid="revoke-all-sessions-button"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out Other Sessions ({otherActiveSessionCount})
              </Button>
            )}
          </div>
        </div>

        {activeSessions.length === 0 ? (
          <p className="text-xs text-[var(--ink-muted)]">No active sessions found.</p>
        ) : (
          <div className="space-y-2">
            {activeSessions.map((s, idx) => {
              const label = s.deviceId ? deviceNameById.get(s.deviceId) ?? 'Signed-in Browser' : 'Signed-in Browser';
              return (
                <div
                  key={`${s.createdAtIso}-${idx}`}
                  className="p-3 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-canvas)] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                >
                  <div className="space-y-0.5">
                    <p className="font-medium text-[var(--ink-primary)]">
                      {label}{' '}
                      {s.isCurrentSession && (
                        <span className="font-mono text-[10px] uppercase text-[var(--accent-primary)] ml-1">
                          (Current session)
                        </span>
                      )}
                    </p>
                    <p className="text-[var(--ink-muted)] text-[11px]">
                      Signed in {new Date(s.createdAtIso).toLocaleDateString()} · Last active{' '}
                      {new Date(s.lastSeenAtIso).toLocaleString()}
                    </p>
                  </div>
                  <span className="font-mono text-[10px] uppercase text-[var(--ink-muted)]">
                    Expires {new Date(s.expiresAtIso).toLocaleDateString()}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </ChamferPanel>

      {/* 4. Always-Accessible Cloud Account Export & Permanent Deletion */}
      <ChamferPanel chamfer="md" className="p-6 space-y-3 border-l-2 border-l-[var(--state-danger)]">
        <div className="flex items-center gap-2">
          <Shield className="w-4 h-4 text-[var(--accent-primary)]" />
          <h3 className="font-display text-sm font-semibold text-[var(--ink-primary)]">
            Account Data &amp; Deletion
          </h3>
        </div>
        <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
          Download a copy of your cloud account data or permanently delete your cloud account. Deleting your cloud account signs out all devices and clears cloud records while keeping your local device data intact.
        </p>
        <div className="flex flex-wrap gap-3 pt-1">
          <Button
            size="sm"
            variant="secondary"
            onClick={() => void handleExportCloud()}
            disabled={exportingCloud}
            data-testid="export-cloud-account-button"
          >
            <Download className="w-3.5 h-3.5" />
            {exportingCloud ? 'Exporting...' : 'Export Cloud Data (.json)'}
          </Button>
          <Button
            size="sm"
            variant="danger"
            onClick={() => setConfirmDeleteOpen(true)}
            data-testid="open-delete-account-button"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Delete Cloud Account
          </Button>
        </div>
      </ChamferPanel>

      {/* Confirmation Dialog: Revoke Device */}
      <Dialog
        open={Boolean(deviceToRevoke)}
        onClose={() => setDeviceToRevoke(null)}
        title={`Revoke ${deviceToRevoke?.label ?? 'device'}?`}
        description="This immediately signs out that device and blocks it from syncing with your account."
        maxWidthClass="max-w-md"
      >
        <div className="space-y-4">
          <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
            If this device had access to encrypted reflections or AI Coach history, you will be prompted to rotate your encryption key so future updates stay protected. Revoking a device cannot erase data that was already copied onto that device.
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setDeviceToRevoke(null)} disabled={revokingDevice}>
              Cancel
            </Button>
            <Button
              variant="danger"
              disabled={revokingDevice}
              onClick={() => void handleConfirmRevokeDevice()}
              data-testid="confirm-revoke-device-button"
            >
              {revokingDevice ? 'Revoking...' : 'Revoke Device'}
            </Button>
          </div>
        </div>
      </Dialog>

      {/* Confirmation Dialog: Revoke All Other Sessions */}
      <Dialog
        open={confirmRevokeSessionsOpen}
        onClose={() => setConfirmRevokeSessionsOpen(false)}
        title="Sign out all other sessions?"
        description="Every other browser or device signed into your account will be signed out immediately. This browser will stay signed in."
        maxWidthClass="max-w-md"
      >
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setConfirmRevokeSessionsOpen(false)} disabled={revokingSessions}>
            Cancel
          </Button>
          <Button
            variant="danger"
            disabled={revokingSessions}
            onClick={() => void handleConfirmRevokeAllSessions()}
            data-testid="confirm-revoke-all-sessions-button"
          >
            {revokingSessions ? 'Signing Out...' : 'Sign Out Other Sessions'}
          </Button>
        </div>
      </Dialog>

      {/* Confirmation Dialog: Permanent Cloud Account Deletion */}
      <Dialog
        open={confirmDeleteOpen}
        onClose={() => setConfirmDeleteOpen(false)}
        title="Delete Vossan AI Cloud Account?"
        description="This action is permanent and cannot be undone."
        maxWidthClass="max-w-md"
      >
        <div className="space-y-4">
          <ul className="list-disc pl-5 space-y-1.5 text-xs text-[var(--ink-secondary)] leading-relaxed">
            <li>All active sessions and connected devices will be signed out immediately.</li>
            <li>Synced cloud records, encryption key wraps, leaderboard entries, and community posts/comments will be permanently deleted.</li>
            <li>Local-First data stored only on this device is not automatically erased; use Data Management if you also want to clear local storage.</li>
            <li>Automated database recovery backups are purged within 30 days.</li>
          </ul>
          <Input
            label="Type DELETE to confirm"
            value={deleteConfirmText}
            onChange={(e) => setDeleteConfirmText(e.target.value)}
            placeholder="DELETE"
            data-testid="delete-account-confirm-input"
          />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setConfirmDeleteOpen(false)} disabled={deletingAccount}>
              Cancel
            </Button>
            <Button
              variant="danger"
              disabled={deleteConfirmText.trim().toUpperCase() !== 'DELETE' || deletingAccount}
              onClick={() => void handleDeleteCloudAccount()}
              data-testid="confirm-delete-account-button"
            >
              {deletingAccount ? 'Deleting...' : 'Delete Cloud Account'}
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
};
