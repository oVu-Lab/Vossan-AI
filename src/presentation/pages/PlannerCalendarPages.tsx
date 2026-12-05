import React, { useCallback, useMemo, useState } from 'react';
import {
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
import { useRegisterContextualUtility } from '../context/ContextualUtilityContext';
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

  const todayKey = xpSummary.activeDayId || toDateKey();

  const openNewTask = useCallback((defaultBlock: DayBlock = 'morning') => {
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
  }, []);

  const plannerUtilityConfig = useMemo(
    () =>
      data
        ? {
            id: 'planner',
            title: 'Planner Tools',
            subtitle: selectedDate === todayKey ? 'Today' : formatShortDate(selectedDate),
            groups: [
              {
                id: 'planner-actions',
                items: [
                  {
                    id: 'planner-new-task',
                    kind: 'action' as const,
                    label: 'Add Task',
                    icon: 'plus' as const,
                    emphasis: 'primary' as const,
                    onSelect: () => openNewTask('morning'),
                  },
                  {
                    id: 'planner-ai-plan',
                    kind: 'action' as const,
                    label: 'AI Daily Plan',
                    icon: 'sparkles' as const,
                    onSelect: () => setAiModalOpen(true),
                  },
                ],
              },
              {
                id: 'planner-date',
                title: 'Date',
                layout: 'chips' as const,
                items: [
                  {
                    id: 'planner-prev',
                    kind: 'action' as const,
                    label: 'Prev',
                    onSelect: () => setSelectedDate(addDays(selectedDate, -1)),
                  },
                  {
                    id: 'planner-today',
                    kind: 'action' as const,
                    label: 'Today',
                    active: selectedDate === todayKey,
                    onSelect: () => setSelectedDate(todayKey),
                  },
                  {
                    id: 'planner-next',
                    kind: 'action' as const,
                    label: 'Next',
                    onSelect: () => setSelectedDate(addDays(selectedDate, 1)),
                  },
                ],
              },
              {
                id: 'planner-related',
                title: 'Switch View',
                items: [
                  {
                    id: 'planner-calendar',
                    kind: 'link' as const,
                    label: 'Calendar',
                    icon: 'calendar' as const,
                    to: '/calendar',
                  },
                  {
                    id: 'planner-focus',
                    kind: 'link' as const,
                    label: 'Focus Timer',
                    icon: 'timer' as const,
                    to: '/focus',
                  },
                ],
              },
            ],
          }
        : null,
    [data, selectedDate, todayKey, openNewTask],
  );
  useRegisterContextualUtility(plannerUtilityConfig);

  if (!data) return null;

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

  async function handleMoveOverdueToToday(task: Task) {
    await saveTask({
      ...task,
      date: todayKey,
      updatedAt: new Date().toISOString(),
    });
    setSelectedDate(todayKey);
    pushToast({ title: `Moved "${task.title}" to today`, tone: 'info' });
  }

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

  async function handleSaveReflection(e: React.FormEvent) {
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
  }

  return (
    <div className="space-y-2.5">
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
                className="px-1.5 text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer min-h-[34px] sm:min-h-[26px]"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setSelectedDate(todayKey)}
                className="px-2 text-[11px] font-mono uppercase tracking-[0.08em] text-[var(--ink-primary)] cursor-pointer min-h-[34px] sm:min-h-[26px]"
              >
                Today
              </button>
              <button
                type="button"
                aria-label="Next day"
                onClick={() => setSelectedDate(addDays(selectedDate, 1))}
                className="px-1.5 text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer min-h-[34px] sm:min-h-[26px]"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <Button size="sm" variant="secondary" onClick={() => setAiModalOpen(true)}>
              <Sparkles className="w-3.5 h-3.5" />
              AI Plan
            </Button>
            <Button size="sm" onClick={() => openNewTask('morning')}>
              <Plus className="w-3.5 h-3.5" />
              Add Task
            </Button>
          </>
        }
      />

      {/* Unified Compact Telemetry & Dual-Balance XP Strip */}
      <ChamferPanel chamfer="md" accentTop className="p-2.5 space-y-2" data-testid="planner-summary-panel">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <div className="flex items-center gap-4 flex-wrap">
            <div className="flex items-center gap-2">
              <ProgressRing percent={pct} size={34} strokeWidth={3.5} />
              <div>
                <p className="font-mono text-[9.5px] tracking-[0.11em] uppercase text-[var(--ink-muted)]">Tasks</p>
                <p className="font-display text-sm font-bold tabular-nums leading-tight">
                  {completedCount}/{dayTasks.length}
                </p>
              </div>
            </div>
            <div className="border-l border-[var(--border-subtle)] pl-3">
              <p className="font-mono text-[9.5px] tracking-[0.11em] uppercase text-[var(--ink-muted)]">Workload</p>
              <p className="font-display text-sm font-bold tabular-nums leading-tight">
                {Math.floor(totalMinutes / 60)}h {totalMinutes % 60}m
              </p>
            </div>
            <div className="border-l border-[var(--border-subtle)] pl-3">
              <p className="font-mono text-[9.5px] tracking-[0.11em] uppercase text-[var(--ink-muted)]">Habits</p>
              <p className="font-display text-sm font-bold tabular-nums leading-tight">
                {data.habits.filter((h) => !h.archived && isHabitScheduledOnDate(h, selectedDate)).length} due
              </p>
            </div>
          </div>

          <div
            className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5 font-mono text-[11px] tabular-nums"
            data-testid="planner-xp-strip"
          >
            <span>
              <span className="text-[9.5px] uppercase text-[var(--ink-muted)] mr-1">XP</span>
              <strong className="text-[var(--ink-primary)]" data-testid="planner-displayed-xp">
                {xpSummary.displayedXp} XP
              </strong>
            </span>
            <span>
              <span className="text-[9.5px] uppercase text-[var(--ink-muted)] mr-1">Perm</span>
              <strong className="text-[var(--accent-strong)] dark:text-[var(--accent-primary)]" data-testid="planner-permanent-xp">
                {xpSummary.committedXp} XP
              </strong>
            </span>
            <span>
              <span className="text-[9.5px] uppercase text-[var(--ink-muted)] mr-1">Pend</span>
              <strong className="text-[var(--highlight-primary)]" data-testid="planner-pending-xp">
                +{xpSummary.pendingXp} XP
              </strong>
            </span>
            <div className="hidden xl:flex items-center gap-1.5 w-[132px]">
              <span className="text-[9.5px] uppercase text-[var(--ink-muted)] shrink-0">
                LV {xpSummary.permanentLevel.level}
                {xpSummary.hasProvisionalLevelPreview ? `→${xpSummary.provisionalLevel.level}` : ''}
              </span>
              <div className="flex-1">
                <DualXpGauge
                  committedPercent={xpSummary.permanentLevel.progressPercent}
                  pendingPercent={xpSummary.pendingBarPercent}
                  segments={10}
                  height={4}
                  label="Experience balance"
                />
              </div>
            </div>

            {xpSummary.activeDayClosed ? (
              <span
                data-testid="planner-day-settled-status"
                className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--signal-emerald)]"
              >
                <Lock className="w-3 h-3" />
                Settled ({todayKey})
              </span>
            ) : (
              <Button
                size="sm"
                variant="secondary"
                disabled={closingDay}
                onClick={handleCloseDay}
                data-testid="planner-close-day-btn"
              >
                <CheckCircle2 className="w-3 h-3" />
                {closingDay ? 'Settling...' : 'Close Day & Commit XP'}
              </Button>
            )}
          </div>
        </div>
        <SegmentedGauge percent={pct} segments={20} height={4} label={`Daily planner completion ${pct}%`} />
      </ChamferPanel>

      {/* Morning / Afternoon / Evening Columns */}
      <div className="grid lg:grid-cols-3 gap-2.5 items-stretch">
        {BLOCKS.map((blk) => {
          const items = dayTasks.filter((t) => t.block === blk.id);
          const blockMins = items.reduce((sum, t) => sum + t.estimatedMinutes, 0);
          return (
            <ChamferPanel
              key={blk.id}
              chamfer="md"
              accentTop
              accentColor={blk.accent}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => handleDropOnBlock(blk.id)}
              className="p-2.5 flex flex-col"
            >
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--border-subtle)]">
                <div className="flex items-baseline gap-2 min-w-0">
                  <h2 className="font-display text-xs sm:text-sm font-semibold text-[var(--ink-primary)] truncate">
                    {blk.label}
                  </h2>
                  <span className="font-mono text-[10px] tabular-nums text-[var(--ink-muted)] shrink-0">
                    {items.length} · {blockMins}m
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => openNewTask(blk.id)}
                  aria-label={`Add task to ${blk.label}`}
                  className="min-h-[30px] min-w-[30px] sm:min-h-[24px] sm:min-w-[24px] flex items-center justify-center chamfer-xs border border-[var(--border-subtle)] text-[var(--ink-muted)] hover:border-[var(--accent-primary)] hover:text-[var(--ink-primary)] cursor-pointer transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="pt-2 space-y-1.5 flex-1 min-h-[156px] max-h-[280px] overflow-y-auto overscroll-contain flex flex-col">
                {items.length === 0 ? (
                  <div className="flex-1 flex flex-col items-center justify-center gap-2 chamfer-xs border border-dashed border-[var(--border-subtle)] bg-[var(--surface-canvas)]/50 px-3 py-4 text-center">
                    <p className="text-[11px] text-[var(--ink-muted)]">
                      Drop a task here or schedule a block
                    </p>
                    <Button size="sm" variant="ghost" onClick={() => openNewTask(blk.id)}>
                      <Plus className="w-3 h-3" />
                      Add {blk.label} Task
                    </Button>
                  </div>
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
                      className="relative group px-2 py-1.5 pl-3 chamfer-xs bg-[var(--surface-canvas)] border border-[var(--border-subtle)] hud-interactive transition-colors"
                    >
                      <span
                        aria-hidden="true"
                        className="absolute left-0 top-1 bottom-1 w-[2.5px]"
                        style={{
                          backgroundColor: task.completed ? 'var(--signal-emerald)' : PRIORITY_STRIPE[task.priority],
                        }}
                      />
                      <div className="flex items-start gap-1.5">
                        <GripVertical className="w-3.5 h-3.5 text-[var(--ink-muted)] mt-0.5 shrink-0 cursor-grab" aria-hidden="true" />
                        <button
                          type="button"
                          onClick={() => toggleTask(task)}
                          aria-label={`${task.completed ? 'Undo' : 'Complete'} ${task.title}`}
                          className="mt-0.5 shrink-0 cursor-pointer"
                        >
                          {task.completed ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-[var(--signal-emerald)]" />
                          ) : (
                            <Circle className="w-3.5 h-3.5 text-[var(--ink-muted)]" />
                          )}
                        </button>
                        <div className="min-w-0 flex-1">
                          <button
                            type="button"
                            onClick={() => openEditTask(task)}
                            className={`text-left text-xs font-medium block w-full cursor-pointer leading-snug ${
                              task.completed ? 'line-through text-[var(--ink-muted)]' : 'text-[var(--ink-primary)]'
                            }`}
                          >
                            {task.title}
                          </button>
                          <p className="text-[10px] font-mono text-[var(--ink-muted)] mt-0.5">
                            {task.priority} · {task.category} · <span className="tabular-nums">{task.estimatedMinutes}m</span>
                            {task.recurrence !== 'none' ? ` · ${task.recurrence}` : ''}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteTask(task)}
                          aria-label={`Delete task ${task.title}`}
                          className="p-0.5 text-[var(--ink-muted)] hover:text-[var(--state-danger)] cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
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

      {/* Bottom 12-Col Deck: Daily Reflection (7 cols) + Overdue Triage & Due Habits (5 cols) */}
      {(() => {
        const overdueTasks = data.tasks.filter((t) => !t.completed && t.date < todayKey);
        const dayReflections = data.reflections.filter((r) => r.date === selectedDate);
        const scheduledHabits = data.habits.filter(
          (h) => !h.archived && isHabitScheduledOnDate(h, selectedDate),
        );
        return (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-stretch">
            <ChamferPanel chamfer="md" className="lg:col-span-7 p-3.5 flex flex-col justify-between gap-2.5 min-w-0">
              <SectionHeader
                title="Daily Reflection & Energy Check-In"
                subtitle={
                  dayReflections.length > 0
                    ? `${dayReflections.length} saved for ${formatShortDate(selectedDate)}`
                    : `Capture wins & energy for ${formatShortDate(selectedDate)}`
                }
              />
              <form onSubmit={handleSaveReflection} className="space-y-2">
                <div className="grid sm:grid-cols-2 gap-2">
                  <Input
                    aria-label="What stood out today?"
                    placeholder="What stood out today?"
                    value={reflContent}
                    onChange={(e) => setReflContent(e.target.value)}
                  />
                  <Input
                    aria-label="One win or gratitude"
                    placeholder="One win or gratitude..."
                    value={reflWin}
                    onChange={(e) => setReflWin(e.target.value)}
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="w-40">
                    <Select
                      aria-label="Energy level"
                      value={String(reflEnergy)}
                      onChange={(e) => setReflEnergy(Number(e.target.value) as 1 | 2 | 3 | 4 | 5)}
                      options={[
                        { value: '1', label: 'Energy 1/5' },
                        { value: '2', label: 'Energy 2/5' },
                        { value: '3', label: 'Energy 3/5' },
                        { value: '4', label: 'Energy 4/5' },
                        { value: '5', label: 'Energy 5/5' },
                      ]}
                    />
                  </div>
                  <Button
                    size="sm"
                    type="submit"
                    disabled={!reflContent.trim() || savingReflection}
                  >
                    {savingReflection ? 'Saving...' : 'Save Reflection'}
                  </Button>
                </div>
              </form>

              {dayReflections.length > 0 && (
                <div className="space-y-1.5 pt-2 border-t border-[var(--border-subtle)]">
                  {dayReflections.slice(0, 4).map((reflection) => (
                    <div
                      key={reflection.id}
                      className="chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-canvas)] px-2.5 py-2 space-y-0.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs text-[var(--ink-primary)] leading-snug">{reflection.content}</p>
                        <span className="shrink-0 font-mono text-[9.5px] tabular-nums text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">
                          Energy {reflection.energyLevel}/5
                        </span>
                      </div>
                      {reflection.gratitudeOrWin && (
                        <p className="text-[11px] text-[var(--ink-muted)]">Win: {reflection.gratitudeOrWin}</p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </ChamferPanel>

            <div className="lg:col-span-5 flex flex-col gap-3 min-w-0">
              {overdueTasks.length > 0 && (
                <ChamferPanel chamfer="md" accentTop accentColor="var(--signal-coral)" className="p-3.5 space-y-2">
                  <SectionHeader
                    title={`Overdue Triage (${overdueTasks.length})`}
                    subtitle="Complete or move to today"
                  />
                  <div className="space-y-1.5 max-h-[180px] overflow-y-auto overscroll-contain">
                    {overdueTasks.slice(0, 6).map((task) => (
                      <div
                        key={task.id}
                        className="flex items-center justify-between gap-2 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-canvas)] px-2.5 py-1.5"
                      >
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          <button
                            type="button"
                            onClick={() => toggleTask(task)}
                            aria-label={`Complete overdue task ${task.title}`}
                            className="shrink-0 cursor-pointer text-[var(--ink-muted)] hover:text-[var(--signal-emerald)]"
                          >
                            <Circle className="h-3.5 w-3.5" />
                          </button>
                          <div className="min-w-0">
                            <p className="truncate text-xs font-medium text-[var(--ink-primary)]">{task.title}</p>
                            <p className="font-mono text-[9.5px] text-[var(--ink-muted)]">
                              {formatShortDate(task.date)} · {task.estimatedMinutes}m
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleMoveOverdueToToday(task)}
                          className="shrink-0 font-mono text-[10px] uppercase tracking-[0.06em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline cursor-pointer"
                        >
                          Move today
                        </button>
                      </div>
                    ))}
                  </div>
                </ChamferPanel>
              )}

              <ChamferPanel chamfer="md" className="p-3.5 flex-1 flex flex-col gap-2">
                <SectionHeader
                  title="Habits Scheduled"
                  subtitle={`${scheduledHabits.length} due on ${formatShortDate(selectedDate)}`}
                />
                {scheduledHabits.length === 0 ? (
                  <div className="flex-1 flex flex-col items-center justify-center text-center chamfer-xs border border-dashed border-[var(--border-subtle)] bg-[var(--surface-canvas)]/50 px-3 py-3">
                    <p className="text-xs text-[var(--ink-muted)] leading-snug">
                      No habits scheduled for {formatShortDate(selectedDate)}. Add routines in the Habit Tracker to pair
                      them with your daily plan.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {scheduledHabits.slice(0, 6).map((habit) => {
                      const done = data.habitLogs.some(
                        (l) => l.habitId === habit.id && l.date === selectedDate && l.completed,
                      );
                      return (
                        <div
                          key={habit.id}
                          className="flex items-center justify-between gap-2 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-canvas)] px-2.5 py-1.5"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-2 h-2 chamfer-xs shrink-0"
                              style={{ backgroundColor: habit.color }}
                              aria-hidden="true"
                            />
                            <span
                              className={`truncate text-xs ${
                                done ? 'line-through text-[var(--ink-muted)]' : 'text-[var(--ink-primary)]'
                              }`}
                            >
                              {habit.name}
                            </span>
                          </div>
                          <span
                            className={`shrink-0 font-mono text-[9.5px] uppercase tracking-[0.06em] ${
                              done ? 'text-[var(--signal-emerald)]' : 'text-[var(--ink-muted)]'
                            }`}
                          >
                            {done ? 'Done' : `${habit.targetValue} ${habit.unit}`}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </ChamferPanel>
            </div>
          </div>
        );
      })()}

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

  const calendarUtilityConfig = useMemo(
    () =>
      data
        ? {
            id: 'calendar',
            title: 'Schedule',
            subtitle: `${view.toUpperCase()} view`,
            groups: [
              {
                id: 'cal-actions',
                items: [
                  {
                    id: 'cal-new-event',
                    kind: 'action' as const,
                    label: 'New Event',
                    icon: 'plus' as const,
                    emphasis: 'primary' as const,
                    onSelect: () => {
                      setEvDate(anchorDate);
                      setEventModalOpen(true);
                    },
                  },
                  {
                    id: 'cal-today',
                    kind: 'action' as const,
                    label: 'Jump to Today',
                    icon: 'calendar' as const,
                    onSelect: () => setAnchorDate(toDateKey()),
                  },
                ],
              },
              {
                id: 'cal-view',
                title: 'View Mode',
                layout: 'chips' as const,
                items: (
                  [
                    ['day', 'Day'],
                    ['week', 'Week'],
                    ['month', 'Month'],
                  ] as const
                ).map(([id, label]) => ({
                  id: `cal-view-${id}`,
                  kind: 'action' as const,
                  label,
                  active: view === id,
                  onSelect: () => setView(id),
                })),
              },
              {
                id: 'cal-related',
                title: 'Related',
                items: [
                  {
                    id: 'cal-planner',
                    kind: 'link' as const,
                    label: 'Daily Planner',
                    icon: 'checkSquare' as const,
                    to: '/planner',
                  },
                  {
                    id: 'cal-focus',
                    kind: 'link' as const,
                    label: 'Focus Timer',
                    icon: 'timer' as const,
                    to: '/focus',
                  },
                ],
              },
            ],
          }
        : null,
    [data, view, anchorDate],
  );
  useRegisterContextualUtility(calendarUtilityConfig);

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
    <div className="space-y-2.5">
      <PageHeader
        kicker="Unified Schedule"
        title={
          view === 'day'
            ? formatDisplayDate(anchorDate)
            : view === 'week'
              ? `Week of ${formatShortDate(weekStart)}`
              : monthLabel
        }
        actions={
          <>
            <SegmentedTabs<'day' | 'week' | 'month'>
              ariaLabel="Calendar view mode"
              active={view}
              onChange={setView}
              items={[
                { id: 'day', label: 'Day' },
                { id: 'week', label: 'Week' },
                { id: 'month', label: 'Month' },
              ]}
            />
            <div className="inline-flex items-center chamfer-sm border border-[var(--border-strong)] bg-[var(--surface-elevated)]">
              <button
                type="button"
                aria-label="Previous period"
                onClick={() => shiftAnchor(-1)}
                className="px-1.5 text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer min-h-[34px] sm:min-h-[26px]"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setAnchorDate(toDateKey())}
                className="px-2 text-[11px] font-mono uppercase tracking-[0.08em] text-[var(--ink-primary)] cursor-pointer min-h-[34px] sm:min-h-[26px]"
              >
                Today
              </button>
              <button
                type="button"
                aria-label="Next period"
                onClick={() => shiftAnchor(1)}
                className="px-1.5 text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer min-h-[34px] sm:min-h-[26px]"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <Button size="sm" onClick={() => { setEvDate(anchorDate); setEventModalOpen(true); }}>
              <Plus className="w-3.5 h-3.5" />
              Event
            </Button>
          </>
        }
      />

      {view === 'month' && (() => {
        const snapshot = getItemsForDate(anchorDate);
        return (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-stretch">
            <ChamferPanel chamfer="md" className="lg:col-span-9 overflow-hidden flex flex-col">
          <div className="grid grid-cols-7 border-b border-[var(--border-subtle)] bg-[var(--surface-subtle)] font-mono text-[9.5px] sm:text-[10px] uppercase tracking-[0.06em] sm:tracking-[0.1em] text-[var(--ink-muted)]">
            {[
              ['M', 'Mon'],
              ['T', 'Tue'],
              ['W', 'Wed'],
              ['T', 'Thu'],
              ['F', 'Fri'],
              ['S', 'Sat'],
              ['S', 'Sun'],
            ].map(([shortDay, fullDay]) => (
              <div key={fullDay} className="px-0.5 sm:px-2 py-1 text-center">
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
                  className={`min-w-0 min-h-[52px] sm:min-h-[60px] xl:min-h-[68px] p-1 sm:p-1.5 text-left flex flex-col justify-between transition-colors hover:bg-[var(--surface-subtle)] cursor-pointer overflow-hidden ${
                    !cell.inMonth ? 'opacity-40' : ''
                  } ${isToday ? 'bg-[var(--accent-soft)]/50' : ''}`}
                >
                  <span
                    className={`text-[10.5px] sm:text-[11px] font-mono tabular-nums inline-flex items-center justify-center w-5 h-5 chamfer-xs ${
                      isToday ? 'bg-[var(--accent-primary)] text-[var(--accent-ink)] font-bold' : 'text-[var(--ink-primary)]'
                    }`}
                  >
                    {Number(cell.dateKey.slice(8))}
                  </span>
                  <div className="space-y-0.5 w-full min-w-0">
                    {info.events.slice(0, 1).map((ev) => (
                      <p key={ev.id} className="text-[9.5px] sm:text-[10px] truncate text-[var(--accent-strong)] dark:text-[var(--accent-primary)] font-medium">
                        <span className="hidden sm:inline">{ev.startTime} </span>{ev.title}
                      </p>
                    ))}
                    {(info.tasks.length > 0 || info.habitsScheduled > 0) && (
                      <p className="text-[9.5px] font-mono tabular-nums text-[var(--ink-muted)] truncate">
                        {info.tasks.length > 0 ? `${info.tasks.filter((t) => t.completed).length}/${info.tasks.length}t` : ''}
                        {info.tasks.length > 0 && info.habitsScheduled > 0 ? ' · ' : ''}
                        {info.habitsScheduled > 0 ? `${info.habitsDone}/${info.habitsScheduled}h` : ''}
                      </p>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
            </ChamferPanel>

            {/* Right 3-Col Selected Day Snapshot (promoted from left utility bar) */}
            <ChamferPanel as="aside" chamfer="md" accentTop className="lg:col-span-3 p-3.5 flex flex-col justify-between gap-3 min-w-0">
              <div className="space-y-3">
              <SectionHeader
                title="Day Snapshot"
                subtitle={formatShortDate(anchorDate)}
              />
              <div className="grid grid-cols-3 gap-1.5">
                {[
                  ['Events', String(snapshot.events.length)],
                  ['Tasks', `${snapshot.tasks.filter((t) => t.completed).length}/${snapshot.tasks.length}`],
                  ['Habits', `${snapshot.habitsDone}/${snapshot.habitsScheduled}`],
                ].map(([label, value]) => (
                  <div
                    key={label}
                    className="min-w-0 overflow-hidden chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-canvas)] px-1.5 py-1.5 text-center"
                  >
                    <p className="truncate font-mono text-[8.5px] uppercase tracking-[0.05em] text-[var(--ink-muted)]">
                      {label}
                    </p>
                    <p className="truncate font-mono text-xs font-semibold tabular-nums text-[var(--ink-primary)] mt-0.5">
                      {value}
                    </p>
                  </div>
                ))}
              </div>
              <div className="space-y-1.5 pt-2 border-t border-[var(--border-subtle)]">
                <p className="font-mono text-[9px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                  Scheduled Items
                </p>
                {snapshot.events.length === 0 && snapshot.tasks.length === 0 ? (
                  <p className="text-xs text-[var(--ink-muted)] leading-snug">
                    No events or tasks on {formatShortDate(anchorDate)}. Click any date to open its day agenda.
                  </p>
                ) : (
                  <div className="space-y-1">
                    {snapshot.events.slice(0, 4).map((ev) => (
                      <div
                        key={ev.id}
                        className="flex items-center justify-between gap-2 chamfer-xs border border-[var(--border-subtle)] bg-[var(--accent-soft)]/50 px-2 py-1"
                      >
                        <span className="min-w-0 truncate text-xs font-medium text-[var(--ink-primary)]">
                          {ev.title}
                        </span>
                        <span className="shrink-0 font-mono text-[9.5px] text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">
                          {ev.startTime}
                        </span>
                      </div>
                    ))}
                    {snapshot.tasks.slice(0, 4).map((task) => (
                      <div
                        key={task.id}
                        className="flex items-center justify-between gap-2 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-canvas)] px-2 py-1"
                      >
                        <span
                          className={`min-w-0 truncate text-xs ${
                            task.completed ? 'line-through text-[var(--ink-muted)]' : 'text-[var(--ink-primary)]'
                          }`}
                        >
                          {task.title}
                        </span>
                        <span className="shrink-0 font-mono text-[9px] text-[var(--ink-muted)]">
                          {task.estimatedMinutes}m
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              </div>
              <Button
                size="sm"
                variant="secondary"
                className="w-full"
                onClick={() => {
                  setEvDate(anchorDate);
                  setEventModalOpen(true);
                }}
              >
                <Plus className="w-3.5 h-3.5" />
                Add Event for {formatShortDate(anchorDate)}
              </Button>
            </ChamferPanel>
          </div>
        );
      })()}

      {view === 'week' && (
        <div className="grid md:grid-cols-7 gap-2 items-stretch">
          {weekDays.map((day) => {
            const info = getItemsForDate(day);
            const isToday = day === toDateKey();
            const isEmpty = info.events.length === 0 && info.tasks.length === 0;
            return (
              <ChamferPanel
                key={day}
                chamfer="sm"
                accentTop={isToday}
                className={`p-2.5 min-h-[240px] flex flex-col justify-between gap-2 ${isToday ? 'border-[var(--accent-primary)]' : ''}`}
              >
                <div className="space-y-2 flex-1 flex flex-col">
                  <button
                    type="button"
                    onClick={() => {
                      setAnchorDate(day);
                      setView('day');
                    }}
                    className="text-left w-full cursor-pointer pb-1.5 border-b border-[var(--border-subtle)]"
                  >
                    <p className="font-display text-xs font-semibold text-[var(--ink-primary)]">{formatShortDate(day)}</p>
                    <p className="text-[10px] font-mono text-[var(--ink-muted)]">
                      {info.habitsDone}/{info.habitsScheduled} habits
                    </p>
                  </button>
                  {isEmpty ? (
                    <div className="flex-1 flex items-center justify-center text-center chamfer-xs border border-dashed border-[var(--border-subtle)] bg-[var(--surface-canvas)]/40 px-1.5 py-3">
                      <span className="font-mono text-[9.5px] text-[var(--ink-muted)]">Open day</span>
                    </div>
                  ) : (
                    <div className="space-y-1">
                      {info.events.map((ev) => (
                        <div key={ev.id} className="text-[11px] p-1.5 chamfer-xs bg-[var(--accent-soft)] border border-[var(--accent-primary)]/30 text-[var(--ink-primary)]">
                          <span className="font-mono text-[9.5px] block text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">{ev.startTime}</span>
                          <span className="font-medium line-clamp-2">{ev.title}</span>
                        </div>
                      ))}
                      {info.tasks.map((t) => (
                        <div key={t.id} className="text-[11px] text-[var(--ink-secondary)] truncate">
                          {t.completed ? '✓ ' : '○ '}
                          {t.title}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setEvDate(day);
                    setEventModalOpen(true);
                  }}
                  className="w-full py-1 chamfer-xs border border-[var(--border-subtle)] font-mono text-[9.5px] uppercase tracking-[0.06em] text-[var(--ink-muted)] hover:border-[var(--accent-primary)] hover:text-[var(--ink-primary)] cursor-pointer transition-colors"
                >
                  + Event
                </button>
              </ChamferPanel>
            );
          })}
        </div>
      )}

      {view === 'day' && (() => {
        const info = getItemsForDate(anchorDate);
        return (
          <div className="grid lg:grid-cols-2 gap-3 items-stretch">
            <ChamferPanel chamfer="md" accentTop className="p-3.5 min-h-[240px] flex flex-col gap-2.5">
              <SectionHeader title="Scheduled Events" subtitle={`${info.events.length} events`} />
              {info.events.length === 0 ? (
                <EmptyState
                  compact
                  className="flex-1"
                  title="No events on this day"
                  description="Add time-blocked commitments or checkpoints."
                  action={
                    <Button size="sm" onClick={() => { setEvDate(anchorDate); setEventModalOpen(true); }}>
                      Add Event
                    </Button>
                  }
                />
              ) : (
                <ul className="divide-y divide-[var(--border-subtle)]">
                  {info.events.map((ev) => (
                    <li key={ev.id} className="py-2 flex items-start justify-between gap-2.5">
                      <div>
                        <p className="text-xs sm:text-sm font-semibold text-[var(--ink-primary)]">{ev.title}</p>
                        <p className="text-[11px] font-mono text-[var(--ink-muted)]">
                          {ev.startTime} – {ev.endTime} · {ev.category}
                        </p>
                        {ev.notes && <p className="text-xs text-[var(--ink-secondary)] mt-0.5">{ev.notes}</p>}
                      </div>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteEvent(ev)}
                        aria-label={`Delete event ${ev.title}`}
                        className="p-1 text-[var(--ink-muted)] hover:text-[var(--state-danger)] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </ChamferPanel>

            <ChamferPanel chamfer="md" accentTop accentColor="var(--signal-emerald)" className="p-3.5 min-h-[240px] flex flex-col gap-2.5">
              <SectionHeader
                title="Tasks & Habits"
                subtitle={`${info.tasks.length} tasks · ${info.habitsDone}/${info.habitsScheduled} habits done`}
              />
              {info.tasks.length === 0 ? (
                <EmptyState
                  compact
                  className="flex-1"
                  title={`No tasks on ${formatShortDate(anchorDate)}`}
                  description="Tasks scheduled in Daily Planner and habits due on this date appear together here."
                />
              ) : (
                <ul className="space-y-1">
                  {info.tasks.map((t) => (
                    <li key={t.id} className="text-xs flex items-center justify-between py-1.5 border-b border-[var(--border-subtle)] last:border-0">
                      <span className={t.completed ? 'line-through text-[var(--ink-muted)]' : 'text-[var(--ink-primary)]'}>
                        {t.title}
                      </span>
                      <span className="text-[10.5px] font-mono text-[var(--ink-muted)]">{t.block} · {t.estimatedMinutes}m</span>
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
