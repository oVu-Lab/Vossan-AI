import React, { useEffect, useRef } from 'react';
import { Pause, Play, RotateCcw } from 'lucide-react';
import { easeOutExpo } from '../legacyCanvasMath';
import type { FocusState } from '../engine/demoEngine';
import { drawFocusDial } from './focusLegacyCanvas';

interface FocusModeProps {
  focus: FocusState;
  reducedMotion: boolean;
  focusCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  onSelectPreset: (presetMin: 25 | 50) => void;
  onStartSprint: () => void;
  onToggleFocus: (originEl: HTMLElement | null) => void;
  onResetFocus: () => void;
}

/**
 * Stateless Focus chamber view.
 * Countdown deadline timer lives exclusively in demoSession, never here.
 */
export const FocusMode: React.FC<FocusModeProps> = ({
  focus,
  reducedMotion,
  focusCanvasRef,
  onSelectPreset,
  onStartSprint,
  onToggleFocus,
  onResetFocus,
}) => {
  const focusRunning = focus.status === 'running';
  const focusSplitRef = useRef<number>(focusRunning ? 1 : 0);
  const totalFocusSec = focus.kind === 'sprint' ? 3 : focus.presetMin * 60;
  const remainingRatio = Math.max(0, Math.min(1, focus.remainingSec / Math.max(1, totalFocusSec)));
  const focusMm = String(Math.floor(focus.remainingSec / 60)).padStart(2, '0');
  const focusSs = String(focus.remainingSec % 60).padStart(2, '0');

  useEffect(() => {
    const canvas = focusCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const startSplit = focusSplitRef.current;
    const targetSplit = focusRunning ? 1 : 0;
    const startT = performance.now();
    const splitDur = reducedMotion ? 0 : 360;
    let rafId = 0;

    const renderFrame = (now: number) => {
      rafId = 0;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const rect = canvas.getBoundingClientRect();
      const cssW = Math.max(260, Math.round(rect.width || 480));
      const cssH = Math.max(1, Math.round(rect.height || 248));
      if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
        canvas.width = Math.round(cssW * dpr);
        canvas.height = Math.round(cssH * dpr);
      }

      const rawT = splitDur <= 0 ? 1 : Math.min(1, (now - startT) / splitDur);
      const curSplit = startSplit + (targetSplit - startSplit) * easeOutExpo(rawT);
      focusSplitRef.current = curSplit;

      const isDark = document.documentElement.classList.contains('dark');
      const tSec = reducedMotion ? 0.8 : (now - startT) / 1000;
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawFocusDial(ctx, cssW, cssH, curSplit, tSec, focusRunning, remainingRatio, isDark);
      ctx.restore();

      const stillSplitting = Math.abs(curSplit - targetSplit) > 0.005;
      if ((stillSplitting || focusRunning) && !reducedMotion && !document.hidden) {
        rafId = requestAnimationFrame(renderFrame);
      }
    };

    renderFrame(performance.now());
    const onResize = () => { if (!rafId) renderFrame(performance.now()); };
    const observer = new MutationObserver(() => { if (!rafId) renderFrame(performance.now()); });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    window.addEventListener('resize', onResize);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      observer.disconnect();
      window.removeEventListener('resize', onResize);
    };
  }, [focusCanvasRef, focusRunning, remainingRatio, reducedMotion]);

  return (
    <div className="obs-stack-module grid lg:grid-cols-12 items-center">
      <div
        data-testid="focus-overdrive-chamber"
        data-running={focusRunning ? 'true' : 'false'}
        className="obs-focus-stage relative lg:col-span-7 flex flex-col items-center justify-center min-h-[216px] sm:min-h-[288px] lg:min-h-[312px]"
      >
        <canvas
          ref={focusCanvasRef}
          aria-hidden="true"
          data-testid="focus-chamber-canvas"
          className="pointer-events-none absolute inset-0 block w-full h-full"
        />

        <div className="relative z-20 flex flex-col items-center justify-center text-center">
          <span
            data-testid="demo-focus-readout"
            className="font-mono text-4xl sm:text-6xl lg:text-7xl font-extrabold tabular-nums tracking-tighter text-[var(--obs-ink)] leading-none"
          >
            {focusMm}:{focusSs}
          </span>
          <span
            data-testid="demo-focus-status"
            className={`mt-3 font-mono text-xs font-bold uppercase tracking-[0.18em] ${focusRunning ? 'text-[var(--obs-cryo)]' : 'text-[var(--obs-ink-muted)]'}`}
          >
            {focusRunning
              ? focus.kind === 'sprint' ? 'Sprint' : 'In focus'
              : focus.justCompleted ? 'COMPLETE' : focus.status === 'paused' ? 'Paused' : 'Ready'}
          </span>
        </div>
      </div>

      <div className="obs-stack-group lg:col-span-5 lg:pl-8 py-2 flex flex-col justify-between">
        <div className="obs-stack-micro flex flex-col">
          <span className="font-mono text-xs font-semibold uppercase tracking-[0.12em] text-[var(--obs-accent)]">
            Focus on
          </span>
          <h3 className="font-display text-xl font-bold text-[var(--obs-ink)]">{focus.taskTitle}</h3>
          <p data-testid="demo-focus-stats" className="font-mono text-xs tabular-nums text-[var(--obs-ink-secondary)]">
            Demo today · {Math.floor(focus.todayMin / 60)}h {String(focus.todayMin % 60).padStart(2, '0')}m · {focus.sessions} sessions
          </p>
        </div>

        <div className="obs-stack-group flex items-center border-b border-[var(--obs-hairline)]">
          {([25, 50] as const).map((min) => {
            const active = focus.kind === 'timer' && focus.presetMin === min;
            return (
              <button
                key={min}
                type="button"
                data-testid={`demo-focus-preset-${min}`}
                data-active={active ? 'true' : 'false'}
                aria-pressed={active}
                onClick={() => onSelectPreset(min)}
                className={`relative min-h-[44px] px-3 font-mono text-xs font-bold uppercase tracking-[0.14em] cursor-pointer transition-colors ${
                  active ? 'text-[var(--obs-ink)]' : 'text-[var(--obs-ink-muted)] hover:text-[var(--obs-ink)]'
                }`}
              >
                <span>{min}m</span>
                {active && (
                  <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] bg-[var(--obs-cryo)]" />
                )}
              </button>
            );
          })}
          <button
            type="button"
            data-testid="demo-focus-preset-sprint-3s"
            data-active={focus.kind === 'sprint' ? 'true' : 'false'}
            aria-pressed={focus.kind === 'sprint'}
            onClick={onStartSprint}
            className={`relative min-h-[44px] px-3 font-mono text-xs font-bold uppercase tracking-[0.14em] cursor-pointer transition-colors ${
              focus.kind === 'sprint' ? 'text-[var(--obs-ink)]' : 'text-[var(--obs-ink-muted)] hover:text-[var(--obs-ink)]'
            }`}
          >
            <span>3s sprint</span>
            {focus.kind === 'sprint' && (
              <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] bg-[var(--obs-cryo)]" />
            )}
          </button>
        </div>

        <div className="obs-stack-group flex flex-wrap items-center pt-2">
          <button
            type="button"
            data-testid="demo-focus-toggle"
            onClick={(e) => onToggleFocus(e.currentTarget)}
            className="rounded-full bg-[var(--wx-ignite)] text-[var(--wx-on-ignite)] active:scale-95 obs-stack-tight inline-flex items-center min-h-[44px] px-6 font-mono text-xs font-bold uppercase tracking-[0.12em] cursor-pointer"
          >
            {focusRunning ? (
              <>
                <Pause className="w-4 h-4" aria-hidden="true" />
                <span>Pause Focus</span>
              </>
            ) : (
              <>
                <Play className="w-4 h-4" aria-hidden="true" />
                <span>{focus.status === 'paused' ? 'Resume' : focus.kind === 'sprint' ? 'Replay sprint' : 'Start focus'}</span>
              </>
            )}
          </button>

          <button
            type="button"
            data-testid="demo-focus-reset"
            onClick={onResetFocus}
            className="obs-stack-micro inline-flex items-center min-h-[44px] px-3 font-mono text-xs font-semibold uppercase tracking-[0.1em] text-[var(--obs-ink-secondary)] hover:text-[var(--obs-ink)] cursor-pointer transition-colors"
          >
            <RotateCcw className="w-4 h-4 text-[var(--obs-accent)]" aria-hidden="true" />
            <span>Reset</span>
          </button>
        </div>
      </div>
    </div>
  );
};
