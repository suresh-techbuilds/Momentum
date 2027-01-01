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
  Subtask,
  Task,
} from './types';

export interface MomentumRepository {
  getMeta(): RepositoryMeta;
  init(): Promise<void>;
  loadAll(): Promise<HydratedData>;

  // Categories
  upsertCategory(category: Category): Promise<void>;

  // Goals & Milestones
  upsertGoal(goal: Goal): Promise<void>;
  deleteGoal(goalId: string): Promise<void>;
  upsertMilestone(milestone: Milestone): Promise<void>;
  deleteMilestone(milestoneId: string): Promise<void>;

  // Tasks & Subtasks
  upsertTask(task: Task): Promise<void>;
  deleteTask(taskId: string): Promise<void>;
  upsertSubtask(subtask: Subtask): Promise<void>;
  deleteSubtask(subtaskId: string): Promise<void>;

  // Schedules
  upsertSchedule(schedule: ScheduleBlock): Promise<void>;
  deleteSchedule(scheduleId: string): Promise<void>;

  // Reminders
  upsertReminder(reminder: Reminder): Promise<void>;
  deleteReminder(reminderId: string): Promise<void>;
  updateReminderDelivery(reminderId: string, deliveryStatus: DeliveryStatus, triggeredAt: string): Promise<void>;

  // Completions, Focus Sessions, Settings, Activity
  insertCompletion(record: CompletionRecord): Promise<void>;
  upsertFocusSession(session: FocusSession): Promise<void>;
  deleteFocusSession(sessionId: string): Promise<void>;
  setSetting(key: string, value: string, updatedAt: string): Promise<void>;
  insertActivity(entry: ActivityEntry): Promise<void>;

  // Backup & Restore
  exportSnapshot(): Promise<DatabaseSnapshot>;
  importSnapshot(snapshot: DatabaseSnapshot): Promise<void>;
}
