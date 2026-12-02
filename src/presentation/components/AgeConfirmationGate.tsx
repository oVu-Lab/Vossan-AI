import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ShieldCheck } from 'lucide-react';
import { APP_CONFIG } from '../../config/appConfig';
import {
  AGE_CONFIRMATION_CHECKBOX_TEXT,
  AGE_POLICY_VERSION,
  createAgePolicyConsentRecord,
} from '../../domain/permissions';
import { useApp } from '../context/AppContext';
import { AmbientCommandBackdrop, ChamferPanel } from '../design-system/hud';
import { Button } from '../design-system/primitives';
import { playInterfaceSound } from '../design-system/sound';
import { MeridianMark } from '../layout/AppShell';

export interface AgeConfirmationCheckboxProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  error?: string | null;
  testId?: string;
}

export const AgeConfirmationCheckbox: React.FC<AgeConfirmationCheckboxProps> = ({
  checked,
  onChange,
  error,
  testId = 'age-confirmation-checkbox',
}) => {
  return (
    <div className="space-y-2">
      <label
        className={`flex items-start gap-3 p-3.5 chamfer-sm border cursor-pointer transition-colors ${
          checked
            ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
            : error
              ? 'border-[var(--state-danger)]/70 bg-[var(--surface-canvas)]'
              : 'border-[var(--border-subtle)] bg-[var(--surface-canvas)] hover:border-[var(--border-strong)]'
        }`}
      >
        <input
          type="checkbox"
          data-testid={testId}
          checked={checked}
          onChange={(e) => {
            playInterfaceSound('toggle');
            onChange(e.target.checked);
          }}
          className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--accent-primary)] cursor-pointer"
        />
        <span className="space-y-1 text-left">
          <span className="block text-sm font-semibold text-[var(--ink-primary)]">
            {AGE_CONFIRMATION_CHECKBOX_TEXT}
          </span>
          <span className="block text-xs text-[var(--ink-secondary)] leading-relaxed">
            {APP_CONFIG.name} is available only to users aged 18 or older under our{' '}
            <Link to="/privacy" className="text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline">
              Privacy Policy &amp; Terms
            </Link>{' '}
            (policy v{AGE_POLICY_VERSION}).
          </span>
        </span>
      </label>
      {error && (
        <p role="alert" data-testid="age-confirmation-error" className="text-xs text-[var(--state-danger)]">
          {error}
        </p>
      )}
    </div>
  );
};

export interface AgeConfirmationGateViewProps {
  existingPolicyVersion?: number | null;
  checked: boolean;
  saving?: boolean;
  error?: string | null;
  onCheckedChange: (checked: boolean) => void;
  onSubmit: (e: React.FormEvent) => void;
}

export const AgeConfirmationGateView: React.FC<AgeConfirmationGateViewProps> = ({
  existingPolicyVersion,
  checked,
  saving = false,
  error = null,
  onCheckedChange,
  onSubmit,
}) => {
  const isRenewal =
    typeof existingPolicyVersion === 'number' && existingPolicyVersion !== AGE_POLICY_VERSION;

  return (
    <div
      data-testid="age-confirmation-gate"
      className="relative min-h-screen bg-[var(--surface-canvas)] text-[var(--ink-primary)] flex items-center justify-center p-4 sm:p-6 overflow-x-clip"
    >
      <AmbientCommandBackdrop />

      <ChamferPanel chamfer="lg" brackets accentTop className="relative z-10 w-full max-w-lg p-6 sm:p-8 space-y-6">
        <div className="flex items-center justify-between gap-3 pb-4 border-b border-[var(--border-subtle)]">
          <div className="flex items-center gap-2.5">
            <MeridianMark className="w-6 h-6" />
            <span className="font-display text-sm font-bold tracking-[0.12em] uppercase">
              {APP_CONFIG.name}
            </span>
          </div>
          <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">
            18+ Eligibility
          </span>
        </div>

        <div className="space-y-2">
          <div className="flex items-center gap-2 text-[var(--accent-primary)]">
            <ShieldCheck className="w-5 h-5 shrink-0" />
            <h1 className="font-display text-xl font-bold tracking-tight text-[var(--ink-primary)]">
              {isRenewal ? 'Updated Policy & Age Confirmation Required' : 'Age Confirmation Required'}
            </h1>
          </div>
          <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">
            {isRenewal
              ? `Our Privacy Policy and Terms of Service have been updated to version ${AGE_POLICY_VERSION}. Please confirm that you are at least 18 years old to continue using ${APP_CONFIG.name}.`
              : `${APP_CONFIG.name} is available only to users aged 18 or older. Confirm your eligibility below before accessing your workspace.`}
          </p>
        </div>

        <form onSubmit={onSubmit} className="space-y-4">
          <AgeConfirmationCheckbox
            checked={checked}
            onChange={onCheckedChange}
            error={error}
          />

          <div className="flex items-center justify-between gap-3 pt-1">
            <Link
              to="/privacy"
              className="text-xs text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:underline"
            >
              Read Privacy Information
            </Link>
            <Button type="submit" disabled={!checked || saving} data-testid="age-gate-continue">
              {saving ? 'Saving...' : 'Confirm & Continue'}
              <ArrowRight className="w-4 h-4" />
            </Button>
          </div>
        </form>
      </ChamferPanel>
    </div>
  );
};

export interface AgeConfirmationGateProps {
  existingPolicyVersion?: number | null;
  onConfirmed?: () => void;
}

export const AgeConfirmationGate: React.FC<AgeConfirmationGateProps> = ({
  existingPolicyVersion,
  onConfirmed,
}) => {
  const { updatePreferences } = useApp();
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!checked) {
      setError('You must confirm that you are at least 18 years old before proceeding.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const record = createAgePolicyConsentRecord();
      await updatePreferences({ ageConsent: record });
      playInterfaceSound('complete');
      onConfirmed?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save age confirmation.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <AgeConfirmationGateView
      existingPolicyVersion={existingPolicyVersion}
      checked={checked}
      saving={saving}
      error={error}
      onCheckedChange={(next) => {
        setChecked(next);
        if (next) setError(null);
      }}
      onSubmit={handleConfirm}
    />
  );
};
