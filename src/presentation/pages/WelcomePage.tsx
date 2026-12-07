import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { ArrowDown } from 'lucide-react';
import { CornerBrackets } from '../design-system/CornerBrackets';
import { MechaChip as HudChip } from '../marketing/MechaSurface';
import { CommandCore } from '../marketing/CommandCore';
import { LaunchCta, MarketingLayout } from '../marketing/MarketingChrome';
import { POSITIONING } from '../marketing/marketingConfig';
import { Seo } from '../seo/Seo';
import { buildOrganizationJsonLd, buildSoftwareApplicationJsonLd, buildFaqJsonLd } from '../seo/structuredData';
import { BootTerminal, useBootSequence, useMagnetic } from '../marketing/WelcomeHeroParts';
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

/* -------------------------------------------------------------------------- */
/* Screen 1: Welcome / Obsidian Mecha Interactive Showcase (own lazy chunk)   */
/* -------------------------------------------------------------------------- */
export const WelcomePage: React.FC = () => {
  const location = useLocation();
  const [booting, skipBoot] = useBootSequence();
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
        title="Vossan — Your life, on a heads-up display"
        description="Free, private AI Personal OS for habits, goals, focus, fitness and growth. Local-first, no account, bring your own AI key."
        path="/welcome"
        jsonLd={[buildSoftwareApplicationJsonLd(), buildOrganizationJsonLd(), buildFaqJsonLd()]}
      />

      {/* Obsidian Mecha Hero Stage */}
      <section
        ref={heroRef}
        aria-labelledby="hero-title"
        className="relative max-w-7xl mx-auto px-4 sm:px-6 pt-10 sm:pt-16 lg:pt-20 pb-12 grid lg:grid-cols-12 gap-10 items-center"
      >
        <div className="lg:col-span-7 space-y-6 relative">
          <div className="inline-flex items-center gap-2.5 border-l-2 border-[var(--accent-primary)] pl-3">
            <span aria-hidden="true" className="h-1.5 w-1.5 bg-[var(--signal-emerald)]" />
            <p className="hud-micro text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">
              {POSITIONING.kicker}
            </p>
          </div>

          <h1 id="hero-title" className="hud-display text-[var(--ink-primary)] hud-glitch-in">
            {beforeHighlight}
            <span className="relative inline-block">
              <span className="text-[var(--accent-primary)] dark:bg-gradient-to-r dark:from-[#EFFBFF] dark:via-[#67D9FF] dark:to-[#2575FF] dark:bg-clip-text dark:text-transparent">
                heads-up{afterHighlight}
              </span>
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -bottom-1 left-0 right-0 h-[3px]"
                style={{
                  background: 'linear-gradient(90deg, var(--accent-primary) 0%, var(--accent-strong) 62%, var(--signal-emerald) 100%)',
                }}
              />
            </span>
          </h1>

          <p className="text-base sm:text-lg leading-relaxed text-[var(--ink-secondary)] max-w-xl">
            {POSITIONING.sub}
          </p>

          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <LaunchCta
              onLaunch={handleLaunch}
              label="Launch Vossan — free"
              size="lg"
              testId="welcome-launch"
              magneticRef={magneticRef}
            />
            <a
              href="#demo"
              className="group mecha-btn mecha-btn-secondary inline-flex items-center justify-center gap-2 min-h-[48px] px-5 text-base font-medium cursor-pointer"
            >
              <CornerBrackets color="var(--accent-primary)" size={5} snapOnHover inset={2} />
              <span className="relative z-10 inline-flex items-center gap-2">
                Try the live demo <ArrowDown className="w-4 h-4 text-[var(--accent-primary)]" aria-hidden="true" />
              </span>
            </a>
          </div>

          <ul className="flex flex-wrap gap-2" aria-label="Highlights">
            {POSITIONING.proofChips.map((chip, i) => (
              <li key={chip}>
                <HudChip tone={i === 0 ? 'emerald' : i === 1 ? 'accent' : 'amber'}>{chip}</HudChip>
              </li>
            ))}
          </ul>
        </div>

        <div className="lg:col-span-5 relative min-h-[340px] flex items-center justify-center">
          {booting ? <BootTerminal onSkip={skipBoot} /> : <CommandCore poweredOn />}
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
        className={`sm:hidden fixed inset-x-0 bottom-0 z-30 px-4 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] bg-[var(--surface-elevated)] border-t border-[var(--border-subtle)] transition-transform duration-200 ${
          showStickyCta ? 'translate-y-0' : 'translate-y-full'
        }`}
        data-testid="welcome-sticky-cta"
      >
        <LaunchCta onLaunch={handleLaunch} label="Launch Vossan — free" className="w-full" />
      </div>
      {!showStickyCta ? null : <div className="sm:hidden h-16" aria-hidden="true" />}
    </MarketingLayout>
  );
};

export default WelcomePage;
