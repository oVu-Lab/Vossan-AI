import React, { Suspense, useId, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Brain,
  CalendarDays,
  Check,
  Dumbbell,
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

const strataVoid = 'obs-section obs-strata-void scroll-mt-16';
const strataRecessed = 'obs-section obs-strata-recessed scroll-mt-16';
const strataCleaved = 'obs-section obs-strata-cleaved scroll-mt-20';
const strataInner = 'obs-strata-inner';

const ViewportSkeleton: React.FC<{ heightClass?: string }> = ({ heightClass = 'min-h-56' }) => (
  <div className={`w-full ${heightClass} flex flex-col justify-between py-4`} aria-hidden="true">
    <div className="h-36 w-full bg-[var(--obs-hairline)] animate-pulse" />
    <div className="h-6 w-2/3 bg-[var(--obs-hairline)] animate-pulse" />
  </div>
);

/* -------------------------------------------------------------------------- */
/* 1. Interactive Live Demo Section                                           */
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
  <section id="demo" aria-labelledby="demo-title" className="obs-section obs-strata-void scroll-mt-16">
    <div className={strataInner}>
      <SectionTitle
        code="01"
        kicker="INTERACTIVE PREVIEW"
        id="demo-title"
        variant="datum"
        title="Try Vossan right here"
        sub="Check off tasks, launch a focus block, and log daily habits live."
      />
    </div>
    <Suspense fallback={<DemoSkeleton />}>
      <WelcomeLiveDemo onLaunch={onLaunch} />
    </Suspense>
  </section>
);

