import React from 'react';
import { Link } from 'react-router-dom';
import { Shield, SlidersHorizontal } from 'lucide-react';
import { LEGAL_POLICY_CATALOG } from '../../domain/legalConsent';

export interface LegalFooterProps {
  className?: string;
}

export const LegalFooter: React.FC<LegalFooterProps> = ({ className = '' }) => {
  return (
    <footer
      aria-label="Legal and policy links"
      className={`border-t border-[var(--border-subtle)] pt-4 pb-6 text-xs text-[var(--ink-muted)] ${className}`}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-x-1 gap-y-1">
          <Link
            to="/legal"
            className="inline-flex items-center gap-1.5 min-h-[36px] px-2 chamfer-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-subtle)] transition-colors"
          >
            <Shield className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0" />
            <span>Policy Center</span>
          </Link>
          {LEGAL_POLICY_CATALOG.map((policy) => (
            <Link
              key={policy.id}
              to={policy.route}
              className="inline-flex items-center min-h-[36px] px-2 chamfer-xs text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-subtle)] transition-colors"
            >
              {policy.title}
            </Link>
          ))}
        </div>

        <div className="flex items-center shrink-0">
          <Link
            to="/settings#privacy-consent"
            className="inline-flex items-center gap-1.5 min-h-[36px] px-2.5 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:border-[var(--border-strong)] transition-colors"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
            <span>Privacy &amp; Consent Settings</span>
          </Link>
        </div>
      </div>
    </footer>
  );
};
