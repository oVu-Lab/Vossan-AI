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
export const PublicPageShell: React.FC<PublicPageShellProps> = ({ children, maxWidthClass = 'max-w-5xl' }) => (
  <MarketingLayout>
    <div className={`${maxWidthClass} mx-auto px-4 sm:px-6 py-7 sm:py-10 space-y-6`}>{children}</div>
  </MarketingLayout>
);

/* -------------------------------------------------------------------------- */
/* 1. About Page (/about) — Editorial Product Architecture Dossier            */
/* -------------------------------------------------------------------------- */

export const AboutPage: React.FC = () => {
  return (
    <PublicPageShell>
      <Seo {...PUBLIC_ROUTE_META['/about']} path="/about" />
      <div className="space-y-7" data-testid="about-page">
        <PageHeader
          kicker="About Vossan AI"
          title="An independent AI-powered interface and local-first productivity workspace"
          subtitle="Organize habits, goals, planning, and AI coaching locally on your device while keeping your AI provider accounts under your control."
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <Link to="/pricing">
                <Button variant="secondary" size="sm">View Plans</Button>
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

        {/* Focal Thesis Band — Open Editorial Architecture */}
        <section className="pt-4 pb-5 border-t-2 border-t-[var(--endfield-accent)] border-b border-b-[var(--endfield-hairline)] space-y-4">
          <div className="flex items-start gap-3">
            <Layers className="w-4 h-4 text-[var(--endfield-accent)] shrink-0 mt-1" />
            <div className="space-y-1.5 max-w-3xl">
              <h2 className="font-display text-base font-bold tracking-tight text-[var(--ink-primary)]">
                What Vossan AI Is — and What It Is Not
              </h2>
              <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">
                Vossan AI provides the interface, workflow structure, local storage, and user experience for personal
                planning, habit execution, reflection, and AI-assisted coaching.{' '}
                <strong className="text-[var(--ink-primary)]">Vossan AI is not an AI model provider.</strong> Vossan AI is
                independent and is not Google, Gemini, or an official partner of any AI provider.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-5 pt-4 border-t border-[var(--endfield-hairline)] sm:divide-x sm:divide-[var(--endfield-hairline)] text-xs text-[var(--ink-secondary)]">
            <div className="space-y-1">
              <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--endfield-accent)]">
                Interface &amp; Workflow
              </p>
              <p className="leading-relaxed">
                Vossan AI builds the workspace, daily planning routines, context controls, and structured review views.
              </p>
            </div>
            <div className="space-y-1 sm:pl-5">
              <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--endfield-accent)]">
                Your Provider Accounts
              </p>
              <p className="leading-relaxed">
                AI generation uses your own API credentials (BYOK) directly from your browser. You keep control of your
                accounts and keys.
              </p>
            </div>
            <div className="space-y-1 sm:pl-5">
              <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--endfield-accent)]">
                Separate Billing
              </p>
              <p className="leading-relaxed">
                AI provider usage charges are billed separately by your provider. Any Vossan AI subscription pays only for
                Vossan AI&apos;s own features and online services.
              </p>
            </div>
          </div>
        </section>

        {/* Numbered Architecture Ledger (Zero 4-Box Card Wall) */}
        <ol className="divide-y divide-[var(--endfield-hairline)]">
          <li className="py-4 grid grid-cols-1 md:grid-cols-[240px_minmax(0,1fr)] gap-2 md:gap-8 items-baseline">
            <div className="flex items-center gap-2">
              <span className="font-mono text-[11px] font-semibold text-[var(--endfield-accent)]">01</span>
              <Sparkles className="w-3.5 h-3.5 text-[var(--ink-muted)] shrink-0" />
              <h2 className="font-display text-sm font-semibold text-[var(--ink-primary)]">The Problem Vossan AI Solves</h2>
            </div>
            <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">
              Most setups split habits, goals, calendars, focus timers, and AI chat across disconnected tabs. Vossan AI
              brings daily execution and structured AI feedback into one local workspace where you choose which context
              categories are shared on each request.
            </p>
          </li>

          <li className="py-4 grid grid-cols-1 md:grid-cols-[240px_minmax(0,1fr)] gap-2 md:gap-8 items-baseline">
            <div className="flex items-center gap-2">
              <span className="font-mono text-[11px] font-semibold text-[var(--endfield-accent)]">02</span>
              <Cpu className="w-3.5 h-3.5 text-[var(--ink-muted)] shrink-0" />
              <h2 className="font-display text-sm font-semibold text-[var(--ink-primary)]">AI Interface &amp; Connections</h2>
            </div>
            <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">
              Use Vossan AI without AI, or connect your own API key for any custom OpenAI-compatible HTTPS provider
              once you confirm you meet your chosen provider’s terms (or Google Gemini for eligible 18+ users).
              Explicit third-party disclosure approval is verified before any request leaves your browser.
            </p>
          </li>

          <li className="py-4 grid grid-cols-1 md:grid-cols-[240px_minmax(0,1fr)] gap-2 md:gap-8 items-baseline">
            <div className="flex items-center gap-2">
              <span className="font-mono text-[11px] font-semibold text-[var(--endfield-accent)]">03</span>
              <KeyRound className="w-3.5 h-3.5 text-[var(--ink-muted)] shrink-0" />
              <h2 className="font-display text-sm font-semibold text-[var(--ink-primary)]">Vossan AI vs. Providers</h2>
            </div>
            <ul className="space-y-1.5 text-sm text-[var(--ink-secondary)] leading-relaxed list-disc pl-5">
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
          </li>

          <li className="py-4 grid grid-cols-1 md:grid-cols-[240px_minmax(0,1fr)] gap-2 md:gap-8 items-baseline">
            <div className="flex items-center gap-2">
              <span className="font-mono text-[11px] font-semibold text-[var(--endfield-accent)]">04</span>
              <Database className="w-3.5 h-3.5 text-[var(--ink-muted)] shrink-0" />
              <h2 className="font-display text-sm font-semibold text-[var(--ink-primary)]">Local-First Philosophy</h2>
            </div>
            <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">
              Your primary database lives directly on your device in your browser&apos;s local database. Core
              workflows run offline without an account, with full JSON export and local storage reset controls.
            </p>
          </li>
        </ol>

        {/* Open Plan & Policy Footer Bar */}
        <section className="pt-5 border-t border-[var(--endfield-hairline)] space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1 max-w-3xl">
              <h2 className="font-display text-sm font-semibold text-[var(--ink-primary)]">
                Free Plan, Free Premium &amp; Upcoming Paid Premium
              </h2>
              <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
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

          <div className="pt-3 border-t border-[var(--endfield-hairline)] flex flex-wrap items-center gap-5 text-xs text-[var(--ink-secondary)]">
            <Link to="/privacy" className="inline-flex min-h-[44px] sm:min-h-[24px] items-center gap-1.5 hover:text-[var(--ink-primary)] hover:underline">
              <Shield className="w-3.5 h-3.5 text-[var(--endfield-accent)]" />
              <span>Privacy &amp; Data Flows</span>
            </Link>
            <Link to="/legal" className="inline-flex min-h-[44px] sm:min-h-[24px] items-center gap-1.5 hover:text-[var(--ink-primary)] hover:underline">
              <SlidersHorizontal className="w-3.5 h-3.5 text-[var(--endfield-accent)]" />
              <span>Public Policy Center</span>
            </Link>
            <Link to="/contact" className="inline-flex min-h-[44px] sm:min-h-[24px] items-center gap-1.5 hover:text-[var(--ink-primary)] hover:underline">
              <Mail className="w-3.5 h-3.5 text-[var(--endfield-accent)]" />
              <span>Contact ({OFFICIAL_CONTACT_EMAIL})</span>
            </Link>
          </div>
        </section>
      </div>
    </PublicPageShell>
  );
};

