import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { ArrowDown } from 'lucide-react';
import { CommandCore } from '../marketing/CommandCore';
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

const ObsidianMonolithStage = React.lazy(() => import('../marketing/ObsidianMonolithStage'));
const MechaVfxLayer = React.lazy(() => import('../design-system/MechaVfxLayer'));

const HUMAN_OUTCOMES = [
  { label: 'Private on your device', detail: 'Zero forced cloud' },
  { label: 'Bring your own AI', detail: 'Direct key control' },
  { label: 'Free forever', detail: 'Open source core' },
  { label: 'No account needed', detail: 'Start in seconds' },
] as const;

/* -------------------------------------------------------------------------- */
/* Welcome — Monolith Obsidian × Kinetic Hardware                             */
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

  return (
    <MarketingLayout onLaunch={handleLaunch} spotlight={false}>
      <Seo
        title="Vossan AI — Your life, on a heads-up display"
        description="Free, private AI Personal OS for habits, goals, focus, fitness and growth. Local-first, no account, bring your own AI key."
        path="/welcome"
        jsonLd={[buildSoftwareApplicationJsonLd(), buildOrganizationJsonLd(), buildFaqJsonLd()]}
      />

      {/* Lazy-loaded Interactive Macro Obsidian Light-Field + Portaled Tiered Cyber VFX Layer (outside .vossan-cv-auto) */}
      <Suspense fallback={null}>
        <ObsidianMonolithStage />
      </Suspense>
      <Suspense fallback={null}>
        <MechaVfxLayer suppressAmbient />
      </Suspense>

      {/* Sculptural Overlapping Monolithic Hero (Zero 4-sided 1px SaaS wrapper card) */}
      <section
        ref={heroRef}
        aria-labelledby="hero-title"
        className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 pt-8 sm:pt-12 lg:pt-14 pb-12 lg:pb-16"
      >
        {/* Subtle oversized structural indices (3-5% opacity) */}
        <span aria-hidden="true" className="mo-hero-watermark top-4 right-6 hidden lg:block">
          01
        </span>

        {/* Exposed asymmetric horizontal recessed seam groove */}
        <div aria-hidden="true" className="mo-seam-bar mb-8 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="mo-invert-slab px-3 py-1 font-mono text-[10.5px] font-extrabold uppercase tracking-[0.16em]">
              FREE · NO ACCOUNT
            </span>
            <span className="hidden sm:inline font-mono text-[10.5px] font-semibold uppercase tracking-[0.16em] text-[var(--mo-ink-2)]">
              LOCAL-FIRST PERSONAL OS
            </span>
          </div>
          <span className="font-mono text-[10.5px] font-bold uppercase tracking-[0.16em] text-[var(--mo-ink-3)]">
            01 / 03
          </span>
        </div>

        <div className="relative grid lg:grid-cols-12 gap-10 lg:gap-8 items-center">
          {/* Left Sculptural Monolithic Typography & Ignition Controls */}
          <div className="lg:col-span-7 min-w-0 space-y-6 relative">
            <h1 id="hero-title" className="mo-hero-display text-[var(--mo-ink)]">
              Your life, on a{' '}
              <span className="relative inline-block">
                <span className="text-[var(--mo-ignite)]">heads-up</span>
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -bottom-1 left-0 right-0 h-[3px] bg-[var(--mo-ignite)]"
                />
              </span>{' '}
              display.
            </h1>

            <p className="text-base sm:text-lg leading-relaxed text-[var(--mo-ink-2)] max-w-xl">
              Track habits, run deep focus blocks, plan your day, and level up — all stored privately on your device, with optional bring-your-own AI.
            </p>

            <div className="flex flex-col sm:flex-row sm:items-center gap-3 pt-1">
              <LaunchCta
                onLaunch={handleLaunch}
                label="LAUNCH VOSSAN"
                size="lg"
                testId="welcome-launch"
                magneticRef={magneticRef}
              />
              <a
                href="#demo"
                className="mo-secondary-btn inline-flex items-center justify-center gap-2 min-h-[50px] px-6 font-mono text-xs font-bold uppercase tracking-[0.14em] cursor-pointer"
              >
                <span>TRY IT LIVE</span>
                <ArrowDown className="w-4 h-4 text-[var(--mo-ignite)]" aria-hidden="true" />
              </a>
            </div>

            {/* Clean Hairline Human Outcomes Row */}
            <ul
              className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-6 border-t border-[var(--mo-hairline)]"
              aria-label="Key benefits"
            >
              {HUMAN_OUTCOMES.map((item, idx) => (
                <li key={item.label} className="min-w-0">
                  <span className="block font-mono text-[10px] font-bold tracking-[0.14em] text-[var(--mo-ignite)]">
                    0{idx + 1}
                  </span>
                  <span className="mt-1 block text-xs sm:text-[13px] font-bold text-[var(--mo-ink)] leading-snug">
                    {item.label}
                  </span>
                  <span className="mt-0.5 block text-[11px] text-[var(--mo-ink-3)]">
                    {item.detail}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          {/* Right Overlapping Kinetic Armor Shutter Bay */}
          <div className="lg:col-span-5 min-w-0 relative lg:-mt-2">
            <div className="mo-hero-bay-backdrop" aria-hidden="true" />
            <CommandCore poweredOn />
          </div>
        </div>
      </section>

      <div className="vossan-cv-auto relative z-10"><LiveDemoSection onLaunch={handleLaunch} /></div>
      <div className="vossan-cv-auto relative z-10"><ModulesSection /></div>
      <div className="vossan-cv-auto relative z-10"><PrivacySection /></div>
      <div className="vossan-cv-auto relative z-10"><HowItWorksSection /></div>
      <div className="vossan-cv-auto relative z-10"><SocialProofSection /></div>
      <div className="vossan-cv-auto relative z-10"><PricingTeaserSection /></div>
      <div className="vossan-cv-auto relative z-10"><FaqSection /></div>
      <div className="vossan-cv-auto relative z-10"><FinalCtaSection onLaunch={handleLaunch} /></div>

      {/* Sticky bottom CTA (mobile only, after the hero) */}
      <div
        inert={!showStickyCta}
        className={`sm:hidden fixed inset-x-0 bottom-0 z-30 px-4 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] bg-[var(--mo-void)] border-t border-[var(--mo-hairline)] transition-transform duration-200 ${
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
