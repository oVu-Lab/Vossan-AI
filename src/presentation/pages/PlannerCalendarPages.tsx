import { AnimatePresence, motion } from 'motion/react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  FileText,
  Lock,
  MoreHorizontal,
  Pencil,
  Plus,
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
  triggerMicroHaptic,
  useRovingTabindex,
  useSessionDraft,
  MECHA_SPRING_SNAPPY,
  MECHA_SPRING_DRAWER,
} from '../design-system/interactionCraft';
import { shouldIgnoreKeyboardShortcut, type ShortcutTargetLike } from '../layout/commandPaletteModel';
import { useSyncedQueryParam } from '../hooks/useUrlSyncedState';
import {
  Button,
  ConfirmDialog,
  Dialog,
  ErrorState,
  InlineMarkdown,
  Input,
  MarkdownView,
  SegmentedTabs,
  Select,
  TactileRatingControl,
  TextArea,
} from '../design-system/primitives';
import { CommandHeader } from '../design-system/hud';
import { useModalFocus } from '../design-system/modalFocus';
import { emitMechaVfx } from '../design-system/MechaVfxLayer';
import { playInterfaceSound } from '../design-system/sound';

const BLOCKS: Array<{
  id: DayBlock;
  code: 'AM' | 'PM' | 'EV';
  label: string;
  window: string;
  shortWindow: string;
  accent: string;
}> = [
  { id: 'morning', code: 'AM', label: 'Morning', window: '06:00–12:00', shortWindow: '06–12', accent: 'var(--accent-primary)' },
  { id: 'afternoon', code: 'PM', label: 'Afternoon', window: '12:00–18:00', shortWindow: '12–18', accent: 'var(--highlight-primary)' },
  { id: 'evening', code: 'EV', label: 'Evening', window: '18:00–23:00', shortWindow: '18–23', accent: 'var(--signal-emerald)' },
];

const RULER_START_MINUTES = 6 * 60;
const RULER_END_MINUTES = 23 * 60;
const RULER_SPAN_MINUTES = RULER_END_MINUTES - RULER_START_MINUTES;
const RULER_HOURS = Array.from({ length: 18 }, (_, i) => i);

