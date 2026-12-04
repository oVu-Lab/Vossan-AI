import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { NavLink } from 'react-router-dom';
import {
  isHudRouteActive,
  resolveHudInfoDisplay,
  splitClustersIntoWings,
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
/* Compact Header Telemetry Readout — real client-side UI state only          */
/* -------------------------------------------------------------------------- */
export interface HudTelemetryState {
  online: boolean;
  theme: 'dark' | 'light';
  soundEnabled: boolean;
}

export const HudTelemetryReadout: React.FC<HudTelemetryState> = ({
  online,
  theme,
  soundEnabled,
}) => {
  const rows = useMemo(
    () => [
      {
        key: 'link',
        label: 'LINK',
        value: online ? 'ONLINE' : 'LOCAL',
        color: online ? 'var(--signal-emerald)' : 'var(--state-warning)',
      },
      {
        key: 'render',
        label: 'MODE',
        value: theme === 'dark' ? 'DARK' : 'LIGHT',
        color: 'var(--accent-primary)',
      },
      {
        key: 'audio',
        label: 'SFX',
        value: soundEnabled ? 'ON' : 'OFF',
        color: soundEnabled ? 'var(--accent-primary)' : 'var(--ink-muted)',
      },
    ],
    [online, theme, soundEnabled],
  );

  return (
    <div
      className="hidden xl:flex items-center gap-2.5 px-2 py-0.5 border-r border-[var(--border-subtle)] mr-0.5"
      aria-label="Interface state"
    >
      {rows.map((row) => (
        <span key={row.key} className="flex items-center gap-1 whitespace-nowrap font-mono text-[9px] tracking-[0.12em] uppercase">
          <span className="text-[var(--ink-muted)]">{row.label}</span>
          <span className="font-semibold" style={{ color: row.color }}>
            {row.value}
          </span>
        </span>
      ))}
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* Roving Arrow-Key Focus Helper for Icon Hardware Switches                   */
/* -------------------------------------------------------------------------- */
function moveIconDockFocus(current: HTMLElement, arrow: 'left' | 'right' | 'up' | 'down') {
  const container = current.closest('[data-console-rail]');
  const keys = Array.from(container?.querySelectorAll<HTMLElement>('.hud-icon-key') ?? []);
  if (keys.length < 2) return;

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

  if (arrow === 'left' || arrow === 'right') {
    const row = orderedRows[rowIndex][1]
      .slice()
      .sort((a, b) => a.getBoundingClientRect().x - b.getBoundingClientRect().x);
    const index = row.indexOf(current);
    const step = arrow === 'right' ? 1 : row.length - 1;
    row[(index + step) % row.length]?.focus();
    return;
  }

  const targetRow = orderedRows[arrow === 'down' ? rowIndex + 1 : rowIndex - 1];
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
}> = ({ clusters, pathname, reducedMotion, operatorSlot, onHeightChange }) => {
  const dockRef = useRef<HTMLElement>(null);
  const activeRef = useRef<HTMLAnchorElement>(null);
  const heightRef = useRef(0);
  const [hoveredTo, setHoveredTo] = useState<string | null>(null);
  const [focusedTo, setFocusedTo] = useState<string | null>(null);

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

  // Clear hover preview cleanly when route changes so active state shows crisply
  useEffect(() => {
    setHoveredTo(null);
  }, [pathname]);

  const flatItems = useMemo(
    () =>
      clusters.flatMap((cluster) =>
        cluster.items.map((item) => ({ ...item, groupLabel: cluster.label })),
      ),
    [clusters],
  );

  const wings = useMemo(() => splitClustersIntoWings(clusters), [clusters]);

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

  // Scroll active icon into view on narrow mobile strip
  useEffect(() => {
    const active = activeRef.current;
    if (!active) return;
    const strip = active.closest('.hud-console-strip');
    if (!strip) return;
    active.scrollIntoView({
      inline: 'center',
      block: 'nearest',
      behavior: reducedMotion ? 'auto' : 'smooth',
    });
  }, [pathname, reducedMotion]);

  const handleRailKeyDown = useCallback((event: React.KeyboardEvent<HTMLDivElement>) => {
    const arrows = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' } as const;
    const direction = arrows[event.key as keyof typeof arrows];
    if (!direction) return;
    const target = event.target as HTMLElement;
    if (!target.classList.contains('hud-icon-key')) return;
    event.preventDefault();
    moveIconDockFocus(target, direction);
  }, []);

  const renderIconButton = (
    item: HudNavNode & { groupLabel: string },
    sizeClass: string,
    attachActiveRef = false,
  ) => {
    const Icon = item.icon;
    const isActive = isHudRouteActive(pathname, item.to);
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
        data-testid={`hud-dock-key${isActive ? '-active' : ''}`}
        onPointerEnter={() => setHoveredTo(item.to)}
        onPointerLeave={() => setHoveredTo((prev) => (prev === item.to ? null : prev))}
        onFocus={() => setFocusedTo(item.to)}
        onBlur={() => setFocusedTo((prev) => (prev === item.to ? null : prev))}
        className={`hud-icon-key hud-octagon-sm ${sizeClass} shrink-0`}
      >
        <Icon aria-hidden="true" className="h-[14px] w-[14px] shrink-0" />
        <span className="sr-only">{item.label}</span>
        {isActive && <span aria-hidden="true" className="hud-icon-key-pip" />}
      </NavLink>
    );
  };

  const infoSwapKey = `${displayState.mode}:${displayState.label}`;

  return (
    <nav
      ref={dockRef}
      aria-label="Section navigation dock"
      data-testid="hud-command-dock"
      onPointerLeave={() => setHoveredTo(null)}
      className="fixed bottom-2 sm:bottom-3 inset-x-0 z-30 flex justify-center px-2 sm:px-4 pointer-events-none pb-[env(safe-area-inset-bottom)]"
    >
      <div
        data-console-rail=""
        onKeyDown={handleRailKeyDown}
        className="hud-console-shell pointer-events-auto relative w-full max-w-[372px] sm:max-w-[660px] lg:w-auto lg:max-w-[880px]"
      >
        {/* Sharp chamfered outer frame + recessed chassis fill */}
        <div aria-hidden="true" className="hud-console-frame hud-octagon-md" />
        <div aria-hidden="true" className="hud-console-fill hud-octagon-md" />

        {/* DESKTOP LAYOUT (>= lg): [ Left Wing ] [ CENTRAL INFO DISPLAY ] [ Right Wing ] */}
        <div className="relative z-[1] hidden lg:flex items-center gap-3 px-4 py-2">
          {operatorSlot && (
            <div className="shrink-0 pr-2 border-r border-[var(--border-subtle)]">
              {operatorSlot}
            </div>
          )}

          {/* Left Icon Bank (2 balanced compact rows) */}
          <div className="flex flex-col items-end gap-1" role="group" aria-label="Primary sections">
            {wings.leftRows.map((row, rowIdx) => (
              <div key={`left-row-${rowIdx}`} className="flex items-center gap-1">
                {row.map((item) => renderIconButton(item, 'h-[28px] w-[30px]'))}
              </div>
            ))}
          </div>

          {/* Central HUD Navigation Information Display */}
          <div
            data-testid="hud-nav-info-display"
            data-mode={displayState.mode}
            aria-live="polite"
            aria-atomic="true"
            className="hud-info-display hud-octagon-sm w-[212px] h-[60px] shrink-0 px-3 py-1.5 flex flex-col justify-center items-center text-center"
          >
            {/* Precision top/bottom micro-accent brackets */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-0 left-6 right-6 h-[1.5px] bg-[var(--accent-primary)] opacity-70"
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute bottom-0 left-10 right-10 h-[1px] bg-[var(--accent-primary)] opacity-40"
            />
            <div
              key={infoSwapKey}
              className={`min-w-0 w-full ${reducedMotion ? '' : 'hud-info-text-swap'}`}
            >
              <div className="flex items-center justify-center gap-1.5 font-mono text-[8.5px] uppercase tracking-[0.16em] text-[var(--ink-muted)]">
                <span className="truncate">{displayState.groupLabel}</span>
                <span aria-hidden="true" className="text-[var(--border-strong)]">·</span>
                <span
                  className={
                    displayState.mode === 'hover' || displayState.mode === 'focus'
                      ? 'text-[var(--accent-strong)] dark:text-[var(--accent-primary)] font-semibold'
                      : 'text-[var(--ink-muted)]'
                  }
                >
                  {displayState.mode === 'hover' || displayState.mode === 'focus' ? 'TARGET' : 'ACTIVE'}
                </span>
              </div>
              <p className="font-display text-[12px] font-bold tracking-[0.06em] uppercase text-[var(--ink-primary)] truncate mt-0.5 leading-tight">
                {displayState.label}
              </p>
              {displayState.description && (
                <p className="text-[10px] text-[var(--ink-secondary)] truncate mt-0.5 leading-tight">
                  {displayState.description}
                </p>
              )}
            </div>
          </div>

          {/* Right Icon Bank (2 balanced compact rows) */}
          <div className="flex flex-col items-start gap-1" role="group" aria-label="Workspace and review sections">
            {wings.rightRows.map((row, rowIdx) => (
              <div key={`right-row-${rowIdx}`} className="flex items-center gap-1">
                {row.map((item) => renderIconButton(item, 'h-[28px] w-[30px]'))}
              </div>
            ))}
          </div>
        </div>

        {/* TABLET LAYOUT (sm to < lg): Central HUD Readout above symmetric 2-row icon array (no horizontal scroll) */}
        <div className="relative z-[1] hidden sm:flex lg:hidden flex-col items-center gap-1.5 px-3.5 py-2">
          <div className="flex items-center justify-between gap-2 w-full">
            {operatorSlot && <div className="shrink-0">{operatorSlot}</div>}
            <div
              data-testid="hud-nav-info-display-tablet"
              data-mode={displayState.mode}
              aria-live="polite"
              aria-atomic="true"
              className="hud-info-display hud-octagon-sm flex-1 max-w-[340px] mx-auto px-3 py-1 flex items-center justify-center gap-2 text-center min-h-[28px]"
            >
              <div
                key={`tab-${infoSwapKey}`}
                className={`flex items-center justify-center gap-2 min-w-0 ${reducedMotion ? '' : 'hud-info-text-swap'}`}
              >
                <span className="font-display text-[11px] font-bold tracking-[0.06em] uppercase text-[var(--ink-primary)] whitespace-nowrap">
                  {displayState.label}
                </span>
                {displayState.description && (
                  <>
                    <span aria-hidden="true" className="text-[var(--border-strong)] text-[10px]">·</span>
                    <span className="text-[10px] text-[var(--ink-secondary)] truncate">
                      {displayState.description}
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-col items-center gap-1 w-full">
            <div className="flex items-center justify-center gap-1 flex-nowrap">
              {flatItems.slice(0, Math.ceil(flatItems.length / 2)).map((item) =>
                renderIconButton(item, 'h-[30px] w-[34px]'),
              )}
            </div>
            <div className="flex items-center justify-center gap-1 flex-nowrap">
              {flatItems.slice(Math.ceil(flatItems.length / 2)).map((item) =>
                renderIconButton(item, 'h-[30px] w-[34px]'),
              )}
            </div>
          </div>
        </div>

        {/* MOBILE LAYOUT (< sm): Compact Active Section Readout + Touch Icon Strip */}
        <div className="relative z-[1] flex sm:hidden flex-col gap-1.5 px-2.5 py-1.5">
          <div
            data-testid="hud-nav-info-display-mobile"
            data-mode={displayState.mode}
            aria-live="polite"
            aria-atomic="true"
            className="hud-info-display hud-octagon-sm px-2.5 py-1 flex items-center justify-between gap-2 min-h-[24px]"
          >
            <span className="font-mono text-[8.5px] uppercase tracking-[0.14em] text-[var(--ink-muted)] shrink-0">
              {displayState.groupLabel}
            </span>
            <span
              key={`mob-${infoSwapKey}`}
              className={`font-display text-[10.5px] font-bold tracking-[0.06em] uppercase text-[var(--ink-primary)] truncate ${
                reducedMotion ? '' : 'hud-info-text-swap'
              }`}
            >
              {displayState.label}
            </span>
          </div>

          <div className="hud-console-strip flex items-center gap-1 overflow-x-auto overscroll-x-contain pb-0.5">
            {flatItems.map((item) => renderIconButton(item, 'h-[36px] w-[36px]', true))}
          </div>
        </div>
      </div>
    </nav>
  );
};

/* -------------------------------------------------------------------------- */
/* Central Content Viewport — Compact Sharp Octagonal Display Plate           */
/* -------------------------------------------------------------------------- */
export const HudViewport: React.FC<{
  sectionLabel: string;
  reducedMotion: boolean;
  children: React.ReactNode;
}> = ({ sectionLabel, reducedMotion, children }) => {
  const [revealKey, setRevealKey] = useState(0);
  useEffect(() => setRevealKey((value) => value + 1), [sectionLabel]);

  return (
    <div className="hud-plate relative flex min-h-0 flex-1 flex-col">
      {/* Compact top technical edge rail aligned strictly to the chamfered top edge */}
      <div className="flex shrink-0 items-center gap-2.5 px-[var(--hud-plate-cut)] pb-1">
        <span className="h-[1px] w-4 bg-[var(--accent-primary)] opacity-65" aria-hidden="true" />
        <span
          key={revealKey}
          className={`font-mono text-[9.5px] font-semibold tracking-[0.18em] uppercase text-[var(--accent-strong)] dark:text-[var(--accent-primary)] whitespace-nowrap ${
            reducedMotion ? '' : 'cal-core-text-crossfade'
          }`}
        >
          {sectionLabel}
        </span>
        <span aria-hidden="true" className="h-[1px] flex-1 bg-[var(--border-subtle)] opacity-75" />
        <span className="h-[3px] w-[3px] bg-[var(--accent-primary)] opacity-75" aria-hidden="true" />
      </div>

      {/* Sharp polygonal display frame with unmistakable 45° corner cuts */}
      <div className="relative min-h-0 flex-1">
        {/* Subtle outer offset technical frame */}
        <span aria-hidden="true" className="hud-plate-halo hud-octagon absolute" />
        <span aria-hidden="true" className="hud-plate-halo-inner hud-octagon absolute" />

        {/* Primary razor-thin outer border + dark translucent interior + inset hairline */}
        <span aria-hidden="true" className="hud-plate-frame hud-octagon absolute" />
        <span aria-hidden="true" className="hud-plate-fill hud-octagon absolute" />
        <span aria-hidden="true" className="hud-plate-inset-line hud-octagon absolute" />

        {/* Illuminated diagonal cut accents + corner registration nodes */}
        <span aria-hidden="true" className="hud-plate-notch n-tl" />
        <span aria-hidden="true" className="hud-plate-notch n-tr" />
        <span aria-hidden="true" className="hud-plate-notch n-bl" />
        <span aria-hidden="true" className="hud-plate-notch n-br" />
        <span aria-hidden="true" className="hud-plate-node left-[10px] top-[5px]" />
        <span aria-hidden="true" className="hud-plate-node right-[10px] top-[5px]" />
        <span aria-hidden="true" className="hud-plate-node left-[10px] bottom-[5px]" />
        <span aria-hidden="true" className="hud-plate-node right-[10px] bottom-[5px]" />

        {/* Scrollable content layer inside the display plate */}
        <div className="absolute inset-0 z-[1] px-2 py-1 sm:px-3 sm:py-1.5">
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
