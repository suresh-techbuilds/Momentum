import Database from '@tauri-apps/plugin-sql';
import { CURRENT_SCHEMA_VERSION, runMigrations } from './migrations';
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

const DEFAULT_DB_URL = 'sqlite:momentum.db';

function parseJsonArray<T>(raw: string | null | undefined, fallback: T[]): T[] {
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : fallback;
  } catch {
    return fallback;
  }
}

export class SqliteRepository implements MomentumRepository {
  private db: Database | null = null;
  constructor(private readonly dbUrl: string = DEFAULT_DB_URL) {}

  getMeta(): RepositoryMeta {
    return {
      engine: 'sqlite',
      databaseName: this.dbUrl.replace(/^sqlite:/, ''),
      schemaVersion: CURRENT_SCHEMA_VERSION,
    };
  }

  private getDb(): Database {
    if (!this.db) {
      throw new Error('SQLite database is not initialized.');
    }
    return this.db;
  }

  async init(): Promise<void> {
    this.db = await Database.load(this.dbUrl);
    await runMigrations(this.db);

    const existingCats = await this.db.select<Array<{ count: number }>>('SELECT COUNT(*) as count FROM categories');
    if ((existingCats[0]?.count ?? 0) === 0) {
      const nowIso = new Date().toISOString();
      for (const cat of buildSeedCategories(nowIso)) {
        await this.upsertCategory(cat);
      }
      const { goals, milestones } = buildSeedGoalsAndMilestones(nowIso);
      for (const g of goals) {
        await this.upsertGoal(g);
      }
      for (const m of milestones) {
        await this.upsertMilestone(m);
      }
      for (const sch of buildSeedSchedules(nowIso)) {
        await this.upsertSchedule(sch);
      }
      for (const entry of settingsToEntries(DEFAULT_APP_SETTINGS, nowIso)) {
        await this.setSetting(entry.key, entry.value, entry.updatedAt);
      }
      await this.insertActivity({
        id: 'act-seed-init',
        entityType: 'system',
        entityId: null,
        action: 'initialized',
        summary: 'MOMENTUM workspace initialized with personal roadmap and Asia/Kolkata schedule defaults.',
        metadataJson: null,
        createdAt: nowIso,
      });
    }
  }

