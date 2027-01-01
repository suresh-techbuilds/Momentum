import { CURRENT_SCHEMA_VERSION } from './migrations';
import {
  buildSeedCategories,
  buildSeedGoalsAndMilestones,
  buildSeedSchedules,
  DEFAULT_APP_SETTINGS,
  settingsToEntries,
} from './seed';
import type { MomentumRepository } from './repository';
import type {
  ActivityEntry,
  Category,
  CompletionRecord,
  DatabaseSnapshot,
  DeliveryStatus,
  FocusSession,
  Goal,
  HydratedData,
  Milestone,
  Reminder,
  RepositoryMeta,
  ScheduleBlock,
  SettingEntry,
  Subtask,
  Task,
} from './types';

const STORAGE_KEY = 'momentum_local_db_v1';

interface StorePayload {
  schemaVersion: number;
  categories: Category[];
  goals: Goal[];
  milestones: Milestone[];
  tasks: Task[];
  subtasks: Subtask[];
  schedules: ScheduleBlock[];
  reminders: Reminder[];
  completions: CompletionRecord[];
  focusSessions: FocusSession[];
  settings: SettingEntry[];
  activityHistory: ActivityEntry[];
}

function createInitialPayload(nowIso: string): StorePayload {
  const { goals, milestones } = buildSeedGoalsAndMilestones(nowIso);
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    categories: buildSeedCategories(nowIso),
    goals,
    milestones,
    tasks: [],
    subtasks: [],
    schedules: buildSeedSchedules(nowIso),
    reminders: [],
    completions: [],
    focusSessions: [],
    settings: settingsToEntries(DEFAULT_APP_SETTINGS, nowIso),
    activityHistory: [
      {
        id: 'act-seed-init',
        entityType: 'system',
        entityId: null,
        action: 'initialized',
        summary: 'MOMENTUM initialized in browser storage fallback mode (SQLite active inside Tauri builds).',
        metadataJson: null,
        createdAt: nowIso,
      },
    ],
  };
}

function upsertById<T extends { id: string }>(items: T[], item: T): T[] {
  const idx = items.findIndex((x) => x.id === item.id);
  if (idx === -1) return [...items, item];
  const copy = [...items];
  copy[idx] = item;
  return copy;
}

export class LocalStorageRepository implements MomentumRepository {
  private memory: StorePayload | null = null;
  private readonly storageKey: string;
  private storageWarningShown = false;

  constructor(storageKey: string = STORAGE_KEY) {
    this.storageKey = storageKey;
  }

  getMeta(): RepositoryMeta {
    return {
      engine: 'local_storage',
      databaseName: this.storageKey,
      schemaVersion: CURRENT_SCHEMA_VERSION,
    };
  }

  private read(): StorePayload {
    if (this.memory) return this.memory;
    try {
      const raw = typeof window !== 'undefined' ? window.localStorage.getItem(this.storageKey) : null;
      if (raw) {
        const parsed = JSON.parse(raw) as StorePayload;
        if (parsed && Array.isArray(parsed.categories)) {
          this.memory = parsed;
          return parsed;
        }
      }
    } catch {
      // Fallback to fresh in-memory payload if storage is blocked or corrupted
    }
    const seeded = createInitialPayload(new Date().toISOString());
    this.write(seeded);
    return seeded;
  }

