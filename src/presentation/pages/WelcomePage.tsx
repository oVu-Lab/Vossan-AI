import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { ArrowDown } from 'lucide-react';
import { CommandCore } from '../marketing/CommandCore';
import { LaunchCta, MarketingLayout } from '../marketing/MarketingChrome';
import { POSITIONING } from '../marketing/marketingConfig';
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

const ObsidianHorizonGrid = React.lazy(() => import('../marketing/ObsidianHorizonGrid'));

const HERO_SPEC_ITEMS = [
  { code: 'VAULT', label: 'Local IndexedDB', tone: '#10B981' },
  { code: 'CIPHER', label: 'AES-256-GCM', tone: '#00F0FF' },
  { code: 'UPLINK', label: 'BYOK AI', tone: '#FF4D00' },
  { code: 'LICENSE', label: '$0 Forever', tone: '#E8F6FF' },
] as const;

const IdleHorizonGrid: React.FC = () => {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number };
    if (typeof w.requestIdleCallback === 'function') {
      const id = w.requestIdleCallback(() => setReady(true), { timeout: 1400 });
      return () => (window as Window & { cancelIdleCallback?: (id: number) => void }).cancelIdleCallback?.(id);
    }
    const t = window.setTimeout(() => setReady(true), 600);
    return () => window.clearTimeout(t);
  }, []);
  if (!ready) return null;
  return (
    <Suspense fallback={null}>
      <ObsidianHorizonGrid />
    </Suspense>
  );
};

