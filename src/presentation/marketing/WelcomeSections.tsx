import React, { Suspense, useId, useState } from 'react';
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

const WelcomeLiveDemo = React.lazy(() => import('./WelcomeLiveDemo'));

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

const sectionWrap = 'relative max-w-7xl mx-auto px-4 sm:px-6 py-16 sm:py-24 scroll-mt-16';

/* -------------------------------------------------------------------------- */
/* 1. Playable Monolith Console (Lazy-Loaded with Theme-Aware Skeleton)       */
/* -------------------------------------------------------------------------- */
const DemoSkeleton: React.FC = () => (
  <div className="mo-console mt-8 p-6 space-y-4" aria-hidden="true">
    <div className="h-9 w-56 bg-[var(--mo-seam)]" />
    <div className="h-64 w-full bg-[var(--mo-seam)]/70" />
  </div>
);

export const LiveDemoSection: React.FC<{ onLaunch: () => void }> = ({ onLaunch }) => (
  <section id="demo" aria-labelledby="demo-title" className={sectionWrap}>
    <SectionTitle
      code="01"
      kicker="INTERACTIVE CONSOLE"
      id="demo-title"
      title="Try the workspace right here"
      sub="Check off tasks, launch a focus overdrive block, or log today’s habits. Everything runs in memory — nothing is saved until you launch."
    />
    <Suspense fallback={<DemoSkeleton />}>
      <WelcomeLiveDemo onLaunch={onLaunch} />
    </Suspense>
  </section>
);

/* -------------------------------------------------------------------------- */
/* 2. Editorial Asymmetric Architectural Showcase + Micro-Instruments         */
/* -------------------------------------------------------------------------- */
const HABIT_MICRO_CELLS = [
  1, 3, 4, 2, 4, 3, 4,
  2, 4, 4, 3, 1, 4, 4,
  3, 4, 2, 4, 4, 3, 4,
] as const;

