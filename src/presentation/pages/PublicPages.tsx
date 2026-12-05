import React, { useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Cpu,
  Database,
  ExternalLink,
  HelpCircle,
  KeyRound,
  Layers,
  Lock,
  Mail,
  MessageSquare,
  Shield,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import { APP_CONFIG } from '../../config/appConfig';
import { OFFICIAL_CONTACT_EMAIL } from '../../domain/legalConsent';
import { LegalFooter } from '../components/LegalFooter';
import { ChamferPanel } from '../design-system/hud';
import { Button, PageHeader } from '../design-system/primitives';

const BrandMark: React.FC<{ className?: string }> = ({ className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 36 36" fill="none" className={className} aria-hidden="true">
    <polygon
      points="18,2.5 31.5,10.2 31.5,25.8 18,33.5 4.5,25.8 4.5,10.2"
      stroke="var(--accent-primary)"
      strokeWidth="1.8"
      fill="var(--accent-soft)"
    />
    <polygon
      points="18,7.5 27,12.7 27,23.3 18,28.5 9,23.3 9,12.7"
      stroke="currentColor"
      strokeOpacity="0.3"
      strokeWidth="1"
    />
    <path
      d="M12.5 22.5 L18 11.5 L23.5 22.5"
      stroke="var(--accent-primary)"
      strokeWidth="2.1"
      strokeLinejoin="miter"
    />
    <circle cx="18" cy="11.5" r="2" fill="var(--highlight-primary)" />
  </svg>
);

const PUBLIC_NAV_ITEMS = [
  { to: '/about', label: 'About' },
  { to: '/pricing', label: 'Pricing' },
  { to: '/contact', label: 'Contact' },
  { to: '/legal', label: 'Policies' },
] as const;

interface PublicPageShellProps {
  children: React.ReactNode;
  maxWidthClass?: string;
}

const PublicPageShell: React.FC<PublicPageShellProps> = ({
  children,
  maxWidthClass = 'max-w-6xl',
}) => (
  <div className="min-h-screen flex flex-col bg-[var(--surface-canvas)] text-[var(--ink-primary)]">
    <header className="sticky top-0 z-20 border-b border-[var(--border-subtle)] bg-[var(--surface-elevated)]">
      <div className={`${maxWidthClass} mx-auto px-4 sm:px-6 h-11 flex items-center justify-between gap-3`}>
        <Link to="/welcome" className="inline-flex min-h-[44px] sm:min-h-[28px] items-center gap-2 shrink-0">
          <BrandMark className="w-6 h-6" />
          <span className="font-display text-sm font-bold tracking-[0.12em] uppercase text-[var(--ink-primary)]">
            {APP_CONFIG.name}
          </span>
        </Link>

        <nav aria-label="Public navigation" className="flex items-center gap-1 sm:gap-1.5 overflow-x-auto">
          {PUBLIC_NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                `inline-flex items-center min-h-[44px] sm:min-h-[28px] px-2.5 chamfer-xs text-xs font-medium whitespace-nowrap transition-colors ${
                  isActive
                    ? 'bg-[var(--accent-soft)] text-[var(--accent-strong)] dark:text-[var(--accent-primary)]'
                    : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-subtle)]'
                }`
              }
            >
              {item.label}
            </NavLink>
          ))}
          <Link to="/" className="hidden sm:inline-flex ml-1 shrink-0">
            <Button variant="primary" size="sm">
              Open Workspace
            </Button>
          </Link>
        </nav>
      </div>
    </header>

    <main className={`flex-1 w-full ${maxWidthClass} mx-auto px-4 sm:px-6 py-3.5 sm:py-4 space-y-3`}>
      {children}
      <LegalFooter className="mt-4" />
    </main>
  </div>
);

/* -------------------------------------------------------------------------- */
/* 1. About Page (/about)                                                     */
/* -------------------------------------------------------------------------- */

