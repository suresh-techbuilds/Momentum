import { describe, expect, it } from 'vitest';
import {
  computeNextRecurrenceDate,
  filterAndSortTasks,
  formatRecurrenceLabel,
  isTaskDueToday,
  isTaskOverdue,
  projectTaskOccurrences,
} from '@/modules/tasks/taskLogic';
import type { Task } from '@/database/types';

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: 'task-1',
    categoryId: 'cat-coding',
    goalId: null,
    milestoneId: null,
    title: 'Solve 2 LeetCode Mediums',
    notes: 'Dynamic programming set',
    priority: 'medium',
    status: 'pending',
    dueDate: '2027-01-01',
    dueTime: '20:00',
    estimatedMinutes: 45,
    recurrenceRule: 'none',
    recurrenceDays: null,
    recurrenceEndDate: null,
    parentRecurringId: null,
    sortOrder: 0,
    completedAt: null,
    createdAt: '2027-01-01T00:00:00Z',
    updatedAt: '2027-01-01T00:00:00Z',
    ...overrides,
  };
}

describe('taskLogic', () => {
  it('detects overdue and due-today tasks accurately', () => {
    expect(isTaskOverdue(makeTask({ dueDate: '2026-12-31' }), '2027-01-01')).toBe(true);
    expect(isTaskOverdue(makeTask({ dueDate: '2026-12-31', status: 'completed' }), '2027-01-01')).toBe(false);
    expect(isTaskDueToday(makeTask({ dueDate: '2027-01-01' }), '2027-01-01')).toBe(true);
    expect(isTaskDueToday(makeTask({ dueDate: '2027-01-01', status: 'cancelled' }), '2027-01-01')).toBe(false);
  });

  it('computes next recurrence dates across daily, weekdays, mon_sat, weekly, and monthly rules', () => {
    // 2027-01-01 is Friday
    expect(computeNextRecurrenceDate('2027-01-01', 'none')).toBeNull();
    expect(computeNextRecurrenceDate('2027-01-01', 'daily')).toBe('2027-01-02');
    expect(computeNextRecurrenceDate('2027-01-01', 'weekdays')).toBe('2027-01-04'); // skips Sat & Sun
    expect(computeNextRecurrenceDate('2027-01-02', 'mon_sat')).toBe('2027-01-04'); // Saturday -> Monday
    expect(computeNextRecurrenceDate('2027-01-01', 'weekly')).toBe('2027-01-08');
    expect(computeNextRecurrenceDate('2027-01-01', 'weekly', [1, 3, 5])).toBe('2027-01-04');
    expect(computeNextRecurrenceDate('2027-01-31', 'monthly')).toBe('2027-02-28');
  });

  it('projects recurring occurrences within a calendar window and honors recurrenceEndDate', () => {
    const task = makeTask({
      dueDate: '2027-01-01',
      recurrenceRule: 'mon_sat',
      recurrenceEndDate: '2027-01-05',
    });
    const projected = projectTaskOccurrences(task, '2027-01-01', '2027-01-10');
    // Fri Jan 1, Sat Jan 2, (skip Sun Jan 3), Mon Jan 4, Tue Jan 5
    expect(projected).toEqual(['2027-01-01', '2027-01-02', '2027-01-04', '2027-01-05']);
  });

  it('filters and sorts tasks placing overdue first, then due date, then priority, then completed last', () => {
    const tasks: Task[] = [
      makeTask({ id: 'done', status: 'completed', dueDate: '2026-12-30', priority: 'critical' }),
      makeTask({ id: 'later', dueDate: '2027-01-05', priority: 'critical' }),
      makeTask({ id: 'today-low', dueDate: '2027-01-01', priority: 'low' }),
      makeTask({ id: 'today-high', dueDate: '2027-01-01', priority: 'high' }),
      makeTask({ id: 'overdue', dueDate: '2026-12-31', priority: 'low' }),
    ];

    const sorted = filterAndSortTasks(tasks, { todayStr: '2027-01-01' });
    expect(sorted.map((t) => t.id)).toEqual(['overdue', 'today-high', 'today-low', 'later', 'done']);

    const overdueOnly = filterAndSortTasks(tasks, { todayStr: '2027-01-01', status: 'overdue' });
    expect(overdueOnly.map((t) => t.id)).toEqual(['overdue']);
  });

  it('formats recurrence labels cleanly', () => {
    expect(formatRecurrenceLabel('mon_sat')).toBe('Mon–Sat');
    expect(formatRecurrenceLabel('weekdays')).toBe('Mon–Fri');
    expect(formatRecurrenceLabel('none')).toBe('One-time');
  });
});
