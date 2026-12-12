import React, { useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Camera, Pencil, Plus, RotateCcw, Trash2, Upload } from 'lucide-react';
import { XP_RULES } from '../../domain/gamification';
import { APP_CONFIG } from '../../config/appConfig';
import { PROMPT_TEMPLATES } from '../../domain/aiContracts';
import { formatUserFacingAIError } from '../../domain/aiErrorPresentation';
import { toDateKey } from '../../domain/dates';
import {
  hasValidDisclosureConsent,
  recordDisclosureConsent,
  type ProviderIdentityInput,
} from '../../domain/permissions';
import { AIFoodRecognitionSchema } from '../../domain/schemas';
import type { MealCategory, MealEntry } from '../../domain/types';
import { useApp } from '../context/AppContext';
import { useRegisterContextualUtility } from '../context/ContextualUtilityContext';
import { ThirdPartyAIDisclosureDialog } from '../components/JustInTimeConsent';
import {
  Button,
  ConfirmDialog,
  Dialog,
  ErrorState,
  Input,
  PageHeader,
  SectionHeader,
  SegmentedTabs,
  Select,
  TextArea,
} from '../design-system/primitives';
import { CommandHeader, CornerBrackets } from '../design-system/hud';
import { emitMechaVfx } from '../design-system/MechaVfxLayer';
import { triggerMicroHaptic } from '../design-system/interactionCraft';
import { playInterfaceSound } from '../design-system/sound';

