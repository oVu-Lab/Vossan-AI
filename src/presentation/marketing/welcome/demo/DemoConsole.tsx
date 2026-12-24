import React, { useCallback, useEffect, useId, useReducer, useRef, useState } from 'react';
import { ArrowRight, RotateCcw } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useReducedMotionSafe } from '../../../design-system/motion';
import { emitMechaVfx } from '../../../design-system/MechaVfxLayer';
import { playInterfaceSound } from '../../../design-system/sound';
import {
  BASE_TOTAL_XP,
  CONSOLE_TABS,
  createInitialDemoState,
  demoReducer,
  getLevelFromXp,
  getXpPctFromXp,
  type ConsoleTabId,
  type ConsoleTask,
} from './engine/demoEngine';
import { useFocusClock } from './useFocusClock';
import { XpConduit } from './XpConduit';
import { PlannerMode } from './modes/PlannerMode';
import { FocusMode } from './modes/FocusMode';
import { HabitsMode } from './modes/HabitsMode';

export type { ConsoleTabId };

export const DemoConsole: React.FC<{ onLaunch: () => void }> = ({ onLaunch }) => {
  const reducedMotion = useReducedMotionSafe();
  const baseId = useId();
  const [state, dispatch] = useReducer(demoReducer, undefined, createInitialDemoState);
  const xpTargetRef = useRef<HTMLDivElement>(null);
  const focusCanvasRef = useRef<HTMLCanvasElement>(null);
  const tabRefs = useRef<Record<ConsoleTabId, HTMLButtonElement | null>>({ planner: null, focus: null, habits: null });
  const xpTimersRef = useRef<Set<number>>(new Set());
  const prevTotalXpRef = useRef<number>(BASE_TOTAL_XP);
  const pendingOriginRef = useRef<HTMLElement | null>(null);
  const resetFlagRef = useRef<boolean>(false);

  const [displayLevel, setDisplayLevel] = useState(getLevelFromXp(BASE_TOTAL_XP));
  const [xpPct, setXpPct] = useState(getXpPctFromXp(BASE_TOTAL_XP));
  const [trailPct, setTrailPct] = useState(getXpPctFromXp(BASE_TOTAL_XP));
  const [wrapping, setWrapping] = useState(false);

  const clearXpTimers = useCallback(() => {
    for (const id of xpTimersRef.current) window.clearTimeout(id);
    xpTimersRef.current.clear();
  }, []);

  const scheduleXpTimer = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      xpTimersRef.current.delete(id);
      fn();
    }, ms);
    xpTimersRef.current.add(id);
  }, []);

  useEffect(() => () => clearXpTimers(), [clearXpTimers]);

  // Persistent wall-clock focus tick at DemoConsole top level (survives tab switches)
  useFocusClock({
    running: state.focus.status === 'running',
    focusEndAt: state.focus.focusEndAt,
    onTick: useCallback((now: number) => dispatch({ type: 'TICK_FOCUS', now }), []),
  });

  // React deterministically to XP transitions without double-firing in StrictMode
  useEffect(() => {
    const prevTotal = prevTotalXpRef.current;
    const nextTotal = state.totalXp;
    if (prevTotal === nextTotal) return;
    prevTotalXpRef.current = nextTotal;

    const delta = nextTotal - prevTotal;
    const prevLvl = getLevelFromXp(prevTotal);
    const nextLvl = getLevelFromXp(nextTotal);
    const nextPct = getXpPctFromXp(nextTotal);
    const origin = pendingOriginRef.current ?? (state.focus.justCompleted ? focusCanvasRef.current : xpTargetRef.current);
    pendingOriginRef.current = null;

    if (resetFlagRef.current) {
      resetFlagRef.current = false;
      clearXpTimers();
      setWrapping(false);
      setDisplayLevel(nextLvl);
      setXpPct(nextPct);
      setTrailPct(nextPct);
      return;
    }

    if (delta < 0) {
      clearXpTimers();
      setWrapping(false);
      setDisplayLevel(nextLvl);
      setXpPct(nextPct);
      setTrailPct(nextPct);
      playInterfaceSound('toggle');
      return;
    }

    const rect = origin?.getBoundingClientRect() ?? xpTargetRef.current?.getBoundingClientRect();
    const ox = rect ? rect.left + rect.width * 0.5 : window.innerWidth * 0.5;
    const oy = rect ? rect.top + rect.height * 0.5 : window.innerHeight * 0.5;
    const forceCeremony = delta >= 25;

    if (nextLvl > prevLvl) {
      setTrailPct(100);
      setXpPct(100);
      playInterfaceSound('burst');
      emitMechaVfx({ x: ox, y: oy, color: '#38BDF8', xpLabel: `LEVEL UP · LV ${nextLvl}`, tier: 'ceremony' });
      scheduleXpTimer(() => {
        setWrapping(true);
        setDisplayLevel(nextLvl);
        setXpPct(0);
        setTrailPct(0);
        scheduleXpTimer(() => {
          setWrapping(false);
          setTrailPct(nextPct);
          setXpPct(nextPct);
        }, 40);
      }, 260);
    } else {
      setTrailPct(nextPct);
      if (reducedMotion) setXpPct(nextPct);
      else scheduleXpTimer(() => setXpPct(nextPct), 120);
      playInterfaceSound(forceCeremony ? 'burst' : 'confirm');
      emitMechaVfx({ x: ox, y: oy, color: forceCeremony ? '#38BDF8' : '#00E599', xpLabel: `+${delta} XP`, tier: forceCeremony ? 'ceremony' : 'routine' });
    }
  }, [state.totalXp, state.focus.justCompleted, clearXpTimers, reducedMotion, scheduleXpTimer]);

  const selectTab = (tab: ConsoleTabId, focusEl = false) => {
    dispatch({ type: 'SELECT_TAB', tab });
    playInterfaceSound('toggle');
    if (focusEl) tabRefs.current[tab]?.focus();
  };

  const onTabKeyDown = (e: React.KeyboardEvent) => {
    const idx = CONSOLE_TABS.findIndex((t) => t.id === state.activeMode);
    let next = -1;
    if (e.key === 'ArrowRight') next = (idx + 1) % CONSOLE_TABS.length;
    else if (e.key === 'ArrowLeft') next = (idx - 1 + CONSOLE_TABS.length) % CONSOLE_TABS.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = CONSOLE_TABS.length - 1;
    if (next >= 0) {
      e.preventDefault();
      selectTab(CONSOLE_TABS[next].id, true);
    }
  };

  const handleToggleTask = (taskId: string, originEl: HTMLElement | null) => {
    pendingOriginRef.current = originEl;
    dispatch({ type: 'TOGGLE_TASK', taskId });
  };

  const handleAddTask = (title: string) => {
    dispatch({ type: 'ADD_TASK', title, id: `t-${Date.now()}` });
    playInterfaceSound('confirm');
  };

  const handleFocusHandoff = (task: ConsoleTask, originEl: HTMLElement | null) => {
    dispatch({ type: 'FOCUS_HANDOFF', taskTitle: task.title });
    playInterfaceSound('toggle');
    if (originEl) {
      const r = originEl.getBoundingClientRect();
      emitMechaVfx({ x: r.left + r.width * 0.5, y: r.top + r.height * 0.5, color: '#1D6BFF', tier: 'routine' });
    }
  };

  const handleToggleFocus = (originEl: HTMLElement | null) => {
    const starting = state.focus.status !== 'running';
    dispatch({ type: 'TOGGLE_FOCUS', now: Date.now() });
    playInterfaceSound(starting ? 'burst' : 'toggle');
    if (originEl) {
      const r = originEl.getBoundingClientRect();
      emitMechaVfx({ x: r.left + r.width * 0.5, y: r.top + r.height * 0.5, color: starting ? '#38BDF8' : '#1D6BFF', tier: 'routine' });
    }
  };

  const handleToggleHabit = (habitId: string, originEl: HTMLElement | null) => {
    pendingOriginRef.current = originEl;
    dispatch({ type: 'TOGGLE_HABIT', habitId });
  };

  const handleResetDemo = () => {
    resetFlagRef.current = state.totalXp !== BASE_TOTAL_XP;
    clearXpTimers();
    dispatch({ type: 'RESET' });
    setWrapping(false);
    setDisplayLevel(getLevelFromXp(BASE_TOTAL_XP));
    setXpPct(getXpPctFromXp(BASE_TOTAL_XP));
    setTrailPct(getXpPctFromXp(BASE_TOTAL_XP));
    playInterfaceSound('toggle');
  };

  const showReset = state.interacted && state.activeMode !== 'focus';

  return (
    <div
      data-testid="live-demo-deck"
      data-demo-stage="true"
      data-focus-engaged={state.focus.status === 'running' ? 'true' : 'false'}
      className="obs-demo-deck obs-pointer-reactive relative mt-8 w-full flex flex-col"
    >
      <div className="border-b border-[var(--obs-hairline)]">
        <div className="obs-strata-inner py-3 sm:py-4 flex flex-wrap items-center justify-between gap-3">
          <XpConduit level={displayLevel} xpPct={xpPct} trailPct={trailPct} wrapping={wrapping} reducedMotion={reducedMotion} xpTargetRef={xpTargetRef} />

          <div className="obs-stack-group flex items-center">
            <div role="tablist" aria-label="Interactive console views" onKeyDown={onTabKeyDown} className="obs-stack-tight inline-flex items-center">
              {CONSOLE_TABS.map((t) => {
                const selected = t.id === state.activeMode;
                return (
                  <button
                    key={t.id}
                    ref={(el) => { tabRefs.current[t.id] = el; }}
                    role="tab"
                    type="button"
                    id={`${baseId}-tab-${t.id}`}
                    data-testid={`demo-tab-${t.id}`}
                    aria-selected={selected}
                    aria-controls={`${baseId}-panel`}
                    tabIndex={selected ? 0 : -1}
                    onClick={() => selectTab(t.id)}
                    className={`obs-flush-tab obs-stack-micro relative inline-flex items-center min-h-[36px] px-3 font-mono text-xs font-semibold uppercase tracking-[0.12em] cursor-pointer transition-colors ${
                      selected ? 'text-[var(--obs-ink)] font-bold' : 'text-[var(--obs-ink-muted)]'
                    }`}
                  >
                    {selected && (
                      <motion.span
                        layoutId="obs-demo-tab-indicator"
                        transition={reducedMotion ? { duration: 0 } : { duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-1 bottom-0 h-[2px] bg-[var(--obs-cryo)] shadow-[0_0_8px_rgba(56,189,248,0.65)]"
                      />
                    )}
                    <span className="text-[10px] text-[var(--obs-accent)] opacity-85">{t.code}</span>
                    <span>{t.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="sm:w-[118px] shrink-0 flex justify-end">
              <button
                type="button"
                data-testid="demo-reset-btn"
                onClick={handleResetDemo}
                tabIndex={showReset ? 0 : -1}
                aria-hidden={!showReset}
                className={`obs-stack-micro inline-flex items-center min-h-[36px] px-2 font-mono text-xs uppercase tracking-[0.1em] text-[var(--obs-ink-secondary)] hover:text-[var(--obs-cryo)] cursor-pointer transition-opacity ${
                  showReset ? 'opacity-100' : 'opacity-0 pointer-events-none'
                }`}
              >
                <RotateCcw className="w-4 h-4" aria-hidden="true" />
                <span>Reset demo</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="obs-strata-inner py-5 sm:py-7 flex flex-col gap-5 sm:gap-6">
        <div id={`${baseId}-panel`} role="tabpanel" aria-labelledby={`${baseId}-tab-${state.activeMode}`} className="relative min-h-[296px]">
          <AnimatePresence mode="wait" initial={false} custom={state.tabDir}>
            <motion.div
              key={state.activeMode}
              initial={reducedMotion ? false : { opacity: 0, x: state.tabDir * 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={reducedMotion ? { opacity: 0 } : { opacity: 0, x: state.tabDir * -20 }}
              transition={reducedMotion ? { duration: 0 } : { duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
              className="w-full"
            >
              {state.activeMode === 'planner' && (
                <PlannerMode baseId={baseId} tasks={state.tasks} focusTaskTitle={state.focus.taskTitle} reducedMotion={reducedMotion} onToggleTask={handleToggleTask} onAddTask={handleAddTask} onFocusHandoff={handleFocusHandoff} />
              )}
              {state.activeMode === 'focus' && (
                <FocusMode focus={state.focus} reducedMotion={reducedMotion} focusCanvasRef={focusCanvasRef} onSelectPreset={(presetMin) => { dispatch({ type: 'SET_FOCUS_PRESET', presetMin }); playInterfaceSound('toggle'); }} onToggleFocus={handleToggleFocus} onResetFocus={() => { dispatch({ type: 'RESET_FOCUS' }); playInterfaceSound('toggle'); }} />
              )}
              {state.activeMode === 'habits' && (
                <HabitsMode habits={state.habits} reducedMotion={reducedMotion} onToggleHabit={handleToggleHabit} />
              )}
            </motion.div>
          </AnimatePresence>
        </div>

        <div className="obs-stack-group flex flex-wrap items-center justify-between pt-4 border-t border-[var(--obs-hairline)]">
          <span className="obs-focus-dim font-mono text-xs text-[var(--obs-ink-muted)]">Local-first preview</span>
          <button
            type="button"
            data-testid="demo-enter-workspace"
            onClick={onLaunch}
            className="obs-cta-sm obs-stack-tight inline-flex items-center justify-center min-h-[44px] px-6 font-mono text-xs font-bold uppercase tracking-[0.12em] cursor-pointer"
          >
            <span>ENTER FULL WORKSPACE</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
};

export default DemoConsole;
