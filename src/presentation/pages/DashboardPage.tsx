import React, { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpDown,
  BarChart3,
  Calendar,
  CheckCircle2,
  CheckSquare,
  Circle,
  Clock,
  MessageSquare,
  Plus,
  Repeat,
  Shield,
  Sparkles,
  Target,
  Timer,
  Trophy,
} from 'lucide-react';
import { computeAnalyticsRange, getPresetRange } from '../../domain/analytics';
import { addDays, getGreetingForHour, toDateKey } from '../../domain/dates';
import { ACHIEVEMENT_CATALOG } from '../../domain/gamification';
import { calculateGoalProgress } from '../../domain/goals';
import { formatHabitProgressLabel } from '../../domain/habitProgress';
import { computeDashboardGuidance } from '../../domain/nextAction';
import type { DashboardWidgetId } from '../../domain/types';
import { AdSenseSlot } from '../components/AdSenseSlot';
import { DailyAffirmationCard } from '../components/DailyAffirmationCard';
import { HabitProgressControl } from '../components/HabitProgressControl';
import { useApp } from '../context/AppContext';
import { useRegisterContextualUtility } from '../context/ContextualUtilityContext';
import { Button, Dialog, ProgressRing } from '../design-system/primitives';
import {
  ChamferPanel,
  DualXpGauge,
  HexBadge,
  HexReactorDial,
  HudEmptyState,
  HudSkeleton,
  StreakEnergyMeter,
  SegmentedGauge,
  XpLevelRing,
} from '../design-system/hud';
import { HudPanel } from '../design-system/HudPanel';
import { HudChartFrame } from '../design-system/HudChartFrame';
import { summarizeHudChart } from '../design-system/hudChartModel';
import { triggerHudBurst } from '../effects/triggerHudBurst';
import { triggerHudHaptic } from '../effects/triggerHudHaptic';
import { OrbitalSignalSigil } from '../design-system/OrbitalSignalSigil';
import { mapLevelToSigilTier, ORBITAL_SIGIL_SPECS } from '../design-system/orbitalSigilSpec';
import { playInterfaceSound } from '../design-system/sound';
import { useHudIntensity } from '../design-system/useHudIntensity';
import { DASHBOARD_SIZE_SPANS, persistDashboardWidgetSize, reorderDashboardWidgets, resolveDashboardWidgetSize, type DashboardWidgetSize } from './dashboardLayoutModel';
import type { HudPanelStatus } from '../design-system/HudPanel';

const DashboardEditGrid = lazy(() => import('../components/DashboardEditGrid').then((module) => ({ default: module.DashboardEditGrid })));
const DashboardRhythmChart = lazy(() => import('../components/DashboardRhythmChart').then((module) => ({ default: module.DashboardRhythmChart })));
const ScanSweep = lazy(() => import('../effects/ScanSweep').then((module) => ({ default: module.ScanSweep })));
const DashboardParallaxGrid = lazy(() => import('../effects/DashboardParallaxGrid').then((module) => ({ default: module.DashboardParallaxGrid })));
const DataTicks = lazy(() => import('../effects/DataTicks').then((module) => ({ default: module.DataTicks })));

const HudDataTicks: React.FC<{ intensityLevel: 'minimal' | 'standard' | 'max'; paused: boolean }> = (props) =>
  props.intensityLevel === 'minimal' || props.paused
    ? null
    : <Suspense fallback={null}><DataTicks {...props} /></Suspense>;

const MemoizedDashboardPanelContent = React.memo(
  ({ children }: { version: readonly unknown[]; children: React.ReactNode }) => <>{children}</>,
  (previous, next) =>
    previous.version.length === next.version.length &&
    previous.version.every((value, index) => Object.is(value, next.version[index])),
);

const ConditionalDashboardWidgetGrid: React.FC<{
  editing: boolean;
  widgets: DashboardWidgetId[];
  hiddenWidgets: DashboardWidgetId[];
  layout: React.ComponentProps<typeof DashboardEditGrid>['layout'];
  panelVersions: Record<DashboardWidgetId, readonly unknown[]>;
  onReorder: (active: DashboardWidgetId, over: DashboardWidgetId) => void;
  onSizeChange: (widget: DashboardWidgetId, size: DashboardWidgetSize) => void;
  onVisibilityToggle: (widget: DashboardWidgetId) => void;
  intensityLevel: 'minimal' | 'standard' | 'max';
  paused: boolean;
  children: React.ReactNode;
}> = ({ editing, widgets, hiddenWidgets, layout, panelVersions, onReorder, onSizeChange, onVisibilityToggle, intensityLevel, paused, children }) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const childNodes = React.Children.toArray(children);
  const moveTo = (index: number) => {
    const next = Math.max(0, Math.min(childNodes.length - 1, index));
    setActiveIndex(next);
    const parent = scrollRef.current;
    const card = parent?.children[next] as HTMLElement | undefined;
    if (parent && card) parent.scrollTo({ left: card.offsetLeft - parent.offsetLeft, behavior: 'smooth' });
  };
  return editing ? (
    <Suspense fallback={<HudSkeleton className="min-h-40" bootText="ARRANGING DASHBOARD PANELS…" />}>
      <DashboardEditGrid
        widgets={widgets}
        hiddenWidgets={hiddenWidgets}
        layout={layout}
        onReorder={onReorder}
        onSizeChange={onSizeChange}
        onVisibilityToggle={onVisibilityToggle}
      >
        {widgets.map((widget, index) => (
          <MemoizedDashboardPanelContent key={widget} version={panelVersions[widget]}>
            {childNodes[index]}
          </MemoizedDashboardPanelContent>
        ))}
      </DashboardEditGrid>
    </Suspense>
  ) : (
    <>
      <Suspense fallback={<div className="dashboard-widget-grid">{widgets.map((widget) => (
        <div
          key={widget}
          className="dashboard-layout-card"
          style={{ '--dashboard-span': DASHBOARD_SIZE_SPANS[resolveDashboardWidgetSize(layout, widget)] } as React.CSSProperties}
        >
          <HudSkeleton intensityLevel={intensityLevel} className="min-h-40 w-full" bootText={`LOADING ${WIDGET_LABELS[widget].toUpperCase()}…`} />
        </div>
      ))}</div>}>
      <DashboardParallaxGrid
        intensityLevel={intensityLevel}
        paused={paused}
        gridRef={scrollRef}
        onScroll={(event) => {
          const node = event.currentTarget;
          if (node.clientWidth > 768) return;
          const firstCard = node.children[0] as HTMLElement | undefined;
          const step = firstCard ? firstCard.offsetWidth + 16 : node.clientWidth;
          setActiveIndex(Math.max(0, Math.min(childNodes.length - 1, Math.round(node.scrollLeft / step))));
        }}
      >
        {widgets.map((widget, index) => (
          <div
            key={widget}
            className="dashboard-layout-card"
            style={{ '--dashboard-span': DASHBOARD_SIZE_SPANS[resolveDashboardWidgetSize(layout, widget)] } as React.CSSProperties}
          >
            <MemoizedDashboardPanelContent version={panelVersions[widget]}>
              {childNodes[index]}
            </MemoizedDashboardPanelContent>
          </div>
        ))}
      </DashboardParallaxGrid>
      </Suspense>
      {childNodes.length > 1 && (
        <div className="mt-2 flex items-center justify-center gap-2 md:hidden">
          <button type="button" onClick={() => moveTo(activeIndex - 1)} disabled={activeIndex === 0} aria-label="Previous dashboard panel" className="min-h-[44px] min-w-[44px] border border-[var(--border-subtle)] disabled:opacity-40">‹</button>
          <div className="flex items-center gap-1.5" role="group" aria-label="Dashboard panel pages">
            {childNodes.map((_, index) => (
              <button
                key={index}
                type="button"
                onClick={() => moveTo(index)}
                aria-label={`Show dashboard panel ${index + 1} of ${childNodes.length}`}
                aria-current={index === activeIndex ? 'step' : undefined}
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-primary)]"
              >
                <span
                  aria-hidden="true"
                  className={`h-2 w-2 rounded-full ${index === activeIndex ? 'bg-[var(--accent-primary)]' : 'bg-[var(--border-strong)]'}`}
                />
              </button>
            ))}
          </div>
          <button type="button" onClick={() => moveTo(activeIndex + 1)} disabled={activeIndex === childNodes.length - 1} aria-label="Next dashboard panel" className="min-h-[44px] min-w-[44px] border border-[var(--border-subtle)] disabled:opacity-40">›</button>
        </div>
      )}
    </>
  );
};

