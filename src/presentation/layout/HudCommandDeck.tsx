import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { NavLink } from 'react-router-dom';
import { Boxes, Check, LayoutDashboard, MessageSquare, Pin, PinOff, Plus, Repeat, Timer } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { Habit } from '../../domain/types';
import { isHabitScheduledOnDate } from '../../domain/habits';
import { Sheet } from '../design-system/Sheet';
import {
  isPointInHoverTriangle,
  MECHA_SPRING_SNAPPY,
  useHoverIntent,
  useScrollRestoration,
} from '../design-system/interactionCraft';
import { preloadWorkspaceRoute } from '../routing/workspacePreload';
import {
  isDockSpaceActivationKey,
  isHudRouteActive,
  resolveDesktopDockItems,
  resolveDockModuleGroups,
  resolveDockPins,
  resolveMobileDockItems,
  resolveHudInfoDisplay,
} from './hudDockModel';

/* -------------------------------------------------------------------------- */
/* Types                                                                      */
/* -------------------------------------------------------------------------- */
export interface HudNavNode {
  to: string;
  label: string;
  description?: string;
  icon: React.ComponentType<{ className?: string }>;
}

export interface HudNavCluster {
  label: string;
  items: HudNavNode[];
}

/* -------------------------------------------------------------------------- */
/* Resolved Appearance — reads the applied theme class instead of assuming it */
/* -------------------------------------------------------------------------- */
export function useResolvedAppearance(): 'dark' | 'light' {
  const [isDark, setIsDark] = useState(() =>
    typeof document === 'undefined' ? true : document.documentElement.classList.contains('dark'),
  );

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    const sync = () => setIsDark(root.classList.contains('dark'));
    sync();
    if (typeof MutationObserver === 'undefined') return;
    const observer = new MutationObserver(sync);
    observer.observe(root, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);

  return isDark ? 'dark' : 'light';
}

/* -------------------------------------------------------------------------- */
/* Roving Keyboard Navigation Helper for Icon Hardware Switches               */
/* -------------------------------------------------------------------------- */
function moveIconDockFocus(
  current: HTMLElement,
  action: 'left' | 'right' | 'up' | 'down' | 'home' | 'end',
) {
  const container = current.closest('[data-console-rail]');
  const keys = Array.from(container?.querySelectorAll<HTMLElement>('.hud-icon-key') ?? []).filter(
    (el) => el.getBoundingClientRect().width > 0,
  );
  if (keys.length < 2) return;

  if (action === 'home') {
    keys[0]?.focus();
    return;
  }
  if (action === 'end') {
    keys[keys.length - 1]?.focus();
    return;
  }

  const from = current.getBoundingClientRect();
  const rowOf = (element: HTMLElement) => {
    const box = element.getBoundingClientRect();
    return Math.round((box.y + box.height / 2) / 14) * 14;
  };

  const rows = new Map<number, HTMLElement[]>();
  for (const key of keys) {
    const y = rowOf(key);
    const bucket = rows.get(y) ?? [];
    bucket.push(key);
    rows.set(y, bucket);
  }
  const orderedRows = [...rows.entries()].sort((a, b) => a[0] - b[0]);
  const currentRow = rowOf(current);
  const rowIndex = orderedRows.findIndex(([y]) => y === currentRow);
  if (rowIndex === -1) return;

  if (action === 'left' || action === 'right') {
    const row = orderedRows[rowIndex][1]
      .slice()
      .sort((a, b) => a.getBoundingClientRect().x - b.getBoundingClientRect().x);
    const index = row.indexOf(current);
    const step = action === 'right' ? 1 : row.length - 1;
    row[(index + step) % row.length]?.focus();
    return;
  }

  const targetRow = orderedRows[action === 'down' ? rowIndex + 1 : rowIndex - 1];
  if (!targetRow) return;
  const centerX = from.x + from.width / 2;
  targetRow[1]
    .slice()
    .sort((a, b) => {
      const ba = a.getBoundingClientRect();
      const bb = b.getBoundingClientRect();
      return Math.abs(ba.x + ba.width / 2 - centerX) - Math.abs(bb.x + bb.width / 2 - centerX);
    })[0]
    ?.focus();
}

