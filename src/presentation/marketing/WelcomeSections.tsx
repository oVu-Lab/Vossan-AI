import React, { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Brain,
  CalendarDays,
  Check,
  ChevronDown,
  Dumbbell,
  Flame,
  Lock,
  Pause,
  Play,
  Repeat,
  ScanLine,
  Shield,
  Target,
  Timer,
  Wind,
} from 'lucide-react';
import { motion } from 'motion/react';
import { GlassPanel, HudChip, SegmentedGauge } from '../design-system/hud';
import { useReducedMotionSafe } from '../design-system/motion';
import {
  DEMO_COACH_EXCHANGE,
  DEMO_DASHBOARD,
  DEMO_FOCUS,
  DEMO_HABITS,
  DEMO_HEATMAP,
  DEMO_TABS,
  type DemoTabId,
} from './demoData';
import { FAQ_ITEMS } from './faqData';
import { EXTRA_SYSTEMS, FEATURE_MODULES, type FeatureIconKey } from './featuresData';
import { LaunchCta, Reveal, RevealItem, SectionTitle } from './MarketingChrome';
import { GITHUB_URL, LICENSE_NAME, MARKETING_FLAGS } from './marketingConfig';
import { trackMarketingEvent } from './analytics';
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

const sectionWrap = 'relative max-w-7xl mx-auto px-4 sm:px-6 py-16 sm:py-24 scroll-mt-16';

/* -------------------------------------------------------------------------- */
/* 1. Live Command Deck demo (WAI-ARIA tabs, auto-cycle until interaction)    */
/* -------------------------------------------------------------------------- */
const TypedText: React.FC<{ text: string; active: boolean }> = ({ text, active }) => {
  const reducedMotion = useReducedMotionSafe();
  const [n, setN] = useState(reducedMotion ? text.length : 0);
  useEffect(() => {
    if (reducedMotion || !active) {
      setN(text.length);
      return;
    }
    setN(0);
    const id = window.setInterval(() => setN((c) => (c >= text.length ? c : c + 2)), 18);
    return () => window.clearInterval(id);
  }, [text, active, reducedMotion]);
  return (
    <>
      <span aria-hidden="true">{text.slice(0, n)}</span>
      <span className="sr-only">{text}</span>
    </>
  );
};

