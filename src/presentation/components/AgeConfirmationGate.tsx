import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Globe, Info, ShieldAlert, ShieldCheck } from 'lucide-react';
import { APP_CONFIG } from '../../config/appConfig';
import {
  JURISDICTION_ELIGIBILITY_REGISTRY,
  PLATFORM_ELIGIBILITY_POLICY_VERSION,
  createPlatformEligibilityDeclaration,
  evaluateLegacyAgeConsentMigration,
  evaluatePlatformEligibility,
  getAgeBandOptionsForJurisdiction,
  getJurisdictionRule,
  type AgeEligibilityBand,
  type LegacyAgeConsentInput,
  type PlatformEligibilityDeclaration,
} from '../../domain/eligibility';
import { useApp } from '../context/AppContext';
import { AmbientCommandBackdrop, ChamferPanel } from '../design-system/hud';
import { Button } from '../design-system/primitives';
import { playInterfaceSound } from '../design-system/sound';
import { MeridianMark } from '../layout/AppShell';

export interface PlatformEligibilitySelectorProps {
  jurisdictionCode: string;
  ageBand: AgeEligibilityBand | '';
  onJurisdictionChange: (code: string) => void;
  onAgeBandChange: (band: AgeEligibilityBand) => void;
  error?: string | null;
  legacyAdultHint?: boolean;
  compact?: boolean;
}

/**
 * Data-minimizing Platform Eligibility Selector.
 *
 * Privacy & Honesty Invariants:
 * - Collects ONLY a user-declared country/region and an age eligibility band (NEVER date of birth).
 * - Never infers legal jurisdiction silently from IP geolocation.
 * - Never presents an unverified checkbox as verified parental or guardian consent.
 * - Clearly separates local-only availability from cloud/AI feature eligibility.
 */
