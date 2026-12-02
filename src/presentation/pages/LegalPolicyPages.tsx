import React from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Clock,
  FileText,
  Home,
  Shield,
  SlidersHorizontal,
} from 'lucide-react';
import {
  getLegalPolicyBySlug,
  LEGAL_POLICY_CATALOG,
  type LegalPolicyDefinition,
} from '../../domain/legalConsent';
import { LegalFooter } from '../components/LegalFooter';
import { ChamferPanel } from '../design-system/hud';
import { Button, PageHeader } from '../design-system/primitives';

function getPublicationBadgeLabel(policy: LegalPolicyDefinition): string {
  return policy.publicationStatus === 'pending_operator_approval'
    ? 'Pre-Launch Disclosure — Pending Operator Finalization'
    : 'Finalized Policy';
}

export const PolicyCenterPage: React.FC = () => {
  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link to="/">
          <Button variant="ghost" size="sm">
            <Home className="w-4 h-4" />
            <span>Back to Workspace</span>
          </Button>
        </Link>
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

      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-mono uppercase tracking-[0.06em] chamfer-xs border border-[var(--state-warning)]/40 bg-[var(--state-warning)]/10 text-[var(--ink-primary)]">
          <AlertCircle className="w-3.5 h-3.5 text-[var(--state-warning)] shrink-0" />
          <span>Pre-Launch Technical Disclosures — Pending Operator Approval</span>
        </span>
      </div>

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
                <span className="inline-flex items-center px-2 py-0.5 text-[11px] font-mono chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-[var(--ink-secondary)]">
                  {policy.publicationStatus === 'pending_operator_approval'
                    ? 'Pending Operator Approval'
                    : 'Finalized'}
                </span>
              </div>

              <div className="space-y-1.5">
                <h2 className="font-display text-base font-semibold tracking-tight text-[var(--ink-primary)]">
                  {policy.title}
                </h2>
                <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">{policy.summary}</p>
              </div>
            </div>

            <div className="pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2">
              <span className="text-xs text-[var(--ink-muted)]">
                {policy.effectiveDate ?? 'Effective date pending approval'}
              </span>
              <Link
                to={policy.route}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline min-h-[34px]"
              >
                <span>Read policy</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </ChamferPanel>
        ))}
      </div>

      <LegalFooter />
    </div>
  );
};

export const LegalPolicyDetailPage: React.FC = () => {
  const { slug } = useParams<{ slug: string }>();
  const policy = slug ? getLegalPolicyBySlug(slug) : undefined;

  if (!policy) {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-6">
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
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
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
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 font-mono chamfer-xs border border-[var(--state-warning)]/40 bg-[var(--state-warning)]/10 text-[var(--ink-primary)]">
          <span>{getPublicationBadgeLabel(policy)}</span>
        </span>
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-[var(--ink-secondary)]">
          <Clock className="w-3.5 h-3.5 shrink-0" />
          <span>
            Effective date:{' '}
            {policy.effectiveDate ?? 'Pending operator approval before public launch'}
          </span>
        </span>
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

      {policy.pendingOperatorItems.length > 0 && (
        <ChamferPanel
          as="aside"
          chamfer="md"
          accentTop
          accentColor="var(--state-warning)"
          className="p-5 sm:p-6 space-y-3"
        >
          <div className="flex items-center gap-2 text-[var(--state-warning)]">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <h2 className="font-display text-sm font-semibold tracking-wide uppercase text-[var(--ink-primary)]">
              Operator Review Items Pending Before Public Launch
            </h2>
          </div>
          <p className="text-xs sm:text-sm text-[var(--ink-secondary)] leading-relaxed">
            The following operator-specific details are not yet finalized in this pre-launch build and must be
            completed before commercial release:
          </p>
          <ul className="list-disc pl-5 space-y-1 text-xs sm:text-sm text-[var(--ink-secondary)]">
            {policy.pendingOperatorItems.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </ChamferPanel>
      )}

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
    </div>
  );
};
