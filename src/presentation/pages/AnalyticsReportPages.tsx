import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  FileText,
  Flame,
  RefreshCw,
  Sparkles,
  Target,
  Timer,
} from 'lucide-react';
import { computeAnalyticsRange, getPresetRange } from '../../domain/analytics';
import { addDays, formatDisplayDate, toDateKey } from '../../domain/dates';
import { formatUserFacingAIError } from '../../domain/aiErrorPresentation';
import { AIWeeklyReviewSchema } from '../../domain/schemas';
import { buildProgressReviewContext } from '../../application/contextBuilders';
import type { ProgressSnapshot } from '../../domain/types';
import { useApp } from '../context/AppContext';
import { useRegisterContextualUtility } from '../context/ContextualUtilityContext';
import { AdSenseSlot } from '../components/AdSenseSlot';
import {
  Button,
  EmptyState,
  ErrorState,
  InlineMarkdown,
  PageHeader,
  ProgressRing,
  SectionHeader,
  SegmentedTabs,
  SkeletonBlock,
} from '../design-system/primitives';
import { ChamferPanel, SegmentedGauge, TelemetryMetric } from '../design-system/hud';

type RangePreset = '7d' | '30d' | '90d' | 'custom';

/* -------------------------------------------------------------------------- */
/* Screen 24: Progress Analytics                                              */
/* -------------------------------------------------------------------------- */
export const AnalyticsPage: React.FC = () => {
  const { data } = useApp();
  const today = toDateKey();

  const [preset, setPreset] = useState<RangePreset>('30d');
  const [customStart, setCustomStart] = useState(() => addDays(today, -13));
  const [customEnd, setCustomEnd] = useState(() => today);

  const range = useMemo(() => {
    if (preset === 'custom') {
      const safeStart = customStart <= customEnd ? customStart : customEnd;
      const safeEnd = customEnd >= customStart ? customEnd : customStart;
      return { start: safeStart, end: safeEnd };
    }
    return getPresetRange(preset, today);
  }, [preset, customStart, customEnd, today]);

  const overview = useMemo(() => {
    if (!data) return null;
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
      range.start,
      range.end,
    );
  }, [data, range.start, range.end]);

  const analyticsUtilityConfig = useMemo(
    () =>
      data && overview
        ? {
            id: 'analytics',
            title: 'Analytics',
            subtitle: `${overview.daysCount}d window`,
            sections: [
              ...(preset === 'custom'
                ? [
                    {
                      id: 'analytics-custom-range',
                      title: 'Custom Range',
                      defaultOpen: true,
                      content: (
                        <div className="grid grid-cols-1 gap-1.5">
                          <label className="block space-y-0.5 min-w-0">
                            <span className="font-mono text-[8px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                              Start
                            </span>
                            <input
                              type="date"
                              value={customStart}
                              max={today}
                              onChange={(e) => setCustomStart(e.target.value)}
                              className="w-full min-w-0 chamfer-xs border border-[var(--border-strong)] bg-[var(--surface-canvas)] px-1.5 py-1 font-mono text-[10px] text-[var(--ink-primary)]"
                            />
                          </label>
                          <label className="block space-y-0.5 min-w-0">
                            <span className="font-mono text-[8px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                              End
                            </span>
                            <input
                              type="date"
                              value={customEnd}
                              max={today}
                              onChange={(e) => setCustomEnd(e.target.value)}
                              className="w-full min-w-0 chamfer-xs border border-[var(--border-strong)] bg-[var(--surface-canvas)] px-1.5 py-1 font-mono text-[10px] text-[var(--ink-primary)]"
                            />
                          </label>
                        </div>
                      ),
                    },
                  ]
                : []),
            ],
            groups: [
              {
                id: 'analytics-range',
                title: 'Time Range',
                layout: 'chips' as const,
                items: (
                  [
                    ['7d', '7D'],
                    ['30d', '30D'],
                    ['90d', '90D'],
                    ['custom', 'Custom'],
                  ] as const
                ).map(([id, label]) => ({
                  id: `range-${id}`,
                  kind: 'action' as const,
                  label,
                  icon: id === '7d' ? ('barChart' as const) : undefined,
                  active: preset === id,
                  onSelect: () => setPreset(id),
                })),
              },
              {
                id: 'analytics-reports',
                title: 'Reports & Modules',
                items: [
                  {
                    id: 'analytics-weekly',
                    kind: 'link' as const,
                    label: 'Weekly Report',
                    icon: 'fileText' as const,
                    to: '/reports/weekly',
                  },
                  {
                    id: 'analytics-habits',
                    kind: 'link' as const,
                    label: 'Habits',
                    icon: 'repeat' as const,
                    to: '/habits',
                  },
                  {
                    id: 'analytics-goals',
                    kind: 'link' as const,
                    label: 'Goals',
                    icon: 'target' as const,
                    to: '/goals',
                  },
                ],
              },
            ],
          }
        : null,
    [data, overview, preset, customStart, customEnd, today],
  );
  useRegisterContextualUtility(analyticsUtilityConfig);

  if (!data || !overview) {
    return (
      <div className="space-y-4">
        <SkeletonBlock className="h-24" />
        <SkeletonBlock className="h-64" />
      </div>
    );
  }

  const maxCategoryCount = Math.max(1, ...overview.categoryBreakdown.map((c) => c.completed));

  const hasAnyActivity =
    overview.totalHabitsCompleted > 0 ||
    overview.tasksCompleted > 0 ||
    overview.totalFocusMinutes > 0 ||
    overview.workoutsCount > 0 ||
    overview.reflectionsCount > 0;

  return (
    <div className="space-y-3">
      <PageHeader
        kicker="Measured Progress"
        title="Progress Analytics"
        subtitle={`${overview.startDate} to ${overview.endDate} (${overview.daysCount} days)`}
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            <Link to="/reports/weekly">
              <Button variant="secondary" size="sm">
                <FileText className="w-3.5 h-3.5" />
                Weekly Report
              </Button>
            </Link>
          </div>
        }
      />

      {/* Telemetry KPI Strip */}
      <section aria-label="Key metrics" className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
        <TelemetryMetric
          label="Habit Rate"
          value={`${overview.avgHabitConsistency}%`}
          detail={`${overview.totalHabitsCompleted} check-ins`}
          accentColor="var(--accent-primary)"
        />
        <TelemetryMetric
          label="Tasks Done"
          value={overview.tasksCompleted}
          detail={`${overview.taskCompletionRate}% of ${overview.tasksTotal}`}
          accentColor="var(--highlight-primary)"
        />
        <TelemetryMetric
          label="Deep Focus"
          value={`${overview.totalFocusMinutes}m`}
          detail={`${overview.focusSessionsCompleted} sessions`}
          accentColor="var(--signal-emerald)"
        />
        <TelemetryMetric
          label="Movement"
          value={`${overview.workoutTotalMinutes}m`}
          detail={`${overview.workoutsCount} sessions`}
          accentColor="var(--signal-teal)"
        />
        <TelemetryMetric
          label="Active Goals"
          value={`${overview.avgGoalProgress}%`}
          detail={`${overview.activeGoalsCount} active`}
          accentColor="var(--signal-cobalt)"
        />
        <TelemetryMetric
          label="Reflections"
          value={overview.reflectionsCount}
          detail={`${overview.challengesCompleted} won`}
          accentColor="var(--accent-primary)"
        />
      </section>

      {!hasAnyActivity ? (
        <EmptyState
          icon={<Calendar className="w-6 h-6" />}
          title="No recorded entries in this window yet"
          description="Log a habit check-in or complete a focus session to explore trend lines."
          action={
            <div className="flex items-center gap-2 flex-wrap justify-center">
              <Link to="/habits">
                <Button size="sm">Log Today&apos;s Habits</Button>
              </Link>
              <Link to="/focus">
                <Button variant="secondary" size="sm">
                  Start Focus Session
                </Button>
              </Link>
            </div>
          }
        />
      ) : (
        <>
          {/* Primary Charts Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            <ChamferPanel chamfer="md" accentTop className="p-3">
              <SectionHeader
                title="Daily Habit Consistency"
                subtitle="% of scheduled habits completed"
              />
              <div className="h-[160px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={overview.dailySeries} margin={{ top: 6, right: 10, left: -18, bottom: 0 }}>
                    <defs>
                      <linearGradient id="meridianHabitFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="var(--accent-primary)" stopOpacity={0.32} />
                        <stop offset="95%" stopColor="var(--accent-primary)" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" vertical={false} />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 11, fill: 'var(--ink-muted)' }}
                      tickLine={false}
                      axisLine={false}
                      minTickGap={24}
                    />
                    <YAxis
                      domain={[0, 100]}
                      tick={{ fontSize: 11, fill: 'var(--ink-muted)' }}
                      tickLine={false}
                      axisLine={false}
                      tickFormatter={(v) => `${v}%`}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'var(--surface-elevated)',
                        borderColor: 'var(--accent-primary)',
                        borderRadius: '0px',
                        fontSize: '12px',
                        fontFamily: 'var(--font-mono)',
                        color: 'var(--ink-primary)',
                      }}
                      formatter={(value: unknown) => [`${String(value)}%`, 'Consistency']}
                    />
                    <Area
                      type="monotone"
                      dataKey="habitRate"
                      stroke="var(--accent-primary)"
                      strokeWidth={2.2}
                      fill="url(#meridianHabitFill)"
                      activeDot={{ r: 5, fill: 'var(--accent-primary)' }}
                      animationDuration={300}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </ChamferPanel>

            <ChamferPanel chamfer="md" accentTop accentColor="var(--highlight-primary)" className="p-3">
              <SectionHeader
                title="Focus & Movement Minutes"
                subtitle="Deep-work paired with daily movement"
              />
              <div className="h-[160px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={overview.dailySeries} margin={{ top: 6, right: 10, left: -18, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" vertical={false} />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 11, fill: 'var(--ink-muted)' }}
                      tickLine={false}
                      axisLine={false}
                      minTickGap={24}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: 'var(--ink-muted)' }}
                      tickLine={false}
                      axisLine={false}
                      tickFormatter={(v) => `${v}m`}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'var(--surface-elevated)',
                        borderColor: 'var(--accent-primary)',
                        borderRadius: '0px',
                        fontSize: '12px',
                        fontFamily: 'var(--font-mono)',
                        color: 'var(--ink-primary)',
                      }}
                    />
                    <Bar
                      dataKey="focusMinutes"
                      name="Focus (min)"
                      fill="var(--accent-primary)"
                      radius={[0, 0, 0, 0]}
                      animationDuration={300}
                    />
                    <Bar
                      dataKey="workoutMinutes"
                      name="Movement (min)"
                      fill="var(--highlight-primary)"
                      radius={[0, 0, 0, 0]}
                      animationDuration={300}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </ChamferPanel>
          </div>

          {/* Category Breakdown + Goal Progress Ring */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
            <ChamferPanel chamfer="md" className="lg:col-span-2 p-3.5">
              <SectionHeader title="Habit Completions by Category" subtitle="Momentum distribution" />
              {overview.categoryBreakdown.length === 0 ? (
                <p className="text-xs text-[var(--ink-muted)] py-3">
                  Complete habits across categories to see your personal momentum distribution.
                </p>
              ) : (
                <div className="grid sm:grid-cols-2 gap-x-4 gap-y-2">
                  {overview.categoryBreakdown.map((item) => {
                    const widthPct = Math.round((item.completed / maxCategoryCount) * 100);
                    return (
                      <div key={item.category} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-[var(--ink-primary)] truncate">{item.category}</span>
                          <span className="font-mono text-[11px] tabular-nums text-[var(--ink-secondary)] shrink-0">
                            {item.completed}
                          </span>
                        </div>
                        <SegmentedGauge
                          percent={widthPct}
                          segments={16}
                          height={6}
                          label={`${item.category} share`}
                        />
                      </div>
                    );
                  })}
                </div>
              )}
            </ChamferPanel>

            <ChamferPanel chamfer="md" brackets className="p-3.5 flex flex-col justify-between gap-2">
              <SectionHeader title="Horizon Momentum" subtitle="Active goal completion" />
              <div className="flex items-center gap-3">
                <ProgressRing percent={overview.avgGoalProgress} size={58} strokeWidth={5} />
                <div className="space-y-0.5 min-w-0">
                  <p className="font-display text-xs sm:text-sm font-semibold text-[var(--ink-primary)]">
                    {overview.activeGoalsCount} active {overview.activeGoalsCount === 1 ? 'goal' : 'goals'}
                  </p>
                  <p className="text-[11px] text-[var(--ink-secondary)] leading-snug">
                    Computed from real milestones and linked tasks.
                  </p>
                </div>
              </div>
              <div className="pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between text-[11px]">
                <span className="text-[var(--ink-muted)]">Written synthesis</span>
                <Link
                  to="/reports/weekly"
                  className="inline-flex items-center gap-1 font-mono uppercase tracking-[0.06em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline"
                >
                  Weekly Report
                  <ArrowRight className="w-3 h-3" />
                </Link>
              </div>
            </ChamferPanel>
          </div>
        </>
      )}

      <AdSenseSlot placementId="analytics_sidebar" />
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* Screen 25: Weekly Progress Report                                          */
/* -------------------------------------------------------------------------- */
export const WeeklyReportPage: React.FC = () => {
  const { data, services, saveProgressSnapshot, pushToast } = useApp();
  const today = toDateKey();
  const [weekOffset, setWeekOffset] = useState<0 | -7>(0);
  const [generating, setGenerating] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [selectedSnapshotId, setSelectedSnapshotId] = useState<string | null>(null);

  const weekEnd = useMemo(() => addDays(today, weekOffset), [today, weekOffset]);
  const weekStart = useMemo(() => addDays(weekEnd, -6), [weekEnd]);

  const weeklyStats = useMemo(() => {
    if (!data) return null;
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
      weekStart,
      weekEnd,
    );
  }, [data, weekStart, weekEnd]);

  const weeklyUtilityConfig = useMemo(
    () =>
      data && weeklyStats
        ? {
            id: 'weekly-report',
            title: 'Weekly Report',
            subtitle: `${weekStart.slice(5)} → ${weekEnd.slice(5)}`,
            groups: [
              {
                id: 'weekly-window',
                title: 'Window',
                layout: 'chips' as const,
                items: [
                  {
                    id: 'wk-current',
                    kind: 'action' as const,
                    label: 'Last 7d',
                    icon: 'calendar' as const,
                    active: weekOffset === 0,
                    onSelect: () => setWeekOffset(0),
                  },
                  {
                    id: 'wk-previous',
                    kind: 'action' as const,
                    label: 'Prior Wk',
                    active: weekOffset === -7,
                    onSelect: () => setWeekOffset(-7),
                  },
                ],
              },
              {
                id: 'weekly-nav',
                title: 'Related',
                items: [
                  {
                    id: 'wk-analytics',
                    kind: 'link' as const,
                    label: 'Analytics',
                    icon: 'barChart' as const,
                    to: '/analytics',
                  },
                  {
                    id: 'wk-planner',
                    kind: 'link' as const,
                    label: 'Daily Planner',
                    icon: 'checkSquare' as const,
                    to: '/planner',
                  },
                ],
              },
            ],
          }
        : null,
    [data, weeklyStats, weekStart, weekEnd, weekOffset],
  );
  useRegisterContextualUtility(weeklyUtilityConfig);

  if (!data || !weeklyStats) {
    return (
      <div className="space-y-4">
        <SkeletonBlock className="h-24" />
        <SkeletonBlock className="h-64" />
      </div>
    );
  }

  const goalsCompletedInPeriod = data.goals.filter(
    (g) => g.status === 'completed' && g.updatedAt.slice(0, 10) >= weekStart && g.updatedAt.slice(0, 10) <= weekEnd,
  ).length;

  const currentFacts = {
    habitsCompleted: weeklyStats.totalHabitsCompleted,
    tasksCompleted: weeklyStats.tasksCompleted,
    focusMinutes: weeklyStats.totalFocusMinutes,
    workoutsLogged: weeklyStats.workoutsCount,
    reflectionsWritten: weeklyStats.reflectionsCount,
    goalsCompleted: goalsCompletedInPeriod,
  };

  const sortedSnapshots = [...data.progressSnapshots].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const activeSnapshot: ProgressSnapshot | undefined =
    sortedSnapshots.find((s) => s.id === selectedSnapshotId) ??
    sortedSnapshots.find((s) => s.weekStart === weekStart && s.weekEnd === weekEnd) ??
    sortedSnapshots[0];

  const handleGenerateReview = async () => {
    setGenerating(true);
    setAiError(null);
    try {
      const contextText = buildProgressReviewContext(
        weekStart,
        weekEnd,
        currentFacts,
        data.goals.filter((g) => g.status === 'active'),
        data.reflections,
      );

      const { data: review } = await services.aiService.generateStructured({
        capabilityId: 'weekly_progress_review',
        systemInstruction: [
          'You are Vossan AI, a calm, grounded personal development reviewer.',
          `Coaching tone: ${data.preferences.coachingTone}.`,
          'Clearly ground every insight strictly in the user-supplied Recorded Facts. Never invent metrics, workouts, or habits that are not present.',
          'Return JSON strictly matching the schema with concise, practical bullet points.',
        ].join(' '),
        prompt: `Write a thoughtful weekly progress review based only on these recorded facts:\n\n${contextText}`,
        schema: AIWeeklyReviewSchema,
      });

      const snapshot: ProgressSnapshot = {
        id: `snap-${weekStart}-${Date.now()}`,
        weekStart,
        weekEnd,
        factsSummary: currentFacts,
        aiReview: review,
        createdAt: new Date().toISOString(),
      };
      await saveProgressSnapshot(snapshot);
      setSelectedSnapshotId(snapshot.id);
      pushToast({ title: 'Weekly review generated and saved locally', tone: 'success' });
    } catch (err) {
      setAiError(formatUserFacingAIError(err, { context: 'plan' }).message);
    } finally {
      setGenerating(false);
    }
  };

  const handleSaveFactsOnly = async () => {
    const snapshot: ProgressSnapshot = {
      id: `snap-${weekStart}-${Date.now()}`,
      weekStart,
      weekEnd,
      factsSummary: currentFacts,
      createdAt: new Date().toISOString(),
    };
    await saveProgressSnapshot(snapshot);
    setSelectedSnapshotId(snapshot.id);
    pushToast({ title: 'Weekly facts snapshot saved', tone: 'success' });
  };

  return (
    <div className="space-y-3">
      <PageHeader
        kicker="Weekly Synthesis"
        title="Weekly Progress Report"
        subtitle={`${formatDisplayDate(weekStart)} — ${formatDisplayDate(weekEnd)}`}
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            <SegmentedTabs<'current' | 'previous'>
              ariaLabel="Select report week"
              active={weekOffset === 0 ? 'current' : 'previous'}
              onChange={(val) => setWeekOffset(val === 'current' ? 0 : -7)}
              items={[
                { id: 'current', label: 'Last 7 Days' },
                { id: 'previous', label: 'Prior Week' },
              ]}
            />
            <Button variant="secondary" size="sm" onClick={handleSaveFactsOnly}>
              Save Facts
            </Button>
            <Button size="sm" onClick={handleGenerateReview} disabled={generating}>
              {generating ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
              {generating ? 'Synthesizing...' : 'Generate AI Review'}
            </Button>
          </div>
        }
      />

      {aiError && <ErrorState title="Could not generate AI Weekly Review" message={aiError} onRetry={handleGenerateReview} />}

      {/* Part 1: Verified Recorded Facts + Compact 7-Day Cadence */}
      <ChamferPanel chamfer="md" brackets accentTop className="p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-baseline justify-between gap-2 pb-2 border-b border-[var(--border-subtle)]">
          <div className="flex flex-wrap items-baseline gap-2">
            <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">
              Part 1 · Recorded Facts
            </span>
            <h2 className="font-display text-sm sm:text-base font-semibold text-[var(--ink-primary)]">
              Measured Activity ({weekStart} to {weekEnd})
            </h2>
          </div>
          <span className="font-mono text-[10px] text-[var(--ink-muted)]">Direct from local IndexedDB</span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
          {[
            { label: 'Habits Done', value: currentFacts.habitsCompleted, icon: CheckCircle2, color: 'var(--accent-primary)' },
            { label: 'Tasks Done', value: currentFacts.tasksCompleted, icon: Target, color: 'var(--highlight-primary)' },
            { label: 'Focus Time', value: `${currentFacts.focusMinutes}m`, icon: Timer, color: 'var(--signal-emerald)' },
            { label: 'Movement', value: currentFacts.workoutsLogged, icon: Flame, color: 'var(--signal-teal)' },
            { label: 'Reflections', value: currentFacts.reflectionsWritten, icon: FileText, color: 'var(--signal-cobalt)' },
            { label: 'Goals Met', value: currentFacts.goalsCompleted, icon: Sparkles, color: 'var(--highlight-primary)' },
          ].map((stat) => {
            const Icon = stat.icon;
            return (
              <TelemetryMetric
                key={stat.label}
                label={stat.label}
                value={stat.value}
                accentColor={stat.color}
                icon={<Icon className="w-3 h-3" />}
              />
            );
          })}
        </div>

        <div className="pt-2 border-t border-[var(--border-subtle)] flex flex-col sm:flex-row sm:items-center gap-3">
          <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--ink-secondary)] shrink-0">
            7-Day Habit Cadence
          </p>
          <div className="flex-1 grid grid-cols-7 gap-2 items-end h-12">
            {weeklyStats.dailySeries.map((day) => (
              <div key={day.date} className="flex flex-col items-center gap-0.5 h-full justify-end">
                <div className="w-full max-w-[32px] flex-1 bg-[var(--surface-subtle)] border border-[var(--border-subtle)] flex items-end overflow-hidden">
                  <div
                    className="w-full bg-[var(--accent-primary)] transition-all duration-300"
                    style={{ height: `${Math.max(8, day.habitRate)}%`, opacity: day.habitRate === 0 ? 0.18 : 0.92 }}
                    title={`${day.label}: ${day.habitRate}% (${day.habitsCompleted}/${day.habitsScheduled})`}
                  />
                </div>
                <span className="text-[9px] font-mono text-[var(--ink-muted)]">{day.label.split(' ')[1] || day.label}</span>
              </div>
            ))}
          </div>
        </div>
      </ChamferPanel>

      {/* Part 2: AI Weekly Interpretation & Saved Snapshots */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
        <ChamferPanel chamfer="md" accentTop accentColor="var(--highlight-primary)" className="lg:col-span-8 p-3.5">
          <div className="pb-2 border-b border-[var(--border-subtle)] flex flex-wrap items-baseline justify-between gap-2">
            <div className="flex flex-wrap items-baseline gap-2">
              <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--highlight-primary)]">
                Part 2 · AI Interpretation
              </span>
              <h2 className="font-display text-sm sm:text-base font-semibold text-[var(--ink-primary)]">
                {activeSnapshot
                  ? `Review for ${activeSnapshot.weekStart} — ${activeSnapshot.weekEnd}`
                  : 'No AI Weekly Review Yet'}
              </h2>
            </div>
          </div>

          {activeSnapshot?.aiReview ? (
            <div className="mt-2.5 space-y-2.5 text-xs">
              <div>
                <h3 className="font-mono text-[10px] uppercase tracking-[0.08em] font-semibold text-[var(--ink-primary)] mb-1">Recorded Achievements</h3>
                <ul className="space-y-0.5 list-disc pl-4 text-[var(--ink-secondary)]">
                  {activeSnapshot.aiReview.recordedAchievements.map((item, idx) => (
                    <li key={idx}><InlineMarkdown content={item} /></li>
                  ))}
                </ul>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 pt-2 border-t border-[var(--border-subtle)]">
                <div>
                  <h3 className="font-mono text-[10px] uppercase tracking-[0.08em] font-semibold text-[var(--ink-primary)] mb-1">Consistency Patterns</h3>
                  <ul className="space-y-0.5 list-disc pl-4 text-[var(--ink-secondary)]">
                    {activeSnapshot.aiReview.consistencyPatterns.map((item, idx) => (
                      <li key={idx}><InlineMarkdown content={item} /></li>
                    ))}
                  </ul>
                </div>
                <div>
                  <h3 className="font-mono text-[10px] uppercase tracking-[0.08em] font-semibold text-[var(--ink-primary)] mb-1">Potential Obstacles</h3>
                  <ul className="space-y-0.5 list-disc pl-4 text-[var(--ink-secondary)]">
                    {activeSnapshot.aiReview.potentialObstacles.map((item, idx) => (
                      <li key={idx}><InlineMarkdown content={item} /></li>
                    ))}
                  </ul>
                </div>
                <div>
                  <h3 className="font-mono text-[10px] uppercase tracking-[0.08em] font-semibold text-[var(--ink-primary)] mb-1">Practical Suggestions</h3>
                  <ul className="space-y-0.5 list-disc pl-4 text-[var(--ink-secondary)]">
                    {activeSnapshot.aiReview.practicalSuggestions.map((item, idx) => (
                      <li key={idx}><InlineMarkdown content={item} /></li>
                    ))}
                  </ul>
                </div>
                <div>
                  <h3 className="font-mono text-[10px] uppercase tracking-[0.08em] font-semibold text-[var(--ink-primary)] mb-1">Next Week Priorities</h3>
                  <ul className="space-y-0.5 list-disc pl-4 text-[var(--ink-secondary)]">
                    {activeSnapshot.aiReview.nextWeekPriorities.map((item, idx) => (
                      <li key={idx}><InlineMarkdown content={item} /></li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          ) : (
            <div className="py-5 text-center space-y-2">
              <p className="text-xs text-[var(--ink-secondary)] max-w-md mx-auto">
                Generate a structured review grounded strictly in your recorded habits, focus minutes, and reflections.
              </p>
              <Button size="sm" onClick={handleGenerateReview} disabled={generating}>
                <Sparkles className="w-3.5 h-3.5" />
                Generate AI Review
              </Button>
            </div>
          )}
        </ChamferPanel>

        {/* Saved Snapshots Archive */}
        <ChamferPanel chamfer="md" className="lg:col-span-4 p-3.5 space-y-2">
          <SectionHeader title="Saved Snapshots" subtitle={`${sortedSnapshots.length} local`} />
          {sortedSnapshots.length === 0 ? (
            <p className="text-xs text-[var(--ink-muted)] py-2">
              Weekly reports appear here for month-over-month comparison.
            </p>
          ) : (
            <div className="space-y-1.5 max-h-[260px] overflow-y-auto overscroll-contain pr-0.5">
              {sortedSnapshots.map((snap) => {
                const isSelected = activeSnapshot?.id === snap.id;
                return (
                  <button
                    key={snap.id}
                    type="button"
                    onClick={() => setSelectedSnapshotId(snap.id)}
                    className={`w-full text-left p-2 chamfer-xs border transition-colors cursor-pointer ${
                      isSelected
                        ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                        : 'border-[var(--border-subtle)] hover:bg-[var(--surface-subtle)]'
                    }`}
                  >
                    <p className="text-xs font-medium text-[var(--ink-primary)] font-mono tabular-nums">
                      {snap.weekStart} → {snap.weekEnd}
                    </p>
                    <p className="text-[11px] text-[var(--ink-secondary)] mt-0.5 tabular-nums">
                      {snap.factsSummary.habitsCompleted} habits · {snap.factsSummary.focusMinutes}m focus ·{' '}
                      {snap.aiReview ? 'AI review' : 'Facts only'}
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </ChamferPanel>
      </div>
    </div>
  );
};