  private write(payload: StorePayload): void {
    this.memory = payload;
    try {
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(this.storageKey, JSON.stringify(payload));
      }
    } catch {
      // Keep the current session usable, but explicitly warn that changes may not survive reload.
      if (!this.storageWarningShown && typeof window !== 'undefined') {
        this.storageWarningShown = true;
        window.dispatchEvent(new CustomEvent('momentum:storage-warning', {
          detail: { message: 'Browser storage is unavailable or full. Changes are kept for this session only and may be lost when the app closes.' },
        }));
      }
    }
  }

  async init(): Promise<void> {
    const data = this.read();
    if (data.categories.length === 0) {
      this.write(createInitialPayload(new Date().toISOString()));
    }
  }

  async loadAll(): Promise<HydratedData> {
    const data = this.read();
    const settingsMap: Record<string, string> = {};
    for (const s of data.settings) {
      settingsMap[s.key] = s.value;
    }
    return {
      categories: [...data.categories].sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name)),
      goals: [...data.goals],
      milestones: [...data.milestones].sort((a, b) => a.sortOrder - b.sortOrder),
      tasks: [...data.tasks],
      subtasks: [...data.subtasks].sort((a, b) => a.sortOrder - b.sortOrder),
      schedules: [...data.schedules],
      reminders: [...data.reminders].sort((a, b) => a.remindAt.localeCompare(b.remindAt)),
      completions: [...data.completions].sort((a, b) => b.completedAt.localeCompare(a.completedAt)),
      focusSessions: [...data.focusSessions].sort((a, b) => b.startedAt.localeCompare(a.startedAt)),
      settingsMap,
      activityHistory: [...data.activityHistory].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 200),
    };
  }

  async upsertCategory(category: Category): Promise<void> {
    const d = this.read();
    this.write({ ...d, categories: upsertById(d.categories, category) });
  }

  async upsertGoal(goal: Goal): Promise<void> {
    const d = this.read();
    this.write({ ...d, goals: upsertById(d.goals, goal) });
  }

  async deleteGoal(goalId: string): Promise<void> {
    const d = this.read();
    const removedMilestoneIds = new Set(d.milestones.filter((m) => m.goalId === goalId).map((m) => m.id));
    this.write({
      ...d,
      goals: d.goals.filter((g) => g.id !== goalId),
      milestones: d.milestones.filter((m) => m.goalId !== goalId),
      reminders: d.reminders.filter((r) => r.goalId !== goalId),
      tasks: d.tasks.map((t) =>
        t.goalId === goalId || (t.milestoneId && removedMilestoneIds.has(t.milestoneId))
          ? { ...t, goalId: null, milestoneId: null }
          : t
      ),
      focusSessions: d.focusSessions.map((f) => (f.goalId === goalId ? { ...f, goalId: null } : f)),
    });
  }

  async upsertMilestone(milestone: Milestone): Promise<void> {
    const d = this.read();
    this.write({ ...d, milestones: upsertById(d.milestones, milestone) });
  }

  async deleteMilestone(milestoneId: string): Promise<void> {
    const d = this.read();
    this.write({
      ...d,
      milestones: d.milestones.filter((m) => m.id !== milestoneId),
      tasks: d.tasks.map((t) => (t.milestoneId === milestoneId ? { ...t, milestoneId: null } : t)),
    });
  }

  async upsertTask(task: Task): Promise<void> {
    const d = this.read();
    this.write({ ...d, tasks: upsertById(d.tasks, task) });
  }

  async deleteTask(taskId: string): Promise<void> {
    const d = this.read();
    this.write({
      ...d,
      tasks: d.tasks
        .filter((t) => t.id !== taskId)
        .map((t) => (t.parentRecurringId === taskId ? { ...t, parentRecurringId: null } : t)),
      subtasks: d.subtasks.filter((st) => st.taskId !== taskId),
      reminders: d.reminders.filter((r) => r.taskId !== taskId),
      focusSessions: d.focusSessions.map((f) => (f.taskId === taskId ? { ...f, taskId: null } : f)),
    });
  }

  async upsertSubtask(subtask: Subtask): Promise<void> {
    const d = this.read();
    this.write({ ...d, subtasks: upsertById(d.subtasks, subtask) });
  }

  async deleteSubtask(subtaskId: string): Promise<void> {
    const d = this.read();
    this.write({ ...d, subtasks: d.subtasks.filter((s) => s.id !== subtaskId) });
  }

  async upsertSchedule(schedule: ScheduleBlock): Promise<void> {
    const d = this.read();
    this.write({ ...d, schedules: upsertById(d.schedules, schedule) });
  }

  async deleteSchedule(scheduleId: string): Promise<void> {
    const d = this.read();
    this.write({ ...d, schedules: d.schedules.filter((s) => s.id !== scheduleId) });
  }

  async upsertReminder(reminder: Reminder): Promise<void> {
    const d = this.read();
    this.write({ ...d, reminders: upsertById(d.reminders, reminder) });
  }

  async deleteReminder(reminderId: string): Promise<void> {
    const d = this.read();
    this.write({ ...d, reminders: d.reminders.filter((r) => r.id !== reminderId) });
  }

  async updateReminderDelivery(reminderId: string, deliveryStatus: DeliveryStatus, triggeredAt: string): Promise<void> {
    const d = this.read();
    this.write({
      ...d,
      reminders: d.reminders.map((r) =>
        r.id === reminderId
          ? { ...r, deliveryStatus, lastTriggeredAt: triggeredAt, updatedAt: triggeredAt }
          : r
      ),
    });
  }

  async insertCompletion(record: CompletionRecord): Promise<void> {
    const d = this.read();
    this.write({ ...d, completions: [record, ...d.completions] });
  }

  async upsertFocusSession(session: FocusSession): Promise<void> {
    const d = this.read();
    this.write({ ...d, focusSessions: upsertById(d.focusSessions, session) });
  }

  async deleteFocusSession(sessionId: string): Promise<void> {
    const d = this.read();
    this.write({ ...d, focusSessions: d.focusSessions.filter((f) => f.id !== sessionId) });
  }

  async setSetting(key: string, value: string, updatedAt: string): Promise<void> {
    const d = this.read();
    const idx = d.settings.findIndex((s) => s.key === key);
    const next = [...d.settings];
    if (idx === -1) next.push({ key, value, updatedAt });
    else next[idx] = { key, value, updatedAt };
    this.write({ ...d, settings: next });
  }

  async insertActivity(entry: ActivityEntry): Promise<void> {
    const d = this.read();
    this.write({ ...d, activityHistory: [entry, ...d.activityHistory].slice(0, 500) });
  }

  async exportSnapshot(): Promise<DatabaseSnapshot> {
    const d = this.read();
    return {
      schemaVersion: CURRENT_SCHEMA_VERSION,
      appName: 'MOMENTUM',
      exportedAt: new Date().toISOString(),
      categories: d.categories,
      goals: d.goals,
      milestones: d.milestones,
      tasks: d.tasks,
      subtasks: d.subtasks,
      schedules: d.schedules,
      reminders: d.reminders,
      completions: d.completions,
      focusSessions: d.focusSessions,
      settings: d.settings,
      activityHistory: d.activityHistory,
    };
  }

  async importSnapshot(snapshot: DatabaseSnapshot): Promise<void> {
    this.write({
      schemaVersion: snapshot.schemaVersion,
      categories: snapshot.categories,
      goals: snapshot.goals,
      milestones: snapshot.milestones,
      tasks: snapshot.tasks,
      subtasks: snapshot.subtasks,
      schedules: snapshot.schedules,
      reminders: snapshot.reminders,
      completions: snapshot.completions,
      focusSessions: snapshot.focusSessions,
      settings: snapshot.settings,
      activityHistory: snapshot.activityHistory,
    });
  }
}
