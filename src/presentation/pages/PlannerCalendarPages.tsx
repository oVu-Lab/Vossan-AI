import { AnimatePresence, motion } from 'motion/react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import {
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  Crosshair,
  Flag,
  GripVertical,
  Lock,
  Pencil,
  Play,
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
import { triggerMicroHaptic, useRovingTabindex, useSessionDraft, MECHA_SPRING_SNAPPY, MECHA_SPRING_DRAWER } from '../design-system/interactionCraft';
import { shouldIgnoreKeyboardShortcut, type ShortcutTargetLike } from '../layout/commandPaletteModel';
import { useSyncedQueryParam } from '../hooks/useUrlSyncedState';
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

const QUICK_DURATION_PRESETS = [15, 25, 45, 60] as const;
const QUICK_EVENT_TIME_PRESETS = ['09:00', '14:00', '19:00'] as const;
const BLOCK_SHORT_CODE: Record<DayBlock, string> = {
  morning: 'AM',
  afternoon: 'PM',
  evening: 'EV',
};

function addOneHour(hhmm: string): string {
  const [rawH, rawM] = hhmm.split(':').map(Number);
  const h = Number.isFinite(rawH) ? rawH : 9;
  const m = Number.isFinite(rawM) ? rawM : 0;
  if (h >= 23) return '23:59';
  return `${String(h + 1).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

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
  const navigate = useNavigate();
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
  const currentTimeBlock: DayBlock = (() => {
    const h = new Date().getHours();
    return h < 12 ? 'morning' : h < 18 ? 'afternoon' : 'evening';
  })();
  const [plannerView, setPlannerView] = useState<'all' | DayBlock>(() =>
    typeof window !== 'undefined' && window.innerWidth < 640 ? currentTimeBlock : 'all',
  );
  const [quickDeployBlock, setQuickDeployBlock] = useState<DayBlock>(currentTimeBlock);
  const [quickDeployTitle, setQuickDeployTitle] = useSessionDraft<string>('vossan-planner-quick-draft', '');
  const [quickDeployMinutes, setQuickDeployMinutes] = useState<number>(25);
  const [quickDeployPriority, setQuickDeployPriority] = useState<PriorityLevel>('medium');
  const [undoBanner, setUndoBanner] = useState<{ label: string; onUndo: () => Promise<void> } | null>(null);
  const undoTimerRef = useRef<number | null>(null);

  const showUndoBanner = useCallback((label: string, onUndo: () => Promise<void>) => {
    if (undoTimerRef.current !== null) window.clearTimeout(undoTimerRef.current);
    setUndoBanner({ label, onUndo });
    undoTimerRef.current = window.setTimeout(() => {
      undoTimerRef.current = null;
      setUndoBanner(null);
    }, 6500);
  }, []);

  useEffect(() => () => {
    if (undoTimerRef.current !== null) window.clearTimeout(undoTimerRef.current);
  }, []);
  const viewTabs: Array<'all' | DayBlock> = ['all', 'morning', 'afternoon', 'evening'];
  const phaseIndex = Math.max(0, viewTabs.indexOf(plannerView));
  const { getItemProps: getPhaseItemProps } = useRovingTabindex({
    count: viewTabs.length,
    activeIndex: phaseIndex,
    onSelect: (idx) => {
      const next = viewTabs[idx];
      if (next) {
        playInterfaceSound('toggle');
        triggerMicroHaptic('detent');
        setPlannerView(next);
        if (next !== 'all') setQuickDeployBlock(next);
      }
    },
  });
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
    presetMinutes?: number,
    presetCategory = 'Focus',
    presetPriority?: PriorityLevel,
  ) => {
    const finalTitle = (presetTitle ?? quickDeployTitle).trim();
    if (!finalTitle) return;
    const finalMinutes = presetMinutes ?? quickDeployMinutes;
    const finalPriority = presetPriority ?? quickDeployPriority;
    const now = new Date().toISOString();
    const blockTasks = dayTasks.filter((t) => t.block === targetBlock);
    await saveTask({
      id: `task-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: finalTitle,
      notes: '',
      date: selectedDate,
      block: targetBlock,
      priority: finalPriority,
      category: presetCategory,
      estimatedMinutes: finalMinutes,
      completed: false,
      recurrence: 'none',
      order: blockTasks.length,
      createdAt: now,
      updatedAt: now,
    });
    if (!presetTitle) setQuickDeployTitle('');
    playInterfaceSound('toggle');
    triggerMicroHaptic('detent');
    pushToast({ title: `Deployed to ${targetBlock} (${finalMinutes}m)`, tone: 'success' });
  };

  const handleLoadBalancedDay = async () => {
    const now = new Date().toISOString();
    const baseId = Date.now();
    const templateTasks: Task[] = [
      {
        id: `task-tpl-${baseId}-0`,
        title: 'Deep Focus Block',
        notes: 'Highest-leverage work while energy is peak.',
        date: selectedDate,
        block: 'morning',
        priority: 'high',
        category: 'Focus',
        estimatedMinutes: 45,
        completed: false,
        recurrence: 'none',
        order: dayTasks.filter((t) => t.block === 'morning').length,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: `task-tpl-${baseId}-1`,
        title: 'Primary Work Sprint',
        notes: 'Steady execution & follow-ups.',
        date: selectedDate,
        block: 'afternoon',
        priority: 'medium',
        category: 'Focus',
        estimatedMinutes: 45,
        completed: false,
        recurrence: 'none',
        order: dayTasks.filter((t) => t.block === 'afternoon').length,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: `task-tpl-${baseId}-2`,
        title: 'Evening Shutdown & Review',
        notes: 'Close open loops and pick tomorrow top 3.',
        date: selectedDate,
        block: 'evening',
        priority: 'low',
        category: 'Planning',
        estimatedMinutes: 15,
        completed: false,
        recurrence: 'none',
        order: dayTasks.filter((t) => t.block === 'evening').length,
        createdAt: now,
        updatedAt: now,
      },
    ];
    try {
      await bulkSaveTasks(templateTasks);
      playInterfaceSound('complete');
      triggerMicroHaptic('detent');
      pushToast({ title: 'Balanced day loaded (3 blocks across AM/PM/EV)', tone: 'success' });
    } catch (err) {
      pushToast({
        title: 'Could not load template',
        description: err instanceof Error ? err.message : 'Please try again.',
        tone: 'error',
      });
    }
  };

  const yesterdayKey = addDays(selectedDate, -1);
  const yesterdayUnfinished = data.tasks.filter((t) => t.date === yesterdayKey && !t.completed);
  const dayEvents = data.calendarEvents
    .filter((ev) => ev.date === selectedDate)
    .sort((a, b) => a.startTime.localeCompare(b.startTime));

  const handlePullYesterdayUnfinished = async () => {
    if (yesterdayUnfinished.length === 0) return;
    const prevTasks = yesterdayUnfinished.map((t) => ({ ...t }));
    const now = new Date().toISOString();
    try {
      await bulkSaveTasks(
        yesterdayUnfinished.map((t) => ({
          ...t,
          date: selectedDate,
          updatedAt: now,
        })),
      );
      playInterfaceSound('toggle');
      triggerMicroHaptic('detent');
      showUndoBanner(
        `Pulled ${prevTasks.length} unfinished ${prevTasks.length === 1 ? 'task' : 'tasks'} from yesterday`,
        async () => {
          try {
            await bulkSaveTasks(prevTasks.map((t) => ({ ...t, updatedAt: new Date().toISOString() })));
          } catch (err) {
            pushToast({
              title: 'Could not undo carry-over',
              description: err instanceof Error ? err.message : 'Please try again.',
              tone: 'error',
            });
          }
        },
      );
    } catch (err) {
      pushToast({
        title: 'Could not pull tasks from yesterday',
        description: err instanceof Error ? err.message : 'Please try again.',
        tone: 'error',
      });
    }
  };

  const handleShiftTaskBlock = async (task: Task, targetBlock: DayBlock) => {
    const prevBlock = task.block;
    if (prevBlock === targetBlock) return;
    const targetLabel = BLOCKS.find((b) => b.id === targetBlock)?.label ?? targetBlock;
    const targetOrder = dayTasks.filter((t) => t.block === targetBlock).length;
    try {
      await saveTask({
        ...task,
        block: targetBlock,
        order: targetOrder,
        updatedAt: new Date().toISOString(),
      });
      playInterfaceSound('toggle');
      triggerMicroHaptic('detent');
      showUndoBanner(`Moved "${task.title}" to ${targetLabel}`, async () => {
        try {
          await saveTask({
            ...task,
            block: prevBlock,
            updatedAt: new Date().toISOString(),
          });
        } catch (err) {
          pushToast({
            title: 'Could not undo task move',
            description: err instanceof Error ? err.message : 'Please try again.',
            tone: 'error',
          });
        }
      });
    } catch (err) {
      pushToast({
        title: 'Could not move task',
        description: err instanceof Error ? err.message : 'Please try again.',
        tone: 'error',
      });
    }
  };

  const handleDeferTaskTomorrow = async (task: Task) => {
    const prevDate = task.date;
    const nextDate = addDays(selectedDate, 1);
    try {
      await saveTask({
        ...task,
        date: nextDate,
        updatedAt: new Date().toISOString(),
      });
      playInterfaceSound('toggle');
      triggerMicroHaptic('detent');
      showUndoBanner(`Deferred "${task.title}" to ${formatShortDate(nextDate)}`, async () => {
        try {
          await saveTask({
            ...task,
            date: prevDate,
            updatedAt: new Date().toISOString(),
          });
        } catch (err) {
          pushToast({
            title: 'Could not undo task defer',
            description: err instanceof Error ? err.message : 'Please try again.',
            tone: 'error',
          });
        }
      });
    } catch (err) {
      pushToast({
        title: 'Could not defer task',
        description: err instanceof Error ? err.message : 'Please try again.',
        tone: 'error',
      });
    }
  };

  const handleLaunchTaskFocus = (task: Task) => {
    playInterfaceSound('toggle');
    triggerMicroHaptic('detent');
    navigate(`/focus?taskId=${encodeURIComponent(task.id)}`, {
      state: {
        focusTaskId: task.id,
        focusTaskTitle: task.title,
        focusMinutes: task.estimatedMinutes,
      },
    });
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

  const activeQuickBlock: DayBlock = plannerView === 'all' ? quickDeployBlock : plannerView;
  const starterPresets: Array<{
    title: string;
    mins: number;
    block: DayBlock;
    cat: string;
    pri: PriorityLevel;
  }> = [
    { title: 'Deep Focus Block', mins: 45, block: 'morning', cat: 'Focus', pri: 'high' },
    { title: 'Inbox & Triage', mins: 20, block: 'morning', cat: 'Admin', pri: 'medium' },
    { title: 'Movement / Walk', mins: 25, block: 'afternoon', cat: 'Health', pri: 'medium' },
    { title: 'Evening Shutdown', mins: 15, block: 'evening', cat: 'Planning', pri: 'low' },
  ];

  const renderTaskRow = (task: Task, idx: number, blockId: DayBlock, compact = false) => (
    <motion.div
      key={task.id}
      layout
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, x: -16, transition: { duration: 0.14 } }}
      transition={MECHA_SPRING_SNAPPY}
      draggable
      onDragStart={() => setDraggedTaskId(task.id)}
      onDragEnd={() => {
        setDraggedTaskId(null);
        setDragOverBlock(null);
      }}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.stopPropagation();
        void handleDropOnBlock(blockId, task.id);
      }}
      style={{ '--strip-accent': PRIORITY_STRIPE[task.priority] } as React.CSSProperties}
      className={`group vossan-sortie-strip flex flex-wrap items-center gap-x-2 gap-y-1.5 ${
        compact ? 'px-2.5 py-2' : 'sm:flex-nowrap px-3 sm:px-3.5 py-2.5'
      }`}
    >
      <GripVertical
        className="w-3.5 h-3.5 text-[var(--ink-muted)] shrink-0 cursor-grab opacity-45 group-hover:opacity-100"
        aria-hidden="true"
      />
      {!compact && (
        <span className="hidden sm:inline font-mono text-[10px] font-bold vossan-tabular text-[var(--ink-muted)] w-6 shrink-0">
          {String(idx + 1).padStart(2, '0')}
        </span>
      )}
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
        className="mecha-hit-expand shrink-0 cursor-pointer p-0.5"
      >
        {task.completed ? (
          <CheckCircle2 className="w-[18px] h-[18px] text-[var(--signal-emerald)]" />
        ) : (
          <Circle
            className="w-[18px] h-[18px]"
            style={{ color: PRIORITY_STRIPE[task.priority] }}
          />
        )}
      </button>
      <div className="min-w-0 flex-1">
        <button
          type="button"
          onClick={() => openEditTask(task)}
          className={`text-left ${compact ? 'text-[13px]' : 'text-[14px]'} font-medium block w-full cursor-pointer leading-snug hover:text-[var(--accent-primary)] transition-colors ${
            task.completed ? 'line-through text-[var(--ink-muted)]' : 'text-[var(--ink-primary)]'
          }`}
        >
          {task.title}
        </button>
        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 font-mono text-[10px] text-[var(--ink-muted)]">
          <span
            className="inline-block w-1.5 h-1.5 shrink-0"
            style={{ backgroundColor: PRIORITY_STRIPE[task.priority] }}
            aria-hidden="true"
          />
          <span className="uppercase">{task.priority}</span>
          <span>·</span>
          <span className="vossan-tabular text-[var(--ink-secondary)]">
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
      <div className={`flex items-center justify-end gap-1 shrink-0 ${compact ? 'w-full pl-6 pt-0.5' : 'w-full sm:w-auto pl-7 sm:pl-0'} sm:opacity-70 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity`}>
        {!task.completed && (
          <>
            {BLOCKS.filter((b) => b.id !== task.block).map((target) => (
              <button
                key={target.id}
                type="button"
                onClick={() => void handleShiftTaskBlock(task, target.id)}
                aria-label={`Move ${task.title} to ${target.label}`}
                title={`Move to ${target.label}`}
                className="min-h-[24px] px-1.5 font-mono text-[9.5px] font-semibold uppercase tracking-[0.06em] border border-[var(--border-subtle)] text-[var(--ink-secondary)] hover:border-[var(--endfield-accent)] hover:text-[var(--endfield-accent)] transition-colors cursor-pointer"
              >
                {BLOCK_SHORT_CODE[target.id]}
              </button>
            ))}
            <button
              type="button"
              onClick={() => void handleDeferTaskTomorrow(task)}
              aria-label={`Defer ${task.title} to tomorrow`}
              title="Defer to tomorrow"
              className="min-h-[24px] px-1.5 font-mono text-[9.5px] font-semibold uppercase tracking-[0.05em] border border-[var(--border-subtle)] text-[var(--ink-secondary)] hover:border-[var(--highlight-primary)] hover:text-[var(--highlight-primary)] transition-colors cursor-pointer whitespace-nowrap"
            >
              → Tom
            </button>
            <button
              type="button"
              onClick={() => handleLaunchTaskFocus(task)}
              aria-label={`Focus on ${task.title}`}
              title="Launch in Focus Timer"
              className="inline-flex items-center gap-1 min-h-[24px] px-2 font-mono text-[9.5px] font-semibold uppercase tracking-[0.06em] border border-[var(--endfield-accent)]/45 text-[var(--endfield-accent)] hover:bg-[var(--endfield-accent)]/12 transition-colors cursor-pointer"
            >
              <Play className="w-2.5 h-2.5 fill-current" aria-hidden="true" />
              <span>Focus</span>
            </button>
          </>
        )}
        <button
          type="button"
          onClick={() => setConfirmDeleteTask(task)}
          aria-label={`Delete ${task.title}`}
          className="p-1 text-[var(--ink-muted)] hover:text-[var(--state-danger)] transition-colors cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>
    </motion.div>
  );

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
              className="hidden sm:inline-flex !min-h-[28px] !py-0.5 !px-2.5 font-mono !text-[10.5px] uppercase tracking-[0.07em]"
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
            <button
              type="button"
              onClick={() => openNewTask(activeQuickBlock)}
              className={
                quickDeployTitle.trim()
                  ? 'inline-flex items-center gap-1.5 min-h-[28px] px-3 py-1 text-[11px] font-mono font-semibold uppercase tracking-[0.06em] border border-[var(--border-strong)] bg-[var(--surface-panel)] text-[var(--ink-primary)] hover:border-[var(--endfield-accent)] transition-colors cursor-pointer'
                  : 'vossan-focal-cta min-h-[28px] px-3 py-1 text-[11px]'
              }
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Task</span>
            </button>
          </>
        }
      />

      {/* Full-Day Runway & Phase Focus Deck */}
      <div className="relative flex flex-col flex-1 min-h-0 gap-2.5">
        {/* Top Phase & All-Day Switcher */}
        <nav
          aria-label="Day time blocks"
          data-testid="planner-chrono-horizon"
          className="vossan-flight-strip pb-2 flex flex-wrap sm:flex-nowrap items-stretch gap-1.5 shrink-0"
        >
          <button
            type="button"
            {...getPhaseItemProps(0)}
            data-testid="planner-view-all"
            data-active={plannerView === 'all' ? 'true' : 'false'}
            onClick={() => {
              playInterfaceSound('toggle');
              triggerMicroHaptic('detent');
              setPlannerView('all');
            }}
            className="vossan-phase-chevron relative overflow-hidden px-3 sm:px-4 py-2 text-left cursor-pointer shrink-0 min-w-[92px] sm:min-w-[116px]"
          >
            {plannerView === 'all' && (
              <motion.span
                layoutId="planner-phase-blade"
                transition={MECHA_SPRING_SNAPPY}
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 bottom-0 h-[2.5px] bg-[var(--endfield-accent)] shadow-[0_0_10px_var(--endfield-accent)]"
              />
            )}
            <div className="relative z-10 flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="h-1.5 w-1.5 shrink-0"
                style={{
                  backgroundColor: 'var(--endfield-accent)',
                  opacity: plannerView === 'all' ? 1 : 0.55,
                }}
              />
              <span className="font-display text-[10px] sm:text-[13px] font-bold uppercase tracking-[0.04em] whitespace-nowrap">
                All Day
              </span>
            </div>
            <div className="mt-1 flex items-center justify-between gap-2 font-mono text-[9.5px] vossan-tabular text-[var(--ink-secondary)]">
              <span>{dayTasks.length === 0 ? 'Open' : `${completedCount}/${dayTasks.length}`}</span>
              <span className="font-semibold text-[var(--ink-primary)]">{totalMinutes}m</span>
            </div>
          </button>

          <div className="flex items-stretch gap-1.5 flex-1 min-w-0">
            {BLOCKS.map((blk, blkIdx) => {
              const items = dayTasks.filter((t) => t.block === blk.id);
              const doneCount = items.filter((t) => t.completed).length;
              const mins = items.reduce((sum, t) => sum + t.estimatedMinutes, 0);
              const isSelected = plannerView === blk.id;
              const isLive = activeWindow === blk.id;
              const isDropTarget = dragOverBlock === blk.id;
              return (
                <button
                  key={blk.id}
                  type="button"
                  {...getPhaseItemProps(blkIdx + 1)}
                  data-testid={`planner-tab-${blk.id}`}
                  data-active={isSelected ? 'true' : 'false'}
                  onClick={() => {
                    playInterfaceSound('toggle');
                    triggerMicroHaptic('detent');
                    setPlannerView(blk.id);
                    setQuickDeployBlock(blk.id);
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    if (dragOverBlock !== blk.id) setDragOverBlock(blk.id);
                  }}
                  onDragLeave={() => {
                    if (dragOverBlock === blk.id) setDragOverBlock(null);
                  }}
                  onDrop={() => void handleDropOnBlock(blk.id)}
                  className={`vossan-phase-chevron relative overflow-hidden flex-1 min-w-0 text-left px-2.5 sm:px-4 py-2 cursor-pointer ${
                    isDropTarget ? 'ring-2 ring-[var(--endfield-accent)]' : ''
                  }`}
                >
                  {isSelected && (
                    <motion.span
                      layoutId="planner-phase-blade"
                      transition={MECHA_SPRING_SNAPPY}
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 bottom-0 h-[2.5px] bg-[var(--endfield-accent)] shadow-[0_0_10px_var(--endfield-accent)]"
                    />
                  )}
                  <div className="relative z-10 flex items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        aria-hidden="true"
                        className="h-1.5 w-1.5 shrink-0"
                        style={{
                          backgroundColor: isSelected ? 'var(--endfield-accent)' : blk.accent,
                          boxShadow: isSelected ? '0 0 8px var(--endfield-accent)' : undefined,
                          opacity: isSelected ? 1 : 0.65,
                        }}
                      />
                      <span className="font-display text-[9.5px] sm:text-[13px] font-bold uppercase tracking-[0.02em] sm:tracking-[0.05em] whitespace-nowrap">
                        {blk.label}
                      </span>
                    </div>
                    <div className="hidden md:flex items-center gap-1.5 shrink-0">
                      {isLive && (
                        <span className="endfield-state-tag" data-state="LIVE" data-testid="planner-now-badge">
                          NOW
                        </span>
                      )}
                      <span className="font-mono text-[9.5px] vossan-tabular text-[var(--ink-muted)]">
                        {blk.window}
                      </span>
                    </div>
                  </div>
                  <div className="mt-1 flex items-center justify-between gap-2 font-mono text-[9.5px] vossan-tabular text-[var(--ink-secondary)]">
                    <span>
                      {items.length === 0 ? 'Open' : `${doneCount}/${items.length} done`}
                    </span>
                    <span className="font-semibold text-[var(--ink-primary)]">{mins}m</span>
                  </div>
                </button>
              );
            })}
          </div>
        </nav>

        {/* Quick-Deploy Input Bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleQuickDeploy(activeQuickBlock);
          }}
          data-testid="planner-quick-deploy-form"
          className="shrink-0 vossan-well-concentric px-3 py-2 flex flex-wrap sm:flex-nowrap items-center gap-2 border-l-2 border-l-[var(--endfield-accent)]"
        >
          <div className="flex items-center gap-2 flex-1 min-w-[180px]">
            <Crosshair className="w-4 h-4 text-[var(--endfield-accent)] shrink-0" aria-hidden="true" />
            <input
              type="text"
              value={quickDeployTitle}
              onChange={(e) => setQuickDeployTitle(e.target.value)}
              placeholder={`Add a task to ${BLOCKS.find((b) => b.id === activeQuickBlock)?.label.toLowerCase() ?? 'today'} and press Enter…`}
              aria-label={`Quick add task to ${BLOCKS.find((b) => b.id === activeQuickBlock)?.label ?? 'Today'}`}
              className="flex-1 min-w-0 bg-transparent text-xs sm:text-[13.5px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none"
            />
          </div>
          <div className="flex items-center gap-1.5 flex-wrap sm:flex-nowrap shrink-0">
            {plannerView === 'all' && (
              <div className="inline-flex items-center gap-0.5 border border-[var(--border-subtle)] bg-[var(--surface-canvas)]/70 p-0.5" role="group" aria-label="Target phase">
                {BLOCKS.map((blk) => {
                  const active = quickDeployBlock === blk.id;
                  return (
                    <button
                      key={blk.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        triggerMicroHaptic('detent');
                        setQuickDeployBlock(blk.id);
                      }}
                      className={`px-1.5 py-0.5 min-h-[24px] font-mono text-[10px] uppercase transition-colors cursor-pointer ${
                        active
                          ? 'bg-[var(--endfield-accent)] text-[var(--accent-ink)] font-bold'
                          : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                      }`}
                    >
                      {BLOCK_SHORT_CODE[blk.id]}
                    </button>
                  );
                })}
              </div>
            )}
            <div className="inline-flex items-center gap-0.5 border border-[var(--border-subtle)] bg-[var(--surface-canvas)]/70 p-0.5" role="group" aria-label="Quick task duration">
              {QUICK_DURATION_PRESETS.map((mins) => {
                const active = quickDeployMinutes === mins;
                return (
                  <button
                    key={mins}
                    type="button"
                    aria-pressed={active}
                    data-testid={`planner-quick-dur-${mins}`}
                    onClick={() => {
                      triggerMicroHaptic('detent');
                      setQuickDeployMinutes(mins);
                    }}
                    className={`px-1.5 py-0.5 min-h-[24px] font-mono text-[10px] vossan-tabular transition-colors cursor-pointer ${
                      active
                        ? 'bg-[var(--endfield-accent)] text-[var(--accent-ink)] font-bold'
                        : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                    }`}
                  >
                    {mins}m
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              aria-pressed={quickDeployPriority === 'high'}
              data-testid="planner-quick-priority-toggle"
              onClick={() => {
                triggerMicroHaptic('detent');
                setQuickDeployPriority((prev) => (prev === 'high' ? 'medium' : 'high'));
              }}
              title="Toggle high priority"
              className={`inline-flex items-center gap-1 min-h-[26px] px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.06em] border transition-colors cursor-pointer ${
                quickDeployPriority === 'high'
                  ? 'border-[var(--signal-coral)] bg-[var(--signal-coral)]/15 text-[var(--signal-coral)] font-bold'
                  : 'border-[var(--border-subtle)] bg-[var(--surface-canvas)]/70 text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
              }`}
            >
              <Flag className="w-3 h-3" aria-hidden="true" />
              <span>{quickDeployPriority === 'high' ? 'High' : 'Normal'}</span>
            </button>
            <button
              type="submit"
              disabled={!quickDeployTitle.trim()}
              className={
                quickDeployTitle.trim()
                  ? 'vossan-focal-cta min-h-[28px] px-3.5 py-1 text-[11px] shrink-0'
                  : 'inline-flex items-center justify-center gap-1.5 min-h-[28px] px-3 py-1 text-[11px] font-mono font-semibold uppercase tracking-[0.06em] border border-[var(--border-subtle)] bg-[var(--surface-panel-quiet)] text-[var(--ink-muted)] opacity-45 cursor-not-allowed shrink-0'
              }
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add</span>
            </button>
          </div>
        </form>

        {/* Actionable Strips: Undo Banner, Yesterday Carry-Over, Today's Calendar Events */}
        {undoBanner && (
          <div
            role="status"
            data-testid="planner-undo-banner"
            className="shrink-0 flex items-center justify-between gap-2 px-3 py-1.5 border border-[var(--endfield-accent)]/45 bg-[var(--accent-soft)]/55 text-xs"
          >
            <span className="text-[var(--ink-primary)] truncate">{undoBanner.label}</span>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  const fn = undoBanner.onUndo;
                  setUndoBanner(null);
                  void fn();
                }}
                className="px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.08em] border border-[var(--endfield-accent)] text-[var(--endfield-accent)] hover:bg-[var(--endfield-accent)]/15 cursor-pointer"
              >
                Undo
              </button>
              <button
                type="button"
                onClick={() => setUndoBanner(null)}
                aria-label="Dismiss undo banner"
                className="p-0.5 text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {yesterdayUnfinished.length > 0 && (
          <div
            data-testid="planner-yesterday-carryover"
            className="shrink-0 flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 chamfer-xs border border-[var(--highlight-primary)]/45 bg-[var(--highlight-primary)]/8 text-xs"
          >
            <span className="text-[var(--ink-primary)]">
              <strong className="font-mono text-[var(--highlight-primary)]">{yesterdayUnfinished.length}</strong> unfinished{' '}
              {yesterdayUnfinished.length === 1 ? 'task' : 'tasks'} from yesterday
            </span>
            <button
              type="button"
              data-testid="planner-pull-yesterday-btn"
              onClick={() => void handlePullYesterdayUnfinished()}
              className="px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.07em] border border-[var(--highlight-primary)]/60 bg-[var(--surface-panel)] text-[var(--ink-primary)] hover:border-[var(--highlight-primary)] cursor-pointer"
            >
              Pull {yesterdayUnfinished.length} unfinished from yesterday
            </button>
          </div>
        )}

        {dayEvents.length > 0 && (
          <div
            data-testid="planner-calendar-events-strip"
            className="shrink-0 flex items-center gap-2 px-3 py-1.5 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-panel-quiet)]/60 overflow-x-auto"
          >
            <span className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--ink-muted)] shrink-0">
              <Calendar className="w-3 h-3 text-[var(--endfield-accent)]" aria-hidden="true" />
              Events
            </span>
            <div className="flex items-center gap-1.5 flex-1 min-w-0">
              {dayEvents.map((ev) => (
                <button
                  key={ev.id}
                  type="button"
                  onClick={() => navigate('/calendar')}
                  className="inline-flex items-center gap-1.5 px-2 py-0.5 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-canvas)] text-[11px] text-[var(--ink-primary)] hover:border-[var(--endfield-accent)] transition-colors cursor-pointer shrink-0"
                >
                  <span className="font-mono text-[10px] text-[var(--endfield-accent)] vossan-tabular">{ev.startTime}</span>
                  <span className="max-w-[160px] truncate font-medium">{ev.title}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Zero-Task Launch Deck: Immediately Actionable (Zero Dead Void) */}
        {dayTasks.length === 0 && (
          <div
            data-testid="planner-launch-day-deck"
            className="shrink-0 p-3 chamfer-sm border border-[var(--border-subtle)] bg-[var(--surface-panel-quiet)]/55 space-y-2.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="font-display text-sm font-bold text-[var(--ink-primary)]">
                  Launch Your Day in 1 Click
                </p>
                <p className="text-xs text-[var(--ink-secondary)]">
                  Drop a balanced 3-block plan across Morning, Afternoon &amp; Evening, or pick individual starters below.
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                data-testid="planner-load-balanced-day"
                onClick={() => void handleLoadBalancedDay()}
                className="shrink-0"
              >
                <Sparkles className="w-3.5 h-3.5 text-[var(--endfield-accent)]" />
                Load Balanced Day
              </Button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
              {starterPresets.map((preset) => (
                <button
                  key={preset.title}
                  type="button"
                  onClick={() =>
                    void handleQuickDeploy(
                      plannerView === 'all' ? preset.block : plannerView,
                      preset.title,
                      preset.mins,
                      preset.cat,
                      preset.pri,
                    )
                  }
                  style={{ '--strip-accent': PRIORITY_STRIPE[preset.pri] } as React.CSSProperties}
                  className="vossan-sortie-strip text-left px-3 py-2 flex items-center justify-between gap-2 cursor-pointer"
                >
                  <div className="min-w-0">
                    <span className="block font-mono text-[9.5px] uppercase tracking-[0.1em] text-[var(--ink-muted)]">
                      {BLOCK_SHORT_CODE[plannerView === 'all' ? preset.block : plannerView]} · {preset.mins}m · {preset.cat}
                    </span>
                    <span className="block font-display text-[13px] font-semibold text-[var(--ink-primary)] truncate">
                      {preset.title}
                    </span>
                  </div>
                  <Plus className="w-3.5 h-3.5 text-[var(--endfield-accent)] shrink-0" aria-hidden="true" />
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Runway Body: All-Day 3-Phase Board OR Single-Phase Focus View */}
        <section
          aria-label="Daily timeline"
          data-testid="planner-timeline-runway"
          className="flex-1 min-h-0 flex flex-col"
        >
          {plannerView === 'all' ? (
            <div
              data-testid="planner-all-day-grid"
              className="grid grid-cols-1 lg:grid-cols-3 gap-3 flex-1 min-h-0"
            >
              {BLOCKS.map((blk) => {
                const items = dayTasks.filter((t) => t.block === blk.id);
                const doneInBlock = items.filter((t) => t.completed).length;
                const blockMins = items.reduce((sum, t) => sum + t.estimatedMinutes, 0);
                const isActiveWindow = activeWindow === blk.id;
                const isDropTarget = dragOverBlock === blk.id;
                return (
                  <div
                    key={blk.id}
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
                    className={`flex flex-col min-h-[140px] lg:min-h-0 chamfer-sm border p-2.5 gap-2 transition-colors ${
                      isDropTarget
                        ? 'border-[var(--endfield-accent)] ring-2 ring-[var(--endfield-accent)] bg-[var(--accent-soft)]/20'
                        : isActiveWindow
                          ? 'border-[var(--endfield-accent)]/55 bg-[var(--surface-panel-quiet)]/45'
                          : 'border-[var(--border-subtle)] bg-[var(--surface-panel-quiet)]/25'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-[var(--border-subtle)]/75 shrink-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          aria-hidden="true"
                          className="h-2 w-2 shrink-0"
                          style={{ backgroundColor: isActiveWindow ? 'var(--endfield-accent)' : blk.accent }}
                        />
                        <h2 className="font-display text-sm font-bold uppercase tracking-[0.05em] text-[var(--ink-primary)]">
                          {blk.label}
                        </h2>
                        {isActiveWindow && (
                          <span className="endfield-state-tag" data-state="LIVE">
                            NOW
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="font-mono text-[10px] vossan-tabular text-[var(--ink-secondary)]">
                          {doneInBlock}/{items.length} · {blockMins}m
                        </span>
                        <button
                          type="button"
                          onClick={() => openNewTask(blk.id)}
                          aria-label={`Add task to ${blk.label}`}
                          title={`Add task to ${blk.label}`}
                          className="p-1 chamfer-xs border border-[var(--border-subtle)] text-[var(--ink-secondary)] hover:border-[var(--endfield-accent)] hover:text-[var(--endfield-accent)] transition-colors cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                    </div>

                    {items.length === 0 ? (
                      <button
                        type="button"
                        onClick={() => {
                          setQuickDeployBlock(blk.id);
                          openNewTask(blk.id);
                        }}
                        className="flex-1 min-h-[72px] flex items-center justify-center gap-1.5 chamfer-xs border border-dashed border-[var(--border-subtle)] text-xs text-[var(--ink-muted)] hover:border-[var(--endfield-accent)] hover:text-[var(--ink-primary)] transition-colors cursor-pointer px-3 py-4"
                      >
                        <Plus className="w-3.5 h-3.5 text-[var(--endfield-accent)]" aria-hidden="true" />
                        <span>Add to {blk.label} ({blk.window})</span>
                      </button>
                    ) : (
                      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain space-y-1.5 pr-0.5">
                        <AnimatePresence initial={false}>
                          {items.map((task, idx) => renderTaskRow(task, idx, blk.id, true))}
                        </AnimatePresence>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            (() => {
              const blk = BLOCKS.find((b) => b.id === plannerView) ?? BLOCKS[0];
              const items = dayTasks.filter((t) => t.block === blk.id);
              const doneInBlock = items.filter((t) => t.completed).length;
              const blockMins = items.reduce((sum, t) => sum + t.estimatedMinutes, 0);
              const isActiveWindow = activeWindow === blk.id;
              const isDropTarget = dragOverBlock === blk.id;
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
                  className={`flex-1 min-h-[200px] lg:min-h-0 flex flex-col gap-2.5 ${
                    isDropTarget ? 'ring-2 ring-[var(--endfield-accent)]' : ''
                  }`}
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2 shrink-0">
                    <div className="flex items-baseline gap-2.5 flex-wrap">
                      <h2 className="font-display text-lg font-bold uppercase tracking-[0.05em] text-[var(--ink-primary)]">
                        {blk.label}
                      </h2>
                      <span className="font-mono text-[10.5px] vossan-tabular text-[var(--ink-muted)]">
                        {blk.window}
                      </span>
                      {isActiveWindow && (
                        <span className="endfield-state-tag" data-state="LIVE">
                          ACTIVE WINDOW
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2.5 font-mono text-[10.5px] vossan-tabular text-[var(--ink-secondary)]">
                      <span><strong className="text-[var(--ink-primary)]">{doneInBlock}/{items.length}</strong> done</span>
                      <span>·</span>
                      <span><strong className="text-[var(--ink-primary)]">{blockMins}m</strong> planned</span>
                      {dayTasks.length > 0 && (
                        <>
                          <span className="hidden sm:inline">·</span>
                          <span className="hidden sm:inline text-[var(--endfield-accent)] font-semibold">{pct}% day</span>
                        </>
                      )}
                    </div>
                  </div>

                  {items.length === 0 ? (
                    <div className="p-3 chamfer-sm border border-dashed border-[var(--border-subtle)] bg-[var(--surface-panel-quiet)]/35 flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs text-[var(--ink-secondary)]">
                        No tasks in {blk.label} yet — type above or pick a quick starter.
                      </p>
                      <Button type="button" size="sm" variant="secondary" onClick={() => openNewTask(blk.id)}>
                        <Plus className="w-3.5 h-3.5" />
                        Add {blk.label} Task
                      </Button>
                    </div>
                  ) : (
                    <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain mecha-anchor-stream space-y-2 pr-0.5">
                      <AnimatePresence initial={false}>
                        {items.map((task, idx) => renderTaskRow(task, idx, blk.id, false))}
                      </AnimatePresence>
                    </div>
                  )}
                </div>
              );
            })()
          )}
        </section>

            {/* On-Demand Slide-In Docked Daily Debrief Tactical Terminal */}
            {(() => {
                const overlay = (
              <AnimatePresence>
                {debriefOpen && (
                  <motion.div
                    key="planner-debrief-backdrop"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.16 }}
                    className="fixed inset-0 z-[70] flex items-stretch justify-end bg-black/50 backdrop-blur-[2px]"
                    onClick={() => setDebriefOpen(false)}
                  >
                    <motion.aside
                      key="planner-debrief-aside"
                      ref={debriefPanelRef}
                      id="planner-debrief-console"
                      data-testid="planner-debrief-column"
                      role="dialog"
                      aria-modal="true"
                      aria-label="Daily Debrief Console"
                      tabIndex={-1}
                      initial={{ x: '100%' }}
                      animate={{ x: 0 }}
                      exit={{ x: '100%' }}
                      transition={MECHA_SPRING_DRAWER}
                      onClick={(e) => e.stopPropagation()}
                      className="endfield-docked-terminal overscroll-contain w-full sm:w-[440px] h-full flex flex-col pt-safe pb-safe"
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
                      className="mecha-hit-expand p-1.5 text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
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
                        No habits scheduled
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
                        Inbox Clear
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
                    </motion.aside>
                  </motion.div>
                )}
              </AnimatePresence>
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
  const { data, saveCalendarEvent, deleteCalendarEvent, toggleTask, pushToast } = useApp();
  const [view, setView] = useSyncedQueryParam<'day' | 'week' | 'month'>('view', ['day', 'week', 'month'] as const, 'month');
  const [anchorDate, setAnchorDate] = useState(toDateKey());
  const [eventModalOpen, setEventModalOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<CalendarEvent | null>(null);
  const [savingEvent, setSavingEvent] = useState(false);
  const [confirmDeleteEvent, setConfirmDeleteEvent] = useState<CalendarEvent | null>(null);

  const [quickEvTitle, setQuickEvTitle] = useState('');
  const [quickEvStart, setQuickEvStart] = useState('09:00');
  const [calUndoBanner, setCalUndoBanner] = useState<{ label: string; onUndo: () => Promise<void> } | null>(null);
  const calUndoTimerRef = useRef<number | null>(null);
  const cadenceBarRefs = useRef<Array<SVGGElement | null>>([]);

  const showCalUndoBanner = useCallback((label: string, onUndo: () => Promise<void>) => {
    if (calUndoTimerRef.current !== null) window.clearTimeout(calUndoTimerRef.current);
    setCalUndoBanner({ label, onUndo });
    calUndoTimerRef.current = window.setTimeout(() => {
      calUndoTimerRef.current = null;
      setCalUndoBanner(null);
    }, 6500);
  }, []);

  useEffect(() => () => {
    if (calUndoTimerRef.current !== null) window.clearTimeout(calUndoTimerRef.current);
  }, []);

  const [evTitle, setEvTitle] = useState('');
  const [evDate, setEvDate] = useState(toDateKey());
  const [evStart, setEvStart] = useState('09:00');
  const [evEnd, setEvEnd] = useState('10:00');
  const [evCategory, setEvCategory] = useState('Focus');
  const [evNotes, setEvNotes] = useState('');

  const openNewEventModal = useCallback((dateKey: string) => {
    setEditingEvent(null);
    setEvTitle('');
    setEvDate(dateKey);
    setEvStart('09:00');
    setEvEnd('10:00');
    setEvCategory('Focus');
    setEvNotes('');
    setEventModalOpen(true);
  }, []);

  const openEditEventModal = useCallback((ev: CalendarEvent) => {
    setEditingEvent(ev);
    setEvTitle(ev.title);
    setEvDate(ev.date);
    setEvStart(ev.startTime);
    setEvEnd(ev.endTime);
    setEvCategory(ev.category);
    setEvNotes(ev.notes);
    setEventModalOpen(true);
  }, []);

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
                    onSelect: () => openNewEventModal(anchorDate),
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

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (eventModalOpen || confirmDeleteEvent) return;
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;
      if (shouldIgnoreKeyboardShortcut(e.target as ShortcutTargetLike | null)) return;
      if (e.metaKey || e.ctrlKey) return;

      const isPrev = (!e.altKey && e.key === '[') || (e.altKey && e.key === 'ArrowLeft');
      const isNext = (!e.altKey && e.key === ']') || (e.altKey && e.key === 'ArrowRight');
      const isToday = !e.altKey && (e.key === 't' || e.key === 'T');

      if (!isPrev && !isNext && !isToday) return;
      e.preventDefault();
      if (isToday) {
        setAnchorDate(toDateKey());
        return;
      }
      const dir = isPrev ? -1 : 1;
      setAnchorDate((prev) => {
        if (view === 'day') return addDays(prev, dir);
        if (view === 'week') return addDays(prev, dir * 7);
        const [y, m] = prev.split('-').map(Number);
        const next = new Date(y, (m || 1) - 1 + dir, 1, 12);
        return toDateKey(next);
      });
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [view, eventModalOpen, confirmDeleteEvent]);

  if (!data) return null;

  const todayKey = toDateKey();
  const monthCells = getMonthGrid(anchorObj.year, anchorObj.monthIndex);
  const weekStart = getStartOfWeek(anchorDate, true);
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));

  const getItemsForDate = (dateKey: string) => ({
    tasks: data.tasks.filter((t) => t.date === dateKey),
    events: data.calendarEvents.filter((e) => e.date === dateKey),
    habitsDone: data.habitLogs.filter((l) => l.date === dateKey && l.completed).length,
    habitsScheduled: data.habits.filter((h) => !h.archived && isHabitScheduledOnDate(h, dateKey)).length,
  });

  const handleSaveEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!evTitle.trim()) return;
    setSavingEvent(true);
    try {
      const evt: CalendarEvent = {
        id: editingEvent?.id ?? `evt-${Date.now()}`,
        title: evTitle.trim(),
        date: evDate,
        startTime: evStart,
        endTime: evEnd,
        category: evCategory,
        notes: evNotes.trim(),
        createdAt: editingEvent?.createdAt ?? new Date().toISOString(),
      };
      await saveCalendarEvent(evt);
      setEventModalOpen(false);
      setEditingEvent(null);
      setEvTitle('');
      setEvNotes('');
      pushToast({ title: editingEvent ? 'Calendar event updated' : 'Calendar event saved', tone: 'success' });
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

  const handleQuickCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = quickEvTitle.trim();
    if (!trimmed) return;
    const normalizedStart = /^\d{2}:\d{2}$/.test(quickEvStart) ? quickEvStart : '09:00';
    if (normalizedStart !== quickEvStart) setQuickEvStart(normalizedStart);
    const rect = (e.currentTarget as HTMLFormElement).getBoundingClientRect();
    const evt: CalendarEvent = {
      id: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      title: trimmed,
      date: anchorDate,
      startTime: normalizedStart,
      endTime: addOneHour(normalizedStart),
      category: 'Focus',
      notes: '',
      createdAt: new Date().toISOString(),
    };
    try {
      await saveCalendarEvent(evt);
      setQuickEvTitle('');
      playInterfaceSound('toggle');
      triggerMicroHaptic('detent');
      emitMechaVfx({
        x: rect.right - 24,
        y: rect.top + rect.height / 2,
        color: '#2CF6FF',
        sparkCount: 8,
      });
      pushToast({ title: `Scheduled "${trimmed}" at ${normalizedStart}`, tone: 'success' });
    } catch (err) {
      pushToast({
        title: 'Could not save calendar event',
        description: err instanceof Error ? err.message : 'Please try again.',
        tone: 'error',
      });
    }
  };

  const handleDeferEventPlusOne = async (ev: CalendarEvent) => {
    const prevDate = ev.date;
    const nextDate = addDays(ev.date, 1);
    try {
      await saveCalendarEvent({ ...ev, date: nextDate });
      playInterfaceSound('toggle');
      triggerMicroHaptic('detent');
      showCalUndoBanner(`Moved "${ev.title}" to ${formatShortDate(nextDate)}`, async () => {
        try {
          await saveCalendarEvent({ ...ev, date: prevDate });
        } catch (err) {
          pushToast({
            title: 'Could not undo reschedule',
            description: err instanceof Error ? err.message : 'Please try again.',
            tone: 'error',
          });
        }
      });
    } catch (err) {
      pushToast({
        title: 'Could not reschedule event',
        description: err instanceof Error ? err.message : 'Please try again.',
        tone: 'error',
      });
    }
  };

  const handleCalendarToggleTask = (task: Task, event: React.MouseEvent<HTMLButtonElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const originX = event.clientX > 0 ? event.clientX : rect.left + rect.width / 2;
    const originY = event.clientY > 0 ? event.clientY : rect.top + rect.height / 2;
    playInterfaceSound(task.completed ? 'toggle' : 'complete');
    triggerMicroHaptic('detent');
    if (!task.completed) {
      emitMechaVfx({
        x: originX,
        y: originY,
        color: '#22FF9B',
        xpLabel: '+15 XP',
        sparkCount: 14,
      });
    }
    void toggleTask(task);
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

  const monthPrefix = `${anchorObj.year}-${String(anchorObj.monthIndex + 1).padStart(2, '0')}`;
  const monthEventCount = data.calendarEvents.filter((e) => e.date.startsWith(monthPrefix)).length;
  const monthTaskCount = data.tasks.filter((t) => t.date.startsWith(monthPrefix)).length;
  const activeDaySnapshot = getItemsForDate(anchorDate);

  // Build pure-SVG monthly load bars (one tick per in-month day)
  const inMonthCells = monthCells.filter((c) => c.inMonth);
  const activeCadenceIdx = Math.max(0, inMonthCells.findIndex((c) => c.dateKey === anchorDate));

  return (
    <div className="flex flex-col gap-3 lg:h-full lg:min-h-0">
      <CommandHeader
        code="CL-00"
        title={
          view === 'day'
            ? formatDisplayDate(anchorDate)
            : view === 'week'
              ? `Week of ${formatShortDate(weekStart)}`
              : monthLabel
        }
        subtitle={`${monthEventCount} events · ${monthTaskCount} tasks this month`}
        actions={
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 w-full sm:w-auto">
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
            <div className="inline-flex items-center border border-[var(--border-strong)] bg-[var(--surface-panel)]">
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
                onClick={() => setAnchorDate(todayKey)}
                className="px-2.5 text-xs font-mono font-medium text-[var(--ink-primary)] cursor-pointer min-h-[30px]"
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
            <button
              type="button"
              onClick={() => openNewEventModal(anchorDate)}
              className="vossan-focal-cta min-h-[30px] px-3.5 py-1 text-[11px]"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Event</span>
            </button>
          </div>
        }
      />

      {/* Unboxed Tactical Horizon Load Strip (Pure SVG Rhythm Sparkline) */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-2.5 border-b border-[var(--border-subtle)]">
        <div className="flex items-center gap-3 min-w-0">
          <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--endfield-accent)]">
            HORIZON CADENCE
          </span>
          <svg
            viewBox={`0 0 ${Math.max(inMonthCells.length * 10, 100)} 22`}
            className="h-5 w-44 sm:w-64 overflow-visible"
            role="group"
            aria-label="Horizon cadence day selector"
            data-testid="calendar-horizon-cadence"
          >
            {inMonthCells.map((cell, idx) => {
              const info = getItemsForDate(cell.dateKey);
              const load = info.events.length * 2 + info.tasks.length + info.habitsDone;
              const h = load === 0 ? 3 : Math.min(20, 5 + load * 3);
              const isSelected = cell.dateKey === anchorDate;
              const isToday = cell.dateKey === todayKey;
              const label = `${formatShortDate(cell.dateKey)}: ${info.events.length} events, ${info.tasks.length} tasks`;
              return (
                <g
                  key={cell.dateKey}
                  ref={(el) => {
                    cadenceBarRefs.current[idx] = el;
                  }}
                  role="button"
                  tabIndex={idx === activeCadenceIdx ? 0 : -1}
                  data-date={cell.dateKey}
                  aria-label={label}
                  aria-pressed={isSelected}
                  onClick={() => {
                    triggerMicroHaptic('detent');
                    setAnchorDate(cell.dateKey);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      triggerMicroHaptic('detent');
                      setAnchorDate(cell.dateKey);
                      return;
                    }
                    if (e.altKey || e.ctrlKey || e.metaKey) return;
                    let nextIdx: number | null = null;
                    if (e.key === 'ArrowLeft') nextIdx = Math.max(0, idx - 1);
                    else if (e.key === 'ArrowRight') nextIdx = Math.min(inMonthCells.length - 1, idx + 1);
                    else if (e.key === 'Home') nextIdx = 0;
                    else if (e.key === 'End') nextIdx = inMonthCells.length - 1;
                    if (nextIdx !== null && nextIdx !== idx) {
                      e.preventDefault();
                      const nextCell = inMonthCells[nextIdx];
                      if (nextCell) {
                        triggerMicroHaptic('detent');
                        setAnchorDate(nextCell.dateKey);
                        cadenceBarRefs.current[nextIdx]?.focus();
                      }
                    }
                  }}
                  className="cursor-pointer focus:outline-none group"
                >
                  <title>{label}</title>
                  <rect x={idx * 10} y="0" width="10" height="22" fill="transparent" />
                  <rect
                    x={idx * 10 + 2}
                    y={22 - h}
                    width="6"
                    height={h}
                    rx="1"
                    fill={
                      isSelected
                        ? 'var(--endfield-accent)'
                        : isToday
                          ? 'var(--endfield-signal)'
                          : load > 0
                            ? 'var(--accent-primary)'
                            : 'currentColor'
                    }
                    fillOpacity={isSelected || isToday ? 1 : load > 0 ? 0.55 : 0.22}
                    className="transition-opacity group-hover:opacity-100"
                  />
                </g>
              );
            })}
          </svg>
        </div>
        <div className="flex items-center gap-3 font-mono text-[10.5px] vossan-tabular text-[var(--ink-secondary)]">
          <span>
            SELECTED <strong className="text-[var(--ink-primary)]">{formatShortDate(anchorDate)}</strong>
          </span>
          <span className="opacity-35">/</span>
          <span>
            <strong className="text-[var(--ink-primary)]">{activeDaySnapshot.events.length}</strong> events
          </span>
          <span className="opacity-35">/</span>
          <span>
            <strong className="text-[var(--ink-primary)]">{activeDaySnapshot.tasks.length}</strong> tasks
          </span>
        </div>
      </div>

      {calUndoBanner && (
        <div
          role="status"
          data-testid="calendar-undo-banner"
          className="shrink-0 flex items-center justify-between gap-2 px-3 py-1.5 border border-[var(--endfield-accent)]/45 bg-[var(--accent-soft)]/55 text-xs"
        >
          <span className="text-[var(--ink-primary)] truncate">{calUndoBanner.label}</span>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                const fn = calUndoBanner.onUndo;
                setCalUndoBanner(null);
                void fn();
              }}
              className="px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.08em] border border-[var(--endfield-accent)] text-[var(--endfield-accent)] hover:bg-[var(--endfield-accent)]/15 cursor-pointer"
            >
              Undo
            </button>
            <button
              type="button"
              onClick={() => setCalUndoBanner(null)}
              aria-label="Dismiss undo banner"
              className="p-0.5 text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain pr-0.5">
      {view === 'month' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-5 items-start lg:items-stretch lg:h-full lg:min-h-0">
          {/* Unboxed Hairline Strategic Mission Horizon Grid (8 cols) */}
          <div className="lg:col-span-8 vossan-horizon-calendar overflow-hidden flex flex-col lg:h-full lg:min-h-0">
            <div className="grid grid-cols-7 border-b border-[var(--border-subtle)] font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">
              {[
                ['M', 'Mon'],
                ['T', 'Tue'],
                ['W', 'Wed'],
                ['T', 'Thu'],
                ['F', 'Fri'],
                ['S', 'Sat'],
                ['S', 'Sun'],
              ].map(([shortDay, fullDay]) => (
                <div key={fullDay} className="px-1.5 sm:px-2.5 py-2 text-left">
                  <span className="sm:hidden" aria-hidden="true">{shortDay}</span>
                  <span className="hidden sm:inline">{fullDay}</span>
                  <span className="sr-only sm:hidden">{fullDay}</span>
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7 lg:flex-1 lg:min-h-0 lg:grid-rows-6">
              {monthCells.map((cell) => {
                const info = getItemsForDate(cell.dateKey);
                const isToday = cell.dateKey === todayKey;
                const isSelected = cell.dateKey === anchorDate;
                const hasSignal = info.events.length > 0 || info.tasks.length > 0 || info.habitsDone > 0;
                return (
                  <button
                    key={cell.dateKey}
                    type="button"
                    onClick={() => setAnchorDate(cell.dateKey)}
                    onDoubleClick={() => {
                      setAnchorDate(cell.dateKey);
                      setView('day');
                    }}
                    aria-pressed={isSelected}
                    className={`relative min-w-0 min-h-[54px] sm:min-h-[64px] lg:min-h-0 p-1.5 sm:p-2 text-left flex flex-col justify-between border-b border-r border-[var(--border-subtle)]/75 transition-colors cursor-pointer overflow-hidden ${
                      !cell.inMonth ? 'opacity-35' : ''
                    } ${
                      isSelected
                        ? 'bg-[var(--accent-soft)]/70'
                        : isToday
                          ? 'bg-[var(--endfield-accent)]/8 hover:bg-[var(--accent-soft)]/45'
                          : 'hover:bg-[var(--surface-subtle)]/70'
                    }`}
                  >
                    {isSelected && (
                      <span
                        aria-hidden="true"
                        className="absolute inset-x-0 top-0 h-[2px] bg-[var(--endfield-accent)]"
                      />
                    )}
                    <div className="flex items-center justify-between gap-1 w-full">
                      <span
                        className={`text-[11px] font-mono vossan-tabular inline-flex items-center justify-center min-w-[20px] h-5 px-1 ${
                          isToday
                            ? 'bg-[var(--endfield-accent)] text-[var(--accent-ink)] font-bold'
                            : isSelected
                              ? 'text-[var(--endfield-accent)] font-bold'
                              : 'text-[var(--ink-primary)]'
                        }`}
                      >
                        {Number(cell.dateKey.slice(8))}
                      </span>
                      {hasSignal && (
                        <span className="flex items-center gap-0.5 shrink-0" aria-hidden="true">
                          {info.events.length > 0 && (
                            <span className="w-1.5 h-1.5 rounded-full bg-[var(--endfield-accent)]" />
                          )}
                          {info.tasks.length > 0 && (
                            <span className="w-1.5 h-1.5 rounded-full bg-[var(--endfield-signal)]" />
                          )}
                        </span>
                      )}
                    </div>
                    <div className="space-y-0.5 w-full min-w-0">
                      {info.events.slice(0, 1).map((ev) => (
                        <p key={ev.id} className="text-[10px] truncate text-[var(--endfield-accent)] font-medium leading-tight">
                          <span className="hidden sm:inline font-mono">{ev.startTime} </span>
                          {ev.title}
                        </p>
                      ))}
                      {(info.tasks.length > 0 || info.habitsScheduled > 0) && (
                        <p className="text-[9.5px] font-mono vossan-tabular text-[var(--ink-muted)] truncate">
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
          </div>

          {/* Sleek Docked Day-Inspector Rail (4 cols, Hairline Left Rail, Zero Box-in-Box) */}
          <aside className="lg:col-span-4 vossan-day-inspector p-3.5 sm:p-4 flex flex-col justify-between gap-3 min-w-0 lg:h-full lg:min-h-0">
            <div className="space-y-3 flex-1 min-h-0 overflow-y-auto overscroll-contain pr-0.5">
              <div className="flex items-baseline justify-between gap-2 pb-2.5 border-b border-[var(--border-subtle)]">
                <div>
                  <span className="block font-mono text-[9.5px] uppercase tracking-[0.14em] text-[var(--endfield-accent)]">
                    DAY INSPECTOR
                  </span>
                  <h2 className="font-display text-lg font-bold tracking-tight text-[var(--ink-primary)] mt-0.5">
                    {formatDisplayDate(anchorDate)}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setView('day')}
                  className="font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--ink-secondary)] hover:text-[var(--endfield-accent)] transition-colors cursor-pointer shrink-0"
                >
                  Open Day →
                </button>
              </div>

              {/* Tabular Telemetry Counters */}
              <div className="grid grid-cols-3 gap-2 pb-3 border-b border-[var(--border-subtle)]/80">
                {[
                  ['EVENTS', String(activeDaySnapshot.events.length)],
                  ['TASKS', `${activeDaySnapshot.tasks.filter((t) => t.completed).length}/${activeDaySnapshot.tasks.length}`],
                  ['HABITS', `${activeDaySnapshot.habitsDone}/${activeDaySnapshot.habitsScheduled}`],
                ].map(([label, value]) => (
                  <div key={label} className="min-w-0">
                    <span className="block font-mono text-[9px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">
                      {label}
                    </span>
                    <span className="block font-mono text-base font-bold vossan-tabular text-[var(--ink-primary)] mt-0.5">
                      {value}
                    </span>
                  </div>
                ))}
              </div>

              {/* Zero-Modal Inline Quick-Add Event Bar */}
              <form
                onSubmit={handleQuickCreateEvent}
                data-testid="calendar-quick-event-form"
                className="space-y-1.5 pb-2.5 border-b border-[var(--border-subtle)]/80"
              >
                <div className="flex items-center gap-1.5 border border-[var(--border-strong)] bg-[var(--surface-canvas)]/80 focus-within:border-[var(--endfield-accent)] px-2 py-1 transition-colors">
                  <input
                    type="text"
                    value={quickEvTitle}
                    onChange={(e) => setQuickEvTitle(e.target.value)}
                    placeholder={`Quick-add event on ${formatShortDate(anchorDate)}…`}
                    aria-label="Quick add calendar event"
                    className="flex-1 min-w-0 bg-transparent text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={!quickEvTitle.trim()}
                    aria-label="Add quick event"
                    className="px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.06em] text-[var(--endfield-accent)] disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed shrink-0"
                  >
                    + Add
                  </button>
                </div>
                <div className="flex items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1" role="group" aria-label="Quick event start time">
                    {QUICK_EVENT_TIME_PRESETS.map((presetTime) => (
                      <button
                        key={presetTime}
                        type="button"
                        aria-pressed={quickEvStart === presetTime}
                        onClick={() => setQuickEvStart(presetTime)}
                        className={`px-1.5 py-0.5 font-mono text-[9.5px] vossan-tabular border transition-colors cursor-pointer ${
                          quickEvStart === presetTime
                            ? 'border-[var(--endfield-accent)] bg-[var(--endfield-accent)]/15 text-[var(--endfield-accent)] font-bold'
                            : 'border-[var(--border-subtle)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                        }`}
                      >
                        {presetTime}
                      </button>
                    ))}
                  </div>
                  <input
                    type="time"
                    value={quickEvStart}
                    onChange={(e) => setQuickEvStart(e.target.value)}
                    aria-label="Custom quick event start time"
                    className="bg-transparent font-mono text-[10px] vossan-tabular text-[var(--ink-secondary)] border-b border-[var(--border-subtle)] focus:border-[var(--endfield-accent)] focus:outline-none w-[66px]"
                  />
                </div>
              </form>

              {/* Open Event & Task Stream */}
              <div className="space-y-2.5">
                <span className="block font-mono text-[9.5px] uppercase tracking-[0.14em] text-[var(--ink-muted)]">
                  SCHEDULED SIGNALS
                </span>
                {activeDaySnapshot.events.length === 0 && activeDaySnapshot.tasks.length === 0 ? (
                  <div className="py-4 space-y-2">
                    <svg viewBox="0 0 240 44" className="w-full h-10 text-[var(--ink-muted)]" aria-hidden="true">
                      <line x1="0" y1="22" x2="240" y2="22" stroke="currentColor" strokeOpacity="0.22" strokeDasharray="3 4" />
                      <polygon points="120,10 132,22 120,34 108,22" fill="none" stroke="var(--endfield-accent)" strokeOpacity="0.65" strokeWidth="1.2" />
                      <circle cx="120" cy="22" r="2.5" fill="var(--endfield-accent)" />
                    </svg>
                    <p className="text-xs text-[var(--ink-secondary)]">
                      Clear horizon for {formatShortDate(anchorDate)}. Type above to quick-add an event or switch to Planner.
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-[var(--border-subtle)]/75">
                    {activeDaySnapshot.events.map((ev) => (
                      <div key={ev.id} className="group py-2 flex items-start justify-between gap-2">
                        <div className="min-w-0 border-l-2 border-l-[var(--endfield-accent)] pl-2.5 flex-1">
                          <p className="text-xs font-semibold text-[var(--ink-primary)] truncate">{ev.title}</p>
                          <p className="font-mono text-[10px] vossan-tabular text-[var(--ink-muted)]">
                            {ev.startTime} – {ev.endTime} · {ev.category}
                          </p>
                        </div>
                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => void handleDeferEventPlusOne(ev)}
                            aria-label={`Reschedule ${ev.title} forward 1 day`}
                            title="Move +1 day"
                            className="px-1.5 py-0.5 font-mono text-[9.5px] font-semibold border border-[var(--border-subtle)] text-[var(--ink-secondary)] hover:border-[var(--endfield-accent)] hover:text-[var(--endfield-accent)] cursor-pointer transition-colors"
                          >
                            +1d
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditEventModal(ev)}
                            aria-label={`Edit event ${ev.title}`}
                            title="Edit event"
                            className="p-1 text-[var(--ink-muted)] hover:text-[var(--endfield-accent)] cursor-pointer"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteEvent(ev)}
                            aria-label={`Delete event ${ev.title}`}
                            className="p-1 text-[var(--ink-muted)] hover:text-[var(--state-danger)] cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                    {activeDaySnapshot.tasks.map((task) => (
                      <div key={task.id} className="py-1.5 flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={(e) => handleCalendarToggleTask(task, e)}
                          aria-pressed={task.completed}
                          aria-label={`${task.completed ? 'Undo' : 'Complete'} ${task.title}`}
                          className="min-w-0 flex-1 flex items-center gap-2 text-left cursor-pointer group/task py-0.5"
                        >
                          {task.completed ? (
                            <CheckCircle2 className="w-4 h-4 text-[var(--signal-emerald)] shrink-0" />
                          ) : (
                            <Circle
                              className="w-4 h-4 shrink-0 text-[var(--ink-muted)] group-hover/task:text-[var(--endfield-accent)] transition-colors"
                            />
                          )}
                          <span
                            className={`min-w-0 truncate text-xs transition-colors ${
                              task.completed
                                ? 'line-through text-[var(--ink-muted)]'
                                : 'text-[var(--ink-primary)] group-hover/task:text-[var(--endfield-accent)]'
                            }`}
                          >
                            {task.title}
                          </span>
                        </button>
                        <span className="shrink-0 font-mono text-[10px] vossan-tabular text-[var(--ink-muted)]">
                          {task.estimatedMinutes}m
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="pt-2.5 border-t border-[var(--border-subtle)] flex items-center gap-2 shrink-0">
              <Button
                size="sm"
                variant="secondary"
                className="flex-1"
                onClick={() => openNewEventModal(anchorDate)}
              >
                <Plus className="w-3.5 h-3.5" />
                Add Event for {formatShortDate(anchorDate)}
              </Button>
            </div>
          </aside>
        </div>
      )}

      {view === 'week' && (
        <div className="grid grid-cols-1 md:grid-cols-7 divide-y md:divide-y-0 md:divide-x divide-[var(--border-subtle)] border-t border-b border-[var(--border-subtle)] flex-1 min-h-0">
          {weekDays.map((day) => {
            const info = getItemsForDate(day);
            const isToday = day === todayKey;
            const isSelected = day === anchorDate;
            const isEmpty = info.events.length === 0 && info.tasks.length === 0;
            return (
              <div
                key={day}
                className={`relative p-3 min-h-[260px] flex flex-col justify-between gap-3 ${
                  isToday ? 'bg-[var(--endfield-accent)]/6' : ''
                }`}
              >
                {isToday && (
                  <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[2px] bg-[var(--endfield-accent)]" />
                )}
                <div className="space-y-2.5 flex-1 flex flex-col">
                  <button
                    type="button"
                    onClick={() => {
                      setAnchorDate(day);
                      setView('day');
                    }}
                    className="text-left w-full cursor-pointer pb-2 border-b border-[var(--border-subtle)]/80"
                  >
                    <p
                      className={`font-display text-xs font-bold uppercase tracking-[0.04em] ${
                        isToday || isSelected ? 'text-[var(--endfield-accent)]' : 'text-[var(--ink-primary)]'
                      }`}
                    >
                      {formatShortDate(day)}
                    </p>
                    <p className="text-[10px] font-mono vossan-tabular text-[var(--ink-muted)] mt-0.5">
                      {info.habitsDone}/{info.habitsScheduled} habits
                    </p>
                  </button>
                  {isEmpty ? (
                    <div className="flex-1 flex items-center justify-center py-6">
                      <span className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-[var(--ink-muted)]/70">
                        CLEAR
                      </span>
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {info.events.map((ev) => (
                        <div
                          key={ev.id}
                          className="text-[11px] pl-2 py-1 border-l-2 border-l-[var(--endfield-accent)] bg-[var(--accent-soft)]/50 text-[var(--ink-primary)]"
                        >
                          <span className="font-mono text-[9.5px] block text-[var(--endfield-accent)]">{ev.startTime}</span>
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
                  onClick={() => openNewEventModal(day)}
                  className="w-full py-1.5 border-t border-[var(--border-subtle)]/70 font-mono text-[9.5px] uppercase tracking-[0.1em] text-[var(--ink-muted)] hover:text-[var(--endfield-accent)] cursor-pointer transition-colors text-left"
                >
                  + Add Event
                </button>
              </div>
            );
          })}
        </div>
      )}

      {view === 'day' && (() => {
        const info = getItemsForDate(anchorDate);
        return (
          <div className="grid lg:grid-cols-12 gap-6 items-start flex-1 min-h-0 pt-1">
            <section className="lg:col-span-7 space-y-3 min-w-0">
              <div className="flex items-baseline justify-between pb-2 border-b border-[var(--border-subtle)]">
                <h2 className="font-display text-sm font-bold uppercase tracking-[0.08em] text-[var(--ink-primary)]">
                  Scheduled Events
                </h2>
                <span className="font-mono text-[10.5px] vossan-tabular text-[var(--ink-muted)]">
                  {info.events.length} scheduled
                </span>
              </div>
              <form
                onSubmit={handleQuickCreateEvent}
                data-testid="calendar-day-quick-event-form"
                className="flex flex-wrap sm:flex-nowrap items-center gap-2 border border-[var(--border-strong)] bg-[var(--surface-canvas)]/70 focus-within:border-[var(--endfield-accent)] px-2.5 py-1.5 transition-colors"
              >
                <input
                  type="text"
                  value={quickEvTitle}
                  onChange={(e) => setQuickEvTitle(e.target.value)}
                  placeholder={`Quick-add event for ${formatShortDate(anchorDate)} and press Enter…`}
                  aria-label="Quick add calendar event"
                  className="flex-1 min-w-[160px] bg-transparent text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none"
                />
                <div className="flex items-center gap-1 shrink-0">
                  {QUICK_EVENT_TIME_PRESETS.map((presetTime) => (
                    <button
                      key={presetTime}
                      type="button"
                      aria-pressed={quickEvStart === presetTime}
                      onClick={() => setQuickEvStart(presetTime)}
                      className={`px-1.5 py-0.5 font-mono text-[10px] vossan-tabular border transition-colors cursor-pointer ${
                        quickEvStart === presetTime
                          ? 'border-[var(--endfield-accent)] bg-[var(--endfield-accent)]/15 text-[var(--endfield-accent)] font-bold'
                          : 'border-[var(--border-subtle)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                      }`}
                    >
                      {presetTime}
                    </button>
                  ))}
                  <button
                    type="submit"
                    disabled={!quickEvTitle.trim()}
                    className="px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.06em] text-[var(--endfield-accent)] disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
                  >
                    + Add
                  </button>
                </div>
              </form>
              {info.events.length === 0 ? (
                <div className="py-8 flex flex-col items-center text-center gap-3">
                  <svg viewBox="0 0 280 54" className="w-full max-w-[280px] h-12 text-[var(--ink-muted)]" aria-hidden="true">
                    <line x1="12" y1="27" x2="268" y2="27" stroke="currentColor" strokeOpacity="0.22" strokeDasharray="4 4" />
                    <polygon points="140,8 159,27 140,46 121,27" fill="none" stroke="var(--endfield-accent)" strokeWidth="1.3" />
                    <circle cx="140" cy="27" r="3" fill="var(--endfield-accent)" />
                  </svg>
                  <p className="text-xs text-[var(--ink-secondary)]">No events scheduled for {formatDisplayDate(anchorDate)}.</p>
                  <Button size="sm" variant="secondary" onClick={() => openNewEventModal(anchorDate)}>
                    <Plus className="w-3.5 h-3.5" />
                    Add Event Details
                  </Button>
                </div>
              ) : (
                <ul className="divide-y divide-[var(--border-subtle)]/80">
                  {info.events.map((ev) => (
                    <li key={ev.id} className="py-3 flex items-start justify-between gap-3">
                      <div className="border-l-2 border-l-[var(--endfield-accent)] pl-3 min-w-0 flex-1">
                        <p className="text-sm font-semibold text-[var(--ink-primary)]">{ev.title}</p>
                        <p className="text-[11px] font-mono vossan-tabular text-[var(--ink-muted)] mt-0.5">
                          {ev.startTime} – {ev.endTime} · {ev.category}
                        </p>
                        {ev.notes && <p className="text-xs text-[var(--ink-secondary)] mt-1">{ev.notes}</p>}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleDeferEventPlusOne(ev)}
                          aria-label={`Reschedule ${ev.title} forward 1 day`}
                          title="Move +1 day"
                          className="px-2 py-1 font-mono text-[10px] font-semibold border border-[var(--border-subtle)] text-[var(--ink-secondary)] hover:border-[var(--endfield-accent)] hover:text-[var(--endfield-accent)] cursor-pointer transition-colors"
                        >
                          +1d
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditEventModal(ev)}
                          aria-label={`Edit event ${ev.title}`}
                          title="Edit event"
                          className="p-1.5 text-[var(--ink-muted)] hover:text-[var(--endfield-accent)] cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteEvent(ev)}
                          aria-label={`Delete event ${ev.title}`}
                          className="p-1.5 text-[var(--ink-muted)] hover:text-[var(--state-danger)] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="lg:col-span-5 vossan-day-inspector p-4 sm:p-5 space-y-3 min-w-0">
              <div className="flex items-baseline justify-between pb-2 border-b border-[var(--border-subtle)]">
                <h2 className="font-display text-sm font-bold uppercase tracking-[0.08em] text-[var(--ink-primary)]">
                  Tasks & Habits
                </h2>
                <span className="font-mono text-[10.5px] vossan-tabular text-[var(--ink-muted)]">
                  {info.tasks.length} tasks · {info.habitsDone}/{info.habitsScheduled} habits
                </span>
              </div>
              {info.tasks.length === 0 ? (
                <p className="text-xs text-[var(--ink-muted)] py-6">No tasks scheduled for this day.</p>
              ) : (
                <ul className="divide-y divide-[var(--border-subtle)]/75">
                  {info.tasks.map((t) => (
                    <li key={t.id} className="text-xs flex items-center justify-between gap-2 py-2">
                      <button
                        type="button"
                        onClick={(e) => handleCalendarToggleTask(t, e)}
                        aria-pressed={t.completed}
                        aria-label={`${t.completed ? 'Undo' : 'Complete'} ${t.title}`}
                        className="min-w-0 flex-1 flex items-center gap-2 text-left cursor-pointer group/task py-0.5"
                      >
                        {t.completed ? (
                          <CheckCircle2 className="w-4 h-4 text-[var(--signal-emerald)] shrink-0" />
                        ) : (
                          <Circle className="w-4 h-4 shrink-0 text-[var(--ink-muted)] group-hover/task:text-[var(--endfield-accent)] transition-colors" />
                        )}
                        <span
                          className={`min-w-0 truncate ${
                            t.completed
                              ? 'line-through text-[var(--ink-muted)]'
                              : 'text-[var(--ink-primary)] group-hover/task:text-[var(--endfield-accent)]'
                          }`}
                        >
                          {t.title}
                        </span>
                      </button>
                      <span className="text-[10.5px] font-mono vossan-tabular text-[var(--ink-muted)] shrink-0">
                        {t.block} · {t.estimatedMinutes}m
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        );
      })()}

      </div>

      <Dialog
        open={eventModalOpen}
        onClose={() => {
          setEventModalOpen(false);
          setEditingEvent(null);
        }}
        title={editingEvent ? 'Edit Calendar Event' : 'New Calendar Event'}
      >
        <form onSubmit={handleSaveEvent} className="space-y-4">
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
