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

const sectionWrap = 'obs-section relative max-w-7xl mx-auto px-4 sm:px-6 scroll-mt-16';

/* -------------------------------------------------------------------------- */
/* 1. Lazy-Loaded Reflective Playable Console                                 */
/* -------------------------------------------------------------------------- */
const DemoSkeleton: React.FC = () => (
  <div className="obs-chamfer mt-8 w-full" aria-hidden="true">
    <div className="obs-chamfer-face obs-console-pad flex flex-col min-h-[420px]">
      <div className="obs-stack-group flex items-center justify-between pb-4 border-b border-[var(--obs-hairline)]">
        <div className="h-7 w-40 bg-[var(--obs-l1)] animate-pulse" />
        <div className="h-9 w-56 bg-[var(--obs-l1)] animate-pulse" />
      </div>
      <div className="obs-well obs-panel-pad flex-1 flex flex-col">
        <div className="h-10 w-full bg-[var(--obs-hairline)] animate-pulse" />
        <div className="h-10 w-full bg-[var(--obs-hairline)] animate-pulse" />
        <div className="h-10 w-4/5 bg-[var(--obs-hairline)] animate-pulse" />
      </div>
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
/* 2. Asymmetric 8-Module Showcase (2 Flagship Sealed-Chamfer + 6 Machined)   */
/* -------------------------------------------------------------------------- */
const MicroInstrument: React.FC<{ icon: FeatureIconKey }> = ({ icon }) => {
  if (icon === 'habits') {
    const cells = [1, 3, 4, 2, 4, 4, 3, 2, 4, 3, 4, 4];
    return (
      <div aria-hidden="true" className="obs-stack-micro grid grid-cols-6">
        {cells.map((v, i) => (
          <span
            key={i}
            className="h-2"
            style={{
              backgroundColor: v >= 4 ? '#2EE6FF' : '#1D6BFF',
              opacity: 0.25 + v * 0.18,
            }}
          />
        ))}
      </div>
    );
  }
  if (icon === 'coach') {
    return (
      <div aria-hidden="true" className="obs-stack-micro flex items-end h-6">
        {[36, 74, 96, 52, 88, 44, 78, 62, 100, 48, 72, 56].map((h, i) => (
          <span
            key={i}
            className="flex-1"
            style={{
              height: `${h}%`,
              backgroundColor: i % 3 === 0 ? '#2EE6FF' : i % 3 === 1 ? '#1D6BFF' : '#EDF9FF',
              opacity: 0.48 + h / 210,
            }}
          />
        ))}
      </div>
    );
  }
  if (icon === 'goals') {
    return (
      <div aria-hidden="true" className="obs-stack-micro flex items-center">
        {[1, 1, 1, 1, 0, 0].map((filled, i) => (
          <span
            key={i}
            className="h-2 flex-1"
            style={{
              backgroundColor: filled ? (i === 3 ? '#2EE6FF' : '#1D6BFF') : 'var(--obs-heat-0)',
            }}
          />
        ))}
      </div>
    );
  }
  if (icon === 'planner') {
    return (
      <div aria-hidden="true" className="obs-stack-micro grid grid-cols-12 h-2">
        <span className="col-span-4 bg-[#1D6BFF]" />
        <span className="col-span-2 bg-[var(--obs-heat-0)]" />
        <span className="col-span-5 bg-[#2EE6FF]" />
        <span className="col-span-1 bg-[#FF5A1F]" />
      </div>
    );
  }
  if (icon === 'focus') {
    return (
      <div aria-hidden="true" className="obs-stack-tight flex items-center font-mono text-[10px] text-[var(--obs-accent)]">
        <span className="h-2 w-2 bg-[#2EE6FF] shadow-[0_0_6px_#2EE6FF]" />
        <span className="h-1 flex-1 bg-[var(--obs-heat-0)] overflow-hidden">
          <span className="block h-full w-3/4 bg-gradient-to-r from-[#1D6BFF] to-[#2EE6FF]" />
        </span>
        <span className="tabular-nums">25:00</span>
      </div>
    );
  }
  if (icon === 'workouts') {
    return (
      <div aria-hidden="true" className="obs-stack-micro flex items-end h-6">
        {[40, 58, 72, 66, 86, 94].map((h, i) => (
          <span
            key={i}
            className="flex-1"
            style={{
              height: `${h}%`,
              backgroundColor: i >= 4 ? '#2EE6FF' : '#1D6BFF',
              opacity: 0.45 + i * 0.1,
            }}
          />
        ))}
      </div>
    );
  }
  if (icon === 'nutrition') {
    return (
      <div aria-hidden="true" className="obs-stack-micro flex h-2">
        <span className="w-[42%] bg-[#00E599]" />
        <span className="w-[34%] bg-[#2EE6FF]" />
        <span className="w-[24%] bg-[#1D6BFF]" />
      </div>
    );
  }
  return (
    <div aria-hidden="true" className="obs-stack-micro flex items-center h-4">
      {[30, 55, 85, 100, 85, 55, 30, 55, 85, 100].map((h, i) => (
        <span
          key={i}
          className="flex-1 bg-[#2EE6FF]"
          style={{ height: `${h}%`, opacity: 0.35 + h / 160 }}
        />
      ))}
    </div>
  );
};

export const ModulesSection: React.FC = () => {
  const ordered = [
    ...FEATURE_MODULES.filter((m) => m.icon === 'coach' || m.icon === 'habits'),
    ...FEATURE_MODULES.filter((m) => m.icon !== 'coach' && m.icon !== 'habits'),
  ];

  return (
    <section id="modules" aria-labelledby="modules-title" className={sectionWrap}>
      <SectionTitle
        code="02"
        kicker="SYSTEM MODULES"
        id="modules-title"
        title="Eight modules, one local vault"
        sub="Every check-in, workout, meal, and focus block feeds your daily rhythm without leaving your device."
      />
      <Reveal as="ul" data-testid="modules-grid" className="obs-well obs-group-pad mt-8 grid grid-cols-1 md:grid-cols-12">
        {ordered.map((m) => {
          const Icon = FEATURE_ICONS[m.icon];
          const isFlagship = m.icon === 'coach' || m.icon === 'habits';
          return (
            <RevealItem
              as="li"
              key={m.slug}
              className={isFlagship ? 'md:col-span-6' : 'md:col-span-6 lg:col-span-4'}
            >
              {isFlagship ? (
                <Link
                  to={`/features/${m.slug}`}
                  data-testid={`module-card-${m.slug}`}
                  className="obs-chamfer group block h-full focus-visible:outline-2 focus-visible:outline-[var(--obs-cryo)]"
                >
                  <div className="obs-chamfer-face obs-panel-pad h-full flex flex-col justify-between">
                    <div className="obs-stack-group grid sm:grid-cols-12 items-center">
                      <div className="obs-stack-tight sm:col-span-7 flex flex-col">
                        <div className="obs-stack-tight flex items-center">
                          <span className="obs-well w-8 h-8 inline-flex items-center justify-center text-[var(--obs-accent)]">
                            <Icon className="w-4 h-4" aria-hidden="true" />
                          </span>
                          <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--obs-accent)]">
                            Core System
                          </span>
                        </div>
                        <h3 className="font-display text-lg font-bold text-[var(--obs-ink)]">
                          {m.name}
                        </h3>
                        <p className="text-sm leading-relaxed text-[var(--obs-ink-secondary)]">
                          {m.tagline}
                        </p>
                      </div>
                      <div className="sm:col-span-5">
                        <div className="obs-well p-4">
                          <MicroInstrument icon={m.icon} />
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center justify-between pt-4 border-t border-[var(--obs-hairline)]">
                      <span className="obs-stack-tight inline-flex items-center font-mono text-xs uppercase tracking-[0.1em] font-semibold text-[var(--obs-accent)]">
                        <span>Explore module</span>
                        <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" aria-hidden="true" />
                      </span>
                    </div>
                  </div>
                </Link>
              ) : (
                <Link
                  to={`/features/${m.slug}`}
                  data-testid={`module-card-${m.slug}`}
                  className="obs-bay obs-panel-pad group h-full flex flex-col justify-between focus-visible:outline-2 focus-visible:outline-[var(--obs-cryo)]"
                >
                  <div className="obs-stack-group flex flex-col">
                    <div className="obs-stack-tight flex items-center">
                      <span className="obs-well w-8 h-8 inline-flex items-center justify-center text-[var(--obs-accent)]">
                        <Icon className="w-4 h-4" aria-hidden="true" />
                      </span>
                      <h3 className="font-display text-base font-bold text-[var(--obs-ink)]">
                        {m.name}
                      </h3>
                    </div>
                    <p className="text-sm leading-relaxed text-[var(--obs-ink-secondary)]">
                      {m.tagline}
                    </p>
                    <div className="obs-well p-4">
                      <MicroInstrument icon={m.icon} />
                    </div>
                  </div>
                  <div className="flex items-center justify-between pt-4 border-t border-[var(--obs-hairline)]">
                    <span className="obs-stack-tight inline-flex items-center font-mono text-xs uppercase tracking-[0.1em] font-semibold text-[var(--obs-accent)]">
                      <span>Explore module</span>
                      <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" aria-hidden="true" />
                    </span>
                  </div>
                </Link>
              )}
            </RevealItem>
          );
        })}
      </Reveal>
      <div className="obs-stack-group mt-4 pt-4 border-t border-[var(--obs-hairline)] flex flex-wrap items-center">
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
/* 3. Privacy Architecture (Chamfered SVG Armor Nodes + Cobalt Optical Flow)  */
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
        sub="Local-only is the permanent default; end-to-end encrypted sync is opt-in."
      />
      <div className="obs-stack-module mt-8 grid lg:grid-cols-[1.45fr_1fr] items-center">
        <div className="obs-chamfer">
          <div className="obs-chamfer-face obs-panel-pad flex flex-col">
            <div className="obs-stack-group flex flex-wrap items-center justify-between pb-4 border-b border-[var(--obs-hairline)]">
              <div className="obs-well obs-stack-micro inline-flex p-1" role="group" aria-label="Privacy architecture mode">
                <button
                  type="button"
                  data-testid="privacy-mode-local"
                  aria-pressed={mode === 'local'}
                  onClick={() => setMode('local')}
                  className={`relative min-h-[36px] px-4 font-mono text-xs uppercase tracking-[0.1em] cursor-pointer transition-colors ${
                    mode === 'local' ? 'text-[var(--obs-ink)] font-semibold' : 'text-[var(--obs-ink-secondary)] hover:text-[var(--obs-ink)]'
                  }`}
                >
                  {mode === 'local' && (
                    <motion.span
                      layoutId={`${toggleId}-privacy-blade`}
                      className="absolute inset-x-1 bottom-0 h-[2px] bg-[var(--obs-cryo)]"
                      transition={reducedMotion ? { duration: 0 } : { duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                      aria-hidden="true"
                    />
                  )}
                  <span className="relative z-10">Local-Only</span>
                </button>
                <button
                  type="button"
                  data-testid="privacy-mode-e2ee"
                  aria-pressed={mode === 'e2ee'}
                  onClick={() => setMode('e2ee')}
                  className={`relative min-h-[36px] px-4 font-mono text-xs uppercase tracking-[0.1em] cursor-pointer transition-colors ${
                    mode === 'e2ee' ? 'text-[#00E599] font-semibold' : 'text-[var(--obs-ink-secondary)] hover:text-[var(--obs-ink)]'
                  }`}
                >
                  {mode === 'e2ee' && (
                    <motion.span
                      layoutId={`${toggleId}-privacy-blade`}
                      className="absolute inset-x-1 bottom-0 h-[2px] bg-[#00E599]"
                      transition={reducedMotion ? { duration: 0 } : { duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                      aria-hidden="true"
                    />
                  )}
                  <span className="relative z-10">Optional E2EE</span>
                </button>
              </div>
              <span
                data-testid="privacy-mode-status"
                className="font-mono text-xs font-semibold uppercase tracking-[0.12em] text-[#00E599]"
              >
                {mode === 'local' ? '0 bytes uploaded' : 'AES-256-GCM active'}
              </span>
            </div>

            <div className="obs-well p-4">
              <svg viewBox="0 0 600 280" className="w-full h-auto" role="img" aria-labelledby="privacy-diagram-desc">
                <desc id="privacy-diagram-desc">
                  Data flow diagram comparing Local-Only default mode (0 bytes uploaded, direct BYOK AI link)
                  and Optional E2EE Sync (AES-256-GCM encrypted tunnel where Vossan servers never see your key).
                </desc>

                <path
                  d="M210 132 L110 132 L110 92"
                  fill="none"
                  stroke="#1D6BFF"
                  strokeWidth="1.8"
                  strokeOpacity="0.45"
                />
                <path
                  d="M210 132 L110 132 L110 92"
                  fill="none"
                  stroke="#2EE6FF"
                  strokeWidth="2.4"
                  strokeDasharray="18 140"
                  className={reducedMotion ? undefined : 'mecha-packet-flow'}
                />

                <path
                  d="M390 164 L495 164 L495 204"
                  fill="none"
                  stroke={mode === 'e2ee' ? '#00E599' : 'var(--obs-rim-muted)'}
                  strokeWidth={mode === 'e2ee' ? '1.8' : '1.2'}
                  strokeDasharray={mode === 'e2ee' ? undefined : '4 6'}
                  strokeOpacity={mode === 'e2ee' ? '0.65' : '0.45'}
                />
                {mode === 'e2ee' && (
                  <path
                    d="M390 164 L495 164 L495 204"
                    fill="none"
                    stroke="#00E599"
                    strokeWidth="2.6"
                    strokeDasharray="22 140"
                    className={reducedMotion ? undefined : 'mecha-packet-flow'}
                  />
                )}

                <g fontFamily="var(--font-mono)" fontSize="11.5" letterSpacing="1.2">
                  <polygon
                    points="222,104 390,104 390,174 378,186 210,186 210,116"
                    fill="var(--obs-door-mid)"
                    stroke="#2EE6FF"
                    strokeWidth="1.8"
                  />
                  <text x="300" y="138" textAnchor="middle" fill="var(--obs-ink)" fontWeight="700">
                    YOUR DEVICE
                  </text>
                  <text x="300" y="158" textAnchor="middle" fill="var(--obs-accent)" fontSize="10.5">
                    LOCAL INDEXEDDB VAULT
                  </text>

                  <polygon
                    points="30,22 192,22 192,82 182,92 20,92 20,32"
                    fill="var(--obs-door-mid)"
                    stroke="#1D6BFF"
                    strokeWidth="1.5"
                  />
                  <text x="106" y="52" textAnchor="middle" fill="var(--obs-ink)" fontWeight="600">
                    YOUR AI PROVIDER
                  </text>
                  <text x="106" y="72" textAnchor="middle" fill="var(--obs-ink-secondary)" fontSize="10">
                    DIRECT · BYOK ONLY
                  </text>

                  <polygon
                    points="418,204 580,204 580,264 570,274 408,274 408,214"
                    fill="var(--obs-door-mid)"
                    stroke={mode === 'e2ee' ? '#00E599' : 'var(--obs-rim-muted)'}
                    strokeWidth="1.5"
                    strokeDasharray={mode === 'e2ee' ? undefined : '5 4'}
                    opacity={mode === 'e2ee' ? 1 : 0.6}
                  />
                  <text x="494" y="234" textAnchor="middle" fill="var(--obs-ink)" fontWeight="600">
                    CLOUDFLARE E2EE
                  </text>
                  <text
                    x="494"
                    y="254"
                    textAnchor="middle"
                    fill={mode === 'e2ee' ? '#00E599' : 'var(--obs-ink-muted)'}
                    fontSize="10"
                  >
                    {mode === 'e2ee' ? 'CIPHERTEXT ONLY' : 'DISCONNECTED'}
                  </text>

                  <polygon
                    points="418,24 580,24 580,72 570,82 408,82 408,34"
                    fill="none"
                    stroke="var(--obs-rim-muted)"
                    strokeDasharray="3 4"
                  />
                  <text x="494" y="48" textAnchor="middle" fontSize="10.5" fill="var(--obs-ink-secondary)">
                    VOSSAN SERVERS
                  </text>
                  <text x="494" y="66" textAnchor="middle" fontSize="10" fill="#FF5A1F">
                    ZERO KEY ACCESS
                  </text>
                </g>

                <g fontFamily="var(--font-mono)" fontSize="9.5" fill="var(--obs-ink-secondary)">
                  <text x="106" y="152" textAnchor="middle">DIRECT · YOUR KEY</text>
                  <text x="494" y="152" textAnchor="middle" fill={mode === 'e2ee' ? '#00E599' : 'var(--obs-ink-muted)'}>
                    {mode === 'e2ee' ? 'AES-256-GCM ENCRYPTED' : 'NO SYNC TRAFFIC'}
                  </text>
                </g>
              </svg>
            </div>
          </div>
        </div>

        <ul className="divide-y divide-[var(--obs-hairline)]">
          {[
            {
              icon: Lock,
              color: '#2EE6FF',
              title: 'Local vault',
              text: 'Everything is stored in IndexedDB on your device. No account required.',
            },
            {
              icon: Brain,
              color: '#1D6BFF',
              title: 'Direct AI link',
              text: 'Browser-direct by default — your API key stays in your browser in default mode.',
            },
            {
              icon: Shield,
              color: '#00E599',
              title: 'Encrypted sync, opt-in',
              text: 'Premium sync encrypts sensitive categories with AES-256-GCM before upload.',
            },
          ].map(({ icon: Icon, color, title, text }) => (
            <li key={title} className="obs-stack-group relative py-4 first:pt-0 last:pb-0 pl-4 flex items-start">
              <span
                aria-hidden="true"
                className="pointer-events-none absolute left-0 top-4 bottom-4 w-[2px]"
                style={{ backgroundColor: color }}
              />
              <span
                className="obs-well w-8 h-8 shrink-0 inline-flex items-center justify-center"
                style={{ color }}
              >
                <Icon className="w-4 h-4" aria-hidden="true" />
              </span>
              <div className="obs-stack-micro min-w-0 flex flex-col">
                <h3 className="font-display text-sm font-bold text-[var(--obs-ink)]">{title}</h3>
                <p className="text-sm leading-relaxed text-[var(--obs-ink-secondary)]">{text}</p>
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
  { n: '01', title: 'Calibrate in 2 minutes', text: 'A short guided conversation captures your goals, habits, and routine.' },
  { n: '02', title: 'Your HUD assembles itself', text: 'Vossan builds your habits, missions, and daily plan into one workspace.' },
  { n: '03', title: 'Level up daily', text: 'Log progress, run focus sessions, and earn XP as your routine compounds.' },
] as const;

export const HowItWorksSection: React.FC = () => (
  <section id="how" aria-labelledby="how-title" className={sectionWrap}>
    <SectionTitle code="04" kicker="HOW IT WORKS" id="how-title" title="From zero to calibrated in two minutes" />
    <Reveal as="ul" className="obs-stack-group mt-8 grid md:grid-cols-12 items-stretch">
      {STEPS.map((s, idx) => (
        <RevealItem
          as="li"
          key={s.n}
          className={idx === 0 ? 'md:col-span-5' : idx === 1 ? 'md:col-span-4' : 'md:col-span-3'}
        >
          <div className="obs-bay obs-panel-pad relative h-full flex flex-col justify-between overflow-hidden">
            <span
              aria-hidden="true"
              className="pointer-events-none select-none absolute -bottom-2 right-4 font-hud text-[64px] font-black leading-none text-[var(--obs-ink)] opacity-[0.05]"
            >
              {s.n}
            </span>
            <span className="obs-invert-slab self-start px-3 py-1 font-mono text-[11px] font-bold uppercase tracking-[0.14em]">
              Phase {s.n}
            </span>
            <div className="obs-stack-tight relative z-10 flex flex-col">
              <h3 className="font-display text-lg font-bold text-[var(--obs-ink)]">{s.title}</h3>
              <p className="text-sm leading-relaxed text-[var(--obs-ink-secondary)]">{s.text}</p>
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
    <div className="obs-bay mt-8 grid sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[var(--obs-hairline)]">
      <div className="obs-stack-tight p-6 flex flex-col">
        <p className="font-mono text-xs uppercase tracking-[0.12em] text-[var(--obs-ink-muted)]">Automated Verification</p>
        <p className="font-display text-4xl font-bold tabular-nums text-[var(--obs-ink)]">
          <Counter to={70} suffix="+" />
        </p>
        <p className="text-sm text-[var(--obs-ink-secondary)]">automated test suites</p>
      </div>
      <div className="obs-stack-tight p-6 flex flex-col">
        <p className="font-mono text-xs uppercase tracking-[0.12em] text-[var(--obs-ink-muted)]">Local-First Core</p>
        <p className="font-display text-4xl font-bold tabular-nums text-[#00E599]">
          <Counter to={0} prefix="$" />
        </p>
        <p className="text-sm text-[var(--obs-ink-secondary)]">to run locally, forever</p>
      </div>
      <a
        href={GITHUB_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="obs-stack-tight group p-6 flex flex-col hover:bg-[var(--obs-cobalt)]/8 transition-colors"
      >
        <p className="font-mono text-xs uppercase tracking-[0.12em] text-[var(--obs-ink-muted)]">License &amp; Auditability</p>
        <p className="obs-stack-tight font-display text-3xl font-bold text-[var(--obs-ink)] inline-flex items-center">
          <span>Open source</span>
          <ArrowRight className="w-5 h-5 text-[var(--obs-accent)] transition-transform group-hover:translate-x-1" aria-hidden="true" />
        </p>
        <p className="text-sm text-[var(--obs-ink-secondary)]">{LICENSE_NAME} · inspect on GitHub</p>
      </a>
    </div>
    <ul className="obs-stack-tight mt-4 flex flex-wrap" aria-label="Security controls">
      {['Strict CSP', 'AES-256-GCM E2EE', 'CSRF Enforced', 'Turnstile Shield'].map((c) => (
        <li
          key={c}
          className="obs-well obs-stack-tight inline-flex items-center px-3 py-1 font-mono text-xs uppercase tracking-[0.1em] text-[#00E599]"
        >
          <span aria-hidden="true" className="h-2 w-2 rounded-full bg-[#00E599]" />
          <span>{c}</span>
        </li>
      ))}
    </ul>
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
    <div className="obs-stack-group mt-8 grid md:grid-cols-3 items-stretch">
      {PLAN_SUMMARY.map((p, i) => {
        const isFlagship = i === 0;
        const bullets = PLAN_BULLETS[p.id] ?? [];
        const body = (
          <div className="obs-stack-group flex flex-col">
            <div className="obs-stack-tight flex items-center justify-between">
              <span className={`font-mono text-xs font-semibold uppercase tracking-[0.12em] ${isFlagship ? 'text-[var(--obs-accent)]' : 'text-[var(--obs-ink-muted)]'}`}>
                {p.tag}
              </span>
              {isFlagship && (
                <span className="obs-invert-slab px-2 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.12em]">
                  DEFAULT
                </span>
              )}
            </div>
            <div className="obs-stack-tight flex items-baseline justify-between">
              <h3 className="font-display text-xl font-bold text-[var(--obs-ink)]">{p.name}</h3>
              <span className="font-display text-2xl font-bold tabular-nums text-[var(--obs-ink)]">{p.price}</span>
            </div>
            <p className="text-sm leading-relaxed text-[var(--obs-ink-secondary)]">{p.blurb}</p>
            <ul className="obs-stack-tight flex flex-col pt-4 border-t border-[var(--obs-hairline)]">
              {bullets.map((b) => (
                <li key={b} className="obs-stack-tight flex items-start text-xs text-[var(--obs-ink-secondary)]">
                  <Check
                    className={`w-4 h-4 shrink-0 ${isFlagship ? 'text-[var(--obs-accent)]' : 'text-[#00E599]'}`}
                    aria-hidden="true"
                  />
                  <span>{b}</span>
                </li>
              ))}
            </ul>
          </div>
        );

        return isFlagship ? (
          <div key={p.id} className="obs-chamfer h-full">
            <div className="obs-chamfer-face obs-panel-pad h-full flex flex-col justify-between">{body}</div>
          </div>
        ) : (
          <div key={p.id} className="obs-bay obs-panel-pad h-full flex flex-col justify-between">
            {body}
          </div>
        );
      })}
    </div>
    <div className="mt-6">
      <Link
        to="/pricing"
        className="obs-stack-tight inline-flex items-center font-mono text-xs uppercase tracking-[0.12em] font-semibold text-[var(--obs-accent)] hover:underline"
      >
        <span>Compare all plans in detail</span>
        <ArrowRight className="w-4 h-4" aria-hidden="true" />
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
      <div className="mt-8 max-w-3xl divide-y divide-[var(--obs-hairline)] border-y border-[var(--obs-hairline)]">
        {FAQ_ITEMS.map((item, idx) => {
          const expanded = open === item.id;
          return (
            <div key={item.id}>
              <h3>
                <button
                  type="button"
                  aria-expanded={expanded}
                  aria-controls={`${baseId}-${item.id}`}
                  id={`${baseId}-${item.id}-btn`}
                  onClick={() => setOpen(expanded ? null : item.id)}
                  className="obs-stack-group w-full min-h-[56px] py-4 flex items-center justify-between text-left text-base font-semibold text-[var(--obs-ink)] hover:text-[var(--obs-accent)] cursor-pointer transition-colors"
                >
                  <span className="obs-stack-group inline-flex items-baseline min-w-0">
                    <span className="font-mono text-xs font-semibold text-[var(--obs-ink-muted)] shrink-0">
                      0{idx + 1}
                    </span>
                    <span>{item.question}</span>
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 shrink-0 text-[var(--obs-accent)] transition-transform ${expanded ? 'rotate-180' : ''}`}
                    aria-hidden="true"
                  />
                </button>
              </h3>
              <div
                id={`${baseId}-${item.id}`}
                role="region"
                aria-labelledby={`${baseId}-${item.id}-btn`}
                hidden={!expanded}
                className="pb-4 pl-8 pr-4 text-sm sm:text-base leading-relaxed text-[var(--obs-ink-secondary)]"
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
      <p className="text-sm text-[#00E599]" role="status">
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
    <div className="obs-chamfer">
      <div className="obs-chamfer-face obs-panel-pad sm:p-8">
        <div className="obs-stack-pad grid lg:grid-cols-12 items-center">
          <div className="obs-stack-group lg:col-span-7 flex flex-col text-left">
            <span className="obs-invert-slab self-start px-3 py-1 font-mono text-xs font-bold uppercase tracking-[0.14em]">
              READY TO START
            </span>
            <h2 id="final-cta-title" className="hud-h2 text-[var(--obs-ink)]">
              Put your life on the HUD.
            </h2>
            <p className="text-base text-[var(--obs-ink-secondary)] max-w-xl">
              Free, private, and yours. No account needed to start.
            </p>
          </div>
          <div className="obs-stack-group lg:col-span-5 flex flex-col items-start lg:items-end">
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
  </section>
);
