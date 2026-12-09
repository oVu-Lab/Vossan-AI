import React, { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  Circle,
  Flag,
  Plus,
  Sparkles,
  Target,
  Trash2,
} from 'lucide-react';
import { buildGoalPlanningContext } from '../../application/contextBuilders';
import { PROMPT_TEMPLATES } from '../../domain/aiContracts';
import { formatUserFacingAIError } from '../../domain/aiErrorPresentation';
import { addDays, toDateKey } from '../../domain/dates';
import { calculateGoalProgress } from '../../domain/goals';
import { AIGoalBreakdownSchema, GoalCreateSchema } from '../../domain/schemas';
import type { Goal, GoalHorizon, GoalMilestone, GoalStatus, PriorityLevel } from '../../domain/types';
import { useApp } from '../context/AppContext';
import { useRegisterContextualUtility } from '../context/ContextualUtilityContext';
import {
  Button,
  ConfirmDialog,
  Dialog,
  EmptyState,
  ErrorState,
  Input,
  MarkdownView,
  PageHeader,
  ProgressRing,
  SectionHeader,
  SegmentedTabs,
  Select,
  TextArea,
} from '../design-system/primitives';
import { ChamferPanel, SegmentedGauge, TelemetryMetric, TelemetryRibbon } from '../design-system/hud';
import { HudPanel } from '../design-system/HudPanel';

const GOAL_CATEGORIES = [
  'Personal development',
  'Education',
  'Fitness and general activity',
  'Social confidence',
  'Productivity',
  'Skills',
  'Creativity',
  'Lifestyle',
];

const GOAL_STARTERS: Array<{
  code: string;
  title: string;
  description: string;
  category: string;
  shortCategory: string;
  horizon: GoalHorizon;
  priority: PriorityLevel;
  offsetDays: number;
}> = [
  {
    code: 'BP-01',
    title: 'Ship a Personal Portfolio Project',
    description: 'Plan, build, and publish one complete project end-to-end.',
    category: 'Productivity',
    shortCategory: 'PRODUCTIVITY',
    horizon: 'short',
    priority: 'high',
    offsetDays: 30,
  },
  {
    code: 'BP-02',
    title: 'Build a Consistent 5K Running Base',
    description: 'Progress steadily from 3 weekly runs to a comfortable 5K.',
    category: 'Fitness and general activity',
    shortCategory: 'FITNESS',
    horizon: 'medium',
    priority: 'medium',
    offsetDays: 60,
  },
  {
    code: 'BP-03',
    title: 'Master a Core Technical Skill',
    description: 'Complete structured study modules and 3 practical exercises.',
    category: 'Skills',
    shortCategory: 'SKILLS',
    horizon: 'medium',
    priority: 'high',
    offsetDays: 75,
  },
  {
    code: 'BP-04',
    title: 'Strengthen Confident Communication',
    description: 'Practice concise speaking, listening, and weekly reflection.',
    category: 'Social confidence',
    shortCategory: 'SOCIAL',
    horizon: 'long',
    priority: 'medium',
    offsetDays: 120,
  },
];

