import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Camera, Plus, Trash2, Upload, Utensils } from 'lucide-react';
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
import { AnimatePresence, motion } from 'motion/react';
import { CommandHeader, SegmentedGauge } from '../design-system/hud';
import { emitMechaVfx } from '../design-system/MechaVfxLayer';
import {
  MECHA_SPRING_DETENT,
  MECHA_SPRING_SNAPPY,
  triggerMicroHaptic,
  useRovingTabindex,
} from '../design-system/interactionCraft';
import { playInterfaceSound } from '../design-system/sound';

/* -------------------------------------------------------------------------- */
/* Screen 15: Nutrition & Food Journal                                        */
/* -------------------------------------------------------------------------- */
export const NutritionJournalPage: React.FC = () => {
  const { data, saveMeal, deleteMeal, pushToast } = useApp();
  const navigate = useNavigate();
  const [modalOpen, setModalOpen] = useState(false);

  const NUTRITION_CATS = ['all', 'breakfast', 'lunch', 'dinner', 'snack'] as const;
  const [categoryFilter, setCategoryFilter] = useState<'all' | MealCategory>('all');
  const catRoving = useRovingTabindex({
    count: NUTRITION_CATS.length,
    activeIndex: Math.max(0, NUTRITION_CATS.indexOf(categoryFilter)),
    onSelect: (idx) => {
      const next = NUTRITION_CATS[idx];
      if (next) setCategoryFilter(next);
    },
  });
  const [deckTab, setDeckTab] = useState<'meals' | 'quick-log'>('meals');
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
                    onSelect: () => setModalOpen(true),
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
      summary: 'Oats, berries & protein.',
    },
    {
      name: 'Salmon & Quinoa Greens Plate',
      category: 'lunch',
      time: '12:45',
      ingredients: ['salmon', 'quinoa', 'spinach', 'avocado', 'olive oil'],
      summary: 'Omega-3 protein & greens.',
    },
    {
      name: 'Roasted Chicken & Veg Medley',
      category: 'dinner',
      time: '19:00',
      ingredients: ['chicken breast', 'sweet potato', 'broccoli', 'garlic'],
      summary: 'Lean protein & roasted veg.',
    },
    {
      name: 'Apple Slices & Almond Butter',
      category: 'snack',
      time: '15:30',
      ingredients: ['apple', 'almond butter', 'cinnamon'],
      summary: 'Fiber & healthy fats.',
    },
  ];

  const openModalForSlot = (slotCategory: MealCategory, slotTime: string) => {
    setCategory(slotCategory);
    setTime(slotTime);
    setModalOpen(true);
  };

  const handleQuickLogMeal = async (
    tpl: (typeof quickMealTemplates)[number],
    event?: React.MouseEvent<HTMLElement>,
  ) => {
    const rect = event?.currentTarget?.getBoundingClientRect();
    try {
      await saveMeal({
        id: `meal-${Date.now()}`,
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
      playInterfaceSound('complete');
      triggerMicroHaptic('confirm');
      emitMechaVfx({
        x: rect ? rect.left + rect.width / 2 : Math.round(window.innerWidth * 0.5),
        y: rect ? rect.top + rect.height / 2 : Math.round(window.innerHeight * 0.35),
        color: '#22FF9B',
        xpLabel: '+10 XP',
        sparkCount: 10,
      });
      pushToast({ title: `${tpl.name} logged (+10 XP)`, tone: 'success' });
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
    if (!name.trim()) return;
    setSaving(true);
    try {
      await saveMeal({
        id: `meal-${Date.now()}`,
        date: toDateKey(),
        time,
        category,
        name: name.trim(),
        description: description.trim(),
        ingredients: ingredientsText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        nutritionSummary: 'Recorded manually for balanced food awareness.',
        notes: notes.trim(),
        createdAt: new Date().toISOString(),
      });
      playInterfaceSound('complete');
      triggerMicroHaptic('confirm');
      emitMechaVfx({
        x: Math.round(window.innerWidth * 0.5),
        y: Math.round(window.innerHeight * 0.32),
        color: '#22FF9B',
        xpLabel: '+10 XP',
        sparkCount: 10,
      });
      setModalOpen(false);
      setName('');
      setDescription('');
      setIngredientsText('');
      setNotes('');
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
        subtitle="Personal meal logging and optional AI estimates — not medical, mental health, or dietary advice."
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
          <>
            <Button variant="secondary" size="sm" onClick={() => navigate('/nutrition/scanner')} className="!min-h-[28px] !py-0.5 !px-2.5">
              <Camera className="w-3.5 h-3.5" />
              AI Food Scanner
            </Button>
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="vossan-focal-cta min-h-[28px] px-3.5 py-1 text-[11px]"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Log Meal</span>
            </button>
          </>
        }
      />

      {/* Top Unboxed Bio-Fuel Ribbon (Pure-SVG 4-Cell Arc + Interactive Meal Slot Nodes) */}
      <section aria-label="Daily bio-fuel balance" className="vossan-biofuel-ribbon px-4 py-3 flex flex-wrap items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-3.5 min-w-0">
          <svg viewBox="0 0 56 56" className="w-12 h-12 shrink-0" aria-hidden="true">
            <circle cx="28" cy="28" r="22" fill="none" stroke="var(--surface-subtle)" strokeWidth="4.5" />
            <circle
              cx="28"
              cy="28"
              r="22"
              fill="none"
              stroke={rhythmPct >= 75 ? 'var(--signal-emerald)' : 'var(--endfield-accent)'}
              strokeWidth="4.5"
              strokeDasharray={2 * Math.PI * 22}
              strokeDashoffset={2 * Math.PI * 22 * (1 - rhythmPct / 100)}
              transform="rotate(-90 28 28)"
              className="transition-all duration-300"
            />
            <text
              x="28"
              y="31"
              textAnchor="middle"
              fontFamily="var(--font-mono)"
              fontSize="11.5"
              fontWeight="700"
              fill="var(--ink-primary)"
            >
              {rhythmPct}%
            </text>
          </svg>
          <div>
            <span className="block font-mono text-[9.5px] font-bold uppercase tracking-[0.14em] text-[var(--signal-emerald)]">
              BIO-FUEL RHYTHM
            </span>
            <p className="font-display text-sm font-bold text-[var(--ink-primary)] vossan-tabular">
              {todaySlotCount} / 4 daily fuel slots logged
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {mealSlots.map((slot) => {
            const matched = todayMeals.find((m) => m.category === slot.id);
            return (
              <motion.button
                layout
                whileTap={{ scale: 0.97 }}
                transition={MECHA_SPRING_DETENT}
                key={slot.id}
                type="button"
                data-logged={matched ? 'true' : 'false'}
                onClick={() => openModalForSlot(slot.id, slot.defaultTime)}
                className="vossan-fuel-slot vossan-hw-container px-3 py-1.5 flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.08em] cursor-pointer"
              >
                <span
                  aria-hidden="true"
                  className="w-1.5 h-1.5 rounded-full"
                  style={{ backgroundColor: matched ? 'var(--signal-emerald)' : 'var(--border-strong)' }}
                />
                <span className={matched ? 'text-[var(--signal-emerald)] font-bold' : 'text-[var(--ink-primary)]'}>
                  {slot.label}
                </span>
                <span className="text-[var(--ink-muted)] vossan-tabular">
                  {matched ? matched.time : '+'}
                </span>
              </motion.button>
            );
          })}
        </div>
      </section>

      {/* Open Chronological Meal Stream + Hairline Rhythm Rail (Zero Box Walls) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch lg:min-h-0 lg:flex-1 pt-1">
        <section className="lg:col-span-8 min-w-0 flex flex-col gap-2.5 lg:min-h-0">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[var(--border-subtle)]">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="endfield-invert-plate">NU-01</span>
              <h2 className="font-display text-sm font-semibold uppercase tracking-[0.06em] text-[var(--ink-primary)]">
                {deckTab === 'meals' ? 'Bio-Fuel Log' : 'Quick-Deploy Starters'}
              </h2>
            </div>
            <SegmentedTabs<'meals' | 'quick-log'>
              ariaLabel="Nutrition deck view"
              active={deckTab}
              onChange={setDeckTab}
              items={[
                { id: 'meals', label: `Meals (${meals.length})` },
                { id: 'quick-log', label: 'Quick-Log' },
              ]}
            />
          </div>

          {deckTab === 'meals' && meals.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--border-subtle)]/70">
              <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">
                {filteredMeals.length} of {meals.length} meals
              </span>
              <div role="tablist" aria-label="Meal category filter" className="flex flex-wrap gap-1">
                {NUTRITION_CATS.map((cat, idx) => {
                  const active = categoryFilter === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      {...catRoving.getItemProps(idx)}
                      onClick={() => {
                        triggerMicroHaptic('detent');
                        setCategoryFilter(cat);
                      }}
                      className={`relative px-2.5 py-1 text-[10.5px] font-mono uppercase tracking-[0.06em] cursor-pointer transition-colors ${
                        active
                          ? 'text-[var(--ink-primary)] font-semibold'
                          : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                      }`}
                    >
                      <span>{cat}</span>
                      {active && (
                        <motion.span
                          layoutId="nutrition-cat-pill"
                          transition={MECHA_SPRING_DETENT}
                          aria-hidden="true"
                          className="absolute inset-x-0 bottom-0 h-0.5 bg-[var(--accent-primary)]"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain mecha-anchor-stream pr-1">
          {deckTab === 'quick-log' || filteredMeals.length === 0 ? (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-secondary)]">
                  {deckTab === 'quick-log'
                    ? 'Balanced Meal Templates'
                    : meals.length === 0
                      ? 'Quick Meal Starters'
                      : `No ${categoryFilter} meals yet`}
                </p>
                {deckTab === 'meals' && meals.length > 0 && categoryFilter !== 'all' && (
                  <button
                    type="button"
                    onClick={() => setCategoryFilter('all')}
                    className="font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--accent-primary)] hover:underline cursor-pointer"
                  >
                    Reset Filter
                  </button>
                )}
              </div>
              <div className="grid sm:grid-cols-2 gap-3">
                {quickMealTemplates.map((tpl, idx) => (
                  <button
                    key={tpl.name}
                    type="button"
                    onClick={(e) => void handleQuickLogMeal(tpl, e)}
                    className="vossan-loadout-strip group relative text-left px-4 py-3.5 flex flex-col justify-between gap-2 cursor-pointer !border-l-[var(--signal-emerald)]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[9.5px] font-semibold uppercase tracking-[0.1em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">
                        ML-0{idx + 1} · {tpl.category} · {tpl.time}
                      </span>
                      <span className="font-mono text-[10px] font-semibold uppercase text-[var(--signal-emerald)]">+ LOG</span>
                    </div>
                    <p className="font-display text-[13.5px] font-semibold text-[var(--ink-primary)] truncate">{tpl.name}</p>
                    <p className="text-[11px] text-[var(--ink-muted)] line-clamp-2 leading-relaxed">{tpl.summary}</p>
                  </button>
                ))}
              </div>


            </div>
          ) : (
            <ul className="divide-y divide-[var(--border-subtle)]/75">
              <AnimatePresence initial={false} mode="popLayout">
              {filteredMeals.map((m) => (
                <motion.li
                  layout
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, transition: { duration: 0.08 } }}
                  transition={MECHA_SPRING_SNAPPY}
                  key={m.id}
                  className="group py-3 pl-3.5 pr-1 flex items-start justify-between gap-3 border-l-2 border-l-[var(--endfield-accent)] hover:bg-[var(--endfield-accent)]/5 transition-colors"
                >
                  <div className="grid sm:grid-cols-12 gap-2 sm:gap-4 flex-1 min-w-0 items-baseline">
                    <div className="sm:col-span-3 shrink-0">
                      <p className="font-mono text-[11px] font-semibold tabular-nums text-[var(--ink-primary)]">
                        {m.time} <span className="text-[var(--accent-strong)] dark:text-[var(--accent-primary)] uppercase">· {m.category}</span>
                      </p>
                      <p className="font-mono text-[9.5px] text-[var(--ink-muted)] tabular-nums">
                        {m.date}
                        {m.aiAnalyzed ? ` · AI (${m.uncertaintyLevel ?? 'medium'})` : ''}
                      </p>
                    </div>
                    <div className="sm:col-span-9 space-y-1 min-w-0">
                      <p className="font-display text-sm font-semibold text-[var(--ink-primary)] leading-snug">
                        {m.name}
                      </p>
                      {m.ingredients.length > 0 && (
                        <p className="font-mono text-[10.5px] text-[var(--ink-muted)]">
                          {m.ingredients.join(' · ')}
                        </p>
                      )}
                      {(m.nutritionSummary || m.description) && (
                        <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
                          {m.nutritionSummary || m.description}
                        </p>
                      )}
                      {m.notes && <p className="text-[11px] text-[var(--ink-muted)] italic">Note: {m.notes}</p>}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteMeal(m)}
                    aria-label={`Delete meal ${m.name}`}
                    className="p-1 text-[var(--ink-muted)] hover:text-[var(--state-danger)] cursor-pointer shrink-0 opacity-70 group-hover:opacity-100 transition-opacity"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </motion.li>
              ))}
              </AnimatePresence>
            </ul>
          )}
          </div>
        </section>

        <aside className="lg:col-span-4 min-w-0 flex flex-col justify-between gap-4 border-t lg:border-t-0 lg:border-l border-[var(--border-subtle)] pt-3 lg:pt-0 lg:pl-5 lg:min-h-0 lg:overflow-y-auto overscroll-contain">
          <div className="space-y-4">
            <div className="flex items-baseline justify-between gap-2 pb-2.5 border-b border-[var(--border-subtle)]">
              <div className="flex items-center gap-2">
                <span className="endfield-invert-plate">NU-02</span>
                <h2 className="font-display text-sm font-semibold uppercase tracking-[0.06em] text-[var(--ink-primary)]">
                  Food Diversity & Mix
                </h2>
              </div>
              <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--ink-muted)] tabular-nums">
                {summary.varietyCount} items
              </span>
            </div>

            {/* Ingredient Variety & Active Days */}
            <div className="grid grid-cols-2 gap-3 pb-3 border-b border-[var(--border-subtle)]/75">
              <div>
                <span className="block font-mono text-[9.5px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">
                  UNIQUE INGREDIENTS
                </span>
                <span className="block font-display text-2xl font-bold tabular-nums text-[var(--ink-primary)] mt-0.5">
                  {summary.varietyCount}
                </span>
              </div>
              <div>
                <span className="block font-mono text-[9.5px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">
                  DAYS LOGGED
                </span>
                <span className="block font-display text-2xl font-bold tabular-nums text-[var(--endfield-accent)] mt-0.5">
                  {summary.uniqueDays}
                </span>
              </div>
            </div>

            {/* Historical Meal Category Distribution (Non-duplicated aggregate) */}
            <div className="space-y-2.5">
              <span className="block font-mono text-[9.5px] uppercase tracking-[0.14em] text-[var(--ink-muted)]">
                ALL-TIME MEAL MIX
              </span>
              {meals.length === 0 ? (
                <p className="text-xs text-[var(--ink-muted)] leading-snug">
                  Tap a fuel slot or quick starter to log meals.
                </p>
              ) : (
                <div className="space-y-2">
                  {mealSlots.map((slot) => {
                    const count = meals.filter((m) => m.category === slot.id).length;
                    const sharePct = meals.length > 0 ? Math.round((count / meals.length) * 100) : 0;
                    return (
                      <div key={slot.id} className="space-y-1">
                        <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.08em]">
                          <span className="text-[var(--ink-secondary)]">{slot.label}</span>
                          <span className="text-[var(--ink-primary)] tabular-nums">
                            {count} ({sharePct}%)
                          </span>
                        </div>
                        <SegmentedGauge
                          percent={sharePct}
                          segments={10}
                          height={5}
                          color={count > 0 ? 'var(--signal-emerald)' : 'var(--border-subtle)'}
                          label={`${slot.label} share ${sharePct}%`}
                        />
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => navigate('/nutrition/scanner')}
            className="endfield-module-tile endfield-tile-row text-left px-3.5 py-3 flex items-center justify-between gap-3 cursor-pointer"
          >
            <div className="min-w-0">
              <p className="font-mono text-[9.5px] font-semibold uppercase tracking-[0.12em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">
                AI SCANNER BAY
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

      <Dialog open={modalOpen} onClose={() => setModalOpen(false)} title="Record Meal">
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
      playInterfaceSound('complete');
      triggerMicroHaptic('confirm');
      emitMechaVfx({
        x: Math.round(window.innerWidth * 0.5),
        y: Math.round(window.innerHeight * 0.36),
        color: '#2CF6FF',
        xpLabel: undefined,
        sparkCount: 8,
      });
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
    playInterfaceSound('complete');
    triggerMicroHaptic('confirm');
    emitMechaVfx({
      x: Math.round(window.innerWidth * 0.5),
      y: Math.round(window.innerHeight * 0.34),
      color: '#22FF9B',
      xpLabel: '+10 XP',
      sparkCount: 10,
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

            <AnimatePresence initial={false}>
              {previewUrl && (
                <motion.div
                  key="scanner-preview"
                  initial={{ opacity: 0, y: 6, scale: 0.985 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, transition: { duration: 0.08 } }}
                  transition={MECHA_SPRING_SNAPPY}
                  className="space-y-2"
                >
                  <img
                    src={previewUrl}
                    alt="Selected meal preview"
                    className="w-full max-h-48 object-cover image-frame-inset"
                  />
                  <Button size="sm" onClick={handleAnalyze} disabled={analyzing} className="w-full">
                    {analyzing ? 'Estimating...' : 'Analyze Photo'}
                  </Button>
                </motion.div>
              )}
            </AnimatePresence>

            {error && <ErrorState message={error} onRetry={imagePayload ? handleAnalyze : undefined} />}
          </div>
        </section>

        <section className="lg:col-span-7 space-y-3">
          <SectionHeader
            title="2. Review & Save"
            subtitle={hasResult ? `Uncertainty: ${uncertainty.toUpperCase()}` : undefined}
          />
          <AnimatePresence initial={false}>
            {corrections.length > 0 && (
              <motion.div
                key="scanner-corrections"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, transition: { duration: 0.08 } }}
                transition={MECHA_SPRING_SNAPPY}
                className="p-2.5 chamfer-xs bg-[var(--surface-subtle)] border border-[var(--border-subtle)] text-[11px] text-[var(--ink-secondary)] space-y-0.5"
              >
                <p className="font-semibold text-[var(--ink-primary)]">Suggested Checks:</p>
                {corrections.map((c, idx) => (
                  <p key={idx}>• {c}</p>
                ))}
              </motion.div>
            )}
          </AnimatePresence>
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