  async loadAll(): Promise<HydratedData> {
    const db = this.getDb();

    const [
      catRows,
      goalRows,
      msRows,
      taskRows,
      subRows,
      schRows,
      remRows,
      compRows,
      focusRows,
      setRows,
      actRows,
    ] = await Promise.all([
      db.select<Array<Record<string, unknown>>>('SELECT * FROM categories ORDER BY sort_order ASC, name ASC'),
      db.select<Array<Record<string, unknown>>>('SELECT * FROM goals ORDER BY created_at ASC'),
      db.select<Array<Record<string, unknown>>>('SELECT * FROM milestones ORDER BY sort_order ASC, created_at ASC'),
      db.select<Array<Record<string, unknown>>>('SELECT * FROM tasks ORDER BY sort_order ASC, created_at DESC'),
      db.select<Array<Record<string, unknown>>>('SELECT * FROM subtasks ORDER BY sort_order ASC, created_at ASC'),
      db.select<Array<Record<string, unknown>>>('SELECT * FROM schedules ORDER BY start_time IS NULL ASC, start_time ASC, label ASC'),
      db.select<Array<Record<string, unknown>>>('SELECT * FROM reminders ORDER BY remind_at ASC'),
      db.select<Array<Record<string, unknown>>>('SELECT * FROM completions ORDER BY completed_at DESC'),
      db.select<Array<Record<string, unknown>>>('SELECT * FROM focus_sessions ORDER BY started_at DESC'),
      db.select<Array<Record<string, unknown>>>('SELECT * FROM settings'),
      db.select<Array<Record<string, unknown>>>('SELECT * FROM activity_history ORDER BY created_at DESC LIMIT 200'),
    ]);

    const settingsMap: Record<string, string> = {};
    for (const row of setRows) {
      settingsMap[String(row.key)] = String(row.value);
    }

    return {
      categories: catRows.map((r) => ({
        id: String(r.id),
        name: String(r.name),
        slug: String(r.slug),
        description: String(r.description ?? ''),
        colorToken: String(r.color_token ?? '--accent-primary'),
        icon: String(r.icon ?? 'folder'),
        sortOrder: Number(r.sort_order ?? 0),
        isSystem: Boolean(r.is_system),
        createdAt: String(r.created_at),
      })),
      goals: goalRows.map((r) => ({
        id: String(r.id),
        categoryId: String(r.category_id),
        title: String(r.title),
        description: String(r.description ?? ''),
        priority: String(r.priority) as Goal['priority'],
        status: String(r.status) as Goal['status'],
        startDate: r.start_date ? String(r.start_date) : null,
        targetDate: r.target_date ? String(r.target_date) : null,
        targetValue: Number(r.target_value ?? 100),
        currentValue: Number(r.current_value ?? 0),
        unit: String(r.unit ?? '%'),
        progressPercent: Number(r.progress_percent ?? 0),
        manualProgressOverride: Boolean(r.manual_progress_override),
        isLeetcodeTracker: Boolean(r.is_leetcode_tracker),
        notes: String(r.notes ?? ''),
        createdAt: String(r.created_at),
        updatedAt: String(r.updated_at),
      })),
      milestones: msRows.map((r) => ({
        id: String(r.id),
        goalId: String(r.goal_id),
        title: String(r.title),
        description: String(r.description ?? ''),
        targetDate: r.target_date ? String(r.target_date) : null,
        isCompleted: Boolean(r.is_completed),
        completedAt: r.completed_at ? String(r.completed_at) : null,
        sortOrder: Number(r.sort_order ?? 0),
        createdAt: String(r.created_at),
      })),
      tasks: taskRows.map((r) => ({
        id: String(r.id),
        categoryId: r.category_id ? String(r.category_id) : null,
        goalId: r.goal_id ? String(r.goal_id) : null,
        milestoneId: r.milestone_id ? String(r.milestone_id) : null,
        title: String(r.title),
        notes: String(r.notes ?? ''),
        priority: String(r.priority) as Task['priority'],
        status: String(r.status) as Task['status'],
        dueDate: r.due_date ? String(r.due_date) : null,
        dueTime: r.due_time ? String(r.due_time) : null,
        estimatedMinutes: r.estimated_minutes !== null && r.estimated_minutes !== undefined ? Number(r.estimated_minutes) : null,
        recurrenceRule: String(r.recurrence_rule ?? 'none') as Task['recurrenceRule'],
        recurrenceDays: r.recurrence_days ? parseJsonArray<number>(String(r.recurrence_days), []) : null,
        recurrenceEndDate: r.recurrence_end_date ? String(r.recurrence_end_date) : null,
        parentRecurringId: r.parent_recurring_id ? String(r.parent_recurring_id) : null,
        sortOrder: Number(r.sort_order ?? 0),
        completedAt: r.completed_at ? String(r.completed_at) : null,
        createdAt: String(r.created_at),
        updatedAt: String(r.updated_at),
      })),
      subtasks: subRows.map((r) => ({
        id: String(r.id),
        taskId: String(r.task_id),
        title: String(r.title),
        isCompleted: Boolean(r.is_completed),
        sortOrder: Number(r.sort_order ?? 0),
        createdAt: String(r.created_at),
      })),
      schedules: schRows.map((r) => ({
        id: String(r.id),
        label: String(r.label),
        scheduleType: String(r.schedule_type) as ScheduleBlock['scheduleType'],
        startTime: r.start_time ? String(r.start_time) : null,
        endTime: r.end_time ? String(r.end_time) : null,
        daysOfWeek: parseJsonArray<number>(String(r.days_of_week ?? '[]'), [0, 1, 2, 3, 4, 5, 6]),
        notes: String(r.notes ?? ''),
        isFlexible: Boolean(r.is_flexible),
        isActive: Boolean(r.is_active),
        createdAt: String(r.created_at),
        updatedAt: String(r.updated_at),
      })),
      reminders: remRows.map((r) => ({
        id: String(r.id),
        taskId: r.task_id ? String(r.task_id) : null,
        goalId: r.goal_id ? String(r.goal_id) : null,
        title: String(r.title),
        message: String(r.message ?? ''),
        remindAt: String(r.remind_at),
        recurrenceRule: String(r.recurrence_rule ?? 'none') as Reminder['recurrenceRule'],
        status: String(r.status ?? 'scheduled') as Reminder['status'],
        snoozedUntil: r.snoozed_until ? String(r.snoozed_until) : null,
        deliveryStatus: String(r.delivery_status ?? 'pending') as DeliveryStatus,
        lastTriggeredAt: r.last_triggered_at ? String(r.last_triggered_at) : null,
        createdAt: String(r.created_at),
        updatedAt: String(r.updated_at),
      })),
      completions: compRows.map((r) => ({
        id: String(r.id),
        entityType: String(r.entity_type) as CompletionRecord['entityType'],
        entityId: String(r.entity_id),
        categoryId: r.category_id ? String(r.category_id) : null,
        quantity: Number(r.quantity ?? 1),
        completedAt: String(r.completed_at),
        localDate: String(r.local_date),
        notes: String(r.notes ?? ''),
      })),
      focusSessions: focusRows.map((r) => ({
        id: String(r.id),
        taskId: r.task_id ? String(r.task_id) : null,
        goalId: r.goal_id ? String(r.goal_id) : null,
        categoryId: r.category_id ? String(r.category_id) : null,
        label: String(r.label),
        plannedMinutes: Number(r.planned_minutes ?? 25),
        actualMinutes: Number(r.actual_minutes ?? 0),
        startedAt: String(r.started_at),
        endedAt: r.ended_at ? String(r.ended_at) : null,
        status: String(r.status ?? 'completed') as FocusSession['status'],
        notes: String(r.notes ?? ''),
      })),
      settingsMap,
      activityHistory: actRows.map((r) => ({
        id: String(r.id),
        entityType: String(r.entity_type),
        entityId: r.entity_id ? String(r.entity_id) : null,
        action: String(r.action),
        summary: String(r.summary),
        metadataJson: r.metadata_json ? String(r.metadata_json) : null,
        createdAt: String(r.created_at),
      })),
    };
  }

