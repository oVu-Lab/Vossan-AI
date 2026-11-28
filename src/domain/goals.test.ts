import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateGoalProgress, groupGoalsByHorizon } from './goals';
import type { Goal, GoalMilestone } from './types';

test('goal progress calculates percentage from milestones and detects overdue deadlines', () => {
  const goal: Goal = {
    id: 'g1',
    title: 'Learn TypeScript deeply',
    description: '',
    category: 'Skills',
    horizon: 'short',
    targetDate: '2026-11-20',
    status: 'active',
    priority: 'high',
    linkedHabitIds: [],
    notes: '',
    reflections: [],
    createdAt: '',
    updatedAt: '',
  };
  const milestones: GoalMilestone[] = [
    { id: 'm1', goalId: 'g1', title: 'Read handbook', completed: true, order: 0 },
    { id: 'm2', goalId: 'g1', title: 'Build project', completed: false, order: 1 },
  ];
  const progress = calculateGoalProgress(goal, milestones, [], '2026-11-27');
  assert.equal(progress.percentComplete, 50);
  assert.equal(progress.isOverdue, true);
  assert.equal(progress.daysRemaining, -7);
});

test('groupGoalsByHorizon partitions short, medium, and long term goals cleanly', () => {
  const base: Omit<Goal, 'id' | 'horizon'> = {
    title: 'T',
    description: '',
    category: 'Personal',
    targetDate: '2026-12-31',
    status: 'active',
    priority: 'medium',
    linkedHabitIds: [],
    notes: '',
    reflections: [],
    createdAt: '',
    updatedAt: '',
  };
  const grouped = groupGoalsByHorizon([
    { ...base, id: '1', horizon: 'short' },
    { ...base, id: '2', horizon: 'long' },
    { ...base, id: '3', horizon: 'medium' },
  ]);
  assert.equal(grouped.short.length, 1);
  assert.equal(grouped.medium.length, 1);
  assert.equal(grouped.long.length, 1);
});
