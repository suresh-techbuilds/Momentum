import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import {
  Bell,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit3,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  Badge,
  ConfirmDialog,
  EmptyState,
  Modal,
  PriorityBadge,
} from '@/components';
import type { RecurrenceRule, ScheduleBlock, ScheduleType } from '@/database/types';
import {
  deliveryStatusLabel,
  getEffectiveReminderTime,
} from '@/modules/reminders/reminderLogic';
import { isTaskOverdue, projectTaskOccurrences } from '@/modules/tasks/taskLogic';
import { useApp } from '@/services/appContext';
import {
  addDays,
  addMonths,
  formatDateTimeLabel,
  formatDisplayDate,
  formatShortDate,
  getMonthGridDates,
  getWeekDates,
  getWeekday,
} from '@/services/dateService';

const DAY_NAMES_MON = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const DAY_NAMES_SUN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAY_CHIPS: Array<{ value: number; label: string }> = [
  { value: 1, label: 'Mon' },
  { value: 2, label: 'Tue' },
  { value: 3, label: 'Wed' },
  { value: 4, label: 'Thu' },
  { value: 5, label: 'Fri' },
  { value: 6, label: 'Sat' },
  { value: 0, label: 'Sun' },
];

interface ScheduleFormState {
  id?: string;
  label: string;
  scheduleType: ScheduleType;
  startTime: string;
  endTime: string;
  daysOfWeek: number[];
  notes: string;
  isFlexible: boolean;
  isActive: boolean;
}

const DEFAULT_SCHEDULE: ScheduleFormState = {
  label: '',
  scheduleType: 'study',
  startTime: '19:00',
  endTime: '20:30',
  daysOfWeek: [1, 2, 3, 4, 5, 6],
  notes: '',
  isFlexible: false,
  isActive: true,
};