  async upsertCategory(c: Category): Promise<void> {
    await this.getDb().execute(
      `INSERT INTO categories (id, name, slug, description, color_token, icon, sort_order, is_system, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         name=excluded.name, slug=excluded.slug, description=excluded.description,
         color_token=excluded.color_token, icon=excluded.icon, sort_order=excluded.sort_order`,
      [c.id, c.name, c.slug, c.description, c.colorToken, c.icon, c.sortOrder, c.isSystem ? 1 : 0, c.createdAt]
    );
  }

  async upsertGoal(g: Goal): Promise<void> {
    await this.getDb().execute(
      `INSERT INTO goals (
         id, category_id, title, description, priority, status, start_date, target_date,
         target_value, current_value, unit, progress_percent, manual_progress_override,
         is_leetcode_tracker, notes, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         category_id=excluded.category_id, title=excluded.title, description=excluded.description,
         priority=excluded.priority, status=excluded.status, start_date=excluded.start_date,
         target_date=excluded.target_date, target_value=excluded.target_value,
         current_value=excluded.current_value, unit=excluded.unit,
         progress_percent=excluded.progress_percent,
         manual_progress_override=excluded.manual_progress_override,
         is_leetcode_tracker=excluded.is_leetcode_tracker, notes=excluded.notes,
         updated_at=excluded.updated_at`,
      [
        g.id,
        g.categoryId,
        g.title,
        g.description,
        g.priority,
        g.status,
        g.startDate,
        g.targetDate,
        g.targetValue,
        g.currentValue,
        g.unit,
        g.progressPercent,
        g.manualProgressOverride ? 1 : 0,
        g.isLeetcodeTracker ? 1 : 0,
        g.notes,
        g.createdAt,
        g.updatedAt,
      ]
    );
  }

  async deleteGoal(goalId: string): Promise<void> {
    await this.getDb().execute('DELETE FROM goals WHERE id = ?', [goalId]);
  }

  async upsertMilestone(m: Milestone): Promise<void> {
    await this.getDb().execute(
      `INSERT INTO milestones (id, goal_id, title, description, target_date, is_completed, completed_at, sort_order, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         title=excluded.title, description=excluded.description, target_date=excluded.target_date,
         is_completed=excluded.is_completed, completed_at=excluded.completed_at, sort_order=excluded.sort_order`,
      [m.id, m.goalId, m.title, m.description, m.targetDate, m.isCompleted ? 1 : 0, m.completedAt, m.sortOrder, m.createdAt]
    );
  }

  async deleteMilestone(milestoneId: string): Promise<void> {
    await this.getDb().execute('DELETE FROM milestones WHERE id = ?', [milestoneId]);
  }