/* -------------------------------------------------------------------------- */
/* Bottom HUD Command Dock — Icon-Only Controls + Central HUD Info Display    */
/* -------------------------------------------------------------------------- */
export const HudCommandDock: React.FC<{
  clusters: HudNavCluster[];
  pathname: string;
  reducedMotion: boolean;
  operatorSlot?: React.ReactNode;
  onHeightChange?: (heightPx: number) => void;
  dockPins?: string[];
  onDockPinsChange?: (dockPins: string[]) => void;
  habits?: Habit[];
  habitLogs?: Array<Pick<import('../../domain/types').HabitLog, 'habitId' | 'date' | 'completed'>>;
  dateKey?: string;
  onLogHabit?: (habit: Habit, dateKey: string, value: number) => Promise<void>;
  announce?: (message: string) => void;
}> = ({
  clusters,
  pathname,
  reducedMotion,
  operatorSlot,
  onHeightChange,
  dockPins,
  onDockPinsChange,
  habits = [],
  habitLogs = [],
  dateKey = '',
  onLogHabit,
  announce,
}) => {
  const dockRef = useRef<HTMLElement>(null);
  const activeRef = useRef<HTMLAnchorElement>(null);
  const heightRef = useRef(0);
  const tooltipTimerRef = useRef<number | null>(null);
  const [hoveredTo, setHoveredTo] = useState<string | null>(null);
  const [focusedTo, setFocusedTo] = useState<string | null>(null);
  const [tooltipTo, setTooltipTo] = useState<string | null>(null);
  const hoverIntent = useHoverIntent<string>({
    enterDelayMs: 90,
    exitDelayMs: 120,
    onIntentEnter: (target) => {
      if (target.startsWith('/')) {
        setHoveredTo(target);
        void preloadWorkspaceRoute(target);
      }
      setTooltipTo(target);
    },
    onIntentLeave: (target) => {
      setHoveredTo((prev) => (prev === target ? null : prev));
      setTooltipTo((prev) => (prev === target ? null : prev));
    },
  });
  const [routePulse, setRoutePulse] = useState(0);
  const [modulesOpen, setModulesOpen] = useState(false);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [habitPickerOpen, setHabitPickerOpen] = useState(false);
  const [mobileViewport, setMobileViewport] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(max-width: 768px)').matches,
  );
  const latestPinsRef = useRef<string[] | null>(null);
  const pendingPinsRef = useRef(false);

  const notifyHeight = useCallback(() => {
    const node = dockRef.current;
    if (!node || !onHeightChange) return;
    const next = Math.round(node.getBoundingClientRect().height);
    if (next !== heightRef.current) {
      heightRef.current = next;
      onHeightChange(next);
    }
  }, [onHeightChange]);

  useEffect(() => {
    const node = dockRef.current;
    if (!node) return;
    notifyHeight();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', notifyHeight);
      return () => window.removeEventListener('resize', notifyHeight);
    }
    const observer = new ResizeObserver(notifyHeight);
    observer.observe(node);
    return () => observer.disconnect();
  }, [notifyHeight]);

  // Clear stale hover preview and trigger brief transition scan on section change
  useEffect(() => {
    hoverIntent.cancelAll();
    setHoveredTo(null);
    setFocusedTo(null);
    setTooltipTo(null);
    if (tooltipTimerRef.current !== null) window.clearTimeout(tooltipTimerRef.current);
    tooltipTimerRef.current = null;
    setRoutePulse((count) => count + 1);
    setModulesOpen(false);
    setQuickAddOpen(false);
    setHabitPickerOpen(false);
  }, [pathname]);

  const flatItems = useMemo(
    () =>
      clusters.flatMap((cluster) =>
        cluster.items.map((item) => ({ ...item, groupLabel: cluster.label })),
      ),
    [clusters],
  );

  const desktopItems = useMemo(
    () => resolveDesktopDockItems(clusters, dockPins),
    [clusters, dockPins],
  );
  const mobileItems = useMemo(
    () => resolveMobileDockItems(clusters),
    [clusters],
  );
  const effectivePins = useMemo(
    () => resolveDockPins(clusters, dockPins),
    [clusters, dockPins],
  );
  useEffect(() => {
    const latestPins = latestPinsRef.current;
    const hasCaughtUp =
      latestPins !== null &&
      latestPins.length === effectivePins.length &&
      latestPins.every((route, index) => route === effectivePins[index]);
    if (!pendingPinsRef.current || hasCaughtUp) {
      latestPinsRef.current = effectivePins;
      pendingPinsRef.current = false;
    }
  }, [dockPins, effectivePins]);
  const moduleGroups = useMemo(
    () => resolveDockModuleGroups(clusters, mobileViewport ? ['/', '/coach', '/habits'] : []),
    [clusters, mobileViewport],
  );
  const scheduledHabits = useMemo(
    () =>
      habits.filter(
        (habit) =>
          !habit.archived &&
          !habit.paused &&
          dateKey !== '' &&
          isHabitScheduledOnDate(habit, dateKey) &&
          !habitLogs.some((log) => log.habitId === habit.id && log.date === dateKey && log.completed),
      ),
    [dateKey, habitLogs, habits],
  );

  const displayState = useMemo(
    () =>
      resolveHudInfoDisplay({
        items: flatItems,
        pathname,
        hoveredTo,
        focusedTo,
      }),
    [flatItems, pathname, hoveredTo, focusedTo],
  );

  const DisplayIcon = useMemo(() => {
    if (!displayState.route) return null;
    return flatItems.find((item) => item.to === displayState.route)?.icon ?? null;
  }, [flatItems, displayState.route]);

  useEffect(() => {
    const query = window.matchMedia('(max-width: 768px)');
    const updateViewport = () => setMobileViewport(query.matches);
    updateViewport();
    query.addEventListener('change', updateViewport);
    return () => query.removeEventListener('change', updateViewport);
  }, []);

  useEffect(
    () => () => {
      if (tooltipTimerRef.current !== null) window.clearTimeout(tooltipTimerRef.current);
    },
    [],
  );

  const startTooltip = (to: string) => {
    if (tooltipTimerRef.current !== null) window.clearTimeout(tooltipTimerRef.current);
    tooltipTimerRef.current = window.setTimeout(() => setTooltipTo(to), 300);
  };
  const clearTooltip = (to: string) => {
    if (tooltipTimerRef.current !== null) window.clearTimeout(tooltipTimerRef.current);
    tooltipTimerRef.current = null;
    setTooltipTo((current) => (current === to ? null : current));
  };

  const handleRailKeyDown = useCallback((event: React.KeyboardEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    if (!target.classList.contains('hud-icon-key')) return;

    if (event.key === 'Escape') {
      if (tooltipTimerRef.current !== null) window.clearTimeout(tooltipTimerRef.current);
      tooltipTimerRef.current = null;
      setTooltipTo(null);
      setHoveredTo(null);
      setFocusedTo(null);
      target.blur();
      return;
    }

    // Support Space activation in addition to native Enter on NavLink anchors
    if (isDockSpaceActivationKey(event.key)) {
      event.preventDefault();
      target.click();
      return;
    }

    const keyMap = {
      ArrowLeft: 'left',
      ArrowRight: 'right',
      ArrowUp: 'up',
      ArrowDown: 'down',
      Home: 'home',
      End: 'end',
    } as const;
    const action = keyMap[event.key as keyof typeof keyMap];
    if (!action) return;
    event.preventDefault();
    moveIconDockFocus(target, action);
  }, []);

  const togglePin = (route: string) => {
    const currentPins = latestPinsRef.current ?? effectivePins;
    const nextPins = currentPins.includes(route)
      ? currentPins.filter((pin) => pin !== route)
      : [...currentPins, route];
    latestPinsRef.current = nextPins;
    pendingPinsRef.current = true;
    onDockPinsChange?.(nextPins);
  };

  const renderIconButton = (
    item: HudNavNode & { groupLabel: string },
    sizeClass: string,
    attachActiveRef = false,
    layoutGroup = 'dock',
  ) => {
    const Icon = item.icon;
    const isActive = isHudRouteActive(pathname, item.to);
    const tooltipId = `hud-dock-tooltip-${item.to.replace(/[^a-z0-9]+/gi, '-')}`;
    const showTooltip = tooltipTo === item.to;
    return (
      <NavLink
        key={item.to}
        to={item.to}
        end={item.to === '/'}
        aria-current={isActive ? 'page' : undefined}
        aria-label={item.description ? `${item.label} — ${item.description}` : item.label}
        ref={attachActiveRef && isActive ? activeRef : undefined}
        data-active={isActive}
        data-section={item.label}
        data-cluster={item.groupLabel}
        data-testid={`hud-dock-key${isActive ? '-active' : ''}`}
        aria-describedby={showTooltip ? tooltipId : undefined}
        onPointerEnter={() => {
          hoverIntent.scheduleEnter(item.to);
        }}
        onPointerLeave={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          const inTooltipCorridor = isPointInHoverTriangle(
            { x: event.clientX, y: event.clientY },
            { x: rect.left + rect.width / 2, y: rect.bottom },
            {
              left: rect.left - 72,
              right: rect.right + 72,
              top: rect.top - 72,
              bottom: rect.top,
            },
          );
          // Never hard-cancel horizontal traversal across adjacent dock buttons;
          // use normal 120ms exit hysteresis, extending to 220ms when moving diagonally toward tooltip.
          hoverIntent.scheduleLeave(item.to, inTooltipCorridor ? 220 : undefined);
        }}
        onFocus={() => {
          setFocusedTo(item.to);
          startTooltip(item.to);
          void preloadWorkspaceRoute(item.to);
        }}
        onTouchStart={() => {
          void preloadWorkspaceRoute(item.to);
        }}
        onBlur={() => {
          setFocusedTo((prev) => (prev === item.to ? null : prev));
          clearTooltip(item.to);
        }}
        className={`hud-icon-key hud-octagon-sm ${sizeClass} relative shrink-0`}
      >
        {isActive && (
          <motion.span
            layoutId={`hud-dock-active-slab-${layoutGroup}`}
            transition={reducedMotion ? { duration: 0 } : MECHA_SPRING_SNAPPY}
            aria-hidden="true"
            className="pointer-events-none absolute inset-[1px] z-0 bg-[var(--vossan-l3-focal)] shadow-[inset_0_1px_0_rgba(255,255,255,0.45),inset_0_-2.5px_0_var(--endfield-signal)]"
          />
        )}
        <Icon
          aria-hidden="true"
          className={`relative z-10 h-[14px] w-[14px] shrink-0 transition-colors ${
            isActive ? 'text-[var(--vossan-l3-focal-ink)]' : ''
          }`}
        />
        <span className="sr-only">{item.label}</span>
        <AnimatePresence>
          {showTooltip && (
            <motion.span
              key={tooltipId}
              id={tooltipId}
              role="tooltip"
              initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 6, scale: 0.96 }}
              animate={reducedMotion ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
              exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 4, scale: 0.96 }}
              transition={reducedMotion ? { duration: 0.08 } : MECHA_SPRING_SNAPPY}
              className="pointer-events-none absolute bottom-[calc(100%+8px)] left-1/2 z-50 hidden w-48 -translate-x-1/2 flex-col gap-0.5 border border-[var(--border-strong)] bg-[var(--surface-scrim)] p-2 text-left shadow-[var(--shadow-elevated)] lg:flex"
            >
              <span className="text-xs font-semibold text-[var(--ink-primary)]">{item.label}</span>
              <span className="text-xs text-[var(--ink-secondary)]">{item.description}</span>
            </motion.span>
          )}
        </AnimatePresence>
        {isActive && (
          <>
            <span aria-hidden="true" className="hud-icon-key-beacon" />
            <motion.span
              layoutId={`hud-active-under-glow-${layoutGroup}`}
              transition={reducedMotion ? { duration: 0 } : MECHA_SPRING_SNAPPY}
              aria-hidden="true"
              className="hud-icon-key-pip"
            />
          </>
        )}
      </NavLink>
    );
  };

  const renderDockAction = (
    label: string,
    description: string,
    Icon: React.ComponentType<{ className?: string }>,
    active: boolean,
    onClick: () => void,
    className = '',
    layoutGroup = 'dock',
  ) => (
    <button
      type="button"
      data-console-action={label}
      data-active={active}
      data-testid={`hud-dock-key${active ? '-active' : ''}`}
      aria-label={`${label} — ${description}`}
      title={undefined}
      onClick={onClick}
      onPointerEnter={() => hoverIntent.scheduleEnter(label)}
      onPointerLeave={() => hoverIntent.scheduleLeave(label)}
      onFocus={() => startTooltip(label)}
      onBlur={() => clearTooltip(label)}
      className={`hud-icon-key hud-octagon-sm relative flex shrink-0 items-center justify-center gap-1.5 ${className}`}
    >
      <Icon aria-hidden="true" className="h-4 w-4 shrink-0" />
      {label !== 'Quick Add' && <span className="sr-only">{label}</span>}
      {label === 'Modules' && <span className="hidden text-xs font-medium lg:inline">{label}</span>}
      {label === 'Quick Add' && <span className="sr-only">{label}</span>}
      <AnimatePresence>
        {tooltipTo === label && (
          <motion.span
            key={`dock-action-tip-${label}`}
            role="tooltip"
            initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 6, scale: 0.96 }}
            animate={reducedMotion ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 4, scale: 0.96 }}
            transition={reducedMotion ? { duration: 0.08 } : MECHA_SPRING_SNAPPY}
            className="pointer-events-none absolute bottom-[calc(100%+8px)] left-1/2 z-50 hidden w-48 -translate-x-1/2 flex-col gap-0.5 border border-[var(--border-strong)] bg-[var(--surface-scrim)] p-2 text-left shadow-[var(--shadow-elevated)] lg:flex"
          >
            <span className="text-xs font-semibold text-[var(--ink-primary)]">{label}</span>
            <span className="text-xs text-[var(--ink-secondary)]">{description}</span>
          </motion.span>
        )}
      </AnimatePresence>
      {active && <motion.span layoutId={`hud-active-under-glow-${layoutGroup}`} transition={reducedMotion ? { duration: 0 } : MECHA_SPRING_SNAPPY} aria-hidden="true" className="hud-icon-key-pip" />}
    </button>
  );

  const renderModuleGroups = () => (
    <div className="space-y-5">
      {moduleGroups.map((group) => (
        <section key={group.label} aria-labelledby={`dock-module-${group.label.replace(/[^a-z0-9]+/gi, '-')}`}>
          <h3 id={`dock-module-${group.label.replace(/[^a-z0-9]+/gi, '-')}`} className="mb-2 border-b border-[var(--border-subtle)] pb-1 font-mono text-[10.5px] uppercase tracking-[0.14em] text-[var(--ink-secondary)]">
            {group.label}
          </h3>
          <div className="grid gap-2 min-[560px]:grid-cols-2">
            {group.items.map((item) => {
              const Icon = item.icon;
              const pinned = effectivePins.includes(item.to);
              return (
                <div key={item.to} className="mecha-keycap flex min-w-0 items-stretch">
                  <NavLink to={item.to} onPointerEnter={() => void preloadWorkspaceRoute(item.to)} onFocus={() => void preloadWorkspaceRoute(item.to)} onTouchStart={() => void preloadWorkspaceRoute(item.to)} onClick={() => setModulesOpen(false)} className="flex min-h-[44px] min-w-0 flex-1 items-center gap-2.5 p-2 text-left">
                    <Icon aria-hidden="true" className="h-4 w-4 shrink-0 text-[var(--ink-secondary)]" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium leading-tight text-[var(--ink-primary)]">{item.label}</span>
                      <span className="block text-xs leading-tight text-[var(--ink-secondary)]">{item.description ?? group.label}</span>
                    </span>
                  </NavLink>
                  <button
                    type="button"
                    onClick={() => togglePin(item.to)}
                    aria-pressed={pinned}
                    aria-label={`${pinned ? 'Unpin' : 'Pin'} ${item.label} ${pinned ? 'from' : 'to'} desktop dock`}
                    className={`inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center border-l border-[var(--border-subtle)] cursor-pointer transition-colors ${
                      pinned ? 'text-[var(--endfield-accent)]' : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                    }`}
                  >
                    {pinned ? <PinOff className="h-4 w-4" /> : <Pin className="h-4 w-4" />}
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );

  const logHabit = async (habit: Habit) => {
    if (!onLogHabit) return;
    setQuickAddOpen(false);
    setHabitPickerOpen(false);
    try {
      await onLogHabit(habit, dateKey, habit.targetValue);
      announce?.(`${habit.name} completed.`);
    } catch {
      announce?.(`Could not log ${habit.name}.`);
    }
  };

  const infoSwapKey = `${displayState.mode}:${displayState.label}`;
  const isPreviewMode = displayState.mode === 'hover' || displayState.mode === 'focus';
  const mobileDashboard = mobileItems.find((item) => item.to === '/');
  const mobileCoach = mobileItems.find((item) => item.to === '/coach');
  const mobileHabits = mobileItems.find((item) => item.to === '/habits');
  const moduleActive = !desktopItems.some((item) => isHudRouteActive(pathname, item.to));

  const renderInfoDisplay = (testId: string, className: string) => (
    <div
      data-testid={testId}
      data-mode={displayState.mode}
      aria-live="polite"
      aria-atomic="true"
      className={`hud-info-display relative flex min-w-0 flex-col items-center justify-center overflow-hidden text-center ${className}`}
    >
      {/* Crisp 4-corner micro-targeting brackets inside OLED readout */}
      <span aria-hidden="true" className="pointer-events-none absolute top-[3px] left-[3px] h-[5px] w-[5px] border-t border-l border-[var(--border-strong)] opacity-80" />
      <span aria-hidden="true" className="pointer-events-none absolute top-[3px] right-[3px] h-[5px] w-[5px] border-t border-r border-[var(--border-strong)] opacity-80" />
      <span aria-hidden="true" className="pointer-events-none absolute bottom-[3px] left-[3px] h-[5px] w-[5px] border-b border-l border-[var(--border-strong)] opacity-80" />
      <span aria-hidden="true" className="pointer-events-none absolute bottom-[3px] right-[3px] h-[5px] w-[5px] border-b border-r border-[var(--border-strong)] opacity-80" />

      {routePulse > 1 && !reducedMotion && (
        <span key={`dock-scan-${routePulse}`} aria-hidden="true" className="hud-transition-scan pointer-events-none absolute top-0 inset-x-0 h-[1.5px]" />
      )}
      <span key={infoSwapKey} className={`flex max-w-full min-w-0 items-center gap-1.5 font-hud text-[12px] font-black tracking-[0.08em] leading-tight uppercase text-[var(--ink-primary)] ${reducedMotion ? '' : 'hud-info-text-swap'}`}>
        <span
          aria-hidden="true"
          className="h-[5px] w-[5px] rounded-full shrink-0"
          style={{
            backgroundColor: isPreviewMode ? 'var(--accent-primary)' : 'var(--signal-emerald)',
            boxShadow: isPreviewMode ? '0 0 6px var(--accent-primary)' : '0 0 6px var(--signal-emerald)',
          }}
        />
        {DisplayIcon && <DisplayIcon aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-[var(--endfield-accent)]" />}
        <span className="truncate">{displayState.label}</span>
      </span>
      {displayState.description && <span className="max-w-full truncate text-[11px] leading-tight text-[var(--ink-secondary)]">{displayState.description}</span>}
    </div>
  );

  return (
    <nav
      ref={dockRef}
      aria-label="Section navigation dock"
      data-testid="hud-command-dock"
      onPointerLeave={() => {
        hoverIntent.scheduleLeave();
        if (tooltipTimerRef.current !== null) window.clearTimeout(tooltipTimerRef.current);
        tooltipTimerRef.current = null;
      }}
      className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex justify-center px-2 pb-[env(safe-area-inset-bottom)] sm:px-4"
    >
      <div
        data-console-rail=""
        onKeyDown={handleRailKeyDown}
        className="hud-console-shell pointer-events-auto relative w-full max-w-[500px] md:max-w-[760px] lg:w-auto lg:max-w-[900px]"
      >
        <div aria-hidden="true" className="hud-console-frame hud-octagon-md" />
        <div aria-hidden="true" className="hud-console-fill hud-octagon-md" />

        {/* Subtle machined top catchlight ridge */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-[1px] left-5 right-5 z-[2] h-[1px]"
          style={{
            background: 'linear-gradient(90deg, transparent 0%, color-mix(in srgb, var(--endfield-signal) 45%, transparent) 22%, var(--endfield-accent) 50%, color-mix(in srgb, var(--endfield-accent) 45%, transparent) 78%, transparent 100%)',
          }}
        />

        <div className="relative z-[1] hidden items-center justify-center gap-2 px-3 py-1 lg:flex">
          {operatorSlot && (
            <div className="shrink-0 pr-2 border-r border-[var(--border-subtle)]">
              {operatorSlot}
            </div>
          )}
          <div role="group" aria-label="Primary dock modules" className="flex items-center gap-1.5">
            {desktopItems.map((item) => renderIconButton(item, 'h-7 w-7', true, 'desktop'))}
          </div>
          {renderInfoDisplay('hud-nav-info-display', 'h-[38px] w-[204px] shrink-0 px-3 py-0.5 justify-center gap-0')}
          {renderDockAction('Modules', 'Browse all modules and customize pinned routes', Boxes, moduleActive, () => setModulesOpen(true), 'h-7 px-2.5 !bg-none !bg-[var(--surface-panel)]/85 !border-[var(--border-strong)]/45 text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]', 'desktop')}
        </div>

        <div className="relative z-[1] hidden flex-col items-center gap-1 px-3 py-1.5 min-[769px]:flex lg:hidden">
          {operatorSlot && <div className="shrink-0">{operatorSlot}</div>}
          {renderInfoDisplay('hud-nav-info-display-tablet', 'min-h-[28px] w-full px-2 py-1')}
          <div className="flex flex-wrap items-center justify-center gap-1">
            {desktopItems.map((item) => renderIconButton(item, 'h-8 w-8', false, 'tablet'))}
            {renderDockAction('Modules', 'Browse all modules and customize pinned routes', Boxes, moduleActive, () => setModulesOpen(true), 'h-8 px-2', 'tablet')}
          </div>
        </div>

        <div className="relative z-[1] flex items-center justify-between gap-2 px-3 py-1.5 min-[769px]:hidden">
          <div className="sr-only">{renderInfoDisplay('hud-nav-info-display-mobile', '')}</div>
          {mobileDashboard && renderIconButton(mobileDashboard, 'h-11 w-11', true, 'mobile')}
          {mobileCoach && renderIconButton(mobileCoach, 'h-11 w-11', false, 'mobile')}
          {renderDockAction('Quick Add', 'Create a task, log a habit, start focus, or ask Coach', Plus, false, () => setQuickAddOpen(true), '!-mt-3 !h-12 !w-12 hud-octagon-sm !border-[var(--accent-strong)] !bg-[var(--accent-primary)] !text-[#F5F9FF] shadow-[0_0_16px_var(--accent-glow)]', 'mobile')}
          {mobileHabits && renderIconButton(mobileHabits, 'h-11 w-11', false, 'mobile')}
          {renderDockAction('Modules', 'Browse all modules', Boxes, moduleActive, () => setModulesOpen(true), 'h-11 w-11', 'mobile')}
        </div>
      </div>

      <Sheet
        open={modulesOpen}
        onClose={() => setModulesOpen(false)}
        title="Modules"
        maxWidthClass={mobileViewport ? undefined : 'w-[min(92vw,640px)]'}
      >
        {renderModuleGroups()}
      </Sheet>

      <Sheet
        open={quickAddOpen}
        onClose={() => {
          setQuickAddOpen(false);
          setHabitPickerOpen(false);
        }}
        title={habitPickerOpen ? 'Log Habit' : 'Quick Add'}
        side="bottom"
      >
        {habitPickerOpen ? (
          <div className="space-y-2">
            {scheduledHabits.length > 0 ? scheduledHabits.map((habit) => (
              <button key={habit.id} type="button" onClick={() => void logHabit(habit)} className="flex min-h-[48px] w-full items-center gap-3 border border-[var(--border-subtle)] bg-[var(--surface-scrim)] px-3 text-left text-sm text-[var(--ink-primary)]">
                <Check className="h-4 w-4 text-[var(--signal-emerald)]" />{habit.name}
              </button>
            )) : (
              <NavLink to="/habits" onClick={() => setQuickAddOpen(false)} className="flex min-h-[48px] items-center justify-center border border-[var(--border-subtle)] text-sm text-[var(--ink-primary)]">
                Open Habits
              </NavLink>
            )}
          </div>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2">
            <NavLink to="/planner" onClick={() => setQuickAddOpen(false)} className="flex min-h-[48px] items-center gap-2 border border-[var(--border-subtle)] bg-[var(--surface-scrim)] px-3 text-sm text-[var(--ink-primary)]"><Plus className="h-4 w-4 text-[var(--endfield-accent)]" />New Task</NavLink>
            <button type="button" onClick={() => setHabitPickerOpen(true)} className="flex min-h-[48px] items-center gap-2 border border-[var(--border-subtle)] bg-[var(--surface-scrim)] px-3 text-left text-sm text-[var(--ink-primary)]"><Repeat className="h-4 w-4 text-[var(--endfield-accent)]" />Log Habit</button>
            <NavLink to="/focus" onClick={() => setQuickAddOpen(false)} className="flex min-h-[48px] items-center gap-2 border border-[var(--border-subtle)] bg-[var(--surface-scrim)] px-3 text-sm text-[var(--ink-primary)]"><Timer className="h-4 w-4 text-[var(--endfield-accent)]" />Start Focus</NavLink>
            <NavLink to="/coach" onClick={() => setQuickAddOpen(false)} className="flex min-h-[48px] items-center gap-2 border border-[var(--border-subtle)] bg-[var(--surface-scrim)] px-3 text-sm text-[var(--ink-primary)]"><MessageSquare className="h-4 w-4 text-[var(--endfield-accent)]" />Ask Coach</NavLink>
          </div>
        )}
      </Sheet>
    </nav>
  );
};

/* -------------------------------------------------------------------------- */
/* Central Content Viewport — Compact Sharp Octagonal Display Plate           */
/* -------------------------------------------------------------------------- */
export const HudViewport: React.FC<{
  sectionLabel: string;
  routeKey?: string;
  direction?: -1 | 0 | 1;
  reducedMotion: boolean;
  enableScanline?: boolean;
  children: React.ReactNode;
}> = ({ sectionLabel, routeKey, direction = 0, reducedMotion, enableScanline = false, children }) => {
  const triggerKey = routeKey ?? sectionLabel;
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  useScrollRestoration(triggerKey, scrollContainerRef);

  return (
    <div className="hud-plate relative flex min-h-0 flex-1 flex-col">
      {/* Signature 45° chamfered octagonal cockpit silhouette — unified, zero filler stamps */}
      <div className="relative min-h-0 flex-1">
        <span aria-hidden="true" className="hud-plate-frame hud-octagon absolute" />
        <span aria-hidden="true" className="hud-plate-fill hud-octagon absolute" />
        <span aria-hidden="true" className="hud-plate-inset-line hud-octagon absolute" />
        <span aria-hidden="true" className="hud-plate-notch n-tl opacity-90" />
        <span aria-hidden="true" className="hud-plate-notch n-br opacity-90" />

        {/* Diegetic Pure-SVG Mecha Visor / Hangar Blueprint Underlay (silent on /breathing & minimal HUD) */}
        {routeKey !== '/breathing' && (
          <svg
            aria-hidden="true"
            viewBox="0 0 1440 820"
            preserveAspectRatio="none"
            className="vossan-mecha-visor-underlay hud-octagon pointer-events-none absolute inset-[2px] z-0 h-[calc(100%-4px)] w-[calc(100%-4px)]"
          >
            {/* Diagonal structural light-beam split & hangar drafting axes */}
            <line x1="920" y1="0" x2="1440" y2="520" stroke="var(--endfield-accent)" strokeWidth="1" strokeOpacity="0.11" />
            <line x1="968" y1="0" x2="1440" y2="472" stroke="var(--endfield-signal)" strokeWidth="1" strokeOpacity="0.10" />
            <line x1="0" y1="620" x2="260" y2="820" stroke="var(--endfield-accent)" strokeWidth="1" strokeOpacity="0.09" />

            {/* Corner technical concentric radar arcs */}
            <path d="M 1220 0 A 220 220 0 0 0 1440 220" fill="none" stroke="var(--endfield-accent)" strokeWidth="1" strokeOpacity="0.14" strokeDasharray="6 6" />
            <path d="M 1280 0 A 160 160 0 0 0 1440 160" fill="none" stroke="var(--endfield-signal)" strokeWidth="1.2" strokeOpacity="0.16" />
            <path d="M 0 640 A 180 180 0 0 1 180 820" fill="none" stroke="var(--endfield-accent)" strokeWidth="1" strokeOpacity="0.12" strokeDasharray="4 6" />

            {/* Left & Right Cockpit Pitch-Ladder Altitude Tick Rails */}
            {[140, 185, 230, 275, 320, 365, 410, 455, 500, 545, 590, 635, 680].map((y, idx) => {
              const isCenter = y === 410;
              const isMajor = idx % 3 === 0;
              const len = isCenter ? 14 : isMajor ? 9 : 5;
              const color = isCenter ? 'var(--endfield-signal)' : 'var(--endfield-accent)';
              const op = isCenter ? 0.55 : isMajor ? 0.28 : 0.16;
              return (
                <g key={y} stroke={color} strokeWidth={isCenter ? '1.5' : '1'} strokeOpacity={op}>
                  <line x1="8" y1={y} x2={8 + len} y2={y} />
                  <line x1={1432 - len} y1={y} x2="1432" y2={y} />
                </g>
              );
            })}

            {/* Precision Corner Registration Crosshairs (+) */}
            <g stroke="var(--endfield-accent)" strokeWidth="1" strokeOpacity="0.32">
              <line x1="28" y1="36" x2="38" y2="36" />
              <line x1="33" y1="31" x2="33" y2="41" />
              <line x1="1402" y1="784" x2="1412" y2="784" />
              <line x1="1407" y1="779" x2="1407" y2="789" />
            </g>
            <g stroke="var(--endfield-signal)" strokeWidth="1" strokeOpacity="0.38">
              <line x1="1402" y1="36" x2="1412" y2="36" />
              <line x1="1407" y1="31" x2="1407" y2="41" />
              <line x1="28" y1="784" x2="38" y2="784" />
              <line x1="33" y1="779" x2="33" y2="789" />
            </g>
          </svg>
        )}

        {/* Route-engage 2px glowing cryo-cyan horizontal optical scanline (380ms) */}
        {enableScanline && !reducedMotion && (
          <span
            aria-hidden="true"
            className="hud-octagon pointer-events-none absolute inset-[2px] z-30 overflow-hidden"
            style={{ '--hud-cut': 'var(--hud-plate-cut)' } as React.CSSProperties}
          >
            <span key={`scan-${triggerKey}`} className="mecha-route-scanline" />
          </span>
        )}

        {/* Content layer with generous viewport headroom (keep scrollContainerRef mounted across route changes) */}
        <div className="absolute inset-0 z-[1] px-1.5 py-1 sm:px-2.5 sm:py-1.5">
          <div
            ref={scrollContainerRef}
            data-testid="hud-viewport-scroll"
            className="hud-plate-content hud-workspace flex h-full min-h-0 flex-col"
          >
            <motion.div
              key={reducedMotion ? 'static' : `reveal-${triggerKey}`}
              data-route-direction={direction}
              initial={reducedMotion ? false : { opacity: 0, x: direction * 14 }}
              animate={{ opacity: 1, x: 0 }}
              transition={reducedMotion ? { duration: 0 } : { duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="flex min-h-full flex-1 flex-col"
            >
              {children}
            </motion.div>
          </div>
        </div>
      </div>
    </div>
  );
};