/* -------------------------------------------------------------------------- */
/* 2. #modules — Sleek Hairline Selector + Focal 3 Parametric Optical Stage   */
/* -------------------------------------------------------------------------- */
export const ModulesSection: React.FC = () => {
  const [activeSlug, setActiveSlug] = useState<string>(FEATURE_MODULES[0]?.slug ?? 'ai-coach');
  const activeModule = FEATURE_MODULES.find((m) => m.slug === activeSlug) ?? FEATURE_MODULES[0]!;
  const ActiveIcon = FEATURE_ICONS[activeModule.icon];

  return (
    <section id="modules" aria-labelledby="modules-title" className={`${strataCleaved} scroll-mt-24`}>
      <div className={strataInner}>
      <SectionTitle
        code="02"
        kicker="MODULES"
        id="modules-title"
        variant="split"
        title="Eight modules, one local vault"
        sub="Every check-in, workout, meal, and focus block feeds your daily rhythm without leaving your device."
      />

      <div className="mt-6 grid lg:grid-cols-12 gap-5 lg:gap-0 items-stretch">
        {/* Left (4 cols): Armored Cleaved-Obsidian Selector Blades + Optical Bus Conduit */}
        <ul
          data-testid="modules-grid"
          className="lg:col-span-4 flex lg:flex-col lg:justify-between lg:h-full gap-1.5 overflow-x-auto snap-x snap-mandatory pb-1 lg:pb-0 lg:pr-5 [mask-image:linear-gradient(90deg,#000_0%,#000_86%,transparent_100%)] lg:[mask-image:none]"
        >
          {FEATURE_MODULES.map((m, idx) => {
            const Icon = FEATURE_ICONS[m.icon];
            const code = String(idx + 1).padStart(2, '0');
            const isActive = m.slug === activeModule.slug;
            return (
              <li key={m.slug} className="relative shrink-0 snap-start min-w-[164px] lg:min-w-0 flex items-center">
                <Link
                  to={`/features/${m.slug}`}
                  data-testid={`module-card-${m.slug}`}
                  data-active={isActive ? 'true' : 'false'}
                  onMouseEnter={() => setActiveSlug(m.slug)}
                  onFocus={() => setActiveSlug(m.slug)}
                  className="obs-module-row group focus-visible:outline-2 focus-visible:outline-[var(--obs-cryo)]"
                >
                  <span className="flex items-center gap-2.5 lg:gap-3 min-w-0">
                    <span className="font-mono text-[10px] font-bold tracking-[0.14em] text-[var(--obs-accent)] shrink-0">
                      {code}
                    </span>
                    <Icon
                      className={`w-4 h-4 shrink-0 ${isActive ? 'text-[var(--obs-cryo)]' : 'text-[var(--obs-ink-muted)]'}`}
                      aria-hidden="true"
                    />
                    <span className="font-display text-sm font-semibold text-[var(--obs-ink)] truncate">
                      {m.name}
                    </span>
                  </span>
                  <ArrowRight
                    className={`hidden lg:block w-3.5 h-3.5 shrink-0 transition-transform group-hover:translate-x-0.5 ${
                      isActive ? 'text-[var(--obs-cryo)]' : 'text-[var(--obs-ink-muted)]'
                    }`}
                    aria-hidden="true"
                  />
                </Link>
                {isActive && (
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 24 12"
                    className="hidden lg:block w-6 h-3 shrink-0 -mr-5 pointer-events-none"
                  >
                    <line x1="0" y1="6" x2="18" y2="6" stroke="var(--obs-cryo)" strokeWidth="2" />
                    <circle cx="19" cy="6" r="3" fill="var(--obs-cryo)" />
                  </svg>
                )}
              </li>
            );
          })}
        </ul>

        {/* Right (8 cols): ONE Cleaved Obsidian Monolith Stage with Parametric Optical Canvas */}
        <div
          data-testid="modules-active-bay"
          data-active-module={activeModule.slug}
          className="obs-monolith obs-monolith-lead lg:col-span-8"
        >
          <div className="obs-monolith-bevel obs-pointer-reactive">
            <div className="obs-monolith-face p-6 sm:p-8 flex flex-col justify-between gap-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0">
                  <ActiveIcon className="w-5 h-5 text-[var(--obs-accent)] shrink-0" aria-hidden="true" />
                  <div className="min-w-0">
                    <h3
                      data-testid="modules-active-title"
                      className="font-display text-xl sm:text-2xl font-bold text-[var(--obs-ink)] truncate"
                    >
                      {activeModule.name}
                    </h3>
                    <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--obs-ink-muted)]">
                      {activeModule.tagline}
                    </p>
                  </div>
                </div>
                <Link
                  to={`/features/${activeModule.slug}`}
                  data-testid="modules-active-spec-link"
                  className="obs-cta-sm obs-stack-tight inline-flex items-center min-h-[40px] px-5 font-mono text-xs font-bold uppercase tracking-[0.1em] shrink-0"
                >
                  <span>Explore {activeModule.name.split(' ')[0]}</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </Link>
              </div>

              <Suspense fallback={<ViewportSkeleton />}>
                <ModuleArmamentSchematic icon={activeModule.icon} code={activeModule.code} />
              </Suspense>

              <div className="pt-5 border-t border-[var(--obs-hairline)] grid sm:grid-cols-2 gap-6 items-start">
                <p className="text-xs sm:text-sm leading-relaxed text-[var(--obs-ink-secondary)]">
                  {activeModule.summary}
                </p>
                <ul className="obs-stack-tight flex flex-col sm:border-l sm:border-[var(--obs-hairline)] sm:pl-5">
                  {activeModule.highlights.slice(0, 2).map((h) => (
                    <li key={h} className="obs-stack-tight flex items-start text-xs sm:text-sm leading-relaxed text-[var(--obs-ink-secondary)]">
                      <span aria-hidden="true" className="mt-2 h-1.5 w-1.5 shrink-0 bg-[var(--obs-cryo)]" />
                      <span>{h}</span>
                    </li>
                  ))}
                </ul>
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
        </div>
  </section>
  );
};

/* -------------------------------------------------------------------------- */
/* 3. #privacy — Clean Architectural Air-Gap Schematic + Open Spec Rows       */
/* -------------------------------------------------------------------------- */
const PRIVACY_PILLARS = [
  {
    color: 'var(--obs-cryo)',
    title: 'Local vault by default',
    text: 'Everything lives in IndexedDB on your device. No account or sign-up wall required.',
  },
  {
    color: 'var(--obs-cobalt)',
    title: 'Direct AI connection',
    text: 'Connect your own API key directly from your browser. Requests never pass through Vossan servers.',
  },
  {
    color: 'var(--obs-emerald)',
    title: 'Optional end-to-end sync',
    text: 'Turn on cloud sync only if you want multi-device backup. Sensitive records are encrypted with AES-256-GCM before upload.',
  },
] as const;

