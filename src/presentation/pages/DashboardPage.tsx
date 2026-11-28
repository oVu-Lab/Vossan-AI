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
  Flame,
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
import { DailyAffirmationCard } from '../components/DailyAffirmationCard';
import { HabitProgressControl } from '../components/HabitProgressControl';
import { useApp } from '../context/AppContext';
import { AdSlot, Button, Dialog, EmptyState, ProgressRing, SectionHeader } from '../design-system/primitives';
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
    services,
    levelInfo,
    xpSummary,
    ascensionTriggerId,
    logHabitProgress,
    toggleTask,
    updatePreferences,
    loadSampleData,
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
    <div className="space-y-6">
      {/* Compact Identity & Status Strip */}
      <header className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--border-subtle)]">
        <div className="flex items-center gap-3 min-w-0">
          <Link to="/achievements" className="shrink-0" aria-label="View Profile Level Crest and Achievements">
            <OrbitalSignalSigil
              size={64}
              tier={liveSigil.tier}
              subTier={liveSigil.subTier}
              progressPercent={levelInfo.progressPercent}
              ascensionTriggerId={ascensionTriggerId}
            />
          </Link>
          <div className="min-w-0">
            <p className="font-mono text-[10px] tracking-[0.14em] uppercase text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">
              {formatDisplayDate(today)} · {guidance.currentBlock}
            </p>
            <h1 className="font-display text-lg sm:text-2xl font-bold tracking-tight text-[var(--ink-primary)] truncate">
              {greeting}, {data.profile.displayName}
            </h1>
            <p className={`sigil-tier-${liveSigil.tier} font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--ink-muted)]`}>
              {levelInfo.title} · LV {String(levelInfo.level).padStart(2, '0')} · {sigilTheme.family}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <Link
            to="/achievements"
            data-testid="dashboard-xp-header"
            className="hidden sm:block text-right hover:opacity-90 transition-opacity"
          >
            <p className="font-mono text-xs font-semibold tabular-nums text-[var(--ink-primary)]">
              {xpSummary.displayedXp} XP
              {xpSummary.pendingXp > 0 && (
                <span className="text-[var(--highlight-primary)] ml-1.5">
                  (+{xpSummary.pendingXp} pending)
                </span>
              )}
            </p>
            <p className="font-mono text-[10px] tabular-nums text-[var(--ink-muted)]">
              {xpSummary.committedXp} permanent · {xpToNextRank} XP to LV {levelInfo.level + 1}
            </p>
          </Link>
          <Button size="sm" variant="ghost" onClick={() => setCustomizeOpen(true)}>
            <ArrowUpDown className="w-3.5 h-3.5" />
            Customize
          </Button>
        </div>
      </header>

      {/* Paused Calibration Resume Banner (only when paused) */}
      {hasPausedCalibration && (
        <ChamferPanel
          chamfer="sm"
          accentTop
          className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div>
            <p className="font-display text-sm font-semibold text-[var(--ink-primary)]">
              Resume your AI Personal Calibration
            </p>
            <p className="text-xs text-[var(--ink-secondary)] mt-0.5">
              Your interview progress is saved locally. Pick up right where you paused.
            </p>
          </div>
          <Button size="sm" onClick={() => navigate('/onboarding')} className="shrink-0">
            <Sparkles className="w-3.5 h-3.5" />
            Resume Calibration
          </Button>
        </ChamferPanel>
      )}

      {/* ================================================================== */}
      {/* TIER 1 — PRIMARY: TODAY'S FOCUS                                    */}
      {/* ================================================================== */}
      <section aria-labelledby="tier-primary-heading" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <p
            id="tier-primary-heading"
            className="font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)] font-semibold"
          >
            Today&apos;s Focus
          </p>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="ghost" onClick={() => navigate('/planner')}>
              <Plus className="w-3.5 h-3.5" />
              Add Task
            </Button>
            <Button size="sm" variant="secondary" onClick={() => navigate('/focus')}>
              <Timer className="w-3.5 h-3.5" />
              Focus Timer
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          {/* Single Clearest Recommended Next Action */}
          <ChamferPanel
            chamfer="lg"
            brackets
            accentTop
            accentColor={urgencyAccent}
            className={`${isWidgetVisible('priorities') ? 'lg:col-span-7' : 'lg:col-span-12'} min-w-0 p-4 sm:p-6 flex flex-col justify-between gap-4`}
            data-testid="dashboard-next-action"
          >
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span
                  className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.14em] font-semibold"
                  style={{ color: urgencyAccent }}
                >
                  <span
                    className="w-2 h-2 inline-block shrink-0"
                    style={{ backgroundColor: urgencyAccent }}
                    aria-hidden="true"
                  />
                  Recommended Next Action · {primaryAction.contextTag}
                </span>

                {(primaryAction.estimatedLabel || primaryAction.progressLabel) && (
                  <span className="font-mono text-[11px] tabular-nums text-[var(--ink-secondary)]">
                    {primaryAction.progressLabel ?? primaryAction.estimatedLabel}
                  </span>
                )}
              </div>

              <div className="space-y-1.5">
                <h2 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-[var(--ink-primary)] leading-snug">
                  {primaryAction.title}
                </h2>
                <p className="text-sm text-[var(--ink-secondary)] leading-relaxed max-w-2xl">
                  {primaryAction.whyItMatters}
                </p>
              </div>
            </div>

            {/* Direct Action Execution Right Inside the Primary Focus Card */}
            <div className="pt-3 border-t border-[var(--border-subtle)] space-y-3">
              {primaryTask ? (
                <div className="flex flex-wrap items-center gap-2.5">
                  <Button
                    onClick={() => {
                      playInterfaceSound('complete');
                      toggleTask(primaryTask);
                    }}
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    {primaryAction.ctaLabel}
                  </Button>
                  <Button variant="secondary" onClick={() => navigate('/focus')}>
                    <Timer className="w-4 h-4" />
                    Focus on This ({primaryTask.estimatedMinutes}m)
                  </Button>
                  <Link
                    to="/planner"
                    className="text-xs font-mono uppercase tracking-[0.08em] text-[var(--ink-muted)] hover:text-[var(--accent-primary)] ml-auto"
                  >
                    Open Planner
                  </Link>
                </div>
              ) : primaryHabitItem ? (
                <div className="space-y-2">
                  <HabitProgressControl
                    habit={primaryHabitItem.habit}
                    currentValue={primaryHabitItem.stats.todayValue}
                    completed={primaryHabitItem.stats.todayCompleted}
                    onCommitValue={(val) => logHabitProgress(primaryHabitItem.habit, today, val)}
                    variant="full"
                  />
                </div>
              ) : primaryAction.kind === 'start_setup' ? (
                <div className="flex flex-wrap items-center gap-2.5">
                  <Button onClick={() => navigate('/onboarding')}>
                    <Sparkles className="w-4 h-4" />
                    Start AI Calibration
                  </Button>
                  <Button variant="secondary" onClick={() => navigate('/habits')}>
                    <Plus className="w-4 h-4" />
                    Add First Habit
                  </Button>
                  <Button variant="ghost" onClick={loadSampleData}>
                    Load Sample Data
                  </Button>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-2.5">
                  <Button onClick={() => navigate(primaryAction.route)}>
                    {primaryAction.ctaLabel}
                    <ArrowRight className="w-4 h-4" />
                  </Button>
                  {primaryAction.kind === 'all_clear' && (
                    <Button variant="secondary" onClick={() => navigate('/planner')}>
                      Plan Tomorrow
                    </Button>
                  )}
                </div>
              )}
            </div>
          </ChamferPanel>

          {/* Top Today Priorities (capped to top 4 items) */}
          {isWidgetVisible('priorities') && (
            <ChamferPanel chamfer="md" accentTop className="lg:col-span-5 min-w-0 p-4 sm:p-5 flex flex-col justify-between gap-3">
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
                      className="text-xs font-mono uppercase tracking-[0.08em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline inline-flex items-center gap-1"
                    >
                      Planner <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  }
                />

                {guidance.topTodayItems.length === 0 ? (
                  <EmptyState
                    title="Nothing queued yet"
                    description="Add 1–3 priorities in your Daily Planner or create a daily habit."
                    action={
                      <Button size="sm" onClick={() => navigate('/planner')}>
                        Plan Today
                      </Button>
                    }
                  />
                ) : (
                  <ul className="space-y-2">
                    {guidance.topTodayItems.map((item) => {
                      if (item.task) {
                        const task = item.task;
                        const isOverdue = item.kind === 'overdue_task';
                        return (
                          <li
                            key={item.id}
                            className="relative flex items-center justify-between gap-2.5 px-3 py-2.5 chamfer-xs bg-[var(--surface-canvas)] border border-[var(--border-subtle)] hud-interactive"
                          >
                            <span
                              aria-hidden="true"
                              className="absolute left-0 top-1.5 bottom-1.5 w-[2.5px]"
                              style={{
                                backgroundColor: task.completed
                                  ? 'var(--signal-emerald)'
                                  : isOverdue
                                    ? 'var(--signal-coral)'
                                    : PRIORITY_ACCENTS[task.priority] ?? 'var(--ink-muted)',
                              }}
                            />
                            <button
                              type="button"
                              onClick={() => toggleTask(task)}
                              aria-label={`${task.completed ? 'Mark incomplete' : 'Complete'} ${task.title}`}
                              className="flex items-center gap-2.5 text-left min-w-0 flex-1 cursor-pointer min-h-[34px]"
                            >
                              {task.completed ? (
                                <CheckCircle2 className="w-4 h-4 text-[var(--signal-emerald)] shrink-0" />
                              ) : isOverdue ? (
                                <AlertTriangle className="w-4 h-4 text-[var(--signal-coral)] shrink-0" />
                              ) : (
                                <Circle className="w-4 h-4 text-[var(--ink-muted)] shrink-0" />
                              )}
                              <div className="min-w-0">
                                <p
                                  className={`text-sm font-medium truncate ${
                                    task.completed ? 'line-through text-[var(--ink-muted)]' : 'text-[var(--ink-primary)]'
                                  }`}
                                >
                                  {task.title}
                                </p>
                                <p className="text-[11px] font-mono text-[var(--ink-muted)] truncate">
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
                            className="px-3 py-2.5 chamfer-xs bg-[var(--surface-canvas)] border border-[var(--border-subtle)] space-y-2"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <Link
                                to={`/habits/${hItem.habit.id}`}
                                className="text-sm font-medium text-[var(--ink-primary)] hover:text-[var(--accent-primary)] truncate"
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
              </div>
            </ChamferPanel>
          )}
        </div>
      </section>

      {/* ================================================================== */}
      {/* TIER 2 — SECONDARY: DAILY PROGRESS (Single Non-Redundant Summary)  */}
      {/* ================================================================== */}
      <section aria-labelledby="tier-secondary-heading" className="space-y-3">
        <p
          id="tier-secondary-heading"
          className="font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--ink-muted)] font-semibold"
        >
          Daily Progress
        </p>

        <ChamferPanel chamfer="md" className="p-4 sm:p-5">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
            <div className="lg:col-span-5 min-w-0 flex justify-center">
              <HexReactorDial
                habitPct={habitPct}
                taskPct={taskPct}
                focusPct={focusPct}
                overallPct={dailySummary.overallProgressPercent}
              />
            </div>

            <div className="lg:col-span-7 min-w-0 grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Habits Summary */}
              <Link
                to="/habits"
                className="p-3.5 chamfer-sm bg-[var(--surface-canvas)] border border-[var(--border-subtle)] hud-interactive space-y-2 transition-colors"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">
                    <Repeat className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                    Habits
                  </span>
                  <span className="font-mono text-xs font-bold tabular-nums text-[var(--ink-primary)]">
                    {dailySummary.habitsCompleted}/{dailySummary.habitsScheduled}
                  </span>
                </div>
                <SegmentedGauge percent={habitPct} segments={10} height={5} label={`Habits ${habitPct}%`} />
                <p className="text-[11px] text-[var(--ink-secondary)]">
                  {dailySummary.habitsScheduled === 0
                    ? 'No habits scheduled today'
                    : `${habitPct}% of today's habits met`}
                </p>
              </Link>

              {/* Tasks Summary */}
              <Link
                to="/planner"
                className="p-3.5 chamfer-sm bg-[var(--surface-canvas)] border border-[var(--border-subtle)] hud-interactive space-y-2 transition-colors"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">
                    <CheckSquare className="w-3.5 h-3.5 text-[var(--highlight-primary)]" />
                    Tasks
                  </span>
                  <span className="font-mono text-xs font-bold tabular-nums text-[var(--ink-primary)]">
                    {dailySummary.tasksCompleted}/{dailySummary.tasksTotalToday}
                  </span>
                </div>
                <SegmentedGauge
                  percent={taskPct}
                  segments={10}
                  height={5}
                  color="var(--highlight-primary)"
                  label={`Tasks ${taskPct}%`}
                />
                <p className="text-[11px] text-[var(--ink-secondary)]">
                  {dailySummary.overdueTasksCount > 0
                    ? `${dailySummary.overdueTasksCount} overdue from earlier days`
                    : dailySummary.tasksTotalToday === 0
                      ? 'No tasks planned today'
                      : `${taskPct}% of today's plan done`}
                </p>
              </Link>

              {/* Focus Summary */}
              <Link
                to="/focus"
                className="p-3.5 chamfer-sm bg-[var(--surface-canvas)] border border-[var(--border-subtle)] hud-interactive space-y-2 transition-colors"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">
                    <Timer className="w-3.5 h-3.5 text-[var(--signal-emerald)]" />
                    Deep Focus
                  </span>
                  <span className="font-mono text-xs font-bold tabular-nums text-[var(--ink-primary)]">
                    {dailySummary.focusMinutesToday}/{dailySummary.focusGoalMinutes}m
                  </span>
                </div>
                <SegmentedGauge
                  percent={focusPct}
                  segments={10}
                  height={5}
                  color="var(--signal-emerald)"
                  label={`Focus ${focusPct}%`}
                />
                <p className="text-[11px] text-[var(--ink-secondary)]">
                  {dailySummary.focusMinutesToday >= dailySummary.focusGoalMinutes
                    ? 'Daily focus target achieved'
                    : `${Math.max(0, dailySummary.focusGoalMinutes - dailySummary.focusMinutesToday)}m remaining today`}
                </p>
              </Link>

              {/* Goals & Today's Schedule Summary */}
              <Link
                to="/goals"
                className="p-3.5 chamfer-sm bg-[var(--surface-canvas)] border border-[var(--border-subtle)] hud-interactive space-y-2 transition-colors"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">
                    <Target className="w-3.5 h-3.5 text-[var(--signal-cobalt)]" />
                    Goals &amp; Schedule
                  </span>
                  <span className="font-mono text-xs font-bold tabular-nums text-[var(--ink-primary)]">
                    {dailySummary.activeGoalsCount} active
                  </span>
                </div>
                <SegmentedGauge
                  percent={dailySummary.averageGoalProgress}
                  segments={10}
                  height={5}
                  color="var(--signal-cobalt)"
                  label={`Goals ${dailySummary.averageGoalProgress}%`}
                />
                <p className="text-[11px] text-[var(--ink-secondary)] truncate">
                  {guidance.todayEvents[0]
                    ? `Next: ${guidance.todayEvents[0].startTime} ${guidance.todayEvents[0].title}`
                    : `${dailySummary.averageGoalProgress}% average milestone progress`}
                </p>
              </Link>
            </div>
          </div>
        </ChamferPanel>
      </section>

      {/* ================================================================== */}
      {/* TIER 3 — TERTIARY: SUPPORTING INFORMATION                          */}
      {/* ================================================================== */}
      <section aria-labelledby="tier-tertiary-heading" className="space-y-4 pt-2 border-t border-[var(--border-subtle)]">
        <div className="flex items-center justify-between gap-2">
          <p
            id="tier-tertiary-heading"
            className="font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--ink-muted)] font-semibold"
          >
            Supporting Insights &amp; Tools
          </p>
          <div className="flex items-center gap-3 text-xs font-mono">
            <Link to="/analytics" className="text-[var(--ink-muted)] hover:text-[var(--accent-primary)] inline-flex items-center gap-1">
              <BarChart3 className="w-3.5 h-3.5" />
              Analytics
            </Link>
            <Link to="/calendar" className="text-[var(--ink-muted)] hover:text-[var(--accent-primary)] inline-flex items-center gap-1">
              <Calendar className="w-3.5 h-3.5" />
              Calendar
            </Link>
            <Link to="/coach" className="text-[var(--ink-muted)] hover:text-[var(--accent-primary)] inline-flex items-center gap-1">
              <MessageSquare className="w-3.5 h-3.5" />
              AI Coach
            </Link>
          </div>
        </div>

        {/* Daily Affirmation (Tertiary placement so it inspires without blocking primary action) */}
        <DailyAffirmationCard />

        {/* Customizable Supporting Modules */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start grid-flow-dense">
          {tertiaryWidgets.map((widgetId) => {
            if (widgetId === 'habits') {
              return (
                <ChamferPanel key={widgetId} chamfer="md" className="lg:col-span-6 min-w-0 p-4 sm:p-5">
                  <SectionHeader
                    title="Today's Habits"
                    subtitle={`${dailySummary.habitsCompleted} of ${dailySummary.habitsScheduled} completed`}
                    action={
                      <Link
                        to="/habits"
                        className="text-xs font-mono uppercase tracking-[0.08em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline inline-flex items-center gap-1"
                      >
                        All Habits <ArrowRight className="w-3.5 h-3.5" />
                      </Link>
                    }
                  />
                  {guidance.scheduledHabits.length === 0 ? (
                    <EmptyState
                      icon={<Repeat className="w-7 h-7" />}
                      title="No habits scheduled today"
                      description="Create a sustainable daily, weekday, or weekly habit."
                      action={
                        <Button size="sm" onClick={() => navigate('/habits')}>
                          Create Habit
                        </Button>
                      }
                    />
                  ) : (
                    <ul className="space-y-2.5">
                      {guidance.scheduledHabits.slice(0, 5).map((item) => (
                        <li
                          key={item.habit.id}
                          className="p-3 chamfer-xs bg-[var(--surface-canvas)] border border-[var(--border-subtle)] space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <Link
                                to={`/habits/${item.habit.id}`}
                                className="text-sm font-medium text-[var(--ink-primary)] hover:text-[var(--accent-primary)] truncate block"
                              >
                                {item.habit.name}
                              </Link>
                              <p className="text-[11px] font-mono tabular-nums text-[var(--ink-muted)]">
                                {item.stats.currentStreak}{' '}
                                {item.stats.streakUnit === 'weeks'
                                  ? item.stats.currentStreak === 1
                                    ? 'week'
                                    : 'weeks'
                                  : item.stats.currentStreak === 1
                                    ? 'day'
                                    : 'days'}{' '}
                                streak ·{' '}
                                {formatHabitProgressLabel(
                                  item.stats.todayValue,
                                  item.habit.targetValue,
                                  item.habit.unit,
                                )}
                              </p>
                            </div>
                            <ProgressRing percent={item.percent} size={36} strokeWidth={3} color={item.habit.color} />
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
                <ChamferPanel key={widgetId} chamfer="md" className="lg:col-span-6 min-w-0 p-4 sm:p-5">
                  <SectionHeader
                    title="Active Goals"
                    subtitle="Milestone progress across your horizons"
                    action={
                      <Link
                        to="/goals"
                        className="text-xs font-mono uppercase tracking-[0.08em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline inline-flex items-center gap-1"
                      >
                        Manage Goals <ArrowRight className="w-3.5 h-3.5" />
                      </Link>
                    }
                  />
                  {guidance.activeGoals.length === 0 ? (
                    <EmptyState
                      icon={<Target className="w-7 h-7" />}
                      title="No active goals yet"
                      description="Define a short, medium, or long-term goal with milestones."
                      action={
                        <Button size="sm" onClick={() => navigate('/goals')}>
                          Add Goal
                        </Button>
                      }
                    />
                  ) : (
                    <div className="space-y-3">
                      {guidance.activeGoals.slice(0, 4).map(({ goal, nextMilestone }) => {
                        const prog = calculateGoalProgress(goal, data.milestones, data.tasks, today);
                        return (
                          <Link
                            key={goal.id}
                            to={`/goals/${goal.id}`}
                            className="flex items-center justify-between gap-4 p-3.5 chamfer-sm bg-[var(--surface-canvas)] border border-[var(--border-subtle)] hud-interactive transition-colors"
                          >
                            <div className="min-w-0 flex-1 space-y-1.5">
                              <p className="text-sm font-semibold text-[var(--ink-primary)] truncate">{goal.title}</p>
                              <p className="text-[11px] font-mono text-[var(--ink-muted)] truncate">
                                {prog.completedMilestones}/{prog.totalMilestones} milestones
                                {nextMilestone ? ` · Next: ${nextMilestone.title}` : ` · Target ${goal.targetDate}`}
                              </p>
                              <SegmentedGauge
                                percent={prog.percentComplete}
                                segments={12}
                                height={5}
                                label={`${goal.title} progress`}
                              />
                            </div>
                            <ProgressRing percent={prog.percentComplete} size={44} strokeWidth={3.5} />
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
                <ChamferPanel key={widgetId} chamfer="md" className="lg:col-span-4 min-w-0 p-4 sm:p-5 space-y-3">
                  <SectionHeader
                    title="Upcoming Schedule"
                    subtitle="Time-blocked commitments"
                    action={
                      <Link
                        to="/calendar"
                        className="text-xs font-mono uppercase tracking-[0.08em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline"
                      >
                        Calendar
                      </Link>
                    }
                  />
                  {upcomingEvents.length === 0 ? (
                    <p className="text-xs text-[var(--ink-muted)] leading-relaxed">
                      No upcoming events on your calendar. Add commitments in Calendar so your next action stays schedule-aware.
                    </p>
                  ) : (
                    <ul className="divide-y divide-[var(--border-subtle)]">
                      {upcomingEvents.map((ev) => (
                        <li key={ev.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                          <span className="font-medium text-[var(--ink-primary)] truncate">{ev.title}</span>
                          <span className="font-mono tabular-nums text-[var(--ink-muted)] shrink-0">
                            {ev.date === today ? `${ev.startTime}` : ev.date.slice(5)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                  <Button size="sm" variant="secondary" onClick={() => navigate('/focus')}>
                    <Clock className="w-3.5 h-3.5" />
                    Launch Focus Session
                  </Button>
                </ChamferPanel>
              );
            }

            if (widgetId === 'weekly') {
              return (
                <ChamferPanel key={widgetId} chamfer="md" className="lg:col-span-4 min-w-0 p-4 sm:p-5 space-y-3">
                  <SectionHeader
                    title="7-Day Rhythm"
                    subtitle="Recorded habit consistency"
                    action={
                      <Link
                        to="/analytics"
                        className="text-xs font-mono uppercase tracking-[0.08em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline"
                      >
                        Analytics
                      </Link>
                    }
                  />
                  <div className="grid grid-cols-7 gap-2 items-end h-24 pt-1">
                    {weekAnalytics.dailySeries.map((pt) => (
                      <div key={pt.date} className="flex flex-col items-center gap-1 h-full justify-end">
                        <div className="w-full bg-[var(--surface-subtle)] border border-[var(--border-subtle)] h-16 flex items-end overflow-hidden">
                          <div
                            className="w-full bg-[var(--accent-primary)] transition-all duration-500"
                            style={{ height: `${Math.max(pt.habitRate > 0 ? 12 : 4, pt.habitRate)}%` }}
                            title={`${pt.label}: ${pt.habitRate}% habits`}
                          />
                        </div>
                        <span className="text-[10px] font-mono text-[var(--ink-muted)]">{pt.label.split(' ')[1]}</span>
                      </div>
                    ))}
                  </div>
                  <p className="text-xs text-[var(--ink-secondary)]">
                    7-day average:{' '}
                    <strong className="font-mono tabular-nums text-[var(--ink-primary)]">
                      {weekAnalytics.avgHabitConsistency}%
                    </strong>
                  </p>
                </ChamferPanel>
              );
            }

            if (widgetId === 'coach') {
              return (
                <ChamferPanel key={widgetId} chamfer="md" className="lg:col-span-4 min-w-0 p-4 sm:p-5 flex flex-col justify-between gap-3">
                  <div className="space-y-2.5">
                    <SectionHeader
                      title="AI Personal Coach"
                      subtitle={`Voice: ${data.preferences.coachingTone}`}
                      action={
                        <Link
                          to="/coach"
                          className="text-xs font-mono uppercase tracking-[0.08em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline"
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
                      habit completions,{' '}
                      <strong className="font-mono tabular-nums text-[var(--ink-primary)]">
                        {weekAnalytics.tasksCompleted}
                      </strong>{' '}
                      tasks, and{' '}
                      <strong className="font-mono tabular-nums text-[var(--ink-primary)]">
                        {weekAnalytics.totalFocusMinutes}m
                      </strong>{' '}
                      of focus.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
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
                      Daily Check-In
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => navigate('/reports/weekly')}>
                      Weekly Review
                    </Button>
                  </div>
                </ChamferPanel>
              );
            }

            if (widgetId === 'achievements') {
              return (
                <ChamferPanel key={widgetId} chamfer="md" className="lg:col-span-4 p-4 sm:p-5 space-y-3">
                  <SectionHeader
                    title="Experience & Standing"
                    subtitle={
                      xpSummary.hasProvisionalLevelPreview
                        ? `LV ${levelInfo.level} permanent · LV ${xpSummary.provisionalLevel.level} preview`
                        : `LV ${levelInfo.level} · ${levelInfo.title}`
                    }
                    action={
                      <Link
                        to="/achievements"
                        className="text-xs font-mono uppercase tracking-[0.08em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline"
                      >
                        Ledger
                      </Link>
                    }
                  />
                  <div className="space-y-2 p-2.5 chamfer-xs bg-[var(--surface-canvas)] border border-[var(--border-subtle)]">
                    <div className="grid grid-cols-3 gap-2 text-xs font-mono tabular-nums">
                      <div>
                        <p className="text-[10px] uppercase text-[var(--ink-muted)]">Permanent</p>
                        <p className="font-bold text-[var(--ink-primary)]">{xpSummary.committedXp}</p>
                      </div>
                      <div>
                        <p className="text-[10px] uppercase text-[var(--ink-muted)]">Pending</p>
                        <p className="font-bold text-[var(--highlight-primary)]">+{xpSummary.pendingXp}</p>
                      </div>
                      <div>
                        <p className="text-[10px] uppercase text-[var(--ink-muted)]">Today</p>
                        <p className="font-bold text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">
                          +{xpSummary.earnedTodayTotalXp}
                        </p>
                      </div>
                    </div>
                    <DualXpGauge
                      committedPercent={levelInfo.progressPercent}
                      pendingPercent={xpSummary.pendingBarPercent}
                      segments={16}
                      height={6}
                      label={`Experience progress: ${xpSummary.committedXp} permanent, ${xpSummary.pendingXp} pending`}
                    />
                  </div>
                  <div className="flex items-center justify-between text-xs p-2.5 chamfer-xs bg-[var(--surface-canvas)] border border-[var(--border-subtle)]">
                    <span className="flex items-center gap-2 text-[var(--ink-secondary)]">
                      <Shield className="w-3.5 h-3.5 text-[var(--highlight-primary)]" />
                      Streak Shields
                    </span>
                    <span className="font-mono font-bold tabular-nums text-[var(--ink-primary)]">
                      {data.profile.streakShields}
                    </span>
                  </div>
                  {unlockedDefs.length === 0 ? (
                    <p className="text-xs text-[var(--ink-muted)] leading-relaxed">
                      Achievements unlock permanently when your day settles with completed actions.
                    </p>
                  ) : (
                    <ul className="space-y-2">
                      {unlockedDefs.map(({ def }) => (
                        <li key={def.id} className="flex items-center gap-2 text-xs">
                          <HexBadge size={24} active color="var(--highlight-primary)">
                            <Trophy className="w-3 h-3" />
                          </HexBadge>
                          <span className="font-medium text-[var(--ink-primary)] truncate">{def.title}</span>
                          <span className="text-[var(--accent-strong)] dark:text-[var(--accent-primary)] ml-auto font-mono tabular-nums shrink-0">
                            +{def.xpReward} XP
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

      {/* Isolated Future Advertisement Slot (Hidden unless developer preview enabled) */}
      <AdSlot
        placementId="dashboard_footer"
        adapter={services.ads}
        developerPreview={data.preferences.developerAdPreview}
      />

      {/* Customize Dashboard Layout Dialog */}
      <Dialog
        open={customizeOpen}
        onClose={() => setCustomizeOpen(false)}
        title="Customize Dashboard"
        description="Reorder or hide sections to keep your daily workspace calm and focused."
      >
        <div className="space-y-2.5">
          {data.preferences.dashboardOrder.map((id, idx) => {
            const isHidden = data.preferences.hiddenWidgets.includes(id);
            return (
              <div
                key={id}
                className="flex items-center justify-between gap-3 p-3 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-canvas)]"
              >
                <label className="flex items-center gap-2.5 text-sm font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={!isHidden}
                    onChange={() => toggleWidgetVisibility(id)}
                    className="h-4 w-4 accent-[var(--accent-primary)]"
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
