import React, { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Brain,
  CalendarDays,
  Check,
  ChevronDown,
  Dumbbell,
  Lock,
  Repeat,
  ScanLine,
  Shield,
  Target,
  Timer,
  Wind,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useReducedMotionSafe } from '../design-system/motion';
import { FAQ_ITEMS } from './faqData';
import { EXTRA_SYSTEMS, FEATURE_MODULES, type FeatureIconKey } from './featuresData';
import { LaunchCta, Reveal, RevealItem, SectionTitle } from './MarketingChrome';
import { GITHUB_URL, LICENSE_NAME, MARKETING_FLAGS } from './marketingConfig';
import { useMarketingServices } from './MarketingServicesContext';
import { PLAN_SUMMARY } from './pricingData';
import { Counter } from './WelcomeHeroParts';

export const FEATURE_ICONS: Record<FeatureIconKey, React.ComponentType<{ className?: string }>> = {
  coach: Brain,
  habits: Repeat,
  goals: Target,
  planner: CalendarDays,
  focus: Timer,
  workouts: Dumbbell,
  nutrition: ScanLine,
  breathing: Wind,
};

const MODULE_ACCENTS: Record<FeatureIconKey, string> = {
  habits: 'var(--obs-emerald)',
  coach: 'var(--obs-cyan)',
  goals: 'var(--obs-cyan)',
  planner: 'var(--obs-signal)',
  focus: 'var(--obs-cyan)',
  workouts: 'var(--obs-signal)',
  nutrition: 'var(--obs-emerald)',
  breathing: 'var(--obs-cyan)',
};

const sectionWrap = 'relative max-w-7xl mx-auto px-4 sm:px-6 py-16 sm:py-22 scroll-mt-16';

/* -------------------------------------------------------------------------- */
/* 2. Modules Grid — Unified De-Boxed Cut-Obsidian Tonal Surfaces             */
/* -------------------------------------------------------------------------- */
export const ModulesSection: React.FC = () => (
  <section id="modules" aria-labelledby="modules-title" className={sectionWrap}>
    <SectionTitle
      kicker="MODULES"
      id="modules-title"
      title="Eight tools, one workspace"
      sub="Track habits, plan your day, run focus blocks, and log workouts in one place."
    />
    <Reveal as="ul" className="mt-9 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-px bg-[var(--obs-hairline)]">
      {FEATURE_MODULES.map((m) => {
        const Icon = FEATURE_ICONS[m.icon];
        const accent = MODULE_ACCENTS[m.icon];
        return (
          <RevealItem as="li" key={m.slug} className="bg-[var(--obs-plate)]">
            <Link
              to={`/features/${m.slug}`}
              className="group relative h-full p-6 flex flex-col justify-between gap-5 transition-colors hover:bg-[var(--obs-plate-elev)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--obs-cyan)]"
            >
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-0 inset-x-0 h-[2px] opacity-65 group-hover:opacity-100 transition-opacity"
                style={{ backgroundColor: accent }}
              />
              <div className="space-y-3">
                <span
                  className="inline-flex items-center justify-center w-9 h-9 bg-[var(--obs-plate-recess)]"
                  style={{ color: accent }}
                >
                  <Icon className="w-4 h-4" />
                </span>
                <h3 className="font-display text-base font-bold text-[var(--obs-ink)]">
                  {m.name}
                </h3>
                <p className="text-sm leading-relaxed text-[var(--obs-ink-2)]">{m.tagline}</p>
              </div>
              <span
                className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.1em] font-semibold"
                style={{ color: accent }}
              >
                <span>Explore</span>
                <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-1" aria-hidden="true" />
              </span>
            </Link>
          </RevealItem>
        );
      })}
    </Reveal>
    <div className="mt-5 pt-4 border-t border-[var(--obs-hairline)] flex flex-wrap items-center gap-x-5 gap-y-2">
      <span className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.14em] text-[var(--obs-ink-muted)]">
        Also included
      </span>
      {EXTRA_SYSTEMS.map((s) => (
        <span key={s} className="text-xs font-medium text-[var(--obs-ink-2)]">
          {s}
        </span>
      ))}
    </div>
  </section>
);

