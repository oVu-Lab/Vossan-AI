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
  { code: 'DB', label: 'Local IndexedDB', tone: 'var(--signal-emerald)' },
  { code: 'ENC', label: 'AES-256-GCM', tone: 'var(--vossan-core-cyan)' },
  { code: 'AI', label: 'BYOK AI', tone: 'var(--vossan-core-signal)' },
  { code: 'COST', label: '$0 Forever', tone: 'var(--highlight-primary)' },
] as const;

/* -------------------------------------------------------------------------- */
/* Screen 1: Welcome / AAA Sci-Fi Game Title Screen & Interactive Hangar      */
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

      {/* AAA Sci-Fi Game Title Screen / Interactive Hangar Portal Stage */}
      <section
        ref={heroRef}
        aria-labelledby="hero-title"
        className="relative max-w-7xl mx-auto px-4 sm:px-6 pt-5 sm:pt-8 lg:pt-6 xl:pt-8 pb-8 lg:pb-10"
      >
        <div className="vossan-visor-stage relative overflow-hidden px-4 sm:px-8 lg:px-10 py-5 sm:py-8 lg:py-9">
          {/* Top Optical Conduit Edge */}
          <div aria-hidden="true" className="endfield-optical-edge absolute top-0 left-0 right-0" />
          <span aria-hidden="true" className="mecha-ghost-index pointer-events-none select-none absolute -right-4 -bottom-8 text-[140px] sm:text-[210px] z-0">01</span>

          {/* Pure-SVG Hangar Blueprint Framing Underlay */}
          <svg
            aria-hidden="true"
            viewBox="0 0 1200 560"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-0 h-full w-full opacity-70 dark:opacity-90"
          >
            <line x1="680" y1="0" x2="1200" y2="520" stroke="var(--endfield-accent)" strokeWidth="1" strokeOpacity="0.12" />
            <line x1="728" y1="0" x2="1200" y2="472" stroke="var(--endfield-signal)" strokeWidth="1" strokeOpacity="0.12" />
            <path d="M 980 0 A 220 220 0 0 0 1200 220" fill="none" stroke="var(--endfield-accent)" strokeWidth="1" strokeOpacity="0.16" strokeDasharray="6 6" />
            <path d="M 0 380 A 180 180 0 0 1 180 560" fill="none" stroke="var(--endfield-signal)" strokeWidth="1" strokeOpacity="0.14" strokeDasharray="4 6" />
          </svg>

          {/* Precision Visor Corner Brackets (Sole Framing Layer) */}
          <span aria-hidden="true" className="pointer-events-none absolute top-3 left-3 w-4 h-4 border-t-2 border-l-2 border-[var(--vossan-core-cyan)]/70" />
          <span aria-hidden="true" className="pointer-events-none absolute top-3 right-3 w-4 h-4 border-t-2 border-r-2 border-[var(--vossan-core-cyan)]/70" />
          <span aria-hidden="true" className="pointer-events-none absolute bottom-3 left-3 w-4 h-4 border-b-2 border-l-2 border-[var(--vossan-core-signal)]/65" />
          <span aria-hidden="true" className="pointer-events-none absolute bottom-3 right-3 w-4 h-4 border-b-2 border-r-2 border-[var(--vossan-core-signal)]/65" />

          {/* Top Hangar Telemetry Horizon Bar */}
          <div className="relative z-10 flex flex-wrap items-center justify-between gap-2.5 pb-4 mb-6 border-b border-[var(--border-subtle)]/80">
            <div className="inline-flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
              <span className="vossan-mecha-ribbon"><span>LOCAL-FIRST OS</span></span>
              <span className="inline-flex items-center gap-2 font-mono text-[10.5px] font-semibold uppercase tracking-[0.14em] text-[var(--ink-secondary)]">
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 rounded-full bg-[var(--signal-emerald)] shadow-[0_0_8px_var(--signal-emerald)] motion-safe:animate-pulse"
                />
                <span>NO BEHAVIORAL TRACKING</span>
                <span aria-hidden="true" className="opacity-45">·</span>
                <span className="text-[var(--signal-emerald)]">VAULT 0.2ms</span>
              </span>
            </div>
            <div className="hidden md:flex items-center gap-2.5 font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--ink-muted)]">
              <span>PORTAL 01</span>
              <span className="endfield-state-tag" data-state="LIVE">ONLINE</span>
            </div>
          </div>

          <div className="relative z-10 grid lg:grid-cols-12 gap-8 lg:gap-10 items-center">
            <div className="lg:col-span-7 min-w-0 space-y-5 relative">
              <h1 id="hero-title" className="hud-display text-[var(--ink-primary)] hud-glitch-in">
                {beforeHighlight}
                <span className="relative inline-block pb-1.5 text-[var(--vossan-core-cyan)] dark:drop-shadow-[0_0_24px_rgba(44,246,255,0.32)]">
                  heads-up
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute bottom-0 left-0 right-0 h-[3px]"
                    style={{
                      background: 'linear-gradient(90deg, var(--vossan-core-signal) 0%, var(--vossan-core-cyan) 76%, transparent 100%)',
                    }}
                  />
                </span>
                <span className="text-[var(--vossan-core-cyan)] dark:drop-shadow-[0_0_24px_rgba(44,246,255,0.28)]">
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

              {/* Recessed Hardware-Mounted Architecture Spec Bar */}
              <ul
                className="vossan-well grid grid-cols-2 sm:grid-cols-4 gap-1.5 sm:gap-2 p-2 sm:p-2.5 text-xs font-mono text-[var(--ink-secondary)]"
                aria-label="Highlights"
              >
                {HERO_SPEC_ITEMS.map((item) => (
                  <li key={item.label} className="flex items-center gap-2 px-2 py-1">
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
                    'radial-gradient(ellipse 68% 62% at 50% 44%, rgba(44, 246, 255, 0.22) 0%, rgba(255, 107, 26, 0.09) 50%, transparent 74%)',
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
      <div className="vossan-cv-auto"><PricingTeaserSection /></div>
      <div className="vossan-cv-auto"><FaqSection /></div>
      <div className="vossan-cv-auto"><FinalCtaSection onLaunch={handleLaunch} /></div>

      {/* Sticky bottom CTA (mobile only, after the hero) */}
      <div
        inert={!showStickyCta}
        className={`sm:hidden fixed inset-x-0 bottom-0 z-30 px-4 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] bg-[var(--vossan-l0-void)] border-t border-[var(--border-strong)]/60 transition-transform duration-200 ${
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
