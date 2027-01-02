import { useCallback, useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import {
  Check,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Clock,
  Edit3,
  Plus,
  Repeat,
  Search,
  Trash2,
} from 'lucide-react';
import {
  Badge,
  ConfirmDialog,
  EmptyState,
  Modal,
  PriorityBadge,
} from '@/components';
import type { Priority, RecurrenceRule, Task, TaskStatus } from '@/database/types';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import {
  filterAndSortTasks,
  formatRecurrenceLabel,
  isTaskOverdue,
} from '@/modules/tasks/taskLogic';
import { useApp } from '@/services/appContext';

interface TaskFormState {
  title: string;
  categoryId: string;
  goalId: string;
  milestoneId: string;
  priority: Priority;
  status: TaskStatus;
  dueDate: string;
  dueTime: string;
  estimatedMinutes: string;
  recurrenceRule: RecurrenceRule;
  recurrenceEndDate: string;
  reminderAt: string;
  notes: string;
  subtasksText: string;
}

const DEFAULT_TASK_FORM = (todayStr: string): TaskFormState => ({
  title: '',
  categoryId: '',
  goalId: '',
  milestoneId: '',
  priority: 'medium',
  status: 'pending',
  dueDate: todayStr,
  dueTime: '',
  estimatedMinutes: '30',
  recurrenceRule: 'none',
  recurrenceEndDate: '',
  reminderAt: '',
  notes: '',
  subtasksText: '',
});

function toDateTimeLocalValue(value: string | null | undefined): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (part: number) => String(part).padStart(2, '0');
  return String(date.getFullYear()) + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate()) + 'T' + pad(date.getHours()) + ':' + pad(date.getMinutes());
}