const WIDGET_LABELS: Record<DashboardWidgetId, string> = {
  priorities: "Today's Top Priorities",
  habits: "Today's Habits Breakdown",
  goals: 'Active Goals & Milestones',
  focus: 'Upcoming Schedule',
  coach: 'AI Coach Insight',
  weekly: '7-Day Rhythm',
  achievements: 'Progression & Shields',
};

const PRIORITY_ACCENTS: Record<string, string> = {
  high: 'var(--signal-coral)',
  medium: 'var(--highlight-primary)',
  low: 'var(--ink-muted)',
};

export const DashboardPage: React.FC = () => {
  const {
    data,
    levelInfo,
    xpSummary,
    ascensionTriggerId,
    logHabitProgress,
    toggleTask,
    updatePreferences,
  } = useApp();
  const navigate = useNavigate();
  const location = useLocation();
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [chartReady, setChartReady] = useState(false);
  const hudIntensity = useHudIntensity(data?.preferences.hudIntensity);
  const [dashboardBoot] = useState(() => {
    if (typeof window === 'undefined') return false;
    try {
      if (window.sessionStorage.getItem('vossan:dashboard-booted')) return false;
      window.sessionStorage.setItem('vossan:dashboard-booted', '1');
      return true;
    } catch {
      return false;
    }
  });
  const [scanSweep, setScanSweep] = useState(false);
  const [xpFlight, setXpFlight] = useState<{ left: number; top: number; x: number; y: number } | null>(null);
  const [taskCheckAnimating, setTaskCheckAnimating] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setChartReady(true), 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!hudIntensity.effects.scanSweep || hudIntensity.paused || typeof window === 'undefined') return;
    try {
      if (window.sessionStorage.getItem('vossan:dashboard-sweep')) return;
      window.sessionStorage.setItem('vossan:dashboard-sweep', '1');
      setScanSweep(true);
    } catch {
      setScanSweep(false);
    }
  }, [hudIntensity.effects.scanSweep, hudIntensity.paused]);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (params.get('customize') !== '1') return;
    setEditMode(true);
    params.delete('customize');
    const search = params.toString();
    navigate({ pathname: location.pathname, search: search ? `?${search}` : '' }, { replace: true });
  }, [location.pathname, location.search, navigate]);

  const liveSigil = mapLevelToSigilTier(levelInfo.level);
  const sigilTheme = ORBITAL_SIGIL_SPECS[liveSigil.tier].theme;

  const today = xpSummary.activeDayId || toDateKey();
  const greeting = getGreetingForHour();

  const guidance = useMemo(() => {
    if (!data) return null;
    const now = new Date();
    return computeDashboardGuidance({
      profile: data.profile,
      habits: data.habits,
      habitLogs: data.habitLogs,
      goals: data.goals,
      milestones: data.milestones,
      tasks: data.tasks,
      calendarEvents: data.calendarEvents,
      focusSessions: data.focusSessions,
      focusSettings: data.focusSettings,
      todayKey: today,
      currentHour: now.getHours(),
      currentMinute: now.getMinutes(),
    });
  }, [data, today]);

  const weekAnalytics = useMemo(() => {
    if (!data) return null;
    const range7 = getPresetRange('7d', today);
    return computeAnalyticsRange(
      {
        habits: data.habits,
        habitLogs: data.habitLogs,
        tasks: data.tasks,
        goals: data.goals,
        milestones: data.milestones,
        focusSessions: data.focusSessions,
        workoutSessions: data.workoutSessions,
        reflections: data.reflections,
        challenges: data.challenges,
      },
      range7.start,
      range7.end,
    );
  }, [data, today]);

  const pendingTasksCount = guidance
    ? Math.max(0, guidance.dailySummary.tasksTotalToday - guidance.dailySummary.tasksCompleted)
    : 0;
  const habitsLeftCount = guidance
    ? Math.max(0, guidance.dailySummary.habitsScheduled - guidance.dailySummary.habitsCompleted)
    : 0;

  const upcomingEvents = useMemo(
    () =>
      data
        ? data.calendarEvents
            .filter((e) => e.date >= today)
            .sort((a, b) => `${a.date}${a.startTime}`.localeCompare(`${b.date}${b.startTime}`))
            .slice(0, 4)
        : [],
    [data, today],
  );

  const unlockedDefs = useMemo(
    () =>
      data
        ? data.userAchievements
            .map((ua) => ({ ua, def: ACHIEVEMENT_CATALOG.find((c) => c.id === ua.id) }))
            .filter(
              (x): x is { ua: (typeof data.userAchievements)[number]; def: (typeof ACHIEVEMENT_CATALOG)[number] } =>
                Boolean(x.def),
            )
            .slice(-3)
            .reverse()
        : [],
    [data],
  );

  const xpToNextRank = Math.max(0, levelInfo.xpForNextLevel - levelInfo.currentXp);

  const dashboardUtilityConfig = useMemo(
    () =>
      data && guidance
        ? {
            id: 'dashboard',
            title: 'Command Deck',
            subtitle: guidance.currentBlock,
            summary: [
              {
                label: 'Tasks Left',
                value: String(pendingTasksCount),
                accent: pendingTasksCount > 0 ? ('amber' as const) : ('emerald' as const),
              },
              {
                label: 'Habits Due',
                value: String(habitsLeftCount),
                accent: habitsLeftCount > 0 ? ('cyan' as const) : ('emerald' as const),
              },
            ],
            groups: [
              {
                id: 'quick-launch',
                title: 'Quick Actions',
                items: [
                  {
                    id: 'dash-focus',
                    kind: 'link' as const,
                    label: 'Start Focus',
                    icon: 'timer' as const,
                    to: '/focus',
                  },
                  {
                    id: 'dash-planner',
                    kind: 'link' as const,
                    label: 'Daily Planner',
                    icon: 'checkSquare' as const,
                    to: '/planner',
                  },
                  {
                    id: 'dash-habits',
                    kind: 'link' as const,
                    label: 'Log Habits',
                    icon: 'repeat' as const,
                    to: '/habits',
                  },
                  {
                    id: 'dash-weekly',
                    kind: 'link' as const,
                    label: 'Weekly Report',
                    icon: 'fileText' as const,
                    to: '/reports/weekly',
                  },
                ],
              },
              {
                id: 'layout-tools',
                title: 'View',
                items: [
                  {
                    id: 'dash-customize',
                    kind: 'action' as const,
                    label: 'Customize Grid',
                    icon: 'sliders' as const,
                    onSelect: () => setEditMode(true),
                  },
                ],
              },
            ],
          }
        : null,
    [data, guidance, pendingTasksCount, habitsLeftCount],
  );
  useRegisterContextualUtility(dashboardUtilityConfig);

  if (!data || !guidance || !weekAnalytics) return null;

  const { primaryAction, dailySummary } = guidance;
  const commitHabitProgress = async (
    habit: (typeof data.habits)[number],
    dateKey: string,
    value: number,
    anchor?: HTMLElement,
  ) => {
    const alreadyCompleted = data.habitLogs.some(
      (log) => log.habitId === habit.id && log.date === dateKey && log.completed,
    );
    await logHabitProgress(habit, dateKey, value);
    if (value < habit.targetValue || alreadyCompleted || hudIntensity.level === 'minimal') return;
    const completesSchedule = dateKey === today && guidance.scheduledHabits.length > 0 &&
      guidance.scheduledHabits.every((scheduled) =>
        scheduled.stats.todayCompleted || scheduled.habit.id === habit.id,
      );
    triggerHudHaptic('success');
    playInterfaceSound(completesSchedule ? 'burst' : 'complete');
    const bounds = anchor?.getBoundingClientRect();
    triggerHudBurst({
      x: bounds ? bounds.left + bounds.width / 2 : window.innerWidth / 2,
      y: bounds ? bounds.top + bounds.height / 2 : window.innerHeight / 3,
      color: habit.color,
      count: completesSchedule ? 72 : 14,
      intensity: hudIntensity.level,
    });
  };
  const hasPausedCalibration = Boolean(
    data.calibrationSession &&
      data.calibrationSession.stage !== 'complete' &&
      (data.calibrationSession.messages.length > 0 || Boolean(data.calibrationSession.pausedAt)),
  );

  const isWidgetVisible = (id: DashboardWidgetId) => !data.preferences.hiddenWidgets.includes(id);
  const tertiaryWidgets: DashboardWidgetId[] = data.preferences.dashboardOrder.filter(
    (id): id is DashboardWidgetId => id !== 'priorities' && isWidgetVisible(id),
  );

  const moveWidget = async (id: DashboardWidgetId, direction: -1 | 1) => {
    const order = [...data.preferences.dashboardOrder];
    const idx = order.indexOf(id);
    const nextIdx = idx + direction;
    if (idx < 0 || nextIdx < 0 || nextIdx >= order.length) return;
    [order[idx], order[nextIdx]] = [order[nextIdx], order[idx]];
    playInterfaceSound('toggle');
    await updatePreferences({ dashboardOrder: order });
  };

  const toggleWidgetVisibility = async (id: DashboardWidgetId) => {
    const hidden = new Set(data.preferences.hiddenWidgets);
    if (hidden.has(id)) hidden.delete(id);
    else hidden.add(id);
    playInterfaceSound('toggle');
    await updatePreferences({ hiddenWidgets: Array.from(hidden) });
  };

  const primaryTask = primaryAction.taskId
    ? data.tasks.find((t) => t.id === primaryAction.taskId)
    : undefined;
  const primaryHabitItem = primaryAction.habitId
    ? guidance.scheduledHabits.find((h) => h.habit.id === primaryAction.habitId)
    : undefined;

  const habitPct =
    dailySummary.habitsScheduled === 0
      ? 0
      : Math.round((dailySummary.habitsCompleted / dailySummary.habitsScheduled) * 100);
  const taskPct =
    dailySummary.tasksTotalToday === 0
      ? 0
      : Math.round((dailySummary.tasksCompleted / dailySummary.tasksTotalToday) * 100);
  const focusPct = Math.min(
    100,
    Math.round((dailySummary.focusMinutesToday / Math.max(15, dailySummary.focusGoalMinutes)) * 100),
  );

  const urgencyAccent =
    primaryAction.urgency === 'high'
      ? 'var(--signal-coral)'
      : primaryAction.urgency === 'medium'
        ? 'var(--accent-primary)'
        : 'var(--signal-emerald)';
  const primaryStatus: HudPanelStatus =
    primaryAction.urgency === 'high' ? 'critical' : primaryAction.urgency === 'medium' ? 'attention' : 'nominal';
  const calibrationRequired =
    data.habits.length === 0 && data.tasks.length === 0 && data.goals.length === 0;
  const streakDays = Array.from({ length: 7 }, (_, index) => {
    const date = addDays(today, index - 6);
    return data.habitLogs.some((log) => log.date === date && log.completed);
  });
  const todayHasCompletedHabit = streakDays[6];
  const panelCommonVersion = [
    editMode,
    data.preferences.dashboardDensity,
    data.preferences.dashboardOrder,
    hudIntensity.level,
    hudIntensity.paused,
    hudIntensity.effects.panelBoot,
    dashboardBoot,
    navigate,
    logHabitProgress,
    toggleTask,
  ];
  const panelVersions: Record<DashboardWidgetId, readonly unknown[]> = {
    priorities: [
      ...panelCommonVersion,
      data.tasks,
      data.calendarEvents,
      data.habits,
      data.habitLogs,
      data.goals,
      data.milestones,
      today,
    ],
    habits: [...panelCommonVersion, data.habits, data.habitLogs, today],
    goals: [...panelCommonVersion, data.goals, data.tasks, data.milestones, today],
    focus: [...panelCommonVersion, data.calendarEvents, today],
    coach: [
      ...panelCommonVersion,
      data.preferences.coachingTone,
      data.habits,
      data.habitLogs,
      data.tasks,
      data.goals,
      data.milestones,
      data.focusSessions,
      data.workoutSessions,
      data.reflections,
      data.challenges,
      today,
    ],
    weekly: [
      ...panelCommonVersion,
      chartReady,
      data.habits,
      data.habitLogs,
      data.tasks,
      data.goals,
      data.milestones,
      data.focusSessions,
      data.workoutSessions,
      data.reflections,
      data.challenges,
      today,
    ],
    achievements: [
      ...panelCommonVersion,
      data.userAchievements,
      data.profile.streakShields,
      levelInfo.level,
      levelInfo.title,
      levelInfo.progressPercent,
      xpSummary.committedXp,
      xpSummary.pendingXp,
      xpSummary.pendingBarPercent,
      xpSummary.hasProvisionalLevelPreview,
      xpSummary.provisionalLevel?.level,
    ],
  };

  const allVisibleWidgets: DashboardWidgetId[] = data.preferences.dashboardOrder.filter(
    (id): id is DashboardWidgetId => isWidgetVisible(id),
  );
  const dashboardWidgets = editMode
    ? data.preferences.dashboardOrder
    : calibrationRequired
      ? ['priorities' as DashboardWidgetId, ...allVisibleWidgets.filter((id) => id !== 'priorities' && id !== 'habits' && id !== 'goals')]
      : allVisibleWidgets;
  void tertiaryWidgets;

  const setWidgetSize = (id: DashboardWidgetId, size: DashboardWidgetSize) => {
    void updatePreferences({
        dashboardLayout: persistDashboardWidgetSize(data.preferences.dashboardLayout, id, size),
    });
  };
  const reorderWidgets = (activeId: DashboardWidgetId, overId: DashboardWidgetId) => {
    const order = reorderDashboardWidgets(data.preferences.dashboardOrder, activeId, overId);
    if (order !== data.preferences.dashboardOrder) void updatePreferences({ dashboardOrder: order });
  };

  return (
    <div className={`space-y-5 ${data.preferences.dashboardDensity === 'compact' ? 'dashboard-density-compact' : ''}`}>
        <header className="flex flex-col gap-3 border-b border-[var(--border-subtle)] pb-4">
          <div className="flex items-center gap-3.5">
            <Link to="/achievements" className="shrink-0" aria-label="View Profile Level Crest and Achievements">
              <OrbitalSignalSigil
                size={48}
              tier={liveSigil.tier}
              subTier={liveSigil.subTier}
              progressPercent={levelInfo.progressPercent}
              ascensionTriggerId={ascensionTriggerId}
            />
          </Link>
          <div className="min-w-0">
            <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">
              {new Date().toLocaleDateString('en-US', { weekday: 'short', day: '2-digit', month: 'short' }).toUpperCase()}
              {' · '}{guidance.currentBlock} BLOCK · {levelInfo.title.toUpperCase()} LV {String(levelInfo.level).padStart(2, '0')}
              <span className={`hidden xl:inline sigil-tier-${liveSigil.tier} text-[var(--ink-muted)]`}> · {sigilTheme.family}</span>
            </p>
            <h1 className="mt-0.5 truncate font-display text-2xl font-bold tracking-tight leading-tight text-[var(--ink-primary)] sm:text-3xl">
              {greeting}, {data.profile.displayName}
            </h1>
          </div>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <Link
            to="/achievements"
            data-testid="dashboard-xp-header"
            className="inline-flex min-h-[44px] w-fit items-center gap-2 border border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-2.5 py-1 hover:border-[var(--border-strong)] transition-colors"
          >
            <XpLevelRing displayedXp={xpSummary.displayedXp} pendingXp={xpSummary.pendingXp} pendingPercent={xpSummary.pendingBarPercent} levelInfo={levelInfo} />
            <span className="font-mono text-xs font-semibold tabular-nums text-[var(--ink-primary)]">
              {xpSummary.displayedXp} XP
            </span>
            {xpSummary.pendingXp > 0 && (
              <span className="font-mono text-[11px] tabular-nums text-[var(--highlight-primary)]">
                +{xpSummary.pendingXp}
              </span>
            )}
            <span className="hidden md:inline text-[11px] text-[var(--ink-muted)] tabular-nums">
              · {xpToNextRank} to LV {levelInfo.level + 1}
            </span>
          </Link>
          <div className="grid grid-cols-3 gap-1.5 sm:flex sm:items-center sm:gap-2">
            <Button className="min-h-[44px] justify-center" size="sm" variant="secondary" onClick={() => navigate('/planner')}>
              <Plus className="w-3.5 h-3.5" />Task
            </Button>
            <Button className="min-h-[44px] justify-center" size="sm" variant="secondary" onClick={() => navigate('/focus')}>
              <Timer className="w-3.5 h-3.5" />Focus
            </Button>
            <Button className="min-h-[44px] justify-center" size="sm" variant={editMode ? 'primary' : 'ghost'} onClick={() => setEditMode((editing) => !editing)}>
              <ArrowUpDown className="w-3.5 h-3.5" />Edit layout
            </Button>
          </div>
          <div className="flex min-h-[40px] items-center gap-2 sm:ml-auto">
            <span className="font-mono text-[11px] uppercase text-[var(--ink-muted)]">Density</span>
            {(['comfortable', 'compact'] as const).map((density) => (
              <button
                key={density}
                type="button"
                aria-pressed={(data.preferences.dashboardDensity ?? 'comfortable') === density}
                onClick={() => void updatePreferences({ dashboardDensity: density })}
                className="min-h-[44px] border border-[var(--border-subtle)] px-2 font-mono text-[11px] aria-pressed:border-[var(--accent-primary)] aria-pressed:text-[var(--accent-primary)] sm:min-h-[36px]"
              >
                {density === 'comfortable' ? 'Comfortable' : 'Compact'}
              </button>
            ))}
            {editMode && (
              <Button size="sm" variant="ghost" onClick={() => setCustomizeOpen(true)}>Classic customize</Button>
            )}
          </div>
        </div>
      </header>

      {/* Paused Calibration Resume Banner */}
      {hasPausedCalibration && (
        <ChamferPanel
          variant="quiet"
          chamfer="sm"
          accentTop
          className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 min-w-0">
            <p className="font-display text-sm font-semibold text-[var(--ink-primary)]">
              Resume AI Personal Calibration
            </p>
            <p className="text-xs text-[var(--ink-secondary)]">
              Your interview progress is saved locally.
            </p>
          </div>
          <Button size="sm" variant="secondary" onClick={() => navigate('/onboarding')} className="shrink-0">
            <Sparkles className="w-3.5 h-3.5" />
            Resume
          </Button>
        </ChamferPanel>
      )}

      {/* ================================================================== */}
      {/* FOCAL HERO ROW: Signature Next Action Stage (7) + Momentum Dial (5)*/}
      {/* ================================================================== */}
      <section aria-label="Today's focus and daily progress" className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Hero Anchor: Recommended Next Action */}
        <HudPanel
          code="PRI-01"
          title="PRIMARY OBJECTIVE"
          subtitle={primaryAction.contextTag}
          telemetry={<HudDataTicks intensityLevel={hudIntensity.level} paused={hudIntensity.paused} />}
          status={primaryStatus}
          boot={hudIntensity.effects.panelBoot && dashboardBoot && !hudIntensity.paused}
          bootIndex={0}
          compact={data.preferences.dashboardDensity === 'compact'}
          editing={editMode}
          className="lg:col-span-7 min-w-0 flex flex-col justify-between gap-5"
          testId="dashboard-next-action"
        >
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span
                className="inline-flex items-center gap-2 text-xs font-semibold tracking-wide"
                style={{ color: urgencyAccent }}
              >
                <span
                  className="w-2 h-2 inline-block shrink-0"
                  style={{ backgroundColor: urgencyAccent }}
                  aria-hidden="true"
                />
                Recommended Next Step · {primaryAction.contextTag}
              </span>
              {(primaryAction.estimatedLabel || primaryAction.progressLabel) && (
                <span className="font-mono text-xs tabular-nums text-[var(--ink-secondary)] shrink-0">
                  {primaryAction.progressLabel ?? primaryAction.estimatedLabel}
                </span>
              )}
            </div>
            {primaryAction.estimatedLabel && (
              <div aria-label={`Estimated time ${primaryAction.estimatedLabel}`} className="h-1 w-full overflow-hidden bg-[var(--surface-subtle)]">
                <div className="h-full w-full bg-[var(--accent-primary)] opacity-75" />
              </div>
            )}

            <div className="space-y-1.5">
              <h2 className="font-display text-lg sm:text-xl font-bold tracking-tight text-[var(--ink-primary)] leading-snug">
                {primaryAction.title}
              </h2>
              <p className="text-[13px] text-[var(--ink-secondary)] leading-relaxed max-w-2xl">
                {primaryAction.whyItMatters}
              </p>
            </div>
          </div>

          <div className="pt-4 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-3">
            {primaryTask ? (
              <div className="flex flex-wrap items-center gap-2 w-full">
                <Button
                  size="md"
                  onClick={(event) => {
                    playInterfaceSound('complete');
                    if (!primaryTask.completed && hudIntensity.level !== 'minimal') {
                      const source = event.currentTarget.getBoundingClientRect();
                      const target = document.querySelector<HTMLElement>('[data-testid="sidebar-xp-card"]')?.getBoundingClientRect();
                      if (target) {
                        setXpFlight({ left: source.left, top: source.top, x: target.left - source.left, y: target.top - source.top });
                        window.setTimeout(() => setXpFlight(null), 520);
                      }
                    }
                    if (!primaryTask.completed) {
                      setTaskCheckAnimating(true);
                      window.setTimeout(() => setTaskCheckAnimating(false), 520);
                    }
                    void toggleTask(primaryTask);
                  }}
                >
                  <CheckCircle2 className={`w-4 h-4 ${taskCheckAnimating ? 'hud-complete-check' : ''}`} />
                  {primaryAction.ctaLabel}
                </Button>
                <Button size="md" variant="secondary" onClick={() => navigate('/focus')}>
                  <Timer className="w-4 h-4" />
                  Focus {primaryTask.estimatedMinutes}m
                </Button>
                <Link
                  to="/planner"
                  className="text-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--accent-primary)] ml-auto inline-flex items-center gap-1"
                >
                  Open Planner <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            ) : primaryHabitItem ? (
              <HabitProgressControl
                habit={primaryHabitItem.habit}
                currentValue={primaryHabitItem.stats.todayValue}
                completed={primaryHabitItem.stats.todayCompleted}
                onCommitValue={(val) => commitHabitProgress(primaryHabitItem.habit, today, val)}
                variant="compact"
              />
            ) : primaryAction.kind === 'start_setup' ? (
              <div className="flex flex-wrap items-center gap-2.5">
                <Button size="md" onClick={() => navigate('/onboarding')}>
                  <Sparkles className="w-4 h-4" />
                  Start Calibration
                </Button>
                <Button size="md" variant="secondary" onClick={() => navigate('/habits')}>
                  <Plus className="w-4 h-4" />
                  Add First Habit
                </Button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2.5">
                <Button size="md" onClick={() => navigate(primaryAction.route)}>
                  {primaryAction.ctaLabel}
                  <ArrowRight className="w-4 h-4" />
                </Button>
                {primaryAction.kind === 'all_clear' && (
                  <Button size="md" variant="secondary" onClick={() => navigate('/planner')}>
                    Plan Tomorrow
                  </Button>
                )}
              </div>
            )}
          </div>
        </HudPanel>
        {xpFlight && (
          <span
            aria-hidden="true"
            className="hud-xp-flight"
            style={{
              left: xpFlight.left,
              top: xpFlight.top,
              '--xp-flight-x': `${xpFlight.x}px`,
              '--xp-flight-y': `${xpFlight.y}px`,
            } as React.CSSProperties}
          >
            +10 XP
          </span>
        )}

        {/* Daily Momentum Reactor + Clean Hairline-Divided Pillar Readout */}
        <HudPanel
          code="DC-00"
          title="DAILY CORE"
          telemetry={<HudDataTicks intensityLevel={hudIntensity.level} paused={hudIntensity.paused} />}
          boot={hudIntensity.effects.panelBoot && dashboardBoot && !hudIntensity.paused}
          bootIndex={1}
          compact={data.preferences.dashboardDensity === 'compact'}
          editing={editMode}
          className="dashboard-daily-core-panel lg:col-span-5 min-w-0 flex flex-col justify-center overflow-hidden"
        >
          <div className="flex flex-row items-center gap-3 h-full min-w-0">
            <div className="shrink-0">
              <HexReactorDial
                size="md"
                showLegend={false}
                habitPct={habitPct}
                taskPct={taskPct}
                focusPct={focusPct}
                overallPct={dailySummary.overallProgressPercent}
                goalsPct={dailySummary.averageGoalProgress}
                calibrationRequired={calibrationRequired}
                intensityLevel={hudIntensity.level}
                paused={hudIntensity.paused}
                ariaLabel={`Daily progress ${dailySummary.overallProgressPercent}%: habits ${dailySummary.habitsCompleted} of ${dailySummary.habitsScheduled}, tasks ${dailySummary.tasksCompleted} of ${dailySummary.tasksTotalToday}, focus ${dailySummary.focusMinutesToday} of ${dailySummary.focusGoalMinutes} minutes`}
              />
            </div>

            {!calibrationRequired && (
            <div className="flex-1 w-full min-w-0 hud-row-list">
              <Link
                to="/habits"
                className="flex flex-col gap-1.5 py-2 first:pt-0 last:pb-0 group transition-colors"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 text-[var(--ink-secondary)] group-hover:text-[var(--ink-primary)] transition-colors">
                    <Repeat className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0" />
                    Habits
                  </span>
                  <span className="font-mono font-semibold tabular-nums text-[var(--ink-primary)]">
                    {dailySummary.habitsCompleted}/{dailySummary.habitsScheduled}
                    <span className="text-[var(--ink-muted)] font-normal ml-1.5">{habitPct}%</span>
                  </span>
                </div>
                <SegmentedGauge percent={habitPct} segments={10} height={3} label={`Habits ${habitPct}%`} />
              </Link>

              <Link
                to="/planner"
                className="flex flex-col gap-1.5 py-2 first:pt-0 last:pb-0 group transition-colors"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 text-[var(--ink-secondary)] group-hover:text-[var(--ink-primary)] transition-colors">
                    <CheckSquare className="w-3.5 h-3.5 text-[var(--highlight-primary)] shrink-0" />
                    Tasks
                  </span>
                  <span className="font-mono font-semibold tabular-nums text-[var(--ink-primary)]">
                    {dailySummary.tasksCompleted}/{dailySummary.tasksTotalToday}
                    <span className="text-[var(--ink-muted)] font-normal ml-1.5">{taskPct}%</span>
                  </span>
                </div>
                <SegmentedGauge
                  percent={taskPct}
                  segments={10}
                  height={3}
                  color="var(--highlight-primary)"
                  label={`Tasks ${taskPct}%`}
                />
              </Link>

              <Link
                to="/focus"
                className="flex flex-col gap-1.5 py-2 first:pt-0 last:pb-0 group transition-colors"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 text-[var(--ink-secondary)] group-hover:text-[var(--ink-primary)] transition-colors">
                    <Timer className="w-3.5 h-3.5 text-[var(--signal-emerald)] shrink-0" />
                    Focus
                  </span>
                  <span className="font-mono font-semibold tabular-nums text-[var(--ink-primary)]">
                    {dailySummary.focusMinutesToday}/{dailySummary.focusGoalMinutes}m
                    <span className="text-[var(--ink-muted)] font-normal ml-1.5">{focusPct}%</span>
                  </span>
                </div>
                <SegmentedGauge
                  percent={focusPct}
                  segments={10}
                  height={3}
                  color="var(--signal-emerald)"
                  label={`Focus ${focusPct}%`}
                />
              </Link>

              <Link
                to="/goals"
                className="flex flex-col gap-1.5 py-2 first:pt-0 last:pb-0 group transition-colors"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 text-[var(--ink-secondary)] group-hover:text-[var(--ink-primary)] transition-colors">
                    <Target className="w-3.5 h-3.5 text-[var(--signal-cobalt)] shrink-0" />
                    Goals
                  </span>
                  <span className="font-mono font-semibold tabular-nums text-[var(--ink-primary)]">
                    {dailySummary.activeGoalsCount} active
                    <span className="text-[var(--ink-muted)] font-normal ml-1.5">{dailySummary.averageGoalProgress}%</span>
                  </span>
                </div>
                <SegmentedGauge
                  percent={dailySummary.averageGoalProgress}
                  segments={10}
                  height={3}
                  color="var(--signal-cobalt)"
                  label={`Goals ${dailySummary.averageGoalProgress}%`}
                />
              </Link>
            </div>
            )}
          </div>
        </HudPanel>
      </section>

      {/* ================================================================== */}
      {/* CALM SUPPORTING BENTO GRID (Zero competing primary CTAs)           */}
      {/* ================================================================== */}
      {(allVisibleWidgets.length > 0 || editMode || calibrationRequired) && (
        <section aria-label="Workspace modules" className="relative overflow-hidden">
          {scanSweep && hudIntensity.effects.scanSweep && !hudIntensity.paused && <Suspense fallback={null}><ScanSweep /></Suspense>}
          <ConditionalDashboardWidgetGrid
            editing={editMode}
            widgets={dashboardWidgets}
            hiddenWidgets={data.preferences.hiddenWidgets}
            layout={data.preferences.dashboardLayout}
            intensityLevel={hudIntensity.level}
            paused={hudIntensity.paused || editMode}
            panelVersions={panelVersions}
            onReorder={reorderWidgets}
            onSizeChange={setWidgetSize}
            onVisibilityToggle={toggleWidgetVisibility}
          >
          {dashboardWidgets.map((widgetId) => {
            if (widgetId === 'priorities') {
              if (calibrationRequired && !editMode) {
                return (
                  <HudPanel
                    key="initialize-systems"
                    code="INIT-00"
                    title="INITIALIZE YOUR SYSTEMS"
                    subtitle="Three steps to bring your daily core online"
                    status="attention"
                    telemetry={<HudDataTicks intensityLevel={hudIntensity.level} paused={hudIntensity.paused} />}
                    boot={hudIntensity.effects.panelBoot && dashboardBoot && !hudIntensity.paused}
                    className="min-w-0"
                  >
                    <ol className="space-y-2">
                      {[
                        ['/onboarding', 'Calibrate your workspace'],
                        ['/habits', 'Add your first habit'],
                        ['/goals', 'Set a goal'],
                      ].map(([to, label], index) => (
                        <li key={to}>
                          <Link to={to} className="flex min-h-[44px] items-center gap-3 border border-[var(--border-subtle)] px-3 text-[13px] text-[var(--ink-primary)] hover:border-[var(--accent-primary)]">
                            <span className="font-mono text-[11px] text-[var(--accent-primary)]">0{index + 1}</span>
                            <span>{label}</span>
                            <ArrowRight className="ml-auto h-3.5 w-3.5 text-[var(--accent-primary)]" />
                          </Link>
                        </li>
                      ))}
                    </ol>
                  </HudPanel>
                );
              }
              return (
                <HudPanel
                  key={widgetId}
                  code="PRI-01"
                  title="TOP PRIORITIES"
                  subtitle={dailySummary.overdueTasksCount > 0
                    ? `${dailySummary.overdueTasksCount} overdue · ${dailySummary.tasksCompleted}/${dailySummary.tasksTotalToday} tasks`
                    : `${dailySummary.tasksCompleted}/${dailySummary.tasksTotalToday} tasks · ${dailySummary.habitsCompleted}/${dailySummary.habitsScheduled} habits`}
                  telemetry={<HudDataTicks intensityLevel={hudIntensity.level} paused={hudIntensity.paused} />}
                  status={dailySummary.overdueTasksCount > 0 ? 'attention' : 'nominal'}
                  actions={<Link to="/planner" className="min-h-[44px] sm:min-h-[36px] inline-flex items-center gap-1 text-xs font-medium text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline">Planner <ArrowRight className="w-3 h-3" /></Link>}
                  boot={hudIntensity.effects.panelBoot && dashboardBoot && !hudIntensity.paused}
                  bootIndex={data.preferences.dashboardOrder.indexOf(widgetId) + 2}
                  compact={data.preferences.dashboardDensity === 'compact'}
                  editing={editMode}
                  className="min-w-0 flex flex-col"
                >

                  {guidance.topTodayItems.length === 0 ? (
                    <HudEmptyState
                      code="PRI-01"
                      title="Nothing queued yet"
                      description="Your priority queue is clear."
                      action={
                        <Button size="sm" variant="secondary" onClick={() => navigate('/planner')}>
                          Plan Today
                        </Button>
                      }
                    />
                  ) : (
                    <ul className="hud-row-list max-h-[210px] overflow-y-auto overscroll-contain -mx-1 px-1">
                      {guidance.topTodayItems.map((item) => {
                        if (item.task) {
                          const task = item.task;
                          const isOverdue = item.kind === 'overdue_task';
                          return (
                            <li key={item.id} className="py-2 first:pt-0 last:pb-0">
                              <button
                                type="button"
                                onClick={() => toggleTask(task)}
                                aria-label={`${task.completed ? 'Mark incomplete' : 'Complete'} ${task.title}`}
                                className="flex items-center gap-2.5 text-left min-w-0 w-full cursor-pointer py-0.5 hover:text-[var(--accent-primary)] transition-colors"
                              >
                                {task.completed ? (
                                  <CheckCircle2 className="w-4 h-4 text-[var(--signal-emerald)] shrink-0" />
                                ) : isOverdue ? (
                                  <AlertTriangle className="w-4 h-4 text-[var(--signal-coral)] shrink-0" />
                                ) : (
                                  <Circle
                                    className="w-4 h-4 shrink-0"
                                    style={{ color: PRIORITY_ACCENTS[task.priority] ?? 'var(--ink-muted)' }}
                                  />
                                )}
                                <span
                                  className={`text-[13px] font-medium truncate flex-1 ${
                                    task.completed ? 'line-through text-[var(--ink-muted)]' : 'text-[var(--ink-primary)]'
                                  }`}
                                >
                                  {task.title}
                                </span>
                                <span className="text-[11px] font-mono text-[var(--ink-muted)] shrink-0 hidden sm:inline">
                                  {item.subtitle}
                                </span>
                              </button>
                            </li>
                          );
                        }

                        if (item.habitItem) {
                          const hItem = item.habitItem;
                          return (
                            <li key={item.id} className="py-2.5 first:pt-0 last:pb-0 space-y-1.5">
                              <div className="flex items-center justify-between gap-2">
                                <Link
                                  to={`/habits/${hItem.habit.id}`}
                                  className="text-[13px] font-medium text-[var(--ink-primary)] hover:text-[var(--accent-primary)] truncate"
                                >
                                  {hItem.habit.name}
                                </Link>
                                <span className="font-mono text-[11px] tabular-nums text-[var(--ink-muted)] shrink-0">
                                  {formatHabitProgressLabel(
                                    hItem.stats.todayValue,
                                    hItem.habit.targetValue,
                                    hItem.habit.unit,
                                  )}
                                </span>
                              </div>
                              <HabitProgressControl
                                habit={hItem.habit}
                                currentValue={hItem.stats.todayValue}
                                completed={hItem.stats.todayCompleted}
                                onCommitValue={(val) => commitHabitProgress(hItem.habit, today, val)}
                                variant="compact"
                              />
                            </li>
                          );
                        }

                        return null;
                      })}
                    </ul>
                  )}
                </HudPanel>
              );
            }

            if (widgetId === 'habits') {
              const longestStreak = Math.max(0, ...guidance.scheduledHabits.map((item) => item.stats.currentStreak));
              return (
                <HudPanel
                  key={widgetId}
                  code="HAB-02"
                  title="TODAY'S HABITS"
                  subtitle={`${dailySummary.habitsCompleted}/${dailySummary.habitsScheduled} completed`}
                  telemetry={<div className="flex items-center gap-2"><HudDataTicks intensityLevel={hudIntensity.level} paused={hudIntensity.paused} /><StreakEnergyMeter streakLength={longestStreak} last7Days={streakDays} todayMet={todayHasCompletedHabit} /></div>}
                  actions={<Link to="/habits" className="min-h-[44px] sm:min-h-[36px] inline-flex items-center gap-1 text-xs font-medium text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline">All <ArrowRight className="w-3 h-3" /></Link>}
                  boot={hudIntensity.effects.panelBoot && dashboardBoot && !hudIntensity.paused}
                  bootIndex={data.preferences.dashboardOrder.indexOf(widgetId) + 2}
                  compact={data.preferences.dashboardDensity === 'compact'}
                  editing={editMode}
                  className="min-w-0 flex flex-col"
                >
                  {guidance.scheduledHabits.length === 0 ? (
                    <HudEmptyState
                      code="HAB-02"
                      title="No habits today"
                      description="No scheduled habits need attention today."
                      action={
                        <Button size="sm" variant="secondary" onClick={() => navigate('/habits')}>
                          Create Habit
                        </Button>
                      }
                    />
                  ) : (
                    <ul className="hud-row-list max-h-[210px] overflow-y-auto overscroll-contain -mx-1 px-1">
                      {guidance.scheduledHabits.slice(0, 5).map((item) => (
                        <li key={item.habit.id} className="py-2.5 first:pt-0 last:pb-0 space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0 flex items-baseline gap-2">
                              <Link
                                to={`/habits/${item.habit.id}`}
                                className="text-[13px] font-medium text-[var(--ink-primary)] hover:text-[var(--accent-primary)] truncate"
                              >
                                {item.habit.name}
                              </Link>
                              <span className="text-[11px] font-mono tabular-nums text-[var(--ink-muted)] shrink-0">
                                {item.stats.currentStreak}{item.stats.streakUnit === 'weeks' ? 'w' : 'd'}
                              </span>
                            </div>
                            <ProgressRing percent={item.percent} size={26} strokeWidth={2.5} color={item.habit.color} />
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              aria-label={`${item.stats.todayCompleted ? 'Mark incomplete' : 'Complete'} ${item.habit.name}`}
                              aria-pressed={item.stats.todayCompleted}
                              onClick={async (event) => {
                                const completing = !item.stats.todayCompleted;
                                await commitHabitProgress(
                                  item.habit,
                                  today,
                                  completing ? item.habit.targetValue : 0,
                                  event.currentTarget,
                                );
                              }}
                              className={`min-h-[44px] min-w-[44px] border px-2 font-mono text-[11px] uppercase transition-[background-color,box-shadow] ${item.stats.todayCompleted ? 'border-[var(--signal-emerald)] bg-[var(--signal-emerald)]/20 shadow-[0_0_10px_var(--signal-emerald)]' : 'border-[var(--border-subtle)]'}`}
                            >
                              {item.stats.todayCompleted ? 'Logged' : 'Log'}
                            </button>
                            <HabitProgressControl
                              habit={item.habit}
                              currentValue={item.stats.todayValue}
                              completed={item.stats.todayCompleted}
                              onCommitValue={(val) => commitHabitProgress(item.habit, today, val)}
                              variant="compact"
                            />
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                  <div className="mt-2 border-t border-[var(--border-subtle)] pt-2">
                    <p className="mb-1 font-mono text-[11px] uppercase tracking-wide text-[var(--ink-muted)]">
                      5-week signal · {data.habitLogs.filter((log) => log.completed && log.date >= addDays(today, -34)).length} completions
                    </p>
                    <div role="img" aria-label="Five-week habit completion summary" className="grid grid-cols-7 gap-1">
                      {Array.from({ length: 35 }, (_, index) => {
                        const date = addDays(today, index - 34);
                        const count = data.habitLogs.filter((log) => log.date === date && log.completed).length;
                        return (
                          <span
                            key={date}
                            title={`${date}: ${count} habits completed`}
                            className="h-2.5 border border-[var(--border-subtle)]"
                            style={{ backgroundColor: count ? 'var(--accent-primary)' : 'var(--surface-subtle)', opacity: count ? Math.min(1, 0.35 + count * 0.2) : 1 }}
                          />
                        );
                      })}
                    </div>
                  </div>
                </HudPanel>
              );
            }

            if (widgetId === 'goals') {
              return (
                <HudPanel
                  key={widgetId}
                  code="GOL-03"
                  title="ACTIVE GOALS"
                  subtitle={`${guidance.activeGoals.length} active`}
                  telemetry={<HudDataTicks intensityLevel={hudIntensity.level} paused={hudIntensity.paused} />}
                  actions={<Link to="/goals" className="min-h-[44px] sm:min-h-[36px] inline-flex items-center gap-1 text-xs font-medium text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline">Manage <ArrowRight className="w-3 h-3" /></Link>}
                  boot={hudIntensity.effects.panelBoot && dashboardBoot && !hudIntensity.paused}
                  bootIndex={data.preferences.dashboardOrder.indexOf(widgetId) + 2}
                  compact={data.preferences.dashboardDensity === 'compact'}
                  editing={editMode}
                  className="min-w-0 flex flex-col"
                >
                  {guidance.activeGoals.length === 0 ? (
                    <HudEmptyState
                      code="GOL-03"
                      title="No active goals"
                      description="Add a goal to define your next mission."
                      action={
                        <Button size="sm" variant="secondary" onClick={() => navigate('/goals')}>
                          Add Goal
                        </Button>
                      }
                    />
                  ) : (
                    <div className="hud-row-list max-h-[210px] overflow-y-auto overscroll-contain -mx-1 px-1">
                      {guidance.activeGoals.slice(0, 4).map(({ goal, nextMilestone }) => {
                        const prog = calculateGoalProgress(goal, data.milestones, data.tasks, today);
                        const daysLabel = prog.isOverdue
                          ? `T+${Math.abs(prog.daysRemaining)} DAYS OVERDUE`
                          : `T-${prog.daysRemaining} DAYS`;
                        return (
                          <Link
                            key={goal.id}
                            to={`/goals/${goal.id}`}
                            className="block py-2.5 first:pt-0 last:pb-0 group space-y-1.5"
                          >
                            <div className="flex items-baseline justify-between gap-2">
                              <p className="text-[13px] font-semibold text-[var(--ink-primary)] group-hover:text-[var(--accent-primary)] transition-colors truncate">
                                {goal.title}
                              </p>
                              <span className="font-mono text-xs tabular-nums text-[var(--accent-strong)] dark:text-[var(--accent-primary)] shrink-0">
                                {prog.percentComplete}%
                              </span>
                            </div>
                            <SegmentedGauge
                              percent={prog.percentComplete}
                              segments={12}
                              height={3}
                              label={`${goal.title} progress`}
                            />
                            <p className="flex items-center gap-1.5 font-mono text-[11px] uppercase text-[var(--ink-secondary)] truncate">
                              {prog.isOverdue && <><span aria-hidden="true" className="h-2 w-2 shrink-0 bg-[var(--highlight-primary)]" /><strong className="text-[var(--highlight-primary)]">OVERDUE</strong> · </>}
                              <span>{daysLabel}</span>
                            </p>
                            <p className="text-[12px] text-[var(--ink-muted)] truncate">
                              {nextMilestone ? <>NEXT WAYPOINT · {nextMilestone.title}</> : `${prog.completedMilestones}/${prog.totalMilestones} milestones complete`}
                            </p>
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </HudPanel>
              );
            }

            if (widgetId === 'focus') {
              return (
                <HudPanel
                  key={widgetId}
                  code="FOC-04"
                  title="SCHEDULE"
                  subtitle={`${upcomingEvents.length} upcoming`}
                  telemetry={<HudDataTicks intensityLevel={hudIntensity.level} paused={hudIntensity.paused} />}
                  actions={<Link to="/calendar" className="min-h-[44px] sm:min-h-[36px] inline-flex items-center gap-1 text-xs font-medium text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline"><Calendar className="w-3.5 h-3.5" />Calendar</Link>}
                  boot={hudIntensity.effects.panelBoot && dashboardBoot && !hudIntensity.paused}
                  bootIndex={data.preferences.dashboardOrder.indexOf(widgetId) + 2}
                  compact={data.preferences.dashboardDensity === 'compact'}
                  editing={editMode}
                  className="min-w-0 flex flex-col justify-between gap-3"
                >
                  <div className="flex-1 flex flex-col">
                    {upcomingEvents.length === 0 ? (
                      <HudEmptyState
                        code="FOC-04"
                        title="No scheduled events"
                        description="Your calendar is clear for now."
                        action={
                          <Button size="sm" variant="secondary" onClick={() => navigate('/calendar')}>
                            Open Calendar
                          </Button>
                        }
                      />
                    ) : (
                      <ul className="hud-row-list">
                        {upcomingEvents.slice(0, 3).map((ev) => (
                          <li key={ev.id} className="py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-2 text-xs">
                            <span className="font-medium text-[var(--ink-primary)] truncate">{ev.title}</span>
                            <span className="font-mono tabular-nums text-[var(--ink-muted)] shrink-0">
                              {ev.date === today ? `${ev.startTime}` : ev.date.slice(5)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <div className="flex items-center gap-2 pt-3 border-t border-[var(--border-subtle)]">
                    <Button size="sm" variant="secondary" onClick={() => navigate('/focus')}>
                      <Clock className="w-3.5 h-3.5" />
                      Launch Focus
                    </Button>
                    <Link
                      to="/analytics"
                      className="ml-auto inline-flex items-center gap-1 text-xs font-medium text-[var(--ink-muted)] hover:text-[var(--accent-primary)]"
                    >
                      <BarChart3 className="w-3.5 h-3.5" />
                      Analytics
                    </Link>
                  </div>
                </HudPanel>
              );
            }

            if (widgetId === 'weekly') {
              return (
                <HudPanel
                  key={widgetId}
                  code="RHY-06"
                  title="RHYTHM OVERVIEW"
                  subtitle={`${weekAnalytics.avgHabitConsistency}% average consistency`}
                  telemetry={<HudDataTicks intensityLevel={hudIntensity.level} paused={hudIntensity.paused} />}
                  actions={<Link to="/analytics" className="min-h-[44px] sm:min-h-[36px] inline-flex items-center text-xs font-medium text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline">Analytics</Link>}
                  boot={hudIntensity.effects.panelBoot && dashboardBoot && !hudIntensity.paused}
                  bootIndex={data.preferences.dashboardOrder.indexOf(widgetId) + 2}
                  compact={data.preferences.dashboardDensity === 'compact'}
                  editing={editMode}
                  className="min-w-0 flex flex-col"
                >
                  <HudChartFrame
                    title="7-Day Rhythm"
                    summary={summarizeHudChart(weekAnalytics.dailySeries, '7-day')}
                    columns={[
                      { key: 'label', label: 'Day' },
                      { key: 'habitRate', label: 'Habit rate' },
                      { key: 'focusMinutes', label: 'Focus minutes' },
                    ]}
                    rows={weekAnalytics.dailySeries.map((point) => ({
                      label: point.label,
                      habitRate: `${point.habitRate}%`,
                      focusMinutes: point.focusMinutes,
                    }))}
                    height="h-[156px]"
                  >
                    {chartReady ? (
                      <Suspense fallback={<div className="h-full w-full animate-pulse border border-[var(--border-subtle)] bg-[var(--surface-subtle)]" aria-label="Loading rhythm chart" />}>
                        <DashboardRhythmChart data={weekAnalytics.dailySeries} intensity={hudIntensity.level} />
                      </Suspense>
                    ) : (
                      <HudSkeleton
                        intensityLevel={hudIntensity.level}
                        className="h-48 w-full"
                        bootText="RENDERING RHYTHM DATA…"
                      />
                    )}
                  </HudChartFrame>
                </HudPanel>
              );
            }

            if (widgetId === 'coach') {
              return (
                <HudPanel
                  key={widgetId}
                  code="COM-05"
                  title="AI COACH"
                  subtitle={`${data.preferences.coachingTone} tone`}
                  telemetry={<HudDataTicks intensityLevel={hudIntensity.level} paused={hudIntensity.paused} />}
                  actions={<Link to="/coach" className="min-h-[44px] sm:min-h-[36px] inline-flex items-center text-xs font-medium text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline">Open</Link>}
                  boot={hudIntensity.effects.panelBoot && dashboardBoot && !hudIntensity.paused}
                  bootIndex={data.preferences.dashboardOrder.indexOf(widgetId) + 2}
                  compact={data.preferences.dashboardDensity === 'compact'}
                  editing={editMode}
                  className="min-w-0 flex flex-col justify-between gap-3"
                >
                  <div>
                    {data.messages.filter((message) => message.role === 'assistant').slice(-1).map((message) => (
                      <p key={message.id} className="mb-2 line-clamp-3 text-[12px] leading-relaxed text-[var(--ink-primary)]">
                        {message.content}
                      </p>
                    ))}
                    <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
                      Last 7 days:{' '}
                      <strong className="font-mono tabular-nums text-[var(--ink-primary)]">
                        {weekAnalytics.totalHabitsCompleted}
                      </strong>{' '}
                      habits ·{' '}
                      <strong className="font-mono tabular-nums text-[var(--ink-primary)]">
                        {weekAnalytics.tasksCompleted}
                      </strong>{' '}
                      tasks ·{' '}
                      <strong className="font-mono tabular-nums text-[var(--ink-primary)]">
                        {weekAnalytics.totalFocusMinutes}m
                      </strong>{' '}
                      focus
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2 pt-3 border-t border-[var(--border-subtle)]">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() =>
                        navigate('/coach', {
                          state: {
                            initialPrompt:
                              'Review my recorded habits and tasks today and suggest one realistic next step.',
                          },
                        })
                      }
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      Quick Check-In
                    </Button>
                    <Link to="/coach" className="inline-flex min-h-[44px] items-center border border-[var(--accent-primary)] px-3 font-mono text-[11px] uppercase text-[var(--accent-primary)]">
                      Transmit
                    </Link>
                    <Button size="sm" variant="ghost" onClick={() => navigate('/reports/weekly')}>
                      Weekly Report
                    </Button>
                  </div>
                </HudPanel>
              );
            }

            if (widgetId === 'achievements') {
              return (
                <HudPanel
                  key={widgetId}
                  code="ACH-07"
                  title="STANDING & SHIELDS"
                  subtitle={xpSummary.hasProvisionalLevelPreview
                    ? `LV ${levelInfo.level} → ${xpSummary.provisionalLevel.level}`
                    : `LV ${levelInfo.level} · ${levelInfo.title}`}
                  telemetry={<HudDataTicks intensityLevel={hudIntensity.level} paused={hudIntensity.paused} />}
                  actions={<Link to="/achievements" className="min-h-[44px] sm:min-h-[36px] inline-flex items-center text-xs font-medium text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline">Ledger</Link>}
                  boot={hudIntensity.effects.panelBoot && dashboardBoot && !hudIntensity.paused}
                  bootIndex={data.preferences.dashboardOrder.indexOf(widgetId) + 2}
                  compact={data.preferences.dashboardDensity === 'compact'}
                  editing={editMode}
                  className="min-w-0 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2 text-xs font-mono tabular-nums min-w-0">
                      <span className="truncate">
                        <span className="text-[var(--ink-muted)]">Perm </span>
                        <strong className="text-[var(--ink-primary)]">{xpSummary.committedXp}</strong>
                      </span>
                      <span className="truncate">
                        <span className="text-[var(--ink-muted)]">Pend </span>
                        <strong className="text-[var(--highlight-primary)]">+{xpSummary.pendingXp}</strong>
                      </span>
                      <span
                        title={`${data.profile.streakShields} streak shields`}
                        className="inline-flex items-center gap-1 text-[var(--ink-secondary)] shrink-0"
                      >
                        <Shield className="w-3.5 h-3.5 text-[var(--highlight-primary)]" />
                        <strong className="text-[var(--ink-primary)]">{data.profile.streakShields}</strong>
                      </span>
                    </div>
                    <DualXpGauge
                      committedPercent={levelInfo.progressPercent}
                      pendingPercent={xpSummary.pendingBarPercent}
                      segments={16}
                      height={5}
                      label={`Experience progress: ${xpSummary.committedXp} permanent, ${xpSummary.pendingXp} pending`}
                    />
                  </div>
                  {unlockedDefs.length > 0 ? (
                    <ul className="hud-row-list pt-1">
                      {unlockedDefs.slice(0, 3).map(({ def }) => (
                        <li key={def.id} className="flex items-center gap-2 py-1.5 first:pt-0 last:pb-0 text-xs">
                          <HexBadge size={20} active color="var(--highlight-primary)" className={dashboardBoot && hudIntensity.level !== 'minimal' ? 'hud-sheen' : ''}>
                            <Trophy className="w-3 h-3" />
                          </HexBadge>
                          <span className="font-medium text-[var(--ink-primary)] truncate">{def.title}</span>
                          <span className="text-[var(--accent-strong)] dark:text-[var(--accent-primary)] ml-auto font-mono tabular-nums shrink-0">
                            +{def.xpReward}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <HudEmptyState
                      code="ACH-07"
                      title="No badges unlocked yet"
                      description="Keep building your rhythm to earn your first achievement."
                      action={
                        <Button size="sm" variant="secondary" onClick={() => navigate('/achievements')}>
                          Browse Badges
                        </Button>
                      }
                    />
                  )}
                  {(() => {
                    const unlockedIds = new Set(data.userAchievements.map((achievement) => achievement.id));
                    const next = ACHIEVEMENT_CATALOG.find((achievement) => !unlockedIds.has(achievement.id));
                    if (!next) return null;
                    const values: Record<string, [number, number]> = {
                      'first-habit': [data.habitLogs.filter((log) => log.completed).length, 1],
                      'habit-ten': [data.habitLogs.filter((log) => log.completed).length, 10],
                      'first-focus': [data.focusSessions.filter((session) => session.completed && session.mode !== 'break').length, 1],
                      'focus-hour': [data.focusSessions.filter((session) => session.completed && session.mode !== 'break').reduce((sum, session) => sum + session.durationMinutes, 0), 60],
                      'planner-five': [data.tasks.filter((task) => task.completed).length, 5],
                      'first-reflection': [data.reflections.length, 1],
                      'goal-finisher': [data.goals.filter((goal) => goal.status === 'completed').length, 1],
                      'social-practice': [data.socialSessions.length, 1],
                      'calm-breath': [data.breathingSessions.length, 1],
                      'movement-mover': [data.workoutSessions.length, 3],
                      'challenge-champion': [data.challenges.filter((challenge) => challenge.completed).length, 1],
                    };
                    const [current, target] = values[next.id] ?? [0, 1];
                    const percent = Math.min(100, Math.round((current / target) * 100));
                    return (
                      <div className="mt-2 border-t border-[var(--border-subtle)] pt-2">
                        <p className="mb-1 font-mono text-[11px] uppercase text-[var(--ink-secondary)]">Next unlock · {next.title}</p>
                        <SegmentedGauge percent={percent} segments={10} height={4} label={`${next.title} achievement progress ${percent}%`} />
                      </div>
                    );
                  })()}
                </HudPanel>
              );
            }

            return null;
          })}
          </ConditionalDashboardWidgetGrid>
        </section>
      )}

      <DailyAffirmationCard />

      {/* Premium-Only Responsive AdSense Slot (renders nothing in Free Mode) */}
      <AdSenseSlot placementId="dashboard_footer" />

      {/* Customize Dashboard Layout Dialog */}
      <Dialog
        open={customizeOpen}
        onClose={() => setCustomizeOpen(false)}
        title="Customize Dashboard"
        description="Reorder or hide sections to keep your daily workspace calm and focused."
      >
        <div className="space-y-2">
          {data.preferences.dashboardOrder.map((id, idx) => {
            const isHidden = data.preferences.hiddenWidgets.includes(id);
            return (
              <div
                key={id}
                className="flex items-center justify-between gap-2.5 p-2.5 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-canvas)]"
              >
                <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={!isHidden}
                    onChange={() => toggleWidgetVisibility(id)}
                    className="h-3.5 w-3.5 accent-[var(--accent-primary)]"
                  />
                  <span>{WIDGET_LABELS[id]}</span>
                </label>
                <div className="flex items-center gap-1">
                  <Button size="sm" variant="ghost" disabled={idx === 0} onClick={() => moveWidget(id, -1)}>
                    Up
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={idx === data.preferences.dashboardOrder.length - 1}
                    onClick={() => moveWidget(id, 1)}
                  >
                    Down
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      </Dialog>
    </div>
  );
};
