import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  Clock,
  GripVertical,
  Lock,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { PROMPT_TEMPLATES } from '../../domain/aiContracts';
import { formatUserFacingAIError } from '../../domain/aiErrorPresentation';
import {
  addDays,
  formatDisplayDate,
  formatShortDate,
  getMonthGrid,
  getStartOfWeek,
  toDateKey,
} from '../../domain/dates';
import { isHabitScheduledOnDate } from '../../domain/habits';
import { AIDailyPlanResponseSchema, TaskCreateSchema } from '../../domain/schemas';
import type { CalendarEvent, DayBlock, PriorityLevel, RecurrenceRule, Task } from '../../domain/types';
import { useApp } from '../context/AppContext';
import {
  Button,
  ConfirmDialog,
  Dialog,
  EmptyState,
  ErrorState,
  InlineMarkdown,
  Input,
  MarkdownView,
  PageHeader,
  ProgressRing,
  SectionHeader,
  SegmentedTabs,
  Select,
  TextArea,
} from '../design-system/primitives';
import { ChamferPanel, DualXpGauge, SegmentedGauge } from '../design-system/hud';

const BLOCKS: Array<{ id: DayBlock; label: string; hint: string; accent: string }> = [
  { id: 'morning', label: 'Morning Plan', hint: 'Highest-clarity deep work and anchor habits', accent: 'var(--accent-primary)' },
  { id: 'afternoon', label: 'Afternoon Plan', hint: 'Collaboration, steady execution, and movement', accent: 'var(--highlight-primary)' },
  { id: 'evening', label: 'Evening Plan', hint: 'Wind-down, light wrap-up, and tomorrow prep', accent: 'var(--signal-cobalt)' },
];

const PRIORITY_STRIPE: Record<PriorityLevel, string> = {
  high: 'var(--signal-coral)',
  medium: 'var(--highlight-primary)',
  low: 'var(--ink-muted)',
};

