import type { Goal, Milestone, Task } from '@/database/types';

export function calculateGoalProgress(
  goal: Goal,
  milestones: Milestone[],
  linkedTasks: Task[]
): number {
  if (goal.status === 'completed') return 100;
  if (goal.manualProgressOverride) {
    return clampPercent(goal.progressPercent);
  }
  if (goal.isLeetcodeTracker || (goal.unit !== '%' && goal.targetValue > 0)) {
    return clampPercent((goal.currentValue / Math.max(goal.targetValue, 1)) * 100);
  }
  if (milestones.length > 0) {
    const completed = milestones.filter((m) => m.isCompleted).length;
    return clampPercent((completed / milestones.length) * 100);
  }
  const activeTasks = linkedTasks.filter((t) => t.status !== 'cancelled');
  if (activeTasks.length > 0) {
    const completed = activeTasks.filter((t) => t.status === 'completed').length;
    return clampPercent((completed / activeTasks.length) * 100);
  }
  if (goal.targetValue > 0) {
    return clampPercent((goal.currentValue / goal.targetValue) * 100);
  }
  return 0;
}

export function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value * 10) / 10));
}

export function deriveGoalStatus(goal: Goal, computedPercent: number): Goal['status'] {
  if (goal.status === 'archived' || goal.status === 'paused') return goal.status;
  if (computedPercent >= 100) return 'completed';
  if (computedPercent > 0) return 'in_progress';
  return 'not_started';
}

export function summarizeGoalsOverall(goals: Goal[]): {
  total: number;
  completed: number;
  inProgress: number;
  notStarted: number;
  averageProgress: number;
} {
  const active = goals.filter((g) => g.status !== 'archived');
  if (active.length === 0) {
    return { total: 0, completed: 0, inProgress: 0, notStarted: 0, averageProgress: 0 };
  }
  const completed = active.filter((g) => g.status === 'completed').length;
  const inProgress = active.filter((g) => g.status === 'in_progress').length;
  const notStarted = active.filter((g) => g.status === 'not_started').length;
  const averageProgress = clampPercent(
    active.reduce((acc, g) => acc + g.progressPercent, 0) / active.length
  );
  return { total: active.length, completed, inProgress, notStarted, averageProgress };
}

export function getGoalDeadlinesSoon(goals: Goal[], todayStr: string, withinDays = 45): Goal[] {
  return goals
    .filter((g) => g.status !== 'completed' && g.status !== 'archived' && g.targetDate)
    .filter((g) => {
      const target = g.targetDate as string;
      return target >= todayStr && diffDays(todayStr, target) <= withinDays;
    })
    .sort((a, b) => (a.targetDate ?? '').localeCompare(b.targetDate ?? ''));
}

function diffDays(a: string, b: string): number {
  const da = Date.parse(`${a}T00:00:00Z`);
  const db = Date.parse(`${b}T00:00:00Z`);
  return Math.round((db - da) / 86_400_000);
}
