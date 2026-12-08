import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { ArrowDown } from 'lucide-react';
import { CornerBrackets } from '../design-system/CornerBrackets';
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

const HERO_SPEC_ITEMS = [
  { label: 'LOCAL VAULT', tone: 'var(--signal-emerald)' },
  { label: 'AES-256-GCM', tone: 'var(--accent-hover)' },
  { label: 'BYOK DIRECT', tone: 'var(--accent-primary)' },
  { label: '$0 FOREVER', tone: 'var(--highlight-primary)' },
] as const;

/* -------------------------------------------------------------------------- */
/* Screen 1: Welcome / Volcanic Obsidian Mecha × Hue-Shifted Optical HUD      */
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

      {/* Volcanic Obsidian Mecha Hero Stage */}
      <section
        ref={heroRef}
        aria-labelledby="hero-title"
        className="relative max-w-7xl mx-auto px-4 sm:px-6 pt-10 sm:pt-16 lg:pt-20 pb-12 grid lg:grid-cols-12 gap-10 items-center"
      >
        <div className="lg:col-span-7 space-y-6 relative">
          {/* Sharp Armored Status Telemetry Strip */}
          <div className="mecha-frame mecha-cut-xs inline-flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-1.5">
            <span className="inline-flex items-center gap-2 font-mono text-[10.5px] font-semibold uppercase tracking-[0.16em] text-[var(--accent-strong)] dark:text-[#EFFBFF]">
              <span
                aria-hidden="true"
                className="h-2 w-2 bg-[var(--signal-emerald)] shadow-[0_0_8px_var(--signal-emerald)] motion-safe:animate-pulse"
              />
              <span>SYS.ONLINE // LOCAL-FIRST AVIONICS · ZERO TELEMETRY</span>
            </span>
            <span
              className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--signal-emerald)] border-l border-[var(--border-strong)]/60 pl-2.5"
            >
              VAULT 0.2ms
            </span>
          </div>

          <h1 id="hero-title" className="hud-display text-[var(--ink-primary)] hud-glitch-in">
            {beforeHighlight}
            <span className="relative inline-block">
              <span className="text-[var(--accent-primary)] dark:bg-gradient-to-r dark:from-[#EFFBFF] dark:via-[#2CE8FF] dark:to-[#2575FF] dark:bg-clip-text dark:text-transparent">
                heads-up{afterHighlight}
              </span>
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -bottom-1 left-0 right-0 h-[3px]"
                style={{
                  background: 'linear-gradient(90deg, #1858E8 0%, #2575FF 36%, #2CE8FF 76%, #0EE89A 100%)',
                  boxShadow: '0 0 12px rgba(44, 232, 255, 0.42)',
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
              <CornerBrackets color="var(--accent-hover)" size={5} snapOnHover inset={2} />
              <span className="relative z-10 inline-flex items-center gap-2">
                Try the live demo <ArrowDown className="w-4 h-4 text-[var(--accent-primary)]" aria-hidden="true" />
              </span>
            </a>
          </div>

          {/* Slim Beveled Armored Telemetry Spec Bar */}
          <ul
            className="mecha-frame mecha-cut-xs inline-flex flex-wrap items-center gap-x-2.5 gap-y-1.5 px-3.5 py-2"
            aria-label="Highlights"
          >
            {HERO_SPEC_ITEMS.map((item, idx) => (
              <li key={item.label} className="inline-flex items-center gap-2">
                {idx > 0 && (
                  <span aria-hidden="true" className="font-mono text-[10px] text-[var(--border-strong)] select-none">
                    //
                  </span>
                )}
                <span
                  aria-hidden="true"
                  className="h-[5px] w-[5px] shrink-0"
                  style={{ backgroundColor: item.tone, boxShadow: `0 0 6px ${item.tone}` }}
                />
                <span className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.14em] text-[var(--ink-primary)] whitespace-nowrap">
                  {item.label}
                </span>
              </li>
            ))}
          </ul>
        </div>

        <div className="lg:col-span-5 relative min-h-[360px] flex items-center justify-center">
          {/* Localized Hue-Shifted Optical Energy Beam / Atmospheric Prism behind CommandCore */}
          <div
            aria-hidden="true"
            data-testid="welcome-hero-optical-prism"
            className="pointer-events-none absolute -inset-8 sm:-inset-12 -z-10 opacity-35 dark:opacity-100 overflow-hidden"
          >
            <div
              className="absolute inset-0"
              style={{
                background:
                  'radial-gradient(ellipse 68% 62% at 52% 48%, rgba(44, 232, 255, 0.28) 0%, rgba(37, 117, 255, 0.22) 34%, rgba(24, 88, 232, 0.14) 58%, transparent 78%), radial-gradient(circle 120px at 78% 22%, rgba(255, 77, 31, 0.22) 0%, transparent 70%)',
              }}
            />
            <div
              className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[140%] h-[3px] -rotate-[24deg]"
              style={{
                background:
                  'linear-gradient(90deg, transparent 0%, rgba(24, 88, 232, 0.55) 22%, rgba(37, 117, 255, 0.85) 45%, rgba(44, 232, 255, 0.95) 64%, rgba(255, 77, 31, 0.65) 78%, transparent 100%)',
                boxShadow: '0 0 28px rgba(44, 232, 255, 0.55)',
              }}
            />
          </div>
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
        className={`sm:hidden fixed inset-x-0 bottom-0 z-30 px-4 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] bg-[var(--surface-elevated)] border-t border-[var(--border-strong)]/60 transition-transform duration-200 ${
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
