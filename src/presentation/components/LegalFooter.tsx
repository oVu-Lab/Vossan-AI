import React from 'react';
import { Link } from 'react-router-dom';
import { Mail, Shield, SlidersHorizontal } from 'lucide-react';
import { LEGAL_POLICY_CATALOG, OFFICIAL_CONTACT_EMAIL } from '../../domain/legalConsent';

export interface LegalFooterProps {
  className?: string;
}

export const LegalFooter: React.FC<LegalFooterProps> = ({ className = '' }) => {
  return (
    <footer
      aria-label="Site, contact, and policy links"
      className={`border-t border-[var(--border-subtle)] pt-3 pb-2 text-[11px] text-[var(--ink-muted)] opacity-75 hover:opacity-100 transition-opacity ${className}`}
    >
      <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
        <nav aria-label="Secondary site links" className="flex flex-wrap items-center gap-x-0.5 gap-y-0.5">
          <Link
            to="/about"
            className="inline-flex items-center min-h-[44px] sm:min-h-[22px] px-1.5 chamfer-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-subtle)] transition-colors"
          >
            About
          </Link>
          <Link
            to="/pricing"
            className="inline-flex items-center min-h-[44px] sm:min-h-[22px] px-1.5 chamfer-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-subtle)] transition-colors"
          >
            Pricing
          </Link>
          <Link
            to="/contact"
            className="inline-flex items-center min-h-[44px] sm:min-h-[22px] px-1.5 chamfer-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-subtle)] transition-colors"
          >
            Contact
          </Link>
          <span className="px-0.5 text-[var(--border-strong)]" aria-hidden="true">
            ·
          </span>
          <Link
            to="/legal"
            className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-[22px] px-1.5 chamfer-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-subtle)] transition-colors"
          >
            <Shield className="w-2.5 h-2.5 text-[var(--accent-primary)] shrink-0" />
            <span>Policy Center</span>
          </Link>
          {LEGAL_POLICY_CATALOG.map((policy) => (
            <Link
              key={policy.id}
              to={policy.route}
              className="inline-flex items-center min-h-[44px] sm:min-h-[22px] px-1.5 chamfer-xs text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-subtle)] transition-colors"
            >
              {policy.title}
            </Link>
          ))}
        </nav>

        <div className="flex flex-wrap items-center gap-1 shrink-0">
          <a
            href={`mailto:${OFFICIAL_CONTACT_EMAIL}`}
            className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-[22px] px-1.5 chamfer-xs text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-subtle)] transition-colors"
          >
            <Mail className="w-2.5 h-2.5 text-[var(--accent-primary)] shrink-0" />
            <span>{OFFICIAL_CONTACT_EMAIL}</span>
          </a>
          <Link
            to="/settings#privacy-consent"
            className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-[22px] px-1.5 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:border-[var(--border-strong)] transition-colors"
          >
            <SlidersHorizontal className="w-2.5 h-2.5 shrink-0" />
            <span>Privacy &amp; Consent Settings</span>
          </Link>
        </div>
      </div>
    </footer>
  );
};

