import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DASHBOARD_SIZE_SPANS,
  DEFAULT_DASHBOARD_LAYOUT,
  persistDashboardWidgetSize,
  reorderDashboardWidgets,
  resolveDashboardWidgetSize,
} from './dashboardLayoutModel';
import type { DashboardWidgetId } from '../../domain/types';

const ORDER: DashboardWidgetId[] = ['priorities', 'habits', 'goals', 'focus'];

test('dashboard size presets map to 12-column spans and resolve widget defaults', () => {
  assert.deepEqual(DASHBOARD_SIZE_SPANS, { S: 4, M: 6, L: 8, XL: 12 });
  assert.deepEqual(DEFAULT_DASHBOARD_LAYOUT, {
    priorities: 'M',
    habits: 'M',
    goals: 'S',
    focus: 'S',
    coach: 'S',
    weekly: 'L',
    achievements: 'S',
  });
  assert.equal(resolveDashboardWidgetSize({ goals: 'XL' }, 'goals'), 'XL');
  assert.equal(resolveDashboardWidgetSize(undefined, 'goals'), 'S');
});

test('dashboard reordering is immutable and ignores unknown or unchanged items', () => {
  assert.deepEqual(reorderDashboardWidgets(ORDER, 'habits', 'focus'), [
    'priorities',
    'goals',
    'focus',
    'habits',
  ]);
  assert.deepEqual(reorderDashboardWidgets(ORDER, 'focus', 'missing' as DashboardWidgetId), ORDER);
  assert.deepEqual(ORDER, ['priorities', 'habits', 'goals', 'focus']);
});

test('size persistence preserves existing widget preferences', () => {
  assert.deepEqual(persistDashboardWidgetSize({ habits: 'S' }, 'goals', 'XL'), {
    habits: 'S',
    goals: 'XL',
  });
});
