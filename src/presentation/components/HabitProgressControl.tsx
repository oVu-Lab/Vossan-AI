import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Check, Edit3, Plus, RotateCcw, X } from 'lucide-react';
import {
  classifyHabitTrackingType,
  computeHabitProgressUpdate,
  formatHabitNumber,
  formatHabitProgressLabel,
  formatHabitTargetShort,
  getHabitQuickIncrements,
  supportsDecimalProgress,
  validateAndParseHabitInput,
} from '../../domain/habitProgress';
import type { Habit } from '../../domain/types';
import { useReducedMotionSafe } from '../design-system/motion';
import { playInterfaceSound } from '../design-system/sound';
import { triggerHudBurst } from '../effects/triggerHudBurst';
import { emitMechaVfx } from '../design-system/MechaVfxLayer';

export interface HabitProgressControlProps {
  habit: Habit;
  currentValue: number;
  completed: boolean;
  onCommitValue: (nextValue: number) => Promise<void> | void;
  variant?: 'full' | 'compact';
  primaryCta?: boolean;
  disabled?: boolean;
  dateLabel?: string;
}

/**
 * Fast, adaptive progress input control for binary, duration, and quantitative habits.
 * Supports:
 * - One-tap completion shortcut showing the exact target (and safe undo/edit when complete)
 * - Contextual unit-aware quick increments (+15, +30, +60, +0.5, etc.)
 * - Direct numeric entry (set exact amount or add an amount, including decimals)
 */
