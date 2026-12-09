import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Cloud,
  CloudOff,
  CreditCard,
  KeyRound,
  LogOut,
  RefreshCw,
  Sparkles,
  UserPlus,
} from 'lucide-react';
import { getLegalPolicyById } from '../../domain/legalConsent';
import { resolveAgeBand, SIGNUP_AGE_BLOCKED_STORAGE_KEY } from '../../domain/ageBand';
import {
  COMMUNITY_SCREENING_DISCLOSURE_NOTICE,
  COMMUNITY_SCREENING_NOTICE_STORAGE_KEY,
  type CloudBackupMetadata,
} from '../../domain/premiumContracts';
import { useApp } from '../context/AppContext';
import { useLegalConsent } from '../context/LegalConsentContext';
import { usePremium } from '../context/PremiumContext';
import { ChamferPanel } from '../design-system/hud';
import { Button, ConfirmDialog, Dialog, Input, SectionHeader, SegmentedTabs } from '../design-system/primitives';
import { playInterfaceSound } from '../design-system/sound';
import {
  PREMIUM_PURCHASE_CHECKBOX_TEXT,
  PREMIUM_PURCHASE_NOTICE,
} from '../../domain/eligibility';
import { AccountSecurityPanel } from './AccountSecurityPanel';
import { AgeTierComparisonCard, GUARDIAN_CONSENT_TEXT } from './AgeTierComparison';
import { E2eeSyncPanel } from './E2eeSyncPanel';

