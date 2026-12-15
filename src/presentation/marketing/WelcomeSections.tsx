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
import { MechaCard as GlassPanel } from './MechaSurface';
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

/** Module-Specific Dominant Spectral Accents (Google AI-Era + Obsidian Mecha) */
const MODULE_ACCENTS: Record<FeatureIconKey, { color: string; spectral?: boolean }> = {
  habits: { color: '#0EE89A' },
  coach: { color: '#7C6CFF', spectral: true },
  goals: { color: '#7C6CFF' },
  planner: { color: '#FF6B1A' },
  focus: { color: '#2CF6FF' },
  workouts: { color: '#FF6B1A' },
  nutrition: { color: '#0EE89A' },
  breathing: { color: '#67D9FF' },
};

const sectionWrap = 'relative max-w-7xl mx-auto px-4 sm:px-6 py-16 sm:py-24 scroll-mt-16';

/* -------------------------------------------------------------------------- */
/* 1. Playable "Vossan OS Live Terminal" (Code-Split via React.lazy)          */
/* -------------------------------------------------------------------------- */
const LiveDemoSkeleton: React.FC = () => (
  <div
    className="mt-8 border border-[var(--border-strong)] bg-[var(--surface-panel)] overflow-hidden"
    aria-busy="true"
    aria-label="Loading Vossan OS live terminal"
  >
    <div className="px-4 sm:px-6 py-3 border-b border-[var(--border-subtle)] flex items-center justify-between gap-3">
      <div className="flex items-center gap-3">
        <span className="h-5 w-32 bg-[var(--surface-subtle)]" />
        <span className="h-3 w-28 bg-[var(--surface-subtle)]" />
      </div>
      <span className="h-7 w-16 bg-[var(--surface-subtle)]" />
    </div>
    <div className="px-4 sm:px-6 py-2.5 border-b border-[var(--border-subtle)] flex items-center gap-3">
      <span className="h-8 w-28 bg-[var(--surface-subtle)]" />
      <span className="h-8 w-24 bg-[var(--surface-subtle)]" />
      <span className="h-8 w-24 bg-[var(--surface-subtle)]" />
    </div>
    <div className="p-4 sm:p-6 min-h-[430px] flex flex-col gap-4">
      <div className="h-[72px] w-full bg-[var(--surface-subtle)]/75" />
      <div className="h-11 w-full bg-[var(--surface-subtle)]/60" />
      <div className="space-y-2.5">
        <div className="h-14 w-full bg-[var(--surface-subtle)]/65" />
        <div className="h-14 w-full bg-[var(--surface-subtle)]/55" />
        <div className="h-14 w-full bg-[var(--surface-subtle)]/45" />
      </div>
    </div>
  </div>
);

export const LiveDemoSection: React.FC<{ onLaunch: () => void }> = ({ onLaunch }) => (
  <section id="demo" aria-labelledby="demo-title" className={sectionWrap}>
    <SectionTitle
      code="01"
      kicker="INTERACTIVE SYSTEM TERMINAL"
      id="demo-title"
      title="Live Command Deck"
      sub="Plan directives on the 06:00–23:00 Chrono-Ruler, hand off straight into the Chrono-Reactor, and arm daily cadence latches — 100% in-memory with zero storage writes."
    />
    <Suspense fallback={<LiveDemoSkeleton />}>
      <WelcomeLiveDemo onLaunch={onLaunch} />
    </Suspense>
  </section>
);