/* -------------------------------------------------------------------------- */
/* 2. Contact Page (/contact) — Direct Dispatch Console                       */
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
      <Seo {...PUBLIC_ROUTE_META['/contact']} path="/contact" />
      <div className="space-y-6" data-testid="contact-page">
        <PageHeader
          kicker="Contact"
          title="Contact Vossan AI"
          subtitle="Reach out directly by email for general inquiries, technical support, product feedback, or privacy requests."
        />

        {/* Focal Direct Email Hero Strip */}
        <section className="pt-4 pb-5 border-t-2 border-t-[var(--endfield-accent)] border-b border-b-[var(--endfield-hairline)] space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--endfield-accent)]">
                Official Contact Email
              </p>
              <a
                href={`mailto:${OFFICIAL_CONTACT_EMAIL}`}
                data-testid="contact-mailto-link"
                className="inline-flex min-h-[44px] sm:min-h-[28px] items-center font-display text-xl sm:text-2xl font-bold tracking-tight text-[var(--ink-primary)] hover:text-[var(--endfield-accent)] break-all transition-colors"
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
                className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[34px] px-4 py-1.5 chamfer-sm text-xs font-semibold bg-[var(--accent-primary)] text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] transition-colors"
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

          <p className="text-[11px] text-[var(--ink-muted)] leading-snug pt-2 border-t border-[var(--endfield-hairline)]/70">
            Please do not include your private AI provider API keys, passwords, or sensitive personal credentials in any email.
          </p>
        </section>

        {/* Open Hairline Dispatch Topics (Zero 4-Box Card Wall) */}
        <ol className="divide-y divide-[var(--endfield-hairline)]">
          {CONTACT_TOPICS.map((topic, idx) => {
            const Icon = topic.icon;
            const mailtoHref = `mailto:${OFFICIAL_CONTACT_EMAIL}?subject=${encodeURIComponent(topic.subject)}`;
            return (
              <li key={topic.title} className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <span className="font-mono text-[11px] font-semibold text-[var(--endfield-accent)] pt-0.5 shrink-0">
                    0{idx + 1}
                  </span>
                  <Icon className="w-4 h-4 text-[var(--ink-muted)] shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <h2 className="font-display text-sm font-semibold text-[var(--ink-primary)]">{topic.title}</h2>
                    <p className="text-xs text-[var(--ink-secondary)] leading-snug mt-0.5">{topic.description}</p>
                  </div>
                </div>
                <a
                  href={mailtoHref}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--endfield-accent)] hover:underline min-h-[44px] sm:min-h-[24px] shrink-0"
                >
                  <span>Email about {topic.title.toLowerCase()}</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </li>
            );
          })}
        </ol>

        {/* Helpful Self-Service Links */}
        <div className="pt-4 border-t border-[var(--endfield-hairline)] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <p className="text-xs text-[var(--ink-secondary)]">
            Looking for documentation on how data, browser storage, or plans work?
          </p>
          <div className="flex flex-wrap items-center gap-3 text-xs font-semibold">
            <Link to="/about" className="inline-flex min-h-[44px] sm:min-h-[24px] items-center text-[var(--endfield-accent)] hover:underline">
              About Vossan AI
            </Link>
            <span className="text-[var(--border-strong)]" aria-hidden="true">·</span>
            <Link to="/pricing" className="inline-flex min-h-[44px] sm:min-h-[24px] items-center text-[var(--endfield-accent)] hover:underline">
              Plans &amp; Pricing
            </Link>
            <span className="text-[var(--border-strong)]" aria-hidden="true">·</span>
            <Link to="/legal" className="inline-flex min-h-[44px] sm:min-h-[24px] items-center text-[var(--endfield-accent)] hover:underline">
              Public Policy Center
            </Link>
          </div>
        </div>
      </div>
    </PublicPageShell>
  );
};

