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
      className={`border-t border-[var(--border-subtle)] pt-2 pb-1 text-xs leading-tight text-[var(--ink-muted)] ${className}`}
    >
      <div className="flex flex-col gap-1 xl:flex-row xl:items-center xl:justify-between">
        <nav aria-label="Secondary site links" className="flex flex-wrap items-center gap-x-0.5 gap-y-0.5">
          <Link
            to="/about"
            className="inline-flex items-center min-h-[44px] sm:min-h-[36px] px-1 chamfer-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-subtle)] transition-colors whitespace-nowrap"
          >
            About
          </Link>
          <Link
            to="/pricing"
            className="inline-flex items-center min-h-[44px] sm:min-h-[36px] px-1 chamfer-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-subtle)] transition-colors whitespace-nowrap"
          >
            Pricing
          </Link>
          <Link
            to="/contact"
            className="inline-flex items-center min-h-[44px] sm:min-h-[36px] px-1 chamfer-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-subtle)] transition-colors whitespace-nowrap"
          >
            Contact
          </Link>
          <span className="px-0.5 text-[var(--border-strong)]" aria-hidden="true">
            ·
          </span>
          <Link
            to="/legal"
            className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-[36px] px-1 chamfer-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-subtle)] transition-colors whitespace-nowrap"
          >
            <Shield className="w-3 h-3 text-[var(--accent-primary)] shrink-0" />
            <span>Policy Center</span>
          </Link>
          {LEGAL_POLICY_CATALOG.map((policy) => (
            <Link
              key={policy.id}
              to={policy.route}
              className="inline-flex items-center min-h-[44px] sm:min-h-[36px] px-1 chamfer-xs text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-subtle)] transition-colors whitespace-nowrap"
            >
              {policy.title}
            </Link>
          ))}
        </nav>

        <div className="flex flex-wrap items-center gap-1 shrink-0">
          <a
            href={`mailto:${OFFICIAL_CONTACT_EMAIL}`}
            className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-[36px] px-1 chamfer-xs text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-subtle)] transition-colors whitespace-nowrap"
          >
            <Mail className="w-3 h-3 text-[var(--accent-primary)] shrink-0" />
            <span>{OFFICIAL_CONTACT_EMAIL}</span>
          </a>
          <Link
            to="/settings#privacy-consent"
            className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-[36px] px-1.5 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:border-[var(--border-strong)] transition-colors whitespace-nowrap"
          >
            <SlidersHorizontal className="w-3 h-3 shrink-0" />
            <span>Privacy &amp; Consent Settings</span>
          </Link>
        </div>
      </div>
    </footer>
  );
};

