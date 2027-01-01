import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import {
  Activity,
  AlertCircle,
  ArrowRight,
  Bell,
  CalendarClock,
  Check,
  CheckCircle2,
  CheckSquare,
  Flame,
  Plus,
  Target,
  Timer,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Badge,
  EmptyState,
  LeetCodeWidget,
  PriorityBadge,
  ProgressBar,
  ProgressRing,
  ReminderBanner,
  StatCard,
} from '@/components';
import type { NavRoute, Priority } from '@/database/types';
import { buildWeeklyCompletionSeries, computeCompletionStats } from '@/modules/analytics/analyticsLogic';
import { getGoalDeadlinesSoon, summarizeGoalsOverall } from '@/modules/goals/goalLogic';
import { getEffectiveReminderTime } from '@/modules/reminders/reminderLogic';
import { isTaskDueToday, isTaskOverdue } from '@/modules/tasks/taskLogic';
import { useApp } from '@/services/appContext';
import { TimeInstrument } from '@/components/TimeInstrument';
import {
  formatDateTimeLabel,
  formatDisplayDate,
  getDaysDifference,
  getWeekday,
} from '@/services/dateService';

const TOOLTIP_STYLE = {
  backgroundColor: '#192426',
  border: '1px solid rgba(190, 235, 225, 0.22)',
  borderRadius: '10px',
  color: '#E8F0EE',
  fontSize: '0.78rem',
};

