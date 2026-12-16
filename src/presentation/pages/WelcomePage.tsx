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
  ModulesSection,
  PricingTeaserSection,
  PrivacySection,
  SocialProofSection,
} from '../marketing/WelcomeSections';

const WelcomeLiveDemo = React.lazy(() => import('../marketing/WelcomeLiveDemo'));

const HERO_SPEC_ITEMS = [
  { code: 'DB', label: 'Local IndexedDB', tone: 'var(--obs-emerald)' },
  { code: 'ENC', label: 'AES-256-GCM', tone: 'var(--obs-cyan)' },
  { code: 'AI', label: 'BYOK AI', tone: 'var(--obs-signal)' },
  { code: 'COST', label: '$0 Forever', tone: 'var(--obs-emerald)' },
] as const;

const CockpitSkeleton: React.FC = () => (
  <section id="demo" className="relative max-w-7xl mx-auto px-4 sm:px-6 py-14 sm:py-20" aria-busy="true">
    <div className="obsidian-skeleton p-6 space-y-5">
      <div className="flex items-center justify-between gap-4">
        <div className="obsidian-skeleton-bar h-6 w-48" />
        <div className="obsidian-skeleton-bar h-8 w-24" />
      </div>
      <div className="grid gap-4 lg:grid-cols-12">
        <div className="lg:col-span-8 space-y-3">
          <div className="obsidian-skeleton-bar h-12 w-full" />
          <div className="obsidian-skeleton-bar h-16 w-full" />
          <div className="obsidian-skeleton-bar h-16 w-full" />
        </div>
        <div className="lg:col-span-4 obsidian-skeleton-bar h-48 w-full" />
      </div>
    </div>
  </section>
);