const DemoPanel: React.FC<{ tab: DemoTabId }> = ({ tab }) => {
  if (tab === 'dashboard') {
    return (
      <div className="grid gap-3 sm:grid-cols-[auto_1fr]">
        <div className="hud-glass chamfer-sm p-4 flex flex-col items-center justify-center min-w-[150px]">
          <span className="font-hud text-4xl font-bold text-[var(--ink-primary)] hud-numeral-glow tabular-nums">
            {DEMO_DASHBOARD.dailyCorePct}%
          </span>
          <span className="hud-micro text-[var(--ink-secondary)] mt-1">Daily Core</span>
        </div>
        <div className="space-y-3">
          <div className="hud-glass chamfer-sm p-3">
            <p className="hud-micro text-[var(--highlight-primary)]">Primary objective</p>
            <p className="text-base font-semibold text-[var(--ink-primary)] mt-1">{DEMO_DASHBOARD.nextAction.title}</p>
            <p className="font-mono text-xs text-[var(--ink-secondary)] mt-0.5">{DEMO_DASHBOARD.nextAction.meta}</p>
          </div>
          {DEMO_DASHBOARD.rows.map((r) => (
            <div key={r.label} className="grid grid-cols-[72px_1fr_auto] items-center gap-3">
              <span className="text-sm text-[var(--ink-secondary)]">{r.label}</span>
              <SegmentedGauge percent={r.pct} color={r.color} segments={16} label={`${r.label} ${r.value}`} />
              <span className="font-mono text-xs tabular-nums text-[var(--ink-primary)]">{r.value}</span>
            </div>
          ))}
          <div className="flex items-end gap-1.5 h-16" aria-label="7-day rhythm" role="img">
            {DEMO_DASHBOARD.week.map((v, i) => (
              <span key={i} className="flex-1 bg-[var(--accent-primary)]" style={{ height: `${v}%`, opacity: 0.35 + v / 160 }} />
            ))}
          </div>
        </div>
      </div>
    );
  }
  if (tab === 'coach') {
    return (
      <div className="space-y-3 font-mono text-sm">
        {DEMO_COACH_EXCHANGE.map((m, i) => (
          <div
            key={i}
            className={`chamfer-sm p-3 ${m.role === 'user' ? 'bg-[var(--surface-subtle)] ml-8' : 'hud-glass mr-8 border-[color-mix(in_srgb,var(--signal-magenta)_45%,transparent)]'}`}
          >
            <p className="text-[11px] tracking-[0.16em] mb-1" style={{ color: m.role === 'user' ? 'var(--ink-secondary)' : 'var(--signal-magenta)' }}>
              {m.role === 'user' ? 'YOU' : 'VOSSAN://COACH'}
            </p>
            <p className="text-[var(--ink-primary)] leading-relaxed font-sans">
              {m.role === 'coach' ? <TypedText text={m.text} active /> : m.text}
            </p>
          </div>
        ))}
      </div>
    );
  }
  if (tab === 'habits') {
    return (
      <div className="grid gap-4 sm:grid-cols-2">
        <ul className="space-y-2">
          {DEMO_HABITS.map((h) => (
            <li key={h.name} className="flex items-center justify-between gap-2 chamfer-xs bg-[var(--surface-subtle)] px-3 py-2">
              <span className="flex items-center gap-2 text-sm text-[var(--ink-primary)]">
                <span
                  className={`w-5 h-5 inline-flex items-center justify-center chamfer-xs border ${h.done ? 'bg-[var(--accent-primary)] border-[var(--accent-primary)] text-[var(--accent-ink)]' : 'border-[var(--border-strong)]'}`}
                  aria-hidden="true"
                >
                  {h.done && <Check className="w-3.5 h-3.5" />}
                </span>
                {h.name}
                <span className="sr-only">{h.done ? '(done today)' : '(not done yet)'}</span>
              </span>
              <span className="inline-flex items-center gap-1 font-mono text-xs text-[var(--highlight-primary)]">
                <Flame className="w-3.5 h-3.5" aria-hidden="true" />
                {h.streak}d
              </span>
            </li>
          ))}
        </ul>
        <div>
          <p className="hud-micro text-[var(--ink-secondary)] mb-2">5-week heatmap</p>
          <div className="grid grid-cols-7 gap-1.5 max-w-[260px]" role="img" aria-label="Sample five-week habit heatmap, mostly consistent">
            {DEMO_HEATMAP.map((v, i) => (
              <span
                key={i}
                className="aspect-square chamfer-xs"
                style={{
                  backgroundColor: v === 0 ? 'var(--surface-subtle)' : 'var(--accent-primary)',
                  opacity: v === 0 ? 1 : 0.25 + v * 0.18,
                  boxShadow: v === 4 ? '0 0 8px var(--accent-glow)' : undefined,
                }}
              />
            ))}
          </div>
        </div>
      </div>
    );
  }
  const pct = 1 - DEMO_FOCUS.remainingSeconds / DEMO_FOCUS.totalSeconds;
  const mm = String(Math.floor(DEMO_FOCUS.remainingSeconds / 60)).padStart(2, '0');
  const ss = String(DEMO_FOCUS.remainingSeconds % 60).padStart(2, '0');
  const C = 2 * Math.PI * 70;
  return (
    <div className="grid gap-4 sm:grid-cols-[auto_1fr] items-center">
      <svg viewBox="0 0 160 160" className="w-40 h-40 mx-auto" role="img" aria-label={`Sample focus session, ${mm}:${ss} remaining`}>
        <circle cx="80" cy="80" r="70" fill="none" stroke="var(--surface-subtle)" strokeWidth="8" />
        <circle
          cx="80"
          cy="80"
          r="70"
          fill="none"
          stroke="var(--signal-emerald)"
          strokeWidth="8"
          strokeDasharray={C}
          strokeDashoffset={C * pct}
          transform="rotate(-90 80 80)"
        />
        <text x="80" y="86" textAnchor="middle" fontFamily="var(--font-mono)" fontSize="26" fill="var(--ink-primary)">
          {mm}:{ss}
        </text>
        <text x="80" y="108" textAnchor="middle" fontFamily="var(--font-mono)" fontSize="9" letterSpacing="2" fill="var(--signal-emerald)">
          ENGAGED
        </text>
      </svg>
      <div className="space-y-2">
        <p className="text-base font-semibold text-[var(--ink-primary)]">{DEMO_FOCUS.task}</p>
        <p className="font-mono text-sm text-[var(--ink-secondary)]">
          Today: {Math.floor(DEMO_FOCUS.todayMinutes / 60)}h{String(DEMO_FOCUS.todayMinutes % 60).padStart(2, '0')}m · {DEMO_FOCUS.sessions} sessions
        </p>
      </div>
    </div>
  );
};

