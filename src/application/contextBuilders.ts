import type { AICoachClassificationCompactTurn, AICoachClassificationRequest } from '../domain/aiContracts';
import type { AIContextPrivacy, Goal, GoalMilestone, Habit, HabitLog, MealEntry, Reflection, Task, UserProfile, WorkoutSession } from '../domain/types';
import { calculateHabitStats } from '../domain/habits';
import { calculateGoalProgress } from '../domain/goals';
import { toDateKey } from '../domain/dates';
import { APP_CONFIG } from '../config/appConfig';

/**
 * Controlled context builders:
 * Never send the entire database to Gemini.
 * Filter by user privacy controls and enforce strict length caps.
 */

function clampContext(text: string, maxChars: number = APP_CONFIG.ai.maxContextChars): string {
  if (text.length <= maxChars) return text;
  return `${text.slice(0, maxChars - 36)}\n[Context trimmed to respect limit]`;
}

export interface DailyCoachingContextInput {
  profile: UserProfile;
  privacy: AIContextPrivacy;
  habits: Habit[];
  habitLogs: HabitLog[];
  goals: Goal[];
  milestones: GoalMilestone[];
  tasks: Task[];
  reflections: Reflection[];
  workouts: WorkoutSession[];
  meals: MealEntry[];
  todayKey?: string;
}

export interface TargetedCoachingContextPlan {
  includeGoalsAndHabits: boolean;
  includeMeridianRecords: boolean;
  includeAdditionalRetrieval: boolean;
}

export function buildDecisionClassificationInput(params: {
  currentMessage: string;
  historyTurns: Array<{ role: 'user' | 'assistant'; content: string }>;
  privacy: AIContextPrivacy;
  profile: UserProfile;
  goals: Goal[];
  habits: Habit[];
  tasks: Task[];
  reflections: Reflection[];
  workouts: WorkoutSession[];
  meals: MealEntry[];
  hasAttachment?: boolean;
}): AICoachClassificationRequest {
  // Never include displayName, bio, or raw journal content in Decision 1 classification payloads
  const priorTurns = params.historyTurns.slice(-5, -1);
  const compactHistory: AICoachClassificationCompactTurn[] = priorTurns.map((turn) => ({
    role: turn.role,
    summary: turn.content.replace(/\s+/g, ' ').trim().slice(0, 160),
  }));

  return {
    currentMessage: params.currentMessage.trim().slice(0, 1_200),
    compactHistory,
    contextOverview: {
      hasGoals: params.privacy.includeGoals && params.goals.some((g) => g.status === 'active'),
      hasHabits: params.privacy.includeHabits && params.habits.some((h) => !h.archived),
      hasTasks: params.privacy.includeTasks && params.tasks.length > 0,
      hasReflections: params.privacy.includeReflections && params.reflections.length > 0,
      hasWorkouts: params.privacy.includeWorkouts && params.workouts.length > 0,
      hasNutrition: params.privacy.includeNutrition && params.meals.length > 0,
      focusAreas: (params.profile.focusAreas ?? []).slice(0, 6),
    },
    hasAttachment: Boolean(params.hasAttachment),
  };
}

