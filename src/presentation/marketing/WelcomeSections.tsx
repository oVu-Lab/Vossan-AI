import React, { Suspense, useId, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Brain,
  CalendarDays,
  Check,
  Dumbbell,
  Lock,
  Plus,
  Repeat,
  ScanLine,
  Shield,
  Target,
  Timer,
  Wind,
} from 'lucide-react';
import { useReducedMotionSafe } from '../design-system/motion';
import { FAQ_ITEMS } from './faqData';
import { EXTRA_SYSTEMS, FEATURE_MODULES, type FeatureIconKey } from './featuresData';
import { LaunchCta, Reveal, RevealItem, SectionTitle } from './MarketingChrome';
import { GITHUB_URL, LICENSE_NAME, MARKETING_FLAGS } from './marketingConfig';
import { useMarketingServices } from './MarketingServicesContext';
import { PLAN_SUMMARY } from './pricingData';
import { Counter } from './WelcomeHeroParts';

const WelcomeLiveDemo = React.lazy(() => import('./WelcomeLiveDemo'));
const ModuleArmamentSchematic = React.lazy(() =>
  import('./WelcomeMechaVisuals').then((m) => ({ default: m.ModuleArmamentSchematic })),
);
const PrivacyVaultSchematic = React.lazy(() =>
  import('./WelcomeMechaVisuals').then((m) => ({ default: m.PrivacyVaultSchematic })),
);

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

const sectionWrap = 'obs-section relative max-w-7xl mx-auto px-4 sm:px-6 scroll-mt-16';

const SchematicSkeleton: React.FC<{ heightClass?: string }> = ({ heightClass = 'min-h-60' }) => (
  <div className={`obs-recessed-well w-full ${heightClass} p-4 flex flex-col justify-between`} aria-hidden="true">
    <div className="h-3 w-36 bg-[var(--obs-hairline)] animate-pulse" />
    <div className="h-28 w-full bg-[var(--obs-hairline)] animate-pulse" />
  </div>
);

/* -------------------------------------------------------------------------- */
/* 1. Lazy-Loaded Armored Smoked-Obsidian Command Console                     */
/* -------------------------------------------------------------------------- */
const DemoSkeleton: React.FC = () => (
  <div className="obs-demo-deck mt-8 w-full flex flex-col" aria-hidden="true">
    <div className="obs-group-pad border-b border-[var(--obs-hairline)] flex items-center justify-between">
      <div className="h-7 w-40 bg-[var(--obs-hairline)] animate-pulse" />
      <div className="h-7 w-56 bg-[var(--obs-hairline)] animate-pulse" />
    </div>
    <div className="obs-console-pad min-h-80 flex flex-col">
      <div className="h-12 w-full bg-[var(--obs-hairline)] animate-pulse" />
      <div className="h-12 w-full bg-[var(--obs-hairline)] animate-pulse" />
      <div className="h-12 w-4/5 bg-[var(--obs-hairline)] animate-pulse" />
    </div>
  </div>
);

export const LiveDemoSection: React.FC<{ onLaunch: () => void }> = ({ onLaunch }) => (
  <section id="demo" aria-labelledby="demo-title" className={sectionWrap}>
    <SectionTitle
      code="01"
      kicker="INTERACTIVE CONSOLE"
      id="demo-title"
      title="Try Vossan right here"
      sub="Check off tasks, launch a focus block, and log daily habits live."
    />
    <Suspense fallback={<DemoSkeleton />}>
      <WelcomeLiveDemo onLaunch={onLaunch} />
    </Suspense>
  </section>
);

