import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { computeDashboardGuidance, getDayBlockForHour, type DashboardGuidanceInput } from './nextAction';
import type {
  CalendarEvent,
  FocusSettings,
  Goal,
  GoalMilestone,
  Habit,
  HabitLog,
  Task,
  UserProfile,
} from './types';

function makeBaseInput(overrides: Partial<DashboardGuidanceInput> = {}): DashboardGuidanceInput {
  const profile: UserProfile = {
    id: 'primary',
    displayName: 'Maya',
    bio: '',
    focusAreas: ['Deep Work'],
    onboardingCompleted: true,
    xp: 120,
    streakShields: 2,
    equippedBadgeId: null,
    createdAt: '2026-11-01T00:00:00Z',
    updatedAt: '2026-11-27T00:00:00Z',
  };
  const focusSettings: FocusSettings = {
    id: 'primary',
    distractingSites: [],
    dailyGoalMinutes: 60,
    preferredSessionMinutes: 25,
    breakMinutes: 5,
    focusRoutineSteps: [],
    usageBoundaryNote: '',
  };

  return {
    profile,
    habits: [],
    habitLogs: [],
    goals: [],
    milestones: [],
    tasks: [],
    calendarEvents: [],
    focusSessions: [],
    focusSettings,
    todayKey: '2026-11-27',
    currentHour: 10,
    currentMinute: 0,
    ...overrides,
  };
}

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: 't-1',
    title: 'Draft proposal',
    notes: '',
    date: '2026-11-27',
    block: 'morning',
    priority: 'medium',
    category: 'Work',
    estimatedMinutes: 30,
    recurrence: 'none',
    completed: false,
    order: 0,
    createdAt: '2026-11-27T00:00:00Z',
    updatedAt: '2026-11-27T00:00:00Z',
    ...overrides,
  };
}

function makeHabit(overrides: Partial<Habit> = {}): Habit {
  return {
    id: 'h-1',
    name: 'Deep Study',
    description: '',
    category: 'Learning',
    icon: 'book',
    color: '#0F766E',
    frequencyType: 'daily',
    selectedWeekdays: [1, 2, 3, 4, 5],
    weeklyTarget: 5,
    targetValue: 180,
    unit: 'minutes',
    startDate: '2026-11-01',
    notes: '',
    archived: false,
    paused: false,
    createdAt: '2026-11-01T00:00:00Z',
    updatedAt: '2026-11-01T00:00:00Z',
    ...overrides,
  };
}

function makeGoal(overrides: Partial<Goal> = {}): Goal {
  return {
    id: 'g-1',
    title: 'Ship Capstone Project',
    description: '',
    category: 'Career',
    horizon: 'short',
    targetDate: '2026-12-20',
    status: 'active',
    priority: 'high',
    linkedHabitIds: [],
    notes: '',
    reflections: [],
    createdAt: '2026-11-01T00:00:00Z',
    updatedAt: '2026-11-01T00:00:00Z',
    ...overrides,
  };
}