/* -------------------------------------------------------------------------- */
/* 2. Modules Grid ("Systems online") with Module-Specific Spectral Accents   */
/* -------------------------------------------------------------------------- */
const MicroInstrument: React.FC<{ icon: FeatureIconKey; accent: string }> = ({ icon, accent }) => {
  if (icon === 'habits') {
    const cells = [1, 3, 4, 2, 4, 4, 3, 2, 4, 3, 4, 4];
    return (
      <div aria-hidden="true" className="grid grid-cols-6 gap-1">
        {cells.map((v, i) => (
          <span
            key={i}
            className="h-2"
            style={{
              backgroundColor: v >= 4 ? '#0EE89A' : '#2CF6FF',
              opacity: 0.24 + v * 0.19,
            }}
          />
        ))}
      </div>
    );
  }
  if (icon === 'coach') {
    return (
      <div aria-hidden="true" className="flex items-end gap-1 h-5">
        {[35, 72, 95, 50, 88, 42, 78, 62, 100, 48, 70, 54].map((h, i) => (
          <span
            key={i}
            className="flex-1"
            style={{
              height: `${h}%`,
              backgroundColor: i % 3 === 0 ? '#2CF6FF' : i % 3 === 1 ? '#7C6CFF' : '#0EE89A',
              opacity: 0.55 + h / 220,
            }}
          />
        ))}
      </div>
    );
  }
  if (icon === 'goals') {
    return (
      <div aria-hidden="true" className="flex items-center gap-1">
        {[1, 1, 1, 1, 0, 0].map((filled, i) => (
          <span
            key={i}
            className="h-2 flex-1"
            style={{
              backgroundColor: filled ? accent : 'var(--surface-subtle)',
              border: '1px solid var(--border-subtle)',
            }}
          />
        ))}
      </div>
    );
  }
  if (icon === 'planner') {
    return (
      <div aria-hidden="true" className="grid grid-cols-12 gap-1 h-2.5">
        <span className="col-span-4 bg-[#FF6B1A]/90" />
        <span className="col-span-2 bg-[var(--surface-subtle)]" />
        <span className="col-span-5 bg-[#2CF6FF]/85" />
        <span className="col-span-1 bg-[#FF6B1A]" />
      </div>
    );
  }
  if (icon === 'focus') {
    return (
      <div aria-hidden="true" className="flex items-center gap-2 font-mono text-[10px] text-[#2CF6FF]">
        <span className="h-2 w-2 bg-[#0EE89A] shadow-[0_0_6px_#0EE89A]" />
        <span className="h-[3px] flex-1 bg-[var(--surface-subtle)] overflow-hidden">
          <span className="block h-full w-3/4 bg-gradient-to-r from-[#2CF6FF] to-[#0EE89A]" />
        </span>
        <span>25:00</span>
      </div>
    );
  }
  if (icon === 'workouts') {
    return (
      <div aria-hidden="true" className="flex items-end gap-1.5 h-5">
        {[40, 58, 72, 65, 86, 94].map((h, i) => (
          <span
            key={i}
            className="flex-1"
            style={{
              height: `${h}%`,
              backgroundColor: i >= 4 ? '#FF6B1A' : 'var(--highlight-primary)',
              opacity: 0.45 + i * 0.1,
            }}
          />
        ))}
      </div>
    );
  }
  if (icon === 'nutrition') {
    return (
      <div aria-hidden="true" className="flex gap-1 h-2.5">
        <span className="w-[42%] bg-[#0EE89A]" />
        <span className="w-[34%] bg-[#2CF6FF]" />
        <span className="w-[24%] bg-[var(--highlight-primary)]" />
      </div>
    );
  }
  return (
    <div aria-hidden="true" className="flex items-center gap-1">
      <span className="h-2 w-1/4 bg-[#67D9FF]/85" />
      <span className="h-2 w-1/4 bg-[var(--border-strong)]" />
      <span className="h-2 w-1/4 bg-[#2CF6FF]/80" />
      <span className="h-2 w-1/4 bg-[var(--surface-subtle)]" />
    </div>
  );
};

