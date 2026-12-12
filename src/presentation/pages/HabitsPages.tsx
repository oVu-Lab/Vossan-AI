import { AnimatePresence, motion } from 'motion/react';
import React, { useCallback, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Archive,
  ArrowLeft,
  Edit3,
  Flame,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Shield,
  Trash2,
} from 'lucide-react';
import { addDays, formatShortDate, toDateKey } from '../../domain/dates';
import {
  formatHabitNumber,
  formatHabitProgressLabel,
  HABIT_UNIT_PRESETS,
  supportsDecimalProgress,
  validateAndParseHabitInput,
} from '../../domain/habitProgress';
import { buildHabitHeatmap, calculateHabitStats } from '../../domain/habits';
import { HabitCreateSchema } from '../../domain/schemas';
import type { Habit, HabitFrequencyType } from '../../domain/types';
import { HabitProgressControl } from '../components/HabitProgressControl';
import { useApp } from '../context/AppContext';
import { useRegisterContextualUtility } from '../context/ContextualUtilityContext';
import { triggerMicroHaptic, useScrollRestoration, MECHA_SPRING_SNAPPY } from '../design-system/interactionCraft';
import { emitMechaVfx } from '../design-system/MechaVfxLayer';
import { playInterfaceSound } from '../design-system/sound';
import { useSyncedQueryParam } from '../hooks/useUrlSyncedState';
import {
  Button,
  ConfirmDialog,
  Dialog,
  EmptyState,
  ErrorState,
  Input,
  PageHeader,
  ProgressRing,
  SectionHeader,
  SegmentedTabs,
  Select,
  TextArea,
} from '../design-system/primitives';
import { ChamferPanel, CommandHeader, CornerBrackets, SegmentedGauge, TelemetryMetric } from '../design-system/hud';
import { useHudIntensity } from '../design-system/useHudIntensity';

const WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const HABIT_COLORS = ['#2E8BFF', '#10E89A', '#F5B731', '#C084FC', '#38D9A9', '#FF6B2C'];
const HABIT_CATEGORIES = ['Mindfulness', 'Learning', 'Movement', 'Planning', 'Focus', 'Health', 'Creativity', 'Social'];
const HABIT_BLUEPRINTS: Array<{
  name: string;
  description: string;
  category: string;
  color: string;
  frequencyType: HabitFrequencyType;
  targetValue: number;
  unit: string;
}> = [
  {
    name: 'Deep Work Block',
    description: 'Single uninterrupted focus session before checking messages.',
    category: 'Focus',
    color: '#2E8BFF',
    frequencyType: 'weekdays',
    targetValue: 45,
    unit: 'min',
  },
  {
    name: 'Daily Movement',
    description: 'Walk, mobility routine, or structured training session.',
    category: 'Movement',
    color: '#10B981',
    frequencyType: 'daily',
    targetValue: 30,
    unit: 'min',
  },
  {
    name: 'Read & Take Notes',
    description: 'Deliberate reading from a book or technical paper.',
    category: 'Learning',
    color: '#FF5A1F',
    frequencyType: 'daily',
    targetValue: 15,
    unit: 'pages',
  },
  {
    name: 'Evening Reset',
    description: 'Review tomorrow’s top 3 tasks and close open loops.',
    category: 'Planning',
    color: '#F0B429',
    frequencyType: 'daily',
    targetValue: 1,
    unit: 'session',
  },
];

