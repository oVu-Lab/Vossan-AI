import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ArrowDown } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useLegalConsent } from '../context/LegalConsentContext';
import { HudChip } from '../design-system/hud';
import { CommandCore } from '../marketing/CommandCore';
import { LaunchCta, MarketingLayout } from '../marketing/MarketingChrome';
import { POSITIONING } from '../marketing/marketingConfig';
import { Seo } from '../seo/Seo';
import { buildOrganizationJsonLd, buildSoftwareApplicationJsonLd, buildFaqJsonLd } from '../seo/structuredData';
import { BootTerminal, useBootSequence, useMagnetic, WelcomeConsentDialog } from '../marketing/WelcomeHeroParts';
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
/* Screen 1: Welcome / marketing landing (own lazy chunk)                     */
/* -------------------------------------------------------------------------- */
export const WelcomePage: React.FC = () => {
  const { data, updateProfile } = useApp();
  const { termsEvaluation, acceptTerms, acknowledgePrivacy } = useLegalConsent();
  const navigate = useNavigate();
  const location = useLocation();
  const [consentOpen, setConsentOpen] = useState(false);
  const [booting, skipBoot] = useBootSequence();
  const [showStickyCta, setShowStickyCta] = useState(false);
  const heroRef = useRef<HTMLElement>(null);
  const magneticRef = useMagnetic<HTMLButtonElement>(6);

  const hasInProgressCalibration = Boolean(
    data?.calibrationSession &&
      data.calibrationSession.stage !== 'complete' &&
      (data.calibrationSession.messages.length > 0 || data.calibrationSession.stage !== 'intro'),
  );

  const recordFirstUseLegalAcceptance = () => {
    if (termsEvaluation.requiresAcceptance) {
      acceptTerms(termsEvaluation.status === 'renewal_required' ? 'terms_renewal' : 'first_use_terms');
      acknowledgePrivacy();
    }
  };

  const handleStartCalibration = () => {
    recordFirstUseLegalAcceptance();
    setConsentOpen(false);
    navigate('/onboarding');
  };

  const handleSkipToDashboard = async () => {
    recordFirstUseLegalAcceptance();
    setConsentOpen(false);
    await updateProfile({ onboardingCompleted: true });
    navigate('/');
  };

  const handleLaunch = useCallback(() => {
    if (termsEvaluation.requiresAcceptance) {
      setConsentOpen(true);
      return;
    }
    // Terms already accepted: skip the dialog.
    navigate(data?.profile.onboardingCompleted && !hasInProgressCalibration ? '/' : '/onboarding');
  }, [termsEvaluation.requiresAcceptance, navigate, data?.profile.onboardingCompleted, hasInProgressCalibration]);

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

  return (
    <MarketingLayout onLaunch={handleLaunch}>
      <Seo
        title="Vossan — Your life, on a heads-up display"
        description="Free, private AI Personal OS for habits, goals, focus, fitness and growth. Local-first, no account, bring your own AI key."
        path="/welcome"
        jsonLd={[buildSoftwareApplicationJsonLd(), buildOrganizationJsonLd(), buildFaqJsonLd()]}
      />

      {/* Hero */}
      <section
        ref={heroRef}
        aria-labelledby="hero-title"
        className="relative max-w-7xl mx-auto px-4 sm:px-6 pt-10 sm:pt-16 lg:pt-20 pb-12 grid lg:grid-cols-12 gap-10 items-center"
      >
        <div className="lg:col-span-7 space-y-6 relative">
          <p className="hud-micro text-[var(--accent-strong)]">{POSITIONING.kicker}</p>
          <h1 id="hero-title" className="hud-display text-[var(--ink-primary)] hud-glitch-in">
            {POSITIONING.oneLiner.split('heads-up')[0]}
            <span className="whitespace-nowrap">heads-up</span>
            {POSITIONING.oneLiner.split('heads-up')[1]}
          </h1>
          <p className="text-base sm:text-lg leading-relaxed text-[var(--ink-secondary)] max-w-xl">{POSITIONING.sub}</p>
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
              className="inline-flex items-center justify-center gap-2 min-h-[48px] px-5 chamfer-sm border border-[var(--border-strong)] text-base font-medium text-[var(--ink-primary)] hover:border-[var(--accent-primary)] hover:bg-[var(--accent-soft)]"
            >
              Try the live demo <ArrowDown className="w-4 h-4" aria-hidden="true" />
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
        <div className="lg:col-span-5 relative min-h-[320px] flex items-center">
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
        className={`sm:hidden fixed inset-x-0 bottom-0 z-30 px-4 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] bg-[var(--surface-scrim)] border-t border-[var(--border-subtle)] transition-transform duration-200 ${
          showStickyCta ? 'translate-y-0' : 'translate-y-full'
        }`}
        data-testid="welcome-sticky-cta"
      >
        <LaunchCta onLaunch={handleLaunch} label="Launch Vossan — free" className="w-full" />
      </div>
      {!showStickyCta ? null : <div className="sm:hidden h-16" aria-hidden="true" />}

      <WelcomeConsentDialog
        open={consentOpen}
        onClose={() => setConsentOpen(false)}
        termsVersion={termsEvaluation.currentPolicyVersion}
        hasInProgressCalibration={hasInProgressCalibration}
        onboardingCompleted={Boolean(data?.profile.onboardingCompleted)}
        onStartCalibration={handleStartCalibration}
        onSkipToDashboard={() => void handleSkipToDashboard()}
      />
    </MarketingLayout>
  );
};

export default WelcomePage;
