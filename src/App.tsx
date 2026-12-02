import React, { Suspense, useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { getAppContainer } from './bootstrap/container';
import { evaluatePlatformEligibility } from './domain/eligibility';
import { PlatformEligibilityGate } from './presentation/components/AgeConfirmationGate';
import { AppProvider, useApp } from './presentation/context/AppContext';
import { LegalConsentProvider } from './presentation/context/LegalConsentContext';
import { PremiumProvider } from './presentation/context/PremiumContext';
import { AppShell } from './presentation/layout/AppShell';
import { DashboardPage } from './presentation/pages/DashboardPage';
import { AISetupPage, OnboardingPage, WelcomePage } from './presentation/pages/OnboardingPages';
import { Button, ErrorState, SkeletonBlock } from './presentation/design-system/primitives';
import { lazyWithRecovery } from './presentation/routing/lazyRoute';

// Route-level code splitting for secondary and chart-heavy modules
const AICoachPage = lazyWithRecovery(
  () => import('./presentation/pages/AICoachPage').then((m) => ({ default: m.AICoachPage })),
  'AICoachPage',
);
const DailyPlannerPage = lazyWithRecovery(
  () => import('./presentation/pages/PlannerCalendarPages').then((m) => ({ default: m.DailyPlannerPage })),
  'DailyPlannerPage',
);
const CalendarPage = lazyWithRecovery(
  () => import('./presentation/pages/PlannerCalendarPages').then((m) => ({ default: m.CalendarPage })),
  'CalendarPage',
);
const HabitsPage = lazyWithRecovery(
  () => import('./presentation/pages/HabitsPages').then((m) => ({ default: m.HabitsPage })),
  'HabitsPage',
);
const HabitDetailPage = lazyWithRecovery(
  () => import('./presentation/pages/HabitsPages').then((m) => ({ default: m.HabitDetailPage })),
  'HabitDetailPage',
);
const GoalsPage = lazyWithRecovery(
  () => import('./presentation/pages/GoalsPages').then((m) => ({ default: m.GoalsPage })),
  'GoalsPage',
);
const GoalDetailPage = lazyWithRecovery(
  () => import('./presentation/pages/GoalsPages').then((m) => ({ default: m.GoalDetailPage })),
  'GoalDetailPage',
);
const WorkoutsDashboardPage = lazyWithRecovery(
  () => import('./presentation/pages/WorkoutsPages').then((m) => ({ default: m.WorkoutsDashboardPage })),
  'WorkoutsDashboardPage',
);
const WorkoutLibraryPage = lazyWithRecovery(
  () => import('./presentation/pages/WorkoutsPages').then((m) => ({ default: m.WorkoutLibraryPage })),
  'WorkoutLibraryPage',
);
const WorkoutSessionPage = lazyWithRecovery(
  () => import('./presentation/pages/WorkoutsPages').then((m) => ({ default: m.WorkoutSessionPage })),
  'WorkoutSessionPage',
);
const NutritionJournalPage = lazyWithRecovery(
  () => import('./presentation/pages/NutritionPages').then((m) => ({ default: m.NutritionJournalPage })),
  'NutritionJournalPage',
);
const FoodScannerPage = lazyWithRecovery(
  () => import('./presentation/pages/NutritionPages').then((m) => ({ default: m.FoodScannerPage })),
  'FoodScannerPage',
);
const FocusPage = lazyWithRecovery(
  () => import('./presentation/pages/FocusPage').then((m) => ({ default: m.FocusPage })),
  'FocusPage',
);
const SocialPracticePage = lazyWithRecovery(
  () => import('./presentation/pages/SocialPracticePage').then((m) => ({ default: m.SocialPracticePage })),
  'SocialPracticePage',
);
const WellnessPage = lazyWithRecovery(
  () => import('./presentation/pages/WellbeingPages').then((m) => ({ default: m.WellnessPage })),
  'WellnessPage',
);
const OutfitFeedbackPage = lazyWithRecovery(
  () => import('./presentation/pages/WellbeingPages').then((m) => ({ default: m.OutfitFeedbackPage })),
  'OutfitFeedbackPage',
);
const BreathingPage = lazyWithRecovery(
  () => import('./presentation/pages/WellbeingPages').then((m) => ({ default: m.BreathingPage })),
  'BreathingPage',
);
const ChallengesPage = lazyWithRecovery(
  () => import('./presentation/pages/GamificationPages').then((m) => ({ default: m.ChallengesPage })),
  'ChallengesPage',
);
const AchievementsPage = lazyWithRecovery(
  () => import('./presentation/pages/GamificationPages').then((m) => ({ default: m.AchievementsPage })),
  'AchievementsPage',
);
const AnalyticsPage = lazyWithRecovery(
  () => import('./presentation/pages/AnalyticsReportPages').then((m) => ({ default: m.AnalyticsPage })),
  'AnalyticsPage',
);
const WeeklyReportPage = lazyWithRecovery(
  () => import('./presentation/pages/AnalyticsReportPages').then((m) => ({ default: m.WeeklyReportPage })),
  'WeeklyReportPage',
);
const ProfilePage = lazyWithRecovery(
  () => import('./presentation/pages/WorkspacePages').then((m) => ({ default: m.ProfilePage })),
  'ProfilePage',
);
const SettingsPage = lazyWithRecovery(
  () => import('./presentation/pages/WorkspacePages').then((m) => ({ default: m.SettingsPage })),
  'SettingsPage',
);
const DataManagementPage = lazyWithRecovery(
  () => import('./presentation/pages/WorkspacePages').then((m) => ({ default: m.DataManagementPage })),
  'DataManagementPage',
);
const AboutPage = lazyWithRecovery(
  () => import('./presentation/pages/PublicPages').then((m) => ({ default: m.AboutPage })),
  'AboutPage',
);
const ContactPage = lazyWithRecovery(
  () => import('./presentation/pages/PublicPages').then((m) => ({ default: m.ContactPage })),
  'ContactPage',
);
const PricingPage = lazyWithRecovery(
  () => import('./presentation/pages/PublicPages').then((m) => ({ default: m.PricingPage })),
  'PricingPage',
);
const PrivacyPage = lazyWithRecovery(
  () => import('./presentation/pages/WorkspacePages').then((m) => ({ default: m.PrivacyPage })),
  'PrivacyPage',
);
const LeaderboardPage = lazyWithRecovery(
  () => import('./presentation/pages/LeaderboardPage').then((m) => ({ default: m.LeaderboardPage })),
  'LeaderboardPage',
);
const CommunityPage = lazyWithRecovery(
  () => import('./presentation/pages/CommunityPage').then((m) => ({ default: m.CommunityPage })),
  'CommunityPage',
);
const PolicyCenterPage = lazyWithRecovery(
  () => import('./presentation/pages/LegalPolicyPages').then((m) => ({ default: m.PolicyCenterPage })),
  'PolicyCenterPage',
);
const LegalPolicyDetailPage = lazyWithRecovery(
  () => import('./presentation/pages/LegalPolicyPages').then((m) => ({ default: m.LegalPolicyDetailPage })),
  'LegalPolicyDetailPage',
);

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
            <ErrorState
              title="Vossan AI encountered an unexpected error"
              message={this.state.message}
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

const PageLoader: React.FC = () => (
  <div className="space-y-4 py-4">
    <SkeletonBlock className="h-14 w-2/3" />
    <SkeletonBlock className="h-44 w-full" />
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      <SkeletonBlock className="h-32" />
      <SkeletonBlock className="h-32" />
    </div>
  </div>
);

const FirstLaunchRedirectHandler: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { data } = useApp();

  useEffect(() => {
    if (!data) return;

    // Guide true first-launch users (no existing data, not yet calibrated/paused) to onboarding entry
    const isFreshFirstLaunch =
      !data.profile.onboardingCompleted &&
      !data.calibrationSession?.pausedAt &&
      data.habits.length === 0 &&
      data.goals.length === 0 &&
      data.tasks.length === 0;

    if (isFreshFirstLaunch && location.pathname === '/') {
      navigate('/welcome', { replace: true });
    }
  }, [location.pathname, data, navigate]);

  return null;
};

