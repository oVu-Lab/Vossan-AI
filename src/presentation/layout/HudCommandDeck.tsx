import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { NavLink } from 'react-router-dom';
import { Boxes, Check, LayoutDashboard, MessageSquare, Pin, PinOff, Plus, Repeat, Timer } from 'lucide-react';
import { motion } from 'motion/react';
import type { Habit } from '../../domain/types';
import { isHabitScheduledOnDate } from '../../domain/habits';
import { Sheet } from '../design-system/Sheet';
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
          setHoveredTo(item.to);
          startTooltip(item.to);
        }}
        onPointerLeave={() => {
          setHoveredTo((prev) => (prev === item.to ? null : prev));
          clearTooltip(item.to);
        }}
        onFocus={() => {
          setFocusedTo(item.to);
          startTooltip(item.to);
        }}
        onBlur={() => {
          setFocusedTo((prev) => (prev === item.to ? null : prev));
          clearTooltip(item.to);
        }}
        className={`hud-icon-key hud-octagon-sm ${sizeClass} relative shrink-0`}
      >
        <Icon aria-hidden="true" className="h-[14px] w-[14px] shrink-0" />
        <span className="sr-only">{item.label}</span>
        {showTooltip && (
          <span id={tooltipId} role="tooltip" className="pointer-events-none absolute bottom-[calc(100%+8px)] left-1/2 z-50 hidden w-48 -translate-x-1/2 flex-col gap-0.5 border border-[var(--border-strong)] bg-[var(--surface-scrim)] p-2 text-left shadow-[var(--shadow-elevated)] lg:flex">
            <span className="text-xs font-semibold text-[var(--ink-primary)]">{item.label}</span>
            <span className="text-xs text-[var(--ink-secondary)]">{item.description}</span>
          </span>
        )}
        {isActive && (
          <>
            <span aria-hidden="true" className="hud-icon-key-beacon" />
            <motion.span
              layoutId={`hud-active-under-glow-${layoutGroup}`}
              transition={reducedMotion ? { duration: 0 } : { duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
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
      onPointerEnter={() => startTooltip(label)}
      onPointerLeave={() => clearTooltip(label)}
      onFocus={() => startTooltip(label)}
      onBlur={() => clearTooltip(label)}
      className={`hud-icon-key hud-octagon-sm relative flex shrink-0 items-center justify-center gap-1.5 ${className}`}
    >
      <Icon aria-hidden="true" className="h-4 w-4 shrink-0" />
      {label !== 'Quick Add' && <span className="sr-only">{label}</span>}
      {label === 'Modules' && <span className="hidden text-xs font-medium lg:inline">{label}</span>}
      {label === 'Quick Add' && <span className="sr-only">{label}</span>}
      {tooltipTo === label && (
        <span role="tooltip" className="pointer-events-none absolute bottom-[calc(100%+8px)] left-1/2 z-50 hidden w-48 -translate-x-1/2 flex-col gap-0.5 border border-[var(--border-strong)] bg-[var(--surface-scrim)] p-2 text-left shadow-[var(--shadow-elevated)] lg:flex">
          <span className="text-xs font-semibold text-[var(--ink-primary)]">{label}</span>
          <span className="text-xs text-[var(--ink-secondary)]">{description}</span>
        </span>
      )}
      {active && <motion.span layoutId={`hud-active-under-glow-${layoutGroup}`} transition={reducedMotion ? { duration: 0 } : { duration: 0.2, ease: [0.16, 1, 0.3, 1] }} aria-hidden="true" className="hud-icon-key-pip" />}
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
                  <NavLink to={item.to} onClick={() => setModulesOpen(false)} className="flex min-h-[44px] min-w-0 flex-1 items-center gap-2.5 p-2 text-left">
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
                      pinned ? 'text-[var(--accent-primary)]' : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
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
      <span key={infoSwapKey} className={`flex max-w-full min-w-0 items-center gap-1.5 font-display text-[13px] font-bold leading-tight uppercase text-[var(--ink-primary)] ${reducedMotion ? '' : 'hud-info-text-swap'}`}>
        <span
          aria-hidden="true"
          className="h-[5px] w-[5px] rounded-full shrink-0"
          style={{
            backgroundColor: isPreviewMode ? 'var(--accent-primary)' : 'var(--signal-emerald)',
            boxShadow: isPreviewMode ? '0 0 6px var(--accent-primary)' : '0 0 6px var(--signal-emerald)',
          }}
        />
        {DisplayIcon && <DisplayIcon aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" />}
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
        setHoveredTo(null);
        setTooltipTo(null);
        if (tooltipTimerRef.current !== null) window.clearTimeout(tooltipTimerRef.current);
        tooltipTimerRef.current = null;
      }}
      className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex justify-center px-2 pb-[env(safe-area-inset-bottom)] sm:px-4"
    >
      <div
        data-console-rail=""
        onKeyDown={handleRailKeyDown}
        className="hud-console-shell pointer-events-auto relative w-full max-w-[500px] md:max-w-[760px] lg:w-auto lg:max-w-[940px]"
      >
        {/* Protruding machined wing stabilizer blades (desktop avionics silhouette) */}
        <span aria-hidden="true" className="hud-dock-wing-left hidden lg:block" />
        <span aria-hidden="true" className="hud-dock-wing-right hidden lg:block" />

        <div aria-hidden="true" className="hud-console-frame hud-octagon-md" />
        <div aria-hidden="true" className="hud-console-fill hud-octagon-md" />

        {/* Bright machined titanium-cobalt top catchlight ridge */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-[1.5px] left-5 right-5 z-[2] h-[1.5px]"
          style={{
            background: 'linear-gradient(90deg, transparent 0%, rgba(140, 197, 255, 0.72) 18%, rgba(46, 139, 255, 0.85) 50%, rgba(140, 197, 255, 0.72) 82%, transparent 100%)',
          }}
        />

        <div className="relative z-[1] hidden items-center justify-center gap-2 px-3.5 py-1 lg:flex">
          {operatorSlot && (
            <div className="shrink-0 pr-2 border-r border-[var(--border-subtle)]">
              {operatorSlot}
            </div>
          )}
          <div role="group" aria-label="Primary dock modules" className="flex items-center gap-1.5">
            {desktopItems.map((item) => renderIconButton(item, 'h-7 w-7', true, 'desktop'))}
          </div>
          {renderInfoDisplay('hud-nav-info-display', 'h-[48px] w-[212px] shrink-0 px-3 py-1 justify-center gap-0.5')}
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
            <NavLink to="/planner" onClick={() => setQuickAddOpen(false)} className="flex min-h-[48px] items-center gap-2 border border-[var(--border-subtle)] bg-[var(--surface-scrim)] px-3 text-sm text-[var(--ink-primary)]"><Plus className="h-4 w-4 text-[var(--accent-primary)]" />New Task</NavLink>
            <button type="button" onClick={() => setHabitPickerOpen(true)} className="flex min-h-[48px] items-center gap-2 border border-[var(--border-subtle)] bg-[var(--surface-scrim)] px-3 text-left text-sm text-[var(--ink-primary)]"><Repeat className="h-4 w-4 text-[var(--accent-primary)]" />Log Habit</button>
            <NavLink to="/focus" onClick={() => setQuickAddOpen(false)} className="flex min-h-[48px] items-center gap-2 border border-[var(--border-subtle)] bg-[var(--surface-scrim)] px-3 text-sm text-[var(--ink-primary)]"><Timer className="h-4 w-4 text-[var(--accent-primary)]" />Start Focus</NavLink>
            <NavLink to="/coach" onClick={() => setQuickAddOpen(false)} className="flex min-h-[48px] items-center gap-2 border border-[var(--border-subtle)] bg-[var(--surface-scrim)] px-3 text-sm text-[var(--ink-primary)]"><MessageSquare className="h-4 w-4 text-[var(--accent-primary)]" />Ask Coach</NavLink>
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
  reducedMotion: boolean;
  enableScanline?: boolean;
  children: React.ReactNode;
}> = ({ sectionLabel, routeKey, reducedMotion, enableScanline = false, children }) => {
  const [revealKey, setRevealKey] = useState(0);
  const triggerKey = routeKey ?? sectionLabel;
  useEffect(() => setRevealKey((value) => value + 1), [triggerKey]);

  return (
    <div className="hud-plate relative flex min-h-0 flex-1 flex-col">
      {/* Clean chamfered workspace vessel */}
      <div className="relative min-h-0 flex-1">
        <span aria-hidden="true" className="hud-plate-frame hud-octagon absolute" />
        <span aria-hidden="true" className="hud-plate-fill hud-octagon absolute" />
        <span aria-hidden="true" className="hud-plate-inset-line hud-octagon absolute" />

        {/* Crisp titanium corner accents on top-left and bottom-right diagonals */}
        <span aria-hidden="true" className="hud-plate-notch n-tl opacity-90" />
        <span aria-hidden="true" className="hud-plate-notch n-br opacity-90" />

        {/* Subtle outer bezel coordinate stamps aligned inside the top frame rail */}
        <span
          aria-hidden="true"
          className="pointer-events-none hidden lg:inline-flex items-center gap-1.5 absolute top-[2px] left-7 z-[2] font-mono text-[8.5px] font-semibold uppercase tracking-[0.16em] text-[var(--ink-secondary)] opacity-45 select-none"
        >
          <span className="h-2 w-[1px] bg-[var(--border-strong)]" />
          <span>SEC // VOSSAN-OS</span>
          <span className="h-2 w-[1px] bg-[var(--border-strong)]" />
        </span>
        <span
          aria-hidden="true"
          className="pointer-events-none hidden lg:inline-flex items-center gap-1.5 absolute top-[2px] right-7 z-[2] font-mono text-[8.5px] font-semibold uppercase tracking-[0.16em] text-[var(--ink-secondary)] opacity-45 select-none"
        >
          <span className="h-2 w-[1px] bg-[var(--border-strong)]" />
          <span>MEM: LOCAL</span>
          <span className="h-2 w-[1px] bg-[var(--border-strong)]" />
        </span>

        {/* Route-engage 2px glowing cryo-cyan horizontal optical scanline (380ms) */}
        {enableScanline && !reducedMotion && revealKey > 0 && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-30 overflow-hidden hud-octagon"
          >
            <span key={`scan-${revealKey}`} className="mecha-route-scanline" />
          </span>
        )}

        {/* Scrollable content layer inside the display plate */}
        <div className="absolute inset-0 z-[1] px-1.5 py-1 sm:px-2 sm:py-1 lg:pt-3">
          <div
            className={`hud-plate-content hud-workspace ${
              reducedMotion ? '' : 'hud-plate-content-engage'
            } flex h-full min-h-0 flex-col`}
            key={`content-${revealKey}`}
          >
            {children}
          </div>
        </div>
      </div>
    </div>
  );
};