const ModuleMicroInstrument: React.FC<{ icon: FeatureIconKey }> = ({ icon }) => {
  if (icon === 'coach') {
    return (
      <div aria-hidden="true" className="space-y-2.5 font-mono text-[10px]">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[var(--mo-ink-2)] uppercase tracking-[0.12em]">Action proposal</span>
          <span className="mo-invert-slab px-1.5 py-0.5 text-[9px] font-extrabold tracking-[0.12em]">APPROVE</span>
        </div>
        <div className="space-y-1.5">
          <div className="h-1.5 w-full bg-[var(--mo-seam)] overflow-hidden">
            <span className="block h-full w-[82%] bg-[var(--mo-ignite)]" />
          </div>
          <div className="h-1.5 w-full bg-[var(--mo-seam)] overflow-hidden">
            <span className="block h-full w-[64%] bg-[var(--mo-ink)] opacity-70" />
          </div>
        </div>
        <div className="flex items-center justify-between text-[9.5px] text-[var(--mo-ink-3)]">
          <span>Move run → 07:10</span>
          <span className="text-[var(--mo-emerald)] font-bold">+25 XP</span>
        </div>
      </div>
    );
  }

  if (icon === 'habits') {
    return (
      <div aria-hidden="true" className="space-y-2">
        <div className="flex items-center justify-between font-mono text-[9.5px] uppercase tracking-[0.12em]">
          <span className="text-[var(--mo-ink-3)]">21-day density</span>
          <span className="text-[var(--mo-emerald)] font-bold tabular-nums">87%</span>
        </div>
        <div className="grid grid-cols-7 gap-1">
          {HABIT_MICRO_CELLS.map((v, idx) => {
            const isLast = idx === HABIT_MICRO_CELLS.length - 1;
            return (
              <span
                key={idx}
                className={`h-2.5 w-full ${isLast ? 'ring-1 ring-[var(--mo-ignite)]' : ''}`}
                style={{
                  backgroundColor: 'var(--mo-emerald)',
                  opacity: v === 1 ? 0.25 : v === 2 ? 0.48 : v === 3 ? 0.74 : 1,
                }}
              />
            );
          })}
        </div>
      </div>
    );
  }

  if (icon === 'goals') {
    return (
      <div aria-hidden="true" className="space-y-2">
        <div className="flex items-center justify-between font-mono text-[9.5px] uppercase tracking-[0.12em]">
          <span className="text-[var(--mo-ink-3)]">Milestones</span>
          <span className="font-bold text-[var(--mo-ink)] tabular-nums">3 / 4</span>
        </div>
        <div className="grid grid-cols-4 gap-1.5 h-2">
          <span className="bg-[var(--mo-emerald)]" />
          <span className="bg-[var(--mo-emerald)]" />
          <span className="bg-[var(--mo-ignite)]" />
          <span className="bg-[var(--mo-seam)]" />
        </div>
      </div>
    );
  }

  if (icon === 'planner') {
    return (
      <div aria-hidden="true" className="space-y-2">
        <div className="flex items-center justify-between font-mono text-[9.5px] text-[var(--mo-ink-3)] tabular-nums">
          <span>09:00</span>
          <span className="text-[var(--mo-ignite)] font-bold">ACTIVE BLOCK</span>
          <span>17:00</span>
        </div>
        <div className="grid grid-cols-12 gap-1 h-2.5">
          <span className="col-span-3 bg-[var(--mo-emerald)]/85" />
          <span className="col-span-1 bg-[var(--mo-seam)]" />
          <span className="col-span-5 bg-[var(--mo-ignite)]" />
          <span className="col-span-1 bg-[var(--mo-seam)]" />
          <span className="col-span-2 bg-[var(--mo-ink)]/35" />
        </div>
      </div>
    );
  }

  if (icon === 'focus') {
    return (
      <div aria-hidden="true" className="flex items-center gap-2.5 font-mono text-[10.5px]">
        <span className="h-2 w-2 bg-[var(--mo-ignite)] shrink-0" />
        <span className="h-1.5 flex-1 bg-[var(--mo-seam)] overflow-hidden">
          <span className="block h-full w-3/4 bg-[var(--mo-ignite)]" />
        </span>
        <span className="font-bold tabular-nums text-[var(--mo-ink)]">25:00</span>
      </div>
    );
  }

  if (icon === 'workouts') {
    return (
      <div aria-hidden="true" className="flex items-end gap-1.5 h-7">
        {[38, 56, 70, 62, 86, 100].map((h, i) => (
          <span
            key={i}
            className="flex-1"
            style={{
              height: `${h}%`,
              backgroundColor: i >= 4 ? 'var(--mo-ignite)' : 'var(--mo-ink)',
              opacity: i >= 4 ? 1 : 0.25 + i * 0.14,
            }}
          />
        ))}
      </div>
    );
  }

  if (icon === 'nutrition') {
    return (
      <div aria-hidden="true" className="space-y-1.5">
        <div className="flex gap-1 h-2.5">
          <span className="w-[42%] bg-[var(--mo-emerald)]" />
          <span className="w-[34%] bg-[var(--mo-ink)]/75" />
          <span className="w-[24%] bg-[var(--mo-ignite)]" />
        </div>
        <div className="flex justify-between font-mono text-[9px] text-[var(--mo-ink-3)] tabular-nums">
          <span>P 42%</span>
          <span>C 34%</span>
          <span>F 24%</span>
        </div>
      </div>
    );
  }

  // Breathing 4-4-4-4 cadence waveform
  return (
    <div aria-hidden="true" className="flex items-center gap-2">
      <svg viewBox="0 0 160 28" className="w-full h-7" fill="none">
        <polyline
          points="2,22 36,6 76,6 112,22 158,22"
          stroke="var(--mo-ink)"
          strokeOpacity="0.45"
          strokeWidth="1.5"
        />
        <polyline
          points="2,22 36,6 76,6"
          stroke="var(--mo-ignite)"
          strokeWidth="2.2"
        />
        <rect x="34" y="4" width="4" height="4" fill="var(--mo-ignite)" />
        <rect x="74" y="4" width="4" height="4" fill="var(--mo-ignite)" />
      </svg>
      <span className="font-mono text-[9.5px] font-bold text-[var(--mo-ink-3)] shrink-0">4·4·4·4</span>
    </div>
  );
};