const RootRouter: React.FC = () => {
  const { data, loading, error, refreshData } = useApp();

  if (loading) {
    return (
      <div className="min-h-screen bg-[var(--surface-canvas)] flex items-center justify-center p-8">
        <div className="w-full max-w-md space-y-3">
          <SkeletonBlock className="h-10 w-40 mx-auto" />
          <SkeletonBlock className="h-24 w-full" />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-[var(--surface-canvas)] flex items-center justify-center p-6">
        <div className="max-w-md w-full">
          <ErrorState title="Could not open local Vossan AI storage" message={error} onRetry={refreshData} />
        </div>
      </div>
    );
  }

  const isFreshFirstLaunch = Boolean(
    data &&
      !data.profile.onboardingCompleted &&
      !data.calibrationSession?.pausedAt &&
      data.habits.length === 0 &&
      data.goals.length === 0 &&
      data.tasks.length === 0,
  );

  const localEligibilityEval = evaluatePlatformEligibility({
    declaration: data?.preferences.platformEligibility,
    feature: 'local_workspace',
  });
  const isPlatformEligibilityDeclared = localEligibilityEval.allowed;

  return (
    <BrowserRouter>
      <FirstLaunchRedirectHandler />
      <Suspense fallback={<PageLoader />}>
        <Routes>
          {/* Standalone Entry, Onboarding & Public Legal Flows */}
          <Route path="/welcome" element={<WelcomePage />} />
          <Route
            path="/onboarding"
            element={
              isPlatformEligibilityDeclared ? (
                <OnboardingPage />
              ) : (
                <PlatformEligibilityGate
                  existingDeclaration={data?.preferences.platformEligibility}
                  existingPolicyVersion={data?.preferences.platformEligibility?.policyVersion ?? data?.preferences.ageConsent?.policyVersion}
                  legacyAgeConsent={data?.preferences.ageConsent}
                />
              )
            }
          />
          <Route path="/about" element={<AboutPage />} />
          <Route path="/contact" element={<ContactPage />} />
          <Route path="/pricing" element={<PricingPage />} />
          <Route path="/legal" element={<PolicyCenterPage />} />
          <Route path="/legal/:slug" element={<LegalPolicyDetailPage />} />

          {/* Main Application Shell */}
          <Route element={<AppShell />}>
            <Route path="/privacy" element={<PrivacyPage />} />
            {!isPlatformEligibilityDeclared ? (
              <Route
                path="*"
                element={
                  isFreshFirstLaunch ? (
                    <Navigate to="/welcome" replace />
                  ) : (
                    <PlatformEligibilityGate
                      existingDeclaration={data?.preferences.platformEligibility}
                      existingPolicyVersion={data?.preferences.platformEligibility?.policyVersion ?? data?.preferences.ageConsent?.policyVersion}
                      legacyAgeConsent={data?.preferences.ageConsent}
                    />
                  )
                }
              />
            ) : (
              <>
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
                <Route path="*" element={<Navigate to="/" replace />} />
              </>
            )}
          </Route>
        </Routes>
      </Suspense>
    </BrowserRouter>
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