/* -------------------------------------------------------------------------- */
/* 3. Pricing Page (/pricing) — Open Hairline 3-Column Plan Ledger            */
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
    <PublicPageShell maxWidthClass="max-w-6xl">
      <Seo {...PUBLIC_ROUTE_META['/pricing']} path="/pricing" />
      <div className="space-y-7" data-testid="pricing-page">
        <PageHeader
          kicker="Plans"
          title="Simple, transparent Plans"
          subtitle="Use Vossan AI Free locally forever under Apache 2.0, unlock hosted Sync & Community free with non-personalized ads, or join Paid Premium ($0.99/month — Coming Soon)."
        />

        {/* Open Hairline Three-Tier Ledger (Focal Free Plan Anchor, Zero Heavy Box Wall) */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 md:gap-0 md:divide-x md:divide-[var(--endfield-hairline)] border-y border-[var(--endfield-hairline)]">
          {/* 1. Free Plan (Focal Anchor — Available Now) */}
          <article className="py-5 md:pr-6 border-t-2 border-t-[var(--endfield-accent)] md:border-t-0 flex flex-col justify-between gap-5">
            <div className="space-y-3">
              <div className="space-y-1">
                <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--signal-emerald)]">
                  Available Now · Local-First
                </p>
                <div className="flex items-baseline justify-between gap-2">
                  <h2 className="font-display text-xl font-bold tracking-tight text-[var(--ink-primary)]">Free Plan</h2>
                  <span className="font-display text-2xl font-bold vossan-tabular text-[var(--ink-primary)]">$0</span>
                </div>
                <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
                  Private, open-source local-first productivity on your device with no account required and zero ads.
                </p>
              </div>

              <ul className="space-y-2 pt-3 border-t border-[var(--endfield-hairline)] text-xs text-[var(--ink-secondary)]">
                {FREE_PLAN_FEATURES.map((item) => (
                  <li key={item} className="flex items-start gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[var(--signal-emerald)] shrink-0 mt-0.5" />
                    <span className="leading-snug">{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="pt-3 border-t border-[var(--endfield-hairline)]">
              <Link to="/" className="w-full block">
                <Button variant="primary" size="sm" className="w-full">
                  Use Free Plan
                  <ArrowRight className="w-3.5 h-3.5" />
                </Button>
              </Link>
            </div>
          </article>

          {/* 2. Free Premium (Ad-Supported, 13+) */}
          <article className="py-5 md:px-6 flex flex-col justify-between gap-5">
            <div className="space-y-3">
              <div className="space-y-1">
                <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--endfield-accent)]">
                  13+ · Ad-Supported
                </p>
                <div className="flex items-baseline justify-between gap-2 flex-wrap">
                  <h2 className="font-display text-xl font-bold tracking-tight text-[var(--ink-primary)]">Free Premium</h2>
                  <span className="font-display text-2xl font-bold vossan-tabular text-[var(--ink-primary)]">$0</span>
                </div>
                <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
                  Unlock hosted Sync, Leaderboard, and Community without paying by opting into non-personalized ads.
                </p>
              </div>

              <ul className="space-y-2 pt-3 border-t border-[var(--endfield-hairline)] text-xs text-[var(--ink-secondary)]">
                {FREE_PREMIUM_FEATURES.map((item) => (
                  <li key={item} className="flex items-start gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[var(--endfield-accent)] shrink-0 mt-0.5" />
                    <span className="leading-snug">{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="pt-3 border-t border-[var(--endfield-hairline)] space-y-2">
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
          <article className="py-5 md:pl-6 flex flex-col justify-between gap-5">
            <div className="space-y-3">
              <div className="space-y-1">
                <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--highlight-primary)]">
                  Ad-Free · Monthly
                </p>
                <div className="flex items-baseline justify-between gap-2 flex-wrap">
                  <h2 className="font-display text-xl font-bold tracking-tight text-[var(--ink-primary)]">Paid Premium</h2>
                  <span className="font-display text-2xl font-bold vossan-tabular text-[var(--ink-primary)]">$0.99/mo</span>
                </div>
                <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
                  Full hosted Sync, Leaderboard, and Community with zero advertising. Billed monthly via Stripe.
                </p>
              </div>

              <ul className="space-y-2 pt-3 border-t border-[var(--endfield-hairline)] text-xs text-[var(--ink-secondary)]">
                {PAID_PREMIUM_FEATURES.map((item) => (
                  <li key={item} className="flex items-start gap-2">
                    <Lock className="w-3.5 h-3.5 text-[var(--highlight-primary)] shrink-0 mt-0.5" />
                    <span className="leading-snug">{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="pt-3 border-t border-[var(--endfield-hairline)] space-y-2">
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
        <section className="space-y-4">
          <div className="flex items-start gap-3 max-w-4xl">
            <KeyRound className="w-4 h-4 text-[var(--endfield-accent)] shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h2 className="font-display text-sm font-semibold text-[var(--ink-primary)]">
                How Vossan AI Plans Relate to Your AI Provider API Keys
              </h2>
              <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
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

          <div className="pt-4 border-t border-[var(--endfield-hairline)] grid grid-cols-1 sm:grid-cols-2 gap-6 text-xs text-[var(--ink-secondary)]">
            <div className="space-y-1">
              <p className="font-semibold text-[var(--ink-primary)]">Local Data Safety</p>
              <p className="leading-relaxed">
                Switching between plans never silently deletes your local IndexedDB workspace. You can always export a
                local JSON backup from Data Management.
              </p>
            </div>
            <div className="space-y-1">
              <p className="font-semibold text-[var(--ink-primary)]">Paid Premium Purchase Eligibility (applies once Paid Premium launches)</p>
              <p className="leading-relaxed">
                Before Paid Premium checkout, you confirm that you have reached the age of majority applicable in your
                jurisdiction (or have a parent/guardian complete checkout where required by law). That declaration is
                not proof of age; Stripe handles payment and any verification it requires, and applicable statutory
                rights still apply.
              </p>
            </div>
          </div>
        </section>

        {/* Questions CTA */}
        <div className="pt-4 border-t border-[var(--endfield-hairline)] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <p className="text-xs text-[var(--ink-secondary)]">
            Have a question about Plans or how local-first storage works?
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Link to="/privacy"><Button variant="ghost" size="sm">Privacy &amp; Data Flows</Button></Link>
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