/* -------------------------------------------------------------------------- */
/* 3. Privacy Architecture (Technical Details On Demand)                      */
/* -------------------------------------------------------------------------- */
export const PrivacySection: React.FC = () => {
  const reducedMotion = useReducedMotionSafe();
  const [mode, setMode] = useState<'local' | 'e2ee'>('local');
  const toggleId = useId();

  return (
    <section id="privacy" aria-labelledby="privacy-title" className={sectionWrap}>
      <SectionTitle
        kicker="PRIVACY"
        id="privacy-title"
        title="Private by architecture"
        sub="Local-only is the default. Optional encrypted sync is always your choice."
      />
      <div className="mt-9 grid gap-10 lg:grid-cols-[1.4fr_1fr] items-center">
        <div className="obsidian-plane p-5 sm:p-7 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[var(--obs-hairline)]">
            <div className="inline-flex bg-[var(--obs-plate-recess)] p-1 gap-1" role="group" aria-label="Privacy mode">
              {(['local', 'e2ee'] as const).map((m) => {
                const active = mode === m;
                return (
                  <button
                    key={m}
                    type="button"
                    data-testid={`privacy-mode-${m}`}
                    aria-pressed={active}
                    onClick={() => setMode(m)}
                    className={`relative min-h-[36px] px-3.5 font-mono text-[11px] uppercase tracking-[0.1em] cursor-pointer transition-colors ${
                      active ? 'text-[var(--obs-anchor-ink)] font-bold' : 'text-[var(--obs-ink-2)] hover:text-[var(--obs-ink)]'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId={`${toggleId}-privacy-pill`}
                        className="absolute inset-0 bg-[var(--obs-anchor-bg)] z-0"
                        transition={reducedMotion ? { duration: 0 } : { duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                        aria-hidden="true"
                      />
                    )}
                    <span className="relative z-10">
                      {m === 'local' ? 'Local-Only (Default)' : 'Optional E2EE Sync'}
                    </span>
                  </button>
                );
              })}
            </div>
            <span
              data-testid="privacy-mode-status"
              className="font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] text-[var(--obs-emerald)]"
            >
              {mode === 'local' ? '0 bytes uploaded' : 'AES-256-GCM active'}
            </span>
          </div>

          <div className="obsidian-recess p-3">
            <svg viewBox="0 0 600 280" className="w-full h-auto" role="img" aria-labelledby="privacy-diagram-desc">
              <desc id="privacy-diagram-desc">
                Data flow diagram comparing Local-Only mode (0 bytes uploaded, direct BYOK AI link) and Optional E2EE Sync (AES-256-GCM encrypted tunnel).
              </desc>
              <path d="M210 128 L110 128 L110 88" fill="none" stroke="var(--obs-cyan)" strokeWidth="2" strokeOpacity="0.65" />
              <path
                d="M390 160 L495 160 L495 200"
                fill="none"
                stroke={mode === 'e2ee' ? 'var(--obs-emerald)' : 'var(--obs-hairline-strong)'}
                strokeWidth={mode === 'e2ee' ? '2.2' : '1.4'}
                strokeDasharray={mode === 'e2ee' ? undefined : '4 6'}
              />
              <g fontFamily="var(--font-mono)" fontSize="11" letterSpacing="1.2">
                <rect x="210" y="100" width="180" height="82" fill="var(--obs-plate)" stroke="var(--obs-cyan)" strokeWidth="1.6" />
                <text x="300" y="135" textAnchor="middle" fill="var(--obs-ink)" fontWeight="700">YOUR DEVICE</text>
                <text x="300" y="156" textAnchor="middle" fill="var(--obs-cyan)" fontSize="10">Local IndexedDB</text>

                <rect x="20" y="20" width="172" height="68" fill="var(--obs-plate)" stroke="var(--obs-hairline-strong)" strokeWidth="1.4" />
                <text x="106" y="49" textAnchor="middle" fill="var(--obs-ink)" fontWeight="600">YOUR AI PROVIDER</text>
                <text x="106" y="68" textAnchor="middle" fill="var(--obs-ink-muted)" fontSize="9.5">Direct · BYOK</text>

                <rect
                  x="408"
                  y="200"
                  width="172"
                  height="68"
                  fill="var(--obs-plate)"
                  stroke={mode === 'e2ee' ? 'var(--obs-emerald)' : 'var(--obs-hairline-strong)'}
                  strokeWidth="1.4"
                  strokeDasharray={mode === 'e2ee' ? undefined : '5 4'}
                  opacity={mode === 'e2ee' ? 1 : 0.62}
                />
                <text x="494" y="229" textAnchor="middle" fill="var(--obs-ink)" fontWeight="600">CLOUDFLARE E2EE</text>
                <text x="494" y="248" textAnchor="middle" fill={mode === 'e2ee' ? 'var(--obs-emerald)' : 'var(--obs-ink-muted)'} fontSize="9.5">
                  {mode === 'e2ee' ? 'Ciphertext only' : 'Disconnected'}
                </text>

                <rect x="408" y="20" width="172" height="60" fill="none" stroke="var(--obs-hairline-strong)" strokeDasharray="3 4" />
                <text x="494" y="45" textAnchor="middle" fontSize="10" fill="var(--obs-ink-2)">VOSSAN SERVERS</text>
                <text x="494" y="63" textAnchor="middle" fontSize="9.5" fill="var(--obs-signal)">Zero key access</text>
              </g>
            </svg>
          </div>
        </div>

        <ul className="divide-y divide-[var(--obs-hairline)]">
          {[
            {
              icon: Lock,
              color: 'var(--obs-cyan)',
              title: 'Stored on your device',
              text: 'Your habits, tasks, and notes live in local browser storage (IndexedDB) with no account required.',
            },
            {
              icon: Brain,
              color: 'var(--obs-signal)',
              title: 'Direct AI connection',
              text: 'Your API key stays in your browser and talks directly to the AI provider you choose.',
            },
            {
              icon: Shield,
              color: 'var(--obs-emerald)',
              title: 'Opt-in encrypted sync',
              text: 'If you enable cloud sync, sensitive entries are encrypted with AES-256-GCM before leaving your device.',
            },
          ].map(({ icon: Icon, color, title, text }) => (
            <li key={title} className="py-5 first:pt-0 last:pb-0 flex gap-4 items-start">
              <span
                className="w-9 h-9 bg-[var(--obs-plate-elev)] shrink-0 inline-flex items-center justify-center mt-0.5"
                style={{ color }}
              >
                <Icon className="w-4 h-4" aria-hidden="true" />
              </span>
              <div className="min-w-0 space-y-1">
                <h3 className="font-display text-base font-bold text-[var(--obs-ink)]">{title}</h3>
                <p className="text-sm leading-relaxed text-[var(--obs-ink-2)]">{text}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
};

/* -------------------------------------------------------------------------- */
/* 4. How It Works — Open Hairline-Separated 3-Column Rhythm                  */
/* -------------------------------------------------------------------------- */
const STEPS = [
  { n: '01', title: 'Set up in 2 minutes', text: 'A short guided setup captures your goals, habits, and daily schedule.' },
  { n: '02', title: 'Your workspace assembles itself', text: 'Vossan organizes your habits, tasks, and focus blocks into one clean deck.' },
  { n: '03', title: 'Build momentum daily', text: 'Check off tasks, finish focus blocks, and watch your streaks and level grow.' },
] as const;

export const HowItWorksSection: React.FC = () => (
  <section id="how" aria-labelledby="how-title" className={sectionWrap}>
    <SectionTitle kicker="HOW IT WORKS" id="how-title" title="Ready in two minutes" />
    <Reveal as="ul" className="mt-9 grid gap-8 md:grid-cols-3 border-t border-[var(--obs-hairline)] pt-8">
      {STEPS.map((s) => (
        <RevealItem as="li" key={s.n} className="space-y-3">
          <span className="font-mono text-xs font-bold tracking-[0.16em] text-[var(--obs-cyan)]">
            {s.n}
          </span>
          <h3 className="font-display text-lg font-bold text-[var(--obs-ink)]">{s.title}</h3>
          <p className="text-sm leading-relaxed text-[var(--obs-ink-2)]">{s.text}</p>
        </RevealItem>
      ))}
    </Reveal>
  </section>
);

/* -------------------------------------------------------------------------- */
/* 5. Open Source Proof — Single Monolithic Tonal Strip                       */
/* -------------------------------------------------------------------------- */
export interface Testimonial {
  quote: string;
  name: string;
  role?: string;
}
export const TESTIMONIALS: readonly Testimonial[] = [];

export const SocialProofSection: React.FC = () => (
  <section id="proof" aria-labelledby="proof-title" className={sectionWrap}>
    <SectionTitle kicker="OPEN SOURCE" id="proof-title" title="Built in the open, verified by tests" />
    <div className="mt-8 obsidian-plane grid sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[var(--obs-hairline)]">
      <div className="p-6 sm:p-7 space-y-1.5">
        <p className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-[var(--obs-ink-muted)]">Verification</p>
        <p className="font-display text-4xl font-bold tabular-nums text-[var(--obs-ink)]">
          <Counter to={70} suffix="+" />
        </p>
        <p className="text-sm text-[var(--obs-ink-2)]">automated test suites</p>
      </div>
      <div className="p-6 sm:p-7 space-y-1.5">
        <p className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-[var(--obs-ink-muted)]">Local Core</p>
        <p className="font-display text-4xl font-bold tabular-nums text-[var(--obs-emerald)]">
          <Counter to={0} prefix="$" />
        </p>
        <p className="text-sm text-[var(--obs-ink-2)]">to run locally, forever</p>
      </div>
      <a
        href={GITHUB_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="group p-6 sm:p-7 space-y-1.5 block hover:bg-[var(--obs-plate-elev)] transition-colors"
      >
        <p className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-[var(--obs-ink-muted)]">License</p>
        <p className="font-display text-3xl font-bold text-[var(--obs-ink)] inline-flex items-center gap-2">
          <span>Open source</span>
          <ArrowRight className="w-5 h-5 text-[var(--obs-cyan)] transition-transform group-hover:translate-x-1" aria-hidden="true" />
        </p>
        <p className="text-sm text-[var(--obs-ink-2)]">{LICENSE_NAME} · inspect on GitHub</p>
      </a>
    </div>
    {TESTIMONIALS.length > 0 && (
      <ul className="mt-8 grid gap-4 md:grid-cols-3" data-testid="testimonials">
        {TESTIMONIALS.map((t) => (
          <li key={t.name}>
            <div className="obsidian-plane p-6 h-full">
              <blockquote className="text-base text-[var(--obs-ink)]">“{t.quote}”</blockquote>
              <p className="mt-3 font-mono text-xs text-[var(--obs-ink-muted)]">
                {t.name}
                {t.role ? ` · ${t.role}` : ''}
              </p>
            </div>
          </li>
        ))}
      </ul>
    )}
  </section>
);

/* -------------------------------------------------------------------------- */
/* 6. Pricing Teaser — Unified De-Boxed Tonal Columns                         */
/* -------------------------------------------------------------------------- */
const PLAN_BULLETS: Record<string, readonly string[]> = {
  free: [
    'All 8 modules stored locally on your device',
    'Bring your own AI key directly in your browser',
    'Zero ads, zero account, Apache-2.0',
  ],
  'free-premium': [
    'Optional multi-device cloud sync',
    'Encrypted reflections and AI coach history',
    'Leaderboard and Community (non-personalized ads)',
  ],
  'paid-premium': [
    'Everything in Free Premium sync and encryption',
    'Zero advertising and zero ad scripts',
    'Cancel anytime via Stripe',
  ],
};

export const PricingTeaserSection: React.FC = () => (
  <section id="pricing" aria-labelledby="pricing-teaser-title" className={sectionWrap}>
    <SectionTitle
      kicker="PRICING"
      id="pricing-teaser-title"
      title="Free where it matters"
      sub="Local is free forever. Hosted extras are optional."
    />
    <div className="mt-9 grid gap-px md:grid-cols-3 bg-[var(--obs-hairline)]">
      {PLAN_SUMMARY.map((p, i) => {
        const isFlagship = i === 0;
        const bullets = PLAN_BULLETS[p.id] ?? [];
        return (
          <div
            key={p.id}
            className={`relative p-6 sm:p-7 flex flex-col justify-between gap-5 ${
              isFlagship ? 'bg-[var(--obs-plate-elev)]' : 'bg-[var(--obs-plate)]'
            }`}
          >
            {isFlagship && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-0 inset-x-0 h-[2px]"
                style={{
                  background: 'linear-gradient(90deg, var(--obs-signal) 0%, var(--obs-cyan) 78%, transparent 100%)',
                }}
              />
            )}
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`font-mono text-[10.5px] font-semibold uppercase tracking-[0.14em] ${
                    isFlagship ? 'text-[var(--obs-cyan)]' : 'text-[var(--obs-ink-muted)]'
                  }`}
                >
                  {p.tag}
                </span>
                {isFlagship && <span className="obsidian-anchor-tag">DEFAULT</span>}
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="font-display text-xl font-bold text-[var(--obs-ink)]">{p.name}</h3>
                <span className="font-display text-2xl font-bold tabular-nums text-[var(--obs-ink)]">{p.price}</span>
              </div>
              <p className="text-sm leading-relaxed text-[var(--obs-ink-2)]">{p.blurb}</p>
              <ul className="space-y-2.5 pt-4 border-t border-[var(--obs-hairline)]">
                {bullets.map((b) => (
                  <li key={b} className="flex items-start gap-2 text-xs leading-relaxed text-[var(--obs-ink-2)]">
                    <Check
                      className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                        isFlagship ? 'text-[var(--obs-cyan)]' : 'text-[var(--obs-emerald)]'
                      }`}
                      aria-hidden="true"
                    />
                    <span>{b}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        );
      })}
    </div>
    <div className="mt-5">
      <Link
        to="/pricing"
        className="inline-flex items-center gap-2 font-mono text-xs uppercase tracking-[0.12em] font-semibold text-[var(--obs-cyan)] hover:underline"
      >
        <span>Compare all plans</span>
        <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
      </Link>
    </div>
  </section>
);

/* -------------------------------------------------------------------------- */
/* 7. FAQ — Clean Hairline Accordions                                         */
/* -------------------------------------------------------------------------- */
export const FaqSection: React.FC = () => {
  const [open, setOpen] = useState<string | null>(FAQ_ITEMS[0]?.id ?? null);
  const baseId = useId();
  return (
    <section id="faq" aria-labelledby="faq-title" className={sectionWrap}>
      <SectionTitle kicker="FAQ" id="faq-title" title="Questions, answered" />
      <div className="mt-8 max-w-3xl divide-y divide-[var(--obs-hairline)] border-y border-[var(--obs-hairline)]">
        {FAQ_ITEMS.map((item, idx) => {
          const expanded = open === item.id;
          return (
            <div key={item.id} className="relative">
              <h3>
                <button
                  type="button"
                  aria-expanded={expanded}
                  aria-controls={`${baseId}-${item.id}`}
                  id={`${baseId}-${item.id}-btn`}
                  onClick={() => setOpen(expanded ? null : item.id)}
                  className="w-full min-h-[56px] py-4 flex items-center justify-between gap-4 text-left text-base font-semibold text-[var(--obs-ink)] hover:text-[var(--obs-cyan)] cursor-pointer transition-colors"
                >
                  <span className="inline-flex items-baseline gap-3 min-w-0">
                    <span className="font-mono text-[11px] font-semibold text-[var(--obs-ink-muted)] shrink-0">
                      0{idx + 1}
                    </span>
                    <span>{item.question}</span>
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 shrink-0 text-[var(--obs-cyan)] transition-transform ${expanded ? 'rotate-180' : ''}`}
                    aria-hidden="true"
                  />
                </button>
              </h3>
              <div
                id={`${baseId}-${item.id}`}
                role="region"
                aria-labelledby={`${baseId}-${item.id}-btn`}
                hidden={!expanded}
                className="pb-4 pl-7 pr-4 text-sm sm:text-base leading-relaxed text-[var(--obs-ink-2)]"
              >
                {item.answer}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};

/* -------------------------------------------------------------------------- */
/* 8. Final CTA Band — Unified Cut-Obsidian Monolithic Plane                  */
/* -------------------------------------------------------------------------- */
const WaitlistForm: React.FC = () => {
  const { getWaitlistTurnstileToken } = useMarketingServices();
  const [email, setEmail] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'done' | 'error'>('idle');
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setState('sending');
    try {
      const csrfResponse = await fetch('/api/waitlist', { credentials: 'same-origin' });
      const csrfToken = csrfResponse.headers.get('x-meridian-csrf-token');
      if (!csrfResponse.ok || !csrfToken) throw new Error('CSRF token unavailable');
      const turnstileToken = await getWaitlistTurnstileToken();
      if (!turnstileToken) throw new Error('Human verification is required');
      const res = await fetch('/api/waitlist', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-meridian-csrf-token': csrfToken,
          'x-meridian-turnstile-token': turnstileToken,
        },
        credentials: 'same-origin',
        body: JSON.stringify({ email, turnstileToken }),
      });
      setState(res.ok ? 'done' : 'error');
    } catch {
      setState('error');
    }
  };
  if (state === 'done')
    return (
      <p className="text-sm text-[var(--obs-emerald)]" role="status">
        Check your inbox to confirm.
      </p>
    );
  return (
    <form onSubmit={submit} className="flex flex-col sm:flex-row gap-2 max-w-md" aria-label="Get launch updates">
      <label htmlFor="waitlist-email" className="sr-only">
        Email address
      </label>
      <input
        id="waitlist-email"
        type="email"
        required
        autoComplete="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        placeholder="you@example.com"
        className="flex-1 min-h-[44px] bg-[var(--obs-plate-recess)] border border-[var(--obs-hairline-strong)] px-3 text-base text-[var(--obs-ink)]"
      />
      <button
        type="submit"
        disabled={state === 'sending'}
        className="obsidian-btn-secondary min-h-[44px] px-4 text-xs cursor-pointer"
      >
        Get launch updates
      </button>
      {state === 'error' && (
        <p className="text-sm text-[var(--obs-signal)]" role="alert">
          Could not subscribe right now.
        </p>
      )}
    </form>
  );
};

export const FinalCtaSection: React.FC<{ onLaunch: () => void }> = ({ onLaunch }) => (
  <section aria-labelledby="final-cta-title" className={sectionWrap}>
    <div className="obsidian-plane relative overflow-hidden p-7 sm:p-11">
      <div className="relative z-10 grid gap-6 lg:grid-cols-12 items-center">
        <div className="lg:col-span-7 space-y-3 text-left">
          <span className="obsidian-anchor-tag">GET STARTED</span>
          <h2 id="final-cta-title" className="hud-h2 text-[var(--obs-ink)]">
            Put your life on the HUD.
          </h2>
          <p className="text-base text-[var(--obs-ink-2)] max-w-xl">
            Free, private, and yours. No account needed to start.
          </p>
        </div>
        <div className="lg:col-span-5 flex flex-col items-start lg:items-end gap-4">
          <LaunchCta onLaunch={onLaunch} label="LAUNCH VOSSAN" size="lg" />
          {MARKETING_FLAGS.waitlist && (
            <div className="w-full max-w-md lg:flex lg:justify-end">
              <WaitlistForm />
            </div>
          )}
        </div>
      </div>
    </div>
  </section>
);
