import React, { Suspense, useEffect } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { getAppContainer } from './bootstrap/container';
import { AppProvider, useApp } from './presentation/context/AppContext';
import { LegalConsentProvider } from './presentation/context/LegalConsentContext';
import { PremiumProvider } from './presentation/context/PremiumContext';
import { AppShell } from './presentation/layout/AppShell';
import { Button } from './presentation/design-system/primitives';
import { HudAlert, HudSkeleton } from './presentation/design-system/hud';
import { preloadableLazyRoute } from './presentation/routing/lazyRoute';
import { DelayedFallback } from './presentation/routing/DelayedFallback';
import { registerWorkspaceRoutePreloader } from './presentation/routing/workspacePreload';

// Route-level code splitting: public marketing routes, onboarding and workspace pages each ship
// in their own preloadable chunk so /welcome stays lean and workspace switches feel instant.
const WelcomePage = preloadableLazyRoute(
  () => import('./presentation/pages/WelcomePage').then((m) => ({ default: m.WelcomePage })),
  'WelcomePage',
);
const FeaturePage = preloadableLazyRoute(
  () => import('./presentation/pages/MarketingPages').then((m) => ({ default: m.FeaturePage })),
  'FeaturePage',
);
const NotFoundPage = preloadableLazyRoute(
  () => import('./presentation/pages/MarketingPages').then((m) => ({ default: m.NotFoundPage })),
  'NotFoundPage',
);
const DashboardPage = preloadableLazyRoute(
  () => import('./presentation/pages/DashboardPage').then((m) => ({ default: m.DashboardPage })),
  'DashboardPage',
);
const OnboardingPage = preloadableLazyRoute(
  () => import('./presentation/pages/OnboardingPages').then((m) => ({ default: m.OnboardingPage })),
  'OnboardingPage',
);
const AISetupPage = preloadableLazyRoute(
  () => import('./presentation/pages/OnboardingPages').then((m) => ({ default: m.AISetupPage })),
  'AISetupPage',
);
const AICoachPage = preloadableLazyRoute(
  () => import('./presentation/pages/AICoachPage').then((m) => ({ default: m.AICoachPage })),
  'AICoachPage',
);
const DailyPlannerPage = preloadableLazyRoute(
  () => import('./presentation/pages/PlannerCalendarPages').then((m) => ({ default: m.DailyPlannerPage })),
  'DailyPlannerPage',
);
const CalendarPage = preloadableLazyRoute(
  () => import('./presentation/pages/PlannerCalendarPages').then((m) => ({ default: m.CalendarPage })),
  'CalendarPage',
);
const HabitsPage = preloadableLazyRoute(
  () => import('./presentation/pages/HabitsPages').then((m) => ({ default: m.HabitsPage })),
  'HabitsPage',
);
const HabitDetailPage = preloadableLazyRoute(
  () => import('./presentation/pages/HabitsPages').then((m) => ({ default: m.HabitDetailPage })),
  'HabitDetailPage',
);
const GoalsPage = preloadableLazyRoute(
  () => import('./presentation/pages/GoalsPages').then((m) => ({ default: m.GoalsPage })),
  'GoalsPage',
);
const GoalDetailPage = preloadableLazyRoute(
  () => import('./presentation/pages/GoalsPages').then((m) => ({ default: m.GoalDetailPage })),
  'GoalDetailPage',
);
const WorkoutsDashboardPage = preloadableLazyRoute(
  () => import('./presentation/pages/WorkoutsPages').then((m) => ({ default: m.WorkoutsDashboardPage })),
  'WorkoutsDashboardPage',
);
const WorkoutLibraryPage = preloadableLazyRoute(
  () => import('./presentation/pages/WorkoutsPages').then((m) => ({ default: m.WorkoutLibraryPage })),
  'WorkoutLibraryPage',
);
const WorkoutSessionPage = preloadableLazyRoute(
  () => import('./presentation/pages/WorkoutsPages').then((m) => ({ default: m.WorkoutSessionPage })),
  'WorkoutSessionPage',
);
const NutritionJournalPage = preloadableLazyRoute(
  () => import('./presentation/pages/NutritionPages').then((m) => ({ default: m.NutritionJournalPage })),
  'NutritionJournalPage',
);
const FoodScannerPage = preloadableLazyRoute(
  () => import('./presentation/pages/NutritionPages').then((m) => ({ default: m.FoodScannerPage })),
  'FoodScannerPage',
);
const FocusPage = preloadableLazyRoute(
  () => import('./presentation/pages/FocusPage').then((m) => ({ default: m.FocusPage })),
  'FocusPage',
);
const SocialPracticePage = preloadableLazyRoute(
  () => import('./presentation/pages/SocialPracticePage').then((m) => ({ default: m.SocialPracticePage })),
  'SocialPracticePage',
);
const WellnessPage = preloadableLazyRoute(
  () => import('./presentation/pages/WellbeingPages').then((m) => ({ default: m.WellnessPage })),
  'WellnessPage',
);
const OutfitFeedbackPage = preloadableLazyRoute(
  () => import('./presentation/pages/WellbeingPages').then((m) => ({ default: m.OutfitFeedbackPage })),
  'OutfitFeedbackPage',
);
const BreathingPage = preloadableLazyRoute(
  () => import('./presentation/pages/WellbeingPages').then((m) => ({ default: m.BreathingPage })),
  'BreathingPage',
);
const ChallengesPage = preloadableLazyRoute(
  () => import('./presentation/pages/GamificationPages').then((m) => ({ default: m.ChallengesPage })),
  'ChallengesPage',
);
const AchievementsPage = preloadableLazyRoute(
  () => import('./presentation/pages/GamificationPages').then((m) => ({ default: m.AchievementsPage })),
  'AchievementsPage',
);
const AnalyticsPage = preloadableLazyRoute(
  () => import('./presentation/pages/AnalyticsReportPages').then((m) => ({ default: m.AnalyticsPage })),
  'AnalyticsPage',
);
const WeeklyReportPage = preloadableLazyRoute(
  () => import('./presentation/pages/AnalyticsReportPages').then((m) => ({ default: m.WeeklyReportPage })),
  'WeeklyReportPage',
);
const ProfilePage = preloadableLazyRoute(
  () => import('./presentation/pages/WorkspacePages').then((m) => ({ default: m.ProfilePage })),
  'ProfilePage',
);
const SettingsPage = preloadableLazyRoute(
  () => import('./presentation/pages/WorkspacePages').then((m) => ({ default: m.SettingsPage })),
  'SettingsPage',
);
const DataManagementPage = preloadableLazyRoute(
  () => import('./presentation/pages/WorkspacePages').then((m) => ({ default: m.DataManagementPage })),
  'DataManagementPage',
);
const AboutPage = preloadableLazyRoute(
  () => import('./presentation/pages/PublicPages').then((m) => ({ default: m.AboutPage })),
  'AboutPage',
);
const ContactPage = preloadableLazyRoute(
  () => import('./presentation/pages/PublicPages').then((m) => ({ default: m.ContactPage })),
  'ContactPage',
);
const PricingPage = preloadableLazyRoute(
  () => import('./presentation/pages/PublicPages').then((m) => ({ default: m.PricingPage })),
  'PricingPage',
);
const PrivacyPage = preloadableLazyRoute(
  () => import('./presentation/pages/WorkspacePages').then((m) => ({ default: m.PrivacyPage })),
  'PrivacyPage',
);
const LeaderboardPage = preloadableLazyRoute(
  () => import('./presentation/pages/LeaderboardPage').then((m) => ({ default: m.LeaderboardPage })),
  'LeaderboardPage',
);
const CommunityPage = preloadableLazyRoute(
  () => import('./presentation/pages/CommunityPage').then((m) => ({ default: m.CommunityPage })),
  'CommunityPage',
);
const PolicyCenterPage = preloadableLazyRoute(
  () => import('./presentation/pages/LegalPolicyPages').then((m) => ({ default: m.PolicyCenterPage })),
  'PolicyCenterPage',
);
const LegalPolicyDetailPage = preloadableLazyRoute(
  () => import('./presentation/pages/LegalPolicyPages').then((m) => ({ default: m.LegalPolicyDetailPage })),
  'LegalPolicyDetailPage',
);

