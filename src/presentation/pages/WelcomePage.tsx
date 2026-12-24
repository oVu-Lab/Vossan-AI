import React, { Suspense, useCallback, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { MarketingLayout } from '../marketing/MarketingChrome';
import { Seo } from '../seo/Seo';
import { buildOrganizationJsonLd, buildSoftwareApplicationJsonLd, buildFaqJsonLd } from '../seo/structuredData';
import { trackMarketingEvent } from '../marketing/analytics';
import { ensureWelcomeStylesheet } from '../marketing/welcome/routeStyles';
import { HeroHangar } from '../marketing/welcome/sections/HeroHangar';
import { OpeningSequence } from '../marketing/welcome/sections/OpeningSequence';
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

const WelcomeStageHost = React.lazy(() => import('../marketing/welcome/stage/welcome-stage'));
const MechaVfxLayer = React.lazy(() => import('../design-system/MechaVfxLayer'));

export const WelcomePage: React.FC = () => {
  const location = useLocation();

  const handleLaunch = useCallback(() => {
    trackMarketingEvent('hero_cta_click');
    window.dispatchEvent(new Event('vossan:launch'));
  }, []);

  useEffect(() => {
    void ensureWelcomeStylesheet();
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

  return (
    <MarketingLayout
      onLaunch={handleLaunch}
      rootClassName="wx-root"
      backdrop={
        <>
          <div aria-hidden="true" className="wx-hero-poster" />
          <Suspense fallback={null}>
            <WelcomeStageHost />
          </Suspense>
          <OpeningSequence />
        </>
      }
    >
      <Seo
        title="Vossan AI — Your life, on a heads-up display"
        description="Free, private AI Personal OS for habits, goals, focus, fitness and growth. Local-first, no account, bring your own AI key."
        path="/welcome"
        jsonLd={[buildSoftwareApplicationJsonLd(), buildOrganizationJsonLd(), buildFaqJsonLd()]}
      />

      {/* Lazy Impact VFX Layer mounted at WelcomePage level (outside .vossan-cv-auto) */}
      <Suspense fallback={null}>
        <MechaVfxLayer suppressAmbient />
      </Suspense>

      <HeroHangar onLaunch={handleLaunch} />

      <div className="vossan-cv-auto"><LiveDemoSection onLaunch={handleLaunch} /></div>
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
