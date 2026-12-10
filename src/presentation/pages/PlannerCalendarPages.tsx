import React, { useCallback, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  Clock,
  Crosshair,
  GripVertical,
  Lock,
  Plus,
  FileText,
  Sparkles,
  Trash2,
  X,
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
  SectionHeader,
  SegmentedTabs,
  Select,
  TactileRatingControl,
  TextArea,
} from '../design-system/primitives';
import { ChamferPanel, CommandHeader } from '../design-system/hud';
import { useModalFocus } from '../design-system/modalFocus';
import { emitMechaVfx } from '../design-system/MechaVfxLayer';
import { playInterfaceSound } from '../design-system/sound';

const BLOCKS: Array<{ id: DayBlock; index: string; code: string; label: string; window: string; accent: string }> = [
  { id: 'morning', index: '01', code: 'WIN-01', label: 'Morning', window: '06:00 – 12:00', accent: 'var(--accent-primary)' },
  { id: 'afternoon', index: '02', code: 'WIN-02', label: 'Afternoon', window: '12:00 – 18:00', accent: 'var(--highlight-primary)' },
  { id: 'evening', index: '03', code: 'WIN-03', label: 'Evening', window: '18:00 – 23:00', accent: 'var(--signal-emerald)' },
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
  const [dragOverBlock, setDragOverBlock] = useState<DayBlock | null>(null);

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
  const [bottomTab, setBottomTab] = useState<'reflection' | 'habits' | 'overdue'>('reflection');
  const [debriefOpen, setDebriefOpen] = useState(false);
  const [focusedWindow, setFocusedWindow] = useState<DayBlock>(() => {
    const h = new Date().getHours();
    return h < 12 ? 'morning' : h < 18 ? 'afternoon' : 'evening';
  });
  const [quickDeployTitle, setQuickDeployTitle] = useState('');
  const debriefPanelRef = useRef<HTMLElement>(null);
  const closeDebrief = useCallback(() => setDebriefOpen(false), []);
  useModalFocus(debriefOpen, debriefPanelRef, closeDebrief);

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
    setDragOverBlock(null);
  };

  const handleQuickDeploy = async (
    targetBlock: DayBlock,
    presetTitle?: string,
    presetMinutes = 30,
    presetCategory = 'Focus',
    presetPriority: PriorityLevel = 'medium',
  ) => {
    const finalTitle = (presetTitle ?? quickDeployTitle).trim();
    if (!finalTitle) return;
    const now = new Date().toISOString();
    const blockTasks = dayTasks.filter((t) => t.block === targetBlock);
    await saveTask({
      id: `task-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: finalTitle,
      notes: '',
      date: selectedDate,
      block: targetBlock,
      priority: presetPriority,
      category: presetCategory,
      estimatedMinutes: presetMinutes,
      completed: false,
      recurrence: 'none',
      order: blockTasks.length,
      createdAt: now,
      updatedAt: now,
    });
    if (!presetTitle) setQuickDeployTitle('');
    playInterfaceSound('toggle');
    pushToast({ title: `Deployed to ${targetBlock}`, tone: 'success' });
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

  const scheduledHabits = data.habits.filter(
    (h) => !h.archived && isHabitScheduledOnDate(h, selectedDate),
  );
  const overdueTasks = data.tasks.filter((t) => !t.completed && t.date < todayKey);
  const currentHour = new Date().getHours();
  const activeWindow: DayBlock | null =
    selectedDate === todayKey
      ? currentHour < 12
        ? 'morning'
        : currentHour < 18
          ? 'afternoon'
          : 'evening'
      : null;
  const dayReflections = data.reflections.filter((r) => r.date === selectedDate);

  const SECTOR_TICKS: Record<DayBlock, readonly string[]> = {
    morning: ['06:00', '08:00', '10:00'],
    afternoon: ['12:00', '14:00', '16:00'],
    evening: ['18:00', '20:00', '22:00'],
  };

  return (
    <div className="flex flex-col gap-2.5 lg:h-full lg:min-h-0">
      <CommandHeader
        code="PL-00"
        title="Daily Planner"
        subtitle={formatDisplayDate(selectedDate)}
        telemetryTestId="planner-summary-panel"
        telemetry={[
          {
            label: 'Done',
            value: `${completedCount}/${dayTasks.length}`,
            accentColor: 'var(--accent-primary)',
            active: completedCount > 0,
          },
          {
            label: 'Load',
            value: `${Math.floor(totalMinutes / 60)}h${totalMinutes % 60}m`,
            accentColor: 'var(--signal-teal)',
            active: totalMinutes > 0,
          },
          {
            label: 'Due',
            value: scheduledHabits.length,
            accentColor: 'var(--signal-emerald)',
            active: scheduledHabits.length > 0,
          },
          {
            label: 'XP',
            value: (
              <span className="inline-flex items-baseline gap-1">
                <span data-testid="planner-permanent-xp">{xpSummary.committedXp}</span>
                {xpSummary.pendingXp > 0 && (
                  <span data-testid="planner-pending-xp" className="text-[var(--highlight-primary)]">
                    +{xpSummary.pendingXp}
                  </span>
                )}
              </span>
            ),
            accentColor: 'var(--highlight-primary)',
            active: xpSummary.committedXp > 0 || xpSummary.pendingXp > 0,
          },
        ]}
        actions={
          <>
            <div className="inline-flex items-center chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-subtle)]">
              <button
                type="button"
                aria-label="Previous day"
                onClick={() => setSelectedDate(addDays(selectedDate, -1))}
                className="px-1.5 text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer min-h-[28px]"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setSelectedDate(todayKey)}
                className="px-2 text-[11px] font-medium text-[var(--ink-primary)] cursor-pointer min-h-[28px]"
              >
                Today
              </button>
              <button
                type="button"
                aria-label="Next day"
                onClick={() => setSelectedDate(addDays(selectedDate, 1))}
                className="px-1.5 text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer min-h-[28px]"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setDebriefOpen((open) => !open)}
              aria-expanded={debriefOpen}
              aria-controls="planner-debrief-console"
              data-testid="planner-debrief-toggle"
              className="!min-h-[28px] !py-0.5 !px-2.5 font-mono !text-[10.5px] uppercase tracking-[0.07em]"
            >
              <FileText className="w-3 h-3 text-[var(--accent-primary)]" />
              <span>
                Debrief {reflEnergy}/5
                {overdueTasks.length > 0 ? ` · ${overdueTasks.length}!` : ''}
              </span>
            </Button>
            {xpSummary.activeDayClosed ? (
              <span
                data-testid="planner-day-settled-status"
                className="hidden xl:inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--signal-emerald)]"
              >
                <Lock className="w-3 h-3" />
                Settled
              </span>
            ) : (
              <Button
                size="sm"
                variant="secondary"
                disabled={closingDay}
                onClick={handleCloseDay}
                data-testid="planner-close-day-btn"
                className="hidden sm:inline-flex !min-h-[28px] !py-0.5 !px-2 !text-[10.5px]"
              >
                <CheckCircle2 className="w-3 h-3" />
                {closingDay ? 'Settling...' : 'Close Day'}
              </Button>
            )}
            <Button size="sm" variant="secondary" onClick={() => setAiModalOpen(true)} className="!min-h-[28px] !py-0.5 !px-2.5">
              <Sparkles className="w-3 h-3" />
              AI Plan
            </Button>
            <Button size="sm" onClick={() => openNewTask('morning')} className="!min-h-[28px] !py-0.5 !px-2.5">
              <Plus className="w-3 h-3" />
              Add Task
            </Button>
          </>
        }
      />

      {/* Tactical Flight-Plan Deck: Chrono-Horizon Bar + Asymmetric Active Runway & Manifest Wing */}
      <div className="relative flex flex-col flex-1 min-h-0 gap-3">
        {/* Tactile Mechanical Phase Deck (06:00 — 23:00) */}
        <nav
          aria-label="Flight windows timeline"
          data-testid="planner-chrono-horizon"
          className="vossan-well p-1.5 grid grid-cols-3 gap-2 shrink-0"
        >
          {BLOCKS.map((blk) => {
            const items = dayTasks.filter((t) => t.block === blk.id);
            const doneCount = items.filter((t) => t.completed).length;
            const mins = items.reduce((sum, t) => sum + t.estimatedMinutes, 0);
            const loadPct = totalMinutes > 0 ? Math.min(100, Math.round((mins / totalMinutes) * 100)) : 0;
            const isSelected = focusedWindow === blk.id;
            const isLive = activeWindow === blk.id;
            const isDropTarget = dragOverBlock === blk.id;
            return (
              <button
                key={blk.id}
                type="button"
                data-active={isSelected ? 'true' : 'false'}
                onClick={() => {
                  playInterfaceSound('toggle');
                  setFocusedWindow(blk.id);
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (dragOverBlock !== blk.id) setDragOverBlock(blk.id);
                }}
                onDragLeave={() => {
                  if (dragOverBlock === blk.id) setDragOverBlock(null);
                }}
                onDrop={() => void handleDropOnBlock(blk.id)}
                className={`vossan-switch vossan-interactive text-left px-3.5 py-2.5 cursor-pointer ${
                  isDropTarget ? 'ring-2 ring-[var(--endfield-accent)]' : ''
                }`}
                style={{
                  borderTopWidth: '2.5px',
                  borderTopColor: isSelected ? 'var(--endfield-accent)' : blk.accent,
                }}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      aria-hidden="true"
                      className="h-2 w-2 shrink-0 rounded-[1px]"
                      style={{
                        backgroundColor: isSelected ? 'var(--endfield-accent)' : blk.accent,
                        boxShadow: isSelected ? '0 0 8px var(--endfield-accent)' : undefined,
                        opacity: isSelected ? 1 : 0.6,
                      }}
                    />
                    <span className="hidden sm:inline font-mono text-[9.5px] font-bold uppercase tracking-[0.14em] text-[var(--ink-muted)]">
                      {blk.index}
                    </span>
                    <span className="font-display text-[11px] sm:text-[13px] font-bold uppercase tracking-[0.05em] text-[var(--ink-primary)] truncate">
                      {blk.label}
                    </span>
                  </div>
                  <div className="hidden sm:flex items-center gap-1.5 shrink-0">
                    {isLive && (
                      <span className="endfield-state-tag" data-state="LIVE">
                        LIVE
                      </span>
                    )}
                    <span className="font-mono text-[9.5px] tabular-nums text-[var(--ink-muted)]">
                      {blk.window}
                    </span>
                  </div>
                </div>
                <div className="mt-2 flex items-center justify-between gap-2 font-mono text-[9.5px] tabular-nums text-[var(--ink-secondary)]">
                  <span>{doneCount}/{items.length} SORTIES</span>
                  <span className="font-semibold text-[var(--ink-primary)]">{mins}M</span>
                </div>
                <div className="mt-1.5 h-[3px] w-full bg-[var(--surface-canvas)]/80 overflow-hidden">
                  <div
                    className="h-full transition-all duration-300"
                    style={{
                      width: `${loadPct}%`,
                      backgroundColor: isSelected ? 'var(--endfield-accent)' : blk.accent,
                      boxShadow: loadPct > 0 ? `0 0 8px ${isSelected ? 'var(--endfield-accent)' : blk.accent}` : undefined,
                    }}
                  />
                </div>
              </button>
            );
          })}
        </nav>

        {/* Asymmetric 2-Zone Tactical Sortie Dispatch Stage */}
        <section
          aria-label="Daily timeline runway"
          data-testid="planner-timeline-runway"
          className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-stretch"
        >
          {/* PRIMARY ACTIVE FLIGHT DECK (8 cols) */}
          {(() => {
            const blk = BLOCKS.find((b) => b.id === focusedWindow) ?? BLOCKS[0];
            const items = dayTasks.filter((t) => t.block === blk.id);
            const doneInBlock = items.filter((t) => t.completed).length;
            const blockMins = items.reduce((sum, t) => sum + t.estimatedMinutes, 0);
            const isActiveWindow = activeWindow === blk.id;
            const isDropTarget = dragOverBlock === blk.id;
            const quickPresets =
              blk.id === 'morning'
                ? [
                    { title: 'Deep Focus Core Block', mins: 45, cat: 'Focus', pri: 'high' as PriorityLevel },
                    { title: 'Priority Inbox & Triage', mins: 20, cat: 'Admin', pri: 'medium' as PriorityLevel },
                    { title: 'Hydration & Mobility Prime', mins: 15, cat: 'Health', pri: 'low' as PriorityLevel },
                  ]
                : blk.id === 'afternoon'
                  ? [
                      { title: 'Primary Deliverable Sprint', mins: 50, cat: 'Focus', pri: 'high' as PriorityLevel },
                      { title: 'Midday Reset & Walk', mins: 20, cat: 'Health', pri: 'medium' as PriorityLevel },
                      { title: 'Stakeholder Follow-ups', mins: 25, cat: 'Ops', pri: 'medium' as PriorityLevel },
                    ]
                  : [
                      { title: 'Evening Shutdown & Review', mins: 15, cat: 'Planning', pri: 'medium' as PriorityLevel },
                      { title: 'Deliberate Reading Session', mins: 30, cat: 'Learning', pri: 'low' as PriorityLevel },
                      { title: 'Stage Tomorrow Top 3', mins: 10, cat: 'Planning', pri: 'high' as PriorityLevel },
                    ];

            return (
              <div
                data-testid={`planner-window-${blk.id}`}
                data-active-window={isActiveWindow ? 'true' : undefined}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (dragOverBlock !== blk.id) setDragOverBlock(blk.id);
                }}
                onDragLeave={() => {
                  if (dragOverBlock === blk.id) setDragOverBlock(null);
                }}
                onDrop={() => void handleDropOnBlock(blk.id)}
                className={`vossan-bay-hero lg:col-span-8 relative overflow-hidden flex flex-col min-h-[320px] lg:min-h-0 lg:h-full ${
                  isDropTarget ? 'ring-2 ring-[var(--endfield-accent)]' : ''
                }`}
              >
                <div aria-hidden="true" className="endfield-optical-edge" />

                {/* Active Flight Deck Armored Header */}
                <div className="px-4 sm:px-5 pt-3 pb-2.5 border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2.5 shrink-0">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="vossan-index-tag">
                        {blk.index} // {isActiveWindow ? 'LIVE WINDOW' : 'FLIGHT DECK'}
                      </span>
                      <span className="font-mono text-[10px] tabular-nums text-[var(--ink-muted)]">
                        {blk.window}
                      </span>
                    </div>
                    <h2 className="mt-1 font-display text-xl font-bold uppercase tracking-[0.04em] text-[var(--ink-primary)]">
                      {blk.label} Mission Runway
                    </h2>
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0">
                    <div className="vossan-well px-3 py-1.5 text-right font-mono tabular-nums">
                      <span className="block text-[8.5px] uppercase tracking-[0.14em] text-[var(--ink-muted)] leading-none">
                        ALLOCATION
                      </span>
                      <span className="mt-0.5 block text-[13px] font-bold text-[var(--ink-primary)] leading-none">
                        {doneInBlock}/{items.length} · {blockMins}M
                      </span>
                    </div>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => openNewTask(blk.id)}
                      aria-label={`Add task to ${blk.label}`}
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Full Form
                    </Button>
                  </div>
                </div>

                {/* Recessed Inline Command-Input Trough */}
                <div className="px-4 sm:px-5 py-2 border-b border-[var(--border-subtle)]/70 shrink-0">
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void handleQuickDeploy(blk.id);
                    }}
                    className="vossan-well px-3 py-1.5 flex items-center gap-2.5"
                  >
                    <Crosshair className="w-3.5 h-3.5 text-[var(--endfield-accent)] shrink-0" aria-hidden="true" />
                    <input
                      type="text"
                      value={quickDeployTitle}
                      onChange={(e) => setQuickDeployTitle(e.target.value)}
                      placeholder={`Quick-deploy mission into ${blk.label.toLowerCase()} runway (press Enter)...`}
                      aria-label={`Quick deploy task to ${blk.label}`}
                      className="flex-1 min-w-0 bg-transparent text-xs sm:text-[13px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none"
                    />
                    <Button
                      type="submit"
                      size="sm"
                      variant="secondary"
                      disabled={!quickDeployTitle.trim()}
                      className="!min-h-[28px] !py-0.5 !px-3 shrink-0"
                    >
                      Deploy
                    </Button>
                  </form>
                </div>

                {/* Runway Body: Weighted Quest-Log Entries OR Atmospheric Holographic Standby Bay */}
                {items.length === 0 ? (
                  <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-5 py-3 flex flex-col justify-between gap-2.5">
                    <div className="vossan-well relative overflow-hidden p-3.5 sm:p-4 flex-1 flex flex-col justify-between gap-3">
                      {/* Precision Holographic Standby Readiness Header + Vector Reticle */}
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                        <div className="space-y-1.5 max-w-md">
                          <div className="inline-flex items-center gap-2">
                            <span
                              aria-hidden="true"
                              className="h-2 w-2 rounded-[1px] bg-[var(--endfield-accent)] shadow-[0_0_8px_var(--endfield-accent)]"
                            />
                            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--endfield-accent)]">
                              RUNWAY CLEAR // STANDBY TELEMETRY
                            </p>
                          </div>
                          <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">
                            Lock in 1–3 focused sorties for this flight window with a one-click starter below, type directly into the command trough above, or run AI Plan.
                          </p>
                        </div>

                        {/* Crisp Pure-SVG Runway Lock-On Readiness Graphic (Zero Unreadable Micro-Text) */}
                        <svg
                          viewBox="0 0 120 72"
                          className="hidden sm:block w-[104px] h-[60px] shrink-0 opacity-85"
                          aria-hidden="true"
                        >
                          <line x1="6" y1="36" x2="114" y2="36" stroke="var(--border-strong)" strokeWidth="1" strokeDasharray="3 4" />
                          <circle cx="60" cy="36" r="28" fill="none" stroke="var(--endfield-accent)" strokeOpacity="0.28" strokeWidth="1.2" />
                          <circle cx="60" cy="36" r="18" fill="none" stroke="var(--endfield-accent)" strokeOpacity="0.55" strokeWidth="1.4" strokeDasharray="12 6" />
                          <polygon points="60,24 70,36 60,48 50,36" fill="none" stroke="var(--endfield-signal)" strokeOpacity="0.78" strokeWidth="1.4" />
                          <circle cx="60" cy="36" r="3" fill="var(--endfield-accent)" />
                          <path d="M16 14 L24 14 L24 22 M104 14 L96 14 L96 22 M16 58 L24 58 L24 50 M104 58 L96 58 L96 50" fill="none" stroke="var(--border-strong)" strokeWidth="1.2" />
                        </svg>
                      </div>

                      {/* Sleek Horizontal Tactile Quick-Deploy Hardware Chips */}
                      <div className="space-y-2">
                        <span className="block font-mono text-[9px] font-semibold uppercase tracking-[0.16em] text-[var(--ink-muted)]">
                          RAPID SORTIE PRESETS // ONE-CLICK DEPLOY
                        </span>
                        <div className="grid grid-cols-1 gap-2">
                          {quickPresets.map((preset, presetIdx) => (
                            <button
                              key={preset.title}
                              type="button"
                              onClick={() => void handleQuickDeploy(blk.id, preset.title, preset.mins, preset.cat, preset.pri)}
                              className="vossan-switch vossan-interactive w-full text-left px-3 py-2 flex items-center justify-between gap-2.5 cursor-pointer"
                              style={{ borderLeftWidth: '3px', borderLeftColor: PRIORITY_STRIPE[preset.pri] }}
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <span className="font-mono text-[10px] font-bold tabular-nums text-[var(--ink-muted)] shrink-0">
                                  0{presetIdx + 1}
                                </span>
                                <span
                                  aria-hidden="true"
                                  className="h-2 w-2 shrink-0 rounded-[1px]"
                                  style={{ backgroundColor: PRIORITY_STRIPE[preset.pri] }}
                                />
                                <span className="font-display text-[13px] font-semibold text-[var(--ink-primary)] truncate">
                                  {preset.title}
                                </span>
                              </div>
                              <div className="flex items-center gap-2.5 shrink-0 font-mono text-[9.5px] uppercase tracking-[0.12em]">
                                <span className="hidden sm:inline text-[var(--ink-muted)]">{preset.cat}</span>
                                <span className="px-1.5 py-0.5 border border-[var(--border-subtle)] bg-[var(--surface-canvas)]/70 text-[var(--ink-secondary)] tabular-nums">
                                  {preset.mins}M
                                </span>
                                <span className="inline-flex items-center gap-1 font-bold text-[var(--endfield-accent)]">
                                  <Plus className="w-3 h-3" />
                                  Deploy
                                </span>
                              </div>
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Subtle Chrono Hour Ticks Footer */}
                    <div className="pt-2 border-t border-[var(--border-subtle)]/70 flex items-center justify-between gap-2 font-mono text-[9.5px] uppercase tracking-[0.14em] text-[var(--ink-muted)] shrink-0">
                      <div className="flex items-center gap-4">
                        {SECTOR_TICKS[blk.id].map((tick) => (
                          <span key={tick} className="tabular-nums opacity-80">
                            {tick}
                          </span>
                        ))}
                      </div>
                      <span className="endfield-state-tag" data-state={isActiveWindow ? 'LIVE' : 'READY'}>
                        {isActiveWindow ? 'ACTIVE WINDOW' : 'STANDBY'}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 py-3 space-y-2">
                    {items.map((task, idx) => (
                      <div
                        key={task.id}
                        draggable
                        onDragStart={() => setDraggedTaskId(task.id)}
                        onDragEnd={() => {
                          setDraggedTaskId(null);
                          setDragOverBlock(null);
                        }}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={(e) => {
                          e.stopPropagation();
                          void handleDropOnBlock(blk.id, task.id);
                        }}
                        style={{ '--quest-accent': PRIORITY_STRIPE[task.priority] } as React.CSSProperties}
                        className="group vossan-quest-row vossan-interactive flex items-center gap-3 px-3 py-2.5"
                      >
                        <GripVertical
                          className="w-3.5 h-3.5 text-[var(--ink-muted)] shrink-0 cursor-grab opacity-45 group-hover:opacity-100"
                          aria-hidden="true"
                        />
                        <span className="hidden sm:inline font-mono text-[10px] font-bold tabular-nums text-[var(--ink-muted)] w-6 shrink-0">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <button
                          type="button"
                          onClick={(event) => {
                            playInterfaceSound(task.completed ? 'toggle' : 'complete');
                            if (!task.completed) {
                              const rect = event.currentTarget.getBoundingClientRect();
                              emitMechaVfx({
                                x: event.clientX > 0 ? event.clientX : rect.left + rect.width / 2,
                                y: event.clientY > 0 ? event.clientY : rect.top + rect.height / 2,
                                color: '#22FF9B',
                                xpLabel: '+15 XP',
                                sparkCount: 14,
                              });
                            }
                            void toggleTask(task);
                          }}
                          aria-label={`${task.completed ? 'Undo' : 'Complete'} ${task.title}`}
                          className="shrink-0 cursor-pointer p-0.5"
                        >
                          {task.completed ? (
                            <CheckCircle2 className="w-[19px] h-[19px] text-[var(--signal-emerald)]" />
                          ) : (
                            <Circle
                              className="w-[19px] h-[19px]"
                              style={{ color: PRIORITY_STRIPE[task.priority] }}
                            />
                          )}
                        </button>
                        <div className="min-w-0 flex-1">
                          <button
                            type="button"
                            onClick={() => openEditTask(task)}
                            className={`text-left text-[14px] font-medium block w-full cursor-pointer leading-snug hover:text-[var(--accent-primary)] transition-colors ${
                              task.completed ? 'line-through text-[var(--ink-muted)]' : 'text-[var(--ink-primary)]'
                            }`}
                          >
                            {task.title}
                          </button>
                          <div className="mt-1 flex flex-wrap items-center gap-2 font-mono text-[10px] text-[var(--ink-muted)]">
                            <span
                              className="inline-block w-1.5 h-1.5 shrink-0"
                              style={{ backgroundColor: PRIORITY_STRIPE[task.priority] }}
                              aria-hidden="true"
                            />
                            <span className="uppercase">{task.priority}</span>
                            <span>·</span>
                            <span className="px-1.5 py-0.25 border border-[var(--border-subtle)] bg-[var(--surface-canvas)]/70 tabular-nums text-[var(--ink-secondary)]">
                              {task.estimatedMinutes}m
                            </span>
                            {task.category && (
                              <>
                                <span>·</span>
                                <span className="uppercase">{task.category}</span>
                              </>
                            )}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteTask(task)}
                          aria-label={`Delete ${task.title}`}
                          className="p-1.5 text-[var(--ink-muted)] hover:text-[var(--state-danger)] opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })()}

          {/* RIGHT MANIFEST & TRIAGE WING (4 cols) */}
          <aside className="lg:col-span-4 flex flex-col gap-3 min-h-0">
            <div className="flex-1 min-h-0 flex flex-col gap-3">
              {BLOCKS.filter((b) => b.id !== focusedWindow).map((blk) => {
                const items = dayTasks.filter((t) => t.block === blk.id);
                const doneInBlock = items.filter((t) => t.completed).length;
                const blockMins = items.reduce((sum, t) => sum + t.estimatedMinutes, 0);
                const isDropTarget = dragOverBlock === blk.id;

                return (
                  <div
                    key={blk.id}
                    data-testid={`planner-window-${blk.id}`}
                    onDragOver={(e) => {
                      e.preventDefault();
                      if (dragOverBlock !== blk.id) setDragOverBlock(blk.id);
                    }}
                    onDragLeave={() => {
                      if (dragOverBlock === blk.id) setDragOverBlock(null);
                    }}
                    onDrop={() => void handleDropOnBlock(blk.id)}
                    className={`vossan-bay flex-1 min-h-[120px] p-4 flex flex-col justify-between gap-2.5 ${
                      isDropTarget ? 'ring-2 ring-[var(--endfield-accent)]' : ''
                    }`}
                    style={{ borderLeftWidth: '3px', borderLeftColor: blk.accent }}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          playInterfaceSound('toggle');
                          setFocusedWindow(blk.id);
                        }}
                        className="text-left min-w-0 group cursor-pointer"
                      >
                        <span className="block font-mono text-[9px] font-semibold uppercase tracking-[0.14em] text-[var(--ink-muted)]">
                          {blk.index} // {blk.window}
                        </span>
                        <span className="block font-display text-sm font-bold uppercase tracking-[0.05em] text-[var(--ink-primary)] group-hover:text-[var(--endfield-accent)] transition-colors">
                          {blk.label}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openNewTask(blk.id)}
                        aria-label={`Add task to ${blk.label}`}
                        className="vossan-switch px-2.5 py-1 font-mono text-[9.5px] font-semibold uppercase tracking-[0.12em] text-[var(--ink-secondary)] hover:text-[var(--endfield-accent)] cursor-pointer shrink-0"
                      >
                        + Add
                      </button>
                    </div>

                    {items.length > 0 ? (
                      <ul className="vossan-well p-2.5 space-y-1.5 min-w-0">
                        {items.slice(0, 2).map((t) => (
                          <li key={t.id} className="flex items-center justify-between gap-2 text-xs text-[var(--ink-secondary)]">
                            <span className={`truncate ${t.completed ? 'line-through opacity-60' : 'text-[var(--ink-primary)]'}`}>
                              {t.title}
                            </span>
                            <span className="font-mono text-[9.5px] text-[var(--ink-muted)] shrink-0 tabular-nums">
                              {t.estimatedMinutes}m
                            </span>
                          </li>
                        ))}
                        {items.length > 2 && (
                          <li className="font-mono text-[9.5px] text-[var(--ink-muted)]">
                            +{items.length - 2} more queued
                          </li>
                        )}
                      </ul>
                    ) : (
                      <div className="vossan-well p-2.5 space-y-2">
                        <p className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-[var(--ink-muted)]">
                          Standby · drag task or stage quick sortie
                        </p>
                        <button
                          type="button"
                          onClick={() =>
                            void handleQuickDeploy(
                              blk.id,
                              blk.id === 'morning'
                                ? 'Deep Focus Core Block'
                                : blk.id === 'afternoon'
                                  ? 'Primary Deliverable Sprint'
                                  : 'Evening Shutdown & Review',
                              blk.id === 'evening' ? 15 : 45,
                              blk.id === 'evening' ? 'Planning' : 'Focus',
                              'medium',
                            )
                          }
                          className="vossan-switch vossan-interactive w-full text-left px-2.5 py-2 flex items-center justify-between gap-2 cursor-pointer"
                        >
                          <span className="text-xs font-medium text-[var(--ink-primary)] truncate">
                            {blk.id === 'morning'
                              ? '+ Stage Deep Focus Block'
                              : blk.id === 'afternoon'
                                ? '+ Stage Deliverable Sprint'
                                : '+ Stage Evening Shutdown'}
                          </span>
                          <span className="font-mono text-[9.5px] font-bold text-[var(--endfield-accent)] shrink-0">
                            {blk.id === 'evening' ? '15M' : '45M'}
                          </span>
                        </button>
                      </div>
                    )}

                    <div className="flex items-center justify-between pt-2 border-t border-[var(--border-subtle)]/65 font-mono text-[9.5px] uppercase tracking-[0.12em] text-[var(--ink-muted)] tabular-nums">
                      <span>{doneInBlock}/{items.length} DONE · {blockMins}M</span>
                      <button
                        type="button"
                        onClick={() => setFocusedWindow(blk.id)}
                        className="font-bold text-[var(--endfield-accent)] hover:underline cursor-pointer"
                      >
                        FOCUS →
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

          </aside>
        </section>

            {/* On-Demand Slide-In Docked Daily Debrief Tactical Terminal */}
            {debriefOpen &&
              (() => {
                const overlay = (
              <div className="fixed inset-0 z-[70] flex items-stretch justify-end bg-black/50 backdrop-blur-[2px]" onClick={() => setDebriefOpen(false)}>
                <aside
                  ref={debriefPanelRef}
                  id="planner-debrief-console"
                  data-testid="planner-debrief-column"
                  role="dialog"
                  aria-modal="true"
                  aria-label="Daily Debrief Console"
                  tabIndex={-1}
                  onClick={(e) => e.stopPropagation()}
                  className="endfield-docked-terminal endfield-drawer-slide w-full sm:w-[440px] h-full flex flex-col pt-safe pb-safe"
                >
                  <div className="flex-1 overflow-y-auto overscroll-contain p-5 flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[var(--border-subtle)]">
                    <div className="flex items-center gap-2">
                      <span className="endfield-invert-plate">PL-04</span>
                      <h2 className="font-display text-[13px] font-extrabold uppercase tracking-[0.08em] text-[var(--ink-primary)]">
                        {bottomTab === 'reflection'
                          ? 'DAILY DEBRIEF'
                          : bottomTab === 'habits'
                            ? 'HABITS DUE'
                            : 'OVERDUE TRIAGE'}
                      </h2>
                    </div>
                    <button
                      type="button"
                      onClick={() => setDebriefOpen(false)}
                      aria-label="Close daily debrief console"
                      data-testid="planner-debrief-close"
                      className="p-1.5 text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                <div className="mb-2.5">
                  <SegmentedTabs<'reflection' | 'habits' | 'overdue'>
                    ariaLabel="Planner debrief console"
                    active={bottomTab}
                    onChange={setBottomTab}
                    items={[
                      { id: 'reflection', label: `Debrief${dayReflections.length > 0 ? ` (${dayReflections.length})` : ''}` },
                      { id: 'habits', label: `Habits (${scheduledHabits.length})` },
                      { id: 'overdue', label: `Overdue (${overdueTasks.length})` },
                    ]}
                  />
                </div>
                {bottomTab === 'reflection' && (
                  <div className="space-y-3">
                    <form onSubmit={handleSaveReflection} className="space-y-2.5">
                      <Input
                        label="Key Takeaway"
                        placeholder="What stood out today?"
                        value={reflContent}
                        onChange={(e) => setReflContent(e.target.value)}
                        className="!min-h-[36px] sm:!min-h-[34px] !py-1.5"
                      />
                      <Input
                        label="Win or Gratitude"
                        placeholder="One meaningful win or moment"
                        value={reflWin}
                        onChange={(e) => setReflWin(e.target.value)}
                        className="!min-h-[36px] sm:!min-h-[34px] !py-1.5"
                      />
                      <TactileRatingControl
                        label="Energy Level"
                        value={reflEnergy}
                        onChange={(v) => setReflEnergy(v as 1 | 2 | 3 | 4 | 5)}
                        testId="planner-energy-rating"
                        compact
                      />
                      <div className="pt-0.5 flex justify-end">
                        <Button
                          size="sm"
                          variant={reflContent.trim() ? 'primary' : 'secondary'}
                          type="submit"
                          data-testid="planner-save-debrief-btn"
                          className="w-full"
                          disabled={!reflContent.trim() || savingReflection}
                          aria-label={savingReflection ? 'Saving reflection' : 'Save reflection'}
                        >
                          {savingReflection ? 'Saving...' : 'Log Daily Debrief'}
                        </Button>
                      </div>
                    </form>

                    {dayReflections.length > 0 && (
                      <div className="divide-y divide-[var(--border-subtle)] pt-3 border-t border-[var(--border-subtle)]">
                        {dayReflections.slice(0, 4).map((reflection) => (
                          <div key={reflection.id} className="py-2.5 first:pt-0 last:pb-0 space-y-1">
                            <div className="flex items-start justify-between gap-2">
                              <p className="text-xs text-[var(--ink-primary)] leading-relaxed">{reflection.content}</p>
                              <span className="shrink-0 font-mono text-[10px] font-semibold tabular-nums text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">
                                {reflection.energyLevel}/5
                              </span>
                            </div>
                            {reflection.gratitudeOrWin && (
                              <p className="text-[11px] text-[var(--ink-muted)]">Win: {reflection.gratitudeOrWin}</p>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {bottomTab === 'habits' && (
                  scheduledHabits.length === 0 ? (
                    <div className="border-l-2 border-[var(--border-strong)] bg-[var(--surface-subtle)]/50 px-3.5 py-3">
                      <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-secondary)]">
                        HAB-05 // STANDBY
                      </p>
                      <p className="text-xs text-[var(--ink-muted)] mt-0.5">No habits scheduled for this day.</p>
                    </div>
                  ) : (
                    <div className="divide-y divide-[var(--border-subtle)]">
                      {scheduledHabits.slice(0, 9).map((habit) => {
                        const done = data.habitLogs.some(
                          (l) => l.habitId === habit.id && l.date === selectedDate && l.completed,
                        );
                        return (
                          <div
                            key={habit.id}
                            className="flex items-center justify-between gap-2.5 py-2 first:pt-0 last:pb-0"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className="w-1.5 h-3.5 shrink-0"
                                style={{ backgroundColor: habit.color }}
                                aria-hidden="true"
                              />
                              <span
                                className={`truncate text-xs font-medium ${
                                  done ? 'line-through text-[var(--ink-muted)]' : 'text-[var(--ink-primary)]'
                                }`}
                              >
                                {habit.name}
                              </span>
                            </div>
                            <span
                              className={`shrink-0 font-mono text-[10px] uppercase tracking-[0.06em] tabular-nums ${
                                done ? 'text-[var(--signal-emerald)] font-semibold' : 'text-[var(--ink-muted)]'
                              }`}
                            >
                              {done ? 'DONE' : `${habit.targetValue} ${habit.unit}`}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )
                )}

                {bottomTab === 'overdue' && (
                  overdueTasks.length === 0 ? (
                    <div className="border-l-2 border-[var(--signal-emerald)] bg-[var(--surface-subtle)]/50 px-3.5 py-3">
                      <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--signal-emerald)]">
                        TRIAGE // CLEAR
                      </p>
                      <p className="text-xs text-[var(--ink-muted)] mt-0.5">No overdue tasks pending.</p>
                    </div>
                  ) : (
                    <div className="divide-y divide-[var(--border-subtle)]">
                      {overdueTasks.slice(0, 8).map((task) => (
                        <div
                          key={task.id}
                          className="flex items-center justify-between gap-2 py-2 first:pt-0 last:pb-0"
                        >
                          <div className="flex items-center gap-2 min-w-0 flex-1">
                            <button
                              type="button"
                              onClick={() => toggleTask(task)}
                              aria-label={`Complete overdue task ${task.title}`}
                              className="shrink-0 cursor-pointer text-[var(--ink-muted)] hover:text-[var(--signal-emerald)]"
                            >
                              <Circle className="h-4 w-4" />
                            </button>
                            <div className="min-w-0">
                              <p className="truncate text-xs font-medium text-[var(--ink-primary)]">{task.title}</p>
                              <p className="font-mono text-[10px] text-[var(--ink-muted)] tabular-nums">
                                {formatShortDate(task.date)} · {task.estimatedMinutes}m
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleMoveOverdueToToday(task)}
                            className="shrink-0 font-mono text-[10.5px] uppercase tracking-[0.08em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline cursor-pointer"
                          >
                            Move today
                          </button>
                        </div>
                      ))}
                    </div>
                  )
                )}
                  </div>
                </aside>
              </div>
                );
                return typeof document === 'undefined' ? overlay : createPortal(overlay, document.body);
              })()}
      </div>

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
    <div className="flex flex-col gap-3">
      <PageHeader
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
            <div className="inline-flex items-center chamfer-sm border border-[var(--border-strong)] bg-[var(--surface-panel)]">
              <button
                type="button"
                aria-label="Previous period"
                onClick={() => shiftAnchor(-1)}
                className="px-2 text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer min-h-[30px]"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setAnchorDate(toDateKey())}
                className="px-2.5 text-xs font-medium text-[var(--ink-primary)] cursor-pointer min-h-[30px]"
              >
                Today
              </button>
              <button
                type="button"
                aria-label="Next period"
                onClick={() => shiftAnchor(1)}
                className="px-2 text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer min-h-[30px]"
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
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-stretch lg:min-h-0 lg:flex-1">
            <ChamferPanel chamfer="md" className="lg:col-span-9 overflow-hidden flex flex-col">
              <div className="grid grid-cols-7 border-b border-[var(--border-subtle)] bg-[var(--surface-panel-quiet)] font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                {[
                  ['M', 'Mon'],
                  ['T', 'Tue'],
                  ['W', 'Wed'],
                  ['T', 'Thu'],
                  ['F', 'Fri'],
                  ['S', 'Sat'],
                  ['S', 'Sun'],
                ].map(([shortDay, fullDay]) => (
                  <div key={fullDay} className="px-1 sm:px-2 py-1.5 text-center">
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
                      className={`min-w-0 min-h-[52px] sm:min-h-[60px] xl:min-h-[66px] p-1.5 text-left flex flex-col justify-between transition-colors hover:bg-[var(--surface-subtle)] cursor-pointer overflow-hidden ${
                        !cell.inMonth ? 'opacity-40' : ''
                      } ${isToday ? 'bg-[var(--accent-soft)]/50' : ''}`}
                    >
                      <span
                        className={`text-[10.5px] font-mono tabular-nums inline-flex items-center justify-center w-5 h-5 chamfer-xs ${
                          isToday ? 'bg-[var(--accent-primary)] text-[var(--accent-ink)] font-bold' : 'text-[var(--ink-primary)]'
                        }`}
                      >
                        {Number(cell.dateKey.slice(8))}
                      </span>
                      <div className="space-y-0.5 w-full min-w-0">
                        {info.events.slice(0, 1).map((ev) => (
                          <p key={ev.id} className="text-[10px] truncate text-[var(--accent-strong)] dark:text-[var(--accent-primary)] font-medium">
                            <span className="hidden sm:inline">{ev.startTime} </span>{ev.title}
                          </p>
                        ))}
                        {(info.tasks.length > 0 || info.habitsScheduled > 0) && (
                          <p className="text-[10px] font-mono tabular-nums text-[var(--ink-muted)] truncate">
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

            {/* Right 3-Col Selected Day Snapshot */}
            <ChamferPanel as="aside" chamfer="md" variant="quiet" className="lg:col-span-3 p-3.5 flex flex-col justify-between gap-2.5 min-w-0">
              <div className="space-y-2.5">
                <SectionHeader
                  title="Day Snapshot"
                  subtitle={formatShortDate(anchorDate)}
                />
                <div className="hud-row-list">
                  {[
                    ['Events', String(snapshot.events.length)],
                    ['Tasks', `${snapshot.tasks.filter((t) => t.completed).length}/${snapshot.tasks.length}`],
                    ['Habits', `${snapshot.habitsDone}/${snapshot.habitsScheduled}`],
                  ].map(([label, value]) => (
                    <div key={label} className="flex items-center justify-between py-1.5 first:pt-0">
                      <span className="text-xs text-[var(--ink-secondary)]">{label}</span>
                      <span className="font-mono text-xs font-semibold tabular-nums text-[var(--ink-primary)]">
                        {value}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="space-y-1.5 pt-2 border-t border-[var(--border-subtle)]">
                  <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                    Scheduled Items
                  </p>
                  {snapshot.events.length === 0 && snapshot.tasks.length === 0 ? (
                    <p className="text-xs text-[var(--ink-muted)]">
                      No items scheduled.
                    </p>
                  ) : (
                    <div className="hud-row-list">
                      {snapshot.events.slice(0, 4).map((ev) => (
                        <div
                          key={ev.id}
                          className="flex items-center justify-between gap-2 py-1.5 first:pt-0"
                        >
                          <span className="min-w-0 truncate text-xs font-medium text-[var(--ink-primary)]">
                            {ev.title}
                          </span>
                          <span className="shrink-0 font-mono text-[10px] text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">
                            {ev.startTime}
                          </span>
                        </div>
                      ))}
                      {snapshot.tasks.slice(0, 4).map((task) => (
                        <div
                          key={task.id}
                          className="flex items-center justify-between gap-2 py-1.5 last:pb-0"
                        >
                          <span
                            className={`min-w-0 truncate text-xs ${
                              task.completed ? 'line-through text-[var(--ink-muted)]' : 'text-[var(--ink-primary)]'
                            }`}
                          >
                            {task.title}
                          </span>
                          <span className="shrink-0 font-mono text-[10px] text-[var(--ink-muted)]">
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
        <div className="grid md:grid-cols-7 gap-2 items-stretch lg:min-h-0 lg:flex-1">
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
          <div className="grid lg:grid-cols-2 gap-3 items-stretch lg:min-h-0 lg:flex-1">
            <ChamferPanel chamfer="md" accentTop className="p-3.5 min-h-[240px] flex flex-col gap-2.5">
              <SectionHeader title="Scheduled Events" subtitle={`${info.events.length} events`} />
              {info.events.length === 0 ? (
                <EmptyState
                  compact
                  className="flex-1"
                  title="No events scheduled"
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
                  title="No tasks scheduled"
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
