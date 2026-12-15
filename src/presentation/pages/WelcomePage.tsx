import React, { useCallback, useEffect, useRef } from 'react';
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
  { code: 'PRIVATE', label: '100% On-Device', tone: 'var(--vossan-core-cyan)' },
  { code: 'FAST', label: 'Instant Offline', tone: 'var(--vossan-core-cyan)' },
  { code: 'FLEXIBLE', label: 'Bring Any AI Key', tone: 'var(--vossan-core-signal)' },
  { code: 'FREE', label: '$0 Forever', tone: 'var(--vossan-core-cyan)' },
] as const;

/* -------------------------------------------------------------------------- */
/* Screen 1: Welcome / AAA Sci-Fi Game Title Screen & Interactive Hangar      */
/* -------------------------------------------------------------------------- */
export const WelcomePage: React.FC = () => {
  const location = useLocation();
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

  const [beforeHighlight, afterHighlight] = POSITIONING.oneLiner.split('heads-up');

  return (
    <MarketingLayout onLaunch={handleLaunch}>
      <Seo
        title="Vossan AI — Your life, on a heads-up display"
        description="Free, private AI Personal OS for habits, goals, focus, fitness and growth. Local-first, no account, bring your own AI key."
        path="/welcome"
        jsonLd={[buildSoftwareApplicationJsonLd(), buildOrganizationJsonLd(), buildFaqJsonLd()]}
      />

      {/* AAA Sci-Fi Game Title Screen / Interactive Hangar Portal Stage */}
      <section
        ref={heroRef}
        aria-labelledby="hero-title"
        className="relative max-w-7xl mx-auto px-4 sm:px-6 pt-5 sm:pt-8 lg:pt-6 xl:pt-8 pb-8 lg:pb-10"
      >
        <div className="relative py-4 sm:py-7 lg:py-8">

          {/* Top Hangar Telemetry Horizon Bar */}
          <div className="relative z-10 flex flex-wrap items-center justify-between gap-2.5 pb-4 mb-6 border-b border-[var(--border-subtle)]/80">
            <div className="inline-flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
              <span className="vossan-mecha-ribbon"><span>VOSSAN OS</span></span>
              <span className="inline-flex items-center gap-2 font-mono text-[10.5px] font-semibold uppercase tracking-[0.14em] text-[var(--ink-secondary)]">
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 rounded-full bg-[var(--signal-emerald)] shadow-[0_0_8px_var(--signal-emerald)] motion-safe:animate-pulse"
                />
                <span>HABITS · FOCUS · XP</span>
              </span>
            </div>
            <span className="hidden md:inline font-mono text-[10px] font-semibold uppercase tracking-[0.15em] text-[var(--signal-emerald)]">
              100% PRIVATE · NO ACCOUNT
            </span>
          </div>

          <div className="relative z-10 grid lg:grid-cols-12 gap-8 lg:gap-10 items-center">
            <div className="lg:col-span-7 min-w-0 space-y-5 relative">
              <h1 id="hero-title" className="hud-display text-[var(--ink-primary)] hud-glitch-in">
                {beforeHighlight}
                <span className="text-[var(--vossan-core-cyan)]">
                  heads-up
                </span>
                <span className="text-[var(--vossan-core-cyan)] ">
                  {afterHighlight}
                </span>
              </h1>

              <p className="text-base sm:text-[17px] leading-relaxed text-[var(--ink-secondary)] max-w-xl">
                {POSITIONING.sub}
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
                  className="vossan-switch vossan-interactive inline-flex items-center justify-center gap-2 min-h-[48px] px-5 text-sm font-mono uppercase tracking-[0.1em] font-semibold text-[var(--ink-primary)] cursor-pointer"
                >
                  <span className="relative z-10 inline-flex items-center gap-2">
                    Try the live demo <ArrowDown className="w-4 h-4 text-[var(--vossan-core-cyan)]" aria-hidden="true" />
                  </span>
                </a>
              </div>

              {/* Borderless Architectural Spec Strip (Zero Box-in-Box) */}
              <ul
                className="grid grid-cols-2 sm:grid-cols-4 gap-y-2.5 sm:gap-0 sm:divide-x sm:divide-[var(--border-subtle)] pt-3 border-t border-[var(--border-subtle)]/80 text-xs font-mono text-[var(--ink-secondary)]"
                aria-label="Highlights"
              >
                {HERO_SPEC_ITEMS.map((item) => (
                  <li key={item.label} className="flex items-center gap-2 sm:px-3 sm:first:pl-0 py-0.5">
                    <span
                      aria-hidden="true"
                      className="h-2 w-2 shrink-0 rounded-[1px]"
                      style={{ backgroundColor: item.tone, boxShadow: `0 0 8px ${item.tone}` }}
                    />
                    <span className="min-w-0">
                      <span className="block text-[8.5px] uppercase tracking-[0.14em] text-[var(--ink-muted)] leading-none">
                        {item.code}
                      </span>
                      <span className="mt-0.5 block text-[10px] sm:text-[10.5px] font-semibold tracking-[0.04em] sm:tracking-[0.06em] uppercase text-[var(--ink-primary)] truncate">
                        {item.label}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="lg:col-span-5 min-w-0 relative flex items-center justify-center">
              {/* Controlled Cryo-Cyan / Signal-Orange Volumetric Halo behind Open 2.5D CommandCore */}
              <div
                aria-hidden="true"
                data-testid="welcome-hero-optical-prism"
                className="pointer-events-none absolute -inset-8 -z-10 opacity-45 dark:opacity-100"
                style={{
                  background:
                    'radial-gradient(ellipse 52% 48% at 50% 48%, color-mix(in srgb, var(--endfield-accent) 9%, transparent) 0%, transparent 66%)',
                }}
              />
              <CommandCore poweredOn />
            </div>
          </div>
        </div>
      </section>

      <div className="vossan-cv-auto"><LiveDemoSection onLaunch={handleLaunch} /></div>
      <div className="vossan-cv-auto"><ModulesSection /></div>
      <div className="vossan-cv-auto"><PrivacySection /></div>
      <div className="vossan-cv-auto"><HowItWorksSection /></div>
      <div className="vossan-cv-auto"><SocialProofSection /></div>
      <div className="vossan-cv-auto"><PricingTeaserSection onLaunch={handleLaunch} /></div>
      <div className="vossan-cv-auto"><FaqSection onLaunch={handleLaunch} /></div>
      <div className="vossan-cv-auto"><FinalCtaSection onLaunch={handleLaunch} /></div>


    </MarketingLayout>
  );
};

export default WelcomePage;