export function TasksPage({ focusTaskId, onFocusTaskHandled }: { focusTaskId?: string | null; onFocusTaskHandled?: () => void } = {}) {
  const {
    categories,
    goals,
    milestones,
    tasks,
    reminders,
    subtasks,
    todayStr,
    createTask,
    updateTask,
    saveTaskReminder,
    toggleTaskComplete,
    deleteTask,
    addSubtask,
    toggleSubtask,
    deleteSubtask,
    pushToast,
  } = useApp();

  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 160);
  const [statusTab, setStatusTab] = useState<TaskStatus | 'all' | 'active' | 'overdue'>('active');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [goalFilter, setGoalFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState<Priority | 'all'>('all');

  const [expandedTaskIds, setExpandedTaskIds] = useState<Set<string>>(new Set());
  const [inlineSubtaskText, setInlineSubtaskText] = useState<Record<string, string>>({});

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [form, setForm] = useState<TaskFormState>(() => DEFAULT_TASK_FORM(todayStr));
  const [formError, setFormError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<Task | null>(null);

  const categoryMap = useMemo(() => new Map(categories.map((c) => [c.id, c.name])), [categories]);
  const goalMap = useMemo(() => new Map(goals.map((g) => [g.id, g.title])), [goals]);
  const activeGoals = useMemo(() => goals.filter((g) => g.status !== 'archived'), [goals]);

  const formMilestones = useMemo(
    () => (form.goalId ? milestones.filter((m) => m.goalId === form.goalId) : []),
    [form.goalId, milestones]
  );

  const filteredTasks = useMemo(
    () =>
      filterAndSortTasks(tasks, {
        search: debouncedSearch,
        categoryId: categoryFilter,
        goalId: goalFilter,
        priority: priorityFilter,
        status: statusTab,
        todayStr,
      }),
    [categoryFilter, debouncedSearch, goalFilter, priorityFilter, statusTab, tasks, todayStr]
  );

  const counts = useMemo(() => {
    const active = tasks.filter((t) => t.status === 'pending' || t.status === 'in_progress').length;
    const overdue = tasks.filter((t) => isTaskOverdue(t, todayStr)).length;
    const completed = tasks.filter((t) => t.status === 'completed').length;
    return { all: tasks.length, active, overdue, completed };
  }, [tasks, todayStr]);

  const toggleExpand = (taskId: string) => {
    setExpandedTaskIds((prev) => {
      const next = new Set(prev);
      if (next.has(taskId)) next.delete(taskId);
      else next.add(taskId);
      return next;
    });
  };

  const openCreate = () => {
    setEditingTask(null);
    setForm(DEFAULT_TASK_FORM(todayStr));
    setFormError('');
    setEditorOpen(true);
  };

  const openEdit = useCallback((t: Task) => {
    const linkedReminder = reminders.find((reminder) => reminder.taskId === t.id && reminder.status !== 'dismissed');
    setEditingTask(t);
    setForm({
      title: t.title,
      categoryId: t.categoryId ?? '',
      goalId: t.goalId ?? '',
      milestoneId: t.milestoneId ?? '',
      priority: t.priority,
      status: t.status,
      dueDate: t.dueDate ?? '',
      dueTime: t.dueTime ?? '',
      estimatedMinutes: t.estimatedMinutes !== null ? String(t.estimatedMinutes) : '',
      recurrenceRule: t.recurrenceRule,
      recurrenceEndDate: t.recurrenceEndDate ?? '',
      reminderAt: toDateTimeLocalValue(linkedReminder?.snoozedUntil ?? linkedReminder?.remindAt),
      notes: t.notes,
      subtasksText: '',
    });
    setFormError('');
    setEditorOpen(true);
  }, [reminders]);

  useEffect(() => {
    if (!focusTaskId) return;
    const task = tasks.find((item) => item.id === focusTaskId);
    if (task) {
      openEdit(task);
      onFocusTaskHandled?.();
    }
  }, [focusTaskId, onFocusTaskHandled, openEdit, tasks]);

  const handleSaveTask = async (e: FormEvent) => {
    e.preventDefault();
    setFormError('');
    const estMins = form.estimatedMinutes.trim() === '' ? null : Number(form.estimatedMinutes);
    try {
      if (editingTask) {
        await updateTask(editingTask.id, {
          title: form.title,
          categoryId: form.categoryId || null,
          goalId: form.goalId || null,
          milestoneId: form.milestoneId || null,
          priority: form.priority,
          status: form.status,
          dueDate: form.dueDate || null,
          dueTime: form.dueTime || null,
          estimatedMinutes: estMins !== null && Number.isFinite(estMins) ? estMins : null,
          recurrenceRule: form.recurrenceRule,
          recurrenceEndDate: form.recurrenceEndDate || null,
          notes: form.notes,
        });
        await saveTaskReminder(editingTask.id, form.status === 'completed' || form.status === 'cancelled' ? null : form.reminderAt || null);
        pushToast('Task updated', form.title, 'success');
      } else {
        const subtaskTitles = form.subtasksText
          .split(/\r?\n/)
          .map((s) => s.trim())
          .filter(Boolean);
        await createTask({
          title: form.title,
          categoryId: form.categoryId || null,
          goalId: form.goalId || null,
          milestoneId: form.milestoneId || null,
          priority: form.priority,
          status: form.status,
          dueDate: form.dueDate || null,
          dueTime: form.dueTime || null,
          estimatedMinutes: estMins !== null && Number.isFinite(estMins) ? estMins : null,
          recurrenceRule: form.recurrenceRule,
          recurrenceEndDate: form.recurrenceEndDate || null,
          reminderAt: form.status === 'completed' || form.status === 'cancelled' ? null : form.reminderAt || null,
          notes: form.notes,
          subtaskTitles,
        });
      }
      setEditorOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save task.');
    }
  };

  const runTaskAction = async (action: () => Promise<void>, errorTitle: string) => {
    try {
      await action();
    } catch (err) {
      pushToast(errorTitle, err instanceof Error ? err.message : 'Please try again.', 'error');
    }
  };

  const handleToggleTask = (taskId: string) =>
    runTaskAction(() => toggleTaskComplete(taskId), 'Could not update task');

  const handleAddInlineSubtask = async (taskId: string) => {
    const val = (inlineSubtaskText[taskId] ?? '').trim();
    if (!val) return;
    try {
      await addSubtask(taskId, val);
      setInlineSubtaskText((prev) => ({ ...prev, [taskId]: '' }));
    } catch (err) {
      pushToast('Could not add subtask', err instanceof Error ? err.message : 'Please try again.', 'error');
    }
  };

  const handleDeleteTask = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    try {
      await deleteTask(target.id);
    } catch (err) {
      pushToast('Could not delete task', err instanceof Error ? err.message : 'Please try again.', 'error');
    } finally {
      setDeleteTarget(null);
    }
  };

  return (
    <div className="stack-md">
      <div className="page-header">
        <div className="page-header-copy">
          <span className="page-eyebrow">Execution Queue</span>
          <h1>Tasks &amp; Subtasks</h1>
          <p className="page-subtitle">
            Manage daily work, recurring routines, linked goal milestones, and optional reminders.
          </p>
        </div>
        <div className="page-actions">
          <button type="button" className="btn btn-primary" onClick={openCreate}>
            <Plus size={15} /> New Task
          </button>
        </div>
      </div>

      <div className="row-between">
        <div className="segmented" role="tablist" aria-label="Task status filter">
          {(
            [
              ['active', `Active (${counts.active})`],
              ['overdue', `Overdue (${counts.overdue})`],
              ['completed', `Completed (${counts.completed})`],
              ['all', `All (${counts.all})`],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={statusTab === id}
              className={statusTab === id ? 'active' : ''}
              onClick={() => setStatusTab(id)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="filter-bar">
        <div className="search-field">
          <Search size={15} className="search-field-icon" />
          <input
            type="text"
            className="input"
            placeholder="Search tasks or notes…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search tasks"
          />
        </div>
        <select
          className="select"
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          aria-label="Filter tasks by category"
        >
          <option value="all">All categories</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select
          className="select"
          value={goalFilter}
          onChange={(e) => setGoalFilter(e.target.value)}
          aria-label="Filter tasks by goal"
        >
          <option value="all">All goals</option>
          {activeGoals.map((g) => (
            <option key={g.id} value={g.id}>
              {g.title}
            </option>
          ))}
        </select>
        <select
          className="select"
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value as Priority | 'all')}
          aria-label="Filter tasks by priority"
        >
          <option value="all">All priorities</option>
          <option value="critical">Critical</option>
          <option value="high">High</option>
          <option value="medium">Medium</option>
          <option value="low">Low</option>
        </select>
      </div>

      {filteredTasks.length === 0 ? (
        <EmptyState
          icon={<CheckSquare size={20} />}
          title="No tasks match this view"
          description="Create a task with optional recurrence, goal linkage, subtasks, or reminder time."
          action={
            <button type="button" className="btn btn-primary btn-sm" onClick={openCreate}>
              <Plus size={14} /> Add Task
            </button>
          }
        />
      ) : (
        <div className="list-stack">
          {filteredTasks.map((task) => {
            const overdue = isTaskOverdue(task, todayStr);
            const done = task.status === 'completed';
            const taskSubs = subtasks
              .filter((s) => s.taskId === task.id)
              .sort((a, b) => a.sortOrder - b.sortOrder);
            const subsDone = taskSubs.filter((s) => s.isCompleted).length;
            const expanded = expandedTaskIds.has(task.id);

            return (
              <div key={task.id} className="stack-sm" style={{ gap: 4 }}>
                <div className={`task-row ${overdue ? 'overdue' : ''} ${done ? 'completed' : ''}`}>
                  <button
                    type="button"
                    className={`task-checkbox ${done ? 'checked' : ''}`}
                    onClick={() => void handleToggleTask(task.id)}
                    aria-label={`Mark "${task.title}" as ${done ? 'pending' : 'completed'}`}
                  >
                    {done && <Check size={13} strokeWidth={3} />}
                  </button>

                  <div className="task-body">
                    <button type="button" className="task-title task-title-button" onClick={() => openEdit(task)} aria-label={`Edit task ${task.title}`}>{task.title}</button>
                    {task.notes && <div className="text-secondary text-xs">{task.notes}</div>}
                    <div className="task-meta">
                      <PriorityBadge priority={task.priority} />
                      {task.status === 'in_progress' && <Badge tone="info">In Progress</Badge>}
                      {task.status === 'cancelled' && <Badge>Cancelled</Badge>}
                      {task.dueDate && (
                        <span className={overdue ? 'text-danger' : ''}>
                          {overdue ? 'Overdue · ' : ''}
                          {task.dueDate}
                          {task.dueTime ? ` at ${task.dueTime}` : ''}
                        </span>
                      )}
                      {task.estimatedMinutes !== null && (
                        <span className="row-gap" style={{ gap: 3 }}>
                          <Clock size={12} /> {task.estimatedMinutes}m
                        </span>
                      )}
                      {task.recurrenceRule !== 'none' && (
                        <Badge tone="aqua">
                          <Repeat size={11} /> {formatRecurrenceLabel(task.recurrenceRule)}
                        </Badge>
                      )}
                      {task.categoryId && <span>{categoryMap.get(task.categoryId)}</span>}
                      {task.goalId && <span>→ {goalMap.get(task.goalId)}</span>}
                      {taskSubs.length > 0 && (
                        <span className="text-aqua">
                          {subsDone}/{taskSubs.length} subtasks
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="task-actions">
                    <button
                      type="button"
                      className="btn btn-ghost btn-icon btn-sm"
                      onClick={() => toggleExpand(task.id)}
                      aria-label={expanded ? 'Collapse subtasks' : 'Expand subtasks'}
                      title="Subtasks"
                    >
                      {expanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-icon btn-sm"
                      onClick={() => openEdit(task)}
                      aria-label={`Edit task ${task.title}`}
                    >
                      <Edit3 size={14} />
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-icon btn-sm"
                      onClick={() => setDeleteTarget(task)}
                      aria-label={`Delete task ${task.title}`}
                    >
                      <Trash2 size={14} color="var(--accent-danger)" />
                    </button>
                  </div>
                </div>

                {expanded && (
                  <div className="subtask-list">
                    {taskSubs.map((st) => (
                      <div key={st.id} className="subtask-row">
                        <button
                          type="button"
                          className={`task-checkbox ${st.isCompleted ? 'checked' : ''}`}
                          style={{ width: 16, height: 16, marginTop: 0 }}
                          onClick={() => void runTaskAction(() => toggleSubtask(st.id), 'Could not update subtask')}
                          aria-label={`Toggle subtask ${st.title}`}
                        >
                          {st.isCompleted && <Check size={10} strokeWidth={3} />}
                        </button>
                        <span
                          style={{
                            flex: 1,
                            textDecoration: st.isCompleted ? 'line-through' : undefined,
                            color: st.isCompleted ? 'var(--text-muted)' : 'var(--text-secondary)',
                          }}
                        >
                          {st.title}
                        </span>
                        <button
                          type="button"
                          className="btn btn-ghost btn-icon"
                          style={{ minWidth: 24, minHeight: 24 }}
                          onClick={() => void runTaskAction(() => deleteSubtask(st.id), 'Could not delete subtask')}
                          aria-label={`Delete subtask ${st.title}`}
                        >
                          <Trash2 size={12} color="var(--accent-danger)" />
                        </button>
                      </div>
                    ))}
                    <div className="row-gap" style={{ marginTop: 4 }}>
                      <input
                        type="text"
                        className="input"
                        style={{ minHeight: 30, fontSize: '0.76rem', flex: '1 1 200px' }}
                        placeholder="Add subtask checklist item…"
                        value={inlineSubtaskText[task.id] ?? ''}
                        onChange={(e) =>
                          setInlineSubtaskText((prev) => ({ ...prev, [task.id]: e.target.value }))
                        }
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void handleAddInlineSubtask(task.id);
                          }
                        }}
                      />
                      <button
                        type="button"
                        className="btn btn-sm btn-deep"
                        onClick={() => void handleAddInlineSubtask(task.id)}
                      >
                        <Plus size={13} /> Add
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Task Create / Edit Modal */}
      <Modal
        open={editorOpen}
        title={editingTask ? 'Edit Task' : 'Create Task'}
        onClose={() => setEditorOpen(false)}
        size="lg"
      >
        <form className="stack-md" onSubmit={(e) => void handleSaveTask(e)}>
          {formError && <div className="notice-banner danger">{formError}</div>}
          <div className="form-grid">
            <div className="form-group full">
              <label className="form-label" htmlFor="task-title">Title *</label>
              <input
                id="task-title"
                type="text"
                className="input"
                required
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder="e.g., Solve 2 Graph Medium problems"
              />
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="task-priority">Priority</label>
              <select
                id="task-priority"
                className="select"
                value={form.priority}
                onChange={(e) => setForm({ ...form, priority: e.target.value as Priority })}
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="critical">Critical</option>
              </select>
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="task-status">Status</label>
              <select
                id="task-status"
                className="select"
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as TaskStatus })}
              >
                <option value="pending">Pending</option>
                <option value="in_progress">In Progress</option>
                <option value="completed">Completed</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="task-category">Category</label>
              <select
                id="task-category"
                className="select"
                value={form.categoryId}
                onChange={(e) => setForm({ ...form, categoryId: e.target.value })}
              >
                <option value="">None</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="task-goal">Linked Goal</label>
              <select
                id="task-goal"
                className="select"
                value={form.goalId}
                onChange={(e) => {
                  const nextGoalId = e.target.value;
                  const g = goals.find((x) => x.id === nextGoalId);
                  setForm({
                    ...form,
                    goalId: nextGoalId,
                    milestoneId: '',
                    categoryId: form.categoryId || g?.categoryId || '',
                  });
                }}
              >
                <option value="">No goal link</option>
                {activeGoals.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.title}
                  </option>
                ))}
              </select>
            </div>

            {formMilestones.length > 0 && (
              <div className="form-group full">
                <label className="form-label" htmlFor="task-ms">Linked Milestone</label>
                <select
                  id="task-ms"
                  className="select"
                  value={form.milestoneId}
                  onChange={(e) => setForm({ ...form, milestoneId: e.target.value })}
                >
                  <option value="">No milestone link</option>
                  {formMilestones.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.title}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="form-group">
              <label className="form-label" htmlFor="task-due-date">Due Date</label>
              <input
                id="task-due-date"
                type="date"
                className="input"
                value={form.dueDate}
                onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
              />
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="task-due-time">Due Time</label>
              <input
                id="task-due-time"
                type="time"
                className="input"
                value={form.dueTime}
                onChange={(e) => setForm({ ...form, dueTime: e.target.value })}
              />
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="task-est">Estimated Minutes</label>
              <input
                id="task-est"
                type="number"
                min={0}
                max={1440}
                className="input"
                value={form.estimatedMinutes}
                onChange={(e) => setForm({ ...form, estimatedMinutes: e.target.value })}
              />
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="task-rec">Recurrence</label>
              <select
                id="task-rec"
                className="select"
                value={form.recurrenceRule}
                onChange={(e) => setForm({ ...form, recurrenceRule: e.target.value as RecurrenceRule })}
              >
                <option value="none">One-time</option>
                <option value="daily">Daily</option>
                <option value="weekdays">Mon–Fri</option>
                <option value="mon_sat">Mon–Sat</option>
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
              </select>
            </div>

            {form.recurrenceRule !== 'none' && (
              <div className="form-group">
                <label className="form-label" htmlFor="task-rec-end">Recurrence End Date</label>
                <input
                  id="task-rec-end"
                  type="date"
                  className="input"
                  value={form.recurrenceEndDate}
                  onChange={(e) => setForm({ ...form, recurrenceEndDate: e.target.value })}
                />
              </div>
            )}

            <div className="form-group">
                <label className="form-label" htmlFor="task-rem">Reminder Date &amp; Time</label>
                <input
                  id="task-rem"
                  type="datetime-local"
                  className="input"
                  value={form.reminderAt}
                  onChange={(e) => setForm({ ...form, reminderAt: e.target.value })}
                />
              </div>

            <div className="form-group full">
              <label className="form-label" htmlFor="task-notes">Notes</label>
              <textarea
                id="task-notes"
                className="textarea"
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                placeholder="Context, checklist notes, or links"
              />
            </div>

            {!editingTask && (
              <div className="form-group full">
                <label className="form-label" htmlFor="task-subtasks">Initial Subtasks (one per line)</label>
                <textarea
                  id="task-subtasks"
                  className="textarea"
                  value={form.subtasksText}
                  onChange={(e) => setForm({ ...form, subtasksText: e.target.value })}
                  placeholder={'Read editorial\nImplement solution\nWrite edge-case tests'}
                />
              </div>
            )}
          </div>

          <div className="form-actions">
            <button type="button" className="btn" onClick={() => setEditorOpen(false)}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary">
              {editingTask ? 'Save Changes' : 'Create Task'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Task"
        description={
          deleteTarget
            ? `Delete "${deleteTarget.title}" along with its subtasks and linked reminders?`
            : ''
        }
        confirmLabel="Delete Task"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleDeleteTask()}
      />
    </div>
  );
}