export const HabitProgressControl: React.FC<HabitProgressControlProps> = ({
  habit,
  currentValue,
  completed,
  onCommitValue,
  variant = 'full',
  primaryCta = false,
  disabled = false,
  dateLabel,
}) => {
  const reduced = useReducedMotionSafe();
  const kind = classifyHabitTrackingType(habit);
  const quickIncrements = getHabitQuickIncrements(habit);
  const allowDecimals = supportsDecimalProgress(habit);

  const [entryOpen, setEntryOpen] = useState(false);
  const [entryMode, setEntryMode] = useState<'set' | 'add'>('set');
  const [rawInput, setRawInput] = useState('');
  const [inputError, setInputError] = useState<string | null>(null);
  const [justUpdated, setJustUpdated] = useState(false);

  const safeTarget = Math.max(0.01, habit.targetValue);
  const percent = Math.min(100, Math.round((currentValue / safeTarget) * 100));
  const remaining = Math.max(0, Math.round((safeTarget - currentValue) * 100) / 100);

  useEffect(() => {
    if (!justUpdated) return;
    const t = window.setTimeout(() => setJustUpdated(false), 650);
    return () => window.clearTimeout(t);
  }, [justUpdated]);

  const fireCompletionSpark = (
    event?: React.MouseEvent<HTMLElement>,
    opts?: { isCompletion?: boolean; xpLabel?: string },
  ) => {
    if (reduced || typeof document === 'undefined' || document.hidden) return;
    const level = (document.documentElement.dataset.hudIntensity as 'minimal' | 'standard' | 'max' | undefined) ?? 'standard';
    if (level === 'minimal') return;
    const rect = event?.currentTarget?.getBoundingClientRect();
    const x = event && event.clientX > 0 ? event.clientX : rect ? rect.left + rect.width / 2 : window.innerWidth / 2;
    const y = event && event.clientY > 0 ? event.clientY : rect ? rect.top + rect.height / 2 : window.innerHeight / 2;
    const isCompletion = opts?.isCompletion ?? true;
    emitMechaVfx({
      x,
      y,
      color: isCompletion ? '#2CF6FF' : '#22FF9B',
      xpLabel: opts?.xpLabel ?? (isCompletion ? '+25 XP' : '+10 XP'),
      sparkCount: isCompletion ? 14 : 10,
    });
    if (isCompletion) {
      triggerHudBurst({ x, y, color: '#2CF6FF', count: 14, intensity: level });
    }
  };

  const commit = async (
    nextVal: number,
    isCompletionSound: boolean,
    event?: React.MouseEvent<HTMLElement>,
    opts?: { fireVfx?: boolean; xpLabel?: string },
  ) => {
    playInterfaceSound(isCompletionSound ? 'complete' : 'toggle');
    if (isCompletionSound || opts?.fireVfx) {
      fireCompletionSpark(event, {
        isCompletion: isCompletionSound,
        xpLabel: opts?.xpLabel,
      });
    }
    setJustUpdated(true);
    await onCommitValue(nextVal);
  };

  const handleQuickAdd = async (delta: number, event?: React.MouseEvent<HTMLElement>) => {
    if (disabled) return;
    const result = computeHabitProgressUpdate(currentValue, habit.targetValue, {
      mode: 'add',
      amount: delta,
    });
    await commit(result.nextValue, result.completed && !completed, event, {
      fireVfx: true,
      xpLabel: result.completed && !completed ? '+25 XP' : `+${formatHabitNumber(delta)}`,
    });
  };

  const handleCompleteOrUndo = async (event?: React.MouseEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (completed) {
      const result = computeHabitProgressUpdate(currentValue, habit.targetValue, { mode: 'reset' });
      await commit(result.nextValue, false, event);
    } else {
      const result = computeHabitProgressUpdate(currentValue, habit.targetValue, { mode: 'complete' });
      await commit(result.nextValue, true, event);
    }
  };

  const openDirectEntry = (mode: 'set' | 'add' = 'set') => {
    setEntryMode(mode);
    setRawInput(mode === 'set' ? (currentValue > 0 ? formatHabitNumber(currentValue) : '') : '');
    setInputError(null);
    setEntryOpen(true);
  };

  const handleSubmitDirect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (disabled) return;
    const parsed = validateAndParseHabitInput(rawInput, habit);
    if (!parsed.ok || parsed.value === undefined) {
      setInputError(parsed.error ?? 'Enter a valid amount.');
      return;
    }

    const result = computeHabitProgressUpdate(currentValue, habit.targetValue, {
      mode: entryMode,
      amount: parsed.value,
    });
    setInputError(null);
    setEntryOpen(false);
    setRawInput('');
    await commit(result.nextValue, result.completed && !completed);
  };

  // Binary habits: crisp 1-tap toggle
  if (kind === 'binary') {
    return (
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          disabled={disabled}
          onClick={handleCompleteOrUndo}
          aria-pressed={completed}
          aria-label={`${completed ? 'Undo completion for' : 'Mark complete'} ${habit.name}`}
          className={`inline-flex items-center gap-1.5 min-h-[36px] px-3.5 py-1 text-xs font-semibold transition-all cursor-pointer active:scale-95 disabled:opacity-50 ${
            completed
              ? 'mecha-btn mecha-btn-secondary !text-[var(--signal-emerald)]'
              : primaryCta ? 'mecha-btn mecha-btn-primary hud-sheen' : 'mecha-btn mecha-btn-secondary'
          }`}
        >
          <Check className="w-3 h-3" />
          <span>{completed ? 'Completed' : 'Mark Done'}</span>
        </button>
      </div>
    );
  }

  // Compact variant (used on Dashboard rows & Next Action panel)
  if (variant === 'compact') {
    const primaryStep = quickIncrements[Math.min(1, quickIncrements.length - 1)] ?? quickIncrements[0];
    return (
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          {!completed && primaryStep !== undefined && (
            <button
              type="button"
              disabled={disabled}
              onClick={(e) => handleQuickAdd(primaryStep, e)}
              aria-label={`Add ${formatHabitNumber(primaryStep)} ${habit.unit} to ${habit.name}`}
              className="mecha-keycap inline-flex items-center justify-center min-h-[36px] px-3.5 py-1 text-xs font-mono font-semibold tabular-nums text-[var(--ink-primary)] cursor-pointer"
            >
              +{formatHabitNumber(primaryStep)}
            </button>
          )}

          <button
            type="button"
            disabled={disabled}
            onClick={() => (entryOpen ? setEntryOpen(false) : openDirectEntry('set'))}
            aria-expanded={entryOpen}
            data-active={entryOpen ? 'true' : undefined}
            aria-label={`Enter exact progress for ${habit.name}`}
            className="mecha-btn mecha-btn-secondary inline-flex items-center justify-center min-h-[36px] px-3.5 py-1 text-xs font-medium cursor-pointer"
          >
            <span className="relative z-10">{completed ? 'Edit' : 'Enter'}</span>
          </button>

          <button
            type="button"
            disabled={disabled}
            onClick={handleCompleteOrUndo}
            aria-label={
              completed
                ? `Undo completion for ${habit.name}`
                : `Complete ${habit.name} (${formatHabitTargetShort(habit.targetValue, habit.unit)})`
            }
            className={`mecha-btn inline-flex items-center justify-center gap-1.5 min-h-[38px] px-5 py-1 text-xs font-semibold cursor-pointer ${
              completed
                ? 'mecha-btn-secondary !text-[var(--signal-emerald)]'
                : primaryCta ? 'mecha-btn-primary hud-sheen' : 'mecha-btn-secondary'
            }`}
          >
            {!completed && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute left-[3px] top-[4px] bottom-[4px] w-[3px] bg-[#2CF6FF] shadow-[0_0_10px_#2CF6FF]"
              />
            )}
            {completed ? <RotateCcw className="w-3.5 h-3.5 relative z-10" /> : <Check className="w-3.5 h-3.5 relative z-10" />}
            <span className="relative z-10">{completed ? 'Undo' : `Done (${formatHabitNumber(habit.targetValue)})`}</span>
          </button>
        </div>

        {entryOpen && (
          <form
            onSubmit={handleSubmitDirect}
            className="p-2.5 chamfer-xs border border-[var(--accent-primary)]/50 bg-[var(--surface-elevated)] space-y-2"
          >
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                inputMode={allowDecimals ? 'decimal' : 'numeric'}
                step={allowDecimals ? 'any' : '1'}
                min="0"
                autoFocus
                aria-label={`Amount in ${habit.unit} for ${habit.name}`}
                value={rawInput}
                onChange={(e) => {
                  setRawInput(e.target.value);
                  setInputError(null);
                }}
                placeholder={`e.g., ${formatHabitNumber(habit.targetValue)}`}
                className="w-24 chamfer-xs border border-[var(--border-strong)] bg-[var(--surface-canvas)] px-2.5 py-1.5 text-xs font-mono tabular-nums text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent-primary)]"
              />
              <span className="text-[11px] font-mono text-[var(--ink-muted)] truncate">{habit.unit}</span>
              <button
                type="submit"
                className="ml-auto px-2.5 py-1.5 chamfer-xs bg-[var(--accent-primary)] text-[var(--accent-ink)] text-xs font-semibold cursor-pointer"
              >
                Save
              </button>
              <button
                type="button"
                onClick={() => setEntryOpen(false)}
                aria-label="Close progress entry"
                className="p-1 text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            {quickIncrements.length > 0 && (
              <div className="flex flex-wrap items-center gap-1">
                <span className="text-[10px] font-mono uppercase text-[var(--ink-muted)] mr-1">Quick add:</span>
                {quickIncrements.map((step) => (
                  <button
                    key={step}
                    type="button"
                    onClick={() => {
                      handleQuickAdd(step);
                      setEntryOpen(false);
                    }}
                    className="px-2 py-0.5 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-canvas)] text-[11px] font-mono tabular-nums text-[var(--ink-secondary)] hover:border-[var(--accent-primary)] hover:text-[var(--ink-primary)] cursor-pointer"
                  >
                    +{formatHabitNumber(step)}
                  </button>
                ))}
              </div>
            )}
            {inputError && <p className="text-[11px] text-[var(--state-danger)]">{inputError}</p>}
          </form>
        )}
      </div>
    );
  }

  // Full variant (used on HabitsPage rows & HabitDetailPage)
  return (
    <div
      className="pt-2 border-t border-[var(--border-subtle)]/70 space-y-2"
      data-testid={`habit-progress-control-${habit.id}`}
    >
      {/* Progress Readout & Animated Bar */}
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="font-mono font-semibold tabular-nums text-[var(--ink-primary)]">
              {formatHabitProgressLabel(currentValue, habit.targetValue, habit.unit)}
            </span>
            {dateLabel && (
              <span className="font-mono text-[10px] uppercase text-[var(--ink-muted)]">· {dateLabel}</span>
            )}
          </div>
          <span
            className={`font-mono text-[10.5px] tabular-nums ${
              completed ? 'text-[var(--signal-emerald)] font-semibold' : 'text-[var(--ink-muted)]'
            }`}
          >
            {completed
              ? 'Target met'
              : remaining > 0
                ? `${formatHabitNumber(remaining)} ${habit.unit} left (${percent}%)`
                : `${percent}%`}
          </span>
        </div>

        <div className="h-1.5 w-full bg-[var(--surface-subtle)] border border-[var(--border-subtle)] overflow-hidden">
          <motion.div
            className="h-full"
            style={{ backgroundColor: completed ? 'var(--signal-emerald)' : habit.color }}
            initial={false}
            animate={{
              width: `${percent}%`,
              opacity: justUpdated && !reduced ? [0.75, 1] : 1,
            }}
            transition={{ duration: reduced ? 0 : 0.3, ease: 'easeOut' }}
          />
        </div>
      </div>

      {/* Fast Input Row: Machined Keycap Quick Increments + Direct Entry + Armed Primary Complete */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {quickIncrements.map((step) => (
            <button
              key={step}
              type="button"
              disabled={disabled}
              onClick={(e) => handleQuickAdd(step, e)}
              aria-label={`Add ${formatHabitNumber(step)} ${habit.unit} to ${habit.name}`}
              className="mecha-keycap inline-flex items-center gap-0.5 min-h-[32px] px-2.5 py-0.5 text-[11px] font-mono font-semibold tabular-nums text-[var(--ink-primary)] cursor-pointer disabled:opacity-50"
            >
              <Plus className="w-2.5 h-2.5 text-[var(--accent-hover)]" />
              {formatHabitNumber(step)}
            </button>
          ))}

          <button
            type="button"
            disabled={disabled}
            onClick={() => (entryOpen ? setEntryOpen(false) : openDirectEntry('set'))}
            aria-expanded={entryOpen}
            data-active={entryOpen ? 'true' : undefined}
            aria-label={`Enter exact ${habit.unit} for ${habit.name}`}
            className="mecha-keycap inline-flex items-center gap-1 min-h-[32px] px-2.5 py-0.5 text-[11px] font-medium text-[var(--ink-primary)] cursor-pointer disabled:opacity-50"
          >
            <Edit3 className="w-3 h-3 text-[var(--accent-hover)]" />
            <span>{currentValue > 0 ? 'Edit' : 'Log'}</span>
          </button>
        </div>

        {/* One-Action Completion Shortcut (or safe Undo when already complete) */}
        <button
          type="button"
          disabled={disabled}
          onClick={handleCompleteOrUndo}
          aria-label={
            completed
              ? `Reset today's progress for ${habit.name}`
              : `Complete target ${formatHabitTargetShort(habit.targetValue, habit.unit)} for ${habit.name}`
          }
          className={`mecha-btn inline-flex items-center gap-1.5 min-h-[34px] px-4 py-0.5 text-[11px] font-semibold cursor-pointer disabled:opacity-50 ${
            completed
              ? 'mecha-btn-secondary !text-[var(--signal-emerald)]'
              : primaryCta ? 'mecha-btn-primary hud-sheen' : 'mecha-btn-secondary'
          }`}
        >
          {completed ? (
            <>
              <RotateCcw className="w-3 h-3 relative z-10" />
              <span className="relative z-10">Done · Undo</span>
            </>
          ) : (
            <>
              <Check className="w-3 h-3 relative z-10" />
              <span className="relative z-10">Complete ({formatHabitTargetShort(habit.targetValue, habit.unit)})</span>
            </>
          )}
        </button>
      </div>

      {/* Direct Numeric Entry Drawer (Set exact total OR Add amount, decimal-capable) */}
      {entryOpen && (
        <form
          onSubmit={handleSubmitDirect}
          className="p-3 chamfer-xs border border-[var(--accent-primary)]/50 bg-[var(--surface-canvas)] space-y-2.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-elevated)] p-0.5">
              <button
                type="button"
                onClick={() => {
                  setEntryMode('set');
                  setRawInput(currentValue > 0 ? formatHabitNumber(currentValue) : '');
                  setInputError(null);
                }}
                className={`px-2.5 py-1 text-[11px] font-mono uppercase tracking-[0.06em] chamfer-xs cursor-pointer ${
                  entryMode === 'set'
                    ? 'bg-[var(--accent-primary)] text-[var(--accent-ink)] font-semibold'
                    : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                }`}
              >
                Set Total
              </button>
              <button
                type="button"
                onClick={() => {
                  setEntryMode('add');
                  setRawInput('');
                  setInputError(null);
                }}
                className={`px-2.5 py-1 text-[11px] font-mono uppercase tracking-[0.06em] chamfer-xs cursor-pointer ${
                  entryMode === 'add'
                    ? 'bg-[var(--accent-primary)] text-[var(--accent-ink)] font-semibold'
                    : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                }`}
              >
                + Add Amount
              </button>
            </div>
            <button
              type="button"
              onClick={() => setEntryOpen(false)}
              aria-label="Cancel numeric entry"
              className="p-1 text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[140px]">
              <input
                type="number"
                inputMode={allowDecimals ? 'decimal' : 'numeric'}
                step={allowDecimals ? 'any' : '1'}
                min="0"
                autoFocus
                aria-label={`${entryMode === 'set' ? 'Set total' : 'Add'} ${habit.unit} for ${habit.name}`}
                value={rawInput}
                onChange={(e) => {
                  setRawInput(e.target.value);
                  setInputError(null);
                }}
                placeholder={
                  entryMode === 'set'
                    ? `Enter exact total (target: ${formatHabitNumber(habit.targetValue)})`
                    : `Amount to add (e.g., ${formatHabitNumber(quickIncrements[0] ?? 1)})`
                }
                className="w-full chamfer-xs border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 py-2 text-sm font-mono tabular-nums text-[var(--ink-primary)] placeholder:font-sans placeholder:text-xs placeholder:text-[var(--ink-muted)] focus:outline-none focus:border-[var(--accent-primary)] min-h-[38px]"
              />
            </div>
            <span className="text-xs font-mono text-[var(--ink-muted)]">{habit.unit}</span>
            <button
              type="submit"
              className="min-h-[38px] px-4 py-1.5 chamfer-xs bg-[var(--accent-primary)] text-[var(--accent-ink)] text-xs font-semibold hover:opacity-95 cursor-pointer"
            >
              Confirm
            </button>
          </div>

          {inputError && (
            <p role="alert" className="text-xs text-[var(--state-danger)]">
              {inputError}
            </p>
          )}
        </form>
      )}
    </div>
  );
};
