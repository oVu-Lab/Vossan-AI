import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  ArrowUpDown,
  BarChart3,
  Check,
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
  Wind,
} from 'lucide-react';
import { computeAnalyticsRange, getPresetRange } from '../../domain/analytics';
import { formatDisplayDate, getGreetingForHour, toDateKey } from '../../domain/dates';
import { ACHIEVEMENT_CATALOG } from '../../domain/gamification';
import { calculateGoalProgress } from '../../domain/goals';
import { calculateHabitStats, isHabitScheduledOnDate } from '../../domain/habits';
import type { DashboardWidgetId } from '../../domain/types';
import { DailyAffirmationCard } from '../components/DailyAffirmationCard';
import { useApp } from '../context/AppContext';
import { AdSlot, Button, Dialog, EmptyState, ProgressRing, SectionHeader } from '../design-system/primitives';
import {
  ChamferPanel,
  HexBadge,
  HexReactorDial,
  SegmentedGauge,
  TelemetryMetric,
} from '../design-system/hud';
import { OrbitalSignalSigil } from '../design-system/OrbitalSignalSigil';
import { mapLevelToSigilTier, ORBITAL_SIGIL_SPECS } from '../design-system/orbitalSigilSpec';
import { playInterfaceSound } from '../design-system/sound';

const WIDGET_LABELS: Record<DashboardWidgetId, string> = {
  priorities: "Today's Priorities",
  habits: 'Active Habits',
  goals: 'Goal Overview',
  focus: 'Focus & Recovery',
  coach: 'AI Coach Insight',
  weekly: '7-Day Rhythm',
  achievements: 'Recent Achievements',
};

const PRIORITY_ACCENTS: Record<string, string> = {
  high: 'var(--signal-coral)',
  medium: 'var(--highlight-primary)',
  low: 'var(--ink-muted)',
};

