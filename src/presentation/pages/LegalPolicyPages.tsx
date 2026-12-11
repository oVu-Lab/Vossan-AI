import React from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Clock,
  FileText,
  Home,
  Mail,
  Shield,
  SlidersHorizontal,
} from 'lucide-react';
import {
  getLegalPolicyBySlug,
  LEGAL_POLICY_CATALOG,
  OFFICIAL_CONTACT_EMAIL,
} from '../../domain/legalConsent';
import { LegalFooter } from '../components/LegalFooter';
import { Button, PageHeader } from '../design-system/primitives';
import { PUBLIC_ROUTE_META, Seo } from '../seo/Seo';

function clampMeta(text: string, max = 155): string {
  return text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`;
}

const INLINE_HTTPS_URL_PATTERN = /(https:\/\/[^\s)]+)/g;

function renderPolicyTextWithLinks(text: string): React.ReactNode {
  if (!text.includes('https://')) {
    return text;
  }
  const parts = text.split(INLINE_HTTPS_URL_PATTERN);
  return parts.map((part, idx) => {
    if (part.startsWith('https://')) {
      const trimmed = part.replace(/[.,;:]+$/, '');
      const trailing = part.slice(trimmed.length);
      return (
        <React.Fragment key={idx}>
          <a
            href={trimmed}
            target="_blank"
            rel="noopener noreferrer"
            className="underline text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:opacity-80 break-all"
          >
            {trimmed}
          </a>
          {trailing}
        </React.Fragment>
      );
    }
    return part;
  });
}

export const PolicyCenterPage: React.FC = () => {
  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 py-3.5 sm:py-4 space-y-3">
      <Seo {...PUBLIC_ROUTE_META['/legal']} path="/legal" />
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--border-subtle)]">
        <div className="flex flex-wrap items-center gap-1">
          <Link to="/">
            <Button variant="ghost" size="sm">
              <Home className="w-3.5 h-3.5" />
              <span>Back to Workspace</span>
            </Button>
          </Link>
          <Link to="/about">
            <Button variant="ghost" size="sm">
              About
            </Button>
          </Link>
          <Link to="/pricing">
            <Button variant="ghost" size="sm">
              Pricing
            </Button>
          </Link>
          <Link to="/contact">
            <Button variant="ghost" size="sm">
              Contact
            </Button>
          </Link>
        </div>
        <Link to="/settings#privacy-consent">
          <Button variant="secondary" size="sm">
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Privacy &amp; Consent Settings</span>
          </Button>
        </Link>
      </div>

      <PageHeader
        kicker="Legal & Transparency"
        title="Public Policy Center"
        subtitle="Plain-language technical disclosures describing how Vossan AI stores local data, handles optional AI and cloud features, and manages consent."
      />

      <div className="py-3 border-t-2 border-t-[var(--endfield-accent)] border-b border-b-[var(--endfield-hairline)] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <p className="text-xs text-[var(--ink-secondary)] leading-snug">
          Questions about privacy, data handling, or these disclosures? Contact Vossan AI at{' '}
          <a
            href={`mailto:${OFFICIAL_CONTACT_EMAIL}`}
            className="inline-flex min-h-[44px] sm:min-h-0 items-center font-semibold text-[var(--endfield-accent)] hover:underline"
          >
            {OFFICIAL_CONTACT_EMAIL}
          </a>
          .
        </p>
        <Link to="/contact" className="shrink-0">
          <Button variant="secondary" size="sm">
            <Mail className="w-3.5 h-3.5" />
            <span>Contact Page</span>
          </Button>
        </Link>
      </div>

      {/* Open Hairline Policy Ledger Directory (Zero 3x3 Box Wall) */}
      <ol className="divide-y divide-[var(--endfield-hairline)]">
        {LEGAL_POLICY_CATALOG.map((policy, idx) => (
          <li
            key={policy.id}
            className="py-3.5 grid grid-cols-1 md:grid-cols-[240px_minmax(0,1fr)_auto] gap-2 md:gap-6 items-baseline"
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-mono text-[11px] font-semibold text-[var(--endfield-accent)] shrink-0">
                {String(idx + 1).padStart(2, '0')}
              </span>
              <FileText className="w-3.5 h-3.5 text-[var(--ink-muted)] shrink-0" />
              <h2 className="font-display text-sm font-semibold tracking-tight text-[var(--ink-primary)] truncate">
                {policy.title}
              </h2>
            </div>

            <div className="space-y-1 min-w-0">
              <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">{policy.summary}</p>
              <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] text-[var(--ink-muted)]">
                <span>v{policy.version}</span>
                {policy.publicationStatus === 'finalized' && <span>· Finalized</span>}
                <span>· Last updated: {policy.effectiveDate ?? 'December 2026'}</span>
              </div>
            </div>

            <div className="shrink-0">
              <Link
                to={policy.route}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--endfield-accent)] hover:underline min-h-[44px] sm:min-h-[24px]"
              >
                <span>Read policy</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </li>
        ))}
      </ol>

      <LegalFooter />
    </main>
  );
};

export const LegalPolicyDetailPage: React.FC = () => {
  const { slug } = useParams<{ slug: string }>();
  const policy = slug ? getLegalPolicyBySlug(slug) : undefined;

  if (!policy) {
    return (
      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-4 space-y-3">
        <section className="p-5 border-l-2 border-l-[var(--state-warning)] border-y border-r border-[var(--border-subtle)] bg-[var(--surface-panel)]/60 space-y-3">
          <div className="flex items-center gap-2 text-[var(--state-warning)]">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <h1 className="font-display text-base font-semibold text-[var(--ink-primary)]">
              Policy Document Not Found
            </h1>
          </div>
          <p className="text-xs sm:text-sm text-[var(--ink-secondary)] leading-relaxed">
            The requested legal document could not be found in the current policy catalog. You can browse all
            available disclosures in the Public Policy Center.
          </p>
          <div>
            <Link to="/legal">
              <Button variant="primary" size="sm">
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back to Policy Center</span>
              </Button>
            </Link>
          </div>
        </section>

        <LegalFooter />
      </main>
    );
  }

  return (
    <main className="max-w-5xl mx-auto px-4 sm:px-6 py-3.5 sm:py-4 space-y-3">
      <Seo
        title={clampMeta(`${policy.title} — Vossan AI`, 60)}
        description={clampMeta(policy.summary)}
        path={`/legal/${slug}`}
      />
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--border-subtle)]">
        <Link to="/legal">
          <Button variant="ghost" size="sm">
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Policy Center</span>
          </Button>
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-mono chamfer-xs border border-[var(--border-strong)] bg-[var(--surface-elevated)] text-[var(--ink-primary)]">
            <Shield className="w-3 h-3 text-[var(--accent-primary)] shrink-0" />
            <span>v{policy.version}</span>
          </span>
          {policy.publicationStatus === 'finalized' && (
            <span className="inline-flex items-center px-2 py-0.5 text-[11px] font-mono chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-[var(--ink-secondary)]">
              Finalized Policy
            </span>
          )}
          {policy.effectiveDate && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-[var(--ink-secondary)]">
              <Clock className="w-3 h-3 shrink-0" />
              <span>Last updated: {policy.effectiveDate}</span>
            </span>
          )}
          <Link to="/settings#privacy-consent">
            <Button variant="secondary" size="sm">
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Privacy &amp; Consent Settings</span>
            </Button>
          </Link>
        </div>
      </div>

      <PageHeader kicker="Public Policy Disclosure" title={policy.title} subtitle={policy.summary} />

      <article className="py-2 sm:py-3 border-t-2 border-t-[var(--accent-primary)]/60 space-y-5">
        {policy.sections.map((section, idx) => (
          <section
            key={section.heading}
            className={idx > 0 ? 'pt-3.5 border-t border-[var(--border-subtle)] space-y-2' : 'space-y-2'}
          >
            <h2 className="font-display text-sm sm:text-base font-semibold tracking-tight text-[var(--ink-primary)]">
              {section.heading}
            </h2>
            {section.paragraphs.map((paragraph, pIdx) => (
              <p key={pIdx} className="text-xs sm:text-sm text-[var(--ink-secondary)] leading-relaxed">
                {renderPolicyTextWithLinks(paragraph)}
              </p>
            ))}
            {section.bullets && section.bullets.length > 0 && (
              <ul className="list-disc pl-5 space-y-1 text-xs sm:text-sm text-[var(--ink-secondary)] leading-relaxed">
                {section.bullets.map((bullet, bIdx) => (
                  <li key={bIdx}>{renderPolicyTextWithLinks(bullet)}</li>
                ))}
              </ul>
            )}
          </section>
        ))}
      </article>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[var(--border-subtle)]">
        <Link to="/legal">
          <Button variant="ghost" size="sm">
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>All Policies</span>
          </Button>
        </Link>
        <Link to="/settings#privacy-consent">
          <Button variant="secondary" size="sm">
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Manage Consent Preferences</span>
          </Button>
        </Link>
      </div>

      <LegalFooter />
    </main>
  );
};