export const AboutPage: React.FC = () => {
  return (
    <PublicPageShell>
      <div className="space-y-3" data-testid="about-page">
        <PageHeader
          kicker="About Vossan"
          title="An independent AI-powered interface and local-first productivity workspace"
          subtitle="Organize habits, goals, planning, and structured AI critique locally on your device while keeping your AI provider accounts under your control."
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <Link to="/pricing">
                <Button variant="secondary" size="sm">
                  View Plans
                </Button>
              </Link>
              <Link to="/">
                <Button variant="primary" size="sm">
                  Open Workspace
                  <ArrowRight className="w-3.5 h-3.5" />
                </Button>
              </Link>
            </div>
          }
        />

        {/* Immediate Clarity Banner */}
        <ChamferPanel chamfer="lg" accentTop className="p-3.5 sm:p-4 space-y-2.5">
          <div className="flex items-start gap-2.5">
            <Layers className="w-4 h-4 text-[var(--accent-primary)] shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h2 className="font-display text-sm font-semibold tracking-tight text-[var(--ink-primary)]">
                What Vossan Is — and What It Is Not
              </h2>
              <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
                Vossan provides the interface, workflow structure, local storage, and user experience for personal
                planning, habit execution, reflection, and AI-assisted critique.{' '}
                <strong className="text-[var(--ink-primary)]">Vossan is not an AI model provider.</strong> Vossan is
                independent and is not Google, Gemini, or an official partner of any AI provider.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-[var(--border-subtle)] text-xs text-[var(--ink-secondary)]">
            <div className="space-y-0.5">
              <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">
                Interface &amp; Workflow
              </p>
              <p className="leading-snug">
                Vossan builds the workspace, daily planning routines, context controls, and structured critique views.
              </p>
            </div>
            <div className="space-y-0.5">
              <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">
                Your Provider Accounts
              </p>
              <p className="leading-snug">
                AI generation can use your own API credentials (BYOK) or supported server-side configurations where
                enabled. You keep control of your accounts and keys.
              </p>
            </div>
            <div className="space-y-0.5">
              <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">
                Separate Billing
              </p>
              <p className="leading-snug">
                AI provider usage charges are billed separately by your provider. Any Vossan subscription pays only for
                Vossan&apos;s own features and online services.
              </p>
            </div>
          </div>
        </ChamferPanel>

        {/* Core Pillars Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-2.5">
          <ChamferPanel chamfer="md" className="p-3.5 space-y-2">
            <div className="flex items-center gap-2">
              <Sparkles className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0" />
              <h2 className="font-display text-xs font-semibold tracking-tight text-[var(--ink-primary)]">
                The Problem Vossan Aims to Solve
              </h2>
            </div>
            <p className="text-xs text-[var(--ink-secondary)] leading-snug">
              Most setups split habits, goals, calendars, focus timers, and AI chat across disconnected tabs. Vossan
              brings daily execution and structured AI feedback into one local workspace where you choose which context
              categories are shared on each request.
            </p>
          </ChamferPanel>

          <ChamferPanel chamfer="md" className="p-3.5 space-y-2">
            <div className="flex items-center gap-2">
              <Cpu className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0" />
              <h2 className="font-display text-xs font-semibold tracking-tight text-[var(--ink-primary)]">
                AI Interface &amp; Provider Connections
              </h2>
            </div>
            <p className="text-xs text-[var(--ink-secondary)] leading-snug">
              Use Vossan without AI, or connect a supported provider via your own API key (such as a custom
              OpenAI-compatible HTTPS endpoint) or supported server-side setup. Eligibility rules and explicit
              third-party disclosure approval are verified before any request leaves your browser.
            </p>
          </ChamferPanel>

          <ChamferPanel chamfer="md" className="p-3.5 space-y-2">
            <div className="flex items-center gap-2">
              <KeyRound className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0" />
              <h2 className="font-display text-xs font-semibold tracking-tight text-[var(--ink-primary)]">
                Vossan vs. External AI Providers
              </h2>
            </div>
            <ul className="space-y-1 text-xs text-[var(--ink-secondary)] leading-snug list-disc pl-4">
              <li>
                <strong className="text-[var(--ink-primary)]">Vossan:</strong> UI, local IndexedDB workspace, planning
                modules, context controls, optional sync.
              </li>
              <li>
                <strong className="text-[var(--ink-primary)]">Providers:</strong> Model hosting, inference, rate limits,
                provider terms, age rules, and API billing.
              </li>
              <li>
                <strong className="text-[var(--ink-primary)]">No resold API usage:</strong> Subscriptions never resell
                keys or bundle third-party AI usage.
              </li>
            </ul>
          </ChamferPanel>

          <ChamferPanel chamfer="md" className="p-3.5 space-y-2">
            <div className="flex items-center gap-2">
              <Database className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0" />
              <h2 className="font-display text-xs font-semibold tracking-tight text-[var(--ink-primary)]">
                Local-First Product Philosophy
              </h2>
            </div>
            <p className="text-xs text-[var(--ink-secondary)] leading-snug">
              Your primary database lives directly on your device in{' '}
              <code className="font-mono text-[11px] text-[var(--ink-primary)]">IndexedDB</code> (
              <code className="font-mono text-[11px] text-[var(--ink-primary)]">{APP_CONFIG.dbName}</code>). Core
              workflows run offline without an account, with full JSON export and local storage reset controls.
            </p>
          </ChamferPanel>
        </div>

        {/* Free vs Future Premium Summary */}
        <ChamferPanel chamfer="md" className="p-3.5 space-y-2.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="space-y-0.5">
              <h2 className="font-display text-xs sm:text-sm font-semibold tracking-tight text-[var(--ink-primary)]">
                Free Plan Today &amp; Planned Premium Capabilities
              </h2>
              <p className="text-xs text-[var(--ink-secondary)] leading-snug">
                The current Free Plan gives you the full local-first workspace on your device without an account. A
                future paid Premium Plan is planned for optional selective multi-device sync with end-to-end encrypted
                sensitive categories — paid billing is not active today.
              </p>
            </div>
            <Link to="/pricing" className="shrink-0">
              <Button variant="secondary" size="sm">
                Compare Plans
                <ArrowRight className="w-3.5 h-3.5" />
              </Button>
            </Link>
          </div>

          <div className="pt-2 border-t border-[var(--border-subtle)] flex flex-wrap items-center gap-4 text-xs text-[var(--ink-secondary)]">
            <Link to="/privacy" className="inline-flex min-h-[44px] sm:min-h-[24px] items-center gap-1.5 hover:text-[var(--ink-primary)] hover:underline">
              <Shield className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
              <span>Privacy &amp; Data Flows</span>
            </Link>
            <Link to="/legal" className="inline-flex min-h-[44px] sm:min-h-[24px] items-center gap-1.5 hover:text-[var(--ink-primary)] hover:underline">
              <SlidersHorizontal className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
              <span>Public Policy Center</span>
            </Link>
            <Link to="/contact" className="inline-flex min-h-[44px] sm:min-h-[24px] items-center gap-1.5 hover:text-[var(--ink-primary)] hover:underline">
              <Mail className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
              <span>Contact ({OFFICIAL_CONTACT_EMAIL})</span>
            </Link>
          </div>
        </ChamferPanel>
      </div>
    </PublicPageShell>
  );
};