export const PrivacySection: React.FC = () => {
  const reducedMotion = useReducedMotionSafe();
  const [mode, setMode] = useState<'local' | 'e2ee'>('local');

  return (
    <section id="privacy" aria-labelledby="privacy-title" className={strataVoid}>
      <div className={strataInner}>
      <SectionTitle
        code="03"
        kicker="PRIVACY"
        id="privacy-title"
        variant="monument"
        title="Privacy is the architecture"
        sub="Local-only is the permanent default; end-to-end encrypted sync is opt-in."
      />
      <div className="obs-stack-module mt-8 grid lg:grid-cols-12 items-center">
        {/* Left (8 cols): Cleaved Obsidian Stage with Clean Air-Gap SVG */}
        <div className="obs-monolith lg:col-span-8">
          <div className="obs-monolith-bevel obs-pointer-reactive">
            <div className="obs-monolith-face p-6 sm:p-8 flex flex-col gap-6">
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
                      style={{ backgroundColor: mode === 'local' ? '#38BDF8' : 'var(--obs-rim-muted)' }}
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
                      style={{ backgroundColor: mode === 'e2ee' ? '#00E599' : 'var(--obs-rim-muted)' }}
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

              <Suspense fallback={<ViewportSkeleton heightClass="min-h-60" />}>
                <PrivacyVaultSchematic mode={mode} reducedMotion={reducedMotion} />
              </Suspense>
            </div>
          </div>
        </div>

        {/* Right (4 cols): 3 Armored Obsidian Pillar Bays */}
        <ul className="lg:col-span-4 flex flex-col gap-3.5">
          {PRIVACY_PILLARS.map(({ color, title, text }, idx) => (
            <li key={title} className="obs-plinth p-5 flex items-start gap-4">
              <span
                aria-hidden="true"
                className="mt-1 h-10 w-[3px] shrink-0"
                style={{ backgroundColor: color }}
              />
              <div className="min-w-0 flex flex-col gap-1">
                <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--obs-ink-muted)]">
                  0{idx + 1}
                </span>
                <h3 className="font-display text-base font-bold text-[var(--obs-ink)]">{title}</h3>
                <p className="text-sm leading-relaxed text-[var(--obs-ink-secondary)]">{text}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
        </div>
  </section>
  );
};

/* -------------------------------------------------------------------------- */
/* 4. #how — 3 Open Architectural Columns on ONE Horizontal Optical Datum     */
/* -------------------------------------------------------------------------- */
const STEPS = [
  { n: '01', title: 'Calibrate in two minutes', text: 'A short guided conversation captures your goals, habits, and daily schedule.' },
  { n: '02', title: 'Your workspace assembles itself', text: 'Vossan organizes your habits, milestones, and time blocks into one local view.' },
  { n: '03', title: 'Compound your momentum', text: 'Run focus sessions, check off daily habits, and track real progress without noise.' },
] as const;

export const HowItWorksSection: React.FC = () => (
  <section id="how" aria-labelledby="how-title" className={strataCleaved}>
    <div className={strataInner}>
    <SectionTitle code="04" kicker="HOW IT WORKS" id="how-title"
      variant="split" title="From zero to calibrated in two minutes" />

    <div className="mt-10 relative">
      {/* Illuminated Stepped Optical Progression Bus linking Phase 01 -> 02 -> 03 */}
      <svg
        aria-hidden="true"
        viewBox="0 0 1000 220"
        preserveAspectRatio="none"
        className="hidden md:block absolute inset-0 w-full h-full pointer-events-none z-20"
      >
        <defs>
          <linearGradient id="howBusGrad" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#38BDF8" />
            <stop offset="50%" stopColor="#3B82F6" />
            <stop offset="100%" stopColor="#10B981" />
          </linearGradient>
        </defs>
        {/* Outer atmospheric halo */}
        <path
          d="M 314 70 L 333 70 L 333 110 L 352 110"
          fill="none"
          stroke="#38BDF8"
          strokeWidth="7"
          strokeOpacity="0.22"
        />
        <path
          d="M 648 110 L 667 110 L 667 150 L 686 150"
          fill="none"
          stroke="#10B981"
          strokeWidth="7"
          strokeOpacity="0.22"
        />
        {/* Crisp stepped signal traces */}
        <path
          d="M 314 70 L 333 70 L 333 110 L 352 110"
          fill="none"
          stroke="url(#howBusGrad)"
          strokeWidth="2.4"
        />
        <path
          d="M 648 110 L 667 110 L 667 150 L 686 150"
          fill="none"
          stroke="#10B981"
          strokeWidth="2.4"
        />
        {/* Active terminal pins & directional chevrons */}
        <circle cx="314" cy="70" r="4" fill="#38BDF8" />
        <polygon points="346,104 356,110 346,116" fill="#38BDF8" />
        <circle cx="648" cy="110" r="4" fill="#3B82F6" />
        <polygon points="680,144 690,150 680,156" fill="#10B981" />
      </svg>

      <Reveal as="ul" className="relative z-10 grid md:grid-cols-3 gap-6 lg:gap-8 items-start">
        {STEPS.map((s, idx) => (
          <RevealItem
            as="li"
            key={s.n}
            data-how-step="true"
            className={`obs-plinth relative p-6 sm:p-7 flex flex-col gap-3.5 overflow-hidden ${
              idx === 1 ? 'md:mt-10' : idx === 2 ? 'md:mt-20' : ''
            }`}
          >
            <span
              aria-hidden="true"
              className={`absolute top-0 left-0 right-0 h-[2px] ${
                idx === 0 ? 'bg-[var(--obs-cryo)]' : idx === 1 ? 'bg-[var(--obs-accent)]' : 'bg-[var(--obs-emerald)]'
              }`}
            />
            <div className="flex items-center justify-between gap-2">
              <span
                className={`font-display text-4xl sm:text-5xl font-extrabold tabular-nums tracking-tight leading-none ${
                  idx === 2 ? 'text-[var(--obs-emerald)]' : 'text-[var(--obs-accent)]'
                }`}
              >
                {s.n}
              </span>
              <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--obs-ink-muted)]">
                STEP {s.n} OF 03
              </span>
            </div>
            <h3 className="font-display text-lg sm:text-xl font-bold text-[var(--obs-ink)]">
              {s.title}
            </h3>
            <p className="text-sm sm:text-base leading-relaxed text-[var(--obs-ink-secondary)]">
              {s.text}
            </p>
            {/* Precision Ignition Progress Bar */}
            <div className="pt-3 mt-1 border-t border-[var(--obs-hairline)] flex items-center gap-1.5" aria-hidden="true">
              {[0, 1, 2].map((seg) => (
                <span
                  key={seg}
                  className={`h-1 flex-1 ${
                    seg <= idx
                      ? idx === 2
                        ? 'bg-[var(--obs-emerald)]'
                        : 'bg-[var(--obs-cryo)]'
                      : 'bg-[var(--obs-hairline)]'
                  }`}
                />
              ))}
            </div>
          </RevealItem>
        ))}
      </Reveal>
    </div>
      </div>
  </section>
);