function getFlightClockSnapshot(): { hours: number; minutes: number; hhmm: string; pct: number; block: DayBlock } {
  const now = new Date();
  const hours = now.getHours();
  const minutes = now.getMinutes();
  const hhmm = `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
  const totalMins = hours * 60 + minutes;
  const pct = Math.max(0, Math.min(100, ((totalMins - RULER_START_MINUTES) / RULER_SPAN_MINUTES) * 100));
  const block: DayBlock = hours < 12 ? 'morning' : hours < 18 ? 'afternoon' : 'evening';
  return { hours, minutes, hhmm, pct, block };
}

const PRIORITY_STRIPE: Record<PriorityLevel, string> = {
  high: 'var(--signal-coral)',
  medium: 'var(--highlight-primary)',
  low: 'var(--ink-muted)',
};

const QUICK_EVENT_TIME_PRESETS = ['09:00', '14:00', '19:00'] as const;

function addOneHour(hhmm: string): string {
  const [rawH, rawM] = hhmm.split(':').map(Number);
  const h = Number.isFinite(rawH) ? rawH : 9;
  const m = Number.isFinite(rawM) ? rawM : 0;
  if (h >= 23) return '23:59';
  return `${String(h + 1).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function formatPlannedMinutes(totalMinutes: number): string {
  if (totalMinutes < 60) return `${totalMinutes}m`;
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

/* -------------------------------------------------------------------------- */
/* Screen 6: Daily Planner Page (Single-Column Chrono-Axis Flight Runway)     */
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
  const [justCompletedTaskIds, setJustCompletedTaskIds] = useState<Record<string, boolean>>({});
  const [dragOverBlock, setDragOverBlock] = useState<DayBlock | null>(null);
  const [openMenuTaskId, setOpenMenuTaskId] = useState<string | null>(null);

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

  const [flightClock, setFlightClock] = useState(getFlightClockSnapshot);
  useEffect(() => {
    const id = window.setInterval(() => {
      setFlightClock(getFlightClockSnapshot());
    }, 60_000);
    return () => window.clearInterval(id);
  }, []);
  const [plannerView, setPlannerView] = useState<'all' | DayBlock>('all');
  const [quickDeployBlock, setQuickDeployBlock] = useState<DayBlock>(() => getFlightClockSnapshot().block);
  const [quickDeployTitle, setQuickDeployTitle] = useSessionDraft<string>('vossan-planner-quick-draft', '');
  const quickInputRef = useRef<HTMLInputElement>(null);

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

  useEffect(() => {
    if (!openMenuTaskId) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenuTaskId(null);
    };
    const handlePointer = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target?.closest('[data-planner-row-menu]')) {
        setOpenMenuTaskId(null);
      }
    };
    document.addEventListener('keydown', handleKey);
    document.addEventListener('pointerdown', handlePointer);
    return () => {
      document.removeEventListener('keydown', handleKey);
      document.removeEventListener('pointerdown', handlePointer);
    };
  }, [openMenuTaskId]);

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

  const openNewTask = useCallback((defaultBlock: DayBlock = 'morning', prefillTitle = '') => {
    setEditingTask(null);
    setTitle(prefillTitle);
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
    setOpenMenuTaskId(null);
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
      if (!editingTask && quickDeployTitle.trim() === parsed.data.title) {
        setQuickDeployTitle('');
      }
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

  const handleToggleTask = async (task: Task, event: React.MouseEvent<HTMLButtonElement>) => {
    const willComplete = !task.completed;
    const rect = event.currentTarget.getBoundingClientRect();
    const vfxX = event.clientX > 0 ? event.clientX : rect.left + rect.width / 2;
    const vfxY = event.clientY > 0 ? event.clientY : rect.top + rect.height / 2;

    try {
      await toggleTask(task);
      playInterfaceSound(willComplete ? 'complete' : 'toggle');
      triggerMicroHaptic(willComplete ? 'confirm' : 'detent');
      if (willComplete) {
        setJustCompletedTaskIds((prev) => ({ ...prev, [task.id]: true }));
        window.setTimeout(() => {
          setJustCompletedTaskIds((prev) => {
            if (!prev[task.id]) return prev;
            const next = { ...prev };
            delete next[task.id];
            return next;
          });
        }, 420);
        emitMechaVfx({
          x: vfxX,
          y: vfxY,
          color: '#22FF9B',
          xpLabel: '+15 XP',
          sparkCount: 14,
        });
        showUndoBanner(`Completed "${task.title}" (+15 XP)`, async () => {
          try {
            await toggleTask({ ...task, completed: true });
          } catch (err) {
            pushToast({
              title: 'Could not undo completion',
              description: err instanceof Error ? err.message : 'Please try again.',
              tone: 'error',
            });
          }
        });
      }
    } catch (err) {
      pushToast({
        title: 'Could not update task',
        description: err instanceof Error ? err.message : 'Please try again.',
        tone: 'error',
      });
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
    presetMinutes = 25,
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
    triggerMicroHaptic('detent');
    pushToast({ title: `Added to ${BLOCKS.find((b) => b.id === targetBlock)?.label ?? targetBlock}`, tone: 'success' });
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
      pushToast({ title: 'Balanced day loaded across Morning, Afternoon & Evening', tone: 'success' });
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
    setOpenMenuTaskId(null);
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
    setOpenMenuTaskId(null);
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
  const activeWindow: DayBlock | null = selectedDate === todayKey ? flightClock.block : null;
  const dayReflections = data.reflections.filter((r) => r.date === selectedDate);

  const activeQuickBlock: DayBlock = plannerView === 'all' ? quickDeployBlock : plannerView;
  const activeQuickBlockLabel = BLOCKS.find((b) => b.id === activeQuickBlock)?.label ?? 'Morning';

  const cycleQuickBlock = () => {
    const order: DayBlock[] = ['morning', 'afternoon', 'evening'];
    const next = order[(order.indexOf(activeQuickBlock) + 1) % order.length];
    triggerMicroHaptic('detent');
    setQuickDeployBlock(next);
    if (plannerView !== 'all') {
      setPlannerView(next);
    }
  };

  const starterPresets: Array<{
    title: string;
    mins: number;
    block: DayBlock;
    timeCoord: string;
    cat: string;
    pri: PriorityLevel;
  }> = [
    { title: 'Deep Focus Block', mins: 45, block: 'morning', timeCoord: '06:00', cat: 'Focus', pri: 'high' },
    { title: 'Inbox & Triage', mins: 20, block: 'morning', timeCoord: '09:00', cat: 'Admin', pri: 'medium' },
    { title: 'Movement & Walk', mins: 25, block: 'afternoon', timeCoord: '12:00', cat: 'Health', pri: 'medium' },
    { title: 'Evening Shutdown', mins: 15, block: 'evening', timeCoord: '18:00', cat: 'Planning', pri: 'low' },
  ];

  const renderTaskRow = (task: Task, blockId: DayBlock, visibleIndex: number, totalVisible: number) => {
    const menuOpen = openMenuTaskId === task.id;
    const flipMenuUp =
      (totalVisible >= 4 && visibleIndex >= totalVisible - 2) ||
      (totalVisible === 3 && visibleIndex === 2);
    return (
      <motion.div
        key={task.id}
        layout
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, x: -12, transition: { duration: 0.14 } }}
        transition={MECHA_SPRING_SNAPPY}
        draggable
        onDragStart={() => {
          setOpenMenuTaskId(null);
          setDraggedTaskId(task.id);
        }}
        onDragEnd={() => {
          setDraggedTaskId(null);
          setDragOverBlock(null);
        }}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.stopPropagation();
          void handleDropOnBlock(blockId, task.id);
        }}
        data-completed={task.completed ? 'true' : 'false'}
        data-just-completed={justCompletedTaskIds[task.id] ? 'true' : undefined}
        style={{ '--habit-accent': task.completed ? 'var(--signal-emerald)' : PRIORITY_STRIPE[task.priority] } as React.CSSProperties}
        className={`group relative vossan-habit-bay px-3.5 py-2.5 flex items-center gap-3 ${menuOpen ? 'z-30' : ''}`}
      >
        {/* Orthographic Spine Node Pip + Hairline Tick (centered at 5.5px on spine; flush to row edge) */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -left-[17px] top-1/2 -translate-y-1/2 h-[5px] w-[5px]"
          style={
            task.completed
              ? { backgroundColor: 'var(--signal-emerald)' }
              : { border: `1px solid ${PRIORITY_STRIPE[task.priority]}`, backgroundColor: 'var(--surface-canvas)' }
          }
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -left-[12px] top-1/2 -translate-y-1/2 w-[12px] h-px bg-[var(--border-subtle)]"
        />
        {/* 1. Completion Toggle */}
        <button
          type="button"
          onClick={(event) => void handleToggleTask(task, event)}
          aria-label={`${task.completed ? 'Undo' : 'Complete'} ${task.title}`}
          className="mecha-hit-expand shrink-0 cursor-pointer p-0.5"
        >
          {task.completed ? (
            <CheckCircle2 className="w-[18px] h-[18px] text-[var(--signal-emerald)]" />
          ) : (
            <Circle className="w-[18px] h-[18px]" style={{ color: PRIORITY_STRIPE[task.priority] }} />
          )}
        </button>

        {/* 2. Title + Quiet Mono Metadata */}
        <div className="min-w-0 flex-1">
          <button
            type="button"
            onClick={() => openEditTask(task)}
            className={`text-left text-[13.5px] font-medium block w-full line-clamp-2 sm:truncate cursor-pointer leading-snug hover:text-[var(--endfield-accent)] transition-colors ${
              task.completed ? 'line-through text-[var(--ink-muted)]' : 'text-[var(--ink-primary)]'
            }`}
          >
            {task.title}
          </button>
          <p className="mt-0.5 font-mono text-[10.5px] text-[var(--ink-muted)] vossan-tabular truncate">
            {task.estimatedMinutes}m{task.category ? ` · ${task.category}` : ''}
          </p>
        </div>

        {/* 3. Right Hover/Focus Actions: Focus -> + Overflow Menu */}
        <div
          data-planner-row-menu
          className="relative flex items-center gap-1.5 shrink-0"
        >
          {!task.completed && (
            <button
              type="button"
              data-testid={`planner-focus-btn-${task.id}`}
              onClick={() => handleLaunchTaskFocus(task)}
              aria-label={`Focus on ${task.title}`}
              className={`inline-flex items-center justify-center gap-1 h-7 w-7 sm:w-auto sm:px-2.5 font-mono text-[10.5px] font-semibold uppercase tracking-[0.06em] border border-[var(--endfield-accent)]/40 text-[var(--endfield-accent)] hover:bg-[var(--endfield-accent)]/10 transition-all cursor-pointer whitespace-nowrap ${
                menuOpen
                  ? 'opacity-100'
                  : 'sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100'
              }`}
            >
              <span className="hidden sm:inline">Focus</span>
              <ArrowRight className="w-3.5 h-3.5 sm:w-3 sm:h-3" aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            aria-label={`More actions for ${task.title}`}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={() => setOpenMenuTaskId(menuOpen ? null : task.id)}
            className={`h-7 w-7 inline-flex items-center justify-center text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-subtle)] transition-all cursor-pointer ${
              menuOpen
                ? 'opacity-100'
                : 'sm:opacity-40 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100'
            }`}
          >
            <MoreHorizontal className="w-4 h-4" />
          </button>

          {menuOpen && (
            <div
              role="menu"
              data-menu-placement={flipMenuUp ? 'up' : 'down'}
              aria-label={`Actions for ${task.title}`}
              className={`absolute right-0 ${flipMenuUp ? 'bottom-full mb-1' : 'top-full mt-1'} z-40 w-44 py-1 border border-[var(--border-strong)] bg-[var(--surface-elevated)] shadow-[var(--shadow-elevated)]`}
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => openEditTask(task)}
                className="w-full px-3 py-1.5 text-left text-xs text-[var(--ink-primary)] hover:bg-[var(--surface-subtle)] flex items-center gap-2 cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5 text-[var(--ink-muted)]" />
                <span>Edit details</span>
              </button>
              {BLOCKS.filter((b) => b.id !== task.block).map((target) => (
                <button
                  key={target.id}
                  type="button"
                  role="menuitem"
                  onClick={() => void handleShiftTaskBlock(task, target.id)}
                  className="w-full px-3 py-1.5 text-left text-xs text-[var(--ink-primary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
                >
                  Move to {target.label}
                </button>
              ))}
              {!task.completed && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => void handleDeferTaskTomorrow(task)}
                  className="w-full px-3 py-1.5 text-left text-xs text-[var(--ink-primary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
                >
                  Defer to tomorrow
                </button>
              )}
              <div className="my-1 border-t border-[var(--border-subtle)]" />
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpenMenuTaskId(null);
                  setConfirmDeleteTask(task);
                }}
                className="w-full px-3 py-1.5 text-left text-xs text-[var(--state-danger)] hover:bg-[var(--state-danger)]/10 flex items-center gap-2 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete</span>
              </button>
            </div>
          )}
        </div>
      </motion.div>
    );
  };

  return (
    <div className="flex flex-col gap-3 lg:h-full lg:min-h-0">
      {/* Pinned CommandHeader (Zero Stat Duplication + Single Focal CTA) */}
      <CommandHeader
        code="PL-01"
        title="Daily Planner"
        subtitle={formatDisplayDate(selectedDate)}
        actions={
          <>
            <div className="inline-flex items-center border border-[var(--border-subtle)] bg-[var(--surface-canvas)]/60">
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
                className="px-2 font-mono text-[10.5px] uppercase tracking-[0.06em] text-[var(--ink-primary)] cursor-pointer min-h-[28px]"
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
            <button
              type="button"
              onClick={() => setDebriefOpen((open) => !open)}
              aria-label="Daily Debrief"
              aria-expanded={debriefOpen}
              aria-controls="planner-debrief-console"
              data-testid="planner-debrief-toggle"
              className="hidden sm:inline-flex items-center gap-1.5 min-h-[28px] px-2.5 font-mono text-[10.5px] uppercase tracking-[0.08em] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] transition-colors cursor-pointer"
            >
              <FileText className="w-3 h-3 text-[var(--endfield-accent)]" aria-hidden="true" />
              <span>Debrief</span>
              {overdueTasks.length > 0 && (
                <span className="font-semibold text-[var(--highlight-primary)] vossan-tabular">
                  {overdueTasks.length}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setAiModalOpen(true)}
              className="hidden sm:inline-flex items-center gap-1.5 min-h-[28px] px-2.5 font-mono text-[10.5px] uppercase tracking-[0.08em] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] transition-colors cursor-pointer"
            >
              <Sparkles className="w-3 h-3 text-[var(--endfield-accent)]" aria-hidden="true" />
              <span>AI Plan</span>
            </button>
            <button
              type="button"
              data-testid="planner-new-task-cta"
              onClick={() => openNewTask(activeQuickBlock)}
              className="vossan-focal-cta min-h-[28px] px-3.5 py-1 text-[11px]"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Task</span>
            </button>
          </>
        }
      />

      {/* 1. Interactive 06:00–23:00 Aerospace Chrono-Ruler */}
      <nav
        aria-label="Day time blocks"
        data-testid="planner-chrono-horizon"
        className="shrink-0 vossan-chrono-ruler flex items-stretch h-[46px] sm:h-[58px] overflow-hidden"
      >
        {/* Left Anchor: ALL DAY Switch */}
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
          className="vossan-chrono-switch shrink-0 px-2.5 sm:px-3.5 flex flex-col justify-center items-start gap-0.5 cursor-pointer"
        >
          <span
            className={`font-hud text-[9.5px] sm:text-[10px] font-bold uppercase tracking-[0.12em] leading-none ${
              plannerView === 'all' ? 'text-[var(--endfield-accent)]' : 'text-[var(--ink-secondary)]'
            }`}
          >
            ALL
          </span>
          <span className="font-mono text-[9.5px] sm:text-[10px] text-[var(--ink-muted)] vossan-tabular leading-none">
            {completedCount}/{dayTasks.length}
          </span>
        </button>

        {/* Main Precision 06:00–23:00 Flight-Time Track */}
        <div className="relative flex-1 min-w-0 grid grid-cols-[6fr_6fr_5fr]">
          {/* Major Hour Coordinate Labels (06:00, 12:00, 18:00, 23:00) */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-[2px] z-10 hidden sm:block font-mono text-[8.5px] font-medium tracking-[0.06em] text-[var(--ink-muted)]/85 vossan-tabular"
          >
            <span className="absolute left-1.5">06:00</span>
            <span className="absolute left-[35.29%] pl-1.5">12:00</span>
            <span className="absolute left-[70.59%] pl-1.5">18:00</span>
            <span className="absolute right-3">23:00</span>
          </div>

          {/* 18 Hourly Graduation Ticks (06:00 -> 23:00) */}
          <svg
            viewBox="0 0 1700 60"
            preserveAspectRatio="none"
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 w-full h-full text-[var(--ink-muted)]"
          >
            {RULER_HOURS.map((hIdx) => {
              const x = hIdx === 17 ? 1698 : hIdx === 0 ? 2 : hIdx * 100;
              const isMajor = hIdx === 0 || hIdx === 6 || hIdx === 12 || hIdx === 17;
              return (
                <g key={hIdx}>
                  <line
                    x1={x}
                    y1={0}
                    x2={x}
                    y2={isMajor ? 13 : 7}
                    stroke="currentColor"
                    strokeWidth="1"
                    strokeOpacity={isMajor ? 0.62 : 0.3}
                    vectorEffect="non-scaling-stroke"
                  />
                  {isMajor && (
                    <line
                      x1={x}
                      y1={47}
                      x2={x}
                      y2={60}
                      stroke="currentColor"
                      strokeWidth="1"
                      strokeOpacity="0.48"
                      vectorEffect="non-scaling-stroke"
                    />
                  )}
                </g>
              );
            })}
          </svg>

          {/* 3 Interactive Flight Zones */}
          {BLOCKS.map((blk, blkIdx) => {
            const items = dayTasks.filter((t) => t.block === blk.id);
            const doneCount = items.filter((t) => t.completed).length;
            const isSelected = plannerView === blk.id;
            const isDropTarget = dragOverBlock === blk.id;
            const plannedPct =
              dayTasks.length > 0 && items.length > 0
                ? Math.max(14, Math.round((items.length / dayTasks.length) * 100))
                : 0;
            const donePct = items.length > 0 ? Math.round((doneCount / items.length) * plannedPct) : 0;
            return (
              <button
                key={blk.id}
                type="button"
                {...getPhaseItemProps(blkIdx + 1)}
                data-testid={`planner-tab-${blk.id}`}
                data-active={isSelected ? 'true' : 'false'}
                data-drop-target={isDropTarget ? 'true' : 'false'}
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
                className="vossan-chrono-zone relative z-10 flex flex-col justify-between px-2 sm:px-3 pt-3.5 sm:pt-4 pb-2 text-left min-w-0 cursor-pointer border-r last:border-r-0 border-[var(--border-subtle)]/55"
              >
                <div className="flex items-baseline justify-between gap-1.5 min-w-0">
                  <div className="flex items-baseline gap-1.5 min-w-0">
                    <span
                      className={`font-hud text-[9.5px] sm:text-[10.5px] font-bold uppercase tracking-[0.08em] sm:tracking-[0.11em] truncate ${
                        isSelected ? 'text-[var(--endfield-accent)]' : 'text-[var(--ink-primary)]'
                      }`}
                    >
                      <span className="sm:hidden">{blk.code}</span>
                      <span className="hidden sm:inline">{blk.label}</span>
                    </span>
                  </div>
                  {items.length > 0 && (
                    <span className="font-mono text-[9.5px] sm:text-[10px] text-[var(--ink-muted)] vossan-tabular shrink-0">
                      {doneCount}/{items.length}
                    </span>
                  )}
                </div>

                {/* Proportional Ruler-Floor Load Strip */}
                <div className="h-[3px] w-full bg-[var(--border-subtle)]/35 relative overflow-hidden">
                  {plannedPct > 0 && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-y-0 left-0 opacity-50"
                      style={{ width: `${plannedPct}%`, backgroundColor: blk.accent }}
                    />
                  )}
                  {donePct > 0 && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-y-0 left-0 bg-[var(--signal-emerald)]"
                      style={{ width: `${donePct}%` }}
                    />
                  )}
                </div>
              </button>
            );
          })}

          {/* Live Real-Time NOW Cursor Needle (anchored to bottom rail, zero label collision) */}
          {selectedDate === todayKey && (
            <div
              data-testid="planner-now-badge"
              aria-label={`Current time ${flightClock.hhmm}`}
              style={{ left: `clamp(4px, ${flightClock.pct}%, calc(100% - 4px))` }}
              className="pointer-events-none absolute bottom-0 h-[18px] z-20"
            >
              <span className="block w-[5px] h-[5px] bg-[var(--signal-emerald)] -translate-x-1/2" />
              <span className="block w-[1.5px] h-[13px] bg-[var(--signal-emerald)] -translate-x-1/2" />
              <span
                className={`hidden sm:inline-block absolute bottom-[4px] font-mono text-[8.5px] font-bold leading-none tracking-[0.04em] vossan-tabular text-[var(--signal-emerald)] bg-[var(--vossan-l1-well)]/95 px-1 py-[1px] whitespace-nowrap ${
                  flightClock.pct > 80 ? 'right-1.5' : 'left-1.5'
                }`}
              >
                {flightClock.hhmm}
              </span>
            </div>
          )}
        </div>
      </nav>

      {/* 2. Asymmetric 8:4 Flight-Deck Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-stretch lg:flex-1 lg:min-h-0">
        {/* Left 8 Cols: Pinned Quick-Add + Vertical Chrono-Spine Runway */}
        <div className="lg:col-span-8 flex flex-col gap-3 min-w-0 lg:h-full lg:min-h-0">
          {/* Streamlined 1-Line Quick-Add Command Well */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleQuickDeploy(activeQuickBlock);
            }}
            data-testid="planner-quick-deploy-form"
            className="shrink-0 vossan-command-well px-2.5 sm:px-3.5 py-2 flex items-center gap-1.5 sm:gap-2.5"
          >
            <input
              ref={quickInputRef}
              type="text"
              value={quickDeployTitle}
              onChange={(e) => setQuickDeployTitle(e.target.value)}
              placeholder="Add a task…"
              aria-label="Quick add task"
              className="flex-1 min-w-0 bg-transparent text-[13px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none"
            />
            <button
              type="button"
              data-testid="planner-quick-block-cycle"
              onClick={cycleQuickBlock}
              title="Click to cycle time block"
              aria-label={`Target block: $<span className="sm:hidden">{activeQuickBlock === "morning" ? "AM" : activeQuickBlock === "afternoon" ? "PM" : "EV"}</span><span className="hidden sm:inline">{activeQuickBlockLabel}</span>. Click to cycle`}
              className="shrink-0 h-7 px-2 sm:px-2.5 font-mono text-[9.5px] sm:text-[10px] uppercase tracking-[0.06em] sm:tracking-[0.08em] border border-[var(--border-subtle)] text-[var(--ink-secondary)] hover:border-[var(--endfield-accent)] hover:text-[var(--ink-primary)] transition-colors cursor-pointer"
            >
              {activeQuickBlockLabel}
            </button>
            <button
              type="button"
              onClick={() => openNewTask(activeQuickBlock, quickDeployTitle.trim())}
              className="hidden sm:inline-flex shrink-0 font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--ink-muted)] hover:text-[var(--endfield-accent)] transition-colors cursor-pointer px-1.5"
            >
              Details
            </button>
            <button
              type="submit"
              disabled={!quickDeployTitle.trim()}
              data-testid="planner-quick-add-submit"
              className="vossan-arm-latch h-7 px-2.5 sm:px-3 text-[10.5px] sm:text-[11px] shrink-0 cursor-pointer disabled:opacity-75 disabled:cursor-not-allowed"
            >
              <Plus className="w-3 h-3" />
              <span>Add</span>
            </button>
          </form>

          {/* Slim Progressive Disclosure Strips (Rendered ONLY When Non-Empty) */}
          {undoBanner && (
            <div
              role="status"
              data-testid="planner-undo-banner"
              className="shrink-0 flex items-center justify-between gap-2 px-3 py-1.5 border-b border-[var(--endfield-accent)]/45 bg-[var(--accent-soft)]/35 text-xs"
            >
              <span className="text-[var(--ink-primary)] truncate">{undoBanner.label}</span>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    const fn = undoBanner.onUndo;
                    setUndoBanner(null);
                    void fn();
                  }}
                  className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--endfield-accent)] hover:underline cursor-pointer"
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
              className="shrink-0 flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--highlight-primary)]/35 text-xs"
            >
              <span className="text-[var(--ink-secondary)]">
                <strong className="font-mono text-[var(--highlight-primary)] vossan-tabular">{yesterdayUnfinished.length}</strong>{' '}
                unfinished {yesterdayUnfinished.length === 1 ? 'task' : 'tasks'} from yesterday
              </span>
              <button
                type="button"
                data-testid="planner-pull-yesterday-btn"
                onClick={() => void handlePullYesterdayUnfinished()}
                className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--highlight-primary)] hover:underline cursor-pointer"
              >
                Pull into today →
              </button>
            </div>
          )}

          {dayEvents.length > 0 && (
            <div
              data-testid="planner-calendar-events-strip"
              className="shrink-0 flex items-center gap-2.5 pb-2 border-b border-[var(--border-subtle)] overflow-x-auto [scrollbar-width:none]"
            >
              <span className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--ink-muted)] shrink-0">
                <Calendar className="w-3 h-3 text-[var(--endfield-accent)]" aria-hidden="true" />
                Events
              </span>
              <div className="flex items-center gap-2 min-w-0">
                {dayEvents.map((ev) => (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => navigate('/calendar')}
                    className="inline-flex items-center gap-1.5 text-xs text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] transition-colors cursor-pointer shrink-0"
                  >
                    <span className="font-mono text-[10px] text-[var(--endfield-accent)] vossan-tabular">{ev.startTime}</span>
                    <span className="max-w-[160px] truncate">{ev.title}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Vertical Chrono-Spine Runway */}
          <section
            aria-label="Daily timeline"
            data-testid="planner-timeline-runway"
            className="flex-1 min-h-0 overflow-y-auto overscroll-contain pr-1"
          >
            <div className="vossan-chrono-spine pb-2">
              {dayTasks.length === 0 ? (
                <div data-testid="planner-launch-day-deck" className="space-y-3 pt-1">
                  <div className="relative flex flex-wrap items-baseline justify-between gap-2 pb-2 border-b border-[var(--border-subtle)]">
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute -left-[17px] top-[5px] h-[5px] w-[5px] bg-[var(--endfield-accent)]"
                    />
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute -left-[12px] top-[7px] w-[10px] h-px bg-[var(--border-subtle)]"
                    />
                    <div className="min-w-0">
                      <h2 className="font-hud text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--ink-primary)]">
                        Today's Runway
                      </h2>
                      <p className="text-xs text-[var(--ink-muted)] mt-0.5">
                        Add a block above or quick-start below.
                      </p>
                    </div>
                    <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--ink-muted)] vossan-tabular shrink-0">
                      4 Starters
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {starterPresets.map((preset) => {
                      const targetBlock = plannerView === 'all' ? preset.block : plannerView;
                      const targetMeta = BLOCKS.find((b) => b.id === targetBlock) ?? BLOCKS[0];
                      return (
                        <div
                          key={preset.title}
                          style={{ '--habit-accent': targetMeta.accent } as React.CSSProperties}
                          className="relative vossan-habit-bay px-3 py-2 flex items-center justify-between gap-2.5"
                        >
                          <span
                            aria-hidden="true"
                            className="pointer-events-none absolute -left-[17px] top-1/2 -translate-y-1/2 h-[5px] w-[5px] border border-[var(--border-strong)] bg-[var(--surface-canvas)]"
                          />
                          <span
                            aria-hidden="true"
                            className="pointer-events-none absolute -left-[12px] top-1/2 -translate-y-1/2 w-[12px] h-px bg-[var(--border-subtle)]"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="text-[13.5px] font-semibold text-[var(--ink-primary)] truncate">
                              {preset.title}
                            </p>
                            <p className="font-mono text-[10px] uppercase tracking-[0.06em] text-[var(--ink-muted)] mt-0.5 flex items-center gap-2">
                              <span className="text-[var(--endfield-accent)] vossan-tabular">{preset.timeCoord}</span>
                              <span>·</span>
                              <span>{preset.cat}</span>
                            </p>
                          </div>
                          <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                            <span className="font-hud text-sm font-bold tabular-nums text-[var(--ink-secondary)]">
                              {preset.mins}m
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                void handleQuickDeploy(
                                  targetBlock,
                                  preset.title,
                                  preset.mins,
                                  preset.cat,
                                  preset.pri,
                                )
                              }
                              className="vossan-arm-latch h-7 px-3 text-[11px] shrink-0 cursor-pointer"
                            >
                              <Plus className="w-3 h-3" />
                              <span>Add</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : plannerView === 'all' ? (
                (() => {
                  const visibleByBlock = BLOCKS.map((blk) => ({
                    blk,
                    items: dayTasks.filter((t) => t.block === blk.id),
                  }));
                  const totalVisible = visibleByBlock.reduce((sum, entry) => sum + entry.items.length, 0);
                  let runningOffset = 0;
                  return (
                    <div className="space-y-5">
                      {visibleByBlock.map(({ blk, items }) => {
                        const blockStartOffset = runningOffset;
                        runningOffset += items.length;
                        const doneInBlock = items.filter((t) => t.completed).length;
                        const blockMins = items.reduce((sum, t) => sum + t.estimatedMinutes, 0);
                        const isActiveWindow = activeWindow === blk.id;
                        const isDropTarget = dragOverBlock === blk.id;

                        if (items.length === 0 && !draggedTaskId) {
                          return null;
                        }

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
                            className={`space-y-2 transition-colors ${
                              isDropTarget ? 'bg-[var(--accent-soft)]/25' : ''
                            }`}
                          >
                            <div className="relative flex items-baseline justify-between gap-2 pb-1.5 border-b border-[var(--border-subtle)]">
                              <span
                                aria-hidden="true"
                                className={`pointer-events-none absolute -left-[17px] top-1/2 -translate-y-1/2 h-[5px] w-[5px] ${
                                  isActiveWindow
                                    ? 'bg-[var(--signal-emerald)]'
                                    : 'border border-[var(--border-strong)] bg-[var(--surface-canvas)]'
                                }`}
                              />
                              <span
                                aria-hidden="true"
                                className="pointer-events-none absolute -left-[12px] top-1/2 -translate-y-1/2 w-[10px] h-px bg-[var(--border-subtle)]"
                              />
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--endfield-accent)]">
                                  {blk.code}
                                </span>
                                <h2 className="font-hud text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--ink-primary)]">
                                  {blk.label}
                                </h2>
                                <span className="font-mono text-[10px] text-[var(--ink-muted)] vossan-tabular">
                                  {blk.window}
                                </span>
                              </div>
                              <span className="font-mono text-[10px] text-[var(--ink-muted)] vossan-tabular shrink-0">
                                {doneInBlock}/{items.length} · {formatPlannedMinutes(blockMins)}
                              </span>
                            </div>

                            {items.length === 0 ? (
                              <div className="py-2 px-3 border border-dashed border-[var(--endfield-accent)]/50 font-mono text-[10.5px] text-[var(--ink-muted)]">
                                Drop here to move to {blk.label}
                              </div>
                            ) : (
                              <div className="space-y-1.5">
                                <AnimatePresence initial={false}>
                                  {items.map((task, idx) => renderTaskRow(task, blk.id, blockStartOffset + idx, totalVisible))}
                                </AnimatePresence>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  );
                })()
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
                      className={`space-y-2.5 ${isDropTarget ? 'bg-[var(--accent-soft)]/25' : ''}`}
                    >
                      <div className="relative flex items-baseline justify-between gap-2 pb-1.5 border-b border-[var(--border-subtle)]">
                        <span
                          aria-hidden="true"
                          className={`pointer-events-none absolute -left-[17px] top-1/2 -translate-y-1/2 h-[5px] w-[5px] ${
                            isActiveWindow
                              ? 'bg-[var(--signal-emerald)]'
                              : 'border border-[var(--border-strong)] bg-[var(--surface-canvas)]'
                          }`}
                        />
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute -left-[12px] top-1/2 -translate-y-1/2 w-[10px] h-px bg-[var(--border-subtle)]"
                        />
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--endfield-accent)]">
                            {blk.code}
                          </span>
                          <h2 className="font-hud text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--ink-primary)]">
                            {blk.label}
                          </h2>
                          <span className="font-mono text-[10px] text-[var(--ink-muted)] vossan-tabular">
                            {blk.window}
                          </span>
                        </div>
                        <span className="font-mono text-[10px] text-[var(--ink-muted)] vossan-tabular shrink-0">
                          {doneInBlock}/{items.length} · {formatPlannedMinutes(blockMins)}
                        </span>
                      </div>

                      {items.length === 0 ? (
                        <div className="py-10 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)]/70">
                          <p className="text-xs text-[var(--ink-muted)]">
                            No tasks scheduled for {blk.label.toLowerCase()} yet.
                          </p>
                          <button
                            type="button"
                            onClick={() => quickInputRef.current?.focus()}
                            className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-[var(--endfield-accent)] hover:underline cursor-pointer"
                          >
                            Focus quick-add ↑
                          </button>
                        </div>
                      ) : (
                        <div className="space-y-1.5">
                          <AnimatePresence initial={false}>
                            {items.map((task, idx) => renderTaskRow(task, blk.id, idx, items.length))}
                          </AnimatePresence>
                        </div>
                      )}
                    </div>
                  );
                })()
              )}
            </div>
          </section>
        </div>

        {/* Right 4 Cols: Sculptural Execution Bay (Zero Phase-Load Duplication) */}
        <aside
          aria-label="Flight clock and active execution bay"
          data-testid="planner-telemetry-rail"
          className="lg:col-span-4 flex flex-col gap-4 min-w-0 lg:border-l lg:border-[var(--border-subtle)]/75 lg:pl-5 pt-3 lg:pt-0 border-t lg:border-t-0 border-[var(--border-subtle)]/75"
        >
          <div className="space-y-4">
            {/* 1. Compact Today's Progress Summary (Zero Clock Duplication) */}
            <div className="vossan-chrono-clock-plate px-3.5 py-3 flex items-center justify-between gap-3">
              <div className="space-y-0.5">
                <span className="font-mono text-[9.5px] font-semibold uppercase tracking-[0.14em] text-[var(--ink-muted)]">
                  TODAY&apos;S PROGRESS
                </span>
                <p className="font-display text-2xl font-bold leading-none tabular-nums text-[var(--ink-primary)]">
                  {completedCount}
                  <span className="text-[var(--ink-muted)] font-medium">/{dayTasks.length}</span>
                  <span className="ml-2 font-mono text-[10.5px] font-normal uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                    {formatPlannedMinutes(totalMinutes)} planned
                  </span>
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--signal-emerald)] shrink-0">
                <span className="h-[5px] w-[5px] bg-[var(--signal-emerald)]" aria-hidden="true" />
                <span>{(activeWindow ?? flightClock.block).toUpperCase()}</span>
              </span>
            </div>

            {/* 1b. Compact Flight-Window Capacity Breakdown (Recessed L1 Well) */}
            <div className="vossan-well px-3.5 py-2.5 space-y-2">
              <div className="flex items-center justify-between font-mono text-[9px] font-semibold uppercase tracking-[0.14em] text-[var(--ink-muted)]">
                <span>SECTOR LOAD</span>
                <span className="vossan-tabular">{dayTasks.length > 0 ? `${Math.round((completedCount / Math.max(1, dayTasks.length)) * 100)}% CLEARED` : 'READY FOR DEPLOY'}</span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {BLOCKS.map((blk) => {
                  const blkTasks = dayTasks.filter((t) => t.block === blk.id);
                  const blkMins = blkTasks.reduce((sum, t) => sum + (t.estimatedMinutes || 0), 0);
                  const blkDone = blkTasks.filter((t) => t.completed).length;
                  const isCurrent = (activeWindow ?? flightClock.block) === blk.id;
                  return (
                    <div
                      key={blk.id}
                      className={`px-2 py-1.5 border ${isCurrent ? 'border-[var(--endfield-accent)]/60 bg-[var(--surface-panel)]' : 'border-[var(--border-subtle)]/70 bg-[var(--surface-panel)]/55'}`}
                    >
                      <span className="block font-mono text-[8.5px] font-bold uppercase tracking-[0.12em] text-[var(--ink-muted)]">
                        {blk.label}
                      </span>
                      <span className="block font-display text-xs font-bold tabular-nums text-[var(--ink-primary)] mt-0.5">
                        {blkTasks.length > 0 ? `${blkDone}/${blkTasks.length}` : '0'}
                        <span className="ml-1 font-mono text-[9px] font-normal text-[var(--ink-muted)]">
                          {blkMins > 0 ? `${blkMins}m` : 'open'}
                        </span>
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* 2. Non-Duplicated Active Execution Slot (Next Up / All Complete / Quick 3-Block Launch) */}
            {(() => {
              const blockOrder: DayBlock[] = ['morning', 'afternoon', 'evening'];
              const incompleteTasks = dayTasks.filter((t) => !t.completed);
              const nextUpTask =
                (activeWindow ? incompleteTasks.find((t) => t.block === activeWindow) : undefined) ??
                blockOrder
                  .map((bId) => incompleteTasks.find((t) => t.block === bId))
                  .find((t): t is Task => Boolean(t)) ??
                incompleteTasks[0] ??
                null;

              if (nextUpTask) {
                const nextBlk = BLOCKS.find((b) => b.id === nextUpTask.block) ?? BLOCKS[0];
                return (
                  <div
                    data-testid="planner-next-up-card"
                    style={{ '--lockon-accent': PRIORITY_STRIPE[nextUpTask.priority] } as React.CSSProperties}
                    className="vossan-chrono-lockon p-3.5 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-mono text-[9.5px] font-semibold uppercase tracking-[0.14em] text-[var(--endfield-accent)]">
                        <span
                          aria-hidden="true"
                          className="h-[5px] w-[5px]"
                          style={{ backgroundColor: PRIORITY_STRIPE[nextUpTask.priority] }}
                        />
                        NEXT UP
                      </span>
                      <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--ink-muted)] vossan-tabular">
                        {nextBlk.code} · {nextUpTask.estimatedMinutes}m
                      </span>
                    </div>

                    <div className="space-y-1">
                      <p className="text-sm font-semibold text-[var(--ink-primary)] leading-snug line-clamp-2">
                        {nextUpTask.title}
                      </p>
                      <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                        {nextUpTask.category || 'Focus'} · {nextUpTask.priority} priority
                      </p>
                    </div>

                    <button
                      type="button"
                      data-testid="planner-next-up-focus-btn"
                      onClick={() => handleLaunchTaskFocus(nextUpTask)}
                      className="vossan-arm-latch w-full h-8 px-3 text-[11px] cursor-pointer"
                    >
                      <span>Launch in Focus</span>
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                );
              }

              if (dayTasks.length > 0 && completedCount === dayTasks.length) {
                return (
                  <div
                    data-testid="planner-all-complete-plate"
                    style={{ '--lockon-accent': 'var(--signal-emerald)' } as React.CSSProperties}
                    className="vossan-chrono-lockon p-3.5 space-y-1.5"
                  >
                    <div className="flex items-center gap-2 text-[var(--signal-emerald)]">
                      <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span className="font-hud text-[11px] font-bold uppercase tracking-[0.14em]">
                        ALL BLOCKS COMPLETE
                      </span>
                    </div>
                    <p className="text-xs text-[var(--ink-secondary)]">
                      {completedCount} of {dayTasks.length} scheduled blocks finished ({formatPlannedMinutes(totalMinutes)}).
                    </p>
                  </div>
                );
              }

              return (
                <div
                  data-testid="planner-quick-template-card"
                  style={{ '--lockon-accent': 'var(--endfield-accent)' } as React.CSSProperties}
                  className="vossan-chrono-lockon p-3.5 space-y-2.5"
                >
                  <p className="font-mono text-[9.5px] font-semibold uppercase tracking-[0.14em] text-[var(--ink-secondary)]">
                    QUICK LAUNCH
                  </p>
                  <p className="text-xs text-[var(--ink-muted)] leading-relaxed">
                    Load a balanced Morning, Afternoon &amp; Evening flight plan in one tap.
                  </p>
                  <button
                    type="button"
                    data-testid="planner-load-balanced-day"
                    onClick={() => void handleLoadBalancedDay()}
                    className="vossan-arm-latch w-full h-8 px-3 text-[11px] cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Load 3-Block Day</span>
                  </button>
                </div>
              );
            })()}
          </div>

          {/* 3. Option B Daily Debrief Ceremony Strip (Non-Blocking +20 XP Once/Day) */}
          <div
            data-testid="planner-debrief-ceremony"
            className="pt-3 border-t border-[var(--border-subtle)]/80 space-y-2"
          >
            {xpSummary.activeDayClosed ? (
              <div className="flex items-center justify-between gap-2">
                <span
                  data-testid="planner-day-settled-status"
                  className="inline-flex items-center gap-1.5 font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--signal-emerald)]"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Debrief Logged (+20 XP)</span>
                </span>
                <button
                  type="button"
                  onClick={() => setDebriefOpen(true)}
                  className="font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--endfield-accent)] hover:underline cursor-pointer shrink-0"
                >
                  Notes →
                </button>
              </div>
            ) : (
              <button
                type="button"
                data-testid="planner-close-day-btn"
                disabled={closingDay}
                onClick={handleCloseDay}
                className="vossan-arm-latch w-full h-8 px-3 text-[10.5px] cursor-pointer disabled:opacity-45"
              >
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{closingDay ? 'Logging Debrief…' : 'Daily Debrief (+20 XP)'}</span>
              </button>
            )}

            <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-[var(--ink-muted)]">
              <span className="truncate">
                {xpSummary.activeDayClosed
                  ? 'Keep earning XP anytime today'
                  : 'Once/day bonus · never locks XP'}
              </span>
              {overdueTasks.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setBottomTab('overdue');
                    setDebriefOpen(true);
                  }}
                  className="text-[var(--highlight-primary)] font-semibold hover:underline cursor-pointer shrink-0 vossan-tabular"
                >
                  {overdueTasks.length} overdue
                </button>
              )}
            </div>
          </div>
        </aside>
      </div>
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
                      <div className="flex items-center gap-2">
                        {xpSummary.activeDayClosed ? (
                          <span
                            data-testid="planner-drawer-settled-status"
                            className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--signal-emerald)]"
                          >
                            <CheckCircle2 className="w-3 h-3" />
                            Debrief Logged (+20 XP)
                          </span>
                        ) : (
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={closingDay}
                            onClick={handleCloseDay}
                            data-testid="planner-drawer-close-day-btn"
                            className="!min-h-[26px] !py-0.5 !px-2 !text-[10px]"
                          >
                            <CheckCircle2 className="w-3 h-3" />
                            {closingDay ? 'Logging...' : 'Daily Debrief (+20 XP)'}
                          </Button>
                        )}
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
                    </div>
                    <div className="mb-1">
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