/* -------------------------------------------------------------------------- */
/* Screen 10: Goals Dashboard                                                 */
/* -------------------------------------------------------------------------- */
export const GoalsPage: React.FC = () => {
  const { data, saveGoal, deleteGoal, pushToast } = useApp();
  const [statusTab, setStatusTab] = useState<'active' | 'completed' | 'all' | 'blueprints'>('active');
  const [horizonFilter, setHorizonFilter] = useState<'all' | GoalHorizon>('all');
  const [modalOpen, setModalOpen] = useState(false);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState(GOAL_CATEGORIES[0]);
  const [horizon, setHorizon] = useState<GoalHorizon>('medium');
  const [targetDate, setTargetDate] = useState(addDays(toDateKey(), 45));
  const [priority, setPriority] = useState<PriorityLevel>('medium');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDeleteGoal, setConfirmDeleteGoal] = useState<Goal | null>(null);
  const [deletingGoal, setDeletingGoal] = useState(false);

  const activeGoalsCount = useMemo(
    () => (data ? data.goals.filter((g) => g.status === 'active').length : 0),
    [data],
  );
  const completedGoalsCount = useMemo(
    () => (data ? data.goals.filter((g) => g.status === 'completed').length : 0),
    [data],
  );

  const goalsUtilityConfig = useMemo(
    () =>
      data
        ? {
            id: 'goals',
            title: 'Goal Tools',
            subtitle: `${activeGoalsCount} active`,
            groups: [
              {
                id: 'goal-actions',
                items: [
                  {
                    id: 'goal-new',
                    kind: 'action' as const,
                    label: 'New Goal',
                    icon: 'plus' as const,
                    emphasis: 'primary' as const,
                    onSelect: () => {
                      setFormError(null);
                      setModalOpen(true);
                    },
                  },
                ],
              },
              {
                id: 'goal-status',
                title: 'Status',
                layout: 'chips' as const,
                items: [
                  {
                    id: 'goal-st-active',
                    kind: 'action' as const,
                    label: `Active (${activeGoalsCount})`,
                    shortLabel: `Act ${activeGoalsCount}`,
                    icon: 'target' as const,
                    active: statusTab === 'active',
                    onSelect: () => setStatusTab('active'),
                  },
                  {
                    id: 'goal-st-completed',
                    kind: 'action' as const,
                    label: `Completed (${completedGoalsCount})`,
                    shortLabel: `Done ${completedGoalsCount}`,
                    active: statusTab === 'completed',
                    onSelect: () => setStatusTab('completed'),
                  },
                  {
                    id: 'goal-st-all',
                    kind: 'action' as const,
                    label: 'All',
                    active: statusTab === 'all',
                    onSelect: () => setStatusTab('all'),
                  },
                ],
              },
              {
                id: 'goal-horizon',
                title: 'Horizon',
                layout: 'chips' as const,
                items: [
                  {
                    id: 'goal-hz-all',
                    kind: 'action' as const,
                    label: 'All',
                    active: horizonFilter === 'all',
                    onSelect: () => setHorizonFilter('all'),
                  },
                  {
                    id: 'goal-hz-short',
                    kind: 'action' as const,
                    label: 'Short',
                    active: horizonFilter === 'short',
                    onSelect: () => setHorizonFilter('short'),
                  },
                  {
                    id: 'goal-hz-medium',
                    kind: 'action' as const,
                    label: 'Medium',
                    shortLabel: 'Med',
                    active: horizonFilter === 'medium',
                    onSelect: () => setHorizonFilter('medium'),
                  },
                  {
                    id: 'goal-hz-long',
                    kind: 'action' as const,
                    label: 'Long',
                    active: horizonFilter === 'long',
                    onSelect: () => setHorizonFilter('long'),
                  },
                ],
              },
              {
                id: 'goal-related',
                title: 'Related',
                items: [
                  {
                    id: 'goal-planner',
                    kind: 'link' as const,
                    label: 'Daily Planner',
                    icon: 'checkSquare' as const,
                    to: '/planner',
                  },
                  {
                    id: 'goal-analytics',
                    kind: 'link' as const,
                    label: 'Analytics',
                    icon: 'barChart' as const,
                    to: '/analytics',
                  },
                ],
              },
            ],
          }
        : null,
    [data, activeGoalsCount, completedGoalsCount, statusTab, horizonFilter],
  );
  useRegisterContextualUtility(goalsUtilityConfig);

  if (!data) return null;

  const today = toDateKey();
  const visibleGoals = data.goals
    .filter((g) => (statusTab === 'all' || statusTab === 'blueprints' ? true : g.status === statusTab))
    .filter((g) => (horizonFilter === 'all' ? true : g.horizon === horizonFilter));

  const handleCreateGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = GoalCreateSchema.safeParse({
      title,
      description,
      category,
      horizon,
      targetDate,
      priority,
      notes,
    });
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? 'Please check goal details.');
      return;
    }
    setSaving(true);
    try {
      const now = new Date().toISOString();
      await saveGoal({
        id: `goal-${Date.now()}`,
        ...parsed.data,
        status: 'active',
        linkedHabitIds: [],
        reflections: [],
        createdAt: now,
        updatedAt: now,
      });
      setModalOpen(false);
      setTitle('');
      setDescription('');
      setNotes('');
      pushToast({ title: 'Goal created', tone: 'success' });
    } catch (err) {
      pushToast({
        title: 'Could not create goal',
        description: err instanceof Error ? err.message : 'Please try again.',
        tone: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmedGoalDelete = async () => {
    if (!confirmDeleteGoal) return;
    setDeletingGoal(true);
    try {
      await deleteGoal(confirmDeleteGoal.id, true);
      setConfirmDeleteGoal(null);
    } finally {
      setDeletingGoal(false);
    }
  };

  const activeGoals = data.goals.filter((g) => g.status === 'active');
  const activeGoalProgress = activeGoals.map((goal) => ({
    goal,
    prog: calculateGoalProgress(goal, data.milestones, data.tasks, today),
  }));
  const avgGoalProgress =
    activeGoalProgress.length === 0
      ? 0
      : Math.round(
          activeGoalProgress.reduce((sum, item) => sum + item.prog.percentComplete, 0) / activeGoalProgress.length,
        );
  const completedMilestonesTotal = data.milestones.filter((m) => m.completed).length;

  const openStarterGoal = (starter: (typeof GOAL_STARTERS)[number]) => {
    setTitle(starter.title);
    setDescription(starter.description);
    setCategory(starter.category);
    setHorizon(starter.horizon);
    setPriority(starter.priority);
    setTargetDate(addDays(today, starter.offsetDays));
    setFormError(null);
    setModalOpen(true);
  };

  return (
    <div className="flex flex-col gap-3">
      <PageHeader
        title="Goals & Milestones"
        actions={
          <Button size="sm" onClick={() => { setFormError(null); setModalOpen(true); }}>
            <Plus className="w-3.5 h-3.5" />
            New Goal
          </Button>
        }
      />

      <TelemetryRibbon
        testId="goals-telemetry-ribbon"
        items={[
          {
            label: 'Active Goals',
            value: activeGoalsCount,
            note: data.goals.length > activeGoalsCount ? `${data.goals.length} total` : undefined,
            accentColor: 'var(--accent-primary)',
            active: activeGoalsCount > 0,
          },
          {
            label: 'Avg Progress',
            value: `${avgGoalProgress}%`,
            accentColor: 'var(--signal-emerald)',
            active: avgGoalProgress > 0,
          },
          {
            label: 'Milestones',
            value: `${completedMilestonesTotal}/${data.milestones.length}`,
            accentColor: 'var(--highlight-primary)',
            active: completedMilestonesTotal > 0,
          },
          {
            label: 'Completed',
            value: completedGoalsCount,
            accentColor: 'var(--signal-teal)',
            active: completedGoalsCount > 0,
          },
        ]}
      />

      {/* Open Asymmetric Mission Console: Mission Dossiers (8 cols) + Horizon Portfolio (4 cols) */}
      <div className="grid grid-cols-1 gap-4 items-start lg:grid-cols-12">
        <div className="lg:col-span-8 min-w-0 flex flex-col">
          <HudPanel
            code="GL-01"
            title={statusTab === 'blueprints' ? 'MISSION BLUEPRINTS' : 'MISSION DOSSIERS'}
            hero={false}
            surface="architectural"
            watermark="GL"
            actions={
              <SegmentedTabs<'active' | 'completed' | 'all' | 'blueprints'>
                ariaLabel="Goal status filter"
                active={statusTab}
                onChange={setStatusTab}
                items={[
                  { id: 'active', label: `Active (${activeGoalsCount})` },
                  { id: 'completed', label: `Done (${completedGoalsCount})` },
                  { id: 'all', label: `All (${data.goals.length})` },
                  { id: 'blueprints', label: 'Blueprints' },
                ]}
              />
            }
          >
            {statusTab !== 'blueprints' && (
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3.5 pb-2.5 border-b border-[var(--border-subtle)]">
                <SegmentedTabs<'all' | GoalHorizon>
                  ariaLabel="Goal horizon filter"
                  active={horizonFilter}
                  onChange={setHorizonFilter}
                  items={[
                    { id: 'all', label: 'All Horizons' },
                    { id: 'short', label: 'Short' },
                    { id: 'medium', label: 'Medium' },
                    { id: 'long', label: 'Long' },
                  ]}
                />
                <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-muted)] tabular-nums">
                  {visibleGoals.length} DOSSIER{visibleGoals.length === 1 ? '' : 'S'}
                </span>
              </div>
            )}

            {statusTab === 'blueprints' || (visibleGoals.length === 0 && statusTab !== 'completed') ? (
              <div className="space-y-3">
                <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--ink-muted)]">
                  4 MISSION BLUEPRINTS // SELECT TO ARM TRACK
                </p>
                <div className="grid min-w-0 sm:grid-cols-2 gap-3">
                  {GOAL_STARTERS.map((starter) => (
                    <div
                      key={starter.title}
                      className="group relative min-w-0 p-3.5 pl-4 mecha-architectural transition-colors flex flex-col justify-between gap-3"
                    >
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute left-[1.5px] top-3 bottom-3 w-[2px] bg-[var(--accent-primary)] opacity-80"
                      />
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="font-mono text-[9.5px] font-semibold uppercase tracking-[0.1em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)] whitespace-nowrap">
                            {starter.shortCategory}
                          </span>
                          <span className="font-mono text-[9.5px] uppercase tracking-[0.08em] text-[var(--ink-muted)] whitespace-nowrap tabular-nums">
                            {starter.horizon.toUpperCase()} · T+{starter.offsetDays}D
                          </span>
                        </div>
                        <h3 className="font-display text-sm font-bold text-[var(--ink-primary)] leading-snug">
                          {starter.title}
                        </h3>
                        <p className="text-xs text-[var(--ink-secondary)] leading-relaxed line-clamp-2">
                          {starter.description}
                        </p>
                      </div>
                      <div className="pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2">
                        <span className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">
                          {starter.code}
                        </span>
                        <Button size="sm" variant="secondary" className="!min-h-[28px] !py-0.5 !px-2.5" onClick={() => openStarterGoal(starter)}>
                          Use Template
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : visibleGoals.length === 0 ? (
              <div className="flex-1 flex items-center justify-center py-6">
                <EmptyState
                  compact
                  icon={<Target className="w-4 h-4" />}
                  title="No completed goals yet"
                  action={<Button size="sm" variant="secondary" onClick={() => setStatusTab('active')}>View Active</Button>}
                />
              </div>
            ) : (
              <div className="divide-y divide-[var(--border-subtle)] -mx-1">
                {visibleGoals.map((goal, idx) => {
                  const prog = calculateGoalProgress(goal, data.milestones, data.tasks, today);
                  const accent = goal.status === 'completed' ? 'var(--signal-emerald)' : 'var(--accent-primary)';
                  const goalMilestones = data.milestones
                    .filter((milestone) => milestone.goalId === goal.id)
                    .sort((a, b) => a.order - b.order);
                  const nextMilestone = goalMilestones.find((milestone) => !milestone.completed);
                  return (
                    <article
                      key={goal.id}
                      className="group relative py-4 first:pt-1 last:pb-1 px-1"
                    >
                      <div className="grid grid-cols-1 md:grid-cols-[1fr_132px] gap-4 items-stretch">
                        {/* Left Mission Brief & Waypoint Progression Track */}
                        <div className="flex flex-col justify-between gap-2.5 min-w-0 pl-3 border-l-2" style={{ borderLeftColor: accent }}>
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 font-mono text-[9.5px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">
                              <span className="font-semibold text-[var(--ink-secondary)]">
                                {String(idx + 1).padStart(2, '0')} // {goal.category}
                              </span>
                              <span>·</span>
                              <span>{goal.horizon}-TERM</span>
                              <span>·</span>
                              <span className={goal.priority === 'high' ? 'text-[var(--highlight-primary)] font-semibold' : ''}>
                                {goal.priority} PRIORITY
                              </span>
                            </div>
                            <Link
                              to={`/goals/${goal.id}`}
                              className="block font-display text-lg sm:text-[19px] font-bold tracking-tight text-[var(--ink-primary)] hover:text-[var(--accent-primary)] transition-colors leading-snug"
                            >
                              {goal.title}
                            </Link>
                            {goal.description && (
                              <p className="text-xs text-[var(--ink-secondary)] leading-relaxed line-clamp-2">
                                {goal.description}
                              </p>
                            )}
                          </div>

                          {/* Milestone Waypoint Progression Track */}
                          <div className="space-y-2 pt-1">
                            <SegmentedGauge
                              percent={prog.percentComplete}
                              segments={20}
                              height={6}
                              color={accent}
                              label={`${goal.title} completion`}
                            />
                            {goalMilestones.length > 0 && (
                              <div className="flex flex-wrap items-center gap-2">
                                {goalMilestones.slice(0, 5).map((ms, msIdx) => (
                                  <span
                                    key={ms.id}
                                    className={`inline-flex items-center gap-1.5 font-mono text-[10px] px-2 py-0.5 border ${
                                      ms.completed
                                        ? 'border-[var(--signal-emerald)]/45 bg-[var(--signal-emerald)]/10 text-[var(--signal-emerald)]'
                                        : ms.id === nextMilestone?.id
                                          ? 'border-[var(--accent-primary)]/45 bg-[var(--accent-soft)] text-[var(--accent-strong)] dark:text-[var(--accent-primary)]'
                                          : 'border-[var(--border-subtle)] text-[var(--ink-muted)]'
                                    }`}
                                  >
                                    <span aria-hidden="true">{ms.completed ? '◆' : '◇'}</span>
                                    <span className="truncate max-w-[160px]">{String(msIdx + 1).padStart(2, '0')} {ms.title}</span>
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                            <span className="font-mono text-[10.5px] uppercase tracking-[0.08em] tabular-nums text-[var(--ink-muted)]">
                              {prog.completedMilestones}/{prog.totalMilestones} WAYPOINTS · TARGET {goal.targetDate}
                            </span>
                            <div className="flex items-center gap-2.5 shrink-0">
                              <Link
                                to={`/goals/${goal.id}`}
                                className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline"
                              >
                                Open Dossier →
                              </Link>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteGoal(goal)}
                                aria-label={`Delete goal ${goal.title}`}
                                className="p-1 text-[var(--ink-muted)] hover:text-[var(--state-danger)] cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>

                        {/* Right Editorial Oversized % Telemetry Column */}
                        <div className="flex flex-row md:flex-col justify-between items-center md:items-end md:pl-4 pt-2 md:pt-0 border-t md:border-t-0 md:border-l border-[var(--border-subtle)]">
                          <div className="md:text-right">
                            <span className="block font-mono text-[9px] font-semibold uppercase tracking-[0.14em] text-[var(--ink-muted)]">
                              COMPLETION
                            </span>
                            <p
                              className="font-display text-[34px] md:text-[40px] font-bold leading-none tabular-nums tracking-tight mt-0.5"
                              style={{ color: accent }}
                            >
                              {prog.percentComplete}
                              <span className="text-base font-mono font-semibold text-[var(--ink-muted)]">%</span>
                            </p>
                          </div>

                          {goal.status === 'active' ? (
                            <span
                              className={`inline-flex items-center px-2 py-0.5 font-mono text-[9.5px] font-semibold uppercase tracking-[0.12em] border tabular-nums ${
                                prog.isOverdue
                                  ? 'border-[var(--highlight-primary)]/50 bg-[var(--highlight-primary)]/12 text-[var(--highlight-primary)]'
                                  : 'border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-[var(--ink-secondary)]'
                              }`}
                            >
                              {prog.isOverdue ? `T+${Math.abs(prog.daysRemaining)}D LATE` : `T-${prog.daysRemaining}D`}
                            </span>
                          ) : (
                            <span className="inline-flex items-center px-2 py-0.5 font-mono text-[9.5px] font-semibold uppercase tracking-[0.12em] border border-[var(--signal-emerald)]/45 bg-[var(--signal-emerald)]/12 text-[var(--signal-emerald)]">
                              COMPLETE
                            </span>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </HudPanel>
        </div>

        {/* Right 4-Col Panel: Milestone Portfolio & Horizon Mix */}
        <aside className="lg:col-span-4 min-w-0 flex flex-col">
          <HudPanel
            code="GL-02"
            title="HORIZON PORTFOLIO"
            subtitle={activeGoals.length > 0 ? `${activeGoals.length} active tracks` : 'Horizon schematic'}
            surface="architectural"
          >
            <div className="flex flex-col justify-between gap-4">
              {activeGoalProgress.length === 0 ? (
                <div className="border-l-2 border-[var(--border-strong)] bg-[var(--surface-subtle)]/45 p-3.5 space-y-2">
                  <svg viewBox="0 0 220 56" className="w-full max-w-[220px] h-[56px]" aria-hidden="true">
                    <line x1="14" y1="26" x2="206" y2="26" stroke="var(--border-strong)" strokeWidth="1.2" strokeDasharray="4 3" />
                    <polygon points="34,19 41,26 34,33 27,26" fill="var(--accent-soft)" stroke="var(--accent-primary)" strokeWidth="1.4" />
                    <polygon points="110,20 116,26 110,32 104,26" fill="var(--surface-panel)" stroke="var(--accent-strong)" strokeWidth="1.2" />
                    <polygon points="186,20 192,26 186,32 180,26" fill="var(--surface-panel)" stroke="var(--signal-emerald)" strokeWidth="1.2" />
                    <text x="34" y="48" textAnchor="middle" fill="var(--ink-secondary)" fontFamily="var(--font-mono)" fontSize="8.5">T+30D</text>
                    <text x="110" y="48" textAnchor="middle" fill="var(--ink-secondary)" fontFamily="var(--font-mono)" fontSize="8.5">T+60D</text>
                    <text x="186" y="48" textAnchor="middle" fill="var(--ink-secondary)" fontFamily="var(--font-mono)" fontSize="8.5">T+120D</text>
                  </svg>
                  <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
                    Select a mission blueprint or create a custom goal to arm milestone telemetry.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-[var(--border-subtle)]">
                  {activeGoalProgress.slice(0, 8).map(({ goal, prog }) => (
                    <div key={goal.id} className="space-y-1.5 py-2.5 first:pt-0 last:pb-0">
                      <div className="flex items-baseline justify-between gap-2">
                        <Link
                          to={`/goals/${goal.id}`}
                          className="truncate text-xs font-semibold text-[var(--ink-primary)] hover:text-[var(--accent-primary)] transition-colors"
                        >
                          {goal.title}
                        </Link>
                        <span className="shrink-0 font-mono text-[11px] font-bold tabular-nums text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">
                          {prog.percentComplete}%
                        </span>
                      </div>
                      <SegmentedGauge
                        percent={prog.percentComplete}
                        segments={12}
                        height={4}
                        label={`${goal.title} milestone progress`}
                      />
                      <div className="flex items-center justify-between font-mono text-[9.5px] tabular-nums text-[var(--ink-muted)]">
                        <span>{prog.completedMilestones}/{prog.totalMilestones} WAYPOINTS</span>
                        <span>{goal.targetDate}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="pt-3 border-t border-[var(--border-subtle)] grid grid-cols-3 divide-x divide-[var(--border-subtle)] text-center">
                {([
                  { id: 'short' as const, label: 'SHORT', color: 'var(--accent-primary)' },
                  { id: 'medium' as const, label: 'MEDIUM', color: 'var(--highlight-primary)' },
                  { id: 'long' as const, label: 'LONG', color: 'var(--signal-emerald)' },
                ]).map((hz) => {
                  const count = data.goals.filter((g) => g.horizon === hz.id && g.status === 'active').length;
                  return (
                    <div key={hz.id} className="px-2 py-1 flex flex-col items-center gap-1">
                      <p className="font-mono text-[9px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">{hz.label}</p>
                      <p className="font-display text-lg font-bold tabular-nums text-[var(--ink-primary)] leading-none">{count}</p>
                      <div className="flex items-center gap-[2px] w-full max-w-[60px] justify-center pt-0.5" aria-hidden="true">
                        {Array.from({ length: 4 }).map((_, i) => (
                          <span
                            key={i}
                            className="h-[3px] flex-1"
                            style={{
                              backgroundColor: i < Math.min(4, count) ? hz.color : 'var(--surface-subtle)',
                            }}
                          />
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </HudPanel>
        </aside>
      </div>

      <Dialog open={modalOpen} onClose={() => setModalOpen(false)} title="Create Personal Goal" maxWidthClass="max-w-lg">
        <form onSubmit={handleCreateGoal} className="space-y-4">
          {formError && <ErrorState message={formError} />}
          <Input label="Goal title" placeholder="e.g., Speak confidently at team demos" value={title} onChange={(e) => setTitle(e.target.value)} required />
          <TextArea label="Why does this matter?" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} />
          <div className="grid sm:grid-cols-2 gap-4">
            <Select
              label="Category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              options={GOAL_CATEGORIES.map((c) => ({ value: c, label: c }))}
            />
            <Select
              label="Horizon"
              value={horizon}
              onChange={(e) => setHorizon(e.target.value as GoalHorizon)}
              options={[
                { value: 'short', label: 'Short-term (1–30 days)' },
                { value: 'medium', label: 'Medium-term (1–6 months)' },
                { value: 'long', label: 'Long-term (6+ months)' },
              ]}
            />
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <Input label="Target date" type="date" value={targetDate} onChange={(e) => setTargetDate(e.target.value)} required />
            <Select
              label="Priority"
              value={priority}
              onChange={(e) => setPriority(e.target.value as PriorityLevel)}
              options={[
                { value: 'high', label: 'High' },
                { value: 'medium', label: 'Medium' },
                { value: 'low', label: 'Low' },
              ]}
            />
          </div>
          <TextArea label="Notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setModalOpen(false)} disabled={saving}>Cancel</Button>
            <Button type="submit" disabled={saving}>{saving ? 'Creating...' : 'Create Goal'}</Button>
          </div>
        </form>
      </Dialog>

      <ConfirmDialog
        open={Boolean(confirmDeleteGoal)}
        title="Delete this goal?"
        description={`"${confirmDeleteGoal?.title ?? ''}" and its linked milestones will be permanently removed from this device. This cannot be undone.`}
        confirmLabel="Delete goal"
        busy={deletingGoal}
        onConfirm={() => void handleConfirmedGoalDelete()}
        onCancel={() => setConfirmDeleteGoal(null)}
      />
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* Screen 11: Goal Details + AI Goal Breakdown with Explicit Approval         */
/* -------------------------------------------------------------------------- */
export const GoalDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { data, services, saveGoal, saveMilestone, toggleMilestone, deleteMilestone, saveTask, saveHabit, pushToast } = useApp();

  const [newMilestoneTitle, setNewMilestoneTitle] = useState('');
  const [reflectionText, setReflectionText] = useState('');
  const [savingMilestone, setSavingMilestone] = useState(false);
  const [savingReflection, setSavingReflection] = useState(false);

  const [aiOpen, setAiOpen] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [confirmDeleteMilestone, setConfirmDeleteMilestone] = useState<GoalMilestone | null>(null);
  const [breakdown, setBreakdown] = useState<{
    summary: string;
    milestones: Array<{ title: string; offsetDays: number; selected: boolean }>;
    suggestedTasks: Array<{ title: string; estimatedMinutes: number; block: 'morning' | 'afternoon' | 'evening'; selected: boolean }>;
    suggestedHabits: Array<{ name: string; frequencyType: 'daily' | 'weekdays' | 'weekly_target'; weeklyTarget: number; unit: string; targetValue: number; selected: boolean }>;
    reviewCheckpoints: string[];
  } | null>(null);

  const goalDetailUtilityConfig = useMemo(
    () =>
      data && id
        ? {
            id: `goal-detail-${id}`,
            title: 'Goal Detail',
            groups: [
              {
                id: 'goal-detail-actions',
                items: [
                  {
                    id: 'gd-ai-breakdown',
                    kind: 'action' as const,
                    label: 'AI Breakdown',
                    icon: 'sparkles' as const,
                    emphasis: 'primary' as const,
                    onSelect: () => setAiOpen(true),
                  },
                ],
              },
              {
                id: 'goal-detail-nav',
                title: 'Related',
                items: [
                  { id: 'gd-back', kind: 'link' as const, label: 'All Goals', icon: 'arrowLeft' as const, to: '/goals' },
                  { id: 'gd-planner', kind: 'link' as const, label: 'Daily Planner', icon: 'checkSquare' as const, to: '/planner' },
                  { id: 'gd-habits', kind: 'link' as const, label: 'Habits', icon: 'repeat' as const, to: '/habits' },
                ],
              },
            ],
          }
        : null,
    [data, id],
  );
  useRegisterContextualUtility(goalDetailUtilityConfig);

  if (!data) return null;
  const goal = data.goals.find((g) => g.id === id);

  if (!goal) {
    return (
      <EmptyState
        title="Goal not found"
        description="This goal may have been removed."
        action={<Button onClick={() => navigate('/goals')}>Back to Goals</Button>}
      />
    );
  }

  const today = toDateKey();
  const milestones = data.milestones.filter((m) => m.goalId === goal.id).sort((a, b) => a.order - b.order);
  const prog = calculateGoalProgress(goal, data.milestones, data.tasks, today);

  const handleAddMilestone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMilestoneTitle.trim() || savingMilestone) return;
    setSavingMilestone(true);
    try {
      await saveMilestone({
        id: `ms-${Date.now()}`,
        goalId: goal.id,
        title: newMilestoneTitle.trim(),
        completed: false,
        order: milestones.length,
      });
      setNewMilestoneTitle('');
      pushToast({ title: 'Milestone added', tone: 'success' });
    } catch (err) {
      pushToast({
        title: 'Could not add milestone',
        description: err instanceof Error ? err.message : 'Please try again.',
        tone: 'error',
      });
    } finally {
      setSavingMilestone(false);
    }
  };

  const handleConfirmedMilestoneDelete = async () => {
    if (!confirmDeleteMilestone) return;
    await deleteMilestone(confirmDeleteMilestone.id, true);
    setConfirmDeleteMilestone(null);
  };

  const handleStatusChange = async (status: GoalStatus) => {
    await saveGoal({ ...goal, status, updatedAt: new Date().toISOString() });
  };

  async function handleAddReflection(e: React.FormEvent) {
    e.preventDefault();
    if (!goal) return;
    if (!reflectionText.trim() || savingReflection) return;
    setSavingReflection(true);
    try {
      const updated: Goal = {
        ...goal,
        reflections: [
          { id: `gr-${Date.now()}`, date: today, text: reflectionText.trim() },
          ...goal.reflections,
        ],
        updatedAt: new Date().toISOString(),
      };
      await saveGoal(updated);
      setReflectionText('');
      pushToast({ title: 'Reflection saved', tone: 'success' });
    } catch (err) {
      pushToast({
        title: 'Could not save reflection',
        description: err instanceof Error ? err.message : 'Please try again.',
        tone: 'error',
      });
    } finally {
      setSavingReflection(false);
    }
  }

  const runAIBreakdown = async () => {
    setAiOpen(true);
    setAiLoading(true);
    setAiError(null);
    try {
      const ctx = buildGoalPlanningContext(goal, data.habits);
      const { data: res } = await services.aiService.generateStructured({
        capabilityId: 'goal_breakdown',
        systemInstruction: PROMPT_TEMPLATES.goalBreakdownSystem(),
        prompt: ctx,
        schema: AIGoalBreakdownSchema,
      });
      setBreakdown({
        summary: res.summary,
        milestones: res.milestones.map((m) => ({ ...m, selected: true })),
        suggestedTasks: res.suggestedTasks.map((t) => ({ ...t, selected: true })),
        suggestedHabits: res.suggestedHabits.map((h) => ({ ...h, selected: true })),
        reviewCheckpoints: res.reviewCheckpoints,
      });
    } catch (err) {
      setAiError(formatUserFacingAIError(err, { context: 'plan' }).message);
    } finally {
      setAiLoading(false);
    }
  };

  const approveBreakdown = async () => {
    if (!breakdown) return;
    const now = new Date().toISOString();
    let order = milestones.length;
    for (const m of breakdown.milestones.filter((x) => x.selected)) {
      await saveMilestone({
        id: `ms-ai-${Date.now()}-${order}`,
        goalId: goal.id,
        title: m.title,
        dueDate: addDays(today, m.offsetDays),
        completed: false,
        order: order++,
      });
    }
    for (const [idx, t] of breakdown.suggestedTasks.filter((x) => x.selected).entries()) {
      await saveTask({
        id: `task-goal-${Date.now()}-${idx}`,
        title: t.title,
        notes: `Linked to goal: ${goal.title}`,
        date: today,
        block: t.block,
        priority: 'medium',
        category: goal.category,
        estimatedMinutes: t.estimatedMinutes,
        recurrence: 'none',
        completed: false,
        goalId: goal.id,
        order: data.tasks.length + idx,
        createdAt: now,
        updatedAt: now,
      });
    }
    for (const [idx, h] of breakdown.suggestedHabits.filter((x) => x.selected).entries()) {
      await saveHabit({
        id: `hab-goal-${Date.now()}-${idx}`,
        name: h.name,
        description: `Supports goal: ${goal.title}`,
        category: goal.category,
        icon: 'compass',
        color: '#2E8BFF',
        frequencyType: h.frequencyType,
        selectedWeekdays: [1, 2, 3, 4, 5],
        weeklyTarget: h.weeklyTarget,
        targetValue: h.targetValue,
        unit: h.unit,
        startDate: today,
        notes: '',
        archived: false,
        paused: false,
        createdAt: now,
        updatedAt: now,
      });
    }
    setAiOpen(false);
    setBreakdown(null);
    pushToast({ title: 'Approved goal plan saved locally', tone: 'success' });
  };

  return (
    <div className="space-y-2.5">
      <div>
        <Link to="/goals" className="inline-flex items-center gap-1 font-mono text-[10.5px] uppercase tracking-[0.08em] text-[var(--ink-muted)] hover:text-[var(--accent-primary)] mb-1">
          <ArrowLeft className="w-3 h-3" />
          Back to Goals
        </Link>
        <PageHeader
          kicker={`${goal.category} · ${goal.horizon}-term · Target ${goal.targetDate}`}
          title={goal.title}
          subtitle={goal.description}
          actions={
            <>
              <Button size="sm" variant="secondary" onClick={runAIBreakdown}>
                <Sparkles className="w-3.5 h-3.5" />
                AI Breakdown
              </Button>
              {goal.status !== 'completed' ? (
                <Button size="sm" onClick={() => handleStatusChange('completed')}>
                  <Flag className="w-3.5 h-3.5" />
                  Complete (+120 XP)
                </Button>
              ) : (
                <Button size="sm" variant="secondary" onClick={() => handleStatusChange('active')}>
                  Reopen
                </Button>
              )}
            </>
          }
        />
      </div>

      {/* 12-Column Split: Milestone Track (7 cols) + Linked Tasks & Goal Reflections (5 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-stretch">
        <ChamferPanel chamfer="md" brackets accentTop className="lg:col-span-7 p-3.5 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <SectionHeader
              title="Milestones"
              subtitle={`${prog.completedMilestones} of ${prog.totalMilestones} reached`}
            />
            <ProgressRing percent={prog.percentComplete} size={40} strokeWidth={3.5} />
          </div>

          <SegmentedGauge percent={prog.percentComplete} segments={16} height={5} label="Goal milestone progress" />

          <form onSubmit={handleAddMilestone} className="flex gap-2">
            <div className="flex-1">
              <Input
                aria-label="New milestone title"
                placeholder="Add a concrete milestone..."
                value={newMilestoneTitle}
                onChange={(e) => setNewMilestoneTitle(e.target.value)}
              />
            </div>
            <Button size="sm" type="submit" disabled={!newMilestoneTitle.trim() || savingMilestone}>
              {savingMilestone ? 'Adding...' : 'Add'}
            </Button>
          </form>

          {milestones.length === 0 ? (
            <p className="text-xs text-[var(--ink-muted)] py-2">
              No milestones yet. Add one above or use AI Breakdown.
            </p>
          ) : (
            <ul className="space-y-1.5">
              {milestones.map((m) => (
                <li key={m.id} className="px-2.5 py-1.5 chamfer-xs bg-[var(--surface-canvas)] border border-[var(--border-subtle)] flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => toggleMilestone(m)}
                    className="flex items-center gap-2 text-left flex-1 cursor-pointer min-h-[28px]"
                  >
                    {m.completed ? (
                      <CheckCircle2 className="w-4 h-4 text-[var(--signal-emerald)] shrink-0" />
                    ) : (
                      <Circle className="w-4 h-4 text-[var(--ink-muted)] shrink-0" />
                    )}
                    <div className="min-w-0">
                      <p className={`text-xs font-medium ${m.completed ? 'line-through text-[var(--ink-muted)]' : 'text-[var(--ink-primary)]'}`}>
                        {m.title}
                      </p>
                      {m.dueDate && <p className="text-[10px] font-mono text-[var(--ink-muted)]">Checkpoint: {m.dueDate}</p>}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteMilestone(m)}
                    aria-label={`Delete milestone ${m.title}`}
                    className="p-1 text-[var(--ink-muted)] hover:text-[var(--state-danger)] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </ChamferPanel>

        <div className="lg:col-span-5 space-y-3 min-w-0">
          {(() => {
            const linkedTasks = data.tasks.filter((t) => t.goalId === goal.id);
            return (
              <ChamferPanel chamfer="md" className="p-3.5 space-y-2.5">
                <SectionHeader
                  title="Linked Tasks"
                  subtitle={`${linkedTasks.filter((t) => t.completed).length}/${linkedTasks.length} completed`}
                  action={
                    <Link
                      to="/planner"
                      className="font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline"
                    >
                      Planner →
                    </Link>
                  }
                />
                {linkedTasks.length === 0 ? (
                  <p className="text-xs text-[var(--ink-muted)] leading-snug">
                    No tasks linked yet. Link tasks from the Daily Planner or generate them via AI Breakdown.
                  </p>
                ) : (
                  <ul className="space-y-1.5">
                    {linkedTasks.slice(0, 10).map((task) => (
                      <li
                        key={task.id}
                        className="flex items-center justify-between gap-2 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-canvas)] px-2.5 py-1.5"
                      >
                        <span
                          className={`min-w-0 truncate text-xs ${
                            task.completed ? 'text-[var(--ink-muted)] line-through' : 'text-[var(--ink-primary)]'
                          }`}
                        >
                          {task.title}
                        </span>
                        <span className="shrink-0 font-mono text-[10px] tabular-nums text-[var(--ink-muted)]">
                          {task.date}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </ChamferPanel>
            );
          })()}

          <ChamferPanel chamfer="md" className="p-3.5 space-y-2.5">
            <SectionHeader
              title="Goal Reflections"
              subtitle={`${goal.reflections.length} recorded notes`}
            />
            <form onSubmit={handleAddReflection} className="space-y-2">
              <TextArea
                rows={2}
                aria-label="Goal reflection"
                placeholder="Lesson learned, obstacle spotted, or next adjustment..."
                value={reflectionText}
                onChange={(e) => setReflectionText(e.target.value)}
              />
              <div className="flex justify-end">
                <Button size="sm" type="submit" disabled={!reflectionText.trim() || savingReflection}>
                  {savingReflection ? 'Saving...' : 'Add Note'}
                </Button>
              </div>
            </form>
            {goal.reflections.length > 0 && (
              <div className="space-y-1.5 pt-2 border-t border-[var(--border-subtle)]">
                {goal.reflections.map((reflection) => (
                  <div
                    key={reflection.id}
                    className="chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-canvas)] px-2.5 py-1.5"
                  >
                    <p className="font-mono text-[9.5px] text-[var(--ink-muted)]">{reflection.date}</p>
                    <p className="text-xs text-[var(--ink-primary)] leading-snug mt-0.5">{reflection.text}</p>
                  </div>
                ))}
              </div>
            )}
          </ChamferPanel>
        </div>
      </div>

      {/* AI Goal Breakdown Approval Modal */}
      <Dialog
        open={aiOpen}
        onClose={() => setAiOpen(false)}
        title="AI Goal Breakdown Review"
        description="Uncheck anything you do not want. Nothing is saved until you click Approve."
        maxWidthClass="max-w-2xl"
      >
        {aiLoading && <p className="text-sm text-[var(--ink-secondary)] py-6">Drafting realistic milestones and starter habits...</p>}
        {aiError && <ErrorState message={aiError} onRetry={runAIBreakdown} />}
        {breakdown && !aiLoading && (
          <div className="space-y-5">
            <MarkdownView content={breakdown.summary} />
            <div>
              <p className="font-mono text-[11px] uppercase tracking-[0.1em] text-[var(--ink-muted)] mb-2">Proposed Milestones</p>
              <div className="space-y-2">
                {breakdown.milestones.map((m, i) => (
                  <label key={i} className="flex items-center gap-2.5 text-sm cursor-pointer">
                    <input
                      type="checkbox"
                      checked={m.selected}
                      onChange={() =>
                        setBreakdown({
                          ...breakdown,
                          milestones: breakdown.milestones.map((x, idx) => (idx === i ? { ...x, selected: !x.selected } : x)),
                        })
                      }
                      className="h-4 w-4 accent-[var(--accent-primary)]"
                    />
                    <span>{m.title}</span>
                    <span className="ml-auto text-xs font-mono text-[var(--ink-muted)]">+{m.offsetDays}d</span>
                  </label>
                ))}
              </div>
            </div>

            {breakdown.suggestedHabits.length > 0 && (
              <div>
                <p className="font-mono text-[11px] uppercase tracking-[0.1em] text-[var(--ink-muted)] mb-2">Suggested Supporting Habits</p>
                <div className="space-y-2">
                  {breakdown.suggestedHabits.map((h, i) => (
                    <label key={i} className="flex items-center gap-2.5 text-sm cursor-pointer">
                      <input
                        type="checkbox"
                        checked={h.selected}
                        onChange={() =>
                          setBreakdown({
                            ...breakdown,
                            suggestedHabits: breakdown.suggestedHabits.map((x, idx) => (idx === i ? { ...x, selected: !x.selected } : x)),
                          })
                        }
                        className="h-4 w-4 accent-[var(--accent-primary)]"
                      />
                      <span>{h.name}</span>
                      <span className="ml-auto text-xs font-mono text-[var(--ink-muted)]">
                        {h.targetValue} {h.unit} ({h.frequencyType})
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            )}

            {breakdown.suggestedTasks.length > 0 && (
              <div>
                <p className="font-mono text-[11px] uppercase tracking-[0.1em] text-[var(--ink-muted)] mb-2">Starter Actions (Today)</p>
                <div className="space-y-2">
                  {breakdown.suggestedTasks.map((t, i) => (
                    <label key={i} className="flex items-center gap-2.5 text-sm cursor-pointer">
                      <input
                        type="checkbox"
                        checked={t.selected}
                        onChange={() =>
                          setBreakdown({
                            ...breakdown,
                            suggestedTasks: breakdown.suggestedTasks.map((x, idx) => (idx === i ? { ...x, selected: !x.selected } : x)),
                          })
                        }
                        className="h-4 w-4 accent-[var(--accent-primary)]"
                      />
                      <span>{t.title}</span>
                      <span className="ml-auto text-xs font-mono text-[var(--ink-muted)]">{t.estimatedMinutes}m</span>
                    </label>
                  ))}
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-3 border-t border-[var(--border-subtle)]">
              <Button variant="ghost" onClick={() => setAiOpen(false)}>Cancel</Button>
              <Button onClick={approveBreakdown}>Approve & Save Plan</Button>
            </div>
          </div>
        )}
      </Dialog>

      <ConfirmDialog
        open={Boolean(confirmDeleteMilestone)}
        title="Delete this milestone?"
        description={`"${confirmDeleteMilestone?.title ?? ''}" will be permanently removed from this device. This cannot be undone.`}
        confirmLabel="Delete milestone"
        onConfirm={() => void handleConfirmedMilestoneDelete()}
        onCancel={() => setConfirmDeleteMilestone(null)}
      />
    </div>
  );
};