/* -------------------------------------------------------------------------- */
/* Screen 15: Nutrition & Food Journal                                        */
/* -------------------------------------------------------------------------- */
export const NutritionJournalPage: React.FC = () => {
  const { data, saveMeal, deleteMeal, pushToast } = useApp();
  const navigate = useNavigate();
  const [modalOpen, setModalOpen] = useState(false);

  const [categoryFilter, setCategoryFilter] = useState<'all' | MealCategory>('all');
  const [deckTab, setDeckTab] = useState<'meals' | 'quick-log'>('meals');
  const [editingMeal, setEditingMeal] = useState<MealEntry | null>(null);
  const [quickSlot, setQuickSlot] = useState<MealCategory>('lunch');
  const [quickTime, setQuickTime] = useState('12:45');
  const [quickName, setQuickName] = useState('');
  const quickInputRef = useRef<HTMLInputElement>(null);
  const quickSubmitBtnRef = useRef<HTMLButtonElement>(null);

  const [name, setName] = useState('');
  const [category, setCategory] = useState<MealCategory>('lunch');
  const [time, setTime] = useState('12:30');
  const [description, setDescription] = useState('');
  const [ingredientsText, setIngredientsText] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmDeleteMeal, setConfirmDeleteMeal] = useState<MealEntry | null>(null);

  const summary = useMemo(() => {
    if (!data) return null;
    const allIngredients = new Set<string>();
    for (const m of data.meals) {
      for (const ing of m.ingredients) allIngredients.add(ing.toLowerCase());
    }
    const uniqueDays = new Set(data.meals.map((m) => m.date)).size;
    return { varietyCount: allIngredients.size, uniqueDays };
  }, [data]);

  const nutritionUtilityConfig = useMemo(
    () =>
      data
        ? {
            id: 'nutrition-journal',
            title: 'Nutrition',
            subtitle: `${data.meals.length} logged`,
            groups: [
              {
                id: 'nut-actions',
                items: [
                  {
                    id: 'nut-log-meal',
                    kind: 'action' as const,
                    label: 'Log Meal',
                    icon: 'plus' as const,
                    emphasis: 'primary' as const,
                    onSelect: () => openNewMealModal(),
                  },
                ],
              },
              {
                id: 'nut-views',
                title: 'Section',
                items: [
                  {
                    id: 'nut-journal',
                    kind: 'link' as const,
                    label: 'Meal Journal',
                    icon: 'utensils' as const,
                    to: '/nutrition',
                    active: true,
                  },
                  {
                    id: 'nut-scanner',
                    kind: 'link' as const,
                    label: 'Food Scanner',
                    icon: 'camera' as const,
                    to: '/nutrition/scanner',
                  },
                ],
              },
            ],
          }
        : null,
    [data],
  );
  useRegisterContextualUtility(nutritionUtilityConfig);

  if (!data || !summary) return null;

  const todayKey = toDateKey();
  const meals = [...data.meals].sort((a, b) => `${b.date}${b.time}`.localeCompare(`${a.date}${a.time}`));
  const todayMeals = meals.filter((m) => m.date === todayKey);
  const filteredMeals = categoryFilter === 'all' ? meals : meals.filter((m) => m.category === categoryFilter);

  const mealSlots: Array<{ id: MealCategory; label: string; defaultTime: string; hint: string }> = [
    { id: 'breakfast', label: 'Breakfast', defaultTime: '08:30', hint: 'Morning fuel & hydration' },
    { id: 'lunch', label: 'Lunch', defaultTime: '12:45', hint: 'Midday steady energy' },
    { id: 'dinner', label: 'Dinner', defaultTime: '19:00', hint: 'Balanced evening plate' },
    { id: 'snack', label: 'Snack', defaultTime: '15:30', hint: 'Fruit, nuts, or light bite' },
  ];

  const todaySlotCount = mealSlots.filter((slot) => todayMeals.some((m) => m.category === slot.id)).length;
  const rhythmPct = Math.round((todaySlotCount / mealSlots.length) * 100);

  const quickMealTemplates: Array<{
    name: string;
    category: MealCategory;
    time: string;
    ingredients: string[];
    summary: string;
  }> = [
    {
      name: 'Oats, Berries & Chia Bowl',
      category: 'breakfast',
      time: '08:30',
      ingredients: ['rolled oats', 'blueberries', 'chia seeds', 'yogurt'],
      summary: 'Fiber-rich morning grains with antioxidants and protein.',
    },
    {
      name: 'Salmon & Quinoa Greens Plate',
      category: 'lunch',
      time: '12:45',
      ingredients: ['salmon', 'quinoa', 'spinach', 'avocado', 'olive oil'],
      summary: 'Balanced omega-3 protein, leafy greens, and slow carbs.',
    },
    {
      name: 'Roasted Chicken & Veg Medley',
      category: 'dinner',
      time: '19:00',
      ingredients: ['chicken breast', 'sweet potato', 'broccoli', 'garlic'],
      summary: 'Whole-food dinner supporting recovery and steady satiety.',
    },
    {
      name: 'Apple Slices & Almond Butter',
      category: 'snack',
      time: '15:30',
      ingredients: ['apple', 'almond butter', 'cinnamon'],
      summary: 'Crisp afternoon snack pairing fiber with healthy fats.',
    },
  ];

  const recentUniqueMeals = (() => {
    const seen = new Set<string>();
    const list: MealEntry[] = [];
    for (const m of meals) {
      const key = m.name.trim().toLowerCase();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      list.push(m);
      if (list.length >= 4) break;
    }
    return list;
  })();

  const openNewMealModal = (presetCategory: MealCategory = quickSlot, presetTime: string = quickTime, presetName = '') => {
    setEditingMeal(null);
    setCategory(presetCategory);
    setTime(presetTime);
    setName(presetName);
    setDescription('');
    setIngredientsText('');
    setNotes('');
    setModalOpen(true);
  };

  const openEditMealModal = (meal: MealEntry) => {
    setEditingMeal(meal);
    setName(meal.name);
    setCategory(meal.category);
    setTime(meal.time);
    setDescription(meal.description);
    setIngredientsText(meal.ingredients.join(', '));
    setNotes(meal.notes);
    setModalOpen(true);
  };

  const selectQuickSlot = (slotCategory: MealCategory, slotTime: string) => {
    triggerMicroHaptic('detent');
    setQuickSlot(slotCategory);
    setQuickTime(slotTime);
    setDeckTab('meals');
    window.requestAnimationFrame(() => {
      quickInputRef.current?.focus();
    });
  };

  const getElementCenter = (el: HTMLElement | null): { x: number; y: number } | null => {
    const rect = el?.getBoundingClientRect();
    if (!rect || (rect.width === 0 && rect.height === 0)) return null;
    return {
      x: Math.round(rect.left + rect.width / 2),
      y: Math.round(rect.top + rect.height / 2),
    };
  };

  const emitMealXpVfxAt = (origin: { x: number; y: number } | null) => {
    if (!origin) return;
    emitMechaVfx({
      x: origin.x,
      y: origin.y,
      color: '#22FF9B',
      xpLabel: `+${XP_RULES.mealLogged} XP`,
      sparkCount: 14,
    });
  };

  const handleInlineQuickLog = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = quickName.trim();
    if (!trimmed) return;
    const origin = getElementCenter(quickSubmitBtnRef.current ?? quickInputRef.current);
    try {
      await saveMeal({
        id: `meal-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        date: todayKey,
        time: quickTime,
        category: quickSlot,
        name: trimmed,
        description: '',
        ingredients: [],
        nutritionSummary: 'Logged via quick bio-fuel entry.',
        notes: '',
        createdAt: new Date().toISOString(),
      });
      setQuickName('');
      setDeckTab('meals');
      if (categoryFilter !== 'all' && categoryFilter !== quickSlot) {
        setCategoryFilter('all');
      }
      playInterfaceSound('complete');
      triggerMicroHaptic('detent');
      emitMealXpVfxAt(origin);
      pushToast({ title: `"${trimmed}" logged (+${XP_RULES.mealLogged} XP)`, tone: 'success' });
    } catch (err) {
      pushToast({
        title: 'Could not save meal',
        description: err instanceof Error ? err.message : 'Please try again.',
        tone: 'error',
      });
    }
  };

  const handleRepeatMealToday = async (meal: MealEntry, event: React.MouseEvent<HTMLButtonElement>) => {
    const origin = getElementCenter(event.currentTarget);
    const nowTime = new Date().toTimeString().slice(0, 5);
    try {
      await saveMeal({
        id: `meal-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        date: todayKey,
        time: nowTime,
        category: meal.category,
        name: meal.name,
        description: meal.description,
        ingredients: [...meal.ingredients],
        nutritionSummary: meal.nutritionSummary,
        notes: meal.notes,
        createdAt: new Date().toISOString(),
      });
      setDeckTab('meals');
      if (categoryFilter !== 'all' && categoryFilter !== meal.category) {
        setCategoryFilter('all');
      }
      playInterfaceSound('complete');
      triggerMicroHaptic('detent');
      emitMealXpVfxAt(origin);
      pushToast({ title: `"${meal.name}" logged (+${XP_RULES.mealLogged} XP)`, tone: 'success' });
    } catch (err) {
      pushToast({
        title: 'Could not repeat meal',
        description: err instanceof Error ? err.message : 'Please try again.',
        tone: 'error',
      });
    }
  };

  const handleQuickLogMeal = async (
    tpl: (typeof quickMealTemplates)[number],
    event?: React.MouseEvent<HTMLButtonElement>,
  ) => {
    const origin = event ? getElementCenter(event.currentTarget) : null;
    try {
      await saveMeal({
        id: `meal-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        date: todayKey,
        time: tpl.time,
        category: tpl.category,
        name: tpl.name,
        description: 'Logged via quick balanced meal template.',
        ingredients: tpl.ingredients,
        nutritionSummary: tpl.summary,
        notes: '',
        createdAt: new Date().toISOString(),
      });
      setDeckTab('meals');
      if (categoryFilter !== 'all' && categoryFilter !== tpl.category) {
        setCategoryFilter('all');
      }
      playInterfaceSound('complete');
      triggerMicroHaptic('detent');
      emitMealXpVfxAt(origin);
      pushToast({ title: `"${tpl.name}" logged (+${XP_RULES.mealLogged} XP)`, tone: 'success' });
    } catch (err) {
      pushToast({
        title: 'Could not save meal',
        description: err instanceof Error ? err.message : 'Please try again.',
        tone: 'error',
      });
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    const isNewMeal = !editingMeal;
    const submitEl = (e.currentTarget as HTMLFormElement).querySelector('button[type="submit"]') as HTMLElement | null;
    const origin = getElementCenter(submitEl ?? (e.currentTarget as HTMLFormElement));
    setSaving(true);
    try {
      await saveMeal({
        id: editingMeal?.id ?? `meal-${Date.now()}`,
        date: editingMeal?.date ?? toDateKey(),
        time,
        category,
        name: trimmed,
        description: description.trim(),
        ingredients: ingredientsText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        nutritionSummary: editingMeal?.nutritionSummary || 'Recorded manually for balanced food awareness.',
        uncertaintyLevel: editingMeal?.uncertaintyLevel,
        aiAnalyzed: editingMeal?.aiAnalyzed,
        notes: notes.trim(),
        createdAt: editingMeal?.createdAt ?? new Date().toISOString(),
      });
      setModalOpen(false);
      setEditingMeal(null);
      setName('');
      setDescription('');
      setIngredientsText('');
      setNotes('');
      if (isNewMeal) {
        playInterfaceSound('complete');
        triggerMicroHaptic('detent');
        emitMealXpVfxAt(origin);
        pushToast({ title: `"${trimmed}" logged (+${XP_RULES.mealLogged} XP)`, tone: 'success' });
      } else {
        pushToast({ title: `"${trimmed}" updated`, tone: 'success' });
      }
    } catch (err) {
      pushToast({
        title: 'Could not save meal',
        description: err instanceof Error ? err.message : 'Please try again.',
        tone: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-2.5 lg:h-full lg:min-h-0">
      <CommandHeader
        code="NU-00"
        title="Nutrition Journal"
        subtitle="Personal meal log & AI estimates — not medical or dietary advice."
        telemetryTestId="nutrition-telemetry-ribbon"
        telemetry={[
          {
            label: 'Rhythm',
            value: `${todaySlotCount}/4`,
            accentColor: 'var(--accent-primary)',
            active: todaySlotCount > 0,
          },
          {
            label: 'Meals',
            value: meals.length,
            accentColor: 'var(--highlight-primary)',
            active: meals.length > 0,
          },
          {
            label: 'Days',
            value: summary.uniqueDays,
            accentColor: 'var(--signal-teal)',
            active: summary.uniqueDays > 0,
          },
        ]}
        actions={
          <button
            type="button"
            onClick={() => openNewMealModal()}
            className="vossan-focal-cta min-h-[28px] px-3.5 py-1 text-[11px]"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Log Meal</span>
          </button>
        }
      />

      {/* Open Chronological Meal Stream + Hairline Rhythm Rail (No Stacked Top Ribbon) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch lg:min-h-0 lg:flex-1 pt-0.5">
        <section
          aria-label="Meal log workspace"
          data-testid="nutrition-primary-stage"
          className="lg:col-span-8 min-w-0 flex flex-col gap-2 lg:min-h-0"
        >
          {/* Single-Line Header: NU-01 + Tabs + Inline Category Filters (when populated) */}
          <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-[var(--border-subtle)] shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <span className="endfield-invert-plate">NU-01</span>
              <SegmentedTabs<'meals' | 'quick-log'>
                ariaLabel="Nutrition deck view"
                active={deckTab}
                onChange={setDeckTab}
                items={[
                  { id: 'meals', label: `Meals (${meals.length})` },
                  { id: 'quick-log', label: 'Starters' },
                ]}
              />
            </div>

            {deckTab === 'meals' && meals.length > 0 && (
              <div className="flex flex-wrap items-center gap-0.5" role="group" aria-label="Filter meals by category">
                {(['all', 'breakfast', 'lunch', 'dinner', 'snack'] as const).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    aria-pressed={categoryFilter === cat}
                    data-active={categoryFilter === cat ? 'true' : 'false'}
                    onClick={() => setCategoryFilter(cat)}
                    className="vossan-cockpit-switch px-2.5 py-0.5 text-[10px] font-mono uppercase tracking-[0.06em] cursor-pointer"
                  >
                    {cat}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Unified Slanted Bio-Fuel Slots + Recessed Quick-Log Command Console (Pinned) */}
          <div
            className="vossan-command-well p-2.5 space-y-2 shrink-0"
            style={{ '--well-accent': 'var(--signal-emerald)' } as React.CSSProperties}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-1.5 flex-1 min-w-0" role="group" aria-label="Select daily bio-fuel slot">
                {mealSlots.map((slot) => {
                  const matched = todayMeals.find((m) => m.category === slot.id);
                  const isSelectedSlot = quickSlot === slot.id;
                  return (
                    <button
                      key={slot.id}
                      type="button"
                      data-logged={matched ? 'true' : 'false'}
                      data-selected={isSelectedSlot ? 'true' : 'false'}
                      data-testid={`biofuel-slot-${slot.id}`}
                      aria-pressed={isSelectedSlot}
                      onClick={() => selectQuickSlot(slot.id, slot.defaultTime)}
                      className="vossan-fuel-slot px-3 py-1 flex items-center justify-between sm:justify-start gap-2 font-mono text-[10px] uppercase tracking-[0.08em] cursor-pointer"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <span
                          aria-hidden="true"
                          className="w-1.5 h-1.5 shrink-0"
                          style={{
                            backgroundColor: matched ? 'var(--signal-emerald)' : isSelectedSlot ? 'var(--endfield-accent)' : 'var(--border-strong)',
                          }}
                        />
                        <span className={matched ? 'text-[var(--signal-emerald)] font-semibold' : isSelectedSlot ? 'text-[var(--ink-primary)] font-semibold' : 'text-[var(--ink-secondary)]'}>
                          {slot.label}
                        </span>
                      </span>
                      <span className="text-[var(--ink-muted)] vossan-tabular text-[9.5px]">
                        {matched ? matched.time : '+'}
                      </span>
                    </button>
                  );
                })}
              </div>
              <span
                data-testid="nutrition-quick-slot-badge"
                className="hidden sm:inline font-mono text-[9.5px] uppercase tracking-[0.1em] text-[var(--endfield-accent)] tabular-nums shrink-0"
              >
                {quickSlot} · {quickTime}
              </span>
            </div>

            <form
              onSubmit={handleInlineQuickLog}
              data-testid="nutrition-quick-log-form"
              className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 pt-1.5 border-t border-[var(--border-subtle)]/60"
            >
              <input
                ref={quickInputRef}
                type="text"
                value={quickName}
                onChange={(e) => setQuickName(e.target.value)}
                placeholder={`Quick-log ${quickSlot} meal and press Enter…`}
                aria-label={`Quick log ${quickSlot} meal`}
                data-testid="nutrition-quick-log-input"
                className="flex-1 min-w-[160px] bg-transparent px-1 py-0.5 text-xs sm:text-[13px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none"
              />
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  ref={quickSubmitBtnRef}
                  type="submit"
                  disabled={!quickName.trim()}
                  data-testid="nutrition-quick-log-submit"
                  data-locked={quickName.trim() ? 'true' : 'false'}
                  className="vossan-arm-latch h-7 px-3 text-[10.5px] cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                >
                  <Plus className="w-3 h-3" />
                  <span>Log</span>
                </button>
                <button
                  type="button"
                  onClick={() => openNewMealModal(quickSlot, quickTime, quickName.trim())}
                  className="px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.06em] text-[var(--ink-muted)] hover:text-[var(--endfield-accent)] cursor-pointer transition-colors"
                >
                  Details…
                </button>
              </div>
            </form>
          </div>

          {/* Primary Scrollable Meal Stream / Unclipped Starter Grid */}
          <div
            data-testid="nutrition-meal-stream"
            className="flex-1 min-h-0 overflow-y-auto overscroll-contain pr-1"
          >
            {deckTab === 'quick-log' || filteredMeals.length === 0 ? (
              <div className="space-y-3">
                {deckTab === 'meals' && categoryFilter !== 'all' && filteredMeals.length === 0 && (
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--border-subtle)]/70">
                    <p className="text-xs text-[var(--ink-secondary)]">
                      No <strong className="uppercase">{categoryFilter}</strong> meals logged yet.
                    </p>
                    <button
                      type="button"
                      onClick={() => setCategoryFilter('all')}
                      data-testid="nutrition-reset-filter-btn"
                      className="inline-flex items-center gap-1 px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.06em] border border-[var(--endfield-accent)]/50 text-[var(--endfield-accent)] hover:bg-[var(--endfield-accent)]/12 cursor-pointer transition-colors"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Reset Filter</span>
                    </button>
                  </div>
                )}
                {recentUniqueMeals.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--endfield-accent)]">
                      Recent Meals · 1-Tap Repeat
                    </p>
                    <div className="grid sm:grid-cols-2 gap-2">
                      {recentUniqueMeals.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={(e) => void handleRepeatMealToday(m, e)}
                          className="vossan-loadout-strip group relative text-left px-3 py-2.5 flex flex-col justify-between gap-1 cursor-pointer !border-l-[var(--endfield-accent)]"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-[9.5px] font-semibold uppercase tracking-[0.1em] text-[var(--ink-muted)]">
                              {m.category} · {m.time}
                            </span>
                            <span className="font-mono text-[10px] font-semibold uppercase text-[var(--signal-emerald)]">+ TODAY</span>
                          </div>
                          <p className="font-display text-[13px] font-semibold text-[var(--ink-primary)] truncate">{m.name}</p>
                          {m.ingredients.length > 0 && (
                            <p className="font-mono text-[10px] text-[var(--ink-muted)] truncate">{m.ingredients.join(' · ')}</p>
                          )}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                <div className="space-y-1.5">
                  <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-secondary)]">
                    {deckTab === 'quick-log'
                      ? 'Balanced Meal Templates'
                      : meals.length === 0
                        ? 'Quick Meal Starters'
                        : 'Quick Starters'}
                  </p>
                  <div className="grid sm:grid-cols-2 gap-2.5" data-testid="nutrition-starter-grid">
                    {quickMealTemplates.map((tpl, idx) => (
                      <button
                        key={tpl.name}
                        type="button"
                        data-testid={`nutrition-starter-${idx}`}
                        onClick={(e) => void handleQuickLogMeal(tpl, e)}
                        className="vossan-loadout-strip group relative text-left px-3.5 py-2.5 flex flex-col justify-between gap-1.5 cursor-pointer !border-l-[var(--signal-emerald)]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[9.5px] font-semibold uppercase tracking-[0.1em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">
                            {tpl.category} · {tpl.time}
                          </span>
                          <span className="font-mono text-[10px] font-semibold uppercase text-[var(--signal-emerald)]">+ LOG</span>
                        </div>
                        <p className="font-display text-[13.5px] font-semibold text-[var(--ink-primary)] truncate">{tpl.name}</p>
                        <p className="text-[11px] text-[var(--ink-muted)] line-clamp-2 leading-snug">{tpl.summary}</p>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <ul className="space-y-2 pb-1" data-testid="nutrition-meal-list">
                {filteredMeals.map((m) => (
                  <li
                    key={m.id}
                    data-meal-category={m.category}
                    className="vossan-habit-bay group px-3 py-2.5 flex items-start justify-between gap-3"
                    style={{ '--habit-accent': 'var(--endfield-accent)' } as React.CSSProperties}
                  >
                    <div className="grid sm:grid-cols-12 gap-1.5 sm:gap-3 flex-1 min-w-0 items-baseline">
                      <div className="sm:col-span-3 shrink-0">
                        <p className="whitespace-nowrap">
                          <span className="font-hud text-sm font-bold tabular-nums text-[var(--ink-primary)]">
                            {m.time}
                          </span>
                          <span className="font-mono text-[10px] font-semibold text-[var(--accent-strong)] dark:text-[var(--accent-primary)] uppercase ml-1.5 tracking-[0.06em]">
                            {m.category}
                          </span>
                        </p>
                        <p className="font-mono text-[9.5px] text-[var(--ink-muted)] tabular-nums mt-0.5">
                          {m.date}
                          {m.aiAnalyzed ? ` · AI (${m.uncertaintyLevel ?? 'medium'})` : ''}
                        </p>
                      </div>
                      <div className="sm:col-span-9 space-y-0.5 min-w-0">
                        <p className="font-display text-sm font-semibold text-[var(--ink-primary)] leading-snug">
                          {m.name}
                        </p>
                        {m.ingredients.length > 0 && (
                          <p className="font-mono text-[10.5px] text-[var(--ink-muted)]">
                            {m.ingredients.join(' · ')}
                          </p>
                        )}
                        {(m.nutritionSummary || m.description) && (
                          <p className="text-xs text-[var(--ink-secondary)] leading-snug">
                            {m.nutritionSummary || m.description}
                          </p>
                        )}
                        {m.notes && <p className="text-[11px] text-[var(--ink-muted)] italic">Note: {m.notes}</p>}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0 sm:opacity-70 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity">
                      <button
                        type="button"
                        data-tone="emerald"
                        data-testid={`nutrition-repeat-today-${m.id}`}
                        onClick={(e) => void handleRepeatMealToday(m, e)}
                        aria-label={`Log ${m.name} again today`}
                        title="Log again today"
                        className="vossan-cockpit-switch px-2.5 py-0.5 font-mono text-[9.5px] font-semibold uppercase tracking-[0.06em] cursor-pointer whitespace-nowrap"
                      >
                        + Today
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditMealModal(m)}
                        aria-label={`Edit meal ${m.name}`}
                        title="Edit meal"
                        className="p-1 text-[var(--ink-muted)] hover:text-[var(--endfield-accent)] cursor-pointer transition-colors"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteMeal(m)}
                        aria-label={`Delete meal ${m.name}`}
                        className="p-1 text-[var(--ink-muted)] hover:text-[var(--state-danger)] cursor-pointer transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        {/* Right Cockpit Bay (NU-02): Bio-Fuel Balance & Calibrated Distribution Ruler */}
        <aside
          aria-label="Bio-fuel balance and distribution telemetry"
          data-testid="nutrition-reactor-bay"
          className="lg:col-span-4 min-w-0 flex flex-col justify-between gap-2.5 lg:min-h-0"
        >
          <div className="vossan-fui-ledger relative flex-1 min-h-0 p-3.5 flex flex-col justify-between gap-3">
            <CornerBrackets size={8} />

            {/* Top Stark Ration Readout (Zero Liquid Bottles, Zero Rings) */}
            <div className="space-y-2 pb-2.5 border-b border-[var(--border-subtle)]">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="endfield-invert-plate whitespace-nowrap shrink-0">NU-02</span>
                  <h2 className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--ink-secondary)] whitespace-nowrap truncate">
                    Bio-Fuel Balance
                  </h2>
                </div>
                <span className="inline-flex items-center gap-1.5 font-mono text-[9.5px] font-semibold uppercase tracking-[0.12em] shrink-0">
                  <span
                    aria-hidden="true"
                    className="inline-block w-[5px] h-[5px]"
                    style={{
                      backgroundColor:
                        rhythmPct >= 75
                          ? 'var(--signal-emerald)'
                          : rhythmPct > 0
                            ? 'var(--endfield-accent)'
                            : 'var(--ink-muted)',
                    }}
                  />
                  <span
                    className={
                      rhythmPct >= 75
                        ? 'text-[var(--signal-emerald)]'
                        : rhythmPct > 0
                          ? 'text-[var(--endfield-accent)]'
                          : 'text-[var(--ink-muted)]'
                    }
                  >
                    {rhythmPct >= 75 ? 'OPTIMAL' : rhythmPct > 0 ? 'ACTIVE' : 'READY'}
                  </span>
                </span>
              </div>

              <div className="flex items-baseline justify-between gap-3 pt-0.5">
                <div className="flex items-baseline gap-1 leading-none">
                  <span
                    className={`font-hud text-[36px] font-bold tabular-nums tracking-tight ${
                      todaySlotCount >= 4 ? 'text-[var(--signal-emerald)]' : 'text-[var(--ink-primary)]'
                    }`}
                  >
                    {todaySlotCount}
                  </span>
                  <span className="font-hud text-xl font-medium tabular-nums text-[var(--ink-muted)]">
                    / 4
                  </span>
                </div>

                <div className="text-right leading-none">
                  <p
                    data-testid="nutrition-reactor-charge"
                    className="font-hud text-[22px] font-bold tabular-nums text-[var(--signal-emerald)]"
                  >
                    {rhythmPct}%
                  </p>
                  <p className="font-mono text-[8.5px] uppercase tracking-[0.12em] text-[var(--ink-muted)] tabular-nums mt-1">
                    {summary.varietyCount} ITEMS · {summary.uniqueDays}D
                  </p>
                </div>
              </div>
            </div>

            {/* 4 Interactive Calibrated Horizontal Distribution Bars (BRK / LNC / DIN / SNK) */}
            <div className="flex-1 flex flex-col justify-center space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[9.5px] font-semibold uppercase tracking-[0.12em] text-[var(--ink-secondary)]">
                  Ration Trim · Click to Filter
                </span>
                {categoryFilter !== 'all' ? (
                  <button
                    type="button"
                    onClick={() => setCategoryFilter('all')}
                    className="font-mono text-[9.5px] uppercase tracking-[0.08em] text-[var(--endfield-accent)] hover:underline cursor-pointer"
                  >
                    Clear Filter
                  </button>
                ) : (
                  <span className="font-mono text-[9px] uppercase tracking-[0.1em] text-[var(--ink-muted)] tabular-nums">
                    {meals.length} LOGGED
                  </span>
                )}
              </div>

              <div
                className="border-y border-[var(--border-subtle)]"
                data-testid="nutrition-meal-mix"
              >
                {mealSlots.map((slot) => {
                  const codeMap: Record<MealCategory, string> = {
                    breakfast: 'BRK',
                    lunch: 'LNC',
                    dinner: 'DIN',
                    snack: 'SNK',
                  };
                  const count = meals.filter((m) => m.category === slot.id).length;
                  const loggedToday = todayMeals.some((m) => m.category === slot.id);
                  const sharePct = meals.length > 0 ? Math.round((count / meals.length) * 100) : 0;
                  const barWidth = count === 0 ? 0 : Math.max(sharePct, 6);
                  const isActiveFilter = categoryFilter === slot.id;
                  return (
                    <button
                      key={slot.id}
                      type="button"
                      aria-pressed={isActiveFilter}
                      aria-label={`Filter by ${slot.label}: ${count} meals (${sharePct}%)`}
                      data-active={isActiveFilter ? 'true' : 'false'}
                      data-charged={loggedToday ? 'true' : 'false'}
                      data-testid={`meal-mix-filter-${slot.id}`}
                      onClick={() => {
                        triggerMicroHaptic('detent');
                        playInterfaceSound('toggle');
                        setDeckTab('meals');
                        setCategoryFilter((prev) => (prev === slot.id ? 'all' : slot.id));
                      }}
                      className="vossan-trim-row block cursor-pointer focus-visible:outline focus-visible:outline-1 focus-visible:outline-[var(--endfield-accent)]"
                    >
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <span className="inline-flex items-center gap-2 min-w-0">
                          <span
                            aria-hidden="true"
                            className="inline-block w-[5px] h-[5px] shrink-0"
                            style={{
                              backgroundColor: isActiveFilter
                                ? 'var(--endfield-accent)'
                                : loggedToday
                                  ? 'var(--signal-emerald)'
                                  : 'var(--border-strong)',
                            }}
                          />
                          <span
                            className={`font-mono text-[10px] font-bold uppercase tracking-[0.12em] ${
                              isActiveFilter
                                ? 'text-[var(--endfield-accent)]'
                                : loggedToday
                                  ? 'text-[var(--signal-emerald)]'
                                  : 'text-[var(--ink-primary)]'
                            }`}
                          >
                            {codeMap[slot.id]}
                          </span>
                          <span className="text-[11px] text-[var(--ink-secondary)] truncate">
                            {slot.label}
                          </span>
                        </span>
                        <span className="font-mono text-[10px] tabular-nums text-[var(--ink-muted)] shrink-0">
                          <strong className="text-[var(--ink-primary)] font-semibold">{count}</strong> · {sharePct}%
                        </span>
                      </div>

                      {/* 1px Calibrated Horizontal Ruler Track with Sharp Solid Fill */}
                      <div className="vossan-trim-track" aria-hidden="true">
                        {barWidth > 0 && (
                          <div
                            className="vossan-trim-fill"
                            style={{ width: `${Math.min(100, barWidth)}%` }}
                          />
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Calibrated Ruler Axis Labels (Aligned to 0 / 25 / 50 / 75 / 100 Track Ticks) */}
              <div className="flex items-center justify-between font-mono text-[8px] uppercase tracking-[0.08em] text-[var(--ink-muted)] tabular-nums px-[0.65rem]">
                <span>0</span>
                <span>25</span>
                <span>50</span>
                <span>75</span>
                <span>100</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => navigate('/nutrition/scanner')}
            className="endfield-module-tile endfield-tile-row text-left px-3.5 py-2.5 flex items-center justify-between gap-3 cursor-pointer shrink-0"
          >
            <div className="min-w-0">
              <p className="font-mono text-[9.5px] font-semibold uppercase tracking-[0.12em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">
                AI Food Scanner
              </p>
              <p className="text-[11px] text-[var(--ink-muted)] mt-0.5">
                Estimate meal ingredients from a photo (never saved).
              </p>
            </div>
            <span className="inline-flex items-center gap-1 shrink-0 font-mono text-[10.5px] uppercase tracking-[0.08em] text-[var(--ink-primary)]">
              <Camera className="w-3.5 h-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
              →
            </span>
          </button>
        </aside>
      </div>

      <ConfirmDialog
        open={Boolean(confirmDeleteMeal)}
        title="Delete this meal entry?"
        description={`"${confirmDeleteMeal?.name ?? ''}" will be permanently removed from this device. This cannot be undone.`}
        confirmLabel="Delete meal"
        onConfirm={() => {
          const meal = confirmDeleteMeal;
          setConfirmDeleteMeal(null);
          if (meal) void deleteMeal(meal.id, true);
        }}
        onCancel={() => setConfirmDeleteMeal(null)}
      />

      <Dialog
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditingMeal(null);
        }}
        title={editingMeal ? 'Edit Meal' : 'Record Meal'}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <Input label="Meal name" placeholder="e.g., Roasted salmon bowl with quinoa" value={name} onChange={(e) => setName(e.target.value)} required />
          <div className="grid sm:grid-cols-2 gap-3">
            <Select
              label="Category"
              value={category}
              onChange={(e) => setCategory(e.target.value as MealCategory)}
              options={[
                { value: 'breakfast', label: 'Breakfast' },
                { value: 'lunch', label: 'Lunch' },
                { value: 'dinner', label: 'Dinner' },
                { value: 'snack', label: 'Snack' },
              ]}
            />
            <Input label="Approximate time" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
          </div>
          <Input label="Ingredients (comma separated)" placeholder="quinoa, greens, salmon, olive oil" value={ingredientsText} onChange={(e) => setIngredientsText(e.target.value)} />
          <TextArea label="Description" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
          <TextArea label="How did you feel afterward?" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setModalOpen(false)} disabled={saving}>Cancel</Button>
            <Button type="submit" disabled={saving}>{saving ? 'Saving...' : 'Save Meal'}</Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* Screen 16: AI Food Photo Scanner                                           */
/* -------------------------------------------------------------------------- */
export const FoodScannerPage: React.FC = () => {
  const { data, services, saveMeal, updatePreferences } = useApp();
  const navigate = useNavigate();

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [imagePayload, setImagePayload] = useState<{ mimeType: 'image/jpeg' | 'image/png' | 'image/webp'; base64Data: string } | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [disclosureOpen, setDisclosureOpen] = useState(false);
  const [activeProvider, setActiveProvider] = useState<ProviderIdentityInput>({ provider: 'gemini' });

  const [mealName, setMealName] = useState('');
  const [ingredientsText, setIngredientsText] = useState('');
  const [nutritionSummary, setNutritionSummary] = useState('');
  const [uncertainty, setUncertainty] = useState<'low' | 'medium' | 'high'>('medium');
  const [corrections, setCorrections] = useState<string[]>([]);
  const [category, setCategory] = useState<MealCategory>('lunch');
  const [notes, setNotes] = useState('');
  const [hasResult, setHasResult] = useState(false);

  const scannerUtilityConfig = useMemo(
    () =>
      data
        ? {
            id: 'nutrition-scanner',
            title: 'Food Scanner',
            groups: [
              {
                id: 'scanner-views',
                title: 'Section',
                items: [
                  {
                    id: 'scanner-journal',
                    kind: 'link' as const,
                    label: 'Meal Journal',
                    icon: 'utensils' as const,
                    to: '/nutrition',
                  },
                  {
                    id: 'scanner-active',
                    kind: 'link' as const,
                    label: 'Food Scanner',
                    icon: 'camera' as const,
                    to: '/nutrition/scanner',
                    active: true,
                  },
                ],
              },
            ],
          }
        : null,
    [data],
  );
  useRegisterContextualUtility(scannerUtilityConfig);

  if (!data) return null;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    if (!APP_CONFIG.uploads.allowedImageTypes.includes(file.type as 'image/jpeg' | 'image/png' | 'image/webp')) {
      setError('Unsupported file format. Please select a JPEG, PNG, or WebP photograph.');
      return;
    }
    if (file.size > APP_CONFIG.uploads.maxImageBytes) {
      setError('Image exceeds the 5 MB size limit. Please choose a smaller photograph.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result);
      const base64Data = dataUrl.split(',')[1] ?? '';
      setPreviewUrl(dataUrl);
      setImagePayload({
        mimeType: file.type as 'image/jpeg' | 'image/png' | 'image/webp',
        base64Data,
      });
    };
    reader.readAsDataURL(file);
  };

  const executeAnalyze = async () => {
    if (!imagePayload) return;
    setAnalyzing(true);
    setError(null);
    try {
      const { data: res } = await services.aiService.generateStructured({
        capabilityId: 'food_photo_analysis',
        systemInstruction: PROMPT_TEMPLATES.foodPhotoSystem(),
        prompt: 'Analyze this meal photo for general educational food awareness. Estimate likely foods, approximate ingredients, uncertainty level, and suggested manual checks.',
        schema: AIFoodRecognitionSchema,
        image: imagePayload,
      });

      setMealName(res.possibleFoodNames.join(', '));
      setIngredientsText(res.approximateIngredients.join(', '));
      setNutritionSummary(res.generalNutritionInfo);
      setUncertainty(res.uncertaintyLevel);
      setCorrections(res.suggestedCorrections);
      setHasResult(true);
    } catch (err) {
      setError(formatUserFacingAIError(err, { context: 'vision' }).message);
    } finally {
      setAnalyzing(false);
    }
  };

  const handleAnalyze = async () => {
    if (!imagePayload) return;
    let identity: ProviderIdentityInput = { provider: 'gemini' };
    try {
      const cfg = await services.aiService.getConfig();
      identity = { provider: cfg.provider, customBaseUrl: cfg.custom.baseUrl };
    } catch {
      // Fall back to default provider label for disclosure
    }
    setActiveProvider(identity);
    if (!hasValidDisclosureConsent(data.preferences.aiDisclosures, identity, 'image_analysis')) {
      setDisclosureOpen(true);
      return;
    }
    await executeAnalyze();
  };

  const handleConfirmDisclosure = async () => {
    setDisclosureOpen(false);
    await updatePreferences({
      aiDisclosures: recordDisclosureConsent(data.preferences.aiDisclosures, activeProvider, 'image_analysis'),
    });
    await executeAnalyze();
  };

  const handleSaveToJournal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mealName.trim()) return;
    await saveMeal({
      id: `meal-ai-${Date.now()}`,
      date: toDateKey(),
      time: new Date().toTimeString().slice(0, 5),
      category,
      name: mealName.trim(),
      description: 'Analyzed from photograph and reviewed manually.',
      ingredients: ingredientsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      nutritionSummary: nutritionSummary.trim(),
      uncertaintyLevel: uncertainty,
      aiAnalyzed: true,
      notes: notes.trim(),
      createdAt: new Date().toISOString(),
    });
    navigate('/nutrition');
  };

  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <Link to="/nutrition" className="inline-flex items-center gap-1 font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--ink-muted)] hover:text-[var(--accent-primary)]">
          <ArrowLeft className="w-3 h-3" />
          Back to Nutrition Journal
        </Link>
        <PageHeader title="AI Meal Photo Scanner" />
      </div>

      <div className="grid lg:grid-cols-12 gap-3 items-stretch">
        <section className="lg:col-span-5 flex flex-col justify-between gap-3 pb-4 lg:pb-0 lg:pr-5 lg:border-r border-[var(--border-subtle)]">
          <div className="space-y-2.5">
            <SectionHeader title="1. Upload Photo" subtitle="JPEG, PNG, WebP · Max 5 MB" />
            <label className="flex flex-col items-center justify-center p-5 chamfer-sm border border-dashed border-[var(--border-strong)] bg-[var(--surface-canvas)] hover:border-[var(--accent-primary)] transition-colors cursor-pointer text-center">
              <Upload className="w-5 h-5 text-[var(--accent-primary)] mb-1.5" />
              <span className="text-xs font-semibold text-[var(--ink-primary)]">Select meal photo</span>
              <span className="text-[11px] text-[var(--ink-muted)] mt-0.5">Not saved locally</span>
              <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handleFileChange} className="sr-only" />
            </label>

            {previewUrl && (
              <div className="space-y-2">
                <img
                  src={previewUrl}
                  alt="Selected meal preview"
                  className="w-full max-h-48 object-cover image-frame-inset"
                />
                <Button size="sm" onClick={handleAnalyze} disabled={analyzing} className="w-full">
                  {analyzing ? 'Estimating...' : 'Analyze Photo'}
                </Button>
              </div>
            )}

            {error && <ErrorState message={error} onRetry={imagePayload ? handleAnalyze : undefined} />}
          </div>
        </section>

        <section className="lg:col-span-7 space-y-3">
          <SectionHeader
            title="2. Review & Save"
            subtitle={hasResult ? `Uncertainty: ${uncertainty.toUpperCase()}` : undefined}
          />
          {corrections.length > 0 && (
            <div className="p-2.5 chamfer-xs bg-[var(--surface-subtle)] border border-[var(--border-subtle)] text-[11px] text-[var(--ink-secondary)] space-y-0.5">
              <p className="font-semibold text-[var(--ink-primary)]">Suggested Checks:</p>
              {corrections.map((c, idx) => (
                <p key={idx}>• {c}</p>
              ))}
            </div>
          )}
          <form onSubmit={handleSaveToJournal} className="space-y-2.5">
            <div className="grid sm:grid-cols-3 gap-2.5">
              <div className="sm:col-span-2">
                <Input label="Meal name" value={mealName} onChange={(e) => setMealName(e.target.value)} required />
              </div>
              <Select
                label="Category"
                value={category}
                onChange={(e) => setCategory(e.target.value as MealCategory)}
                options={[
                  { value: 'breakfast', label: 'Breakfast' },
                  { value: 'lunch', label: 'Lunch' },
                  { value: 'dinner', label: 'Dinner' },
                  { value: 'snack', label: 'Snack' },
                ]}
              />
            </div>
            <Input label="Approximate ingredients" value={ingredientsText} onChange={(e) => setIngredientsText(e.target.value)} />
            <div className="grid sm:grid-cols-2 gap-2.5">
              <TextArea label="General nutrition observation" rows={2} value={nutritionSummary} onChange={(e) => setNutritionSummary(e.target.value)} />
              <TextArea label="Personal notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
            </div>
            <Button type="submit" size="sm" disabled={!mealName.trim()}>
              Save Reviewed Meal to Journal
            </Button>
          </form>
        </section>
      </div>

      <ThirdPartyAIDisclosureDialog
        open={disclosureOpen}
        provider={activeProvider}
        purpose="image_analysis"
        onCancel={() => setDisclosureOpen(false)}
        onConfirm={handleConfirmDisclosure}
      />
    </div>
  );
};
