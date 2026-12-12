import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Sparkles } from 'lucide-react';
import { getLegalPolicyById } from '../../domain/legalConsent';
import { Dialog } from '../design-system/primitives';

export interface WelcomeConsentDialogProps {
  open: boolean;
  onClose: () => void;
  termsVersion: string;
  hasInProgressCalibration: boolean;
  onboardingCompleted: boolean;
  onStartCalibration: () => void;
  onSkipToDashboard: () => void;
}

export const WelcomeConsentDialog: React.FC<WelcomeConsentDialogProps> = ({
  open,
  onClose,
  termsVersion,
  hasInProgressCalibration,
  onboardingCompleted,
  onStartCalibration,
  onSkipToDashboard,
}) => {
  const [termsChecked, setTermsChecked] = useState(false);
  const termsPolicy = getLegalPolicyById('terms');

  useEffect(() => {
    if (!open) setTermsChecked(false);
  }, [open]);

  const btnBase =
    'group mecha-btn inline-flex items-center justify-center gap-2 w-full min-h-[48px] px-4 text-sm font-semibold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed';

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Launch Vossan"
      description="One step before your HUD powers on."
      maxWidthClass="max-w-md"
    >
      <div className="space-y-4" data-testid="welcome-consent-dialog">
        <label className="chamfer-sm border border-[var(--border-subtle)] bg-[var(--surface-elevated)] px-3 py-3 flex items-start gap-3 cursor-pointer min-h-[44px]">
          <input
            type="checkbox"
            data-testid="welcome-terms-checkbox"
            aria-label="I have read and accept the Terms of Service and Privacy Policy"
            checked={termsChecked}
            onChange={(e) => setTermsChecked(e.target.checked)}
            className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--accent-primary)] cursor-pointer"
          />
          <span className="text-sm text-[var(--ink-secondary)] leading-relaxed">
            I have read and accept the Terms of Service (v{termsPolicy?.version ?? termsVersion}) and acknowledge the
            Privacy Policy. Accepting does not upload local data or enable optional cloud, AI, or ad features.
          </span>
        </label>
        <ul className="flex flex-wrap gap-2" aria-label="Policies">
          <li>
            <Link
              to="/legal/terms"
              onClick={onClose}
              className="inline-flex items-center min-h-[44px] sm:min-h-[36px] px-3 chamfer-xs border border-[var(--border-subtle)] text-sm font-medium text-[var(--accent-strong)] hover:border-[var(--accent-primary)]"
            >
              Terms of Service
            </Link>
          </li>
          <li>
            <Link
              to="/legal/privacy"
              onClick={onClose}
              className="inline-flex items-center min-h-[44px] sm:min-h-[36px] px-3 chamfer-xs border border-[var(--border-subtle)] text-sm font-medium text-[var(--accent-strong)] hover:border-[var(--accent-primary)]"
            >
              Privacy Policy
            </Link>
          </li>
        </ul>
        <div className="grid gap-2">
          <button
            type="button"
            disabled={!termsChecked}
            onClick={onStartCalibration}
            data-testid="welcome-start-calibration"
            className={`${btnBase} mecha-btn-primary hud-sheen`}
          >
            <Sparkles className="w-4 h-4" aria-hidden="true" />
            {hasInProgressCalibration ? 'Accept & resume calibration' : 'Accept & start calibration'}
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            disabled={!termsChecked}
            onClick={onSkipToDashboard}
            data-testid="welcome-skip-dashboard"
            className={`${btnBase} mecha-btn-secondary`}
          >
            {onboardingCompleted ? 'Accept & return to dashboard' : 'Accept & open dashboard'}
          </button>
        </div>
      </div>
    </Dialog>
  );
};
