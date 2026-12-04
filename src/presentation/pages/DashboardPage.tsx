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

  if (!data || !guidance || !weekAnalytics) return null;

  const { primaryAction, dailySummary } = guidance;
  const hasPausedCalibration = Boolean(
    data.calibrationSession &&
      data.calibrationSession.stage !== 'complete' &&
      (data.calibrationSession.messages.length > 0 || Boolean(data.calibrationSession.pausedAt)),
  );

  const isWidgetVisible = (id: DashboardWidgetId) => !data.preferences.hiddenWidgets.includes(id);
  const tertiaryWidgets = data.preferences.dashboardOrder.filter(
    (id) => id !== 'priorities' && isWidgetVisible(id),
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

  const xpToNextRank = Math.max(0, levelInfo.xpForNextLevel - levelInfo.currentXp);

  const upcomingEvents = data.calendarEvents
    .filter((e) => e.date >= today)
    .sort((a, b) => `${a.date}${a.startTime}`.localeCompare(`${b.date}${b.startTime}`))
    .slice(0, 4);

  const unlockedDefs = data.userAchievements
    .map((ua) => ({ ua, def: ACHIEVEMENT_CATALOG.find((c) => c.id === ua.id) }))
    .filter(
      (x): x is { ua: (typeof data.userAchievements)[number]; def: (typeof ACHIEVEMENT_CATALOG)[number] } =>
        Boolean(x.def),
    )
    .slice(-3)
    .reverse();

  const urgencyAccent =
    primaryAction.urgency === 'high'
      ? 'var(--signal-coral)'
      : primaryAction.urgency === 'medium'
        ? 'var(--accent-primary)'
        : 'var(--signal-emerald)';

  return (
    <div className="space-y-5">
      {/* Compact Identity & Status Strip */}
      <header className="flex flex-wrap items-center justify-between gap-2.5 pb-2.5 border-b border-[var(--border-subtle)]">
        <div className="flex items-center gap-2.5 min-w-0">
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
            <p className="font-mono text-[9.5px] tracking-[0.14em] uppercase text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">
              {formatDisplayDate(today)} · {guidance.currentBlock}
            </p>
            <h1 className="font-display text-base sm:text-lg font-bold tracking-tight text-[var(--ink-primary)] truncate leading-tight">
              {greeting}, {data.profile.displayName}
            </h1>
            <p className={`sigil-tier-${liveSigil.tier} font-mono text-[9.5px] uppercase tracking-[0.09em] text-[var(--ink-muted)]`}>
              {levelInfo.title} · LV {String(levelInfo.level).padStart(2, '0')} · {sigilTheme.family}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <Link
            to="/achievements"
            data-testid="dashboard-xp-header"
            className="hidden sm:block text-right hover:opacity-90 transition-opacity"
          >
            <p className="font-mono text-[11px] font-semibold tabular-nums text-[var(--ink-primary)]">
              {xpSummary.displayedXp} XP
              {xpSummary.pendingXp > 0 && (
                <span className="text-[var(--highlight-primary)] ml-1">
                  (+{xpSummary.pendingXp} pending)
                </span>
              )}
            </p>
            <p className="font-mono text-[9.5px] tabular-nums text-[var(--ink-muted)]">
              {xpSummary.committedXp} perm · {xpToNextRank} to LV {levelInfo.level + 1}
            </p>
          </Link>
          <Button size="sm" variant="ghost" onClick={() => setCustomizeOpen(true)}>
            <ArrowUpDown className="w-3 h-3" />
            Customize
          </Button>
        </div>
      </header>

      {/* Paused Calibration Resume Banner (compact, self-sized) */}
      {hasPausedCalibration && (
        <ChamferPanel
          chamfer="sm"
          accentTop
          className="w-full max-w-[580px] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
        >
          <div>
            <p className="font-display text-xs font-semibold text-[var(--ink-primary)]">
              Resume your AI Personal Calibration
            </p>
            <p className="text-[11px] text-[var(--ink-secondary)] mt-0.5">
              Your interview progress is saved locally. Pick up right where you paused.
            </p>
          </div>
          <Button size="sm" onClick={() => navigate('/onboarding')} className="shrink-0">
            <Sparkles className="w-3 h-3" />
            Resume Calibration
          </Button>
        </ChamferPanel>
      )}

      {/* ================================================================== */}
      {/* TIER 1 — PRIMARY: TODAY'S FOCUS (Compact floating modules)         */}
      {/* ================================================================== */}
      <section aria-labelledby="tier-primary-heading" className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p
            id="tier-primary-heading"
            className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)] font-semibold"
          >
            Today&apos;s Focus
          </p>
          <div className="flex items-center gap-1.5">
            <Button size="sm" variant="ghost" onClick={() => navigate('/planner')}>
              <Plus className="w-3 h-3" />
              Add Task
            </Button>
            <Button size="sm" variant="secondary" onClick={() => navigate('/focus')}>
              <Timer className="w-3 h-3" />
              Focus Timer
            </Button>
          </div>
        </div>

        {/* Deliberately compact, non-stretched operating modules with open negative space */}
        <div className="flex flex-wrap items-start gap-4">
          {/* Recommended Next Action — compact focal module */}
          <ChamferPanel
            chamfer="md"
            brackets
            accentTop
            accentColor={urgencyAccent}
            className="w-full sm:w-[410px] lg:w-[430px] min-w-0 p-3.5 flex flex-col justify-between gap-3"
            data-testid="dashboard-next-action"
          >
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <span
                  className="inline-flex items-center gap-1.5 font-mono text-[9.5px] uppercase tracking-[0.13em] font-semibold"
                  style={{ color: urgencyAccent }}
                >
                  <span
                    className="w-1.5 h-1.5 inline-block shrink-0"
                    style={{ backgroundColor: urgencyAccent }}
                    aria-hidden="true"
                  />
                  Next Action · {primaryAction.contextTag}
                </span>

                {(primaryAction.estimatedLabel || primaryAction.progressLabel) && (
                  <span className="font-mono text-[10px] tabular-nums text-[var(--ink-secondary)]">
                    {primaryAction.progressLabel ?? primaryAction.estimatedLabel}
                  </span>
                )}
              </div>

              <div className="space-y-1">
                <h2 className="font-display text-sm sm:text-base font-bold tracking-tight text-[var(--ink-primary)] leading-snug">
                  {primaryAction.title}
                </h2>
                <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
                  {primaryAction.whyItMatters}
                </p>
              </div>
            </div>

            <div className="pt-2.5 border-t border-[var(--border-subtle)] space-y-2">
              {primaryTask ? (
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    onClick={() => {
                      playInterfaceSound('complete');
                      toggleTask(primaryTask);
                    }}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {primaryAction.ctaLabel}
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => navigate('/focus')}>
                    <Timer className="w-3.5 h-3.5" />
                    Focus ({primaryTask.estimatedMinutes}m)
                  </Button>
                  <Link
                    to="/planner"
                    className="text-[10.5px] font-mono uppercase tracking-[0.08em] text-[var(--ink-muted)] hover:text-[var(--accent-primary)] ml-auto"
                  >
                    Planner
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
                <div className="flex flex-wrap items-center gap-2">
                  <Button size="sm" onClick={() => navigate('/onboarding')}>
                    <Sparkles className="w-3.5 h-3.5" />
                    Start AI Calibration
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => navigate('/habits')}>
                    <Plus className="w-3.5 h-3.5" />
                    Add First Habit
                  </Button>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <Button size="sm" onClick={() => navigate(primaryAction.route)}>
                    {primaryAction.ctaLabel}
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Button>
                  {primaryAction.kind === 'all_clear' && (
                    <Button size="sm" variant="secondary" onClick={() => navigate('/planner')}>
                      Plan Tomorrow
                    </Button>
                  )}
                </div>
              )}
            </div>
          </ChamferPanel>

          {/* Top Today Priorities — compact companion module */}
          {isWidgetVisible('priorities') && (
            <ChamferPanel chamfer="sm" accentTop className="w-full sm:w-[310px] lg:w-[330px] min-w-0 p-3.5 flex flex-col justify-between gap-2.5">
              <div>
                <SectionHeader
                  title="Top Priorities"
                  subtitle={
                    dailySummary.overdueTasksCount > 0
                      ? `${dailySummary.overdueTasksCount} overdue · ${dailySummary.tasksCompleted}/${dailySummary.tasksTotalToday} today`
                      : `${dailySummary.tasksCompleted}/${dailySummary.tasksTotalToday} tasks · ${dailySummary.habitsCompleted}/${dailySummary.habitsScheduled} habits`
                  }
                  action={
                    <Link
                      to="/planner"
                      className="text-[10.5px] font-mono uppercase tracking-[0.08em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline inline-flex items-center gap-1"
                    >
                      Planner <ArrowRight className="w-3 h-3" />
                    </Link>
                  }
                />

                {guidance.topTodayItems.length === 0 ? (
                  <EmptyState
                    compact
                    title="Nothing queued yet"
                    description="Add priorities to your Daily Planner or create a habit."
                    action={
                      <Button size="sm" onClick={() => navigate('/planner')}>
                        Plan Today
                      </Button>
                    }
                  />
                ) : (
                  <ul className="space-y-1.5">
                    {guidance.topTodayItems.map((item) => {
                      if (item.task) {
                        const task = item.task;
                        const isOverdue = item.kind === 'overdue_task';
                        return (
                          <li
                            key={item.id}
                            className="relative flex items-center justify-between gap-2 px-2.5 py-1.5 chamfer-xs bg-[var(--surface-canvas)] border border-[var(--border-subtle)] hud-interactive"
                          >
                            <button
                              type="button"
                              onClick={() => toggleTask(task)}
                              aria-label={`${task.completed ? 'Mark incomplete' : 'Complete'} ${task.title}`}
                              className="flex items-center gap-2 text-left min-w-0 flex-1 cursor-pointer min-h-[28px]"
                            >
                              {task.completed ? (
                                <CheckCircle2 className="w-3.5 h-3.5 text-[var(--signal-emerald)] shrink-0" />
                              ) : isOverdue ? (
                                <AlertTriangle className="w-3.5 h-3.5 text-[var(--signal-coral)] shrink-0" />
                              ) : (
                                <Circle
                                  className="w-3.5 h-3.5 shrink-0"
                                  style={{ color: PRIORITY_ACCENTS[task.priority] ?? 'var(--ink-muted)' }}
                                />
                              )}
                              <div className="min-w-0">
                                <p
                                  className={`text-xs font-medium truncate ${
                                    task.completed ? 'line-through text-[var(--ink-muted)]' : 'text-[var(--ink-primary)]'
                                  }`}
                                >
                                  {task.title}
                                </p>
                                <p className="text-[10px] font-mono text-[var(--ink-muted)] truncate">
                                  {item.subtitle}
                                </p>
                              </div>
                            </button>
                          </li>
                        );
                      }

                      if (item.habitItem) {
                        const hItem = item.habitItem;
                        return (
                          <li
                            key={item.id}
                            className="px-2.5 py-2 chamfer-xs bg-[var(--surface-canvas)] border border-[var(--border-subtle)] space-y-1.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <Link
                                to={`/habits/${hItem.habit.id}`}
                                className="text-xs font-medium text-[var(--ink-primary)] hover:text-[var(--accent-primary)] truncate"
                              >
                                {hItem.habit.name}
                              </Link>
                              <span className="font-mono text-[10px] tabular-nums text-[var(--ink-muted)] shrink-0">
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
              </div>
            </ChamferPanel>
          )}
        </div>
      </section>

      {/* ================================================================== */}
      {/* TIER 2 — SECONDARY: DAILY PROGRESS (Compact non-stretched cluster) */}
      {/* ================================================================== */}
      <section aria-labelledby="tier-secondary-heading" className="space-y-2.5">
        <p
          id="tier-secondary-heading"
          className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--ink-muted)] font-semibold"
        >
          Daily Progress
        </p>

        {/* Self-sized instrument module leaving generous open space to the right */}
        <ChamferPanel chamfer="sm" className="w-full max-w-[650px] p-3.5">
          <div className="flex flex-col sm:flex-row items-center gap-4">
            <div className="shrink-0">
              <HexReactorDial
                habitPct={habitPct}
                taskPct={taskPct}
                focusPct={focusPct}
                overallPct={dailySummary.overallProgressPercent}
              />
            </div>

            <div className="w-full flex-1 min-w-0 grid grid-cols-1 sm:grid-cols-2 gap-2">
              <Link
                to="/habits"
                className="p-2.5 chamfer-xs bg-[var(--surface-canvas)] border border-[var(--border-subtle)] hud-interactive space-y-1.5 transition-colors"
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="inline-flex items-center gap-1 font-mono text-[9.5px] uppercase tracking-[0.1em] text-[var(--ink-muted)]">
                    <Repeat className="w-3 h-3 text-[var(--accent-primary)]" />
                    Habits
                  </span>
                  <span className="font-mono text-[11px] font-bold tabular-nums text-[var(--ink-primary)]">
                    {dailySummary.habitsCompleted}/{dailySummary.habitsScheduled}
                  </span>
                </div>
                <SegmentedGauge percent={habitPct} segments={8} height={4} label={`Habits ${habitPct}%`} />
                <p className="text-[10.5px] text-[var(--ink-secondary)] truncate">
                  {dailySummary.habitsScheduled === 0
                    ? 'No habits scheduled'
                    : `${habitPct}% met today`}
                </p>
              </Link>

              <Link
                to="/planner"
                className="p-2.5 chamfer-xs bg-[var(--surface-canvas)] border border-[var(--border-subtle)] hud-interactive space-y-1.5 transition-colors"
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="inline-flex items-center gap-1 font-mono text-[9.5px] uppercase tracking-[0.1em] text-[var(--ink-muted)]">
                    <CheckSquare className="w-3 h-3 text-[var(--highlight-primary)]" />
                    Tasks
                  </span>
                  <span className="font-mono text-[11px] font-bold tabular-nums text-[var(--ink-primary)]">
                    {dailySummary.tasksCompleted}/{dailySummary.tasksTotalToday}
                  </span>
                </div>
                <SegmentedGauge
                  percent={taskPct}
                  segments={8}
                  height={4}
                  color="var(--highlight-primary)"
                  label={`Tasks ${taskPct}%`}
                />
                <p className="text-[10.5px] text-[var(--ink-secondary)] truncate">
                  {dailySummary.overdueTasksCount > 0
                    ? `${dailySummary.overdueTasksCount} overdue`
                    : dailySummary.tasksTotalToday === 0
                      ? 'No tasks planned'
                      : `${taskPct}% completed`}
                </p>
              </Link>

              <Link
                to="/focus"
                className="p-2.5 chamfer-xs bg-[var(--surface-canvas)] border border-[var(--border-subtle)] hud-interactive space-y-1.5 transition-colors"
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="inline-flex items-center gap-1 font-mono text-[9.5px] uppercase tracking-[0.1em] text-[var(--ink-muted)]">
                    <Timer className="w-3 h-3 text-[var(--signal-emerald)]" />
                    Deep Focus
                  </span>
                  <span className="font-mono text-[11px] font-bold tabular-nums text-[var(--ink-primary)]">
                    {dailySummary.focusMinutesToday}/{dailySummary.focusGoalMinutes}m
                  </span>
                </div>
                <SegmentedGauge
                  percent={focusPct}
                  segments={8}
                  height={4}
                  color="var(--signal-emerald)"
                  label={`Focus ${focusPct}%`}
                />
                <p className="text-[10.5px] text-[var(--ink-secondary)] truncate">
                  {dailySummary.focusMinutesToday >= dailySummary.focusGoalMinutes
                    ? 'Focus target met'
                    : `${Math.max(0, dailySummary.focusGoalMinutes - dailySummary.focusMinutesToday)}m remaining`}
                </p>
              </Link>

              <Link
                to="/goals"
                className="p-2.5 chamfer-xs bg-[var(--surface-canvas)] border border-[var(--border-subtle)] hud-interactive space-y-1.5 transition-colors"
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="inline-flex items-center gap-1 font-mono text-[9.5px] uppercase tracking-[0.1em] text-[var(--ink-muted)]">
                    <Target className="w-3 h-3 text-[var(--signal-cobalt)]" />
                    Goals
                  </span>
                  <span className="font-mono text-[11px] font-bold tabular-nums text-[var(--ink-primary)]">
                    {dailySummary.activeGoalsCount} active
                  </span>
                </div>
                <SegmentedGauge
                  percent={dailySummary.averageGoalProgress}
                  segments={8}
                  height={4}
                  color="var(--signal-cobalt)"
                  label={`Goals ${dailySummary.averageGoalProgress}%`}
                />
                <p className="text-[10.5px] text-[var(--ink-secondary)] truncate">
                  {guidance.todayEvents[0]
                    ? `Next: ${guidance.todayEvents[0].startTime} ${guidance.todayEvents[0].title}`
                    : `${dailySummary.averageGoalProgress}% avg milestone`}
                </p>
              </Link>
            </div>
          </div>
        </ChamferPanel>
      </section>

      {/* ================================================================== */}
      {/* TIER 3 — TERTIARY: COMPACT SUPPORTING OPERATING MODULES            */}
      {/* ================================================================== */}
      <section aria-labelledby="tier-tertiary-heading" className="space-y-3 pt-2 border-t border-[var(--border-subtle)]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p
            id="tier-tertiary-heading"
            className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--ink-muted)] font-semibold"
          >
            Supporting Insights &amp; Tools
          </p>
          <div className="flex items-center gap-3 text-[11px] font-mono">
            <Link to="/analytics" className="text-[var(--ink-muted)] hover:text-[var(--accent-primary)] inline-flex items-center gap-1">
              <BarChart3 className="w-3 h-3" />
              Analytics
            </Link>
            <Link to="/calendar" className="text-[var(--ink-muted)] hover:text-[var(--accent-primary)] inline-flex items-center gap-1">
              <Calendar className="w-3 h-3" />
              Calendar
            </Link>
            <Link to="/coach" className="text-[var(--ink-muted)] hover:text-[var(--accent-primary)] inline-flex items-center gap-1">
              <MessageSquare className="w-3 h-3" />
              AI Coach
            </Link>
          </div>
        </div>

        {/* Daily Affirmation (self-sized compact module) */}
        <DailyAffirmationCard />

        {/* Constellation of compact self-sized operating modules with open breathing space */}
        <div className="flex flex-wrap items-start gap-3.5">
          {tertiaryWidgets.map((widgetId) => {
            if (widgetId === 'habits') {
              return (
                <ChamferPanel key={widgetId} chamfer="sm" className="w-full sm:w-[272px] lg:w-[285px] min-w-0 p-3">
                  <SectionHeader
                    title="Today's Habits"
                    subtitle={`${dailySummary.habitsCompleted}/${dailySummary.habitsScheduled} done`}
                    action={
                      <Link
                        to="/habits"
                        className="text-[10.5px] font-mono uppercase tracking-[0.08em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline inline-flex items-center gap-0.5"
                      >
                        All <ArrowRight className="w-3 h-3" />
                      </Link>
                    }
                  />
                  {guidance.scheduledHabits.length === 0 ? (
                    <EmptyState
                      compact
                      icon={<Repeat className="w-5 h-5" />}
                      title="No habits today"
                      description="Create a daily, weekday, or weekly habit."
                      action={
                        <Button size="sm" onClick={() => navigate('/habits')}>
                          Create Habit
                        </Button>
                      }
                    />
                  ) : (
                    <ul className="space-y-1.5">
                      {guidance.scheduledHabits.slice(0, 5).map((item) => (
                        <li
                          key={item.habit.id}
                          className="p-2 chamfer-xs bg-[var(--surface-canvas)] border border-[var(--border-subtle)] space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <Link
                                to={`/habits/${item.habit.id}`}
                                className="text-xs font-medium text-[var(--ink-primary)] hover:text-[var(--accent-primary)] truncate block"
                              >
                                {item.habit.name}
                              </Link>
                              <p className="text-[10px] font-mono tabular-nums text-[var(--ink-muted)]">
                                {item.stats.currentStreak}
                                {item.stats.streakUnit === 'weeks' ? 'w' : 'd'} streak ·{' '}
                                {formatHabitProgressLabel(
                                  item.stats.todayValue,
                                  item.habit.targetValue,
                                  item.habit.unit,
                                )}
                              </p>
                            </div>
                            <ProgressRing percent={item.percent} size={30} strokeWidth={2.5} color={item.habit.color} />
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
                <ChamferPanel key={widgetId} chamfer="sm" className="w-full sm:w-[272px] lg:w-[285px] min-w-0 p-3">
                  <SectionHeader
                    title="Active Goals"
                    subtitle="Milestone progress"
                    action={
                      <Link
                        to="/goals"
                        className="text-[10.5px] font-mono uppercase tracking-[0.08em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline inline-flex items-center gap-0.5"
                      >
                        Manage <ArrowRight className="w-3 h-3" />
                      </Link>
                    }
                  />
                  {guidance.activeGoals.length === 0 ? (
                    <EmptyState
                      compact
                      icon={<Target className="w-5 h-5" />}
                      title="No active goals"
                      description="Define a goal with concrete milestones."
                      action={
                        <Button size="sm" onClick={() => navigate('/goals')}>
                          Add Goal
                        </Button>
                      }
                    />
                  ) : (
                    <div className="space-y-2">
                      {guidance.activeGoals.slice(0, 4).map(({ goal, nextMilestone }) => {
                        const prog = calculateGoalProgress(goal, data.milestones, data.tasks, today);
                        return (
                          <Link
                            key={goal.id}
                            to={`/goals/${goal.id}`}
                            className="flex items-center justify-between gap-2.5 p-2.5 chamfer-xs bg-[var(--surface-canvas)] border border-[var(--border-subtle)] hud-interactive transition-colors"
                          >
                            <div className="min-w-0 flex-1 space-y-1">
                              <p className="text-xs font-semibold text-[var(--ink-primary)] truncate">{goal.title}</p>
                              <p className="text-[10px] font-mono text-[var(--ink-muted)] truncate">
                                {prog.completedMilestones}/{prog.totalMilestones} milestones
                                {nextMilestone ? ` · ${nextMilestone.title}` : ` · ${goal.targetDate}`}
                              </p>
                              <SegmentedGauge
                                percent={prog.percentComplete}
                                segments={10}
                                height={4}
                                label={`${goal.title} progress`}
                              />
                            </div>
                            <ProgressRing percent={prog.percentComplete} size={34} strokeWidth={3} />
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
                <ChamferPanel key={widgetId} chamfer="sm" className="w-full sm:w-[250px] lg:w-[260px] min-w-0 p-3 space-y-2">
                  <SectionHeader
                    title="Upcoming Schedule"
                    subtitle="Time-blocked commitments"
                    action={
                      <Link
                        to="/calendar"
                        className="text-[10.5px] font-mono uppercase tracking-[0.08em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline"
                      >
                        Calendar
                      </Link>
                    }
                  />
                  {upcomingEvents.length === 0 ? (
                    <p className="text-[11px] text-[var(--ink-muted)] leading-relaxed">
                      No upcoming calendar events. Add commitments so next actions stay schedule-aware.
                    </p>
                  ) : (
                    <ul className="divide-y divide-[var(--border-subtle)]">
                      {upcomingEvents.map((ev) => (
                        <li key={ev.id} className="py-1.5 flex items-center justify-between gap-2 text-[11px]">
                          <span className="font-medium text-[var(--ink-primary)] truncate">{ev.title}</span>
                          <span className="font-mono tabular-nums text-[var(--ink-muted)] shrink-0">
                            {ev.date === today ? `${ev.startTime}` : ev.date.slice(5)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                  <Button size="sm" variant="secondary" onClick={() => navigate('/focus')}>
                    <Clock className="w-3 h-3" />
                    Launch Focus
                  </Button>
                </ChamferPanel>
              );
            }

            if (widgetId === 'weekly') {
              return (
                <ChamferPanel key={widgetId} chamfer="sm" className="w-full sm:w-[250px] lg:w-[260px] min-w-0 p-3 space-y-2">
                  <SectionHeader
                    title="7-Day Rhythm"
                    subtitle="Habit consistency"
                    action={
                      <Link
                        to="/analytics"
                        className="text-[10.5px] font-mono uppercase tracking-[0.08em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline"
                      >
                        Analytics
                      </Link>
                    }
                  />
                  <div className="grid grid-cols-7 gap-1.5 items-end h-16 pt-1">
                    {weekAnalytics.dailySeries.map((pt) => (
                      <div key={pt.date} className="flex flex-col items-center gap-0.5 h-full justify-end">
                        <div className="w-full bg-[var(--surface-subtle)] border border-[var(--border-subtle)] h-11 flex items-end overflow-hidden">
                          <div
                            className="w-full bg-[var(--accent-primary)] transition-all duration-300"
                            style={{ height: `${Math.max(pt.habitRate > 0 ? 12 : 4, pt.habitRate)}%` }}
                            title={`${pt.label}: ${pt.habitRate}% habits`}
                          />
                        </div>
                        <span className="text-[9px] font-mono text-[var(--ink-muted)]">{pt.label.split(' ')[1]}</span>
                      </div>
                    ))}
                  </div>
                  <p className="text-[11px] text-[var(--ink-secondary)]">
                    7-day avg:{' '}
                    <strong className="font-mono tabular-nums text-[var(--ink-primary)]">
                      {weekAnalytics.avgHabitConsistency}%
                    </strong>
                  </p>
                </ChamferPanel>
              );
            }

            if (widgetId === 'coach') {
              return (
                <ChamferPanel key={widgetId} chamfer="sm" className="w-full sm:w-[250px] lg:w-[260px] min-w-0 p-3 flex flex-col justify-between gap-2.5">
                  <div className="space-y-1.5">
                    <SectionHeader
                      title="AI Personal Coach"
                      subtitle={`Voice: ${data.preferences.coachingTone}`}
                      action={
                        <Link
                          to="/coach"
                          className="text-[10.5px] font-mono uppercase tracking-[0.08em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline"
                        >
                          Open
                        </Link>
                      }
                    />
                    <p className="text-[11px] text-[var(--ink-secondary)] leading-relaxed">
                      Last 7 days:{' '}
                      <strong className="font-mono tabular-nums text-[var(--ink-primary)]">
                        {weekAnalytics.totalHabitsCompleted}
                      </strong>{' '}
                      habits,{' '}
                      <strong className="font-mono tabular-nums text-[var(--ink-primary)]">
                        {weekAnalytics.tasksCompleted}
                      </strong>{' '}
                      tasks,{' '}
                      <strong className="font-mono tabular-nums text-[var(--ink-primary)]">
                        {weekAnalytics.totalFocusMinutes}m
                      </strong>{' '}
                      focus.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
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
                      <MessageSquare className="w-3 h-3" />
                      Check-In
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => navigate('/reports/weekly')}>
                      Weekly
                    </Button>
                  </div>
                </ChamferPanel>
              );
            }

            if (widgetId === 'achievements') {
              return (
                <ChamferPanel key={widgetId} chamfer="sm" className="w-full sm:w-[250px] lg:w-[260px] p-3 space-y-2">
                  <SectionHeader
                    title="Experience & Standing"
                    subtitle={
                      xpSummary.hasProvisionalLevelPreview
                        ? `LV ${levelInfo.level} · LV ${xpSummary.provisionalLevel.level} preview`
                        : `LV ${levelInfo.level} · ${levelInfo.title}`
                    }
                    action={
                      <Link
                        to="/achievements"
                        className="text-[10.5px] font-mono uppercase tracking-[0.08em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline"
                      >
                        Ledger
                      </Link>
                    }
                  />
                  <div className="space-y-1.5 p-2 chamfer-xs bg-[var(--surface-canvas)] border border-[var(--border-subtle)]">
                    <div className="grid grid-cols-3 gap-1.5 text-[11px] font-mono tabular-nums">
                      <div>
                        <p className="text-[9px] uppercase text-[var(--ink-muted)]">Perm</p>
                        <p className="font-bold text-[var(--ink-primary)]">{xpSummary.committedXp}</p>
                      </div>
                      <div>
                        <p className="text-[9px] uppercase text-[var(--ink-muted)]">Pend</p>
                        <p className="font-bold text-[var(--highlight-primary)]">+{xpSummary.pendingXp}</p>
                      </div>
                      <div>
                        <p className="text-[9px] uppercase text-[var(--ink-muted)]">Today</p>
                        <p className="font-bold text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">
                          +{xpSummary.earnedTodayTotalXp}
                        </p>
                      </div>
                    </div>
                    <DualXpGauge
                      committedPercent={levelInfo.progressPercent}
                      pendingPercent={xpSummary.pendingBarPercent}
                      segments={14}
                      height={5}
                      label={`Experience progress: ${xpSummary.committedXp} permanent, ${xpSummary.pendingXp} pending`}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] px-2 py-1.5 chamfer-xs bg-[var(--surface-canvas)] border border-[var(--border-subtle)]">
                    <span className="flex items-center gap-1.5 text-[var(--ink-secondary)]">
                      <Shield className="w-3 h-3 text-[var(--highlight-primary)]" />
                      Streak Shields
                    </span>
                    <span className="font-mono font-bold tabular-nums text-[var(--ink-primary)]">
                      {data.profile.streakShields}
                    </span>
                  </div>
                  {unlockedDefs.length === 0 ? (
                    <p className="text-[11px] text-[var(--ink-muted)] leading-relaxed">
                      Achievements unlock permanently when your day settles with completed actions.
                    </p>
                  ) : (
                    <ul className="space-y-1.5">
                      {unlockedDefs.map(({ def }) => (
                        <li key={def.id} className="flex items-center gap-1.5 text-[11px]">
                          <HexBadge size={20} active color="var(--highlight-primary)">
                            <Trophy className="w-2.5 h-2.5" />
                          </HexBadge>
                          <span className="font-medium text-[var(--ink-primary)] truncate">{def.title}</span>
                          <span className="text-[var(--accent-strong)] dark:text-[var(--accent-primary)] ml-auto font-mono tabular-nums shrink-0">
                            +{def.xpReward}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </ChamferPanel>
              );
            }

            return null;
          })}
        </div>
      </section>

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