// Register workspace route preloaders for speculative hover/focus/idle warm-up.
registerWorkspaceRoutePreloader('/', () => DashboardPage.preload());
registerWorkspaceRoutePreloader('/planner', () => DailyPlannerPage.preload());
registerWorkspaceRoutePreloader('/calendar', () => CalendarPage.preload());
registerWorkspaceRoutePreloader('/habits', () => HabitsPage.preload());
registerWorkspaceRoutePreloader('/goals', () => GoalsPage.preload());
registerWorkspaceRoutePreloader('/focus', () => FocusPage.preload());
registerWorkspaceRoutePreloader('/coach', () => AICoachPage.preload());
registerWorkspaceRoutePreloader('/social', () => SocialPracticePage.preload());
registerWorkspaceRoutePreloader('/workouts', () => WorkoutsDashboardPage.preload());
registerWorkspaceRoutePreloader('/nutrition', () => NutritionJournalPage.preload());
registerWorkspaceRoutePreloader('/wellness', () => WellnessPage.preload());
registerWorkspaceRoutePreloader('/style', () => OutfitFeedbackPage.preload());
registerWorkspaceRoutePreloader('/breathing', () => BreathingPage.preload());
registerWorkspaceRoutePreloader('/challenges', () => ChallengesPage.preload());
registerWorkspaceRoutePreloader('/achievements', () => AchievementsPage.preload());
registerWorkspaceRoutePreloader('/analytics', () => AnalyticsPage.preload());
registerWorkspaceRoutePreloader('/reports', () => WeeklyReportPage.preload());
registerWorkspaceRoutePreloader('/profile', () => ProfilePage.preload());
registerWorkspaceRoutePreloader('/settings', () => SettingsPage.preload());
registerWorkspaceRoutePreloader('/data', () => DataManagementPage.preload());
registerWorkspaceRoutePreloader('/privacy', () => PrivacyPage.preload());
registerWorkspaceRoutePreloader('/leaderboard', () => LeaderboardPage.preload());
registerWorkspaceRoutePreloader('/community', () => CommunityPage.preload());
registerWorkspaceRoutePreloader('/ai-setup', () => AISetupPage.preload());
registerWorkspaceRoutePreloader('/onboarding', () => OnboardingPage.preload());

