import React, { Suspense, lazy, useEffect, useState } from 'react';
import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom';
import { MotionConfig } from 'motion/react';
import { preloadableLazyRoute } from './presentation/routing/lazyRoute';
import { MarketingServicesProvider } from './presentation/marketing/MarketingServicesContext';

const WelcomePage = preloadableLazyRoute(
  () => import('./presentation/pages/WelcomePage').then((module) => ({ default: module.WelcomePage })),
  'WelcomePage',
);
const FeaturePage = preloadableLazyRoute(
  () => import('./presentation/pages/MarketingPages').then((module) => ({ default: module.FeaturePage })),
  'FeaturePage',
);
const NotFoundPage = preloadableLazyRoute(
  () => import('./presentation/pages/MarketingPages').then((module) => ({ default: module.NotFoundPage })),
  'NotFoundPage',
);
const AboutPage = preloadableLazyRoute(
  () => import('./presentation/pages/PublicPages').then((module) => ({ default: module.AboutPage })),
  'AboutPage',
);
const ContactPage = preloadableLazyRoute(
  () => import('./presentation/pages/PublicPages').then((module) => ({ default: module.ContactPage })),
  'ContactPage',
);
const PricingPage = preloadableLazyRoute(
  () => import('./presentation/pages/PublicPages').then((module) => ({ default: module.PricingPage })),
  'PricingPage',
);
const PolicyCenterPage = preloadableLazyRoute(
  () => import('./presentation/pages/LegalPolicyPages').then((module) => ({ default: module.PolicyCenterPage })),
  'PolicyCenterPage',
);
const LegalPolicyDetailPage = preloadableLazyRoute(
  () => import('./presentation/pages/LegalPolicyPages').then((module) => ({ default: module.LegalPolicyDetailPage })),
  'LegalPolicyDetailPage',
);
const AppRuntime = lazy(() => import('./AppRuntime'));
const WelcomeLaunchFlow = lazy(() => import('./AppWelcomeLaunchFlow'));

async function getWaitlistTurnstileToken(): Promise<string | undefined> {
  const { createTurnstileTokenProvider } = await import('./infrastructure/security/turnstileClient');
  return createTurnstileTokenProvider()({ action: 'waitlist' });
}

const appRoutePatterns = [
  /^\/$/,
  /^\/onboarding$/,
  /^\/privacy$/,
  /^\/ai-setup$/,
  /^\/coach$/,
  /^\/planner$/,
  /^\/calendar$/,
  /^\/habits(?:\/[^/]+)?$/,
  /^\/goals(?:\/[^/]+)?$/,
  /^\/workouts(?:\/library|\/session(?:\/[^/]+)?)?$/,
  /^\/nutrition(?:\/scanner)?$/,
  /^\/focus$/,
  /^\/social$/,
  /^\/wellness$/,
  /^\/style$/,
  /^\/breathing$/,
  /^\/challenges$/,
  /^\/achievements$/,
  /^\/analytics$/,
  /^\/reports\/weekly$/,
  /^\/profile$/,
  /^\/settings$/,
  /^\/data$/,
  /^\/leaderboard$/,
  /^\/community$/,
];

export function isPublicMarketingPath(pathname: string): boolean {
  return !appRoutePatterns.some((pattern) => pattern.test(pathname));
}

import { ensureWelcomeStylesheet } from './presentation/marketing/welcome/routeStyles';

export function preloadRouteForPath(pathname: string): Promise<void> {
  if (pathname === '/welcome') return Promise.all([WelcomePage.preload(), ensureWelcomeStylesheet()]).then(() => undefined);
  if (pathname === '/about') return AboutPage.preload();
  if (pathname === '/contact') return ContactPage.preload();
  if (pathname === '/pricing') return PricingPage.preload();
  if (pathname === '/legal') return PolicyCenterPage.preload();
  if (pathname.startsWith('/legal/')) return LegalPolicyDetailPage.preload();
  if (pathname.startsWith('/features/')) return FeaturePage.preload();
  return NotFoundPage.preload();
}

const RouteScrollManager: React.FC = () => {
  const { pathname, hash } = useLocation();

  useEffect(() => {
    if (hash) {
      const targetId = hash.slice(1);
      if (!targetId) return;
      let retryTimer: number | null = null;
      const scrollToAnchor = (): boolean => {
        const el = document.getElementById(targetId);
        if (!el) return false;
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return true;
      };
      const rafId = window.requestAnimationFrame(() => {
        if (!scrollToAnchor()) {
          retryTimer = window.setTimeout(scrollToAnchor, 140);
        }
      });
      return () => {
        window.cancelAnimationFrame(rafId);
        if (retryTimer !== null) window.clearTimeout(retryTimer);
      };
    }

    if (isPublicMarketingPath(pathname) || pathname === '/onboarding' || window.scrollY > 0) {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
    }
    return undefined;
  }, [pathname, hash]);

  return null;
};

export const PublicRoute: React.FC = () => {
  const { pathname } = useLocation();

  if (!isPublicMarketingPath(pathname)) return <AppRuntime />;

  return (
    <Suspense fallback={null}>
      <Routes>
        <Route path="/welcome" element={<WelcomePage />} />
        <Route path="/about" element={<AboutPage />} />
        <Route path="/contact" element={<ContactPage />} />
        <Route path="/pricing" element={<PricingPage />} />
        <Route path="/legal" element={<PolicyCenterPage />} />
        <Route path="/legal/:slug" element={<LegalPolicyDetailPage />} />
        <Route path="/features/:slug" element={<FeaturePage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </Suspense>
  );
};

export function App() {
  const [launchRequested, setLaunchRequested] = useState(false);

  useEffect(() => {
    const handleLaunch = () => setLaunchRequested(true);
    window.addEventListener('vossan:launch', handleLaunch);
    return () => window.removeEventListener('vossan:launch', handleLaunch);
  }, []);

  return (
    <MotionConfig reducedMotion="user">
    <MarketingServicesProvider getWaitlistTurnstileToken={getWaitlistTurnstileToken}>
      <BrowserRouter>
        <RouteScrollManager />
        <PublicRoute />
        {launchRequested && (
          <Suspense fallback={null}>
            <WelcomeLaunchFlow onClose={() => setLaunchRequested(false)} />
          </Suspense>
        )}
      </BrowserRouter>
    </MarketingServicesProvider>
    </MotionConfig>
  );
}

export default App;
