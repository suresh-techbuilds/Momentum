import type { Priority, RecurrenceRule, Task, TaskStatus } from '@/database/types';
import { addDays, addMonths, getWeekday } from '@/services/dateService';

const PRIORITY_WEIGHT: Record<Priority, number> = {
  critical: 4,
  high: 3,
  medium: 2,
  low: 1,
};

export function isTaskOverdue(task: Task, todayStr: string): boolean {
  if (task.status === 'completed' || task.status === 'cancelled') return false;
  if (!task.dueDate) return false;
  return task.dueDate < todayStr;
}

export function isTaskDueToday(task: Task, todayStr: string): boolean {
  if (task.status === 'completed' || task.status === 'cancelled') return false;
  return task.dueDate === todayStr;
}

export function computeNextRecurrenceDate(
  baseDateStr: string,
  rule: RecurrenceRule,
  recurrenceDays?: number[] | null
): string | null {
  if (rule === 'none') return null;

  if (rule === 'daily') return addDays(baseDateStr, 1);

  if (rule === 'weekdays') {
    let cursor = addDays(baseDateStr, 1);
    while ([0, 6].includes(getWeekday(cursor))) {
      cursor = addDays(cursor, 1);
    }
    return cursor;
  }

  if (rule === 'mon_sat') {
    let cursor = addDays(baseDateStr, 1);
    while (getWeekday(cursor) === 0) {
      cursor = addDays(cursor, 1);
    }
    return cursor;
  }

  if (rule === 'weekly') {
    if (recurrenceDays && recurrenceDays.length > 0) {
      const allowed = new Set(recurrenceDays);
      for (let i = 1; i <= 7; i += 1) {
        const candidate = addDays(baseDateStr, i);
        if (allowed.has(getWeekday(candidate))) return candidate;
      }
    }
    return addDays(baseDateStr, 7);
  }

  if (rule === 'monthly') {
    return addMonths(baseDateStr, 1);
  }

  return null;
}

export function projectTaskOccurrences(
  task: Task,
  rangeStartStr: string,
  rangeEndStr: string
): string[] {
  if (!task.dueDate) return [];
  const dates: string[] = [];

  if (task.dueDate >= rangeStartStr && task.dueDate <= rangeEndStr) {
    dates.push(task.dueDate);
  }

  if (task.recurrenceRule === 'none' || task.status === 'cancelled') {
    return dates;
  }

  const endBound =
    task.recurrenceEndDate && task.recurrenceEndDate < rangeEndStr
      ? task.recurrenceEndDate
      : rangeEndStr;

  let cursor = task.dueDate;
  let guard = 0;
  while (guard < 400) {
    guard += 1;
    const next = computeNextRecurrenceDate(cursor, task.recurrenceRule, task.recurrenceDays);
    if (!next || next > endBound) break;
    if (next >= rangeStartStr && next <= rangeEndStr && !dates.includes(next)) {
      dates.push(next);
    }
    cursor = next;
  }

  return dates;
}

export interface TaskFilterOptions {
  search?: string;
  categoryId?: string;
  goalId?: string;
  priority?: Priority | 'all';
  status?: TaskStatus | 'all' | 'active' | 'overdue';
  todayStr: string;
}

export function filterAndSortTasks(tasks: Task[], opts: TaskFilterOptions): Task[] {
  const query = (opts.search ?? '').trim().toLowerCase();

  const filtered = tasks.filter((t) => {
    if (query) {
      const hay = `${t.title} ${t.notes}`.toLowerCase();
      if (!hay.includes(query)) return false;
    }
    if (opts.categoryId && opts.categoryId !== 'all' && t.categoryId !== opts.categoryId) {
      return false;
    }
    if (opts.goalId && opts.goalId !== 'all' && t.goalId !== opts.goalId) {
      return false;
    }
    if (opts.priority && opts.priority !== 'all' && t.priority !== opts.priority) {
      return false;
    }
    if (opts.status === 'active') {
      if (t.status === 'completed' || t.status === 'cancelled') return false;
    } else if (opts.status === 'overdue') {
      if (!isTaskOverdue(t, opts.todayStr)) return false;
    } else if (opts.status && opts.status !== 'all' && t.status !== opts.status) {
      return false;
    }
    return true;
  });

  return filtered.sort((a, b) => {
    const aDone = a.status === 'completed' || a.status === 'cancelled' ? 1 : 0;
    const bDone = b.status === 'completed' || b.status === 'cancelled' ? 1 : 0;
    if (aDone !== bDone) return aDone - bDone;

    const aOver = isTaskOverdue(a, opts.todayStr) ? 0 : 1;
    const bOver = isTaskOverdue(b, opts.todayStr) ? 0 : 1;
    if (aOver !== bOver) return aOver - bOver;

    if (a.dueDate && b.dueDate && a.dueDate !== b.dueDate) {
      return a.dueDate.localeCompare(b.dueDate);
    }
    if (a.dueDate && !b.dueDate) return -1;
    if (!a.dueDate && b.dueDate) return 1;

    return PRIORITY_WEIGHT[b.priority] - PRIORITY_WEIGHT[a.priority];
  });
}

export function formatRecurrenceLabel(rule: RecurrenceRule): string {
  switch (rule) {
    case 'daily':
      return 'Daily';
    case 'weekdays':
      return 'Mon–Fri';
    case 'mon_sat':
      return 'Mon–Sat';
    case 'weekly':
      return 'Weekly';
    case 'monthly':
      return 'Monthly';
    default:
      return 'One-time';
  }
}
