import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import type { WxVfxTier } from '../marketing/MarketingChrome';
import { MarketingLayout, VFX_KEY } from '../marketing/welcome/sections/MarketingLayout';
import { Seo } from '../seo/Seo';
import { buildOrganizationJsonLd, buildSoftwareApplicationJsonLd, buildFaqJsonLd } from '../seo/structuredData';
import { trackMarketingEvent } from '../marketing/analytics';
import { ensureWelcomeStylesheet } from '../marketing/welcome/routeStyles';
import { LocalBoundary } from '../marketing/welcome/sections/PreviewBoundary';
import { HeroHangar } from '../marketing/welcome/sections/HeroHangar';
import { mountPulses, preparePulses } from '../marketing/welcome/pulse';
import { useStageView } from '../marketing/welcome/stageBridge';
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

const WelcomeStageHost = React.lazy(() => import('../marketing/welcome/stage/welcome-stage').catch(() => ({ default: () => <></> })));

let lastLaunchHashKey = '';

export const WelcomePage: React.FC = () => {
  const location = useLocation();
  const [tier, setTier] = useState<WxVfxTier>('standard');
  const [intent, setIntent] = useState(false);
  const [reduced, setReduced] = useState(true);
  const params = new URLSearchParams(location.search);
  const staticMode = reduced || params.get('vfx') === 'off';
  const verify = params.get('wxverify') === '1';
  const stageActive = !staticMode && (verify || intent);
  const selectTier = (value: WxVfxTier) => {
    document.documentElement.dataset.wxVfx = value;
    setTier(value);
    try { localStorage.setItem(VFX_KEY, value); } catch { /* session-only preference */ }
  };
  const demo = useRef<HTMLDivElement>(null);
  useStageView('demoPlanner', demo);

  const handleLaunch = useCallback(() => {
    trackMarketingEvent('hero_cta_click');
    window.dispatchEvent(new Event('vossan:launch'));
  }, []);

  useEffect(() => {
    void ensureWelcomeStylesheet();
  }, []);

  useEffect(() => {
    const syncTier = () => {
      let value: string | null = null;
      try { value = localStorage.getItem(VFX_KEY); } catch { /* default tier */ }
      const requested = value === 'lite' || value === 'overdrive' ? value : 'standard';
      document.documentElement.dataset.wxVfx = requested;
      setTier(requested);
    };
    syncTier();
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const syncMotion = () => setReduced(media.matches);
    syncMotion();
    const storage = (event: StorageEvent) => { if (event.key === VFX_KEY) syncTier(); };
    window.addEventListener('storage', storage);
    media.addEventListener('change', syncMotion);
    return () => {
      window.removeEventListener('storage', storage);
      media.removeEventListener('change', syncMotion);
    };
  }, []);

  // Cold visits use the same AVIF composition as a static visit. Do not fetch
  // GPU or feedback chunks speculatively, even when the network becomes idle.
  useEffect(() => {
    if (staticMode || intent) return;
    const wake = () => {
      setIntent(true);
      preparePulses();
    };
    if (verify) { wake(); return; }
    const events = tier === 'lite' ? ['pointerdown', 'keydown'] : ['pointerdown', 'pointermove', 'keydown'];
    events.forEach(name => window.addEventListener(name, wake, { capture: true, passive: true }));
    return () => events.forEach(name => window.removeEventListener(name, wake, true));
  }, [verify, intent, staticMode, tier]);

  useEffect(mountPulses, []);

  // Hash navigation (#faq, #modules, #demo) + deep link #launch from other public pages.
  useEffect(() => {
    const hash = location.hash.replace('#', '');
    if (!hash) return;
    if (hash === 'launch') {
      const dedupKey = `${location.key}:${hash}`;
      if (lastLaunchHashKey === dedupKey) return;
      lastLaunchHashKey = dedupKey;
      handleLaunch();
      return;
    }
    const t = window.setTimeout(() => document.getElementById(hash)?.scrollIntoView({ block: 'start' }), 50);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.hash, location.key]);

  return (
    <MarketingLayout
      onLaunch={handleLaunch}
      staticMode={staticMode}
      tier={tier}
      onTier={selectTier}
      backdrop={
        stageActive && (
          <LocalBoundary fallback={null}>
            <Suspense fallback={null}><WelcomeStageHost /></Suspense>
          </LocalBoundary>
        )
      }
    >
      <Seo
        title="Vossan AI — Your life, on a heads-up display"
        description="Free, private AI Personal OS for habits, goals, focus, fitness and growth. Local-first, no account, bring your own AI key."
        path="/welcome"
        jsonLd={[buildSoftwareApplicationJsonLd(), buildOrganizationJsonLd(), buildFaqJsonLd()]}
      />

      <HeroHangar onLaunch={handleLaunch} />

      {/* PreviewBoundary defers the interactive code. Keep every section paintable offscreen. */}
      <div ref={demo}><LiveDemoSection onLaunch={handleLaunch} /></div>
      <ModulesSection />
      <PrivacySection />
      <HowItWorksSection />
      <SocialProofSection />
      <PricingTeaserSection onLaunch={handleLaunch} />
      <FaqSection />
      <FinalCtaSection onLaunch={handleLaunch} />
    </MarketingLayout>
  );
};

export default WelcomePage;