  async upsertTask(t: Task): Promise<void> {
    await this.getDb().execute(
      `INSERT INTO tasks (
         id, category_id, goal_id, milestone_id, title, notes, priority, status,
         due_date, due_time, estimated_minutes, recurrence_rule, recurrence_days,
         recurrence_end_date, parent_recurring_id, sort_order, completed_at, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         category_id=excluded.category_id, goal_id=excluded.goal_id, milestone_id=excluded.milestone_id,
         title=excluded.title, notes=excluded.notes, priority=excluded.priority, status=excluded.status,
         due_date=excluded.due_date, due_time=excluded.due_time, estimated_minutes=excluded.estimated_minutes,
         recurrence_rule=excluded.recurrence_rule, recurrence_days=excluded.recurrence_days,
         recurrence_end_date=excluded.recurrence_end_date, parent_recurring_id=excluded.parent_recurring_id,
         sort_order=excluded.sort_order, completed_at=excluded.completed_at, updated_at=excluded.updated_at`,
      [
        t.id,
        t.categoryId,
        t.goalId,
        t.milestoneId,
        t.title,
        t.notes,
        t.priority,
        t.status,
        t.dueDate,
        t.dueTime,
        t.estimatedMinutes,
        t.recurrenceRule,
        t.recurrenceDays ? JSON.stringify(t.recurrenceDays) : null,
        t.recurrenceEndDate,
        t.parentRecurringId,
        t.sortOrder,
        t.completedAt,
        t.createdAt,
        t.updatedAt,
      ]
    );
  }

  async deleteTask(taskId: string): Promise<void> {
    await this.getDb().execute('DELETE FROM tasks WHERE id = ?', [taskId]);
  }

  async upsertSubtask(s: Subtask): Promise<void> {
    await this.getDb().execute(
      `INSERT INTO subtasks (id, task_id, title, is_completed, sort_order, created_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         title=excluded.title, is_completed=excluded.is_completed, sort_order=excluded.sort_order`,
      [s.id, s.taskId, s.title, s.isCompleted ? 1 : 0, s.sortOrder, s.createdAt]
    );
  }

  async deleteSubtask(subtaskId: string): Promise<void> {
    await this.getDb().execute('DELETE FROM subtasks WHERE id = ?', [subtaskId]);
  }

  async upsertSchedule(s: ScheduleBlock): Promise<void> {
    await this.getDb().execute(
      `INSERT INTO schedules (id, label, schedule_type, start_time, end_time, days_of_week, notes, is_flexible, is_active, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         label=excluded.label, schedule_type=excluded.schedule_type, start_time=excluded.start_time,
         end_time=excluded.end_time, days_of_week=excluded.days_of_week, notes=excluded.notes,
         is_flexible=excluded.is_flexible, is_active=excluded.is_active, updated_at=excluded.updated_at`,
      [
        s.id,
        s.label,
        s.scheduleType,
        s.startTime,
        s.endTime,
        JSON.stringify(s.daysOfWeek),
        s.notes,
        s.isFlexible ? 1 : 0,
        s.isActive ? 1 : 0,
        s.createdAt,
        s.updatedAt,
      ]
    );
  }

  async deleteSchedule(scheduleId: string): Promise<void> {
    await this.getDb().execute('DELETE FROM schedules WHERE id = ?', [scheduleId]);
  }

  async upsertReminder(r: Reminder): Promise<void> {
    await this.getDb().execute(
      `INSERT INTO reminders (
         id, task_id, goal_id, title, message, remind_at, recurrence_rule, status,
         snoozed_until, delivery_status, last_triggered_at, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         task_id=excluded.task_id, goal_id=excluded.goal_id, title=excluded.title,
         message=excluded.message, remind_at=excluded.remind_at, recurrence_rule=excluded.recurrence_rule,
         status=excluded.status, snoozed_until=excluded.snoozed_until,
         delivery_status=excluded.delivery_status, last_triggered_at=excluded.last_triggered_at,
         updated_at=excluded.updated_at`,
      [
        r.id,
        r.taskId,
        r.goalId,
        r.title,
        r.message,
        r.remindAt,
        r.recurrenceRule,
        r.status,
        r.snoozedUntil,
        r.deliveryStatus,
        r.lastTriggeredAt,
        r.createdAt,
        r.updatedAt,
      ]
    );
  }

  async deleteReminder(reminderId: string): Promise<void> {
    await this.getDb().execute('DELETE FROM reminders WHERE id = ?', [reminderId]);
  }