export const ModulesSection: React.FC = () => (
  <section id="modules" aria-labelledby="modules-title" className={sectionWrap}>
    <SectionTitle
      code="02"
      kicker="SYSTEMS ONLINE"
      id="modules-title"
      title="Eight modules, one local vault"
      sub="Every check-in, workout, meal, and focus block feeds your Daily Core without leaving your device."
    />
    <Reveal as="ul" className="mt-8 grid grid-cols-1 md:grid-cols-12 gap-4">
      {FEATURE_MODULES.map((m, idx) => {
        const Icon = FEATURE_ICONS[m.icon];
        const accent = MODULE_ACCENTS[m.icon];
        const isFlagship = idx < 2;
        return (
          <RevealItem
            as="li"
            key={m.slug}
            className={isFlagship ? 'md:col-span-6' : 'md:col-span-6 lg:col-span-4'}
          >
            <Link
              to={`/features/${m.slug}`}
              className={`${
                isFlagship ? 'vossan-bay-hero' : 'vossan-bay'
              } vossan-interactive group relative h-full p-5 flex flex-col justify-between gap-4 overflow-hidden focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-primary)]`}
            >
              {/* Module-Colored Top Optical Accent Hairline */}
              {accent.spectral ? (
                <span aria-hidden="true" className="ai-spectral-rail pointer-events-none absolute top-0 inset-x-0 h-[2px]" />
              ) : (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute top-0 inset-x-0 h-[2px] opacity-80 group-hover:opacity-100 transition-opacity"
                  style={{ background: `linear-gradient(90deg, ${accent.color} 0%, transparent 86%)` }}
                />
              )}
              <div className={isFlagship ? 'grid sm:grid-cols-12 gap-4 items-center relative z-10' : 'space-y-3 relative z-10'}>
                <div className={isFlagship ? 'sm:col-span-7 space-y-2' : 'space-y-2.5'}>
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="w-8 h-8 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-subtle)]/70 dark:bg-[var(--vossan-l2-chassis)] inline-flex items-center justify-center"
                      style={{ color: accent.color }}
                    >
                      <Icon className="w-4 h-4" />
                    </span>
                    <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--ink-muted)]">
                      {m.code}
                    </span>
                  </div>
                  <h3 className={`font-display font-bold text-[var(--ink-primary)] ${isFlagship ? 'text-lg' : 'text-base'}`}>
                    {m.name}
                  </h3>
                  <p className="text-sm leading-relaxed text-[var(--ink-secondary)]">{m.tagline}</p>
                </div>
                <div className={isFlagship ? 'sm:col-span-5' : ''}>
                  <div className="chamfer-xs border border-[var(--border-subtle)]/80 bg-[var(--surface-subtle)]/50 dark:bg-[var(--vossan-l0-void)]/85 p-3">
                    <MicroInstrument icon={m.icon} accent={accent.color} />
                  </div>
                </div>
              </div>
              <div className="flex items-center justify-between pt-2.5 border-t border-[var(--border-subtle)]/60 relative z-10">
                <span
                  className="inline-flex items-center gap-1 font-mono text-[11px] uppercase tracking-[0.1em] font-semibold"
                  style={{ color: accent.color }}
                >
                  Inspect module{' '}
                  <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-1" aria-hidden="true" />
                </span>
                <span className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-[var(--ink-muted)]">
                  {isFlagship ? 'CORE SYSTEM' : 'MODULE'}
                </span>
              </div>
            </Link>
          </RevealItem>
        );
      })}
    </Reveal>
    <div className="mt-4 pt-3 border-t border-[var(--border-subtle)]/70 flex flex-wrap items-center gap-x-4 gap-y-2">
      <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--ink-muted)]">
        Also built in:
      </span>
      {EXTRA_SYSTEMS.map((s) => (
        <span key={s} className="font-mono text-[11px] text-[var(--ink-secondary)]">
          {s}
        </span>
      ))}
    </div>
  </section>
);