export const PlatformEligibilitySelector: React.FC<PlatformEligibilitySelectorProps> = ({
  jurisdictionCode,
  ageBand,
  onJurisdictionChange,
  onAgeBandChange,
  error = null,
  legacyAdultHint = false,
  compact = false,
}) => {
  const rule = useMemo(() => getJurisdictionRule(jurisdictionCode), [jurisdictionCode]);
  const bandOptions = useMemo(
    () => getAgeBandOptionsForJurisdiction(jurisdictionCode || 'OTHER'),
    [jurisdictionCode],
  );

  const previewDeclaration = useMemo(() => {
    if (!jurisdictionCode || !ageBand) return null;
    return createPlatformEligibilityDeclaration({
      jurisdictionCode,
      ageBand,
    });
  }, [jurisdictionCode, ageBand]);

  const localEval = useMemo(
    () =>
      previewDeclaration
        ? evaluatePlatformEligibility({ declaration: previewDeclaration, feature: 'local_workspace' })
        : null,
    [previewDeclaration],
  );

  const cloudEval = useMemo(
    () =>
      previewDeclaration
        ? evaluatePlatformEligibility({ declaration: previewDeclaration, feature: 'cloud_account' })
        : null,
    [previewDeclaration],
  );

  return (
    <div
      data-testid="platform-eligibility-selector"
      className={`chamfer-sm border border-[var(--border-subtle)] bg-[var(--surface-canvas)] ${
        compact ? 'p-4 space-y-3.5' : 'p-5 space-y-4'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <Globe className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
            <p className="font-display text-sm font-semibold text-[var(--ink-primary)]">
              Region &amp; Age Eligibility
            </p>
          </div>
          <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
            Select your country or region and age range. Vossan never asks for your date of birth and never guesses your legal region from your IP address.
          </p>
        </div>
        <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--ink-muted)] shrink-0">
          Policy v{PLATFORM_ELIGIBILITY_POLICY_VERSION}
        </span>
      </div>

      {legacyAdultHint && (
        <div
          data-testid="legacy-adult-migration-notice"
          className="chamfer-xs border border-[var(--accent-primary)]/40 bg-[var(--accent-soft)] px-3 py-2 text-xs text-[var(--ink-secondary)]"
        >
          Your previous 18+ confirmation is preserved — select your country or region below to update to our regional eligibility policy. Your local data stays intact.
        </div>
      )}

      {/* Country / Region Selection */}
      <div className="space-y-1.5">
        <label
          htmlFor="eligibility-jurisdiction-select"
          className="block text-xs font-medium text-[var(--ink-secondary)]"
        >
          Country or region (self-declared)
        </label>
        <select
          id="eligibility-jurisdiction-select"
          data-testid="eligibility-jurisdiction-select"
          value={jurisdictionCode}
          onChange={(e) => {
            playInterfaceSound('toggle');
            onJurisdictionChange(e.target.value);
          }}
          className="w-full chamfer-xs border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 py-2.5 text-base sm:text-sm text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent-primary)] min-h-[44px] sm:min-h-[42px]"
        >
          <option value="">Select your country or region...</option>
          {JURISDICTION_ELIGIBILITY_REGISTRY.map((entry) => (
            <option key={entry.jurisdictionCode} value={entry.jurisdictionCode}>
              {entry.displayName}
            </option>
          ))}
        </select>
        {rule && (
          <p className="text-[11px] text-[var(--ink-muted)] leading-relaxed">
            {rule.eligibilityRuleSummary}
          </p>
        )}
      </div>

      {/* Age Eligibility Band Selection (Zero Date of Birth) */}
      <fieldset className="space-y-2" disabled={!jurisdictionCode}>
        <legend className="text-xs font-medium text-[var(--ink-secondary)]">
          Age range
        </legend>
        <div
          className="grid grid-cols-1 sm:grid-cols-2 gap-2"
          role="radiogroup"
          aria-label="Age eligibility range"
        >
          {bandOptions.map((opt) => {
            const selected = ageBand === opt.band;
            return (
              <button
                key={opt.band}
                type="button"
                role="radio"
                aria-checked={selected}
                data-testid={`age-band-${opt.band}`}
                disabled={!jurisdictionCode}
                onClick={() => {
                  playInterfaceSound('toggle');
                  onAgeBandChange(opt.band);
                }}
                className={`text-left px-3 py-2.5 chamfer-xs border transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                  selected
                    ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                    : 'border-[var(--border-subtle)] bg-[var(--surface-elevated)] hover:border-[var(--border-strong)]'
                }`}
              >
                <span className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[var(--ink-primary)]">{opt.label}</span>
                  {selected && <CheckCircle2 className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0" />}
                </span>
                <span className="block text-[11px] text-[var(--ink-muted)] mt-0.5 leading-snug">
                  {opt.description}
                </span>
              </button>
            );
          })}
        </div>
      </fieldset>

      {/* Honest Live Feature Boundary Preview */}
      {localEval && cloudEval && (
        <div
          data-testid="eligibility-preview-status"
          data-status={cloudEval.status}
          className={`chamfer-xs border p-3 text-xs flex items-start gap-2.5 ${
            cloudEval.allowed
              ? 'border-[var(--state-success)]/45 bg-[var(--state-success)]/8 text-[var(--ink-primary)]'
              : 'border-[var(--state-warning)]/50 bg-[var(--state-warning)]/8 text-[var(--ink-primary)]'
          }`}
        >
          {cloudEval.allowed ? (
            <ShieldCheck className="w-4 h-4 text-[var(--state-success)] shrink-0 mt-0.5" />
          ) : (
            <ShieldAlert className="w-4 h-4 text-[var(--state-warning)] shrink-0 mt-0.5" />
          )}
          <div className="space-y-1 leading-relaxed">
            <p className="font-semibold">
              {cloudEval.allowed
                ? 'Local Workspace & Optional Cloud Features Available'
                : cloudEval.status === 'guardian_consent_required'
                  ? 'Local-Only Mode Available · Guardian Consent Required for Cloud & AI'
                  : cloudEval.status === 'unknown'
                    ? 'Local-Only Mode Available · Region Rules Not Yet Mapped'
                    : 'Local-Only Mode Available · Youth Safeguards Active'}
            </p>
            <p className="text-[var(--ink-secondary)]">{cloudEval.message}</p>
            {!cloudEval.allowed && localEval.allowed && (
              <p className="text-[11px] text-[var(--ink-muted)]">
                Your local-first browser workspace stays available on this device with zero cloud account data collection.
              </p>
            )}
          </div>
        </div>
      )}

      <p className="text-[11px] text-[var(--ink-muted)] flex items-start gap-1.5 leading-relaxed">
        <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[var(--ink-muted)]" />
        <span>
          Self-declaration is not verified age assurance or verified parental consent. Individual third-party AI providers enforce separate terms and age rules.{' '}
          <Link to="/legal/privacy" className="text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline">
            Privacy Policy
          </Link>
        </span>
      </p>

      {error && (
        <p role="alert" data-testid="eligibility-error" className="text-xs text-[var(--state-danger)]">
          {error}
        </p>
      )}
    </div>
  );
};

export interface PlatformEligibilityGateViewProps {
  existingDeclaration?: PlatformEligibilityDeclaration | null;
  existingPolicyVersion?: number | null;
  legacyAgeConsent?: LegacyAgeConsentInput | null;
  jurisdictionCode: string;
  ageBand: AgeEligibilityBand | '';
  saving?: boolean;
  error?: string | null;
  onJurisdictionChange: (code: string) => void;
  onAgeBandChange: (band: AgeEligibilityBand) => void;
  onSubmit: (e: React.FormEvent) => void;
}

export const PlatformEligibilityGateView: React.FC<PlatformEligibilityGateViewProps> = ({
  existingDeclaration,
  existingPolicyVersion,
  legacyAgeConsent,
  jurisdictionCode,
  ageBand,
  saving = false,
  error = null,
  onJurisdictionChange,
  onAgeBandChange,
  onSubmit,
}) => {
  const migration = evaluateLegacyAgeConsentMigration(existingDeclaration, legacyAgeConsent);
  const isPolicyUpdate =
    Boolean(
      existingDeclaration && existingDeclaration.policyVersion !== PLATFORM_ELIGIBILITY_POLICY_VERSION,
    ) ||
    (typeof existingPolicyVersion === 'number' &&
      existingPolicyVersion !== PLATFORM_ELIGIBILITY_POLICY_VERSION);

  const canSubmit = Boolean(jurisdictionCode && ageBand) && !saving;

  return (
    <div
      data-testid="platform-eligibility-gate"
      className="relative min-h-screen bg-[var(--surface-canvas)] text-[var(--ink-primary)] flex items-center justify-center p-4 sm:p-6 overflow-x-clip"
    >
      <AmbientCommandBackdrop />

      <ChamferPanel chamfer="lg" brackets accentTop className="relative z-10 w-full max-w-xl p-6 sm:p-8 space-y-6">
        <div className="flex items-center justify-between gap-3 pb-4 border-b border-[var(--border-subtle)]">
          <div className="flex items-center gap-2.5">
            <MeridianMark className="w-6 h-6" />
            <span className="font-display text-sm font-bold tracking-[0.12em] uppercase">
              {APP_CONFIG.name}
            </span>
          </div>
          <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">
            Platform Eligibility
          </span>
        </div>

        <div className="space-y-2">
          <div className="flex items-center gap-2 text-[var(--accent-primary)]">
            <ShieldCheck className="w-5 h-5 shrink-0" />
            <h1 className="font-display text-xl font-bold tracking-tight text-[var(--ink-primary)]">
              {migration.needsJurisdictionConfirmation
                ? 'Confirm Your Country or Region'
                : isPolicyUpdate
                  ? 'Updated Regional Eligibility Policy'
                  : 'Confirm Your Region & Age Range'}
            </h1>
          </div>
          <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">
            {migration.needsJurisdictionConfirmation
              ? `${APP_CONFIG.name} now applies regional eligibility rules instead of a single global 18+ restriction. Select your country or region to continue without losing any local workspace data.`
              : isPolicyUpdate
                ? `Our platform eligibility policy has been updated to version ${PLATFORM_ELIGIBILITY_POLICY_VERSION}. Confirm your country or region and age range below to continue.`
                : `${APP_CONFIG.name} adapts cloud, community, and AI access to applicable regional requirements while keeping local-first tools private on your device.`}
          </p>
        </div>

        <form onSubmit={onSubmit} className="space-y-4">
          <PlatformEligibilitySelector
            jurisdictionCode={jurisdictionCode}
            ageBand={ageBand}
            onJurisdictionChange={onJurisdictionChange}
            onAgeBandChange={onAgeBandChange}
            error={error}
            legacyAdultHint={migration.needsJurisdictionConfirmation}
          />

          <div className="flex items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-3 text-xs text-[var(--ink-secondary)]">
              <Link to="/legal/privacy" className="hover:text-[var(--ink-primary)] hover:underline">
                Privacy Policy
              </Link>
              <Link to="/legal/terms" className="hover:text-[var(--ink-primary)] hover:underline">
                Terms of Service
              </Link>
            </div>
            <Button type="submit" disabled={!canSubmit} data-testid="eligibility-gate-continue">
              {saving ? 'Saving...' : 'Save & Continue'}
              <ArrowRight className="w-4 h-4" />
            </Button>
          </div>
        </form>
      </ChamferPanel>
    </div>
  );
};

export interface PlatformEligibilityGateProps {
  existingDeclaration?: PlatformEligibilityDeclaration | null;
  existingPolicyVersion?: number | null;
  legacyAgeConsent?: LegacyAgeConsentInput | null;
  onConfirmed?: (declaration: PlatformEligibilityDeclaration) => void;
}

export const PlatformEligibilityGate: React.FC<PlatformEligibilityGateProps> = ({
  existingDeclaration,
  existingPolicyVersion,
  legacyAgeConsent,
  onConfirmed,
}) => {
  const { data, updatePreferences } = useApp();
  const effectiveExisting = existingDeclaration ?? data?.preferences.platformEligibility ?? null;
  const effectiveLegacy = legacyAgeConsent ?? data?.preferences.ageConsent ?? null;
  const migration = evaluateLegacyAgeConsentMigration(effectiveExisting, effectiveLegacy);

  const [jurisdictionCode, setJurisdictionCode] = useState<string>(
    effectiveExisting?.declaredJurisdictionCode ?? '',
  );
  const [ageBand, setAgeBand] = useState<AgeEligibilityBand | ''>(() => {
    if (effectiveExisting?.ageBand) return effectiveExisting.ageBand;
    if (migration.needsJurisdictionConfirmation) return '18_plus';
    return '';
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleJurisdictionChange = (nextCode: string) => {
    setJurisdictionCode(nextCode);
    setError(null);
    if (nextCode) {
      const validBands = getAgeBandOptionsForJurisdiction(nextCode).map((o) => o.band);
      if (ageBand && !validBands.includes(ageBand)) {
        setAgeBand('');
      }
    }
  };

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!jurisdictionCode) {
      setError('Select your country or region to continue.');
      return;
    }
    if (!ageBand) {
      setError('Select your age range to continue.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const declaration = createPlatformEligibilityDeclaration({
        jurisdictionCode,
        ageBand,
      });
      const history = [...(data?.preferences.eligibilityHistory ?? []), declaration].slice(-12);
      await updatePreferences({
        platformEligibility: declaration,
        eligibilityHistory: history,
      });
      playInterfaceSound('complete');
      onConfirmed?.(declaration);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save eligibility declaration.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <PlatformEligibilityGateView
      existingDeclaration={effectiveExisting}
      existingPolicyVersion={existingPolicyVersion}
      legacyAgeConsent={effectiveLegacy}
      jurisdictionCode={jurisdictionCode}
      ageBand={ageBand}
      saving={saving}
      error={error}
      onJurisdictionChange={handleJurisdictionChange}
      onAgeBandChange={(next) => {
        setAgeBand(next);
        setError(null);
      }}
      onSubmit={handleConfirm}
    />
  );
};

// Backward-compatible named aliases so route imports remain clean without duplicate gates
export const AgeConfirmationGate = PlatformEligibilityGate;
export const AgeConfirmationGateView = PlatformEligibilityGateView;
