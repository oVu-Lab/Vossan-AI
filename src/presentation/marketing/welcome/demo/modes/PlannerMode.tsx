import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Check, Plus } from 'lucide-react';
import { AWARDS, type AwardKey } from '../engine/ledger';
import { easeOutExpo } from '../legacyCanvasMath';
import type { ConsoleTask } from '../engine/demoEngine';
import { drawPlannerPrismScene } from './plannerLegacyCanvas';

interface PlannerModeProps {
  baseId: string;
  tasks: ConsoleTask[];
  reducedMotion: boolean;
  onToggleTask: (taskId: string, originEl: HTMLElement | null) => void;
  onAddTask: (title: string) => void;
  onFocusHandoff: (task: ConsoleTask, originEl: HTMLElement | null) => void;
}

export const PlannerMode: React.FC<PlannerModeProps> = ({
  baseId,
  tasks,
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
  const nextArmedTask = useMemo(() => tasks.find((t) => !t.done), [tasks]);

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
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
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
    <div className="wx-playspace">
      <div>
        <div className="wx-row">
          <h3>Today’s quests</h3>
          {!addingTask && (
            <button
              type="button"
              data-testid="demo-add-task-trigger"
              onClick={() => setAddingTask(true)}
              className="wx-track inline-flex gap-2 items-center min-h-[44px] px-2 font-mono text-xs font-semibold uppercase tracking-[0.12em] text-[var(--obs-accent)] hover:text-[var(--obs-ink)] cursor-pointer transition-colors"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Add quest</span>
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
              className="min-w-0 min-h-[44px] flex-1 bg-transparent px-1 text-sm text-[var(--obs-ink)] placeholder:text-[var(--obs-ink-muted)] focus:outline-none"
            />
            <button type="submit" className="wx-track px-4 min-h-[44px] font-mono text-xs font-bold uppercase tracking-[0.1em] cursor-pointer">
              <span>Add</span>
            </button>
          </form>
        )}

        <ul className="wx-targets">
          {tasks.map(task => {
            const reward = AWARDS[`task:${task.id}` as AwardKey];
            return (
            <li
              key={task.id}
              data-testid={`demo-task-row-${task.id}`}
              data-done={task.done ? 'true' : 'false'}
              className="wx-objective"
            >
              <button type="button" data-testid={`demo-task-${task.id}`} aria-pressed={task.done}
                onClick={(e) => onToggleTask(task.id, e.currentTarget)}>
                <span aria-hidden="true" data-checked={task.done}>{task.done && <Check size={16} />}</span>
                <span className="wx-task-name">{task.title}</span>
                <small>{task.slot} · {task.block}</small>
                <b>{task.done ? 'Done' : reward ? `+${reward} XP` : '0 XP'}</b>
              </button>
              <button type="button" data-testid={`demo-task-focus-${task.id}`}
                aria-label={`Focus on ${task.title}`} className="wx-handoff"
                onClick={(e) => onFocusHandoff(task, e.currentTarget)}>
                <span>Focus</span><ArrowRight size={17} aria-hidden="true" />
              </button>
            </li>
            );
          })}
        </ul>
      </div>

      <aside aria-label="Quest progress" className="wx-orbit">
        <div className="wx-dial">
          <canvas ref={canvasRef} data-testid="planner-prism-canvas" aria-hidden="true" />
          <div data-testid="demo-planner-ratio">
            <strong>{taskRatioPct}<small>%</small></strong>
            <span>{doneTasks} of {tasks.length} clear</span>
          </div>
        </div>
        <p>{nextArmedTask ? <>Up next · <strong>{nextArmedTask.title}</strong></> : 'All quests complete'}</p>
      </aside>
    </div>
  );
};