export function buildTargetedCoachingContext(
  input: DailyCoachingContextInput,
  plan: TargetedCoachingContextPlan = {
    includeGoalsAndHabits: true,
    includeMeridianRecords: true,
    includeAdditionalRetrieval: false,
  },
): string {
  const today = input.todayKey ?? toDateKey();
  const lines: string[] = [
    `Date: ${today}`,
    `User: ${input.profile.displayName || 'User'} | Focus Areas: ${input.profile.focusAreas.join(', ') || 'General growth'}`,
  ];

  const goalsLimit = plan.includeAdditionalRetrieval ? 10 : 6;
  const habitsLimit = plan.includeAdditionalRetrieval ? 12 : 8;
  const tasksLimit = plan.includeAdditionalRetrieval ? 16 : 10;
  const reflectionsLimit = plan.includeAdditionalRetrieval ? 6 : 3;
  const workoutsLimit = plan.includeAdditionalRetrieval ? 8 : 4;
  const mealsLimit = plan.includeAdditionalRetrieval ? 8 : 4;

  if (plan.includeGoalsAndHabits && input.privacy.includeGoals) {
    const activeGoals = input.goals.filter((g) => g.status === 'active').slice(0, goalsLimit);
    if (activeGoals.length > 0) {
      lines.push('\nActive Goals:');
      for (const g of activeGoals) {
        const prog = calculateGoalProgress(g, input.milestones, input.tasks, today);
        lines.push(`- ${g.title} (${g.category}, target ${g.targetDate}, ${prog.percentComplete}% complete)`);
      }
    }
  }

  if (plan.includeGoalsAndHabits && input.privacy.includeHabits) {
    const activeHabits = input.habits.filter((h) => !h.archived).slice(0, habitsLimit);
    if (activeHabits.length > 0) {
      lines.push('\nActive Habits:');
      for (const h of activeHabits) {
        const s = calculateHabitStats(h, input.habitLogs, today);
        lines.push(
          `- ${h.name}: today ${s.todayCompleted ? 'done' : 'pending'}, streak ${s.currentStreak} ${s.streakUnit}, 30d rate ${s.completionRate30d}%`,
        );
      }
    }
  }

  if (plan.includeMeridianRecords && input.privacy.includeTasks) {
    const todayTasks = input.tasks.filter((t) => t.date === today).slice(0, tasksLimit);
    if (todayTasks.length > 0) {
      lines.push('\nToday Tasks:');
      for (const t of todayTasks) {
        lines.push(`- [${t.completed ? 'x' : ' '}] (${t.block}, ${t.priority}) ${t.title} (${t.estimatedMinutes}m)`);
      }
    }
  }

  if (plan.includeMeridianRecords && input.privacy.includeReflections) {
    const recent = [...input.reflections]
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, reflectionsLimit);
    if (recent.length > 0) {
      lines.push('\nRecent Reflections:');
      for (const r of recent) {
        lines.push(`- ${r.date} (energy ${r.energyLevel}/5): ${r.content.slice(0, 180)}`);
      }
    }
  }

  if (plan.includeMeridianRecords && input.privacy.includeWorkouts) {
    const recentW = [...input.workouts]
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, workoutsLimit);
    if (recentW.length > 0) {
      lines.push('\nRecent Movement/Workouts:');
      for (const w of recentW) {
        lines.push(`- ${w.date}: ${w.title} (${w.activityType}, ${w.durationMinutes}m, ${w.perceivedEffort})`);
      }
    }
  }

  if (plan.includeMeridianRecords && input.privacy.includeNutrition) {
    const recentMeals = [...input.meals]
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, mealsLimit);
    if (recentMeals.length > 0) {
      lines.push('\nRecent Meal Notes:');
      for (const m of recentMeals) {
        lines.push(`- ${m.date} ${m.category}: ${m.name}`);
      }
    }
  }

  return clampContext(lines.join('\n'));
}

export function buildDailyCoachingContext(input: DailyCoachingContextInput): string {
  return buildTargetedCoachingContext(input);
}

export function buildGoalPlanningContext(goal: Goal, existingHabits: Habit[]): string {
  const lines = [
    `Goal Title: ${goal.title}`,
    `Description: ${goal.description || 'None provided'}`,
    `Category: ${goal.category}`,
    `Horizon: ${goal.horizon}-term`,
    `Target Date: ${goal.targetDate}`,
    `Priority: ${goal.priority}`,
    `Existing Active Habits: ${existingHabits
      .filter((h) => !h.archived)
      .slice(0, 8)
      .map((h) => h.name)
      .join(', ') || 'None'}`,
  ];
  return clampContext(lines.join('\n'), 2000);
}

export function buildProgressReviewContext(
  weekStart: string,
  weekEnd: string,
  facts: {
    habitsCompleted: number;
    tasksCompleted: number;
    focusMinutes: number;
    workoutsLogged: number;
    reflectionsWritten: number;
    goalsCompleted: number;
  },
  activeGoals: Goal[],
  reflections: Reflection[],
): string {
  const lines = [
    `Review Period: ${weekStart} to ${weekEnd}`,
    `Recorded Facts:`,
    `- Habit check-ins completed: ${facts.habitsCompleted}`,
    `- Planned tasks completed: ${facts.tasksCompleted}`,
    `- Focus time logged: ${facts.focusMinutes} minutes`,
    `- Movement/workout sessions logged: ${facts.workoutsLogged}`,
    `- Reflections written: ${facts.reflectionsWritten}`,
    `- Goals completed: ${facts.goalsCompleted}`,
    '',
    `Active Goals (${activeGoals.length}):`,
    ...activeGoals.slice(0, 6).map((g) => `- ${g.title} (target ${g.targetDate})`),
    '',
    'Recent Reflections:',
    ...reflections
      .filter((r) => r.date >= weekStart && r.date <= weekEnd)
      .slice(0, 5)
      .map((r) => `- ${r.date}: ${r.content.slice(0, 180)}`),
  ];
  return clampContext(lines.join('\n'), 3200);
}
