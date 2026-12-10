import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { ArrowDown } from 'lucide-react';
import { useReducedMotionSafe } from '../design-system/motion';
import { CockpitCanvas3D, type CockpitFocusChannel } from '../design-system/CockpitCanvas3D';
import { LaunchCta, MarketingLayout } from '../marketing/MarketingChrome';
import { Seo } from '../seo/Seo';
import { buildOrganizationJsonLd, buildSoftwareApplicationJsonLd, buildFaqJsonLd } from '../seo/structuredData';
import { useMagnetic } from '../marketing/WelcomeHeroParts';
import { trackMarketingEvent } from '../marketing/analytics';
import {
  FaqSection,
  FinalCtaSection,
  HowItWorksSection,
  LiveDemoSection,
  ModulesSection,
  PricingTeaserSection,
  PrivacySection,
  SocialProofSection,
} from '../marketing/WelcomeSections';

interface PortalChannel {
  id: CockpitFocusChannel;
  code: string;
  label: string;
  readout: string;
}

const PORTAL_CHANNELS: PortalChannel[] = [
  {
    id: 'overview',
    code: '01',
    label: 'Bridge',
    readout: 'UNIFIED DAILY CORE · PRIORITY LOCK-ON · INSTANT TELEMETRY',
  },
  {
    id: 'planner',
    code: '02',
    label: 'Flight Plan',
    readout: 'MORNING · AFTERNOON · EVENING RUNWAY · ZERO-FRICTION DEPLOY',
  },
  {
    id: 'habits',
    code: '03',
    label: 'Habits',
    readout: '91-DAY CONSISTENCY MATRIX · STREAK CONTINUITY · ONE-TAP LOGGING',
  },
  {
    id: 'focus',
    code: '04',
    label: 'Focus',
    readout: 'CHRONO-REACTOR SESSIONS · DISTRACTION-FREE DEEP WORK BLOCKS',
  },
  {
    id: 'goals',
    code: '05',
    label: 'Goals',
    readout: 'LONG-RANGE MILESTONES · LINKED DIRECTLY TO DAILY SORTIES',
  },
];

