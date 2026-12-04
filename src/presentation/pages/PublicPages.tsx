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
  maxWidthClass = 'max-w-5xl',
}) => (
  <div className="min-h-screen flex flex-col bg-[var(--surface-canvas)] text-[var(--ink-primary)]">
    <header className="sticky top-0 z-20 border-b border-[var(--border-subtle)] bg-[var(--surface-elevated)] backdrop-blur-md">
      <div className={`${maxWidthClass} mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3`}>
        <Link to="/welcome" className="inline-flex min-h-[44px] items-center gap-2.5 shrink-0">
          <BrandMark className="w-7 h-7" />
          <div className="leading-none">
            <span className="font-display text-sm sm:text-base font-bold tracking-[0.12em] uppercase text-[var(--ink-primary)] block">
              {APP_CONFIG.name}
            </span>
            <span className="font-mono text-[9px] tracking-[0.16em] uppercase text-[var(--ink-muted)] mt-0.5 block">
              Independent AI Workspace
            </span>
          </div>
        </Link>

        <nav aria-label="Public navigation" className="flex items-center gap-1 sm:gap-2 overflow-x-auto">
          {PUBLIC_NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                `inline-flex items-center min-h-[44px] px-2.5 sm:px-3 chamfer-xs text-xs sm:text-sm font-medium whitespace-nowrap transition-colors ${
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

    <main className={`flex-1 w-full ${maxWidthClass} mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-8`}>
      {children}
      <LegalFooter className="mt-10" />
    </main>
  </div>
);

/* -------------------------------------------------------------------------- */
/* 1. About Page (/about)                                                     */
/* -------------------------------------------------------------------------- */

export const AboutPage: React.FC = () => {
  return (
    <PublicPageShell>
      <div className="space-y-6" data-testid="about-page">
        <PageHeader
          kicker="About Vossan"
          title="An independent AI-powered interface and local-first productivity workspace"
          subtitle="Vossan helps you organize daily workflows, habits, goals, planning, and structured AI critique — while keeping your workspace local on your device and keeping your AI provider accounts under your control."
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
                  <ArrowRight className="w-4 h-4" />
                </Button>
              </Link>
            </div>
          }
        />

        {/* Immediate Clarity Banner */}
        <ChamferPanel chamfer="lg" accentTop className="p-6 sm:p-7 space-y-4">
          <div className="flex items-start gap-3">
            <Layers className="w-5 h-5 text-[var(--accent-primary)] shrink-0 mt-0.5" />
            <div className="space-y-2">
              <h2 className="font-display text-lg font-semibold tracking-tight text-[var(--ink-primary)]">
                What Vossan Is — and What It Is Not
              </h2>
              <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">
                Vossan provides the interface, workflow structure, local storage, and user experience for personal
                planning, habit execution, reflection, and AI-assisted critique.{' '}
                <strong className="text-[var(--ink-primary)]">Vossan is not an AI model provider.</strong> Vossan is
                independent and is not Google, Gemini, or an official partner of any AI provider.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-[var(--border-subtle)] text-xs text-[var(--ink-secondary)]">
            <div className="space-y-1">
              <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">
                Interface &amp; Workflow
              </p>
              <p className="leading-relaxed">
                Vossan builds the workspace, daily planning routines, context controls, and structured critique views.
              </p>
            </div>
            <div className="space-y-1">
              <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">
                Your Provider Accounts
              </p>
              <p className="leading-relaxed">
                AI generation can use your own API credentials (BYOK) or supported server-side configurations where
                enabled. You keep control of your accounts and keys.
              </p>
            </div>
            <div className="space-y-1">
              <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">
                Separate Billing
              </p>
              <p className="leading-relaxed">
                AI provider usage charges are billed separately by your provider. Any Vossan subscription pays only for
                Vossan&apos;s own features and online services.
              </p>
            </div>
          </div>
        </ChamferPanel>

        {/* Core Pillars Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <ChamferPanel chamfer="md" className="p-6 space-y-3">
            <div className="flex items-center gap-2.5">
              <Sparkles className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
              <h2 className="font-display text-base font-semibold tracking-tight text-[var(--ink-primary)]">
                The Problem Vossan Aims to Solve
              </h2>
            </div>
            <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">
              Most productivity setups split habits, goals, calendars, focus timers, and AI chat across disconnected
              tabs. Every new AI conversation starts from scratch, forcing you to paste the same context repeatedly or
              hand over your entire history to an opaque cloud service.
            </p>
            <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">
              Vossan brings daily execution and structured AI feedback together in one local workspace where you choose
              which categories of context — if any — are shared on each AI request.
            </p>
          </ChamferPanel>

          <ChamferPanel chamfer="md" className="p-6 space-y-3">
            <div className="flex items-center gap-2.5">
              <Cpu className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
              <h2 className="font-display text-base font-semibold tracking-tight text-[var(--ink-primary)]">
                How the AI Interface &amp; Provider Connections Work
              </h2>
            </div>
            <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">
              You can use Vossan completely without AI. When you want AI-assisted planning, coaching, or critique, you
              connect a supported AI provider using your own API key (such as a custom OpenAI-compatible HTTPS
              endpoint) or a supported server-side configuration where available.
            </p>
            <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">
              Before any request leaves your browser to an external AI provider, Vossan checks the selected
              provider&apos;s eligibility rules and your explicit third-party data-sharing approval.
            </p>
          </ChamferPanel>

          <ChamferPanel chamfer="md" className="p-6 space-y-3">
            <div className="flex items-center gap-2.5">
              <KeyRound className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
              <h2 className="font-display text-base font-semibold tracking-tight text-[var(--ink-primary)]">
                Vossan vs. External AI Providers
              </h2>
            </div>
            <ul className="space-y-2 text-sm text-[var(--ink-secondary)] leading-relaxed list-disc pl-5">
              <li>
                <strong className="text-[var(--ink-primary)]">Vossan&apos;s services:</strong> The user interface,
                local IndexedDB workspace, planning modules, context controls, and optional online sync architecture.
              </li>
              <li>
                <strong className="text-[var(--ink-primary)]">External AI provider services:</strong> Model hosting,
                inference, rate limits, provider terms of service, provider age rules, and API usage billing.
              </li>
              <li>
                <strong className="text-[var(--ink-primary)]">No resold API usage:</strong> A Vossan subscription does
                not resell your API key or bundle third-party AI provider usage.
              </li>
            </ul>
          </ChamferPanel>

          <ChamferPanel chamfer="md" className="p-6 space-y-3">
            <div className="flex items-center gap-2.5">
              <Database className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
              <h2 className="font-display text-base font-semibold tracking-tight text-[var(--ink-primary)]">
                Local-First Product Philosophy
              </h2>
            </div>
            <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">
              Your primary database lives directly on your device in your browser&apos;s{' '}
              <code className="font-mono text-xs text-[var(--ink-primary)]">IndexedDB</code> (
              <code className="font-mono text-xs text-[var(--ink-primary)]">{APP_CONFIG.dbName}</code>). Core local
              workflows run offline without requiring an account or background server sync.
            </p>
            <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">
              You can export your local workspace as JSON or clear local storage whenever you choose. Loading the app
              still involves standard browser network requests for web assets (such as hosting and fonts), and optional
              AI requests transmit data to your selected provider.
            </p>
          </ChamferPanel>
        </div>

        {/* Free vs Future Premium Summary */}
        <ChamferPanel chamfer="md" className="p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <h2 className="font-display text-base font-semibold tracking-tight text-[var(--ink-primary)]">
                Free Plan Today &amp; Planned Premium Capabilities
              </h2>
              <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">
                The current Free Plan gives you the full local-first workspace on your device without requiring an
                account. A future paid Premium Plan is planned for optional online services such as selective
                multi-device sync with end-to-end encrypted sensitive categories — paid billing is not active today.
              </p>
            </div>
            <Link to="/pricing" className="shrink-0">
              <Button variant="secondary" size="sm">
                Compare Plans
                <ArrowRight className="w-4 h-4" />
              </Button>
            </Link>
          </div>

          <div className="pt-3 border-t border-[var(--border-subtle)] flex flex-wrap items-center gap-4 text-xs text-[var(--ink-secondary)]">
            <Link to="/privacy" className="inline-flex min-h-[44px] items-center gap-1.5 hover:text-[var(--ink-primary)] hover:underline">
              <Shield className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
              <span>Privacy &amp; Data Flows</span>
            </Link>
            <Link to="/legal" className="inline-flex min-h-[44px] items-center gap-1.5 hover:text-[var(--ink-primary)] hover:underline">
              <SlidersHorizontal className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
              <span>Public Policy Center</span>
            </Link>
            <Link to="/contact" className="inline-flex min-h-[44px] items-center gap-1.5 hover:text-[var(--ink-primary)] hover:underline">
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
    <PublicPageShell maxWidthClass="max-w-4xl">
      <div className="space-y-6" data-testid="contact-page">
        <PageHeader
          kicker="Contact"
          title="Contact Vossan"
          subtitle="Reach out directly by email for general inquiries, technical support, product feedback, or privacy-related requests."
        />

        {/* Primary Email Card */}
        <ChamferPanel chamfer="lg" accentTop className="p-6 sm:p-7 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1.5">
              <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">
                Official Contact Email
              </p>
              <a
                href={`mailto:${OFFICIAL_CONTACT_EMAIL}`}
                data-testid="contact-mailto-link"
                className="inline-flex min-h-[44px] items-center font-display text-lg sm:text-xl font-bold tracking-tight text-[var(--ink-primary)] hover:text-[var(--accent-strong)] dark:hover:text-[var(--accent-primary)] break-all transition-colors"
              >
                {OFFICIAL_CONTACT_EMAIL}
              </a>
              <p className="text-xs sm:text-sm text-[var(--ink-secondary)] leading-relaxed max-w-xl">
                Clicking the button below opens your device&apos;s default email app. Vossan does not run an automated
                contact-form submission backend on this page.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <a
                href={`mailto:${OFFICIAL_CONTACT_EMAIL}`}
                className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 chamfer-sm text-sm font-semibold bg-[var(--accent-primary)] text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] transition-colors"
              >
                <Mail className="w-4 h-4" />
                <span>Send Email</span>
              </a>
              <Button variant="secondary" size="lg" onClick={() => void handleCopyEmail()}>
                {copied ? <Check className="w-4 h-4 text-[var(--signal-emerald)]" /> : <Copy className="w-4 h-4" />}
                <span>{copied ? 'Copied' : 'Copy Address'}</span>
              </Button>
            </div>
          </div>

          <div className="pt-3 border-t border-[var(--border-subtle)] text-xs text-[var(--ink-muted)] leading-relaxed">
            Please do not include your private AI provider API keys, passwords, or sensitive personal credentials in any
            email.
          </div>
        </ChamferPanel>

        {/* Topic Quick-Links */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {CONTACT_TOPICS.map((topic) => {
            const Icon = topic.icon;
            const mailtoHref = `mailto:${OFFICIAL_CONTACT_EMAIL}?subject=${encodeURIComponent(topic.subject)}`;
            return (
              <ChamferPanel key={topic.title} chamfer="md" className="p-5 flex flex-col justify-between gap-4">
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <Icon className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
                    <h2 className="font-display text-sm sm:text-base font-semibold tracking-tight text-[var(--ink-primary)]">
                      {topic.title}
                    </h2>
                  </div>
                  <p className="text-xs sm:text-sm text-[var(--ink-secondary)] leading-relaxed">
                    {topic.description}
                  </p>
                </div>
                <div>
                  <a
                    href={mailtoHref}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline min-h-[44px]"
                  >
                    <span>Email about {topic.title.toLowerCase()}</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              </ChamferPanel>
            );
          })}
        </div>

        {/* Helpful Self-Service Links */}
        <ChamferPanel chamfer="sm" className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-xs sm:text-sm text-[var(--ink-secondary)]">
            Looking for documentation on how data, browser storage, or plans work?
          </p>
          <div className="flex flex-wrap items-center gap-3 text-xs font-semibold">
            <Link to="/about" className="inline-flex min-h-[44px] items-center text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline">
              About Vossan
            </Link>
            <span className="text-[var(--border-strong)]" aria-hidden="true">
              ·
            </span>
            <Link to="/pricing" className="inline-flex min-h-[44px] items-center text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline">
              Plans &amp; Pricing
            </Link>
            <span className="text-[var(--border-strong)]" aria-hidden="true">
              ·
            </span>
            <Link to="/legal" className="inline-flex min-h-[44px] items-center text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline">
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
  'IndexedDB (MeridianLocalDB) is your primary local database — works offline for core workflows',
  'No account required and zero unnecessary background cloud synchronization',
  'Bring your own API key (BYOK) for supported AI providers; provider charges are billed separately by your provider',
  'Built-in local JSON export and local storage reset controls in Data Management',
] as const;

const PREMIUM_PLAN_PLANNED_FEATURES = [
  'Optional multi-device cloud sync architecture while IndexedDB remains your primary local store',
  'Selective sync so you control which workspace categories sync across devices',
  'Explicit separate opt-in with client-side end-to-end encryption for sensitive reflections and AI conversation history',
  'Optional cloud account export and permanent cloud account deletion controls',
  'Paid subscription pricing, billing intervals, and payment checkout are not active yet',
] as const;

export const PricingPage: React.FC = () => {
  return (
    <PublicPageShell>
      <div className="space-y-6" data-testid="pricing-page">
        <PageHeader
          kicker="Plans"
          title="Simple, transparent Plans"
          subtitle="Use Vossan Free on your device today. Paid Premium subscriptions are planned for optional cloud sync services and are not currently available for purchase."
        />

        {/* Free vs Premium Plan Comparison */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-stretch">
          {/* Free Plan */}
          <ChamferPanel chamfer="lg" accentTop className="p-6 sm:p-7 flex flex-col justify-between gap-6">
            <div className="space-y-4">
              <div className="space-y-1.5">
                <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--signal-emerald)]">
                  Available Now · Local-First
                </p>
                <div className="flex items-baseline justify-between gap-2">
                  <h2 className="font-display text-2xl font-bold tracking-tight text-[var(--ink-primary)]">
                    Free Plan
                  </h2>
                  <span className="font-display text-xl font-bold text-[var(--ink-primary)]">$0</span>
                </div>
                <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">
                  Private, local-first productivity on your device with no account required and zero background cloud
                  sync.
                </p>
              </div>

              <ul className="space-y-2.5 pt-3 border-t border-[var(--border-subtle)] text-sm text-[var(--ink-secondary)]">
                {FREE_PLAN_FEATURES.map((item) => (
                  <li key={item} className="flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-[var(--signal-emerald)] shrink-0 mt-0.5" />
                    <span className="leading-relaxed">{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="pt-4 border-t border-[var(--border-subtle)] flex flex-wrap items-center gap-2.5">
              <Link to="/" className="w-full sm:w-auto">
                <Button variant="primary" size="lg" className="w-full sm:w-auto">
                  Use Free Plan
                  <ArrowRight className="w-4 h-4" />
                </Button>
              </Link>
              <Link to="/profile" className="w-full sm:w-auto">
                <Button variant="ghost" size="lg" className="w-full sm:w-auto">
                  View Current Plan in Profile
                </Button>
              </Link>
            </div>
          </ChamferPanel>

          {/* Premium Plan (Planned / Unavailable) */}
          <ChamferPanel chamfer="lg" className="p-6 sm:p-7 flex flex-col justify-between gap-6">
            <div className="space-y-4">
              <div className="space-y-1.5">
                <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--ink-muted)]">
                  Planned · Not Currently Available
                </p>
                <div className="flex items-baseline justify-between gap-2 flex-wrap">
                  <h2 className="font-display text-2xl font-bold tracking-tight text-[var(--ink-primary)]">
                    Premium Plan
                  </h2>
                  <span className="font-mono text-xs uppercase tracking-[0.1em] text-[var(--ink-muted)]">
                    Pricing not yet published
                  </span>
                </div>
                <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">
                  Planned optional online services for users who want selective multi-device synchronization while
                  keeping IndexedDB as their primary local store.
                </p>
              </div>

              <ul className="space-y-2.5 pt-3 border-t border-[var(--border-subtle)] text-sm text-[var(--ink-secondary)]">
                {PREMIUM_PLAN_PLANNED_FEATURES.map((item) => (
                  <li key={item} className="flex items-start gap-2.5">
                    <Lock className="w-4 h-4 text-[var(--accent-primary)] shrink-0 mt-0.5" />
                    <span className="leading-relaxed">{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="pt-4 border-t border-[var(--border-subtle)] space-y-2.5">
              <Button variant="secondary" size="lg" disabled className="w-full">
                Paid Subscriptions Not Available Yet
              </Button>
              <p className="text-xs text-[var(--ink-muted)] leading-relaxed">
                No payment method is collected and no paid checkout is active. Paid plan pricing and billing terms will
                be published before subscriptions ever open.
              </p>
            </div>
          </ChamferPanel>
        </div>

        {/* Subscription vs. AI Provider Usage Separation */}
        <ChamferPanel chamfer="md" className="p-6 space-y-4">
          <div className="flex items-start gap-3">
            <KeyRound className="w-5 h-5 text-[var(--accent-primary)] shrink-0 mt-0.5" />
            <div className="space-y-1.5">
              <h2 className="font-display text-base font-semibold tracking-tight text-[var(--ink-primary)]">
                How Vossan Plans Relate to Your AI Provider API Keys
              </h2>
              <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">
                Vossan is an independent interface and productivity tool — not an AI model provider. Whether you use
                the Free Plan or a future Premium Plan,{' '}
                <strong className="text-[var(--ink-primary)]">
                  your AI provider accounts, API keys, and model usage charges are completely separate from Vossan
                </strong>
                . A future Vossan Premium subscription pays only for Vossan&apos;s own features and optional online
                services — never for reselling your API key or pretending to include third-party AI usage.
              </p>
            </div>
          </div>

          <div className="pt-3 border-t border-[var(--border-subtle)] grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs text-[var(--ink-secondary)]">
            <div className="space-y-1">
              <p className="font-semibold text-[var(--ink-primary)]">Local Data Safety</p>
              <p className="leading-relaxed">
                Switching between plans never silently deletes your local IndexedDB workspace. You can always export a
                local JSON backup from Data Management.
              </p>
            </div>
            <div className="space-y-1">
              <p className="font-semibold text-[var(--ink-primary)]">Premium Purchase Eligibility</p>
              <p className="leading-relaxed">
                Paid subscriptions are not active today. When checkout is available, you will confirm that you have
                reached the age of majority applicable in your jurisdiction. That declaration is not proof of age;
                The payment provider handles payment and any verification it requires, and specific legal requirements
                still apply.
              </p>
            </div>
          </div>
        </ChamferPanel>

        {/* Questions CTA */}
        <ChamferPanel chamfer="sm" className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-xs sm:text-sm text-[var(--ink-secondary)]">
            Have a question about Plans or how local-first storage works?
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <Link to="/privacy">
              <Button variant="ghost" size="sm">
                Privacy &amp; Data Flows
              </Button>
            </Link>
            <Link to="/contact">
              <Button variant="secondary" size="sm">
                <Mail className="w-4 h-4" />
                <span>Contact Vossan</span>
              </Button>
            </Link>
          </div>
        </ChamferPanel>
      </div>
    </PublicPageShell>
  );
};