/* -------------------------------------------------------------------------- */
/* 3. Interactive Privacy Data-Flow Diagram (Local-Only vs Optional E2EE)     */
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
        sub="Inspect the live data-routing schematic below. Local-only is the permanent default; encrypted sync is opt-in."
      />
      <div className="mt-8 grid gap-8 lg:grid-cols-[1.45fr_1fr] items-center">
        <div className="chamfer-md border border-[var(--border-subtle)] dark:border-[var(--border-subtle)] bg-[var(--surface-panel)] dark:bg-[var(--vossan-l1-well)] p-4 sm:p-6 space-y-4">
          {/* Recessed .mecha-trough mode switch */}
          <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--border-subtle)]">
            <div className="mecha-trough inline-flex gap-1 p-1" role="group" aria-label="Privacy architecture mode">
              <button
                type="button"
                data-testid="privacy-mode-local"
                aria-pressed={mode === 'local'}
                onClick={() => setMode('local')}
                className={`relative min-h-[36px] px-3.5 font-mono text-[11px] uppercase tracking-[0.1em] cursor-pointer transition-colors ${
                  mode === 'local' ? 'text-[var(--ink-primary)] font-semibold' : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                }`}
              >
                {mode === 'local' && (
                  <motion.span
                    layoutId={`${toggleId}-privacy-blade`}
                    className="mecha-trough-slider absolute inset-0 z-0"
                    transition={reducedMotion ? { duration: 0 } : { duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                    aria-hidden="true"
                  />
                )}
                <span className="relative z-10">Local-Only (Default)</span>
              </button>
              <button
                type="button"
                data-testid="privacy-mode-e2ee"
                aria-pressed={mode === 'e2ee'}
                onClick={() => setMode('e2ee')}
                className={`relative min-h-[36px] px-3.5 font-mono text-[11px] uppercase tracking-[0.1em] cursor-pointer transition-colors ${
                  mode === 'e2ee' ? 'text-[var(--signal-emerald)] font-semibold' : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                }`}
              >
                {mode === 'e2ee' && (
                  <motion.span
                    layoutId={`${toggleId}-privacy-blade`}
                    className="mecha-trough-slider absolute inset-0 z-0"
                    transition={reducedMotion ? { duration: 0 } : { duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                    aria-hidden="true"
                  />
                )}
                <span className="relative z-10">Optional E2EE Sync</span>
              </button>
            </div>
            <span
              data-testid="privacy-mode-status"
              className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.12em] text-[var(--signal-emerald)]"
            >
              {mode === 'local' ? '0 BYTES UPLOADED' : 'AES-256-GCM TUNNEL ACTIVE'}
            </span>
          </div>

          {/* Blueprint Cross-Grid Schematic Bay */}
          <div className="mecha-recess-bay mecha-empty-bay relative z-10 p-3">
            <svg viewBox="0 0 600 290" className="w-full h-auto" role="img" aria-labelledby="privacy-diagram-desc">
              <desc id="privacy-diagram-desc">
                Interactive data flow diagram comparing Local-Only default mode (0 bytes uploaded, direct BYOK AI link)
                and Optional E2EE Sync (AES-256-GCM encrypted tunnel where Vossan servers never see your key).
              </desc>

              {/* Circuit traces */}
              <path
                d="M210 132 L110 132 L110 92"
                fill="none"
                stroke="#7C6CFF"
                strokeWidth="1.6"
                strokeOpacity="0.4"
              />
              <path
                d="M210 132 L110 132 L110 92"
                fill="none"
                stroke="#2CF6FF"
                strokeWidth="2.4"
                strokeDasharray="18 140"
                className={reducedMotion ? undefined : 'mecha-packet-flow'}
              />

              <path
                d="M390 164 L495 164 L495 204"
                fill="none"
                stroke={mode === 'e2ee' ? 'var(--signal-emerald)' : 'var(--border-subtle)'}
                strokeWidth={mode === 'e2ee' ? '1.8' : '1.2'}
                strokeDasharray={mode === 'e2ee' ? undefined : '4 6'}
                strokeOpacity={mode === 'e2ee' ? '0.45' : '0.6'}
              />
              {mode === 'e2ee' && (
                <path
                  d="M390 164 L495 164 L495 204"
                  fill="none"
                  stroke="var(--signal-emerald)"
                  strokeWidth="2.6"
                  strokeDasharray="22 140"
                  className={reducedMotion ? undefined : 'mecha-packet-flow'}
                />
              )}

              {/* Armored obsidian polygon node plates */}
              <g fontFamily="var(--font-mono)" fontSize="11.5" letterSpacing="1.4">
                <polygon
                  points="210,104 378,104 390,116 390,186 222,186 210,174"
                  fill="var(--surface-panel)"
                  stroke="#2CF6FF"
                  strokeWidth="1.8"
                />
                <text x="300" y="138" textAnchor="middle" fill="var(--ink-primary)" fontWeight="700">
                  YOUR DEVICE
                </text>
                <text x="300" y="158" textAnchor="middle" fill="#2CF6FF" fontSize="10.5">
                  LOCAL INDEXEDDB VAULT
                </text>

                <polygon
                  points="20,22 182,22 192,32 192,92 30,92 20,82"
                  fill="var(--surface-panel)"
                  stroke="#7C6CFF"
                  strokeWidth="1.5"
                />
                <text x="106" y="52" textAnchor="middle" fill="var(--ink-primary)" fontWeight="600">
                  YOUR AI PROVIDER
                </text>
                <text x="106" y="72" textAnchor="middle" fill="var(--ink-secondary)" fontSize="10">
                  DIRECT · BYOK ONLY
                </text>

                <polygon
                  points="408,204 570,204 580,214 580,274 418,274 408,264"
                  fill="var(--surface-panel)"
                  stroke={mode === 'e2ee' ? 'var(--signal-emerald)' : 'var(--border-strong)'}
                  strokeWidth="1.5"
                  strokeDasharray={mode === 'e2ee' ? undefined : '5 4'}
                  opacity={mode === 'e2ee' ? 1 : 0.58}
                />
                <text x="494" y="234" textAnchor="middle" fill="var(--ink-primary)" fontWeight="600">
                  CLOUDFLARE E2EE
                </text>
                <text
                  x="494"
                  y="254"
                  textAnchor="middle"
                  fill={mode === 'e2ee' ? 'var(--signal-emerald)' : 'var(--ink-muted)'}
                  fontSize="10"
                >
                  {mode === 'e2ee' ? 'CIPHERTEXT BLOBS ONLY' : 'DISCONNECTED BY DEFAULT'}
                </text>

                <polygon
                  points="408,24 570,24 580,34 580,82 418,82 408,72"
                  fill="none"
                  stroke="var(--border-strong)"
                  strokeDasharray="3 4"
                />
                <text x="494" y="48" textAnchor="middle" fontSize="10.5" fill="var(--ink-secondary)">
                  VOSSAN SERVERS
                </text>
                <text x="494" y="67" textAnchor="middle" fontSize="10" fill="var(--highlight-primary)">
                  ZERO KEY ACCESS
                </text>
              </g>

              <g fontFamily="var(--font-mono)" fontSize="9.5" fill="var(--ink-secondary)">
                <text x="106" y="152" textAnchor="middle">⇄ YOUR KEY · DIRECT</text>
                <text x="494" y="152" textAnchor="middle" fill={mode === 'e2ee' ? 'var(--signal-emerald)' : 'var(--ink-muted)'}>
                  {mode === 'e2ee' ? 'AES-256-GCM ENCRYPTED' : 'NO SYNC TRAFFIC'}
                </text>
              </g>
            </svg>
          </div>
        </div>

        <ul className="divide-y divide-[var(--border-subtle)]/80">
          {[
            {
              icon: Lock,
              code: 'VLT-01',
              color: '#2CF6FF',
              title: 'Local vault',
              text: 'Everything is stored in IndexedDB on your device. No account required.',
            },
            {
              icon: Brain,
              code: 'BYOK-02',
              color: '#7C6CFF',
              title: 'Direct AI link',
              text: 'Browser-direct by default — your API key stays in your browser in default mode.',
            },
            {
              icon: Shield,
              code: 'E2EE-03',
              color: '#0EE89A',
              title: 'Encrypted sync, opt-in',
              text: 'Premium sync encrypts sensitive categories with AES-256-GCM before upload.',
            },
          ].map(({ icon: Icon, code, color, title, text }) => (
            <li key={title} className="relative py-4 first:pt-1 last:pb-1 pl-4 flex gap-3.5 items-start">
              <span
                aria-hidden="true"
                className="pointer-events-none absolute left-0 top-4 bottom-4 w-[2px]"
                style={{ backgroundColor: color, opacity: 0.85 }}
              />
              <span
                className="w-8 h-8 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-panel)] dark:bg-[var(--vossan-l2-chassis)] shrink-0 inline-flex items-center justify-center mt-0.5"
                style={{ color }}
              >
                <Icon className="w-4 h-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h3 className="font-display text-sm font-bold text-[var(--ink-primary)]">{title}</h3>
                  <span className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-[var(--ink-muted)]">{code}</span>
                </div>
                <p className="text-sm leading-relaxed text-[var(--ink-secondary)] mt-1">{text}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
};

/* -------------------------------------------------------------------------- */
/* 4. How it works (Armored Trapezoid Indices + Recessed Wells)               */
/* -------------------------------------------------------------------------- */
const STEPS = [
  { n: '01', code: 'STEP-01', title: 'Calibrate in 2 minutes', text: 'A short guided conversation captures your goals, habits and routine.' },
  { n: '02', code: 'STEP-02', title: 'Your HUD assembles itself', text: 'Vossan builds your habits, missions and daily plan into one command deck.' },
  { n: '03', code: 'STEP-03', title: 'Level up daily', text: 'Log progress, run focus sessions and earn XP as your Daily Core fills up.' },
] as const;

export const HowItWorksSection: React.FC = () => (
  <section id="how" aria-labelledby="how-title" className={sectionWrap}>
    <SectionTitle code="04" kicker="HOW IT WORKS" id="how-title" title="From zero to calibrated in two minutes" />
    <Reveal as="ul" className="mt-8 grid gap-4 md:grid-cols-12 items-stretch">
      {STEPS.map((s, idx) => {
        const isLead = idx === 0;
        return (
          <RevealItem
            as="li"
            key={s.n}
            className={isLead ? 'md:col-span-5' : idx === 1 ? 'md:col-span-4' : 'md:col-span-3'}
          >
            <div
              className={`${
                isLead ? 'vossan-bay-hero' : 'vossan-bay'
              } relative h-full p-5 sm:p-6 flex flex-col justify-between gap-4 overflow-hidden`}
            >
              <span
                aria-hidden="true"
                className="pointer-events-none select-none absolute -bottom-3 right-3 font-hud text-[64px] font-black leading-none text-[var(--ink-primary)] opacity-[0.04] dark:opacity-[0.06]"
              >
                {s.n}
              </span>
              <div className="relative z-10 flex items-center justify-between gap-2">
                <span className="endfield-invert-plate">{s.code}</span>
                <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--endfield-accent)]">
                  PHASE {s.n}
                </span>
              </div>
              <div className="relative z-10 space-y-2">
                <h3 className={`font-display font-bold text-[var(--ink-primary)] ${isLead ? 'text-xl' : 'text-lg'}`}>
                  {s.title}
                </h3>
                <p className="text-sm leading-relaxed text-[var(--ink-secondary)]">{s.text}</p>
              </div>
            </div>
          </RevealItem>
        );
      })}
    </Reveal>
  </section>
);

/* -------------------------------------------------------------------------- */
/* 5. Social proof (Armored Telemetry Readout Bays, zero invented quotes)     */
/* -------------------------------------------------------------------------- */
export interface Testimonial {
  quote: string;
  name: string;
  role?: string;
}
export const TESTIMONIALS: readonly Testimonial[] = [];

export const SocialProofSection: React.FC = () => (
  <section id="proof" aria-labelledby="proof-title" className={sectionWrap}>
    <SectionTitle code="05" kicker="VERIFIED OPEN SOURCE" id="proof-title" title="Built in the open, verified by automated tests" />
    <div className="mt-8 chamfer-md border border-[var(--border-subtle)] dark:border-[var(--border-subtle)] bg-[var(--surface-panel)] dark:bg-[var(--vossan-l1-well)] grid sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[var(--border-subtle)]">
      <div className="p-6 space-y-1.5">
        <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--ink-muted)]">Automated Verification</p>
        <p className="font-display text-4xl font-bold tabular-nums text-[var(--ink-primary)]">
          <Counter to={70} suffix="+" />
        </p>
        <p className="text-sm text-[var(--ink-secondary)]">automated test suites</p>
      </div>
      <div className="p-6 space-y-1.5">
        <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--ink-muted)]">Local-First Core</p>
        <p className="font-display text-4xl font-bold tabular-nums text-[var(--signal-emerald)]">
          <Counter to={0} prefix="$" />
        </p>
        <p className="text-sm text-[var(--ink-secondary)]">to run locally, forever</p>
      </div>
      <a
        href={GITHUB_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="group p-6 space-y-1.5 block hover:bg-[var(--surface-subtle)]/40 transition-colors"
      >
        <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--ink-muted)]">License &amp; Auditability</p>
        <p className="font-display text-3xl font-bold text-[var(--ink-primary)] inline-flex items-center gap-2">
          <span>Open source</span>
          <ArrowRight className="w-5 h-5 text-[var(--accent-primary)] transition-transform group-hover:translate-x-1" aria-hidden="true" />
        </p>
        <p className="text-sm text-[var(--ink-secondary)]">{LICENSE_NAME} · inspect on GitHub</p>
      </a>
    </div>
    <ul className="mt-4 flex flex-wrap gap-2" aria-label="Security controls">
      {['CSP: STRICT', 'E2EE: AES-256-GCM', 'CSRF: ENFORCED', 'TURNSTILE: BOT SHIELD'].map((c) => (
        <li
          key={c}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-panel)]/80 dark:bg-[var(--vossan-l2-chassis)] font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--signal-emerald)]"
        >
          <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[var(--signal-emerald)]" />
          <span>{c}</span>
        </li>
      ))}
    </ul>
    {TESTIMONIALS.length > 0 && (
      <ul className="mt-8 grid gap-3 md:grid-cols-3" data-testid="testimonials">
        {TESTIMONIALS.map((t) => (
          <li key={t.name}>
            <GlassPanel chamfer="md" className="p-5 h-full">
              <blockquote className="text-base text-[var(--ink-primary)]">“{t.quote}”</blockquote>
              <p className="mt-3 font-mono text-xs text-[var(--ink-secondary)]">
                {t.name}
                {t.role ? ` · ${t.role}` : ''}
              </p>
            </GlassPanel>
          </li>
        ))}
      </ul>
    )}
  </section>
);

