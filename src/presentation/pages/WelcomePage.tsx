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

const ObsidianPrismBackdrop = React.lazy(() => import('../marketing/ObsidianPrismBackdrop'));
const MechaVfxLayer = React.lazy(() => import('../design-system/MechaVfxLayer'));

const HERO_OUTCOMES = [
  { idx: '01', label: 'Private locally', detail: 'Stays on your device' },
  { idx: '02', label: 'Zero lock-in', detail: 'Bring your own AI key' },
  { idx: '03', label: 'Encrypted sync', detail: 'Optional encrypted sync' },
  { idx: '04', label: 'Free forever', detail: 'Free & open source' },
] as const;

export const WelcomePage: React.FC = () => {
  const location = useLocation();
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

  const [beforeHighlight, afterHighlight] = POSITIONING.oneLiner.split('heads-up');

  return (
    <MarketingLayout
      onLaunch={handleLaunch}
      backdrop={
        <Suspense fallback={<div aria-hidden="true" className="obs-route-backdrop fixed inset-0 z-0" />}>
          <ObsidianPrismBackdrop />
        </Suspense>
      }
    >
      <Seo
        title="Vossan AI — Your life, on a heads-up display"
        description="Free, private AI Personal OS for habits, goals, focus, fitness and growth. Local-first, no account, bring your own AI key."
        path="/welcome"
        jsonLd={[buildSoftwareApplicationJsonLd(), buildOrganizationJsonLd(), buildFaqJsonLd()]}
      />

      {/* Lazy Impact VFX Layer mounted at WelcomePage level (outside .vossan-cv-auto) */}
      <Suspense fallback={null}>
        <MechaVfxLayer suppressAmbient />
      </Suspense>

      {/* Open Sculptural Hero directly over 3D ObsidianPrismBackdrop (zero SaaS card cage) */}
      <section
        ref={heroRef}
        aria-labelledby="hero-title"
        className="obs-section relative max-w-7xl mx-auto px-4 sm:px-6"
      >
        <div className="obs-stack-module grid lg:grid-cols-12 items-center">
          <div className="obs-stack-pad lg:col-span-7 min-w-0 flex flex-col">
            <div className="obs-stack-group flex flex-wrap items-center">
              <span
                data-testid="hero-anchor-slab"
                className="obs-invert-slab px-3 py-1 font-mono text-xs font-bold uppercase tracking-[0.14em]"
              >
                FREE · NO ACCOUNT
              </span>
              <span className="obs-stack-tight inline-flex items-center font-mono text-xs uppercase tracking-[0.12em] text-[var(--obs-ink-secondary)]">
                <span
                  aria-hidden="true"
                  className="h-3 w-[2px] bg-[var(--obs-accent)]"
                />
                <span>Local-first personal OS</span>
              </span>
            </div>

            <h1 id="hero-title" className="hud-display text-[var(--obs-ink)]">
              {beforeHighlight}
              <span className="relative inline-block pb-2 text-[var(--obs-accent)] ">
                heads-up
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute bottom-0 left-0 right-0 h-[2px]"
                  style={{
                    background: 'linear-gradient(90deg, #1D6BFF 0%, #38BDF8 64%, #F4FAFF 94%, transparent 100%)',
                  }}
                />
              </span>
              <span className="text-[var(--obs-accent)] ">
                {afterHighlight}
              </span>
            </h1>

            <p className="text-base sm:text-lg leading-relaxed text-[var(--obs-ink-secondary)] max-w-xl">
              {POSITIONING.sub}
            </p>

            {/* Primary Sealed Asymmetric-Chamfer Ignition Triggers (Sole Focal Optical Sweep on Hero CTA) */}
            <div className="obs-stack-group flex flex-col sm:flex-row sm:items-center pt-2">
              <LaunchCta
                onLaunch={handleLaunch}
                label="LAUNCH VOSSAN"
                size="lg"
                focalSweep
                testId="welcome-launch"
                magneticRef={magneticRef}
              />
              <a
                href="#demo"
                data-testid="hero-try-live"
                className="obs-chamfer-sm group inline-flex cursor-pointer select-none"
              >
                <span className="obs-chamfer-sm-face obs-stack-tight inline-flex w-full items-center justify-center min-h-[48px] px-6 font-mono text-sm font-semibold uppercase tracking-[0.12em] text-[var(--obs-ink)]">
                  <span>TRY IT LIVE</span>
                  <ArrowDown className="w-4 h-4 text-[var(--obs-accent)] transition-transform group-hover:translate-y-0.5" aria-hidden="true" />
                </span>
              </a>
            </div>

            {/* Open-Air Top-Hairline Architectural Spec Strip (Zero Box Cage) */}
            <ul
              data-testid="hero-outcomes-row"
              className="obs-stack-group border-t border-[var(--obs-hairline)] pt-4 grid grid-cols-2 sm:grid-cols-4"
              aria-label="Core benefits"
            >
              {HERO_OUTCOMES.map((item) => (
                <li key={item.label} className="obs-stack-micro flex flex-col min-w-0">
                  <div className="obs-stack-tight flex items-center">
                    <span
                      aria-hidden="true"
                      className="h-3 w-[2px] shrink-0"
                      style={{
                        background: 'linear-gradient(180deg, var(--obs-ice) 0%, var(--obs-cobalt) 100%)',
                      }}
                    />
                    <span className="font-mono text-[10px] font-bold tracking-[0.14em] text-[var(--obs-accent)]">
                      {item.idx}
                    </span>
                    <span className="font-mono text-[11px] font-bold uppercase tracking-[0.06em] text-[var(--obs-ink)] truncate">
                      {item.label}
                    </span>
                  </div>
                  <span className="pl-2 text-xs text-[var(--obs-ink-secondary)] truncate">
                    {item.detail}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <div className="lg:col-span-5 min-w-0 relative flex items-center justify-center">
            <CommandCore poweredOn />
          </div>
        </div>
      </section>

      <div className="vossan-cv-auto"><LiveDemoSection onLaunch={handleLaunch} /></div>
      <div className="vossan-cv-auto"><ModulesSection /></div>
      <div className="vossan-cv-auto"><PrivacySection /></div>
      <div className="vossan-cv-auto"><HowItWorksSection /></div>
      <div className="vossan-cv-auto"><SocialProofSection /></div>
      <div className="vossan-cv-auto"><PricingTeaserSection /></div>
      <div className="vossan-cv-auto"><FaqSection /></div>
      <div className="vossan-cv-auto"><FinalCtaSection onLaunch={handleLaunch} /></div>

      {/* Sticky bottom CTA (mobile only, after the hero) */}
      <div
        inert={!showStickyCta}
        className={`sm:hidden fixed inset-x-0 bottom-0 z-30 px-4 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] obs-header border-t border-[var(--obs-hairline)] transition-transform duration-200 ${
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