export const WelcomePage: React.FC = () => {
  const location = useLocation();
  const [showStickyCta, setShowStickyCta] = useState(false);
  const heroRef = useRef<HTMLElement>(null);
  const magneticRef = useMagnetic<HTMLButtonElement>(6);

  const handleLaunch = useCallback(() => {
    trackMarketingEvent('hero_cta_click');
    window.dispatchEvent(new Event('vossan:launch'));
  }, []);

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

      {/* Flagship Cut-Obsidian / Honed Ceramic Hero Stage */}
      <section
        ref={heroRef}
        aria-labelledby="hero-title"
        className="relative max-w-7xl mx-auto px-4 sm:px-6 pt-6 sm:pt-8 pb-8 lg:pb-10"
      >
        <div className="obsidian-hero-stage relative overflow-hidden px-7 sm:px-9 lg:px-11 py-8 sm:py-10">
          {/* Precision Registration Corner Ticks (Sole Framing Layer — Zero Diagonal Streaks) */}
          <span aria-hidden="true" className="pointer-events-none absolute top-2 left-2 w-3 h-3 border-t-2 border-l-2 border-[var(--obs-cyan)]" />
          <span aria-hidden="true" className="pointer-events-none absolute top-2 right-2 w-3 h-3 border-t-2 border-r-2 border-[var(--obs-cyan)]" />
          <span aria-hidden="true" className="pointer-events-none absolute bottom-2 left-2 w-3 h-3 border-b-2 border-l-2 border-[var(--obs-signal)]" />
          <span aria-hidden="true" className="pointer-events-none absolute bottom-2 right-2 w-3 h-3 border-b-2 border-r-2 border-[var(--obs-signal)]" />

          {/* Top Telemetry Horizon Bar */}
          <div className="relative z-10 flex flex-wrap items-center justify-between gap-2.5 pb-4 mb-6 border-b border-[var(--obs-plate-border)]">
            <div className="inline-flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <span className="obsidian-anchor-tag">LOCAL-FIRST OS</span>
              <span className="inline-flex items-center gap-2 font-mono text-[10.5px] font-semibold uppercase tracking-[0.14em] text-[var(--obs-ink-2)]">
                <span aria-hidden="true" className="h-1.5 w-1.5 bg-[var(--obs-emerald)]" />
                <span>NO BEHAVIORAL TRACKING</span>
                <span aria-hidden="true" className="opacity-45">·</span>
                <span className="text-[var(--obs-emerald)]">VAULT 0.2ms</span>
              </span>
            </div>
            <div className="hidden md:flex items-center gap-2.5 font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--obs-ink-muted)]">
              <span>PORTAL 01</span>
              <span className="obsidian-anchor-tag">ONLINE</span>
            </div>
          </div>

          <div className="relative z-10 grid lg:grid-cols-12 gap-8 lg:gap-10 items-center">
            <div className="lg:col-span-7 min-w-0 space-y-5 relative">
              <h1 id="hero-title" className="hud-display text-[var(--obs-ink)]">
                {beforeHighlight}
                <span className="relative inline-block pb-1.5 text-[var(--obs-cyan)]">
                  heads-up
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute bottom-0 left-0 right-0 h-[3px]"
                    style={{
                      background: 'linear-gradient(90deg, var(--obs-signal) 0%, var(--obs-cyan) 78%, transparent 100%)',
                    }}
                  />
                </span>
                <span className="text-[var(--obs-cyan)]">{afterHighlight}</span>
              </h1>

              <p className="text-base sm:text-[17px] leading-relaxed text-[var(--obs-ink-2)] max-w-xl">
                {POSITIONING.sub}
              </p>

              <div className="flex flex-col sm:flex-row sm:items-center gap-3 pt-1">
                <LaunchCta
                  onLaunch={handleLaunch}
                  label="LAUNCH VOSSAN"
                  size="lg"
                  focalBeam
                  testId="welcome-launch"
                  magneticRef={magneticRef}
                />
                <a
                  href="#demo"
                  className="obsidian-btn-secondary min-h-[48px] px-5 text-sm cursor-pointer"
                >
                  <span>Try the live cockpit</span>
                  <ArrowDown className="w-4 h-4 text-[var(--obs-cyan)]" aria-hidden="true" />
                </a>
              </div>

              {/* Recessed Hardware Architecture Spec Strip */}
              <ul
                className="obsidian-well grid grid-cols-2 sm:grid-cols-4 gap-2 p-2.5 text-xs font-mono"
                aria-label="Highlights"
              >
                {HERO_SPEC_ITEMS.map((item) => (
                  <li key={item.label} className="flex items-center gap-2.5 px-2 py-1">
                    <span
                      aria-hidden="true"
                      className="h-2 w-2 shrink-0"
                      style={{ backgroundColor: item.tone }}
                    />
                    <span className="min-w-0">
                      <span className="block text-[9px] uppercase tracking-[0.14em] text-[var(--obs-ink-muted)] leading-none">
                        {item.code}
                      </span>
                      <span className="mt-1 block text-[10.5px] font-semibold tracking-[0.05em] uppercase text-[var(--obs-ink)] truncate">
                        {item.label}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="lg:col-span-5 min-w-0 relative flex items-center justify-center">
              <CommandCore poweredOn />
            </div>
          </div>
        </div>
      </section>

      {/* Lazy-Loaded Playable Cockpit with Theme-Aware Skeleton */}
      <div className="vossan-cv-auto">
        <Suspense fallback={<CockpitSkeleton />}>
          <WelcomeLiveDemo onLaunch={handleLaunch} />
        </Suspense>
      </div>

      <div className="vossan-cv-auto"><ModulesSection /></div>
      <div className="vossan-cv-auto"><PrivacySection /></div>
      <div className="vossan-cv-auto"><HowItWorksSection /></div>
      <div className="vossan-cv-auto"><SocialProofSection /></div>
      <div className="vossan-cv-auto"><PricingTeaserSection /></div>
      <div className="vossan-cv-auto"><FaqSection /></div>
      <div className="vossan-cv-auto"><FinalCtaSection onLaunch={handleLaunch} /></div>

      {/* Sticky bottom CTA (mobile only, after hero leaves viewport) */}
      <div
        inert={!showStickyCta}
        className={`sm:hidden fixed inset-x-0 bottom-0 z-30 px-4 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] bg-[#f3f6fa] dark:bg-[#05070c] border-t border-[var(--obs-plate-border)] transition-transform duration-200 ${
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
