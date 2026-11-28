import React from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Repeat,
  Rocket,
  Sliders,
  Target,
  Timer,
  Trash2,
  User,
} from 'lucide-react';
import type { CalibrationResult } from '../../domain/calibrationSchemas';
import type { MeridianModuleId } from '../../domain/types';
import { Button } from '../design-system/primitives';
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
  onChangePlan: (next: CalibrationResult) => void;
  onBackToConversation: () => void;
  onConfirmCreate: () => Promise<void>;
  creating: boolean;
  error: string | null;
}

/**
 * Concise, editable Review Screen shown before Meridian writes any calibration records.
 * Allows editing titles/details, toggling optional modules, or removing proposed items.
 */
export const CalibrationReviewView: React.FC<CalibrationReviewViewProps> = ({
  plan,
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

  const updateHabitTitle = (idx: number, title: string) => {
    onChangePlan({
      ...plan,
      habits: plan.habits.map((h, i) => (i === idx ? { ...h, title } : h)),
    });
  };

  const removePlanItem = (idx: number) => {
    playInterfaceSound('toggle');
    onChangePlan({ ...plan, initialPlans: plan.initialPlans.filter((_, i) => i !== idx) });
  };

  const updatePlanItemTitle = (idx: number, title: string) => {
    onChangePlan({
      ...plan,
      initialPlans: plan.initialPlans.map((p, i) => (i === idx ? { ...p, title } : p)),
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

  return (
    <div className="space-y-6">
      <div className="space-y-1.5 pb-4 border-b border-[var(--border-subtle)]">
        <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--accent-strong)] dark:text-[var(--accent-primary)]">
          Final Review · Confirm Before Creating
        </p>
        <h2 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-[var(--ink-primary)]">
          Your Tailored Meridian Workspace
        </h2>
        <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">{plan.summary}</p>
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
              {error} Your calibration plan is preserved—review or click Create My Meridian Workspace to retry.
            </p>
          </div>
        </div>
      )}

      {/* Profile Summary */}
      <section className="p-4 chamfer-sm border border-[var(--border-subtle)] bg-[var(--surface-canvas)] space-y-2.5">
        <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-[0.12em] text-[var(--ink-muted)]">
          <User className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
          <span>Profile &amp; Coaching Voice</span>
        </div>
        <div className="grid sm:grid-cols-3 gap-3 text-sm">
          <div>
            <p className="text-[11px] font-mono text-[var(--ink-muted)]">Name</p>
            <p className="font-semibold text-[var(--ink-primary)] mt-0.5">
              {plan.profile.displayName || 'Explorer'}
            </p>
          </div>
          <div>
            <p className="text-[11px] font-mono text-[var(--ink-muted)]">Coach Tone</p>
            <p className="font-semibold capitalize text-[var(--ink-primary)] mt-0.5">{plan.profile.coachingTone}</p>
          </div>
          <div>
            <p className="text-[11px] font-mono text-[var(--ink-muted)]">Focus Areas</p>
            <p className="text-xs text-[var(--ink-secondary)] mt-0.5">
              {plan.profile.primaryFocusAreas.length > 0 ? plan.profile.primaryFocusAreas.join(' · ') : 'General'}
            </p>
          </div>
        </div>
      </section>

      {/* Proposed Goals & Milestones */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-[0.12em] text-[var(--ink-muted)]">
            <Target className="w-3.5 h-3.5 text-[var(--signal-cobalt)]" />
            <span>Goals ({plan.goals.length})</span>
          </div>
        </div>
        {plan.goals.length === 0 ? (
          <p className="text-xs text-[var(--ink-muted)] p-3 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-canvas)]">
            No goals included — you can add goals anytime after entering Meridian.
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
                <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">{goal.description}</p>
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

      {/* Proposed Habits */}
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
                className="p-3.5 chamfer-sm border border-[var(--border-subtle)] bg-[var(--surface-canvas)] space-y-1.5"
              >
                <div className="flex items-start gap-2">
                  <input
                    type="text"
                    aria-label={`Habit ${idx + 1} title`}
                    value={habit.title}
                    onChange={(e) => updateHabitTitle(idx, e.target.value)}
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
                <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">{habit.description}</p>
                <p className="text-[11px] font-mono text-[var(--ink-muted)]">
                  {habit.frequencyType.replace('_', ' ')} · {habit.targetValue} {habit.unit}
                  {habit.preferredTime ? ` · ${habit.preferredTime}` : ''}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Proposed Initial Daily Plan */}
      <section className="space-y-2.5">
        <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-[0.12em] text-[var(--ink-muted)]">
          <Calendar className="w-3.5 h-3.5 text-[var(--highlight-primary)]" />
          <span>Initial Daily Plan ({plan.initialPlans.length})</span>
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
                className="p-3 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-canvas)] flex items-center justify-between gap-3"
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <input
                    type="text"
                    aria-label={`Plan item ${idx + 1} title`}
                    value={item.title}
                    onChange={(e) => updatePlanItemTitle(idx, e.target.value)}
                    className="w-full bg-transparent border-b border-transparent focus:border-[var(--accent-primary)] focus:outline-none text-sm font-medium text-[var(--ink-primary)]"
                  />
                  <p className="text-[11px] font-mono text-[var(--ink-muted)]">
                    {item.block} · {item.estimatedMinutes}m · {item.priority} priority
                    {item.recurrence !== 'none' ? ` · ${item.recurrence}` : ''}
                  </p>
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
            ))}
          </div>
        )}
      </section>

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
          {creating ? 'Initializing Workspace...' : 'Create My Meridian Workspace'}
        </Button>
      </div>
    </div>
  );
};