function useDocumentTheme(): 'dark' | 'light' {
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    if (typeof document === 'undefined') return 'dark';
    return document.documentElement.classList.contains('dark') ? 'dark' : 'light';
  });

  useEffect(() => {
    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return;
    const root = document.documentElement;
    const sync = () => setTheme(root.classList.contains('dark') ? 'dark' : 'light');
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(root, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);

  return theme;
}

export const WelcomePage: React.FC = () => {
  const location = useLocation();
  const reducedMotion = useReducedMotionSafe();
  const domTheme = useDocumentTheme();
  const [activeChannel, setActiveChannel] = useState<CockpitFocusChannel>('overview');
  const [showStickyCta, setShowStickyCta] = useState(false);
  const heroRef = useRef<HTMLElement>(null);
  const magneticRef = useMagnetic<HTMLButtonElement>(6);

  const handleLaunch = useCallback(() => {
    trackMarketingEvent('hero_cta_click');
    window.dispatchEvent(new Event('vossan:launch'));
  }, []);

  // Hash navigation (#faq, #modules, #demo) + deep link #launch from other public pages.
  useEffect(() => {
    const hash = location.hash.replace('#', '');
    if (!hash) return;
    if (hash === 'launch') {
      handleLaunch();
      return;
    }
    const t = window.setTimeout(() => document.getElementById(hash)?.scrollIntoView({ block: 'start' }), 50);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.hash]);

  // Sticky mobile CTA once the hero leaves the viewport.
  useEffect(() => {
    const el = heroRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([entry]) => setShowStickyCta(!(entry?.isIntersecting ?? true)), {
      threshold: 0,
    });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const activeMeta = PORTAL_CHANNELS.find((c) => c.id === activeChannel) ?? PORTAL_CHANNELS[0]!;

  return (
    <MarketingLayout onLaunch={handleLaunch}>
      <Seo
        title="Vossan AI — Your life, on a heads-up display"
        description="Free, private AI Personal OS for habits, goals, focus, fitness and growth. Local-first, no account, bring your own AI key."
        path="/welcome"
        jsonLd={[buildSoftwareApplicationJsonLd(), buildOrganizationJsonLd(), buildFaqJsonLd()]}
      />

      {/* Full-Bleed 3D Game Launch Portal Hero */}
      <section
        ref={heroRef}
        aria-labelledby="hero-title"
        data-testid="welcome-3d-hero"
        className="relative min-h-[calc(100dvh-56px)] flex flex-col justify-between overflow-hidden border-b border-[var(--border-subtle)]"
      >
        {/* Real-Time Interactive 3D Spatial Canvas Backdrop */}
        <CockpitCanvas3D
          mode="welcome"
          theme={domTheme}
          focusChannel={activeChannel}
          staticFrame={reducedMotion}
          className="absolute inset-0 z-0"
        />

        {/* Optical Directional Contrast Veil (keeps left typography razor-sharp while right 3D stage stays unobstructed) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-[1] hidden dark:block"
          style={{
            background:
              'linear-gradient(94deg, rgba(4, 8, 16, 0.78) 0%, rgba(4, 8, 16, 0.42) 42%, rgba(4, 8, 16, 0.04) 74%, transparent 100%)',
          }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-[1] block dark:hidden"
          style={{
            background:
              'linear-gradient(94deg, rgba(244, 248, 254, 0.84) 0%, rgba(244, 248, 254, 0.48) 42%, rgba(244, 248, 254, 0.04) 74%, transparent 100%)',
          }}
        />

        {/* Quiet Top Horizon Datum Strip */}
        <div className="relative z-10 w-full max-w-[1280px] mx-auto px-5 sm:px-8 pt-6 sm:pt-8 flex items-center justify-between gap-4 font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--ink-secondary)]">
          <span className="inline-flex items-center gap-2">
            <span
              aria-hidden="true"
              className="h-1.5 w-1.5 rounded-full bg-[#0284C7] dark:bg-[#2CF6FF] shadow-[0_0_8px_#2CF6FF]"
            />
            <span className="text-[var(--ink-primary)] font-semibold">VOSSAN OS</span>
            <span aria-hidden="true" className="text-[var(--border-strong)]">//</span>
            <span className="hidden sm:inline">PERSONAL COMMAND DECK</span>
          </span>
          <span className="text-[var(--ink-muted)] tabular-nums">
            LOCAL-FIRST · ZERO ACCOUNT
          </span>
        </div>

        {/* Monumental Editorial Hero Stage (Floating Openly in 3D Space) */}
        <div className="relative z-10 w-full max-w-[1280px] mx-auto px-5 sm:px-8 py-8 sm:py-10 flex-1 flex flex-col justify-end lg:justify-center">
          <div className="max-w-[540px] space-y-5 sm:space-y-6">
            <div className="space-y-3">
              <p className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.24em] text-[#1456C6] dark:text-[#2CF6FF]">
                {activeMeta.code} // {activeMeta.label.toUpperCase()} CHANNEL LOCKED
              </p>
              <h1
                id="hero-title"
                className="font-display text-[44px] sm:text-[62px] lg:text-[74px] font-black uppercase tracking-[-0.03em] leading-[0.94] text-[var(--ink-primary)]"
              >
                Command
                <br />
                Your{' '}
                <span className="text-[#1456C6] dark:text-[#2CF6FF]">
                  Day.
                </span>
              </h1>
            </div>

            <p className="text-[15px] sm:text-[17px] leading-[1.6] text-[var(--ink-secondary)] max-w-[460px]">
              One calm, local-first personal operating system for daily missions, habits, deep focus, and goals — built to run directly in your browser.
            </p>

            {/* Sole Unmistakable Primary Trigger + Quiet Anchor */}
            <div className="pt-2 flex flex-wrap items-center gap-5">
              <LaunchCta
                magneticRef={magneticRef}
                onLaunch={handleLaunch}
                size="lg"
                label="LAUNCH VOSSAN"
                testId="welcome-launch"
                className="min-w-[216px] justify-center shadow-[0_0_28px_-6px_rgba(44,246,255,0.45)]"
              />

              <a
                href="#demo"
                className="group inline-flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] transition-colors py-2"
              >
                <span>Inspect live bridge</span>
                <ArrowDown
                  className="w-3.5 h-3.5 text-[#1456C6] dark:text-[#2CF6FF] transition-transform group-hover:translate-y-0.5"
                  aria-hidden="true"
                />
              </a>
            </div>
          </div>
        </div>

        {/* Bottom Horizon Interactive 3D Channel Bar */}
        <div className="relative z-10 w-full border-t border-[var(--border-subtle)]/80 bg-[#F4F8FE]/68 dark:bg-[#050A14]/64 backdrop-blur-md">
          <div className="max-w-[1280px] mx-auto px-4 sm:px-8 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2">
            <div
              role="group"
              aria-label="Interactive 3D orbital channels"
              className="flex items-center overflow-x-auto no-scrollbar -mx-1"
            >
              {PORTAL_CHANNELS.map((ch) => {
                const isActive = ch.id === activeChannel;
                return (
                  <button
                    key={ch.id}
                    type="button"
                    data-testid={`welcome-channel-${ch.id}`}
                    aria-pressed={isActive}
                    onMouseEnter={() => setActiveChannel(ch.id)}
                    onFocus={() => setActiveChannel(ch.id)}
                    onClick={() => setActiveChannel(ch.id)}
                    className="vossan-channel-switch shrink-0 cursor-pointer"
                  >
                    <span className="opacity-65">{ch.code}</span>
                    <span>{ch.label}</span>
                  </button>
                );
              })}
            </div>

            <p
              data-testid="welcome-channel-readout"
              className="hidden xl:flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--ink-secondary)] truncate"
            >
              <span
                aria-hidden="true"
                className="h-1.5 w-1.5 shrink-0 bg-[#EA580C] dark:bg-[#FF6B1A]"
              />
              <span className="truncate">{activeMeta.readout}</span>
            </p>
          </div>
        </div>
      </section>

      <LiveDemoSection onLaunch={handleLaunch} />
      <ModulesSection />
      <PrivacySection />
      <HowItWorksSection />
      <SocialProofSection />
      <PricingTeaserSection />
      <FaqSection />
      <FinalCtaSection onLaunch={handleLaunch} />

      {/* Sticky bottom CTA (mobile only, after the hero) */}
      <div
        inert={!showStickyCta}
        className={`sm:hidden fixed inset-x-0 bottom-0 z-30 px-4 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] bg-[#F5F8FC]/92 dark:bg-[#05080F]/92 backdrop-blur-md border-t border-[var(--border-strong)]/60 transition-transform duration-200 ${
          showStickyCta ? 'translate-y-0' : 'translate-y-full'
        }`}
        data-testid="welcome-sticky-cta"
      >
        <LaunchCta onLaunch={handleLaunch} label="LAUNCH VOSSAN" className="w-full" />
      </div>
      {!showStickyCta ? null : <div className="sm:hidden h-16" aria-hidden="true" />}
    </MarketingLayout>
  );
};

export default WelcomePage;
