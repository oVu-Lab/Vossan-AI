import React, { useState } from 'react';
import type { KeptPlan as KeptPlanData } from './engine/demoEngine';

interface KeptPlanProps {
  kept: KeptPlanData;
  fallbackTaskTitle: string;
  onUpdateCue: (cue: string) => void;
  onUseCue: (taskTitle: string) => void;
  onRemove: () => void;
}

/**
 * Displays the active tool unlocked by a valid Make Room plan.
 * Every control works with feedback/FX disabled and awards zero extra XP.
 */
export const KeptPlan: React.FC<KeptPlanProps> = ({
  kept,
  fallbackTaskTitle,
  onUpdateCue,
  onUseCue,
  onRemove,
}) => {
  const [revealed, setRevealed] = useState(false);
  const [restSkipped, setRestSkipped] = useState(false);

  const isEcho = kept.toolId === 'echo-pf';
  const isRhythm = kept.toolId === 'rhythm-fr' || kept.toolId === 'rhythm-rf';
  const isReturn = kept.toolId === 'return-pfr';

  return (
    <section
      aria-label="Kept plan tool"
      className="obs-stack-tight border border-[var(--obs-hairline)] px-4 py-3 flex flex-col gap-2"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-col gap-0.5 min-w-0">
          <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--obs-accent)]">
            Kept plan · {kept.form.toUpperCase()}
          </span>
          <span className="font-display text-sm font-bold text-[var(--obs-ink)]">
            {kept.toolTitle}
          </span>
        </div>
        <button
          type="button"
          onClick={onRemove}
          className="min-h-[36px] px-3 border border-[var(--obs-hairline)] font-mono text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--obs-ink-secondary)] hover:text-[var(--obs-ink)] cursor-pointer"
        >
          Remove kept plan
        </button>
      </div>

      <p className="text-xs leading-relaxed text-[var(--obs-ink-secondary)]">{kept.hint}</p>

      {isEcho && (
        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="button"
            aria-expanded={revealed}
            onClick={() => setRevealed((v) => !v)}
            className="min-h-[36px] px-3 border border-[var(--obs-hairline)] font-mono text-xs font-semibold uppercase tracking-[0.1em] text-[var(--obs-ink)] cursor-pointer"
          >
            {revealed ? 'Hide answer' : 'Reveal'}
          </button>
          <span className="text-xs text-[var(--obs-ink)]">
            {revealed ? fallbackTaskTitle : 'Answer hidden until you choose Reveal.'}
          </span>
        </div>
      )}

      {isRhythm && (
        <div className="flex flex-wrap items-center gap-3 pt-1">
          <span className="text-xs text-[var(--obs-ink)]">
            {restSkipped
              ? 'Rest note skipped — ready to continue.'
              : kept.toolId === 'rhythm-rf'
                ? 'Take a short breath before starting the next block.'
                : 'Take a short pause after the block ends.'}
          </span>
          <button
            type="button"
            onClick={() => setRestSkipped((v) => !v)}
            className="min-h-[36px] px-3 border border-[var(--obs-hairline)] font-mono text-xs font-semibold uppercase tracking-[0.1em] text-[var(--obs-ink)] cursor-pointer"
          >
            {restSkipped ? 'Show note' : 'Skip rest'}
          </button>
        </div>
      )}

      {isReturn && (
        <form
          className="flex flex-wrap items-center gap-2 pt-1"
          onSubmit={(e) => {
            e.preventDefault();
            onUseCue(kept.cue.trim() || fallbackTaskTitle);
          }}
        >
          <label htmlFor="wx-kept-cue-input" className="sr-only">
            Next-step cue
          </label>
          <input
            id="wx-kept-cue-input"
            type="text"
            value={kept.cue}
            onChange={(e) => onUpdateCue(e.target.value)}
            placeholder="Next step when you return…"
            className="flex-1 min-w-[180px] min-h-[36px] border border-[var(--obs-hairline)] bg-transparent px-2.5 text-xs text-[var(--obs-ink)] focus:outline-none focus:border-[var(--obs-cryo)]"
          />
          <button
            type="submit"
            className="obs-cta-sm min-h-[36px] px-3 font-mono text-xs font-bold uppercase tracking-[0.1em] cursor-pointer"
          >
            Use cue
          </button>
        </form>
      )}
    </section>
  );
};