export function CalendarPage({ onOpenTask }: { onOpenTask?: (taskId: string) => void } = {}) {
  const {
    goals,
    milestones,
    tasks,
    schedules,
    reminders,
    settings,
    todayStr,
    toggleTaskComplete,
    saveSchedule,
    deleteSchedule,
    createReminder,
    snoozeReminder,
    dismissReminder,
    deleteReminder,
    pushToast,
  } = useApp();

  const [viewMode, setViewMode] = useState<'month' | 'week'>('month');
  const [anchorDate, setAnchorDate] = useState(todayStr);
  const [selectedDate, setSelectedDate] = useState(todayStr);

  const [scheduleModalOpen, setScheduleModalOpen] = useState(false);
  const [schForm, setSchForm] = useState<ScheduleFormState>(DEFAULT_SCHEDULE);
  const [schError, setSchError] = useState('');
  const [deleteSchTarget, setDeleteSchTarget] = useState<ScheduleBlock | null>(null);

  const [remModalOpen, setRemModalOpen] = useState(false);
  const [remTitle, setRemTitle] = useState('');
  const [remTaskId, setRemTaskId] = useState('');
  const [remMessage, setRemMessage] = useState('');
  const [remAt, setRemAt] = useState(`${todayStr}T19:00`);
  const [remRule, setRemRule] = useState<RecurrenceRule>('none');
  const [remError, setRemError] = useState('');

  const [anchorYear, anchorMonthIndex] = useMemo(() => {
    const [y, m] = anchorDate.split('-').map(Number);
    return [y || 2027, (m || 1) - 1];
  }, [anchorDate]);

  const monthLabel = useMemo(() => {
    const dt = new Date(Date.UTC(anchorYear, anchorMonthIndex, 1, 12, 0, 0));
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: 'UTC',
      month: 'long',
      year: 'numeric',
    }).format(dt);
  }, [anchorMonthIndex, anchorYear]);

  const visibleDates = useMemo(() => {
    return viewMode === 'month'
      ? getMonthGridDates(anchorYear, anchorMonthIndex, settings.weekStartsOn)
      : getWeekDates(anchorDate, settings.weekStartsOn);
  }, [anchorDate, anchorMonthIndex, anchorYear, settings.weekStartsOn, viewMode]);

  const rangeStart = visibleDates[0] ?? todayStr;
  const rangeEnd = visibleDates[visibleDates.length - 1] ?? todayStr;

  const taskOccurrencesByDate = useMemo(() => {
    const map = new Map<string, Array<{ task: typeof tasks[number]; isRecurringInstance: boolean }>>();
    for (const task of tasks) {
      if (!task.dueDate || task.status === 'cancelled') continue;
      const dates = projectTaskOccurrences(task, rangeStart, rangeEnd);
      for (const d of dates) {
        const list = map.get(d) ?? [];
        list.push({ task, isRecurringInstance: d !== task.dueDate });
        map.set(d, list);
      }
    }
    return map;
  }, [rangeEnd, rangeStart, tasks]);

  const milestonesByDate = useMemo(() => {
    const map = new Map<string, Array<{ id: string; title: string; goalTitle: string; isCompleted: boolean }>>();
    const goalTitleMap = new Map(goals.map((g) => [g.id, g.title]));
    for (const m of milestones) {
      if (!m.targetDate || m.targetDate < rangeStart || m.targetDate > rangeEnd) continue;
      const list = map.get(m.targetDate) ?? [];
      list.push({
        id: m.id,
        title: m.title,
        goalTitle: goalTitleMap.get(m.goalId) ?? 'Goal',
        isCompleted: m.isCompleted,
      });
      map.set(m.targetDate, list);
    }
    return map;
  }, [goals, milestones, rangeEnd, rangeStart]);

  const selectedWeekday = getWeekday(selectedDate);
  const selectedSchedules = useMemo(
    () =>
      schedules
        .filter((s) => s.isActive && s.daysOfWeek.includes(selectedWeekday))
        .sort((a, b) => {
          if (a.isFlexible !== b.isFlexible) return a.isFlexible ? 1 : -1;
          return (a.startTime ?? '99:99').localeCompare(b.startTime ?? '99:99');
        }),
    [schedules, selectedWeekday]
  );

  const selectedTasks = taskOccurrencesByDate.get(selectedDate) ?? [];
  const selectedMilestones = milestonesByDate.get(selectedDate) ?? [];

  const sortedSchedules = useMemo(
    () =>
      [...schedules].sort((a, b) => {
        if (a.isFlexible !== b.isFlexible) return a.isFlexible ? 1 : -1;
        return (a.startTime ?? '99:99').localeCompare(b.startTime ?? '99:99');
      }),
    [schedules]
  );

  const sortedReminders = useMemo(
    () =>
      [...reminders].sort((a, b) => {
        const order = { triggered: 0, snoozed: 1, scheduled: 2, dismissed: 3 };
        if (order[a.status] !== order[b.status]) return order[a.status] - order[b.status];
        return getEffectiveReminderTime(a) - getEffectiveReminderTime(b);
      }),
    [reminders]
  );

  const stepPeriod = (dir: -1 | 1) => {
    setAnchorDate((prev) => (viewMode === 'month' ? addMonths(prev, dir) : addDays(prev, dir * 7)));
  };

  const openAddSchedule = () => {
    setSchForm(DEFAULT_SCHEDULE);
    setSchError('');
    setScheduleModalOpen(true);
  };

  const openEditSchedule = (sch: ScheduleBlock) => {
    setSchForm({
      id: sch.id,
      label: sch.label,
      scheduleType: sch.scheduleType,
      startTime: sch.startTime ?? '',
      endTime: sch.endTime ?? '',
      daysOfWeek: [...sch.daysOfWeek],
      notes: sch.notes,
      isFlexible: sch.isFlexible,
      isActive: sch.isActive,
    });
    setSchError('');
    setScheduleModalOpen(true);
  };

  const toggleDayChip = (day: number) => {
    setSchForm((prev) => {
      const exists = prev.daysOfWeek.includes(day);
      return {
        ...prev,
        daysOfWeek: exists ? prev.daysOfWeek.filter((d) => d !== day) : [...prev.daysOfWeek, day],
      };
    });
  };

  const handleSaveSchedule = async (e: FormEvent) => {
    e.preventDefault();
    setSchError('');
    try {
      await saveSchedule({
        id: schForm.id,
        label: schForm.label,
        scheduleType: schForm.scheduleType,
        startTime: schForm.isFlexible ? null : schForm.startTime || null,
        endTime: schForm.isFlexible ? null : schForm.endTime || null,
        daysOfWeek: schForm.daysOfWeek,
        notes: schForm.notes,
        isFlexible: schForm.isFlexible,
        isActive: schForm.isActive,
      });
      setScheduleModalOpen(false);
    } catch (err) {
      setSchError(err instanceof Error ? err.message : 'Unable to save schedule block.');
    }
  };

  const handleSaveReminder = async (e: FormEvent) => {
    e.preventDefault();
    setRemError('');
    try {
      await createReminder({
        title: remTitle,
        message: remMessage,
        remindAt: remAt,
        recurrenceRule: remRule,
        taskId: remTaskId || null,
      });
      setRemTitle('');
      setRemTaskId('');
      setRemMessage('');
      setRemRule('none');
      setRemModalOpen(false);
    } catch (err) {
      setRemError(err instanceof Error ? err.message : 'Invalid reminder.');
    }
  };

  const weekdayHeaders = settings.weekStartsOn === 1 ? DAY_NAMES_MON : DAY_NAMES_SUN;

  return (
    <div className="stack-md">
      <div className="page-header">
        <div className="page-header-copy">
          <span className="page-eyebrow">Time Architecture</span>
          <h1>Calendar &amp; Daily Rhythm</h1>
          <p className="page-subtitle">
            View recurring tasks, goal milestone target dates, flexible routine blocks, and local reminders.
          </p>
        </div>
        <div className="page-actions">
          <button
            type="button"
            className="btn"
            onClick={() => {
              setRemAt(`${selectedDate}T19:00`);
              setRemTaskId('');
              setRemError('');
              setRemModalOpen(true);
            }}
          >
            <Bell size={15} /> New Reminder
          </button>
          <button type="button" className="btn btn-primary" onClick={openAddSchedule}>
            <Plus size={15} /> Schedule Block
          </button>
        </div>
      </div>

      <div className="surface-card">
        <div className="row-between">
          <div className="row-gap">
            <button type="button" className="btn btn-icon btn-sm" onClick={() => stepPeriod(-1)} aria-label="Previous period">
              <ChevronLeft size={16} />
            </button>
            <h2 style={{ minWidth: 160, textAlign: 'center', fontSize: '1.05rem' }}>{monthLabel}</h2>
            <button type="button" className="btn btn-icon btn-sm" onClick={() => stepPeriod(1)} aria-label="Next period">
              <ChevronRight size={16} />
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                setAnchorDate(todayStr);
                setSelectedDate(todayStr);
              }}
            >
              Today
            </button>
          </div>

          <div className="segmented" role="tablist" aria-label="Calendar view mode">
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'month'}
              className={viewMode === 'month' ? 'active' : ''}
              onClick={() => setViewMode('month')}
            >
              Month
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'week'}
              className={viewMode === 'week' ? 'active' : ''}
              onClick={() => setViewMode('week')}
            >
              Week
            </button>
          </div>
        </div>

        {viewMode === 'month' ? (
          <div>
            <div className="calendar-weekdays">
              {weekdayHeaders.map((w) => (
                <div key={w} className="calendar-weekday">
                  {w}
                </div>
              ))}
            </div>
            <div className="calendar-month-grid">
              {visibleDates.map((dStr) => {
                const [, m, d] = dStr.split('-').map(Number);
                const outside = m - 1 !== anchorMonthIndex;
                const isSelected = dStr === selectedDate;
                const isToday = dStr === todayStr;
                const dayTasks = taskOccurrencesByDate.get(dStr) ?? [];
                const dayMs = milestonesByDate.get(dStr) ?? [];

                return (
                  <button
                    key={dStr}
                    type="button"
                    className={`calendar-day-cell ${outside ? 'outside' : ''} ${isSelected ? 'selected' : ''} ${isToday ? 'today' : ''}`}
                    onClick={() => setSelectedDate(dStr)}
                  >
                    <span className="calendar-day-number">{d}</span>
                    <div className="calendar-pill-list">
                      {dayTasks.slice(0, 2).map(({ task, isRecurringInstance }, idx) => (
                        <span
                          key={`${task.id}-${idx}`}
                          className={`calendar-pill ${isTaskOverdue(task, todayStr) && !isRecurringInstance ? 'overdue' : ''}`}
                        >
                          {task.title}
                        </span>
                      ))}
                      {dayMs.slice(0, 1).map((ms) => (
                        <span key={ms.id} className="calendar-pill milestone">
                          ★ {ms.title}
                        </span>
                      ))}
                      {dayTasks.length + dayMs.length > 3 && (
                        <span className="text-muted" style={{ fontSize: '0.62rem' }}>
                          +{dayTasks.length + dayMs.length - 3} more
                        </span>
                      )}
                    </div>
                    <div className="calendar-dot-row">
                      {dayTasks.slice(0, 3).map(({ task, isRecurringInstance }, idx) => (
                        <span
                          key={`${task.id}-dot-${idx}`}
                          className={`calendar-dot ${isTaskOverdue(task, todayStr) && !isRecurringInstance ? 'overdue' : ''}`}
                        />
                      ))}
                      {dayMs.slice(0, 2).map((ms) => (
                        <span key={`${ms.id}-dot`} className="calendar-dot milestone" />
                      ))}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="calendar-week-grid">
            {visibleDates.map((dStr) => {
              const dayTasks = taskOccurrencesByDate.get(dStr) ?? [];
              const dayMs = milestonesByDate.get(dStr) ?? [];
              const daySch = schedules.filter((s) => s.isActive && s.daysOfWeek.includes(getWeekday(dStr)));
              return (
                <div
                  key={dStr}
                  className={`calendar-week-col ${dStr === selectedDate ? 'selected' : ''}`}
                  onClick={() => setSelectedDate(dStr)}
                >
                  <div className="row-between">
                    <strong style={{ fontSize: '0.8rem', color: dStr === todayStr ? 'var(--accent-secondary)' : 'var(--text-primary)' }}>
                      {formatShortDate(dStr)}
                    </strong>
                    <span className="text-muted" style={{ fontSize: '0.68rem' }}>
                      {dayTasks.length + dayMs.length} items
                    </span>
                  </div>
                  <div className="stack-sm" style={{ gap: 4 }}>
                    {dayTasks.map(({ task, isRecurringInstance }, idx) => (
                      <div
                        key={`${task.id}-${idx}`}
                        className={`calendar-pill ${isTaskOverdue(task, todayStr) && !isRecurringInstance ? 'overdue' : ''}`}
                      >
                        {task.dueTime ? `${task.dueTime} · ` : ''}
                        {task.title}
                      </div>
                    ))}
                    {dayMs.map((ms) => (
                      <div key={ms.id} className="calendar-pill milestone">
                        ★ {ms.title}
                      </div>
                    ))}
                    {daySch.length > 0 && (
                      <div className="text-muted" style={{ fontSize: '0.66rem', marginTop: 4 }}>
                        {daySch.length} rhythm block{daySch.length === 1 ? '' : 's'}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="grid-2">
        <div className="surface-card">
          <div className="card-header">
            <div>
              <div className="card-title">{formatDisplayDate(selectedDate, settings.timezone)}</div>
              <div className="card-subtitle">Tasks, goal milestones, and daily rhythm blocks for this day</div>
            </div>
            <CalendarDays size={16} color="var(--accent-primary)" />
          </div>

          {selectedTasks.length === 0 && selectedMilestones.length === 0 && selectedSchedules.length === 0 ? (
            <EmptyState
              icon={<CalendarDays size={18} />}
              title="Open day"
              description="No tasks, milestones, or active schedule blocks fall on this date."
            />
          ) : (
            <div className="stack-md">
              {selectedSchedules.length > 0 && (
                <div className="stack-sm">
                  <div className="text-xs text-muted" style={{ textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                    Routine Blocks
                  </div>
                  {selectedSchedules.map((sch) => (
                    <div key={sch.id} className="schedule-item">
                      <span className={`schedule-time ${sch.isFlexible ? 'flexible' : ''}`}>
                        {sch.isFlexible ? 'Flexible' : sch.endTime ? `${sch.startTime}–${sch.endTime}` : sch.startTime ?? '—'}
                      </span>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: '0.82rem', fontWeight: 500 }}>{sch.label}</div>
                        {sch.notes && <div className="text-muted text-xs">{sch.notes}</div>}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {selectedTasks.length > 0 && (
                <div className="stack-sm">
                  <div className="text-xs text-muted" style={{ textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                    Tasks ({selectedTasks.length})
                  </div>
                  {selectedTasks.map(({ task, isRecurringInstance }, idx) => (
                    <div key={`${task.id}-${idx}`} className={`task-row ${task.status === 'completed' ? 'completed' : ''}`} style={{ padding: '9px 12px' }}>
                      <button
                        type="button"
                        className={`task-checkbox ${task.status === 'completed' ? 'checked' : ''}`}
                        onClick={() => void toggleTaskComplete(task.id)}
                        disabled={isRecurringInstance}
                        title={isRecurringInstance ? 'Projected recurring occurrence' : 'Toggle complete'}
                        aria-label={`Toggle task ${task.title}`}
                      >
                        {task.status === 'completed' && <Check size={12} strokeWidth={3} />}
                      </button>
                      <div className="task-body">
                        <div className="task-title">{task.title}</div>
                        <div className="task-meta">
                          <PriorityBadge priority={task.priority} />
                          {isRecurringInstance && <Badge tone="aqua">Projected Recurrence</Badge>}
                          {task.dueTime && <span>{task.dueTime}</span>}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {selectedMilestones.length > 0 && (
                <div className="stack-sm">
                  <div className="text-xs text-muted" style={{ textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                    Goal Milestones ({selectedMilestones.length})
                  </div>
                  {selectedMilestones.map((ms) => (
                    <div key={ms.id} className="activity-item">
                      <div>
                        <strong>{ms.title}</strong>
                        <div className="text-muted">{ms.goalTitle}</div>
                      </div>
                      <Badge tone={ms.isCompleted ? 'aqua' : 'champagne'}>
                        {ms.isCompleted ? 'Done' : 'Target'}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="stack-md">
          <div className="surface-card">
            <div className="card-header">
              <div>
                <div className="card-title">Daily Schedule Blocks</div>
                <div className="card-subtitle">Edit wake, college, split study, flexible fitness, and bedtime</div>
              </div>
              <button type="button" className="btn btn-sm btn-deep" onClick={openAddSchedule}>
                <Plus size={13} /> Add
              </button>
            </div>
            <div className="stack-sm">
              {sortedSchedules.map((sch) => (
                <div key={sch.id} className="schedule-item" style={{ opacity: sch.isActive ? 1 : 0.55 }}>
                  <span className={`schedule-time ${sch.isFlexible ? 'flexible' : ''}`}>
                    {sch.isFlexible ? 'Flexible' : sch.endTime ? `${sch.startTime}–${sch.endTime}` : sch.startTime ?? '—'}
                  </span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: '0.82rem', fontWeight: 500 }}>{sch.label}</div>
                    <div className="text-muted" style={{ fontSize: '0.68rem', marginTop: 2 }}>
                      {DAY_CHIPS.filter((c) => sch.daysOfWeek.includes(c.value)).map((c) => c.label).join(', ')}
                    </div>
                  </div>
                  <div className="row-gap" style={{ gap: 4 }}>
                    <button
                      type="button"
                      className="btn btn-ghost btn-icon btn-sm"
                      onClick={() => openEditSchedule(sch)}
                      aria-label={`Edit schedule ${sch.label}`}
                    >
                      <Edit3 size={14} />
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-icon btn-sm"
                      onClick={() => setDeleteSchTarget(sch)}
                      aria-label={`Delete schedule ${sch.label}`}
                    >
                      <Trash2 size={14} color="var(--accent-danger)" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="surface-card">
            <div className="card-header">
              <div>
                <div className="card-title">Reminders ({reminders.length})</div>
                <div className="card-subtitle">Local alerts with snooze and delivery transparency</div>
              </div>
              <button type="button" className="btn btn-sm btn-deep" onClick={() => { setRemAt(`${selectedDate}T19:00`); setRemTaskId(''); setRemError(''); setRemModalOpen(true); }}>
                <Plus size={13} /> Add
              </button>
            </div>
            {sortedReminders.length === 0 ? (
              <p className="text-muted text-xs">No reminders created yet. Add one above or attach a reminder to any new task.</p>
            ) : (
              <div className="stack-sm">
                {sortedReminders.map((r) => (
                  <div key={r.id} className="schedule-item" style={{ flexDirection: 'column', gap: 6 }}>
                    <div className="row-between" style={{ width: '100%' }}>
                      <span style={{ fontSize: '0.82rem', fontWeight: 500 }}>{r.title}</span>
                      <Badge tone={r.status === 'triggered' ? 'champagne' : r.status === 'dismissed' ? 'neutral' : 'aqua'}>
                        {r.status}
                      </Badge>
                    </div>
                    <div className="row-between" style={{ width: '100%' }}>
                      <div className="text-muted" style={{ fontSize: '0.7rem' }}>
                        {formatDateTimeLabel(r.snoozedUntil ?? r.remindAt, settings.timezone)} · {deliveryStatusLabel(r.deliveryStatus)}
                      </div>
                      <div className="row-gap" style={{ gap: 4 }}>
                        {r.taskId && tasks.some((task) => task.id === r.taskId) && (
                          <button type="button" className="btn btn-sm" onClick={() => onOpenTask?.(r.taskId!)} title="Open linked task date and time settings">
                            <Edit3 size={11} /> Edit task
                          </button>
                        )}
                        {r.status !== 'dismissed' && (
                          <>
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => void snoozeReminder(r.id, 15)}
                            >
                              <Clock size={11} /> +15m
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm btn-ghost"
                              onClick={() => {
                                void dismissReminder(r.id);
                                pushToast('Reminder updated', r.title, 'info');
                              }}
                            >
                              Done
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          className="btn btn-ghost btn-icon btn-sm"
                          onClick={() => void deleteReminder(r.id)}
                          aria-label={`Delete reminder ${r.title}`}
                        >
                          <Trash2 size={13} color="var(--accent-danger)" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Schedule Modal */}
      <Modal
        open={scheduleModalOpen}
        title={schForm.id ? 'Edit Schedule Block' : 'Add Schedule Block'}
        onClose={() => setScheduleModalOpen(false)}
      >
        <form className="stack-md" onSubmit={(e) => void handleSaveSchedule(e)}>
          {schError && <div className="notice-banner danger">{schError}</div>}
          <div className="form-grid">
            <div className="form-group full">
              <label className="form-label" htmlFor="sch-label">Label *</label>
              <input
                id="sch-label"
                type="text"
                className="input"
                required
                value={schForm.label}
                onChange={(e) => setSchForm({ ...schForm, label: e.target.value })}
                placeholder="e.g., Evening Split Study"
              />
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="sch-type">Type</label>
              <select
                id="sch-type"
                className="select"
                value={schForm.scheduleType}
                onChange={(e) => setSchForm({ ...schForm, scheduleType: e.target.value as ScheduleType })}
              >
                <option value="wake">Wake</option>
                <option value="college">College</option>
                <option value="study">Study</option>
                <option value="fitness">Fitness</option>
                <option value="bedtime">Bedtime</option>
                <option value="custom">Custom</option>
              </select>
            </div>

            <div className="form-group" style={{ justifyContent: 'flex-end' }}>
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={schForm.isFlexible}
                  onChange={(e) => setSchForm({ ...schForm, isFlexible: e.target.checked })}
                />
                Flexible timing (no fixed clock slot)
              </label>
            </div>

            {!schForm.isFlexible && (
              <>
                <div className="form-group">
                  <label className="form-label" htmlFor="sch-start">Start Time</label>
                  <input
                    id="sch-start"
                    type="time"
                    className="input"
                    value={schForm.startTime}
                    onChange={(e) => setSchForm({ ...schForm, startTime: e.target.value })}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label" htmlFor="sch-end">End Time</label>
                  <input
                    id="sch-end"
                    type="time"
                    className="input"
                    value={schForm.endTime}
                    onChange={(e) => setSchForm({ ...schForm, endTime: e.target.value })}
                  />
                </div>
              </>
            )}

            <div className="form-group full">
              <span className="form-label">Days of Week</span>
              <div className="day-chip-row">
                {DAY_CHIPS.map((c) => {
                  const active = schForm.daysOfWeek.includes(c.value);
                  return (
                    <button
                      key={c.value}
                      type="button"
                      className={`day-chip ${active ? 'active' : ''}`}
                      onClick={() => toggleDayChip(c.value)}
                    >
                      {c.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="form-group full">
              <label className="form-label" htmlFor="sch-notes">Notes</label>
              <textarea
                id="sch-notes"
                className="textarea"
                value={schForm.notes}
                onChange={(e) => setSchForm({ ...schForm, notes: e.target.value })}
                placeholder="Optional guidelines or routine context"
              />
            </div>

            <div className="form-group full">
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={schForm.isActive}
                  onChange={(e) => setSchForm({ ...schForm, isActive: e.target.checked })}
                />
                Active in daily schedule
              </label>
            </div>
          </div>

          <div className="form-actions">
            <button type="button" className="btn" onClick={() => setScheduleModalOpen(false)}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary">
              Save Block
            </button>
          </div>
        </form>
      </Modal>

      {/* Reminder Modal */}
      <Modal
        open={remModalOpen}
        title="Schedule Reminder"
        onClose={() => setRemModalOpen(false)}
        size="full"
      >
        <form className="stack-md reminder-editor-form" onSubmit={(e) => void handleSaveReminder(e)}>
          {remError && <div className="notice-banner danger">{remError}</div>}
          <div className="form-group">
            <label className="form-label" htmlFor="rem-title">Title *</label>
            <input
              id="rem-title"
              type="text"
              className="input"
              required
              value={remTitle}
              onChange={(e) => setRemTitle(e.target.value)}
              placeholder="e.g., Evening Study Block"
            />
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="rem-task">Link to Task (optional)</label>
            <select id="rem-task" className="select" value={remTaskId} onChange={(e) => {
              const nextTaskId = e.target.value;
              setRemTaskId(nextTaskId);
              const linkedTask = tasks.find((task) => task.id === nextTaskId);
              if (linkedTask) {
                setRemTitle(linkedTask.title);
                if (linkedTask.dueDate) setRemAt(linkedTask.dueDate + 'T' + (linkedTask.dueTime || '19:00'));
              }
            }}>
              <option value="">Standalone reminder</option>
              {tasks.filter((task) => task.status !== 'cancelled').map((task) => <option key={task.id} value={task.id}>{task.title}</option>)}
            </select>
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="rem-at">Date &amp; Time *</label>
            <input
              id="rem-at"
              type="datetime-local"
              className="input"
              required
              value={remAt}
              onChange={(e) => setRemAt(e.target.value)}
            />
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="rem-rule">Recurrence</label>
            <select
              id="rem-rule"
              className="select"
              value={remRule}
              onChange={(e) => setRemRule(e.target.value as RecurrenceRule)}
            >
              <option value="none">One-time</option>
              <option value="daily">Daily</option>
              <option value="weekdays">Mon–Fri</option>
              <option value="mon_sat">Mon–Sat</option>
              <option value="weekly">Weekly</option>
              <option value="monthly">Monthly</option>
            </select>
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="rem-msg">Message</label>
            <textarea
              id="rem-msg"
              className="textarea"
              value={remMessage}
              onChange={(e) => setRemMessage(e.target.value)}
              placeholder="Optional reminder note"
            />
          </div>
          <div className="form-actions">
            <button type="button" className="btn" onClick={() => setRemModalOpen(false)}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary">
              Save Reminder
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteSchTarget)}
        title="Delete Schedule Block"
        description={deleteSchTarget ? `Remove "${deleteSchTarget.label}" from your daily rhythm?` : ''}
        confirmLabel="Delete"
        onCancel={() => setDeleteSchTarget(null)}
        onConfirm={() => {
          if (deleteSchTarget) void deleteSchedule(deleteSchTarget.id);
          setDeleteSchTarget(null);
        }}
      />
    </div>
  );
}