export const ProfilePremiumSection: React.FC = () => {
  const { data, services } = useApp();
  const { acceptTerms, acknowledgePrivacy } = useLegalConsent();
  const {
    localState,
    experience,
    account,
    entitlement,
    authLoading,
    authError,
    modeBusy,
    syncing,
    syncError,
    syncUiStatus,
    outboxCount,
    conflicts,
    xpConflicts,
    adClassification,
    adChecking,
    passwordRecoveryState,
    passwordRecoveryMessage,
    setPremiumModeEnabled,
    setAdConsentGranted,
    updateSyncConsents,
    recheckAds,
    registerAccount,
    loginAccount,
    logoutAccount,
    requestPasswordRecovery,
    confirmPasswordRecovery,
    resetPasswordRecoveryState,
    runSyncNow,
    resolveConflict,
    acknowledgeXpConflict,
    billingConfig,
    billingBusy,
    cloudBackups,
    backupsLoading,
    startBillingCheckout,
    openBillingPortal,
    createCloudBackup,
    restoreCloudBackup,
    deleteCloudBackup,
  } = usePremium();

  const [backupBusy, setBackupBusy] = useState(false);
  const [backupFeedback, setBackupFeedback] = useState<string | null>(null);
  const [pendingBackupDelete, setPendingBackupDelete] = useState<CloudBackupMetadata | null>(null);

  const [authTab, setAuthTab] = useState<'login' | 'register'>('register');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [handle, setHandle] = useState('');
  const [registerTermsAccepted, setRegisterTermsAccepted] = useState(false);
  // Neutral birth month/year selectors (PR 2, Item 1): blank by default, no
  // pre-filled adult year, no minimum-age hint before selection.
  const [birthMonth, setBirthMonth] = useState('');
  const [birthYear, setBirthYear] = useState('');
  // Parent/guardian attestation for ages 13–17 (PR 2, Item 8): revealed only
  // after a 13_15 / 16_17 band resolves; required before registration.
  const [guardianConsentAttested, setGuardianConsentAttested] = useState(false);
  const [signupAgeBlocked, setSignupAgeBlocked] = useState<boolean>(() => {
    try {
      return (
        typeof window !== 'undefined' &&
        window.localStorage.getItem(SIGNUP_AGE_BLOCKED_STORAGE_KEY) === '1'
      );
    } catch {
      return false;
    }
  });
  const [formError, setFormError] = useState<string | null>(null);
  const [switchToFreeOpen, setSwitchToFreeOpen] = useState(false);
  const [premiumAgeConfirmed, setPremiumAgeConfirmed] = useState(false);

  // Neutral age-band resolution from the birth month/year selectors. Nothing
  // is hinted before the user selects both values: the guardian checkbox and
  // the age-tier comparison card only render after a valid band resolves.
  const birthMonthNumber = birthMonth === '' ? null : Number(birthMonth);
  const birthYearNumber = birthYear === '' ? null : Number(birthYear);
  const ageResolution = useMemo(
    () =>
      birthMonthNumber !== null && birthYearNumber !== null
        ? resolveAgeBand(birthYearNumber, birthMonthNumber)
        : 'invalid',
    [birthMonthNumber, birthYearNumber],
  );
  const resolvedAgeBand = typeof ageResolution === 'object' ? ageResolution.ageBand : null;
  const needsGuardianConsent = resolvedAgeBand === '13_15' || resolvedAgeBand === '16_17';

  useEffect(() => {
    if (ageResolution === 'under_13') {
      setSignupAgeBlocked(true);
      try {
        window.localStorage.setItem(SIGNUP_AGE_BLOCKED_STORAGE_KEY, '1');
      } catch {
        // Offline-workspace message still shows; persistence is best-effort.
      }
    }
    // Once blocked, the flag is NEVER cleared by changing the dropdowns: an
    // under-13 entry locks registration on this device permanently. The selects
    // and submit button are disabled while blocked (see below).
  }, [ageResolution]);

  // Password recovery entry point (on Sign In tab)
  const [recoveryMode, setRecoveryMode] = useState(false);
  const [recoveryEmail, setRecoveryEmail] = useState('');
  const [recoveryToken, setRecoveryToken] = useState('');
  const [recoveryNewPassword, setRecoveryNewPassword] = useState('');
  const [recoveryBusy, setRecoveryBusy] = useState(false);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    try {
      if (authTab === 'register') {
        if (!registerTermsAccepted) {
          setFormError('Please accept the Terms of Service and acknowledge the Privacy Policy to create an account.');
          return;
        }
        if (birthMonthNumber === null || birthYearNumber === null) {
          setFormError('Select your birth month and year to create an account.');
          return;
        }
        if (ageResolution === 'under_13' || signupAgeBlocked) {
          setSignupAgeBlocked(true);
          setFormError(
            'Cloud accounts are available from age 13. You can keep using the free offline workspace on this device — no account needed.',
          );
          return;
        }
        if (ageResolution === 'invalid') {
          setFormError('Select a valid birth month and year to create an account.');
          return;
        }
        if (needsGuardianConsent && !guardianConsentAttested) {
          setFormError(
            'A parent or legal guardian must review and agree to the Vossan AI Terms of Service and Privacy Policy on your behalf before a 13–17 account can be created.',
          );
          return;
        }
        const termsPolicy = getLegalPolicyById('terms');
        if (!termsPolicy) {
          setFormError('Terms of Service policy metadata is unavailable.');
          return;
        }
        await registerAccount({
          email: email.trim(),
          password,
          displayName: data?.profile.displayName || 'Explorer',
          handle: handle.trim() || undefined,
          birthYear: birthYearNumber,
          birthMonth: birthMonthNumber,
          guardianConsentAttested: needsGuardianConsent ? guardianConsentAttested : undefined,
          termsAcceptance: {
            policyId: 'terms',
            policyVersion: termsPolicy.version,
            materialRevision: termsPolicy.materialRevision,
            accepted: true,
            acceptedAtIso: new Date().toISOString(),
          },
        });
        acceptTerms('account_registration');
        acknowledgePrivacy();
        try {
          window.localStorage.setItem(COMMUNITY_SCREENING_NOTICE_STORAGE_KEY, new Date().toISOString());
        } catch {
          // Best-effort local timestamp mirror.
        }
      } else {
        await loginAccount({ email: email.trim(), password });
      }
      setPassword('');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to complete sign-in. Please check your details.');
    }
  };

  const handleRequestPasswordRecovery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recoveryEmail.trim()) return;
    setRecoveryBusy(true);
    try {
      await requestPasswordRecovery(recoveryEmail.trim());
    } finally {
      setRecoveryBusy(false);
    }
  };

  const handleConfirmPasswordRecovery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recoveryToken.trim() || recoveryNewPassword.length < 8) return;
    setRecoveryBusy(true);
    try {
      await confirmPasswordRecovery({
        token: recoveryToken.trim(),
        newPassword: recoveryNewPassword,
      });
      setRecoveryToken('');
      setRecoveryNewPassword('');
    } catch {
      // Safe message shown via passwordRecoveryMessage
    } finally {
      setRecoveryBusy(false);
    }
  };

  const formatSyncSubtitle = () => {
    if (syncUiStatus.state === 'active' && syncUiStatus.lastSyncedAtIso) {
      const timeStr = new Date(syncUiStatus.lastSyncedAtIso).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      });
      return `${syncUiStatus.description} Last synced ${timeStr}${outboxCount > 0 ? ` · ${outboxCount} waiting` : ''}`;
    }
    return syncUiStatus.description;
  };

  const unacknowledgedXpConflicts = xpConflicts.filter((c) => !c.acknowledged);
  const isPaidPremium = Boolean(entitlement?.hasPremiumEntitlement ?? account?.hasPremiumEntitlement);

  const currentPlanLabel = !localState.premiumModeEnabled
    ? 'Free'
    : isPaidPremium
      ? 'Premium'
      : 'Premium (Preview)';

  const handleConfirmSwitchToFree = async () => {
    playInterfaceSound('toggle');
    setSwitchToFreeOpen(false);
    await setPremiumModeEnabled(false);
  };

  return (
    <div className="space-y-2.5" data-testid="profile-premium-section">
      {/* 1. Plan Overview: Current Plan, Free vs Premium, Billing Status & API Key Separation */}
      <ChamferPanel chamfer="md" accentTop className="p-3 space-y-2">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="space-y-0.5 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <Sparkles className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0" />
              <h2 className="font-display text-sm font-semibold tracking-wide text-[var(--ink-primary)]">
                Plan
              </h2>
              <span
                data-testid="current-plan-label"
                className="font-mono text-[10.5px] text-[var(--accent-strong)] dark:text-[var(--accent-primary)]"
              >
                Current Plan: {currentPlanLabel}
              </span>
            </div>
            <p className="text-[11.5px] text-[var(--ink-secondary)] leading-snug max-w-2xl">
              {localState.premiumModeEnabled
                ? 'Optional cloud workspace features are open on this device. Your local IndexedDB database remains the primary store, and multi-device sync stays off until you explicitly enable it.'
                : 'You are on the Free Plan. Your workspace runs privately on this device in IndexedDB with no account required and zero background cloud sync.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <Link to="/pricing">
              <Button variant="ghost" size="sm">
                Compare Plans
              </Button>
            </Link>
            {localState.premiumModeEnabled ? (
              <Button
                data-testid="switch-to-free-button"
                variant="secondary"
                size="sm"
                disabled={modeBusy}
                onClick={() => setSwitchToFreeOpen(true)}
              >
                {modeBusy ? 'Updating...' : 'Switch to Free'}
              </Button>
            ) : (
              <Button
                data-testid="premium-mode-toggle"
                variant="secondary"
                size="sm"
                disabled={modeBusy}
                onClick={() => {
                  playInterfaceSound('toggle');
                  void setPremiumModeEnabled(true);
                }}
              >
                {modeBusy ? 'Updating...' : 'Open Cloud Preview'}
              </Button>
            )}
          </div>
        </div>

        {/* Paid Subscription Status (server-controlled centralized monthly billing; no fake checkout) */}
        <div
          data-testid="subscription-placeholder"
          className="chamfer-sm border border-[var(--border-subtle)] bg-[var(--surface-canvas)] p-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
        >
          <div className="flex items-start gap-2">
            <CreditCard className="w-3.5 h-3.5 text-[var(--ink-muted)] shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              {isPaidPremium ? (
                <>
                  <p className="text-xs font-semibold text-[var(--ink-primary)]">
                    Premium Monthly Subscription ·{' '}
                    {entitlement?.cancelAtPeriodEnd
                      ? 'Scheduled to Cancel'
                      : entitlement?.subscriptionStatus === 'active'
                        ? 'Active'
                        : entitlement?.subscriptionStatus ?? 'Active'}
                  </p>
                  <p className="text-[11px] text-[var(--ink-secondary)] leading-snug">
                    {entitlement?.currentPeriodEndIso
                      ? entitlement.cancelAtPeriodEnd
                        ? `Paid access remains active until ${new Date(entitlement.currentPeriodEndIso).toLocaleDateString()}, after which your account switches to Free while preserving local IndexedDB data.`
                        : `Next monthly renewal: ${new Date(entitlement.currentPeriodEndIso).toLocaleDateString()}.`
                      : 'Monthly subscription verified by the server.'}{' '}
                    <strong className="text-[var(--ink-primary)]">
                      AI provider API keys and model usage charges are completely separate from any Vossan plan.
                    </strong>
                  </p>
                </>
              ) : billingConfig?.available ? (
                <>
                  <p className="text-xs font-semibold text-[var(--ink-primary)]">
                    Upgrade to Premium
                    {billingConfig.displayPrice ? ` · ${billingConfig.displayPrice} / month` : ' · Monthly Subscription'}
                  </p>
                  <p className="text-[11px] text-[var(--ink-secondary)] leading-snug">
                    Monthly billing only. Cancel anytime through the payment portal; paid access continues until the end
                    of your billing period.{' '}
                    <strong className="text-[var(--ink-primary)]">
                      AI provider API keys and model usage charges are completely separate from any Vossan plan.
                    </strong>
                  </p>
                </>
              ) : (
                <>
                  <p className="text-xs font-semibold text-[var(--ink-primary)]">
                    Upgrade to Premium · Paid Subscriptions Not Available Yet
                  </p>
                  <p className="text-[11px] text-[var(--ink-secondary)] leading-snug">
                    {billingConfig?.unavailableReason ??
                      'Paid billing, pricing schedules, and payment checkout are not active yet. No payment details are collected.'}{' '}
                    <strong className="text-[var(--ink-primary)]">
                      AI provider API keys and model usage charges are completely separate from any Vossan plan.
                    </strong>
                  </p>
                </>
              )}
            </div>
          </div>
          {isPaidPremium ? (
            <Button
              data-testid="manage-subscription-button"
              variant="secondary"
              size="sm"
              disabled={billingBusy || !billingConfig?.portalSupported}
              onClick={() => void openBillingPortal()}
              className="shrink-0 self-start sm:self-center"
            >
              {billingBusy
                ? 'Opening...'
                : entitlement?.cancelAtPeriodEnd
                  ? 'Manage Subscription'
                  : 'Cancel / Manage Subscription'}
            </Button>
          ) : billingConfig?.available ? (
            <Button
              data-testid="upgrade-to-premium-button"
              variant="primary"
              size="sm"
              disabled={billingBusy || !account || !premiumAgeConfirmed}
              onClick={() => void startBillingCheckout()}
              className="shrink-0 self-start sm:self-center"
            >
              {billingBusy ? 'Starting Checkout...' : 'Upgrade to Premium'}
            </Button>
          ) : (
            <Button
              data-testid="upgrade-to-premium-unavailable"
              variant="secondary"
              size="sm"
              disabled
              className="shrink-0 self-start sm:self-center"
            >
              Upgrade Unavailable
            </Button>
          )}
        </div>

        {/* Premium purchase declaration (long-form notice lives in the contextual utility overlay) */}
        <label
          className="flex items-center gap-2 text-[11px] text-[var(--ink-secondary)] leading-snug"
          data-testid="premium-purchase-declaration"
        >
          <input
            type="checkbox"
            checked={premiumAgeConfirmed}
            onChange={(event) => setPremiumAgeConfirmed(event.target.checked)}
            className="accent-[var(--accent-primary)]"
          />
          <span>I confirm I have reached the age of majority in my jurisdiction.</span>
        </label>

        {/* Advertising consent control only renders when ad adapter is explicitly enabled */}
        {services.ads.enabled && localState.premiumModeEnabled && !isPaidPremium && (
          <label
            data-testid="toggle-ad-consent"
            className="chamfer-sm border border-[var(--border-subtle)] bg-[var(--surface-canvas)] p-4 flex items-start gap-3 cursor-pointer"
          >
            <input
              type="checkbox"
              checked={localState.adConsentGranted}
              onChange={(e) => {
                playInterfaceSound('toggle');
                setAdConsentGranted(e.target.checked);
              }}
              className="mt-0.5 accent-[var(--accent-primary)]"
            />
            <span className="space-y-1">
              <span className="block text-xs font-semibold text-[var(--ink-primary)]">
                Allow sponsored ads (optional)
              </span>
              <span className="block text-xs text-[var(--ink-secondary)] leading-relaxed">
                Ads are off by default and live advertising is currently disabled. If advertising is enabled later, this
                choice controls whether ad scripts and ad network requests may load.
              </span>
            </span>
          </label>
        )}
      </ChamferPanel>

      {/* Switch to Free Confirmation Dialog */}
      <Dialog
        open={switchToFreeOpen}
        onClose={() => setSwitchToFreeOpen(false)}
        title="Switch to Free Plan?"
        description="Your local workspace on this device is preserved and is never silently deleted."
        maxWidthClass="max-w-md"
      >
        <div className="space-y-4 text-sm text-[var(--ink-secondary)]">
          <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm leading-relaxed">
            <li>Background multi-device cloud sync will pause on this device.</li>
            <li>All local habits, goals, tasks, reflections, and history in IndexedDB stay intact on this device.</li>
            <li>Your own AI provider settings and API keys remain separate from your Vossan Plan.</li>
          </ul>
          <p className="text-xs text-[var(--ink-muted)]">
            Want a backup first?{' '}
            <Link
              to="/data"
              onClick={() => setSwitchToFreeOpen(false)}
              className="text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline"
            >
              Export local JSON in Data Management
            </Link>
            .
          </p>
          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <Button variant="ghost" size="sm" onClick={() => setSwitchToFreeOpen(false)}>
              Cancel
            </Button>
            <Button
              data-testid="confirm-switch-to-free"
              variant="primary"
              size="sm"
              onClick={() => void handleConfirmSwitchToFree()}
            >
              Switch to Free
            </Button>
          </div>
        </div>
      </Dialog>

      {/* 2. Premium Account, Multi-Device Sync, E2EE, Devices, Sessions, Conflicts & Privacy */}
      {localState.premiumModeEnabled && (
        <div className="space-y-3">
          {/* Account Overview / Authentication Card */}
          <ChamferPanel chamfer="md" className="p-3.5 space-y-3">
            <SectionHeader
              title="Vossan AI Account"
              subtitle="Optional cloud account for Multi-Device Sync, Leaderboard, and Community."
            />

            {authError && (
              <div
                role="alert"
                className="chamfer-xs border border-[var(--state-danger)]/60 bg-[var(--surface-canvas)] px-3.5 py-2.5 text-xs text-[var(--state-danger)]"
              >
                {authError}
              </div>
            )}

            {account ? (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 chamfer-sm border border-[var(--border-subtle)] bg-[var(--surface-canvas)] p-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <CheckCircle2 className="w-4 h-4 text-[var(--state-success)]" />
                    <span className="text-sm font-semibold text-[var(--ink-primary)]">{account.displayName}</span>
                    <span className="font-mono text-xs text-[var(--accent-primary)]">@{account.handle}</span>
                  </div>
                  <p className="text-xs text-[var(--ink-secondary)]">
                    {account.email} · Joined {new Date(account.createdAtIso).toLocaleDateString()}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button variant="secondary" size="sm" onClick={() => void logoutAccount()} disabled={authLoading}>
                    <LogOut className="w-3.5 h-3.5" />
                    Sign Out
                  </Button>
                </div>
              </div>
            ) : recoveryMode ? (
              <div className="space-y-4" data-testid="password-recovery-panel">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <KeyRound className="w-4 h-4 text-[var(--accent-primary)]" />
                    <p className="text-sm font-semibold text-[var(--ink-primary)]">Reset Your Password</p>
                  </div>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setRecoveryMode(false);
                      resetPasswordRecoveryState();
                    }}
                  >
                    Back to Sign In
                  </Button>
                </div>

                {passwordRecoveryMessage && (
                  <div
                    role="status"
                    data-testid="password-recovery-status"
                    className={`chamfer-xs border px-3.5 py-2.5 text-xs ${
                      passwordRecoveryState === 'unavailable'
                        ? 'border-[var(--state-warning)]/60 text-[var(--state-warning)]'
                        : passwordRecoveryState === 'verified'
                          ? 'border-[var(--state-success)]/60 text-[var(--state-success)]'
                          : 'border-[var(--border-subtle)] text-[var(--ink-secondary)]'
                    } bg-[var(--surface-canvas)]`}
                  >
                    {passwordRecoveryMessage}
                  </div>
                )}

                {passwordRecoveryState !== 'recovery_requested' ? (
                  <form onSubmit={handleRequestPasswordRecovery} className="flex flex-col sm:flex-row gap-3">
                    <div className="flex-1">
                      <Input
                        label="Account Email"
                        type="email"
                        required
                        value={recoveryEmail}
                        onChange={(e) => setRecoveryEmail(e.target.value)}
                        placeholder="you@example.com"
                      />
                    </div>
                    <div className="self-end">
                      <Button
                        type="submit"
                        disabled={recoveryBusy || !recoveryEmail.trim()}
                        data-testid="request-password-recovery-button"
                      >
                        {recoveryBusy ? 'Requesting...' : 'Send Recovery Email'}
                      </Button>
                    </div>
                  </form>
                ) : (
                  <form onSubmit={handleConfirmPasswordRecovery} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <Input
                      label="Recovery Code"
                      required
                      value={recoveryToken}
                      onChange={(e) => setRecoveryToken(e.target.value)}
                      placeholder="Paste code from email"
                    />
                    <Input
                      label="New Password (8+ characters)"
                      type="password"
                      required
                      minLength={8}
                      value={recoveryNewPassword}
                      onChange={(e) => setRecoveryNewPassword(e.target.value)}
                      placeholder="••••••••"
                    />
                    <div className="sm:col-span-2 flex justify-end">
                      <Button type="submit" disabled={recoveryBusy}>
                        {recoveryBusy ? 'Updating...' : 'Update Password'}
                      </Button>
                    </div>
                  </form>
                )}
              </div>
            ) : (
              <div className="space-y-4">
                <SegmentedTabs<'register' | 'login'>
                  ariaLabel="Account authentication mode"
                  active={authTab}
                  onChange={(t) => {
                    setAuthTab(t);
                    setFormError(null);
                  }}
                  items={[
                    { id: 'register', label: 'Create Account' },
                    { id: 'login', label: 'Sign In' },
                  ]}
                />

                <form onSubmit={handleAuthSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Input
                    label="Email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                  />
                  <Input
                    label="Password (8+ characters)"
                    type="password"
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                  />
                  {authTab === 'register' && (
                    <Input
                      label="Public Handle (optional)"
                      value={handle}
                      onChange={(e) => setHandle(e.target.value)}
                      placeholder="your-handle"
                      maxLength={28}
                    />
                  )}
                  {authTab === 'register' && (
                    <div className="sm:col-span-2 grid grid-cols-2 gap-3">
                      <label className="block text-xs font-medium text-[var(--ink-primary)]">
                        Birth Month
                        <select
                          data-testid="register-birth-month"
                          value={birthMonth}
                          disabled={signupAgeBlocked}
                          onChange={(e) => {
                            setBirthMonth(e.target.value);
                            if (formError) setFormError(null);
                          }}
                          className="mt-1 w-full min-h-[36px] px-2.5 py-1.5 mecha-input text-xs text-[var(--ink-primary)] focus:outline-none"
                        >
                          <option value="">Month</option>
                          {[
                            'January',
                            'February',
                            'March',
                            'April',
                            'May',
                            'June',
                            'July',
                            'August',
                            'September',
                            'October',
                            'November',
                            'December',
                          ].map((name, idx) => (
                            <option key={name} value={idx + 1}>
                              {name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="block text-xs font-medium text-[var(--ink-primary)]">
                        Birth Year
                        <select
                          data-testid="register-birth-year"
                          value={birthYear}
                          disabled={signupAgeBlocked}
                          onChange={(e) => {
                            setBirthYear(e.target.value);
                            if (formError) setFormError(null);
                          }}
                          className="mt-1 w-full min-h-[36px] px-2.5 py-1.5 mecha-input text-xs text-[var(--ink-primary)] focus:outline-none"
                        >
                          <option value="">Year</option>
                          {Array.from({ length: 101 }, (_, i) => new Date().getFullYear() - i).map((y) => (
                            <option key={y} value={y}>
                              {y}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                  )}
                  {authTab === 'register' && needsGuardianConsent && (
                    <label className="sm:col-span-2 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-canvas)] p-3 flex items-start gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        data-testid="register-guardian-consent-checkbox"
                        checked={guardianConsentAttested}
                        onChange={(e) => {
                          setGuardianConsentAttested(e.target.checked);
                          if (formError) setFormError(null);
                        }}
                        className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--accent-primary)] cursor-pointer"
                      />
                      <span className="text-xs text-[var(--ink-secondary)] leading-relaxed">
                        {GUARDIAN_CONSENT_TEXT}
                      </span>
                    </label>
                  )}
                  {authTab === 'register' && resolvedAgeBand && (
                    <div className="sm:col-span-2">
                      <AgeTierComparisonCard ageBand={resolvedAgeBand} />
                    </div>
                  )}
                  {authTab === 'register' && signupAgeBlocked && (
                    <p
                      data-testid="signup-age-blocked-message"
                      role="status"
                      className="sm:col-span-2 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-canvas)] px-3.5 py-2.5 text-xs text-[var(--ink-secondary)] leading-relaxed"
                    >
                      Cloud accounts are available from age 13. You can keep using the free offline
                      workspace on this device — no account needed, and nothing you entered has been
                      sent anywhere.
                    </p>
                  )}
                  {authTab === 'register' && (
                    <p
                      data-testid="signup-community-screening-notice"
                      className="sm:col-span-2 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-canvas)] px-3 py-2.5 text-[11px] text-[var(--ink-secondary)] leading-relaxed"
                    >
                      <strong className="text-[var(--ink-primary)]">Community safety screening:</strong>{' '}
                      {COMMUNITY_SCREENING_DISCLOSURE_NOTICE}
                    </p>
                  )}
                  {authTab === 'register' && (
                    <label className="sm:col-span-2 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-canvas)] p-3 flex items-start gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        data-testid="register-terms-checkbox"
                        checked={registerTermsAccepted}
                        onChange={(e) => {
                          setRegisterTermsAccepted(e.target.checked);
                          if (formError) setFormError(null);
                        }}
                        className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--accent-primary)] cursor-pointer"
                      />
                      <span className="text-xs text-[var(--ink-secondary)] leading-relaxed">
                        I accept the{' '}
                        <Link
                          to="/legal/terms"
                          className="font-medium text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline"
                        >
                          Terms of Service
                        </Link>{' '}
                        and acknowledge the{' '}
                        <Link
                          to="/legal/privacy"
                          className="font-medium text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline"
                        >
                          Privacy Policy
                        </Link>
                        .
                      </span>
                    </label>
                  )}
                  <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-3 pt-1">
                    <div className="flex flex-col gap-1">
                      {formError ? (
                        <span className="text-xs text-[var(--state-danger)]" role="alert">
                          {formError}
                        </span>
                      ) : (
                        <span className="text-xs text-[var(--ink-muted)]">
                          Your data stays stored locally on your device even when signed in.
                        </span>
                      )}
                      {authTab === 'login' && (
                        <button
                          type="button"
                          onClick={() => {
                            setRecoveryEmail(email);
                            setRecoveryMode(true);
                          }}
                          data-testid="forgot-password-button"
                          className="text-xs text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline text-left cursor-pointer w-fit"
                        >
                          Forgot password?
                        </button>
                      )}
                    </div>
                    <Button
                      type="submit"
                      disabled={
                        authLoading ||
                        (authTab === 'register' && !registerTermsAccepted) ||
                        (authTab === 'register' && signupAgeBlocked)
                      }
                    >
                      <UserPlus className="w-4 h-4" />
                      {authLoading ? 'Working...' : authTab === 'register' ? 'Create Account' : 'Sign In'}
                    </Button>
                  </div>
                </form>
              </div>
            )}
          </ChamferPanel>

          {/* Multi-Device Sync Status & Core Sync Toggle */}
          <ChamferPanel chamfer="md" className="p-3.5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="flex items-start gap-2.5">
                {experience.canRunMultiDeviceSync ? (
                  <Cloud className="w-5 h-5 text-[var(--accent-primary)] shrink-0 mt-0.5" />
                ) : (
                  <CloudOff className="w-5 h-5 text-[var(--ink-muted)] shrink-0 mt-0.5" />
                )}
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-display text-sm font-semibold tracking-wide text-[var(--ink-primary)]">
                      Multi-Device Sync
                    </h3>
                    <span
                      data-testid="sync-state-badge"
                      className="px-2 py-0.5 chamfer-xs font-mono text-[10px] uppercase tracking-[0.1em] border border-[var(--border-subtle)] bg-[var(--surface-canvas)] text-[var(--ink-secondary)]"
                    >
                      {syncUiStatus.label}
                    </span>
                  </div>
                  <p className="text-xs text-[var(--ink-secondary)] mt-0.5" data-testid="sync-status-text">
                    {formatSyncSubtitle()}
                  </p>
                </div>
              </div>
              <Button
                variant="primary"
                size="sm"
                disabled={!experience.canRunMultiDeviceSync || syncing}
                onClick={() => void runSyncNow()}
                data-testid="sync-now-button"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                {syncing ? 'Syncing...' : syncUiStatus.requiresAction ? 'Resume Sync' : 'Sync Now'}
              </Button>
            </div>

            {syncError && (
              <div
                role="alert"
                className="chamfer-xs border border-[var(--state-danger)]/60 bg-[var(--surface-canvas)] px-3.5 py-2.5 text-xs text-[var(--state-danger)]"
              >
                {syncError}
              </div>
            )}

            <label className="flex items-start justify-between gap-3 p-3.5 chamfer-sm border border-[var(--border-subtle)] bg-[var(--surface-canvas)] cursor-pointer">
              <div>
                <p className="text-sm font-medium text-[var(--ink-primary)]">Automatic Multi-Device Sync</p>
                <p className="text-xs text-[var(--ink-secondary)] mt-0.5">
                  Keeps your goals, milestones, habits, tasks, calendar, preferences, focus settings, and XP progress synced automatically.
                </p>
              </div>
              <input
                type="checkbox"
                data-testid="toggle-multidevice-sync"
                disabled={!account}
                checked={localState.multiDeviceSyncEnabled}
                onChange={(e) => updateSyncConsents({ multiDeviceSyncEnabled: e.target.checked })}
                className="w-4 h-4 mt-1 accent-[var(--accent-primary)] cursor-pointer"
              />
            </label>

            {adClassification?.isAdBlockerDetected && !isPaidPremium && (
              <div className="flex items-center justify-between gap-3 pt-2 border-t border-[var(--border-subtle)] text-xs text-[var(--state-warning)]">
                <span>An ad blocker was detected. Allow ads on Vossan AI to unlock Leaderboard and Community.</span>
                <Button size="sm" variant="secondary" onClick={() => void recheckAds()} disabled={adChecking}>
                  {adChecking ? 'Checking...' : 'Recheck'}
                </Button>
              </div>
            )}
          </ChamferPanel>

          {/* End-to-End Encrypted Private Sync (Enrollment, Device Approval, Recovery, Rotation & Sensitive Gate) */}
          <E2eeSyncPanel />

          {/* Manual Conflict Resolution UI */}
          {conflicts.length > 0 && (
            <ChamferPanel
              chamfer="lg"
              className="p-6 space-y-4 border-l-2 border-l-[var(--state-warning)]"
              data-testid="sync-conflicts-panel"
            >
              <div className="flex items-center gap-2 text-[var(--state-warning)]">
                <AlertTriangle className="w-5 h-5" />
                <h3 className="font-display text-sm font-semibold text-[var(--ink-primary)]">
                  Changes Need Your Choice ({conflicts.length})
                </h3>
              </div>
              <p className="text-xs text-[var(--ink-secondary)]">
                The same item was edited on two devices before syncing. Choose which version to keep.
              </p>
              <div className="space-y-3">
                {conflicts.map((c) => {
                  const isPrivateEncrypted = c.entityType === 'reflection' || c.entityType === 'coach_conversation';
                  const localTitle = isPrivateEncrypted
                    ? 'Saved version on this device (encrypted)'
                    : typeof c.localPayload?.title === 'string'
                      ? c.localPayload.title
                      : typeof c.localPayload?.name === 'string'
                        ? c.localPayload.name
                        : c.entityType;
                  const serverTitle = isPrivateEncrypted
                    ? 'Saved version from another device (encrypted)'
                    : typeof c.serverRecord.payload?.title === 'string'
                      ? c.serverRecord.payload.title
                      : typeof c.serverRecord.payload?.name === 'string'
                        ? c.serverRecord.payload.name
                        : c.entityType;
                  return (
                    <div
                      key={c.id}
                      className="p-4 chamfer-sm border border-[var(--border-subtle)] bg-[var(--surface-canvas)] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="text-xs space-y-1">
                        <p className="font-semibold text-[var(--ink-primary)] capitalize">
                          {c.entityType.replace('_', ' ')}
                        </p>
                        <p className="text-[var(--ink-secondary)]">
                          This device: <strong className="text-[var(--ink-primary)]">{localTitle}</strong> · Other device:{' '}
                          <strong className="text-[var(--ink-primary)]">{serverTitle}</strong>
                        </p>
                      </div>
                      <div className="flex gap-2">
                        <Button size="sm" variant="secondary" onClick={() => void resolveConflict(c.id, 'keep_server')}>
                          Keep Other Device
                        </Button>
                        <Button size="sm" variant="primary" onClick={() => void resolveConflict(c.id, 'keep_local')}>
                          Keep This Device
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </ChamferPanel>
          )}

          {/* XP Reward Reconciliation Notice (when cross-device reward conflicts occur) */}
          {unacknowledgedXpConflicts.length > 0 && (
            <ChamferPanel
              chamfer="md"
              className="p-5 space-y-3 border-l-2 border-l-[var(--state-warning)]"
              data-testid="xp-conflicts-panel"
            >
              <div className="flex items-center gap-2 text-[var(--state-warning)]">
                <AlertTriangle className="w-4 h-4" />
                <h3 className="font-display text-sm font-semibold text-[var(--ink-primary)]">
                  Progress Check ({unacknowledgedXpConflicts.length})
                </h3>
              </div>
              <p className="text-xs text-[var(--ink-secondary)]">
                We noticed a difference in recorded XP for the same activity across devices and kept the verified value automatically.
              </p>
              <div className="space-y-2">
                {unacknowledgedXpConflicts.map((item) => (
                  <div
                    key={item.id}
                    className="p-3 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-canvas)] flex items-center justify-between gap-3 text-xs"
                  >
                    <span className="text-[var(--ink-primary)]">
                      {item.conflict.keptRecord.label || 'Activity reward'} · Kept {item.conflict.keptRecord.xpAmount} XP
                    </span>
                    <Button size="sm" variant="secondary" onClick={() => void acknowledgeXpConflict(item.id)}>
                      Dismiss
                    </Button>
                  </div>
                ))}
              </div>
            </ChamferPanel>
          )}
          {/* Premium Cloud Backup & Restore Controls */}
          {account && (
            <ChamferPanel chamfer="md" className="p-5 space-y-3" data-testid="cloud-backup-panel">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <h3 className="font-display text-sm font-semibold text-[var(--ink-primary)]">
                    Cloud Backup & Restore
                  </h3>
                  <p className="text-xs text-[var(--ink-secondary)]">
                    Versioned D1 snapshots with SHA-256 integrity checks. Local IndexedDB always remains your primary store.
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={backupBusy || backupsLoading}
                  data-testid="create-cloud-backup-button"
                  onClick={async () => {
                    setBackupBusy(true);
                    setBackupFeedback(null);
                    try {
                      const created = await createCloudBackup();
                      setBackupFeedback(`Saved backup v${created.backupVersion} (${created.backupType}).`);
                    } catch (err) {
                      setBackupFeedback(err instanceof Error ? err.message : 'Unable to create cloud backup.');
                    } finally {
                      setBackupBusy(false);
                    }
                  }}
                >
                  {backupBusy ? 'Backing Up...' : cloudBackups.length > 0 ? 'Create Incremental Backup' : 'Create Initial Backup'}
                </Button>
              </div>

              {backupFeedback && (
                <p className="text-xs text-[var(--ink-secondary)]" role="status">
                  {backupFeedback}
                </p>
              )}

              {cloudBackups.length > 0 ? (
                <div className="space-y-2">
                  {cloudBackups.slice(0, 5).map((bkp) => (
                    <div
                      key={bkp.backupId}
                      className="p-3 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-canvas)] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                    >
                      <div className="space-y-0.5">
                        <p className="font-medium text-[var(--ink-primary)]">
                          v{bkp.backupVersion} · {bkp.backupType === 'incremental' ? 'Incremental' : 'Initial'} ·{' '}
                          {Math.max(1, Math.round(bkp.byteSize / 1024))} KB
                        </p>
                        <p className="text-[var(--ink-muted)] font-mono">
                          {new Date(bkp.createdAtIso).toLocaleString()} · SHA-256 {bkp.checksumSha256.slice(0, 12)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={backupBusy}
                          onClick={async () => {
                            setBackupBusy(true);
                            try {
                              const restored = await restoreCloudBackup(bkp.backupId);
                              setBackupFeedback(
                                `Restored backup v${restored.backupVersion} (${Object.keys(restored.entityCounts).length} collections).`,
                              );
                            } catch (err) {
                              setBackupFeedback(err instanceof Error ? err.message : 'Backup restore failed. Local data was left unchanged.');
                            } finally {
                              setBackupBusy(false);
                            }
                          }}
                        >
                          Preview & Restore
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={backupBusy}
                          onClick={() => setPendingBackupDelete(bkp)}
                        >
                          Delete
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[var(--ink-muted)]">
                  {backupsLoading ? 'Loading cloud backups...' : 'No cloud backups stored yet.'}
                </p>
              )}
            </ChamferPanel>
          )}
        </div>
      )}

      {/* 3. Always-Accessible Account Security, Email Verification, Devices, Sessions, Export & Deletion */}
      <AccountSecurityPanel />

      <ConfirmDialog
        open={Boolean(pendingBackupDelete)}
        title="Delete this cloud backup?"
        description={
          pendingBackupDelete
            ? `Backup v${pendingBackupDelete.backupVersion} will be permanently removed from your account. Local data on this device remains untouched.`
            : ''
        }
        confirmLabel="Delete backup"
        busy={backupBusy}
        onCancel={() => setPendingBackupDelete(null)}
        onConfirm={() => {
          const target = pendingBackupDelete;
          if (!target) return;
          setBackupBusy(true);
          void (async () => {
            try {
              await deleteCloudBackup(target.backupId);
              setBackupFeedback(`Deleted backup v${target.backupVersion}.`);
              setPendingBackupDelete(null);
            } catch (err) {
              setBackupFeedback(err instanceof Error ? err.message : 'Unable to delete this cloud backup.');
            } finally {
              setBackupBusy(false);
            }
          })();
        }}
      />
    </div>
  );
};
