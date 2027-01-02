import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { ArrowRight, Bell, CalendarClock, Check, CheckCircle2, Plus, Target } from 'lucide-react';
import {
  Badge,
  EmptyState,
  PriorityBadge,
  ProgressBar,
  ReminderBanner,
} from '@/components';
import type { NavRoute } from '@/database/types';
import { getEffectiveReminderTime } from '@/modules/reminders/reminderLogic';
import { isTaskDueToday, isTaskOverdue } from '@/modules/tasks/taskLogic';
import { useApp } from '@/services/appContext';
import { TimeInstrument } from '@/components/TimeInstrument';
import { formatDateTimeLabel, formatDisplayDate, getWeekday } from '@/services/dateService';

export function DashboardPage({
  onNavigate,
  displayName,
}: {
  onNavigate: (route: NavRoute) => void;
  displayName?: string;
}) {
  const {
    categories,
    goals,
    tasks,
    schedules,
    reminders,
    settings,
    todayStr,
    createTask,
    toggleTaskComplete,
    pushToast,
  } = useApp();

  const [quickTitle, setQuickTitle] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const currentHour = new Date().getHours();
  const greeting = currentHour < 12 ? 'Good morning' : currentHour < 18 ? 'Good afternoon' : 'Good evening';

  const todayTasks = useMemo(
    () => tasks.filter((task) => isTaskDueToday(task, todayStr))
      .sort((a, b) => (a.dueTime ?? '99:99').localeCompare(b.dueTime ?? '99:99')),
    [tasks, todayStr]
  );
  const overdueTasks = useMemo(
    () => tasks.filter((task) => isTaskOverdue(task, todayStr))
      .sort((a, b) => (a.dueDate ?? '').localeCompare(b.dueDate ?? '')),
    [tasks, todayStr]
  );
  const upcomingTasks = useMemo(
    () => tasks.filter((task) => task.status !== 'completed' && task.status !== 'cancelled'
      && Boolean(task.dueDate) && task.dueDate! > todayStr)
      .sort((a, b) => (a.dueDate ?? '').localeCompare(b.dueDate ?? '')
        || (a.dueTime ?? '99:99').localeCompare(b.dueTime ?? '99:99'))
      .slice(0, 5),
    [tasks, todayStr]
  );
  const todayWeekday = getWeekday(todayStr);
  const todaySchedules = useMemo(
    () => schedules.filter((schedule) => schedule.isActive && schedule.daysOfWeek.includes(todayWeekday))
      .sort((a, b) => {
        if (a.isFlexible !== b.isFlexible) return a.isFlexible ? 1 : -1;
        return (a.startTime ?? '99:99').localeCompare(b.startTime ?? '99:99');
      }),
    [schedules, todayWeekday]
  );
  const activeGoals = useMemo(
    () => goals.filter((goal) => goal.status !== 'archived').slice(0, 5),
    [goals]
  );
  const upcomingReminders = useMemo(
    () => reminders.filter((reminder) => reminder.status === 'scheduled' || reminder.status === 'snoozed')
      .sort((a, b) => getEffectiveReminderTime(a) - getEffectiveReminderTime(b))
      .slice(0, 4),
    [reminders]
  );
  const categoryMap = useMemo(
    () => new Map(categories.map((category) => [category.id, category.name])),
    [categories]
  );
  const openTodayCount = todayTasks.filter((task) => task.status !== 'completed' && task.status !== 'cancelled').length;
  const completedTodayCount = todayTasks.filter((task) => task.status === 'completed').length;

  const handleQuickAdd = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const title = quickTitle.trim();
    if (title.length < 2) {
      pushToast('Task title too short', 'Enter at least 2 characters to add a task.', 'warning');
      return;
    }
    setSubmitting(true);
    try {
      await createTask({ title, dueDate: todayStr, priority: 'medium', recurrenceRule: 'none' });
      setQuickTitle('');
      pushToast('Task added', title, 'success');
    } catch (error) {
      pushToast('Could not add task', error instanceof Error ? error.message : 'Please try again.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="stack-md dashboard-page">
      <div className="page-header">
        <div className="page-header-copy">
          <span className="page-eyebrow">TODAY · {formatDisplayDate(todayStr, settings.timezone)}</span>
          <h1>{greeting}, {displayName?.trim() || 'there'}.</h1>
          <p className="page-subtitle">Build. Improve. Move Forward. Every Second Counts.</p>
        </div>
        <div className="page-actions">
          <button type="button" className="btn" onClick={() => onNavigate('goals')}>
            <Target size={15} /> Goals
          </button>
          <button type="button" className="btn btn-primary" onClick={() => onNavigate('tasks')}>
            <ArrowRight size={15} /> All tasks
          </button>
        </div>
      </div>

      <TimeInstrument />
      <ReminderBanner />

      <div className="grid-asymmetric dashboard-home-grid">
        <section className="surface-card">
          <div className="card-header">
            <div>
              <div className="card-title">Today</div>
              <div className="card-subtitle">
                {completedTodayCount}/{todayTasks.length} complete · {openTodayCount} still to do
              </div>
            </div>
            <Badge tone="aqua">
              {openTodayCount > 0 ? 'In progress' : 'Clear'}
            </Badge>
          </div>

          <form className="row-gap" onSubmit={(event) => void handleQuickAdd(event)}>
            <input
              type="text"
              className="input"
              style={{ flex: '1 1 210px', minWidth: 0 }}
              placeholder="Add a task for today…"
              value={quickTitle}
              onChange={(event) => setQuickTitle(event.target.value)}
              aria-label="Quick add task title"
            />
            <button type="submit" className="btn btn-primary" disabled={submitting || quickTitle.trim().length < 2}>
              <Plus size={15} /> Add
            </button>
          </form>

          {todayTasks.length === 0 ? (
            <EmptyState
              icon={<CheckCircle2 size={18} />}
              title="Your slate is clear"
              description="Add the next task you want to move forward today."
            />
          ) : (
            <div className="list-stack">
              {todayTasks.map((task) => {
                const done = task.status === 'completed';
                const overdue = isTaskOverdue(task, todayStr);
                return (
                  <div key={task.id} className={`task-row ${overdue ? 'overdue' : ''} ${done ? 'completed' : ''}`}>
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
                        {task.dueTime && <span>{task.dueTime}</span>}
                        {task.categoryId && <span>{categoryMap.get(task.categoryId) ?? ''}</span>}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="surface-card">
          <div className="card-header">
            <div>
              <div className="card-title">Today&apos;s Schedule</div>
              <div className="card-subtitle">Your planned rhythm for the day</div>
            </div>
            <CalendarClock size={16} color="var(--accent-secondary)" />
          </div>
          {todaySchedules.length === 0 ? (
            <EmptyState
              icon={<CalendarClock size={18} />}
              title="No blocks scheduled"
              description="Add your daily routine and time blocks in Calendar."
              action={<button type="button" className="btn btn-sm" onClick={() => onNavigate('calendar')}>Open calendar</button>}
            />
          ) : (
            <div className="stack-sm">
              {todaySchedules.map((schedule) => (
                <div key={schedule.id} className="schedule-item">
                  <span className={`schedule-time ${schedule.isFlexible ? 'flexible' : ''}`}>
                    {schedule.isFlexible ? 'Flexible' : schedule.endTime
                      ? `${schedule.startTime}–${schedule.endTime}`
                      : schedule.startTime ?? '—'}
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: '0.82rem', fontWeight: 500, color: 'var(--text-primary)' }}>{schedule.label}</div>
                    {schedule.notes && <div className="text-muted" style={{ fontSize: '0.72rem', marginTop: 2 }}>{schedule.notes}</div>}
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="card-header" style={{ marginTop: 22 }}>
            <div>
              <div className="card-title">Upcoming Reminders</div>
              <div className="card-subtitle">Time-based alerts</div>
            </div>
            <Bell size={15} color="var(--accent-highlight)" />
          </div>
          {upcomingReminders.length === 0 ? (
            <p className="text-muted text-xs">No upcoming reminders.</p>
          ) : (
            <div className="stack-sm">
              {upcomingReminders.map((reminder) => (
                <div key={reminder.id} className="activity-item">
                  <span>{reminder.title}</span>
                  <span className="text-muted mono">{formatDateTimeLabel(reminder.snoozedUntil ?? reminder.remindAt, settings.timezone)}</span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {overdueTasks.length > 0 && settings.overdueAlertsEnabled && (
        <section className="surface-card">
          <div className="card-header">
            <div>
              <div className="card-title">Needs Attention (Overdue)</div>
              <div className="card-subtitle">{overdueTasks.length} task{overdueTasks.length === 1 ? '' : 's'} past the planned date</div>
            </div>
            <Badge tone="danger">{overdueTasks.length} overdue</Badge>
          </div>
          <div className="list-stack">
            {overdueTasks.slice(0, 5).map((task) => (
              <div key={task.id} className="task-row overdue">
                <div className="task-body">
                  <div className="task-title">{task.title}</div>
                  <div className="task-meta">
                    <PriorityBadge priority={task.priority} />
                    <span className="text-danger">{task.dueDate}</span>
                  </div>
                </div>
                <button type="button" className="btn btn-sm" onClick={() => onNavigate('tasks')}>Review</button>
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="grid-asymmetric">
        <section className="surface-card">
          <div className="card-header">
            <div>
              <div className="card-title">Goal Progress</div>
              <div className="card-subtitle">Big outcomes, broken into visible progress</div>
            </div>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => onNavigate('goals')}>All goals <ArrowRight size={13} /></button>
          </div>
          {activeGoals.length === 0 ? (
            <EmptyState
              icon={<Target size={18} />}
              title="No active goals yet"
              description="Create a goal, then break it into milestones and tasks."
              action={<button type="button" className="btn btn-sm" onClick={() => onNavigate('goals')}>Create a goal</button>}
            />
          ) : (
            <div className="stack-sm">
              {activeGoals.map((goal) => (
                <div key={goal.id} className="stack-sm">
                  <div className="row-between">
                    <span style={{ fontSize: '0.84rem', fontWeight: 550 }}>{goal.title}</span>
                    <Badge tone="aqua">{goal.progressPercent}%</Badge>
                  </div>
                  <ProgressBar value={goal.progressPercent} size="sm" showValue />
                  {goal.targetDate && <span className="text-muted text-xs">Target · {goal.targetDate}</span>}
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="surface-card">
          <div className="card-header">
            <div>
              <div className="card-title">Upcoming Priorities</div>
              <div className="card-subtitle">The next items on your path</div>
            </div>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => onNavigate('tasks')}>Open tasks <ArrowRight size={13} /></button>
          </div>
          {upcomingTasks.length === 0 ? (
            <p className="text-muted text-xs">No upcoming tasks. Add one when you are ready.</p>
          ) : (
            <div className="stack-sm">
              {upcomingTasks.map((task) => (
                <div key={task.id} className="schedule-item">
                  <span className="schedule-time">{task.dueDate}</span>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: '0.82rem', fontWeight: 500 }}>{task.title}</div>
                    <div className="task-meta"><PriorityBadge priority={task.priority} /></div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