/* -------------------------------------------------------------------------- */
/* Screen 8: Habits List & Tracker Page                                       */
/* -------------------------------------------------------------------------- */
export const HabitsPage: React.FC = () => {
  const { data, saveHabit, deleteHabit, logHabitProgress, pushToast } = useApp();
  const [filterTab, setFilterTab] = useSyncedQueryParam<'active' | 'archived' | 'blueprints'>(
    'tab',
    ['active', 'archived', 'blueprints'] as const,
    'active',
  );
  const [categoryFilter, setCategoryFilter] = useSyncedQueryParam<string>('cat', null, 'all');
  const rosterScrollRef = React.useRef<HTMLDivElement | null>(null);
  useScrollRestoration('habits-roster', rosterScrollRef);
  const [frequencyFilter, setFrequencyFilter] = useState<'all' | 'daily' | 'weekly'>('all');
  const [completionFilter, setCompletionFilter] = useState<'all' | 'remaining'>('all');
  const [quickName, setQuickName] = useState('');
  const [quickCadence, setQuickCadence] = useState<'daily' | 'weekly_target'>('daily');
  const [savingQuick, setSavingQuick] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Habit | null>(null);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('Learning');
  const [color, setColor] = useState(HABIT_COLORS[0]);
  const [frequencyType, setFrequencyType] = useState<HabitFrequencyType>('daily');
  const [selectedWeekdays, setSelectedWeekdays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [weeklyTarget, setWeeklyTarget] = useState('4');
  const [customIntervalDays, setCustomIntervalDays] = useState('2');
  const [targetValue, setTargetValue] = useState('1');
  const [unit, setUnit] = useState('session');
  const [startDate, setStartDate] = useState(toDateKey());
  const [endDate, setEndDate] = useState('');
  const [reminderTime, setReminderTime] = useState('');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDeleteHabit, setConfirmDeleteHabit] = useState<Habit | null>(null);
  const [deletingHabit, setDeletingHabit] = useState(false);

  const today = toDateKey();

  const filteredHabits = useMemo(() => {
    if (!data) return [];
    return data.habits
      .filter((h) => (filterTab === 'archived' ? h.archived : !h.archived))
      .filter((h) => categoryFilter === 'all' || h.category === categoryFilter)
      .filter((h) => {
        if (frequencyFilter === 'all') return true;
        if (frequencyFilter === 'daily') return h.frequencyType === 'daily';
        return h.frequencyType !== 'daily';
      })
      .filter((h) => {
        if (filterTab !== 'active' || completionFilter !== 'remaining') return true;
        return !calculateHabitStats(h, data.habitLogs, today).todayCompleted;
      });
  }, [data, filterTab, categoryFilter, frequencyFilter, completionFilter, today]);

  const openNewWithPrefill = useCallback(
    (prefillName = '', prefillFreq: HabitFrequencyType = 'daily') => {
      setEditing(null);
      setName(prefillName);
      setDescription('');
      setCategory('Learning');
      setColor(HABIT_COLORS[0]);
      setFrequencyType(prefillFreq);
      setSelectedWeekdays([1, 2, 3, 4, 5]);
      setWeeklyTarget('4');
      setCustomIntervalDays('2');
      setTargetValue('1');
      setUnit('session');
      setStartDate(today);
      setEndDate('');
      setReminderTime('');
      setNotes('');
      setFormError(null);
      setModalOpen(true);
    },
    [today],
  );

  const openNew = useCallback(() => openNewWithPrefill('', 'daily'), [openNewWithPrefill]);

  const categories = useMemo(
    () => (data ? ['all', ...Array.from(new Set(data.habits.map((h) => h.category)))] : ['all']),
    [data],
  );
  const activeCount = useMemo(() => (data ? data.habits.filter((h) => !h.archived).length : 0), [data]);
  const archivedCount = useMemo(() => (data ? data.habits.filter((h) => h.archived).length : 0), [data]);

  const habitsUtilityConfig = useMemo(
    () =>
      data
        ? {
            id: 'habits',
            title: 'Habit Tools',
            subtitle: `${filteredHabits.length} shown`,
            groups: [
              {
                id: 'habit-actions',
                items: [
                  {
                    id: 'habit-new',
                    kind: 'action' as const,
                    label: 'New Habit',
                    icon: 'plus' as const,
                    emphasis: 'primary' as const,
                    onSelect: openNew,
                  },
                ],
              },
              {
                id: 'habit-status',
                title: 'Status',
                layout: 'chips' as const,
                items: [
                  {
                    id: 'habit-active',
                    kind: 'action' as const,
                    label: `Active (${activeCount})`,
                    shortLabel: `Active ${activeCount}`,
                    icon: 'repeat' as const,
                    active: filterTab === 'active',
                    onSelect: () => setFilterTab('active'),
                  },
                  {
                    id: 'habit-archived',
                    kind: 'action' as const,
                    label: `Archived (${archivedCount})`,
                    shortLabel: `Arch ${archivedCount}`,
                    icon: 'archive' as const,
                    active: filterTab === 'archived',
                    onSelect: () => setFilterTab('archived'),
                  },
                ],
              },
              ...(categories.length > 2
                ? [
                    {
                      id: 'habit-categories',
                      title: 'Category',
                      layout: 'chips' as const,
                      items: categories.slice(0, 6).map((cat) => ({
                        id: `habit-cat-${cat}`,
                        kind: 'action' as const,
                        label: cat === 'all' ? 'All' : cat,
                        active: categoryFilter === cat,
                        onSelect: () => setCategoryFilter(cat),
                      })),
                    },
                  ]
                : []),
              {
                id: 'habit-related',
                title: 'Related',
                items: [
                  {
                    id: 'habit-analytics',
                    kind: 'link' as const,
                    label: 'Consistency',
                    icon: 'barChart' as const,
                    to: '/analytics',
                  },
                  {
                    id: 'habit-planner',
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
    [data, filteredHabits.length, openNew, activeCount, archivedCount, filterTab, categories, categoryFilter],
  );
  useRegisterContextualUtility(habitsUtilityConfig);

  if (!data) return null;

  const openEdit = (h: Habit) => {
    setEditing(h);
    setName(h.name);
    setDescription(h.description);
    setCategory(h.category);
    setColor(h.color);
    setFrequencyType(h.frequencyType);
    setSelectedWeekdays(h.selectedWeekdays);
    setWeeklyTarget(String(h.weeklyTarget));
    setCustomIntervalDays(String(h.customIntervalDays ?? 2));
    setTargetValue(String(h.targetValue));
    setUnit(h.unit);
    setStartDate(h.startDate);
    setEndDate(h.endDate ?? '');
    setReminderTime(h.reminderTime ?? '');
    setNotes(h.notes);
    setFormError(null);
    setModalOpen(true);
  };

  const toggleWeekday = (wd: number) => {
    setSelectedWeekdays((prev) =>
      prev.includes(wd) ? (prev.length > 1 ? prev.filter((x) => x !== wd) : prev) : [...prev, wd].sort(),
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericTarget = Number(targetValue);
    if (!Number.isFinite(numericTarget) || numericTarget <= 0) {
      setFormError('Daily target must be a positive number (e.g., 1, 30, or 2.5).');
      return;
    }
    const parsed = HabitCreateSchema.safeParse({
      name,
      description,
      category,
      icon: 'compass',
      color,
      frequencyType,
      selectedWeekdays,
      weeklyTarget: Number(weeklyTarget) || 4,
      customIntervalDays: frequencyType === 'custom' ? Number(customIntervalDays) || 2 : undefined,
      targetValue: Math.round(numericTarget * 100) / 100,
      unit,
      startDate,
      endDate: endDate || undefined,
      reminderTime: reminderTime || undefined,
      notes,
    });
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? 'Please check habit details.');
      return;
    }

    setSaving(true);
    try {
      const now = new Date().toISOString();
      await saveHabit({
        id: editing?.id ?? `hab-${Date.now()}`,
        ...parsed.data,
        archived: editing?.archived ?? false,
        paused: editing?.paused ?? false,
        createdAt: editing?.createdAt ?? now,
        updatedAt: now,
      });
      setModalOpen(false);
      pushToast({ title: editing ? 'Habit updated' : 'Habit created', tone: 'success' });
    } catch (err) {
      pushToast({
        title: editing ? 'Could not update habit' : 'Could not create habit',
        description: err instanceof Error ? err.message : 'Please try again.',
        tone: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmedHabitDelete = async () => {
    if (!confirmDeleteHabit) return;
    setDeletingHabit(true);
    try {
      await deleteHabit(confirmDeleteHabit.id, true);
      setConfirmDeleteHabit(null);
    } finally {
      setDeletingHabit(false);
    }
  };

  const activeHabits = data.habits.filter((h) => !h.archived);
  const activeStatsList = activeHabits.map((habit) => ({
    habit,
    stats: calculateHabitStats(habit, data.habitLogs, today),
  }));
  const doneTodayCount = activeStatsList.filter((item) => item.stats.todayCompleted).length;
  const avg30dRate =
    activeStatsList.length === 0
      ? 0
      : Math.round(
          activeStatsList.reduce((sum, item) => sum + item.stats.completionRate30d, 0) / activeStatsList.length,
        );
  const longestActiveStreak = activeStatsList.reduce((max, item) => Math.max(max, item.stats.currentStreak), 0);

  const handleQuickAddHabit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = quickName.trim();
    if (!cleaned || savingQuick) return;
    setSavingQuick(true);
    try {
      const now = new Date().toISOString();
      await saveHabit({
        id: `hab-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        name: cleaned,
        description: '',
        category: 'Focus',
        icon: 'compass',
        color: HABIT_COLORS[data.habits.length % HABIT_COLORS.length],
        frequencyType: quickCadence,
        selectedWeekdays: [1, 2, 3, 4, 5],
        weeklyTarget: 4,
        targetValue: 1,
        unit: 'session',
        startDate: today,
        notes: '',
        archived: false,
        paused: false,
        createdAt: now,
        updatedAt: now,
      });
      setQuickName('');
      setFilterTab('active');
      setCategoryFilter('all');
      playInterfaceSound('toggle');
      triggerMicroHaptic('detent');
      pushToast({ title: `Habit "${cleaned}" added`, tone: 'success' });
    } catch (err) {
      pushToast({
        title: 'Could not create habit',
        description: err instanceof Error ? err.message : 'Please try again.',
        tone: 'error',
      });
    } finally {
      setSavingQuick(false);
    }
  };

  const handleToggleHabitDate = async (
    habit: Habit,
    dateKey: string,
    currentlyCompleted: boolean,
    event?: React.MouseEvent<HTMLElement>,
  ) => {
    const rect = event?.currentTarget?.getBoundingClientRect();
    const x = rect && rect.width > 0 ? rect.left + rect.width / 2 : window.innerWidth / 2;
    const y = rect && rect.height > 0 ? rect.top + rect.height / 2 : window.innerHeight * 0.35;
    const nextValue = currentlyCompleted ? 0 : habit.targetValue;
    try {
      await logHabitProgress(habit, dateKey, nextValue);
      if (!currentlyCompleted) {
        playInterfaceSound('complete');
        triggerMicroHaptic('detent');
        emitMechaVfx({
          x,
          y,
          color: dateKey === today ? '#22FF9B' : habit.color,
          xpLabel: dateKey === today ? '+20 XP' : undefined,
          sparkCount: dateKey === today ? 14 : 8,
        });
        pushToast({
          title: dateKey === today ? `${habit.name} logged (+20 XP)` : `${habit.name} backfilled`,
          description: dateKey === today ? undefined : `Recorded for ${formatShortDate(dateKey)} (no retroactive XP).`,
          tone: 'success',
        });
      } else {
        playInterfaceSound('toggle');
        pushToast({
          title: `${habit.name} cleared for ${formatShortDate(dateKey)}`,
          tone: 'info',
        });
      }
    } catch (err) {
      pushToast({
        title: 'Could not update habit log',
        description: err instanceof Error ? err.message : 'Please try again.',
        tone: 'error',
      });
    }
  };

  const handleAddBlueprint = async (bp: (typeof HABIT_BLUEPRINTS)[number]) => {
    const now = new Date().toISOString();
    await saveHabit({
      id: `hab-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: bp.name,
      description: bp.description,
      category: bp.category,
      icon: 'compass',
      color: bp.color,
      frequencyType: bp.frequencyType,
      selectedWeekdays: [1, 2, 3, 4, 5],
      weeklyTarget: 4,
      targetValue: bp.targetValue,
      unit: bp.unit,
      startDate: today,
      notes: '',
      archived: false,
      paused: false,
      createdAt: now,
      updatedAt: now,
    });
    setFilterTab('active');
    setCategoryFilter('all');
    pushToast({ title: `Added "${bp.name}" habit`, tone: 'success' });
  };

  return (
    <div className="flex flex-col gap-2.5 lg:h-full lg:min-h-0">
      <CommandHeader
        code="HB-00"
        title="Habit Tracker"
        telemetryTestId="habits-telemetry-ribbon"
        telemetry={[
          {
            label: 'Active',
            value: activeCount,
            accentColor: 'var(--accent-primary)',
            active: activeCount > 0,
          },
          {
            label: 'Today',
            value: `${doneTodayCount}/${activeCount}`,
            accentColor: 'var(--signal-emerald)',
            active: doneTodayCount > 0,
          },
          {
            label: '30D',
            value: `${avg30dRate}%`,
            accentColor: 'var(--signal-teal)',
            active: avg30dRate > 0,
          },
          {
            label: 'Streak',
            value: `${longestActiveStreak}d`,
            accentColor: 'var(--highlight-primary)',
            active: longestActiveStreak > 0,
          },
        ]}
        actions={
          activeCount > 0 || filterTab !== 'active' ? (
            <button
              type="button"
              onClick={openNew}
              className="vossan-focal-cta min-h-[28px] px-3 py-1 text-[11px]"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Habit</span>
            </button>
          ) : undefined
        }
      />

      {/* Progressive Disclosure: Show 91-Day Signal Matrix only once habits or logs exist */}
      <div className="flex flex-col gap-3 flex-1 min-h-0 min-w-0">
        {(activeCount > 0 || data.habitLogs.length > 0) && (
        <section
          aria-label="91-day signal telemetry"
          data-testid="habits-signal-inspector"
          className="vossan-bay shrink-0 py-2.5 px-3.5 sm:px-4 flex flex-col gap-2 min-w-0"
        >
          {(() => {
            const cells91 = Array.from({ length: 91 }, (_, index) => {
              const dateKey = addDays(today, index - 90);
              const count = data.habitLogs.filter((log) => log.date === dateKey && log.completed).length;
              return { dateKey, count };
            });
            const totalCompletions91 = cells91.reduce((sum, c) => sum + c.count, 0);
            const maxDayCount = Math.max(1, ...cells91.map((c) => c.count));
            return (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-[var(--border-subtle)]">
                  <div className="flex items-center gap-2.5">
                    <span className="endfield-invert-plate">HB-02</span>
                    <h2 className="font-display text-[13px] font-extrabold uppercase tracking-[0.1em] text-[var(--ink-primary)]">
                      91-DAY SIGNAL MATRIX
                    </h2>
                    <span className="hidden sm:inline font-mono text-[10px] font-semibold tabular-nums text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">
                      {totalCompletions91} LOGS · {avg30dRate}% 30D AVG
                    </span>
                  </div>
                  <div className="flex items-center gap-3 font-mono text-[10px] uppercase tracking-[0.09em]">
                    <Link
                      to="/analytics"
                      className="text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline"
                    >
                      Analytics →
                    </Link>
                    <Link
                      to="/planner"
                      className="text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                    >
                      Planner →
                    </Link>
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
                  {/* Horizontal 13-Week x 7-Day Industrial Signal Matrix */}
                  <div className="lg:col-span-8 min-w-0 space-y-1.5">
                    <div
                      role="img"
                      data-testid="habits-signal-matrix-grid"
                      aria-label={`91-day habit completion heatmap with ${totalCompletions91} total completions`}
                      className="grid grid-rows-7 grid-flow-col auto-cols-fr gap-[3px] p-2 bg-[var(--surface-canvas)]/75 border border-[var(--border-subtle)]"
                    >
                      {cells91.map((cell, cellIdx) => {
                        const intensity = cell.count === 0 ? 0 : Math.min(1, 0.34 + (cell.count / maxDayCount) * 0.66);
                        const isTodayCell = cell.dateKey === today;
                        const isInteractiveWindow = cellIdx >= cells91.length - 7 && activeHabits.length > 0;
                        if (isInteractiveWindow) {
                          const incompleteOnDay = activeHabits.find(
                            (h) => !data.habitLogs.some((l) => l.habitId === h.id && l.date === cell.dateKey && l.completed),
                          );
                          const targetHabit = incompleteOnDay ?? activeHabits[0];
                          const alreadyDone = !incompleteOnDay;
                          const actionLabel = alreadyDone
                            ? `Clear ${targetHabit.name} on ${cell.dateKey}`
                            : `Backfill ${targetHabit.name} on ${cell.dateKey}`;
                          return (
                            <button
                              key={cell.dateKey}
                              type="button"
                              data-testid={`signal-matrix-cell-${cell.dateKey}`}
                              onClick={(e) => void handleToggleHabitDate(targetHabit, cell.dateKey, alreadyDone, e)}
                              title={`${cell.dateKey}: ${cell.count} habit${cell.count === 1 ? '' : 's'} completed · Click to ${alreadyDone ? 'clear' : 'backfill'}`}
                              aria-label={`${cell.dateKey}: ${cell.count} completed. ${actionLabel}`}
                              className="h-2 sm:h-2.5 block w-full cursor-pointer transition-transform hover:scale-125 focus-visible:outline focus-visible:outline-1 focus-visible:outline-[var(--accent-primary)]"
                              style={{
                                backgroundColor: cell.count > 0 ? 'var(--accent-primary)' : 'var(--surface-subtle)',
                                opacity: cell.count > 0 ? intensity : 0.85,
                                boxShadow: cell.count > 0 ? '0 0 6px rgba(44, 246, 255, 0.35)' : undefined,
                                outline: isTodayCell
                                  ? '1px solid var(--highlight-primary)'
                                  : '1px solid rgba(44, 246, 255, 0.28)',
                              }}
                            />
                          );
                        }
                        return (
                          <span
                            key={cell.dateKey}
                            title={`${cell.dateKey}: ${cell.count} habit${cell.count === 1 ? '' : 's'} completed`}
                            className="h-2 sm:h-2.5 block"
                            style={{
                              backgroundColor: cell.count > 0 ? 'var(--accent-primary)' : 'var(--surface-subtle)',
                              opacity: cell.count > 0 ? intensity : 0.72,
                              boxShadow: cell.count > 0 ? '0 0 6px rgba(44, 246, 255, 0.35)' : undefined,
                              outline: isTodayCell ? '1px solid var(--highlight-primary)' : undefined,
                            }}
                          />
                        );
                      })}
                    </div>
                    <div className="flex items-center justify-between font-mono text-[9px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">
                      <span>90D AGO</span>
                      <span className="inline-flex items-center gap-1">
                        <span>LOW</span>
                        <span className="h-2 w-2 bg-[var(--surface-subtle)] border border-[var(--border-subtle)]" />
                        <span className="h-2 w-2 bg-[var(--accent-primary)] opacity-45" />
                        <span className="h-2 w-2 bg-[var(--accent-primary)] opacity-75" />
                        <span className="h-2 w-2 bg-[var(--accent-primary)]" />
                        <span>PEAK</span>
                      </span>
                      <span>TODAY</span>
                    </div>
                  </div>

                  {/* Compact 30-Day Consistency Leader Bars */}
                  <div className="lg:col-span-4 min-w-0 lg:border-l lg:border-[var(--border-subtle)] lg:pl-4 space-y-2">
                    <span className="block font-mono text-[9.5px] uppercase tracking-[0.14em] text-[var(--ink-muted)]">
                      30-DAY CONSISTENCY
                    </span>
                    {activeStatsList.length === 0 ? (
                      <p className="text-xs text-[var(--ink-muted)]">
                        Activate a protocol below to populate 30-day cadence telemetry.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {activeStatsList.slice(0, 3).map(({ habit, stats }) => (
                          <div key={habit.id} className="space-y-1">
                            <div className="flex items-baseline justify-between gap-2">
                              <Link
                                to={`/habits/${habit.id}`}
                                className="truncate text-xs font-medium text-[var(--ink-primary)] hover:text-[var(--accent-primary)] transition-colors"
                              >
                                {habit.name}
                              </Link>
                              <span className="shrink-0 font-mono text-[10.5px] font-semibold tabular-nums text-[var(--ink-primary)]">
                                {stats.completionRate30d}%
                              </span>
                            </div>
                            <SegmentedGauge
                              percent={stats.completionRate30d}
                              segments={12}
                              height={3}
                              color={habit.color}
                              label={`${habit.name} 30-day consistency ${stats.completionRate30d}%`}
                            />
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </>
            );
          })()}
        </section>
        )}

        <section
          aria-label="Operational habit protocols"
          data-testid="habits-protocol-console"
          className="w-full min-w-0 flex-1 min-h-0 flex flex-col gap-2"
        >
          {(activeCount > 0 || filterTab !== 'active') && (
            <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-[var(--border-subtle)]">
              <div className="flex items-center gap-2.5">
                <span className="vossan-mecha-ribbon"><span>HB-01</span></span>
                <h2 className="font-display text-[13px] font-extrabold uppercase tracking-[0.1em] text-[var(--ink-primary)]">
                  {filterTab === 'blueprints' ? 'PROTOCOL BLUEPRINTS' : filterTab === 'archived' ? 'ARCHIVED PROTOCOLS' : 'PROTOCOL ROSTER'}
                </h2>
              </div>
              <SegmentedTabs<'active' | 'archived' | 'blueprints'>
                ariaLabel="Habit status filter"
                active={filterTab}
                onChange={setFilterTab}
                items={[
                  { id: 'active', label: `Active (${activeCount})` },
                  { id: 'archived', label: `Archived (${archivedCount})` },
                  { id: 'blueprints', label: 'Blueprints' },
                ]}
              />
            </div>
          )}
            {filterTab === 'active' && (
              <form
                onSubmit={(e) => void handleQuickAddHabit(e)}
                data-testid="habits-quick-add-form"
                className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 px-2.5 py-1.5 border border-[var(--border-subtle)] bg-[var(--surface-panel)]/70 chamfer-xs"
              >
                <input
                  type="text"
                  value={quickName}
                  onChange={(e) => setQuickName(e.target.value)}
                  placeholder="Quick-add habit (e.g., Stretch 10m) and press Enter…"
                  aria-label="Quick add habit name"
                  data-testid="habits-quick-add-input"
                  className="flex-1 min-w-[160px] bg-transparent px-1.5 py-1 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none"
                />
                <div className="inline-flex items-center gap-0.5 shrink-0" role="group" aria-label="Quick habit cadence">
                  {([
                    ['daily', 'Daily'],
                    ['weekly_target', 'Weekly'],
                  ] as const).map(([val, lbl]) => (
                    <button
                      key={val}
                      type="button"
                      aria-pressed={quickCadence === val}
                      onClick={() => setQuickCadence(val)}
                      className={`px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.06em] border transition-colors cursor-pointer ${
                        quickCadence === val
                          ? 'border-[var(--accent-primary)]/60 bg-[var(--accent-soft)] text-[var(--accent-strong)] dark:text-[var(--accent-primary)] font-semibold'
                          : 'border-[var(--border-subtle)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
                <Button size="sm" variant="secondary" type="submit" disabled={!quickName.trim() || savingQuick} className="!min-h-[28px] !py-0.5 !px-2.5 shrink-0">
                  <Plus className="w-3 h-3" />
                  Add
                </Button>
                <button
                  type="button"
                  onClick={() => openNewWithPrefill(quickName.trim(), quickCadence)}
                  className="font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--ink-muted)] hover:text-[var(--accent-primary)] px-1.5 py-1 cursor-pointer shrink-0"
                >
                  Details…
                </button>
              </form>
            )}

            {filterTab !== 'blueprints' && activeCount > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Filter by cadence">
                  {filterTab === 'active' && (
                    <div className="inline-flex items-center gap-0.5 mr-1.5 pr-2 border-r border-[var(--border-subtle)]" role="group" aria-label="Filter by completion today">
                      {([
                        ['all', `All (${activeCount})`],
                        ['remaining', `Remaining (${Math.max(0, activeCount - doneTodayCount)})`],
                      ] as const).map(([val, lbl]) => {
                        const selected = completionFilter === val;
                        return (
                          <button
                            key={val}
                            type="button"
                            aria-pressed={selected}
                            data-testid={`habits-completion-filter-${val}`}
                            onClick={() => setCompletionFilter(val)}
                            className={`px-2 py-0.5 chamfer-xs text-[11px] font-medium border transition-colors cursor-pointer ${
                              selected
                                ? 'border-[var(--signal-emerald)]/60 bg-[var(--signal-emerald)]/12 text-[var(--signal-emerald)] font-semibold'
                                : 'border-[var(--border-subtle)] bg-[var(--surface-panel-quiet)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]'
                            }`}
                          >
                            {lbl}
                          </button>
                        );
                      })}
                    </div>
                  )}
                  {(['all', 'daily', 'weekly'] as const).map((freq) => {
                    const selected = frequencyFilter === freq;
                    return (
                      <button
                        key={freq}
                        type="button"
                        onClick={() => setFrequencyFilter(freq)}
                        className={`px-2 py-0.5 chamfer-xs text-[11px] font-medium border transition-colors cursor-pointer ${
                          selected
                            ? 'border-[var(--accent-primary)]/50 bg-[var(--accent-soft)] text-[var(--accent-strong)] dark:text-[var(--accent-primary)]'
                            : 'border-[var(--border-subtle)] bg-[var(--surface-panel-quiet)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]'
                        }`}
                      >
                        {freq === 'all' ? 'All Cadences' : freq === 'daily' ? 'Daily' : 'Weekly / Custom'}
                      </button>
                    );
                  })}
                </div>
                {categories.length > 2 && (
                  <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Filter by category">
                    {categories.map((cat) => {
                      const selected = categoryFilter === cat;
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setCategoryFilter(cat)}
                          className={`px-2 py-0.5 chamfer-xs text-[11px] font-medium border transition-colors cursor-pointer ${
                            selected
                              ? 'border-[var(--accent-primary)]/50 bg-[var(--accent-soft)] text-[var(--accent-strong)] dark:text-[var(--accent-primary)]'
                              : 'border-[var(--border-subtle)] bg-[var(--surface-panel-quiet)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]'
                          }`}
                        >
                          {cat === 'all' ? 'All' : cat}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            <div ref={rosterScrollRef} className="flex-1 min-h-0 overflow-y-auto overscroll-contain mecha-anchor-stream pr-0.5">
            {filterTab === 'active' && activeCount > 0 && filteredHabits.length === 0 ? (
              completionFilter === 'remaining' && categoryFilter === 'all' && frequencyFilter === 'all' ? (
                <div
                  data-testid="habits-all-done-state"
                  className="vossan-bay p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-l-2 border-l-[var(--signal-emerald)]"
                >
                  <div>
                    <p className="font-display text-sm font-bold text-[var(--signal-emerald)]">
                      All habits done for today
                    </p>
                    <p className="text-xs text-[var(--ink-secondary)] mt-0.5">
                      Every active habit ({activeCount}/{activeCount}) is checked off for today.
                    </p>
                  </div>
                  <Button size="sm" variant="secondary" onClick={() => setCompletionFilter('all')}>
                    Show All
                  </Button>
                </div>
              ) : (
                <div className="vossan-bay p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                  <div>
                    <p className="font-display text-sm font-bold text-[var(--ink-primary)]">
                      No habits match the current filter
                    </p>
                    <p className="text-xs text-[var(--ink-secondary)] mt-0.5">
                      Try clearing your cadence, category, or remaining filter to see all {activeCount} active habits.
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setCategoryFilter('all');
                      setFrequencyFilter('all');
                      setCompletionFilter('all');
                    }}
                  >
                    Reset filters
                  </Button>
                </div>
              )
            ) : filterTab === 'blueprints' || (activeCount === 0 && filterTab === 'active') ? (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-0 lg:gap-4 h-full min-h-0 items-stretch">
                {/* LEFT COLUMN (4 cols): Vertical Ignition Spine with Pure-SVG Rhythmic Cadence Scope */}
                <aside
                  aria-label="Habit ignition spine"
                  className="vossan-ignition-spine lg:col-span-4 flex flex-col justify-between gap-4 p-4 sm:p-5"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="vossan-mecha-ribbon"><span>DAILY RITUALS</span></span>
                      <span className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-[var(--ink-muted)]">
                        CADENCE STANDBY
                      </span>
                    </div>

                    {/* Bespoke Pure-SVG Kinetic Rhythm Oscilloscope (distinct from Dashboard dial) */}
                    <div className="relative py-2 border-y border-[var(--border-subtle)]/70">
                      <svg
                        viewBox="0 0 320 92"
                        className="w-full h-[84px] overflow-visible select-none"
                        aria-hidden="true"
                      >
                        <defs>
                          <linearGradient id="gzPulseWave" x1="0%" y1="0%" x2="100%" y2="0%">
                            <stop offset="0%" stopColor="var(--endfield-accent)" stopOpacity="0.18" />
                            <stop offset="42%" stopColor="var(--endfield-accent)" stopOpacity="1" />
                            <stop offset="68%" stopColor="var(--endfield-signal)" stopOpacity="0.95" />
                            <stop offset="100%" stopColor="var(--mecha-acid-lime)" stopOpacity="0.35" />
                          </linearGradient>
                        </defs>
                        {/* Horizontal calibration grid */}
                        <line x1="0" y1="22" x2="320" y2="22" stroke="currentColor" strokeOpacity="0.08" strokeDasharray="3 5" />
                        <line x1="0" y1="46" x2="320" y2="46" stroke="currentColor" strokeOpacity="0.16" />
                        <line x1="0" y1="70" x2="320" y2="70" stroke="currentColor" strokeOpacity="0.08" strokeDasharray="3 5" />
                        {/* 7-day cadence vertical beat bars */}
                        {[24, 68, 112, 156, 200, 244, 288].map((bx, i) => (
                          <g key={bx}>
                            <rect
                              x={bx - 3}
                              y={i === 3 ? 16 : i % 2 === 0 ? 34 : 26}
                              width="6"
                              height={i === 3 ? 60 : i % 2 === 0 ? 24 : 40}
                              fill={i === 3 ? 'var(--endfield-accent)' : 'currentColor'}
                              fillOpacity={i === 3 ? 0.24 : 0.08}
                            />
                            <text
                              x={bx}
                              y="88"
                              textAnchor="middle"
                              fontSize="8"
                              fontFamily="JetBrains Mono, monospace"
                              fill="currentColor"
                              fillOpacity="0.48"
                            >
                              {['M', 'T', 'W', 'T', 'F', 'S', 'S'][i]}
                            </text>
                          </g>
                        ))}
                        {/* Sharp mecha pulse trace */}
                        <polyline
                          points="0,46 56,46 72,46 84,32 96,58 112,46 138,46 148,14 162,74 176,34 188,46 232,46 244,30 256,56 268,46 320,46"
                          fill="none"
                          stroke="url(#gzPulseWave)"
                          strokeWidth="2.2"
                          strokeLinejoin="miter"
                        />
                        <circle cx="148" cy="14" r="3.5" fill="var(--endfield-accent)" />
                      </svg>
                      <div className="mt-1 flex items-center justify-between font-mono text-[9.5px] uppercase tracking-[0.14em] text-[var(--ink-muted)]">
                        <span>RHYTHM LOCK</span>
                        <span className="text-[var(--endfield-accent)] font-semibold">91D MATRIX READY</span>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <h3 className="font-display text-lg sm:text-xl font-bold tracking-tight text-[var(--ink-primary)] leading-snug">
                        Build your first daily habit
                      </h3>
                      <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
                        Start a custom routine here, or latch any 1-click starter protocol on the right to unlock your 91-day signal matrix.
                      </p>
                    </div>
                  </div>

                  <div className="space-y-2 pt-2">
                    <button
                      type="button"
                      onClick={openNew}
                      className="vossan-focal-cta min-h-[42px] px-4 py-2 text-xs w-full justify-center"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Create Custom Habit</span>
                    </button>
                    {archivedCount > 0 && (
                      <button
                        type="button"
                        onClick={() => setFilterTab('archived')}
                        className="w-full vossan-quiet-action px-2.5 py-1.5 chamfer-xs font-mono text-[10px] uppercase tracking-[0.12em]"
                      >
                        View Archived ({archivedCount})
                      </button>
                    )}
                  </div>
                </aside>

                {/* RIGHT COLUMN (8 cols): Stacked Full-Width Horizontal Tactical Protocol Strips (NO 2x2 grid) */}
                <div className="lg:col-span-8 flex flex-col justify-between gap-2.5 py-2 lg:py-1 min-w-0">
                  <div className="flex items-center justify-between gap-2 px-1">
                    <div className="flex items-center gap-2">
                      <span className="h-1.5 w-1.5 bg-[var(--endfield-accent)] shadow-[0_0_6px_var(--endfield-accent)]" aria-hidden="true" />
                      <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.15em] text-[var(--ink-secondary)]">
                        Starter Routines ({HABIT_BLUEPRINTS.length})
                      </p>
                    </div>
                    <span className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-[var(--ink-muted)] hidden sm:inline">
                      INSTANT ACTIVATE
                    </span>
                  </div>

                  <div className="flex flex-col gap-3 flex-1 justify-between pt-0.5">
                    {HABIT_BLUEPRINTS.map((bp, idx) => (
                      <div
                        key={bp.name}
                        style={{ '--strip-accent': bp.color } as React.CSSProperties}
                        className="vossan-protocol-strip group flex-1 px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        {/* Left Index + Human Title + Description */}
                        <div className="flex items-start sm:items-center gap-3.5 min-w-0 flex-1">
                          <span className="shrink-0 font-mono text-[11px] font-bold uppercase tracking-[0.14em] px-2 py-1 border border-[var(--border-subtle)] bg-[var(--surface-canvas)]/70 text-[var(--ink-secondary)]">
                            PR-0{idx + 1}
                          </span>
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <h4 className="font-display text-sm sm:text-[15px] font-bold text-[var(--ink-primary)] truncate">
                                {bp.name}
                              </h4>
                              <span className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-[var(--ink-muted)]">
                                {bp.category} · {bp.frequencyType}
                              </span>
                            </div>
                            <p className="text-[12px] text-[var(--ink-secondary)] truncate">
                              {bp.description}
                            </p>
                          </div>
                        </div>

                        {/* Right Cadence Target + Tactile Activate Latch */}
                        <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0 pl-0 sm:pl-3 sm:border-l sm:border-[var(--border-subtle)]/70">
                          <div className="flex flex-col items-start sm:items-end">
                            <span className="font-mono text-[10px] font-semibold uppercase vossan-tabular text-[var(--ink-primary)]">
                              {bp.targetValue} {bp.unit}
                            </span>
                            <span className="font-mono text-[8.5px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">
                              TARGET
                            </span>
                          </div>
                          <Button
                            size="sm"
                            variant="secondary"
                            className="sm:!min-h-[30px] !py-1 !px-3"
                            onClick={() => void handleAddBlueprint(bp)}
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Add</span>
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ) : filteredHabits.length === 0 ? (
              <div className="flex-1 flex items-center justify-center py-6">
                <EmptyState
                  compact
                  icon={<Flame className="w-4 h-4" />}
                  title="No archived habits"
                />
              </div>
            ) : (
              <div className="space-y-2.5">
                <AnimatePresence initial={false}>
                {filteredHabits.map((habit, idx) => {
                  const stats = calculateHabitStats(habit, data.habitLogs, today);
                  const pct = Math.min(100, Math.round((stats.todayValue / Math.max(0.01, habit.targetValue)) * 100));
                  const recent7 = buildHabitHeatmap(habit, data.habitLogs, 7, today);
                  return (
                    <motion.article
                      key={habit.id}
                      layout
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0, scale: stats.todayCompleted ? [1, 1.012, 1] : 1 }}
                      exit={{ opacity: 0, x: -16, transition: { duration: 0.14 } }}
                      transition={MECHA_SPRING_SNAPPY}
                      className="vossan-bay vossan-interactive group relative py-3.5 px-4 flex flex-col gap-3"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                        {/* Left Editorial Streak Anchor + Habit Specification */}
                        <div className="flex items-start gap-3.5 min-w-0 flex-1">
                          {/* Bold Tabular Streak Numeral Column */}
                          <div
                            className="shrink-0 w-[68px] pl-2.5 border-l-2 flex flex-col justify-center"
                            style={{ borderLeftColor: stats.todayCompleted ? 'var(--signal-emerald)' : habit.color }}
                          >
                            <span className="font-mono text-[9px] font-semibold uppercase tracking-[0.14em] text-[var(--ink-muted)]">
                              STRK
                            </span>
                            <span className="font-hud text-[32px] font-black leading-none tabular-nums text-[var(--ink-primary)] mt-0.5">
                              {stats.currentStreak}
                              <span className="font-mono text-[11px] font-semibold text-[var(--ink-muted)] ml-0.5">
                                {stats.streakUnit === 'weeks' ? 'w' : 'd'}
                              </span>
                            </span>
                          </div>

                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                              <span className="font-mono text-[9.5px] font-semibold uppercase tracking-[0.12em] text-[var(--ink-muted)] tabular-nums">
                                {String(idx + 1).padStart(2, '0')} · {habit.category}
                              </span>
                              <span className="font-mono text-[9.5px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                                {habit.frequencyType.replace('_', ' ')}
                                {habit.paused ? ' · PAUSED' : ''}
                              </span>
                              {stats.todayCompleted && (
                                <span
                                  className="inline-flex items-center px-1.5 py-[1px] bg-[var(--signal-emerald)]/12 border border-[var(--signal-emerald)]/45 font-mono text-[8.5px] font-semibold uppercase tracking-[0.14em] text-[var(--signal-emerald)]"
                                  style={{ clipPath: 'polygon(0 0, 100% 0, calc(100% - 4px) 100%, 0 100%)' }}
                                >
                                  LOCKED
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-2 min-w-0">
                              <Link
                                to={`/habits/${habit.id}`}
                                className="font-display text-base sm:text-[17px] font-bold tracking-tight text-[var(--ink-primary)] hover:text-[var(--accent-primary)] transition-colors truncate"
                              >
                                {habit.name}
                              </Link>
                              <span className="font-mono text-[11px] font-semibold tabular-nums text-[var(--ink-secondary)] shrink-0">
                                {pct}%
                              </span>
                            </div>

                            {habit.description && (
                              <p className="text-xs text-[var(--ink-secondary)] leading-relaxed line-clamp-1">
                                {habit.description}
                              </p>
                            )}

                            {/* Inline 7-Day Signal Pips + Telemetry */}
                            <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5 pt-0.5">
                              <div className="inline-flex items-center gap-1" role="group" aria-label="Last 7 days (click to toggle)">
                                {recent7.map((cell) => (
                                  <button
                                    key={cell.date}
                                    type="button"
                                    data-testid={`habit-backfill-${habit.id}-${cell.date}`}
                                    onClick={(e) => void handleToggleHabitDate(habit, cell.date, cell.completed, e)}
                                    title={`${formatShortDate(cell.date)}: ${cell.completed ? 'Completed — click to clear' : cell.value > 0 ? `${formatHabitNumber(cell.value)} — click to complete` : 'Open — click to backfill'}`}
                                    aria-label={`${habit.name} on ${cell.date}: ${cell.completed ? 'completed' : 'incomplete'}. Click to ${cell.completed ? 'clear' : 'backfill'}`}
                                    aria-pressed={cell.completed}
                                    className="h-3 w-3.5 transition-transform hover:scale-125 cursor-pointer focus-visible:outline focus-visible:outline-1 focus-visible:outline-[var(--accent-primary)]"
                                    style={{
                                      backgroundColor: cell.completed
                                        ? 'var(--signal-emerald)'
                                        : cell.value > 0
                                          ? habit.color
                                          : 'var(--surface-subtle)',
                                      border: cell.date === today ? '1px solid var(--accent-primary)' : '1px solid var(--border-subtle)',
                                    }}
                                  />
                                ))}
                              </div>
                              <div className="flex items-center gap-3 font-mono text-[10px] tabular-nums text-[var(--ink-muted)]">
                                <span>BEST <strong className="text-[var(--ink-secondary)]">{stats.bestStreak}</strong></span>
                                <span>30D <strong className="text-[var(--ink-secondary)]">{stats.completionRate30d}%</strong></span>
                                <span>7D <strong className="text-[var(--ink-secondary)]">{stats.completedLast7d}/{stats.scheduledLast7d}</strong></span>
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* Secondary Management Controls */}
                        <div className="flex items-center gap-0.5 shrink-0 self-end sm:self-start">
                          <Link
                            to={`/habits/${habit.id}`}
                            className="font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline px-2 py-1"
                          >
                            Dossier
                          </Link>
                          <button
                            type="button"
                            onClick={() => openEdit(habit)}
                            aria-label={`Edit ${habit.name}`}
                            className="p-1.5 text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => saveHabit({ ...habit, paused: !habit.paused, updatedAt: new Date().toISOString() })}
                            aria-label={habit.paused ? `Resume ${habit.name}` : `Pause ${habit.name}`}
                            className="p-1.5 text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
                          >
                            {habit.paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                          </button>
                          <button
                            type="button"
                            onClick={() => saveHabit({ ...habit, archived: !habit.archived, updatedAt: new Date().toISOString() })}
                            aria-label={habit.archived ? `Restore ${habit.name}` : `Archive ${habit.name}`}
                            className="p-1.5 text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
                          >
                            {habit.archived ? <RotateCcw className="w-3.5 h-3.5" /> : <Archive className="w-3.5 h-3.5" />}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteHabit(habit)}
                            aria-label={`Delete ${habit.name}`}
                            className="p-1.5 text-[var(--ink-muted)] hover:text-[var(--state-danger)] cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Operational Progress & Instant VFX Trigger Bar */}
                      {!habit.archived && (
                        <div className="sm:pl-[82px]">
                          <HabitProgressControl
                            habit={habit}
                            currentValue={stats.todayValue}
                            completed={stats.todayCompleted}
                            onCommitValue={(nextVal) => logHabitProgress(habit, today, nextVal)}
                            variant="full"
                          />
                        </div>
                      )}
                    </motion.article>
                  );
                })}
                </AnimatePresence>
              </div>
            )}
            </div>
        </section>
      </div>

      {/* Create/Edit Habit Dialog */}
      <Dialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Habit' : 'Create New Habit'}
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleSave} className="space-y-4">
          {formError && <ErrorState message={formError} />}
          <Input label="Habit name" placeholder="e.g., Read 15 pages" value={name} onChange={(e) => setName(e.target.value)} required />
          <Input label="Description" placeholder="Short context or cue" value={description} onChange={(e) => setDescription(e.target.value)} />
          <div className="grid sm:grid-cols-2 gap-4">
            <Select
              label="Category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              options={HABIT_CATEGORIES.map((c) => ({ value: c, label: c }))}
            />
            <Select
              label="Frequency"
              value={frequencyType}
              onChange={(e) => setFrequencyType(e.target.value as HabitFrequencyType)}
              options={[
                { value: 'daily', label: 'Every day' },
                { value: 'weekdays', label: 'Selected weekdays' },
                { value: 'weekly_target', label: 'Weekly frequency target' },
                { value: 'custom', label: 'Custom interval (every N days)' },
              ]}
            />
          </div>

          {frequencyType === 'weekdays' && (
            <div>
              <p className="text-xs font-mono uppercase tracking-[0.08em] text-[var(--ink-secondary)] mb-2">
                Active Weekdays (unselected days count as rest days)
              </p>
              <div className="flex flex-wrap gap-1.5">
                {WEEKDAY_LABELS.map((lbl, idx) => {
                  const active = selectedWeekdays.includes(idx);
                  return (
                    <button
                      key={lbl}
                      type="button"
                      onClick={() => toggleWeekday(idx)}
                      className={`px-3 py-1.5 text-xs font-mono chamfer-xs border cursor-pointer ${
                        active
                          ? 'bg-[var(--accent-primary)] text-[var(--accent-ink)] border-[var(--accent-primary)] font-semibold'
                          : 'bg-[var(--surface-canvas)] text-[var(--ink-secondary)] border-[var(--border-strong)]'
                      }`}
                    >
                      {lbl}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {frequencyType === 'weekly_target' && (
            <Input
              label="Times per week"
              type="number"
              min={1}
              max={7}
              value={weeklyTarget}
              onChange={(e) => setWeeklyTarget(e.target.value)}
            />
          )}

          {frequencyType === 'custom' && (
            <Input
              label="Repeat every N days"
              type="number"
              min={1}
              max={30}
              value={customIntervalDays}
              onChange={(e) => setCustomIntervalDays(e.target.value)}
            />
          )}

          <div className="space-y-2">
            <p className="text-xs font-mono uppercase tracking-[0.08em] text-[var(--ink-secondary)]">
              Tracking Unit Presets
            </p>
            <div className="flex flex-wrap gap-1.5">
              {HABIT_UNIT_PRESETS.map((preset) => {
                const selected = unit.trim().toLowerCase() === preset.unit;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setUnit(preset.unit);
                      if (!editing) {
                        setTargetValue(String(preset.defaultTarget));
                      }
                    }}
                    className={`px-2.5 py-1 text-xs font-mono chamfer-xs border transition-colors cursor-pointer ${
                      selected
                        ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--ink-primary)] font-semibold'
                        : 'border-[var(--border-subtle)] bg-[var(--surface-canvas)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid sm:grid-cols-3 gap-3">
            <Input
              label="Daily target"
              type="number"
              inputMode="decimal"
              step="any"
              min="0.1"
              value={targetValue}
              onChange={(e) => setTargetValue(e.target.value)}
            />
            <Input
              label="Unit"
              placeholder="minutes / pages / liters / session"
              value={unit}
              onChange={(e) => setUnit(e.target.value)}
            />
            <Input label="Reminder (optional)" type="time" value={reminderTime} onChange={(e) => setReminderTime(e.target.value)} />
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <Input label="Start date" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} required />
            <Input label="Optional end date" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
          </div>

          <div>
            <p className="text-xs font-mono uppercase tracking-[0.08em] text-[var(--ink-secondary)] mb-2">Signal Accent</p>
            <div className="flex items-center gap-2.5">
              {HABIT_COLORS.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => setColor(hex)}
                  aria-label={`Select color ${hex}`}
                  className={`w-7 h-7 chamfer-xs cursor-pointer transition-transform ${
                    color === hex ? 'ring-2 ring-offset-2 ring-offset-[var(--surface-elevated)] ring-[var(--ink-primary)] scale-110' : ''
                  }`}
                  style={{ backgroundColor: hex }}
                />
              ))}
            </div>
          </div>

          <TextArea label="Notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setModalOpen(false)} disabled={saving}>Cancel</Button>
            <Button type="submit" disabled={saving}>{saving ? 'Saving...' : editing ? 'Save Habit' : 'Create Habit'}</Button>
          </div>
        </form>
      </Dialog>

      <ConfirmDialog
        open={Boolean(confirmDeleteHabit)}
        title="Delete this habit?"
        description={`"${confirmDeleteHabit?.name ?? ''}" and its logged progress will be permanently removed from this device. This cannot be undone.`}
        confirmLabel="Delete habit"
        busy={deletingHabit}
        onConfirm={() => void handleConfirmedHabitDelete()}
        onCancel={() => setConfirmDeleteHabit(null)}
      />
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* Screen 9: Habit Details & 91-Day Consistency Matrix                        */
/* -------------------------------------------------------------------------- */
export const HabitDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { data, logHabitProgress, useStreakShield, pushToast } = useApp();
  const hudIntensity = useHudIntensity(data?.preferences.hudIntensity);
  const [noteInput, setNoteInput] = useState('');
  const [selectedCellDate, setSelectedCellDate] = useState(toDateKey());
  const [selectedDateAmount, setSelectedDateAmount] = useState('');
  const [selectedDateError, setSelectedDateError] = useState<string | null>(null);
  const heatmapGridRef = useRef<HTMLDivElement>(null);

  const habitDetailUtilityConfig = useMemo(
    () =>
      data && id
        ? {
            id: `habit-detail-${id}`,
            title: 'Habit Detail',
            groups: [
              {
                id: 'habit-detail-nav',
                items: [
                  { id: 'hd-back', kind: 'link' as const, label: 'All Habits', icon: 'arrowLeft' as const, to: '/habits' },
                  { id: 'hd-analytics', kind: 'link' as const, label: 'Analytics', icon: 'barChart' as const, to: '/analytics' },
                  { id: 'hd-planner', kind: 'link' as const, label: 'Daily Planner', icon: 'checkSquare' as const, to: '/planner' },
                ],
              },
            ],
          }
        : null,
    [data, id],
  );
  useRegisterContextualUtility(habitDetailUtilityConfig);

  if (!data) return null;
  const habit = data.habits.find((h) => h.id === id);

  if (!habit) {
    return (
      <EmptyState
        title="Habit not found"
        description="This habit may have been deleted."
        action={<Button onClick={() => navigate('/habits')}>Return to Habits</Button>}
      />
    );
  }

  const today = toDateKey();
  const stats = calculateHabitStats(habit, data.habitLogs, today);
  const heatmap = buildHabitHeatmap(habit, data.habitLogs, 91, today);
  const logs = data.habitLogs
    .filter((l) => l.habitId === habit.id)
    .sort((a, b) => b.date.localeCompare(a.date));

  const selectedLog = logs.find((l) => l.date === selectedCellDate);
  const allowDecimals = supportsDecimalProgress(habit);

  const yesterday = addDays(today, -1);
  const yesterdayLog = logs.find((l) => l.date === yesterday);
  const canShieldYesterday = !yesterdayLog?.completed && !yesterdayLog?.shieldUsed && data.profile.streakShields > 0;

  const handleSelectMatrixDate = (date: string) => {
    setSelectedCellDate(date);
    const existing = logs.find((l) => l.date === date);
    setSelectedDateAmount(existing ? formatHabitNumber(existing.value) : '');
    setNoteInput(existing?.note ?? '');
    setSelectedDateError(null);
  };

  const handleMatrixCellClick = async (
    cellDate: string,
    cellCompleted: boolean,
    isRecent7Day: boolean,
    event: React.MouseEvent<HTMLButtonElement>,
  ) => {
    handleSelectMatrixDate(cellDate);
    if (!isRecent7Day) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const x = rect.width > 0 ? rect.left + rect.width / 2 : window.innerWidth / 2;
    const y = rect.height > 0 ? rect.top + rect.height / 2 : window.innerHeight * 0.35;
    const nextVal = cellCompleted ? 0 : habit.targetValue;
    try {
      await logHabitProgress(habit, cellDate, nextVal);
      if (!cellCompleted) {
        playInterfaceSound('complete');
        triggerMicroHaptic('detent');
        emitMechaVfx({
          x,
          y,
          color: cellDate === today ? '#22FF9B' : habit.color,
          xpLabel: cellDate === today ? '+20 XP' : undefined,
          sparkCount: cellDate === today ? 14 : 8,
        });
        pushToast({
          title: cellDate === today ? `${habit.name} logged (+20 XP)` : `${habit.name} backfilled`,
          description: cellDate === today ? undefined : `Recorded for ${formatShortDate(cellDate)} (no retroactive XP).`,
          tone: 'success',
        });
      } else {
        playInterfaceSound('toggle');
        pushToast({ title: `Cleared ${formatShortDate(cellDate)}`, tone: 'info' });
      }
    } catch (err) {
      pushToast({
        title: 'Could not update habit log',
        description: err instanceof Error ? err.message : 'Please try again.',
        tone: 'error',
      });
    }
  };

  const handleHeatmapKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    const columnCount = 13;
    const nextIndex = event.key === 'ArrowRight' ? index + 1
      : event.key === 'ArrowLeft' ? index - 1
        : event.key === 'ArrowDown' ? index + columnCount
          : event.key === 'ArrowUp' ? index - columnCount
            : index;
    if (nextIndex === index) return;
    event.preventDefault();
    const clampedIndex = Math.max(0, Math.min(heatmap.length - 1, nextIndex));
    handleSelectMatrixDate(heatmap[clampedIndex].date);
    heatmapGridRef.current
      ?.querySelectorAll<HTMLButtonElement>('[role="gridcell"]')
      .item(clampedIndex)
      ?.focus();
  };

  const handleSaveSelectedDate = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = selectedDateAmount.trim();
    let numericVal = selectedLog?.value ?? habit.targetValue;
    if (raw !== '') {
      const parsed = validateAndParseHabitInput(raw, habit);
      if (!parsed.ok || parsed.value === undefined) {
        setSelectedDateError(parsed.error ?? 'Enter a valid numeric amount.');
        return;
      }
      numericVal = parsed.value;
    }
    setSelectedDateError(null);
    await logHabitProgress(habit, selectedCellDate, numericVal, noteInput.trim() || undefined);
    setSelectedDateAmount('');
    setNoteInput('');
  };

  return (
    <div className="space-y-2.5">
      <div>
        <Link to="/habits" className="inline-flex items-center gap-1 font-mono text-[10.5px] uppercase tracking-[0.08em] text-[var(--ink-muted)] hover:text-[var(--accent-primary)] mb-1">
          <ArrowLeft className="w-3 h-3" />
          Back to Habits
        </Link>
        <PageHeader
          kicker={`${habit.category} · ${habit.frequencyType.replace('_', ' ')}`}
          title={habit.name}
          subtitle={habit.description || `Target: ${formatHabitNumber(habit.targetValue)} ${habit.unit}`}
          actions={
            canShieldYesterday ? (
              <Button size="sm" variant="secondary" onClick={() => useStreakShield(habit.id, yesterday)}>
                <Shield className="w-3.5 h-3.5" />
                Shield Yesterday ({data.profile.streakShields})
              </Button>
            ) : undefined
          }
        />
      </div>

      <div className="grid lg:grid-cols-12 gap-3 items-start">
        <div className="lg:col-span-7 space-y-2.5">
          {/* Fast Today Progress Input */}
          <ChamferPanel chamfer="md" accentTop accentColor={habit.color} className="p-3 space-y-1.5">
            <p className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">
              Today&apos;s Progress ({formatShortDate(today)})
            </p>
            <HabitProgressControl
              habit={habit}
              currentValue={stats.todayValue}
              completed={stats.todayCompleted}
              onCommitValue={(nextVal) => logHabitProgress(habit, today, nextVal)}
              variant="full"
            />
          </ChamferPanel>

          {/* Key Metrics */}
          <section className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <TelemetryMetric label="Current" value={`${stats.currentStreak} ${stats.streakUnit}`} accentColor={habit.color} />
            <TelemetryMetric label="Best" value={`${stats.bestStreak} ${stats.streakUnit}`} accentColor="var(--highlight-primary)" />
            <TelemetryMetric label="30-Day" value={`${stats.completionRate30d}%`} accentColor="var(--signal-emerald)" />
            <TelemetryMetric label="Total" value={stats.totalCompletions} accentColor="var(--accent-primary)" />
          </section>

          {/* 13-Week (91-Day) Consistency Matrix */}
          <ChamferPanel chamfer="md" brackets accentTop accentColor={habit.color} className="p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <SectionHeader title="91-Day Consistency Matrix" subtitle="Click any of the last 7 days to toggle/backfill · older days inspect-only" />
              <div className="flex items-center gap-1 font-mono text-[9.5px] uppercase text-[var(--ink-muted)]">
                <span>Less</span>
                {[0, 0.25, 0.5, 0.75, 1].map((op, i) => (
                  <span
                    key={i}
                    className="w-2.5 h-2.5 border border-[var(--border-subtle)]"
                    style={{
                      backgroundColor: i === 0 ? 'var(--surface-subtle)' : habit.color,
                      opacity: i === 0 ? 1 : op,
                    }}
                  />
                ))}
                <span>Full</span>
              </div>
            </div>

            <div ref={heatmapGridRef} role="grid" aria-label="91-day habit completion heatmap. Use arrow keys to navigate." className="grid grid-cols-13 gap-1 overflow-x-auto pb-1">
              {Array.from({ length: Math.ceil(heatmap.length / 13) }, (_, rowIndex) => (
                <div key={rowIndex} role="row" className="contents">
                  {heatmap.slice(rowIndex * 13, rowIndex * 13 + 13).map((cell, colIndex) => {
                    const index = rowIndex * 13 + colIndex;
                    const ratio = Math.min(1, cell.value / Math.max(0.01, habit.targetValue));
                    const percent = Math.round(ratio * 100);
                    const date = new Date(`${cell.date}T12:00:00`);
                    const readout = `${date.toLocaleDateString('en-US', { weekday: 'short' }).toUpperCase()} ${date.toLocaleDateString('en-US', { day: '2-digit', month: 'short' }).toUpperCase()} · ${formatHabitNumber(cell.value)}/${formatHabitNumber(habit.targetValue)} · ${percent}%`;
                    const isSelected = cell.date === selectedCellDate;
                    const isRecent7Day = index >= heatmap.length - 7;
                    return (
                      <button
                        key={cell.date}
                        type="button"
                        role="gridcell"
                        tabIndex={isSelected ? 0 : -1}
                        data-testid={`habit-detail-cell-${cell.date}`}
                        onClick={(event) => void handleMatrixCellClick(cell.date, cell.completed, isRecent7Day, event)}
                        onKeyDown={(event) => handleHeatmapKeyDown(event, index)}
                        title={`${readout}${isRecent7Day ? ' · Click to toggle' : ''}`}
                        aria-label={`${readout}${cell.shieldUsed ? ' · SHIELDED' : ''}${isRecent7Day ? ' · Click to toggle' : ''}`}
                        className={`habit-heatmap-cell group relative min-h-[44px] h-5 w-full min-w-[44px] sm:h-4 sm:min-h-0 sm:min-w-[14px] border transition-transform cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-primary)] ${
                          isSelected
                            ? 'ring-2 ring-[var(--ink-primary)] scale-110 z-10'
                            : cell.shieldUsed
                              ? 'border-[var(--highlight-primary)]'
                              : 'border-[var(--border-subtle)]'
                        }`}
                        style={{
                          backgroundColor: ratio > 0 ? habit.color : 'var(--surface-subtle)',
                          opacity: ratio > 0 ? Math.max(0.14, ratio) : 1,
                          boxShadow: percent === 100 ? `0 0 7px ${habit.color}80` : undefined,
                        }}
                      >
                        {cell.date === today && (
                          <span aria-hidden="true" className={`pointer-events-none absolute inset-0 ${hudIntensity.level !== 'minimal' && !hudIntensity.paused ? 'hud-today-bracket-pulse' : ''}`}>
                            <CornerBrackets color="var(--accent-primary)" size={7} />
                          </span>
                        )}
                        <span role="tooltip" className="pointer-events-none absolute bottom-full left-1/2 z-20 mb-1 hidden -translate-x-1/2 whitespace-nowrap border border-[var(--border-glow)] bg-[var(--surface-elevated)] px-2 py-1 font-mono text-[11px] text-[var(--ink-primary)] group-hover:block group-focus:block">
                          {readout}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>

            <form onSubmit={handleSaveSelectedDate} className="space-y-1.5 pt-2 border-t border-[var(--border-subtle)]">
              <div className="text-[11px] font-mono uppercase tracking-[0.06em] text-[var(--ink-secondary)]">
                Selected: <strong className="text-[var(--ink-primary)]">{formatShortDate(selectedCellDate)}</strong>
                {selectedLog ? ` · ${formatHabitProgressLabel(selectedLog.value, habit.targetValue, habit.unit)}` : ' · No entry'}
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <div className="sm:w-36">
                  <Input
                    type="number"
                    inputMode={allowDecimals ? 'decimal' : 'numeric'}
                    step={allowDecimals ? 'any' : '1'}
                    min="0"
                    aria-label={`Amount in ${habit.unit} for ${selectedCellDate}`}
                    placeholder={`${formatHabitNumber(habit.targetValue)} ${habit.unit}`}
                    value={selectedDateAmount}
                    onChange={(e) => {
                      setSelectedDateAmount(e.target.value);
                      setSelectedDateError(null);
                    }}
                  />
                </div>
                <div className="flex-1">
                  <Input
                    aria-label="Note for selected date"
                    placeholder={`Optional note for ${formatShortDate(selectedCellDate)}...`}
                    value={noteInput}
                    onChange={(e) => setNoteInput(e.target.value)}
                  />
                </div>
                <Button size="sm" type="submit">Save {formatShortDate(selectedCellDate)}</Button>
              </div>
              {selectedDateError && <p className="text-xs text-[var(--state-danger)]">{selectedDateError}</p>}
            </form>
          </ChamferPanel>
        </div>

        {/* Recorded History */}
        <ChamferPanel chamfer="md" className="lg:col-span-5 p-3">
          <SectionHeader title="Recorded History" subtitle={`${logs.length} entries`} />
          {logs.length === 0 ? (
            <p className="text-xs text-[var(--ink-muted)]">No check-ins recorded yet.</p>
          ) : (
            <ul className="divide-y divide-[var(--border-subtle)]">
              {logs.slice(0, 25).map((l) => (
                <li key={l.id} className="py-1.5 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <span className="font-mono tabular-nums font-medium text-[var(--ink-primary)]">{l.date}</span>
                    <span className="text-[10px] font-mono uppercase text-[var(--ink-muted)] ml-2">
                      {l.completed ? 'Done' : l.shieldUsed ? 'Shielded' : 'Partial'}
                    </span>
                    {l.note && <p className="text-[11px] text-[var(--ink-secondary)] truncate">{l.note}</p>}
                  </div>
                  <span className="font-mono tabular-nums text-[11px] text-[var(--ink-secondary)] shrink-0">
                    {formatHabitProgressLabel(l.value, habit.targetValue, habit.unit)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </ChamferPanel>
      </div>
    </div>
  );
};
