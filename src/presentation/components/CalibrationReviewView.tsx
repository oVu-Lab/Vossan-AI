import React from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Clock,
  Info,
  Repeat,
  Rocket,
  Sliders,
  Sparkles,
  Target,
  Timer,
  Trash2,
  User,
} from 'lucide-react';
import {
  CALIBRATION_TOPICS,
  type CanonicalCalibrationTopicId,
} from '../../domain/calibrationPrompt';
import type { CalibrationResult } from '../../domain/calibrationSchemas';
import type { DayBlock, MeridianModuleId } from '../../domain/types';
import { Button, InlineMarkdown, MarkdownView } from '../design-system/primitives';
import { playInterfaceSound } from '../design-system/sound';

const MODULE_OPTIONS: ReadonlyArray<{ id: MeridianModuleId; label: string }> = [
  { id: 'focus', label: 'Focus Timer' },
  { id: 'analytics', label: 'Analytics' },
  { id: 'workouts', label: 'Movement & Workouts' },
  { id: 'breathing', label: 'Guided Breathing' },
  { id: 'nutrition', label: 'Nutrition Journal' },
  { id: 'social', label: 'Social Practice' },
  { id: 'wellness', label: 'Posture & Ergonomics' },
  { id: 'style', label: 'Style Feedback' },
];

export interface CalibrationReviewViewProps {
  plan: CalibrationResult;
  /** Optional Core Context areas not explicitly specified during calibration (marked clearly, editable). */
  missingCoreTopics?: CanonicalCalibrationTopicId[];
  onChangePlan: (next: CalibrationResult) => void;
  onBackToConversation: () => void;
  onConfirmCreate: () => Promise<void>;
  creating: boolean;
  error: string | null;
}

/**
 * Editable, explainable Review Screen shown before Meridian writes any calibration records.
 * Displays:
 * - What will be created (Goals, Milestones, Habits, Routines/Plans, Focus, Modules)
 * - Why each item was suggested (grounded rationale)
 * - Editable targets, units, frequencies, durations, and blocks
 * - Transparent AI assumptions and daily time-budget check
 */
