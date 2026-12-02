import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cloud,
  Database,
  ExternalLink,
  FileText,
  Globe,
  Lock,
  Megaphone,
  Shield,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import {
  PLATFORM_ELIGIBILITY_POLICY_VERSION,
  createPlatformEligibilityDeclaration,
  evaluatePlatformEligibility,
  getAgeBandOptionsForJurisdiction,
  getJurisdictionRule,
  type AgeEligibilityBand,
} from '../../domain/eligibility';
import { useApp } from '../context/AppContext';
import { useLegalConsent } from '../context/LegalConsentContext';
import { usePremium } from '../context/PremiumContext';
import { PlatformEligibilitySelector } from './AgeConfirmationGate';
import { ChamferPanel } from '../design-system/hud';
import { Button, SectionHeader } from '../design-system/primitives';

function formatIsoTimestamp(iso: string | null | undefined): string {
  if (!iso) return 'Not recorded';
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) return iso;
  return new Date(parsed).toLocaleString();
}

export const ConsentManagementSection: React.FC = () => {
  const { services, data, updatePreferences, pushToast } = useApp();
  const { state, catalog, termsEvaluation } = useLegalConsent();
  const { localState, account, e2eeStatus, setAdConsentGranted, updateSyncConsents } = usePremium();
  const [historyOpen, setHistoryOpen] = useState(false);
  const [withdrawingAi, setWithdrawingAi] = useState(false);
  const [editingEligibility, setEditingEligibility] = useState(false);
  const [savingEligibility, setSavingEligibility] = useState(false);

  const platformDeclaration = data?.preferences.platformEligibility ?? null;
  const [draftJurisdiction, setDraftJurisdiction] = useState<string>(
    platformDeclaration?.declaredJurisdictionCode ?? '',
  );
  const [draftAgeBand, setDraftAgeBand] = useState<AgeEligibilityBand | ''>(
    platformDeclaration?.ageBand ?? '',
  );

  const eligibilityRule = getJurisdictionRule(platformDeclaration?.declaredJurisdictionCode);
  const cloudEligibilityEval = evaluatePlatformEligibility({
    declaration: platformDeclaration,
    feature: 'cloud_account',
  });
  const declaredBandOption = platformDeclaration
    ? getAgeBandOptionsForJurisdiction(platformDeclaration.declaredJurisdictionCode).find(
        (opt) => opt.band === platformDeclaration.ageBand,
      )
    : null;
  const customProviderEntries = Object.values(data?.preferences.customProviderEligibility ?? {});

  const aiDisclosureEntries = Object.entries(data?.preferences.aiDisclosures ?? {});
  const adKillSwitchDisabled = !services.ads.enabled;
  const adConsentGranted = localState.adConsentGranted;
  const adConsentLabel =
    localState.adConsentState === 'granted' || adConsentGranted
      ? 'Granted'
      : localState.adConsentState === 'denied'
        ? 'Denied'
        : 'Not granted';

  const canEnableCrossDeviceSync = localState.premiumModeEnabled && Boolean(account);
  const canEnableSensitiveSync =
    canEnableCrossDeviceSync && localState.multiDeviceSyncEnabled && e2eeStatus.readiness.ready;

  const termsStatusLabel =
    termsEvaluation.status === 'accepted'
      ? 'Accepted'
      : termsEvaluation.status === 'renewal_required'
        ? 'Renewal Required'
        : 'Not Yet Accepted';

  const handleWithdrawAiConsent = async () => {
    setWithdrawingAi(true);
    try {
      await updatePreferences({ aiDisclosures: {} });
      pushToast({
        title: 'AI processing consent withdrawn',
        description:
          'Future AI requests will require explicit disclosure approval before sending data to a third-party provider.',
        tone: 'info',
      });
    } finally {
      setWithdrawingAi(false);
    }
  };

  const handleOpenEligibilityEditor = () => {
    setDraftJurisdiction(platformDeclaration?.declaredJurisdictionCode ?? '');
    setDraftAgeBand(platformDeclaration?.ageBand ?? '');
    setEditingEligibility((prev) => !prev);
  };

  const handleSaveEligibility = async () => {
    if (!draftJurisdiction || !draftAgeBand) return;
    setSavingEligibility(true);
    try {
      const nextDeclaration = createPlatformEligibilityDeclaration({
        jurisdictionCode: draftJurisdiction,
        ageBand: draftAgeBand,
      });
      const prevHistory = Array.isArray(data?.preferences.eligibilityHistory)
        ? data.preferences.eligibilityHistory
        : [];
      await updatePreferences({
        platformEligibility: nextDeclaration,
        eligibilityHistory: [...prevHistory.slice(-19), nextDeclaration],
      });
      setEditingEligibility(false);
      pushToast({
        title: 'Region & age eligibility updated',
        description: 'Stored locally on this device with zero date-of-birth collection.',
        tone: 'info',
      });
    } finally {
      setSavingEligibility(false);
    }
  };

  const handleClearCustomProviderDeclarations = async () => {
    await updatePreferences({ customProviderEligibility: {} });
    pushToast({
      title: 'Custom provider eligibility declarations cleared',
      description: 'Future custom AI requests will require a fresh terms declaration before connecting.',
      tone: 'info',
    });
  };

  return (
    <section
      id="privacy-consent"
      data-testid="consent-management-section"
      className="space-y-5 scroll-mt-20"
    >
      <SectionHeader
        title="Privacy & Consent"
        subtitle="Review policy versions and manage every optional permission independently. Optional consents are never bundled and default to off."
        action={
          <Link to="/legal">
            <Button variant="secondary" size="sm">
              <FileText className="w-3.5 h-3.5" />
              <span>Policy Center</span>
            </Button>
          </Link>
        }
      />

      {/* 0) Platform & AI Provider Eligibility (Independent from Legal Terms & Optional Consents) */}
      <ChamferPanel chamfer="md" className="p-5 sm:p-6 space-y-4" data-testid="eligibility-management-section">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Globe className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
              <h3 className="font-display text-sm font-semibold tracking-wide text-[var(--ink-primary)]">
                Platform &amp; AI Provider Eligibility
              </h3>
            </div>
            <p className="text-xs text-[var(--ink-secondary)]">
              Region and age-range eligibility policy <span className="font-mono">v{PLATFORM_ELIGIBILITY_POLICY_VERSION}</span>. Managed separately from Terms acceptance and third-party AI provider rules.
            </p>
          </div>
          <Button variant="secondary" size="sm" onClick={handleOpenEligibilityEditor}>
            {editingEligibility ? 'Close Editor' : 'Update Region & Age Declaration'}
          </Button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs bg-[var(--surface-subtle)] border border-[var(--border-subtle)] chamfer-sm p-3.5">
          <div>
            <p className="text-[var(--ink-muted)] font-mono uppercase tracking-[0.06em]">Declared Region</p>
            <p className="text-[var(--ink-primary)] font-medium mt-0.5">
              {eligibilityRule?.displayName ?? 'Not declared yet'}
            </p>
          </div>
          <div>
            <p className="text-[var(--ink-muted)] font-mono uppercase tracking-[0.06em]">Age Range</p>
            <p className="text-[var(--ink-primary)] font-medium mt-0.5">
              {declaredBandOption?.label ?? platformDeclaration?.ageBand ?? 'Not declared yet'}
            </p>
          </div>
          <div>
            <p className="text-[var(--ink-muted)] font-mono uppercase tracking-[0.06em]">Cloud &amp; Account Status</p>
            <p className="text-[var(--ink-primary)] font-medium mt-0.5">
              {cloudEligibilityEval.allowed ? 'Eligible' : cloudEligibilityEval.status.replace(/_/g, ' ')}
            </p>
          </div>
        </div>

        <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
          {cloudEligibilityEval.message} Recorded at: {formatIsoTimestamp(platformDeclaration?.declaredAtIso)}.
        </p>

        {editingEligibility && (
          <div className="space-y-3 pt-1">
            <PlatformEligibilitySelector
              compact
              jurisdictionCode={draftJurisdiction}
              ageBand={draftAgeBand}
              onJurisdictionChange={(code) => {
                setDraftJurisdiction(code);
                const opts = getAgeBandOptionsForJurisdiction(code || 'OTHER');
                if (draftAgeBand && !opts.some((o) => o.band === draftAgeBand)) {
                  setDraftAgeBand('');
                }
              }}
              onAgeBandChange={(band) => setDraftAgeBand(band)}
            />
            <div className="flex flex-wrap gap-2">
              <Button
                variant="primary"
                size="sm"
                disabled={savingEligibility || !draftJurisdiction || !draftAgeBand}
                onClick={handleSaveEligibility}
              >
                {savingEligibility ? 'Saving...' : 'Save Eligibility Declaration'}
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setEditingEligibility(false)}>
                Cancel
              </Button>
            </div>
          </div>
        )}

        <div className="pt-2 border-t border-[var(--border-subtle)] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div className="space-y-1">
            <p className="text-xs font-medium text-[var(--ink-primary)]">
              Custom AI Provider Eligibility Declarations ({customProviderEntries.length})
            </p>
            {customProviderEntries.length === 0 ? (
              <p className="text-xs text-[var(--ink-muted)]">
                No custom AI provider declarations stored on this device.
              </p>
            ) : (
              <ul className="space-y-1 text-xs text-[var(--ink-muted)]">
                {customProviderEntries.map((entry) => (
                  <li key={entry.providerKey} className="font-mono">
                    {entry.providerHost} · min age:{' '}
                    {entry.providerMinimumAgeKnown ? `${entry.providerMinimumAge ?? 0}+` : 'unknown'} · unverified by Vossan
                  </li>
                ))}
              </ul>
            )}
          </div>
          {customProviderEntries.length > 0 && (
            <Button variant="secondary" size="sm" onClick={handleClearCustomProviderDeclarations}>
              Clear Provider Declarations
            </Button>
          )}
        </div>
      </ChamferPanel>

      {/* a) Legal Policy Acceptance & Versions */}
      <ChamferPanel chamfer="md" className="p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Shield className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
              <h3 className="font-display text-sm font-semibold tracking-wide text-[var(--ink-primary)]">
                Legal Policy Acceptance &amp; Versions
              </h3>
            </div>
            <p className="text-xs text-[var(--ink-secondary)]">
              Current Terms of Service version: <span className="font-mono">v{termsEvaluation.currentPolicyVersion}</span>
            </p>
          </div>

          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-mono chamfer-xs border self-start ${
              termsEvaluation.status === 'accepted'
                ? 'border-[var(--state-success)]/40 bg-[var(--state-success)]/10 text-[var(--ink-primary)]'
                : 'border-[var(--state-warning)]/40 bg-[var(--state-warning)]/10 text-[var(--ink-primary)]'
            }`}
          >
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span>{termsStatusLabel}</span>
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs bg-[var(--surface-subtle)] border border-[var(--border-subtle)] chamfer-sm p-3.5">
          <div>
            <p className="text-[var(--ink-muted)] font-mono uppercase tracking-[0.06em]">Accepted Version</p>
            <p className="text-[var(--ink-primary)] font-medium mt-0.5">
              {termsEvaluation.latestRecord ? `v${termsEvaluation.latestRecord.policyVersion}` : 'None yet'}
            </p>
          </div>
          <div>
            <p className="text-[var(--ink-muted)] font-mono uppercase tracking-[0.06em]">Recorded At</p>
            <p className="text-[var(--ink-primary)] font-medium mt-0.5">
              {formatIsoTimestamp(termsEvaluation.latestRecord?.acceptedAtIso)}
            </p>
          </div>
        </div>

        <div className="space-y-2">
          <button
            type="button"
            onClick={() => setHistoryOpen((prev) => !prev)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer"
          >
            {historyOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            <span>Acceptance History ({state.acceptanceHistory.length})</span>
          </button>

          {historyOpen && (
            <div className="border border-[var(--border-subtle)] bg-[var(--surface-subtle)] chamfer-sm p-3 space-y-2">
              {state.acceptanceHistory.length === 0 ? (
                <p className="text-xs text-[var(--ink-muted)]">No acceptance records stored yet on this device.</p>
              ) : (
                <ul className="space-y-1.5 text-xs">
                  {[...state.acceptanceHistory].reverse().map((record, index) => (
                    <li
                      key={`${record.policyId}-${record.acceptedAtIso}-${index}`}
                      className="flex flex-wrap items-center justify-between gap-2 py-1 border-b border-[var(--border-subtle)] last:border-b-0"
                    >
                      <span className="text-[var(--ink-primary)] font-medium">
                        {record.policyId} <span className="font-mono text-[var(--ink-muted)]">v{record.policyVersion}</span>{' '}
                        <span className="text-[var(--ink-muted)]">({record.acceptanceType})</span>
                      </span>
                      <span className="text-[var(--ink-muted)] font-mono">
                        {formatIsoTimestamp(record.acceptedAtIso)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>

        <div className="pt-2 border-t border-[var(--border-subtle)]">
          <p className="text-[11px] font-mono uppercase tracking-[0.08em] text-[var(--ink-muted)] mb-2">
            Current Policy Disclosures
          </p>
          <div className="flex flex-wrap gap-2">
            {catalog.map((policy) => (
              <Link
                key={policy.id}
                to={policy.route}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-elevated)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:border-[var(--border-strong)] transition-colors"
              >
                <span>{policy.title}</span>
                <span className="font-mono text-[10px] text-[var(--ink-muted)]">v{policy.version}</span>
              </Link>
            ))}
          </div>
        </div>
      </ChamferPanel>

      {/* b) Independent Optional Consents */}
      <ChamferPanel chamfer="md" className="p-5 sm:p-6 space-y-4">
        <div className="space-y-1">
          <h3 className="font-display text-sm font-semibold tracking-wide text-[var(--ink-primary)]">
            Independent Optional Consents
          </h3>
          <p className="text-xs text-[var(--ink-secondary)]">
            Each permission below is controlled separately and takes effect immediately.
          </p>
        </div>

        <div className="divide-y divide-[var(--border-subtle)]">
          {/* 1. Personalized Advertising */}
          <div className="py-4 first:pt-1 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="space-y-1 max-w-2xl">
              <div className="flex items-center gap-2">
                <Megaphone className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
                <p className="text-sm font-semibold text-[var(--ink-primary)]">Personalized Advertising</p>
                <span className="text-[11px] font-mono px-2 py-0.5 chamfer-xs bg-[var(--surface-subtle)] border border-[var(--border-subtle)] text-[var(--ink-secondary)]">
                  {adConsentLabel}
                </span>
              </div>
              <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
                {adKillSwitchDisabled
                  ? 'The global advertising kill switch is currently disabled in this build, so no ad scripts load regardless of preference. Withdrawing consent immediately records your preference as denied.'
                  : 'Controls whether advertising scripts may initialize in eligible Free Premium Preview slots. Withdrawing consent immediately sets ad consent to denied.'}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {adConsentGranted ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setAdConsentGranted(false);
                    pushToast({
                      title: 'Advertising consent withdrawn',
                      description: 'Advertising consent is now set to denied.',
                      tone: 'info',
                    });
                  }}
                >
                  Withdraw Consent
                </Button>
              ) : (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setAdConsentGranted(true);
                    pushToast({
                      title: 'Advertising preference updated',
                      description: adKillSwitchDisabled
                        ? 'Preference recorded, though global advertising remains disabled in this build.'
                        : 'Advertising consent granted.',
                      tone: 'info',
                    });
                  }}
                >
                  Grant Consent
                </Button>
              )}
            </div>
          </div>

          {/* 2. Optional Analytics */}
          <div className="py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="space-y-1 max-w-2xl">
              <div className="flex items-center gap-2">
                <Shield className="w-4 h-4 text-[var(--ink-muted)] shrink-0" />
                <p className="text-sm font-semibold text-[var(--ink-primary)]">Optional Analytics</p>
                <span className="text-[11px] font-mono px-2 py-0.5 chamfer-xs bg-[var(--surface-subtle)] border border-[var(--border-subtle)] text-[var(--ink-muted)]">
                  Disabled / Not Available
                </span>
              </div>
              <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
                Vossan does not include third-party analytics SDKs in this build.
              </p>
            </div>
            <span className="text-xs font-mono text-[var(--ink-muted)] shrink-0">Off</span>
          </div>

          {/* 3. Third-Party AI Processing */}
          <div className="py-4 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
            <div className="space-y-1.5 max-w-2xl">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
                <p className="text-sm font-semibold text-[var(--ink-primary)]">Third-Party AI Processing</p>
                <span className="text-[11px] font-mono px-2 py-0.5 chamfer-xs bg-[var(--surface-subtle)] border border-[var(--border-subtle)] text-[var(--ink-secondary)]">
                  {aiDisclosureEntries.length > 0
                    ? `${aiDisclosureEntries.length} Active`
                    : 'Not Consented'}
                </span>
              </div>
              <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
                Sending prompts or media to an external AI provider requires explicit disclosure consent. Withdrawing
                consent immediately blocks subsequent AI calls until you re-consent.
              </p>
              {aiDisclosureEntries.length > 0 && (
                <ul className="pt-1 space-y-1 text-xs text-[var(--ink-muted)]">
                  {aiDisclosureEntries.map(([key, record]) => (
                    <li key={key} className="font-mono">
                      {record.providerKey} ({record.purpose}) — disclosure v{record.disclosureVersion} ·{' '}
                      {formatIsoTimestamp(record.consentedAt)}
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="shrink-0">
              <Button
                variant="secondary"
                size="sm"
                disabled={aiDisclosureEntries.length === 0 || withdrawingAi}
                onClick={handleWithdrawAiConsent}
              >
                Withdraw AI Consent
              </Button>
            </div>
          </div>

          {/* 4. Premium Cross-Device Sync */}
          <div className="py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="space-y-1 max-w-2xl">
              <div className="flex items-center gap-2">
                <Cloud className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
                <p className="text-sm font-semibold text-[var(--ink-primary)]">Premium Cross-Device Sync</p>
                <span className="text-[11px] font-mono px-2 py-0.5 chamfer-xs bg-[var(--surface-subtle)] border border-[var(--border-subtle)] text-[var(--ink-secondary)]">
                  {localState.multiDeviceSyncEnabled ? 'Enabled' : 'Off'}
                </span>
              </div>
              <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
                {!localState.premiumModeEnabled
                  ? 'Disabled while Free Local-First mode is active to preserve full local isolation.'
                  : !account
                    ? 'Sign in to an optional Premium cloud account on the Profile page to enable cross-device sync.'
                    : 'Syncs core workspace records across your approved Premium devices. You can withdraw this permission at any time.'}
              </p>
            </div>
            <div className="shrink-0">
              <Button
                variant="secondary"
                size="sm"
                disabled={!localState.multiDeviceSyncEnabled && !canEnableCrossDeviceSync}
                onClick={() => {
                  const next = !localState.multiDeviceSyncEnabled;
                  updateSyncConsents({ multiDeviceSyncEnabled: next });
                  pushToast({
                    title: next ? 'Cross-device sync enabled' : 'Cross-device sync withdrawn',
                    tone: 'info',
                  });
                }}
              >
                {localState.multiDeviceSyncEnabled ? 'Withdraw Sync Consent' : 'Enable Sync'}
              </Button>
            </div>
          </div>

          {/* 5. Reflection Sync (E2EE) */}
          <div className="py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="space-y-1 max-w-2xl">
              <div className="flex items-center gap-2">
                <Lock className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
                <p className="text-sm font-semibold text-[var(--ink-primary)]">
                  Reflection Sync (End-to-End Encrypted)
                </p>
                <span className="text-[11px] font-mono px-2 py-0.5 chamfer-xs bg-[var(--surface-subtle)] border border-[var(--border-subtle)] text-[var(--ink-secondary)]">
                  {localState.syncReflections ? 'Enabled' : 'Off'}
                </span>
              </div>
              <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
                {canEnableSensitiveSync
                  ? 'Encrypts personal reflections on-device with AES-256-GCM before syncing.'
                  : `Requires Premium Mode, Cross-Device Sync, and End-to-End Encryption readiness. ${e2eeStatus.readiness.userSummary}`}
              </p>
            </div>
            <div className="shrink-0">
              <Button
                variant="secondary"
                size="sm"
                disabled={!localState.syncReflections && !canEnableSensitiveSync}
                onClick={() => {
                  const next = !localState.syncReflections;
                  updateSyncConsents({ syncReflections: next });
                  pushToast({
                    title: next ? 'Encrypted reflection sync enabled' : 'Reflection sync withdrawn',
                    tone: 'info',
                  });
                }}
              >
                {localState.syncReflections ? 'Withdraw Consent' : 'Enable Reflection Sync'}
              </Button>
            </div>
          </div>

          {/* 6. AI Conversation History Sync (E2EE) */}
          <div className="py-4 last:pb-1 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="space-y-1 max-w-2xl">
              <div className="flex items-center gap-2">
                <Lock className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
                <p className="text-sm font-semibold text-[var(--ink-primary)]">
                  AI Conversation History Sync (End-to-End Encrypted)
                </p>
                <span className="text-[11px] font-mono px-2 py-0.5 chamfer-xs bg-[var(--surface-subtle)] border border-[var(--border-subtle)] text-[var(--ink-secondary)]">
                  {localState.syncCoachHistory ? 'Enabled' : 'Off'}
                </span>
              </div>
              <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
                {canEnableSensitiveSync
                  ? 'Encrypts AI coach conversation history on-device with AES-256-GCM before syncing.'
                  : `Requires Premium Mode, Cross-Device Sync, and End-to-End Encryption readiness. ${e2eeStatus.readiness.userSummary}`}
              </p>
            </div>
            <div className="shrink-0">
              <Button
                variant="secondary"
                size="sm"
                disabled={!localState.syncCoachHistory && !canEnableSensitiveSync}
                onClick={() => {
                  const next = !localState.syncCoachHistory;
                  updateSyncConsents({ syncCoachHistory: next });
                  pushToast({
                    title: next
                      ? 'Encrypted AI history sync enabled'
                      : 'AI conversation history sync withdrawn',
                    tone: 'info',
                  });
                }}
              >
                {localState.syncCoachHistory ? 'Withdraw Consent' : 'Enable AI History Sync'}
              </Button>
            </div>
          </div>
        </div>
      </ChamferPanel>

      {/* c) Data Portability & Deletion Links */}
      <ChamferPanel chamfer="md" className="p-5 sm:p-6 space-y-3">
        <div className="flex items-center gap-2">
          <Database className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
          <h3 className="font-display text-sm font-semibold tracking-wide text-[var(--ink-primary)]">
            Data Portability &amp; Deletion
          </h3>
        </div>
        <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
          Export your local browser workspace as JSON, reset local storage, or manage optional Premium cloud
          account export and permanent deletion.
        </p>
        <div className="flex flex-wrap gap-2 pt-1">
          <Link to="/data">
            <Button variant="secondary" size="sm">
              <Database className="w-3.5 h-3.5" />
              <span>Export or Reset Local Data</span>
              <ExternalLink className="w-3 h-3" />
            </Button>
          </Link>
          <Link to="/profile">
            <Button variant="secondary" size="sm">
              <UserCheck className="w-3.5 h-3.5" />
              <span>Cloud Account Export &amp; Deletion</span>
              <ExternalLink className="w-3 h-3" />
            </Button>
          </Link>
        </div>
      </ChamferPanel>
    </section>
  );
};
