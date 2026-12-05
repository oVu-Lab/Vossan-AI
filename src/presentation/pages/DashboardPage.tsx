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
            sections: [
              {
                id: 'dash-schedule',
                title: `Schedule · ${upcomingEvents.length}`,
                defaultOpen: true,
                content: (
                  <div className="space-y-1.5">
                    {upcomingEvents.length === 0 ? (
                      <p className="text-[10.5px] text-[var(--ink-muted)]">No upcoming events.</p>
                    ) : (
                      upcomingEvents.slice(0, 4).map((ev) => (
                        <div key={ev.id} className="flex items-start justify-between gap-2">
                          <span className="min-w-0 truncate text-[10.5px] font-medium text-[var(--ink-primary)]">
                            {ev.title}
                          </span>
                          <span className="shrink-0 font-mono text-[9px] tabular-nums text-[var(--ink-muted)]">
                            {ev.date === today ? ev.startTime : ev.date.slice(5)}
                          </span>
                        </div>
                      ))
                    )}
                    <Link
                      to="/calendar"
                      className="inline-flex items-center gap-1 pt-0.5 font-mono text-[9px] uppercase tracking-[0.08em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline"
                    >
                      <Calendar className="h-3 w-3" />
                      Open calendar
                    </Link>
                  </div>
                ),
              },
              {
                id: 'dash-rhythm',
                title: `7-Day Rhythm · ${weekAnalytics?.avgHabitConsistency ?? 0}%`,
                defaultOpen: false,
                content: (
                  <div className="space-y-1.5">
                    <div className="flex h-10 items-end gap-1">
                      {(weekAnalytics?.dailySeries ?? []).map((pt) => (
                        <div key={pt.date} className="flex h-full min-w-0 flex-1 flex-col justify-end gap-0.5">
                          <div className="flex h-7 items-end border border-[var(--border-subtle)] bg-[var(--surface-subtle)]">
                            <div
                              className="w-full bg-[var(--accent-primary)]"
                              style={{ height: `${Math.max(pt.habitRate > 0 ? 12 : 3, pt.habitRate)}%` }}
                            />
                          </div>
                          <span className="text-center font-mono text-[7.5px] text-[var(--ink-muted)]">
                            {pt.label.split(' ')[1]}
                          </span>
                        </div>
                      ))}
                    </div>
                    <Link
                      to="/analytics"
                      className="inline-flex items-center gap-1 font-mono text-[9px] uppercase tracking-[0.08em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline"
                    >
                      <BarChart3 className="h-3 w-3" />
                      Full analytics
                    </Link>
                  </div>
                ),
              },
              {
                id: 'dash-coach',
                title: `AI Coach · ${data.preferences.coachingTone}`,
                defaultOpen: true,
                content: (
                  <div className="space-y-1.5">
                    <p className="text-[10.5px] leading-snug text-[var(--ink-secondary)]">
                      7d:{' '}
                      <strong className="font-mono tabular-nums text-[var(--ink-primary)]">
                        {weekAnalytics?.totalHabitsCompleted ?? 0}
                      </strong>{' '}
                      habits ·{' '}
                      <strong className="font-mono tabular-nums text-[var(--ink-primary)]">
                        {weekAnalytics?.tasksCompleted ?? 0}
                      </strong>{' '}
                      tasks ·{' '}
                      <strong className="font-mono tabular-nums text-[var(--ink-primary)]">
                        {weekAnalytics?.totalFocusMinutes ?? 0}m
                      </strong>{' '}
                      focus
                    </p>
                    <div className="flex flex-wrap gap-1">
                      <Button
                        size="sm"
                        variant="secondary"
                        className="!min-h-[26px] !px-2 !text-[10px]"
                        onClick={() =>
                          navigate('/coach', {
                            state: {
                              initialPrompt:
                                'Review my recorded habits and tasks today and suggest one realistic next step.',
                            },
                          })
                        }
                      >
                        <MessageSquare className="h-3 w-3" />
                        Check-In
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="!min-h-[26px] !px-2 !text-[10px]"
                        onClick={() => navigate('/reports/weekly')}
                      >
                        Weekly
                      </Button>
                    </div>
                  </div>
                ),
              },
              {
                id: 'dash-habits',
                title: `Today's Habits · ${guidance.dailySummary.habitsCompleted}/${guidance.dailySummary.habitsScheduled}`,
                defaultOpen: true,
                content: (
                  <div className="space-y-1.5">
                    {guidance.scheduledHabits.length === 0 ? (
                      <p className="text-[10px] text-[var(--ink-muted)]">No habits scheduled today.</p>
                    ) : (
                      guidance.scheduledHabits.slice(0, 6).map((item) => (
                        <div key={item.habit.id} className="space-y-0.5">
                          <div className="flex items-center justify-between gap-1.5">
                            <Link
                              to={`/habits/${item.habit.id}`}
                              className="min-w-0 truncate text-[10px] font-medium text-[var(--ink-primary)] hover:text-[var(--accent-primary)]"
                            >
                              {item.habit.name}
                            </Link>
                            <span className="shrink-0 font-mono text-[9px] tabular-nums text-[var(--ink-muted)]">
                              {Math.round(item.percent)}%
                            </span>
                          </div>
                          <HabitProgressControl
                            habit={item.habit}
                            currentValue={item.stats.todayValue}
                            completed={item.stats.todayCompleted}
                            onCommitValue={(val) => logHabitProgress(item.habit, today, val)}
                            variant="compact"
                          />
                        </div>
                      ))
                    )}
                    <Link
                      to="/habits"
                      className="inline-flex items-center gap-1 font-mono text-[9px] uppercase tracking-[0.08em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline"
                    >
                      All habits
                      <ArrowRight className="h-3 w-3" />
                    </Link>
                  </div>
                ),
              },
              {
                id: 'dash-goals',
                title: `Active Goals · ${guidance.activeGoals.length}`,
                defaultOpen: true,
                content: (
                  <div className="space-y-1.5">
                    {guidance.activeGoals.length === 0 ? (
                      <p className="text-[10px] text-[var(--ink-muted)]">No active goals.</p>
                    ) : (
                      guidance.activeGoals.slice(0, 4).map(({ goal, nextMilestone }) => {
                        const prog = calculateGoalProgress(goal, data.milestones, data.tasks, today);
                        return (
                          <Link key={goal.id} to={`/goals/${goal.id}`} className="block space-y-0.5">
                            <div className="flex items-baseline justify-between gap-1.5">
                              <span className="truncate text-[10px] font-medium text-[var(--ink-primary)]">
                                {goal.title}
                              </span>
                              <span className="shrink-0 font-mono text-[9px] tabular-nums text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">
                                {prog.percentComplete}%
                              </span>
                            </div>
                            <div className="h-1 w-full bg-[var(--surface-subtle)]">
                              <div
                                className="h-full bg-[var(--accent-primary)]"
                                style={{ width: `${prog.percentComplete}%` }}
                              />
                            </div>
                            <p className="truncate font-mono text-[8px] text-[var(--ink-muted)]">
                              {prog.completedMilestones}/{prog.totalMilestones} ms
                              {nextMilestone ? ` · ${nextMilestone.title}` : ''}
                            </p>
                          </Link>
                        );
                      })
                    )}
                    <Link
                      to="/goals"
                      className="inline-flex items-center gap-1 font-mono text-[9px] uppercase tracking-[0.08em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline"
                    >
                      Manage goals
                      <ArrowRight className="h-3 w-3" />
                    </Link>
                  </div>
                ),
              },
              {
                id: 'dash-standing',
                title: `Standing · LV ${levelInfo.level}`,
                defaultOpen: false,
                content: (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between font-mono text-[10px] tabular-nums">
                      <span>
                        <span className="text-[var(--ink-muted)]">Permanent </span>
                        <strong className="text-[var(--ink-primary)]">{xpSummary.committedXp}</strong>
                      </span>
                      <span>
                        <span className="text-[var(--ink-muted)]">Pending </span>
                        <strong className="text-[var(--highlight-primary)]">+{xpSummary.pendingXp}</strong>
                      </span>
                    </div>
                    <DualXpGauge
                      committedPercent={levelInfo.progressPercent}
                      pendingPercent={xpSummary.pendingBarPercent}
                      segments={12}
                      height={4}
                      label={`Experience progress: ${xpSummary.committedXp} permanent, ${xpSummary.pendingXp} pending`}
                    />
                    <div className="flex items-center justify-between text-[10px] text-[var(--ink-muted)]">
                      <span className="inline-flex items-center gap-1">
                        <Shield className="h-3 w-3 text-[var(--highlight-primary)]" />
                        {data.profile.streakShields} shields
                      </span>
                      <span className="font-mono tabular-nums">
                        {xpToNextRank} to LV {levelInfo.level + 1}
                      </span>
                    </div>
                    {unlockedDefs.length > 0 && (
                      <ul className="space-y-1 pt-0.5">
                        {unlockedDefs.slice(0, 2).map(({ def }) => (
                          <li key={def.id} className="flex items-center gap-1.5 text-[10px]">
                            <Trophy className="h-3 w-3 shrink-0 text-[var(--highlight-primary)]" />
                            <span className="truncate text-[var(--ink-primary)]">{def.title}</span>
                            <span className="ml-auto shrink-0 font-mono text-[9px] text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">
                              +{def.xpReward}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                ),
              },
              {
                id: 'dash-affirmation',
                title: 'Daily Affirmation',
                defaultOpen: false,
                content: <DailyAffirmationCard />,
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
    [
      data,
      guidance,
      pendingTasksCount,
      habitsLeftCount,
      upcomingEvents,
      today,
      weekAnalytics,
      levelInfo,
      xpSummary,
      unlockedDefs,
      xpToNextRank,
      navigate,
      logHabitProgress,
    ],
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
  const tertiaryWidgets: DashboardWidgetId[] = [];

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

  return (
    <div className="space-y-2.5">
      {/* Slim Command Header Strip */}
      <header className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--border-subtle)]">
        <div className="flex items-center gap-2 min-w-0">
          <Link to="/achievements" className="shrink-0" aria-label="View Profile Level Crest and Achievements">
            <OrbitalSignalSigil
              size={32}
              tier={liveSigil.tier}
              subTier={liveSigil.subTier}
              progressPercent={levelInfo.progressPercent}
              ascensionTriggerId={ascensionTriggerId}
            />
          </Link>
          <div className="min-w-0 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <h1 className="font-display text-sm sm:text-base font-bold tracking-tight text-[var(--ink-primary)] truncate leading-tight">
              {greeting}, {data.profile.displayName}
            </h1>
            <span className="font-mono text-[10px] tracking-[0.11em] uppercase text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">
              {formatDisplayDate(today)} · {guidance.currentBlock}
            </span>
            <span className={`hidden md:inline sigil-tier-${liveSigil.tier} font-mono text-[9.5px] uppercase tracking-[0.08em] text-[var(--ink-muted)]`}>
              · {levelInfo.title} LV {String(levelInfo.level).padStart(2, '0')} ({sigilTheme.family})
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
          <Link
            to="/achievements"
            data-testid="dashboard-xp-header"
            className="hidden sm:inline-flex items-baseline gap-1.5 px-2 py-1 chamfer-xs bg-[var(--surface-canvas)] border border-[var(--border-subtle)] hover:border-[var(--accent-primary)] transition-colors"
          >
            <span className="font-mono text-[11px] font-semibold tabular-nums text-[var(--ink-primary)]">
              {xpSummary.displayedXp} XP
            </span>
            {xpSummary.pendingXp > 0 && (
              <span className="font-mono text-[10px] tabular-nums text-[var(--highlight-primary)]">
                +{xpSummary.pendingXp}
              </span>
            )}
            <span className="hidden lg:inline font-mono text-[9.5px] tabular-nums text-[var(--ink-muted)]">
              ({xpToNextRank} to LV {levelInfo.level + 1})
            </span>
          </Link>
          <Button size="sm" variant="ghost" onClick={() => navigate('/planner')}>
            <Plus className="w-3 h-3" />
            Task
          </Button>
          <Button size="sm" variant="secondary" onClick={() => navigate('/focus')}>
            <Timer className="w-3 h-3" />
            Focus
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setCustomizeOpen(true)}>
            <ArrowUpDown className="w-3 h-3" />
            Customize
          </Button>
        </div>
      </header>

      {/* Paused Calibration Resume Banner */}
      {hasPausedCalibration && (
        <ChamferPanel
          chamfer="sm"
          accentTop
          className="px-3 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
        >
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 min-w-0">
            <p className="font-display text-xs font-semibold text-[var(--ink-primary)]">
              Resume AI Personal Calibration
            </p>
            <p className="text-[11px] text-[var(--ink-secondary)]">
              Interview progress is saved locally.
            </p>
          </div>
          <Button size="sm" onClick={() => navigate('/onboarding')} className="shrink-0">
            <Sparkles className="w-3 h-3" />
            Resume
          </Button>
        </ChamferPanel>
      )}

      {/* ================================================================== */}
      {/* PRIMARY 12-COL OPERATING ROW: Next Action + Priorities + Telemetry */}
      {/* ================================================================== */}
      <section aria-label="Today's focus and daily progress" className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-stretch">
        {/* Recommended Next Action */}
        <ChamferPanel
          chamfer="md"
          brackets
          accentTop
          accentColor={urgencyAccent}
          className={`${isWidgetVisible('priorities') ? 'lg:col-span-4' : 'lg:col-span-5'} min-w-0 p-3 flex flex-col justify-between gap-2`}
          data-testid="dashboard-next-action"
        >
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-1.5">
              <span
                className="inline-flex items-center gap-1.5 font-mono text-[9.5px] uppercase tracking-[0.12em] font-semibold"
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
                <span className="font-mono text-[10px] tabular-nums text-[var(--ink-secondary)] shrink-0">
                  {primaryAction.progressLabel ?? primaryAction.estimatedLabel}
                </span>
              )}
            </div>

            <div>
              <h2 className="font-display text-sm font-bold tracking-tight text-[var(--ink-primary)] leading-snug">
                {primaryAction.title}
              </h2>
              <p className="text-[11.5px] text-[var(--ink-secondary)] leading-snug mt-0.5 line-clamp-2">
                {primaryAction.whyItMatters}
              </p>
            </div>
          </div>

          <div className="pt-2 border-t border-[var(--border-subtle)]">
            {primaryTask ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  size="sm"
                  onClick={() => {
                    playInterfaceSound('complete');
                    toggleTask(primaryTask);
                  }}
                >
                  <CheckCircle2 className="w-3 h-3" />
                  {primaryAction.ctaLabel}
                </Button>
                <Button size="sm" variant="secondary" onClick={() => navigate('/focus')}>
                  <Timer className="w-3 h-3" />
                  {primaryTask.estimatedMinutes}m
                </Button>
                <Link
                  to="/planner"
                  className="text-[10px] font-mono uppercase tracking-[0.08em] text-[var(--ink-muted)] hover:text-[var(--accent-primary)] ml-auto"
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
              <div className="flex flex-wrap items-center gap-1.5">
                <Button size="sm" onClick={() => navigate('/onboarding')}>
                  <Sparkles className="w-3 h-3" />
                  Start Calibration
                </Button>
                <Button size="sm" variant="secondary" onClick={() => navigate('/habits')}>
                  <Plus className="w-3 h-3" />
                  Add Habit
                </Button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-1.5">
                <Button size="sm" onClick={() => navigate(primaryAction.route)}>
                  {primaryAction.ctaLabel}
                  <ArrowRight className="w-3 h-3" />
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

        {/* Top Today Priorities */}
        {isWidgetVisible('priorities') && (
          <ChamferPanel chamfer="sm" accentTop className="lg:col-span-4 min-w-0 p-3 flex flex-col justify-between">
            <SectionHeader
              title="Top Priorities"
              subtitle={
                dailySummary.overdueTasksCount > 0
                  ? `${dailySummary.overdueTasksCount} overdue · ${dailySummary.tasksCompleted}/${dailySummary.tasksTotalToday}`
                  : `${dailySummary.tasksCompleted}/${dailySummary.tasksTotalToday} tasks · ${dailySummary.habitsCompleted}/${dailySummary.habitsScheduled} habits`
              }
              action={
                <Link
                  to="/planner"
                  className="text-[10px] font-mono uppercase tracking-[0.08em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline inline-flex items-center gap-0.5"
                >
                  Planner <ArrowRight className="w-3 h-3" />
                </Link>
              }
            />

            {guidance.topTodayItems.length === 0 ? (
              <EmptyState
                compact
                title="Nothing queued yet"
                description="Add priorities in Daily Planner or create a habit."
                action={
                  <Button size="sm" onClick={() => navigate('/planner')}>
                    Plan Today
                  </Button>
                }
              />
            ) : (
              <ul className="space-y-1 max-h-[168px] overflow-y-auto overscroll-contain pr-0.5">
                {guidance.topTodayItems.map((item) => {
                  if (item.task) {
                    const task = item.task;
                    const isOverdue = item.kind === 'overdue_task';
                    return (
                      <li
                        key={item.id}
                        className="flex items-center justify-between gap-1.5 px-2 py-1 chamfer-xs bg-[var(--surface-canvas)] border border-[var(--border-subtle)] hud-interactive"
                      >
                        <button
                          type="button"
                          onClick={() => toggleTask(task)}
                          aria-label={`${task.completed ? 'Mark incomplete' : 'Complete'} ${task.title}`}
                          className="flex items-center gap-2 text-left min-w-0 flex-1 cursor-pointer min-h-[24px]"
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
                          <span
                            className={`text-xs font-medium truncate flex-1 ${
                              task.completed ? 'line-through text-[var(--ink-muted)]' : 'text-[var(--ink-primary)]'
                            }`}
                          >
                            {task.title}
                          </span>
                          <span className="text-[9.5px] font-mono text-[var(--ink-muted)] shrink-0 hidden sm:inline">
                            {item.subtitle}
                          </span>
                        </button>
                      </li>
                    );
                  }

                  if (item.habitItem) {
                    const hItem = item.habitItem;
                    return (
                      <li
                        key={item.id}
                        className="px-2 py-1.5 chamfer-xs bg-[var(--surface-canvas)] border border-[var(--border-subtle)] space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <Link
                            to={`/habits/${hItem.habit.id}`}
                            className="text-xs font-medium text-[var(--ink-primary)] hover:text-[var(--accent-primary)] truncate"
                          >
                            {hItem.habit.name}
                          </Link>
                          <span className="font-mono text-[9.5px] tabular-nums text-[var(--ink-muted)] shrink-0">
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
        )}

        {/* Daily Progress Telemetry Reactor */}
        <ChamferPanel
          chamfer="sm"
          className={`${isWidgetVisible('priorities') ? 'lg:col-span-4' : 'lg:col-span-7'} min-w-0 p-3 flex flex-col justify-between`}
        >
          <div className="flex items-center gap-3 h-full">
            <div className="shrink-0">
              <HexReactorDial
                size="sm"
                habitPct={habitPct}
                taskPct={taskPct}
                focusPct={focusPct}
                overallPct={dailySummary.overallProgressPercent}
              />
            </div>

            <div className="flex-1 min-w-0 grid grid-cols-2 gap-1.5">
              <Link
                to="/habits"
                className="p-2 chamfer-xs bg-[var(--surface-canvas)] border border-[var(--border-subtle)] hud-interactive space-y-1"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="inline-flex items-center gap-1 font-mono text-[9px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                    <Repeat className="w-2.5 h-2.5 text-[var(--accent-primary)]" />
                    Habits
                  </span>
                  <span className="font-mono text-[10.5px] font-bold tabular-nums text-[var(--ink-primary)]">
                    {dailySummary.habitsCompleted}/{dailySummary.habitsScheduled}
                  </span>
                </div>
                <SegmentedGauge percent={habitPct} segments={8} height={3} label={`Habits ${habitPct}%`} />
              </Link>

              <Link
                to="/planner"
                className="p-2 chamfer-xs bg-[var(--surface-canvas)] border border-[var(--border-subtle)] hud-interactive space-y-1"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="inline-flex items-center gap-1 font-mono text-[9px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                    <CheckSquare className="w-2.5 h-2.5 text-[var(--highlight-primary)]" />
                    Tasks
                  </span>
                  <span className="font-mono text-[10.5px] font-bold tabular-nums text-[var(--ink-primary)]">
                    {dailySummary.tasksCompleted}/{dailySummary.tasksTotalToday}
                  </span>
                </div>
                <SegmentedGauge
                  percent={taskPct}
                  segments={8}
                  height={3}
                  color="var(--highlight-primary)"
                  label={`Tasks ${taskPct}%`}
                />
              </Link>

              <Link
                to="/focus"
                className="p-2 chamfer-xs bg-[var(--surface-canvas)] border border-[var(--border-subtle)] hud-interactive space-y-1"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="inline-flex items-center gap-1 font-mono text-[9px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                    <Timer className="w-2.5 h-2.5 text-[var(--signal-emerald)]" />
                    Focus
                  </span>
                  <span className="font-mono text-[10.5px] font-bold tabular-nums text-[var(--ink-primary)]">
                    {dailySummary.focusMinutesToday}/{dailySummary.focusGoalMinutes}m
                  </span>
                </div>
                <SegmentedGauge
                  percent={focusPct}
                  segments={8}
                  height={3}
                  color="var(--signal-emerald)"
                  label={`Focus ${focusPct}%`}
                />
              </Link>

              <Link
                to="/goals"
                className="p-2 chamfer-xs bg-[var(--surface-canvas)] border border-[var(--border-subtle)] hud-interactive space-y-1"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="inline-flex items-center gap-1 font-mono text-[9px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                    <Target className="w-2.5 h-2.5 text-[var(--signal-cobalt)]" />
                    Goals
                  </span>
                  <span className="font-mono text-[10.5px] font-bold tabular-nums text-[var(--ink-primary)]">
                    {dailySummary.activeGoalsCount} · {dailySummary.averageGoalProgress}%
                  </span>
                </div>
                <SegmentedGauge
                  percent={dailySummary.averageGoalProgress}
                  segments={8}
                  height={3}
                  color="var(--signal-cobalt)"
                  label={`Goals ${dailySummary.averageGoalProgress}%`}
                />
              </Link>
            </div>
          </div>
        </ChamferPanel>
      </section>

      {/* ================================================================== */}
      {/* SECONDARY COMPACT OPERATING BENTO GRID                             */}
      {/* ================================================================== */}
      {tertiaryWidgets.length > 0 && (
        <section aria-label="Workspace modules" className="grid grid-cols-1 md:grid-cols-2 gap-2.5 items-stretch">
          {tertiaryWidgets.map((widgetId) => {
            if (widgetId === 'habits') {
              return (
                <ChamferPanel key={widgetId} chamfer="sm" className="min-w-0 p-2.5 flex flex-col">
                  <SectionHeader
                    title="Today's Habits"
                    subtitle={`${dailySummary.habitsCompleted}/${dailySummary.habitsScheduled} done`}
                    action={
                      <Link
                        to="/habits"
                        className="text-[10px] font-mono uppercase tracking-[0.08em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline inline-flex items-center gap-0.5"
                      >
                        All <ArrowRight className="w-3 h-3" />
                      </Link>
                    }
                  />
                  {guidance.scheduledHabits.length === 0 ? (
                    <EmptyState
                      compact
                      icon={<Repeat className="w-4 h-4" />}
                      title="No habits today"
                      action={
                        <Button size="sm" onClick={() => navigate('/habits')}>
                          Create Habit
                        </Button>
                      }
                    />
                  ) : (
                    <ul className="space-y-1 max-h-[168px] overflow-y-auto overscroll-contain pr-0.5">
                      {guidance.scheduledHabits.slice(0, 5).map((item) => (
                        <li
                          key={item.habit.id}
                          className="px-2 py-1.5 chamfer-xs bg-[var(--surface-canvas)] border border-[var(--border-subtle)] space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0 flex items-baseline gap-1.5">
                              <Link
                                to={`/habits/${item.habit.id}`}
                                className="text-xs font-medium text-[var(--ink-primary)] hover:text-[var(--accent-primary)] truncate"
                              >
                                {item.habit.name}
                              </Link>
                              <span className="text-[9.5px] font-mono tabular-nums text-[var(--ink-muted)] shrink-0">
                                {item.stats.currentStreak}{item.stats.streakUnit === 'weeks' ? 'w' : 'd'}
                              </span>
                            </div>
                            <ProgressRing percent={item.percent} size={24} strokeWidth={2.5} color={item.habit.color} />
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
                <ChamferPanel key={widgetId} chamfer="sm" className="min-w-0 p-2.5 flex flex-col">
                  <SectionHeader
                    title="Active Goals"
                    subtitle={`${guidance.activeGoals.length} active`}
                    action={
                      <Link
                        to="/goals"
                        className="text-[10px] font-mono uppercase tracking-[0.08em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline inline-flex items-center gap-0.5"
                      >
                        Manage <ArrowRight className="w-3 h-3" />
                      </Link>
                    }
                  />
                  {guidance.activeGoals.length === 0 ? (
                    <EmptyState
                      compact
                      icon={<Target className="w-4 h-4" />}
                      title="No active goals"
                      action={
                        <Button size="sm" onClick={() => navigate('/goals')}>
                          Add Goal
                        </Button>
                      }
                    />
                  ) : (
                    <div className="space-y-1.5 max-h-[168px] overflow-y-auto overscroll-contain pr-0.5">
                      {guidance.activeGoals.slice(0, 4).map(({ goal, nextMilestone }) => {
                        const prog = calculateGoalProgress(goal, data.milestones, data.tasks, today);
                        return (
                          <Link
                            key={goal.id}
                            to={`/goals/${goal.id}`}
                            className="flex items-center justify-between gap-2 px-2 py-1.5 chamfer-xs bg-[var(--surface-canvas)] border border-[var(--border-subtle)] hud-interactive transition-colors"
                          >
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex items-baseline justify-between gap-2">
                                <p className="text-xs font-semibold text-[var(--ink-primary)] truncate">{goal.title}</p>
                                <span className="font-mono text-[10px] tabular-nums text-[var(--accent-strong)] dark:text-[var(--accent-primary)] shrink-0">
                                  {prog.percentComplete}%
                                </span>
                              </div>
                              <SegmentedGauge
                                percent={prog.percentComplete}
                                segments={10}
                                height={3}
                                label={`${goal.title} progress`}
                              />
                              <p className="text-[9.5px] font-mono text-[var(--ink-muted)] truncate">
                                {prog.completedMilestones}/{prog.totalMilestones} ms
                                {nextMilestone ? ` · ${nextMilestone.title}` : ` · ${goal.targetDate}`}
                              </p>
                            </div>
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
                <ChamferPanel key={widgetId} chamfer="sm" className="min-w-0 p-2.5 flex flex-col justify-between gap-1.5">
                  <div>
                    <SectionHeader
                      title="Schedule"
                      subtitle={`${upcomingEvents.length} upcoming`}
                      action={
                        <Link
                          to="/calendar"
                          className="text-[10px] font-mono uppercase tracking-[0.08em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline inline-flex items-center gap-0.5"
                        >
                          <Calendar className="w-3 h-3" />
                          Calendar
                        </Link>
                      }
                    />
                    {upcomingEvents.length === 0 ? (
                      <p className="text-[11px] text-[var(--ink-muted)] leading-snug">
                        No upcoming calendar events.
                      </p>
                    ) : (
                      <ul className="divide-y divide-[var(--border-subtle)]">
                        {upcomingEvents.slice(0, 3).map((ev) => (
                          <li key={ev.id} className="py-1 flex items-center justify-between gap-2 text-[11px]">
                            <span className="font-medium text-[var(--ink-primary)] truncate">{ev.title}</span>
                            <span className="font-mono tabular-nums text-[var(--ink-muted)] shrink-0">
                              {ev.date === today ? `${ev.startTime}` : ev.date.slice(5)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 pt-1 border-t border-[var(--border-subtle)]">
                    <Button size="sm" variant="secondary" onClick={() => navigate('/focus')}>
                      <Clock className="w-3 h-3" />
                      Launch Focus
                    </Button>
                    <Link
                      to="/analytics"
                      className="ml-auto inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--ink-muted)] hover:text-[var(--accent-primary)]"
                    >
                      <BarChart3 className="w-3 h-3" />
                      Analytics
                    </Link>
                  </div>
                </ChamferPanel>
              );
            }

            if (widgetId === 'weekly') {
              return (
                <ChamferPanel key={widgetId} chamfer="sm" className="min-w-0 p-2.5 flex flex-col justify-between gap-1.5">
                  <SectionHeader
                    title="7-Day Rhythm"
                    subtitle={`${weekAnalytics.avgHabitConsistency}% avg`}
                    action={
                      <Link
                        to="/analytics"
                        className="text-[10px] font-mono uppercase tracking-[0.08em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline"
                      >
                        Analytics
                      </Link>
                    }
                  />
                  <div className="grid grid-cols-7 gap-1 items-end h-12">
                    {weekAnalytics.dailySeries.map((pt) => (
                      <div key={pt.date} className="flex flex-col items-center gap-0.5 h-full justify-end">
                        <div className="w-full bg-[var(--surface-subtle)] border border-[var(--border-subtle)] h-8 flex items-end overflow-hidden">
                          <div
                            className="w-full bg-[var(--accent-primary)] transition-all duration-300"
                            style={{ height: `${Math.max(pt.habitRate > 0 ? 14 : 4, pt.habitRate)}%` }}
                            title={`${pt.label}: ${pt.habitRate}% habits`}
                          />
                        </div>
                        <span className="text-[8.5px] font-mono text-[var(--ink-muted)]">{pt.label.split(' ')[1]}</span>
                      </div>
                    ))}
                  </div>
                </ChamferPanel>
              );
            }

            if (widgetId === 'coach') {
              return (
                <ChamferPanel key={widgetId} chamfer="sm" className="min-w-0 p-2.5 flex flex-col justify-between gap-1.5">
                  <div>
                    <SectionHeader
                      title="AI Coach"
                      subtitle={data.preferences.coachingTone}
                      action={
                        <Link
                          to="/coach"
                          className="text-[10px] font-mono uppercase tracking-[0.08em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline"
                        >
                          Open
                        </Link>
                      }
                    />
                    <p className="text-[11px] text-[var(--ink-secondary)] leading-snug">
                      7d:{' '}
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
                  <div className="flex flex-wrap gap-1.5 pt-1 border-t border-[var(--border-subtle)]">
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
                <ChamferPanel key={widgetId} chamfer="sm" className="min-w-0 p-2.5 flex flex-col justify-between gap-1.5">
                  <SectionHeader
                    title="Standing"
                    subtitle={
                      xpSummary.hasProvisionalLevelPreview
                        ? `LV ${levelInfo.level} → ${xpSummary.provisionalLevel.level}`
                        : `LV ${levelInfo.level} · ${levelInfo.title}`
                    }
                    action={
                      <Link
                        to="/achievements"
                        className="text-[10px] font-mono uppercase tracking-[0.08em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline"
                      >
                        Ledger
                      </Link>
                    }
                  />
                  <div className="space-y-1 px-2 py-1.5 chamfer-xs bg-[var(--surface-canvas)] border border-[var(--border-subtle)]">
                    <div className="flex items-center justify-between gap-2 text-[10.5px] font-mono tabular-nums">
                      <span>
                        <span className="text-[var(--ink-muted)]">P </span>
                        <strong className="text-[var(--ink-primary)]">{xpSummary.committedXp}</strong>
                      </span>
                      <span>
                        <span className="text-[var(--ink-muted)]">Pend </span>
                        <strong className="text-[var(--highlight-primary)]">+{xpSummary.pendingXp}</strong>
                      </span>
                      <span className="inline-flex items-center gap-1 text-[var(--ink-secondary)]">
                        <Shield className="w-3 h-3 text-[var(--highlight-primary)]" />
                        <strong className="text-[var(--ink-primary)]">{data.profile.streakShields}</strong>
                      </span>
                    </div>
                    <DualXpGauge
                      committedPercent={levelInfo.progressPercent}
                      pendingPercent={xpSummary.pendingBarPercent}
                      segments={14}
                      height={4}
                      label={`Experience progress: ${xpSummary.committedXp} permanent, ${xpSummary.pendingXp} pending`}
                    />
                  </div>
                  {unlockedDefs.length > 0 && (
                    <ul className="space-y-1">
                      {unlockedDefs.slice(0, 2).map(({ def }) => (
                        <li key={def.id} className="flex items-center gap-1.5 text-[10.5px]">
                          <HexBadge size={18} active color="var(--highlight-primary)">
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