export const CalibrationReviewView: React.FC<CalibrationReviewViewProps> = ({
  plan,
  missingCoreTopics = [],
  onChangePlan,
  onBackToConversation,
  onConfirmCreate,
  creating,
  error,
}) => {
  const removeGoal = (idx: number) => {
    playInterfaceSound('toggle');
    const removedTempId = plan.goals[idx]?.tempId;
    const nextGoals = plan.goals.filter((_, i) => i !== idx);
    const nextPlans = plan.initialPlans.map((p) =>
      p.relatedGoalTempId === removedTempId ? { ...p, relatedGoalTempId: null } : p,
    );
    onChangePlan({ ...plan, goals: nextGoals, initialPlans: nextPlans });
  };

  const updateGoalTitle = (idx: number, title: string) => {
    const nextGoals = plan.goals.map((g, i) => (i === idx ? { ...g, title } : g));
    onChangePlan({ ...plan, goals: nextGoals });
  };

  const removeMilestone = (goalIdx: number, msIdx: number) => {
    playInterfaceSound('toggle');
    const nextGoals = plan.goals.map((g, i) =>
      i === goalIdx ? { ...g, milestones: g.milestones.filter((_, m) => m !== msIdx) } : g,
    );
    onChangePlan({ ...plan, goals: nextGoals });
  };

  const removeHabit = (idx: number) => {
    playInterfaceSound('toggle');
    onChangePlan({ ...plan, habits: plan.habits.filter((_, i) => i !== idx) });
  };

  const updateHabitField = <K extends keyof CalibrationResult['habits'][number]>(
    idx: number,
    field: K,
    value: CalibrationResult['habits'][number][K],
  ) => {
    onChangePlan({
      ...plan,
      habits: plan.habits.map((h, i) => (i === idx ? { ...h, [field]: value } : h)),
    });
  };

  const removePlanItem = (idx: number) => {
    playInterfaceSound('toggle');
    onChangePlan({ ...plan, initialPlans: plan.initialPlans.filter((_, i) => i !== idx) });
  };

  const updatePlanItemField = <K extends keyof CalibrationResult['initialPlans'][number]>(
    idx: number,
    field: K,
    value: CalibrationResult['initialPlans'][number][K],
  ) => {
    onChangePlan({
      ...plan,
      initialPlans: plan.initialPlans.map((p, i) => (i === idx ? { ...p, [field]: value } : p)),
    });
  };

  const toggleModule = (mod: MeridianModuleId) => {
    playInterfaceSound('toggle');
    const exists = plan.enabledModules.includes(mod);
    const next = exists
      ? plan.enabledModules.filter((m) => m !== mod)
      : [...plan.enabledModules, mod];
    onChangePlan({ ...plan, enabledModules: next });
  };

  const updateFocusMinutes = (field: 'preferredSessionMinutes' | 'breakMinutes' | 'dailyGoalMinutes', value: number) => {
    if (!plan.focusSettings) return;
    onChangePlan({
      ...plan,
      focusSettings: {
        ...plan.focusSettings,
        [field]: value,
      },
    });
  };

  // Compute transparent daily time commitment estimate from proposed plans + duration habits
  const estimatedPlanMinutes = plan.initialPlans.reduce((sum, p) => sum + p.estimatedMinutes, 0);
  const estimatedHabitMinutes = plan.habits.reduce((sum, h) => {
    const unit = h.unit.trim().toLowerCase();
    if (unit === 'minutes' || unit === 'minute' || unit === 'min' || unit === 'mins') {
      return sum + h.targetValue;
    }
    if (unit === 'hours' || unit === 'hour' || unit === 'hr' || unit === 'hrs') {
      return sum + h.targetValue * 60;
    }
    return sum;
  }, 0);
  const availableWeekday = plan.profile.availableTimePerDayMinutes;
  const assumptions = plan.assumptions ?? [];
  const missingTopicLabels = missingCoreTopics.map(
    (id) => CALIBRATION_TOPICS.find((t) => t.id === id)?.label ?? id,
  );

  const updateProfileWeekdayMinutes = (rawValue: string) => {
    const trimmed = rawValue.trim();
    if (!trimmed) {
      onChangePlan({
        ...plan,
        profile: { ...plan.profile, availableTimePerDayMinutes: null },
      });
      return;
    }
    const num = Math.round(Number(trimmed));
    if (Number.isFinite(num) && num >= 15 && num <= 720) {
      onChangePlan({
        ...plan,
        profile: { ...plan.profile, availableTimePerDayMinutes: num },
      });
    }
  };

  const updatePlanningStyle = (rawValue: string) => {
    const nextVal = rawValue.trim();
    onChangePlan({
      ...plan,
      profile: { ...plan.profile, planningStyle: nextVal ? nextVal : null },
    });
  };

  return (
    <div className="space-y-6">
      <div className="space-y-1.5 pb-4 border-b border-[var(--border-subtle)]">
        <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">
          Final Review · Edit &amp; Confirm Before Creating
        </p>
        <h2 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-[var(--ink-primary)]">
          Your Tailored Vossan AI Workspace
        </h2>
        <MarkdownView content={plan.summary} className="text-[var(--ink-secondary)]" />
      </div>

      {error && (
        <div
          role="alert"
          className="p-3.5 chamfer-xs border border-[var(--state-danger)]/50 bg-[var(--state-danger)]/8 text-xs flex items-start gap-2.5"
        >
          <AlertCircle className="w-4 h-4 text-[var(--state-danger)] shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <p className="font-medium text-[var(--ink-primary)]">Workspace creation failed</p>
            <p className="text-[var(--ink-secondary)] leading-relaxed">
              {error} Your calibration plan is preserved—review or click Create My Vossan AI Workspace to retry.
            </p>
          </div>
        </div>
      )}

      {/* Optional Missing Core Context Notice (never blocks Review; clearly editable) */}
      {missingTopicLabels.length > 0 && (
        <section className="p-3.5 chamfer-xs border border-[var(--accent-primary)]/40 bg-[var(--accent-soft)] text-xs flex items-start gap-2.5">
          <Info className="w-4 h-4 text-[var(--accent-primary)] shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-medium text-[var(--ink-primary)]">
              Optional calibration details left unspecified: {missingTopicLabels.join(', ')}
            </p>
            <p className="text-[var(--ink-secondary)] leading-relaxed">
              Nothing was invented for unspecified preferences. You can edit any field below now, create your workspace as-is, or go back to calibration to share more detail.
            </p>
          </div>
        </section>
      )}

      {/* Profile & Time Budget Summary */}
      <section className="p-4 chamfer-sm border border-[var(--border-subtle)] bg-[var(--surface-canvas)] space-y-3">
        <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-[0.12em] text-[var(--ink-muted)]">
          <User className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
          <span>Profile, Schedule &amp; Time Budget</span>
        </div>
        <div className="grid sm:grid-cols-4 gap-3 text-sm">
          <div>
            <p className="text-[11px] font-mono text-[var(--ink-muted)]">Name &amp; Voice</p>
            <p className="font-semibold text-[var(--ink-primary)] mt-0.5 capitalize">
              {plan.profile.displayName || 'Explorer'} · {plan.profile.coachingTone}
            </p>
          </div>
          <label className="space-y-1">
            <span className="block text-[11px] font-mono text-[var(--ink-muted)]">Weekday Budget (min)</span>
            <input
              type="number"
              min={15}
              max={720}
              placeholder="Unspecified"
              aria-label="Weekday time budget in minutes"
              value={availableWeekday ?? ''}
              onChange={(e) => updateProfileWeekdayMinutes(e.target.value)}
              className="w-full chamfer-xs border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2 py-1 text-xs font-mono tabular-nums text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
            />
          </label>
          <label className="space-y-1">
            <span className="block text-[11px] font-mono text-[var(--ink-muted)]">Planning Style</span>
            <select
              aria-label="Planning style"
              value={plan.profile.planningStyle ?? ''}
              onChange={(e) => updatePlanningStyle(e.target.value)}
              className="w-full chamfer-xs border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2 py-1 text-xs text-[var(--ink-primary)]"
            >
              <option value="">Unspecified</option>
              <option value="light">Light</option>
              <option value="structured">Structured</option>
              <option value="time-blocked">Time-blocked</option>
            </select>
          </label>
          <div>
            <p className="text-[11px] font-mono text-[var(--ink-muted)]">Proposed Load</p>
            <p className="font-semibold font-mono tabular-nums text-[var(--ink-primary)] mt-0.5">
              {Math.round(estimatedPlanMinutes)}m plans
              {estimatedHabitMinutes > 0 ? ` · ${Math.round(estimatedHabitMinutes)}m habits` : ''}
            </p>
            <p className="text-[11px] text-[var(--ink-secondary)] mt-0.5">
              {plan.profile.primaryFocusAreas.length > 0 ? plan.profile.primaryFocusAreas.join(' · ') : 'Unspecified focus'}
            </p>
          </div>
        </div>
      </section>

      {/* Transparent AI Assumptions */}
      {assumptions.length > 0 && (
        <section className="p-4 chamfer-sm border border-[var(--highlight-primary)]/40 bg-[var(--highlight-primary)]/6 space-y-2">
          <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-[0.12em] text-[var(--highlight-primary)]">
            <Info className="w-3.5 h-3.5" />
            <span>AI Assumptions Made</span>
          </div>
          <ul className="space-y-1 text-xs text-[var(--ink-secondary)] leading-relaxed">
            {assumptions.map((item, idx) => (
              <li key={idx} className="flex items-start gap-2">
                <span className="text-[var(--highlight-primary)] mt-0.5">•</span>
                <InlineMarkdown content={item} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Proposed Goals & Milestones */}
      <section className="space-y-2.5">
        <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-[0.12em] text-[var(--ink-muted)]">
          <Target className="w-3.5 h-3.5 text-[var(--signal-cobalt)]" />
          <span>Goals ({plan.goals.length})</span>
        </div>
        {plan.goals.length === 0 ? (
          <p className="text-xs text-[var(--ink-muted)] p-3 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-canvas)]">
            No goals included — you can add goals anytime after entering Vossan AI.
          </p>
        ) : (
          <div className="space-y-2.5">
            {plan.goals.map((goal, idx) => (
              <div
                key={goal.tempId}
                className="p-3.5 chamfer-sm border border-[var(--border-subtle)] bg-[var(--surface-canvas)] space-y-2.5"
              >
                <div className="flex items-start gap-2">
                  <input
                    type="text"
                    aria-label={`Goal ${idx + 1} title`}
                    value={goal.title}
                    onChange={(e) => updateGoalTitle(idx, e.target.value)}
                    className="flex-1 bg-transparent border-b border-transparent focus:border-[var(--accent-primary)] focus:outline-none text-sm font-semibold text-[var(--ink-primary)] py-0.5"
                  />
                  <button
                    type="button"
                    onClick={() => removeGoal(idx)}
                    aria-label={`Remove goal ${goal.title}`}
                    className="p-1 text-[var(--ink-muted)] hover:text-[var(--state-danger)] cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <MarkdownView content={goal.description} compact className="text-[var(--ink-secondary)]" />
                {goal.rationale && (
                  <p className="text-xs text-[var(--ink-secondary)] px-2.5 py-1.5 chamfer-xs bg-[var(--surface-elevated)] border-l-2 border-[var(--signal-cobalt)]">
                    <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--signal-cobalt)] mr-1.5">
                      Why suggested:
                    </span>
                    <InlineMarkdown content={goal.rationale} />
                  </p>
                )}
                <p className="text-[11px] font-mono text-[var(--ink-muted)]">
                  {goal.category} · {goal.horizon}-term · {goal.priority} priority
                  {goal.targetDate ? ` · Target ${goal.targetDate}` : ''}
                </p>
                {goal.milestones.length > 0 && (
                  <ul className="space-y-1 pt-1 border-t border-[var(--border-subtle)]">
                    {goal.milestones.map((ms, mIdx) => (
                      <li key={`${goal.tempId}-ms-${mIdx}`} className="flex items-center justify-between gap-2 text-xs">
                        <span className="text-[var(--ink-secondary)] flex items-center gap-1.5 min-w-0">
                          <CheckCircle2 className="w-3 h-3 text-[var(--accent-primary)] shrink-0" />
                          <span className="truncate">{ms.title}</span>
                          {ms.dueDate && (
                            <span className="font-mono text-[10px] text-[var(--ink-muted)] shrink-0">
                              ({ms.dueDate})
                            </span>
                          )}
                        </span>
                        <button
                          type="button"
                          onClick={() => removeMilestone(idx, mIdx)}
                          aria-label={`Remove milestone ${ms.title}`}
                          className="text-[11px] text-[var(--ink-muted)] hover:text-[var(--state-danger)] cursor-pointer shrink-0"
                        >
                          Remove
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Proposed Habits (Editable Target, Unit & Frequency) */}
      <section className="space-y-2.5">
        <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-[0.12em] text-[var(--ink-muted)]">
          <Repeat className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
          <span>Starter Habits ({plan.habits.length})</span>
        </div>
        {plan.habits.length === 0 ? (
          <p className="text-xs text-[var(--ink-muted)] p-3 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-canvas)]">
            No starter habits selected.
          </p>
        ) : (
          <div className="grid sm:grid-cols-2 gap-2.5">
            {plan.habits.map((habit, idx) => (
              <div
                key={`hab-${idx}`}
                className="p-3.5 chamfer-sm border border-[var(--border-subtle)] bg-[var(--surface-canvas)] space-y-2.5"
              >
                <div className="flex items-start gap-2">
                  <input
                    type="text"
                    aria-label={`Habit ${idx + 1} title`}
                    value={habit.title}
                    onChange={(e) => updateHabitField(idx, 'title', e.target.value)}
                    className="flex-1 bg-transparent border-b border-transparent focus:border-[var(--accent-primary)] focus:outline-none text-sm font-semibold text-[var(--ink-primary)] py-0.5"
                  />
                  <button
                    type="button"
                    onClick={() => removeHabit(idx)}
                    aria-label={`Remove habit ${habit.title}`}
                    className="p-1 text-[var(--ink-muted)] hover:text-[var(--state-danger)] cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <MarkdownView content={habit.description} compact className="text-[var(--ink-secondary)]" />
                {habit.rationale && (
                  <p className="text-[11px] text-[var(--ink-secondary)] px-2 py-1.5 chamfer-xs bg-[var(--surface-elevated)] border-l-2 border-[var(--accent-primary)]">
                    <span className="font-mono text-[10px] uppercase text-[var(--accent-strong)] dark:text-[var(--accent-primary)] mr-1">
                      Why:
                    </span>
                    <InlineMarkdown content={habit.rationale} />
                  </p>
                )}

                {/* Editable Target, Unit & Frequency */}
                <div className="grid grid-cols-3 gap-1.5 pt-1 border-t border-[var(--border-subtle)]">
                  <label className="space-y-0.5">
                    <span className="block text-[10px] font-mono text-[var(--ink-muted)]">Target</span>
                    <input
                      type="number"
                      step="any"
                      min="0.1"
                      max="1000"
                      aria-label={`Habit ${idx + 1} target`}
                      value={habit.targetValue}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        if (Number.isFinite(val) && val > 0 && val <= 1000) {
                          updateHabitField(idx, 'targetValue', val);
                        }
                      }}
                      className="w-full chamfer-xs border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2 py-1 text-xs font-mono tabular-nums text-[var(--ink-primary)]"
                    />
                  </label>
                  <label className="space-y-0.5">
                    <span className="block text-[10px] font-mono text-[var(--ink-muted)]">Unit</span>
                    <input
                      type="text"
                      aria-label={`Habit ${idx + 1} unit`}
                      value={habit.unit}
                      onChange={(e) => updateHabitField(idx, 'unit', e.target.value)}
                      className="w-full chamfer-xs border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2 py-1 text-xs font-mono text-[var(--ink-primary)]"
                    />
                  </label>
                  <label className="space-y-0.5">
                    <span className="block text-[10px] font-mono text-[var(--ink-muted)]">Cadence</span>
                    <select
                      aria-label={`Habit ${idx + 1} frequency`}
                      value={habit.frequencyType}
                      onChange={(e) =>
                        updateHabitField(
                          idx,
                          'frequencyType',
                          e.target.value as CalibrationResult['habits'][number]['frequencyType'],
                        )
                      }
                      className="w-full chamfer-xs border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-1.5 py-1 text-xs text-[var(--ink-primary)]"
                    >
                      <option value="daily">Daily</option>
                      <option value="weekdays">Weekdays</option>
                      <option value="weekly_target">Weekly</option>
                    </select>
                  </label>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Proposed Initial Daily Plan / Routines */}
      <section className="space-y-2.5">
        <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-[0.12em] text-[var(--ink-muted)]">
          <Calendar className="w-3.5 h-3.5 text-[var(--highlight-primary)]" />
          <span>Suggested Routines &amp; Initial Priorities ({plan.initialPlans.length})</span>
        </div>
        {plan.initialPlans.length === 0 ? (
          <p className="text-xs text-[var(--ink-muted)] p-3 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-canvas)]">
            No initial daily plan items selected.
          </p>
        ) : (
          <div className="space-y-2">
            {plan.initialPlans.map((item, idx) => (
              <div
                key={`plan-${idx}`}
                className="p-3 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-canvas)] space-y-2"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-1">
                    <input
                      type="text"
                      aria-label={`Plan item ${idx + 1} title`}
                      value={item.title}
                      onChange={(e) => updatePlanItemField(idx, 'title', e.target.value)}
                      className="w-full bg-transparent border-b border-transparent focus:border-[var(--accent-primary)] focus:outline-none text-sm font-medium text-[var(--ink-primary)]"
                    />
                    {item.rationale && (
                      <p className="text-[11px] text-[var(--ink-secondary)]">
                        <span className="font-mono uppercase text-[var(--highlight-primary)] mr-1">Why:</span>
                        <InlineMarkdown content={item.rationale} />
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => removePlanItem(idx)}
                    aria-label={`Remove plan ${item.title}`}
                    className="p-1 text-[var(--ink-muted)] hover:text-[var(--state-danger)] cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-[var(--border-subtle)] text-xs">
                  <select
                    aria-label={`Plan item ${idx + 1} block`}
                    value={item.block}
                    onChange={(e) => updatePlanItemField(idx, 'block', e.target.value as DayBlock)}
                    className="chamfer-xs border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2 py-1 text-xs text-[var(--ink-primary)]"
                  >
                    <option value="morning">Morning</option>
                    <option value="afternoon">Afternoon</option>
                    <option value="evening">Evening</option>
                  </select>
                  <label className="inline-flex items-center gap-1 font-mono text-[11px] text-[var(--ink-muted)]">
                    <Clock className="w-3 h-3" />
                    <input
                      type="number"
                      min={5}
                      max={240}
                      aria-label={`Plan item ${idx + 1} minutes`}
                      value={item.estimatedMinutes}
                      onChange={(e) => {
                        const val = Math.max(5, Math.min(240, Number(e.target.value) || 15));
                        updatePlanItemField(idx, 'estimatedMinutes', val);
                      }}
                      className="w-14 chamfer-xs border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-1.5 py-0.5 text-xs font-mono tabular-nums text-[var(--ink-primary)]"
                    />
                    min
                  </label>
                  <span className="font-mono text-[11px] text-[var(--ink-muted)]">
                    · {item.priority} priority{item.recurrence !== 'none' ? ` · ${item.recurrence}` : ''}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Recommendations from AI Coach */}
      {plan.recommendations.length > 0 && (
        <section className="p-4 chamfer-sm border border-[var(--border-subtle)] bg-[var(--surface-canvas)] space-y-2">
          <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-[0.12em] text-[var(--ink-muted)]">
            <Sparkles className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
            <span>Starting Strategy Notes</span>
          </div>
          <ul className="space-y-1 text-xs text-[var(--ink-secondary)]">
            {plan.recommendations.map((rec, idx) => (
              <li key={idx} className="flex items-start gap-2">
                <span className="text-[var(--accent-primary)] mt-0.5">•</span>
                <InlineMarkdown content={rec} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Focus Preferences & Selected Modules */}
      <div className="grid sm:grid-cols-2 gap-4">
        {plan.focusSettings && (
          <section className="p-4 chamfer-sm border border-[var(--border-subtle)] bg-[var(--surface-canvas)] space-y-3">
            <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-[0.12em] text-[var(--ink-muted)]">
              <Timer className="w-3.5 h-3.5 text-[var(--signal-emerald)]" />
              <span>Focus Preferences</span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <label className="space-y-1">
                <span className="block text-[10px] font-mono text-[var(--ink-muted)]">Session (m)</span>
                <input
                  type="number"
                  min={10}
                  max={90}
                  value={plan.focusSettings.preferredSessionMinutes}
                  onChange={(e) =>
                    updateFocusMinutes(
                      'preferredSessionMinutes',
                      Math.max(10, Math.min(90, Number(e.target.value) || 25)),
                    )
                  }
                  className="w-full chamfer-xs border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2 py-1.5 text-xs font-mono tabular-nums text-[var(--ink-primary)]"
                />
              </label>
              <label className="space-y-1">
                <span className="block text-[10px] font-mono text-[var(--ink-muted)]">Break (m)</span>
                <input
                  type="number"
                  min={3}
                  max={30}
                  value={plan.focusSettings.breakMinutes}
                  onChange={(e) =>
                    updateFocusMinutes(
                      'breakMinutes',
                      Math.max(3, Math.min(30, Number(e.target.value) || 5)),
                    )
                  }
                  className="w-full chamfer-xs border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2 py-1.5 text-xs font-mono tabular-nums text-[var(--ink-primary)]"
                />
              </label>
              <label className="space-y-1">
                <span className="block text-[10px] font-mono text-[var(--ink-muted)]">Daily Goal</span>
                <input
                  type="number"
                  min={15}
                  max={360}
                  value={plan.focusSettings.dailyGoalMinutes}
                  onChange={(e) =>
                    updateFocusMinutes(
                      'dailyGoalMinutes',
                      Math.max(15, Math.min(360, Number(e.target.value) || 60)),
                    )
                  }
                  className="w-full chamfer-xs border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2 py-1.5 text-xs font-mono tabular-nums text-[var(--ink-primary)]"
                />
              </label>
            </div>
          </section>
        )}

        <section className="p-4 chamfer-sm border border-[var(--border-subtle)] bg-[var(--surface-canvas)] space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-[0.12em] text-[var(--ink-muted)]">
            <Sliders className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
            <span>Selected Modules</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {MODULE_OPTIONS.map((mod) => {
              const active = plan.enabledModules.includes(mod.id);
              return (
                <button
                  key={mod.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggleModule(mod.id)}
                  className={`px-2.5 py-1.5 text-xs chamfer-xs border transition-colors cursor-pointer ${
                    active
                      ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--ink-primary)] font-medium'
                      : 'border-[var(--border-subtle)] bg-[var(--surface-elevated)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  {mod.label}
                </button>
              );
            })}
          </div>
        </section>
      </div>

      {/* Action Footer */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-[var(--border-subtle)]">
        <Button type="button" variant="ghost" onClick={onBackToConversation} disabled={creating}>
          <ArrowLeft className="w-4 h-4" />
          Back to Calibration
        </Button>
        <Button type="button" size="lg" onClick={onConfirmCreate} disabled={creating}>
          <Rocket className="w-4 h-4" />
          {creating ? 'Initializing Workspace...' : 'Create My Vossan AI Workspace'}
        </Button>
      </div>
    </div>
  );
};