describe('Dashboard Next Action Engine', () => {
  it('maps hours accurately to morning, afternoon, and evening day blocks', () => {
    assert.equal(getDayBlockForHour(8), 'morning');
    assert.equal(getDayBlockForHour(13), 'afternoon');
    assert.equal(getDayBlockForHour(19), 'evening');
  });

  it('guides empty/new users to calibration or workspace setup cleanly', () => {
    const res = computeDashboardGuidance(makeBaseInput());
    assert.equal(res.isNewUser, true);
    assert.equal(res.primaryAction.kind, 'start_setup');
    assert.equal(res.primaryAction.route, '/onboarding');
    assert.equal(res.dailySummary.overallProgressPercent, 0);
  });

  it('prioritizes imminent calendar events starting within 60 minutes above tasks and habits', () => {
    const event: CalendarEvent = {
      id: 'ev-1',
      title: 'Architecture Review',
      date: '2026-11-27',
      startTime: '10:30',
      endTime: '11:15',
      category: 'Work',
      notes: '',
      createdAt: '',
    };
    const res = computeDashboardGuidance(
      makeBaseInput({
        currentHour: 10,
        currentMinute: 0,
        calendarEvents: [event],
        tasks: [makeTask({ id: 'ov-1', date: '2026-11-25', priority: 'high', title: 'Overdue Item' })],
      }),
    );
    assert.equal(res.primaryAction.kind, 'upcoming_event');
    assert.equal(res.primaryAction.title, 'Architecture Review');
    assert.equal(res.primaryAction.urgency, 'high');
  });

  it('prioritizes high-priority overdue tasks with days-late explanation and goal linkage', () => {
    const goal = makeGoal();
    const res = computeDashboardGuidance(
      makeBaseInput({
        goals: [goal],
        tasks: [
          makeTask({
            id: 'ov-high',
            title: 'Submit tax form',
            date: '2026-11-25',
            priority: 'high',
            goalId: goal.id,
          }),
          makeTask({ id: 'today-med', title: 'Organize notes', date: '2026-11-27', priority: 'medium' }),
        ],
      }),
    );
    assert.equal(res.primaryAction.kind, 'overdue_task');
    assert.equal(res.primaryAction.taskId, 'ov-high');
    assert.match(res.primaryAction.whyItMatters, /overdue by 2 days/i);
    assert.match(res.primaryAction.whyItMatters, /Ship Capstone Project/);
    assert.equal(res.dailySummary.overdueTasksCount, 1);
  });

  it('prioritizes high-priority task in current time block before afternoon tasks', () => {
    const res = computeDashboardGuidance(
      makeBaseInput({
        currentHour: 14, // afternoon
        tasks: [
          makeTask({ id: 'm-1', title: 'Morning task', block: 'morning', priority: 'high' }),
          makeTask({ id: 'a-1', title: 'Afternoon deep sprint', block: 'afternoon', priority: 'high' }),
        ],
      }),
    );
    assert.equal(res.primaryAction.kind, 'today_task');
    assert.equal(res.primaryAction.taskId, 'a-1');
    assert.equal(res.currentBlock, 'afternoon');
  });

  it('recommends finishing an in-progress quantitative habit to preserve momentum', () => {
    const habit = makeHabit({ id: 'h-study', name: 'Study Deep Work', targetValue: 180, unit: 'minutes' });
    const logs: HabitLog[] = [
      { id: 'l-1', habitId: 'h-study', date: '2026-11-27', value: 120, completed: false, updatedAt: '' },
    ];
    const res = computeDashboardGuidance(
      makeBaseInput({
        habits: [habit],
        habitLogs: logs,
        tasks: [makeTask({ id: 't-low', priority: 'low' })],
      }),
    );
    assert.equal(res.primaryAction.kind, 'habit_in_progress');
    assert.equal(res.primaryAction.habitId, 'h-study');
    assert.match(res.primaryAction.whyItMatters, /120 \/ 180 minutes/);
    assert.match(res.primaryAction.whyItMatters, /60 minutes/);
  });

  it('protects active multi-day habit streaks when no urgent tasks remain', () => {
    const habit = makeHabit({ id: 'h-read', name: 'Read', targetValue: 30, unit: 'pages' });
    const logs: HabitLog[] = [
      { id: 'l-1', habitId: 'h-read', date: '2026-11-25', value: 30, completed: true, updatedAt: '' },
      { id: 'l-2', habitId: 'h-read', date: '2026-11-26', value: 30, completed: true, updatedAt: '' },
    ];
    const res = computeDashboardGuidance(
      makeBaseInput({
        habits: [habit],
        habitLogs: logs,
      }),
    );
    assert.equal(res.primaryAction.kind, 'habit_scheduled');
    assert.equal(res.primaryAction.contextTag, 'Protect Streak');
    assert.match(res.primaryAction.whyItMatters, /2-day streak/);
  });

  it('surfaces goal milestone progress accurately and enters all-clear state when everything is done', () => {
    const goal = makeGoal();
    const milestones: GoalMilestone[] = [
      { id: 'ms-1', goalId: goal.id, title: 'Finish research', completed: true, order: 0 },
      { id: 'ms-2', goalId: goal.id, title: 'Publish v1', completed: false, dueDate: '2026-12-05', order: 1 },
    ];
    const habit = makeHabit({ id: 'h-done', targetValue: 1, unit: 'session' });
    const logs: HabitLog[] = [
      { id: 'l-done', habitId: 'h-done', date: '2026-11-27', value: 1, completed: true, updatedAt: '' },
    ];

    const withMilestone = computeDashboardGuidance(
      makeBaseInput({
        goals: [goal],
        milestones,
        habits: [habit],
        habitLogs: logs,
      }),
    );
    assert.equal(withMilestone.activeGoals[0].progressPercent, 50);
    assert.equal(withMilestone.primaryAction.kind, 'goal_milestone');
    assert.equal(withMilestone.primaryAction.title, 'Publish v1');

    // When milestones are also completed and focus goal is met -> all_clear
    const allClear = computeDashboardGuidance(
      makeBaseInput({
        goals: [{ ...goal, status: 'completed' }],
        milestones: milestones.map((m) => ({ ...m, completed: true })),
        habits: [habit],
        habitLogs: logs,
        tasks: [makeTask({ completed: true })],
        focusSessions: [
          {
            id: 'f-1',
            date: '2026-11-27',
            durationMinutes: 60,
            mode: 'deep',
            startedAt: '2026-11-27T09:00:00Z',
            intention: 'Ship v1',
            completed: true,
            distractionsCount: 0,
          },
        ],
      }),
    );
    assert.equal(allClear.primaryAction.kind, 'all_clear');
    assert.equal(allClear.dailySummary.overallProgressPercent, 100);
  });

  it('caps topTodayItems to at most 4 concise items to prevent dashboard overload', () => {
    const tasks = Array.from({ length: 6 }, (_, i) =>
      makeTask({ id: `t-${i}`, title: `Task ${i}`, priority: i === 0 ? 'high' : 'medium', order: i }),
    );
    const habits = Array.from({ length: 4 }, (_, i) =>
      makeHabit({ id: `h-${i}`, name: `Habit ${i}`, targetValue: 10, unit: 'pages' }),
    );
    const res = computeDashboardGuidance(makeBaseInput({ tasks, habits }));
    assert.ok(res.topTodayItems.length <= 4);
    assert.equal(res.dailySummary.tasksTotalToday, 6);
    assert.equal(res.dailySummary.habitsScheduled, 4);
  });
});
