import { AnimatePresence, motion } from 'motion/react';
import React, { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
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
import type { DayBlock, Goal, GoalHorizon, GoalMilestone, GoalStatus, PriorityLevel } from '../../domain/types';
import { useApp } from '../context/AppContext';
import { useRegisterContextualUtility } from '../context/ContextualUtilityContext';
import { triggerMicroHaptic, useScrollRestoration, MECHA_SPRING_SNAPPY } from '../design-system/interactionCraft';
import { emitMechaVfx } from '../design-system/MechaVfxLayer';
import { playInterfaceSound } from '../design-system/sound';

function getCurrentDayBlock(): DayBlock {
  const hour = new Date().getHours();
  if (hour < 12) return 'morning';
  if (hour < 18) return 'afternoon';
  return 'evening';
}
import { useSyncedQueryParam } from '../hooks/useUrlSyncedState';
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
import { ChamferPanel, CommandHeader, SegmentedGauge, TelemetryMetric } from '../design-system/hud';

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
  milestones: [string, string, string];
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
    milestones: ['Define project scope & wireframes', 'Build core interactive features', 'Publish live build & case study'],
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
    milestones: ['3x weekly base runs', 'Reach continuous 3K', 'Run comfortable 5K'],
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
    milestones: ['Complete core study modules', 'Finish 3 practical exercises', 'Pass self-audit capstone'],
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
    milestones: ['Daily 2m concise opener', '4 weekly listening drills', 'Weekly confidence reflection'],
  },
];

