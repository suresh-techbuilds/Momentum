import { describe, expect, it } from 'vitest';
import {
  calculateGoalProgress,
  clampPercent,
  deriveGoalStatus,
  getGoalDeadlinesSoon,
  summarizeGoalsOverall,
} from '@/modules/goals/goalLogic';
import type { Goal, Milestone, Task } from '@/database/types';

function makeGoal(overrides: Partial<Goal> = {}): Goal {
  return {
    id: 'goal-1',
    categoryId: 'cat-coding',
    title: 'Test Goal',
    description: '',
    priority: 'high',
    status: 'in_progress',
    startDate: '2027-01-01',
    targetDate: '2027-06-30',
    targetValue: 100,
    currentValue: 0,
    unit: '%',
    progressPercent: 0,
    manualProgressOverride: false,
    isLeetcodeTracker: false,
    notes: '',
    createdAt: '2027-01-01T00:00:00Z',
    updatedAt: '2027-01-01T00:00:00Z',
    ...overrides,
  };
}

function makeMilestone(id: string, isCompleted: boolean): Milestone {
  return {
    id,
    goalId: 'goal-1',
    title: `Milestone ${id}`,
    description: '',
    targetDate: '2027-03-01',
    isCompleted,
    completedAt: isCompleted ? '2027-02-01T00:00:00Z' : null,
    sortOrder: 0,
    createdAt: '2027-01-01T00:00:00Z',
  };
}

function makeTask(id: string, status: Task['status']): Task {
  return {
    id,
    categoryId: 'cat-coding',
    goalId: 'goal-1',
    milestoneId: null,
    title: `Task ${id}`,
    notes: '',
    priority: 'medium',
    status,
    dueDate: '2027-01-15',
    dueTime: null,
    estimatedMinutes: 30,
    recurrenceRule: 'none',
    recurrenceDays: null,
    recurrenceEndDate: null,
    parentRecurringId: null,
    sortOrder: 0,
    completedAt: status === 'completed' ? '2027-01-15T10:00:00Z' : null,
    createdAt: '2027-01-01T00:00:00Z',
    updatedAt: '2027-01-01T00:00:00Z',
  };
}

describe('goalLogic', () => {
  it('clamps percentages safely to [0, 100] with 1 decimal precision', () => {
    expect(clampPercent(-12)).toBe(0);
    expect(clampPercent(145)).toBe(100);
    expect(clampPercent(33.3333)).toBe(33.3);
    expect(clampPercent(Number.NaN)).toBe(0);
  });

  it('computes progress from completed status, manual override, and LeetCode counter', () => {
    expect(calculateGoalProgress(makeGoal({ status: 'completed' }), [], [])).toBe(100);
    expect(
      calculateGoalProgress(makeGoal({ manualProgressOverride: true, progressPercent: 67.4 }), [], [])
    ).toBe(67.4);
    expect(
      calculateGoalProgress(
        makeGoal({ isLeetcodeTracker: true, currentValue: 150, targetValue: 600, unit: 'problems' }),
        [],
        []
      )
    ).toBe(25);
  });

  it('computes progress from milestones before falling back to linked tasks', () => {
    const goal = makeGoal();
    const milestones = [makeMilestone('m1', true), makeMilestone('m2', true), makeMilestone('m3', false)];
    expect(calculateGoalProgress(goal, milestones, [makeTask('t1', 'pending')])).toBe(66.7);

    const tasks = [makeTask('t1', 'completed'), makeTask('t2', 'pending'), makeTask('t3', 'cancelled')];
    expect(calculateGoalProgress(goal, [], tasks)).toBe(50);
  });

  it('derives goal status while preserving archived and paused states', () => {
    expect(deriveGoalStatus(makeGoal({ status: 'archived' }), 100)).toBe('archived');
    expect(deriveGoalStatus(makeGoal({ status: 'paused' }), 50)).toBe('paused');
    expect(deriveGoalStatus(makeGoal({ status: 'not_started' }), 0)).toBe('not_started');
    expect(deriveGoalStatus(makeGoal({ status: 'not_started' }), 10)).toBe('in_progress');
    expect(deriveGoalStatus(makeGoal({ status: 'in_progress' }), 100)).toBe('completed');
  });

  it('summarizes active goals and filters upcoming deadlines', () => {
    const goals: Goal[] = [
      makeGoal({ id: 'g1', status: 'completed', progressPercent: 100, targetDate: '2027-01-10' }),
      makeGoal({ id: 'g2', status: 'in_progress', progressPercent: 50, targetDate: '2027-01-20' }),
      makeGoal({ id: 'g3', status: 'not_started', progressPercent: 0, targetDate: '2027-04-01' }),
      makeGoal({ id: 'g4', status: 'archived', progressPercent: 100, targetDate: '2027-01-12' }),
    ];

    const summary = summarizeGoalsOverall(goals);
    expect(summary).toEqual({
      total: 3,
      completed: 1,
      inProgress: 1,
      notStarted: 1,
      averageProgress: 50,
    });

    const soon = getGoalDeadlinesSoon(goals, '2027-01-01', 30);
    expect(soon.map((g) => g.id)).toEqual(['g2']);
  });
});
