import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  createRepository,
  DEFAULT_APP_SETTINGS,
  validateGoalInput,
  validateMilestoneInput,
  validateReminderInput,
  validateScheduleInput,
  validateTaskInput,
} from '@/database';
import type {
  ActivityEntry,
  AppSettings,
  Category,
  CompletionRecord,
  DatabaseSnapshot,
  FocusSession,
  Goal,
  Milestone,
  MomentumRepository,
  Reminder,
  RepositoryMeta,
  ScheduleBlock,
  Subtask,
  Task,
  GoalInput,
  TaskInput,
  MilestoneInput,
  ScheduleInput,
  ReminderInput,
} from '@/database';
import { calculateGoalProgress, deriveGoalStatus } from '@/modules/goals/goalLogic';
import { advanceRecurringReminderIso, computeSnoozeIso, getDueReminders } from '@/modules/reminders/reminderLogic';
import { computeNextRecurrenceDate } from '@/modules/tasks/taskLogic';
import { pickReadableInverse } from '@/services/contrastService';
import { getLocalDateString } from '@/services/dateService';
import { normalizeErrorMessage } from '@/services/errorService';
import type { ToastMessage } from '@/services/errorService';
import { generateId } from '@/services/idService';
import { stopCloudSync } from '@/services/syncService';
import { cancelNativeScheduledReminder, dispatchDueReminderNotification, syncNativeScheduledReminders } from '@/services/notificationService';

function hydrateSettings(map: Record<string, string>): AppSettings {
  const result: Record<string, unknown> = { ...DEFAULT_APP_SETTINGS };
  for (const [key, raw] of Object.entries(map)) {
    if (!(key in DEFAULT_APP_SETTINGS)) continue;
    try {
      result[key] = JSON.parse(raw);
    } catch {
      result[key] = raw;
    }
  }
  const legacyPalette: Record<string, [string, string]> = {
    accentPrimary: ['#70CFC5', '#00D6C9'],
    accentSecondary: ['#9ADFD5', '#20C9EA'],
    accentDeep: ['#397E79', '#087F7A'],
    accentHighlight: ['#D6C49A', '#A9B9D0'],
    bgMain: ['#101719', '#0B1424'],
  };
  for (const [key, [previous, current]] of Object.entries(legacyPalette)) {
    if (result[key] === previous) result[key] = current;
  }
  return result as unknown as AppSettings;
}

function applyDesignTokens(settings: AppSettings): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.setAttribute('data-theme', settings.theme);
  root.style.setProperty('--accent-primary', settings.accentPrimary);
  root.style.setProperty('--accent-secondary', settings.accentSecondary);
  root.style.setProperty('--accent-deep', settings.accentDeep);
  root.style.setProperty('--accent-highlight', settings.accentHighlight);
  root.style.setProperty('--bg-main', settings.bgMain);
  root.style.setProperty('--text-inverse', pickReadableInverse(settings.accentPrimary));
}

export interface AppContextValue {
  ready: boolean;
  loadError: string | null;
  fallbackNotice: string | null;
  repoMeta: RepositoryMeta | null;
  todayStr: string;
  categories: Category[];
  goals: Goal[];
  milestones: Milestone[];
  tasks: Task[];
  subtasks: Subtask[];
  schedules: ScheduleBlock[];
  reminders: Reminder[];
  completions: CompletionRecord[];
  focusSessions: FocusSession[];
  activityHistory: ActivityEntry[];
  settings: AppSettings;
  toasts: ToastMessage[];
  dismissToast: (id: string) => void;
  pushToast: (title: string, description?: string, variant?: ToastMessage['variant']) => void;
  reload: () => Promise<void>;

  createGoal: (input: GoalInput & { isLeetcodeTracker?: boolean }) => Promise<Goal>;
  updateGoal: (id: string, patch: Partial<Goal>) => Promise<void>;
  deleteGoal: (id: string) => Promise<void>;
  adjustLeetcodeCount: (delta: number, notes?: string) => Promise<void>;
  setLeetcodeCount: (nextCount: number, notes?: string) => Promise<void>;

  addMilestone: (input: MilestoneInput & { description?: string }) => Promise<void>;
  toggleMilestone: (milestoneId: string) => Promise<void>;
  deleteMilestone: (milestoneId: string) => Promise<void>;

  createTask: (input: TaskInput & { reminderAt?: string | null; subtaskTitles?: string[] }) => Promise<Task>;
  updateTask: (id: string, patch: Partial<Task>) => Promise<void>;
  saveTaskReminder: (taskId: string, remindAt: string | null) => Promise<void>;
  toggleTaskComplete: (taskId: string) => Promise<void>;
  deleteTask: (taskId: string) => Promise<void>;

  addSubtask: (taskId: string, title: string) => Promise<void>;
  toggleSubtask: (subtaskId: string) => Promise<void>;
  deleteSubtask: (subtaskId: string) => Promise<void>;

  saveSchedule: (schedule: ScheduleInput & { id?: string; notes?: string; isActive?: boolean }) => Promise<void>;
  deleteSchedule: (id: string) => Promise<void>;

  createReminder: (input: ReminderInput & { message?: string; taskId?: string | null; goalId?: string | null }) => Promise<void>;
  snoozeReminder: (id: string, minutes: number) => Promise<void>;
  dismissReminder: (id: string) => Promise<void>;
  deleteReminder: (id: string) => Promise<void>;

  logFocusSession: (input: {
    label: string;
    plannedMinutes: number;
    actualMinutes: number;
    taskId?: string | null;
    goalId?: string | null;
    categoryId?: string | null;
    startedAt?: string;
    notes?: string;
  }) => Promise<void>;
  deleteFocusSession: (id: string) => Promise<void>;

  updateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  resetThemeDefaults: () => Promise<void>;
  exportDatabaseSnapshot: () => Promise<DatabaseSnapshot>;
  importDatabaseSnapshot: (snapshot: DatabaseSnapshot) => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({
  children,
  injectedRepository,
  userId,
}: {
  children: React.ReactNode;
  injectedRepository?: MomentumRepository;
  userId?: string;
}) {
  const repoRef = useRef<MomentumRepository | null>(injectedRepository ?? null);
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [fallbackNotice, setFallbackNotice] = useState<string | null>(null);
  const [repoMeta, setRepoMeta] = useState<RepositoryMeta | null>(null);

  const [categories, setCategories] = useState<Category[]>([]);
  const [goals, setGoals] = useState<Goal[]>([]);
  const [milestones, setMilestones] = useState<Milestone[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [subtasks, setSubtasks] = useState<Subtask[]>([]);
  const [schedules, setSchedules] = useState<ScheduleBlock[]>([]);
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [completions, setCompletions] = useState<CompletionRecord[]>([]);
  const [focusSessions, setFocusSessions] = useState<FocusSession[]>([]);
  const [activityHistory, setActivityHistory] = useState<ActivityEntry[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_APP_SETTINGS);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback(
    (title: string, description?: string, variant: ToastMessage['variant'] = 'info') => {
      const id = generateId('toast');
      setToasts((prev) => [...prev.slice(-3), { id, title, description, variant }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4200);
    },
    []
  );

  useEffect(() => {
    const handleStorageWarning = (event: Event) => {
      const detail = (event as CustomEvent<{ message?: string }>).detail;
      pushToast(
        'Changes may not be saved',
        detail?.message ?? 'Browser storage is unavailable. Changes may be lost when the app closes.',
        'warning'
      );
    };
    window.addEventListener('momentum:storage-warning', handleStorageWarning);
    return () => window.removeEventListener('momentum:storage-warning', handleStorageWarning);
  }, [pushToast]);

  const [dayTick, setDayTick] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setDayTick((t) => t + 1), 60_000);
    return () => window.clearInterval(id);
  }, []);
  const todayStr = useMemo(() => getLocalDateString(new Date(), settings.timezone), [dayTick, settings.timezone]);

