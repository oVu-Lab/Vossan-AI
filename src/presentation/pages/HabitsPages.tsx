import { motion } from 'motion/react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  classifyHabitTrackingType,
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
  SegmentedTabs,
  Select,
  TextArea,
} from '../design-system/primitives';
import { CommandHeader, CornerBrackets, SegmentedGauge } from '../design-system/hud';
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
  const [categoryMenuOpen, setCategoryMenuOpen] = useState(false);
  const categoryMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!categoryMenuOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (categoryMenuRef.current && !categoryMenuRef.current.contains(event.target as Node)) {
        setCategoryMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setCategoryMenuOpen(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [categoryMenuOpen]);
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
    playInterfaceSound('toggle');
    triggerMicroHaptic('detent');
    pushToast({ title: `Added "${bp.name}" habit`, tone: 'success' });
  };

  const isEmptyStart = activeCount === 0 && filterTab === 'active';
  const todayPct = activeCount === 0 ? 0 : Math.round((doneTodayCount / activeCount) * 100);

  const renderStarterRows = () => (
    <div className="space-y-2" data-testid="habits-starter-list">
      {HABIT_BLUEPRINTS.map((bp, idx) => (
        <div
          key={bp.name}
          data-testid={`habit-starter-${bp.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}
          className="vossan-protocol-strip group py-2.5 pl-3.5 pr-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
          style={{ '--strip-accent': bp.color } as React.CSSProperties}
        >
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <span className="font-hud text-base font-bold tabular-nums text-[var(--endfield-accent)]/85 shrink-0 w-6 text-center select-none">
              {String(idx + 1).padStart(2, '0')}
            </span>
            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                <h3 className="font-display text-sm font-semibold text-[var(--ink-primary)] truncate">
                  {bp.name}
                </h3>
                <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--ink-muted)]">
                  {bp.category} · {bp.frequencyType}
                </span>
              </div>
              <p className="text-xs text-[var(--ink-secondary)] truncate">
                {bp.description}
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between sm:justify-end gap-2.5 shrink-0">
            <div className="vossan-well px-2.5 py-1 flex items-baseline gap-1">
              <span className="font-hud text-sm font-bold tabular-nums text-[var(--ink-primary)] leading-none">
                {bp.targetValue}
              </span>
              <span className="font-mono text-[9.5px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                {bp.unit}
              </span>
            </div>
            <button
              type="button"
              onClick={() => void handleAddBlueprint(bp)}
              className="vossan-arm-latch h-8 px-3 text-[11px] cursor-pointer"
            >
              <Plus className="w-3 h-3 text-[var(--endfield-accent)]" />
              <span>Arm</span>
            </button>
          </div>
        </div>
      ))}
    </div>
  );

  // Pure-SVG 180-degree Tactical Rhythm Sync Core Arc geometry
  const arcRadius = 82;
  const arcCx = 110;
  const arcCy = 100;
  const arcCircumference = Math.PI * arcRadius;
  const arcOffset = arcCircumference * (1 - todayPct / 100);
  const tipAngle = Math.PI * (1 - todayPct / 100);
  const tipX = arcCx + arcRadius * Math.cos(tipAngle);
  const tipY = arcCy - arcRadius * Math.sin(tipAngle);
  const arcTicks = Array.from({ length: 25 }, (_, i) => {
    const a = Math.PI * (1 - i / 24);
    const isMajor = i % 6 === 0;
    const rOuter = arcRadius + (isMajor ? 10 : 7);
    const rInner = arcRadius + 3;
    return {
      x1: arcCx + rInner * Math.cos(a),
      y1: arcCy - rInner * Math.sin(a),
      x2: arcCx + rOuter * Math.cos(a),
      y2: arcCy - rOuter * Math.sin(a),
      isMajor,
      lit: todayPct > 0 && (i / 24) * 100 <= todayPct + 0.5,
    };
  });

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
          <button
            type="button"
            onClick={openNew}
            className="vossan-focal-cta min-h-[28px] px-3.5 py-1 text-[11px]"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Habit</span>
          </button>
        }
      />

      {/* Asymmetric 2-Column Cockpit Layout: Always-Present 8-Col Command Runway + 4-Col Rhythm Sync Core Bay */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch lg:min-h-0 lg:flex-1 pt-0.5">
        <section
          aria-label={isEmptyStart ? 'Habit setup workspace' : 'Operational habit protocols'}
          data-testid="habits-protocol-console"
          className="lg:col-span-8 min-w-0 flex flex-col gap-2 lg:min-h-0"
        >
          {isEmptyStart ? (
            <>
              <form
                onSubmit={(e) => void handleQuickAddHabit(e)}
                data-testid="habits-quick-add-form"
                className="vossan-command-well flex flex-wrap sm:flex-nowrap items-center gap-2 px-3 py-2 shrink-0"
              >
                <input
                  type="text"
                  value={quickName}
                  onChange={(e) => setQuickName(e.target.value)}
                  placeholder="Quick-add your first habit (e.g., Stretch 10m) and press Enter…"
                  aria-label="Quick add habit name"
                  data-testid="habits-quick-add-input"
                  className="flex-1 min-w-[160px] bg-transparent px-1 py-0.5 text-xs sm:text-[13px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none"
                />
                <div className="inline-flex items-center gap-1 shrink-0" role="group" aria-label="Quick habit cadence">
                  {([
                    ['daily', 'Daily'],
                    ['weekly_target', 'Weekly'],
                  ] as const).map(([val, lbl]) => (
                    <button
                      key={val}
                      type="button"
                      aria-pressed={quickCadence === val}
                      data-active={quickCadence === val ? 'true' : 'false'}
                      onClick={() => setQuickCadence(val)}
                      className="vossan-cockpit-switch px-3 py-1 font-mono text-[10px] uppercase tracking-[0.08em] cursor-pointer"
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
                <button
                  type="submit"
                  disabled={!quickName.trim() || savingQuick}
                  className="vossan-arm-latch h-7 px-3 text-[10.5px] shrink-0 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Plus className="w-3 h-3 text-[var(--endfield-accent)]" />
                  <span>Add</span>
                </button>
                <button
                  type="button"
                  onClick={() => openNewWithPrefill(quickName.trim(), quickCadence)}
                  className="font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--ink-muted)] hover:text-[var(--endfield-accent)] px-1.5 py-1 cursor-pointer shrink-0"
                >
                  Details…
                </button>
              </form>

              <div className="flex-1 min-h-0 flex flex-col gap-2 pt-0.5">
                <div className="flex items-center justify-between gap-2 shrink-0">
                  <div className="flex items-center gap-2">
                    <span className="endfield-invert-plate">HB-01</span>
                    <h2 className="font-display text-xs sm:text-sm font-semibold uppercase tracking-[0.08em] text-[var(--ink-primary)]">
                      1-Click Starter Routines
                    </h2>
                  </div>
                  {archivedCount > 0 && (
                    <button
                      type="button"
                      onClick={() => setFilterTab('archived')}
                      className="font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--ink-secondary)] hover:text-[var(--accent-primary)] cursor-pointer"
                    >
                      Archived ({archivedCount}) →
                    </button>
                  )}
                </div>
                {renderStarterRows()}
              </div>
            </>
          ) : (
            <>
              {/* Single-Line Compact Toolbar: Tabs + Inline Completion/Cadence Filters */}
              <div className="flex flex-wrap lg:flex-nowrap items-center justify-between gap-1.5 pb-1.5 border-b border-[var(--border-subtle)] shrink-0">
                <SegmentedTabs<'active' | 'archived' | 'blueprints'>
                  ariaLabel="Habit status filter"
                  active={filterTab}
                  onChange={setFilterTab}
                  items={[
                    { id: 'active', label: `Active (${activeCount})` },
                    { id: 'archived', label: `Archived (${archivedCount})` },
                    { id: 'blueprints', label: 'Starters' },
                  ]}
                />

                {filterTab !== 'blueprints' && activeCount > 0 && (
                  <div className="flex flex-wrap lg:flex-nowrap items-center gap-1.5 shrink-0">
                    {filterTab === 'active' && (
                      <div
                        className="inline-flex items-center gap-0.5"
                        role="group"
                        aria-label="Filter by completion today"
                      >
                        {([
                          ['all', 'All'],
                          ['remaining', `Left (${Math.max(0, activeCount - doneTodayCount)})`],
                        ] as const).map(([val, lbl]) => {
                          const selected = completionFilter === val;
                          return (
                            <button
                              key={val}
                              type="button"
                              aria-pressed={selected}
                              data-active={selected ? 'true' : 'false'}
                              data-testid={`habits-completion-filter-${val}`}
                              onClick={() => setCompletionFilter(val)}
                              className="vossan-cockpit-switch px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.06em] cursor-pointer whitespace-nowrap"
                            >
                              {lbl}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {/* Slanted Cockpit Switches for Cadence (Zero Native Select) */}
                    <div className="inline-flex items-center gap-0.5" role="group" aria-label="Filter by cadence">
                      {([
                        ['all', 'Any'],
                        ['daily', 'Daily'],
                        ['weekly', 'Weekly'],
                      ] as const).map(([val, lbl]) => (
                        <button
                          key={val}
                          type="button"
                          aria-pressed={frequencyFilter === val}
                          data-active={frequencyFilter === val ? 'true' : 'false'}
                          onClick={() => setFrequencyFilter(val)}
                          className="vossan-cockpit-switch px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.06em] cursor-pointer whitespace-nowrap"
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>

                    {/* Chamfered HUD Category Switch + Absolute Wrapper Popover (Bug #1 Fix) */}
                    {categories.length > 2 && (
                      <div ref={categoryMenuRef} className="relative">
                        <button
                          type="button"
                          data-testid="habits-sector-trigger"
                          aria-expanded={categoryMenuOpen}
                          aria-haspopup="listbox"
                          aria-label="Filter by category"
                          data-active={categoryFilter !== 'all' ? 'true' : 'false'}
                          onClick={() => setCategoryMenuOpen((prev) => !prev)}
                          className="vossan-cockpit-switch px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.06em] cursor-pointer whitespace-nowrap"
                        >
                          {categoryFilter === 'all' ? 'Sector' : categoryFilter} ▾
                        </button>
                        {categoryMenuOpen && (
                          <div
                            data-testid="habits-sector-popover"
                            className="absolute right-0 top-full mt-1.5 z-40 min-w-[152px]"
                          >
                            <div
                              role="listbox"
                              aria-label="Habit category options"
                              className="vossan-well chamfer-xs p-1.5 flex flex-col gap-1 shadow-2xl"
                            >
                              {categories.map((cat) => (
                                <button
                                  key={cat}
                                  type="button"
                                  role="option"
                                  aria-selected={categoryFilter === cat}
                                  data-active={categoryFilter === cat ? 'true' : 'false'}
                                  onClick={() => {
                                    setCategoryFilter(cat);
                                    setCategoryMenuOpen(false);
                                  }}
                                  className="vossan-cockpit-switch w-full text-left px-3 py-1 font-mono text-[10px] uppercase tracking-[0.06em] cursor-pointer"
                                >
                                  {cat === 'all' ? 'All Sectors' : cat}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Sleek 1-Line Quick-Add Habit Bar (Pinned) */}
              {filterTab === 'active' && (
                <form
                  onSubmit={(e) => void handleQuickAddHabit(e)}
                  data-testid="habits-quick-add-form"
                  className="vossan-command-well flex flex-wrap sm:flex-nowrap items-center gap-1.5 px-2.5 py-1.5 shrink-0"
                >
                  <input
                    type="text"
                    value={quickName}
                    onChange={(e) => setQuickName(e.target.value)}
                    placeholder="Quick-add habit (e.g., Stretch 10m) and press Enter…"
                    aria-label="Quick add habit name"
                    data-testid="habits-quick-add-input"
                    className="flex-1 min-w-[150px] bg-transparent px-1 py-0.5 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none"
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
                        data-active={quickCadence === val ? 'true' : 'false'}
                        onClick={() => setQuickCadence(val)}
                        className="vossan-cockpit-switch px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.06em] cursor-pointer"
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                  <button
                    type="submit"
                    disabled={!quickName.trim() || savingQuick}
                    className="vossan-arm-latch h-6 px-2.5 text-[10px] shrink-0 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <Plus className="w-3 h-3 text-[var(--endfield-accent)]" />
                    <span>Add</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openNewWithPrefill(quickName.trim(), quickCadence)}
                    className="font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--ink-muted)] hover:text-[var(--endfield-accent)] px-1 py-0.5 cursor-pointer shrink-0"
                  >
                    Details…
                  </button>
                </form>
              )}

              {/* Primary Scrollable Habit Roster */}
              <div
                ref={rosterScrollRef}
                data-testid="habits-roster-scroll"
                className="flex-1 min-h-0 overflow-y-auto overscroll-contain pr-1"
              >
                {filterTab === 'active' && activeCount > 0 && filteredHabits.length === 0 ? (
                  completionFilter === 'remaining' && categoryFilter === 'all' && frequencyFilter === 'all' ? (
                    <div
                      data-testid="habits-all-done-state"
                      className="py-5 px-4 border-l-2 border-l-[var(--signal-emerald)] bg-[var(--surface-panel)]/60 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3"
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
                    <div className="py-5 px-4 border-l-2 border-l-[var(--border-strong)] bg-[var(--surface-panel)]/60 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                      <div>
                        <p className="font-display text-sm font-bold text-[var(--ink-primary)]">
                          No habits match the current filter
                        </p>
                        <p className="text-xs text-[var(--ink-secondary)] mt-0.5">
                          Clear your cadence, category, or remaining filter to see all {activeCount} active habits.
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
                ) : filterTab === 'blueprints' ? (
                  <div className="space-y-2.5 pt-1">
                    <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">
                      1-Click Starter Routines
                    </p>
                    {renderStarterRows()}
                  </div>
                ) : filteredHabits.length === 0 ? (
                  <div className="flex-1 flex items-center justify-center py-8">
                    <EmptyState compact icon={<Flame className="w-4 h-4" />} title="No archived habits" />
                  </div>
                ) : (
                  <div className="space-y-2 pb-1" data-testid="habits-roster-list">
                    {filteredHabits.map((habit) => {
                      const stats = calculateHabitStats(habit, data.habitLogs, today);
                      const recent7 = buildHabitHeatmap(habit, data.habitLogs, 7, today);
                      const isBinary = classifyHabitTrackingType(habit) === 'binary';
                      return (
                        <motion.article
                          key={habit.id}
                          layout="position"
                          transition={MECHA_SPRING_SNAPPY}
                          data-completed={stats.todayCompleted ? 'true' : 'false'}
                          className="vossan-habit-bay group px-3 py-2.5"
                          style={{
                            '--habit-accent': stats.todayCompleted ? 'var(--signal-emerald)' : habit.color,
                          } as React.CSSProperties}
                        >
                          {/* Subtle upper-right chamfered status tick */}
                          <span
                            aria-hidden="true"
                            className="pointer-events-none absolute top-1.5 right-2.5 h-1 w-3"
                            style={{
                              backgroundColor: stats.todayCompleted ? 'var(--signal-emerald)' : habit.color,
                              opacity: stats.todayCompleted ? 0.9 : 0.45,
                            }}
                          />
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                            {/* Left: Bold HUD Streak Well (w-14, 22px numeral) + Title + Recessed 7-Day LED Backfill */}
                            <div className="flex items-center gap-3 min-w-0 flex-1">
                              <div
                                className="vossan-well-concentric shrink-0 w-14 py-1.5 px-1 text-center chamfer-xs"
                                title={`Best streak: ${stats.bestStreak}${stats.streakUnit === 'weeks' ? 'w' : 'd'}`}
                              >
                                <p
                                  className={`font-hud text-[22px] font-bold tabular-nums leading-none ${
                                    stats.currentStreak > 0 ? 'text-[var(--highlight-primary)]' : 'text-[var(--ink-muted)]'
                                  }`}
                                >
                                  {stats.currentStreak}
                                </p>
                                <p className="font-mono text-[8px] uppercase tracking-[0.14em] text-[var(--ink-muted)] mt-1">
                                  STREAK
                                </p>
                              </div>

                              <div className="min-w-0 flex-1 space-y-1">
                                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                                  <Link
                                    to={`/habits/${habit.id}`}
                                    className="font-display text-sm font-semibold text-[var(--ink-primary)] hover:text-[var(--endfield-accent)] transition-colors truncate"
                                  >
                                    {habit.name}
                                  </Link>
                                  <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                                    {habit.category} · {habit.frequencyType.replace('_', ' ')}
                                    {habit.paused ? ' · Paused' : ''}
                                  </span>
                                </div>

                                {/* Recessed 7-Day LED Backfill Well + 30d Rate */}
                                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                                  <div
                                    className="vossan-well inline-flex items-center gap-1 px-1.5 py-0.5"
                                    role="group"
                                    aria-label="Last 7 days (click to toggle)"
                                  >
                                    {recent7.map((cell) => (
                                      <button
                                        key={cell.date}
                                        type="button"
                                        data-testid={`habit-backfill-${habit.id}-${cell.date}`}
                                        onClick={(e) => void handleToggleHabitDate(habit, cell.date, cell.completed, e)}
                                        title={`${formatShortDate(cell.date)}: ${
                                          cell.completed
                                            ? 'Completed — click to clear'
                                            : cell.value > 0
                                              ? `${formatHabitNumber(cell.value)} — click to complete`
                                              : 'Open — click to backfill'
                                        }`}
                                        aria-label={`${habit.name} on ${cell.date}: ${
                                          cell.completed ? 'completed' : 'incomplete'
                                        }. Click to ${cell.completed ? 'clear' : 'backfill'}`}
                                        aria-pressed={cell.completed}
                                        className="h-2.5 w-3 transition-transform hover:scale-125 cursor-pointer focus-visible:outline focus-visible:outline-1 focus-visible:outline-[var(--accent-primary)]"
                                        style={{
                                          backgroundColor: cell.completed
                                            ? 'var(--signal-emerald)'
                                            : cell.value > 0
                                              ? habit.color
                                              : 'var(--surface-subtle)',
                                          boxShadow: cell.completed ? '0 0 6px rgba(14, 232, 154, 0.5)' : undefined,
                                          border:
                                            cell.date === today
                                              ? '1px solid var(--endfield-accent)'
                                              : '1px solid var(--border-subtle)',
                                        }}
                                      />
                                    ))}
                                  </div>
                                  <span className="font-mono text-[10px] tabular-nums text-[var(--ink-muted)]">
                                    30D <strong className="text-[var(--ink-secondary)]">{stats.completionRate30d}%</strong> · 7D {stats.completedLast7d}/{stats.scheduledLast7d}
                                  </span>
                                </div>
                              </div>
                            </div>

                            {/* Right: Inline Binary Toggle + Subtle Hover/Focus Row Actions */}
                            <div className="flex items-center justify-between sm:justify-end gap-1.5 shrink-0">
                              {isBinary && !habit.archived && (
                                <HabitProgressControl
                                  habit={habit}
                                  currentValue={stats.todayValue}
                                  completed={stats.todayCompleted}
                                  onCommitValue={(nextVal) => logHabitProgress(habit, today, nextVal)}
                                  variant="full"
                                />
                              )}
                              <div className="flex items-center gap-0.5 sm:opacity-55 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity">
                                <button
                                  type="button"
                                  onClick={() => openEdit(habit)}
                                  aria-label={`Edit ${habit.name}`}
                                  title="Edit habit"
                                  className="p-1.5 text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    saveHabit({ ...habit, paused: !habit.paused, updatedAt: new Date().toISOString() })
                                  }
                                  aria-label={habit.paused ? `Resume ${habit.name}` : `Pause ${habit.name}`}
                                  title={habit.paused ? 'Resume' : 'Pause'}
                                  className="p-1.5 text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
                                >
                                  {habit.paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    saveHabit({
                                      ...habit,
                                      archived: !habit.archived,
                                      updatedAt: new Date().toISOString(),
                                    })
                                  }
                                  aria-label={habit.archived ? `Restore ${habit.name}` : `Archive ${habit.name}`}
                                  title={habit.archived ? 'Restore' : 'Archive'}
                                  className="p-1.5 text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
                                >
                                  {habit.archived ? (
                                    <RotateCcw className="w-3.5 h-3.5" />
                                  ) : (
                                    <Archive className="w-3.5 h-3.5" />
                                  )}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteHabit(habit)}
                                  aria-label={`Delete ${habit.name}`}
                                  title="Delete habit"
                                  className="p-1.5 text-[var(--ink-muted)] hover:text-[var(--state-danger)] cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          </div>

                          {/* Numeric / Target Habits: Sleek Hairline Control Row Underneath */}
                          {!isBinary && !habit.archived && (
                            <div className="mt-2">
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
                  </div>
                )}
              </div>
            </>
          )}
        </section>

        {/* Always-Present Right Cockpit Bay: Hero 180-deg Rhythm Sync Core + Framed 91-Day Signal Matrix */}
        <aside
          aria-label="Rhythm sync core and 91-day signal telemetry"
          data-testid="habits-signal-inspector"
          className="lg:col-span-4 min-w-0 flex flex-col justify-between gap-2.5 lg:min-h-0"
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
              <div className="vossan-hud-stage-bay relative flex-1 min-h-0 p-3 flex flex-col justify-between gap-2.5">
                <CornerBrackets size={10} />

                <div className="space-y-2.5">
                  {/* Top Header + Hero 180-Degree Tactical Arc Gauge */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="endfield-invert-plate">HB-02</span>
                        <h2 className="font-display text-xs font-semibold uppercase tracking-[0.1em] text-[var(--ink-primary)] truncate">
                          Rhythm Sync Core
                        </h2>
                      </div>
                      <span
                        data-testid="habits-core-status"
                        className={`font-mono text-[9.5px] font-semibold uppercase tracking-[0.1em] px-1.5 py-0.5 border ${
                          activeCount === 0
                            ? 'border-[var(--border-strong)] text-[var(--ink-muted)]'
                            : todayPct === 100
                              ? 'border-[var(--signal-emerald)]/60 text-[var(--signal-emerald)] bg-[var(--signal-emerald)]/10'
                              : 'border-[var(--endfield-accent)]/50 text-[var(--endfield-accent)] bg-[var(--endfield-accent)]/10'
                        }`}
                      >
                        {activeCount === 0 ? 'STANDBY' : todayPct === 100 ? 'LOCKED' : 'LIVE'}
                      </span>
                    </div>

                    {/* Pure-SVG 180° Tactical Arc Gauge */}
                    <div className="relative flex flex-col items-center pt-0.5" data-testid="habits-rhythm-arc">
                      <svg
                        viewBox="0 0 220 118"
                        className="w-full max-w-[224px] h-[114px] overflow-visible select-none"
                        role="img"
                        aria-label={`Daily rhythm sync ${todayPct} percent, ${doneTodayCount} of ${activeCount} habits completed`}
                      >
                        <defs>
                          <linearGradient id="gzRhythmArcGrad" x1="0%" y1="50%" x2="100%" y2="50%">
                            <stop offset="0%" stopColor="var(--endfield-accent)" />
                            <stop offset="100%" stopColor="var(--signal-emerald)" />
                          </linearGradient>
                          <radialGradient id="gzRhythmBloom" cx="50%" cy="82%" r="62%">
                            <stop
                              offset="0%"
                              stopColor={todayPct >= 100 ? 'var(--signal-emerald)' : 'var(--endfield-accent)'}
                              stopOpacity={todayPct > 0 ? '0.24' : '0.1'}
                            />
                            <stop offset="100%" stopColor="transparent" stopOpacity="0" />
                          </radialGradient>
                        </defs>

                        {/* Volumetric Radial Stage Bloom */}
                        <ellipse cx="110" cy="96" rx="88" ry="62" fill="url(#gzRhythmBloom)" />

                        {/* 24 Graduated Calibration Ticks */}
                        {arcTicks.map((t, i) => (
                          <line
                            key={i}
                            x1={t.x1}
                            y1={t.y1}
                            x2={t.x2}
                            y2={t.y2}
                            stroke={t.lit ? 'var(--endfield-accent)' : 'var(--ink-muted)'}
                            strokeOpacity={t.lit ? 0.95 : t.isMajor ? 0.55 : 0.28}
                            strokeWidth={t.isMajor ? 1.6 : 1}
                          />
                        ))}

                        {/* Inner Dashed Telemetry Ring */}
                        <path
                          d={`M ${arcCx - 66} ${arcCy} A 66 66 0 0 1 ${arcCx + 66} ${arcCy}`}
                          fill="none"
                          stroke="var(--border-strong)"
                          strokeOpacity="0.45"
                          strokeWidth="1"
                          strokeDasharray="2 4"
                        />

                        {/* Machined Semicircular Base Track */}
                        <path
                          d={`M ${arcCx - arcRadius} ${arcCy} A ${arcRadius} ${arcRadius} 0 0 1 ${arcCx + arcRadius} ${arcCy}`}
                          fill="none"
                          stroke="var(--surface-subtle)"
                          strokeWidth="7"
                          strokeLinecap="butt"
                        />

                        {/* Active Glowing Cryo-Cyan -> Emerald Energy Arc */}
                        <path
                          d={`M ${arcCx - arcRadius} ${arcCy} A ${arcRadius} ${arcRadius} 0 0 1 ${arcCx + arcRadius} ${arcCy}`}
                          fill="none"
                          stroke="url(#gzRhythmArcGrad)"
                          strokeWidth="7"
                          strokeLinecap="butt"
                          strokeDasharray={arcCircumference}
                          strokeDashoffset={arcOffset}
                          className="transition-all duration-500 ease-out"
                          style={{
                            filter: todayPct > 0 ? 'drop-shadow(0 0 6px rgba(0, 240, 255, 0.55))' : undefined,
                          }}
                        />

                        {/* Glowing Tip Reticle Dot */}
                        <circle
                          cx={tipX}
                          cy={tipY}
                          r={todayPct > 0 ? 4.5 : 3}
                          fill={todayPct >= 100 ? 'var(--signal-emerald)' : 'var(--endfield-accent)'}
                          style={{
                            filter: 'drop-shadow(0 0 6px var(--endfield-accent))',
                          }}
                        />
                        {todayPct > 0 && (
                          <circle
                            cx={tipX}
                            cy={tipY}
                            r="8"
                            fill="none"
                            stroke="var(--endfield-accent)"
                            strokeOpacity="0.45"
                            strokeWidth="1"
                          />
                        )}

                        {/* Baseline Horizon Rule + Scale Endpoints */}
                        <line
                          x1="18"
                          y1={arcCy + 6}
                          x2="202"
                          y2={arcCy + 6}
                          stroke="var(--border-subtle)"
                          strokeWidth="1"
                        />
                        <text
                          x="20"
                          y={arcCy + 16}
                          fontFamily="var(--font-mono)"
                          fontSize="8"
                          fill="var(--ink-muted)"
                        >
                          00
                        </text>
                        <text
                          x="200"
                          y={arcCy + 16}
                          textAnchor="end"
                          fontFamily="var(--font-mono)"
                          fontSize="8"
                          fill="var(--ink-muted)"
                        >
                          100
                        </text>

                        {/* Heroic 36px font-hud Center Readout */}
                        <text
                          x={arcCx}
                          y={arcCy - 20}
                          textAnchor="middle"
                          fontFamily="var(--font-hud)"
                          fontSize="36"
                          fontWeight="700"
                          fill={
                            todayPct >= 100
                              ? 'var(--signal-emerald)'
                              : activeCount === 0
                                ? 'var(--ink-secondary)'
                                : 'var(--ink-primary)'
                          }
                        >
                          {activeCount === 0 ? '00%' : `${todayPct}%`}
                        </text>
                        <text
                          x={arcCx}
                          y={arcCy - 3}
                          textAnchor="middle"
                          fontFamily="var(--font-mono)"
                          fontSize="9.5"
                          letterSpacing="1.2"
                          fill="var(--endfield-accent)"
                        >
                          {`${doneTodayCount}/${activeCount} SYNCED`}
                        </text>
                      </svg>
                    </div>
                  </div>

                  {/* Framed 91-Day Holographic Signal Matrix Deck */}
                  <div className="space-y-1.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-mono text-[9.5px] font-semibold uppercase tracking-[0.12em] text-[var(--ink-secondary)]">
                        91D Holographic Matrix
                      </span>
                      <span className="font-mono text-[9.5px] font-semibold tabular-nums text-[var(--endfield-accent)]">
                        {totalCompletions91} logs
                      </span>
                    </div>

                    <div className="vossan-well-concentric relative p-2 chamfer-xs">
                      <CornerBrackets size={6} />
                      <div
                        role="img"
                        data-testid="habits-signal-matrix-grid"
                        aria-label={`91-day habit completion heatmap with ${totalCompletions91} total completions`}
                        className="grid grid-rows-7 grid-flow-col auto-cols-fr gap-[2.5px]"
                      >
                        {cells91.map((cell, cellIdx) => {
                          const intensity =
                            cell.count === 0 ? 0 : Math.min(1, 0.38 + (cell.count / maxDayCount) * 0.62);
                          const isTodayCell = cell.dateKey === today;
                          const isInteractiveWindow = cellIdx >= cells91.length - 7 && activeHabits.length > 0;
                          if (isInteractiveWindow) {
                            const incompleteOnDay = activeHabits.find(
                              (h) =>
                                !data.habitLogs.some(
                                  (l) => l.habitId === h.id && l.date === cell.dateKey && l.completed,
                                ),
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
                                title={`${cell.dateKey}: ${cell.count} habit${
                                  cell.count === 1 ? '' : 's'
                                } completed · Click to ${alreadyDone ? 'clear' : 'backfill'}`}
                                aria-label={`${cell.dateKey}: ${cell.count} completed. ${actionLabel}`}
                                className="h-2.5 block w-full cursor-pointer transition-transform hover:scale-125 focus-visible:outline focus-visible:outline-1 focus-visible:outline-[var(--accent-primary)]"
                                style={{
                                  backgroundColor:
                                    cell.count > 0 ? 'var(--endfield-accent)' : 'var(--surface-subtle)',
                                  opacity: cell.count > 0 ? intensity : 0.85,
                                  boxShadow: cell.count > 0 ? '0 0 6px rgba(0, 240, 255, 0.55)' : undefined,
                                  outline: isTodayCell
                                    ? '1px solid var(--signal-emerald)'
                                    : '1px solid rgba(0, 240, 255, 0.42)',
                                }}
                              />
                            );
                          }
                          return (
                            <span
                              key={cell.dateKey}
                              title={`${cell.dateKey}: ${cell.count} habit${cell.count === 1 ? '' : 's'} completed`}
                              className="h-2.5 block"
                              style={{
                                backgroundColor: cell.count > 0 ? 'var(--endfield-accent)' : 'var(--surface-subtle)',
                                opacity: cell.count > 0 ? intensity : 0.65,
                                boxShadow: cell.count > 0 ? '0 0 5px rgba(0, 240, 255, 0.4)' : undefined,
                                outline: isTodayCell ? '1px solid var(--signal-emerald)' : undefined,
                              }}
                            />
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex items-center justify-between font-mono text-[8.5px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">
                      <span>90D ←</span>
                      <span className="text-[var(--ink-secondary)]">SIGNAL MATRIX</span>
                      <span>→ TODAY</span>
                    </div>
                  </div>

                  {/* Top-3 30-Day Consistency Leader Bars */}
                  <div className="space-y-1.5 pt-1.5 border-t border-[var(--border-subtle)]/75">
                    <span className="block font-mono text-[9px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">
                      30-Day Consistency
                    </span>
                    {activeStatsList.length === 0 ? (
                      <p className="text-[11px] text-[var(--ink-muted)] leading-snug">
                        Arm a starter routine on the left to calibrate your 30-day signal bars.
                      </p>
                    ) : (
                      <div className="space-y-1.5">
                        {activeStatsList.slice(0, 3).map(({ habit, stats }) => (
                          <div key={habit.id} className="space-y-0.5">
                            <div className="flex items-baseline justify-between gap-2">
                              <Link
                                to={`/habits/${habit.id}`}
                                className="truncate text-[11.5px] font-medium text-[var(--ink-primary)] hover:text-[var(--endfield-accent)] transition-colors"
                              >
                                {habit.name}
                              </Link>
                              <span className="shrink-0 font-mono text-[10px] font-semibold tabular-nums text-[var(--ink-secondary)]">
                                {stats.completionRate30d}%
                              </span>
                            </div>
                            <SegmentedGauge
                              percent={stats.completionRate30d}
                              segments={10}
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

                <div className="flex items-center justify-between pt-2 border-t border-[var(--border-subtle)] font-mono text-[10px] uppercase tracking-[0.08em]">
                  <Link
                    to="/analytics"
                    className="text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline"
                  >
                    Analytics →
                  </Link>
                  <Link to="/planner" className="text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]">
                    Planner →
                  </Link>
                </div>
              </div>
            );
          })()}
        </aside>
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
          <Input
            label="Habit name"
            placeholder="e.g., Read 15 pages"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
          <Input
            label="Description"
            placeholder="Short context or cue"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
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
            <Input
              label="Reminder (optional)"
              type="time"
              value={reminderTime}
              onChange={(e) => setReminderTime(e.target.value)}
            />
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <Input
              label="Start date"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              required
            />
            <Input
              label="Optional end date"
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
            />
          </div>

          <div>
            <p className="text-xs font-mono uppercase tracking-[0.08em] text-[var(--ink-secondary)] mb-2">
              Signal Accent
            </p>
            <div className="flex items-center gap-2.5">
              {HABIT_COLORS.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => setColor(hex)}
                  aria-label={`Select color ${hex}`}
                  className={`w-7 h-7 chamfer-xs cursor-pointer transition-transform ${
                    color === hex
                      ? 'ring-2 ring-offset-2 ring-offset-[var(--surface-elevated)] ring-[var(--ink-primary)] scale-110'
                      : ''
                  }`}
                  style={{ backgroundColor: hex }}
                />
              ))}
            </div>
          </div>

          <TextArea label="Notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setModalOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Saving...' : editing ? 'Save Habit' : 'Create Habit'}
            </Button>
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
/* Screen 9: Habit Details & 91-Day Consistency Matrix (Unboxed Hairline)     */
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
    const nextIndex =
      event.key === 'ArrowRight'
        ? index + 1
        : event.key === 'ArrowLeft'
          ? index - 1
          : event.key === 'ArrowDown'
            ? index + columnCount
            : event.key === 'ArrowUp'
              ? index - columnCount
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
    <div className="flex flex-col gap-2.5 lg:h-full lg:min-h-0">
      <div className="shrink-0 space-y-1">
        <Link
          to="/habits"
          className="inline-flex items-center gap-1 font-mono text-[10.5px] uppercase tracking-[0.08em] text-[var(--ink-muted)] hover:text-[var(--accent-primary)]"
        >
          <ArrowLeft className="w-3 h-3" />
          Back to Habits
        </Link>
        <CommandHeader
          code="HB-D1"
          title={habit.name}
          subtitle={
            habit.description ||
            `${habit.category} · ${habit.frequencyType.replace('_', ' ')} · Target ${formatHabitNumber(habit.targetValue)} ${habit.unit}`
          }
          telemetry={[
            {
              label: 'Current',
              value: `${stats.currentStreak}${stats.streakUnit === 'weeks' ? 'w' : 'd'}`,
              accentColor: habit.color,
              active: stats.currentStreak > 0,
            },
            {
              label: 'Best',
              value: `${stats.bestStreak}${stats.streakUnit === 'weeks' ? 'w' : 'd'}`,
              accentColor: 'var(--highlight-primary)',
              active: stats.bestStreak > 0,
            },
            {
              label: '30-Day',
              value: `${stats.completionRate30d}%`,
              accentColor: 'var(--signal-emerald)',
              active: stats.completionRate30d > 0,
            },
            {
              label: 'Total',
              value: stats.totalCompletions,
              accentColor: 'var(--accent-primary)',
              active: stats.totalCompletions > 0,
            },
          ]}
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

      {/* Unboxed Asymmetric 2-Column Cockpit */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch lg:min-h-0 lg:flex-1 pt-0.5">
        <section
          aria-label="Habit progress and 91-day consistency matrix"
          data-testid="habit-detail-primary"
          className="lg:col-span-7 min-w-0 flex flex-col gap-4 lg:min-h-0 lg:overflow-y-auto overscroll-contain pr-1"
        >
          {/* Today's Progress (Unboxed Hairline Band) */}
          <div
            className="pl-3.5 py-2 border-l-2 border-b border-b-[var(--border-subtle)]/75 space-y-2"
            style={{ borderLeftColor: stats.todayCompleted ? 'var(--signal-emerald)' : habit.color }}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--ink-muted)]">
                Today&apos;s Progress · {formatShortDate(today)}
              </span>
              <span className="font-mono text-[10px] tabular-nums text-[var(--ink-secondary)]">
                Target: {formatHabitNumber(habit.targetValue)} {habit.unit}
              </span>
            </div>
            <HabitProgressControl
              habit={habit}
              currentValue={stats.todayValue}
              completed={stats.todayCompleted}
              onCommitValue={(nextVal) => logHabitProgress(habit, today, nextVal)}
              variant="full"
            />
          </div>

          {/* 91-Day Consistency Matrix (Unboxed Hairline Section) */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-[var(--border-subtle)]">
              <div>
                <h2 className="font-display text-xs font-semibold uppercase tracking-[0.08em] text-[var(--ink-primary)]">
                  91-Day Consistency Matrix
                </h2>
                <p className="text-[11px] text-[var(--ink-muted)]">
                  Click any of the last 7 days to toggle/backfill · older days inspect-only
                </p>
              </div>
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

            <div
              ref={heatmapGridRef}
              role="grid"
              aria-label="91-day habit completion heatmap. Use arrow keys to navigate."
              className="grid grid-cols-13 gap-1 overflow-x-auto pb-1"
            >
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
                        className={`habit-heatmap-cell group relative min-h-[36px] h-5 w-full min-w-[36px] sm:h-4 sm:min-h-0 sm:min-w-[14px] border transition-transform cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-primary)] ${
                          isSelected
                            ? 'ring-2 ring-[var(--ink-primary)] scale-110 z-10'
                            : cell.shieldUsed
                              ? 'border-[var(--highlight-primary)]'
                              : 'border-[var(--border-subtle)]'
                        }`}
                        style={{
                          backgroundColor: ratio > 0 ? habit.color : 'var(--surface-subtle)',
                          opacity: ratio > 0 ? Math.max(0.14, ratio) : 1,
                          boxShadow: percent === 100 ? `0 0 6px ${habit.color}70` : undefined,
                        }}
                      >
                        {cell.date === today && (
                          <span
                            aria-hidden="true"
                            className={`pointer-events-none absolute inset-0 ${
                              hudIntensity.level !== 'minimal' && !hudIntensity.paused
                                ? 'hud-today-bracket-pulse'
                                : ''
                            }`}
                          >
                            <CornerBrackets color="var(--accent-primary)" size={7} />
                          </span>
                        )}
                        <span
                          role="tooltip"
                          className="pointer-events-none absolute bottom-full left-1/2 z-20 mb-1 hidden -translate-x-1/2 whitespace-nowrap border border-[var(--border-glow)] bg-[var(--surface-elevated)] px-2 py-1 font-mono text-[11px] text-[var(--ink-primary)] group-hover:block group-focus:block"
                        >
                          {readout}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>

            {/* Selected Day Entry Editor */}
            <form onSubmit={handleSaveSelectedDate} className="space-y-2 pt-2.5 border-t border-[var(--border-subtle)]">
              <div className="text-[11px] font-mono uppercase tracking-[0.06em] text-[var(--ink-secondary)]">
                Selected: <strong className="text-[var(--ink-primary)]">{formatShortDate(selectedCellDate)}</strong>
                {selectedLog
                  ? ` · ${formatHabitProgressLabel(selectedLog.value, habit.targetValue, habit.unit)}`
                  : ' · No entry'}
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <div className="sm:w-32">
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
                <button
                  type="submit"
                  className="h-9 px-3.5 chamfer-xs border border-[var(--accent-primary)]/60 bg-[var(--accent-soft)] text-xs font-semibold text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:bg-[var(--accent-primary)]/20 transition-colors cursor-pointer shrink-0"
                >
                  Save {formatShortDate(selectedCellDate)}
                </button>
              </div>
              {selectedDateError && <p className="text-xs text-[var(--state-danger)]">{selectedDateError}</p>}
            </form>
          </div>
        </section>

        {/* Right Hairline Rail: Recorded History */}
        <aside className="lg:col-span-5 min-w-0 flex flex-col gap-2 border-t lg:border-t-0 lg:border-l border-[var(--border-subtle)] pt-3 lg:pt-0 lg:pl-5 lg:min-h-0">
          <div className="flex items-baseline justify-between gap-2 pb-1.5 border-b border-[var(--border-subtle)] shrink-0">
            <h2 className="font-display text-xs font-semibold uppercase tracking-[0.08em] text-[var(--ink-primary)]">
              Recorded History
            </h2>
            <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--ink-muted)] tabular-nums">
              {logs.length} entries
            </span>
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain pr-1">
            {logs.length === 0 ? (
              <p className="text-xs text-[var(--ink-muted)] py-2">No check-ins recorded yet.</p>
            ) : (
              <ul className="divide-y divide-[var(--border-subtle)]/75">
                {logs.slice(0, 30).map((l) => (
                  <li key={l.id} className="py-2 flex items-center justify-between gap-2 text-xs">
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
          </div>
        </aside>
      </div>
    </div>
  );
};