export const ModulesSection: React.FC = () => (
  <section id="modules" aria-labelledby="modules-title" className={sectionWrap}>
    <SectionTitle
      code="02"
      kicker="WORKSPACE ARCHITECTURE"
      id="modules-title"
      title="Eight modules, one local vault"
      sub="Every check-in, focus block, workout, and meal feeds your daily progress without leaving your device."
    />

    <Reveal as="ul" className="mt-10 grid grid-cols-1 md:grid-cols-12 gap-4">
      {FEATURE_MODULES.map((m, idx) => {
        const Icon = FEATURE_ICONS[m.icon];
        const isFlagship = idx < 2;
        return (
          <RevealItem
            as="li"
            key={m.slug}
            className={isFlagship ? 'md:col-span-6' : 'md:col-span-6 lg:col-span-4'}
          >
            <Link
              to={`/features/${m.slug}`}
              className={`mo-bay group relative h-full p-5 sm:p-6 flex flex-col justify-between gap-5 overflow-hidden focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--mo-ignite)] ${
                isFlagship ? 'mo-bay-flagship' : ''
              }`}
            >
              <div className="space-y-3 relative z-10">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2.5">
                    <span className="w-8 h-8 inline-flex items-center justify-center bg-[var(--mo-seam)] text-[var(--mo-ink)] group-hover:bg-[var(--mo-ignite)] group-hover:text-white transition-colors">
                      <Icon className="w-4 h-4" />
                    </span>
                    <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--mo-ink-3)]">
                      0{idx + 1}
                    </span>
                  </span>
                  {isFlagship && (
                    <span className="mo-invert-slab px-2 py-0.5 font-mono text-[9px] font-extrabold uppercase tracking-[0.14em]">
                      CORE
                    </span>
                  )}
                </div>

                <div>
                  <h3 className={`font-display font-extrabold text-[var(--mo-ink)] ${isFlagship ? 'text-xl' : 'text-base'}`}>
                    {m.name}
                  </h3>
                  <p className="mt-1 text-sm leading-relaxed text-[var(--mo-ink-2)]">{m.tagline}</p>
                </div>

                {/* Unboxed recessed micro-instrument strip */}
                <div className="pt-3 border-t border-[var(--mo-hairline)]">
                  <ModuleMicroInstrument icon={m.icon} />
                </div>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-[var(--mo-hairline)] relative z-10">
                <span className="inline-flex items-center gap-1.5 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] text-[var(--mo-ink)] group-hover:text-[var(--mo-ignite)] transition-colors">
                  <span>Inspect module</span>
                  <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-1" aria-hidden="true" />
                </span>
                <span className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-[var(--mo-ink-3)]">
                  LOCAL
                </span>
              </div>
            </Link>
          </RevealItem>
        );
      })}
    </Reveal>

    <div className="mt-5 pt-4 border-t border-[var(--mo-hairline)] flex flex-wrap items-center gap-x-5 gap-y-2">
      <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--mo-ink-3)]">
        Also built in:
      </span>
      {EXTRA_SYSTEMS.map((s) => (
        <span key={s} className="font-mono text-[11px] font-semibold text-[var(--mo-ink-2)]">
          {s}
        </span>
      ))}
    </div>
  </section>
);

