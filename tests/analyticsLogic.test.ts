import { describe, expect, it } from 'vitest';
import {
  buildCategoryDistribution,
  buildLeetcodeHistorySeries,
  buildMonthlyCompletionSeries,
  buildProductivityTrend,
  buildTopGoalsProgress,
  buildWeeklyCompletionSeries,
  computeCompletionStats,
} from '@/modules/analytics/analyticsLogic';
import type { Category, CompletionRecord, FocusSession, Goal, Task } from '@/database/types';

describe('analyticsLogic', () => {
  const categories: Category[] = [
    {
      id: 'cat-coding',
      name: 'Coding & Skills',
      slug: 'coding-skills',
      description: '',
      colorToken: '--accent-primary',
      icon: 'code',
      sortOrder: 0,
      isSystem: true,
      createdAt: '2027-01-01T00:00:00Z',
    },
  ];

  const goals: Goal[] = [
    {
      id: 'g1',
      categoryId: 'cat-coding',
      title: 'Solve 600 LeetCode Problems in 2027',
      description: '',
      priority: 'critical',
      status: 'in_progress',
      startDate: '2027-01-01',
      targetDate: '2027-12-31',
      targetValue: 600,
      currentValue: 60,
      unit: 'problems',
      progressPercent: 10,
      manualProgressOverride: false,
      isLeetcodeTracker: true,
      notes: '',
      createdAt: '2027-01-01T00:00:00Z',
      updatedAt: '2027-01-01T00:00:00Z',
    },
  ];

  const completions: CompletionRecord[] = [
    {
      id: 'c1',
      entityType: 'task',
      entityId: 't1',
      categoryId: 'cat-coding',
      quantity: 2,
      completedAt: '2027-01-05T10:00:00Z',
      localDate: '2027-01-05',
      notes: '',
    },
    {
      id: 'c2',
      entityType: 'leetcode',
      entityId: 'g1',
      categoryId: 'cat-coding',
      quantity: 5,
      completedAt: '2027-01-04T15:00:00Z',
      localDate: '2027-01-04',
      notes: '',
    },
    {
      id: 'c3',
      entityType: 'leetcode',
      entityId: 'g1',
      categoryId: 'cat-coding',
      quantity: 3,
      completedAt: '2027-01-05T15:00:00Z',
      localDate: '2027-01-05',
      notes: '',
    },
  ];

  const focusSessions: FocusSession[] = [
    {
      id: 'f1',
      taskId: null,
      goalId: 'g1',
      categoryId: 'cat-coding',
      label: 'DSA Block',
      plannedMinutes: 60,
      actualMinutes: 60,
      startedAt: '2027-01-05T14:00:00.000Z', // 19:30 IST on 2027-01-05
      endedAt: '2027-01-05T15:00:00.000Z',
      status: 'completed',
      notes: '',
    },
    {
      id: 'f2',
      taskId: null,
      goalId: 'g1',
      categoryId: 'cat-coding',
      label: 'Cancelled',
      plannedMinutes: 30,
      actualMinutes: 15,
      startedAt: '2027-01-05T16:00:00.000Z',
      endedAt: '2027-01-05T16:15:00.000Z',
      status: 'cancelled',
      notes: '',
    },
  ];

  const tasks: Task[] = [
    {
      id: 't1',
      categoryId: 'cat-coding',
      goalId: 'g1',
      milestoneId: null,
      title: 'Done task',
      notes: '',
      priority: 'high',
      status: 'completed',
      dueDate: '2027-01-05',
      dueTime: null,
      estimatedMinutes: 30,
      recurrenceRule: 'none',
      recurrenceDays: null,
      recurrenceEndDate: null,
      parentRecurringId: null,
      sortOrder: 0,
      completedAt: '2027-01-05T10:00:00Z',
      createdAt: '2027-01-01T00:00:00Z',
      updatedAt: '2027-01-05T10:00:00Z',
    },
    {
      id: 't2',
      categoryId: 'cat-coding',
      goalId: 'g1',
      milestoneId: null,
      title: 'Overdue task',
      notes: '',
      priority: 'high',
      status: 'pending',
      dueDate: '2027-01-04',
      dueTime: null,
      estimatedMinutes: 30,
      recurrenceRule: 'none',
      recurrenceDays: null,
      recurrenceEndDate: null,
      parentRecurringId: null,
      sortOrder: 1,
      completedAt: null,
      createdAt: '2027-01-01T00:00:00Z',
      updatedAt: '2027-01-01T00:00:00Z',
    },
  ];

  it('builds weekly, monthly, trend, category, top-goals, and LeetCode cumulative series', () => {
    const weekly = buildWeeklyCompletionSeries(completions, focusSessions, '2027-01-05', 'Asia/Kolkata');
    expect(weekly).toHaveLength(7);
    expect(weekly[6]).toMatchObject({ date: '2027-01-05', completedTasks: 2, focusMinutes: 60 });

    const monthly = buildMonthlyCompletionSeries(completions, focusSessions, 2027, 'Asia/Kolkata');
    expect(monthly).toHaveLength(12);
    expect(monthly[0]).toMatchObject({ month: '2027-01', completedTasks: 2, focusHours: 1 });

    const trend = buildProductivityTrend(completions, '2027-01-05', 14);
    expect(trend).toHaveLength(14);
    expect(trend[13].completedTasks).toBe(2);

    const dist = buildCategoryDistribution(categories, goals, completions);
    expect(dist[0]).toMatchObject({ goalsCount: 1, completedTasks: 2, avgProgress: 10 });

    const top = buildTopGoalsProgress(goals, categories, 5);
    expect(top[0].progress).toBe(10);
    expect(top[0].title.length).toBeLessThanOrEqual(25);

    const lc = buildLeetcodeHistorySeries(completions);
    expect(lc.map((p) => ({ date: p.date, cumulative: p.cumulative }))).toEqual([
      { date: '2027-01-04', cumulative: 5 },
      { date: '2027-01-05', cumulative: 8 },
    ]);
  });

  it('computes accurate task and focus session summary metrics', () => {
    const stats = computeCompletionStats(tasks, focusSessions, '2027-01-05', 'Asia/Kolkata');
    expect(stats).toEqual({
      totalTasks: 2,
      completedTasks: 1,
      pendingTasks: 1,
      overdueTasks: 1,
      completionRate: 50,
      totalFocusMinutes: 60,
      focusSessionsCount: 1,
      todayFocusMinutes: 60,
    });
  });
});
