import React, { useCallback, useEffect, useRef, useState } from 'react';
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

const HERO_SPEC_ITEMS = [
  { code: '01', label: 'Local IndexedDB' },
  { code: '02', label: 'AES-256-GCM' },
  { code: '03', label: 'BYOK AI' },
  { code: '04', label: '$0 Forever' },
] as const;

/* -------------------------------------------------------------------------- */
/* Screen 1: Welcome / Flagship Sci-Fi Game-OS Launch Portal                  */
/* -------------------------------------------------------------------------- */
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
    <MarketingLayout onLaunch={handleLaunch}>
      <Seo
        title="Vossan AI — Your life, on a heads-up display"
        description="Free, private AI Personal OS for habits, goals, focus, fitness and growth. Local-first, no account, bring your own AI key."
        path="/welcome"
        jsonLd={[buildSoftwareApplicationJsonLd(), buildOrganizationJsonLd(), buildFaqJsonLd()]}
      />

      {/* Full-Height Editorial Game-OS Launch Portal Stage */}
      <section
        ref={heroRef}
        aria-labelledby="hero-title"
        className="relative max-w-7xl mx-auto px-4 sm:px-6 pt-8 sm:pt-12 lg:pt-10 pb-10 lg:pb-14 lg:min-h-[calc(100svh-56px)] flex flex-col justify-between gap-10"
      >
        {/* Subtle Architectural Background Index Watermark */}
        <span
          aria-hidden="true"
          className="pointer-events-none select-none hidden lg:block absolute top-6 right-6 font-hud text-[140px] font-black leading-none tracking-tighter text-[var(--ink-primary)] opacity-[0.028] dark:opacity-[0.036]"
        >
          01
        </span>

        {/* Primary Asymmetric Launch Stage */}
        <div className="my-auto grid lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          <div className="lg:col-span-7 space-y-6 relative">
            {/* Whisper-Quiet Coordinate Telemetry Header */}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 pb-3 border-b border-[var(--endfield-hairline)]">
              <span className="vossan-index-tag">OS-00 // PERSONAL HUD</span>
              <span className="inline-flex items-center gap-2 font-mono text-[10.5px] font-semibold uppercase tracking-[0.16em] text-[var(--ink-muted)]">
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 rounded-full bg-[var(--signal-emerald)]"
                />
                <span>LOCAL-FIRST</span>
                <span aria-hidden="true" className="opacity-40">/</span>
                <span>NO TRACKING</span>
                <span aria-hidden="true" className="opacity-40">/</span>
                <span className="text-[var(--ink-secondary)]">VAULT 0.2ms</span>
              </span>
            </div>

            {/* Architectural Display Lockup */}
            <h1
              id="hero-title"
              className="font-display text-[clamp(2.6rem,5.6vw,4.65rem)] font-extrabold leading-[0.98] tracking-[-0.035em] text-[var(--ink-primary)] hud-glitch-in"
            >
              {beforeHighlight}
              <span className="relative inline-block text-[var(--endfield-accent)]">
                heads-up{afterHighlight}
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -bottom-1.5 left-0 right-0 h-[2px]"
                  style={{
                    background: 'linear-gradient(90deg, var(--endfield-signal) 0%, var(--endfield-accent) 55%, transparent 100%)',
                  }}
                />
              </span>
            </h1>

            <p className="text-[15.5px] sm:text-[17px] leading-relaxed text-[var(--ink-secondary)] max-w-[54ch]">
              {POSITIONING.sub}
            </p>

            {/* Sole Primary Launch Trigger + Sleek Secondary Preview Link */}
            <div className="flex flex-col sm:flex-row sm:items-center gap-3.5 pt-1">
              <LaunchCta
                onLaunch={handleLaunch}
                label="LAUNCH VOSSAN"
                size="lg"
                testId="welcome-launch"
                magneticRef={magneticRef}
              />
              <a
                href="#demo"
                className="vossan-interactive inline-flex items-center justify-center gap-2.5 min-h-[48px] px-5 border border-[var(--endfield-hairline-strong)] bg-[var(--surface-panel)]/70 text-[13px] font-mono uppercase tracking-[0.12em] font-semibold text-[var(--ink-primary)] cursor-pointer"
              >
                <span>Try the live demo</span>
                <ArrowDown className="w-4 h-4 text-[var(--endfield-accent)]" aria-hidden="true" />
              </a>
            </div>
          </div>

          {/* Right Stage: Museum-Clean 2.5D Layered SVG Centerpiece */}
          <div className="lg:col-span-5 relative flex items-center justify-center">
            <div
              aria-hidden="true"
              data-testid="welcome-hero-optical-prism"
              className="pointer-events-none absolute -inset-8 -z-10 opacity-35 dark:opacity-80"
              style={{
                background:
                  'radial-gradient(ellipse 62% 58% at 50% 46%, rgba(44, 232, 245, 0.11) 0%, transparent 70%)',
              }}
            />
            <CommandCore poweredOn />
          </div>
        </div>

        {/* Bottom Architectural Telemetry Datum Strip (Zero Rainbow Dots) */}
        <ul
          className="grid grid-cols-2 sm:grid-cols-4 border-t border-[var(--endfield-hairline)] pt-4 gap-3 sm:gap-0"
          aria-label="Highlights"
        >
          {HERO_SPEC_ITEMS.map((item, idx) => (
            <li
              key={item.label}
              className={`flex items-baseline gap-2.5 font-mono text-[11px] uppercase tracking-[0.12em] ${
                idx > 0 ? 'sm:pl-5 sm:border-l sm:border-[var(--endfield-hairline)]' : ''
              }`}
            >
              <span className="text-[10px] font-semibold text-[var(--ink-muted)] tabular-nums">
                {item.code}
              </span>
              <span className="text-[var(--ink-secondary)] font-semibold whitespace-nowrap">
                {item.label}
              </span>
            </li>
          ))}
        </ul>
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
        className={`sm:hidden fixed inset-x-0 bottom-0 z-30 px-4 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] bg-[#F4F4F1] dark:bg-[#090A0C] border-t border-[var(--endfield-hairline-strong)] transition-transform duration-200 ${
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
