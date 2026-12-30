import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { MarketingLayout } from '../marketing/welcome/sections/MarketingLayout';
import { Seo } from '../seo/Seo';
import { buildOrganizationJsonLd, buildSoftwareApplicationJsonLd, buildFaqJsonLd } from '../seo/structuredData';
import { trackMarketingEvent } from '../marketing/analytics';
import { ensureWelcomeStylesheet } from '../marketing/welcome/routeStyles';
import { HeroHangar } from '../marketing/welcome/sections/HeroHangar';
import { mountPulses } from '../marketing/welcome/pulse';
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
  const [stageActive, setStageActive] = useState(false);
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
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setStageActive(!reduced.matches && new URLSearchParams(location.search).get('vfx') !== 'off');
    sync();
    reduced.addEventListener('change', sync);
    return () => reduced.removeEventListener('change', sync);
  }, [location.search]);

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
      staticMode={!stageActive}
      backdrop={
        <>
          <div aria-hidden="true" className="wx-hero-poster" />
          {stageActive && (
            <Suspense fallback={null}>
              <WelcomeStageHost />
            </Suspense>
          )}
        </>
      }
    >
      <Seo
        title="Vossan AI — Your life, on a heads-up display"
        description="Free, private AI Personal OS for habits, goals, focus, fitness and growth. Local-first, no account, bring your own AI key."
        path="/welcome"
        jsonLd={[buildSoftwareApplicationJsonLd(), buildOrganizationJsonLd(), buildFaqJsonLd()]}
      />

      <HeroHangar onLaunch={handleLaunch} />

      <div ref={demo} className="vossan-cv-auto"><LiveDemoSection onLaunch={handleLaunch} /></div>
      <div className="vossan-cv-auto"><ModulesSection /></div>
      <div className="vossan-cv-auto"><PrivacySection /></div>
      <div className="vossan-cv-auto"><HowItWorksSection /></div>
      <div className="vossan-cv-auto"><SocialProofSection /></div>
      <div className="vossan-cv-auto"><PricingTeaserSection onLaunch={handleLaunch} /></div>
      <div className="vossan-cv-auto"><FaqSection /></div>
      <div className="vossan-cv-auto"><FinalCtaSection onLaunch={handleLaunch} /></div>
    </MarketingLayout>
  );
};

export default WelcomePage;