/* -------------------------------------------------------------------------- */
/* 2. #modules — Armored Core VI Asymmetric Loadout Rack                      */
/* Left (4 cols): Dense Slotted Hardware Selector Rail (zero fake bars!)      */
/* Right (8 cols): Full-Height Recessed Spec Viewport + Live HUD Schematic    */
/* -------------------------------------------------------------------------- */
export const ModulesSection: React.FC = () => {
  const [activeSlug, setActiveSlug] = useState<string>(FEATURE_MODULES[0]?.slug ?? 'ai-coach');
  const activeModule = FEATURE_MODULES.find((m) => m.slug === activeSlug) ?? FEATURE_MODULES[0]!;
  const ActiveIcon = FEATURE_ICONS[activeModule.icon];

  return (
    <section id="modules" aria-labelledby="modules-title" className={sectionWrap}>
      <SectionTitle
        code="02"
        kicker="SYSTEM MODULES"
        id="modules-title"
        title="Eight modules, one local vault"
        sub="Every check-in, workout, meal, and focus block feeds your daily rhythm without leaving your device."
      />

      <div className="obs-stack-pad mt-8 grid lg:grid-cols-12 items-stretch">
        {/* Left (4 cols): Dense Vertical Slotted Hardware Selector Rail */}
        <Reveal
          as="ul"
          data-testid="modules-grid"
          className="lg:col-span-4 flex lg:flex-col gap-2 overflow-x-auto pb-1 lg:pb-0"
        >
          {FEATURE_MODULES.map((m, idx) => {
            const Icon = FEATURE_ICONS[m.icon];
            const code = String(idx + 1).padStart(2, '0');
            const isActive = m.slug === activeModule.slug;
            return (
              <RevealItem as="li" key={m.slug} className="shrink-0 min-w-[200px] lg:min-w-0">
                <Link
                  to={`/features/${m.slug}`}
                  data-testid={`module-card-${m.slug}`}
                  data-active={isActive ? 'true' : 'false'}
                  onMouseEnter={() => setActiveSlug(m.slug)}
                  onFocus={() => setActiveSlug(m.slug)}
                  className="obs-module-slot group focus-visible:outline-2 focus-visible:outline-[var(--obs-cryo)]"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="font-mono text-[10px] font-bold tracking-[0.14em] text-[var(--obs-accent)] shrink-0">
                        {code}
                      </span>
                      <Icon
                        className={`w-4 h-4 shrink-0 ${isActive ? 'text-[var(--obs-cryo)]' : 'text-[var(--obs-ink-secondary)]'}`}
                        aria-hidden="true"
                      />
                      <span className="font-display text-sm font-bold text-[var(--obs-ink)] truncate">
                        {m.name}
                      </span>
                    </div>
                    <span className="inline-flex items-center gap-1.5 shrink-0">
                      {isActive && (
                        <span
                          aria-hidden="true"
                          className="hidden lg:inline-block h-[2px] w-4 bg-[var(--obs-cryo)]"
                        />
                      )}
                      <ArrowRight
                        className={`w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5 ${
                          isActive ? 'text-[var(--obs-cryo)]' : 'text-[var(--obs-ink-muted)]'
                        }`}
                        aria-hidden="true"
                      />
                    </span>
                  </div>
                </Link>
              </RevealItem>
            );
          })}
        </Reveal>

        {/* Right (8 cols): Full-Height Active Armament Spec Viewport */}
        <div className="lg:col-span-8 flex flex-col">
          <div className="flex items-end justify-between">
            <span className="obs-shoulder-fin obs-fin-offset">
              <span className="obs-index-code">{activeModule.code}</span>
              <span>ARMAMENT SPECIFICATION</span>
            </span>
            <span className="hidden sm:inline-block font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--obs-ink-muted)] pb-1.5">
              SELECT ANY SLOT TO INSPECT
            </span>
          </div>

          <div
            data-testid="modules-active-bay"
            data-active-module={activeModule.slug}
            className="obs-chassis-wrap obs-plate-lead flex-1"
          >
            <div className="obs-chassis-bevel obs-pointer-reactive">
              <div className="obs-chassis-face obs-panel-pad sm:p-8 flex flex-col justify-between gap-6">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="obs-recessed-well inline-flex h-11 w-11 items-center justify-center shrink-0">
                      <ActiveIcon className="w-5 h-5 text-[var(--obs-accent)]" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <h3
                        data-testid="modules-active-title"
                        className="font-display text-xl sm:text-2xl font-bold text-[var(--obs-ink)] truncate"
                      >
                        {activeModule.name}
                      </h3>
                      <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--obs-accent)]">
                        {activeModule.tagline}
                      </p>
                    </div>
                  </div>
                  <Link
                    to={`/features/${activeModule.slug}`}
                    data-testid="modules-active-spec-link"
                    className="obs-cta-sm obs-stack-tight inline-flex items-center min-h-[40px] px-5 font-mono text-xs font-bold uppercase tracking-[0.12em] shrink-0"
                  >
                    <span>OPEN SPEC</span>
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </Link>
                </div>

                {/* Live Z=-1 Recessed Hardware Telemetry Viewport */}
                <Suspense fallback={<SchematicSkeleton />}>
                  <ModuleArmamentSchematic icon={activeModule.icon} code={activeModule.code} />
                </Suspense>

                <div className="grid sm:grid-cols-2 gap-4 pt-4 border-t border-[var(--obs-hairline)]">
                  <p className="text-sm leading-relaxed text-[var(--obs-ink-secondary)]">
                    {activeModule.summary}
                  </p>
                  <ul className="obs-stack-tight flex flex-col">
                    {activeModule.highlights.slice(0, 2).map((h) => (
                      <li key={h} className="obs-stack-tight flex items-start text-xs leading-relaxed text-[var(--obs-ink-secondary)]">
                        <span aria-hidden="true" className="mt-1.5 h-1.5 w-1.5 shrink-0 bg-[var(--obs-cryo)]" />
                        <span>{h}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="obs-stack-group mt-6 pt-4 border-t border-[var(--obs-hairline)] flex flex-wrap items-center">
        <span className="font-mono text-xs font-semibold uppercase tracking-[0.12em] text-[var(--obs-ink-muted)]">
          Also built in:
        </span>
        {EXTRA_SYSTEMS.map((s) => (
          <span key={s} className="font-mono text-xs text-[var(--obs-ink-secondary)]">
            {s}
          </span>
        ))}
      </div>
    </section>
  );
};

/* -------------------------------------------------------------------------- */
/* 3. #privacy — Split-Screen Physical Bulkhead Architecture                  */
/* -------------------------------------------------------------------------- */
const PRIVACY_CHANNELS = [
  {
    code: 'CH-01',
    icon: Lock,
    color: 'var(--obs-cryo)',
    title: 'Local vault',
    text: 'Everything is stored in IndexedDB on your device. No account required.',
  },
  {
    code: 'CH-02',
    icon: Brain,
    color: 'var(--obs-cobalt)',
    title: 'Direct AI link',
    text: 'Browser-direct by default — your API key stays in your browser in default mode.',
  },
  {
    code: 'CH-03',
    icon: Shield,
    color: 'var(--obs-emerald)',
    title: 'Encrypted sync, opt-in',
    text: 'Premium sync encrypts sensitive categories with AES-256-GCM before upload.',
  },
] as const;

export const PrivacySection: React.FC = () => {
  const reducedMotion = useReducedMotionSafe();
  const [mode, setMode] = useState<'local' | 'e2ee'>('local');

  return (
    <section id="privacy" aria-labelledby="privacy-title" className={sectionWrap}>
      <SectionTitle
        code="03"
        kicker="PRIVACY ARCHITECTURE"
        id="privacy-title"
        title="Privacy is the architecture"
        sub="Local-only is the permanent default; end-to-end encrypted sync is opt-in."
      />
      <div className="obs-stack-pad mt-8 grid lg:grid-cols-12 items-stretch">
        {/* Left (8 cols): Physical Bulkhead Air-Gap Schematic */}
        <div className="lg:col-span-8 flex flex-col">
          <span className="obs-shoulder-fin obs-fin-offset self-start">
            <span className="obs-index-code">BULKHEAD</span>
            <span>AIR-GAP ISOLATION TOPOLOGY</span>
          </span>
          <div className="obs-chassis-wrap flex-1">
            <div className="obs-chassis-bevel obs-pointer-reactive">
              <div className="obs-chassis-face obs-panel-pad flex flex-col justify-between">
                <div className="obs-stack-group flex flex-wrap items-center justify-between pb-4 border-b border-[var(--obs-hairline)]">
                  <div className="obs-stack-tight inline-flex items-center" role="group" aria-label="Privacy architecture mode">
                    <button
                      type="button"
                      data-testid="privacy-mode-local"
                      aria-pressed={mode === 'local'}
                      onClick={() => setMode('local')}
                      className="obs-mode-btn font-mono text-xs font-semibold uppercase tracking-[0.1em] cursor-pointer"
                    >
                      <span
                        aria-hidden="true"
                        className="h-2 w-2"
                        style={{
                          backgroundColor: mode === 'local' ? '#38BDF8' : 'var(--obs-rim-muted)',
                          boxShadow: mode === 'local' ? '0 0 8px #38BDF8' : 'none',
                        }}
                      />
                      <span>Local-Only</span>
                    </button>
                    <button
                      type="button"
                      data-testid="privacy-mode-e2ee"
                      data-tone="emerald"
                      aria-pressed={mode === 'e2ee'}
                      onClick={() => setMode('e2ee')}
                      className="obs-mode-btn font-mono text-xs font-semibold uppercase tracking-[0.1em] cursor-pointer"
                    >
                      <span
                        aria-hidden="true"
                        className="h-2 w-2"
                        style={{
                          backgroundColor: mode === 'e2ee' ? '#00E599' : 'var(--obs-rim-muted)',
                          boxShadow: mode === 'e2ee' ? '0 0 8px #00E599' : 'none',
                        }}
                      />
                      <span>Optional E2EE</span>
                    </button>
                  </div>
                  <span
                    data-testid="privacy-mode-status"
                    className="font-mono text-xs font-bold uppercase tracking-[0.12em] text-[var(--obs-emerald)]"
                  >
                    {mode === 'local' ? '0 bytes uploaded' : 'AES-256-GCM active'}
                  </span>
                </div>

                <div className="pt-2">
                  <Suspense fallback={<SchematicSkeleton heightClass="min-h-64" />}>
                    <PrivacyVaultSchematic mode={mode} reducedMotion={reducedMotion} />
                  </Suspense>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right (4 cols): Unified Recessed Vertical Diagnostic Bus (Z=-1) */}
        <div className="lg:col-span-4 lg:pt-7 flex flex-col">
          <div className="obs-recessed-well flex-1 p-5 flex flex-col justify-between">
            <div className="flex items-center justify-between pb-3 border-b border-[var(--obs-hairline)]">
              <span className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--obs-accent)]">
                DIAGNOSTIC BUS
              </span>
              <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--obs-ink-muted)]">
                3 GUARANTEES
              </span>
            </div>
            <ul className="divide-y divide-[var(--obs-hairline)] flex-1 flex flex-col justify-around">
              {PRIVACY_CHANNELS.map(({ code, icon: Icon, color, title, text }) => (
                <li key={title} className="py-4 first:pt-3 last:pb-1 flex items-start gap-3.5">
                  <div className="flex flex-col items-center gap-1 pt-0.5 shrink-0">
                    <Icon className="w-4 h-4" style={{ color }} aria-hidden="true" />
                    <span className="font-mono text-[9px] font-bold text-[var(--obs-ink-muted)]">
                      {code}
                    </span>
                  </div>
                  <div className="min-w-0 flex flex-col gap-1">
                    <h3 className="font-display text-sm font-bold uppercase tracking-wide text-[var(--obs-ink)]">
                      {title}
                    </h3>
                    <p className="text-xs sm:text-sm leading-relaxed text-[var(--obs-ink-secondary)]">{text}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
};

/* -------------------------------------------------------------------------- */
/* 4. #how — Horizontal Stepped Boot-Sequence Track (ZERO identical boxes!)   */
/* -------------------------------------------------------------------------- */
const STEPS = [
  { n: '01', time: 'T+00:00', stage: 'CALIBRATE', title: 'Calibrate in 2 minutes', text: 'A short guided conversation captures your goals, habits, and routine.' },
  { n: '02', time: 'T+01:15', stage: 'ASSEMBLE', title: 'Your HUD assembles itself', text: 'Vossan builds your habits, missions, and daily plan into one workspace.' },
  { n: '03', time: 'T+02:00', stage: 'COMPOUND', title: 'Level up daily', text: 'Log progress, run focus sessions, and earn XP as your routine compounds.' },
] as const;

export const HowItWorksSection: React.FC = () => (
  <section id="how" aria-labelledby="how-title" className={sectionWrap}>
    <SectionTitle code="04" kicker="HOW IT WORKS" id="how-title" title="From zero to calibrated in two minutes" />

    <div className="mt-8 relative">
      {/* Open-Air Horizontal Boot-Sequence Signal Bus */}
      <div aria-hidden="true" className="hidden md:flex items-center absolute left-6 right-6 top-6 z-0">
        <span className="obs-bus-line w-full" />
      </div>

      <Reveal as="ul" className="relative z-10 grid md:grid-cols-3 gap-6">
        {STEPS.map((s, idx) => (
          <RevealItem as="li" key={s.n} className="flex flex-col gap-3">
            {/* Bus Node Header sitting directly on the horizontal trace */}
            <div className="flex items-center gap-3">
              <span
                className="inline-flex h-12 w-12 items-center justify-center font-mono text-sm font-extrabold border shrink-0"
                style={{
                  background: idx === 2 ? '#1D6BFF' : 'var(--obs-slab-top)',
                  borderColor: idx === 2 ? '#38BDF8' : 'var(--obs-cobalt)',
                  color: idx === 2 ? '#F4FAFF' : 'var(--obs-ink)',
                }}
              >
                {s.n}
              </span>
              <span className="obs-index-blade font-mono text-[10px] font-bold uppercase tracking-[0.14em]">
                <span className="obs-index-code">{s.time}</span>
                <span>{s.stage}</span>
              </span>
            </div>

            {/* Solid Machined Phase Bay (crisp matte ceramic in Light, deep obsidian in Dark) */}
            <div className={`obs-chassis-wrap flex-1 ${idx === 2 ? 'obs-plate-lead' : ''}`}>
              <div className="obs-chassis-bevel obs-pointer-reactive">
                <div className="obs-chassis-face p-5 flex flex-col gap-2">
                  <h3 className="font-display text-base sm:text-lg font-bold text-[var(--obs-ink)]">
                    {s.title}
                  </h3>
                  <p className="text-sm leading-relaxed text-[var(--obs-ink-secondary)]">
                    {s.text}
                  </p>
                </div>
              </div>
            </div>
          </RevealItem>
        ))}
      </Reveal>
    </div>
  </section>
);

/* -------------------------------------------------------------------------- */
/* 5. #proof — Flush-Aligned Telemetry Deck & Docked Security Strip           */
/* -------------------------------------------------------------------------- */
export interface Testimonial {
  quote: string;
  name: string;
  role?: string;
}
export const TESTIMONIALS: readonly Testimonial[] = [];

export const SocialProofSection: React.FC = () => (
  <section id="proof" aria-labelledby="proof-title" className={sectionWrap}>
    <SectionTitle code="05" kicker="OPEN SOURCE" id="proof-title" title="Built in the open, verified by automated tests" />

    <div className="mt-8">
      <span aria-hidden="true" className="obs-shoulder-fin obs-fin-offset">
        <span className="obs-index-code">AUDIT</span>
        <span>OPEN-SOURCE TELEMETRY</span>
      </span>
      <div className="obs-chassis-wrap">
        <div className="obs-chassis-bevel obs-pointer-reactive">
          <div className="obs-chassis-face flex flex-col">
            <div className="p-4 sm:p-6 grid sm:grid-cols-3 gap-4">
              <div className="obs-recessed-well p-5 flex flex-col gap-1.5">
                <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--obs-ink-muted)]">
                  Automated Verification
                </p>
                <p className="font-display text-4xl sm:text-5xl font-extrabold tabular-nums tracking-tight text-[var(--obs-ink)]">
                  <Counter to={70} suffix="+" />
                </p>
                <p className="text-xs sm:text-sm text-[var(--obs-ink-secondary)]">automated test suites</p>
              </div>
              <div className="obs-recessed-well p-5 flex flex-col gap-1.5">
                <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--obs-ink-muted)]">
                  Local-First Core
                </p>
                <p className="font-display text-4xl sm:text-5xl font-extrabold tabular-nums tracking-tight text-[var(--obs-accent)]">
                  <Counter to={0} prefix="$" />
                </p>
                <p className="text-xs sm:text-sm text-[var(--obs-ink-secondary)]">to run locally, forever</p>
              </div>
              <a
                href={GITHUB_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="obs-recessed-well group p-5 flex flex-col gap-1.5 hover:border-[var(--obs-accent)] transition-colors"
              >
                <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--obs-ink-muted)]">
                  License &amp; Auditability
                </p>
                <p className="obs-stack-tight font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-[var(--obs-ink)] inline-flex items-center">
                  <span>Open source</span>
                  <ArrowRight className="w-5 h-5 text-[var(--obs-accent)] transition-transform group-hover:translate-x-1" aria-hidden="true" />
                </p>
                <p className="text-xs sm:text-sm text-[var(--obs-ink-secondary)]">{LICENSE_NAME} · inspect on GitHub</p>
              </a>
            </div>

            {/* Docked Lower Security Hardening Strip (welded inside chassis, zero floating pills) */}
            <ul
              className="grid grid-cols-2 lg:grid-cols-4 border-t border-[var(--obs-hairline)] bg-[var(--obs-l1)]/60"
              aria-label="Security controls"
            >
              {[
                { code: 'SEC-01', label: 'Strict CSP' },
                { code: 'SEC-02', label: 'AES-256-GCM E2EE' },
                { code: 'SEC-03', label: 'CSRF Enforced' },
                { code: 'SEC-04', label: 'Turnstile Shield' },
              ].map((c) => (
                <li
                  key={c.label}
                  className="px-5 py-3.5 border-r border-b lg:border-b-0 last:border-r-0 border-[var(--obs-hairline)] flex items-center justify-between gap-2 font-mono text-[11px] uppercase tracking-[0.1em]"
                >
                  <span className="inline-flex items-center gap-2 text-[var(--obs-ink)] font-semibold truncate">
                    <Shield className="w-3.5 h-3.5 text-[var(--obs-accent)] shrink-0" aria-hidden="true" />
                    <span className="truncate">{c.label}</span>
                  </span>
                  <span className="text-[10px] font-bold text-[var(--obs-ink-muted)] shrink-0">{c.code}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  </section>
);

/* -------------------------------------------------------------------------- */
/* 6. #pricing — Flagship Local Monolith (with CTA!) vs Subordinated Bays     */
/* -------------------------------------------------------------------------- */
const PLAN_BULLETS: Record<string, readonly string[]> = {
  free: [
    'All 8 workspace modules in local IndexedDB',
    'Bring your own AI key (browser-direct by default)',
    'Zero ads, zero account, Apache-2.0',
  ],
  'free-premium': [
    'Optional multi-device cloud sync',
    'AES-256-GCM encrypted reflections & coach',
    'Leaderboard & Community (non-personalized ads)',
  ],
  'paid-premium': [
    'Everything in Free Premium sync & E2EE',
    'Zero advertising & zero ad scripts loaded',
    'One-click cancel anytime via Stripe',
  ],
};

export const PricingTeaserSection: React.FC<{ onLaunch?: () => void }> = ({ onLaunch }) => {
  const flagship = PLAN_SUMMARY[0];
  const extras = PLAN_SUMMARY.slice(1);

  return (
    <section id="pricing" aria-labelledby="pricing-teaser-title" className={sectionWrap}>
      <SectionTitle
        code="06"
        kicker="TRANSPARENT PRICING"
        id="pricing-teaser-title"
        title="Free where it matters"
        sub="Local is free forever. Hosted extras are optional."
      />

      <div className="obs-stack-pad mt-8 grid lg:grid-cols-12 items-stretch">
        {/* Flagship Elevated Cut-Obsidian Monolith Chassis (7 cols) — ZERO blank void! */}
        {flagship && (
          <div className="lg:col-span-7 flex flex-col">
            <span aria-hidden="true" className="obs-shoulder-fin obs-fin-offset self-start">
              <span className="obs-index-code">CORE</span>
              <span>PERMANENT LOCAL MONOLITH</span>
            </span>
            <div className="obs-chassis-wrap obs-plate-lead flex-1">
              <div className="obs-chassis-bevel obs-pointer-reactive">
                <div className="obs-chassis-face obs-panel-pad sm:p-8 flex flex-col justify-between gap-6">
                  <div className="obs-stack-group flex flex-col">
                    <div className="obs-stack-tight flex items-center justify-between">
                      <span className="font-mono text-xs font-bold uppercase tracking-[0.14em] text-[var(--obs-accent)]">
                        {flagship.tag}
                      </span>
                      <span className="obs-index-blade font-mono text-[10px] font-bold uppercase tracking-[0.14em]">
                        <span className="obs-index-code">CORE</span>
                        <span>DEFAULT</span>
                      </span>
                    </div>

                    <div className="obs-stack-tight flex items-baseline justify-between pt-1">
                      <h3 className="font-display text-2xl sm:text-3xl font-extrabold text-[var(--obs-ink)]">
                        {flagship.name}
                      </h3>
                      <span className="font-display text-4xl font-extrabold tabular-nums text-[var(--obs-ink)]">
                        {flagship.price}
                      </span>
                    </div>

                    <p className="text-sm sm:text-base leading-relaxed text-[var(--obs-ink-secondary)]">
                      {flagship.blurb}
                    </p>

                    <ul className="obs-stack-tight flex flex-col pt-4 border-t border-[var(--obs-hairline)]">
                      {(PLAN_BULLETS[flagship.id] ?? []).map((b) => (
                        <li key={b} className="obs-stack-tight flex items-start text-sm text-[var(--obs-ink-secondary)]">
                          <span className="mt-0.5 inline-flex h-4 w-4 items-center justify-center border border-[var(--obs-cryo)] bg-[var(--obs-l1)] shrink-0">
                            <Check className="w-3 h-3 text-[var(--obs-accent)]" aria-hidden="true" />
                          </span>
                          <span>{b}</span>
                        </li>
                      ))}
                    </ul>

                    {/* 8-Slot Armed Local Module Matrix (eliminates dead void with concrete architecture manifest) */}
                    <div className="obs-recessed-well p-3.5 flex flex-col gap-2">
                      <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--obs-ink-muted)]">
                        INCLUDED LOCAL SUBSYSTEMS (8 / 8 ARMED)
                      </span>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {FEATURE_MODULES.map((mod) => (
                          <span
                            key={mod.slug}
                            className="px-2 py-1.5 bg-[var(--obs-slab-top)] border border-[var(--obs-hairline)] font-mono text-[10px] font-semibold text-[var(--obs-ink)] truncate"
                          >
                            {mod.name.split(' ')[0]}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Recessed Local Core Spec Strip + Primary Hardware Trigger */}
                  <div className="obs-recessed-well p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex flex-col gap-0.5">
                      <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--obs-accent)]">
                        IMMEDIATE DEPLOYMENT
                      </span>
                      <span className="text-xs text-[var(--obs-ink-secondary)]">
                        Boots locally in your browser · zero sign-up required.
                      </span>
                    </div>
                    <LaunchCta
                      onLaunch={onLaunch}
                      label="INITIALIZE LOCAL CORE"
                      size="sm"
                      testId="pricing-local-launch"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Secondary Subordinated Hosted Expansion Rail (5 cols) */}
        <div className="lg:col-span-5 obs-stack-group flex flex-col justify-between lg:pt-7">
          {extras.map((p, idx) => {
            const bullets = PLAN_BULLETS[p.id] ?? [];
            return (
              <div key={p.id} className="obs-chassis-wrap obs-chassis-sub flex-1">
                <div className="obs-chassis-bevel obs-pointer-reactive">
                  <div className="obs-chassis-face obs-panel-pad flex flex-col justify-between gap-4">
                    <div className="obs-stack-tight flex flex-col">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--obs-ink-muted)]">
                          EXP-0{idx + 1} · {p.tag}
                        </span>
                        <span className="font-display text-xl font-bold tabular-nums text-[var(--obs-ink)]">
                          {p.price}
                        </span>
                      </div>
                      <h3 className="font-display text-lg font-bold text-[var(--obs-ink)]">{p.name}</h3>
                      <p className="text-xs leading-relaxed text-[var(--obs-ink-secondary)]">{p.blurb}</p>
                      <ul className="obs-stack-micro flex flex-col pt-3 border-t border-[var(--obs-hairline)]">
                        {bullets.map((b) => (
                          <li key={b} className="obs-stack-tight flex items-start text-xs text-[var(--obs-ink-secondary)]">
                            <span className="mt-0.5 inline-flex h-4 w-4 items-center justify-center border border-[var(--obs-rim-muted)] bg-[var(--obs-l1)] shrink-0">
                              <Check className="w-2.5 h-2.5 text-[var(--obs-accent)]" aria-hidden="true" />
                            </span>
                            <span>{b}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                    <Link
                      to="/pricing"
                      className="font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--obs-accent)] hover:underline inline-flex items-center gap-1.5 self-start"
                    >
                      <span>View {p.name} spec</span>
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};

/* -------------------------------------------------------------------------- */
/* 7. #faq — 12-Col Asymmetric Tactical Split (ZERO right-side wasteland!)    */
/* -------------------------------------------------------------------------- */
export const FaqSection: React.FC = () => {
  const [open, setOpen] = useState<string | null>(FAQ_ITEMS[0]?.id ?? null);
  const baseId = useId();
  return (
    <section id="faq" aria-labelledby="faq-title" className={sectionWrap}>
      <div className="obs-stack-pad grid lg:grid-cols-12 items-start">
        {/* Left (4 cols): Sticky Header + System Diagnostic Summary Panel */}
        <div className="lg:col-span-4 flex flex-col gap-6 lg:sticky lg:top-20">
          <SectionTitle code="07" kicker="FAQ" id="faq-title" title="Questions, answered" />
          <div className="obs-recessed-well overflow-hidden flex flex-col">
            <div className="px-4 py-2.5 bg-[#0A0F1A] text-[#EDF7FF] border-b border-[var(--obs-cobalt)] font-mono text-[10px] font-bold uppercase tracking-[0.16em]">
              SYSTEM DIAGNOSTIC MANUAL
            </div>
            <div className="p-4">
            <dl className="divide-y divide-[var(--obs-hairline)] font-mono text-xs">
              {[
                ['STORAGE', 'Local IndexedDB'],
                ['ACCOUNT', 'None Required'],
                ['AI MODE', 'Browser-Direct BYOK'],
                ['LICENSE', LICENSE_NAME],
              ].map(([k, v]) => (
                <div key={k} className="py-2 flex items-center justify-between gap-2">
                  <dt className="text-[var(--obs-ink-muted)]">{k}</dt>
                  <dd className="font-bold text-[var(--obs-ink)]">{v}</dd>
                </div>
              ))}
            </dl>
            </div>
          </div>
        </div>

        {/* Right (8 cols): Machined Obsidian Accordion Blades */}
        <div className="lg:col-span-8 obs-stack-tight flex flex-col">
          {FAQ_ITEMS.map((item, idx) => {
            const expanded = open === item.id;
            return (
              <div key={item.id} data-open={expanded ? 'true' : 'false'} className="obs-faq-blade">
                <h3>
                  <button
                    type="button"
                    aria-expanded={expanded}
                    aria-controls={`${baseId}-${item.id}`}
                    id={`${baseId}-${item.id}-btn`}
                    onClick={() => setOpen(expanded ? null : item.id)}
                    className="obs-stack-group w-full min-h-14 px-5 py-4 flex items-center justify-between text-left text-base font-semibold text-[var(--obs-ink)] hover:text-[var(--obs-accent)] cursor-pointer transition-colors"
                  >
                    <span className="obs-stack-group inline-flex items-baseline min-w-0">
                      <span className="font-mono text-xs font-bold tracking-[0.14em] text-[var(--obs-accent)] shrink-0">
                        0{idx + 1}
                      </span>
                      <span>{item.question}</span>
                    </span>
                    <span aria-hidden="true" className="obs-actuator shrink-0">
                      <Plus className="w-4 h-4" />
                    </span>
                  </button>
                </h3>
                <div
                  id={`${baseId}-${item.id}`}
                  role="region"
                  aria-labelledby={`${baseId}-${item.id}-btn`}
                  hidden={!expanded}
                  className="obs-faq-answer px-5 sm:pl-12 py-4 text-sm sm:text-base leading-relaxed text-[var(--obs-ink-secondary)]"
                >
                  {item.answer}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};

/* -------------------------------------------------------------------------- */
/* 8. FinalCtaSection — Monumental Armored Launch Gate (Zero double labels!)  */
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
  if (state === 'done') {
    return (
      <p className="text-sm text-[var(--obs-emerald)]" role="status">
        Check your inbox to confirm.
      </p>
    );
  }
  return (
    <form onSubmit={submit} className="obs-stack-tight flex flex-col sm:flex-row max-w-md" aria-label="Get launch updates">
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
        className="flex-1 min-h-[44px] obs-well px-4 text-base text-[var(--obs-ink)]"
      />
      <button
        type="submit"
        disabled={state === 'sending'}
        className="obs-switch min-h-[44px] px-4 text-sm font-semibold cursor-pointer"
      >
        Get launch updates
      </button>
      {state === 'error' && (
        <p className="text-sm text-[#FF5A1F]" role="alert">
          Could not subscribe right now.
        </p>
      )}
    </form>
  );
};

export const FinalCtaSection: React.FC<{ onLaunch: () => void }> = ({ onLaunch }) => (
  <section aria-labelledby="final-cta-title" className={sectionWrap}>
    <div className="obs-chassis-wrap obs-plate-lead">
      <div className="obs-chassis-bevel obs-pointer-reactive">
        <div className="obs-chassis-face relative p-6 sm:p-10 lg:p-12 overflow-hidden">
          <div className="obs-stack-pad relative z-10 grid lg:grid-cols-12 items-center">
            <div className="obs-stack-group lg:col-span-7 flex flex-col text-left">
              <span className="obs-index-blade self-start font-mono text-xs font-bold uppercase tracking-[0.14em]">
                <span className="obs-index-code">08</span>
                <span aria-hidden="true" className="opacity-40">·</span>
                <span>CORE IGNITION DOCK</span>
              </span>
              <h2 id="final-cta-title" className="hud-h2 tracking-tight text-[var(--obs-ink)]">
                Put your life on the HUD.
              </h2>
              <p className="text-base text-[var(--obs-ink-secondary)] max-w-xl">
                Free, private, and yours. No account needed to start.
              </p>
            </div>
            <div className="obs-recessed-well lg:col-span-5 p-5 flex flex-col items-start lg:items-end gap-4">
              <div className="w-full flex items-center justify-between gap-2 pb-2 border-b border-[var(--obs-hairline)] font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--obs-ink-muted)]">
                <span>LOCAL VAULT: READY</span>
                <span className="text-[var(--obs-accent)] font-bold">0 BYTES SENT</span>
              </div>
              <LaunchCta onLaunch={onLaunch} label="LAUNCH VOSSAN" size="lg" />
              {MARKETING_FLAGS.waitlist && (
                <div className="w-full max-w-md lg:flex lg:justify-end">
                  <WaitlistForm />
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  </section>
);