export function DashboardPage({ onNavigate }: { onNavigate: (route: NavRoute) => void }) {
  const {
    categories,
    goals,
    tasks,
    schedules,
    reminders,
    completions,
    focusSessions,
    activityHistory,
    settings,
    todayStr,
    createTask,
    toggleTaskComplete,
    pushToast,
  } = useApp();

  const [quickTitle, setQuickTitle] = useState('');
  const [quickPriority, setQuickPriority] = useState<Priority>('medium');
  const [quickGoalId, setQuickGoalId] = useState('');
  const [quickRepeatDaily, setQuickRepeatDaily] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const goalSummary = useMemo(() => summarizeGoalsOverall(goals), [goals]);
  const taskStats = useMemo(
    () => computeCompletionStats(tasks, focusSessions, todayStr, settings.timezone),
    [focusSessions, settings.timezone, tasks, todayStr]
  );
  const weeklySeries = useMemo(
    () => buildWeeklyCompletionSeries(completions, focusSessions, todayStr, settings.timezone),
    [completions, focusSessions, settings.timezone, todayStr]
  );
  const upcomingDeadlines = useMemo(
    () => getGoalDeadlinesSoon(goals, todayStr, 60).slice(0, 5),
    [goals, todayStr]
  );

  const todayWeekday = getWeekday(todayStr);
  const todaySchedules = useMemo(
    () =>
      schedules
        .filter((s) => s.isActive && s.daysOfWeek.includes(todayWeekday))
        .sort((a, b) => {
          if (a.isFlexible !== b.isFlexible) return a.isFlexible ? 1 : -1;
          return (a.startTime ?? '99:99').localeCompare(b.startTime ?? '99:99');
        }),
    [schedules, todayWeekday]
  );

  const priorityTasks = useMemo(() => {
    const overdue = tasks.filter((t) => isTaskOverdue(t, todayStr));
    const dueToday = tasks.filter((t) => isTaskDueToday(t, todayStr));
    const openOther = tasks.filter(
      (t) => t.status !== 'completed' && t.status !== 'cancelled' && !isTaskOverdue(t, todayStr) && !isTaskDueToday(t, todayStr)
    );
    return [...overdue, ...dueToday, ...openOther].slice(0, 7);
  }, [tasks, todayStr]);

  const upcomingReminders = useMemo(
    () =>
      reminders
        .filter((r) => r.status === 'scheduled' || r.status === 'snoozed')
        .sort((a, b) => getEffectiveReminderTime(a) - getEffectiveReminderTime(b))
        .slice(0, 4),
    [reminders]
  );

  const categoryMap = useMemo(() => new Map(categories.map((c) => [c.id, c.name])), [categories]);
  const activeGoals = useMemo(() => goals.filter((g) => g.status !== 'archived'), [goals]);
  const dueTodayCount = useMemo(() => tasks.filter((t) => isTaskDueToday(t, todayStr)).length, [tasks, todayStr]);

  const handleQuickAdd = async (e: FormEvent) => {
    e.preventDefault();
    const title = quickTitle.trim();
    if (title.length < 2) {
      pushToast('Task title too short', 'Enter at least 2 characters to add a task.', 'warning');
      return;
    }
    setSubmitting(true);
    try {
      const linkedGoal = goals.find((g) => g.id === quickGoalId);
      await createTask({
        title,
        priority: quickPriority,
        dueDate: todayStr,
        goalId: linkedGoal?.id ?? null,
        categoryId: linkedGoal?.categoryId ?? null,
        recurrenceRule: quickRepeatDaily ? 'daily' : 'none',
      });
      setQuickTitle('');
      setQuickPriority('medium');
      setQuickGoalId('');
      setQuickRepeatDaily(false);
    } catch (err) {
      pushToast('Could not add task', err instanceof Error ? err.message : 'Validation failed.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="stack-md dashboard-page">
      <div className="page-header">
        <div className="page-header-copy">
          <span className="page-eyebrow">Command Center · {formatDisplayDate(todayStr, settings.timezone)}</span>
          <h1>MOMENTUM Dashboard</h1>
          <p className="page-subtitle">
            Make today count. Focus on the next task, then build toward the bigger goals.
          </p>
        </div>
        <div className="page-actions">
          <button type="button" className="btn" onClick={() => onNavigate('goals')}>
            <Target size={15} /> Goals
          </button>
          <button type="button" className="btn btn-primary" onClick={() => onNavigate('tasks')}>
            <Plus size={15} /> Manage Tasks
          </button>
        </div>
      </div>

      <TimeInstrument />

      <ReminderBanner />

      {taskStats.overdueTasks > 0 && settings.overdueAlertsEnabled && (
        <div className="notice-banner danger" role="alert">
          <AlertCircle size={16} color="var(--accent-danger)" style={{ flexShrink: 0, marginTop: 1 }} />
          <div style={{ flex: 1 }}>
            <strong>{taskStats.overdueTasks} overdue task{taskStats.overdueTasks === 1 ? '' : 's'}</strong> need attention.
            Review and reschedule or complete them in Tasks.
          </div>
          <button type="button" className="btn btn-sm btn-danger" onClick={() => onNavigate('tasks')}>
            Review
          </button>
        </div>
      )}

      <div className="stats-grid">
        <StatCard
          label="Goal Completion"
          value={`${goalSummary.averageProgress}%`}
          meta={`${goalSummary.completed} / ${goalSummary.total} goals completed`}
          icon={<Target size={16} />}
          onClick={() => onNavigate('goals')}
        />
        <StatCard
          label="Due Today"
          value={dueTodayCount}
          meta={`${taskStats.pendingTasks} active tasks total`}
          icon={<CheckSquare size={16} />}
          tone={dueTodayCount > 0 ? 'aqua' : 'neutral'}
        />
        <StatCard
          label="Overdue"
          value={taskStats.overdueTasks}
          meta={`${taskStats.completedTasks} completed all-time`}
          icon={<AlertCircle size={16} />}
          tone={taskStats.overdueTasks > 0 ? 'danger' : 'neutral'}
        />
        <StatCard
          label="Focus Today"
          value={`${taskStats.todayFocusMinutes}m`}
          meta={`${taskStats.totalFocusMinutes}m across ${taskStats.focusSessionsCount} sessions`}
          icon={<Timer size={16} />}
          tone="champagne"
        />
      </div>

      <div className="grid-asymmetric">
        <div className="surface-card hero-card">
          <div className="card-header">
            <div>
              <div className="card-title">Annual Momentum Snapshot</div>
              <div className="card-subtitle">Weighted average across {goalSummary.total} active goals in {categories.length} categories</div>
            </div>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => onNavigate('goals')}>
              View all <ArrowRight size={13} />
            </button>
          </div>
          <div className="ring-card">
            <ProgressRing value={goalSummary.averageProgress} size={118} strokeWidth={10} centerLabel="Overall" />
            <div className="stack-sm" style={{ flex: 1, minWidth: 180 }}>
              <div className="row-between text-xs">
                <span className="text-secondary">Completed</span>
                <Badge tone="aqua">{goalSummary.completed}</Badge>
              </div>
              <div className="row-between text-xs">
                <span className="text-secondary">In Progress</span>
                <Badge tone="info">{goalSummary.inProgress}</Badge>
              </div>
              <div className="row-between text-xs">
                <span className="text-secondary">Not Started</span>
                <Badge>{goalSummary.notStarted}</Badge>
              </div>
              <ProgressBar
                value={taskStats.completionRate}
                label={`Task Completion Rate (${taskStats.completedTasks}/${taskStats.totalTasks})`}
                size="sm"
                tone="champagne"
              />
            </div>
          </div>
        </div>

        <LeetCodeWidget compact />
      </div>

      <div className="grid-asymmetric dashboard-task-capture">
        <div className="surface-card">
          <div className="card-header">
            <div>
              <div className="card-title">Today's Focus</div>
              <div className="card-subtitle">Choose the next task. Small, consistent progress builds bigger goals.</div>
            </div>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => onNavigate('tasks')}>
              Open Tasks <ArrowRight size={13} />
            </button>
          </div>

          <form className="row-gap" onSubmit={(e) => void handleQuickAdd(e)}>
            <input
              type="text"
              className="input"
              style={{ flex: '1 1 210px', minWidth: 160 }}
              placeholder="Add a task for today…"
              value={quickTitle}
              onChange={(e) => setQuickTitle(e.target.value)}
              aria-label="Quick add task title"
            />
            <select
              className="select"
              style={{ width: 112 }}
              value={quickPriority}
              onChange={(e) => setQuickPriority(e.target.value as Priority)}
              aria-label="Quick add task priority"
            >
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="critical">Critical</option>
            </select>
            <select
              className="select"
              style={{ maxWidth: 170 }}
              value={quickGoalId}
              onChange={(e) => setQuickGoalId(e.target.value)}
              aria-label="Link quick task to goal"
            >
              <option value="">No goal link</option>
              {activeGoals.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.title}
                </option>
              ))}
            </select>
            <label className="row-gap text-xs text-secondary" style={{ gap: 6, whiteSpace: 'nowrap' }}>
              <input type="checkbox" checked={quickRepeatDaily} onChange={(e) => setQuickRepeatDaily(e.target.checked)} />
              Repeat daily
            </label>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              <Plus size={15} /> Add
            </button>
          </form>

          {priorityTasks.length === 0 ? (
            <EmptyState
              icon={<CheckCircle2 size={18} />}
              title="Queue is clear"
              description="No open tasks yet. Capture one above or add recurring study and fitness tasks in the Tasks view."
            />
          ) : (
            <div className="list-stack">
              {priorityTasks.map((task) => {
                const overdue = isTaskOverdue(task, todayStr);
                const done = task.status === 'completed';
                return (
                  <div
                    key={task.id}
                    className={`task-row ${overdue ? 'overdue' : ''} ${done ? 'completed' : ''}`}
                    style={{ padding: '10px 12px' }}
                  >
                    <button
                      type="button"
                      className={`task-checkbox ${done ? 'checked' : ''}`}
                      onClick={() => void toggleTaskComplete(task.id)}
                      aria-label={`Mark "${task.title}" as ${done ? 'incomplete' : 'complete'}`}
                    >
                      {done && <Check size={13} strokeWidth={3} />}
                    </button>
                    <div className="task-body">
                      <div className="task-title">{task.title}</div>
                      <div className="task-meta">
                        <PriorityBadge priority={task.priority} />
                        {task.dueDate && (
                          <span className={overdue ? 'text-danger' : ''}>
                            {overdue ? 'Overdue · ' : ''}
                            {task.dueDate}
                            {task.dueTime ? ` ${task.dueTime}` : ''}
                          </span>
                        )}
                        {task.categoryId && <span>{categoryMap.get(task.categoryId) ?? ''}</span>}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="surface-card">
          <div className="card-header">
            <div>
              <div className="card-title">Today&apos;s Daily Rhythm</div>
              <div className="card-subtitle">Study style: {settings.studyStyle}</div>
            </div>
            <CalendarClock size={16} color="var(--accent-secondary)" />
          </div>
          {todaySchedules.length === 0 ? (
            <EmptyState
              icon={<CalendarClock size={18} />}
              title="No blocks scheduled today"
              description="Configure your wake, college, study, fitness, and bedtime rhythm in Calendar."
              action={
                <button type="button" className="btn btn-sm" onClick={() => onNavigate('calendar')}>
                  Configure Rhythm
                </button>
              }
            />
          ) : (
            <div className="stack-sm">
              {todaySchedules.map((sch) => (
                <div key={sch.id} className="schedule-item">
                  <span className={`schedule-time ${sch.isFlexible ? 'flexible' : ''}`}>
                    {sch.isFlexible
                      ? 'Flexible'
                      : sch.endTime
                      ? `${sch.startTime}–${sch.endTime}`
                      : sch.startTime ?? '—'}
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: '0.82rem', fontWeight: 500, color: 'var(--text-primary)' }}>
                      {sch.label}
                    </div>
                    {sch.notes && (
                      <div className="text-muted" style={{ fontSize: '0.72rem', marginTop: 2 }}>
                        {sch.notes}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="grid-2">
        <div className="surface-card">
          <div className="card-header">
            <div>
              <div className="card-title">7-Day Execution Pulse</div>
              <div className="card-subtitle">Completed tasks &amp; focus minutes (local timezone)</div>
            </div>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => onNavigate('analytics')}>
              Analytics <ArrowRight size={13} />
            </button>
          </div>
          <div className="chart-box">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={weeklySeries} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                <CartesianGrid stroke="rgba(190,235,225,0.08)" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="label" tick={{ fill: '#889D98', fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: '#889D98', fontSize: 11 }} axisLine={false} tickLine={false} allowDecimals={false} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Bar dataKey="completedTasks" name="Tasks Done" fill="#70CFC5" radius={[5, 5, 0, 0]} />
                <Bar dataKey="focusMinutes" name="Focus Min" fill="#D6C49A" radius={[5, 5, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="stack-md">
          <div className="surface-card">
            <div className="card-header">
              <div>
                <div className="card-title">Upcoming Goal Deadlines</div>
                <div className="card-subtitle">Next 60 days</div>
              </div>
              <Flame size={16} color="var(--accent-highlight)" />
            </div>
            {upcomingDeadlines.length === 0 ? (
              <p className="text-muted text-xs">No active goal deadlines within the next 60 days.</p>
            ) : (
              <div className="stack-sm">
                {upcomingDeadlines.map((g) => {
                  const daysLeft = g.targetDate ? getDaysDifference(todayStr, g.targetDate) : 0;
                  return (
                    <div key={g.id} className="schedule-item" style={{ flexDirection: 'column', gap: 6 }}>
                      <div className="row-between" style={{ width: '100%' }}>
                        <span style={{ fontSize: '0.82rem', fontWeight: 500 }}>{g.title}</span>
                        <Badge tone={daysLeft <= 14 ? 'danger' : 'champagne'}>
                          {daysLeft === 0 ? 'Today' : `${daysLeft}d left`}
                        </Badge>
                      </div>
                      <ProgressBar value={g.progressPercent} size="sm" showValue />
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="surface-card">
            <div className="card-header">
              <div>
                <div className="card-title">Reminders &amp; Recent Activity</div>
                <div className="card-subtitle">Latest database events</div>
              </div>
              <Activity size={16} color="var(--accent-primary)" />
            </div>
            {upcomingReminders.length > 0 && (
              <div className="stack-sm">
                {upcomingReminders.slice(0, 2).map((r) => (
                  <div key={r.id} className="activity-item">
                    <div className="row-gap" style={{ gap: 6 }}>
                      <Bell size={13} color="var(--accent-highlight)" />
                      <span>{r.title}</span>
                    </div>
                    <span className="text-muted mono">{formatDateTimeLabel(r.snoozedUntil ?? r.remindAt, settings.timezone)}</span>
                  </div>
                ))}
              </div>
            )}
            {activityHistory.length === 0 ? (
              <p className="text-muted text-xs">Your actions will appear here as you track goals, tasks, and focus sessions.</p>
            ) : (
              <div className="stack-sm">
                {activityHistory.slice(0, 4).map((act) => (
                  <div key={act.id} className="activity-item">
                    <span className="text-secondary">{act.summary}</span>
                    <span className="text-muted mono" style={{ flexShrink: 0 }}>
                      {formatDateTimeLabel(act.createdAt, settings.timezone)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