/**
 * Public marketing routes render without waiting for the local IndexedDB vault, so prerendered
 * HTML is replaced in a single commit and crawlers/first paint never see a loading skeleton.
 */
export function isPublicMarketingPath(pathname: string): boolean {
  return (
    pathname === '/welcome' ||
    pathname === '/about' ||
    pathname === '/contact' ||
    pathname === '/pricing' ||
    pathname === '/legal' ||
    pathname.startsWith('/legal/') ||
    pathname.startsWith('/features/')
  );
}

/** Preloads the chunk for a public route (called by main.tsx before mounting). */
export function preloadRouteForPath(pathname: string): Promise<void> {
  if (pathname === '/welcome') return WelcomePage.preload();
  if (pathname === '/about') return AboutPage.preload();
  if (pathname === '/contact') return ContactPage.preload();
  if (pathname === '/pricing') return PricingPage.preload();
  if (pathname === '/legal') return PolicyCenterPage.preload();
  if (pathname.startsWith('/legal/')) return LegalPolicyDetailPage.preload();
  if (pathname.startsWith('/features/')) return FeaturePage.preload();
  return Promise.resolve();
}

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error?.message || 'An unexpected rendering error occurred.' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[var(--surface-canvas)] p-6">
          <div className="max-w-md w-full space-y-4">
            <HudAlert
              code="ERR · RENDER-500"
              title="ALERT"
              message={this.state.message}
              details={this.state.message}
              onRetry={() => window.location.reload()}
            />
            <div className="flex justify-center">
              <Button variant="secondary" onClick={() => (window.location.href = '/')}>
                Return to Dashboard
              </Button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const PageLoader: React.FC<{ intensityLevel?: 'minimal' | 'standard' | 'max' }> = ({ intensityLevel = 'standard' }) => (
  <div className="space-y-4 py-4" data-testid="route-page-loader">
    <HudSkeleton intensityLevel={intensityLevel} bootText="LOADING WORKSPACE VIEW…" className="h-12 w-2/3" />
    <HudSkeleton intensityLevel={intensityLevel} bootText="SYNCING MODULE…" className="h-44 w-full" />
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      <HudSkeleton intensityLevel={intensityLevel} bootText="PREPARING CONTROLS…" className="h-32" />
      <HudSkeleton intensityLevel={intensityLevel} bootText="HYDRATING DATA…" className="h-32" />
    </div>
  </div>
);