/* -------------------------------------------------------------------------- */
/* 3. Interactive Privacy Architecture Schematic (Local-Only vs Optional E2EE)*/
/* -------------------------------------------------------------------------- */
export const PrivacySection: React.FC = () => {
  const reducedMotion = useReducedMotionSafe();
  const [mode, setMode] = useState<'local' | 'e2ee'>('local');
  const toggleId = useId();

  return (
    <section id="privacy" aria-labelledby="privacy-title" className={sectionWrap}>
      <SectionTitle
        code="03"
        kicker="PRIVACY ARCHITECTURE"
        id="privacy-title"
        title="Privacy is the architecture"
        sub="Inspect how your data moves. Local-only IndexedDB is the permanent default; AES-256-GCM encrypted sync is strictly opt-in."
      />
      <div className="mt-10 grid gap-8 lg:grid-cols-[1.45fr_1fr] items-center">
        <div className="mo-bay p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[var(--mo-hairline)]">
            <div className="inline-flex border border-[var(--mo-hairline)] p-0.5 bg-[var(--mo-void)]" role="group" aria-label="Privacy architecture mode">
              {(['local', 'e2ee'] as const).map((m) => {
                const active = mode === m;
                return (
                  <button
                    key={m}
                    type="button"
                    data-testid={`privacy-mode-${m}`}
                    aria-pressed={active}
                    onClick={() => setMode(m)}
                    className={`relative min-h-[36px] px-3.5 font-mono text-[11px] font-bold uppercase tracking-[0.1em] cursor-pointer transition-colors ${
                      active ? 'text-[var(--mo-invert-ink)]' : 'text-[var(--mo-ink-2)] hover:text-[var(--mo-ink)]'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId={`${toggleId}-privacy-blade`}
                        className="absolute inset-0 bg-[var(--mo-invert-bg)]"
                        transition={reducedMotion ? { duration: 0 } : { duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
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
              className="font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] text-[var(--mo-emerald)]"
            >
              {mode === 'local' ? '0 BYTES UPLOADED' : 'AES-256-GCM TUNNEL ACTIVE'}
            </span>
          </div>

          <div className="bg-[var(--mo-void)] p-3 border border-[var(--mo-hairline)]">
            <svg viewBox="0 0 600 280" className="w-full h-auto" role="img" aria-labelledby="privacy-diagram-desc">
              <desc id="privacy-diagram-desc">
                Interactive data flow diagram comparing Local-Only default mode (0 bytes uploaded, direct BYOK AI link)
                and Optional E2EE Sync (AES-256-GCM encrypted tunnel where Vossan servers never see your key).
              </desc>

              {/* Direct BYOK AI line */}
              <path
                d="M210 130 L106 130 L106 90"
                fill="none"
                stroke="var(--mo-ignite)"
                strokeWidth="2"
              />

              {/* Optional E2EE Sync line */}
              <path
                d="M390 160 L494 160 L494 198"
                fill="none"
                stroke={mode === 'e2ee' ? 'var(--mo-emerald)' : 'var(--mo-ink-3)'}
                strokeWidth={mode === 'e2ee' ? '2.2' : '1.2'}
                strokeDasharray={mode === 'e2ee' ? undefined : '4 6'}
                strokeOpacity={mode === 'e2ee' ? '1' : '0.45'}
              />

              <g fontFamily="var(--font-mono)" fontSize="11" letterSpacing="1.2">
                <rect x="210" y="102" width="180" height="80" fill="var(--mo-plane)" stroke="var(--mo-ignite)" strokeWidth="2" />
                <text x="300" y="136" textAnchor="middle" fill="var(--mo-ink)" fontWeight="700">YOUR DEVICE</text>
                <text x="300" y="156" textAnchor="middle" fill="var(--mo-ignite)" fontSize="10">LOCAL INDEXEDDB VAULT</text>

                <rect x="20" y="20" width="172" height="70" fill="var(--mo-plane)" stroke="var(--mo-ink)" strokeOpacity="0.45" strokeWidth="1.4" />
                <text x="106" y="50" textAnchor="middle" fill="var(--mo-ink)" fontWeight="700">YOUR AI PROVIDER</text>
                <text x="106" y="70" textAnchor="middle" fill="var(--mo-ink-2)" fontSize="9.5">DIRECT · BYOK ONLY</text>

                <rect
                  x="408"
                  y="198"
                  width="172"
                  height="68"
                  fill="var(--mo-plane)"
                  stroke={mode === 'e2ee' ? 'var(--mo-emerald)' : 'var(--mo-ink-3)'}
                  strokeWidth="1.5"
                  strokeDasharray={mode === 'e2ee' ? undefined : '5 4'}
                  opacity={mode === 'e2ee' ? 1 : 0.55}
                />
                <text x="494" y="228" textAnchor="middle" fill="var(--mo-ink)" fontWeight="700">CLOUDFLARE E2EE</text>
                <text x="494" y="248" textAnchor="middle" fill={mode === 'e2ee' ? 'var(--mo-emerald)' : 'var(--mo-ink-3)'} fontSize="9.5">
                  {mode === 'e2ee' ? 'CIPHERTEXT BLOBS ONLY' : 'DISCONNECTED BY DEFAULT'}
                </text>

                <rect x="408" y="20" width="172" height="58" fill="none" stroke="var(--mo-ink-3)" strokeOpacity="0.5" strokeDasharray="3 4" />
                <text x="494" y="45" textAnchor="middle" fontSize="10.5" fill="var(--mo-ink-2)">VOSSAN SERVERS</text>
                <text x="494" y="63" textAnchor="middle" fontSize="9.5" fill="var(--mo-ignite)">ZERO KEY ACCESS</text>
              </g>

              <g fontFamily="var(--font-mono)" fontSize="9.5" fill="var(--mo-ink-2)">
                <text x="106" y="150" textAnchor="middle">⇄ YOUR KEY · DIRECT</text>
                <text x="494" y="148" textAnchor="middle" fill={mode === 'e2ee' ? 'var(--mo-emerald)' : 'var(--mo-ink-3)'}>
                  {mode === 'e2ee' ? 'AES-256-GCM ENCRYPTED' : 'NO SYNC TRAFFIC'}
                </text>
              </g>
            </svg>
          </div>
        </div>

        <ul className="divide-y divide-[var(--mo-hairline)]">
          {[
            {
              icon: Lock,
              title: 'Local vault',
              text: 'Everything is stored in IndexedDB on your device. No account required.',
            },
            {
              icon: Brain,
              title: 'Direct AI link',
              text: 'Browser-direct by default — your API key stays in your browser in default mode.',
            },
            {
              icon: Shield,
              title: 'Encrypted sync, opt-in',
              text: 'Premium sync encrypts sensitive categories with AES-256-GCM before upload.',
            },
          ].map(({ icon: Icon, title, text }, idx) => (
            <li key={title} className="py-5 first:pt-1 last:pb-1 flex gap-4 items-start">
              <span className="w-9 h-9 shrink-0 inline-flex items-center justify-center bg-[var(--mo-plane)] border border-[var(--mo-hairline)] text-[var(--mo-ignite)]">
                <Icon className="w-4 h-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[10px] font-bold text-[var(--mo-ink-3)]">0{idx + 1}</span>
                  <h3 className="font-display text-base font-bold text-[var(--mo-ink)]">{title}</h3>
                </div>
                <p className="text-sm leading-relaxed text-[var(--mo-ink-2)] mt-1">{text}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
};

/* -------------------------------------------------------------------------- */
/* 4. How It Works                                                            */
/* -------------------------------------------------------------------------- */
const STEPS = [
  { n: '01', title: 'Calibrate in 2 minutes', text: 'A short guided setup captures your goals, habits, and daily rhythm.' },
  { n: '02', title: 'Your workspace assembles itself', text: 'Vossan builds your habits, missions, and daily plan into one clear command deck.' },
  { n: '03', title: 'Level up daily', text: 'Log progress, run focus blocks, and earn XP as your consistency compounds.' },
] as const;

export const HowItWorksSection: React.FC = () => (
  <section id="how" aria-labelledby="how-title" className={sectionWrap}>
    <SectionTitle code="04" kicker="HOW IT WORKS" id="how-title" title="From zero to calibrated in two minutes" />
    <Reveal as="ul" className="mt-10 grid gap-4 md:grid-cols-12 items-stretch">
      {STEPS.map((s, idx) => (
        <RevealItem
          as="li"
          key={s.n}
          className={idx === 0 ? 'md:col-span-5' : idx === 1 ? 'md:col-span-4' : 'md:col-span-3'}
        >
          <div className={`mo-bay relative h-full p-6 flex flex-col justify-between gap-6 overflow-hidden ${idx === 0 ? 'mo-bay-flagship' : ''}`}>
            <span
              aria-hidden="true"
              className="pointer-events-none select-none absolute -bottom-3 right-3 font-display text-[72px] font-black leading-none text-[var(--mo-ink)] opacity-[0.04]"
            >
              {s.n}
            </span>
            <span className="mo-invert-slab self-start px-2.5 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-[0.14em]">
              STEP {s.n}
            </span>
            <div className="relative z-10 space-y-2">
              <h3 className={`font-display font-extrabold text-[var(--mo-ink)] ${idx === 0 ? 'text-xl' : 'text-lg'}`}>
                {s.title}
              </h3>
              <p className="text-sm leading-relaxed text-[var(--mo-ink-2)]">{s.text}</p>
            </div>
          </div>
        </RevealItem>
      ))}
    </Reveal>
  </section>
);

/* -------------------------------------------------------------------------- */
/* 5. Social Proof & Open-Source Verification                                 */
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
    <div className="mt-10 mo-bay grid sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[var(--mo-hairline)]">
      <div className="p-6 space-y-1.5">
        <p className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--mo-ink-3)]">Automated Verification</p>
        <p className="font-display text-4xl font-black tabular-nums text-[var(--mo-ink)]">
          <Counter to={70} suffix="+" />
        </p>
        <p className="text-sm text-[var(--mo-ink-2)]">automated test suites</p>
      </div>
      <div className="p-6 space-y-1.5">
        <p className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--mo-ink-3)]">Local-First Core</p>
        <p className="font-display text-4xl font-black tabular-nums text-[var(--mo-emerald)]">
          <Counter to={0} prefix="$" />
        </p>
        <p className="text-sm text-[var(--mo-ink-2)]">to run locally, forever</p>
      </div>
      <a
        href={GITHUB_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="group p-6 space-y-1.5 block hover:bg-[var(--mo-plane-hi)] transition-colors"
      >
        <p className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--mo-ink-3)]">License &amp; Auditability</p>
        <p className="font-display text-3xl font-black text-[var(--mo-ink)] inline-flex items-center gap-2">
          <span>Open source</span>
          <ArrowRight className="w-5 h-5 text-[var(--mo-ignite)] transition-transform group-hover:translate-x-1" aria-hidden="true" />
        </p>
        <p className="text-sm text-[var(--mo-ink-2)]">{LICENSE_NAME} · inspect on GitHub</p>
      </a>
    </div>
    <ul className="mt-4 flex flex-wrap gap-2" aria-label="Security controls">
      {['CSP: STRICT', 'E2EE: AES-256-GCM', 'CSRF: ENFORCED', 'TURNSTILE: BOT SHIELD'].map((c) => (
        <li
          key={c}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 border border-[var(--mo-hairline)] bg-[var(--mo-plane)] font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--mo-emerald)]"
        >
          <span aria-hidden="true" className="h-1.5 w-1.5 bg-[var(--mo-emerald)]" />
          <span>{c}</span>
        </li>
      ))}
    </ul>
    {TESTIMONIALS.length > 0 && (
      <ul className="mt-8 grid gap-3 md:grid-cols-3" data-testid="testimonials">
        {TESTIMONIALS.map((t) => (
          <li key={t.name} className="mo-bay p-5">
            <blockquote className="text-base text-[var(--mo-ink)]">“{t.quote}”</blockquote>
            <p className="mt-3 font-mono text-xs text-[var(--mo-ink-2)]">
              {t.name}
              {t.role ? ` · ${t.role}` : ''}
            </p>
          </li>
        ))}
      </ul>
    )}
  </section>
);

/* -------------------------------------------------------------------------- */
/* 6. Pricing Teaser                                                          */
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

export const PricingTeaserSection: React.FC = () => (
  <section id="pricing" aria-labelledby="pricing-teaser-title" className={sectionWrap}>
    <SectionTitle
      code="06"
      kicker="TRANSPARENT PRICING"
      id="pricing-teaser-title"
      title="Free where it matters"
      sub="Local is free forever. Hosted extras are optional."
    />
    <div className="mt-10 grid gap-4 md:grid-cols-3 items-stretch">
      {PLAN_SUMMARY.map((p, i) => {
        const isFlagship = i === 0;
        const bullets = PLAN_BULLETS[p.id] ?? [];
        return (
          <div
            key={p.id}
            className={`mo-bay relative p-6 flex flex-col justify-between gap-5 overflow-hidden ${
              isFlagship ? 'mo-bay-flagship' : ''
            }`}
          >
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--mo-ink-3)]">
                  {p.tag}
                </span>
                {isFlagship && (
                  <span className="mo-invert-slab px-2 py-0.5 font-mono text-[9.5px] font-extrabold uppercase tracking-[0.12em]">
                    DEFAULT
                  </span>
                )}
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="font-display text-xl font-extrabold text-[var(--mo-ink)]">{p.name}</h3>
                <span className="font-display text-2xl font-black tabular-nums text-[var(--mo-ink)]">{p.price}</span>
              </div>
              <p className="text-sm leading-relaxed text-[var(--mo-ink-2)]">{p.blurb}</p>
              <ul className="space-y-2 pt-3 border-t border-[var(--mo-hairline)]">
                {bullets.map((b) => (
                  <li key={b} className="flex items-start gap-2 text-xs text-[var(--mo-ink-2)]">
                    <Check
                      className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                        isFlagship ? 'text-[var(--mo-ignite)]' : 'text-[var(--mo-emerald)]'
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
        className="inline-flex items-center gap-2 font-mono text-xs font-bold uppercase tracking-[0.12em] text-[var(--mo-ignite)] hover:underline"
      >
        <span>Compare all plans in detail</span>
        <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
      </Link>
    </div>
  </section>
);

/* -------------------------------------------------------------------------- */
/* 7. FAQ                                                                     */
/* -------------------------------------------------------------------------- */
export const FaqSection: React.FC = () => {
  const [open, setOpen] = useState<string | null>(FAQ_ITEMS[0]?.id ?? null);
  const baseId = useId();
  return (
    <section id="faq" aria-labelledby="faq-title" className={sectionWrap}>
      <SectionTitle code="07" kicker="FAQ" id="faq-title" title="Questions, answered" />
      <div className="mt-10 max-w-3xl divide-y divide-[var(--mo-hairline)] border-y border-[var(--mo-hairline)]">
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
                  className="w-full min-h-[56px] py-4 flex items-center justify-between gap-4 text-left text-base font-bold text-[var(--mo-ink)] hover:text-[var(--mo-ignite)] cursor-pointer transition-colors"
                >
                  <span className="inline-flex items-baseline gap-3 min-w-0">
                    <span className={`font-mono text-[11px] font-bold shrink-0 ${expanded ? 'text-[var(--mo-ignite)]' : 'text-[var(--mo-ink-3)]'}`}>
                      0{idx + 1}
                    </span>
                    <span>{item.question}</span>
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 shrink-0 text-[var(--mo-ignite)] transition-transform ${expanded ? 'rotate-180' : ''}`}
                    aria-hidden="true"
                  />
                </button>
              </h3>
              <div
                id={`${baseId}-${item.id}`}
                role="region"
                aria-labelledby={`${baseId}-${item.id}-btn`}
                hidden={!expanded}
                className="pb-4 pl-7 pr-4 text-sm sm:text-base leading-relaxed text-[var(--mo-ink-2)]"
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
/* 8. Final CTA Band                                                          */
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
      <p className="text-sm text-[var(--mo-emerald)]" role="status">
        Check your inbox to confirm.
      </p>
    );
  }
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
        className="flex-1 min-h-[44px] px-3 bg-[var(--mo-void)] border border-[var(--mo-hairline)] text-base text-[var(--mo-ink)]"
      />
      <button
        type="submit"
        disabled={state === 'sending'}
        className="mo-invert-slab min-h-[44px] px-4 font-mono text-xs font-bold uppercase tracking-[0.12em] cursor-pointer"
      >
        Get launch updates
      </button>
      {state === 'error' && (
        <p className="text-sm text-[var(--mo-ignite)]" role="alert">
          Could not subscribe right now.
        </p>
      )}
    </form>
  );
};

export const FinalCtaSection: React.FC<{ onLaunch: () => void }> = ({ onLaunch }) => (
  <section aria-labelledby="final-cta-title" className={sectionWrap}>
    <div className="mo-bay mo-bay-flagship relative overflow-hidden p-7 sm:p-10">
      <div className="relative z-10 grid gap-6 lg:grid-cols-12 items-center">
        <div className="lg:col-span-7 space-y-3 text-left">
          <div className="flex items-center gap-3">
            <span className="mo-invert-slab px-2.5 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-[0.16em]">
              READY TO START
            </span>
            <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--mo-ignite)]">
              LOCAL-FIRST
            </span>
          </div>
          <h2 id="final-cta-title" className="font-display text-3xl sm:text-4xl font-black tracking-[-0.03em] text-[var(--mo-ink)]">
            Put your life on the HUD.
          </h2>
          <p className="text-base text-[var(--mo-ink-2)] max-w-xl">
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
