import React, { useEffect, useMemo, useRef } from 'react';
import { Check } from 'lucide-react';
import type { DemoHabitItem } from '../../../demoData';
import { HABIT_SPARK_HISTORY, HEAT_HEIGHTS } from '../engine/demoEngine';
import { easeOutExpo } from '../legacyCanvasMath';
import { drawHabitsCrystalMatrix } from './habitsLegacyCanvas';

interface HabitsModeProps {
  habits: DemoHabitItem[];
  reducedMotion: boolean;
  onToggleHabit: (habitId: string, originEl: HTMLElement | null) => void;
}

export const HabitsMode: React.FC<HabitsModeProps> = ({ habits, reducedMotion, onToggleHabit }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const doneHabits = useMemo(() => habits.filter((h) => h.done).length, [habits]);
  const todayHeat = Math.min(4, Math.max(0, doneHabits - 1));
  const todayHeightRef = useRef<number>(HEAT_HEIGHTS[todayHeat]);
  const todayHeatRef = useRef<number>(todayHeat);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const startH = todayHeightRef.current;
    const targetH = HEAT_HEIGHTS[todayHeat];
    const startHeat = todayHeatRef.current;
    const targetHeat = todayHeat;
    const animating = Math.abs(startH - targetH) > 0.25;

    let rafId = 0;
    const t0 = performance.now();
    const dur = reducedMotion || !animating ? 0 : 340;

    const renderFrame = (now: number) => {
      rafId = 0;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const rect = canvas.getBoundingClientRect();
      const cssW = Math.max(240, Math.round(rect.width || 320));
      const cssH = Math.max(196, Math.round(rect.height || 214));
      if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
        canvas.width = Math.round(cssW * dpr);
        canvas.height = Math.round(cssH * dpr);
      }

      const rawT = dur <= 0 ? 1 : Math.min(1, (now - t0) / dur);
      const e = easeOutExpo(rawT);
      const curH = startH + (targetH - startH) * e;
      const curHeat = startHeat + (targetHeat - startHeat) * e;
      todayHeightRef.current = curH;
      todayHeatRef.current = curHeat;

      const isDark = document.documentElement.classList.contains('dark');
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawHabitsCrystalMatrix(ctx, cssW, cssH, curH, curHeat, isDark);
      ctx.restore();

      if (rawT < 1 && !document.hidden) {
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
  }, [todayHeat, reducedMotion]);

  return (
    <div className="wx-playspace grid lg:grid-cols-12 items-stretch">
      <div className="obs-stack-group lg:col-span-7 flex flex-col">
        <div className="obs-stack-tight flex items-center justify-between">
          <h3 className="font-display text-lg font-bold text-[var(--obs-ink)]">Daily Habits</h3>
          <span className="font-mono text-xs font-bold tabular-nums text-[var(--obs-emerald)]">
            {doneHabits}/{habits.length} complete
          </span>
        </div>

        <ul className="wx-targets">
          {habits.map((h) => {
            const prior = HABIT_SPARK_HISTORY[h.id] ?? [1, 1, 0, 1, 1, 1];
            const sparks = [...prior, h.done ? 1 : 0];
            return (
              <li key={h.id} data-done={h.done ? 'true' : 'false'} className="wx-objective">
                <button type="button" data-testid={`demo-habit-${h.id}`} aria-pressed={h.done}
                  onClick={(e) => onToggleHabit(h.id, e.currentTarget)}>
                  <span aria-hidden="true" data-checked={h.done}>{h.done && <Check size={16} />}</span>
                  <span className="wx-task-name">{h.name}</span>
                  <span aria-hidden="true" className="wx-streak">
                    {sparks.map((on, si) => <i key={si} data-on={!!on} />)}
                  </span>
                  <b data-testid={`demo-habit-streak-${h.id}`}>{h.streak}d</b>
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="relative lg:col-span-5 lg:pl-7 py-1 flex flex-col justify-between gap-4">
        <div className="obs-stack-tight flex items-center justify-between">
          <span className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--obs-accent)]">
            LAST 35 DAYS
          </span>
          <span className="font-mono text-xs font-bold tabular-nums text-[var(--obs-ink)]">
            TODAY · {doneHabits}/{habits.length}
          </span>
        </div>

        <div
          className="relative w-full h-[228px] lg:h-[268px]"
          role="img"
          aria-label={`Five-week habit heatmap, today intensity level ${todayHeat} of 4`}
        >
          <canvas ref={canvasRef} data-testid="habits-crystal-canvas" className="block w-full h-full" />
          <span data-testid="demo-heatmap-today" data-heat={todayHeat} data-today="true" className="sr-only">
            Today intensity {todayHeat} of 4
          </span>
        </div>
      </div>
    </div>
  );
};
