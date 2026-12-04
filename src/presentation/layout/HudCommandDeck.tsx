import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { NavLink } from 'react-router-dom';
import { motion } from 'motion/react';
import { MOTION_TRANSITIONS } from '../design-system/motion';

/* -------------------------------------------------------------------------- */
/* Types                                                                       */
/* -------------------------------------------------------------------------- */
export interface HudNavNode {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

export interface HudNavCluster {
  label: string;
  items: HudNavNode[];
}

const isActiveRoute = (pathname: string, to: string) =>
  to === '/' ? pathname === '/' : pathname.startsWith(to);

/* -------------------------------------------------------------------------- */
/* Decorative Tick Rail — pure geometry, conveys no operational data           */
/* -------------------------------------------------------------------------- */
export const HudTickRail: React.FC<{
  ticks?: number;
  className?: string;
  color?: string;
}> = ({ ticks = 18, className = '', color = 'var(--border-strong)' }) => (
  <span
    aria-hidden="true"
    className={`inline-flex items-end gap-[2px] ${className}`}
  >
    {Array.from({ length: ticks }).map((_, index) => (
      <span
        key={index}
        className="w-[2px] bg-current"
        style={{
          color,
          height: index % 5 === 0 ? 9 : index % 3 === 0 ? 6 : 3,
          opacity: index % 5 === 0 ? 0.55 : 0.3,
        }}
      />
    ))}
  </span>
);

/* -------------------------------------------------------------------------- */
/* Resolved Appearance — reads the applied theme class instead of assuming it   */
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
/* Header Telemetry Cluster — reports only real client-side UI state           */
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
        pulse: false,
      },
      {
        key: 'render',
        label: 'RENDER',
        value: theme === 'dark' ? 'ABYSS' : 'BLUEPRINT',
        color: 'var(--accent-primary)',
        pulse: false,
      },
      {
        key: 'audio',
        label: 'AUDIO',
        value: soundEnabled ? 'ARMED' : 'MUTED',
        color: soundEnabled ? 'var(--accent-primary)' : 'var(--ink-muted)',
        pulse: false,
      },
    ],
    [online, theme, soundEnabled],
  );

  return (
    <div
      className="hidden xl:flex items-center gap-3 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-subtle)]/60 px-3 py-1.5"
      aria-label="Interface state"
    >
      {rows.map((row) => (
        <span key={row.key} className="flex items-center gap-1.5 whitespace-nowrap">
          <span
            aria-hidden="true"
            className={`w-[5px] h-[5px] ${row.pulse ? 'hud-telemetry-pulse' : ''}`}
            style={{ backgroundColor: row.color }}
          />
          <span className="font-mono text-[9px] tracking-[0.16em] uppercase text-[var(--ink-muted)]">
            {row.label}
          </span>
          <span
            className="font-mono text-[9px] tracking-[0.12em] uppercase font-semibold"
            style={{ color: row.color }}
          >
            {row.value}
          </span>
        </span>
      ))}
      <HudTickRail ticks={10} className="opacity-70" />
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* -------------------------------------------------------------------------- */
/* Bottom Command Console                                                      */
/*                                                                            */
/* The console is sized from the width it actually has. The fewest bands      */
/* (rows of keys) that still leave every label readable wins, so the deck     */
/* never eats more of the viewport than it must. Bands are balanced by item   */
/* count so the deck reads as two even surfaces, every key shares one pitch, */
/* and any leftover bay is drawn as an explicit unpopulated slot rather than */
/* being smeared into uneven button widths. Compact screens switch to        */
/* per-group horizontal strips instead of unreadable keys.                   */
/* -------------------------------------------------------------------------- */

/** Narrowest a key may get while its label still wraps to two readable lines. */
const KEY_MIN_WIDTH = 82;
/** Width at which every label can sit on a single line. */
const KEY_SINGLE_LINE_WIDTH = 104;
/** Fixed key width used by the compact scrolling strips. */
const STRIP_KEY_WIDTH = 96;
/** Widest a key needs to be; past this the console is only padding itself. */
const KEY_MAX_WIDTH = 190;
/** Horizontal gap between neighbouring keys. */
const KEY_GAP = 6;
/** Width reserved for the band designation strip. */
const BAND_LABEL_WIDTH = 72;
/** Rail width below which the console becomes horizontal scrolling strips. */
const STRIP_MODE_WIDTH = 1024;
/** Rail width at or above which the band designation strip is drawn. */
const BAND_LABEL_MIN_WIDTH = 1280;

/**
 * Roving arrow-key navigation for the console. Keys are arranged by geometry
 * rather than by DOM order, so rows are recovered from their vertical positions
 * and each arrow moves to the nearest key in that direction. This mirrors how a
 * physical control deck behaves and keeps every Section reachable by keyboard
 * without tabbing through all of them.
 */
function moveConsoleFocus(current: HTMLElement, arrow: 'left' | 'right' | 'up' | 'down') {
  const keys = Array.from(
    current.closest('[data-console-rail]')?.querySelectorAll<HTMLElement>('.hud-key') ?? [],
  );
  const from = current.getBoundingClientRect();
  if (keys.length < 2) return;

  // Keys are positioned by geometry, so rows are recovered from their vertical
  // centres and each arrow moves inside that row or to the row above/below.
  const rowOf = (element: HTMLElement) => {
    const box = element.getBoundingClientRect();
    return Math.round((box.y + box.height / 2) / 10) * 10;
  };
  const rows = new Map<number, HTMLElement[]>();
  for (const key of keys) {
    const bucket = rows.get(rowOf(key)) ?? [];
    bucket.push(key);
    rows.set(rowOf(key), bucket);
  }
  const orderedRows = [...rows.entries()].sort((a, b) => a[0] - b[0]);
  const currentRow = rowOf(current);
  const rowIndex = orderedRows.findIndex(([y]) => y === currentRow);
  if (rowIndex === -1) return;

  const centre = from.x + from.width / 2;
  const nearestByColumn = (members: HTMLElement[]) =>
    members
      .slice()
      .sort((a, b) => {
        const boxA = a.getBoundingClientRect();
        const boxB = b.getBoundingClientRect();
        const da = Math.abs(boxA.x + boxA.width / 2 - centre);
        const db = Math.abs(boxB.x + boxB.width / 2 - centre);
        return da - db;
      })[0];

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
  nearestByColumn(targetRow[1])?.focus();
}
/** Deepest the console may stack before it scrolls its own axis. */
const MAX_BANDS = 5;

/**
 * Split the navigation groups into `bandCount` bands whose item totals are as
 * even as possible. Exhaustive search is affordable here (a handful of groups)
 * and gives a far tidier deck than greedy packing, which leaves one band much
 * heavier than the other. Authored group order is preserved inside each band.
 */
function partitionBands(clusters: HudNavCluster[], bandCount: number): HudNavCluster[][] {
  if (clusters.length === 0) return Array.from({ length: bandCount }, () => []);
  if (bandCount >= clusters.length) {
    return Array.from({ length: bandCount }, (_, index) => (clusters[index] ? [clusters[index]] : []));
  }

  let best: number[] | null = null;
  let bestScore = Infinity;

  const totals = new Array(bandCount).fill(0);
  const assignment = new Array(clusters.length).fill(0);

  const score = () => {
    const max = Math.max(...totals);
    const min = Math.min(...totals);
    // Primary: keep the tallest band short. Secondary: keep the bands even.
    return max * 100 + (max - min);
  };

  const search = (index: number) => {
    if (index === clusters.length) {
      const value = score();
      if (value < bestScore) {
        bestScore = value;
        best = [...assignment];
      }
      return;
    }
    // Symmetry break: never open a new band before the previous one is used.
    const highestUsed = index === 0 ? 0 : Math.max(...assignment.slice(0, index)) + 1;
    for (let band = 0; band < Math.min(bandCount, highestUsed + 1); band += 1) {
      assignment[index] = band;
      totals[band] += clusters[index].items.length;
      search(index + 1);
      totals[band] -= clusters[index].items.length;
      assignment[index] = 0;
    }
  };

  search(0);

  const bands: HudNavCluster[][] = Array.from({ length: bandCount }, () => []);
  (best ?? assignment).forEach((band, index) => {
    bands[band].push(clusters[index]);
  });
  return bands;
}

function useConsoleMetrics(railWidth: number, clusters: HudNavCluster[]) {
  return useMemo(() => {
    const available = railWidth > 0 ? railWidth : 1200;
    const totalKeys = clusters.reduce((sum, group) => sum + group.items.length, 0);
    const stripMode = available < STRIP_MODE_WIDTH;

    if (stripMode) {
      // Compact screens still group into bands, but each band is a horizontally
      // scrolling strip at a readable key width. Phones get one continuous
      // strip; tablets get two so the console stays roughly two keys tall.
      const stripBands = available < 640 ? 1 : 2;
      return {
        bands: partitionBands(clusters, stripBands),
        showBandLabel: false,
        stripMode: true,
        keyWidth: STRIP_KEY_WIDTH,
        singleLine: false,
        bandColumns: 0,
        totalKeys,
      };
    }

    const showBandLabel = available >= BAND_LABEL_MIN_WIDTH;
    const usable = Math.max(240, available - (showBandLabel ? BAND_LABEL_WIDTH : 0) - 16);

    /** Columns the tallest band needs (one cell per key) and the pitch that gives. */
    const measure = (bandCount: number) => {
      const bands = partitionBands(clusters, bandCount);
      const columns = Math.max(1, ...bands.map((band) => band.reduce((sum, group) => sum + group.items.length, 0)));
      const dividers = Math.max(0, ...bands.map((band) => Math.max(0, band.length - 1)));
      const keyWidth = (usable - (columns - 1) * KEY_GAP - dividers * (KEY_GAP + 1)) / columns;
      return { bands, columns, keyWidth };
    };

    let chosen = measure(1);
    for (let bandCount = 2; bandCount <= MAX_BANDS && chosen.keyWidth < KEY_MIN_WIDTH; bandCount += 1) {
      const candidate = measure(bandCount);
      if (candidate.keyWidth > chosen.keyWidth) chosen = candidate;
    }

    return {
      bands: chosen.bands,
      // The PRIMARY / SYSTEM designations only describe the two-band desktop
      // split, so they are dropped whenever the console has to stack deeper.
      showBandLabel: showBandLabel && chosen.bands.length === 2,
      stripMode: false,
      keyWidth: Math.min(KEY_MAX_WIDTH, Math.max(64, chosen.keyWidth)),
      singleLine: chosen.keyWidth >= KEY_SINGLE_LINE_WIDTH,
      bandColumns: chosen.columns,
      totalKeys,
    };
  }, [railWidth, clusters]);
}

export const HudCommandDock: React.FC<{
  clusters: HudNavCluster[];
  pathname: string;
  reducedMotion: boolean;
  /** Non-scrolling left segment (operator clearance plate). */
  operatorSlot?: React.ReactNode;
  /** Non-scrolling right segment (system readouts). */
  systemSlot?: React.ReactNode;
  /** Reports the dock's rendered height so the viewport can reserve space for it. */
  onHeightChange?: (heightPx: number) => void;
}> = ({ clusters, pathname, reducedMotion, operatorSlot, systemSlot, onHeightChange }) => {
  const dockRef = useRef<HTMLElement>(null);
  const railRef = useRef<HTMLDivElement>(null);
  const activeRef = useRef<HTMLAnchorElement>(null);
  const heightRef = useRef(0);
  const [railWidth, setRailWidth] = useState(0);

  const notifyHeight = useCallback(() => {
    const node = dockRef.current;
    if (!node || !onHeightChange) return;
    const next = Math.round(node.getBoundingClientRect().height);
    if (next !== heightRef.current) {
      heightRef.current = next;
      onHeightChange(next);
    }
  }, [onHeightChange]);

  // Track the rail width so the grid can be derived from real space, not a guess.
  useEffect(() => {
    const rail = railRef.current;
    if (!rail) return;
    const measure = () => {
      setRailWidth(rail.clientWidth);
      notifyHeight();
    };
    measure();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(rail);
    // The dock adds rows as the rail narrows; watch ancestors that change it.
    if (dockRef.current) observer.observe(dockRef.current);
    return () => observer.disconnect();
  }, [notifyHeight]);

  const activeKey = useMemo(() => {
    for (const cluster of clusters) {
      const found = cluster.items.find((item) => isActiveRoute(pathname, item.to));
      if (found) return found.to;
    }
    return null;
  }, [clusters, pathname]);

  // Keep the engaged module key inside the visible rail after navigation.
  useEffect(() => {
    const rail = railRef.current;
    const active = activeRef.current;
    if (!rail || !active) return;
    // Keys are laid out in a grid, so reposition the user to the active row.
    const railBox = rail.getBoundingClientRect();
    const activeBox = active.getBoundingClientRect();
    const overflow = activeBox.top < railBox.top + 1 || activeBox.top > railBox.bottom - activeBox.height - 1;
    if (!overflow) return;
    active.scrollIntoView({
      block: 'nearest',
      inline: 'nearest',
      behavior: reducedMotion ? 'auto' : 'smooth',
    });
    notifyHeight();
  }, [activeKey, reducedMotion, notifyHeight]);

  const handleRailKeyDown = useCallback((event: React.KeyboardEvent<HTMLDivElement>) => {
    const arrows = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' } as const;
    const direction = arrows[event.key as keyof typeof arrows];
    if (!direction) return;
    const target = event.target as HTMLElement;
    if (!target.classList.contains('hud-key')) return;
    event.preventDefault();
    moveConsoleFocus(target, direction);
  }, []);

  const layout = useConsoleMetrics(railWidth, clusters);

  return (
    <nav
      ref={dockRef}
      aria-label="Section navigation dock"
      data-testid="hud-command-dock"
      className="fixed bottom-0 left-0 right-0 z-30 pb-[max(0.375rem,env(safe-area-inset-bottom))]"
    >
      {/* Angular chassis: accent outline under an inset surface, both cut to the
          same octagon so the diagonal corners expose the page behind them. */}
      <div aria-hidden="true" className="hud-console-shell pointer-events-none absolute inset-x-0 bottom-0 top-0">
        <div className="hud-console-frame hud-octagon-md" />
        <div className="hud-console-fill hud-octagon-md" />
      </div>

      {/* One gutter across all three bands: header, plate, and console share it. */}
      <div className="relative mx-auto flex w-full max-w-[1920px] items-stretch gap-3 px-4 sm:px-6 lg:px-8 2xl:px-10">
        {operatorSlot && (
          <div className="hidden shrink-0 items-center lg:flex">{operatorSlot}</div>
        )}

        <div
          ref={railRef}
          data-console-rail=""
          data-layout={layout.stripMode ? 'strip' : 'bands'}
          onKeyDown={handleRailKeyDown}
          className="flex min-w-0 flex-1 flex-col gap-1.5 py-2"
        >
          {layout.bands.map((band, bandIndex) => {
            const cells = band.reduce((sum, group) => sum + group.items.length, 0);
            const vacant = Math.max(0, layout.bandColumns - cells);
            return (
              <div key={bandIndex} className="hud-console-band flex min-w-0 items-stretch gap-2">
                {layout.showBandLabel && (
                  <span className="hud-console-bay-label flex w-[72px] shrink-0 items-center">
                    {bandIndex === 0 ? 'Primary' : 'System'}
                  </span>
                )}
                <div
                  className={`flex min-w-0 items-stretch gap-1.5 ${
                    layout.stripMode ? 'hud-console-strip overflow-x-auto overscroll-x-contain' : 'flex-1'
                  }`}
                >
                  {band.map((group, groupIndex) => (
                    <React.Fragment key={group.label}>
                      {groupIndex > 0 && <span aria-hidden="true" className="hud-console-divider" />}
                      <div
                        className={`hud-console-group ${layout.stripMode ? 'shrink-0' : 'min-w-0'}`}
                        role="group"
                        aria-label={group.label}
                        style={{
                          gridTemplateColumns: layout.stripMode
                            ? `repeat(${group.items.length}, minmax(${layout.keyWidth}px, max-content))`
                            : `repeat(${group.items.length}, minmax(0, ${layout.keyWidth}px))`,
                        }}
                      >
                        {group.items.map((item) => {
                          const Icon = item.icon;
                          const isActive = isActiveRoute(pathname, item.to);
                          return (
                            <NavLink
                              key={item.to}
                              to={item.to}
                              end={item.to === '/'}
                              aria-current={isActive ? 'page' : undefined}
                              aria-label={item.label}
                              ref={isActive ? activeRef : undefined}
                              data-active={isActive}
                              data-testid={`hud-dock-key${isActive ? '-active' : ''}`}
                            className="hud-key hud-octagon-sm relative flex min-h-[44px] flex-col items-center justify-center gap-0.5 px-1.5 py-1 text-center"
                            >
                              {isActive && (
                                <motion.span
                                  layoutId="hud-dock-active-edge"
                                  transition={reducedMotion ? { duration: 0 } : MOTION_TRANSITIONS.fast}
                                  aria-hidden="true"
                                  className="hud-key-engagement absolute left-0"
                                />
                              )}
                              <Icon
                                aria-hidden="true"
                                className="hud-key-icon relative z-[1] h-[14px] w-[14px] shrink-0 text-[var(--ink-secondary)]"
                              />
                              <span
                                className={`hud-key-label relative z-[1] font-mono text-[9.5px] font-medium leading-[1.15] tracking-[0.02em] uppercase ${
                                  layout.singleLine && !layout.stripMode
                                    ? 'whitespace-nowrap'
                                    : 'line-clamp-2'
                                }`}
                              >
                                {item.label}
                              </span>
                            </NavLink>
                          );
                        })}
                      </div>
                    </React.Fragment>
                  ))}

                  {/* Unpopulated module bays: explicit negative space that keeps
                      every band on the same key pitch instead of stretching it. */}
                  {!layout.stripMode &&
                    Array.from({ length: vacant }).map((_, index) => (
                      <span
                        key={`vacant-${index}`}
                        aria-hidden="true"
                        className="hud-console-vacant hud-octagon-sm"
                        style={{ width: layout.keyWidth }}
                      />
                    ))}
                </div>
              </div>
            );
          })}
        </div>

        {systemSlot && (
          <div className="hidden shrink-0 items-center border-l border-[var(--border-strong)] pl-3 2xl:flex">
            {systemSlot}
          </div>
        )}
      </div>
    </nav>
  );
};

/* -------------------------------------------------------------------------- */
/* Central Content Viewport — angular display plate embedded in the console   */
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
      {/* Exposed designation rail: outside the plate, in the ambient margin */}
      <div className="flex shrink-0 items-center gap-3 px-1 pb-1.5 pt-0.5">
        <span className="font-mono text-[9px] tracking-[0.22em] uppercase text-[var(--ink-muted)] whitespace-nowrap">
          Display·01
        </span>
        <span aria-hidden="true" className="h-[1px] flex-1 bg-[var(--border-subtle)]" />
        <span
          key={revealKey}
          className={`font-mono text-[10px] font-semibold tracking-[0.18em] uppercase text-[var(--accent-strong)] dark:text-[var(--accent-primary)] whitespace-nowrap ${
            reducedMotion ? '' : 'cal-core-text-crossfade'
          }`}
        >
          {sectionLabel}
        </span>
      </div>

      {/* The frame: four octagonal layers, all cut to reveal the page background */}
      <div className="relative min-h-0 flex-1">
        <span aria-hidden="true" className="hud-plate-halo hud-octagon absolute" />
        <span aria-hidden="true" className="hud-plate-frame hud-octagon absolute" />
        <span aria-hidden="true" className="hud-plate-fill hud-octagon absolute" />
        {!reducedMotion && (
          <span
            key={`engage-${revealKey}`}
            aria-hidden="true"
            className="hud-octagon hud-plate-engage-sweep pointer-events-none absolute inset-0 z-0"
            style={{
              background:
                'linear-gradient(180deg, transparent 0%, var(--accent-glow) 50%, transparent 100%)',
            }}
          />
        )}

        {/* Diagonal cut illumination + terminal nodes */}
        <span aria-hidden="true" className="hud-plate-notch n-tl" />
        <span aria-hidden="true" className="hud-plate-notch n-tr" />
        <span aria-hidden="true" className="hud-plate-notch n-bl" />
        <span aria-hidden="true" className="hud-plate-notch n-br" />
        <span
          aria-hidden="true"
          className="hud-plate-node absolute left-[13px] top-[6px]"
        />
        <span
          aria-hidden="true"
          className="hud-plate-node absolute bottom-[6px] right-[13px]"
        />

        {/* Content layer: pinned to the frame box, never clipped by the polygon,
            and the only place vertical overflow is allowed inside the plate. */}
        <div className="absolute inset-0 z-[1] px-1.5 sm:px-2">
          <div
            className={`hud-plate-content ${reducedMotion ? '' : 'hud-plate-content-engage'} flex h-full min-h-0 flex-col`}
            key={`content-${revealKey}`}
          >
            {children}
          </div>
        </div>
      </div>
    </div>
  );
};
