import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import {
  Check,
  Edit3,
  ListChecks,
  Plus,
  Search,
  Target,
  Trash2,
} from 'lucide-react';
import {
  Badge,
  ConfirmDialog,
  EmptyState,
  LeetCodeWidget,
  Modal,
  PriorityBadge,
  ProgressBar,
} from '@/components';
import type { Goal, GoalStatus, Priority } from '@/database/types';
import { summarizeGoalsOverall } from '@/modules/goals/goalLogic';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { useApp } from '@/services/appContext';

interface GoalFormState {
  title: string;
  categoryId: string;
  description: string;
  priority: Priority;
  status: GoalStatus;
  startDate: string;
  targetDate: string;
  targetValue: string;
  currentValue: string;
  unit: string;
  notes: string;
  manualProgressOverride: boolean;
  progressPercent: string;
}

const DEFAULT_FORM = (categoryId: string, todayStr: string): GoalFormState => ({
  title: '',
  categoryId,
  description: '',
  priority: 'medium',
  status: 'not_started',
  startDate: todayStr,
  targetDate: `${todayStr.slice(0, 4)}-12-31`,
  targetValue: '100',
  currentValue: '0',
  unit: '%',
  notes: '',
  manualProgressOverride: false,
  progressPercent: '0',
});

export function GoalsPage() {
  const {
    categories,
    goals,
    milestones,
    tasks,
    todayStr,
    createGoal,
    updateGoal,
    deleteGoal,
    addMilestone,
    toggleMilestone,
    deleteMilestone,
    pushToast,
  } = useApp();

  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 160);
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | GoalStatus>('all');
  const [priorityFilter, setPriorityFilter] = useState<'all' | Priority>('all');

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<Goal | null>(null);
  const [form, setForm] = useState<GoalFormState>(() => DEFAULT_FORM(categories[0]?.id ?? 'cat-programming', todayStr));
  const [formError, setFormError] = useState('');

  const [detailGoalId, setDetailGoalId] = useState<string | null>(null);
  const [newMilestoneTitle, setNewMilestoneTitle] = useState('');
  const [newMilestoneDate, setNewMilestoneDate] = useState('');
  const [quickMilestoneGoalId, setQuickMilestoneGoalId] = useState<string | null>(null);
  const [quickMilestoneTitle, setQuickMilestoneTitle] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<Goal | null>(null);

  const categoryMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const summary = useMemo(() => summarizeGoalsOverall(goals), [goals]);

  const filteredGoals = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return goals
      .filter((g) => {
        if (q) {
          const hay = `${g.title} ${g.description} ${g.notes}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        if (categoryFilter !== 'all' && g.categoryId !== categoryFilter) return false;
        if (statusFilter !== 'all' && g.status !== statusFilter) return false;
        if (priorityFilter !== 'all' && g.priority !== priorityFilter) return false;
        return true;
      })
      .sort((a, b) => {
        if (a.isLeetcodeTracker !== b.isLeetcodeTracker) return a.isLeetcodeTracker ? -1 : 1;
        const pWeight: Record<Priority, number> = { critical: 4, high: 3, medium: 2, low: 1 };
        return pWeight[b.priority] - pWeight[a.priority] || a.title.localeCompare(b.title);
      });
  }, [categoryFilter, debouncedSearch, goals, priorityFilter, statusFilter]);

  const categoryCards = useMemo(() => {
    return categories.map((cat) => {
      const catGoals = goals.filter((g) => g.categoryId === cat.id && g.status !== 'archived');
      const avg =
        catGoals.length === 0
          ? 0
          : Math.round((catGoals.reduce((acc, g) => acc + g.progressPercent, 0) / catGoals.length) * 10) / 10;
      const done = catGoals.filter((g) => g.status === 'completed').length;
      return { cat, count: catGoals.length, done, avg };
    });
  }, [categories, goals]);

  const detailGoal = useMemo(() => goals.find((g) => g.id === detailGoalId) ?? null, [detailGoalId, goals]);
  const detailMilestones = useMemo(
    () => milestones.filter((m) => m.goalId === detailGoalId).sort((a, b) => a.sortOrder - b.sortOrder),
    [detailGoalId, milestones]
  );
  const detailTasks = useMemo(
    () => tasks.filter((t) => t.goalId === detailGoalId && t.status !== 'cancelled'),
    [detailGoalId, tasks]
  );

  const openCreate = () => {
    setEditingGoal(null);
    setForm(DEFAULT_FORM(categoryFilter !== 'all' ? categoryFilter : categories[0]?.id ?? 'cat-programming', todayStr));
    setFormError('');
    setEditorOpen(true);
  };

  const openEdit = (g: Goal) => {
    setEditingGoal(g);
    setForm({
      title: g.title,
      categoryId: g.categoryId,
      description: g.description,
      priority: g.priority,
      status: g.status,
      startDate: g.startDate ?? '',
      targetDate: g.targetDate ?? '',
      targetValue: String(g.targetValue),
      currentValue: String(g.currentValue),
      unit: g.unit,
      notes: g.notes,
      manualProgressOverride: g.manualProgressOverride,
      progressPercent: String(g.progressPercent),
    });
    setFormError('');
    setEditorOpen(true);
  };

  const handleSaveGoal = async (e: FormEvent) => {
    e.preventDefault();
    setFormError('');
    const targetVal = Number(form.targetValue);
    const currentVal = Number(form.currentValue);
    const pctVal = Number(form.progressPercent);
    try {
      if (editingGoal) {
        await updateGoal(editingGoal.id, {
          title: form.title,
          categoryId: form.categoryId,
          description: form.description,
          priority: form.priority,
          status: form.status,
          startDate: form.startDate || null,
          targetDate: form.targetDate || null,
          targetValue: Number.isFinite(targetVal) ? targetVal : 100,
          currentValue: Number.isFinite(currentVal) ? currentVal : 0,
          unit: form.unit || '%',
          notes: form.notes,
          manualProgressOverride: form.manualProgressOverride,
          progressPercent: form.manualProgressOverride && Number.isFinite(pctVal)
            ? Math.max(0, Math.min(100, pctVal))
            : undefined,
        });
        pushToast('Goal updated', form.title, 'success');
      } else {
        await createGoal({
          title: form.title,
          categoryId: form.categoryId,
          description: form.description,
          priority: form.priority,
          status: form.status,
          startDate: form.startDate || null,
          targetDate: form.targetDate || null,
          targetValue: Number.isFinite(targetVal) ? targetVal : 100,
          currentValue: Number.isFinite(currentVal) ? currentVal : 0,
          unit: form.unit || '%',
          notes: form.notes,
        });
      }
      setEditorOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save goal.');
    }
  };

  const handleAddMilestone = async (e: FormEvent) => {
    e.preventDefault();
    if (!detailGoal) return;
    try {
      await addMilestone({
        goalId: detailGoal.id,
        title: newMilestoneTitle,
        targetDate: newMilestoneDate || null,
      });
      setNewMilestoneTitle('');
      setNewMilestoneDate('');
    } catch (err) {
      pushToast('Invalid milestone', err instanceof Error ? err.message : 'Check title/date.', 'error');
    }
  };

  const handleQuickMilestone = async (e: FormEvent, goalId: string) => {
    e.preventDefault();
    const title = quickMilestoneTitle.trim();
    if (title.length < 2) return;
    try {
      await addMilestone({ goalId, title, targetDate: null });
      setQuickMilestoneTitle('');
      setQuickMilestoneGoalId(null);
    } catch (err) {
      pushToast('Could not add milestone', err instanceof Error ? err.message : 'Please check the title.', 'error');
    }
  };

  const statusLabel = (s: GoalStatus) =>
    s.replace(/_/g, ' ').replace(/\b\w/g, (ch) => ch.toUpperCase());

  return (
    <div className="stack-md">
      <div className="page-header">
        <div className="page-header-copy">
          <span className="page-eyebrow">Annual Roadmap · 2027</span>
          <h1>Goals &amp; Milestones</h1>
          <p className="page-subtitle">
            {summary.total} active goals across {categories.length} categories · {summary.averageProgress}% average progress
          </p>
        </div>
        <div className="page-actions">
          <button type="button" className="btn btn-primary" onClick={openCreate}>
            <Plus size={15} /> New Goal
          </button>
        </div>
      </div>

      <LeetCodeWidget />

      <div className="category-grid">
        {categoryCards.map(({ cat, count, done, avg }) => {
          const active = categoryFilter === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              className="surface-card interactive"
              style={{
                textAlign: 'left',
                padding: 14,
                gap: 8,
                borderColor: active ? 'var(--border-accent)' : undefined,
                background: active ? 'var(--surface-elevated)' : undefined,
              }}
              onClick={() => setCategoryFilter((prev) => (prev === cat.id ? 'all' : cat.id))}
            >
              <div className="row-between" style={{ width: '100%' }}>
                <span style={{ fontWeight: 600, fontSize: '0.84rem', color: 'var(--text-primary)' }}>
                  {cat.name}
                </span>
                <Badge tone={active ? 'aqua' : 'neutral'}>{done}/{count}</Badge>
              </div>
              <ProgressBar value={avg} size="sm" showValue />
            </button>
          );
        })}
      </div>

      <div className="filter-bar">
        <div className="search-field">
          <Search size={15} className="search-field-icon" />
          <input
            type="text"
            className="input"
            placeholder="Search goals, descriptions, or notes…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search goals"
          />
        </div>
        <select
          className="select"
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          aria-label="Filter goals by category"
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
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | GoalStatus)}
          aria-label="Filter goals by status"
        >
          <option value="all">All statuses</option>
          <option value="not_started">Not Started</option>
          <option value="in_progress">In Progress</option>
          <option value="paused">Paused</option>
          <option value="completed">Completed</option>
          <option value="archived">Archived</option>
        </select>
        <select
          className="select"
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value as 'all' | Priority)}
          aria-label="Filter goals by priority"
        >
          <option value="all">All priorities</option>
          <option value="critical">Critical</option>
          <option value="high">High</option>
          <option value="medium">Medium</option>
          <option value="low">Low</option>
        </select>
      </div>

      {filteredGoals.length === 0 ? (
        <EmptyState
          icon={<Target size={20} />}
          title="No matching goals"
          description="Try clearing your filters or create a new annual goal to start tracking milestones."
          action={
            <button type="button" className="btn btn-primary btn-sm" onClick={openCreate}>
              <Plus size={14} /> Add Goal
            </button>
          }
        />
      ) : (
        <div className="grid-2">
          {filteredGoals.map((goal) => {
            const cat = categoryMap.get(goal.categoryId);
            const gMilestones = milestones.filter((m) => m.goalId === goal.id);
            const msDone = gMilestones.filter((m) => m.isCompleted).length;
            const nextMilestone = gMilestones.find((m) => !m.isCompleted);
            const gTasks = tasks.filter((t) => t.goalId === goal.id && t.status !== 'cancelled');
            const taskDone = gTasks.filter((t) => t.status === 'completed').length;

            return (
              <div key={goal.id} className="surface-card">
                <div className="row-between">
                  <div className="row-gap">
                    <Badge tone="info">{cat?.name ?? 'General'}</Badge>
                    <PriorityBadge priority={goal.priority} />
                    {goal.isLeetcodeTracker && <Badge tone="champagne">LeetCode Tracker</Badge>}
                  </div>
                  <Badge tone={goal.status === 'completed' ? 'aqua' : 'neutral'}>
                    {statusLabel(goal.status)}
                  </Badge>
                </div>

                <div>
                  <h3 style={{ fontSize: '0.98rem' }}>{goal.title}</h3>
                  {goal.description && (
                    <p className="text-secondary text-xs" style={{ marginTop: 4 }}>
                      {goal.description}
                    </p>
                  )}
                </div>

                <ProgressBar
                  value={goal.progressPercent}
                  label={
                    goal.unit !== '%'
                      ? `${goal.currentValue} / ${goal.targetValue} ${goal.unit}`
                      : goal.manualProgressOverride
                      ? 'Manual override progress'
                      : gMilestones.length > 0
                      ? 'Milestone completion'
                      : gTasks.length > 0
                      ? 'Linked task completion'
                      : 'Progress'
                  }
                  tone={goal.status === 'completed' ? 'aqua' : goal.priority === 'high' ? 'champagne' : 'aqua'}
                />

                <div className="goal-card-footer">
                  <div className="row-gap text-xs text-muted">
                    <span className="row-gap" style={{ gap: 4 }}>
                      <ListChecks size={13} /> {msDone}/{gMilestones.length} milestones
                    </span>
                    <span>· {taskDone}/{gTasks.length} tasks</span>
                    {goal.targetDate && <span>· Due {goal.targetDate}</span>}
                  </div>
                  <div className="row-gap" style={{ flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                    {nextMilestone && (
                      <button type="button" className="btn btn-sm btn-primary" onClick={() => void toggleMilestone(nextMilestone.id)} title={nextMilestone.title}>
                        <Check size={13} /> Complete next
                      </button>
                    )}
                    <button type="button" className="btn btn-sm btn-deep" onClick={() => setDetailGoalId(goal.id)}>
                      Milestones
                    </button>
                    <button type="button" className="btn btn-sm btn-ghost" onClick={() => { setQuickMilestoneGoalId((current) => current === goal.id ? null : goal.id); setQuickMilestoneTitle(''); }}>
                      <Plus size={13} /> Add step
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-icon"
                      onClick={() => openEdit(goal)}
                      aria-label={`Edit goal ${goal.title}`}
                    >
                      <Edit3 size={14} />
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-ghost btn-icon"
                      onClick={() => setDeleteTarget(goal)}
                      aria-label={`Delete goal ${goal.title}`}
                    >
                      <Trash2 size={14} color="var(--accent-danger)" />
                    </button>
                  </div>
                </div>
                {quickMilestoneGoalId === goal.id && (
                  <form className="row-gap" style={{ marginTop: 10 }} onSubmit={(e) => void handleQuickMilestone(e, goal.id)}>
                    <input type="text" className="input" value={quickMilestoneTitle} onChange={(e) => setQuickMilestoneTitle(e.target.value)} placeholder="What did you complete or plan next?" aria-label={`New milestone for ${goal.title}`} autoFocus required />
                    <button type="submit" className="btn btn-primary btn-sm" disabled={quickMilestoneTitle.trim().length < 2}><Plus size={13} /> Save</button>
                  </form>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Goal Create / Edit Modal */}
      <Modal
        open={editorOpen}
        title={editingGoal ? 'Edit Goal' : 'Create New Goal'}
        onClose={() => setEditorOpen(false)}
        size="lg"
      >
        <form className="stack-md" onSubmit={(e) => void handleSaveGoal(e)}>
          {formError && <div className="notice-banner danger">{formError}</div>}
          <div className="form-grid">
            <div className="form-group full">
              <label className="form-label" htmlFor="goal-title">Title *</label>
              <input
                id="goal-title"
                type="text"
                className="input"
                required
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder="e.g., Build Embedded Edge AI Portfolio"
              />
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="goal-cat">Category *</label>
              <select
                id="goal-cat"
                className="select"
                value={form.categoryId}
                onChange={(e) => setForm({ ...form, categoryId: e.target.value })}
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="goal-priority">Priority</label>
              <select
                id="goal-priority"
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
              <label className="form-label" htmlFor="goal-status">Status</label>
              <select
                id="goal-status"
                className="select"
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as GoalStatus })}
              >
                <option value="not_started">Not Started</option>
                <option value="in_progress">In Progress</option>
                <option value="paused">Paused</option>
                <option value="completed">Completed</option>
                <option value="archived">Archived</option>
              </select>
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="goal-unit">Unit</label>
              <input
                id="goal-unit"
                type="text"
                className="input"
                value={form.unit}
                onChange={(e) => setForm({ ...form, unit: e.target.value })}
                placeholder="%, problems, projects, books"
              />
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="goal-current">Current Value</label>
              <input
                id="goal-current"
                type="number"
                min={0}
                step="any"
                className="input"
                value={form.currentValue}
                onChange={(e) => setForm({ ...form, currentValue: e.target.value })}
              />
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="goal-target">Target Value</label>
              <input
                id="goal-target"
                type="number"
                min={0}
                step="any"
                className="input"
                value={form.targetValue}
                onChange={(e) => setForm({ ...form, targetValue: e.target.value })}
              />
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="goal-start">Start Date</label>
              <input
                id="goal-start"
                type="date"
                className="input"
                value={form.startDate}
                onChange={(e) => setForm({ ...form, startDate: e.target.value })}
              />
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="goal-end">Target Date</label>
              <input
                id="goal-end"
                type="date"
                className="input"
                value={form.targetDate}
                onChange={(e) => setForm({ ...form, targetDate: e.target.value })}
              />
            </div>

            {editingGoal && (
              <div className="form-group full">
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={form.manualProgressOverride}
                    onChange={(e) => setForm({ ...form, manualProgressOverride: e.target.checked })}
                  />
                  Manually override calculated progress percentage
                </label>
                {form.manualProgressOverride && (
                  <input
                    type="number"
                    min={0}
                    max={100}
                    className="input"
                    style={{ width: 140 }}
                    value={form.progressPercent}
                    onChange={(e) => setForm({ ...form, progressPercent: e.target.value })}
                    aria-label="Manual progress percentage"
                  />
                )}
              </div>
            )}

            <div className="form-group full">
              <label className="form-label" htmlFor="goal-desc">Description</label>
              <textarea
                id="goal-desc"
                className="textarea"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="Outcome definition and key success criteria"
              />
            </div>

            <div className="form-group full">
              <label className="form-label" htmlFor="goal-notes">Notes</label>
              <textarea
                id="goal-notes"
                className="textarea"
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                placeholder="Resources, links, reflections"
              />
            </div>
          </div>

          <div className="form-actions">
            <button type="button" className="btn" onClick={() => setEditorOpen(false)}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary">
              {editingGoal ? 'Save Changes' : 'Create Goal'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Milestones & Linked Tasks Drawer Modal */}
      <Modal
        open={Boolean(detailGoal)}
        title={detailGoal ? `Milestones · ${detailGoal.title}` : 'Milestones'}
        onClose={() => setDetailGoalId(null)}
        size="lg"
      >
        {detailGoal && (
          <div className="stack-md">
            <ProgressBar
              value={detailGoal.progressPercent}
              label={`Overall Goal Progress (${detailGoal.currentValue}/${detailGoal.targetValue} ${detailGoal.unit})`}
              size="lg"
            />

            <form className="row-gap" onSubmit={(e) => void handleAddMilestone(e)}>
              <input
                type="text"
                className="input"
                style={{ flex: '1 1 240px' }}
                placeholder="Add a milestone step…"
                value={newMilestoneTitle}
                onChange={(e) => setNewMilestoneTitle(e.target.value)}
                required
                aria-label="New milestone title"
              />
              <input
                type="date"
                className="input"
                value={newMilestoneDate}
                onChange={(e) => setNewMilestoneDate(e.target.value)}
                aria-label="Milestone target date"
              />
              <button type="submit" className="btn btn-primary btn-sm">
                <Plus size={14} /> Add Milestone
              </button>
            </form>

            {detailMilestones.length === 0 ? (
              <p className="text-muted text-xs">No milestones yet. Add checkpoints above to track progress automatically.</p>
            ) : (
              <div className="list-stack">
                {detailMilestones.map((ms) => (
                  <div key={ms.id} className={`task-row ${ms.isCompleted ? 'completed' : ''}`}>
                    <button
                      type="button"
                      className={`task-checkbox ${ms.isCompleted ? 'checked' : ''}`}
                      onClick={() => void toggleMilestone(ms.id)}
                      aria-label={`Toggle milestone ${ms.title}`}
                    >
                      {ms.isCompleted && <Check size={13} strokeWidth={3} />}
                    </button>
                    <div className="task-body">
                      <div className="task-title">{ms.title}</div>
                      {ms.targetDate && <div className="task-meta">Target: {ms.targetDate}</div>}
                    </div>
                    <button
                      type="button"
                      className="btn btn-ghost btn-icon btn-sm"
                      onClick={() => void deleteMilestone(ms.id)}
                      aria-label={`Delete milestone ${ms.title}`}
                    >
                      <Trash2 size={14} color="var(--accent-danger)" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <hr className="divider" />
            <div>
              <h3 style={{ fontSize: '0.86rem', marginBottom: 8 }}>Linked Tasks ({detailTasks.length})</h3>
              {detailTasks.length === 0 ? (
                <p className="text-muted text-xs">Link tasks to this goal from the Tasks page to see them rolled up here.</p>
              ) : (
                <div className="stack-sm">
                  {detailTasks.map((t) => (
                    <div key={t.id} className="activity-item">
                      <span style={{ textDecoration: t.status === 'completed' ? 'line-through' : undefined }}>
                        {t.title}
                      </span>
                      <Badge tone={t.status === 'completed' ? 'aqua' : 'neutral'}>{t.status}</Badge>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Goal"
        description={
          deleteTarget
            ? `Delete "${deleteTarget.title}" and its milestones/reminders? Linked tasks will remain but be unlinked from this goal.`
            : ''
        }
        confirmLabel="Delete Goal"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) {
            void deleteGoal(deleteTarget.id);
            if (detailGoalId === deleteTarget.id) setDetailGoalId(null);
          }
          setDeleteTarget(null);
        }}
      />
    </div>
  );
}