/* -------------------------------------------------------------------------- */
/* 5. #proof — Unified Horizontal Monolith Span + Minimal Security Row        */
/* -------------------------------------------------------------------------- */
export interface Testimonial {
  quote: string;
  name: string;
  role?: string;
}
export const TESTIMONIALS: readonly Testimonial[] = [];

export const SocialProofSection: React.FC = () => (
  <section id="proof" aria-labelledby="proof-title" className={strataRecessed}>
    <div className={strataInner}>
    <SectionTitle code="05" kicker="OPEN SOURCE" id="proof-title"
      variant="monument" title="Built in the open, verified by automated tests" />

    <div className="mt-10 flex flex-col gap-6">
      {/* 3 Monumental Cleaved-Obsidian Telemetry Monolith Bays (zero broken diagonal slashes!) */}
      <div className="grid sm:grid-cols-3 gap-4 lg:gap-5">
        <div className="obs-plinth relative p-6 sm:p-7 flex flex-col justify-between gap-4 overflow-hidden">
          <span aria-hidden="true" className="absolute top-0 left-0 right-0 h-[2px] bg-[var(--obs-cryo)]" />
          <div className="flex items-center justify-between gap-2">
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--obs-ink-muted)]">
              Automated Verification
            </p>
            <span className="font-mono text-[10px] text-[var(--obs-cryo)]">TESTS</span>
          </div>
          <p className="font-display text-5xl lg:text-6xl font-extrabold tabular-nums tracking-tight text-[var(--obs-ink)] leading-none">
            <Counter to={70} suffix="+" />
          </p>
          <p className="text-sm text-[var(--obs-ink-secondary)]">automated test suites</p>
        </div>

        <div className="obs-monolith">
          <div className="obs-monolith-bevel obs-pointer-reactive h-full">
            <div className="obs-monolith-face relative p-6 sm:p-7 h-full flex flex-col justify-between gap-4 overflow-hidden">
              <span aria-hidden="true" className="absolute top-0 left-0 right-0 h-[2px] bg-[var(--obs-accent)]" />
              <div className="flex items-center justify-between gap-2">
                <p className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--obs-accent)]">
                  Local-First Core
                </p>
                <span className="font-mono text-[10px] text-[var(--obs-accent)]">LOCAL</span>
              </div>
              <p className="font-display text-5xl lg:text-6xl font-extrabold tabular-nums tracking-tight text-[var(--obs-accent)] leading-none">
                <Counter to={0} prefix="$" />
              </p>
              <p className="text-sm text-[var(--obs-ink-secondary)]">to run locally, forever</p>
            </div>
          </div>
        </div>

        <a
          href={GITHUB_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="obs-plinth group relative p-6 sm:p-7 flex flex-col justify-between gap-4 overflow-hidden transition-colors hover:border-[var(--obs-emerald)]"
        >
          <span aria-hidden="true" className="absolute top-0 left-0 right-0 h-[2px] bg-[var(--obs-emerald)]" />
          <div className="flex items-center justify-between gap-2">
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--obs-ink-muted)]">
              License &amp; Auditability
            </p>
            <span className="font-mono text-[10px] text-[var(--obs-emerald)]">OPEN</span>
          </div>
          <p className="obs-stack-tight font-display text-3xl lg:text-4xl font-extrabold tracking-tight text-[var(--obs-ink)] inline-flex items-center leading-none">
            <span>Open source</span>
            <ArrowRight className="w-5 h-5 text-[var(--obs-emerald)] transition-transform group-hover:translate-x-1" aria-hidden="true" />
          </p>
          <p className="text-sm text-[var(--obs-ink-secondary)]">{LICENSE_NAME} · inspect on GitHub</p>
        </a>
      </div>

      {/* Armored Security Control Array */}
      <ul
        className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono text-xs text-[var(--obs-ink)]"
        aria-label="Security controls"
      >
        {[
          { label: 'Strict CSP', sub: 'Zero inline eval' },
          { label: 'AES-256-GCM', sub: 'Client-side E2EE' },
          { label: 'CSRF Enforced', sub: 'Same-origin tokens' },
          { label: 'Turnstile', sub: 'Bot-hardened auth' },
        ].map(({ label, sub }) => (
          <li
            key={label}
            className="obs-plinth flex items-center gap-3 px-4 py-3"
          >
            <Shield className="w-4 h-4 text-[var(--obs-cryo)] shrink-0" aria-hidden="true" />
            <div className="min-w-0 flex flex-col">
              <span className="font-bold tracking-[0.06em] truncate">{label}</span>
              <span className="text-[10px] text-[var(--obs-ink-muted)] truncate">{sub}</span>
            </div>
          </li>
        ))}
      </ul>
    </div>
      </div>
  </section>
);