/* -------------------------------------------------------------------------- */
/* 2. Contact Page (/contact)                                                 */
/* -------------------------------------------------------------------------- */

const CONTACT_TOPICS = [
  {
    title: 'General Inquiries',
    description: 'Questions about what Vossan does, how local-first workflows work, or product availability.',
    subject: 'Vossan General Inquiry',
    icon: HelpCircle,
  },
  {
    title: 'Technical Support',
    description: 'Help with local storage, JSON backups, browser compatibility, or connecting a supported AI provider.',
    subject: 'Vossan Technical Support',
    icon: SlidersHorizontal,
  },
  {
    title: 'Product Feedback',
    description: 'Bug reports, workflow suggestions, or ideas for making the workspace clearer and faster.',
    subject: 'Vossan Product Feedback',
    icon: MessageSquare,
  },
  {
    title: 'Privacy & Data Requests',
    description: 'Questions about data flows, browser storage, provider eligibility notices, or privacy rights requests.',
    subject: 'Vossan Privacy Request',
    icon: Shield,
  },
] as const;

export const ContactPage: React.FC = () => {
  const [copied, setCopied] = useState(false);

  const handleCopyEmail = async () => {
    try {
      await navigator.clipboard.writeText(OFFICIAL_CONTACT_EMAIL);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  };

  return (
    <PublicPageShell maxWidthClass="max-w-5xl">
      <div className="space-y-3" data-testid="contact-page">
        <PageHeader
          kicker="Contact"
          title="Contact Vossan"
          subtitle="Reach out directly by email for general inquiries, technical support, product feedback, or privacy requests."
        />

        {/* Primary Email Card */}
        <ChamferPanel chamfer="lg" accentTop className="p-3.5 sm:p-4 space-y-2.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">
                Official Contact Email
              </p>
              <a
                href={`mailto:${OFFICIAL_CONTACT_EMAIL}`}
                data-testid="contact-mailto-link"
                className="inline-flex min-h-[44px] sm:min-h-[28px] items-center font-display text-base sm:text-lg font-bold tracking-tight text-[var(--ink-primary)] hover:text-[var(--accent-strong)] dark:hover:text-[var(--accent-primary)] break-all transition-colors"
              >
                {OFFICIAL_CONTACT_EMAIL}
              </a>
              <p className="text-xs text-[var(--ink-secondary)] leading-snug max-w-xl">
                Opens your device&apos;s default email app. Vossan does not run an automated contact-form backend here.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <a
                href={`mailto:${OFFICIAL_CONTACT_EMAIL}`}
                className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[30px] px-3 py-1.5 chamfer-sm text-xs font-semibold bg-[var(--accent-primary)] text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] transition-colors"
              >
                <Mail className="w-3.5 h-3.5" />
                <span>Send Email</span>
              </a>
              <Button variant="secondary" size="sm" onClick={() => void handleCopyEmail()}>
                {copied ? <Check className="w-3.5 h-3.5 text-[var(--signal-emerald)]" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Copied' : 'Copy Address'}</span>
              </Button>
            </div>
          </div>

          <div className="pt-2 border-t border-[var(--border-subtle)] text-[11px] text-[var(--ink-muted)] leading-snug">
            Please do not include your private AI provider API keys, passwords, or sensitive personal credentials in any email.
          </div>
        </ChamferPanel>

        {/* Topic Quick-Links */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {CONTACT_TOPICS.map((topic) => {
            const Icon = topic.icon;
            const mailtoHref = `mailto:${OFFICIAL_CONTACT_EMAIL}?subject=${encodeURIComponent(topic.subject)}`;
            return (
              <ChamferPanel key={topic.title} chamfer="md" className="p-3.5 flex flex-col justify-between gap-2.5">
                <div className="space-y-1.5">
                  <div className="flex items-center gap-1.5">
                    <Icon className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0" />
                    <h2 className="font-display text-xs font-semibold tracking-tight text-[var(--ink-primary)]">
                      {topic.title}
                    </h2>
                  </div>
                  <p className="text-xs text-[var(--ink-secondary)] leading-snug">
                    {topic.description}
                  </p>
                </div>
                <div>
                  <a
                    href={mailtoHref}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline min-h-[44px] sm:min-h-[24px]"
                  >
                    <span>Email about {topic.title.toLowerCase()}</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </ChamferPanel>
            );
          })}
        </div>

        {/* Helpful Self-Service Links */}
        <ChamferPanel chamfer="sm" className="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <p className="text-xs text-[var(--ink-secondary)]">
            Looking for documentation on how data, browser storage, or plans work?
          </p>
          <div className="flex flex-wrap items-center gap-3 text-xs font-semibold">
            <Link to="/about" className="inline-flex min-h-[44px] sm:min-h-[24px] items-center text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline">
              About Vossan
            </Link>
            <span className="text-[var(--border-strong)]" aria-hidden="true">
              ·
            </span>
            <Link to="/pricing" className="inline-flex min-h-[44px] sm:min-h-[24px] items-center text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline">
              Plans &amp; Pricing
            </Link>
            <span className="text-[var(--border-strong)]" aria-hidden="true">
              ·
            </span>
            <Link to="/legal" className="inline-flex min-h-[44px] sm:min-h-[24px] items-center text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline">
              Public Policy Center
            </Link>
          </div>
        </ChamferPanel>
      </div>
    </PublicPageShell>
  );
};

/* -------------------------------------------------------------------------- */
/* 3. Pricing Page (/pricing)                                                 */
/* -------------------------------------------------------------------------- */

const FREE_PLAN_FEATURES = [
  'Core productivity workflows run locally on your device (habits, goals, planner, calendar, focus, reflections, analytics)',
  'IndexedDB (MeridianLocalDB) is your primary local database — works offline for core workflows under Apache License 2.0',
  'No account required, zero background cloud synchronization, and zero advertising',
  'Bring your own API key (BYOK) for supported AI providers; provider charges are billed separately by your provider',
  'Built-in local JSON export and local storage reset controls in Data Management',
] as const;

const FREE_PREMIUM_FEATURES = [
  'Optional multi-device cloud sync while IndexedDB remains your primary local store',
  'Client-side AES-256-GCM end-to-end encryption for opted-in reflections and AI Coach history',
  'Access to hosted Leaderboard and Community features (ages 13+)',
  'Supported by non-personalized ads by default (no cross-site behavioral profiling)',
  'Free with zero ads during AdSense review preview; switch back to Local-First mode anytime',
] as const;

const PAID_PREMIUM_FEATURES = [
  'Everything in Free Premium — Multi-Device Sync, E2EE sensitive sync, Leaderboard, and Community',
  'Zero advertising across all screens and zero ad scripts loaded',
  '$0.99 USD/month billed monthly in advance via Stripe Checkout (auto-renews monthly)',
  'Cancel anytime in one click via Manage Billing (Stripe Billing Portal) or email support',
  'Cloud account data export and permanent cloud account deletion controls included',
] as const;

function readStripePaymentLink(): string | null {
  try {
    const raw = (import.meta as unknown as { env?: Record<string, string | undefined> })?.env?.VITE_STRIPE_PAYMENT_LINK;
    if (typeof raw === 'string' && /^https:\/\/.+/.test(raw.trim())) {
      return raw.trim();
    }
  } catch {
    // Non-Vite test environment
  }
  return null;
}

export const PricingPage: React.FC = () => {
  const stripePaymentLink = readStripePaymentLink();

  return (
    <PublicPageShell>
      <div className="space-y-3" data-testid="pricing-page">
        <PageHeader
          kicker="Plans"
          title="Simple, transparent Plans"
          subtitle="Use Vossan Free locally forever under Apache 2.0, unlock hosted Sync & Community free with non-personalized ads, or go ad-free for $0.99/month."
        />

        {/* Three-Tier Plan Comparison */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-stretch">
          {/* 1. Free Plan (Local-First BYOK) */}
          <ChamferPanel chamfer="lg" accentTop className="p-3.5 sm:p-4 flex flex-col justify-between gap-3">
            <div className="space-y-2.5">
              <div className="space-y-1">
                <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--signal-emerald)]">
                  Available Now · Local-First
                </p>
                <div className="flex items-baseline justify-between gap-2">
                  <h2 className="font-display text-lg font-bold tracking-tight text-[var(--ink-primary)]">
                    Free Plan
                  </h2>
                  <span className="font-display text-lg font-bold text-[var(--ink-primary)]">$0</span>
                </div>
                <p className="text-xs text-[var(--ink-secondary)] leading-snug">
                  Private, open-source local-first productivity on your device with no account required and zero ads.
                </p>
              </div>

              <ul className="space-y-1.5 pt-2 border-t border-[var(--border-subtle)] text-xs text-[var(--ink-secondary)]">
                {FREE_PLAN_FEATURES.map((item) => (
                  <li key={item} className="flex items-start gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[var(--signal-emerald)] shrink-0 mt-0.5" />
                    <span className="leading-snug">{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="pt-2.5 border-t border-[var(--border-subtle)] flex flex-wrap items-center gap-2">
              <Link to="/" className="w-full">
                <Button variant="primary" size="sm" className="w-full">
                  Use Free Plan
                  <ArrowRight className="w-3.5 h-3.5" />
                </Button>
              </Link>
            </div>
          </ChamferPanel>

          {/* 2. Free Premium (Ad-Supported, 13+) */}
          <ChamferPanel chamfer="lg" className="p-3.5 sm:p-4 flex flex-col justify-between gap-3">
            <div className="space-y-2.5">
              <div className="space-y-1">
                <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">
                  13+ · Ad-Supported
                </p>
                <div className="flex items-baseline justify-between gap-2 flex-wrap">
                  <h2 className="font-display text-lg font-bold tracking-tight text-[var(--ink-primary)]">
                    Free Premium
                  </h2>
                  <span className="font-display text-lg font-bold text-[var(--ink-primary)]">$0</span>
                </div>
                <p className="text-xs text-[var(--ink-secondary)] leading-snug">
                  Unlock hosted Sync, Leaderboard, and Community without paying by opting into non-personalized ads.
                </p>
              </div>

              <ul className="space-y-1.5 pt-2 border-t border-[var(--border-subtle)] text-xs text-[var(--ink-secondary)]">
                {FREE_PREMIUM_FEATURES.map((item) => (
                  <li key={item} className="flex items-start gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0 mt-0.5" />
                    <span className="leading-snug">{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="pt-2.5 border-t border-[var(--border-subtle)] space-y-1.5">
              <Link to="/profile" className="w-full block">
                <Button variant="secondary" size="sm" className="w-full">
                  Enable in Profile
                  <ArrowRight className="w-3.5 h-3.5" />
                </Button>
              </Link>
              <p className="text-[11px] text-[var(--ink-muted)] leading-snug">
                Free with zero ads while AdSense review is pending; transitions automatically to non-personalized ads once approved.
              </p>
            </div>
          </ChamferPanel>

          {/* 3. Paid Premium ($0.99/month, Ad-Free) */}
          <ChamferPanel chamfer="lg" accentTop className="p-3.5 sm:p-4 flex flex-col justify-between gap-3">
            <div className="space-y-2.5">
              <div className="space-y-1">
                <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">
                  Ad-Free · Monthly
                </p>
                <div className="flex items-baseline justify-between gap-2 flex-wrap">
                  <h2 className="font-display text-lg font-bold tracking-tight text-[var(--ink-primary)]">
                    Paid Premium
                  </h2>
                  <span className="font-display text-lg font-bold text-[var(--ink-primary)]">$0.99/mo</span>
                </div>
                <p className="text-xs text-[var(--ink-secondary)] leading-snug">
                  Full hosted Sync, Leaderboard, and Community with zero advertising. Billed monthly via Stripe.
                </p>
              </div>

              <ul className="space-y-1.5 pt-2 border-t border-[var(--border-subtle)] text-xs text-[var(--ink-secondary)]">
                {PAID_PREMIUM_FEATURES.map((item) => (
                  <li key={item} className="flex items-start gap-2">
                    <Lock className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0 mt-0.5" />
                    <span className="leading-snug">{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="pt-2.5 border-t border-[var(--border-subtle)] space-y-1.5">
              {stripePaymentLink ? (
                <a
                  href={stripePaymentLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 w-full min-h-[44px] sm:min-h-[34px] px-3 py-1.5 chamfer-sm text-xs font-semibold bg-[var(--accent-primary)] text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] transition-colors"
                >
                  <span>Subscribe — $0.99/month</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              ) : (
                <Link to="/profile" className="w-full block">
                  <Button variant="secondary" size="sm" className="w-full">
                    Manage Upgrade in Profile ($0.99/mo)
                  </Button>
                </Link>
              )}
              <p className="text-[11px] text-[var(--ink-muted)] leading-snug">
                Auto-renews at $0.99/month + applicable tax. Cancel anytime via Stripe Billing Portal or{' '}
                {OFFICIAL_CONTACT_EMAIL}. See{' '}
                <Link to="/legal/terms" className="underline hover:text-[var(--ink-primary)]">
                  Terms of Service
                </Link>
                .
              </p>
            </div>
          </ChamferPanel>
        </div>

        {/* Subscription vs. AI Provider Usage Separation */}
        <ChamferPanel chamfer="md" className="p-3.5 space-y-2.5">
          <div className="flex items-start gap-2.5">
            <KeyRound className="w-4 h-4 text-[var(--accent-primary)] shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h2 className="font-display text-xs sm:text-sm font-semibold tracking-tight text-[var(--ink-primary)]">
                How Vossan Plans Relate to Your AI Provider API Keys
              </h2>
              <p className="text-xs text-[var(--ink-secondary)] leading-snug">
                Vossan is an independent interface and productivity tool — not an AI model provider. Whether you use
                the Free Plan, Free Premium, or Paid Premium,{' '}
                <strong className="text-[var(--ink-primary)]">
                  your AI provider accounts, API keys, and model usage charges are completely separate from Vossan
                </strong>
                . Paid Premium ($0.99/month) pays only for Vossan&apos;s own hosted ad-free Sync, Leaderboard, and
                Community services — never for reselling your API key or pretending to include third-party AI usage.
              </p>
            </div>
          </div>

          <div className="pt-2 border-t border-[var(--border-subtle)] grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-[var(--ink-secondary)]">
            <div className="space-y-0.5">
              <p className="font-semibold text-[var(--ink-primary)]">Local Data Safety</p>
              <p className="leading-snug">
                Switching between plans never silently deletes your local IndexedDB workspace. You can always export a
                local JSON backup from Data Management.
              </p>
            </div>
            <div className="space-y-0.5">
              <p className="font-semibold text-[var(--ink-primary)]">Premium Purchase Eligibility</p>
              <p className="leading-snug">
                Before Paid Premium checkout, you confirm that you have reached the age of majority applicable in your
                jurisdiction (or have a parent/guardian complete checkout where required by law). That declaration is
                not proof of age; Stripe handles payment and any verification it requires, and applicable statutory
                rights still apply.
              </p>
            </div>
          </div>
        </ChamferPanel>

        {/* Questions CTA */}
        <ChamferPanel chamfer="sm" className="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <p className="text-xs text-[var(--ink-secondary)]">
            Have a question about Plans or how local-first storage works?
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Link to="/privacy">
              <Button variant="ghost" size="sm">
                Privacy &amp; Data Flows
              </Button>
            </Link>
            <Link to="/contact">
              <Button variant="secondary" size="sm">
                <Mail className="w-3.5 h-3.5" />
                <span>Contact Vossan</span>
              </Button>
            </Link>
          </div>
        </ChamferPanel>
      </div>
    </PublicPageShell>
  );
};
