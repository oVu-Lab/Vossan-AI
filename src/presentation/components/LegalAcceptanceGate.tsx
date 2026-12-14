import React, { useEffect, useId, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowRight, Database, FileText, ShieldCheck } from 'lucide-react';
import { isPublicPolicyOrExemptRoute } from '../../domain/legalConsent';
import { useLegalConsent } from '../context/LegalConsentContext';
import { CornerBrackets } from '../design-system/hud';
import { useModalFocus } from '../design-system/modalFocus';
import { Button } from '../design-system/primitives';

export const LegalAcceptanceGate: React.FC = () => {
  const location = useLocation();
  const { termsEvaluation, acceptTerms, acknowledgePrivacy } = useLegalConsent();
  const [checked, setChecked] = useState(false);
  const titleId = useId();
  const checkboxId = useId();
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setChecked(false);
  }, [termsEvaluation.currentMaterialRevision, termsEvaluation.status]);

  useModalFocus(
    !isPublicPolicyOrExemptRoute(location.pathname) && termsEvaluation.requiresAcceptance,
    panelRef,
    () => {
      setChecked(false);
    },
  );

  if (isPublicPolicyOrExemptRoute(location.pathname) || !termsEvaluation.requiresAcceptance) {
    return null;
  }

  const isRenewal = termsEvaluation.status === 'renewal_required';

  const handleConfirm = () => {
    if (!checked) return;
    acceptTerms(isRenewal ? 'terms_renewal' : 'first_use_terms');
    acknowledgePrivacy();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-[4px] p-4"
      data-testid="legal-acceptance-gate"
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="relative w-full max-w-xl max-h-[92vh] overflow-y-auto overscroll-contain bg-[var(--vossan-l2-chassis)] border border-[var(--border-strong)] chamfer-md p-6 shadow-[var(--shadow-elevated)] space-y-5"
      >
        <CornerBrackets />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-0 left-0 right-4 h-[1.5px]"
          style={{
            background: 'linear-gradient(90deg, var(--accent-primary) 0%, transparent 72%)',
            opacity: 0.78,
          }}
        />

        <div className="space-y-2 pb-4 border-b border-[var(--border-subtle)]">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 text-[11px] font-mono uppercase tracking-[0.08em] chamfer-xs bg-[var(--accent-soft)] text-[var(--accent-strong)] dark:text-[var(--accent-primary)] border border-[var(--accent-primary)]/30">
              <ShieldCheck className="w-3.5 h-3.5" />
              {isRenewal ? 'Terms Update Required' : 'Before You Continue'}
            </span>
            <span className="inline-flex items-center px-2 py-0.5 text-[11px] font-mono chamfer-xs bg-[var(--surface-subtle)] text-[var(--ink-secondary)] border border-[var(--border-subtle)]">
              {isRenewal && termsEvaluation.previousVersion
                ? `v${termsEvaluation.previousVersion} → v${termsEvaluation.currentPolicyVersion}`
                : `v${termsEvaluation.currentPolicyVersion}`}
            </span>
          </div>

          <h2
            id={titleId}
            className="font-display text-lg sm:text-xl font-semibold tracking-tight text-[var(--ink-primary)]"
          >
            {isRenewal
              ? 'Review Updated Terms of Service'
              : 'Review Terms of Service & Privacy Disclosures'}
          </h2>
          <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">
            {isRenewal
              ? 'A material update to the Terms of Service is in effect. Please review the updated terms before continuing to use the workspace.'
              : 'Please review the Terms of Service and Privacy Policy before entering your workspace.'}
          </p>
        </div>

        <div className="chamfer-sm border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-4 space-y-2">
          <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-[0.08em] text-[var(--ink-primary)]">
            <Database className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
            <span>Local-First Privacy Boundary</span>
          </div>
          <p className="text-xs sm:text-sm text-[var(--ink-secondary)] leading-relaxed">
            Accepting the Terms of Service does <strong className="font-semibold text-[var(--ink-primary)]">not</strong>{' '}
            upload your local workspace data, does <strong className="font-semibold text-[var(--ink-primary)]">not</strong>{' '}
            enable Premium cloud sync, and does <strong className="font-semibold text-[var(--ink-primary)]">not</strong>{' '}
            enable advertising. All optional cloud, AI, and ad permissions remain separate and off by default.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link
            to="/legal/terms"
            className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 text-xs font-medium chamfer-xs border border-[var(--border-strong)] bg-[var(--surface-elevated)] text-[var(--ink-primary)] hover:border-[var(--accent-primary)] transition-colors"
          >
            <FileText className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
            <span>Read Terms of Service</span>
          </Link>
          <Link
            to="/legal/privacy"
            className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 text-xs font-medium chamfer-xs border border-[var(--border-strong)] bg-[var(--surface-elevated)] text-[var(--ink-primary)] hover:border-[var(--accent-primary)] transition-colors"
          >
            <FileText className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
            <span>Read Privacy Policy</span>
          </Link>
          <Link
            to="/legal"
            className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 text-xs font-medium chamfer-xs border border-[var(--border-subtle)] bg-transparent text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-subtle)] transition-colors"
          >
            <span>Review all policies</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        <label
          htmlFor={checkboxId}
          className="flex items-start gap-3 p-3.5 chamfer-sm border border-[var(--border-strong)] bg-[var(--surface-elevated)] cursor-pointer select-none"
        >
          <input
            id={checkboxId}
            type="checkbox"
            checked={checked}
            onChange={(e) => setChecked(e.target.checked)}
            data-testid="gate-terms-checkbox"
            className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--accent-primary)] cursor-pointer"
          />
          <span className="text-sm text-[var(--ink-primary)] leading-snug">
            I have read and accept the Terms of Service (v{termsEvaluation.currentPolicyVersion}) and acknowledge
            the Privacy Policy.
          </span>
        </label>

        <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
            <Link
              to="/data"
              className="text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] underline underline-offset-2"
            >
              Export or delete local data
            </Link>
            <Link
              to="/legal"
              className="text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] underline underline-offset-2"
            >
              Review all policies
            </Link>
          </div>

          <Button
            variant="primary"
            size="md"
            disabled={!checked}
            onClick={handleConfirm}
            data-testid="gate-terms-accept-btn"
          >
            {isRenewal ? 'Accept Updated Terms' : 'Accept & Continue'}
          </Button>
        </div>
      </div>
    </div>
  );
};
