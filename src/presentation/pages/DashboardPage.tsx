import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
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
import { formatDisplayDate, getGreetingForHour, toDateKey } from '../../domain/dates';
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
import { Button, Dialog, EmptyState, ProgressRing, SectionHeader } from '../design-system/primitives';
import {
  ChamferPanel,
  DualXpGauge,
  HexBadge,
  HexReactorDial,
  SegmentedGauge,
} from '../design-system/hud';
import { OrbitalSignalSigil } from '../design-system/OrbitalSignalSigil';
import { mapLevelToSigilTier, ORBITAL_SIGIL_SPECS } from '../design-system/orbitalSigilSpec';
import { playInterfaceSound } from '../design-system/sound';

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
  const [customizeOpen, setCustomizeOpen] = useState(false);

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
                    onSelect: () => setCustomizeOpen(true),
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

  const allVisibleWidgets: DashboardWidgetId[] = data.preferences.dashboardOrder.filter(
    (id): id is DashboardWidgetId => isWidgetVisible(id),
  );
  void tertiaryWidgets;

  return (
    <div className="space-y-5">
      {/* Editorial Command Header */}
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-4 border-b border-[var(--border-subtle)]">
        <div className="flex items-center gap-3.5 min-w-0">
          <Link to="/achievements" className="shrink-0" aria-label="View Profile Level Crest and Achievements">
            <OrbitalSignalSigil
              size={32}
              tier={liveSigil.tier}
              subTier={liveSigil.subTier}
              progressPercent={levelInfo.progressPercent}
              ascensionTriggerId={ascensionTriggerId}
            />
          </Link>
          <div className="min-w-0">
            <p className="text-xs font-medium text-[var(--accent-strong)] dark:text-[var(--accent-primary)] truncate">
              {formatDisplayDate(today)} · {guidance.currentBlock}
              <span className={`hidden sm:inline sigil-tier-${liveSigil.tier} text-[var(--ink-muted)] font-normal`}>
                {' '}· {levelInfo.title} LV {String(levelInfo.level).padStart(2, '0')} ({sigilTheme.family})
              </span>
            </p>
            <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-[var(--ink-primary)] truncate leading-tight mt-0.5">
              {greeting}, {data.profile.displayName}
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <Link
            to="/achievements"
            data-testid="dashboard-xp-header"
            className="inline-flex items-baseline gap-1.5 px-3 py-1 chamfer-xs bg-[var(--surface-subtle)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] transition-colors"
          >
            <span className="font-mono text-xs font-semibold tabular-nums text-[var(--ink-primary)]">
              {xpSummary.displayedXp} XP
            </span>
            {xpSummary.pendingXp > 0 && (
              <span className="font-mono text-[11px] tabular-nums text-[var(--highlight-primary)]">
                +{xpSummary.pendingXp}
              </span>
            )}
            <span className="hidden xl:inline text-[11px] text-[var(--ink-muted)] tabular-nums">
              · {xpToNextRank} to LV {levelInfo.level + 1}
            </span>
          </Link>
          <Button size="sm" variant="secondary" onClick={() => navigate('/planner')}>
            <Plus className="w-3.5 h-3.5" />
            Task
          </Button>
          <Button size="sm" variant="secondary" onClick={() => navigate('/focus')}>
            <Timer className="w-3.5 h-3.5" />
            Focus
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setCustomizeOpen(true)}>
            <ArrowUpDown className="w-3.5 h-3.5" />
            Customize
          </Button>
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
        <ChamferPanel
          variant="hero"
          chamfer="md"
          accentColor={urgencyAccent}
          className="lg:col-span-7 min-w-0 p-5 sm:p-6 flex flex-col justify-between gap-5"
          data-testid="dashboard-next-action"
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
                  onClick={() => {
                    playInterfaceSound('complete');
                    toggleTask(primaryTask);
                  }}
                >
                  <CheckCircle2 className="w-4 h-4" />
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
                onCommitValue={(val) => logHabitProgress(primaryHabitItem.habit, today, val)}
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
        </ChamferPanel>

        {/* Daily Momentum Reactor + Clean Hairline-Divided Pillar Readout */}
        <ChamferPanel
          chamfer="md"
          className="lg:col-span-5 min-w-0 p-5 flex flex-col justify-center overflow-hidden"
        >
          <div className="flex flex-col sm:flex-row items-center gap-5 h-full min-w-0">
            <div className="shrink-0">
              <HexReactorDial
                size="md"
                showLegend={false}
                habitPct={habitPct}
                taskPct={taskPct}
                focusPct={focusPct}
                overallPct={dailySummary.overallProgressPercent}
              />
            </div>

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
          </div>
        </ChamferPanel>
      </section>

      {/* Quiet Daily Cue Strip */}
      <DailyAffirmationCard />

      {/* ================================================================== */}
      {/* CALM SUPPORTING BENTO GRID (Zero competing primary CTAs)           */}
      {/* ================================================================== */}
      {allVisibleWidgets.length > 0 && (
        <section aria-label="Workspace modules" className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 items-stretch">
          {allVisibleWidgets.map((widgetId) => {
            if (widgetId === 'priorities') {
              return (
                <ChamferPanel key={widgetId} chamfer="md" className="min-w-0 p-4 sm:p-5 flex flex-col">
                  <SectionHeader
                    title="Top Priorities"
                    subtitle={
                      dailySummary.overdueTasksCount > 0
                        ? `${dailySummary.overdueTasksCount} overdue · ${dailySummary.tasksCompleted}/${dailySummary.tasksTotalToday} tasks`
                        : `${dailySummary.tasksCompleted}/${dailySummary.tasksTotalToday} tasks · ${dailySummary.habitsCompleted}/${dailySummary.habitsScheduled} habits`
                    }
                    action={
                      <Link
                        to="/planner"
                        className="text-xs font-medium text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline inline-flex items-center gap-1"
                      >
                        Planner <ArrowRight className="w-3 h-3" />
                      </Link>
                    }
                  />

                  {guidance.topTodayItems.length === 0 ? (
                    <EmptyState
                      compact
                      className="flex-1"
                      icon={<CheckSquare className="w-4 h-4" />}
                      title="Nothing queued yet"
                      description="Add priorities in Daily Planner or create a habit."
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
                                onCommitValue={(val) => logHabitProgress(hItem.habit, today, val)}
                                variant="compact"
                              />
                            </li>
                          );
                        }

                        return null;
                      })}
                    </ul>
                  )}
                </ChamferPanel>
              );
            }

            if (widgetId === 'habits') {
              return (
                <ChamferPanel key={widgetId} chamfer="md" className="min-w-0 p-4 sm:p-5 flex flex-col">
                  <SectionHeader
                    title="Today's Habits"
                    subtitle={`${dailySummary.habitsCompleted}/${dailySummary.habitsScheduled} completed`}
                    action={
                      <Link
                        to="/habits"
                        className="text-xs font-medium text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline inline-flex items-center gap-1"
                      >
                        All <ArrowRight className="w-3 h-3" />
                      </Link>
                    }
                  />
                  {guidance.scheduledHabits.length === 0 ? (
                    <EmptyState
                      compact
                      className="flex-1"
                      icon={<Repeat className="w-4 h-4" />}
                      title="No habits today"
                      description="Build repeatable daily or weekly anchors."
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
                          <HabitProgressControl
                            habit={item.habit}
                            currentValue={item.stats.todayValue}
                            completed={item.stats.todayCompleted}
                            onCommitValue={(val) => logHabitProgress(item.habit, today, val)}
                            variant="compact"
                          />
                        </li>
                      ))}
                    </ul>
                  )}
                </ChamferPanel>
              );
            }

            if (widgetId === 'goals') {
              return (
                <ChamferPanel key={widgetId} chamfer="md" className="min-w-0 p-4 sm:p-5 flex flex-col">
                  <SectionHeader
                    title="Active Goals"
                    subtitle={`${guidance.activeGoals.length} active`}
                    action={
                      <Link
                        to="/goals"
                        className="text-xs font-medium text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline inline-flex items-center gap-1"
                      >
                        Manage <ArrowRight className="w-3 h-3" />
                      </Link>
                    }
                  />
                  {guidance.activeGoals.length === 0 ? (
                    <EmptyState
                      compact
                      className="flex-1"
                      icon={<Target className="w-4 h-4" />}
                      title="No active goals"
                      description="Track milestones tied to your daily habits."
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
                            <p className="text-[11px] text-[var(--ink-muted)] truncate">
                              {prog.completedMilestones}/{prog.totalMilestones} milestones
                              {nextMilestone ? ` · Next: ${nextMilestone.title}` : ` · Target ${goal.targetDate}`}
                            </p>
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </ChamferPanel>
              );
            }

            if (widgetId === 'focus') {
              return (
                <ChamferPanel key={widgetId} variant="quiet" chamfer="md" className="min-w-0 p-4 sm:p-5 flex flex-col justify-between gap-3">
                  <div className="flex-1 flex flex-col">
                    <SectionHeader
                      title="Schedule"
                      subtitle={`${upcomingEvents.length} upcoming`}
                      action={
                        <Link
                          to="/calendar"
                          className="text-xs font-medium text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline inline-flex items-center gap-1"
                        >
                          <Calendar className="w-3.5 h-3.5" />
                          Calendar
                        </Link>
                      }
                    />
                    {upcomingEvents.length === 0 ? (
                      <div className="flex-1 flex flex-col items-center justify-center text-center py-5 gap-1">
                        <p className="text-[13px] font-medium text-[var(--ink-secondary)]">
                          Open schedule ahead
                        </p>
                        <p className="text-xs text-[var(--ink-muted)] leading-relaxed max-w-xs">
                          Block a focus window or add a calendar checkpoint.
                        </p>
                      </div>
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
                </ChamferPanel>
              );
            }

            if (widgetId === 'weekly') {
              return (
                <ChamferPanel key={widgetId} variant="quiet" chamfer="md" className="min-w-0 p-4 sm:p-5 flex flex-col justify-between gap-3">
                  <SectionHeader
                    title="7-Day Rhythm"
                    subtitle={`${weekAnalytics.avgHabitConsistency}% average consistency`}
                    action={
                      <Link
                        to="/analytics"
                        className="text-xs font-medium text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline"
                      >
                        Analytics
                      </Link>
                    }
                  />
                  <div className="grid grid-cols-7 gap-1.5 items-end h-20 pt-2">
                    {weekAnalytics.dailySeries.map((pt) => (
                      <div key={pt.date} className="flex flex-col items-center gap-1.5 h-full justify-end">
                        <div className="w-full bg-[var(--surface-subtle)] h-14 flex items-end overflow-hidden">
                          <div
                            className="w-full bg-[var(--accent-primary)] transition-all duration-300"
                            style={{ height: `${Math.max(pt.habitRate > 0 ? 14 : 4, pt.habitRate)}%` }}
                            title={`${pt.label}: ${pt.habitRate}% habits`}
                          />
                        </div>
                        <span className="text-[10px] font-mono text-[var(--ink-muted)]">{pt.label.split(' ')[1]}</span>
                      </div>
                    ))}
                  </div>
                </ChamferPanel>
              );
            }

            if (widgetId === 'coach') {
              return (
                <ChamferPanel key={widgetId} variant="quiet" chamfer="md" className="min-w-0 p-4 sm:p-5 flex flex-col justify-between gap-3">
                  <div>
                    <SectionHeader
                      title="AI Coach"
                      subtitle={`${data.preferences.coachingTone} tone`}
                      action={
                        <Link
                          to="/coach"
                          className="text-xs font-medium text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline"
                        >
                          Open
                        </Link>
                      }
                    />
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
                    <Button size="sm" variant="ghost" onClick={() => navigate('/reports/weekly')}>
                      Weekly Report
                    </Button>
                  </div>
                </ChamferPanel>
              );
            }

            if (widgetId === 'achievements') {
              return (
                <ChamferPanel key={widgetId} variant="quiet" chamfer="md" className="min-w-0 p-4 sm:p-5 flex flex-col justify-between gap-3">
                  <SectionHeader
                    title="Standing & Shields"
                    subtitle={
                      xpSummary.hasProvisionalLevelPreview
                        ? `LV ${levelInfo.level} → ${xpSummary.provisionalLevel.level}`
                        : `LV ${levelInfo.level} · ${levelInfo.title}`
                    }
                    action={
                      <Link
                        to="/achievements"
                        className="text-xs font-medium text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline"
                      >
                        Ledger
                      </Link>
                    }
                  />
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
                      {unlockedDefs.slice(0, 2).map(({ def }) => (
                        <li key={def.id} className="flex items-center gap-2 py-1.5 first:pt-0 last:pb-0 text-xs">
                          <HexBadge size={20} active color="var(--highlight-primary)">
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
                    <div className="flex items-center justify-between gap-2 pt-3 border-t border-[var(--border-subtle)] text-xs text-[var(--ink-muted)]">
                      <span>0 badges unlocked yet</span>
                      <Link
                        to="/achievements"
                        className="font-medium text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline"
                      >
                        Browse Badges
                      </Link>
                    </div>
                  )}
                </ChamferPanel>
              );
            }

            return null;
          })}
        </section>
      )}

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
