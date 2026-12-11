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
  ErrorState,
  InlineMarkdown,
  PageHeader,
  ProgressRing,
  SectionHeader,
  SegmentedTabs,
  SkeletonBlock,
} from '../design-system/primitives';
import { AnimatePresence, motion } from 'motion/react';
import { MECHA_SPRING_SNAPPY } from '../design-system/interactionCraft';
import { CommandHeader, SegmentedGauge } from '../design-system/hud';
import { useSyncedQueryParam } from '../hooks/useUrlSyncedState';
import {
  getChartAnimationProps,
  HUD_CHART_AXIS_PROPS,
  HUD_CHART_GRID_PROPS,
  HUD_TOOLTIP_CURSOR,
  summarizeHudChart,
} from '../design-system/hudChartModel';
import { HudChartDefs, HudChartFrame, HudTooltip } from '../design-system/HudChartFrame';
import { useHudIntensity } from '../design-system/useHudIntensity';

const RANGE_PRESETS = ['7d', '30d', '90d', 'custom'] as const;
type RangePreset = (typeof RANGE_PRESETS)[number];

/* -------------------------------------------------------------------------- */
/* Screen 24: Progress Analytics                                              */
/* -------------------------------------------------------------------------- */
export const AnalyticsPage: React.FC = () => {
  const { data } = useApp();
  const hudIntensity = useHudIntensity(data?.preferences.hudIntensity);
  const today = toDateKey();

  const [preset, setPreset] = useSyncedQueryParam<RangePreset>('range', RANGE_PRESETS, '30d');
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
    [data, overview, preset],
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
    <div className="flex flex-col gap-4">
      <CommandHeader
        code="AN-01"
        title="Progress Analytics"
        subtitle={`${overview.startDate} → ${overview.endDate} · ${overview.daysCount} days`}
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            <SegmentedTabs<RangePreset>
              ariaLabel="Analytics time range"
              active={preset}
              onChange={setPreset}
              items={[
                { id: '7d', label: '7D' },
                { id: '30d', label: '30D' },
                { id: '90d', label: '90D' },
                { id: 'custom', label: 'Custom' },
              ]}
            />
            <Link to="/reports/weekly">
              <Button variant="secondary" size="sm">
                <FileText className="w-3.5 h-3.5" />
                Weekly Report
              </Button>
            </Link>
          </div>
        }
      />

      {preset === 'custom' && (
        <div className="pb-2.5 border-b border-[var(--endfield-hairline)] flex flex-wrap items-center gap-3">
          <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--ink-muted)]">
            Custom Range
          </span>
          <label className="inline-flex items-center gap-2 text-xs text-[var(--ink-secondary)]">
            <span className="font-mono text-[10px] uppercase">Start</span>
            <input
              type="date"
              value={customStart}
              max={today}
              onChange={(e) => setCustomStart(e.target.value)}
              className="mecha-input px-2 py-1 font-mono text-xs text-[var(--ink-primary)]"
            />
          </label>
          <label className="inline-flex items-center gap-2 text-xs text-[var(--ink-secondary)]">
            <span className="font-mono text-[10px] uppercase">End</span>
            <input
              type="date"
              value={customEnd}
              max={today}
              onChange={(e) => setCustomEnd(e.target.value)}
              className="mecha-input px-2 py-1 font-mono text-xs text-[var(--ink-primary)]"
            />
          </label>
        </div>
      )}

      <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={preset}
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, transition: { duration: 0.08 } }}
        transition={MECHA_SPRING_SNAPPY}
        className="flex flex-col gap-4"
      >
      {/* Unboxed Baseline-Aligned KPI Telemetry Strip */}
      <div
        data-testid="analytics-telemetry-ribbon"
        className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 pb-3 border-b border-[var(--endfield-hairline)]"
      >
        {[
          { label: 'Habit Rate', value: `${overview.avgHabitConsistency}%`, note: `${overview.totalHabitsCompleted} logs`, tone: 'text-[var(--endfield-accent)]' },
          { label: 'Tasks Done', value: String(overview.tasksCompleted), note: `${overview.taskCompletionRate}%`, tone: 'text-[var(--ink-primary)]' },
          { label: 'Deep Focus', value: `${overview.totalFocusMinutes}m`, note: `${overview.focusSessionsCompleted} sess`, tone: 'text-[var(--signal-emerald)]' },
          { label: 'Movement', value: `${overview.workoutTotalMinutes}m`, note: `${overview.workoutsCount} sess`, tone: 'text-[var(--ink-primary)]' },
          { label: 'Goals', value: `${overview.avgGoalProgress}%`, note: `${overview.activeGoalsCount} active`, tone: 'text-[var(--ink-primary)]' },
          { label: 'Reflections', value: String(overview.reflectionsCount), note: `${overview.challengesCompleted} won`, tone: 'text-[var(--ink-primary)]' },
        ].map((kpi) => (
          <div key={kpi.label} className="min-w-0">
            <p className="font-mono text-[10px] uppercase tracking-[0.11em] text-[var(--ink-muted)] truncate">{kpi.label}</p>
            <p className={`font-display text-xl sm:text-2xl font-bold tabular-nums mt-0.5 ${kpi.tone}`}>
              {kpi.value}
            </p>
            <p className="font-mono text-[10px] text-[var(--ink-muted)] tabular-nums">{kpi.note}</p>
          </div>
        ))}
      </div>

      {!hasAnyActivity && (
        <div className="pb-2.5 border-b border-[var(--endfield-hairline)] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Calendar className="w-3.5 h-3.5 text-[var(--endfield-accent)] shrink-0" />
            <p className="text-xs text-[var(--ink-secondary)] truncate">
              Log habits, focus, or tasks to populate these charts.
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
            <Link to="/habits"><Button variant="secondary" size="sm">Log Habits</Button></Link>
            <Link to="/focus"><Button variant="secondary" size="sm">Start Focus</Button></Link>
            <Link to="/planner"><Button variant="ghost" size="sm">Plan Today</Button></Link>
          </div>
        </div>
      )}

      {/* Primary Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5 items-stretch">
        <HudChartFrame
          title="Daily Habit Consistency"
          summary={summarizeHudChart(overview.dailySeries, `${overview.daysCount}-day`)}
          columns={[{ key: 'label', label: 'Day' }, { key: 'habitRate', label: 'Consistency' }]}
          rows={overview.dailySeries.map((point) => ({ label: point.label, habitRate: `${point.habitRate}%` }))}
        >
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={overview.dailySeries} margin={{ top: 8, right: 24, left: -16, bottom: 0 }}>
                <HudChartDefs idPrefix="analytics-habits" />
                <CartesianGrid {...HUD_CHART_GRID_PROPS} />
                <XAxis
                  dataKey="label"
                  {...HUD_CHART_AXIS_PROPS}
                  minTickGap={24}
                />
                <YAxis
                  domain={[0, 100]}
                  {...HUD_CHART_AXIS_PROPS}
                  tickFormatter={(v) => `${v}%`}
                />
                <Tooltip content={<HudTooltip />} cursor={HUD_TOOLTIP_CURSOR} />
                <Area
                  type="monotone"
                  dataKey="habitRate"
                  stroke="var(--accent-primary)"
                  strokeWidth={2.2}
                  fill="url(#analytics-habits-cyan-fill)"
                  activeDot={{ r: 5, fill: 'var(--accent-primary)' }}
                  {...getChartAnimationProps(hudIntensity)}
                />
              </AreaChart>
            </ResponsiveContainer>
        </HudChartFrame>

        <HudChartFrame
          title="Focus & Movement Minutes"
          summary={`${overview.daysCount}-day total: ${overview.totalFocusMinutes} focus minutes and ${overview.workoutTotalMinutes} movement minutes.`}
          columns={[{ key: 'label', label: 'Day' }, { key: 'focusMinutes', label: 'Focus (min)' }, { key: 'workoutMinutes', label: 'Movement (min)' }]}
          rows={overview.dailySeries.map((point) => ({
            label: point.label,
            focusMinutes: point.focusMinutes,
            workoutMinutes: point.workoutMinutes,
          }))}
        >
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={overview.dailySeries} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <HudChartDefs idPrefix="analytics-activity" />
                <CartesianGrid {...HUD_CHART_GRID_PROPS} />
                <XAxis
                  dataKey="label"
                  {...HUD_CHART_AXIS_PROPS}
                  minTickGap={24}
                />
                <YAxis
                  {...HUD_CHART_AXIS_PROPS}
                  tickFormatter={(v) => `${v}m`}
                />
                <Tooltip content={<HudTooltip />} cursor={HUD_TOOLTIP_CURSOR} />
                <Bar
                  dataKey="focusMinutes"
                  name="Focus (min)"
                  fill="var(--accent-primary)"
                  radius={[0, 0, 0, 0]}
                  {...getChartAnimationProps(hudIntensity)}
                />
                <Bar
                  dataKey="workoutMinutes"
                  name="Movement (min)"
                  fill="var(--highlight-primary)"
                  radius={[0, 0, 0, 0]}
                  {...getChartAnimationProps(hudIntensity)}
                />
              </BarChart>
            </ResponsiveContainer>
        </HudChartFrame>
      </div>

      {/* Unboxed Category Breakdown + Goal Progress Band */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 pt-3 border-t border-[var(--endfield-hairline)] items-start">
        <section className="lg:col-span-8 space-y-2.5">
          <h2 className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--ink-secondary)]">
            Completions by Category
          </h2>
          {overview.categoryBreakdown.length === 0 ? (
            <div className="grid sm:grid-cols-2 gap-x-6 gap-y-2.5">
              {['Focus & Deep Work', 'Daily Habits', 'Movement & Health', 'Planning & Clarity'].map((name) => (
                <div key={name} className="space-y-1">
                  <div className="flex items-center justify-between text-xs gap-2">
                    <span className="font-medium text-[var(--ink-primary)] truncate">{name}</span>
                    <span className="font-mono text-[10px] text-[var(--ink-muted)] shrink-0">0</span>
                  </div>
                  <SegmentedGauge percent={0} segments={14} height={5} label={`${name} baseline`} />
                </div>
              ))}
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 gap-x-6 gap-y-2.5">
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
                      height={5}
                      label={`${item.category} share`}
                    />
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="lg:col-span-4 lg:border-l lg:border-[var(--endfield-hairline)] lg:pl-5 flex flex-col justify-between gap-3">
          <h2 className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--ink-secondary)]">
            Goal Progress
          </h2>
          <div className="flex items-center gap-3.5">
            <ProgressRing percent={overview.avgGoalProgress} size={56} strokeWidth={4.5} />
            <div className="min-w-0">
              <p className="font-display text-sm font-semibold text-[var(--ink-primary)]">
                {overview.activeGoalsCount} active {overview.activeGoalsCount === 1 ? 'goal' : 'goals'}
              </p>
              <Link
                to="/reports/weekly"
                className="mt-1 inline-flex items-center gap-1 font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--endfield-accent)] hover:underline"
              >
                Open Weekly Report
                <ArrowRight className="w-3 h-3" />
              </Link>
            </div>
          </div>
        </section>
      </div>

      </motion.div>
      </AnimatePresence>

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
    <div className="flex flex-col gap-4">
      <CommandHeader
        code="RP-01"
        title="Weekly Report"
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

      {/* Part 1: Unboxed Recorded Facts Strip + 7-Day Cadence */}
      <section className="space-y-3 pb-4 border-b border-[var(--endfield-hairline)]">
        <div
          data-testid="weekly-report-telemetry-ribbon"
          className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4"
        >
          {[
            { label: 'Habits Done', value: String(currentFacts.habitsCompleted), tone: 'text-[var(--endfield-accent)]' },
            { label: 'Tasks Done', value: String(currentFacts.tasksCompleted), tone: 'text-[var(--ink-primary)]' },
            { label: 'Focus Time', value: `${currentFacts.focusMinutes}m`, tone: 'text-[var(--signal-emerald)]' },
            { label: 'Movement', value: String(currentFacts.workoutsLogged), tone: 'text-[var(--ink-primary)]' },
            { label: 'Reflections', value: String(currentFacts.reflectionsWritten), tone: 'text-[var(--ink-primary)]' },
            { label: 'Goals Met', value: String(currentFacts.goalsCompleted), tone: 'text-[var(--ink-primary)]' },
          ].map((item) => (
            <div key={item.label}>
              <p className="font-mono text-[10px] uppercase tracking-[0.11em] text-[var(--ink-muted)]">{item.label}</p>
              <p className={`font-display text-xl sm:text-2xl font-bold tabular-nums mt-0.5 ${item.tone}`}>{item.value}</p>
            </div>
          ))}
        </div>

        <div className="pt-2 flex flex-col sm:flex-row sm:items-center gap-3">
          <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--ink-muted)] shrink-0">
            7-Day Habit Cadence
          </p>
          <div className="flex-1 grid grid-cols-7 gap-2 items-end h-10">
            {weeklyStats.dailySeries.map((day) => (
              <div key={day.date} className="flex flex-col items-center gap-1 h-full justify-end">
                <div className="w-full max-w-[36px] flex-1 bg-[var(--vossan-l1-well)] border border-[var(--endfield-hairline)] flex items-end overflow-hidden">
                  <div
                    className="w-full bg-[var(--endfield-accent)] transition-all duration-300"
                    style={{ height: `${Math.max(8, day.habitRate)}%`, opacity: day.habitRate === 0 ? 0.18 : 0.92 }}
                    title={`${day.label}: ${day.habitRate}% (${day.habitsCompleted}/${day.habitsScheduled})`}
                  />
                </div>
                <span className="text-[9px] font-mono text-[var(--ink-muted)] leading-none">{day.label.split(' ')[1] || day.label}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Part 2: Open AI Weekly Review & Saved Snapshots */}
      <AnimatePresence mode="wait" initial={false}>
      <motion.div key={`${weekOffset}-${selectedSnapshotId ?? "live"}`} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.08 } }} transition={MECHA_SPRING_SNAPPY} className="flex flex-col gap-4">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-8 flex flex-col gap-3 min-w-0">
          <div>
            <div className="pb-1.5 border-b border-[var(--border-subtle)] flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-display text-sm font-semibold text-[var(--ink-primary)]">
                {activeSnapshot
                  ? `AI Review (${activeSnapshot.weekStart} — ${activeSnapshot.weekEnd})`
                  : 'AI Weekly Review'}
              </h2>
            </div>

            {activeSnapshot?.aiReview ? (
              <div className="mt-2 space-y-2 text-xs">
                <div>
                  <h3 className="font-mono text-[10px] uppercase tracking-[0.08em] font-semibold text-[var(--ink-primary)] mb-0.5">Recorded Achievements</h3>
                  <ul className="space-y-0.5 list-disc pl-4 text-[var(--ink-secondary)]">
                    {activeSnapshot.aiReview.recordedAchievements.map((item, idx) => (
                      <li key={idx}><InlineMarkdown content={item} /></li>
                    ))}
                  </ul>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2 pt-1.5 border-t border-[var(--border-subtle)]">
                  <div>
                    <h3 className="font-mono text-[10px] uppercase tracking-[0.08em] font-semibold text-[var(--ink-primary)] mb-0.5">Consistency Patterns</h3>
                    <ul className="space-y-0.5 list-disc pl-4 text-[var(--ink-secondary)]">
                      {activeSnapshot.aiReview.consistencyPatterns.map((item, idx) => (
                        <li key={idx}><InlineMarkdown content={item} /></li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <h3 className="font-mono text-[10px] uppercase tracking-[0.08em] font-semibold text-[var(--ink-primary)] mb-0.5">Potential Obstacles</h3>
                    <ul className="space-y-0.5 list-disc pl-4 text-[var(--ink-secondary)]">
                      {activeSnapshot.aiReview.potentialObstacles.map((item, idx) => (
                        <li key={idx}><InlineMarkdown content={item} /></li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <h3 className="font-mono text-[10px] uppercase tracking-[0.08em] font-semibold text-[var(--ink-primary)] mb-0.5">Practical Suggestions</h3>
                    <ul className="space-y-0.5 list-disc pl-4 text-[var(--ink-secondary)]">
                      {activeSnapshot.aiReview.practicalSuggestions.map((item, idx) => (
                        <li key={idx}><InlineMarkdown content={item} /></li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <h3 className="font-mono text-[10px] uppercase tracking-[0.08em] font-semibold text-[var(--ink-primary)] mb-0.5">Next Week Priorities</h3>
                    <ul className="space-y-0.5 list-disc pl-4 text-[var(--ink-secondary)]">
                      {activeSnapshot.aiReview.nextWeekPriorities.map((item, idx) => (
                        <li key={idx}><InlineMarkdown content={item} /></li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            ) : (
              <div className="mt-2.5 space-y-2.5">
                <p className="text-xs text-[var(--ink-secondary)]">
                  Generate a review grounded strictly in your recorded week above.
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {['01 · Achievements', '02 · Consistency', '03 · Obstacles', '04 · Next Week'].map((item) => (
                    <div
                      key={item}
                      className="chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-canvas)] px-2.5 py-2 font-mono text-[10px] uppercase tracking-[0.06em] text-[var(--highlight-primary)]"
                    >
                      {item}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Saved Snapshots Archive */}
        <aside className="lg:col-span-4 lg:border-l lg:border-[var(--endfield-hairline)] lg:pl-5 flex flex-col justify-between gap-3 min-w-0">
          <div className="space-y-2 flex-1 flex flex-col">
            <SectionHeader title="Saved Snapshots" subtitle={`${sortedSnapshots.length} saved`} />
            {sortedSnapshots.length === 0 ? (
              <div className="flex-1 flex flex-col justify-center items-center chamfer-xs border border-dashed border-[var(--border-subtle)] bg-[var(--surface-canvas)] p-3 text-xs text-[var(--ink-muted)] text-center">
                No saved snapshots yet.
              </div>
            ) : (
              <div className="space-y-1.5">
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
                          : 'border-[var(--border-subtle)] bg-[var(--surface-canvas)] hover:bg-[var(--surface-subtle)]'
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
          </div>
          <div className="pt-1.5 border-t border-[var(--border-subtle)] flex items-center justify-end text-[11px]">
            <Link
              to="/analytics"
              className="font-mono uppercase tracking-[0.06em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline"
            >
              Analytics →
            </Link>
          </div>
        </aside>
      </div>
      </motion.div>
      </AnimatePresence>
    </div>
  );
};