export const DashboardPage: React.FC = () => {
  const { data, services, levelInfo, ascensionTriggerId, logHabitProgress, toggleTask, updatePreferences, loadSampleData } = useApp();
  const navigate = useNavigate();
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const liveSigil = mapLevelToSigilTier(levelInfo.level);
  const sigilTheme = ORBITAL_SIGIL_SPECS[liveSigil.tier].theme;

  const today = toDateKey();
  const greeting = getGreetingForHour();

  const metrics = useMemo(() => {
    if (!data) return null;
    const activeHabits = data.habits.filter((h) => !h.archived);
    const scheduledToday = activeHabits.filter((h) => isHabitScheduledOnDate(h, today));
    const completedTodayHabits = scheduledToday.filter((h) =>
      data.habitLogs.some((l) => l.habitId === h.id && l.date === today && l.completed),
    );
    const todayTasks = data.tasks.filter((t) => t.date === today).sort((a, b) => a.order - b.order);
    const completedTasks = todayTasks.filter((t) => t.completed);

    const todayFocusMinutes = data.focusSessions
      .filter((f) => f.date === today && f.completed && f.mode !== 'break')
      .reduce((sum, f) => sum + f.durationMinutes, 0);
    const focusGoal = Math.max(15, data.focusSettings.dailyGoalMinutes || 60);

    const habitPct =
      scheduledToday.length === 0 ? 0 : Math.round((completedTodayHabits.length / scheduledToday.length) * 100);
    const taskPct = todayTasks.length === 0 ? 0 : Math.round((completedTasks.length / todayTasks.length) * 100);
    const focusPct = Math.min(100, Math.round((todayFocusMinutes / focusGoal) * 100));

    const divisors = [scheduledToday.length > 0, todayTasks.length > 0, true].filter(Boolean).length;
    const overallPct = Math.round(
      ((scheduledToday.length > 0 ? habitPct : 0) + (todayTasks.length > 0 ? taskPct : 0) + focusPct) / divisors,
    );

    const range7 = getPresetRange('7d', today);
    const weekAnalytics = computeAnalyticsRange(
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

    return {
      activeHabits,
      scheduledToday,
      completedTodayHabits,
      todayTasks,
      completedTasks,
      todayFocusMinutes,
      focusGoal,
      habitPct,
      taskPct,
      focusPct,
      overallPct,
      weekAnalytics,
    };
  }, [data, today]);

  if (!data || !metrics) return null;

  const isFreshEmpty = data.habits.length === 0 && data.tasks.length === 0 && data.goals.length === 0;
  const hasPausedCalibration = Boolean(
    data.calibrationSession &&
      data.calibrationSession.stage !== 'complete' &&
      (data.calibrationSession.messages.length > 0 || Boolean(data.calibrationSession.pausedAt)),
  );
  const visibleWidgets = data.preferences.dashboardOrder.filter((id) => !data.preferences.hiddenWidgets.includes(id));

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

  const activeGoals = data.goals.filter((g) => g.status === 'active').slice(0, 4);
  const upcomingEvents = data.calendarEvents
    .filter((e) => e.date >= today)
    .sort((a, b) => `${a.date}${a.startTime}`.localeCompare(`${b.date}${b.startTime}`))
    .slice(0, 3);

  const unlockedDefs = data.userAchievements
    .map((ua) => ({ ua, def: ACHIEVEMENT_CATALOG.find((c) => c.id === ua.id) }))
    .filter((x): x is { ua: (typeof data.userAchievements)[number]; def: (typeof ACHIEVEMENT_CATALOG)[number] } =>
      Boolean(x.def),
    )
    .slice(-3)
    .reverse();

  const pendingHighTask = metrics.todayTasks.find((t) => !t.completed && t.priority === 'high');
  const pendingHabit = metrics.scheduledToday.find(
    (h) => !data.habitLogs.some((l) => l.habitId === h.id && l.date === today && l.completed),
  );

  const xpToNextRank = Math.max(0, levelInfo.xpForNextLevel - levelInfo.currentXp);

  const constellationModules = [
    {
      to: '/planner',
      label: 'Planner',
      metric: `${metrics.completedTasks.length}/${metrics.todayTasks.length} tasks`,
      active: metrics.todayTasks.length > 0 && metrics.completedTasks.length < metrics.todayTasks.length,
      color: 'var(--highlight-primary)',
      icon: CheckSquare,
    },
    {
      to: '/habits',
      label: 'Habits',
      metric: `${metrics.completedTodayHabits.length}/${metrics.scheduledToday.length} today`,
      active: metrics.completedTodayHabits.length > 0,
      color: 'var(--accent-primary)',
      icon: Repeat,
    },
    {
      to: '/goals',
      label: 'Goals',
      metric: `${activeGoals.length} active`,
      active: activeGoals.length > 0,
      color: 'var(--signal-cobalt)',
      icon: Target,
    },
    {
      to: '/focus',
      label: 'Focus',
      metric: `${metrics.todayFocusMinutes}m logged`,
      active: metrics.todayFocusMinutes > 0,
      color: 'var(--signal-emerald)',
      icon: Timer,
    },
    {
      to: '/coach',
      label: 'AI Coach',
      metric: `${data.conversations.length} threads`,
      active: true,
      color: 'var(--accent-primary)',
      icon: MessageSquare,
    },
    {
      to: '/analytics',
      label: 'Analytics',
      metric: `${metrics.weekAnalytics.avgHabitConsistency}% 7d`,
      active: metrics.weekAnalytics.avgHabitConsistency > 0,
      color: 'var(--signal-teal)',
      icon: BarChart3,
    },
  ];

  return (
    <div className="space-y-4">
      {/* Signature Meridian Command Deck Hero */}
      <ChamferPanel chamfer="lg" brackets accentTop className="p-4 sm:p-5">
        <div className="grid lg:grid-cols-12 gap-5 items-center">
          {/* Left Column: Operator Clearance, Greeting, Segmented XP Gauge & Actions */}
          <div className="lg:col-span-7 space-y-3.5 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--border-subtle)]">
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
                  <p className="font-mono text-[11px] tracking-[0.14em] uppercase text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">
                    {formatDisplayDate(today)}
                  </p>
                  <p className="font-display text-sm sm:text-base font-semibold text-[var(--ink-primary)] truncate">
                    {levelInfo.title}
                  </p>
                  <p className={`sigil-tier-${liveSigil.tier} font-mono text-[10px] uppercase tracking-[0.12em] mt-0.5 text-[var(--sigil-primary)]`}>
                    T{liveSigil.tier} · LV {String(levelInfo.level).padStart(2, '0')} · {sigilTheme.family}
                  </p>
                </div>
              </div>

              <div className="text-left sm:text-right shrink-0">
                <p className="font-display text-xl sm:text-2xl font-bold tabular-nums text-[var(--ink-primary)] leading-none">
                  {levelInfo.currentXp}{' '}
                  <span className="font-mono text-xs font-medium text-[var(--ink-muted)]">XP</span>
                </p>
                <p className="font-mono text-[11px] tabular-nums text-[var(--ink-muted)] mt-1">
                  {xpToNextRank} XP to Level {levelInfo.level + 1}
                </p>
              </div>
            </div>

            <SegmentedGauge
              percent={levelInfo.progressPercent}
              segments={20}
              height={8}
              label={`Rank progression: ${levelInfo.progressPercent}%`}
            />

            <div className="space-y-1.5">
              <h1 className="font-display text-xl sm:text-3xl font-bold tracking-tight text-[var(--ink-primary)] leading-tight">
                {greeting}, {data.profile.displayName}.
              </h1>
              <p className="text-sm text-[var(--ink-secondary)] max-w-xl leading-snug">
                {pendingHighTask
                  ? `Primary recorded priority today: "${pendingHighTask.title}" (${pendingHighTask.estimatedMinutes} min).`
                  : pendingHabit
                    ? `Next scheduled rhythm: "${pendingHabit.name}". One calm check-in advances your daily core.`
                    : 'Your slate is clear. Set one meaningful intention in your planner or initiate a focus session.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" onClick={() => navigate('/planner')}>
                <Plus className="w-4 h-4" />
                Plan Today
              </Button>
              <Button size="sm" variant="secondary" onClick={() => navigate('/focus')}>
                <Timer className="w-4 h-4" />
                Start Focus
              </Button>
              <Button size="sm" variant="ghost" onClick={() => navigate('/breathing')}>
                <Wind className="w-4 h-4" />
                2-Min Breath
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setCustomizeOpen(true)}>
                <ArrowUpDown className="w-4 h-4" />
                Customize
              </Button>
            </div>
          </div>

          {/* Right Column: Meridian Hex-Core Momentum Reactor */}
          <div className="lg:col-span-5 flex justify-center">
            <HexReactorDial
              habitPct={metrics.habitPct}
              taskPct={metrics.taskPct}
              focusPct={metrics.focusPct}
              overallPct={metrics.overallPct}
            />
          </div>
        </div>

        {/* Live Telemetry Metric Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 mt-4 pt-4 border-t border-[var(--border-subtle)]">
          <TelemetryMetric
            label="Habits Today"
            value={`${metrics.completedTodayHabits.length}/${metrics.scheduledToday.length}`}
            detail={`${metrics.habitPct}% scheduled complete`}
            accentColor="var(--accent-primary)"
            icon={<Repeat className="w-4 h-4" />}
          />
          <TelemetryMetric
            label="Tasks Done"
            value={`${metrics.completedTasks.length}/${metrics.todayTasks.length}`}
            detail={`${metrics.taskPct}% planned complete`}
            accentColor="var(--highlight-primary)"
            icon={<CheckSquare className="w-4 h-4" />}
          />
          <TelemetryMetric
            label="Focus Logged"
            value={`${metrics.todayFocusMinutes}m`}
            detail={`Target ${metrics.focusGoal}m daily`}
            accentColor="var(--signal-emerald)"
            icon={<Timer className="w-4 h-4" />}
          />
          <TelemetryMetric
            label="Streak Shields"
            value={data.profile.streakShields}
            detail="Active streak protection"
            accentColor="var(--signal-cobalt)"
            icon={<Shield className="w-4 h-4" />}
          />
        </div>
      </ChamferPanel>

      {/* Module Constellation Quick-Launch Bus */}
      <section aria-label="Module constellation" className="relative">
        <div className="hidden lg:block pointer-events-none absolute left-8 right-8 top-1/2 -translate-y-1/2 h-[1px] bg-[var(--border-subtle)] overflow-hidden">
          <span
            aria-hidden="true"
            className="hud-photon-packet block w-28 h-full"
            style={{
              background:
                'linear-gradient(90deg, transparent 0%, var(--accent-primary) 50%, transparent 100%)',
            }}
          />
        </div>

        <div className="relative z-10 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          {constellationModules.map((mod) => {
            const Icon = mod.icon;
            return (
              <Link
                key={mod.to}
                to={mod.to}
                className="hud-surface chamfer-sm hud-interactive p-3 flex items-center gap-2.5 min-w-0 transition-colors"
              >
                <HexBadge size={36} active={mod.active} color={mod.color}>
                  <Icon className="w-4 h-4" />
                </HexBadge>
                <div className="min-w-0">
                  <p className="font-display text-xs font-semibold text-[var(--ink-primary)] truncate">
                    {mod.label}
                  </p>
                  <p className="font-mono text-[10px] tabular-nums text-[var(--ink-muted)] truncate mt-0.5">
                    {mod.metric}
                  </p>
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Daily Affirmation from AI Coach */}
      <DailyAffirmationCard />

      {/* Paused Calibration or Fresh Canvas Banner */}
      {(hasPausedCalibration || isFreshEmpty) && (
        <ChamferPanel
          chamfer="md"
          brackets
          accentTop
          className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div>
            <h2 className="font-display text-lg font-semibold text-[var(--ink-primary)]">
              {hasPausedCalibration
                ? 'Resume your AI Personal Calibration'
                : 'Personalize your Meridian workspace'}
            </h2>
            <p className="text-sm text-[var(--ink-secondary)] mt-1">
              {hasPausedCalibration
                ? 'Your calibration conversation is saved locally. Pick up right where you paused to generate your tailored starter workspace.'
                : 'Have a short guided conversation with your AI Coach to generate realistic goals, habits, and daily anchors tailored to your schedule.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <Button onClick={() => navigate('/onboarding')}>
              <Sparkles className="w-4 h-4" />
              {hasPausedCalibration ? 'Resume Calibration' : 'Start AI Calibration'}
            </Button>
            {isFreshEmpty && !hasPausedCalibration && (
              <Button variant="secondary" onClick={loadSampleData}>
                Load Sample Data
              </Button>
            )}
          </div>
        </ChamferPanel>
      )}

      {/* Modular Dashboard Sections */}
      <div className="grid lg:grid-cols-12 gap-4 items-start grid-flow-dense">
        {visibleWidgets.map((widgetId) => {
          if (widgetId === 'priorities') {
            return (
              <ChamferPanel key={widgetId} chamfer="md" accentTop className="lg:col-span-7 p-4 sm:p-5">
                <SectionHeader
                  title="Today's Priorities"
                  subtitle={`${metrics.completedTasks.length} of ${metrics.todayTasks.length} planned tasks completed`}
                  action={
                    <Link
                      to="/planner"
                      className="text-xs font-mono uppercase tracking-[0.08em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline inline-flex items-center gap-1"
                    >
                      Open Planner <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  }
                />
                {metrics.todayTasks.length === 0 ? (
                  <EmptyState
                    title="No tasks scheduled for today"
                    description="Add 1–3 focused priorities in the Daily Planner to anchor your day."
                    action={
                      <Button size="sm" onClick={() => navigate('/planner')}>
                        Add First Task
                      </Button>
                    }
                  />
                ) : (
                  <ul className="space-y-2">
                    {metrics.todayTasks.slice(0, 6).map((task) => (
                      <li
                        key={task.id}
                        className="relative flex items-center justify-between gap-3 px-3.5 py-2.5 chamfer-xs bg-[var(--surface-canvas)] border border-[var(--border-subtle)] hud-interactive transition-colors"
                      >
                        <span
                          aria-hidden="true"
                          className="absolute left-0 top-1.5 bottom-1.5 w-[2.5px]"
                          style={{
                            backgroundColor: task.completed
                              ? 'var(--signal-emerald)'
                              : PRIORITY_ACCENTS[task.priority] ?? 'var(--ink-muted)',
                          }}
                        />
                        <button
                          type="button"
                          onClick={() => toggleTask(task)}
                          aria-label={`${task.completed ? 'Mark incomplete' : 'Complete'} task ${task.title}`}
                          className="flex items-center gap-3 text-left min-w-0 flex-1 cursor-pointer min-h-[38px]"
                        >
                          {task.completed ? (
                            <CheckCircle2 className="w-5 h-5 text-[var(--signal-emerald)] shrink-0" />
                          ) : (
                            <Circle className="w-5 h-5 text-[var(--ink-muted)] shrink-0" />
                          )}
                          <div className="min-w-0">
                            <p
                              className={`text-sm font-medium truncate ${
                                task.completed ? 'line-through text-[var(--ink-muted)]' : 'text-[var(--ink-primary)]'
                              }`}
                            >
                              {task.title}
                            </p>
                            <p className="text-[11px] font-mono text-[var(--ink-muted)]">
                              {task.block} · {task.category} · {task.priority} priority
                            </p>
                          </div>
                        </button>
                        <span className="font-mono tabular-nums text-xs text-[var(--ink-secondary)] shrink-0">
                          {task.estimatedMinutes}m
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </ChamferPanel>
            );
          }

          if (widgetId === 'habits') {
            return (
              <ChamferPanel key={widgetId} chamfer="md" accentTop className="lg:col-span-5 p-4 sm:p-5">
                <SectionHeader
                  title="Today's Habits"
                  subtitle={`${metrics.completedTodayHabits.length} of ${metrics.scheduledToday.length} scheduled`}
                  action={
                    <Link
                      to="/habits"
                      className="text-xs font-mono uppercase tracking-[0.08em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline inline-flex items-center gap-1"
                    >
                      All Habits <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  }
                />
                {metrics.scheduledToday.length === 0 ? (
                  <EmptyState
                    icon={<Repeat className="w-7 h-7" />}
                    title="No habits scheduled today"
                    description="Create a sustainable daily or weekday rhythm to track streaks calmly."
                    action={
                      <Button size="sm" onClick={() => navigate('/habits')}>
                        Create Habit
                      </Button>
                    }
                  />
                ) : (
                  <ul className="space-y-2.5">
                    {metrics.scheduledToday.map((habit) => {
                      const stats = calculateHabitStats(habit, data.habitLogs, today);
                      return (
                        <li
                          key={habit.id}
                          className="flex items-center justify-between gap-3 p-3 chamfer-xs bg-[var(--surface-canvas)] border border-[var(--border-subtle)] hud-interactive transition-colors"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <button
                              type="button"
                              onClick={() =>
                                logHabitProgress(habit, today, stats.todayCompleted ? 0 : habit.targetValue)
                              }
                              aria-label={`${stats.todayCompleted ? 'Undo' : 'Complete'} habit ${habit.name}`}
                              className={`w-9 h-9 chamfer-xs flex items-center justify-center transition-colors shrink-0 cursor-pointer active:scale-95 ${
                                stats.todayCompleted
                                  ? 'bg-[var(--signal-emerald)] text-[var(--accent-ink)] border border-[var(--signal-emerald)]'
                                  : 'border border-[var(--border-strong)] bg-[var(--surface-elevated)] text-transparent hover:border-[var(--accent-primary)]'
                              }`}
                            >
                              <Check className="w-4 h-4" />
                            </button>
                            <div className="min-w-0">
                              <Link
                                to={`/habits/${habit.id}`}
                                className="text-sm font-medium text-[var(--ink-primary)] hover:text-[var(--accent-primary)] truncate block"
                              >
                                {habit.name}
                              </Link>
                              <p className="text-[11px] text-[var(--ink-muted)] font-mono tabular-nums">
                                {stats.currentStreak} {stats.streakUnit} streak · {stats.completionRate30d}% 30d
                              </p>
                            </div>
                          </div>
                          <span className="text-xs font-mono tabular-nums text-[var(--ink-secondary)] shrink-0">
                            {stats.todayValue}/{habit.targetValue} {habit.unit}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </ChamferPanel>
            );
          }

          if (widgetId === 'goals') {
            return (
              <ChamferPanel key={widgetId} chamfer="md" className="lg:col-span-6 p-4 sm:p-5">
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
                {activeGoals.length === 0 ? (
                  <EmptyState
                    icon={<Target className="w-7 h-7" />}
                    title="No active goals yet"
                    description="Define a short, medium, or long-term goal and break it into milestones."
                    action={
                      <Button size="sm" onClick={() => navigate('/goals')}>
                        Add Goal
                      </Button>
                    }
                  />
                ) : (
                  <div className="space-y-3">
                    {activeGoals.map((goal) => {
                      const prog = calculateGoalProgress(goal, data.milestones, data.tasks, today);
                      return (
                        <Link
                          key={goal.id}
                          to={`/goals/${goal.id}`}
                          className="flex items-center justify-between gap-4 p-3.5 chamfer-sm bg-[var(--surface-canvas)] border border-[var(--border-subtle)] hud-interactive transition-colors"
                        >
                          <div className="min-w-0 flex-1 space-y-2">
                            <div>
                              <p className="text-sm font-semibold text-[var(--ink-primary)] truncate">{goal.title}</p>
                              <p className="text-[11px] font-mono text-[var(--ink-muted)] mt-0.5">
                                {goal.category} · {prog.completedMilestones}/{prog.totalMilestones} milestones · Target{' '}
                                {goal.targetDate}
                              </p>
                            </div>
                            <SegmentedGauge
                              percent={prog.percentComplete}
                              segments={12}
                              height={6}
                              label={`${goal.title} progress`}
                            />
                          </div>
                          <ProgressRing percent={prog.percentComplete} size={48} strokeWidth={4} />
                        </Link>
                      );
                    })}
                  </div>
                )}
              </ChamferPanel>
            );
          }

          if (widgetId === 'coach') {
            return (
              <ChamferPanel key={widgetId} chamfer="md" brackets className="lg:col-span-4 p-4 sm:p-5 flex flex-col justify-between">
                <div>
                  <SectionHeader
                    title="AI Personal Coach"
                    subtitle={`Voice: ${data.preferences.coachingTone} · Controlled local context`}
                    action={
                      <Link
                        to="/coach"
                        className="text-xs font-mono uppercase tracking-[0.08em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline inline-flex items-center gap-1"
                      >
                        Open Workspace <ArrowRight className="w-3.5 h-3.5" />
                      </Link>
                    }
                  />
                  <div className="p-4 chamfer-sm bg-[var(--surface-canvas)] border border-[var(--border-subtle)] space-y-2">
                    <p className="font-mono text-[10px] tracking-[0.14em] uppercase text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">
                      Recorded 7-Day Telemetry
                    </p>
                    <p className="text-sm text-[var(--ink-primary)] leading-relaxed">
                      Over the last 7 days you logged{' '}
                      <strong className="font-mono tabular-nums text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">
                        {metrics.weekAnalytics.totalHabitsCompleted}
                      </strong>{' '}
                      habit check-ins,{' '}
                      <strong className="font-mono tabular-nums text-[var(--highlight-primary)]">
                        {metrics.weekAnalytics.tasksCompleted}
                      </strong>{' '}
                      tasks, and{' '}
                      <strong className="font-mono tabular-nums text-[var(--signal-emerald)]">
                        {metrics.weekAnalytics.totalFocusMinutes}
                      </strong>{' '}
                      minutes of focus.
                    </p>
                  </div>
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    onClick={() =>
                      navigate('/coach', {
                        state: {
                          initialPrompt:
                            'Review my recorded habits and tasks today and suggest one realistic next step.',
                        },
                      })
                    }
                  >
                    <MessageSquare className="w-4 h-4" />
                    Daily Coaching Check-In
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => navigate('/reports/weekly')}>
                    Weekly AI Review
                  </Button>
                </div>
              </ChamferPanel>
            );
          }

          if (widgetId === 'focus') {
            return (
              <ChamferPanel key={widgetId} chamfer="md" className="lg:col-span-6 p-4 sm:p-5 space-y-3">
                <SectionHeader title="Focus & Schedule" subtitle="Today's attention & upcoming events" />
                <div className="flex items-center justify-between p-3.5 chamfer-sm bg-[var(--surface-canvas)] border border-[var(--border-subtle)]">
                  <div>
                    <p className="font-mono text-[10px] tracking-[0.12em] uppercase text-[var(--ink-muted)]">
                      Focused Today
                    </p>
                    <p className="font-display text-xl font-bold tabular-nums text-[var(--ink-primary)] mt-0.5">
                      {metrics.todayFocusMinutes}{' '}
                      <span className="font-mono text-xs font-normal text-[var(--ink-muted)]">
                        / {metrics.focusGoal}m
                      </span>
                    </p>
                  </div>
                  <Button size="sm" variant="secondary" onClick={() => navigate('/focus')}>
                    <Clock className="w-4 h-4" />
                    Timer
                  </Button>
                </div>
                <SegmentedGauge
                  percent={metrics.focusPct}
                  segments={12}
                  height={6}
                  color="var(--signal-emerald)"
                  label="Daily focus target progress"
                />
                {upcomingEvents.length > 0 && (
                  <div className="space-y-2 pt-1">
                    <p className="font-mono text-[10px] tracking-[0.12em] uppercase text-[var(--ink-muted)]">
                      Upcoming Events
                    </p>
                    {upcomingEvents.map((ev) => (
                      <div
                        key={ev.id}
                        className="text-xs flex items-center justify-between py-1.5 border-b border-[var(--border-subtle)] last:border-0"
                      >
                        <span className="font-medium text-[var(--ink-primary)] truncate pr-2">{ev.title}</span>
                        <span className="font-mono tabular-nums text-[var(--ink-muted)] shrink-0">
                          {ev.date === today ? ev.startTime : ev.date.slice(5)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </ChamferPanel>
            );
          }

          if (widgetId === 'weekly') {
            return (
              <ChamferPanel key={widgetId} chamfer="md" className="lg:col-span-4 p-4 sm:p-5 space-y-3">
                <SectionHeader
                  title="7-Day Rhythm"
                  subtitle="Recorded consistency across the week"
                  action={
                    <Link
                      to="/analytics"
                      className="text-xs font-mono uppercase tracking-[0.08em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline"
                    >
                      Analytics
                    </Link>
                  }
                />
                <div className="grid grid-cols-7 gap-2 items-end h-28 pt-2">
                  {metrics.weekAnalytics.dailySeries.map((pt) => (
                    <div key={pt.date} className="flex flex-col items-center gap-1.5 h-full justify-end">
                      <div className="w-full bg-[var(--surface-subtle)] border border-[var(--border-subtle)] h-20 flex items-end overflow-hidden">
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
                  Average habit consistency:{' '}
                  <strong className="font-mono tabular-nums text-[var(--ink-primary)]">
                    {metrics.weekAnalytics.avgHabitConsistency}%
                  </strong>
                </p>
              </ChamferPanel>
            );
          }

          if (widgetId === 'achievements') {
            return (
              <ChamferPanel key={widgetId} chamfer="md" className="lg:col-span-4 p-4 sm:p-5 space-y-3">
                <SectionHeader
                  title="Progression"
                  subtitle="Unlocked milestones & shields"
                  action={
                    <Link
                      to="/achievements"
                      className="text-xs font-mono uppercase tracking-[0.08em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline"
                    >
                      Vault
                    </Link>
                  }
                />
                <div className="flex items-center justify-between text-xs p-3 chamfer-xs bg-[var(--surface-canvas)] border border-[var(--border-subtle)]">
                  <span className="flex items-center gap-2 text-[var(--ink-secondary)]">
                    <Flame className="w-4 h-4 text-[var(--highlight-primary)]" />
                    Streak Shields Available
                  </span>
                  <span className="font-display font-bold tabular-nums text-[var(--ink-primary)]">
                    {data.profile.streakShields}
                  </span>
                </div>
                {unlockedDefs.length === 0 ? (
                  <p className="text-xs text-[var(--ink-muted)] leading-relaxed">
                    Complete your first habit, focus block, or reflection to unlock achievements and signal palettes.
                  </p>
                ) : (
                  <ul className="space-y-2.5">
                    {unlockedDefs.map(({ def }) => (
                      <li key={def.id} className="flex items-center gap-2.5 text-xs">
                        <HexBadge size={28} active color="var(--highlight-primary)">
                          <Trophy className="w-3.5 h-3.5" />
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
        title="Customize Command Deck"
        description="Reorder or hide modules to focus on what helps you decide your next action."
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
