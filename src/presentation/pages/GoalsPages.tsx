import React, { useState } from 'react';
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
import { ChamferPanel, SegmentedGauge } from '../design-system/hud';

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

/* -------------------------------------------------------------------------- */
/* Screen 10: Goals Dashboard                                                 */
/* -------------------------------------------------------------------------- */
export const GoalsPage: React.FC = () => {
  const { data, saveGoal, deleteGoal, pushToast } = useApp();
  const [statusTab, setStatusTab] = useState<'active' | 'completed' | 'all'>('active');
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

  if (!data) return null;

  const today = toDateKey();
  const visibleGoals = data.goals
    .filter((g) => (statusTab === 'all' ? true : g.status === statusTab))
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

  return (
    <div className="space-y-4">
      <PageHeader
        kicker="Long-Term Direction"
        title="Goals & Milestones"
        subtitle="Connect long-term ambitions to measurable milestones, weekly habits, and concrete daily tasks."
          actions={
          <Button onClick={() => { setFormError(null); setModalOpen(true); }}>
            <Plus className="w-4 h-4" />
            New Goal
          </Button>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-4">
        <SegmentedTabs
          active={statusTab}
          onChange={setStatusTab}
          items={[
            { id: 'active', label: `Active (${data.goals.filter((g) => g.status === 'active').length})` },
            { id: 'completed', label: `Completed (${data.goals.filter((g) => g.status === 'completed').length})` },
            { id: 'all', label: 'All' },
          ]}
        />
        <SegmentedTabs
          active={horizonFilter}
          onChange={setHorizonFilter}
          items={[
            { id: 'all', label: 'All Horizons' },
            { id: 'short', label: 'Short-Term' },
            { id: 'medium', label: 'Medium-Term' },
            { id: 'long', label: 'Long-Term' },
          ]}
        />
      </div>

      {visibleGoals.length === 0 ? (
        <EmptyState
          icon={<Target className="w-8 h-8" />}
          title="No goals in this view"
          description="Set a meaningful goal and use AI Goal Breakdown to draft realistic milestones."
          action={<Button onClick={() => setModalOpen(true)}>Create First Goal</Button>}
        />
      ) : (
        <div className="grid md:grid-cols-2 gap-4">
          {visibleGoals.map((goal) => {
            const prog = calculateGoalProgress(goal, data.milestones, data.tasks, today);
            return (
              <ChamferPanel
                as="article"
                key={goal.id}
                chamfer="md"
                accentTop
                accentColor={goal.status === 'completed' ? 'var(--signal-emerald)' : 'var(--accent-primary)'}
                interactive
                className="p-4 sm:p-5 flex flex-col justify-between gap-3"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                      {goal.category} · {goal.horizon}-term · {goal.priority} priority
                    </p>
                    <Link
                      to={`/goals/${goal.id}`}
                      className="mt-1.5 block font-display text-lg sm:text-xl font-semibold text-[var(--ink-primary)] hover:text-[var(--accent-primary)] transition-colors"
                    >
                      {goal.title}
                    </Link>
                    {goal.description && (
                      <p className="mt-2 text-sm text-[var(--ink-secondary)] line-clamp-2">{goal.description}</p>
                    )}
                  </div>
                  <ProgressRing
                    percent={prog.percentComplete}
                    size={58}
                    strokeWidth={4.5}
                    color={goal.status === 'completed' ? 'var(--signal-emerald)' : 'var(--accent-primary)'}
                  />
                </div>

                <SegmentedGauge
                  percent={prog.percentComplete}
                  segments={14}
                  height={7}
                  color={goal.status === 'completed' ? 'var(--signal-emerald)' : 'var(--accent-primary)'}
                  label={`${goal.title} completion`}
                />

                <div className="pt-3 border-t border-[var(--border-subtle)] flex items-center justify-between gap-3 text-xs">
                  <div className="font-mono tabular-nums text-[var(--ink-muted)]">
                    {prog.completedMilestones}/{prog.totalMilestones} milestones · Target {goal.targetDate}
                    {prog.isOverdue ? ' (Past target)' : ''}
                  </div>
                  <div className="flex items-center gap-2">
                    <Link
                      to={`/goals/${goal.id}`}
                      className="font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline"
                    >
                      Open Details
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
              </ChamferPanel>
            );
          })}
        </div>
      )}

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
  const linkedTasks = data.tasks.filter((t) => t.goalId === goal.id);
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

  const handleAddReflection = async (e: React.FormEvent) => {
    e.preventDefault();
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
  };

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
        color: '#22D3EE',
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
    <div className="space-y-5">
      <div>
        <Link to="/goals" className="inline-flex items-center gap-1.5 font-mono text-xs uppercase tracking-[0.08em] text-[var(--ink-muted)] hover:text-[var(--accent-primary)] mb-4">
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Goals
        </Link>
        <PageHeader
          kicker={`${goal.category} · ${goal.horizon}-term · Target ${goal.targetDate}`}
          title={goal.title}
          subtitle={goal.description}
        actions={
            <>
              <Button variant="secondary" onClick={runAIBreakdown}>
                <Sparkles className="w-4 h-4" />
                AI Goal Breakdown
              </Button>
              {goal.status !== 'completed' ? (
                <Button onClick={() => handleStatusChange('completed')}>
                  <Flag className="w-4 h-4" />
                  Mark Completed (+120 pending XP)
                </Button>
              ) : (
                <Button variant="secondary" onClick={() => handleStatusChange('active')}>
                  Reopen Goal
                </Button>
              )}
            </>
          }
        />
      </div>

      {/* Milestone Track & Progress */}
      <div className="grid lg:grid-cols-12 gap-6">
        <ChamferPanel chamfer="md" brackets accentTop className="lg:col-span-7 p-6 space-y-5">
          <div className="flex items-center justify-between gap-4">
            <SectionHeader
              title="Milestones"
              subtitle={`${prog.completedMilestones} of ${prog.totalMilestones} reached`}
            />
            <ProgressRing percent={prog.percentComplete} size={52} strokeWidth={4} />
          </div>

          <SegmentedGauge percent={prog.percentComplete} segments={16} height={7} label="Goal milestone progress" />

          <form onSubmit={handleAddMilestone} className="flex gap-2">
            <div className="flex-1">
              <Input
                aria-label="New milestone title"
                placeholder="Add a concrete milestone..."
                value={newMilestoneTitle}
                onChange={(e) => setNewMilestoneTitle(e.target.value)}
              />
            </div>
            <Button type="submit" disabled={!newMilestoneTitle.trim() || savingMilestone}>
              {savingMilestone ? 'Adding...' : 'Add'}
            </Button>
          </form>

          {milestones.length === 0 ? (
            <p className="text-sm text-[var(--ink-muted)] py-4">
              No milestones yet. Add one above or use AI Goal Breakdown to draft a structured path.
            </p>
          ) : (
            <ul className="space-y-2">
              {milestones.map((m) => (
                <li key={m.id} className="px-3.5 py-2.5 chamfer-xs bg-[var(--surface-canvas)] border border-[var(--border-subtle)] flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => toggleMilestone(m)}
                    className="flex items-center gap-3 text-left flex-1 cursor-pointer min-h-[36px]"
                  >
                    {m.completed ? (
                      <CheckCircle2 className="w-5 h-5 text-[var(--signal-emerald)] shrink-0" />
                    ) : (
                      <Circle className="w-5 h-5 text-[var(--ink-muted)] shrink-0" />
                    )}
                    <div>
                      <p className={`text-sm font-medium ${m.completed ? 'line-through text-[var(--ink-muted)]' : 'text-[var(--ink-primary)]'}`}>
                        {m.title}
                      </p>
                      {m.dueDate && <p className="text-xs font-mono text-[var(--ink-muted)]">Checkpoint: {m.dueDate}</p>}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteMilestone(m)}
                    aria-label={`Delete milestone ${m.title}`}
                    className="p-1.5 text-[var(--ink-muted)] hover:text-[var(--state-danger)] cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </ChamferPanel>

        <div className="lg:col-span-5 space-y-6">
          <ChamferPanel chamfer="md" className="p-6 space-y-3">
            <SectionHeader title="Linked Action Tasks" subtitle={`${linkedTasks.length} connected`} />
            {linkedTasks.length === 0 ? (
              <p className="text-xs text-[var(--ink-muted)]">Link tasks to this goal from the Daily Planner or AI Breakdown.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {linkedTasks.map((t) => (
                  <li key={t.id} className="flex items-center justify-between py-1.5 border-b border-[var(--border-subtle)] last:border-0">
                    <span className={t.completed ? 'line-through text-[var(--ink-muted)]' : ''}>{t.title}</span>
                    <span className="text-xs font-mono text-[var(--ink-muted)]">{t.date}</span>
                  </li>
                ))}
              </ul>
            )}
          </ChamferPanel>

          <ChamferPanel chamfer="md" className="p-6 space-y-4">
            <SectionHeader title="Goal Reflections" subtitle="Track adjustments along the way" />
            <form onSubmit={handleAddReflection} className="space-y-2.5">
              <TextArea
                rows={2}
                placeholder="Note a lesson learned or next adjustment..."
                value={reflectionText}
                onChange={(e) => setReflectionText(e.target.value)}
              />
              <Button size="sm" type="submit" disabled={!reflectionText.trim() || savingReflection}>
                {savingReflection ? 'Saving...' : 'Add Reflection Note'}
              </Button>
            </form>
            {goal.reflections.length > 0 && (
              <ul className="space-y-2.5 pt-2">
                {goal.reflections.map((r) => (
                  <li key={r.id} className="p-3 chamfer-xs bg-[var(--surface-canvas)] border border-[var(--border-subtle)] text-xs space-y-1">
                    <span className="font-mono text-[var(--ink-muted)]">{r.date}</span>
                    <p className="text-[var(--ink-primary)]">{r.text}</p>
                  </li>
                ))}
              </ul>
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
