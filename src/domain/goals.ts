import type { Goal, GoalMilestone, Task } from './types';
import { diffDays, toDateKey } from './dates';

export interface GoalProgressSummary {
  goalId: string;
  completedMilestones: number;
  totalMilestones: number;
  percentComplete: number;
  daysRemaining: number;
  isOverdue: boolean;
  linkedTasksCompleted: number;
  linkedTasksTotal: number;
}

export function calculateGoalProgress(
  goal: Goal,
  milestones: GoalMilestone[],
  tasks: Task[] = [],
  todayKey: string = toDateKey(),
): GoalProgressSummary {
  const goalMilestones = milestones.filter((m) => m.goalId === goal.id);
  const completedMilestones = goalMilestones.filter((m) => m.completed).length;
  const totalMilestones = goalMilestones.length;

  const linkedTasks = tasks.filter((t) => t.goalId === goal.id);
  const linkedTasksCompleted = linkedTasks.filter((t) => t.completed).length;

  let percentComplete = 0;
  if (goal.status === 'completed') {
    percentComplete = 100;
  } else if (totalMilestones > 0) {
    percentComplete = Math.round((completedMilestones / totalMilestones) * 100);
  } else if (linkedTasks.length > 0) {
    percentComplete = Math.round((linkedTasksCompleted / linkedTasks.length) * 100);
  }

  const daysRemaining = diffDays(todayKey, goal.targetDate);
  const isOverdue = goal.status === 'active' && daysRemaining < 0;

  return {
    goalId: goal.id,
    completedMilestones,
    totalMilestones,
    percentComplete,
    daysRemaining,
    isOverdue,
    linkedTasksCompleted,
    linkedTasksTotal: linkedTasks.length,
  };
}

export function groupGoalsByHorizon(goals: Goal[]): Record<'short' | 'medium' | 'long', Goal[]> {
  return {
    short: goals.filter((g) => g.horizon === 'short'),
    medium: goals.filter((g) => g.horizon === 'medium'),
    long: goals.filter((g) => g.horizon === 'long'),
  };
}