/* -------------------------------------------------------------------------- */
/* 6. #pricing — Flagship $0 Local Monolith + 2 Quiet Hairline Columns        */
/* -------------------------------------------------------------------------- */
const PLAN_BULLETS: Record<string, readonly string[]> = {
  free: [
    'All 8 workspace modules in local IndexedDB',
    'Bring your own AI key (browser-direct by default)',
    'Zero ads, zero account, Apache-2.0 open source',
  ],
  'free-premium': [
    'Optional multi-device cloud sync',
    'AES-256-GCM encrypted reflections & coach',
    'Community features (non-personalized ads)',
  ],
  'paid-premium': [
    'Everything in encrypted sync & multi-device backup',
    'Zero advertising & zero ad scripts loaded',
    'Cancel anytime via Stripe',
  ],
};

export const PricingTeaserSection: React.FC<{ onLaunch?: () => void }> = ({ onLaunch }) => {
  const flagship = PLAN_SUMMARY[0];
  const extras = PLAN_SUMMARY.slice(1);

  return (
    <section id="pricing" aria-labelledby="pricing-teaser-title" className={strataVoid}>
    <div className={strataInner}>
      <SectionTitle
        code="06"
        kicker="PRICING"
        id="pricing-teaser-title"
        variant="split"
        title="Free where it matters"
        sub="Local is free forever. Hosted extras are optional."
      />

      <div className="obs-stack-module mt-8 grid lg:grid-cols-12 items-stretch">
        {/* Flagship Elevated Monolith Slab (6 cols) with Volumetric Cobalt Spotlight */}
        {flagship && (
          <div className="obs-monolith obs-monolith-lead lg:col-span-6">
            <div className="obs-monolith-bevel obs-pointer-reactive">
              <div className="obs-monolith-face relative p-6 sm:p-8 flex flex-col justify-between gap-6 overflow-hidden">
                <span aria-hidden="true" className="absolute top-0 left-0 right-0 h-[2px] bg-[var(--obs-cryo)]" />
                <svg
                  aria-hidden="true"
                  viewBox="0 0 420 200"
                  className="absolute top-0 right-0 w-72 h-44 pointer-events-none opacity-80"
                >
                  <defs>
                    <radialGradient id="pricingSpot" cx="78%" cy="18%" r="68%">
                      <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.28" />
                      <stop offset="55%" stopColor="#1D6BFF" stopOpacity="0.10" />
                      <stop offset="100%" stopColor="#000000" stopOpacity="0" />
                    </radialGradient>
                  </defs>
                  <rect width="420" height="200" fill="url(#pricingSpot)" />
                </svg>
                <div className="relative z-10 flex flex-col gap-4">
                  <div className="min-h-[76px] flex items-end justify-between gap-4">
                    <div>
                      <span className="inline-flex items-center gap-2 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--obs-cryo)]">
                        <span className="h-1.5 w-1.5 bg-[var(--obs-cryo)]" aria-hidden="true" />
                        <span>LOCAL FOREVER · DEFAULT</span>
                      </span>
                      <h3 className="font-display text-2xl sm:text-3xl font-extrabold text-[var(--obs-ink)] mt-1.5">
                        {flagship.name}
                      </h3>
                    </div>
                    <span className="font-display text-5xl sm:text-6xl font-extrabold tabular-nums text-[var(--obs-accent)] leading-none">
                      {flagship.price}
                    </span>
                  </div>

                  <p data-pricing-desc="true" className="text-sm sm:text-base leading-relaxed text-[var(--obs-ink-secondary)] lg:min-h-[76px]">
                    {flagship.blurb}
                  </p>

                  <ul className="obs-stack-tight flex flex-col pt-4 border-t border-[var(--obs-hairline)]">
                    {(PLAN_BULLETS[flagship.id] ?? []).map((b) => (
                      <li key={b} className="obs-stack-tight flex items-start text-sm text-[var(--obs-ink-secondary)]">
                        <Check className="w-4 h-4 mt-0.5 text-[var(--obs-accent)] shrink-0" aria-hidden="true" />
                        <span>{b}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="pt-4 border-t border-[var(--obs-hairline)] flex flex-wrap items-center justify-between gap-4">
                  <span className="font-mono text-xs text-[var(--obs-ink-muted)]">
                    No account required
                  </span>
                  <LaunchCta
                    onLaunch={onLaunch}
                    label="Launch Vossan"
                    size="sm"
                    testId="pricing-local-launch"
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Distinct Armored Recessed Optional Hosted Modules (6 cols) */}
        <div className="lg:col-span-6 grid sm:grid-cols-2 gap-4">
          {extras.map((p, idx) => {
            const bullets = PLAN_BULLETS[p.id] ?? [];
            return (
              <div key={p.id} className="obs-plinth relative p-6 sm:p-7 flex flex-col justify-between gap-5 overflow-hidden">
                <span
                  aria-hidden="true"
                  className={`absolute top-0 left-0 right-0 h-[2px] ${
                    idx === 0 ? 'bg-[var(--obs-accent)]/60' : 'bg-[var(--obs-emerald)]/65'
                  }`}
                />
                <div className="flex flex-col gap-4">
                  <div className="min-h-[76px] flex flex-col justify-end gap-1.5">
                    <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--obs-ink-muted)]">
                      {p.tag}
                    </span>
                    <div className="flex items-baseline justify-between gap-3">
                      <h3 className="font-display text-lg font-bold text-[var(--obs-ink)]">{p.name}</h3>
                      <span className="font-display text-2xl font-bold tabular-nums text-[var(--obs-ink)] shrink-0 leading-none">
                        {p.price}
                      </span>
                    </div>
                  </div>
                  <p data-pricing-desc="true" className="text-sm leading-relaxed text-[var(--obs-ink-secondary)] lg:min-h-[76px]">{p.blurb}</p>
                  <ul className="obs-stack-tight flex flex-col pt-3 border-t border-[var(--obs-hairline)]">
                    {bullets.map((b) => (
                      <li key={b} className="obs-stack-tight flex items-start text-xs sm:text-sm text-[var(--obs-ink-secondary)]">
                        <Check className="w-3.5 h-3.5 mt-0.5 text-[var(--obs-ink-muted)] shrink-0" aria-hidden="true" />
                        <span>{b}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <Link
                  to="/pricing"
                  className="font-mono text-xs font-semibold uppercase tracking-[0.1em] text-[var(--obs-accent)] hover:underline inline-flex items-center gap-1.5 self-start"
                >
                  <span>Compare plans</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </Link>
              </div>
            );
          })}
        </div>
      </div>
        </div>
  </section>
  );
};

/* -------------------------------------------------------------------------- */
/* 7. #faq — 12-Col Asymmetric Editorial Split + Open Hairline Accordion      */
/* -------------------------------------------------------------------------- */
export const FaqSection: React.FC = () => {
  const [open, setOpen] = useState<string | null>(FAQ_ITEMS[0]?.id ?? null);
  const baseId = useId();
  return (
    <section id="faq" aria-labelledby="faq-title" className={strataCleaved}>
      <div className={strataInner}>
      <div className="obs-stack-module grid lg:grid-cols-12 items-start">
        {/* Left (4 cols): Sticky Editorial Header + Clean Hairline Facts */}
        <div className="lg:col-span-4 flex flex-col gap-6 lg:sticky lg:top-20">
          <SectionTitle code="07" kicker="FAQ" id="faq-title" title="Questions, answered" />
          <div className="obs-plinth relative p-5 overflow-hidden">
            <span aria-hidden="true" className="absolute top-0 left-0 right-0 h-[2px] bg-[var(--obs-cryo)]" />
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--obs-cryo)] mb-3">
              AT A GLANCE
            </p>
            <dl className="divide-y divide-[var(--obs-hairline)] font-mono text-xs">
              {[
                ['Storage', 'Local IndexedDB'],
                ['Account', 'None required'],
                ['AI mode', 'Browser-direct BYOK'],
                ['License', LICENSE_NAME],
              ].map(([k, v]) => (
                <div key={k} className="py-2.5 flex items-center justify-between gap-2">
                  <dt className="text-[var(--obs-ink-muted)] uppercase tracking-[0.1em]">{k}</dt>
                  <dd className="font-semibold text-[var(--obs-ink)]">{v}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>

        {/* Right (8 cols): Open Horizontal Obsidian Accordion Rows */}
        <div className="lg:col-span-8 flex flex-col gap-3">
          {FAQ_ITEMS.map((item, idx) => {
            const expanded = open === item.id;
            return (
              <div key={item.id} data-open={expanded ? 'true' : 'false'} className="obs-faq-blade transition-colors">
                <h3>
                  <button
                    type="button"
                    aria-expanded={expanded}
                    aria-controls={`${baseId}-${item.id}`}
                    id={`${baseId}-${item.id}-btn`}
                    onClick={() => setOpen(expanded ? null : item.id)}
                    className="obs-stack-group w-full min-h-14 py-4 px-5 flex items-center justify-between text-left text-base font-semibold text-[var(--obs-ink)] hover:text-[var(--obs-accent)] cursor-pointer transition-colors"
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
                  className="pb-5 pl-12 sm:pl-14 pr-6 text-sm sm:text-base leading-relaxed text-[var(--obs-ink-secondary)]"
                >
                  {item.answer}
                </div>
              </div>
            );
          })}
        </div>
      </div>
        </div>
  </section>
  );
};

/* -------------------------------------------------------------------------- */
/* 8. FinalCtaSection — Monumental Uncluttered Cleaved-Obsidian Launch Gate   */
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
  <section aria-labelledby="final-cta-title" className={`${strataRecessed} obs-launch-horizon relative overflow-hidden`}>
    {/* Full-Bleed Cut-Obsidian Perspective Ignition Horizon & Volumetric Backlight */}
    <svg
      aria-hidden="true"
      viewBox="0 0 1440 360"
      preserveAspectRatio="none"
      className="absolute inset-0 w-full h-full pointer-events-none"
    >
      <defs>
        <radialGradient id="ctaHorizonGlow" cx="72%" cy="52%" r="52%">
          <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.24" />
          <stop offset="45%" stopColor="#1D6BFF" stopOpacity="0.12" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="ctaHorizonLine" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#38BDF8" stopOpacity="0" />
          <stop offset="35%" stopColor="#38BDF8" stopOpacity="0.55" />
          <stop offset="70%" stopColor="#1D6BFF" stopOpacity="0.75" />
          <stop offset="100%" stopColor="#38BDF8" stopOpacity="0" />
        </linearGradient>
      </defs>
      <rect width="1440" height="360" fill="url(#ctaHorizonGlow)" />
      {/* Architectural perspective floor grid */}
      <g stroke="var(--obs-accent)" strokeOpacity="0.16" strokeWidth="1">
        <line x1="0" y1="210" x2="1440" y2="210" stroke="url(#ctaHorizonLine)" strokeWidth="1.5" strokeOpacity="0.85" />
        <line x1="0" y1="252" x2="1440" y2="252" />
        <line x1="0" y1="306" x2="1440" y2="306" />
        <line x1="720" y1="210" x2="720" y2="360" />
        <line x1="600" y1="210" x2="360" y2="360" />
        <line x1="840" y1="210" x2="1080" y2="360" />
        <line x1="480" y1="210" x2="80" y2="360" />
        <line x1="960" y1="210" x2="1360" y2="360" />
      </g>
    </svg>

    <div className={`${strataInner} relative z-10`}>
      <div className="obs-monolith">
        <div className="obs-monolith-bevel obs-pointer-reactive">
          <div className="obs-monolith-face relative p-7 sm:p-10 lg:p-12 flex flex-col lg:flex-row lg:items-center justify-between gap-8 overflow-hidden">
            <span aria-hidden="true" className="absolute top-0 left-0 right-0 h-[2px] bg-[var(--obs-cryo)]" />
            {/* Interior Volumetric Ignition Bloom & Concentric Launch Reticle */}
            <svg
              aria-hidden="true"
              viewBox="0 0 960 280"
              preserveAspectRatio="xMidYMid slice"
              className="absolute inset-0 w-full h-full pointer-events-none"
            >
              <defs>
                <radialGradient id="ctaInteriorBloom" cx="68%" cy="50%" r="42%">
                  <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.30" />
                  <stop offset="42%" stopColor="#1D6BFF" stopOpacity="0.14" />
                  <stop offset="100%" stopColor="#000000" stopOpacity="0" />
                </radialGradient>
                <linearGradient id="ctaEnergySweep" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="#38BDF8" stopOpacity="0" />
                  <stop offset="48%" stopColor="#38BDF8" stopOpacity="0.55" />
                  <stop offset="76%" stopColor="#10B981" stopOpacity="0.45" />
                  <stop offset="100%" stopColor="#38BDF8" stopOpacity="0" />
                </linearGradient>
              </defs>
              <rect width="960" height="280" fill="url(#ctaInteriorBloom)" />
              <line x1="220" y1="140" x2="880" y2="140" stroke="url(#ctaEnergySweep)" strokeWidth="1.5" />
              <circle cx="650" cy="140" r="108" fill="none" stroke="#38BDF8" strokeOpacity="0.16" strokeWidth="1" strokeDasharray="6 8" />
              <circle cx="650" cy="140" r="72" fill="none" stroke="#38BDF8" strokeOpacity="0.22" strokeWidth="1.2" />
              <circle cx="650" cy="140" r="38" fill="none" stroke="#10B981" strokeOpacity="0.25" strokeWidth="1" />
              <path d="M 650 16 L 650 264" stroke="#38BDF8" strokeOpacity="0.12" strokeWidth="1" />
            </svg>
            <div className="flex flex-col gap-3.5 max-w-xl">
              <span className="inline-flex items-center gap-2 font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-[var(--obs-cryo)]">
                <span className="h-2 w-2 bg-[var(--obs-emerald)]" aria-hidden="true" />
                <span>LOCAL-FIRST · READY TO LAUNCH</span>
              </span>
              <h2 id="final-cta-title" className="hud-h2 tracking-tight text-[var(--obs-ink)]">
                Put your life on the HUD.
              </h2>
              <p className="text-base sm:text-lg text-[var(--obs-ink-secondary)]">
                Free, private, and yours. Runs locally in your browser with no account required.
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-1 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--obs-ink-muted)]">
                <span className="px-2.5 py-1 border border-[var(--obs-hairline)] bg-[var(--obs-l1)]">LOCAL INDEXEDDB</span>
                <span className="px-2.5 py-1 border border-[var(--obs-hairline)] bg-[var(--obs-l1)]">0 ACCOUNTS</span>
                <span className="px-2.5 py-1 border border-[var(--obs-hairline)] bg-[var(--obs-l1)]">{LICENSE_NAME}</span>
              </div>
            </div>
            <div className="flex flex-col items-start lg:items-end gap-4 shrink-0">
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
