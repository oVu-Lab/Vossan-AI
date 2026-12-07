import React from 'react';
import { Link } from 'react-router-dom';
import { Mail, Shield, SlidersHorizontal } from 'lucide-react';
import { LEGAL_POLICY_CATALOG, OFFICIAL_CONTACT_EMAIL } from '../../domain/legalConsent';

export interface LegalFooterProps {
  className?: string;
  compact?: boolean;
}

export const LegalFooter: React.FC<LegalFooterProps> = ({ className = '', compact = false }) => {
  const linkClass = compact
    ? 'inline-flex items-center min-h-[20px] px-0.5 chamfer-xs hover:text-[var(--ink-primary)] transition-colors whitespace-nowrap'
    : 'inline-flex items-center min-h-[44px] sm:min-h-[36px] px-1 chamfer-xs hover:text-[var(--ink-primary)] hover:bg-[var(--surface-subtle)] transition-colors whitespace-nowrap';
  return (
    <footer
      aria-label="Site, contact, and policy links"
      className={`border-t border-[var(--border-subtle)] text-xs leading-tight text-[var(--ink-muted)] ${
        compact ? 'py-0.5 text-[10px] sm:min-h-[20px]' : 'pt-2 pb-1'
      } ${className}`}
    >
      <div className="flex flex-col gap-1 xl:flex-row xl:items-center xl:justify-between">
        <nav aria-label="Secondary site links" className="flex flex-wrap items-center gap-x-0.5 gap-y-0.5">
          <Link
            to="/about"
            className={`${linkClass} font-medium text-[var(--ink-secondary)]`}
          >
            About
          </Link>
          <Link
            to="/pricing"
            className={`${linkClass} font-medium text-[var(--ink-secondary)]`}
          >
            Pricing
          </Link>
          <Link
            to="/contact"
            className={`${linkClass} font-medium text-[var(--ink-secondary)]`}
          >
            Contact
          </Link>
          <span className="px-0.5 text-[var(--border-strong)]" aria-hidden="true">
            ·
          </span>
          <Link
            to="/legal"
            className={`${linkClass} gap-1 font-medium text-[var(--ink-secondary)]`}
          >
            <Shield className="w-3 h-3 text-[var(--accent-primary)] shrink-0" />
            <span>Policy Center</span>
          </Link>
          {LEGAL_POLICY_CATALOG.map((policy) => (
            <Link
              key={policy.id}
              to={policy.route}
              className={`${linkClass} text-[var(--ink-muted)]`}
            >
              {policy.title}
            </Link>
          ))}
        </nav>

        <div className="flex flex-wrap items-center gap-1 shrink-0">
          <a
            href={`mailto:${OFFICIAL_CONTACT_EMAIL}`}
            className={`${linkClass} gap-1 text-[var(--ink-secondary)]`}
          >
            <Mail className="w-3 h-3 text-[var(--accent-primary)] shrink-0" />
            <span>{OFFICIAL_CONTACT_EMAIL}</span>
          </a>
          <Link
            to="/settings#privacy-consent"
            className={`${linkClass} gap-1 px-1.5 border border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)]`}
          >
            <SlidersHorizontal className="w-3 h-3 shrink-0" />
            <span>Privacy &amp; Consent Settings</span>
          </Link>
        </div>
      </div>
    </footer>
  );
};

