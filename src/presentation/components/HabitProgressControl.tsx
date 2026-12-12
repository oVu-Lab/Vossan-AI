import React, { useEffect, useState } from 'react';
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
import { SegmentedGauge } from '../design-system/hud';
import { useReducedMotionSafe } from '../design-system/motion';
import { triggerMicroHaptic } from '../design-system/interactionCraft';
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
 * Precision machined aerospace instrument control for binary, duration, and quantitative habits.
 * - Binary habits: Tactical Arming Latch (.vossan-arm-latch) with 3px optical blade & emerald lockout
 * - Numeric habits: Recessed .vossan-instrument-trough (+step paddles + tabular readout) + Segmented LED conduit track
 * - Truthful post-await VFX: +20 XP streaks fire strictly on actual completion (never on partial increments)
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

  const resolveOrigin = (event?: React.MouseEvent<HTMLElement>) => {
    const rect = event?.currentTarget?.getBoundingClientRect();
    const x =
      event && event.clientX > 0
        ? event.clientX
        : rect && rect.width > 0
          ? rect.left + rect.width / 2
          : window.innerWidth / 2;
    const y =
      event && event.clientY > 0
        ? event.clientY
        : rect && rect.height > 0
          ? rect.top + rect.height / 2
          : window.innerHeight / 2;
    return { x, y };
  };

  const fireCompletionSpark = (
    origin: { x: number; y: number },
    opts?: { isCompletion?: boolean; xpLabel?: string },
  ) => {
    if (reduced || typeof document === 'undefined' || document.hidden) return;
    const level =
      (document.documentElement.dataset.hudIntensity as 'minimal' | 'standard' | 'max' | undefined) ?? 'standard';
    if (level === 'minimal') return;
    const isCompletion = opts?.isCompletion ?? true;
    emitMechaVfx({
      x: origin.x,
      y: origin.y,
      color: isCompletion ? '#22FF9B' : '#2CF6FF',
      xpLabel: isCompletion ? (opts?.xpLabel ?? '+20 XP') : undefined,
      sparkCount: isCompletion ? 14 : 6,
    });
    if (isCompletion) {
      triggerHudBurst({ x: origin.x, y: origin.y, color: '#22FF9B', count: 12, intensity: level });
    }
  };

  const commit = async (
    nextVal: number,
    isCompletionSound: boolean,
    event?: React.MouseEvent<HTMLElement>,
    opts?: { fireVfx?: boolean; xpLabel?: string },
  ) => {
    // Capture pointer/rect synchronously BEFORE awaiting commit
    const origin = resolveOrigin(event);
    await onCommitValue(nextVal);
    playInterfaceSound(isCompletionSound ? 'complete' : 'toggle');
    triggerMicroHaptic('detent');
    setJustUpdated(true);
    if (isCompletionSound || opts?.fireVfx) {
      fireCompletionSpark(origin, {
        isCompletion: isCompletionSound,
        xpLabel: isCompletionSound ? opts?.xpLabel : undefined,
      });
    }
  };

  const handleQuickAdd = async (delta: number, event?: React.MouseEvent<HTMLElement>) => {
    if (disabled) return;
    const result = computeHabitProgressUpdate(currentValue, habit.targetValue, {
      mode: 'add',
      amount: delta,
    });
    const newlyCompleted = result.completed && !completed;
    await commit(result.nextValue, newlyCompleted, event, {
      fireVfx: true,
      xpLabel: newlyCompleted ? '+20 XP' : undefined,
    });
  };

  const handleCompleteOrUndo = async (event?: React.MouseEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (completed) {
      const result = computeHabitProgressUpdate(currentValue, habit.targetValue, { mode: 'reset' });
      await commit(result.nextValue, false, event);
    } else {
      const result = computeHabitProgressUpdate(currentValue, habit.targetValue, { mode: 'complete' });
      await commit(result.nextValue, true, event, { fireVfx: true, xpLabel: '+20 XP' });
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
    const newlyCompleted = result.completed && !completed;
    setInputError(null);
    setEntryOpen(false);
    setRawInput('');
    await commit(result.nextValue, newlyCompleted, undefined, {
      fireVfx: newlyCompleted,
      xpLabel: newlyCompleted ? '+20 XP' : undefined,
    });
  };

  // Binary habits: Tactical Arming Latch (.vossan-arm-latch)
  if (kind === 'binary') {
    const isFocal = primaryCta && !completed;
    const btnClasses = isFocal
      ? 'vossan-focal-cta min-h-[34px] px-4 py-1 text-xs cursor-pointer disabled:opacity-50'
      : 'vossan-arm-latch h-8 px-3 text-[11px] cursor-pointer disabled:opacity-50';

    return (
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          disabled={disabled}
          onClick={handleCompleteOrUndo}
          aria-pressed={completed}
          data-locked={completed ? 'true' : 'false'}
          aria-label={`${completed ? 'Undo completion for' : 'Mark complete'} ${habit.name}`}
          className={btnClasses}
        >
          {completed ? (
            <span
              aria-hidden="true"
              className="inline-flex items-center justify-center w-3.5 h-3.5 bg-[var(--signal-emerald)] text-[var(--surface-canvas)] shadow-[0_0_8px_rgba(14,232,154,0.55)]"
            >
              <Check className="w-2.5 h-2.5 stroke-[3]" />
            </span>
          ) : (
            <span
              aria-hidden="true"
              className={`inline-block w-2.5 h-2.5 rotate-45 border-[1.5px] transition-colors ${
                isFocal
                  ? 'border-current/80'
                  : 'border-[var(--endfield-accent)]'
              }`}
            />
          )}
          <span>{completed ? 'Locked' : 'Mark Done'}</span>
        </button>
      </div>
    );
  }

  // Compact variant (used on Dashboard rows & Next Action hero)
  if (variant === 'compact') {
    const primaryStep = quickIncrements[Math.min(1, quickIncrements.length - 1)] ?? quickIncrements[0];
    const isFocal = primaryCta && !completed;
    return (
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {/* Recessed Precision Instrument Trough */}
          <div className="vossan-instrument-trough">
            {!completed && primaryStep !== undefined && (
              <button
                type="button"
                disabled={disabled}
                onClick={(e) => handleQuickAdd(primaryStep, e)}
                aria-label={`Add ${formatHabitNumber(primaryStep)} ${habit.unit} to ${habit.name}`}
                className="vossan-instrument-paddle h-8 px-2.5 text-xs cursor-pointer disabled:opacity-50"
              >
                <Plus className="w-2.5 h-2.5 text-[var(--endfield-accent)]" />
                {formatHabitNumber(primaryStep)}
              </button>
            )}

            <button
              type="button"
              disabled={disabled}
              onClick={() => (entryOpen ? setEntryOpen(false) : openDirectEntry('set'))}
              aria-expanded={entryOpen}
              data-active={entryOpen ? 'true' : undefined}
              aria-label={`Enter exact progress for ${habit.name}`}
              className={`h-8 inline-flex items-center justify-center gap-1 px-2.5 text-[11px] font-mono uppercase tracking-[0.06em] transition-colors cursor-pointer disabled:opacity-50 ${
                entryOpen
                  ? 'bg-[var(--accent-soft)] text-[var(--accent-strong)] dark:text-[var(--accent-primary)] font-semibold'
                  : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--endfield-accent)]/10'
              }`}
            >
              <Edit3 className="w-3 h-3" />
              <span>{completed ? 'Edit' : 'Enter'}</span>
            </button>
          </div>

          <button
            type="button"
            disabled={disabled}
            onClick={handleCompleteOrUndo}
            data-locked={completed ? 'true' : 'false'}
            aria-label={
              completed
                ? `Undo completion for ${habit.name}`
                : `Complete ${habit.name} (${formatHabitTargetShort(habit.targetValue, habit.unit)})`
            }
            className={
              isFocal
                ? 'vossan-focal-cta min-h-[34px] px-4 py-1 text-xs cursor-pointer disabled:opacity-50'
                : 'vossan-arm-latch h-8 px-3 text-[11px] cursor-pointer disabled:opacity-50'
            }
          >
            {completed ? <RotateCcw className="w-3 h-3" /> : <Check className="w-3.5 h-3.5" />}
            <span>{completed ? 'Locked' : `Done (${formatHabitNumber(habit.targetValue)})`}</span>
          </button>
        </div>

        {entryOpen && (
          <form
            onSubmit={handleSubmitDirect}
            className="vossan-well p-2 chamfer-xs border border-[var(--accent-primary)]/50 space-y-2"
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
                className="w-24 chamfer-xs border border-[var(--border-strong)] bg-[var(--surface-canvas)] px-2.5 py-1 text-xs font-mono tabular-nums text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent-primary)]"
              />
              <span className="text-[11px] font-mono text-[var(--ink-muted)] truncate">{habit.unit}</span>
              <button
                type="submit"
                className="ml-auto px-2.5 py-1 chamfer-xs bg-[var(--accent-primary)] text-[var(--accent-ink)] text-xs font-semibold cursor-pointer"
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
                      void handleQuickAdd(step);
                      setEntryOpen(false);
                    }}
                    className="vossan-cockpit-switch px-2.5 py-0.5 text-[11px] font-mono tabular-nums cursor-pointer"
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

  // Full variant (used on HabitsPage rows & HabitDetailPage): Precision Instrument Trough + Segmented LED Track
  const isFocal = primaryCta && !completed;
  return (
    <div
      className="space-y-2"
      data-testid={`habit-progress-control-${habit.id}`}
    >
      {/* Recessed Instrument Trough + Emerald Lockout Latch */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="vossan-instrument-trough">
          {quickIncrements.map((step) => (
            <button
              key={step}
              type="button"
              disabled={disabled}
              onClick={(e) => handleQuickAdd(step, e)}
              aria-label={`Add ${formatHabitNumber(step)} ${habit.unit} to ${habit.name}`}
              className="vossan-instrument-paddle h-7 px-2.5 text-[11px] cursor-pointer disabled:opacity-50"
            >
              <Plus className="w-2.5 h-2.5 text-[var(--endfield-accent)]" />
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
            className={`h-7 inline-flex items-center gap-1.5 px-2.5 text-[11px] font-mono tabular-nums transition-colors cursor-pointer disabled:opacity-50 ${
              entryOpen
                ? 'bg-[var(--accent-soft)] text-[var(--accent-strong)] dark:text-[var(--accent-primary)] font-semibold'
                : 'text-[var(--ink-primary)] hover:bg-[var(--endfield-accent)]/10'
            }`}
          >
            <span className="font-semibold">
              {formatHabitProgressLabel(currentValue, habit.targetValue, habit.unit)}
            </span>
            {dateLabel && (
              <span className="text-[10px] uppercase text-[var(--ink-muted)]">· {dateLabel}</span>
            )}
            <Edit3 className="w-2.5 h-2.5 text-[var(--ink-muted)]" />
          </button>
        </div>

        {/* Tactical Emerald Lockout Latch */}
        <div className="flex items-center gap-2 shrink-0">
          <span
            className={`hidden sm:inline font-mono text-[10px] uppercase tracking-[0.06em] tabular-nums ${
              completed ? 'text-[var(--signal-emerald)] font-semibold' : 'text-[var(--ink-muted)]'
            }`}
          >
            {completed
              ? '100% Locked'
              : remaining > 0
                ? `${formatHabitNumber(remaining)} left`
                : `${percent}%`}
          </span>

          <button
            type="button"
            disabled={disabled}
            onClick={handleCompleteOrUndo}
            data-locked={completed ? 'true' : 'false'}
            aria-label={
              completed
                ? `Reset today's progress for ${habit.name}`
                : `Complete target ${formatHabitTargetShort(habit.targetValue, habit.unit)} for ${habit.name}`
            }
            className={
              isFocal
                ? 'vossan-focal-cta min-h-[30px] px-3.5 py-0.5 text-[11px] cursor-pointer disabled:opacity-50'
                : 'vossan-arm-latch h-7 px-2.5 text-[10.5px] cursor-pointer disabled:opacity-50'
            }
          >
            {completed ? (
              <>
                <RotateCcw className="w-3 h-3" />
                <span>Locked</span>
              </>
            ) : (
              <>
                <Check className="w-3 h-3" />
                <span>Done</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Recessed Segmented LED Conduit Track */}
      <div
        className={`vossan-well px-1.5 py-1 transition-opacity ${justUpdated && !reduced ? 'opacity-100' : 'opacity-95'}`}
      >
        <SegmentedGauge
          percent={percent}
          segments={14}
          height={4}
          color={completed ? 'var(--signal-emerald)' : habit.color}
          label={`${habit.name} progress ${percent}%`}
        />
      </div>

      {/* Direct Numeric Entry Drawer (Set exact total OR Add amount, decimal-capable) */}
      {entryOpen && (
        <form
          onSubmit={handleSubmitDirect}
          className="vossan-well p-2.5 chamfer-xs border border-[var(--accent-primary)]/50 space-y-2"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                data-active={entryMode === 'set' ? 'true' : 'false'}
                onClick={() => {
                  setEntryMode('set');
                  setRawInput(currentValue > 0 ? formatHabitNumber(currentValue) : '');
                  setInputError(null);
                }}
                className="vossan-cockpit-switch px-3 py-0.5 text-[10.5px] font-mono uppercase tracking-[0.06em] cursor-pointer"
              >
                Set Total
              </button>
              <button
                type="button"
                data-active={entryMode === 'add' ? 'true' : 'false'}
                onClick={() => {
                  setEntryMode('add');
                  setRawInput('');
                  setInputError(null);
                }}
                className="vossan-cockpit-switch px-3 py-0.5 text-[10.5px] font-mono uppercase tracking-[0.06em] cursor-pointer"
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
              <X className="w-3.5 h-3.5" />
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
                className="w-full chamfer-xs border border-[var(--border-strong)] bg-[var(--surface-canvas)] px-2.5 py-1.5 text-xs font-mono tabular-nums text-[var(--ink-primary)] placeholder:font-sans placeholder:text-xs placeholder:text-[var(--ink-muted)] focus:outline-none focus:border-[var(--accent-primary)] min-h-[34px]"
              />
            </div>
            <span className="text-xs font-mono text-[var(--ink-muted)]">{habit.unit}</span>
            <button
              type="submit"
              className="vossan-arm-latch min-h-[34px] px-3.5 py-1 text-[11px] cursor-pointer"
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
