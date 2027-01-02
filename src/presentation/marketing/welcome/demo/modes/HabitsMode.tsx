import React, { useEffect, useMemo, useRef } from 'react';
import { AWARDS, type AwardKey } from '../engine/ledger';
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
    <div className="wx-playspace">
      <div>
        <div className="wx-row">
          <h3>Daily habits</h3>
          <span>{doneHabits}/{habits.length} complete</span>
        </div>
        <ul className="wx-targets">
          {habits.map((h) => {
            const prior = HABIT_SPARK_HISTORY[h.id] ?? [1, 1, 0, 1, 1, 1];
            const reward = AWARDS[`habit:${h.id}` as AwardKey];
            const sparks = [...prior, h.done ? 1 : 0];
            return (
              <li key={h.id} data-done={h.done ? 'true' : 'false'} className="wx-objective">
                <button type="button" data-testid={`demo-habit-${h.id}`} aria-pressed={h.done}
                  onClick={(e) => onToggleHabit(h.id, e.currentTarget)}>
                  <span aria-hidden="true" data-checked={h.done}>{h.done && <Check size={16} />}</span>
                  <span className="wx-task-name">{h.name}</span>
                  {!h.done && reward && <small>+{reward} XP</small>}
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

      <div className="wx-habits">
        <div className="wx-row">
          <strong>Last 35 days</strong>
          <span>Today · {doneHabits}/{habits.length}</span>
        </div>
        <div className="wx-matrix"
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
