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
import { ChamferPanel } from '../design-system/hud';
import { Button, PageHeader } from '../design-system/primitives';

export const PolicyCenterPage: React.FC = () => {
  return (
    <main className="max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <Link to="/">
            <Button variant="ghost" size="sm">
              <Home className="w-4 h-4" />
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
            <SlidersHorizontal className="w-4 h-4" />
            <span>Privacy &amp; Consent Settings</span>
          </Button>
        </Link>
      </div>

      <PageHeader
        kicker="Legal & Transparency"
        title="Public Policy Center"
        subtitle="Plain-language technical disclosures describing how Vossan stores local data, handles optional AI and cloud features, and manages consent."
      />

      <ChamferPanel chamfer="sm" className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <p className="text-xs sm:text-sm text-[var(--ink-secondary)] leading-relaxed">
          Questions about privacy, data handling, or these disclosures? Contact Vossan at{' '}
          <a
            href={`mailto:${OFFICIAL_CONTACT_EMAIL}`}
            className="inline-flex min-h-[44px] items-center font-semibold text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline"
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
      </ChamferPanel>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {LEGAL_POLICY_CATALOG.map((policy) => (
          <ChamferPanel
            key={policy.id}
            as="article"
            chamfer="md"
            interactive
            className="p-5 flex flex-col justify-between gap-4"
          >
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-mono text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">
                  <FileText className="w-3.5 h-3.5 shrink-0" />
                  <span>v{policy.version}</span>
                </span>
                {policy.publicationStatus === 'finalized' && (
                  <span className="inline-flex items-center px-2 py-0.5 text-[11px] font-mono chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-[var(--ink-secondary)]">
                    Finalized
                  </span>
                )}
              </div>

              <div className="space-y-1.5">
                <h2 className="font-display text-base font-semibold tracking-tight text-[var(--ink-primary)]">
                  {policy.title}
                </h2>
                <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">{policy.summary}</p>
              </div>
            </div>

            <div className="pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2">
              {policy.effectiveDate ? (
                <span className="text-xs text-[var(--ink-muted)]">{policy.effectiveDate}</span>
              ) : (
                <span />
              )}
              <Link
                to={policy.route}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline min-h-[44px]"
              >
                <span>Read policy</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </ChamferPanel>
        ))}
      </div>

      <LegalFooter />
    </main>
  );
};

export const LegalPolicyDetailPage: React.FC = () => {
  const { slug } = useParams<{ slug: string }>();
  const policy = slug ? getLegalPolicyBySlug(slug) : undefined;

  if (!policy) {
    return (
      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        <ChamferPanel chamfer="md" className="p-6 space-y-4">
          <div className="flex items-center gap-2 text-[var(--state-warning)]">
            <AlertCircle className="w-5 h-5 shrink-0" />
            <h1 className="font-display text-lg font-semibold text-[var(--ink-primary)]">
              Policy Document Not Found
            </h1>
          </div>
          <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">
            The requested legal document could not be found in the current policy catalog. You can browse all
            available disclosures in the Public Policy Center.
          </p>
          <div>
            <Link to="/legal">
              <Button variant="primary" size="sm">
                <ArrowLeft className="w-4 h-4" />
                <span>Back to Policy Center</span>
              </Button>
            </Link>
          </div>
        </ChamferPanel>

        <LegalFooter />
      </main>
    );
  }

  return (
    <main className="max-w-4xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link to="/legal">
          <Button variant="ghost" size="sm">
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Policy Center</span>
          </Button>
        </Link>
        <Link to="/settings#privacy-consent">
          <Button variant="secondary" size="sm">
            <SlidersHorizontal className="w-4 h-4" />
            <span>Privacy &amp; Consent Settings</span>
          </Button>
        </Link>
      </div>

      <PageHeader kicker="Public Policy Disclosure" title={policy.title} subtitle={policy.summary} />

      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 font-mono chamfer-xs border border-[var(--border-strong)] bg-[var(--surface-elevated)] text-[var(--ink-primary)]">
          <Shield className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0" />
          <span>v{policy.version}</span>
        </span>
        {policy.publicationStatus === 'finalized' && (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 font-mono chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-[var(--ink-secondary)]">
            <span>Finalized Policy</span>
          </span>
        )}
        {policy.effectiveDate && (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-[var(--ink-secondary)]">
            <Clock className="w-3.5 h-3.5 shrink-0" />
            <span>Effective date: {policy.effectiveDate}</span>
          </span>
        )}
      </div>

      <ChamferPanel as="article" chamfer="md" className="p-6 sm:p-7 space-y-6">
        {policy.sections.map((section, idx) => (
          <section
            key={section.heading}
            className={idx > 0 ? 'pt-5 border-t border-[var(--border-subtle)] space-y-3' : 'space-y-3'}
          >
            <h2 className="font-display text-base sm:text-lg font-semibold tracking-tight text-[var(--ink-primary)]">
              {section.heading}
            </h2>
            {section.paragraphs.map((paragraph, pIdx) => (
              <p key={pIdx} className="text-sm text-[var(--ink-secondary)] leading-relaxed">
                {paragraph}
              </p>
            ))}
            {section.bullets && section.bullets.length > 0 && (
              <ul className="list-disc pl-5 space-y-1.5 text-sm text-[var(--ink-secondary)] leading-relaxed">
                {section.bullets.map((bullet, bIdx) => (
                  <li key={bIdx}>{bullet}</li>
                ))}
              </ul>
            )}
          </section>
        ))}
      </ChamferPanel>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <Link to="/legal">
          <Button variant="ghost" size="sm">
            <ArrowLeft className="w-4 h-4" />
            <span>All Policies</span>
          </Button>
        </Link>
        <Link to="/settings#privacy-consent">
          <Button variant="secondary" size="sm">
            <SlidersHorizontal className="w-4 h-4" />
            <span>Manage Consent Preferences</span>
          </Button>
        </Link>
      </div>

      <LegalFooter />
    </main>
  );
};
