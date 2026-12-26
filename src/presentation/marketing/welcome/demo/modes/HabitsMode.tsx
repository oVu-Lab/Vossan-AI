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
    <div className="obs-stack-module grid lg:grid-cols-12 items-stretch">
      <div className="obs-stack-group lg:col-span-7 flex flex-col">
        <div className="obs-stack-tight flex items-center justify-between">
          <h3 className="font-display text-lg font-bold text-[var(--obs-ink)]">Daily Habits</h3>
          <span className="font-mono text-xs font-bold tabular-nums text-[var(--obs-emerald)]">
            {doneHabits}/{habits.length} complete
          </span>
        </div>

        <ul className="obs-runway-spine flex flex-col">
          {habits.map((h) => {
            const prior = HABIT_SPARK_HISTORY[h.id] ?? [1, 1, 0, 1, 1, 1];
            const sparks = [...prior, h.done ? 1 : 0];
            return (
              <li key={h.id} data-done={h.done ? 'true' : 'false'} className="obs-runway-row">
                <span
                  aria-hidden="true"
                  className={`pointer-events-none absolute left-[4px] top-1/2 -translate-y-1/2 w-2 h-2 rotate-45 ${
                    h.done ? 'bg-[#00E599] shadow-[0_0_8px_rgba(0,229,153,0.65)]' : 'bg-[var(--obs-cobalt)]'
                  }`}
                />
                <button
                  type="button"
                  data-testid={`demo-habit-${h.id}`}
                  aria-pressed={h.done}
                  onClick={(e) => onToggleHabit(h.id, e.currentTarget)}
                  className="obs-runway-inner w-full flex items-center justify-between gap-3 py-3 pl-7 pr-2 text-left cursor-pointer"
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <span
                      aria-hidden="true"
                      data-checked={h.done ? 'true' : 'false'}
                      className="obs-latch w-5 h-5 shrink-0 inline-flex items-center justify-center"
                    >
                      {h.done && <Check className="w-3.5 h-3.5 stroke-[2.8] text-[#F4FAFF]" />}
                    </span>
                    <span className="text-sm sm:text-base font-medium text-[var(--obs-ink)] truncate">
                      {h.name}
                    </span>
                  </span>

                  <span className="flex items-center gap-3 shrink-0">
                    <span aria-hidden="true" className="hidden sm:inline-flex items-center gap-[3px]">
                      {sparks.map((on, si) => (
                        <span
                          key={si}
                          className="block w-[3px] h-[10px]"
                          style={{
                            background: on
                              ? si === 6
                                ? 'var(--obs-emerald)'
                                : 'var(--obs-cobalt)'
                              : 'var(--obs-hairline)',
                          }}
                        />
                      ))}
                    </span>

                    <span className="obs-stack-micro inline-flex items-center font-mono text-xs font-bold tabular-nums text-[var(--obs-accent)] min-w-[48px] justify-end">
                      <span aria-hidden="true" className="h-2.5 w-[3px] bg-[var(--obs-cobalt)]" />
                      <span data-testid={`demo-habit-streak-${h.id}`}>{h.streak}d</span>
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="relative lg:col-span-5 lg:border-l lg:border-[var(--obs-hairline)] lg:pl-7 py-1 flex flex-col justify-between gap-4">
        <div className="obs-stack-tight flex items-center justify-between">
          <span className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--obs-accent)]">
            35-DAY CRYSTAL MATRIX
          </span>
          <span className="font-mono text-xs font-bold tabular-nums text-[var(--obs-ink)]">
            TODAY · {doneHabits}/{habits.length}
          </span>
        </div>

        <div
          className="relative w-full h-[228px] lg:h-[268px]"
          role="img"
          aria-label={`Five-week 3D obsidian crystal heatmap, today intensity level ${todayHeat} of 4`}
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
