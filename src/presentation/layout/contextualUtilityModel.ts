import type { ReactNode } from 'react';

export type UtilityIconName =
  | 'plus'
  | 'sparkles'
  | 'timer'
  | 'calendar'
  | 'checkSquare'
  | 'repeat'
  | 'target'
  | 'barChart'
  | 'fileText'
  | 'settings'
  | 'palette'
  | 'sliders'
  | 'globe'
  | 'bell'
  | 'smartphone'
  | 'shield'
  | 'database'
  | 'user'
  | 'dumbbell'
  | 'utensils'
  | 'camera'
  | 'wind'
  | 'arrowLeft'
  | 'archive'
  | 'play'
  | 'filter'
  | 'compass';

export interface ContextualUtilityActionItem {
  id: string;
  kind: 'action';
  label: string;
  shortLabel?: string;
  hint?: string;
  icon?: UtilityIconName;
  active?: boolean;
  disabled?: boolean;
  emphasis?: 'primary' | 'default';
  onSelect: () => void;
}

export interface ContextualUtilityLinkItem {
  id: string;
  kind: 'link';
  label: string;
  shortLabel?: string;
  hint?: string;
  icon?: UtilityIconName;
  to: string;
  active?: boolean;
}

export interface ContextualUtilityAnchorItem {
  id: string;
  kind: 'anchor';
  label: string;
  shortLabel?: string;
  hint?: string;
  icon?: UtilityIconName;
  targetId: string;
}

export type ContextualUtilityItem =
  | ContextualUtilityActionItem
  | ContextualUtilityLinkItem
  | ContextualUtilityAnchorItem;

export interface ContextualUtilityGroup {
  id: string;
  title?: string;
  layout?: 'stack' | 'chips';
  items: ContextualUtilityItem[];
}

export interface ContextualUtilitySummary {
  label: string;
  value: string;
  accent?: 'cyan' | 'amber' | 'emerald' | 'coral';
}

/**
 * A relocated page component rendered inside the contextual utility layer.
 * Pages use this to keep secondary widgets (history, supplementary stats,
 * filters, settings sections) available without occupying the central plate.
 */
export interface ContextualUtilitySection {
  id: string;
  title?: string;
  defaultOpen?: boolean;
  content: ReactNode;
}

export interface ContextualUtilityConfig {
  id: string;
  title: string;
  subtitle?: string;
  summary?: ContextualUtilitySummary[];
  sections?: ContextualUtilitySection[];
  groups: ContextualUtilityGroup[];
}

export type UtilityPresentationMode =
  | 'mobile_menu'
  | 'desktop_rail'
  | 'desktop_panel'
  | 'desktop_overlay';

export const LEFT_UTILITY_DESKTOP_MIN_PX = 1024;
export const LEFT_UTILITY_WIDE_MIN_PX = 1536;

/**
 * Routes where a floating left-side contextual utility would either compete
 * with an existing in-page sidebar (/coach), break serenity (/breathing),
 * or add chrome to standalone/public routes. Every other app route renders
 * its own page-specific utility content.
 */
const SUPPRESSED_ROUTE_PREFIXES = [
  '/breathing',
  '/coach',
  '/style',
  '/welcome',
  '/onboarding',
  '/legal',
  '/pricing',
  '/about',
  '/contact',
] as const;

export function normalizeUtilityPath(pathname: string): string {
  const trimmed = pathname.trim();
  if (!trimmed || trimmed === '/') return '/';
  return trimmed.endsWith('/') ? trimmed.slice(0, -1) : trimmed;
}

export function isRouteSuppressedForLeftUtility(pathname: string): boolean {
  const normalized = normalizeUtilityPath(pathname);
  return SUPPRESSED_ROUTE_PREFIXES.some(
    (prefix) => normalized === prefix || normalized.startsWith(`${prefix}/`),
  );
}

export function countUtilityItems(config: ContextualUtilityConfig | null): number {
  if (!config) return 0;
  return (
    config.groups.reduce((sum, group) => sum + group.items.length, 0) +
    (config.sections?.length ?? 0)
  );
}

export function hasRenderableUtilityContent(
  config: ContextualUtilityConfig | null,
  pathname: string,
): boolean {
  if (!config) return false;
  if (isRouteSuppressedForLeftUtility(pathname)) return false;
  return countUtilityItems(config) > 0;
}

/**
 * Resolves how the contextual utility layer renders without overlapping the
 * central HudViewport plate across mobile, tablet, laptop, and wide desktop.
 */
export function resolveUtilityPresentationMode(params: {
  viewportWidth: number;
  wideCollapsed: boolean;
  compactExpanded: boolean;
}): UtilityPresentationMode {
  const { viewportWidth, wideCollapsed, compactExpanded } = params;
  if (viewportWidth < LEFT_UTILITY_DESKTOP_MIN_PX) {
    return 'mobile_menu';
  }
  if (viewportWidth >= LEFT_UTILITY_WIDE_MIN_PX) {
    return wideCollapsed ? 'desktop_rail' : 'desktop_panel';
  }
  return compactExpanded ? 'desktop_overlay' : 'desktop_rail';
}

/**
 * Computes the available far-left animated background wing width (in px)
 * matching AppShell's central plate max-width formula.
 */
export function computeLeftWingWidthPx(viewportWidth: number): number {
  if (viewportWidth >= LEFT_UTILITY_WIDE_MIN_PX) {
    const plateWidth = Math.min(viewportWidth * 0.82, 1520);
    return Math.max(0, Math.floor((viewportWidth - plateWidth) / 2));
  }
  if (viewportWidth >= 1280) {
    const plateWidth = Math.min(viewportWidth * 0.86, 1380);
    return Math.max(0, Math.floor((viewportWidth - plateWidth) / 2));
  }
  if (viewportWidth >= LEFT_UTILITY_DESKTOP_MIN_PX) {
    const plateWidth = Math.min(viewportWidth * 0.92, 1220);
    return Math.max(0, Math.floor((viewportWidth - plateWidth) / 2));
  }
  return 0;
}

/**
 * Width of the expanded utility surface.
 * - On wide desktops (>= 1536px), the panel docks in flex flow alongside
 *   HudViewport (so it can never overlap the central plate) at a comfortable
 *   width for embedded cards, date inputs, and reflection forms.
 * - On standard desktops (1024px–1535px), the on-demand opaque command drawer
 *   opens at 264px with a dim scrim so text never bleeds through.
 */
export function computeUtilityPanelWidthPx(viewportWidth: number): number {
  if (viewportWidth >= 1800) {
    return 252;
  }
  if (viewportWidth >= LEFT_UTILITY_WIDE_MIN_PX) {
    return 236;
  }
  return 264;
}

/**
 * Selects up to `limit` primary items for the collapsed slim icon rail so users
 * on 1024px-1535px screens get one-click access without expanding an overlay.
 */
export function selectRailQuickItems(
  config: ContextualUtilityConfig | null,
  limit = 5,
): ContextualUtilityItem[] {
  if (!config || limit <= 0) return [];
  const picked: ContextualUtilityItem[] = [];
  for (const group of config.groups) {
    for (const item of group.items) {
      if (item.kind === 'action' && item.disabled) continue;
      if (!item.icon) continue;
      picked.push(item);
      if (picked.length >= limit) return picked;
    }
  }
  return picked;
}
