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
const emitObsidianPulse = (x?: number, y?: number) => { if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('vossan:obsidian-pulse', { detail: { x, y } })); };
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

const LazyObsidianPrismStage = React.lazy(() => import('../marketing/ObsidianPrismStage'));
const LazyMechaVfxLayer = React.lazy(() =>
  import('../design-system/MechaVfxLayer').then((m) => ({ default: m.MechaVfxLayer })),
);

const HERO_SPEC_ITEMS = [
  { code: 'DB', label: 'Local IndexedDB', tone: '#0EE89A' },
  { code: 'ENC', label: 'AES-256-GCM', tone: '#00F0FF' },
  { code: 'AI', label: 'BYOK AI', tone: '#FF4D00' },
  { code: 'COST', label: '$0 Forever', tone: '#1456C6' },
] as const;

/* -------------------------------------------------------------------------- */
/* Screen 1: Welcome — Open Macro Cut-Obsidian Stage + Articulated Mecha Core */
/* -------------------------------------------------------------------------- */
export const WelcomePage: React.FC = () => {
  const location = useLocation();
  const [showStickyCta, setShowStickyCta] = useState(false);
  const heroRef = useRef<HTMLElement>(null);
  const magneticRef = useMagnetic<HTMLButtonElement>(6);

  const handleLaunch = useCallback(() => {
    trackMarketingEvent('hero_cta_click');
    emitObsidianPulse();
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
    <MarketingLayout onLaunch={handleLaunch} customBackdrop>
      <Seo
        title="Vossan AI — Your life, on a heads-up display"
        description="Free, private AI Personal OS for habits, goals, focus, fitness and growth. Local-first, no account, bring your own AI key."
        path="/welcome"
        jsonLd={[buildSoftwareApplicationJsonLd(), buildOrganizationJsonLd(), buildFaqJsonLd()]}
      />

      {/* Lazy-mounted Additive Plasma Impact Engine for /welcome interactions */}
      <Suspense fallback={null}>
        <LazyMechaVfxLayer suppressAmbient />
      </Suspense>

      {/* Open Macro Cut-Obsidian Architectural Zone spanning Hero + Live Cockpit */}
      <div className="relative overflow-x-clip">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-0 overflow-hidden"
        >
          <Suspense fallback={null}>
            <LazyObsidianPrismStage />
          </Suspense>
        </div>

        {/* Open Architectural Hero (Zero Nested Opaque Box Cages) */}
        <section
          ref={heroRef}
          aria-labelledby="hero-title"
          className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 pt-8 sm:pt-12 lg:pt-14 pb-10 lg:pb-14"
        >
          {/* Open Top Optical Hairline Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 mb-8 border-b border-[var(--border-subtle)]/75">
            <div className="inline-flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <span className="vossan-anchor-slab font-mono text-[10.5px] font-bold uppercase tracking-[0.18em]">
                <span className="vossan-slant-inner">VOSSAN // OS</span>
              </span>
              <span className="inline-flex items-center gap-2 font-mono text-[10.5px] font-semibold uppercase tracking-[0.14em] text-[var(--ink-secondary)]">
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 bg-[#0EE89A]"
                />
                <span>NO BEHAVIORAL TRACKING</span>
                <span aria-hidden="true" className="opacity-45">·</span>
                <span className="text-[#047857] dark:text-[#0EE89A]">VAULT 0.2ms</span>
              </span>
            </div>
            <div className="hidden md:flex items-center gap-2.5 font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--ink-muted)]">
              <span>LOCAL-FIRST KERNEL</span>
              <span className="text-[#047857] dark:text-[#0EE89A] font-bold">ONLINE</span>
            </div>
          </div>

          <div className="grid lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            <div className="lg:col-span-7 min-w-0 space-y-6">
              <h1 id="hero-title" className="hud-display text-[var(--ink-primary)] uppercase tracking-[-0.02em]">
                {beforeHighlight}
                <span className="relative inline-block pb-1.5 text-[#1456C6] dark:text-[#00F0FF]">
                  heads-up
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute bottom-0 left-0 right-0 h-[3px]"
                    style={{
                      background: 'linear-gradient(90deg, #FF4D00 0%, #00F0FF 76%, transparent 100%)',
                    }}
                  />
                </span>
                <span className="text-[#1456C6] dark:text-[#00F0FF]">
                  {afterHighlight}
                </span>
              </h1>

              <p className="text-base sm:text-[17px] leading-relaxed text-[var(--ink-secondary)] max-w-xl">
                {POSITIONING.sub}
              </p>

              {/* Unified Sealed Double-Layer 45° Chamfer Action Triggers */}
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
                  onClick={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    emitObsidianPulse(rect.left + rect.width / 2, rect.top + rect.height / 2);
                  }}
                  className="vossan-chamfer-btn vossan-chamfer-secondary min-h-[50px]"
                >
                  <span className="vossan-chamfer-face px-6 py-3 font-mono text-sm font-bold uppercase tracking-[0.12em]">
                    <span>TRY LIVE COCKPIT</span>
                    <ArrowDown className="w-4 h-4 text-[#1456C6] dark:text-[#00F0FF]" aria-hidden="true" />
                  </span>
                </a>
              </div>

              {/* Unboxed Hairline Telemetry Spec Strip */}
              <ul
                className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-4 border-t border-[var(--border-subtle)]/75 text-xs font-mono text-[var(--ink-secondary)]"
                aria-label="Highlights"
              >
                {HERO_SPEC_ITEMS.map((item) => (
                  <li key={item.label} className="flex items-start gap-2.5">
                    <span
                      aria-hidden="true"
                      className="mt-1 h-2 w-2 shrink-0"
                      style={{ backgroundColor: item.tone }}
                    />
                    <span className="min-w-0">
                      <span className="block text-[9px] uppercase tracking-[0.16em] text-[var(--ink-muted)] leading-none">
                        {item.code}
                      </span>
                      <span className="mt-1 block text-[11px] font-semibold tracking-[0.06em] uppercase text-[var(--ink-primary)] truncate">
                        {item.label}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Right: Articulated Mechanical CommandCore Floating in Open Obsidian Space */}
            <div className="lg:col-span-5 min-w-0 relative flex items-center justify-center">
              <CommandCore poweredOn />
            </div>
          </div>
        </section>

        {/* Playable Live Cockpit floating directly over the Macro Cut-Obsidian Stage */}
        <div className="relative z-10">
          <LiveDemoSection onLaunch={handleLaunch} />
        </div>
      </div>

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
        className={`sm:hidden fixed inset-x-0 bottom-0 z-30 px-4 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] bg-[#F2F6FA] dark:bg-[#03060C] border-t border-[var(--border-strong)]/60 transition-transform duration-200 ${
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
