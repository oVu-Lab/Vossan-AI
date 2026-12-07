import type { DashboardWidgetId, UserPreferences } from '../../domain/types';

export type DashboardWidgetSize = 'S' | 'M' | 'L' | 'XL';

export const DEFAULT_DASHBOARD_LAYOUT: Readonly<Record<DashboardWidgetId, DashboardWidgetSize>> = {
  priorities: 'M',
  habits: 'M',
  goals: 'S',
  focus: 'S',
  coach: 'S',
  weekly: 'L',
  achievements: 'S',
};

export const DASHBOARD_SIZE_SPANS: Readonly<Record<DashboardWidgetSize, number>> = {
  S: 4,
  M: 6,
  L: 8,
  XL: 12,
};

export function reorderDashboardWidgets(
  order: DashboardWidgetId[],
  activeId: DashboardWidgetId,
  overId: DashboardWidgetId,
): DashboardWidgetId[] {
  const from = order.indexOf(activeId);
  const to = order.indexOf(overId);
  if (from < 0 || to < 0 || from === to) return order;
  const next = [...order];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

export function persistDashboardWidgetSize(
  current: UserPreferences['dashboardLayout'],
  widgetId: DashboardWidgetId,
  size: DashboardWidgetSize,
): NonNullable<UserPreferences['dashboardLayout']> {
  return { ...current, [widgetId]: size };
}

export function resolveDashboardWidgetSize(
  layout: UserPreferences['dashboardLayout'],
  widgetId: DashboardWidgetId,
): DashboardWidgetSize {
  return layout?.[widgetId] ?? DEFAULT_DASHBOARD_LAYOUT[widgetId];
}