export const LiveDemoSection: React.FC<{ onLaunch: () => void }> = ({ onLaunch }) => {
  const reducedMotion = useReducedMotionSafe();
  const [active, setActive] = useState<DemoTabId>('dashboard');
  const [autoCycle, setAutoCycle] = useState(!reducedMotion);
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const baseId = useId();
  const touchStart = useRef<number | null>(null);

  useEffect(() => {
    if (reducedMotion) setAutoCycle(false);
  }, [reducedMotion]);

  useEffect(() => {
    if (!autoCycle) return;
    const id = window.setInterval(() => {
      if (document.hidden) return;
      setActive((cur) => {
        const idx = DEMO_TABS.findIndex((t) => t.id === cur);
        return DEMO_TABS[(idx + 1) % DEMO_TABS.length].id;
      });
    }, 5000);
    return () => window.clearInterval(id);
  }, [autoCycle]);

  const select = (id: DemoTabId, focus = false) => {
    setAutoCycle(false);
    setActive(id);
    trackMarketingEvent('demo_tab_interacted');
    if (focus) tabRefs.current[id]?.focus();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const idx = DEMO_TABS.findIndex((t) => t.id === active);
    let next = -1;
    if (e.key === 'ArrowRight') next = (idx + 1) % DEMO_TABS.length;
    else if (e.key === 'ArrowLeft') next = (idx - 1 + DEMO_TABS.length) % DEMO_TABS.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = DEMO_TABS.length - 1;
    if (next >= 0) {
      e.preventDefault();
      select(DEMO_TABS[next].id, true);
    }
  };

  const swipe = (dx: number) => {
    if (Math.abs(dx) < 48) return;
    const idx = DEMO_TABS.findIndex((t) => t.id === active);
    const next = dx < 0 ? Math.min(DEMO_TABS.length - 1, idx + 1) : Math.max(0, idx - 1);
    select(DEMO_TABS[next].id);
  };

  return (
    <section id="demo" aria-labelledby="demo-title" className={sectionWrap}>
      <SectionTitle code="DC-01" id="demo-title" title="Live Command Deck" sub="A real look at the HUD with sample data. Nothing here touches your device storage." />
      <GlassPanel chamfer="lg" className="mt-8 p-3 sm:p-5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div role="tablist" aria-label="Demo screens" className="flex gap-1 overflow-x-auto max-w-full" onKeyDown={onKeyDown}>
            {DEMO_TABS.map((t) => {
              const selected = t.id === active;
              return (
                <button
                  key={t.id}
                  ref={(el) => {
                    tabRefs.current[t.id] = el;
                  }}
                  role="tab"
                  type="button"
                  id={`${baseId}-tab-${t.id}`}
                  aria-selected={selected}
                  aria-controls={`${baseId}-panel`}
                  tabIndex={selected ? 0 : -1}
                  onClick={() => select(t.id)}
                  className={`relative min-h-[44px] sm:min-h-[36px] px-3 chamfer-xs text-sm font-medium whitespace-nowrap ${selected ? 'text-[var(--ink-primary)]' : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'}`}
                >
                  {selected && (
                    <motion.span
                      layoutId={`${baseId}-tab-glow`}
                      className="absolute inset-x-1 bottom-0 h-[2px] bg-[var(--accent-primary)] shadow-[0_0_8px_var(--accent-glow)]"
                      transition={reducedMotion ? { duration: 0 } : { duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                      aria-hidden="true"
                    />
                  )}
                  <span className="font-mono text-[11px] text-[var(--ink-muted)] mr-1.5">{t.code}</span>
                  {t.label}
                </button>
              );
            })}
          </div>
          {!reducedMotion && (
            <button
              type="button"
              onClick={() => setAutoCycle((v) => !v)}
              className="min-h-[44px] sm:min-h-[36px] px-3 inline-flex items-center gap-1.5 chamfer-xs text-xs font-mono uppercase tracking-[0.12em] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
              aria-pressed={!autoCycle}
            >
              {autoCycle ? <Pause className="w-3.5 h-3.5" aria-hidden="true" /> : <Play className="w-3.5 h-3.5" aria-hidden="true" />}
              {autoCycle ? 'Pause tour' : 'Auto tour'}
            </button>
          )}
        </div>
        <div
          id={`${baseId}-panel`}
          role="tabpanel"
          aria-labelledby={`${baseId}-tab-${active}`}
          tabIndex={0}
          className="mt-4 min-h-[300px] chamfer-sm bg-[var(--surface-scrim)] p-4 sm:p-5"
          onTouchStart={(e) => (touchStart.current = e.touches[0]?.clientX ?? null)}
          onTouchEnd={(e) => {
            if (touchStart.current !== null) swipe((e.changedTouches[0]?.clientX ?? 0) - touchStart.current);
            touchStart.current = null;
          }}
        >
          <DemoPanel tab={active} />
        </div>
        <div className="mt-4 flex justify-end">
          <button
            type="button"
            onClick={onLaunch}
            className="inline-flex items-center gap-2 min-h-[44px] px-4 chamfer-xs text-sm font-semibold text-[var(--accent-strong)] hover:bg-[var(--accent-soft)]"
          >
            Open the real thing <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </GlassPanel>
    </section>
  );
};

/* -------------------------------------------------------------------------- */
/* 2. Modules grid                                                            */
/* -------------------------------------------------------------------------- */
export const ModulesSection: React.FC = () => (
  <section id="modules" aria-labelledby="modules-title" className={sectionWrap}>
    <SectionTitle code="SYS-02" id="modules-title" title="Systems online" sub="Eight core modules, one local vault. Every system feeds your Daily Core." />
    <Reveal as="ul" className="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
      {FEATURE_MODULES.map((m) => {
        const Icon = FEATURE_ICONS[m.icon];
        return (
          <RevealItem as="li" key={m.slug}>
            <Link to={`/features/${m.slug}`} className="block h-full group focus-visible:outline-none">
              <GlassPanel chamfer="md" hoverLift className="h-full p-4 space-y-3 group-focus-visible:outline group-focus-visible:outline-2 group-focus-visible:outline-[var(--accent-primary)]">
                <div className="flex items-center justify-between">
                  <span className="w-10 h-10 inline-flex items-center justify-center chamfer-xs bg-[var(--accent-soft)] text-[var(--accent-strong)]">
                    <Icon className="w-5 h-5" />
                  </span>
                  <span className="font-mono text-[11px] tracking-[0.16em] text-[var(--ink-muted)]">{m.code}</span>
                </div>
                <h3 className="text-lg font-semibold text-[var(--ink-primary)]">{m.name}</h3>
                <p className="text-sm leading-relaxed text-[var(--ink-secondary)]">{m.tagline}</p>
                <span className="inline-flex items-center gap-1 text-sm font-medium text-[var(--accent-strong)]">
                  Explore <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                </span>
              </GlassPanel>
            </Link>
          </RevealItem>
        );
      })}
    </Reveal>
    <div className="mt-4 hud-glass chamfer-sm px-4 py-3 flex flex-wrap items-center gap-2">
      <span className="hud-micro text-[var(--highlight-primary)]">+ Also online</span>
      {EXTRA_SYSTEMS.map((s) => (
        <HudChip key={s} tone="neutral">
          {s}
        </HudChip>
      ))}
    </div>
  </section>
);

/* -------------------------------------------------------------------------- */
/* 3. Privacy architecture (animated SVG data flow)                           */
/* -------------------------------------------------------------------------- */
export const PrivacySection: React.FC = () => {
  const reducedMotion = useReducedMotionSafe();
  const draw = reducedMotion
    ? {}
    : {
        initial: { pathLength: 0 },
        whileInView: { pathLength: 1 },
        viewport: { once: true, amount: 0.4 },
        transition: { duration: 0.9, ease: [0.16, 1, 0.3, 1] as const },
      };
  return (
    <section id="privacy" aria-labelledby="privacy-title" className={sectionWrap}>
      <SectionTitle
        code="SEC-03"
        id="privacy-title"
        title="Privacy is the architecture"
        sub="Your data lives on your device. AI requests go straight to the provider you choose. Sync is optional and end-to-end encrypted."
      />
      <div className="mt-8 grid gap-6 lg:grid-cols-[1.4fr_1fr] items-center">
        <GlassPanel chamfer="lg" className="p-4 sm:p-6">
          <svg viewBox="0 0 600 300" className="w-full h-auto" role="img" aria-labelledby="privacy-diagram-desc">
            <desc id="privacy-diagram-desc">
              Data flow: your device stores data in IndexedDB and talks directly to your own AI provider using your key.
              Optional end-to-end encrypted sync (AES-256-GCM) goes to Cloudflare. Vossan servers never see your key.
            </desc>
            {/* nodes */}
            <g fontFamily="var(--font-mono)" fontSize="12" letterSpacing="1.5">
              <rect x="210" y="110" width="180" height="80" fill="var(--surface-elevated)" stroke="var(--accent-primary)" strokeWidth="1.5" />
              <text x="300" y="142" textAnchor="middle" fill="var(--ink-primary)" fontWeight="700">YOUR DEVICE</text>
              <text x="300" y="164" textAnchor="middle" fill="var(--accent-strong)">IndexedDB vault</text>
              <rect x="20" y="20" width="170" height="70" fill="var(--surface-elevated)" stroke="var(--signal-magenta)" strokeWidth="1.2" />
              <text x="105" y="50" textAnchor="middle" fill="var(--ink-primary)">YOUR AI PROVIDER</text>
              <text x="105" y="70" textAnchor="middle" fill="var(--ink-secondary)">direct · BYOK</text>
              <rect x="410" y="210" width="170" height="70" fill="var(--surface-elevated)" stroke="var(--signal-emerald)" strokeWidth="1.2" strokeDasharray="5 4" />
              <text x="495" y="240" textAnchor="middle" fill="var(--ink-primary)">CLOUDFLARE</text>
              <text x="495" y="260" textAnchor="middle" fill="var(--ink-secondary)">optional E2EE sync</text>
            </g>
            {/* flows */}
            <motion.path d="M210 130 C150 130 120 110 105 90" fill="none" stroke="var(--signal-magenta)" strokeWidth="2" {...draw} />
            <motion.path d="M390 170 C450 170 480 190 495 210" fill="none" stroke="var(--signal-emerald)" strokeWidth="2" strokeDasharray="6 5" {...draw} />
            <g fontFamily="var(--font-mono)" fontSize="11" fill="var(--ink-secondary)">
              <text x="130" y="125">⇄ your key, your request</text>
              <text x="400" y="200">AES-256-GCM</text>
            </g>
            <g>
              <rect x="400" y="30" width="180" height="56" fill="none" stroke="var(--border-strong)" strokeDasharray="3 4" />
              <text x="490" y="54" textAnchor="middle" fontFamily="var(--font-mono)" fontSize="11" fill="var(--ink-secondary)">VOSSAN SERVERS</text>
              <text x="490" y="72" textAnchor="middle" fontFamily="var(--font-mono)" fontSize="11" fill="var(--highlight-primary)">never see your key</text>
            </g>
          </svg>
        </GlassPanel>
        <ul className="space-y-3">
          {[
            { icon: Lock, title: 'Local vault', text: 'Everything is stored in IndexedDB on your device. No account required.' },
            { icon: Brain, title: 'Direct AI link', text: 'Your key is stored locally and sent only to your chosen provider.' },
            { icon: Shield, title: 'Encrypted sync, opt-in', text: 'Premium sync encrypts sensitive categories with AES-256-GCM before upload.' },
          ].map(({ icon: Icon, title, text }) => (
            <li key={title} className="flex gap-3">
              <span className="w-10 h-10 shrink-0 inline-flex items-center justify-center chamfer-xs bg-[var(--accent-soft)] text-[var(--accent-strong)]">
                <Icon className="w-5 h-5" aria-hidden="true" />
              </span>
              <div>
                <h3 className="text-base font-semibold text-[var(--ink-primary)]">{title}</h3>
                <p className="text-sm leading-relaxed text-[var(--ink-secondary)]">{text}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
};

/* -------------------------------------------------------------------------- */
/* 4. How it works                                                            */
/* -------------------------------------------------------------------------- */
const STEPS = [
  { n: '01', title: 'Calibrate in 2 minutes', text: 'A short guided conversation captures your goals, habits and routine.' },
  { n: '02', title: 'Your HUD assembles itself', text: 'Vossan builds your habits, missions and daily plan into one command deck.' },
  { n: '03', title: 'Level up daily', text: 'Log progress, run focus sessions and earn XP as your Daily Core fills up.' },
] as const;

export const HowItWorksSection: React.FC = () => (
  <section id="how" aria-labelledby="how-title" className={sectionWrap}>
    <SectionTitle code="OPS-04" id="how-title" title="How it works" />
    <Reveal as="ul" className="mt-8 grid gap-3 md:grid-cols-3">
      {STEPS.map((s) => (
        <RevealItem as="li" key={s.n}>
          <GlassPanel chamfer="md" className="h-full p-5 space-y-2">
            <span className="font-hud text-4xl font-bold text-[var(--accent-strong)] hud-numeral-glow">{s.n}</span>
            <h3 className="text-lg font-semibold text-[var(--ink-primary)]">{s.title}</h3>
            <p className="text-sm leading-relaxed text-[var(--ink-secondary)]">{s.text}</p>
          </GlassPanel>
        </RevealItem>
      ))}
    </Reveal>
  </section>
);

/* -------------------------------------------------------------------------- */
/* 5. Social proof (no invented quotes)                                       */
/* -------------------------------------------------------------------------- */
export interface Testimonial {
  quote: string;
  name: string;
  role?: string;
}
/** Real, attributed testimonials only. Empty by default → the testimonial block is hidden. */
export const TESTIMONIALS: readonly Testimonial[] = [];

export const SocialProofSection: React.FC = () => (
  <section id="proof" aria-labelledby="proof-title" className={sectionWrap}>
    <SectionTitle code="SIG-05" id="proof-title" title="Built in the open, tested like flight software" />
    <div className="mt-8 grid gap-3 sm:grid-cols-3">
      <GlassPanel chamfer="md" className="p-5">
        <p className="font-hud text-4xl font-bold text-[var(--ink-primary)] hud-numeral-glow">
          <Counter to={70} suffix="+" />
        </p>
        <p className="text-sm text-[var(--ink-secondary)] mt-1">automated test suites</p>
      </GlassPanel>
      <GlassPanel chamfer="md" className="p-5">
        <p className="font-hud text-4xl font-bold text-[var(--ink-primary)] hud-numeral-glow">
          <Counter to={0} prefix="$" />
        </p>
        <p className="text-sm text-[var(--ink-secondary)] mt-1">to run locally, forever</p>
      </GlassPanel>
      <GlassPanel chamfer="md" className="p-5">
        <a href={GITHUB_URL} target="_blank" rel="noopener noreferrer" className="block min-h-[44px] hover:underline">
          <p className="font-hud text-2xl font-bold text-[var(--ink-primary)]">Open source</p>
          <p className="text-sm text-[var(--ink-secondary)] mt-1">{LICENSE_NAME} · view on GitHub</p>
        </a>
      </GlassPanel>
    </div>
    <ul className="mt-4 flex flex-wrap gap-2" aria-label="Security controls">
      {['CSP: STRICT', 'E2EE: AES-256-GCM', 'CSRF: ENFORCED', 'TURNSTILE: BOT SHIELD'].map((c) => (
        <li key={c}>
          <HudChip tone="emerald">{c}</HudChip>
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
/* 6. Pricing teaser                                                          */
/* -------------------------------------------------------------------------- */
export const PricingTeaserSection: React.FC = () => (
  <section id="pricing" aria-labelledby="pricing-teaser-title" className={sectionWrap}>
    <SectionTitle code="PLN-06" id="pricing-teaser-title" title="Free where it matters" sub="Local is free forever. Hosted extras are optional." />
    <div className="mt-8 grid gap-3 md:grid-cols-3">
      {PLAN_SUMMARY.map((p, i) => (
        <GlassPanel key={p.id} chamfer="lg" accentTop={i === 0} className="p-5 space-y-2">
          <p className="hud-micro text-[var(--accent-strong)]">{p.tag}</p>
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-xl font-bold text-[var(--ink-primary)]">{p.name}</h3>
            <span className="font-hud text-2xl font-bold text-[var(--ink-primary)]">{p.price}</span>
          </div>
          <p className="text-sm leading-relaxed text-[var(--ink-secondary)]">{p.blurb}</p>
        </GlassPanel>
      ))}
    </div>
    <div className="mt-4">
      <Link to="/pricing" className="inline-flex items-center gap-2 min-h-[44px] px-4 chamfer-xs text-sm font-semibold text-[var(--accent-strong)] hover:bg-[var(--accent-soft)]">
        Compare plans <ArrowRight className="w-4 h-4" aria-hidden="true" />
      </Link>
    </div>
  </section>
);

/* -------------------------------------------------------------------------- */
/* 7. FAQ (WAI-ARIA disclosure accordion)                                     */
/* -------------------------------------------------------------------------- */
export const FaqSection: React.FC = () => {
  const [open, setOpen] = useState<string | null>(FAQ_ITEMS[0]?.id ?? null);
  const baseId = useId();
  return (
    <section id="faq" aria-labelledby="faq-title" className={sectionWrap}>
      <SectionTitle code="FAQ-07" id="faq-title" title="Questions, answered" />
      <div className="mt-8 max-w-3xl space-y-2">
        {FAQ_ITEMS.map((item) => {
          const expanded = open === item.id;
          return (
            <div key={item.id} className="hud-glass chamfer-sm">
              <h3>
                <button
                  type="button"
                  aria-expanded={expanded}
                  aria-controls={`${baseId}-${item.id}`}
                  id={`${baseId}-${item.id}-btn`}
                  onClick={() => setOpen(expanded ? null : item.id)}
                  className="w-full min-h-[52px] px-4 py-3 flex items-center justify-between gap-3 text-left text-base font-semibold text-[var(--ink-primary)]"
                >
                  {item.question}
                  <ChevronDown className={`w-5 h-5 shrink-0 transition-transform ${expanded ? 'rotate-180' : ''}`} aria-hidden="true" />
                </button>
              </h3>
              <div
                id={`${baseId}-${item.id}`}
                role="region"
                aria-labelledby={`${baseId}-${item.id}-btn`}
                hidden={!expanded}
                className="px-4 pb-4 text-base leading-relaxed text-[var(--ink-secondary)]"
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
/* 8. Final CTA band (+ optional waitlist form behind a flag, off by default) */
/* -------------------------------------------------------------------------- */
const WaitlistForm: React.FC = () => {
  const [email, setEmail] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'done' | 'error'>('idle');
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setState('sending');
    try {
      const csrfResponse = await fetch('/api/waitlist', { credentials: 'same-origin' });
      const csrfToken = csrfResponse.headers.get('x-meridian-csrf-token');
      if (!csrfResponse.ok || !csrfToken) throw new Error('CSRF token unavailable');
      const { createTurnstileTokenProvider } = await import('../../infrastructure/security/turnstileClient');
      const turnstileToken = await createTurnstileTokenProvider()({ action: 'waitlist' });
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
  if (state === 'done') return <p className="text-sm text-[var(--signal-emerald)]" role="status">Check your inbox to confirm.</p>;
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
        className="flex-1 min-h-[44px] chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-elevated)] px-3 text-base text-[var(--ink-primary)]"
      />
      <button type="submit" disabled={state === 'sending'} className="min-h-[44px] px-4 chamfer-xs bg-[var(--surface-subtle)] border border-[var(--border-strong)] text-sm font-semibold text-[var(--ink-primary)]">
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
    <GlassPanel chamfer="lg" accentTop className="p-6 sm:p-10 text-center space-y-5">
      <p className="hud-micro text-[var(--accent-strong)]">READY FOR LAUNCH</p>
      <h2 id="final-cta-title" className="hud-h2 text-[var(--ink-primary)]">
        Put your life on the HUD.
      </h2>
      <p className="text-base text-[var(--ink-secondary)] max-w-xl mx-auto">Free, private, and yours. No account needed to start.</p>
      <div className="flex justify-center">
        <LaunchCta onLaunch={onLaunch} label="Launch Vossan — free" size="lg" />
      </div>
      {MARKETING_FLAGS.waitlist && (
        <div className="flex justify-center pt-2">
          <WaitlistForm />
        </div>
      )}
    </GlassPanel>
  </section>
);
