import React, { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import { useLocation } from 'react-router-dom';
import { ArrowRight, RotateCcw } from 'lucide-react';
import { useReducedMotionSafe } from '../../../design-system/motion';
import { welcomeClock } from '../clock';
import { armPulse, pulse } from '../pulse';
import { CONSOLE_TABS, getLevelFromXp, nextTaskId, type ConsoleTabId } from './engine/demoEngine';
import { demoSession } from './engine/demoSession';
import { XpConduit } from './XpConduit';
import { PlannerMode } from './modes/PlannerMode';
import { FocusMode } from './modes/FocusMode';
import { HabitsMode } from './modes/HabitsMode';

export type { ConsoleTabId };

const hints = [
  'Flow · Pick a quest and take it into focus.',
  'Sprint · Try the short burst, then set a longer focus timer.',
  'Sustain · Keep a habit alive and watch your streak grow.',
];
const { dispatch } = demoSession;

export const DemoConsole: React.FC<{ onLaunch: () => void }> = ({ onLaunch }) => {
  const { search } = useLocation();
  const reducedMotion = useReducedMotionSafe() || new URLSearchParams(search).get('vfx') === 'off';
  const baseId = useId();
  const state = useSyncExternalStore(demoSession.subscribe, demoSession.getState, demoSession.getState);
  const xpTarget = useRef<HTMLDivElement>(null);
  const origin = useRef<HTMLElement | null>(null);
  const focusCanvas = useRef<HTMLCanvasElement>(null);
  const tabs = useRef<Partial<Record<ConsoleTabId, HTMLButtonElement | null>>>({});
  const [message, setMessage] = useState('');

  // Only settled transitions drive rewards. Timer ticks have no audio or animation.
  useEffect(() => demoSession.subscribeTransition((tx, action) => {
    if (action.type === 'PICK_SKILL' || action.type === 'CYCLE_TARGET') {
      setMessage('');
      return;
    }
    const timer = action.type === 'TICK_FOCUS' || action.type === 'FOCUS_DONE';
    if (timer && tx.state.focus.status !== 'done') return;
    const el = timer ? xpTarget.current : origin.current;
    const { xpEffect: xp } = tx;
    if (el) pulse(xp?.forceCeremony ? 4 : (xp?.delta ?? 0) > 0 ? 2 : 1, el);
    const delta = xp ? `${xp.delta > 0 ? '+' : ''}${xp.delta} XP` : '';
    const milestone = xp?.forceCeremony ? `Level ${getLevelFromXp(tx.state.totalXp)} · ` : '';
    setMessage(tx.rejected ?? (xp ? milestone + delta : timer ? 'Focus complete' : ''));
  }), []);

  const onTabKeyDown = (e: React.KeyboardEvent) => {
    const index = CONSOLE_TABS.findIndex(t => t.id === state.activeMode);
    const count = CONSOLE_TABS.length;
    let next = -1;
    if (e.key === 'ArrowRight') next = (index + 1) % count;
    else if (e.key === 'ArrowLeft') next = (index + count - 1) % count;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = count - 1;
    if (next < 0) return;
    e.preventDefault();
    const tab = CONSOLE_TABS[next].id;
    dispatch({ type: 'SELECT_TAB', tab });
    tabs.current[tab]?.focus();
  };

  const arm = (e: React.SyntheticEvent) => {
    armPulse(e.nativeEvent);
    origin.current = (e.target as Element).closest('button') ?? xpTarget.current;
  };

  return (
    <div
      data-testid="live-demo-deck"
      data-demo-stage="true"
      data-focus-engaged={state.focus.status === 'running'}
      onPointerDownCapture={arm}
      onKeyDownCapture={arm}
      className="relative mt-8 w-full flex flex-col gap-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <XpConduit total={state.totalXp} target={xpTarget} />
        <div role="tablist" aria-label="Demo views" onKeyDown={onTabKeyDown} className="flex flex-wrap gap-2">
          {CONSOLE_TABS.map(t => (
            <button
              key={t.id}
              ref={el => { tabs.current[t.id] = el; }}
              role="tab"
              type="button"
              id={`${baseId}-tab-${t.id}`}
              data-testid={`demo-tab-${t.id}`}
              aria-selected={t.id === state.activeMode}
              aria-controls={`${baseId}-panel`}
              tabIndex={t.id === state.activeMode ? 0 : -1}
              onClick={() => dispatch({ type: 'SELECT_TAB', tab: t.id })}
              className={`min-h-[44px] px-3 font-mono text-xs font-bold uppercase cursor-pointer ${
                t.id === state.activeMode ? 'text-[var(--wx-ignite-text)] underline underline-offset-8' : 'text-[var(--obs-ink-muted)]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
        <p className="text-[var(--obs-ink-secondary)]">
          {state.build.matched ? hints[state.build.target] : 'Link two skills above to shape this demo.'}
        </p>
        <output aria-live="polite" className="font-mono font-bold text-[var(--wx-ignite-text)]">{message}</output>
      </div>
      <div id={`${baseId}-panel`} role="tabpanel" aria-labelledby={`${baseId}-tab-${state.activeMode}`} className="relative min-h-[296px]">
        {state.activeMode === 'planner' && (
          <PlannerMode
            baseId={baseId}
            tasks={state.tasks}
            focusTaskTitle={state.focus.taskTitle}
            reducedMotion={reducedMotion}
            onToggleTask={taskId => dispatch({ type: 'TOGGLE_TASK', taskId })}
            onAddTask={title => dispatch({ type: 'ADD_TASK', title, id: nextTaskId(state) })}
            onFocusHandoff={task => dispatch({ type: 'FOCUS_HANDOFF', taskTitle: task.title })}
          />
        )}
        {state.activeMode === 'focus' && (
          <FocusMode
            focus={state.focus}
            reducedMotion={reducedMotion}
            focusCanvasRef={focusCanvas}
            onSelectPreset={presetMin => dispatch({ type: 'SET_FOCUS_PRESET', presetMin })}
            onStartSprint={() => dispatch({ type: 'START_SPRINT', now: welcomeClock.now() })}
            onToggleFocus={() => dispatch({ type: 'TOGGLE_FOCUS', now: welcomeClock.now() })}
            onResetFocus={() => dispatch({ type: 'RESET_FOCUS' })}
          />
        )}
        {state.activeMode === 'habits' && (
          <HabitsMode habits={state.habits} reducedMotion={reducedMotion} onToggleHabit={habitId => dispatch({ type: 'TOGGLE_HABIT', habitId })} />
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-sm text-[var(--obs-ink-muted)]">Demo only. Your new local workspace starts empty.</span>
        {state.interacted && (
          <button
            type="button"
            data-testid="demo-reset-btn"
            onClick={demoSession.resetSession}
            className="inline-flex gap-2 items-center min-h-[44px] px-2 font-mono text-xs uppercase text-[var(--obs-ink-secondary)] cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" aria-hidden="true" />
            Reset demo
          </button>
        )}
        <button
          type="button"
          data-testid="demo-enter-workspace"
          onClick={onLaunch}
          className="rounded-full bg-[var(--wx-ignite)] text-[var(--wx-on-ignite)] active:scale-95 obs-stack-tight inline-flex items-center min-h-[44px] px-6 font-mono text-xs font-bold uppercase tracking-[0.1em] cursor-pointer"
        >
          Start fresh <ArrowRight className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
};

export default DemoConsole;
