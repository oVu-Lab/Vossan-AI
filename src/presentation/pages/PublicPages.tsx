import React, { useState } from 'react';
import { Link } from 'react-router-dom';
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
import { MarketingLayout } from '../marketing/MarketingChrome';
import { PUBLIC_ROUTE_META, Seo } from '../seo/Seo';
import { FREE_PLAN_FEATURES, FREE_PREMIUM_FEATURES, PAID_PREMIUM_FEATURES } from '../marketing/pricingData';
import { Button, PageHeader } from '../design-system/primitives';

interface PublicPageShellProps {
  children: React.ReactNode;
  maxWidthClass?: string;
}

/** Public page shell: shared HUD marketing header/backdrop/footer, content in a readable column. */
export const PublicPageShell: React.FC<PublicPageShellProps> = ({ children, maxWidthClass = 'max-w-6xl' }) => (
  <MarketingLayout>
    <div className={`${maxWidthClass} mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-4`}>{children}</div>
  </MarketingLayout>
);

/* -------------------------------------------------------------------------- */
/* 1. About Page (/about)                                                     */
/* -------------------------------------------------------------------------- */

export const AboutPage: React.FC = () => {
  return (
    <PublicPageShell>
      <Seo {...PUBLIC_ROUTE_META['/about']} path="/about" />
      <div className="space-y-3" data-testid="about-page">
        <PageHeader
          kicker="About Vossan AI"
          title="An independent AI-powered interface and local-first productivity workspace"
          subtitle="Organize habits, goals, planning, and AI coaching locally on your device while keeping your AI provider accounts under your control."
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
        <section className="p-4 sm:p-5 border-t-2 border-t-[var(--accent-primary)] border-x border-b border-[var(--border-subtle)] bg-[var(--surface-panel)]/65 space-y-3">
          <div className="flex items-start gap-2.5">
            <Layers className="w-4 h-4 text-[var(--accent-primary)] shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h2 className="font-display text-sm font-semibold tracking-tight text-[var(--ink-primary)]">
                What Vossan AI Is — and What It Is Not
              </h2>
              <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
                Vossan AI provides the interface, workflow structure, local storage, and user experience for personal
                planning, habit execution, reflection, and AI-assisted coaching.{' '}
                <strong className="text-[var(--ink-primary)]">Vossan AI is not an AI model provider.</strong> Vossan AI is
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
                Vossan AI builds the workspace, daily planning routines, context controls, and structured review views.
              </p>
            </div>
            <div className="space-y-0.5">
              <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">
                Your Provider Accounts
              </p>
              <p className="leading-snug">
                AI generation uses your own API credentials (BYOK) directly from your browser. You keep control of your
                accounts and keys.
              </p>
            </div>
            <div className="space-y-0.5">
              <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">
                Separate Billing
              </p>
              <p className="leading-snug">
                AI provider usage charges are billed separately by your provider. Any Vossan AI subscription pays only for
                Vossan AI&apos;s own features and online services.
              </p>
            </div>
          </div>
        </section>

        {/* Core Pillars Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-2.5">
          <article className="py-3.5 px-3 border-t border-[var(--border-subtle)] bg-[var(--surface-panel)]/35 space-y-2">
            <div className="flex items-center gap-2">
              <Sparkles className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0" />
              <h2 className="font-display text-xs font-semibold tracking-tight text-[var(--ink-primary)]">
                The Problem Vossan AI Aims to Solve
              </h2>
            </div>
            <p className="text-xs text-[var(--ink-secondary)] leading-snug">
              Most setups split habits, goals, calendars, focus timers, and AI chat across disconnected tabs. Vossan AI
              brings daily execution and structured AI feedback into one local workspace where you choose which context
              categories are shared on each request.
            </p>
          </article>

          <article className="py-3.5 px-3 border-t border-[var(--border-subtle)] bg-[var(--surface-panel)]/35 space-y-2">
            <div className="flex items-center gap-2">
              <Cpu className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0" />
              <h2 className="font-display text-xs font-semibold tracking-tight text-[var(--ink-primary)]">
                AI Interface &amp; Provider Connections
              </h2>
            </div>
            <p className="text-xs text-[var(--ink-secondary)] leading-snug">
              Use Vossan AI without AI, or connect your own API key for any custom OpenAI-compatible HTTPS provider
              once you confirm you meet your chosen provider’s terms (or Google Gemini for eligible 18+ users).
              Explicit third-party disclosure approval is verified before any request leaves your browser.
            </p>
          </article>

          <article className="py-3.5 px-3 border-t border-[var(--border-subtle)] bg-[var(--surface-panel)]/35 space-y-2">
            <div className="flex items-center gap-2">
              <KeyRound className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0" />
              <h2 className="font-display text-xs font-semibold tracking-tight text-[var(--ink-primary)]">
                Vossan AI vs. External AI Providers
              </h2>
            </div>
            <ul className="space-y-1 text-xs text-[var(--ink-secondary)] leading-snug list-disc pl-4">
              <li>
                <strong className="text-[var(--ink-primary)]">Vossan AI:</strong> UI, local workspace database, planning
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
          </article>

          <article className="py-3.5 px-3 border-t border-[var(--border-subtle)] bg-[var(--surface-panel)]/35 space-y-2">
            <div className="flex items-center gap-2">
              <Database className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0" />
              <h2 className="font-display text-xs font-semibold tracking-tight text-[var(--ink-primary)]">
                Local-First Product Philosophy
              </h2>
            </div>
            <p className="text-xs text-[var(--ink-secondary)] leading-snug">
              Your primary database lives directly on your device in your browser&apos;s local database. Core
              workflows run offline without an account, with full JSON export and local storage reset controls.
            </p>
          </article>
        </div>

        {/* Free vs Future Premium Summary */}
        <section className="p-4 border-y border-[var(--border-subtle)] bg-[var(--surface-panel)]/45 space-y-2.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="space-y-0.5">
              <h2 className="font-display text-xs sm:text-sm font-semibold tracking-tight text-[var(--ink-primary)]">
                Free Plan, Free Premium &amp; Upcoming Paid Premium
              </h2>
              <p className="text-xs text-[var(--ink-secondary)] leading-snug">
                The Free Plan gives you the full local-first workspace on your device without an account. Free Premium
                already includes optional hosted multi-device sync (with end-to-end encrypted sensitive categories),
                Leaderboard, and Community (non-personalized ads once slots publish; zero ads on Teen Community pages).
                Paid Premium ($0.99/month, ad-free) is Coming Soon — paid billing is not active today.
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
        </section>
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
      <Seo {...PUBLIC_ROUTE_META['/contact']} path="/contact" />
      <div className="space-y-3" data-testid="contact-page">
        <PageHeader
          kicker="Contact"
          title="Contact Vossan AI"
          subtitle="Reach out directly by email for general inquiries, technical support, product feedback, or privacy requests."
        />

        {/* Primary Email Card */}
        <section className="p-4 sm:p-5 border-t-2 border-t-[var(--accent-primary)] border-x border-b border-[var(--border-subtle)] bg-[var(--surface-panel)]/65 space-y-3">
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
        </section>

        {/* Topic Quick-Links */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {CONTACT_TOPICS.map((topic) => {
            const Icon = topic.icon;
            const mailtoHref = `mailto:${OFFICIAL_CONTACT_EMAIL}?subject=${encodeURIComponent(topic.subject)}`;
            return (
              <article key={topic.title} className="p-3.5 border-t-2 border-t-[var(--border-strong)] hover:border-t-[var(--accent-primary)] border-x border-b border-[var(--border-subtle)] bg-[var(--surface-panel)]/45 transition-colors flex flex-col justify-between gap-2.5">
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
              </article>
            );
          })}
        </div>

        {/* Helpful Self-Service Links */}
        <div className="px-3.5 py-2.5 border-t border-[var(--border-subtle)] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <p className="text-xs text-[var(--ink-secondary)]">
            Looking for documentation on how data, browser storage, or plans work?
          </p>
          <div className="flex flex-wrap items-center gap-3 text-xs font-semibold">
            <Link to="/about" className="inline-flex min-h-[44px] sm:min-h-[24px] items-center text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline">
              About Vossan AI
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
        </div>
      </div>
    </PublicPageShell>
  );
};

/* -------------------------------------------------------------------------- */
/* 3. Pricing Page (/pricing)                                                 */
/* -------------------------------------------------------------------------- */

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
      <Seo {...PUBLIC_ROUTE_META['/pricing']} path="/pricing" />
      <div className="space-y-3" data-testid="pricing-page">
        <PageHeader
          kicker="Plans"
          title="Simple, transparent Plans"
          subtitle="Use Vossan AI Free locally forever under Apache 2.0, unlock hosted Sync & Community free with non-personalized ads, or join Paid Premium ($0.99/month — Coming Soon)."
        />

        {/* Three-Tier Plan Comparison */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-stretch">
          {/* 1. Free Plan (Local-First BYOK) */}
          <article className="p-4 sm:p-5 border-t-2 border-t-[var(--accent-primary)] border-x border-b border-[var(--border-subtle)] bg-[var(--surface-panel)]/65 flex flex-col justify-between gap-3">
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
          </article>

          {/* 2. Free Premium (Ad-Supported, 13+) */}
          <article className="p-4 sm:p-5 border-t-2 border-t-[var(--border-strong)] border-x border-b border-[var(--border-subtle)] bg-[var(--surface-panel)]/50 flex flex-col justify-between gap-3">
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
                Ads appear only after you give advertising consent and once ad slots are published (non-personalized ads only; zero ads for ages 13–17 on Teen Community, Workouts, Nutrition, and Breathing/Wellbeing screens).
              </p>
            </div>
          </article>

          {/* 3. Paid Premium ($0.99/month, Ad-Free) */}
          <article className="p-4 sm:p-5 border-t-2 border-t-[var(--accent-primary)] border-x border-b border-[var(--border-subtle)] bg-[var(--surface-panel)]/65 flex flex-col justify-between gap-3">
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
                Once Paid Premium launches, it will auto-renew at $0.99/month + applicable tax; you will be able to cancel anytime via Stripe Billing Portal or{' '}
                {OFFICIAL_CONTACT_EMAIL}. See{' '}
                <Link to="/legal/terms" className="underline hover:text-[var(--ink-primary)]">
                  Terms of Service
                </Link>
                .
              </p>
            </div>
          </article>
        </div>

        {/* Subscription vs. AI Provider Usage Separation */}
        <section className="p-4 border-y border-[var(--border-subtle)] bg-[var(--surface-panel)]/45 space-y-2.5">
          <div className="flex items-start gap-2.5">
            <KeyRound className="w-4 h-4 text-[var(--accent-primary)] shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h2 className="font-display text-xs sm:text-sm font-semibold tracking-tight text-[var(--ink-primary)]">
                How Vossan AI Plans Relate to Your AI Provider API Keys
              </h2>
              <p className="text-xs text-[var(--ink-secondary)] leading-snug">
                Vossan AI is an independent interface and productivity tool — not an AI model provider. Whether you use
                the Free Plan, Free Premium, or Paid Premium,{' '}
                <strong className="text-[var(--ink-primary)]">
                  your AI provider accounts, API keys, and model usage charges are completely separate from Vossan AI
                </strong>
                . Once Paid Premium ($0.99/month, Coming Soon) launches, it will pay only for Vossan AI&apos;s own hosted ad-free Sync, Leaderboard, and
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
              <p className="font-semibold text-[var(--ink-primary)]">Paid Premium Purchase Eligibility (applies once Paid Premium launches)</p>
              <p className="leading-snug">
                Before Paid Premium checkout, you confirm that you have reached the age of majority applicable in your
                jurisdiction (or have a parent/guardian complete checkout where required by law). That declaration is
                not proof of age; Stripe handles payment and any verification it requires, and applicable statutory
                rights still apply.
              </p>
            </div>
          </div>
        </section>

        {/* Questions CTA */}
        <div className="px-3.5 py-2.5 border-t border-[var(--border-subtle)] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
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
                <span>Contact Vossan AI</span>
              </Button>
            </Link>
          </div>
        </div>
      </div>
    </PublicPageShell>
  );
};