  const hydrateFromRepo = useCallback(async (repo: MomentumRepository) => {
    const data = await repo.loadAll();
    const hydratedSettings = hydrateSettings(data.settingsMap);
    setCategories(data.categories);
    setGoals(data.goals);
    setMilestones(data.milestones);
    setTasks(data.tasks);
    setSubtasks(data.subtasks);
    setSchedules(data.schedules);
    setReminders(data.reminders);
    setCompletions(data.completions);
    setFocusSessions(data.focusSessions);
    setActivityHistory(data.activityHistory);
    setSettings(hydratedSettings);
    applyDesignTokens(hydratedSettings);
    setRepoMeta(repo.getMeta());
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        if (injectedRepository) {
          await injectedRepository.init();
          repoRef.current = injectedRepository;
          if (!active) return;
          await hydrateFromRepo(injectedRepository);
        } else {
          const { repository, fallbackNotice: notice } = await createRepository(userId);
          if (!active) { if (userId) stopCloudSync(userId); return; }
          repoRef.current = repository;
          setFallbackNotice(notice);
          await hydrateFromRepo(repository);
        }
        if (active) setReady(true);
      } catch (err) {
        if (active) {
          setLoadError(normalizeErrorMessage(err, 'Failed to initialize MOMENTUM database.'));
          setReady(true);
        }
      }
    })();
    return () => {
      active = false;
      if (userId) stopCloudSync(userId);
    };
  }, [hydrateFromRepo, injectedRepository, userId]);

  const getRepo = useCallback((): MomentumRepository => {
    if (!repoRef.current) {
      throw new Error('Database repository is not ready yet.');
    }
    return repoRef.current;
  }, []);

  useEffect(() => {
    const handleCloudUpdate = () => {
      if (repoRef.current) void hydrateFromRepo(repoRef.current);
    };
    const handleSyncError = (event: Event) => {
      const detail = (event as CustomEvent<{ message?: string }>).detail;
      pushToast('Cloud sync unavailable', detail?.message ?? 'Your local workspace is still available. Sync will retry.', 'warning');
    };
    const handleSyncConflict = (event: Event) => {
      const detail = (event as CustomEvent<{ message?: string }>).detail;
      pushToast('Sync paused to protect your data', detail?.message ?? 'A cloud conflict needs attention. Local data has been preserved.', 'warning');
    };
    window.addEventListener('momentum:cloud-data-updated', handleCloudUpdate);
    window.addEventListener('momentum:sync-error', handleSyncError);
    window.addEventListener('momentum:sync-conflict', handleSyncConflict);
    return () => {
      window.removeEventListener('momentum:cloud-data-updated', handleCloudUpdate);
      window.removeEventListener('momentum:sync-error', handleSyncError);
      window.removeEventListener('momentum:sync-conflict', handleSyncConflict);
    };
  }, [hydrateFromRepo, pushToast, userId]);

  const recordActivity = useCallback(
    async (entityType: string, entityId: string | null, action: string, summary: string) => {
      const entry: ActivityEntry = {
        id: generateId('act'),
        entityType,
        entityId,
        action,
        summary,
        metadataJson: null,
        createdAt: new Date().toISOString(),
      };
      await getRepo().insertActivity(entry);
      setActivityHistory((prev) => [entry, ...prev].slice(0, 200));
    },
    [getRepo]
  );

  const syncGoalProgress = useCallback(
    async (goalId: string, nextMilestones?: Milestone[], nextTasks?: Task[]) => {
      const repo = getRepo();
      const targetGoal = goals.find((g) => g.id === goalId);
      if (!targetGoal) return;
      const msList = (nextMilestones ?? milestones).filter((m) => m.goalId === goalId);
      const taskList = (nextTasks ?? tasks).filter((t) => t.goalId === goalId);
      const progressPercent = calculateGoalProgress(targetGoal, msList, taskList);
      const status = deriveGoalStatus(targetGoal, progressPercent);
      if (progressPercent === targetGoal.progressPercent && status === targetGoal.status) return;
      const updated: Goal = { ...targetGoal, progressPercent, status, updatedAt: new Date().toISOString() };
      await repo.upsertGoal(updated);
      setGoals((prev) => prev.map((g) => (g.id === goalId ? updated : g)));
    },
    [getRepo, goals, milestones, tasks]
  );

  const createGoal = useCallback(
    async (input: GoalInput & { isLeetcodeTracker?: boolean }): Promise<Goal> => {
      validateGoalInput(input);
      const nowIso = new Date().toISOString();
      const targetValue = input.targetValue ?? 100;
      const currentValue = input.currentValue ?? 0;
      const baseGoal: Goal = {
        id: generateId('goal'),
        categoryId: input.categoryId,
        title: input.title.trim(),
        description: input.description?.trim() ?? '',
        priority: input.priority ?? 'medium',
        status: input.status ?? 'not_started',
        startDate: input.startDate || null,
        targetDate: input.targetDate || null,
        targetValue,
        currentValue,
        unit: input.unit?.trim() || '%',
        progressPercent: 0,
        manualProgressOverride: false,
        isLeetcodeTracker: Boolean(input.isLeetcodeTracker),
        notes: input.notes?.trim() ?? '',
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      baseGoal.progressPercent = calculateGoalProgress(baseGoal, [], []);
      baseGoal.status = input.status ?? deriveGoalStatus(baseGoal, baseGoal.progressPercent);
      await getRepo().upsertGoal(baseGoal);
      setGoals((prev) => [...prev, baseGoal]);
      await recordActivity('goal', baseGoal.id, 'created', `Created goal "${baseGoal.title}".`);
      pushToast('Goal created', baseGoal.title, 'success');
      return baseGoal;
    },
    [getRepo, pushToast, recordActivity]
  );

  const updateGoal = useCallback(
    async (id: string, patch: Partial<Goal>): Promise<void> => {
      const existing = goals.find((g) => g.id === id);
      if (!existing) return;
      const merged: Goal = { ...existing, ...patch, updatedAt: new Date().toISOString() };
      validateGoalInput({
        title: merged.title,
        categoryId: merged.categoryId,
        priority: merged.priority,
        status: merged.status,
        startDate: merged.startDate,
        targetDate: merged.targetDate,
        targetValue: merged.targetValue,
        currentValue: merged.currentValue,
      });
      if (patch.progressPercent === undefined) {
        const msList = milestones.filter((m) => m.goalId === id);
        const taskList = tasks.filter((t) => t.goalId === id);
        merged.progressPercent = calculateGoalProgress(merged, msList, taskList);
      }
      if (patch.status === undefined) {
        merged.status = deriveGoalStatus(merged, merged.progressPercent);
      }
      await getRepo().upsertGoal(merged);
      setGoals((prev) => prev.map((g) => (g.id === id ? merged : g)));
      if (merged.isLeetcodeTracker && merged.targetValue !== existing.targetValue) {
        await getRepo().setSetting('leetcodeTarget', JSON.stringify(merged.targetValue), merged.updatedAt);
        setSettings((prev) => ({ ...prev, leetcodeTarget: merged.targetValue }));
      }
      await recordActivity('goal', id, 'updated', `Updated goal "${merged.title}".`);
    },
    [getRepo, goals, milestones, recordActivity, tasks]
  );

  const deleteGoal = useCallback(
    async (id: string): Promise<void> => {
      const target = goals.find((g) => g.id === id);
      await getRepo().deleteGoal(id);
      const removedMsIds = new Set(milestones.filter((m) => m.goalId === id).map((m) => m.id));
      setGoals((prev) => prev.filter((g) => g.id !== id));
      setMilestones((prev) => prev.filter((m) => m.goalId !== id));
      setReminders((prev) => prev.filter((r) => r.goalId !== id));
      setTasks((prev) =>
        prev.map((t) =>
          t.goalId === id || (t.milestoneId && removedMsIds.has(t.milestoneId))
            ? { ...t, goalId: null, milestoneId: null }
            : t
        )
      );
      if (target) {
        await recordActivity('goal', id, 'deleted', `Deleted goal "${target.title}".`);
        pushToast('Goal deleted', target.title, 'warning');
      }
    },
    [getRepo, goals, milestones, pushToast, recordActivity]
  );

  const setLeetcodeCount = useCallback(
    async (nextCount: number, notes = ''): Promise<void> => {
      const lcGoal = goals.find((g) => g.isLeetcodeTracker);
      if (!lcGoal) return;
      const clamped = Math.max(0, Math.round(nextCount));
      const delta = clamped - lcGoal.currentValue;
      const nowIso = new Date().toISOString();
      const updated: Goal = {
        ...lcGoal,
        currentValue: clamped,
        manualProgressOverride: false,
        progressPercent: calculateGoalProgress({ ...lcGoal, currentValue: clamped, manualProgressOverride: false }, [], []),
        updatedAt: nowIso,
      };
      updated.status = deriveGoalStatus(updated, updated.progressPercent);
      await getRepo().upsertGoal(updated);
      setGoals((prev) => prev.map((g) => (g.id === lcGoal.id ? updated : g)));

      if (delta !== 0) {
        const comp: CompletionRecord = {
          id: generateId('cmp'),
          entityType: 'leetcode',
          entityId: lcGoal.id,
          categoryId: lcGoal.categoryId,
          quantity: delta,
          completedAt: nowIso,
          localDate: getLocalDateString(new Date(), settings.timezone),
          notes: notes.trim() || (delta > 0 ? `Logged +${delta} LeetCode problem(s)` : `Adjusted by ${delta}`),
        };
        await getRepo().insertCompletion(comp);
        setCompletions((prev) => [comp, ...prev]);
        await recordActivity('leetcode', lcGoal.id, 'updated', `LeetCode counter set to ${clamped} / ${lcGoal.targetValue}.`);
      }
    },
    [getRepo, goals, recordActivity, settings.timezone]
  );

  const adjustLeetcodeCount = useCallback(
    async (delta: number, notes = ''): Promise<void> => {
      const lcGoal = goals.find((g) => g.isLeetcodeTracker);
      if (!lcGoal) return;
      await setLeetcodeCount(lcGoal.currentValue + delta, notes);
    },
    [goals, setLeetcodeCount]
  );

  const addMilestone = useCallback(
    async (input: MilestoneInput & { description?: string }): Promise<void> => {
      validateMilestoneInput(input);
      const count = milestones.filter((m) => m.goalId === input.goalId).length;
      const ms: Milestone = {
        id: generateId('ms'),
        goalId: input.goalId,
        title: input.title.trim(),
        description: input.description?.trim() ?? '',
        targetDate: input.targetDate || null,
        isCompleted: false,
        completedAt: null,
        sortOrder: count + 1,
        createdAt: new Date().toISOString(),
      };
      await getRepo().upsertMilestone(ms);
      const nextList = [...milestones, ms];
      setMilestones(nextList);
      await syncGoalProgress(input.goalId, nextList);
      pushToast('Milestone added', ms.title, 'success');
    },
    [getRepo, milestones, pushToast, syncGoalProgress]
  );

  const toggleMilestone = useCallback(
    async (milestoneId: string): Promise<void> => {
      const existing = milestones.find((m) => m.id === milestoneId);
      if (!existing) return;
      const nowIso = new Date().toISOString();
      const updated: Milestone = {
        ...existing,
        isCompleted: !existing.isCompleted,
        completedAt: !existing.isCompleted ? nowIso : null,
      };
      await getRepo().upsertMilestone(updated);
      const nextList = milestones.map((m) => (m.id === milestoneId ? updated : m));
      setMilestones(nextList);
      if (updated.isCompleted) {
        const goal = goals.find((g) => g.id === existing.goalId);
        const comp: CompletionRecord = {
          id: generateId('cmp'),
          entityType: 'milestone',
          entityId: milestoneId,
          categoryId: goal?.categoryId ?? null,
          quantity: 1,
          completedAt: nowIso,
          localDate: getLocalDateString(new Date(), settings.timezone),
          notes: `Completed milestone: ${updated.title}`,
        };
        await getRepo().insertCompletion(comp);
        setCompletions((prev) => [comp, ...prev]);
      }
      await syncGoalProgress(existing.goalId, nextList);
    },
    [getRepo, goals, milestones, settings.timezone, syncGoalProgress]
  );

  const deleteMilestone = useCallback(
    async (milestoneId: string): Promise<void> => {
      const existing = milestones.find((m) => m.id === milestoneId);
      if (!existing) return;
      await getRepo().deleteMilestone(milestoneId);
      const nextList = milestones.filter((m) => m.id !== milestoneId);
      setMilestones(nextList);
      setTasks((prev) => prev.map((t) => (t.milestoneId === milestoneId ? { ...t, milestoneId: null } : t)));
      await syncGoalProgress(existing.goalId, nextList);
    },
    [getRepo, milestones, syncGoalProgress]
  );

  const createTask = useCallback(
    async (input: TaskInput & { reminderAt?: string | null; subtaskTitles?: string[] }): Promise<Task> => {
      validateTaskInput(input);
      const nowIso = new Date().toISOString();
      const task: Task = {
        id: generateId('task'),
        categoryId: input.categoryId || null,
        goalId: input.goalId || null,
        milestoneId: input.milestoneId || null,
        title: input.title.trim(),
        notes: input.notes?.trim() ?? '',
        priority: input.priority ?? 'medium',
        status: input.status ?? 'pending',
        dueDate: input.dueDate || null,
        dueTime: input.dueTime || null,
        estimatedMinutes: input.estimatedMinutes ?? null,
        recurrenceRule: input.recurrenceRule ?? 'none',
        recurrenceDays: input.recurrenceDays ?? null,
        recurrenceEndDate: input.recurrenceEndDate || null,
        parentRecurringId: null,
        sortOrder: tasks.length + 1,
        completedAt: input.status === 'completed' ? nowIso : null,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      await getRepo().upsertTask(task);
      const nextTasks = [task, ...tasks];
      setTasks(nextTasks);

      if (input.subtaskTitles && input.subtaskTitles.length > 0) {
        const addedSubtasks: Subtask[] = [];
        for (let i = 0; i < input.subtaskTitles.length; i += 1) {
          const title = input.subtaskTitles[i].trim();
          if (!title) continue;
          const sub: Subtask = {
            id: generateId('sub'),
            taskId: task.id,
            title,
            isCompleted: false,
            sortOrder: i + 1,
            createdAt: nowIso,
          };
          await getRepo().upsertSubtask(sub);
          addedSubtasks.push(sub);
        }
        if (addedSubtasks.length > 0) {
          setSubtasks((prev) => [...prev, ...addedSubtasks]);
        }
      }

      if (input.reminderAt) {
        const parsed = new Date(input.reminderAt);
        if (!Number.isNaN(parsed.getTime())) {
          const rem: Reminder = {
            id: generateId('rem'),
            taskId: task.id,
            goalId: task.goalId,
            title: task.title,
            message: task.notes || 'Scheduled task reminder',
            remindAt: parsed.toISOString(),
            recurrenceRule: task.recurrenceRule,
            status: 'scheduled',
            snoozedUntil: null,
            deliveryStatus: 'pending',
            lastTriggeredAt: null,
            createdAt: nowIso,
            updatedAt: nowIso,
          };
          await getRepo().upsertReminder(rem);
          setReminders((prev) => [...prev, rem]);
        }
      }

      if (task.goalId) {
        await syncGoalProgress(task.goalId, undefined, nextTasks);
      }
      await recordActivity('task', task.id, 'created', `Added task "${task.title}".`);
      pushToast('Task added', task.title, 'success');
      return task;
    },
    [getRepo, pushToast, recordActivity, syncGoalProgress, tasks]
  );

  const updateTask = useCallback(
    async (id: string, patch: Partial<Task>): Promise<void> => {
      const existing = tasks.find((t) => t.id === id);
      if (!existing) return;
      const nowIso = new Date().toISOString();
      const statusChangedToComplete = patch.status === 'completed' && existing.status !== 'completed';
      const statusChangedFromComplete = patch.status !== undefined && patch.status !== 'completed' && existing.status === 'completed';
      const merged: Task = {
        ...existing,
        ...patch,
        completedAt: statusChangedToComplete ? nowIso : statusChangedFromComplete ? null : existing.completedAt,
        updatedAt: nowIso,
      };
      validateTaskInput({
        title: merged.title,
        priority: merged.priority,
        status: merged.status,
        dueDate: merged.dueDate,
        dueTime: merged.dueTime,
        estimatedMinutes: merged.estimatedMinutes,
        recurrenceRule: merged.recurrenceRule,
        recurrenceEndDate: merged.recurrenceEndDate,
      });
      await getRepo().upsertTask(merged);
      if (statusChangedToComplete) {
        const comp: CompletionRecord = {
          id: generateId('cmp'),
          entityType: 'task',
          entityId: id,
          categoryId: merged.categoryId,
          quantity: 1,
          completedAt: nowIso,
          localDate: getLocalDateString(new Date(), settings.timezone),
          notes: `Completed: ${merged.title}`,
        };
        await getRepo().insertCompletion(comp);
        setCompletions((prev) => [comp, ...prev]);
        await recordActivity('task', id, 'completed', `Completed task "${merged.title}".`);
        const linkedReminders = reminders.filter((reminder) => reminder.taskId === id && reminder.status !== 'dismissed');
        for (const reminder of linkedReminders) {
          await cancelNativeScheduledReminder(reminder.id);
          await getRepo().upsertReminder({ ...reminder, status: 'dismissed', snoozedUntil: null, updatedAt: nowIso });
        }
        if (linkedReminders.length > 0) {
          setReminders((prev) => prev.map((reminder) =>
            reminder.taskId === id ? { ...reminder, status: 'dismissed', snoozedUntil: null, updatedAt: nowIso } : reminder
          ));
        }
      }
      const nextTasks = tasks.map((t) => (t.id === id ? merged : t));
      setTasks(nextTasks);
      if (existing.goalId) await syncGoalProgress(existing.goalId, undefined, nextTasks);
      if (merged.goalId && merged.goalId !== existing.goalId) {
        await syncGoalProgress(merged.goalId, undefined, nextTasks);
      }
    },
    [getRepo, recordActivity, reminders, settings.timezone, syncGoalProgress, tasks]
  );

  const saveTaskReminder = useCallback(
    async (taskId: string, remindAt: string | null): Promise<void> => {
      const task = tasks.find((item) => item.id === taskId);
      if (!task) throw new Error('The linked task could not be found.');
      const linked = reminders.filter((item) => item.taskId === taskId);
      if (!remindAt) {
        for (const reminder of linked) {
          await cancelNativeScheduledReminder(reminder.id);
          await getRepo().deleteReminder(reminder.id);
        }
        if (linked.length > 0) setReminders((prev) => prev.filter((item) => item.taskId !== taskId));
        return;
      }
      validateReminderInput({ title: task.title, remindAt, recurrenceRule: task.recurrenceRule });
      const parsed = new Date(remindAt);
      if (Number.isNaN(parsed.getTime())) throw new Error('Choose a valid reminder date and time.');
      const nowIso = new Date().toISOString();
      const existing = linked.find((item) => item.status !== 'dismissed');
      const next: Reminder = existing
        ? { ...existing, title: task.title, message: task.notes || 'Scheduled task reminder', remindAt: parsed.toISOString(), recurrenceRule: task.recurrenceRule, status: 'scheduled', snoozedUntil: null, deliveryStatus: 'pending', updatedAt: nowIso }
        : { id: generateId('rem'), taskId: task.id, goalId: task.goalId, title: task.title, message: task.notes || 'Scheduled task reminder', remindAt: parsed.toISOString(), recurrenceRule: task.recurrenceRule, status: 'scheduled', snoozedUntil: null, deliveryStatus: 'pending', lastTriggeredAt: null, createdAt: nowIso, updatedAt: nowIso };
      if (existing) await cancelNativeScheduledReminder(existing.id);
      await getRepo().upsertReminder(next);
      setReminders((prev) => existing ? prev.map((item) => item.id === existing.id ? next : item) : [...prev, next].sort((a, b) => a.remindAt.localeCompare(b.remindAt)));
    },
    [getRepo, reminders, tasks]
  );

  const toggleTaskComplete = useCallback(
    async (taskId: string): Promise<void> => {
      const existing = tasks.find((t) => t.id === taskId);
      if (!existing) return;
      const nowIso = new Date().toISOString();
      const willComplete = existing.status !== 'completed';
      const updated: Task = {
        ...existing,
        status: willComplete ? 'completed' : 'pending',
        completedAt: willComplete ? nowIso : null,
        updatedAt: nowIso,
      };
      await getRepo().upsertTask(updated);
      let nextTasks = tasks.map((t) => (t.id === taskId ? updated : t));

      if (willComplete) {
        const comp: CompletionRecord = {
          id: generateId('cmp'),
          entityType: 'task',
          entityId: taskId,
          categoryId: existing.categoryId,
          quantity: 1,
          completedAt: nowIso,
          localDate: getLocalDateString(new Date(), settings.timezone),
          notes: `Completed: ${existing.title}`,
        };
        await getRepo().insertCompletion(comp);
        setCompletions((prev) => [comp, ...prev]);

        // Auto-schedule next occurrence for recurring tasks
        if (existing.recurrenceRule !== 'none' && existing.dueDate) {
          const nextDue = computeNextRecurrenceDate(existing.dueDate, existing.recurrenceRule, existing.recurrenceDays);
          if (nextDue && (!existing.recurrenceEndDate || nextDue <= existing.recurrenceEndDate)) {
            const recurringCopy: Task = {
              ...existing,
              id: generateId('task'),
              status: 'pending',
              dueDate: nextDue,
              parentRecurringId: existing.parentRecurringId ?? existing.id,
              completedAt: null,
              createdAt: nowIso,
              updatedAt: nowIso,
            };
            await getRepo().upsertTask(recurringCopy);
            nextTasks = [recurringCopy, ...nextTasks];
            pushToast('Next recurrence scheduled', `${recurringCopy.title} → ${nextDue}`, 'info');
          }
        }
        await recordActivity('task', taskId, 'completed', `Completed task "${existing.title}".`);

        // A task-linked reminder is cleared only after its task is completed.
        const linkedReminders = reminders.filter((reminder) => reminder.taskId === taskId && reminder.status !== 'dismissed');
        for (const reminder of linkedReminders) {
          await cancelNativeScheduledReminder(reminder.id);
          const completedReminder: Reminder = {
            ...reminder,
            status: 'dismissed',
            snoozedUntil: null,
            updatedAt: nowIso,
          };
          await getRepo().upsertReminder(completedReminder);
        }
        if (linkedReminders.length > 0) {
          setReminders((prev) => prev.map((reminder) =>
            reminder.taskId === taskId ? { ...reminder, status: 'dismissed', snoozedUntil: null, updatedAt: nowIso } : reminder
          ));
        }
      }

      setTasks(nextTasks);
      if (existing.goalId) {
        await syncGoalProgress(existing.goalId, undefined, nextTasks);
      }
    },
    [getRepo, pushToast, recordActivity, reminders, settings.timezone, syncGoalProgress, tasks]
  );

  const deleteTask = useCallback(
    async (taskId: string): Promise<void> => {
      const existing = tasks.find((t) => t.id === taskId);
      for (const reminder of reminders.filter((item) => item.taskId === taskId)) {
        await cancelNativeScheduledReminder(reminder.id);
      }
      await getRepo().deleteTask(taskId);
      const nextTasks = tasks.filter((t) => t.id !== taskId);
      setTasks(nextTasks);
      setSubtasks((prev) => prev.filter((st) => st.taskId !== taskId));
      setReminders((prev) => prev.filter((r) => r.taskId !== taskId));
      if (existing?.goalId) {
        await syncGoalProgress(existing.goalId, undefined, nextTasks);
      }
      if (existing) {
        pushToast('Task deleted', existing.title, 'warning');
      }
    },
    [getRepo, pushToast, reminders, syncGoalProgress, tasks]
  );

  const addSubtask = useCallback(
    async (taskId: string, title: string): Promise<void> => {
      const clean = title.trim();
      if (!clean) return;
      const count = subtasks.filter((s) => s.taskId === taskId).length;
      const sub: Subtask = {
        id: generateId('sub'),
        taskId,
        title: clean,
        isCompleted: false,
        sortOrder: count + 1,
        createdAt: new Date().toISOString(),
      };
      await getRepo().upsertSubtask(sub);
      setSubtasks((prev) => [...prev, sub]);
    },
    [getRepo, subtasks]
  );

  const toggleSubtask = useCallback(
    async (subtaskId: string): Promise<void> => {
      const existing = subtasks.find((s) => s.id === subtaskId);
      if (!existing) return;
      const updated = { ...existing, isCompleted: !existing.isCompleted };
      await getRepo().upsertSubtask(updated);
      setSubtasks((prev) => prev.map((s) => (s.id === subtaskId ? updated : s)));
    },
    [getRepo, subtasks]
  );

  const deleteSubtask = useCallback(
    async (subtaskId: string): Promise<void> => {
      await getRepo().deleteSubtask(subtaskId);
      setSubtasks((prev) => prev.filter((s) => s.id !== subtaskId));
    },
    [getRepo]
  );

  const saveSchedule = useCallback(
    async (input: ScheduleInput & { id?: string; notes?: string; isActive?: boolean }): Promise<void> => {
      validateScheduleInput(input);
      const nowIso = new Date().toISOString();
      const existing = input.id ? schedules.find((s) => s.id === input.id) : undefined;
      const block: ScheduleBlock = {
        id: existing?.id ?? generateId('sch'),
        label: input.label.trim(),
        scheduleType: input.scheduleType,
        startTime: input.isFlexible ? null : input.startTime || null,
        endTime: input.isFlexible ? null : input.endTime || null,
        daysOfWeek: input.daysOfWeek,
        notes: input.notes?.trim() ?? '',
        isFlexible: input.isFlexible,
        isActive: input.isActive ?? existing?.isActive ?? true,
        createdAt: existing?.createdAt ?? nowIso,
        updatedAt: nowIso,
      };
      await getRepo().upsertSchedule(block);
      setSchedules((prev) => {
        const idx = prev.findIndex((x) => x.id === block.id);
        if (idx === -1) return [...prev, block];
        const copy = [...prev];
        copy[idx] = block;
        return copy;
      });
      pushToast('Schedule saved', block.label, 'success');
    },
    [getRepo, pushToast, schedules]
  );

  const deleteSchedule = useCallback(
    async (id: string): Promise<void> => {
      const target = schedules.find((s) => s.id === id);
      await getRepo().deleteSchedule(id);
      setSchedules((prev) => prev.filter((s) => s.id !== id));
      if (target) pushToast('Schedule removed', target.label, 'warning');
    },
    [getRepo, pushToast, schedules]
  );

  const createReminder = useCallback(
    async (input: ReminderInput & { message?: string; taskId?: string | null; goalId?: string | null }): Promise<void> => {
      validateReminderInput(input);
      const nowIso = new Date().toISOString();
      const rem: Reminder = {
        id: generateId('rem'),
        taskId: input.taskId ?? null,
        goalId: input.goalId ?? null,
        title: input.title.trim(),
        message: input.message?.trim() ?? '',
        remindAt: new Date(input.remindAt).toISOString(),
        recurrenceRule: input.recurrenceRule ?? 'none',
        status: 'scheduled',
        snoozedUntil: null,
        deliveryStatus: 'pending',
        lastTriggeredAt: null,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      await getRepo().upsertReminder(rem);
      setReminders((prev) => [...prev, rem].sort((a, b) => a.remindAt.localeCompare(b.remindAt)));
      pushToast('Reminder scheduled', rem.title, 'success');
    },
    [getRepo, pushToast]
  );

  const snoozeReminder = useCallback(
    async (id: string, minutes: number): Promise<void> => {
      const existing = reminders.find((r) => r.id === id);
      if (!existing) return;
      await cancelNativeScheduledReminder(id);
      const nowIso = new Date().toISOString();
      const updated: Reminder = {
        ...existing,
        status: 'snoozed',
        snoozedUntil: computeSnoozeIso(minutes),
        updatedAt: nowIso,
      };
      await getRepo().upsertReminder(updated);
      setReminders((prev) => prev.map((r) => (r.id === id ? updated : r)));
      pushToast('Reminder snoozed', `Will remind again in ${minutes} min.`, 'info');
    },
    [getRepo, pushToast, reminders]
  );

  const dismissReminder = useCallback(
    async (id: string): Promise<void> => {
      const existing = reminders.find((r) => r.id === id);
      if (!existing) return;
      const linkedTask = existing.taskId ? tasks.find((task) => task.id === existing.taskId) : null;
      if (linkedTask && linkedTask.status !== 'completed') {
        pushToast('Complete the task first', 'This reminder stays active until its linked task is completed.', 'warning');
        return;
      }
      await cancelNativeScheduledReminder(id);
      const nowIso = new Date().toISOString();
      const nextIso = advanceRecurringReminderIso(existing.remindAt, existing.recurrenceRule, settings.timezone);
      const updated: Reminder = nextIso
        ? {
            ...existing,
            remindAt: nextIso,
            status: 'scheduled',
            snoozedUntil: null,
            deliveryStatus: 'pending',
            updatedAt: nowIso,
          }
        : {
            ...existing,
            status: 'dismissed',
            snoozedUntil: null,
            updatedAt: nowIso,
          };
      await getRepo().upsertReminder(updated);
      setReminders((prev) => prev.map((r) => (r.id === id ? updated : r)));
    },
    [getRepo, pushToast, reminders, settings.timezone, tasks]
  );

  const deleteReminder = useCallback(
    async (id: string): Promise<void> => {
      const target = reminders.find((r) => r.id === id);
      await cancelNativeScheduledReminder(id);
      await getRepo().deleteReminder(id);
      setReminders((prev) => prev.filter((r) => r.id !== id));
      if (target) pushToast('Reminder deleted', target.title, 'warning');
    },
    [getRepo, pushToast, reminders]
  );

  // Keep Android's native alarm queue aligned with the local reminder database.
  // These alarms are delivered by Android even when the WebView is closed.
  useEffect(() => {
    if (!ready) return;
    void syncNativeScheduledReminders(reminders, settings.notificationsEnabled);
  }, [ready, reminders, settings.notificationsEnabled]);

  // Foreground reminder poller — stable interval with in-flight deduplication
  const remindersRef = useRef<Reminder[]>(reminders);
  const notificationsEnabledRef = useRef<boolean>(settings.notificationsEnabled);
  const inFlightReminderIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    remindersRef.current = reminders;
  }, [reminders]);

  useEffect(() => {
    notificationsEnabledRef.current = settings.notificationsEnabled;
  }, [settings.notificationsEnabled]);

  useEffect(() => {
    if (!ready) return;
    let active = true;
    const poll = async () => {
      const due = getDueReminders(remindersRef.current, Date.now());
      for (const rem of due) {
        if (!active || inFlightReminderIdsRef.current.has(rem.id)) continue;
        inFlightReminderIdsRef.current.add(rem.id);
        try {
          const nowIso = new Date().toISOString();
          const delivery = await dispatchDueReminderNotification(
            rem.title,
            rem.message || 'MOMENTUM reminder',
            notificationsEnabledRef.current,
            rem.id
          );
          const updated: Reminder = {
            ...rem,
            status: 'triggered',
            deliveryStatus: delivery,
            lastTriggeredAt: nowIso,
            updatedAt: nowIso,
          };
          await getRepo().upsertReminder(updated);
          if (active) {
            setReminders((prev) => prev.map((r) => (r.id === rem.id ? updated : r)));
          }
        } finally {
          inFlightReminderIdsRef.current.delete(rem.id);
        }
      }
    };
    void poll();
    const timer = window.setInterval(() => {
      void poll();
    }, 15_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [getRepo, ready]);

  const logFocusSession = useCallback(
    async (input: {
      label: string;
      plannedMinutes: number;
      actualMinutes: number;
      taskId?: string | null;
      goalId?: string | null;
      categoryId?: string | null;
      startedAt?: string;
      notes?: string;
    }): Promise<void> => {
      const nowIso = new Date().toISOString();
      const session: FocusSession = {
        id: generateId('foc'),
        taskId: input.taskId ?? null,
        goalId: input.goalId ?? null,
        categoryId: input.categoryId ?? null,
        label: input.label.trim() || 'Focus session',
        plannedMinutes: Math.max(1, Math.round(input.plannedMinutes)),
        actualMinutes: Math.max(0, Math.round(input.actualMinutes)),
        startedAt: input.startedAt ?? nowIso,
        endedAt: nowIso,
        status: 'completed',
        notes: input.notes?.trim() ?? '',
      };
      await getRepo().upsertFocusSession(session);
      setFocusSessions((prev) => [session, ...prev]);
      await recordActivity('focus', session.id, 'completed', `Logged ${session.actualMinutes}m focus session: ${session.label}.`);
      pushToast('Focus session logged', `${session.actualMinutes} minutes recorded.`, 'success');
    },
    [getRepo, pushToast, recordActivity]
  );

  const deleteFocusSession = useCallback(
    async (id: string): Promise<void> => {
      await getRepo().deleteFocusSession(id);
      setFocusSessions((prev) => prev.filter((f) => f.id !== id));
    },
    [getRepo]
  );

  const updateSettings = useCallback(
    async (patch: Partial<AppSettings>): Promise<void> => {
      const nowIso = new Date().toISOString();
      const next: AppSettings = { ...settings, ...patch };
      for (const [key, val] of Object.entries(patch)) {
        await getRepo().setSetting(key, JSON.stringify(val), nowIso);
      }
      setSettings(next);
      applyDesignTokens(next);
      if (patch.leetcodeTarget !== undefined && Number.isFinite(patch.leetcodeTarget) && patch.leetcodeTarget > 0) {
        const lcGoal = goals.find((g) => g.isLeetcodeTracker);
        if (lcGoal && lcGoal.targetValue !== patch.leetcodeTarget) {
          const nextTarget = Math.round(patch.leetcodeTarget);
          const nextPct = calculateGoalProgress(
            { ...lcGoal, targetValue: nextTarget, manualProgressOverride: false },
            [],
            []
          );
          const updatedLc: Goal = {
            ...lcGoal,
            targetValue: nextTarget,
            progressPercent: nextPct,
            status: deriveGoalStatus({ ...lcGoal, targetValue: nextTarget }, nextPct),
            updatedAt: nowIso,
          };
          await getRepo().upsertGoal(updatedLc);
          setGoals((prev) => prev.map((g) => (g.id === lcGoal.id ? updatedLc : g)));
        }
      }
    },
    [getRepo, goals, settings]
  );

  const resetThemeDefaults = useCallback(async (): Promise<void> => {
    await updateSettings({
      theme: DEFAULT_APP_SETTINGS.theme,
      accentPrimary: DEFAULT_APP_SETTINGS.accentPrimary,
      accentSecondary: DEFAULT_APP_SETTINGS.accentSecondary,
      accentDeep: DEFAULT_APP_SETTINGS.accentDeep,
      accentHighlight: DEFAULT_APP_SETTINGS.accentHighlight,
      bgMain: DEFAULT_APP_SETTINGS.bgMain,
    });
    pushToast('Design tokens reset', 'Restored Aqua Fresh (#00D6C9) default palette.', 'success');
  }, [pushToast, updateSettings]);

  const exportDatabaseSnapshot = useCallback(async (): Promise<DatabaseSnapshot> => {
    return await getRepo().exportSnapshot();
  }, [getRepo]);

  const importDatabaseSnapshot = useCallback(
    async (snapshot: DatabaseSnapshot): Promise<void> => {
      const repo = getRepo();
      await repo.importSnapshot(snapshot);
      await hydrateFromRepo(repo);
      pushToast('Backup restored', 'Database replaced from validated JSON snapshot.', 'success');
    },
    [getRepo, hydrateFromRepo, pushToast]
  );

  const reload = useCallback(async () => {
    await hydrateFromRepo(getRepo());
  }, [getRepo, hydrateFromRepo]);

  const value = useMemo<AppContextValue>(
    () => ({
      ready,
      loadError,
      fallbackNotice,
      repoMeta,
      todayStr,
      categories,
      goals,
      milestones,
      tasks,
      subtasks,
      schedules,
      reminders,
      completions,
      focusSessions,
      activityHistory,
      settings,
      toasts,
      dismissToast,
      pushToast,
      reload,
      createGoal,
      updateGoal,
      deleteGoal,
      adjustLeetcodeCount,
      setLeetcodeCount,
      addMilestone,
      toggleMilestone,
      deleteMilestone,
      createTask,
      updateTask,
      saveTaskReminder,
      toggleTaskComplete,
      deleteTask,
      addSubtask,
      toggleSubtask,
      deleteSubtask,
      saveSchedule,
      deleteSchedule,
      createReminder,
      snoozeReminder,
      dismissReminder,
      deleteReminder,
      logFocusSession,
      deleteFocusSession,
      updateSettings,
      resetThemeDefaults,
      exportDatabaseSnapshot,
      importDatabaseSnapshot,
    }),
    [
      ready,
      loadError,
      fallbackNotice,
      repoMeta,
      todayStr,
      categories,
      goals,
      milestones,
      tasks,
      subtasks,
      schedules,
      reminders,
      completions,
      focusSessions,
      activityHistory,
      settings,
      toasts,
      dismissToast,
      pushToast,
      reload,
      createGoal,
      updateGoal,
      deleteGoal,
      adjustLeetcodeCount,
      setLeetcodeCount,
      addMilestone,
      toggleMilestone,
      deleteMilestone,
      createTask,
      updateTask,
      saveTaskReminder,
      toggleTaskComplete,
      deleteTask,
      addSubtask,
      toggleSubtask,
      deleteSubtask,
      saveSchedule,
      deleteSchedule,
      createReminder,
      snoozeReminder,
      dismissReminder,
      deleteReminder,
      logFocusSession,
      deleteFocusSession,
      updateSettings,
      resetThemeDefaults,
      exportDatabaseSnapshot,
      importDatabaseSnapshot,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider.');
  return ctx;
}