/* -------------------------------------------------------------------------- */
/* 6. Pricing teaser (Armored Tier Cards + Recessed Blurb Wells)              */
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
    <div className="mt-8 grid gap-4 md:grid-cols-3 items-stretch">
      {PLAN_SUMMARY.map((p, i) => {
        const isFlagship = i === 0;
        const bullets = PLAN_BULLETS[p.id] ?? [];
        return (
          <div
            key={p.id}
            className={`relative chamfer-md p-5 sm:p-6 flex flex-col justify-between gap-5 overflow-hidden border ${
              isFlagship
                ? 'border-[#2CF6FF]/55 bg-[var(--surface-elevated)] dark:bg-[var(--vossan-l2-chassis)] shadow-[0_20px_48px_-18px_rgba(44,246,255,0.18)]'
                : 'border-[var(--border-subtle)] dark:border-[var(--border-subtle)] bg-[var(--surface-panel)] dark:bg-[var(--vossan-l1-well)]'
            }`}
          >
            {isFlagship && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-0 inset-x-0 h-[2px]"
                style={{
                  background: 'linear-gradient(90deg, #FF6B1A 0%, #FF6B1A 42%, #2CF6FF 84%, transparent 100%)',
                }}
              />
            )}
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`font-mono text-[10px] font-semibold uppercase tracking-[0.14em] ${
                    isFlagship ? 'text-[var(--accent-strong)] dark:text-[#2CF6FF]' : 'text-[var(--ink-muted)]'
                  }`}
                >
                  {p.tag}
                </span>
                {isFlagship && (
                  <span className="px-2 py-0.5 font-mono text-[9.5px] font-bold uppercase tracking-[0.12em] bg-[#2CF6FF]/15 text-[var(--accent-strong)] dark:text-[#2CF6FF] border border-[#2CF6FF]/35">
                    DEFAULT
                  </span>
                )}
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="font-display text-xl font-bold text-[var(--ink-primary)]">{p.name}</h3>
                <span className="font-display text-2xl font-bold tabular-nums text-[var(--ink-primary)]">{p.price}</span>
              </div>
              <p className="text-sm leading-relaxed text-[var(--ink-secondary)]">{p.blurb}</p>
              <ul className="space-y-2 pt-3 border-t border-[var(--border-subtle)]/80">
                {bullets.map((b) => (
                  <li key={b} className="flex items-start gap-2 text-xs text-[var(--ink-secondary)]">
                    <Check
                      className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                        isFlagship ? 'text-[#2CF6FF]' : 'text-[var(--signal-emerald)]'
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
        className="inline-flex items-center gap-2 font-mono text-xs uppercase tracking-[0.12em] font-semibold text-[var(--accent-strong)] dark:text-[#2CF6FF] hover:underline"
      >
        <span>Compare all plans in detail</span>
        <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
      </Link>
    </div>
  </section>
);

/* -------------------------------------------------------------------------- */
/* 7. FAQ (Armored WAI-ARIA Disclosure Accordions with Left Optical Blades)   */
/* -------------------------------------------------------------------------- */
export const FaqSection: React.FC = () => {
  const [open, setOpen] = useState<string | null>(FAQ_ITEMS[0]?.id ?? null);
  const baseId = useId();
  return (
    <section id="faq" aria-labelledby="faq-title" className={sectionWrap}>
      <SectionTitle code="07" kicker="FAQ" id="faq-title" title="Questions, answered" />
      <div className="mt-8 max-w-3xl divide-y divide-[var(--border-subtle)] border-y border-[var(--border-subtle)]">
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
                  className="w-full min-h-[56px] py-4 flex items-center justify-between gap-4 text-left text-base font-semibold text-[var(--ink-primary)] hover:text-[var(--accent-strong)] dark:hover:text-[#EFFBFF] cursor-pointer transition-colors"
                >
                  <span className="inline-flex items-baseline gap-3 min-w-0">
                    <span className="font-mono text-[11px] font-semibold text-[var(--ink-muted)] shrink-0">
                      0{idx + 1}
                    </span>
                    <span>{item.question}</span>
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 shrink-0 text-[var(--accent-hover)] transition-transform ${expanded ? 'rotate-180' : ''}`}
                    aria-hidden="true"
                  />
                </button>
              </h3>
              <div
                id={`${baseId}-${item.id}`}
                role="region"
                aria-labelledby={`${baseId}-${item.id}-btn`}
                hidden={!expanded}
                className="pb-4 pl-7 pr-4 text-sm sm:text-base leading-relaxed text-[var(--ink-secondary)]"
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
/* 8. Final CTA band (Full Obsidian Armored Launch Bay)                       */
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
      <p className="text-sm text-[var(--signal-emerald)]" role="status">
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
        className="flex-1 min-h-[44px] mecha-input px-3 text-base text-[var(--ink-primary)]"
      />
      <button
        type="submit"
        disabled={state === 'sending'}
        className="mecha-keycap min-h-[44px] px-4 text-sm font-semibold text-[var(--ink-primary)] cursor-pointer"
      >
        Get launch updates
      </button>
      {state === 'error' && (
        <p className="text-sm text-[var(--state-danger)]" role="alert">
          Could not subscribe right now.
        </p>
      )}
    </form>
  );
};

export const FinalCtaSection: React.FC<{ onLaunch: () => void }> = ({ onLaunch }) => (
  <section aria-labelledby="final-cta-title" className={sectionWrap}>
    <div className="vossan-bay-hero endfield-stage relative overflow-hidden p-6 sm:p-10">
      <div className="relative z-10 grid gap-6 lg:grid-cols-12 items-center">
        <div className="lg:col-span-7 space-y-3 text-left">
          <div className="flex items-center gap-2.5">
            <span className="endfield-invert-plate">READY TO START</span>
            <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--endfield-accent)]">
              LOCAL-FIRST VAULT
            </span>
          </div>
          <h2 id="final-cta-title" className="hud-h2 text-[var(--ink-primary)]">
            Put your life on the HUD.
          </h2>
          <p className="text-base text-[var(--ink-secondary)] max-w-xl">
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
