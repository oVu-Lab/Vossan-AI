import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, Check, Plus } from 'lucide-react';
import { easeOutExpo } from '../legacyCanvasMath';
import type { ConsoleTask } from '../engine/demoEngine';
import { drawPlannerPrismScene } from './plannerLegacyCanvas';

interface PlannerModeProps {
  baseId: string;
  tasks: ConsoleTask[];
  focusTaskTitle: string;
  reducedMotion: boolean;
  onToggleTask: (taskId: string, originEl: HTMLElement | null) => void;
  onAddTask: (title: string) => void;
  onFocusHandoff: (task: ConsoleTask, originEl: HTMLElement | null) => void;
}

export const PlannerMode: React.FC<PlannerModeProps> = ({
  baseId,
  tasks,
  focusTaskTitle,
  reducedMotion,
  onToggleTask,
  onAddTask,
  onFocusHandoff,
}) => {
  const addInputRef = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const prismProgressRef = useRef<number[]>(tasks.map((t) => (t.done ? 1 : 0)));
  const [addingTask, setAddingTask] = useState(false);
  const [draftTask, setDraftTask] = useState('');

  const doneTasks = useMemo(() => tasks.filter((t) => t.done).length, [tasks]);
  const taskRatioPct = Math.round((doneTasks / Math.max(1, tasks.length)) * 100);
  const nextArmedTask = useMemo(() => tasks.find((t) => !t.done) ?? tasks[0], [tasks]);

  useEffect(() => {
    if (addingTask) addInputRef.current?.focus();
  }, [addingTask]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const targetProg = tasks.map((t) => (t.done ? 1 : 0));
    const startProg = tasks.map((t, i) => {
      const prev = prismProgressRef.current[i];
      return typeof prev === 'number' ? prev : t.done ? 1 : 0;
    });
    const animating = startProg.some((v, i) => Math.abs(v - targetProg[i]) > 0.005);

    let rafId = 0;
    const t0 = performance.now();
    const dur = reducedMotion || !animating ? 0 : 360;

    const renderFrame = (now: number) => {
      rafId = 0;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const rect = canvas.getBoundingClientRect();
      const cssW = Math.max(240, Math.round(rect.width || 320));
      const cssH = Math.max(168, Math.round(rect.height || 184));
      if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
        canvas.width = Math.round(cssW * dpr);
        canvas.height = Math.round(cssH * dpr);
      }

      const rawT = dur <= 0 ? 1 : Math.min(1, (now - t0) / dur);
      const e = easeOutExpo(rawT);
      const curProg = targetProg.map((tp, i) => startProg[i] + (tp - startProg[i]) * e);
      const curSweep = targetProg.map((tp, i) => (tp > startProg[i] && rawT < 1 ? Math.sin(rawT * Math.PI) : 0));
      prismProgressRef.current = curProg;

      const isDark = document.documentElement.classList.contains('dark');
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawPlannerPrismScene(ctx, cssW, cssH, tasks, curProg, curSweep, isDark);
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
  }, [tasks, reducedMotion]);

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draftTask.trim();
    if (!trimmed) {
      setAddingTask(false);
      return;
    }
    prismProgressRef.current = [0, ...prismProgressRef.current];
    onAddTask(trimmed);
    setDraftTask('');
    setAddingTask(false);
  };

  return (
    <div className="obs-stack-module grid lg:grid-cols-12 items-stretch">
      <div className="obs-stack-group min-w-0 lg:col-span-7 flex flex-col">
        <div className="obs-stack-group flex flex-wrap items-center justify-between gap-2">
          <div className="obs-stack-tight flex items-baseline">
            <h3 className="font-display text-lg font-bold text-[var(--obs-ink)]">Today&apos;s Plan</h3>
            <span className="font-mono text-xs tabular-nums text-[var(--obs-ink-muted)]">
              {doneTasks}/{tasks.length} done
            </span>
          </div>

          {!addingTask && (
            <button
              type="button"
              data-testid="demo-add-task-trigger"
              onClick={() => setAddingTask(true)}
              className="obs-stack-micro inline-flex items-center min-h-[36px] px-2 font-mono text-xs font-semibold uppercase tracking-[0.12em] text-[var(--obs-accent)] hover:text-[var(--obs-ink)] cursor-pointer transition-colors"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Add task</span>
            </button>
          )}
        </div>

        {addingTask && (
          <form onSubmit={handleAddSubmit} className="obs-stack-tight pb-2 border-b-2 border-[var(--obs-cryo)] flex items-center">
            <label htmlFor={`${baseId}-new-task`} className="sr-only">New task title</label>
            <input
              ref={addInputRef}
              id={`${baseId}-new-task`}
              data-testid="demo-add-task-input"
              type="text"
              value={draftTask}
              onChange={(e) => setDraftTask(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setDraftTask('');
                  setAddingTask(false);
                }
              }}
              onBlur={() => { if (!draftTask.trim()) setAddingTask(false); }}
              placeholder="Write a task and press Enter…"
              className="flex-1 min-h-[36px] bg-transparent px-1 text-sm text-[var(--obs-ink)] placeholder:text-[var(--obs-ink-muted)] focus:outline-none"
            />
            <button type="submit" className="obs-cta-sm px-4 min-h-[36px] font-mono text-xs font-bold uppercase tracking-[0.1em] cursor-pointer">
              <span>Add</span>
            </button>
          </form>
        )}

        <ul className="obs-runway-spine flex flex-col">
          {tasks.map((task) => (
            <li
              key={task.id}
              data-testid={`demo-task-row-${task.id}`}
              data-done={task.done ? 'true' : 'false'}
              className="obs-runway-row flex items-center justify-between gap-3 py-3 pl-7 pr-2"
            >
              <span
                aria-hidden="true"
                className={`pointer-events-none absolute left-[4px] top-1/2 -translate-y-1/2 w-2 h-2 rotate-45 ${
                  task.done ? 'bg-[#00E599] shadow-[0_0_8px_rgba(0,229,153,0.65)]' : 'bg-[var(--obs-cobalt)]'
                }`}
              />
              <button
                type="button"
                data-testid={`demo-task-${task.id}`}
                aria-pressed={task.done}
                onClick={(e) => onToggleTask(task.id, e.currentTarget)}
                className="obs-runway-inner flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer group"
              >
                <span className="hidden sm:inline-block w-11 shrink-0 font-mono text-[11px] tabular-nums text-[var(--obs-ink-muted)]">
                  {task.slot}
                </span>
                <span
                  aria-hidden="true"
                  data-checked={task.done ? 'true' : 'false'}
                  className="obs-latch w-5 h-5 shrink-0 inline-flex items-center justify-center"
                >
                  {task.done && <Check className="w-3.5 h-3.5 stroke-[2.8] text-[#F4FAFF]" />}
                </span>
                <span className="flex flex-col min-w-0 flex-1 gap-1.5">
                  <span className="flex items-center gap-2 min-w-0">
                    <span className={`text-sm sm:text-base font-medium truncate transition-colors ${
                      task.done ? 'text-[var(--obs-ink-muted)] line-through decoration-[#00E599]/60' : 'text-[var(--obs-ink)]'
                    }`}>
                      {task.title}
                    </span>
                    <span className="font-mono text-xs text-[var(--obs-ink-muted)] shrink-0">{task.block}</span>
                  </span>
                  <span aria-hidden="true" className="block h-[2px] w-full max-w-[160px] bg-[var(--obs-hairline)] overflow-hidden">
                    <span className="block h-full transition-all duration-300" style={{
                      width: `${task.loadPct}%`,
                      background: task.done ? 'var(--obs-emerald)' : 'var(--obs-cobalt)',
                    }} />
                  </span>
                </span>
              </button>
              <button
                type="button"
                data-testid={`demo-task-focus-${task.id}`}
                onClick={(e) => onFocusHandoff(task, e.currentTarget)}
                className="obs-runway-focus obs-stack-micro inline-flex items-center min-h-[32px] px-2 font-mono text-xs font-semibold uppercase tracking-[0.1em] text-[var(--obs-accent)] hover:bg-[var(--obs-cobalt)]/15 cursor-pointer shrink-0"
              >
                <span>Focus</span>
                <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      </div>

      <aside
        aria-label="Daily plan 3D prism telemetry"
        className="relative min-w-0 lg:col-span-5 lg:border-l lg:border-[var(--obs-hairline)] lg:pl-7 py-1 flex flex-col justify-between gap-4"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <span className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--obs-accent)]">
            ORBITAL ASTROLABE
          </span>
          <span data-testid="demo-planner-ratio" className="font-mono text-xs font-bold tabular-nums text-[var(--obs-ink)]">
            {doneTasks}/{tasks.length} · {taskRatioPct}% CLEAR
          </span>
        </div>
        <div className="relative w-full h-[220px] lg:h-[268px]">
          <canvas
            ref={canvasRef}
            data-testid="planner-prism-canvas"
            aria-label={`3D stepped obsidian prism array showing ${doneTasks} of ${tasks.length} tasks elevated`}
            className="block w-full h-full"
          />
        </div>
        <div className="obs-stack-micro pt-3 border-t border-[var(--obs-hairline)] flex flex-col">
          <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--obs-ink-muted)]">
            ARMED FOCUS BLOCK
          </span>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-sm font-semibold text-[var(--obs-ink)] truncate">
              {nextArmedTask?.title ?? focusTaskTitle}
            </span>
            <span className="font-mono text-xs tabular-nums text-[var(--obs-accent)] shrink-0">
              {nextArmedTask?.block ?? '25m'} · READY
            </span>
          </div>
        </div>
      </aside>
    </div>
  );
};