const WORKSPACE_SESSION_KEY = 'vossan:workspace-session-entered';

function isWorkspaceSubroute(pathname: string): boolean {
  return pathname !== '/' && pathname !== '/onboarding' && !isPublicMarketingPath(pathname);
}

function hasEnteredWorkspaceSession(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.sessionStorage.getItem(WORKSPACE_SESSION_KEY) === '1';
  } catch {
    return false;
  }
}

function markWorkspaceSessionEntered(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(WORKSPACE_SESSION_KEY, '1');
  } catch {
    // Ignore restricted storage environments.
  }
}

const FirstLaunchRedirectHandler: React.FC<{ workspaceEntered: boolean }> = ({ workspaceEntered }) => {
  const location = useLocation();
  const navigate = useNavigate();
  const { data } = useApp();

  useEffect(() => {
    if (isWorkspaceSubroute(location.pathname)) {
      markWorkspaceSessionEntered();
      return;
    }
    if (!data) return;

    // Guide true first-launch users (no existing data, not yet calibrated/paused, and not
    // navigating back to Dashboard from inside the workspace) to the /welcome landing portal.
    const isFreshFirstLaunch =
      !workspaceEntered &&
      !hasEnteredWorkspaceSession() &&
      !data.profile.onboardingCompleted &&
      !data.calibrationSession?.pausedAt &&
      data.habits.length === 0 &&
      data.goals.length === 0 &&
      data.tasks.length === 0;

    if (isFreshFirstLaunch && location.pathname === '/') {
      navigate('/welcome', { replace: true });
    }
  }, [location.pathname, data, navigate, workspaceEntered]);

  return null;
};

