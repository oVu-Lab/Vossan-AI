import React, { useEffect, useRef } from 'react';
import { HudTrigger } from '../../HudTrigger';
import { LockRail } from '../../LockRail';
import { RotateCcw } from 'lucide-react';
import { welcomeClock } from '../../clock';
import { pulse } from '../../pulse';
import type { FocusState } from '../engine/demoEngine';
import { drawFocusGauge } from './focusLegacyCanvas';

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
  const end = focus.focusEndAt;
  const totalFocusSec = focus.kind === 'sprint' ? 3 : focus.presetMin * 60;
  const restingRatio = focusRunning ? 0 : focus.remainingMs / (totalFocusSec * 1000);
  const displaySecond = totalFocusSec === 3 && !reducedMotion ? 0 : focus.remainingSec;
  const focusMm = String(Math.floor(focus.remainingSec / 60)).padStart(2, '0');
  const focusSs = String(focus.remainingSec % 60).padStart(2, '0');

  useEffect(() => {
    const canvas = focusCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let lastBeat = -1;
    const renderFrame = () => {
      rafId = 0;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const rect = canvas.getBoundingClientRect();
      const cssW = Math.max(260, Math.round(rect.width || 480));
      const cssH = Math.max(1, Math.round(rect.height || 248));
      if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
        canvas.width = Math.round(cssW * dpr);
        canvas.height = Math.round(cssH * dpr);
      }

      const remaining = focusRunning && end !== null
        ? Math.max(0, Math.min(1, (end - welcomeClock.now()) / (1000 * totalFocusSec)))
        : restingRatio;
      const sprint = focusRunning && totalFocusSec === 3 && !reducedMotion;
      const beat = sprint ? Math.max(0, (1 - remaining) * 5 - 4) : 0;
      if (beat > 0 && lastBeat === 0 && remaining > 0) pulse(3, canvas);
      lastBeat = beat;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawFocusGauge(ctx, cssW, cssH, beat, sprint ? (1 - remaining) * 3 : 0,
        focusRunning, remaining, document.documentElement.classList.contains('dark'));
      if (sprint && remaining > 0 && !document.hidden && !welcomeClock.isVerifySeeking()) {
        rafId = requestAnimationFrame(renderFrame);
      }
    };

    renderFrame();
    const unseek = welcomeClock.registerVerifySeekable(renderFrame);
    const onResize = () => { if (!rafId) renderFrame(); };
    const observer = new MutationObserver(() => { if (!rafId) renderFrame(); });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    window.addEventListener('resize', onResize);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      unseek();
      observer.disconnect();
      window.removeEventListener('resize', onResize);
    };
  }, [focusCanvasRef, focusRunning, end, restingRatio, reducedMotion, totalFocusSec, displaySecond]);

  return (
    <div className="wx-playspace wx-focus-panel">
      <div data-testid="focus-overdrive-chamber" data-running={focusRunning} className="wx-timer wx-dial">
        <canvas ref={focusCanvasRef} aria-hidden="true" data-testid="focus-chamber-canvas" />
        <div data-testid="focus-timer-dial">
          <strong data-testid="demo-focus-readout" role="timer">{focusMm}:{focusSs}</strong>
          <span data-testid="demo-focus-status">
            {focusRunning
              ? focus.kind === 'sprint' ? 'Sprint' : 'In focus'
              : focus.justCompleted ? 'Complete' : focus.status === 'paused' ? 'Paused' : 'Ready'}
          </span>
        </div>
      </div>
      <div className="wx-focus-controls">
        <div>
          <span className="wx-datum">Focus on</span>
          <h3>{focus.taskTitle}</h3>
          <p data-testid="demo-focus-stats">
            Demo today · {Math.floor(focus.todayMin / 60)}h {String(focus.todayMin % 60).padStart(2, '0')}m · {focus.sessions} sessions
          </p>
        </div>
        <div className="wx-presets">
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
              >
                {min}m
                {active && <LockRail id="wx-focus" />}
              </button>
            );
          })}
          <button
            type="button"
            data-testid="demo-focus-preset-sprint-3s"
            data-active={focus.kind === 'sprint' ? 'true' : 'false'}
            aria-pressed={focus.kind === 'sprint'}
            onClick={onStartSprint}
          >
            3s sprint
            {focus.kind === 'sprint' && <LockRail id="wx-focus" />}
          </button>
        </div>

        <div className="flex flex-wrap gap-3 items-center pt-2">
          <HudTrigger testId="demo-focus-toggle" onLaunch={e => onToggleFocus(e.currentTarget)}
            label={focusRunning ? 'Pause focus' : focus.status === 'paused' ? 'Resume' : focus.kind === 'sprint' ? 'Replay sprint' : 'Start focus'} />
          <button
            type="button"
            data-testid="demo-focus-reset"
            onClick={onResetFocus}
            className="wx-track gap-2 inline-flex items-center min-h-[44px] px-3 font-mono text-xs font-semibold uppercase tracking-[0.1em] text-[var(--obs-ink-secondary)] hover:text-[var(--obs-ink)] cursor-pointer transition-colors"
          >
            <RotateCcw className="w-4 h-4 text-[var(--obs-accent)]" aria-hidden="true" />
            <span>Reset</span>
          </button>
        </div>
      </div>
    </div>
  );
};