/* -------------------------------------------------------------------------- */
/* Screen 1: Open Cut-Obsidian Hangar Launch Stage                            */
/* -------------------------------------------------------------------------- */
export const WelcomePage: React.FC = () => {
  const location = useLocation();
  const [showStickyCta, setShowStickyCta] = useState(false);
  const heroRef = useRef<HTMLElement>(null);
  const magneticRef = useMagnetic<HTMLButtonElement>(5);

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

  const [beforeHighlight, afterHighlight] = POSITIONING.oneLiner.split('heads-up');

  return (
    <MarketingLayout onLaunch={handleLaunch}>
      <Seo
        title="Vossan AI — Your life, on a heads-up display"
        description="Free, private AI Personal OS for habits, goals, focus, fitness and growth. Local-first, no account, bring your own AI key."
        path="/welcome"
        jsonLd={[buildSoftwareApplicationJsonLd(), buildOrganizationJsonLd(), buildFaqJsonLd()]}
      />

      {/* Open Cut-Obsidian Launch Stage (Breaks out of the old flat rectangular box) */}
      <section
        ref={heroRef}
        aria-labelledby="hero-title"
        className="relative w-full overflow-x-clip border-b border-[var(--border-subtle)]/80 bg-gradient-to-b from-[#E6ECF3] via-[#ECF1F7] to-[#E2E9F2] dark:from-[#03050A] dark:via-[#060A14] dark:to-[#03050A]"
      >
        {/* Interactive Lazy 2D Tactical Perspective/Refraction Grid (Zero Floating Dots) */}
        <IdleHorizonGrid />

        {/* Asymmetric Overlapping Slanted Hangar Backdrop Plane */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 w-full lg:w-[54%] bg-[#DCE4EF]/70 dark:bg-[#080D19]/85"
          style={{ clipPath: 'polygon(14% 0, 100% 0, 100% 100%, 0% 100%)' }}
        />
        <span
          aria-hidden="true"
          className="pointer-events-none hidden lg:block absolute inset-y-0 right-[46%] w-[1.5px] opacity-75"
          style={{
            transform: 'skewX(-9deg)',
            background: 'linear-gradient(180deg, transparent 0%, #00F0FF 28%, #FF4D00 72%, transparent 100%)',
          }}
        />

        <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 pt-6 sm:pt-10 lg:pt-12 pb-10 sm:pb-14 lg:pb-16">
          {/* Open Horizon Coordinate Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-5 mb-7 sm:mb-9 border-b border-[var(--border-subtle)]/75">
            <div className="inline-flex flex-wrap items-center gap-3">
              <span
                className="inline-flex items-center gap-2 px-3 py-1 font-mono text-[10.5px] font-extrabold uppercase tracking-[0.18em] bg-[#070A12] text-[#E8F6FF] dark:bg-[#E8F6FF] dark:text-[#03050A]"
                style={{ transform: 'skewX(-12deg)' }}
              >
                <span style={{ transform: 'skewX(12deg)' }} className="inline-flex items-center gap-2">
                  <span aria-hidden="true" className="h-2 w-2 bg-[#FF4D00]" />
                  VOSSAN // OS
                </span>
              </span>
              <span className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.15em] text-[var(--ink-secondary)]">
                LOCAL-FIRST HANGAR · 0 BYTES TO CLOUD · VAULT{' '}
                <span className="text-[#047857] dark:text-[#10B981] font-bold">0.2ms</span>
              </span>
            </div>
            <div className="hidden md:flex items-center gap-3 font-mono text-[10px] uppercase tracking-[0.18em] text-[var(--ink-muted)]">
              <span>SEC-01 // 32.94°N</span>
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 border border-[#047857]/40 dark:border-[#10B981]/50 text-[#047857] dark:text-[#10B981] font-bold">
                <span aria-hidden="true" className="h-1.5 w-1.5 rotate-45 bg-current" />
                ONLINE
              </span>
            </div>
          </div>

          {/* Asymmetric Overlapping Composition: Left Typographic Blade / Right 2.5D Reactor */}
          <div className="grid lg:grid-cols-12 gap-9 lg:gap-8 items-center">
            <div className="lg:col-span-7 min-w-0 space-y-6 relative z-10">
              <h1
                id="hero-title"
                className="font-display font-extrabold uppercase tracking-[-0.025em] leading-[0.98] text-[2.45rem] sm:text-[3.5rem] lg:text-[4.15rem] text-[#070A12] dark:text-[#E8F6FF] hud-glitch-in"
              >
                {beforeHighlight}
                <span className="relative inline-block pb-1.5 text-[#1456C6] dark:text-[#00F0FF]">
                  heads-up
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute bottom-0 left-0 right-0 h-[3.5px]"
                    style={{
                      background: 'linear-gradient(90deg, #FF4D00 0%, #00F0FF 78%, transparent 100%)',
                    }}
                  />
                </span>
                <span className="text-[#1456C6] dark:text-[#00F0FF]">{afterHighlight}</span>
              </h1>

              <p className="text-base sm:text-[17px] leading-relaxed text-[var(--ink-secondary)] max-w-xl">
                {POSITIONING.sub}
              </p>

              {/* ONE High-Voltage Focal CTA (PlasmaConduit) + Crisp Secondary Trigger */}
              <div className="flex flex-col sm:flex-row sm:items-center gap-3.5 pt-1">
                <LaunchCta
                  onLaunch={handleLaunch}
                  label="LAUNCH VOSSAN"
                  size="lg"
                  focalConduit
                  testId="welcome-launch"
                  magneticRef={magneticRef}
                />
                <a
                  href="#demo"
                  className="inline-flex items-center justify-center gap-2 min-h-[50px] px-6 font-mono text-xs sm:text-[13px] font-bold uppercase tracking-[0.14em] text-[#070A12] dark:text-[#E8F6FF] bg-white/90 dark:bg-[#080C16]/90 border border-[#070A12]/25 dark:border-[#E8F6FF]/22 hover:border-[#1456C6] dark:hover:border-[#00F0FF] transition-colors cursor-pointer"
                  style={{ clipPath: 'polygon(10px 0, 100% 0, 100% calc(100% - 10px), calc(100% - 10px) 100%, 0 100%, 0 10px)' }}
                >
                  <span>TRY LIVE COCKPIT</span>
                  <ArrowDown className="w-4 h-4 text-[#1456C6] dark:text-[#00F0FF]" aria-hidden="true" />
                </a>
              </div>

              {/* Unboxed Hairline Telemetry Strip (Zero Recessed Box Cage) */}
              <ul
                className="pt-4 mt-2 border-t border-[var(--border-subtle)]/80 grid grid-cols-2 sm:grid-cols-4 gap-y-3 sm:divide-x sm:divide-[var(--border-subtle)]/70"
                aria-label="Highlights"
              >
                {HERO_SPEC_ITEMS.map((item, idx) => (
                  <li key={item.label} className={idx === 0 ? 'sm:pr-4' : 'sm:px-4'}>
                    <span className="flex items-center gap-1.5 font-mono text-[9.5px] font-bold uppercase tracking-[0.16em] text-[var(--ink-muted)]">
                      <span
                        aria-hidden="true"
                        className="h-1.5 w-1.5 rotate-45 shrink-0"
                        style={{
                          backgroundColor:
                            item.tone === '#E8F6FF' ? 'var(--ink-primary)' : item.tone,
                        }}
                      />
                      {item.code}
                    </span>
                    <span className="mt-1 block font-mono text-[11px] sm:text-xs font-bold uppercase tracking-[0.06em] text-[var(--ink-primary)] truncate">
                      {item.label}
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Right: 2.5D Machined Obsidian Reactor breaking forward */}
            <div className="lg:col-span-5 min-w-0 relative flex items-center justify-center lg:translate-y-1">
              <div
                aria-hidden="true"
                data-testid="welcome-hero-optical-prism"
                className="pointer-events-none absolute -inset-6 -z-10 opacity-35 dark:opacity-85"
                style={{
                  background:
                    'radial-gradient(ellipse 62% 58% at 50% 45%, rgba(0, 240, 255, 0.16) 0%, rgba(255, 77, 0, 0.07) 48%, transparent 72%)',
                }}
              />
              <CommandCore poweredOn />
            </div>
          </div>
        </div>
      </section>

      <div className="vossan-cv-auto">
        <LiveDemoSection onLaunch={handleLaunch} />
      </div>
      <div className="vossan-cv-auto">
        <ModulesSection />
      </div>
      <div className="vossan-cv-auto">
        <PrivacySection />
      </div>
      <div className="vossan-cv-auto">
        <HowItWorksSection />
      </div>
      <div className="vossan-cv-auto">
        <SocialProofSection />
      </div>
      <div className="vossan-cv-auto">
        <PricingTeaserSection />
      </div>
      <div className="vossan-cv-auto">
        <FaqSection />
      </div>
      <div className="vossan-cv-auto">
        <FinalCtaSection onLaunch={handleLaunch} />
      </div>

      {/* Sticky bottom CTA (mobile only, after the hero) */}
      <div
        inert={!showStickyCta}
        className={`sm:hidden fixed inset-x-0 bottom-0 z-30 px-4 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] bg-[#E6ECF3] dark:bg-[#03050A] border-t border-[var(--border-strong)]/60 transition-transform duration-200 ${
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