/* -------------------------------------------------------------------------- */
/* Screen 6: Daily Planner Page                                               */
/* -------------------------------------------------------------------------- */
export const DailyPlannerPage: React.FC = () => {
  const {
    data,
    services,
    xpSummary,
    closeActiveDay,
    saveTask,
    bulkSaveTasks,
    toggleTask,
    deleteTask,
    saveReflection,
    pushToast,
  } = useApp();
  const [selectedDate, setSelectedDate] = useState(() => xpSummary.activeDayId || toDateKey());
  const [closingDay, setClosingDay] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [block, setBlock] = useState<DayBlock>('morning');
  const [priority, setPriority] = useState<PriorityLevel>('medium');
  const [category, setCategory] = useState('Focus');
  const [estimatedMinutes, setEstimatedMinutes] = useState('30');
  const [recurrence, setRecurrence] = useState<RecurrenceRule>('none');
  const [goalId, setGoalId] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [savingTask, setSavingTask] = useState(false);
  const [confirmDeleteTask, setConfirmDeleteTask] = useState<Task | null>(null);

  const [reflContent, setReflContent] = useState('');
  const [reflWin, setReflWin] = useState('');
  const [reflEnergy, setReflEnergy] = useState<1 | 2 | 3 | 4 | 5>(4);
  const [savingReflection, setSavingReflection] = useState(false);

  const [aiModalOpen, setAiModalOpen] = useState(false);
  const [aiBrainDump, setAiBrainDump] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiDraft, setAiDraft] = useState<{
    summary: string;
    conflictsOrNotes: string[];
    suggestedTasks: Array<{
      selected: boolean;
      title: string;
      block: DayBlock;
      priority: PriorityLevel;
      estimatedMinutes: number;
      category: string;
      rationale: string;
    }>;
  } | null>(null);

  if (!data) return null;

  const todayKey = xpSummary.activeDayId || toDateKey();
  const overdueTasks = data.tasks
    .filter((t) => !t.completed && t.date < todayKey)
    .sort((a, b) => a.date.localeCompare(b.date));
  const dayTasks = data.tasks.filter((t) => t.date === selectedDate).sort((a, b) => a.order - b.order);
  const completedCount = dayTasks.filter((t) => t.completed).length;
  const pct = dayTasks.length === 0 ? 0 : Math.round((completedCount / dayTasks.length) * 100);
  const totalMinutes = dayTasks.reduce((s, t) => s + t.estimatedMinutes, 0);

  const handleCloseDay = async () => {
    if (closingDay || xpSummary.activeDayClosed) return;
    setClosingDay(true);
    try {
      await closeActiveDay(todayKey);
    } finally {
      setClosingDay(false);
    }
  };

  const handleMoveOverdueToToday = async (task: Task) => {
    await saveTask({
      ...task,
      date: todayKey,
      updatedAt: new Date().toISOString(),
    });
    setSelectedDate(todayKey);
    pushToast({ title: `Moved "${task.title}" to today`, tone: 'info' });
  };

  const openNewTask = (defaultBlock: DayBlock = 'morning') => {
    setEditingTask(null);
    setTitle('');
    setNotes('');
    setBlock(defaultBlock);
    setPriority('medium');
    setCategory('Focus');
    setEstimatedMinutes('30');
    setRecurrence('none');
    setGoalId('');
    setFormError(null);
    setDialogOpen(true);
  };

  const openEditTask = (task: Task) => {
    setEditingTask(task);
    setTitle(task.title);
    setNotes(task.notes);
    setBlock(task.block);
    setPriority(task.priority);
    setCategory(task.category);
    setEstimatedMinutes(String(task.estimatedMinutes));
    setRecurrence(task.recurrence);
    setGoalId(task.goalId ?? '');
    setFormError(null);
    setDialogOpen(true);
  };

  const handleSaveTask = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = TaskCreateSchema.safeParse({
      title,
      notes,
      date: selectedDate,
      block,
      priority,
      category,
      estimatedMinutes: Number(estimatedMinutes) || 25,
      recurrence,
      goalId: goalId || undefined,
    });
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? 'Please check your task fields.');
      return;
    }

    setSavingTask(true);
    try {
      const now = new Date().toISOString();
      await saveTask({
        id: editingTask?.id ?? `task-${Date.now()}`,
        ...parsed.data,
        completed: editingTask?.completed ?? false,
        completedAt: editingTask?.completedAt,
        order: editingTask?.order ?? dayTasks.filter((t) => t.block === block).length,
        createdAt: editingTask?.createdAt ?? now,
        updatedAt: now,
      });
      setDialogOpen(false);
      pushToast({ title: editingTask ? 'Task updated' : 'Task added to planner', tone: 'success' });
    } catch (err) {
      pushToast({
        title: editingTask ? 'Could not update task' : 'Could not create task',
        description: err instanceof Error ? err.message : 'Please try again.',
        tone: 'error',
      });
    } finally {
      setSavingTask(false);
    }
  };

  const handleDropOnBlock = async (targetBlock: DayBlock, targetTaskId?: string) => {
    if (!draggedTaskId) return;
    const dragged = dayTasks.find((t) => t.id === draggedTaskId);
    if (!dragged) return;

    const others = dayTasks.filter((t) => t.block === targetBlock && t.id !== dragged.id);
    const insertIdx = targetTaskId ? others.findIndex((t) => t.id === targetTaskId) : others.length;
    const updatedBlock = [...others];
    updatedBlock.splice(insertIdx < 0 ? others.length : insertIdx, 0, {
      ...dragged,
      block: targetBlock,
      updatedAt: new Date().toISOString(),
    });

    await bulkSaveTasks(updatedBlock.map((t, idx) => ({ ...t, order: idx })));
    setDraggedTaskId(null);
  };

  const handleGenerateAIPlan = async () => {
    setAiLoading(true);
    setAiError(null);
    try {
      const prompt = [
        `Date: ${selectedDate}`,
        `Existing tasks today: ${dayTasks.map((t) => `${t.title} (${t.block}, ${t.estimatedMinutes}m)`).join('; ') || 'None'}`,
        `User notes / tasks to organize: ${aiBrainDump.trim() || 'Build a balanced 3-4 task day based on my goals.'}`,
        `Active goals: ${data.goals.filter((g) => g.status === 'active').map((g) => g.title).join(', ') || 'General progress'}`,
      ].join('\n');

      const { data: result } = await services.aiService.generateStructured({
        capabilityId: 'daily_plan_generator',
        systemInstruction: PROMPT_TEMPLATES.dailyPlanSystem(),
        prompt,
        schema: AIDailyPlanResponseSchema,
      });

      setAiDraft({
        summary: result.summary,
        conflictsOrNotes: result.conflictsOrNotes,
        suggestedTasks: result.suggestedTasks.map((t) => ({ ...t, selected: true })),
      });
    } catch (err) {
      setAiError(formatUserFacingAIError(err, { context: 'plan' }).message);
    } finally {
      setAiLoading(false);
    }
  };

  const handleApproveAIPlan = async () => {
    if (!aiDraft) return;
    const now = new Date().toISOString();
    const chosen = aiDraft.suggestedTasks.filter((t) => t.selected);
    const toSave: Task[] = chosen.map((t, idx) => ({
      id: `task-ai-${Date.now()}-${idx}`,
      title: t.title,
      notes: t.rationale,
      date: selectedDate,
      block: t.block,
      priority: t.priority,
      category: t.category,
      estimatedMinutes: t.estimatedMinutes,
      recurrence: 'none',
      completed: false,
      order: dayTasks.length + idx,
      createdAt: now,
      updatedAt: now,
    }));
    await bulkSaveTasks(toSave);
    setAiModalOpen(false);
    setAiDraft(null);
    setAiBrainDump('');
    pushToast({ title: `Added ${toSave.length} reviewed tasks to ${selectedDate}`, tone: 'success' });
  };

  const handleSaveReflection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reflContent.trim() || savingReflection) return;
    setSavingReflection(true);
    try {
      await saveReflection({
        id: `ref-${selectedDate}-${Date.now()}`,
        date: selectedDate,
        prompt: 'What went well today and what deserves focus tomorrow?',
        content: reflContent.trim(),
        energyLevel: reflEnergy,
        gratitudeOrWin: reflWin.trim(),
        createdAt: new Date().toISOString(),
      });
      setReflContent('');
      setReflWin('');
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

  const dayReflections = data.reflections.filter((r) => r.date === selectedDate);

  return (
    <div className="space-y-5">
      <PageHeader
        kicker="Structured Execution"
        title="Daily Planner"
        subtitle={formatDisplayDate(selectedDate)}
        actions={
          <>
            <div className="inline-flex items-center chamfer-sm border border-[var(--border-strong)] bg-[var(--surface-elevated)]">
              <button
                type="button"
                aria-label="Previous day"
                onClick={() => setSelectedDate(addDays(selectedDate, -1))}
                className="p-2 text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer min-h-[38px]"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setSelectedDate(todayKey)}
                className="px-3 text-xs font-mono uppercase tracking-[0.08em] text-[var(--ink-primary)] cursor-pointer min-h-[38px]"
              >
                Today
              </button>
              <button
                type="button"
                aria-label="Next day"
                onClick={() => setSelectedDate(addDays(selectedDate, 1))}
                className="p-2 text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer min-h-[38px]"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
            <Button variant="secondary" onClick={() => setAiModalOpen(true)}>
              <Sparkles className="w-4 h-4" />
              AI Plan Day
            </Button>
            <Button onClick={() => openNewTask('morning')}>
              <Plus className="w-4 h-4" />
              Add Task
            </Button>
          </>
        }
      />

      {/* Mission Execution & Experience Ledger Strip */}
      <ChamferPanel chamfer="md" accentTop className="p-4 space-y-3.5" data-testid="planner-summary-panel">
        <div className="grid sm:grid-cols-3 gap-3">
          <div className="flex items-center gap-3.5">
            <ProgressRing percent={pct} size={50} strokeWidth={4.5} />
            <div>
              <p className="font-mono text-[10px] tracking-[0.12em] uppercase text-[var(--ink-muted)]">Completion</p>
              <p className="font-display text-base sm:text-lg font-bold tabular-nums">
                {completedCount}/{dayTasks.length} tasks
              </p>
            </div>
          </div>
          <div className="flex flex-col justify-center sm:border-l sm:border-[var(--border-subtle)] sm:pl-4">
            <p className="font-mono text-[10px] tracking-[0.12em] uppercase text-[var(--ink-muted)]">Planned Workload</p>
            <p className="font-display text-base sm:text-lg font-bold tabular-nums">
              {Math.floor(totalMinutes / 60)}h {totalMinutes % 60}m
            </p>
            <p className="text-xs text-[var(--ink-muted)]">Drag tasks between blocks to rebalance</p>
          </div>
          <div className="flex flex-col justify-center sm:border-l sm:border-[var(--border-subtle)] sm:pl-4">
            <p className="font-mono text-[10px] tracking-[0.12em] uppercase text-[var(--ink-muted)]">Scheduled Habits</p>
            <p className="font-display text-base sm:text-lg font-bold tabular-nums">
              {data.habits.filter((h) => !h.archived && isHabitScheduledOnDate(h, selectedDate)).length} rhythms
            </p>
          </div>
        </div>
        <SegmentedGauge percent={pct} segments={18} height={6} label={`Daily planner completion ${pct}%`} />

        {/* Dual-Balance XP Status & Day Settlement Bar */}
        <div
          className="pt-3 border-t border-[var(--border-subtle)] flex flex-col md:flex-row md:items-center justify-between gap-3"
          data-testid="planner-xp-strip"
        >
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 font-mono text-xs tabular-nums">
            <div>
              <span className="text-[10px] uppercase tracking-[0.1em] text-[var(--ink-muted)] block">Displayed XP</span>
              <span className="font-bold text-[var(--ink-primary)]" data-testid="planner-displayed-xp">
                {xpSummary.displayedXp} XP
              </span>
            </div>
            <div>
              <span className="text-[10px] uppercase tracking-[0.1em] text-[var(--ink-muted)] block">Permanent XP</span>
              <span className="font-bold text-[var(--accent-strong)] dark:text-[var(--accent-primary)]" data-testid="planner-permanent-xp">
                {xpSummary.committedXp} XP
              </span>
            </div>
            <div>
              <span className="text-[10px] uppercase tracking-[0.1em] text-[var(--ink-muted)] block">Pending XP</span>
              <span className="font-bold text-[var(--highlight-primary)]" data-testid="planner-pending-xp">
                +{xpSummary.pendingXp} XP
              </span>
            </div>
            <div className="min-w-[120px] flex-1 max-w-[180px]">
              <span className="text-[10px] uppercase tracking-[0.1em] text-[var(--ink-muted)] block mb-1">
                LV {xpSummary.permanentLevel.level}
                {xpSummary.hasProvisionalLevelPreview ? ` → LV ${xpSummary.provisionalLevel.level} preview` : ''}
              </span>
              <DualXpGauge
                committedPercent={xpSummary.permanentLevel.progressPercent}
                pendingPercent={xpSummary.pendingBarPercent}
                segments={12}
                height={5}
                label="Experience balance"
              />
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {xpSummary.activeDayClosed ? (
              <span
                data-testid="planner-day-settled-status"
                className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--signal-emerald)]"
              >
                <Lock className="w-3.5 h-3.5" />
                Day Settled ({todayKey})
              </span>
            ) : (
              <>
                <span className="hidden sm:inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                  <Clock className="w-3.5 h-3.5" />
                  {xpSummary.awaitingCommitmentCount} pending · commits at midnight
                </span>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={closingDay}
                  onClick={handleCloseDay}
                  data-testid="planner-close-day-btn"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {closingDay ? 'Settling...' : 'Close Day & Commit XP'}
                </Button>
              </>
            )}
          </div>
        </div>
      </ChamferPanel>

      {/* Overdue Tasks Recovery Tray */}
      {overdueTasks.length > 0 && (
        <ChamferPanel
          chamfer="md"
          accentTop
          accentColor="var(--signal-coral)"
          className="p-4 space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-[var(--signal-coral)] shrink-0" />
              <h2 className="font-display text-sm font-semibold text-[var(--ink-primary)]">
                Overdue Tasks ({overdueTasks.length})
              </h2>
            </div>
            <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--ink-muted)]">
              Complete or move to today
            </span>
          </div>
          <ul className="space-y-1.5">
            {overdueTasks.slice(0, 5).map((task) => (
              <li
                key={task.id}
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 chamfer-xs bg-[var(--surface-canvas)] border border-[var(--border-subtle)]"
              >
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => toggleTask(task)}
                    aria-label={`Complete overdue task ${task.title}`}
                    className="shrink-0 text-[var(--ink-muted)] hover:text-[var(--signal-emerald)] cursor-pointer"
                  >
                    <Circle className="w-4 h-4" />
                  </button>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[var(--ink-primary)] truncate">{task.title}</p>
                    <p className="text-[11px] font-mono text-[var(--ink-muted)]">
                      Due {formatShortDate(task.date)} · {task.priority} priority · {task.estimatedMinutes}m
                    </p>
                  </div>
                </div>
                <Button size="sm" variant="secondary" onClick={() => handleMoveOverdueToToday(task)}>
                  Move to Today
                  <ArrowRight className="w-3.5 h-3.5" />
                </Button>
              </li>
            ))}
          </ul>
        </ChamferPanel>
      )}

      {/* Morning / Afternoon / Evening Columns */}
      <div className="grid lg:grid-cols-3 gap-4 items-start">
        {BLOCKS.map((blk) => {
          const items = dayTasks.filter((t) => t.block === blk.id);
          return (
            <ChamferPanel
              key={blk.id}
              chamfer="md"
              accentTop
              accentColor={blk.accent}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => handleDropOnBlock(blk.id)}
              className="p-4 flex flex-col"
            >
              <div className="flex items-start justify-between gap-2 pb-4 border-b border-[var(--border-subtle)]">
                <div>
                  <h2 className="font-display text-base font-semibold text-[var(--ink-primary)]">{blk.label}</h2>
                  <p className="text-xs text-[var(--ink-muted)] mt-0.5">{blk.hint}</p>
                </div>
                <button
                  type="button"
                  onClick={() => openNewTask(blk.id)}
                  aria-label={`Add task to ${blk.label}`}
                  className="min-h-[36px] min-w-[36px] flex items-center justify-center chamfer-xs border border-[var(--border-subtle)] text-[var(--ink-muted)] hover:border-[var(--accent-primary)] hover:text-[var(--ink-primary)] cursor-pointer transition-colors"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>

              <div className="pt-4 space-y-2.5 flex-1">
                {items.length === 0 ? (
                  <p className="text-xs text-[var(--ink-muted)] py-6 text-center">
                    No tasks here yet. Drop a task or add one above.
                  </p>
                ) : (
                  items.map((task) => (
                    <div
                      key={task.id}
                      draggable
                      onDragStart={() => setDraggedTaskId(task.id)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => {
                        e.stopPropagation();
                        handleDropOnBlock(blk.id, task.id);
                      }}
                      className="relative group p-3 pl-4 chamfer-xs bg-[var(--surface-canvas)] border border-[var(--border-subtle)] hud-interactive transition-colors"
                    >
                      <span
                        aria-hidden="true"
                        className="absolute left-0 top-1.5 bottom-1.5 w-[2.5px]"
                        style={{
                          backgroundColor: task.completed ? 'var(--signal-emerald)' : PRIORITY_STRIPE[task.priority],
                        }}
                      />
                      <div className="flex items-start gap-2.5">
                        <GripVertical className="w-4 h-4 text-[var(--ink-muted)] mt-0.5 shrink-0 cursor-grab" aria-hidden="true" />
                        <button
                          type="button"
                          onClick={() => toggleTask(task)}
                          aria-label={`${task.completed ? 'Undo' : 'Complete'} ${task.title}`}
                          className="mt-0.5 shrink-0 cursor-pointer"
                        >
                          {task.completed ? (
                            <CheckCircle2 className="w-4 h-4 text-[var(--signal-emerald)]" />
                          ) : (
                            <Circle className="w-4 h-4 text-[var(--ink-muted)]" />
                          )}
                        </button>
                        <div className="min-w-0 flex-1">
                          <button
                            type="button"
                            onClick={() => openEditTask(task)}
                            className={`text-left text-sm font-medium block w-full cursor-pointer ${
                              task.completed ? 'line-through text-[var(--ink-muted)]' : 'text-[var(--ink-primary)]'
                            }`}
                          >
                            {task.title}
                          </button>
                          <p className="text-[11px] font-mono text-[var(--ink-muted)] mt-1">
                            {task.priority} · {task.category} · <span className="tabular-nums">{task.estimatedMinutes}m</span>
                            {task.recurrence !== 'none' ? ` · repeats ${task.recurrence}` : ''}
                          </p>
                          {task.notes && <p className="text-xs text-[var(--ink-secondary)] mt-1 line-clamp-2">{task.notes}</p>}
                        </div>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteTask(task)}
                          aria-label={`Delete task ${task.title}`}
                          className="p-1 text-[var(--ink-muted)] hover:text-[var(--state-danger)] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </ChamferPanel>
          );
        })}
      </div>

      {/* Daily Reflection Workspace */}
      <ChamferPanel chamfer="md" className="p-6">
        <SectionHeader
          title="Daily Reflection"
          subtitle="Brief factual check-ins help you and your AI Coach recognize real energy patterns."
        />
        <div className="grid lg:grid-cols-2 gap-6">
          <form onSubmit={handleSaveReflection} className="space-y-4">
            <TextArea
              label="What stood out today?"
              rows={3}
              placeholder="Write 2–3 grounded sentences about what worked or what felt heavy..."
              value={reflContent}
              onChange={(e) => setReflContent(e.target.value)}
            />
            <div className="grid sm:grid-cols-2 gap-4">
              <Input
                label="One win or gratitude"
                placeholder="Finished my morning focus block"
                value={reflWin}
                onChange={(e) => setReflWin(e.target.value)}
              />
              <Select
                label="Energy level"
                value={String(reflEnergy)}
                onChange={(e) => setReflEnergy(Number(e.target.value) as 1 | 2 | 3 | 4 | 5)}
                options={[
                  { value: '1', label: '1 — Low / Drained' },
                  { value: '2', label: '2 — Below Steady' },
                  { value: '3', label: '3 — Steady' },
                  { value: '4', label: '4 — Good Momentum' },
                  { value: '5', label: '5 — High Clarity' },
                ]}
              />
            </div>
            <Button type="submit" disabled={!reflContent.trim() || savingReflection}>
              {savingReflection
                ? 'Saving...'
                : dayReflections.length > 0
                  ? 'Save Additional Reflection'
                  : 'Save Reflection (+15 pending XP)'}
            </Button>
          </form>

          <div className="space-y-3">
            <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">
              Saved for {formatShortDate(selectedDate)}
            </p>
            {dayReflections.length === 0 ? (
              <p className="text-sm text-[var(--ink-secondary)]">No reflection logged for this date yet.</p>
            ) : (
              dayReflections.map((r) => (
                <div key={r.id} className="p-4 chamfer-xs bg-[var(--surface-canvas)] border border-[var(--border-subtle)] space-y-1.5">
                  <p className="text-sm text-[var(--ink-primary)]">{r.content}</p>
                  {r.gratitudeOrWin && (
                    <p className="text-xs text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">Win: {r.gratitudeOrWin}</p>
                  )}
                  <p className="text-xs font-mono text-[var(--ink-muted)]">Energy {r.energyLevel}/5</p>
                </div>
              ))
            )}
          </div>
        </div>
      </ChamferPanel>

      {/* Task Add/Edit Dialog */}
      <Dialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        title={editingTask ? 'Edit Task' : 'New Planned Task'}
      >
        <form onSubmit={handleSaveTask} className="space-y-4">
          {formError && <ErrorState message={formError} />}
          <Input label="Task title" value={title} onChange={(e) => setTitle(e.target.value)} required />
          <div className="grid sm:grid-cols-2 gap-4">
            <Select
              label="Day block"
              value={block}
              onChange={(e) => setBlock(e.target.value as DayBlock)}
              options={[
                { value: 'morning', label: 'Morning' },
                { value: 'afternoon', label: 'Afternoon' },
                { value: 'evening', label: 'Evening' },
              ]}
            />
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
          <div className="grid sm:grid-cols-3 gap-4">
            <Input label="Category" value={category} onChange={(e) => setCategory(e.target.value)} />
            <Input
              label="Est. minutes"
              type="number"
              min={5}
              max={480}
              value={estimatedMinutes}
              onChange={(e) => setEstimatedMinutes(e.target.value)}
            />
            <Select
              label="Recurrence"
              value={recurrence}
              onChange={(e) => setRecurrence(e.target.value as RecurrenceRule)}
              options={[
                { value: 'none', label: 'One-time' },
                { value: 'daily', label: 'Daily' },
                { value: 'weekdays', label: 'Weekdays' },
                { value: 'weekly', label: 'Weekly' },
              ]}
            />
          </div>
          {data.goals.length > 0 && (
            <Select
              label="Link to goal (optional)"
              value={goalId}
              onChange={(e) => setGoalId(e.target.value)}
              options={[
                { value: '', label: 'None' },
                ...data.goals.map((g) => ({ value: g.id, label: g.title })),
              ]}
            />
          )}
          <TextArea label="Notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setDialogOpen(false)} disabled={savingTask}>
              Cancel
            </Button>
            <Button type="submit" disabled={savingTask}>
              {savingTask ? 'Saving...' : editingTask ? 'Save Changes' : 'Create Task'}
            </Button>
          </div>
        </form>
      </Dialog>

      <ConfirmDialog
        open={Boolean(confirmDeleteTask)}
        title="Delete this task?"
        description={`"${confirmDeleteTask?.title ?? ''}" will be permanently removed from this device. This cannot be undone.`}
        confirmLabel="Delete task"
        onConfirm={() => {
          const task = confirmDeleteTask;
          setConfirmDeleteTask(null);
          if (task) void deleteTask(task.id, true);
        }}
        onCancel={() => setConfirmDeleteTask(null)}
      />

      {/* AI Daily Plan Generator Modal */}
      <Dialog
        open={aiModalOpen}
        onClose={() => setAiModalOpen(false)}
        title="AI Daily Plan Assistant"
        description="Paste rough tasks or priorities. Review and edit every AI suggestion before saving."
        maxWidthClass="max-w-2xl"
      >
        <div className="space-y-4">
          <TextArea
            label="What needs attention today?"
            rows={3}
            placeholder="e.g., Finish quarterly outline, reply to client notes, 20 min walk, read chapter 4..."
            value={aiBrainDump}
            onChange={(e) => setAiBrainDump(e.target.value)}
          />
          <Button onClick={handleGenerateAIPlan} disabled={aiLoading}>
            <Sparkles className="w-4 h-4" />
            {aiLoading ? 'Organizing Schedule...' : 'Generate Draft Plan'}
          </Button>

          {aiError && <ErrorState message={aiError} onRetry={handleGenerateAIPlan} />}

          {aiDraft && (
            <div className="space-y-4 pt-3 border-t border-[var(--border-subtle)]">
              <MarkdownView content={aiDraft.summary} />
              {aiDraft.conflictsOrNotes.length > 0 && (
                <div className="p-3 chamfer-xs bg-[var(--state-warning-soft)] border border-[var(--state-warning)]/40 text-xs text-[var(--ink-primary)] space-y-1">
                  <p className="font-semibold">Scheduling Notes:</p>
                  {aiDraft.conflictsOrNotes.map((c, idx) => (
                    <p key={idx}>• <InlineMarkdown content={c} /></p>
                  ))}
                </div>
              )}
              <div className="space-y-2">
                {aiDraft.suggestedTasks.map((t, idx) => (
                  <label
                    key={idx}
                    className="flex items-start gap-3 p-3 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-canvas)] cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={t.selected}
                      onChange={() =>
                        setAiDraft({
                          ...aiDraft,
                          suggestedTasks: aiDraft.suggestedTasks.map((item, i) =>
                            i === idx ? { ...item, selected: !item.selected } : item,
                          ),
                        })
                      }
                      className="mt-1 h-4 w-4 accent-[var(--accent-primary)]"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-[var(--ink-primary)]">{t.title}</p>
                      <p className="text-xs font-mono text-[var(--ink-muted)]">
                        {t.block} · {t.priority} · {t.estimatedMinutes}m · {t.category}
                      </p>
                      {t.rationale && <p className="text-xs text-[var(--ink-secondary)] mt-0.5">{t.rationale}</p>}
                    </div>
                  </label>
                ))}
              </div>
              <div className="flex justify-end gap-2">
                <Button variant="ghost" onClick={() => setAiDraft(null)}>
                  Discard
                </Button>
                <Button onClick={handleApproveAIPlan}>Approve & Save Selected Tasks</Button>
              </div>
            </div>
          )}
        </div>
      </Dialog>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* Screen 7: Calendar Page (Day / Week / Month)                               */
/* -------------------------------------------------------------------------- */
export const CalendarPage: React.FC = () => {
  const { data, saveCalendarEvent, deleteCalendarEvent, pushToast } = useApp();
  const [view, setView] = useState<'day' | 'week' | 'month'>('month');
  const [anchorDate, setAnchorDate] = useState(toDateKey());
  const [eventModalOpen, setEventModalOpen] = useState(false);
  const [savingEvent, setSavingEvent] = useState(false);
  const [confirmDeleteEvent, setConfirmDeleteEvent] = useState<CalendarEvent | null>(null);

  const [evTitle, setEvTitle] = useState('');
  const [evDate, setEvDate] = useState(toDateKey());
  const [evStart, setEvStart] = useState('09:00');
  const [evEnd, setEvEnd] = useState('10:00');
  const [evCategory, setEvCategory] = useState('Focus');
  const [evNotes, setEvNotes] = useState('');

  const anchorObj = useMemo(() => {
    const [y, m] = anchorDate.split('-').map(Number);
    return { year: y, monthIndex: (m || 1) - 1 };
  }, [anchorDate]);

  if (!data) return null;

  const monthCells = getMonthGrid(anchorObj.year, anchorObj.monthIndex);
  const weekStart = getStartOfWeek(anchorDate, true);
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));

  const getItemsForDate = (dateKey: string) => ({
    tasks: data.tasks.filter((t) => t.date === dateKey),
    events: data.calendarEvents.filter((e) => e.date === dateKey),
    habitsDone: data.habitLogs.filter((l) => l.date === dateKey && l.completed).length,
    habitsScheduled: data.habits.filter((h) => !h.archived && isHabitScheduledOnDate(h, dateKey)).length,
  });

  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!evTitle.trim()) return;
    setSavingEvent(true);
    try {
      const evt: CalendarEvent = {
        id: `evt-${Date.now()}`,
        title: evTitle.trim(),
        date: evDate,
        startTime: evStart,
        endTime: evEnd,
        category: evCategory,
        notes: evNotes.trim(),
        createdAt: new Date().toISOString(),
      };
      await saveCalendarEvent(evt);
      setEventModalOpen(false);
      setEvTitle('');
      setEvNotes('');
      pushToast({ title: 'Calendar event saved', tone: 'success' });
    } catch (err) {
      pushToast({
        title: 'Could not save calendar event',
        description: err instanceof Error ? err.message : 'Please try again.',
        tone: 'error',
      });
    } finally {
      setSavingEvent(false);
    }
  };

  const shiftAnchor = (dir: -1 | 1) => {
    if (view === 'day') setAnchorDate(addDays(anchorDate, dir));
    else if (view === 'week') setAnchorDate(addDays(anchorDate, dir * 7));
    else {
      const next = new Date(anchorObj.year, anchorObj.monthIndex + dir, 1, 12);
      setAnchorDate(toDateKey(next));
    }
  };

  const monthLabel = new Date(anchorObj.year, anchorObj.monthIndex, 1).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });

  return (
    <div className="space-y-6">
      <PageHeader
        kicker="Unified Schedule"
        title="Calendar"
        subtitle="View planned tasks, habit completions, and personal events together."
        actions={
          <>
            <SegmentedTabs
              active={view}
              onChange={setView}
              items={[
                { id: 'day', label: 'Day' },
                { id: 'week', label: 'Week' },
                { id: 'month', label: 'Month' },
              ]}
            />
            <Button onClick={() => { setEvDate(anchorDate); setEventModalOpen(true); }}>
              <Plus className="w-4 h-4" />
              Add Event
            </Button>
          </>
        }
      />

      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h2 className="font-display text-xl font-semibold text-[var(--ink-primary)]">
          {view === 'day' ? formatDisplayDate(anchorDate) : view === 'week' ? `Week of ${formatShortDate(weekStart)}` : monthLabel}
        </h2>
        <div className="flex items-center gap-1.5">
          <Button size="sm" variant="secondary" onClick={() => shiftAnchor(-1)} aria-label="Previous period">
            <ChevronLeft className="w-4 h-4" />
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setAnchorDate(toDateKey())}>
            Today
          </Button>
          <Button size="sm" variant="secondary" onClick={() => shiftAnchor(1)} aria-label="Next period">
            <ChevronRight className="w-4 h-4" />
          </Button>
        </div>
      </div>

      {view === 'month' && (
        <ChamferPanel chamfer="md" className="overflow-hidden">
          <div className="grid grid-cols-7 border-b border-[var(--border-subtle)] bg-[var(--surface-subtle)] font-mono text-[10px] sm:text-[11px] uppercase tracking-[0.06em] sm:tracking-[0.1em] text-[var(--ink-muted)]">
            {[
              ['M', 'Mon'],
              ['T', 'Tue'],
              ['W', 'Wed'],
              ['T', 'Thu'],
              ['F', 'Fri'],
              ['S', 'Sat'],
              ['S', 'Sun'],
            ].map(([shortDay, fullDay]) => (
              <div key={fullDay} className="px-0.5 sm:px-2 py-2 text-center">
                <span className="sm:hidden" aria-hidden="true">{shortDay}</span>
                <span className="hidden sm:inline">{fullDay}</span>
                <span className="sr-only sm:hidden">{fullDay}</span>
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7 divide-x divide-y divide-[var(--border-subtle)]">
            {monthCells.map((cell) => {
              const info = getItemsForDate(cell.dateKey);
              const isToday = cell.dateKey === toDateKey();
              return (
                <button
                  key={cell.dateKey}
                  type="button"
                  onClick={() => {
                    setAnchorDate(cell.dateKey);
                    setView('day');
                  }}
                  className={`min-w-0 min-h-[60px] sm:min-h-[78px] p-1 sm:p-2 text-left flex flex-col justify-between transition-colors hover:bg-[var(--surface-subtle)] cursor-pointer overflow-hidden ${
                    !cell.inMonth ? 'opacity-40' : ''
                  } ${isToday ? 'bg-[var(--accent-soft)]/50' : ''}`}
                >
                  <span
                    className={`text-[11px] sm:text-xs font-mono tabular-nums inline-flex items-center justify-center w-6 h-6 chamfer-xs ${
                      isToday ? 'bg-[var(--accent-primary)] text-[var(--accent-ink)] font-bold' : 'text-[var(--ink-primary)]'
                    }`}
                  >
                    {Number(cell.dateKey.slice(8))}
                  </span>
                  <div className="space-y-0.5 w-full min-w-0">
                    {info.events.slice(0, 1).map((ev) => (
                      <p key={ev.id} className="text-[10px] sm:text-[11px] truncate text-[var(--accent-strong)] dark:text-[var(--accent-primary)] font-medium">
                        <span className="hidden sm:inline">{ev.startTime} </span>{ev.title}
                      </p>
                    ))}
                    {info.tasks.length > 0 && (
                      <p className="text-[10px] font-mono tabular-nums text-[var(--ink-muted)] truncate">
                        {info.tasks.filter((t) => t.completed).length}/{info.tasks.length}
                        <span className="hidden sm:inline"> tasks</span>
                        <span className="sm:hidden">t</span>
                      </p>
                    )}
                    {info.habitsScheduled > 0 && (
                      <p className="text-[10px] font-mono tabular-nums text-[var(--ink-muted)] truncate">
                        {info.habitsDone}/{info.habitsScheduled}
                        <span className="hidden sm:inline"> habits</span>
                        <span className="sm:hidden">h</span>
                      </p>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </ChamferPanel>
      )}

      {view === 'week' && (
        <div className="grid md:grid-cols-7 gap-3">
          {weekDays.map((day) => {
            const info = getItemsForDate(day);
            const isToday = day === toDateKey();
            return (
              <ChamferPanel
                key={day}
                chamfer="sm"
                accentTop={isToday}
                className={`p-3.5 space-y-3 ${isToday ? 'border-[var(--accent-primary)]' : ''}`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setAnchorDate(day);
                    setView('day');
                  }}
                  className="text-left w-full cursor-pointer"
                >
                  <p className="font-display text-xs font-semibold text-[var(--ink-primary)]">{formatShortDate(day)}</p>
                  <p className="text-[11px] font-mono text-[var(--ink-muted)]">
                    {info.habitsDone}/{info.habitsScheduled} habits
                  </p>
                </button>
                <div className="space-y-1.5">
                  {info.events.map((ev) => (
                    <div key={ev.id} className="text-xs p-2 chamfer-xs bg-[var(--accent-soft)] border border-[var(--accent-primary)]/30 text-[var(--ink-primary)]">
                      <span className="font-mono text-[10px] block text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">{ev.startTime}</span>
                      <span className="font-medium line-clamp-2">{ev.title}</span>
                    </div>
                  ))}
                  {info.tasks.map((t) => (
                    <div key={t.id} className="text-xs text-[var(--ink-secondary)] truncate">
                      {t.completed ? '✓ ' : '○ '}
                      {t.title}
                    </div>
                  ))}
                </div>
              </ChamferPanel>
            );
          })}
        </div>
      )}

      {view === 'day' && (() => {
        const info = getItemsForDate(anchorDate);
        return (
          <div className="grid lg:grid-cols-2 gap-6">
            <ChamferPanel chamfer="md" className="p-6 space-y-4">
              <SectionHeader title="Scheduled Events" subtitle={`${info.events.length} events`} />
              {info.events.length === 0 ? (
                <EmptyState
                  title="No events on this day"
                  description="Add time-blocked commitments or review checkpoints."
                  action={
                    <Button size="sm" onClick={() => { setEvDate(anchorDate); setEventModalOpen(true); }}>
                      Add Event
                    </Button>
                  }
                />
              ) : (
                <ul className="divide-y divide-[var(--border-subtle)]">
                  {info.events.map((ev) => (
                    <li key={ev.id} className="py-3 flex items-start justify-between gap-3">
                      <div>
                        <p className="text-sm font-semibold text-[var(--ink-primary)]">{ev.title}</p>
                        <p className="text-xs font-mono text-[var(--ink-muted)]">
                          {ev.startTime} – {ev.endTime} · {ev.category}
                        </p>
                        {ev.notes && <p className="text-xs text-[var(--ink-secondary)] mt-1">{ev.notes}</p>}
                      </div>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteEvent(ev)}
                        aria-label={`Delete event ${ev.title}`}
                        className="p-1.5 text-[var(--ink-muted)] hover:text-[var(--state-danger)] cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </ChamferPanel>

            <ChamferPanel chamfer="md" className="p-6 space-y-4">
              <SectionHeader
                title="Tasks & Habits"
                subtitle={`${info.tasks.length} tasks · ${info.habitsDone}/${info.habitsScheduled} habits done`}
              />
              {info.tasks.length === 0 ? (
                <p className="text-sm text-[var(--ink-muted)]">No tasks scheduled for {formatShortDate(anchorDate)}.</p>
              ) : (
                <ul className="space-y-2">
                  {info.tasks.map((t) => (
                    <li key={t.id} className="text-sm flex items-center justify-between py-2 border-b border-[var(--border-subtle)]">
                      <span className={t.completed ? 'line-through text-[var(--ink-muted)]' : 'text-[var(--ink-primary)]'}>
                        {t.title}
                      </span>
                      <span className="text-xs font-mono text-[var(--ink-muted)]">{t.block} · {t.estimatedMinutes}m</span>
                    </li>
                  ))}
                </ul>
              )}
            </ChamferPanel>
          </div>
        );
      })()}

      <Dialog open={eventModalOpen} onClose={() => setEventModalOpen(false)} title="New Calendar Event">
        <form onSubmit={handleCreateEvent} className="space-y-4">
          <Input label="Event title" value={evTitle} onChange={(e) => setEvTitle(e.target.value)} required />
          <div className="grid sm:grid-cols-3 gap-3">
            <Input label="Date" type="date" value={evDate} onChange={(e) => setEvDate(e.target.value)} required />
            <Input label="Start" type="time" value={evStart} onChange={(e) => setEvStart(e.target.value)} />
            <Input label="End" type="time" value={evEnd} onChange={(e) => setEvEnd(e.target.value)} />
          </div>
          <Input label="Category" value={evCategory} onChange={(e) => setEvCategory(e.target.value)} />
          <TextArea label="Notes" rows={2} value={evNotes} onChange={(e) => setEvNotes(e.target.value)} />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setEventModalOpen(false)} disabled={savingEvent}>Cancel</Button>
            <Button type="submit" disabled={savingEvent}>{savingEvent ? 'Saving...' : 'Save Event'}</Button>
          </div>
        </form>
      </Dialog>

      <ConfirmDialog
        open={Boolean(confirmDeleteEvent)}
        title="Delete this event?"
        description={`"${confirmDeleteEvent?.title ?? ''}" will be permanently removed from this device. This cannot be undone.`}
        confirmLabel="Delete event"
        onConfirm={() => {
          const event = confirmDeleteEvent;
          setConfirmDeleteEvent(null);
          if (event) void deleteCalendarEvent(event.id, true);
        }}
        onCancel={() => setConfirmDeleteEvent(null)}
      />
    </div>
  );
};
