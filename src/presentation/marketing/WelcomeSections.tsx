import React, { Suspense, useId, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight, Brain, CalendarDays, Check, ChevronDown, Dumbbell, Lock, Repeat, ScanLine, Shield, Target, Timer, Wind,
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

/** Module-Specific Dominant Spectral Accents (theme-aware where appropriate) */
const MODULE_ACCENTS: Record<FeatureIconKey, { color: string; spectral?: boolean }> = {
  habits: { color: 'var(--signal-emerald)' },
  coach: { color: 'var(--endfield-accent)', spectral: true },
  goals: { color: 'var(--endfield-accent)' },
  planner: { color: 'var(--endfield-signal)' },
  focus: { color: 'var(--endfield-accent)' },
  workouts: { color: 'var(--endfield-signal)' },
  nutrition: { color: 'var(--signal-emerald)' },
  breathing: { color: 'var(--endfield-accent)' },
};

const sectionWrap = 'relative max-w-7xl mx-auto px-4 sm:px-6 py-9 sm:py-14 scroll-mt-24';

/* -------------------------------------------------------------------------- */
/* 1. Code-Split Playable Game-OS Cockpit Demo (Lazy-Loaded)                  */
/* -------------------------------------------------------------------------- */
const LiveDemoSkeleton: React.FC = () => (
  <div
    aria-busy="true"
    aria-label="Loading interactive Vossan OS demo"
    className="vossan-cockpit-stage mt-8 min-h-[540px] p-6 sm:p-8 flex flex-col justify-between gap-6"
  >
    <div className="flex items-center justify-between gap-4 border-b border-[var(--border-subtle)] pb-4">
      <div className="h-8 w-36 bg-[var(--surface-subtle)] -skew-x-12" />
      <div className="h-4 w-48 bg-[var(--surface-subtle)]" />
    </div>
    <div className="flex gap-3">
      <div className="h-10 w-32 bg-[var(--surface-subtle)] -skew-x-12" />
      <div className="h-10 w-28 bg-[var(--surface-subtle)] -skew-x-12" />
      <div className="h-10 w-28 bg-[var(--surface-subtle)] -skew-x-12" />
    </div>
    <div className="flex-1 space-y-3 py-4">
      <div className="h-12 w-full bg-[var(--surface-subtle)]" />
      <div className="h-12 w-full bg-[var(--surface-subtle)]" />
      <div className="h-12 w-3/4 bg-[var(--surface-subtle)]" />
    </div>
    <div className="flex items-center justify-between border-t border-[var(--border-subtle)] pt-4">
      <div className="h-4 w-56 bg-[var(--surface-subtle)]" />
      <div className="h-10 w-44 bg-[var(--surface-subtle)]" />
    </div>
  </div>
);

export const LiveDemoSection: React.FC<{ onLaunch: () => void }> = ({ onLaunch }) => (
  <section id="demo" aria-labelledby="demo-title" className="relative max-w-7xl mx-auto px-4 sm:px-6 py-5 sm:py-10 scroll-mt-14">
    <SectionTitle
      id="demo-title"
      code="01 · LIVE COCKPIT"
      kicker="PLAYABLE SANDBOX"
      title="Test-drive the Game-OS right here"
      sub="Toggle missions on the chrono-spine, hand off any task straight into the Focus Chrono-Reactor, and lock habits to surge your XP bar — 100% local in memory."
    />
    <Suspense fallback={<LiveDemoSkeleton />}>
      <WelcomeLiveDemo onLaunch={onLaunch} />
    </Suspense>
  </section>
);

/* -------------------------------------------------------------------------- */
/* 2. Modules Spec Matrix ("Systems online" — Unboxed Game-OS Editorial Grid) */
/* -------------------------------------------------------------------------- */
const MicroInstrument: React.FC<{ icon: FeatureIconKey; accent: string }> = ({ icon, accent }) => {
  if (icon === 'habits') {
    const cells = [1, 3, 4, 2, 4, 4, 3, 2, 4, 3, 4, 4, 3, 4];
    return (
      <div aria-hidden="true" className="space-y-1.5">
        <div className="flex items-center justify-between font-mono text-[9.5px] font-bold uppercase tracking-[0.1em]">
          <span className="text-[var(--ink-muted)]">14D CADENCE</span>
          <span className="text-[var(--signal-emerald)] vossan-tabular">87% LOCKED</span>
        </div>
        <div className="grid grid-cols-14 gap-1">
          {cells.map((v, i) => (
            <span
              key={i}
              className="h-2.5"
              style={{
                backgroundColor: v >= 4 ? 'var(--signal-emerald)' : 'var(--endfield-accent)',
                opacity: 0.25 + v * 0.18,
              }}
            />
          ))}
        </div>
      </div>
    );
  }
  if (icon === 'coach') {
    return (
      <div aria-hidden="true" className="space-y-1 font-mono text-[10px] leading-snug border-l-2 border-l-[var(--endfield-accent)] pl-2.5">
        <p className="text-[var(--ink-primary)] font-bold truncate">&gt; NEXT: 25M DEEP SPRINT · 10:30</p>
        <p className="text-[var(--ink-muted)] uppercase tracking-[0.08em]">BYOK DIRECT · 0 SERVER LOGS</p>
      </div>
    );
  }
  if (icon === 'goals') {
    return (
      <div aria-hidden="true" className="space-y-1.5">
        <div className="flex items-center justify-between font-mono text-[9.5px] font-bold uppercase tracking-[0.1em]">
          <span className="text-[var(--ink-muted)]">MILESTONES</span>
          <span className="text-[var(--ink-primary)] vossan-tabular">4/6 · 68%</span>
        </div>
        <div className="flex items-center gap-1">
          {[1, 1, 1, 1, 0, 0].map((filled, i) => (
            <span key={i} className="h-2 flex-1" style={{ backgroundColor: filled ? accent : 'var(--surface-subtle)' }} />
          ))}
        </div>
      </div>
    );
  }
  if (icon === 'planner') {
    return (
      <div aria-hidden="true" className="space-y-1.5">
        <div className="flex items-center justify-between font-mono text-[9.5px] font-bold uppercase tracking-[0.1em]">
          <span className="text-[var(--endfield-signal)]">AM 2/2</span>
          <span className="text-[var(--endfield-accent)]">PM 1/2</span>
          <span className="text-[var(--ink-muted)]">EV 0/1</span>
        </div>
        <div className="grid grid-cols-12 gap-1 h-2">
          <span className="col-span-4 bg-[var(--endfield-signal)]" />
          <span className="col-span-2 bg-[var(--surface-subtle)]" />
          <span className="col-span-5 bg-[var(--endfield-accent)]" />
          <span className="col-span-1 bg-[var(--endfield-signal)]" />
        </div>
      </div>
    );
  }
  if (icon === 'focus') {
    return (
      <div aria-hidden="true" className="flex items-center gap-2 font-mono text-[10px] font-bold text-[var(--endfield-accent)]">
        <span className="h-2 w-2 bg-[var(--signal-emerald)]" />
        <span className="h-[4px] flex-1 bg-[var(--surface-subtle)] overflow-hidden">
          <span className="block h-full w-3/4 bg-[var(--endfield-accent)]" />
        </span>
        <span className="vossan-tabular">25:00 · +30 XP</span>
      </div>
    );
  }
  if (icon === 'workouts') {
    return (
      <div aria-hidden="true" className="space-y-1">
        <div className="flex items-center justify-between font-mono text-[9.5px] font-bold uppercase tracking-[0.1em]">
          <span className="text-[var(--ink-muted)]">5 SETS LOGGED</span>
          <span className="text-[var(--endfield-signal)] vossan-tabular">VOL +12%</span>
        </div>
        <div className="flex items-end gap-1 h-4">
          {[40, 58, 72, 65, 86, 94].map((h, i) => (
            <span
              key={i}
              className="flex-1"
              style={{
                height: `${h}%`,
                backgroundColor: i >= 4 ? 'var(--endfield-signal)' : 'var(--endfield-accent)',
                opacity: 0.45 + i * 0.1,
              }}
            />
          ))}
        </div>
      </div>
    );
  }
  if (icon === 'nutrition') {
    return (
      <div aria-hidden="true" className="space-y-1.5">
        <div className="flex items-center justify-between font-mono text-[9.5px] font-bold uppercase tracking-[0.08em] vossan-tabular">
          <span className="text-[var(--signal-emerald)]">P 42G</span>
          <span className="text-[var(--endfield-accent)]">C 58G</span>
          <span className="text-[var(--endfield-signal)]">F 16G</span>
        </div>
        <div className="flex gap-1 h-2">
          <span className="w-[42%] bg-[var(--signal-emerald)]" />
          <span className="w-[34%] bg-[var(--endfield-accent)]" />
          <span className="w-[24%] bg-[var(--endfield-signal)]" />
        </div>
      </div>
    );
  }
  return (
    <div aria-hidden="true" className="space-y-1.5">
      <div className="flex items-center justify-between font-mono text-[9.5px] font-bold uppercase tracking-[0.1em]">
        <span className="text-[var(--ink-muted)]">BOX 4-4-4-4</span>
        <span className="text-[var(--endfield-accent)]">CALM RESET</span>
      </div>
      <div className="flex items-center gap-1">
        <span className="h-2 w-1/4 bg-[var(--endfield-accent)]" />
        <span className="h-2 w-1/4 bg-[var(--border-strong)]" />
        <span className="h-2 w-1/4 bg-[var(--endfield-accent)]/75" />
        <span className="h-2 w-1/4 bg-[var(--surface-subtle)]" />
      </div>
    </div>
  );
};

export const ModulesSection: React.FC = () => {
  const flagships = FEATURE_MODULES.slice(0, 2);
  const secondary = FEATURE_MODULES.slice(2);

  return (
    <section id="modules" aria-labelledby="modules-title" className={sectionWrap}>
      <SectionTitle
        code="02"
        kicker="SYSTEMS ONLINE"
        id="modules-title"
        title="Eight modules, one local vault"
        sub="Every check-in, workout, meal, and focus block feeds your Daily Core without leaving your device."
      />

      {/* Top 2 Core Systems — Bold Asymmetric Architectural Slabs (Unboxed Instruments) */}
      <Reveal as="ul" className="mt-8 grid grid-cols-1 lg:grid-cols-2 gap-5">
        {flagships.map((m, idx) => {
          const Icon = FEATURE_ICONS[m.icon];
          const accent = MODULE_ACCENTS[m.icon];
          const num = `0${idx + 1}`;
          return (
            <RevealItem as="li" key={m.slug}>
              <Link
                to={`/features/${m.slug}`}
                className="vossan-bay-hero vossan-interactive group relative h-full p-6 sm:p-7 flex flex-col justify-between gap-6 overflow-hidden focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--endfield-accent)]"
              >
                {accent.spectral ? (
                  <span aria-hidden="true" className="ai-spectral-rail pointer-events-none absolute top-0 inset-x-0 h-[2.5px]" />
                ) : (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute top-0 inset-x-0 h-[2.5px]"
                    style={{ background: `linear-gradient(90deg, ${accent.color} 0%, transparent 86%)` }}
                  />
                )}
                <span
                  aria-hidden="true"
                  className="pointer-events-none select-none absolute -bottom-4 right-4 font-hud text-[84px] font-black leading-none text-[var(--ink-primary)] opacity-[0.045] dark:opacity-[0.06]"
                >
                  {num}
                </span>

                <div className="relative z-10 space-y-4">
                  <div className="flex items-center justify-between gap-3">
                    <span className="vossan-slanted-slab font-mono text-[10px] font-extrabold uppercase tracking-[0.14em]">
                      <span>CORE {num} · {m.code}</span>
                    </span>
                    <Icon className="w-5 h-5 shrink-0" aria-hidden="true" />
                  </div>
                  <div className="space-y-2">
                    <h3 className="font-display text-2xl font-extrabold text-[var(--ink-primary)] tracking-tight">
                      {m.name}
                    </h3>
                    <p className="text-sm sm:text-[15px] leading-relaxed text-[var(--ink-secondary)] max-w-lg">
                      {m.tagline}
                    </p>
                  </div>
                </div>

                <div className="relative z-10 space-y-4">
                  <MicroInstrument icon={m.icon} accent={accent.color} />
                  <div className="flex items-center justify-between pt-3 border-t border-[var(--border-subtle)]/80">
                    <span className="inline-flex items-center gap-1.5 font-mono text-xs font-extrabold uppercase tracking-[0.12em] text-[var(--endfield-accent)]">
                      Inspect module
                      <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-1" aria-hidden="true" />
                    </span>
                    <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--ink-muted)]">
                      LOCAL INDEXEDDB
                    </span>
                  </div>
                </div>
              </Link>
            </RevealItem>
          );
        })}
      </Reveal>

      {/* Remaining 6 Modules — Machined Hardware Bays (Light/Dark Ceramic Parity) */}
      <Reveal
        as="ul"
        className="mt-5 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4"
      >
        {secondary.map((m, idx) => {
          const Icon = FEATURE_ICONS[m.icon];
          const accent = MODULE_ACCENTS[m.icon];
          const num = `0${idx + 3}`;
          return (
            <RevealItem as="li" key={m.slug}>
              <Link
                to={`/features/${m.slug}`}
                className="vossan-bay vossan-interactive group relative h-full px-5 py-5 flex flex-col justify-between gap-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--endfield-accent)]"
              >
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute left-0 top-5 bottom-5 w-[2.5px] opacity-70 group-hover:opacity-100 transition-opacity"
                  style={{ backgroundColor: accent.color }}
                />
                <div className="pl-2 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-2">
                      <span className="font-hud text-sm font-black text-[var(--ink-muted)] group-hover:text-[var(--endfield-accent)] transition-colors">
                        {num}
                      </span>
                      <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--ink-muted)]">
                        {m.code}
                      </span>
                    </div>
                    <Icon className="w-4 h-4 text-[var(--ink-secondary)] group-hover:text-[var(--ink-primary)] transition-colors" aria-hidden="true" />
                  </div>
                  <h3 className="font-display text-lg font-bold text-[var(--ink-primary)]">{m.name}</h3>
                  <p className="text-sm leading-relaxed text-[var(--ink-secondary)]">{m.tagline}</p>
                </div>

                <div className="pl-2 space-y-3">
                  <MicroInstrument icon={m.icon} accent={accent.color} />
                  <span className="inline-flex items-center gap-1 font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--ink-primary)] group-hover:text-[var(--endfield-accent)] transition-colors">
                    Inspect
                    <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-1" aria-hidden="true" />
                  </span>
                </div>
              </Link>
            </RevealItem>
          );
        })}
      </Reveal>

      <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2">
        <span className="endfield-invert-plate">ALSO BUILT IN</span>
        {EXTRA_SYSTEMS.map((s) => (
          <span key={s} className="font-mono text-xs font-medium text-[var(--ink-secondary)]">
            {s}
          </span>
        ))}
      </div>
    </section>
  );
};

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
        <div className="vossan-bay p-4 sm:p-6 space-y-4">
          <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--border-subtle)]">
            <div className="mecha-trough inline-flex gap-1 p-1" role="group" aria-label="Privacy architecture mode">
              <button
                type="button"
                data-testid="privacy-mode-local"
                aria-pressed={mode === 'local'}
                onClick={() => setMode('local')}
                className={`relative min-h-[36px] px-3.5 font-mono text-[11px] uppercase tracking-[0.1em] cursor-pointer transition-colors ${
                  mode === 'local' ? 'text-[var(--ink-primary)] font-bold' : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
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
                  mode === 'e2ee' ? 'text-[var(--signal-emerald)] font-bold' : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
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
              className="font-mono text-[10.5px] font-extrabold uppercase tracking-[0.12em] text-[var(--signal-emerald)]"
            >
              {mode === 'local' ? '0 BYTES UPLOADED' : 'AES-256-GCM TUNNEL ACTIVE'}
            </span>
          </div>

          <div className="relative z-10 pt-1">
            <svg viewBox="0 0 600 290" className="w-full h-auto" role="img" aria-labelledby="privacy-diagram-desc">
              <desc id="privacy-diagram-desc">
                Interactive data flow diagram comparing Local-Only default mode (0 bytes uploaded, direct BYOK AI link)
                and Optional E2EE Sync (AES-256-GCM encrypted tunnel where Vossan servers never see your key).
              </desc>

              <path d="M210 132 L110 132 L110 92" fill="none" stroke="var(--endfield-accent)" strokeWidth="1.6" strokeOpacity="0.45" />
              <path
                d="M210 132 L110 132 L110 92"
                fill="none"
                stroke="var(--endfield-accent)"
                strokeWidth="2.4"
                strokeDasharray="18 140"
                className={reducedMotion ? undefined : 'mecha-packet-flow'}
              />

              <path
                d="M390 164 L495 164 L495 204"
                fill="none"
                stroke={mode === 'e2ee' ? 'var(--signal-emerald)' : 'var(--border-strong)'}
                strokeWidth={mode === 'e2ee' ? '1.8' : '1.2'}
                strokeDasharray={mode === 'e2ee' ? undefined : '4 6'}
                strokeOpacity={mode === 'e2ee' ? '0.5' : '0.65'}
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

              <g fontFamily="var(--font-mono)" fontSize="11.5" letterSpacing="1.4">
                <polygon
                  points="210,104 378,104 390,116 390,186 222,186 210,174"
                  fill="var(--vossan-l1-well)"
                  stroke="var(--endfield-accent)"
                  strokeWidth="1.8"
                />
                <text x="300" y="138" textAnchor="middle" fill="var(--ink-primary)" fontWeight="700">
                  YOUR DEVICE
                </text>
                <text x="300" y="158" textAnchor="middle" fill="var(--endfield-accent)" fontSize="10.5">
                  LOCAL INDEXEDDB VAULT
                </text>

                <polygon
                  points="20,22 182,22 192,32 192,92 30,92 20,82"
                  fill="var(--vossan-l1-well)"
                  stroke="var(--endfield-accent)"
                  strokeWidth="1.5"
                />
                <text x="106" y="52" textAnchor="middle" fill="var(--ink-primary)" fontWeight="600">
                  YOUR AI PROVIDER
                </text>
                <text x="106" y="72" textAnchor="middle" fill="var(--ink-secondary)" fontSize="10">
                  DIRECT · BYOK ONLY
                </text>

                <polygon
                  points="392,204 582,204 592,214 592,274 402,274 392,264"
                  fill="var(--vossan-l1-well)"
                  stroke={mode === 'e2ee' ? 'var(--signal-emerald)' : 'var(--border-strong)'}
                  strokeWidth="1.5"
                  strokeDasharray={mode === 'e2ee' ? undefined : '5 4'}
                  opacity={mode === 'e2ee' ? 1 : 0.65}
                />
                <text x="492" y="234" textAnchor="middle" fill="var(--ink-primary)" fontWeight="600">
                  CLOUDFLARE E2EE
                </text>
                <text
                  x="492"
                  y="254"
                  textAnchor="middle"
                  fill={mode === 'e2ee' ? 'var(--endfield-accent)' : 'var(--ink-muted)'}
                  fontSize="8.5"
                  letterSpacing="0.8"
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
                <text x="494" y="67" textAnchor="middle" fontSize="10" fill="var(--endfield-signal)">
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
              color: 'var(--endfield-accent)',
              title: 'Local vault',
              text: 'Everything is stored in IndexedDB on your device. No account required.',
            },
            {
              icon: Brain,
              code: 'BYOK-02',
              color: 'var(--endfield-accent)',
              title: 'Direct AI link',
              text: 'Browser-direct by default — your API key stays in your browser in default mode.',
            },
            {
              icon: Shield,
              code: 'E2EE-03',
              color: 'var(--endfield-accent)',
              title: 'Encrypted sync, opt-in',
              text: 'Premium sync encrypts sensitive categories with AES-256-GCM before upload.',
            },
          ].map(({ icon: Icon, code, color, title, text }) => (
            <li key={title} className="relative py-4 first:pt-1 last:pb-1 pl-4 flex gap-3.5 items-start">
              <span
                aria-hidden="true"
                className="pointer-events-none absolute left-0 top-4 bottom-4 w-[2.5px]"
                style={{ backgroundColor: color }}
              />
              <span className="mt-0.5 shrink-0" style={{ color }}>
                <Icon className="w-4 h-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h3 className="font-display text-base font-bold text-[var(--ink-primary)]">{title}</h3>
                  <span className="font-mono text-[9.5px] font-bold uppercase tracking-[0.14em] text-[var(--ink-muted)]">{code}</span>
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
/* 4. How it works — Open Horizontal 3-Stage Calibration Band (Zero Box Wall) */
/* -------------------------------------------------------------------------- */
const STEPS = [
  { n: '01', code: 'PHASE 01', title: 'Calibrate in 2 minutes', text: 'A short guided conversation captures your goals, habits and routine.' },
  { n: '02', code: 'PHASE 02', title: 'Your HUD assembles itself', text: 'Vossan builds your habits, missions and daily plan into one command deck.' },
  { n: '03', code: 'PHASE 03', title: 'Level up daily', text: 'Log progress, run focus sessions and earn XP as your Daily Core fills up.' },
] as const;

export const HowItWorksSection: React.FC = () => (
  <section id="how" aria-labelledby="how-title" className={sectionWrap}>
    <SectionTitle code="04" kicker="HOW IT WORKS" id="how-title" title="From zero to calibrated in two minutes" />
    <Reveal
      as="ul"
      className="relative mt-10 grid md:grid-cols-3 gap-8 md:gap-10 pt-6"
    >
      {/* Continuous horizontal tactical sequence rail */}
      <span
        aria-hidden="true"
        className="hidden md:block pointer-events-none absolute top-[11px] left-0 right-0 h-[1.5px] bg-[var(--border-subtle)]"
      >
        <span
          className="block h-full w-2/3"
          style={{ background: 'linear-gradient(90deg, var(--endfield-signal) 0%, var(--endfield-accent) 65%, transparent 100%)' }}
        />
      </span>
      {STEPS.map((s, idx) => (
        <RevealItem as="li" key={s.n} className="relative flex flex-col gap-3.5">
          {/* Diamond sequence node on rail */}
          <span
            aria-hidden="true"
            className="hidden md:block absolute -top-[18px] left-0 h-2.5 w-2.5 rotate-45 border border-[var(--endfield-accent)] bg-[var(--vossan-l0-void)]"
            style={idx === 0 ? { backgroundColor: 'var(--endfield-signal)', borderColor: 'var(--endfield-signal)' } : undefined}
          />
          <div className="flex items-baseline gap-3">
            <span className="font-display text-3xl font-black leading-none text-[var(--endfield-accent)] vossan-tabular">
              {s.n}
            </span>
            <span className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--ink-muted)]">
              {s.code}
            </span>
          </div>
          <h3 className="font-display text-xl font-extrabold text-[var(--ink-primary)] tracking-tight">
            {s.title}
          </h3>
          <p className="text-sm sm:text-[15px] leading-relaxed text-[var(--ink-secondary)]">{s.text}</p>
        </RevealItem>
      ))}
    </Reveal>
  </section>
);

/* -------------------------------------------------------------------------- */
/* 5. Social proof — Bold Telemetry Readout Band                              */
/* -------------------------------------------------------------------------- */
export interface Testimonial {
  quote: string;
  name: string;
  role?: string;
}
export const TESTIMONIALS: readonly Testimonial[] = [];

export const SocialProofSection: React.FC = () => (
  <section id="proof" aria-labelledby="proof-title" className={sectionWrap}>
    <SectionTitle code="05" kicker="VERIFIED OPEN SOURCE" id="proof-title" title="Open source, built to last" />
    <div className="mt-8 vossan-bay grid sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[var(--border-subtle)]">
      <div className="p-6 sm:p-7 space-y-1.5">
        <p className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--ink-muted)]">Automated Verification</p>
        <p className="font-hud text-4xl sm:text-5xl font-black tabular-nums text-[var(--ink-primary)] leading-none">
          <Counter to={70} suffix="+" />
        </p>
        <p className="text-sm text-[var(--ink-secondary)] pt-1">verified test suites</p>
      </div>
      <div className="p-6 sm:p-7 space-y-1.5">
        <p className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--ink-muted)]">Local-First Core</p>
        <p className="font-hud text-4xl sm:text-5xl font-black tabular-nums text-[var(--signal-emerald)] leading-none">
          <Counter to={0} prefix="$" />
        </p>
        <p className="text-sm text-[var(--ink-secondary)] pt-1">free forever on your device</p>
      </div>
      <a
        href={GITHUB_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="group p-6 sm:p-7 space-y-1.5 block hover:bg-[var(--surface-subtle)]/40 transition-colors"
      >
        <p className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--ink-muted)]">License &amp; Auditability</p>
        <p className="font-hud text-2xl sm:text-3xl font-black uppercase tracking-tight text-[var(--ink-primary)] inline-flex items-center gap-2 leading-none pt-1">
          <span>Open source</span>
          <ArrowRight className="w-5 h-5 text-[var(--endfield-accent)] transition-transform group-hover:translate-x-1" aria-hidden="true" />
        </p>
        <p className="text-sm text-[var(--ink-secondary)] pt-1">{LICENSE_NAME} · inspect on GitHub</p>
      </a>
    </div>
    <p className="mt-4 font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--ink-muted)]" aria-label="Security controls">
      Privacy &amp; Security: <span className="text-[var(--ink-secondary)]">Local-first storage · End-to-end encryption · Strict CSP</span>
    </p>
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
/* 6. Pricing Teaser — Asymmetric Game-OS Tier Manifest (No SaaS 3-Card Wall) */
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
  const hostedPlans = PLAN_SUMMARY.slice(1);

  return (
    <section id="pricing" aria-labelledby="pricing-teaser-title" className={sectionWrap}>
      <SectionTitle
        code="06"
        kicker="TRANSPARENT PRICING"
        id="pricing-teaser-title"
        title="Free where it matters"
        sub="Local is free forever. Hosted extras are optional."
      />
      <div className="mt-8 grid gap-6 lg:grid-cols-12 items-stretch">
        {/* Left: Flagship Local Free Anchor Plate */}
        {flagship && (
          <div className="lg:col-span-5 vossan-bay-hero relative p-6 sm:p-8 flex flex-col justify-between gap-6 overflow-hidden">
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-0 inset-x-0 h-[3px]"
              style={{
                background: 'linear-gradient(90deg, var(--endfield-signal) 0%, var(--endfield-accent) 76%, transparent 100%)',
              }}
            />
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <span className="vossan-slanted-slab font-mono text-[10px] font-extrabold uppercase tracking-[0.14em]">
                  <span>DEFAULT · {flagship.tag}</span>
                </span>
              </div>
              <div className="flex items-baseline justify-between gap-3 pt-1">
                <h3 className="font-display text-2xl font-extrabold text-[var(--ink-primary)]">{flagship.name}</h3>
                <span className="font-hud text-4xl font-black tabular-nums text-[var(--endfield-accent)] leading-none">
                  {flagship.price}
                </span>
              </div>
              <p className="text-sm sm:text-[15px] leading-relaxed text-[var(--ink-secondary)]">{flagship.blurb}</p>
            </div>
            <ul className="space-y-2.5 pt-4 border-t border-[var(--border-subtle)]">
              {(PLAN_BULLETS[flagship.id] ?? []).map((b) => (
                <li key={b} className="flex items-start gap-2.5 text-sm text-[var(--ink-primary)]">
                  <Check className="w-4 h-4 shrink-0 mt-0.5 text-[var(--signal-emerald)]" aria-hidden="true" />
                  <span>{b}</span>
                </li>
              ))}
            </ul>
            <LaunchCta onLaunch={onLaunch} label="BOOT LOCAL OS — $0" size="lg" className="w-full mt-2" />
          </div>
        )}

        {/* Right: Distinct Chamfered Optional Hosted Tier Plates */}
        <div className="lg:col-span-7 flex flex-col justify-between gap-4">
          {hostedPlans.map((p) => {
            const bullets = PLAN_BULLETS[p.id] ?? [];
            return (
              <div key={p.id} className="vossan-bay flex-1 p-6 sm:p-7 flex flex-col sm:flex-row sm:items-start justify-between gap-5">
                <div className="space-y-2 max-w-md">
                  <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--ink-muted)]">
                    OPTIONAL · {p.tag}
                  </span>
                  <div className="flex items-baseline gap-3">
                    <h3 className="font-display text-xl font-extrabold text-[var(--ink-primary)]">{p.name}</h3>
                    <span className="font-hud text-2xl font-black tabular-nums text-[var(--ink-primary)]">
                      {p.price}
                    </span>
                  </div>
                  <p className="text-sm leading-relaxed text-[var(--ink-secondary)]">{p.blurb}</p>
                </div>
                <ul className="space-y-2 sm:min-w-[230px]">
                  {bullets.map((b) => (
                    <li key={b} className="flex items-start gap-2 text-xs leading-relaxed text-[var(--ink-secondary)]">
                      <Check className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[var(--endfield-accent)]" aria-hidden="true" />
                      <span>{b}</span>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      </div>

      <div className="mt-5">
        <Link
          to="/pricing"
          className="inline-flex items-center gap-2 font-mono text-xs uppercase tracking-[0.12em] font-extrabold text-[var(--endfield-accent)] hover:underline"
        >
          <span>Compare all plans in detail</span>
          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
        </Link>
      </div>
    </section>
  );
};

/* -------------------------------------------------------------------------- */
/* 7. FAQ — Tactical Dossier Accordions with Left Active Optical Blades       */
/* -------------------------------------------------------------------------- */
export const FaqSection: React.FC<{ onLaunch?: () => void }> = ({ onLaunch }) => {
  const [open, setOpen] = useState<string | null>(FAQ_ITEMS[0]?.id ?? null);
  const baseId = useId();
  return (
    <section id="faq" aria-labelledby="faq-title" className={sectionWrap}>
      <SectionTitle code="07" kicker="FAQ" id="faq-title" title="Questions, answered" />
      <div className="mt-8 grid gap-8 lg:grid-cols-12 items-start">
      <div className="lg:col-span-7 divide-y divide-[var(--border-subtle)] border-y border-[var(--border-strong)]/70">
        {FAQ_ITEMS.map((item, idx) => {
          const expanded = open === item.id;
          return (
            <div
              key={item.id}
              className={`relative transition-colors ${
                expanded
                  ? 'bg-[var(--vossan-l2-chassis)] border-l-[3.5px] border-l-[var(--endfield-accent)]'
                  : 'border-l-[3.5px] border-l-transparent hover:bg-[var(--vossan-l2-chassis)]/45'
              }`}
            >
              <h3>
                <button
                  type="button"
                  aria-expanded={expanded}
                  aria-controls={`${baseId}-${item.id}`}
                  id={`${baseId}-${item.id}-btn`}
                  onClick={() => setOpen(expanded ? null : item.id)}
                  className="w-full min-h-[58px] px-4 sm:px-5 py-4 flex items-center justify-between gap-4 text-left text-base font-bold text-[var(--ink-primary)] cursor-pointer transition-colors"
                >
                  <span className="inline-flex items-baseline gap-3.5 min-w-0">
                    <span
                      className={`font-hud text-xs font-black tracking-[0.1em] shrink-0 ${
                        expanded ? 'text-[var(--endfield-accent)]' : 'text-[var(--ink-muted)]'
                      }`}
                    >
                      0{idx + 1}
                    </span>
                    <span>{item.question}</span>
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 shrink-0 text-[var(--endfield-accent)] transition-transform duration-150 ${expanded ? 'rotate-180' : ''}`}
                    aria-hidden="true"
                  />
                </button>
              </h3>
              <div
                id={`${baseId}-${item.id}`}
                role="region"
                aria-labelledby={`${baseId}-${item.id}-btn`}
                hidden={!expanded}
                className="pb-5 pl-12 pr-6 text-sm sm:text-base leading-relaxed text-[var(--ink-secondary)]"
              >
                {item.answer}
              </div>
            </div>
          );
        })}
      </div>
      <aside className="lg:col-span-5 vossan-bay p-6 sm:p-7 space-y-5 lg:sticky lg:top-24">
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--border-subtle)]">
          <span className="vossan-slanted-slab font-mono text-[10px] font-extrabold uppercase tracking-[0.14em]">
            <span>LOCAL VAULT SPEC</span>
          </span>
          <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--signal-emerald)]">
            ONLINE · $0
          </span>
        </div>
        <h3 className="font-display text-xl font-extrabold text-[var(--ink-primary)] leading-snug">
          Ready to run your day on your own hardware?
        </h3>
        <ul className="space-y-2.5 font-mono text-xs text-[var(--ink-secondary)]">
          <li className="flex items-center gap-2"><span className="h-1.5 w-1.5 bg-[var(--signal-emerald)]" />Zero accounts or credit cards required</li>
          <li className="flex items-center gap-2"><span className="h-1.5 w-1.5 bg-[var(--endfield-accent)]" />100% browser IndexedDB · export anytime</li>
          <li className="flex items-center gap-2"><span className="h-1.5 w-1.5 bg-[var(--endfield-signal)]" />Open source under {LICENSE_NAME}</li>
        </ul>
        <LaunchCta onLaunch={onLaunch} label="LAUNCH VOSSAN" size="lg" className="w-full" />
      </aside>
      </div>
    </section>
  );
};

/* -------------------------------------------------------------------------- */
/* 8. Final CTA band — Sealed Game-OS Launch Bay                              */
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
    <div className="vossan-cockpit-stage relative overflow-hidden p-7 sm:p-11">
      <div aria-hidden="true" className="endfield-optical-edge absolute top-0 left-0 right-0" />
      <div className="relative z-10 grid gap-6 lg:grid-cols-12 items-center">
        <div className="lg:col-span-7 space-y-3 text-left">
          <div className="flex items-center gap-3">
            <span className="vossan-slanted-slab font-mono text-[10px] font-extrabold uppercase tracking-[0.14em]">
              <span>READY TO START</span>
            </span>
            <span className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--endfield-accent)]">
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
