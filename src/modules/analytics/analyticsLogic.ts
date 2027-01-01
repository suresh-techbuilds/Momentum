import type {
  Category,
  CompletionRecord,
  FocusSession,
  Goal,
  Task,
} from '@/database/types';
import { addDays, DEFAULT_TIMEZONE, formatShortDate, getLocalDateString } from '@/services/dateService';

export interface DailyMetricPoint {
  date: string;
  label: string;
  completedTasks: number;
  focusMinutes: number;
}

export interface MonthlyMetricPoint {
  month: string;
  label: string;
  completedTasks: number;
  focusHours: number;
}

export interface CategoryDistributionPoint {
  id: string;
  name: string;
  goalsCount: number;
  completedTasks: number;
  avgProgress: number;
}

export interface GoalProgressPoint {
  id: string;
  title: string;
  progress: number;
  category: string;
}

export interface LeetcodeHistoryPoint {
  date: string;
  label: string;
  added: number;
  cumulative: number;
}

function focusSessionLocalDate(session: FocusSession, timezone: string): string {
  const parsed = new Date(session.startedAt);
  if (Number.isNaN(parsed.getTime())) return session.startedAt.slice(0, 10);
  return getLocalDateString(parsed, timezone);
}

export function buildWeeklyCompletionSeries(
  completions: CompletionRecord[],
  focusSessions: FocusSession[],
  todayStr: string,
  timezone: string = DEFAULT_TIMEZONE
): DailyMetricPoint[] {
  const days = Array.from({ length: 7 }, (_, i) => addDays(todayStr, i - 6));
  return days.map((dateStr) => {
    const completedTasks = completions
      .filter((c) => c.entityType === 'task' && c.localDate === dateStr)
      .reduce((acc, c) => acc + c.quantity, 0);
    const focusMinutes = focusSessions
      .filter((f) => f.status === 'completed' && focusSessionLocalDate(f, timezone) === dateStr)
      .reduce((acc, f) => acc + f.actualMinutes, 0);
    return {
      date: dateStr,
      label: formatShortDate(dateStr),
      completedTasks,
      focusMinutes,
    };
  });
}

export function buildMonthlyCompletionSeries(
  completions: CompletionRecord[],
  focusSessions: FocusSession[],
  year: number = 2027,
  timezone: string = DEFAULT_TIMEZONE
): MonthlyMetricPoint[] {
  const names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return names.map((label, idx) => {
    const prefix = `${year}-${String(idx + 1).padStart(2, '0')}`;
    const completedTasks = completions
      .filter((c) => c.entityType === 'task' && c.localDate.startsWith(prefix))
      .reduce((acc, c) => acc + c.quantity, 0);
    const mins = focusSessions
      .filter((f) => f.status === 'completed' && focusSessionLocalDate(f, timezone).startsWith(prefix))
      .reduce((acc, f) => acc + f.actualMinutes, 0);
    return {
      month: prefix,
      label,
      completedTasks,
      focusHours: Math.round((mins / 60) * 10) / 10,
    };
  });
}

export function buildProductivityTrend(
  completions: CompletionRecord[],
  todayStr: string,
  daysCount: number = 14
): DailyMetricPoint[] {
  return Array.from({ length: daysCount }, (_, i) => {
    const dateStr = addDays(todayStr, i - (daysCount - 1));
    const completedTasks = completions
      .filter((c) => (c.entityType === 'task' || c.entityType === 'milestone') && c.localDate === dateStr)
      .reduce((acc, c) => acc + c.quantity, 0);
    return {
      date: dateStr,
      label: formatShortDate(dateStr),
      completedTasks,
      focusMinutes: 0,
    };
  });
}

export function buildCategoryDistribution(
  categories: Category[],
  goals: Goal[],
  completions: CompletionRecord[]
): CategoryDistributionPoint[] {
  return categories.map((cat) => {
    const catGoals = goals.filter((g) => g.categoryId === cat.id && g.status !== 'archived');
    const avgProgress =
      catGoals.length === 0
        ? 0
        : Math.round((catGoals.reduce((acc, g) => acc + g.progressPercent, 0) / catGoals.length) * 10) / 10;
    const completedTasks = completions
      .filter((c) => c.entityType === 'task' && c.categoryId === cat.id)
      .reduce((acc, c) => acc + c.quantity, 0);
    return {
      id: cat.id,
      name: cat.name,
      goalsCount: catGoals.length,
      completedTasks,
      avgProgress,
    };
  });
}

export function buildTopGoalsProgress(goals: Goal[], categories: Category[], limit = 10): GoalProgressPoint[] {
  const catMap = new Map(categories.map((c) => [c.id, c.name]));
  return goals
    .filter((g) => g.status !== 'archived')
    .sort((a, b) => b.progressPercent - a.progressPercent || a.title.localeCompare(b.title))
    .slice(0, limit)
    .map((g) => ({
      id: g.id,
      title: g.title.length > 26 ? `${g.title.slice(0, 24)}…` : g.title,
      progress: g.progressPercent,
      category: catMap.get(g.categoryId) ?? 'General',
    }));
}

export function buildLeetcodeHistorySeries(completions: CompletionRecord[]): LeetcodeHistoryPoint[] {
  const grouped = new Map<string, number>();
  for (const c of completions) {
    if (c.entityType !== 'leetcode') continue;
    grouped.set(c.localDate, (grouped.get(c.localDate) ?? 0) + c.quantity);
  }
  const sortedDates = Array.from(grouped.keys()).sort();
  let running = 0;
  return sortedDates.map((date) => {
    const added = grouped.get(date) ?? 0;
    running += added;
    return {
      date,
      label: formatShortDate(date),
      added,
      cumulative: Math.max(0, running),
    };
  });
}

export function computeCompletionStats(
  tasks: Task[],
  focusSessions: FocusSession[],
  todayStr: string,
  timezone: string = DEFAULT_TIMEZONE
): {
  totalTasks: number;
  completedTasks: number;
  pendingTasks: number;
  overdueTasks: number;
  completionRate: number;
  totalFocusMinutes: number;
  focusSessionsCount: number;
  todayFocusMinutes: number;
} {
  const nonCancelled = tasks.filter((t) => t.status !== 'cancelled');
  const completedTasks = nonCancelled.filter((t) => t.status === 'completed').length;
  const pendingTasks = nonCancelled.filter((t) => t.status === 'pending' || t.status === 'in_progress').length;
  const overdueTasks = nonCancelled.filter(
    (t) => (t.status === 'pending' || t.status === 'in_progress') && Boolean(t.dueDate && t.dueDate < todayStr)
  ).length;
  const completionRate =
    nonCancelled.length === 0 ? 0 : Math.round((completedTasks / nonCancelled.length) * 1000) / 10;

  const doneSessions = focusSessions.filter((f) => f.status === 'completed');
  const totalFocusMinutes = doneSessions.reduce((acc, f) => acc + f.actualMinutes, 0);
  const todayFocusMinutes = doneSessions
    .filter((f) => focusSessionLocalDate(f, timezone) === todayStr)
    .reduce((acc, f) => acc + f.actualMinutes, 0);

  return {
    totalTasks: nonCancelled.length,
    completedTasks,
    pendingTasks,
    overdueTasks,
    completionRate,
    totalFocusMinutes,
    focusSessionsCount: doneSessions.length,
    todayFocusMinutes,
  };
}
