import React, { Suspense, lazy, useEffect, useState } from 'react';
import { BrowserRouter, useLocation } from 'react-router-dom';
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

export function preloadRouteForPath(pathname: string): Promise<void> {
  if (pathname === '/welcome') return WelcomePage.preload();
  if (pathname === '/about') return AboutPage.preload();
  if (pathname === '/contact') return ContactPage.preload();
  if (pathname === '/pricing') return PricingPage.preload();
  if (pathname === '/legal') return PolicyCenterPage.preload();
  if (pathname.startsWith('/legal/')) return LegalPolicyDetailPage.preload();
  if (pathname.startsWith('/features/')) return FeaturePage.preload();
  return NotFoundPage.preload();
}

const PublicRoute: React.FC = () => {
  const { pathname } = useLocation();

  if (!isPublicMarketingPath(pathname)) return <AppRuntime />;

  return (
    <Suspense fallback={null}>
      {pathname === '/welcome' ? <WelcomePage /> :
        pathname === '/about' ? <AboutPage /> :
          pathname === '/contact' ? <ContactPage /> :
            pathname === '/pricing' ? <PricingPage /> :
              pathname === '/legal' ? <PolicyCenterPage /> :
                pathname.startsWith('/legal/') ? <LegalPolicyDetailPage /> :
                  pathname.startsWith('/features/') ? <FeaturePage /> : <NotFoundPage />}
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
    <MarketingServicesProvider getWaitlistTurnstileToken={getWaitlistTurnstileToken}>
      <BrowserRouter>
        <PublicRoute />
        {launchRequested && (
          <Suspense fallback={null}>
            <WelcomeLaunchFlow onClose={() => setLaunchRequested(false)} />
          </Suspense>
        )}
      </BrowserRouter>
    </MarketingServicesProvider>
  );
}

export default App;
