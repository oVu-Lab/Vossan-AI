import React, { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { useLocation } from 'react-router-dom';
import { ArrowRight, RotateCcw } from 'lucide-react';
import { useReducedMotionSafe } from '../../../design-system/motion';
import { welcomeClock } from '../clock';
import { armPulse, clearDemoPulse, pulse } from '../pulse';
import { CONSOLE_TABS, getLevelFromXp, nextTaskId, type ConsoleTabId } from './engine/demoEngine';
import { demoSession } from './engine/demoSession';
import { XpConduit } from './XpConduit';
import { PlannerMode } from './modes/PlannerMode';
import { FocusMode } from './modes/FocusMode';
import { HabitsMode } from './modes/HabitsMode';

export type { ConsoleTabId };

const { dispatch } = demoSession;

export const DemoConsole: React.FC<{ onLaunch: () => void }> = ({ onLaunch }) => {
  const { search } = useLocation();
  const [lite, setLite] = useState(() => typeof document !== 'undefined' && document.documentElement.dataset.wxVfx === 'lite');
  useEffect(() => {
    const root = document.documentElement;
    const observer = new MutationObserver(() => setLite(root.dataset.wxVfx === 'lite'));
    observer.observe(root, { attributes: true, attributeFilter: ['data-wx-vfx'] });
    return () => observer.disconnect();
  }, []);
  const reducedMotion = useReducedMotionSafe() || lite || new URLSearchParams(search).get('vfx') === 'off';
  const baseId = useId();
  const state = useSyncExternalStore(demoSession.subscribe, demoSession.getState, demoSession.getState);
  const xpTarget = useRef<HTMLDivElement>(null);
  const origin = useRef<HTMLElement | null>(null);
  const focusCanvas = useRef<HTMLCanvasElement>(null);
  const tabs = useRef<Partial<Record<ConsoleTabId, HTMLButtonElement | null>>>({});
  const [message, setMessage] = useState('');
  const celebrate = state.levelCeremony;
  const [gauge, setGauge] = useState<HTMLElement | null>(null);

  // Only a newly settled milestone may open the gauge. Replaying a sprint
  // or switching tabs must never replay an old award.
  useEffect(() => {
    if (!gauge) return;
    const close = window.setTimeout(() => setGauge(null), 2600);
    return () => window.clearTimeout(close);
  }, [gauge]);

  // Only settled transitions drive rewards. Timer ticks have no audio or animation.
  useEffect(() => demoSession.subscribeTransition((tx, action) => {
    if (action.type !== 'TICK_FOCUS') setGauge(null);
    if (action.type === 'RESET') {
      clearDemoPulse();
      setMessage('');
      return;
    }
    const timer = action.type === 'TICK_FOCUS' || action.type === 'FOCUS_DONE';
    if (timer && tx.state.focus.status !== 'done') return;
    const el = timer ? focusCanvas.current ?? xpTarget.current : origin.current;
    const { xpEffect: xp } = tx;
    if (xp?.forceCeremony) {
      const canvas = xpTarget.current?.closest('.wx-console')?.querySelector('div[role=tabpanel] canvas');
      setGauge(canvas?.parentElement ?? null);
    }
    const blocked = !!tx.rejected || (xp?.delta ?? 0) < 0;
    if (el) pulse(xp?.forceCeremony ? 4 : (xp?.delta ?? 0) > 0 ? 2 : 1, el, blocked);
    const delta = xp ? `${xp.delta > 0 ? '+' : ''}${xp.delta} XP` : '';
    if (!xp && !tx.rejected && (tx.state.levelCeremony || action.type === 'SELECT_TAB')) return;
    const milestone = xp?.forceCeremony ? `LV ${getLevelFromXp(tx.state.totalXp)} UNLOCKED · ` : '';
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
      data-sprint={state.focus.kind === 'sprint' && state.focus.status === 'running'}
      data-focus-engaged={state.focus.status === 'running'}
      onClickCapture={arm}
      onPointerDownCapture={arm}
      onKeyDownCapture={arm}
      className="wx-console" data-level-up={celebrate}
    >
      {gauge && !reducedMotion && createPortal(
        <div className="wx-crest" aria-hidden="true">
          <strong>LV {getLevelFromXp(state.totalXp)}</strong>
          <span>LEVEL UP</span>
        </div>, gauge
      )}
      <canvas className="wx-demo-impact" data-testid="demo-impact" aria-hidden="true" width="1" height="1" />
      <div className="wx-console-bar">
        <XpConduit total={state.totalXp} target={xpTarget} ceremony={celebrate} reduced={reducedMotion} />
        <div role="tablist" aria-label="Demo views" onKeyDown={onTabKeyDown} className="wx-tabs">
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
            >
              <span aria-hidden>{t.code}</span> {t.label}
            </button>
          ))}
        </div>
      </div>
      <div className="wx-callout">
        <p className="text-[var(--obs-ink-secondary)]">
          Quests and habits can be undone. The first sprint earns XP once.
        </p>
        <output key={message} aria-live="polite">{message}</output>
      </div>
      <div id={`${baseId}-panel`} role="tabpanel" aria-labelledby={`${baseId}-tab-${state.activeMode}`} className="wx-console-mode">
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
      <div className="wx-console-foot">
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
          className="wx-action obs-stack-tight inline-flex items-center min-h-[44px] px-6 font-mono text-xs font-bold uppercase tracking-[0.1em] cursor-pointer"
        >
          Start fresh <ArrowRight className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
};

export default DemoConsole;