const AppRoutes: React.FC<{ workspaceEntered: boolean }> = ({ workspaceEntered }) => {
  const { data, error, refreshData } = useApp();
  const location = useLocation();
  const publicRoute = isPublicMarketingPath(location.pathname);

  if (error && !publicRoute) {
    return (
      <div className="min-h-screen bg-[var(--surface-canvas)] flex items-center justify-center p-6">
        <div className="max-w-md w-full">
          <HudAlert code="ERR · VAULT-500" title="ALERT" message={error} details={error} onRetry={refreshData} />
        </div>
      </div>
    );
  }

  const isFreshFirstLaunch = Boolean(
    data &&
      !workspaceEntered &&
      !hasEnteredWorkspaceSession() &&
      !data.profile.onboardingCompleted &&
      !data.calibrationSession?.pausedAt &&
      data.habits.length === 0 &&
      data.goals.length === 0 &&
      data.tasks.length === 0,
  );

  // Prevent flashing the workspace AppShell on `/` before IndexedDB resolves whether
  // a brand-new visitor should be redirected to `/welcome`.
  const awaitingFreshRootResolution =
    location.pathname === '/' &&
    !data &&
    !workspaceEntered &&
    !hasEnteredWorkspaceSession();

  if (awaitingFreshRootResolution) {
    return <div className="min-h-screen bg-[var(--surface-canvas)]" aria-busy="true" />;
  }

  return (
    <Suspense
      fallback={
        <DelayedFallback delayMs={200}>
          <PageLoader intensityLevel={data?.preferences.hudIntensity} />
        </DelayedFallback>
      }
    >
      <Routes>
        {/* Standalone Entry, Onboarding & Public Legal Flows */}
        <Route path="/welcome" element={<WelcomePage />} />
        <Route path="/onboarding" element={<OnboardingPage />} />
        <Route path="/about" element={<AboutPage />} />
        <Route path="/contact" element={<ContactPage />} />
        <Route path="/pricing" element={<PricingPage />} />
        <Route path="/legal" element={<PolicyCenterPage />} />
        <Route path="/legal/:slug" element={<LegalPolicyDetailPage />} />
        <Route path="/features/:slug" element={<FeaturePage />} />
        <Route path="*" element={<NotFoundPage />} />

        {/* Main Application Shell — mounts immediately on frame 1 while IndexedDB hydrates */}
        <Route element={<AppShell />}>
          <Route path="/privacy" element={<PrivacyPage />} />
          <Route
            path="/"
            element={isFreshFirstLaunch ? <Navigate to="/welcome" replace /> : <DashboardPage />}
          />
          <Route path="/ai-setup" element={<AISetupPage />} />
          <Route path="/coach" element={<AICoachPage />} />
          <Route path="/planner" element={<DailyPlannerPage />} />
          <Route path="/calendar" element={<CalendarPage />} />
          <Route path="/habits" element={<HabitsPage />} />
          <Route path="/habits/:id" element={<HabitDetailPage />} />
          <Route path="/goals" element={<GoalsPage />} />
          <Route path="/goals/:id" element={<GoalDetailPage />} />
          <Route path="/workouts" element={<WorkoutsDashboardPage />} />
          <Route path="/workouts/library" element={<WorkoutLibraryPage />} />
          <Route path="/workouts/session" element={<WorkoutSessionPage />} />
          <Route path="/workouts/session/:templateId" element={<WorkoutSessionPage />} />
          <Route path="/nutrition" element={<NutritionJournalPage />} />
          <Route path="/nutrition/scanner" element={<FoodScannerPage />} />
          <Route path="/focus" element={<FocusPage />} />
          <Route path="/social" element={<SocialPracticePage />} />
          <Route path="/wellness" element={<WellnessPage />} />
          <Route path="/style" element={<OutfitFeedbackPage />} />
          <Route path="/breathing" element={<BreathingPage />} />
          <Route path="/challenges" element={<ChallengesPage />} />
          <Route path="/achievements" element={<AchievementsPage />} />
          <Route path="/analytics" element={<AnalyticsPage />} />
          <Route path="/reports/weekly" element={<WeeklyReportPage />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/data" element={<DataManagementPage />} />
          <Route path="/leaderboard" element={<LeaderboardPage />} />
          <Route path="/community" element={<CommunityPage />} />
        </Route>
      </Routes>
    </Suspense>
  );
};

const RootRouter: React.FC = () => {
  const location = useLocation();
  const [workspaceEntered, setWorkspaceEntered] = React.useState(() =>
    isWorkspaceSubroute(location.pathname) || hasEnteredWorkspaceSession(),
  );

  useEffect(() => {
    if (isWorkspaceSubroute(location.pathname)) {
      markWorkspaceSessionEntered();
      setWorkspaceEntered(true);
    }
  }, [location.pathname]);

  const effectiveWorkspaceEntered =
    workspaceEntered || isWorkspaceSubroute(location.pathname) || hasEnteredWorkspaceSession();

  return (
    <>
      <FirstLaunchRedirectHandler workspaceEntered={effectiveWorkspaceEntered} />
      <AppRoutes workspaceEntered={effectiveWorkspaceEntered} />
    </>
  );
};

export function App() {
  const services = getAppContainer();
  return (
    <AppErrorBoundary>
      <AppProvider services={services}>
        <PremiumProvider>
          <LegalConsentProvider>
            <RootRouter />
          </LegalConsentProvider>
        </PremiumProvider>
      </AppProvider>
    </AppErrorBoundary>
  );
}

export default App;
