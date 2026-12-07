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
import { ChamferPanel, CornerBrackets, SegmentedGauge, TelemetryMetric } from '../design-system/hud';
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
    color: '#818CF8',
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
  const [filterTab, setFilterTab] = useState<'active' | 'archived'>('active');
  const [categoryFilter, setCategoryFilter] = useState('all');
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
      .filter((h) => categoryFilter === 'all' || h.category === categoryFilter);
  }, [data, filterTab, categoryFilter]);

  const openNew = useCallback(() => {
    setEditing(null);
    setName('');
    setDescription('');
    setCategory('Learning');
    setColor(HABIT_COLORS[0]);
    setFrequencyType('daily');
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
  }, [today]);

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
      <PageHeader
        title="Habit Tracker"
        actions={
          <Button size="sm" onClick={openNew}>
            <Plus className="w-3.5 h-3.5" />
            New Habit
          </Button>
        }
      />

      {/* Inline Status & Category Filters */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SegmentedTabs<'active' | 'archived'>
          ariaLabel="Habit status filter"
          active={filterTab}
          onChange={setFilterTab}
          items={[
            { id: 'active', label: `Active (${activeCount})` },
            { id: 'archived', label: `Archived (${archivedCount})` },
          ]}
        />
        {categories.length > 1 && (
          <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Filter by category">
            {categories.map((cat) => {
              const selected = categoryFilter === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`px-2.5 py-1 chamfer-xs text-xs font-medium border transition-colors cursor-pointer ${
                    selected
                      ? 'border-[var(--accent-primary)]/50 bg-[var(--accent-soft)] text-[var(--accent-strong)] dark:text-[var(--accent-primary)]'
                      : 'border-[var(--border-subtle)] bg-[var(--surface-panel-quiet)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  {cat === 'all' ? 'All Categories' : cat}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Habit Telemetry Strip */}
      <section aria-label="Habit metrics" className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        <TelemetryMetric
          label="Active Habits"
          value={activeCount}
          detail={archivedCount > 0 ? `${archivedCount} archived` : undefined}
          accentColor="var(--accent-primary)"
        />
        <TelemetryMetric
          label="Done Today"
          value={`${doneTodayCount}/${activeCount}`}
          detail={activeCount > 0 ? `${Math.round((doneTodayCount / activeCount) * 100)}%` : undefined}
          progress={activeCount > 0 ? Math.round((doneTodayCount / activeCount) * 100) : 0}
          accentColor="var(--signal-emerald)"
        />
        <TelemetryMetric
          label="30-Day Avg"
          value={`${avg30dRate}%`}
          progress={avg30dRate}
          accentColor="var(--signal-teal)"
        />
        <TelemetryMetric
          label="Top Streak"
          value={`${longestActiveStreak}d`}
          accentColor="var(--highlight-primary)"
        />
      </section>

      {/* Main 12-Column Deck: Habits Grid / Starter Blueprints (8 cols) + 30-Day Portfolio (4 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-stretch lg:min-h-0 lg:flex-1">
        <div className="lg:col-span-8 min-w-0 flex flex-col lg:min-h-0 lg:h-full">
          {filteredHabits.length === 0 ? (
            filterTab === 'archived' ? (
              <ChamferPanel chamfer="md" variant="quiet" className="p-2 h-full flex items-center justify-center">
                <EmptyState
                  compact
                  icon={<Flame className="w-4 h-4" />}
                  title="No archived habits"
                />
              </ChamferPanel>
            ) : (
              <ChamferPanel chamfer="md" variant="hero" accentTop className="p-3 flex flex-col gap-2 min-w-0 lg:h-full lg:min-h-0 overflow-hidden">
                <div className="hud-panel-header !mb-0 !pb-1.5 shrink-0">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="hud-panel-code" data-signal="cobalt">HB-00</span>
                    <h2 className="font-display text-[13px] font-bold uppercase tracking-[0.06em] text-[var(--ink-primary)] leading-tight truncate">
                      Quick-Start Habits
                    </h2>
                  </div>
                  <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--ink-muted)] shrink-0">
                    {HABIT_BLUEPRINTS.length} PROTOCOLS
                  </span>
                </div>
                <div className="mecha-recess-bay p-2 flex-1 min-h-0 overflow-y-auto overscroll-contain">
                  <div className="grid sm:grid-cols-2 gap-2">
                    {HABIT_BLUEPRINTS.map((bp, idx) => (
                      <div
                        key={bp.name}
                        className="group relative p-2.5 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-panel)] hover:border-[var(--accent-primary)] transition-colors flex flex-col justify-between gap-2"
                      >
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute left-0 top-1.5 bottom-1.5 w-[2.5px]"
                          style={{ backgroundColor: bp.color }}
                        />
                        <div className="space-y-1 min-w-0 pl-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-[9.5px] font-semibold uppercase tracking-[0.09em] text-[var(--ink-secondary)] truncate">
                              {bp.category} · {bp.frequencyType}
                            </span>
                            <span className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-[var(--ink-muted)] shrink-0">
                              HB-{String(idx + 1).padStart(2, '0')}
                            </span>
                          </div>
                          <h3 className="font-display text-[13px] font-semibold text-[var(--ink-primary)] truncate">
                            {bp.name}
                          </h3>
                          <p className="text-[11px] text-[var(--ink-secondary)] leading-snug line-clamp-2">
                            {bp.description}
                          </p>
                        </div>
                        <div className="flex items-center justify-between gap-2 pt-1.5 pl-1.5 border-t border-[var(--border-subtle)]">
                          <span className="font-mono text-[10px] uppercase tabular-nums text-[var(--ink-secondary)]">
                            TARGET {bp.targetValue} {bp.unit}
                          </span>
                          <Button size="sm" variant="secondary" className="sm:!min-h-[26px] !py-0.5 !px-2.5" onClick={() => void handleAddBlueprint(bp)}>
                            <Plus className="w-3 h-3" />
                            Add
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </ChamferPanel>
            )
          ) : (
            <div className="flex flex-col gap-3 h-full">
              <div
                className={`grid ${
                  filteredHabits.length === 1 ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-2'
                } items-start gap-3 max-h-[385px] overflow-y-auto overscroll-contain pr-0.5 lg:max-h-none lg:min-h-0 lg:flex-1`}
              >
                {filteredHabits.map((habit) => {
                  const stats = calculateHabitStats(habit, data.habitLogs, today);
                  const pct = Math.min(100, Math.round((stats.todayValue / Math.max(0.01, habit.targetValue)) * 100));
                  const isSingle = filteredHabits.length === 1;
                  const recent7 = isSingle ? buildHabitHeatmap(habit, data.habitLogs, 7, today) : [];
                  return (
                    <ChamferPanel
                      as="article"
                      key={habit.id}
                      chamfer="md"
                      accentTop={stats.todayCompleted}
                      accentColor={habit.color}
                      interactive
                      className="p-3.5 flex flex-col justify-between gap-2.5"
                    >
                      <div className="flex items-start justify-between gap-2 min-w-0">
                        <div className="flex items-start gap-2.5 min-w-0 flex-1">
                          <ProgressRing percent={pct} size={isSingle ? 40 : 34} strokeWidth={3} color={habit.color} />

                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                              <Link
                                to={`/habits/${habit.id}`}
                                className={`font-display ${
                                  isSingle ? 'text-base' : 'text-sm truncate'
                                } font-semibold text-[var(--ink-primary)] hover:text-[var(--accent-primary)] transition-colors`}
                              >
                                {habit.name}
                              </Link>
                              <span className="font-mono text-[9.5px] uppercase tracking-[0.06em] text-[var(--ink-muted)]">
                                {habit.category} · {habit.frequencyType.replace('_', ' ')}
                                {habit.paused ? ' · Paused' : ''}
                              </span>
                            </div>
                            {habit.description && (
                              <p
                                className={`text-[11.5px] text-[var(--ink-secondary)] mt-0.5 ${
                                  isSingle ? 'line-clamp-2' : 'line-clamp-1'
                                }`}
                              >
                                {habit.description}
                              </p>
                            )}
                            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10.5px] font-mono tabular-nums text-[var(--ink-secondary)]">
                              <span>
                                Streak <strong className="text-[var(--ink-primary)]">{stats.currentStreak}</strong>
                                {stats.streakUnit === 'weeks' ? 'w' : 'd'}
                              </span>
                              <span>
                                Best <strong className="text-[var(--ink-primary)]">{stats.bestStreak}</strong>
                              </span>
                              <span>
                                30d <strong className="text-[var(--ink-primary)]">{stats.completionRate30d}%</strong>
                              </span>
                              <span>
                                7d <strong className="text-[var(--ink-primary)]">{stats.completedLast7d}/{stats.scheduledLast7d}</strong>
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* Secondary Card Management Actions */}
                        <div className="flex items-center gap-0.5 shrink-0">
                          <Link
                            to={`/habits/${habit.id}`}
                            className="font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline px-1.5 py-1"
                          >
                            Log
                          </Link>
                          <button
                            type="button"
                            onClick={() => openEdit(habit)}
                            aria-label={`Edit ${habit.name}`}
                            className="p-1 text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => saveHabit({ ...habit, paused: !habit.paused, updatedAt: new Date().toISOString() })}
                            aria-label={habit.paused ? `Resume ${habit.name}` : `Pause ${habit.name}`}
                            className="p-1 text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
                          >
                            {habit.paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                          </button>
                          <button
                            type="button"
                            onClick={() => saveHabit({ ...habit, archived: !habit.archived, updatedAt: new Date().toISOString() })}
                            aria-label={habit.archived ? `Restore ${habit.name}` : `Archive ${habit.name}`}
                            className="p-1 text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
                          >
                            {habit.archived ? <RotateCcw className="w-3.5 h-3.5" /> : <Archive className="w-3.5 h-3.5" />}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteHabit(habit)}
                            aria-label={`Delete ${habit.name}`}
                            className="p-1 text-[var(--ink-muted)] hover:text-[var(--state-danger)] cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {isSingle && recent7.length > 0 && (
                        <div className="grid grid-cols-7 gap-1.5 pt-1">
                          {recent7.map((cell) => {
                            const isTodayCell = cell.date === today;
                            return (
                              <div
                                key={cell.date}
                                className={`chamfer-xs border px-1.5 py-1 text-center ${
                                  cell.completed
                                    ? 'border-[var(--signal-emerald)]/50 bg-[var(--signal-emerald)]/12'
                                    : isTodayCell
                                      ? 'border-[var(--accent-primary)]/50 bg-[var(--accent-soft)]'
                                      : 'border-[var(--border-subtle)] bg-[var(--surface-panel-quiet)]'
                                }`}
                              >
                                <p className="font-mono text-[9px] uppercase text-[var(--ink-muted)] truncate">
                                  {formatShortDate(cell.date)}
                                </p>
                                <p
                                  className={`font-mono text-[10px] font-semibold mt-0.5 ${
                                    cell.completed
                                      ? 'text-[var(--signal-emerald)]'
                                      : cell.scheduled
                                        ? 'text-[var(--ink-secondary)]'
                                        : 'text-[var(--ink-muted)]'
                                  }`}
                                >
                                  {cell.completed
                                    ? 'Done'
                                    : cell.value > 0
                                      ? formatHabitNumber(cell.value)
                                      : cell.date < habit.startDate
                                        ? '—'
                                        : cell.scheduled
                                          ? '—'
                                          : 'Rest'}
                                </p>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {/* Fast Quantitative / Duration / Binary Progress Control */}
                      {!habit.archived && (
                        <HabitProgressControl
                          habit={habit}
                          currentValue={stats.todayValue}
                          completed={stats.todayCompleted}
                          onCommitValue={(nextVal) => logHabitProgress(habit, today, nextVal)}
                          variant="full"
                        />
                      )}
                    </ChamferPanel>
                  );
                })}
              </div>

              {filterTab === 'active' && filteredHabits.length <= 2 && (() => {
                const existingNames = new Set(data.habits.map((h) => h.name.toLowerCase()));
                const suggestions = HABIT_BLUEPRINTS.filter((bp) => !existingNames.has(bp.name.toLowerCase())).slice(0, 2);
                if (suggestions.length === 0) return null;
                return (
                  <ChamferPanel chamfer="md" variant="quiet" className="p-3 space-y-2 mt-auto">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                        Quick-Add Another Rhythm
                      </span>
                      <button
                        type="button"
                        onClick={openNew}
                        className="font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline cursor-pointer"
                      >
                        + Custom Habit
                      </button>
                    </div>
                    <div className={`grid grid-cols-1 ${suggestions.length > 1 ? 'sm:grid-cols-2' : ''} gap-2`}>
                      {suggestions.map((bp) => (
                        <div
                          key={bp.name}
                          className="px-2.5 py-2 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-panel)] flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <p className="font-display text-xs font-semibold text-[var(--ink-primary)] truncate">
                              {bp.name}
                            </p>
                            <p className="font-mono text-[9.5px] text-[var(--ink-muted)] truncate">
                              {bp.category} · {bp.targetValue} {bp.unit} ({bp.frequencyType})
                            </p>
                          </div>
                          <Button size="sm" variant="secondary" className="shrink-0" onClick={() => void handleAddBlueprint(bp)}>
                            <Plus className="w-3 h-3" />
                            Add
                          </Button>
                        </div>
                      ))}
                    </div>
                  </ChamferPanel>
                );
              })()}
            </div>
          )}
        </div>

        {/* Right 4-Col Panel: 30-Day Habit Portfolio */}
        <ChamferPanel as="aside" chamfer="md" variant="quiet" className="lg:col-span-4 p-3 flex flex-col justify-between gap-2 min-w-0 lg:h-full lg:min-h-0 overflow-hidden">
          <div className="flex flex-col flex-1 min-h-0 gap-2">
            <SectionHeader
              title="30-Day Portfolio"
              subtitle={activeHabits.length > 0 ? `${activeHabits.length} active` : 'Cadence matrix'}
            />
            {activeStatsList.length === 0 ? (
              <div className="mecha-empty-bay flex-1 flex flex-col items-center justify-center gap-2 p-3 text-center">
                <div className="grid grid-cols-10 gap-1 w-full max-w-[190px]" aria-hidden="true">
                  {Array.from({ length: 30 }).map((_, idx) => (
                    <span
                      key={idx}
                      className="h-2.5 border border-[var(--border-subtle)] bg-[var(--surface-panel)]"
                      style={{ opacity: idx % 7 === 0 ? 0.85 : 0.45 }}
                    />
                  ))}
                </div>
                <p className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-[var(--ink-secondary)]">
                  30D MATRIX // STANDBY
                </p>
                <p className="text-[11.5px] text-[var(--ink-muted)] leading-snug">
                  Add a habit to track 30-day consistency and streaks here.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[280px] overflow-y-auto overscroll-contain">
                {activeStatsList.slice(0, 8).map(({ habit, stats }) => (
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
                      height={4}
                      color={habit.color}
                      label={`${habit.name} 30-day consistency ${stats.completionRate30d}%`}
                    />
                    <div className="flex items-center justify-between font-mono text-[9.5px] tabular-nums text-[var(--ink-muted)]">
                      <span>7d {stats.completedLast7d}/{stats.scheduledLast7d}</span>
                      <span>
                        Streak {stats.currentStreak}
                        {stats.streakUnit === 'weeks' ? 'w' : 'd'} · Best {stats.bestStreak}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2">
            <Link
              to="/analytics"
              className="font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)] hover:underline"
            >
              Open Analytics →
            </Link>
            <Link
              to="/planner"
              className="font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
            >
              Daily Planner →
            </Link>
          </div>
        </ChamferPanel>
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
  const { data, logHabitProgress, useStreakShield } = useApp();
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
              <SectionHeader title="91-Day Consistency Matrix" subtitle="Select any day to edit entry" />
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
                    return (
                      <button
                        key={cell.date}
                        type="button"
                        role="gridcell"
                        tabIndex={isSelected ? 0 : -1}
                        onClick={() => handleSelectMatrixDate(cell.date)}
                        onKeyDown={(event) => handleHeatmapKeyDown(event, index)}
                        title={readout}
                        aria-label={`${readout}${cell.shieldUsed ? ' · SHIELDED' : ''}`}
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
            <ul className="divide-y divide-[var(--border-subtle)] max-h-[420px] overflow-y-auto overscroll-contain pr-1">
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