/* -------------------------------------------------------------------------- */
/* Screen 10: Goals Dashboard                                                 */
/* -------------------------------------------------------------------------- */
export const GoalsPage: React.FC = () => {
  const { data, saveGoal, saveMilestone, toggleMilestone, deleteGoal, saveTask, pushToast } = useApp();
  const [selectedGoalId, setSelectedGoalId] = useState<string | null>(null);
  const [selectedBlueprintIdx, setSelectedBlueprintIdx] = useState<number>(0);
  const [statusTab, setStatusTab] = useSyncedQueryParam<'active' | 'completed' | 'all' | 'blueprints'>(
    'tab',
    ['active', 'completed', 'all', 'blueprints'] as const,
    'active',
  );
  const campaignScrollRef = React.useRef<HTMLDivElement | null>(null);
  useScrollRestoration('goals-campaign-index', campaignScrollRef);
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
  const [inlineMilestoneTitle, setInlineMilestoneTitle] = useState('');
  const [savingInlineMilestone, setSavingInlineMilestone] = useState(false);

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

  const handleInlineAddMilestone = async (goalId: string, existingCount: number, e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = inlineMilestoneTitle.trim();
    if (!cleaned || savingInlineMilestone) return;
    setSavingInlineMilestone(true);
    try {
      await saveMilestone({
        id: `ms-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        goalId,
        title: cleaned,
        completed: false,
        order: existingCount,
      });
      setInlineMilestoneTitle('');
      playInterfaceSound('toggle');
      triggerMicroHaptic('detent');
      pushToast({ title: 'Milestone added', tone: 'success' });
    } catch (err) {
      pushToast({
        title: 'Could not add milestone',
        description: err instanceof Error ? err.message : 'Please try again.',
        tone: 'error',
      });
    } finally {
      setSavingInlineMilestone(false);
    }
  };

  const handleToggleMilestoneWithVfx = async (
    ms: GoalMilestone,
    event: React.MouseEvent<HTMLElement>,
  ) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = rect.width > 0 ? rect.left + rect.width / 2 : window.innerWidth / 2;
    const y = rect.height > 0 ? rect.top + rect.height / 2 : window.innerHeight * 0.4;
    const completing = !ms.completed;
    try {
      await toggleMilestone(ms);
      if (completing) {
        playInterfaceSound('complete');
        triggerMicroHaptic('detent');
        emitMechaVfx({
          x,
          y,
          color: '#22FF9B',
          xpLabel: '+35 XP',
          sparkCount: 14,
        });
      } else {
        playInterfaceSound('toggle');
      }
    } catch (err) {
      pushToast({
        title: 'Could not update milestone',
        description: err instanceof Error ? err.message : 'Please try again.',
        tone: 'error',
      });
    }
  };

  const handleDispatchMilestoneToToday = async (goal: Goal, ms: GoalMilestone) => {
    const normalized = ms.title.trim().toLowerCase();
    const alreadyInToday = data.tasks.some(
      (t) => t.date === today && !t.completed && t.title.trim().toLowerCase() === normalized,
    );
    if (alreadyInToday) {
      pushToast({
        title: 'Already in today’s Planner',
        description: `"${ms.title}" is already queued for today.`,
        tone: 'info',
      });
      return;
    }
    try {
      const now = new Date().toISOString();
      await saveTask({
        id: `task-ms-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        title: ms.title,
        notes: `Milestone for goal: ${goal.title}`,
        date: today,
        block: getCurrentDayBlock(),
        priority: goal.priority,
        category: goal.category,
        estimatedMinutes: 30,
        recurrence: 'none',
        completed: false,
        goalId: goal.id,
        order: data.tasks.filter((t) => t.date === today).length,
        createdAt: now,
        updatedAt: now,
      });
      playInterfaceSound('toggle');
      triggerMicroHaptic('detent');
      pushToast({
        title: 'Dispatched to Today’s Planner',
        description: `"${ms.title}" added (30m).`,
        tone: 'success',
      });
    } catch (err) {
      pushToast({
        title: 'Could not schedule milestone',
        description: err instanceof Error ? err.message : 'Please try again.',
        tone: 'error',
      });
    }
  };

  const openStarterGoal = (starter: (typeof GOAL_STARTERS)[number]) => {
    setTitle(starter.title);
    setDescription(starter.description);
    setCategory(starter.category);
    setHorizon(starter.horizon);
    setPriority(starter.priority);
    setTargetDate(addDays(today, starter.offsetDays));
    setNotes(starter.milestones.map((m, i) => `W${i + 1}: ${m}`).join('\n'));
    setFormError(null);
    setModalOpen(true);
  };

  return (
    <div className="flex flex-col gap-2.5 lg:h-full lg:min-h-0">
      <CommandHeader
        code="GL-00"
        title="Goals & Milestones"
        telemetryTestId="goals-telemetry-ribbon"
        telemetry={[
          {
            label: 'Active',
            value: activeGoalsCount,
            accentColor: 'var(--accent-primary)',
            active: activeGoalsCount > 0,
          },
          {
            label: 'Avg',
            value: `${avgGoalProgress}%`,
            accentColor: 'var(--signal-emerald)',
            active: avgGoalProgress > 0,
          },
          {
            label: 'Waypoints',
            value: `${completedMilestonesTotal}/${data.milestones.length}`,
            accentColor: 'var(--highlight-primary)',
            active: completedMilestonesTotal > 0,
          },
          {
            label: 'Done',
            value: completedGoalsCount,
            accentColor: 'var(--signal-teal)',
            active: completedGoalsCount > 0,
          },
        ]}
        actions={
          <>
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
            <button
              type="button"
              onClick={() => { setFormError(null); setModalOpen(true); }}
              className={
                statusTab === 'blueprints' || (visibleGoals.length === 0 && statusTab !== 'completed')
                  ? 'inline-flex items-center gap-1.5 min-h-[28px] px-3 py-1 text-[11px] font-mono uppercase tracking-[0.12em] border border-[var(--border-strong)] bg-[var(--surface-panel)]/70 text-[var(--ink-primary)] hover:border-[var(--endfield-accent)]/60 transition-colors cursor-pointer'
                  : 'vossan-focal-cta min-h-[28px] px-3 py-1 text-[11px]'
              }
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Goal</span>
            </button>
          </>
        }
      />

      {/* Endfield x Mecha BREAK Campaign Mission Dossier: Integrated Campaign Index (4) + Chamfered Active Mission Stage (8) */}
      {(() => {
        const activeSelectedGoal =
          visibleGoals.find((g) => g.id === selectedGoalId) ?? visibleGoals[0] ?? null;
        const selectedProg = activeSelectedGoal
          ? calculateGoalProgress(activeSelectedGoal, data.milestones, data.tasks, today)
          : null;
        const selectedMilestones = activeSelectedGoal
          ? data.milestones
              .filter((m) => m.goalId === activeSelectedGoal.id)
              .sort((a, b) => a.order - b.order)
          : [];
        const selectedLinkedHabits = activeSelectedGoal
          ? data.habits.filter((h) => activeSelectedGoal.linkedHabitIds.includes(h.id) && !h.archived)
          : [];

        return (
          <div className="flex flex-col flex-1 min-h-0">

            {statusTab === 'blueprints' || (visibleGoals.length === 0 && statusTab !== 'completed') ? (() => {
              // Strictly Tri-Signal Anime-Mecha palette (Cryo-Cyan, Volt-Lime, Ignition Orange, Cool Titanium) — zero purple
              const accentColors = [
                'var(--endfield-accent)',
                'var(--mecha-acid-lime)',
                'var(--endfield-signal)',
                'var(--ink-secondary)',
              ];
              const nodeCoords = [
                { xPct: 16, yPct: 64, sx: 160, sy: 128 },
                { xPct: 40, yPct: 46, sx: 400, sy: 92 },
                { xPct: 64, yPct: 34, sx: 640, sy: 68 },
                { xPct: 86, yPct: 20, sx: 860, sy: 40 },
              ];
              const safeIdx = selectedBlueprintIdx % GOAL_STARTERS.length;
              const activeStarter = GOAL_STARTERS[safeIdx];
              const activeAccent = accentColors[safeIdx];
              const activeCoord = nodeCoords[safeIdx];
              const activeMilestones = activeStarter.milestones;

              return (
                <div className="flex flex-col gap-3 flex-1 min-h-0 overflow-y-auto overscroll-contain">
                  {/* UPPER CANVAS: Interactive Pure-SVG Wide-Screen Horizon Trajectory Map */}
                  <section
                    aria-label="Campaign Horizon Trajectory Map"
                    className="vossan-horizon-stage relative flex flex-col justify-between min-h-[195px] sm:min-h-[225px] flex-[1.05] px-4 py-3"
                  >
                    {/* Top Telemetry Coordinate Header */}
                    <div className="relative z-10 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          className="h-1.5 w-1.5"
                          style={{ backgroundColor: activeAccent, boxShadow: `0 0 8px ${activeAccent}` }}
                          aria-hidden="true"
                        />
                        <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--ink-secondary)]">
                          Campaign Horizon · Select a Goal
                        </span>
                      </div>
                      <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--ink-muted)] tabular-nums">
                        LOCK: {activeStarter.code} · T+{activeStarter.offsetDays}D
                      </span>
                    </div>

                    {/* Interactive SVG Field + Accessible Node Overlay */}
                    <div className="relative flex-1 min-h-[135px] w-full my-1">
                      <svg
                        viewBox="0 0 1000 200"
                        preserveAspectRatio="none"
                        className="absolute inset-0 h-full w-full pointer-events-none select-none"
                        aria-hidden="true"
                      >
                        <defs>
                          <linearGradient id="gzHorizonSpline" x1="0%" y1="100%" x2="100%" y2="0%">
                            <stop offset="0%" stopColor="var(--endfield-accent)" stopOpacity="0.25" />
                            <stop offset="45%" stopColor="var(--endfield-accent)" stopOpacity="0.9" />
                            <stop offset="100%" stopColor="var(--endfield-signal)" stopOpacity="0.95" />
                          </linearGradient>
                          <linearGradient id="gzHorizonFill" x1="0%" y1="0%" x2="0%" y2="100%">
                            <stop offset="0%" stopColor="var(--endfield-accent)" stopOpacity="0.16" />
                            <stop offset="100%" stopColor="var(--endfield-accent)" stopOpacity="0" />
                          </linearGradient>
                        </defs>

                        {/* Horizon elevation reference lines */}
                        <line x1="20" y1="44" x2="980" y2="44" stroke="currentColor" strokeOpacity="0.09" strokeDasharray="3 6" />
                        <line x1="20" y1="96" x2="980" y2="96" stroke="currentColor" strokeOpacity="0.11" strokeDasharray="3 6" />
                        <line x1="20" y1="148" x2="980" y2="148" stroke="currentColor" strokeOpacity="0.14" />

                        {/* Baseline horizon ruler */}
                        <line x1="20" y1="184" x2="980" y2="184" stroke="currentColor" strokeOpacity="0.28" strokeWidth="1.2" />
                        {[60, 160, 280, 400, 520, 640, 750, 860, 950].map((tx) => (
                          <line key={tx} x1={tx} y1="178" x2={tx} y2="188" stroke="currentColor" strokeOpacity="0.3" strokeWidth="1" />
                        ))}

                        {/* Sweeping parabolic ascent curve + area wash */}
                        <path
                          d="M 40 164 C 120 144, 140 132, 160 128 C 260 108, 320 104, 400 92 C 500 78, 560 76, 640 68 C 740 56, 790 48, 860 40 L 960 28 L 960 184 L 40 184 Z"
                          fill="url(#gzHorizonFill)"
                        />
                        <path
                          d="M 40 164 C 120 144, 140 132, 160 128 C 260 108, 320 104, 400 92 C 500 78, 560 76, 640 68 C 740 56, 790 48, 860 40 L 960 28"
                          fill="none"
                          stroke="url(#gzHorizonSpline)"
                          strokeWidth="2.4"
                        />

                        {/* Active node vertical drop beam */}
                        <line
                          x1={activeCoord.sx}
                          y1={activeCoord.sy}
                          x2={activeCoord.sx}
                          y2="184"
                          stroke={activeAccent}
                          strokeOpacity="0.72"
                          strokeWidth="1.5"
                          strokeDasharray="4 3"
                        />
                      </svg>

                      {/* Clickable Diamond Vector Nodes (diamond mathematically centered on spline; label anchored cleanly below) */}
                      {GOAL_STARTERS.map((starter, idx) => {
                        const coord = nodeCoords[idx];
                        const accent = accentColors[idx];
                        const isSelected = idx === safeIdx;
                        return (
                          <button
                            key={starter.code}
                            type="button"
                            onClick={() => {
                              triggerMicroHaptic('detent');
                              setSelectedBlueprintIdx(idx);
                            }}
                            style={{ left: `${coord.xPct}%`, top: `${coord.yPct}%` }}
                            className="mecha-hit-expand group absolute -translate-x-1/2 -translate-y-1/2 flex items-center justify-center w-8 h-8 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--endfield-accent)] rounded-sm"
                            aria-pressed={isSelected}
                            aria-label={`${starter.code} ${starter.title} (T+${starter.offsetDays}D)`}
                          >
                            <span className="relative flex items-center justify-center">
                              {isSelected && (
                                <span
                                  className="absolute -inset-2 border border-dashed rotate-45 pointer-events-none"
                                  style={{ borderColor: accent }}
                                  aria-hidden="true"
                                />
                              )}
                              <span
                                className="block w-3.5 h-3.5 rotate-45 border-2 transition-transform duration-150 group-hover:scale-125"
                                style={{
                                  borderColor: accent,
                                  backgroundColor: isSelected ? accent : 'var(--surface-canvas)',
                                  boxShadow: isSelected ? `0 0 14px ${accent}` : 'none',
                                }}
                              />
                            </span>
                            <span
                              data-testid={`goal-horizon-node-label-${idx + 1}`}
                              className={`pointer-events-none absolute top-full mt-1.5 whitespace-nowrap px-1.5 py-0.5 font-mono text-[9.5px] font-bold uppercase tracking-[0.12em] transition-colors ${
                                idx === GOAL_STARTERS.length - 1
                                  ? 'right-0 sm:right-auto sm:left-1/2 sm:-translate-x-1/2'
                                  : idx === 0
                                    ? 'left-0 sm:left-1/2 sm:-translate-x-1/2'
                                    : 'left-1/2 -translate-x-1/2'
                              } ${
                                isSelected
                                  ? 'bg-[var(--surface-panel)]/95 text-[var(--ink-primary)] border border-[var(--endfield-accent)]/60 shadow-sm'
                                  : 'bg-[var(--surface-canvas)]/80 text-[var(--ink-secondary)] group-hover:text-[var(--ink-primary)]'
                              }`}
                            >
                              0{idx + 1} · T+{starter.offsetDays}D
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    {/* Horizon Axis Footer Labels */}
                    <div className="relative z-10 flex items-center justify-between font-mono text-[9px] uppercase tracking-[0.14em] text-[var(--ink-muted)]">
                      <span>Now</span>
                      <span>SHORT HORIZON</span>
                      <span>MID HORIZON</span>
                      <span>LONG HORIZON (T+120D)</span>
                    </div>
                  </section>

                  {/* LOWER CANVAS: Single Wide Active Campaign Lock-On Dossier */}
                  <article
                    style={{ '--dossier-accent': activeAccent } as React.CSSProperties}
                    className="vossan-dossier-deck relative p-4 sm:p-5 flex flex-col justify-between gap-4 shrink-0"
                    aria-label="Selected Campaign Blueprint Dossier"
                  >
                    <span
                      aria-hidden="true"
                      className="pointer-events-none select-none absolute right-6 -bottom-4 font-hud text-[96px] font-black leading-none text-[var(--ink-primary)] opacity-[0.045] dark:opacity-[0.065]"
                    >
                      0{safeIdx + 1}
                    </span>

                    {/* Quick-switch vector index tabs */}
                    <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[var(--border-subtle)]/80">
                      <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Campaign blueprint tracks">
                        {GOAL_STARTERS.map((starter, idx) => {
                          const selected = idx === safeIdx;
                          return (
                            <button
                              key={starter.code}
                              type="button"
                              role="tab"
                              aria-selected={selected}
                              onClick={() => setSelectedBlueprintIdx(idx)}
                              className={`relative overflow-hidden px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] transition-colors cursor-pointer ${
                                selected
                                  ? 'text-[var(--endfield-accent)] border border-[var(--endfield-accent)]/55'
                                  : 'text-[var(--ink-muted)] border border-transparent hover:border-[var(--border-subtle)] hover:text-[var(--ink-primary)]'
                              }`}
                            >
                              {selected && (
                                <motion.span
                                  layoutId="goals-blueprint-blade"
                                  transition={MECHA_SPRING_SNAPPY}
                                  aria-hidden="true"
                                  className="pointer-events-none absolute inset-0 bg-[var(--endfield-accent)]/15"
                                />
                              )}
                              <span className="relative z-10">0{idx + 1} · {starter.shortCategory}</span>
                            </button>
                          );
                        })}
                      </div>
                      <span className="endfield-state-tag" data-state="LIVE">
                        {activeStarter.code} · T+{activeStarter.offsetDays}D
                      </span>
                    </div>

                    {/* Asymmetric Dossier Body: Left Brief & Checkpoints + Right Single Focal Ignition */}
                    <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
                      <div className="lg:col-span-8 space-y-2.5 min-w-0">
                        <h3 className="font-display text-xl sm:text-[22px] font-bold tracking-tight text-[var(--ink-primary)] leading-tight">
                          {activeStarter.title}
                        </h3>
                        <p className="text-[13px] text-[var(--ink-secondary)] leading-relaxed max-w-2xl">
                          {activeStarter.description}
                        </p>
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          {activeMilestones.map((ms, mIdx) => (
                            <span
                              key={ms}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 border border-[var(--border-subtle)] bg-[var(--surface-canvas)]/55 font-mono text-[10px] text-[var(--ink-secondary)]"
                            >
                              <span style={{ color: activeAccent }} className="font-bold">W{mIdx + 1}</span>
                              <span>{ms}</span>
                            </span>
                          ))}
                        </div>
                      </div>

                      <div className="lg:col-span-4 flex flex-col sm:flex-row lg:flex-col items-stretch sm:items-center lg:items-end justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => openStarterGoal(activeStarter)}
                          className="vossan-focal-cta px-5 py-2.5 text-[12px] w-full sm:w-auto lg:w-full justify-center"
                        >
                          <Target className="w-4 h-4" />
                          <span>Arm Blueprint</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                        <span className="font-mono text-[9.5px] uppercase tracking-[0.13em] text-[var(--ink-muted)] text-right">
                          {activeStarter.horizon.toUpperCase()} HORIZON · MILESTONES READY
                        </span>
                      </div>
                    </div>
                  </article>
                </div>
              );
            })() : visibleGoals.length === 0 ? (
              <div className="py-10 flex items-center justify-center">
                <EmptyState
                  compact
                  icon={<Target className="w-4 h-4" />}
                  title="No completed goals yet"
                  action={<Button size="sm" variant="secondary" onClick={() => setStatusTab('active')}>View Active</Button>}
                />
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch lg:flex-1 lg:min-h-0">
                {/* Left Campaign Rail with Integrated Horizon Selector (4 cols) */}
                <div className="vossan-bay lg:col-span-4 min-w-0 flex flex-col lg:min-h-0 overflow-hidden">
                  <div className="shrink-0 px-3 py-2 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2">
                    <span className="font-mono text-[9.5px] font-semibold uppercase tracking-[0.14em] text-[var(--ink-muted)]">
                      CAMPAIGN RAIL
                    </span>
                    <div className="inline-flex items-center gap-0.5" role="group" aria-label="Goal horizon filter">
                      {(['all', 'short', 'medium', 'long'] as const).map((h) => (
                        <button
                          key={h}
                          type="button"
                          onClick={() => setHorizonFilter(h)}
                          className={`px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.08em] cursor-pointer transition-colors ${
                            horizonFilter === h
                              ? 'border border-[var(--endfield-accent)]/45 bg-[var(--endfield-accent)]/12 text-[var(--endfield-accent)] font-bold'
                              : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                          }`}
                        >
                          {h === 'all' ? 'ALL' : h[0].toUpperCase()}
                        </button>
                      ))}
                    </div>
                  </div>
                  <nav
                    aria-label="Campaign index"
                    ref={campaignScrollRef}
                    data-testid="goals-campaign-index"
                    className="flex-1 min-h-0 overflow-y-auto overscroll-contain mecha-anchor-stream divide-y divide-[var(--border-subtle)]"
                  >
                  <AnimatePresence initial={false}>
                  {visibleGoals.map((goal, idx) => {
                    const prog = calculateGoalProgress(goal, data.milestones, data.tasks, today);
                    const isSelected = activeSelectedGoal?.id === goal.id;
                    return (
                      <motion.button
                        key={goal.id}
                        layout
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, x: -14 }}
                        transition={MECHA_SPRING_SNAPPY}
                        type="button"
                        onClick={() => setSelectedGoalId(goal.id)}
                        aria-current={isSelected ? 'true' : undefined}
                        className={`vossan-interactive relative overflow-hidden w-full text-left px-3.5 py-3 transition-colors cursor-pointer flex flex-col gap-1.5 ${
                          isSelected
                            ? 'bg-[var(--accent-soft)]/50'
                            : 'hover:bg-[var(--surface-hover)]/45'
                        }`}
                      >
                        {isSelected && (
                          <motion.span
                            layoutId="goals-campaign-rail"
                            transition={MECHA_SPRING_SNAPPY}
                            aria-hidden="true"
                            className="pointer-events-none absolute left-0 top-0 bottom-0 w-[2.5px] bg-[var(--accent-primary)] shadow-[0_0_8px_var(--accent-primary)]"
                          />
                        )}
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[9.5px] font-semibold uppercase tracking-[0.12em] text-[var(--ink-muted)] tabular-nums">
                            {String(idx + 1).padStart(2, '0')} · {goal.horizon.toUpperCase()}
                          </span>
                          <span className="font-hud text-xs font-bold tabular-nums text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">
                            {prog.percentComplete}%
                          </span>
                        </div>
                        <span className="font-display text-sm font-bold text-[var(--ink-primary)] leading-snug line-clamp-2">
                          {goal.title}
                        </span>
                        <div className="flex items-center justify-between font-mono text-[9.5px] text-[var(--ink-muted)] tabular-nums">
                          <span>{prog.completedMilestones}/{prog.totalMilestones} WAYPOINTS</span>
                          <span>{goal.targetDate}</span>
                        </div>
                      </motion.button>
                    );
                  })}
                  </AnimatePresence>
                  </nav>
                </div>

                {/* Right Chamfered Active Mission Stage (8 cols) */}
                {activeSelectedGoal && selectedProg && (
                  <section
                    aria-label="Active mission dossier"
                    data-testid="goals-active-dossier"
                    className="endfield-strike-plate endfield-stage lg:col-span-8 min-w-0 flex flex-col justify-between overflow-hidden lg:min-h-0"
                  >
                    <div aria-hidden="true" className="endfield-optical-edge shrink-0" />
                    <div className="relative z-10 flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 py-3.5 sm:px-5 sm:py-4 flex flex-col justify-between gap-4">
                    {/* Header Row: Mission Title + Oversized % Telemetry */}
                    <div className="relative z-10 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                      <div className="space-y-1.5 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2 font-mono text-[9.5px] font-semibold uppercase tracking-[0.14em] text-[var(--ink-muted)]">
                          <span className="endfield-invert-plate">GL-01</span>
                          <span className="text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">
                            {activeSelectedGoal.category}
                          </span>
                          <span>·</span>
                          <span>{activeSelectedGoal.horizon}-TERM</span>
                          <span>·</span>
                          <span className={activeSelectedGoal.priority === 'high' ? 'text-[var(--highlight-primary)]' : ''}>
                            {activeSelectedGoal.priority} PRIORITY
                          </span>
                        </div>
                        <h2 className="font-display text-2xl sm:text-[26px] font-bold tracking-tight text-[var(--ink-primary)] leading-tight">
                          {activeSelectedGoal.title}
                        </h2>
                        {activeSelectedGoal.description && (
                          <p className="text-sm text-[var(--ink-secondary)] leading-relaxed max-w-2xl">
                            {activeSelectedGoal.description}
                          </p>
                        )}
                      </div>

                      <div className="sm:text-right shrink-0 sm:pl-5 sm:border-l border-[var(--border-subtle)] flex sm:flex-col items-baseline sm:items-end justify-between gap-2">
                        <div>
                          <span className="block font-mono text-[9px] uppercase tracking-[0.16em] text-[var(--ink-muted)]">
                            COMPLETION
                          </span>
                          <p className="font-hud text-4xl sm:text-5xl font-black leading-none tabular-nums text-[var(--accent-strong)] dark:text-[var(--accent-primary)] mt-1">
                            {selectedProg.percentComplete}
                            <span className="text-lg font-mono font-semibold text-[var(--ink-muted)]">%</span>
                          </p>
                        </div>
                        <span className="inline-flex items-center px-2 py-0.5 font-mono text-[9.5px] font-semibold uppercase tracking-[0.12em] border border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-[var(--ink-secondary)] tabular-nums">
                          {activeSelectedGoal.status === 'completed'
                            ? 'COMPLETE'
                            : selectedProg.isOverdue
                              ? `T+${Math.abs(selectedProg.daysRemaining)}D LATE`
                              : `T-${selectedProg.daysRemaining}D`}
                        </span>
                      </div>
                    </div>

                    {/* Horizontal Vector Milestone Track with Glowing Waypoint Nodes */}
                    <div className="relative z-10 space-y-3 pt-2 border-t border-[var(--border-subtle)]">
                      <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--ink-muted)]">
                        <span>VECTOR MILESTONE TRACK</span>
                        <span className="tabular-nums">
                          {selectedProg.completedMilestones}/{selectedProg.totalMilestones} WAYPOINTS LOCKED
                        </span>
                      </div>
                      <SegmentedGauge
                        percent={selectedProg.percentComplete}
                        segments={24}
                        height={6}
                        color={activeSelectedGoal.status === 'completed' ? 'var(--signal-emerald)' : 'var(--accent-primary)'}
                        label={`${activeSelectedGoal.title} completion`}
                      />

                      {selectedMilestones.length > 0 ? (
                        <div className="relative pt-2">
                          {selectedMilestones.length > 1 && (
                            <span
                              aria-hidden="true"
                              data-testid="goals-waypoint-connector"
                              className="hidden sm:block pointer-events-none absolute top-[22px] left-4 right-4 h-[1px] bg-[var(--endfield-hairline-strong)]"
                            />
                          )}
                          <div
                            className={`relative grid grid-cols-1 gap-2.5 ${
                              selectedMilestones.length === 1
                                ? 'sm:grid-cols-1 max-w-md'
                                : selectedMilestones.length === 2
                                  ? 'sm:grid-cols-2'
                                  : 'sm:grid-cols-3'
                            }`}
                          >
                            {selectedMilestones.map((ms, msIdx) => {
                              const isNext = !ms.completed && selectedMilestones.find((m) => !m.completed)?.id === ms.id;
                              const dispatchedToday = !ms.completed && data.tasks.some(
                                (t) => t.date === today && !t.completed && t.title.trim().toLowerCase() === ms.title.trim().toLowerCase(),
                              );
                              return (
                                <div
                                  key={ms.id}
                                  className={`relative z-10 p-2.5 border transition-colors flex flex-col justify-between gap-2 ${
                                    ms.completed
                                      ? 'border-[var(--signal-emerald)]/55 bg-[var(--signal-emerald)]/12'
                                      : isNext
                                        ? 'border-[var(--accent-primary)]/60 bg-[var(--accent-soft)]/50'
                                        : 'border-[var(--border-subtle)] bg-[var(--surface-panel)]/75 hover:border-[var(--border-strong)]'
                                  }`}
                                >
                                  <button
                                    type="button"
                                    onClick={(e) => void handleToggleMilestoneWithVfx(ms, e)}
                                    data-testid={`goal-milestone-toggle-${ms.id}`}
                                    className="text-left flex flex-col gap-1.5 cursor-pointer w-full"
                                  >
                                    <div className="flex items-center justify-between gap-2 font-mono text-[9.5px] uppercase tracking-[0.12em]">
                                      <span className={ms.completed ? 'text-[var(--signal-emerald)] font-bold' : isNext ? 'text-[var(--accent-strong)] dark:text-[var(--accent-primary)] font-bold' : 'text-[var(--ink-muted)]'}>
                                        WP-{String(msIdx + 1).padStart(2, '0')}
                                      </span>
                                      <span aria-hidden="true" className={ms.completed ? 'text-[var(--signal-emerald)]' : isNext ? 'text-[var(--accent-primary)]' : 'text-[var(--ink-muted)]'}>
                                        {ms.completed ? '◆' : '◇'}
                                      </span>
                                    </div>
                                    <span className={`text-xs font-medium leading-snug ${ms.completed ? 'line-through text-[var(--ink-muted)]' : 'text-[var(--ink-primary)]'}`}>
                                      {ms.title}
                                    </span>
                                  </button>
                                  {!ms.completed && (
                                    <div className="flex items-center justify-end pt-1 border-t border-[var(--border-subtle)]/50">
                                      <button
                                        type="button"
                                        onClick={() => void handleDispatchMilestoneToToday(activeSelectedGoal, ms)}
                                        data-testid={`goal-milestone-to-today-${ms.id}`}
                                        className={`font-mono text-[9.5px] uppercase tracking-[0.08em] px-1.5 py-0.5 border transition-colors cursor-pointer ${
                                          dispatchedToday
                                            ? 'border-[var(--signal-emerald)]/45 text-[var(--signal-emerald)] bg-[var(--signal-emerald)]/8'
                                            : 'border-[var(--border-subtle)] text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:border-[var(--accent-primary)]/60'
                                        }`}
                                      >
                                        {dispatchedToday ? 'In Today ✓' : '→ Today'}
                                      </button>
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      ) : (
                        <div className="py-2.5 px-3 border border-dashed border-[var(--border-strong)] bg-[var(--surface-panel)]/45">
                          <span className="text-xs text-[var(--ink-secondary)]">
                            No vector waypoints locked yet. Add a milestone below to track campaign progress.
                          </span>
                        </div>
                      )}

                      {/* Zero-Modal Inline Quick-Add Milestone */}
                      <form
                        onSubmit={(e) => void handleInlineAddMilestone(activeSelectedGoal.id, selectedMilestones.length, e)}
                        data-testid="goals-inline-milestone-form"
                        className="flex items-center gap-2 px-2.5 py-1.5 border border-[var(--border-subtle)] bg-[var(--surface-canvas)]/70 chamfer-xs"
                      >
                        <input
                          type="text"
                          value={inlineMilestoneTitle}
                          onChange={(e) => setInlineMilestoneTitle(e.target.value)}
                          placeholder="Add milestone and press Enter…"
                          aria-label="Add milestone"
                          data-testid="goals-inline-milestone-input"
                          className="flex-1 min-w-0 bg-transparent px-1 py-0.5 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none"
                        />
                        <Button size="sm" variant="secondary" type="submit" disabled={!inlineMilestoneTitle.trim() || savingInlineMilestone} className="!min-h-[26px] !py-0.5 !px-2.5 shrink-0">
                          <Plus className="w-3 h-3" />
                          Add
                        </Button>
                      </form>
                    </div>

                    {/* Linked Habit Protocols + Dossier Actions */}
                    <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[var(--border-subtle)]">
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        <span className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-[var(--ink-muted)]">
                          LINKED PROTOCOLS:
                        </span>
                        {selectedLinkedHabits.length > 0 ? (
                          selectedLinkedHabits.map((h) => (
                            <Link
                              key={h.id}
                              to={`/habits/${h.id}`}
                              className="inline-flex items-center gap-1.5 px-2 py-0.5 border border-[var(--border-subtle)] bg-[var(--surface-panel)]/65 font-mono text-[10px] text-[var(--ink-primary)] hover:border-[var(--accent-primary)] transition-colors"
                            >
                              <span className="h-1.5 w-1.5" style={{ backgroundColor: h.color }} aria-hidden="true" />
                              {h.name}
                            </Link>
                          ))
                        ) : (
                          <span className="font-mono text-[10px] text-[var(--ink-muted)]">NONE LINKED</span>
                        )}
                      </div>

                      <div className="flex items-center gap-2.5 shrink-0">
                        <Link
                          to={`/goals/${activeSelectedGoal.id}`}
                          className="mecha-btn mecha-btn-secondary inline-flex min-h-[32px] items-center gap-1.5 px-3 font-mono text-[10.5px] uppercase tracking-[0.09em] text-[var(--ink-primary)]"
                        >
                          Open Full Dossier →
                        </Link>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteGoal(activeSelectedGoal)}
                          aria-label={`Delete goal ${activeSelectedGoal.title}`}
                          className="p-1.5 text-[var(--ink-muted)] hover:text-[var(--state-danger)] cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                    </div>
                  </section>
                )}
              </div>
            )}
          </div>
        );
      })()}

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

  const handleToggleMilestoneWithVfx = async (
    ms: GoalMilestone,
    event: React.MouseEvent<HTMLElement>,
  ) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = rect.width > 0 ? rect.left + rect.width / 2 : window.innerWidth / 2;
    const y = rect.height > 0 ? rect.top + rect.height / 2 : window.innerHeight * 0.4;
    const completing = !ms.completed;
    try {
      await toggleMilestone(ms);
      if (completing) {
        playInterfaceSound('complete');
        triggerMicroHaptic('detent');
        emitMechaVfx({
          x,
          y,
          color: '#22FF9B',
          xpLabel: '+35 XP',
          sparkCount: 14,
        });
      } else {
        playInterfaceSound('toggle');
      }
    } catch (err) {
      pushToast({
        title: 'Could not update milestone',
        description: err instanceof Error ? err.message : 'Please try again.',
        tone: 'error',
      });
    }
  };

  const handleDispatchMilestoneToToday = async (ms: GoalMilestone) => {
    const normalized = ms.title.trim().toLowerCase();
    const alreadyInToday = data.tasks.some(
      (t) => t.date === today && !t.completed && t.title.trim().toLowerCase() === normalized,
    );
    if (alreadyInToday) {
      pushToast({
        title: 'Already in today’s Planner',
        description: `"${ms.title}" is already queued for today.`,
        tone: 'info',
      });
      return;
    }
    try {
      const now = new Date().toISOString();
      await saveTask({
        id: `task-ms-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        title: ms.title,
        notes: `Milestone for goal: ${goal.title}`,
        date: today,
        block: getCurrentDayBlock(),
        priority: goal.priority,
        category: goal.category,
        estimatedMinutes: 30,
        recurrence: 'none',
        completed: false,
        goalId: goal.id,
        order: data.tasks.filter((t) => t.date === today).length,
        createdAt: now,
        updatedAt: now,
      });
      playInterfaceSound('toggle');
      triggerMicroHaptic('detent');
      pushToast({
        title: 'Dispatched to Today’s Planner',
        description: `"${ms.title}" added (30m).`,
        tone: 'success',
      });
    } catch (err) {
      pushToast({
        title: 'Could not schedule milestone',
        description: err instanceof Error ? err.message : 'Please try again.',
        tone: 'error',
      });
    }
  };

  const handleStatusChange = async (
    status: GoalStatus,
    event?: React.MouseEvent<HTMLElement>,
  ) => {
    const rect = event?.currentTarget?.getBoundingClientRect();
    const x = rect && rect.width > 0 ? rect.left + rect.width / 2 : window.innerWidth / 2;
    const y = rect && rect.height > 0 ? rect.top + rect.height / 2 : window.innerHeight * 0.25;
    try {
      await saveGoal({ ...goal, status, updatedAt: new Date().toISOString() });
      if (status === 'completed') {
        playInterfaceSound('burst');
        triggerMicroHaptic('detent');
        emitMechaVfx({
          x,
          y,
          color: '#2CF6FF',
          xpLabel: '+120 XP',
          sparkCount: 22,
        });
      }
    } catch (err) {
      pushToast({
        title: 'Could not update goal status',
        description: err instanceof Error ? err.message : 'Please try again.',
        tone: 'error',
      });
    }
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
                <Button size="sm" onClick={(e) => void handleStatusChange('completed', e)}>
                  <Flag className="w-3.5 h-3.5" />
                  Complete (+120 XP)
                </Button>
              ) : (
                <Button size="sm" variant="secondary" onClick={(e) => void handleStatusChange('active', e)}>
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

          {milestones.length === 0 ? (
            <p className="text-xs text-[var(--ink-muted)] py-2">
              No milestones yet. Add one below or use AI Breakdown.
            </p>
          ) : (
            <ul className="space-y-1.5">
              {milestones.map((m) => {
                const dispatchedToday = !m.completed && data.tasks.some(
                  (t) => t.date === today && !t.completed && t.title.trim().toLowerCase() === m.title.trim().toLowerCase(),
                );
                return (
                  <li key={m.id} className="px-2.5 py-1.5 chamfer-xs bg-[var(--surface-canvas)] border border-[var(--border-subtle)] flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={(e) => void handleToggleMilestoneWithVfx(m, e)}
                      className="flex items-center gap-2 text-left flex-1 min-w-0 cursor-pointer min-h-[28px]"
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
                    <div className="flex items-center gap-1.5 shrink-0">
                      {!m.completed && (
                        <button
                          type="button"
                          onClick={() => void handleDispatchMilestoneToToday(m)}
                          data-testid={`goal-detail-milestone-to-today-${m.id}`}
                          className={`font-mono text-[9.5px] uppercase tracking-[0.08em] px-1.5 py-0.5 border transition-colors cursor-pointer ${
                            dispatchedToday
                              ? 'border-[var(--signal-emerald)]/45 text-[var(--signal-emerald)] bg-[var(--signal-emerald)]/8'
                              : 'border-[var(--border-subtle)] text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:border-[var(--accent-primary)]/60'
                          }`}
                        >
                          {dispatchedToday ? 'In Today ✓' : '→ Today'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteMilestone(m)}
                        aria-label={`Delete milestone ${m.title}`}
                        className="p-1 text-[var(--ink-muted)] hover:text-[var(--state-danger)] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          <form onSubmit={handleAddMilestone} className="flex gap-2 pt-1">
            <div className="flex-1">
              <Input
                aria-label="New milestone title"
                placeholder="Add milestone and press Enter…"
                value={newMilestoneTitle}
                onChange={(e) => setNewMilestoneTitle(e.target.value)}
              />
            </div>
            <Button size="sm" type="submit" disabled={!newMilestoneTitle.trim() || savingMilestone}>
              {savingMilestone ? 'Adding...' : 'Add'}
            </Button>
          </form>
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