  async updateReminderDelivery(reminderId: string, deliveryStatus: DeliveryStatus, triggeredAt: string): Promise<void> {
    await this.getDb().execute(
      'UPDATE reminders SET delivery_status = ?, last_triggered_at = ?, updated_at = ? WHERE id = ?',
      [deliveryStatus, triggeredAt, triggeredAt, reminderId]
    );
  }

  async insertCompletion(c: CompletionRecord): Promise<void> {
    await this.getDb().execute(
      `INSERT INTO completions (id, entity_type, entity_id, category_id, quantity, completed_at, local_date, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [c.id, c.entityType, c.entityId, c.categoryId, c.quantity, c.completedAt, c.localDate, c.notes]
    );
  }

  async upsertFocusSession(f: FocusSession): Promise<void> {
    await this.getDb().execute(
      `INSERT INTO focus_sessions (
         id, task_id, goal_id, category_id, label, planned_minutes, actual_minutes,
         started_at, ended_at, status, notes
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         actual_minutes=excluded.actual_minutes, ended_at=excluded.ended_at,
         status=excluded.status, notes=excluded.notes`,
      [f.id, f.taskId, f.goalId, f.categoryId, f.label, f.plannedMinutes, f.actualMinutes, f.startedAt, f.endedAt, f.status, f.notes]
    );
  }

  async deleteFocusSession(sessionId: string): Promise<void> {
    await this.getDb().execute('DELETE FROM focus_sessions WHERE id = ?', [sessionId]);
  }

  async setSetting(key: string, value: string, updatedAt: string): Promise<void> {
    await this.getDb().execute(
      `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at`,
      [key, value, updatedAt]
    );
  }

  async insertActivity(a: ActivityEntry): Promise<void> {
    await this.getDb().execute(
      `INSERT INTO activity_history (id, entity_type, entity_id, action, summary, metadata_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [a.id, a.entityType, a.entityId, a.action, a.summary, a.metadataJson, a.createdAt]
    );
  }

  async exportSnapshot(): Promise<DatabaseSnapshot> {
    const data = await this.loadAll();
    const settingRows = await this.getDb().select<Array<{ key: string; value: string; updated_at: string }>>(
      'SELECT key, value, updated_at FROM settings ORDER BY key ASC'
    );
    const settings: SettingEntry[] = settingRows.map((row) => ({
      key: row.key,
      value: row.value,
      updatedAt: row.updated_at,
    }));
    return {
      schemaVersion: CURRENT_SCHEMA_VERSION,
      appName: 'MOMENTUM',
      exportedAt: new Date().toISOString(),
      categories: data.categories,
      goals: data.goals,
      milestones: data.milestones,
      tasks: data.tasks,
      subtasks: data.subtasks,
      schedules: data.schedules,
      reminders: data.reminders,
      completions: data.completions,
      focusSessions: data.focusSessions,
      settings,
      activityHistory: data.activityHistory,
    };
  }

  async importSnapshot(snapshot: DatabaseSnapshot): Promise<void> {
    const db = this.getDb();
    await db.execute('PRAGMA foreign_keys = OFF');
    try {
      const clearTables = [
        'activity_history',
        'settings',
        'focus_sessions',
        'completions',
        'reminders',
        'subtasks',
        'tasks',
        'milestones',
        'goals',
        'schedules',
        'categories',
      ];
      for (const table of clearTables) {
        await db.execute(`DELETE FROM ${table}`);
      }
      for (const c of snapshot.categories) await this.upsertCategory(c);
      for (const g of snapshot.goals) await this.upsertGoal(g);
      for (const m of snapshot.milestones) await this.upsertMilestone(m);
      for (const s of snapshot.schedules) await this.upsertSchedule(s);
      for (const t of snapshot.tasks) await this.upsertTask(t);
      for (const st of snapshot.subtasks) await this.upsertSubtask(st);
      for (const r of snapshot.reminders) await this.upsertReminder(r);
      for (const cp of snapshot.completions) await this.insertCompletion(cp);
      for (const fs of snapshot.focusSessions) await this.upsertFocusSession(fs);
      for (const se of snapshot.settings) await this.setSetting(se.key, se.value, se.updatedAt);
      for (const act of snapshot.activityHistory) await this.insertActivity(act);
    } finally {
      await db.execute('PRAGMA foreign_keys = ON');
    }
  }
}
