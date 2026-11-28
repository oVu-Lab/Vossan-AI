import React, { Suspense, lazy, useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { getAppContainer } from './bootstrap/container';
import { AppProvider, useApp } from './presentation/context/AppContext';
import { AppShell } from './presentation/layout/AppShell';
import { DashboardPage } from './presentation/pages/DashboardPage';
import { AISetupPage, OnboardingPage, WelcomePage } from './presentation/pages/OnboardingPages';
import { Button, ErrorState, SkeletonBlock } from './presentation/design-system/primitives';

// Route-level code splitting for secondary and chart-heavy modules
const AICoachPage = lazy(() => import('./presentation/pages/AICoachPage').then((m) => ({ default: m.AICoachPage })));
const DailyPlannerPage = lazy(() =>
  import('./presentation/pages/PlannerCalendarPages').then((m) => ({ default: m.DailyPlannerPage })),
);
const CalendarPage = lazy(() =>
  import('./presentation/pages/PlannerCalendarPages').then((m) => ({ default: m.CalendarPage })),
);
const HabitsPage = lazy(() => import('./presentation/pages/HabitsPages').then((m) => ({ default: m.HabitsPage })));
const HabitDetailPage = lazy(() =>
  import('./presentation/pages/HabitsPages').then((m) => ({ default: m.HabitDetailPage })),
);
const GoalsPage = lazy(() => import('./presentation/pages/GoalsPages').then((m) => ({ default: m.GoalsPage })));
const GoalDetailPage = lazy(() =>
  import('./presentation/pages/GoalsPages').then((m) => ({ default: m.GoalDetailPage })),
);
const WorkoutsDashboardPage = lazy(() =>
  import('./presentation/pages/WorkoutsPages').then((m) => ({ default: m.WorkoutsDashboardPage })),
);
const WorkoutLibraryPage = lazy(() =>
  import('./presentation/pages/WorkoutsPages').then((m) => ({ default: m.WorkoutLibraryPage })),
);
const WorkoutSessionPage = lazy(() =>
  import('./presentation/pages/WorkoutsPages').then((m) => ({ default: m.WorkoutSessionPage })),
);
const NutritionJournalPage = lazy(() =>
  import('./presentation/pages/NutritionPages').then((m) => ({ default: m.NutritionJournalPage })),
);
const FoodScannerPage = lazy(() =>
  import('./presentation/pages/NutritionPages').then((m) => ({ default: m.FoodScannerPage })),
);
const FocusPage = lazy(() => import('./presentation/pages/FocusPage').then((m) => ({ default: m.FocusPage })));
const SocialPracticePage = lazy(() =>
  import('./presentation/pages/SocialPracticePage').then((m) => ({ default: m.SocialPracticePage })),
);
const WellnessPage = lazy(() =>
  import('./presentation/pages/WellbeingPages').then((m) => ({ default: m.WellnessPage })),
);
const OutfitFeedbackPage = lazy(() =>
  import('./presentation/pages/WellbeingPages').then((m) => ({ default: m.OutfitFeedbackPage })),
);
const BreathingPage = lazy(() =>
  import('./presentation/pages/WellbeingPages').then((m) => ({ default: m.BreathingPage })),
);
const ChallengesPage = lazy(() =>
  import('./presentation/pages/GamificationPages').then((m) => ({ default: m.ChallengesPage })),
);
const AchievementsPage = lazy(() =>
  import('./presentation/pages/GamificationPages').then((m) => ({ default: m.AchievementsPage })),
);
const AnalyticsPage = lazy(() =>
  import('./presentation/pages/AnalyticsReportPages').then((m) => ({ default: m.AnalyticsPage })),
);
const WeeklyReportPage = lazy(() =>
  import('./presentation/pages/AnalyticsReportPages').then((m) => ({ default: m.WeeklyReportPage })),
);
const ProfilePage = lazy(() =>
  import('./presentation/pages/WorkspacePages').then((m) => ({ default: m.ProfilePage })),
);
const SettingsPage = lazy(() =>
  import('./presentation/pages/WorkspacePages').then((m) => ({ default: m.SettingsPage })),
);
const DataManagementPage = lazy(() =>
  import('./presentation/pages/WorkspacePages').then((m) => ({ default: m.DataManagementPage })),
);
const AboutPage = lazy(() => import('./presentation/pages/WorkspacePages').then((m) => ({ default: m.AboutPage })));
const PrivacyPage = lazy(() =>
  import('./presentation/pages/WorkspacePages').then((m) => ({ default: m.PrivacyPage })),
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
              title="Meridian encountered an unexpected error"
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

const AutostartHandler: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { data, updateProfile } = useApp();

  useEffect(() => {
    if (!data) return;
    const params = new URLSearchParams(location.search);
    if (params.get('autostart') === '1') {
      if (!data.profile.onboardingCompleted) {
        updateProfile({ onboardingCompleted: true }).catch(() => {});
      }
      if (location.pathname === '/welcome' || location.pathname === '/onboarding') {
        navigate('/', { replace: true });
      }
      return;
    }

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
  }, [location.pathname, location.search, data, updateProfile, navigate]);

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
          <ErrorState title="Could not open local Meridian storage" message={error} onRetry={refreshData} />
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

  return (
    <BrowserRouter>
      <AutostartHandler />
      <Suspense fallback={<PageLoader />}>
        <Routes>
          {/* Standalone Entry & Onboarding Flows */}
          <Route path="/welcome" element={<WelcomePage />} />
          <Route path="/onboarding" element={<OnboardingPage />} />

          {/* Main Application Shell */}
          <Route element={<AppShell />}>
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
            <Route path="/about" element={<AboutPage />} />
            <Route path="/privacy" element={<PrivacyPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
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
        <RootRouter />
      </AppProvider>
    </AppErrorBoundary>
  );
}

export default App;
