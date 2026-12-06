export interface HudDockItemMeta {
  to: string;
  label: string;
  description: string;
  groupLabel: string;
}

export interface HudDockGroupInput<T extends { to: string; label: string; description?: string }> {
  label: string;
  items: T[];
}

export interface SplitDockWings<T> {
  leftRows: T[][];
  rightRows: T[][];
  columnsPerWing: number;
}

export function isHudRouteActive(pathname: string, to: string): boolean {
  return to === '/'
    ? pathname === '/'
    : pathname === to || pathname.startsWith(`${to}/`);
}

export function getDefaultDockPins<
  T extends { to: string; label: string; description?: string },
>(clusters: HudDockGroupInput<T>[]): string[] {
  const dailyCore = clusters.find((cluster) => cluster.label === 'Daily Core')?.items ?? [];
  const focus = clusters.flatMap((cluster) => cluster.items).find((item) => item.to === '/focus');
  return [...dailyCore.map((item) => item.to), ...(focus ? [focus.to] : [])];
}

export function resolveDockPins<
  T extends { to: string; label: string; description?: string },
>(clusters: HudDockGroupInput<T>[], dockPins?: string[]): string[] {
  const available = new Set(clusters.flatMap((cluster) => cluster.items.map((item) => item.to)));
  const requested = dockPins === undefined ? getDefaultDockPins(clusters) : dockPins;
  return [...new Set(requested.filter((route) => available.has(route)))];
}

export function resolveDesktopDockItems<
  T extends { to: string; label: string; description?: string },
>(clusters: HudDockGroupInput<T>[], dockPins?: string[]): Array<T & { groupLabel: string }> {
  const pins = new Set(resolveDockPins(clusters, dockPins));
  return clusters.flatMap((cluster) =>
    cluster.items
      .filter((item) => pins.has(item.to))
      .map((item) => ({ ...item, groupLabel: cluster.label })),
  );
}

export function resolveMobileDockItems<
  T extends { to: string; label: string; description?: string },
>(clusters: HudDockGroupInput<T>[]): Array<T & { groupLabel: string }> {
  const mobileRoutes = new Set(['/', '/coach', '/habits']);
  return clusters.flatMap((cluster) =>
    cluster.items
      .filter((item) => mobileRoutes.has(item.to))
      .map((item) => ({ ...item, groupLabel: cluster.label })),
  );
}

export function resolveDockModuleGroups<
  T extends { to: string; label: string; description?: string },
>(
  clusters: HudDockGroupInput<T>[],
  excludedRoutes: string[] = [],
): HudDockGroupInput<T>[] {
  const excluded = new Set(excludedRoutes);
  return clusters
    .map((cluster) => ({
      ...cluster,
      items: cluster.items.filter((item) => !excluded.has(item.to)),
    }))
    .filter((cluster) => cluster.items.length > 0);
}

/**
 * Splits navigation clusters into symmetric left and right icon banks around
 * the central HUD information display. Preserves authored group and item order
 * while balancing row lengths so both wings remain visually proportional.
 */
export function splitClustersIntoWings<
  T extends { to: string; label: string; description?: string },
>(clusters: HudDockGroupInput<T>[]): SplitDockWings<T & { groupLabel: string }> {
  const flat: Array<T & { groupLabel: string }> = [];
  for (const cluster of clusters) {
    for (const item of cluster.items) {
      flat.push({ ...item, groupLabel: cluster.label });
    }
  }

  if (flat.length === 0) {
    return { leftRows: [[], []], rightRows: [[], []], columnsPerWing: 0 };
  }

  // Split flat items into left half and right half cleanly.
  // With the standard 26 sections (Daily Core 6 + Practice 7 = 13; Growth 4 + Workspace 9 = 13),
  // this places Daily Core + Practice & Wellbeing on the left wing and Growth & Workspace on the right.
  const splitIndex = Math.ceil(flat.length / 2);
  const leftAll = flat.slice(0, splitIndex);
  const rightAll = flat.slice(splitIndex);

  const splitIntoTwoRows = (items: Array<T & { groupLabel: string }>): Array<Array<T & { groupLabel: string }>> => {
    if (items.length <= 1) return [items, []];
    // Prefer keeping the first cluster intact on row 1 when it balances cleanly (e.g. 6 + 7 = 13)
    const firstGroupLabel = items[0]?.groupLabel;
    const firstGroupCount = items.filter((item) => item.groupLabel === firstGroupLabel).length;
    const remainder = items.length - firstGroupCount;
    if (firstGroupCount > 0 && remainder > 0 && Math.abs(firstGroupCount - remainder) <= 1) {
      return [items.slice(0, firstGroupCount), items.slice(firstGroupCount)];
    }
    const mid = Math.ceil(items.length / 2);
    return [items.slice(0, mid), items.slice(mid)];
  };

  const leftRows = splitIntoTwoRows(leftAll);
  const rightRows = splitIntoTwoRows(rightAll);

  const columnsPerWing = Math.max(
    leftRows[0]?.length ?? 0,
    leftRows[1]?.length ?? 0,
    rightRows[0]?.length ?? 0,
    rightRows[1]?.length ?? 0,
  );

  return { leftRows, rightRows, columnsPerWing };
}

export interface ResolvedHudDisplayState {
  mode: 'hover' | 'focus' | 'active' | 'neutral';
  label: string;
  description: string;
  groupLabel: string;
  route: string | null;
}

/**
 * Resolves what the Central HUD Navigation Information Display should present.
 * Priority: hovered item -> keyboard-focused item -> currently active route -> neutral system state.
 */
export function resolveHudInfoDisplay<
  T extends { to: string; label: string; description?: string; groupLabel: string },
>(params: {
  items: T[];
  pathname: string;
  hoveredTo: string | null;
  focusedTo: string | null;
  fallbackTitle?: string;
}): ResolvedHudDisplayState {
  const { items, pathname, hoveredTo, focusedTo, fallbackTitle = 'Vossan Operating Center' } = params;

  if (hoveredTo) {
    const hovered = items.find((item) => item.to === hoveredTo);
    if (hovered) {
      return {
        mode: isHudRouteActive(pathname, hovered.to) ? 'active' : 'hover',
        label: hovered.label,
        description: hovered.description ?? '',
        groupLabel: hovered.groupLabel,
        route: hovered.to,
      };
    }
  }

  if (focusedTo) {
    const focused = items.find((item) => item.to === focusedTo);
    if (focused) {
      return {
        mode: isHudRouteActive(pathname, focused.to) ? 'active' : 'focus',
        label: focused.label,
        description: focused.description ?? '',
        groupLabel: focused.groupLabel,
        route: focused.to,
      };
    }
  }

  const active = items.find((item) => isHudRouteActive(pathname, item.to));
  if (active) {
    return {
      mode: 'active',
      label: active.label,
      description: active.description ?? '',
      groupLabel: active.groupLabel,
      route: active.to,
    };
  }

  return {
    mode: 'neutral',
    label: fallbackTitle,
    description: 'Select a module',
    groupLabel: 'System',
    route: null,
  };
}

export function resolveActiveClusterLabel<
  T extends { to: string; label: string; description?: string },
>(clusters: HudDockGroupInput<T>[], pathname: string): string | null {
  for (const cluster of clusters) {
    if (cluster.items.some((item) => isHudRouteActive(pathname, item.to))) {
      return cluster.label;
    }
  }
  return null;
}

export function isDockSpaceActivationKey(key: string): boolean {
  return key === ' ' || key === 'Spacebar';
}
