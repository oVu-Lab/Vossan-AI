import React from 'react';
import { Link } from 'react-router-dom';
import { Mail, Shield, SlidersHorizontal } from 'lucide-react';
import { CURRENT_POLICY_VERSION, LEGAL_POLICY_NAV_ITEMS, OFFICIAL_CONTACT_EMAIL } from '../../domain/legalPolicyNav';

export interface LegalFooterProps {
  className?: string;
  compact?: boolean;
  stacked?: boolean;
  onNavigate?: () => void;
}

export const LegalFooter: React.FC<LegalFooterProps> = ({
  className = '',
  compact = false,
  stacked = false,
  onNavigate,
}) => {
  if (stacked) {
    const rowLinkClass =
      'mecha-keycap flex min-h-[44px] w-full items-center justify-between gap-2 px-3 py-2 text-xs font-medium text-[var(--ink-primary)] transition-colors';
    return (
      <footer
        aria-label="Site, contact, and policy links"
        className={`space-y-4 text-xs leading-tight text-[var(--ink-muted)] ${className}`}
      >
        <nav aria-label="Secondary site links" className="space-y-3">
          <div className="space-y-1.5">
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--ink-muted)]">
              POLICIES // GOVERNANCE
            </p>
            <div className="grid gap-1.5">
              <Link
                to="/legal"
                onClick={onNavigate}
                className={rowLinkClass}
                data-active="true"
              >
                <span className="inline-flex items-center gap-2">
                  <Shield className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" aria-hidden="true" />
                  <span>Policy Center</span>
                </span>
                <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">
                  ALL
                </span>
              </Link>
              {LEGAL_POLICY_NAV_ITEMS.map((policy) => (
                <Link
                  key={policy.id}
                  to={policy.route}
                  onClick={onNavigate}
                  className={rowLinkClass}
                >
                  <span className="truncate text-[var(--ink-secondary)]">{policy.shortTitle}</span>
                  <span className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">
                    v{CURRENT_POLICY_VERSION}
                  </span>
                </Link>
              ))}
            </div>
          </div>

          <div className="space-y-1.5 pt-2 border-t border-[var(--border-subtle)]">
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--ink-muted)]">
              PROJECT // INFO
            </p>
            <div className="grid grid-cols-3 gap-1.5">
              <Link
                to="/about"
                onClick={onNavigate}
                className="mecha-keycap inline-flex min-h-[44px] items-center justify-center px-2 font-mono text-[11px] uppercase tracking-[0.1em] text-[var(--ink-secondary)]"
              >
                About
              </Link>
              <Link
                to="/pricing"
                onClick={onNavigate}
                className="mecha-keycap inline-flex min-h-[44px] items-center justify-center px-2 font-mono text-[11px] uppercase tracking-[0.1em] text-[var(--ink-secondary)]"
              >
                Pricing
              </Link>
              <Link
                to="/contact"
                onClick={onNavigate}
                className="mecha-keycap inline-flex min-h-[44px] items-center justify-center px-2 font-mono text-[11px] uppercase tracking-[0.1em] text-[var(--ink-secondary)]"
              >
                Contact
              </Link>
            </div>
          </div>
        </nav>

        <div className="space-y-2 pt-2 border-t border-[var(--border-subtle)]">
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--ink-muted)]">
            CONSENT // CONTACT
          </p>
          <Link
            to="/settings#privacy-consent"
            onClick={onNavigate}
            className="mecha-btn mecha-btn-primary hud-sheen flex min-h-[44px] w-full items-center justify-center gap-2 px-3 font-mono text-[11px] font-semibold uppercase tracking-[0.12em]"
          >
            <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Privacy &amp; Consent Settings</span>
          </Link>
          <a
            href={`mailto:${OFFICIAL_CONTACT_EMAIL}`}
            className={rowLinkClass}
          >
            <span className="inline-flex items-center gap-2 truncate">
              <Mail className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" aria-hidden="true" />
              <span className="truncate">{OFFICIAL_CONTACT_EMAIL}</span>
            </span>
            <span className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">
              MAIL
            </span>
          </a>
        </div>
      </footer>
    );
  }

  const linkClass = compact
    ? 'inline-flex items-center min-h-[20px] px-1 hover:text-[var(--ink-primary)] transition-colors whitespace-nowrap'
    : 'inline-flex items-center min-h-[44px] sm:min-h-[36px] px-1.5 hover:text-[var(--ink-primary)] hover:bg-[var(--surface-subtle)] transition-colors whitespace-nowrap';

  return (
    <footer
      aria-label="Site, contact, and policy links"
      className={`border-t border-[var(--border-strong)]/40 text-xs leading-tight text-[var(--ink-muted)] ${
        compact ? 'py-0.5 text-[10px] sm:min-h-[20px]' : 'pt-3 pb-1'
      } ${className}`}
    >
      <div className="flex flex-col gap-2 xl:flex-row xl:items-center xl:justify-between">
        <nav aria-label="Secondary site links" className="flex flex-wrap items-center gap-x-1 gap-y-0.5">
          <Link
            to="/about"
            onClick={onNavigate}
            className={`${linkClass} font-medium text-[var(--ink-secondary)]`}
          >
            About
          </Link>
          <Link
            to="/pricing"
            onClick={onNavigate}
            className={`${linkClass} font-medium text-[var(--ink-secondary)]`}
          >
            Pricing
          </Link>
          <Link
            to="/contact"
            onClick={onNavigate}
            className={`${linkClass} font-medium text-[var(--ink-secondary)]`}
          >
            Contact
          </Link>
          <span className="px-1 font-mono text-[10px] text-[var(--border-strong)] select-none" aria-hidden="true">
            //
          </span>
          <Link
            to="/legal"
            onClick={onNavigate}
            className={`${linkClass} gap-1 font-medium text-[var(--ink-secondary)]`}
          >
            <Shield className="w-3 h-3 text-[var(--accent-primary)] shrink-0" aria-hidden="true" />
            <span>Policy Center</span>
          </Link>
          {LEGAL_POLICY_NAV_ITEMS.map((policy) => (
            <Link
              key={policy.id}
              to={policy.route}
              onClick={onNavigate}
              className={`${linkClass} text-[var(--ink-muted)]`}
            >
              {policy.shortTitle}
            </Link>
          ))}
        </nav>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <a
            href={`mailto:${OFFICIAL_CONTACT_EMAIL}`}
            className={`${linkClass} gap-1.5 font-mono text-[11px] text-[var(--ink-secondary)]`}
          >
            <Mail className="w-3 h-3 text-[var(--accent-primary)] shrink-0" aria-hidden="true" />
            <span>{OFFICIAL_CONTACT_EMAIL}</span>
          </a>
          <Link
            to="/settings#privacy-consent"
            onClick={onNavigate}
            className="mecha-keycap inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[36px] px-3 font-mono text-[11px] uppercase tracking-[0.1em] text-[var(--ink-primary)] whitespace-nowrap"
          >
            <SlidersHorizontal className="w-3 h-3 shrink-0 text-[var(--accent-primary)]" aria-hidden="true" />
            <span>Privacy &amp; Consent Settings</span>
          </Link>
        </div>
      </div>
    </footer>
  );
};
