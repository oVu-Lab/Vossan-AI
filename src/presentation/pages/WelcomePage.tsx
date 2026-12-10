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
  { label: 'Local IndexedDB', tone: 'var(--signal-emerald)' },
  { label: 'AES-256-GCM', tone: '#2CF6FF' },
  { label: 'BYOK AI', tone: '#FF6B1A' },
  { label: '$0 Forever', tone: 'var(--highlight-primary)' },
] as const;

/* -------------------------------------------------------------------------- */
/* Screen 1: Welcome / Arknights: Endfield × Mecha BREAK Industrial HUD       */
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
        title="Vossan AI — Your life, on a heads-up display"
        description="Free, private AI Personal OS for habits, goals, focus, fitness and growth. Local-first, no account, bring your own AI key."
        path="/welcome"
        jsonLd={[buildSoftwareApplicationJsonLd(), buildOrganizationJsonLd(), buildFaqJsonLd()]}
      />

      {/* Endfield × Mecha BREAK Above-the-Fold Hero Stage (fits 1280×720 & 1280×800 cleanly) */}
      <section
        ref={heroRef}
        aria-labelledby="hero-title"
        className="relative max-w-7xl mx-auto px-4 sm:px-6 pt-6 sm:pt-10 lg:pt-8 xl:pt-12 pb-8 lg:pb-10 grid lg:grid-cols-12 gap-8 lg:gap-10 items-center"
      >
        <div className="lg:col-span-7 space-y-5 relative">
          {/* Stark Inverted Endfield Index Micro-Plate + Live Telemetry Readout */}
          <div className="inline-flex flex-wrap items-center gap-x-2.5 gap-y-1.5 pb-2.5 border-b border-[var(--border-subtle)]/80">
            <span className="endfield-invert-plate">OS-00 // LOCAL-FIRST</span>
            <span className="inline-flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--ink-secondary)]">
              <span
                aria-hidden="true"
                className="h-1.5 w-1.5 rounded-full bg-[var(--signal-emerald)] shadow-[0_0_8px_var(--signal-emerald)] motion-safe:animate-pulse"
              />
              <span>NO BEHAVIORAL TRACKING</span>
              <span aria-hidden="true" className="opacity-45">·</span>
              <span className="text-[var(--signal-emerald)]">VAULT 0.2ms</span>
            </span>
          </div>

          <h1 id="hero-title" className="hud-display text-[var(--ink-primary)] hud-glitch-in">
            {beforeHighlight}
            <span className="relative inline-block">
              <span className="text-[#0284C7] dark:text-[#2CF6FF]">
                heads-up{afterHighlight}
              </span>
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -bottom-1 left-0 right-0 h-[2.5px]"
                style={{
                  background: 'linear-gradient(90deg, #FF6B1A 0%, #2CF6FF 72%, transparent 100%)',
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
              label="LAUNCH VOSSAN"
              size="lg"
              testId="welcome-launch"
              magneticRef={magneticRef}
            />
            <a
              href="#demo"
              className="group mecha-btn mecha-btn-secondary inline-flex items-center justify-center gap-2 min-h-[48px] px-5 text-sm font-mono uppercase tracking-[0.1em] font-semibold cursor-pointer"
            >
              <CornerBrackets color="#2CF6FF" size={5} snapOnHover inset={2} />
              <span className="relative z-10 inline-flex items-center gap-2">
                Try the live demo <ArrowDown className="w-4 h-4 text-[#0284C7] dark:text-[#2CF6FF]" aria-hidden="true" />
              </span>
            </a>
          </div>

          {/* Sleek Unboxed Horizontal Spec Strip */}
          <ul
            className="flex flex-wrap items-center gap-x-3 gap-y-1.5 pt-1 text-xs font-mono text-[var(--ink-secondary)]"
            aria-label="Highlights"
          >
            {HERO_SPEC_ITEMS.map((item, idx) => (
              <li key={item.label} className="inline-flex items-center gap-2">
                {idx > 0 && (
                  <span aria-hidden="true" className="text-[var(--border-strong)] select-none">
                    /
                  </span>
                )}
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 shrink-0"
                  style={{ backgroundColor: item.tone }}
                />
                <span className="tracking-[0.08em] uppercase text-[var(--ink-secondary)] whitespace-nowrap">
                  {item.label}
                </span>
              </li>
            ))}
          </ul>
        </div>

        <div className="lg:col-span-5 relative flex items-center justify-center">
          {/* Subtle Controlled Cryo-Cyan / Signal-Orange Radial Halo behind Unboxed CommandCore */}
          <div
            aria-hidden="true"
            data-testid="welcome-hero-optical-prism"
            className="pointer-events-none absolute -inset-6 sm:-inset-8 -z-10 opacity-30 dark:opacity-85"
            style={{
              background:
                'radial-gradient(ellipse 62% 58% at 50% 48%, rgba(44, 246, 255, 0.14) 0%, rgba(255, 107, 26, 0.06) 46%, transparent 74%)',
            }}
          />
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
        className={`sm:hidden fixed inset-x-0 bottom-0 z-30 px-4 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] bg-[#F5F8FC] dark:bg-[#05080F] border-t border-[var(--border-strong)]/60 transition-transform duration-200 ${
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
