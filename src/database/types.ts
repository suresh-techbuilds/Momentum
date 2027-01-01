export type Priority = 'low' | 'medium' | 'high' | 'critical';
export type GoalStatus = 'not_started' | 'in_progress' | 'paused' | 'completed' | 'archived';
export type TaskStatus = 'pending' | 'in_progress' | 'completed' | 'cancelled';
export type RecurrenceRule = 'none' | 'daily' | 'weekdays' | 'mon_sat' | 'weekly' | 'monthly';
export type ScheduleType = 'wake' | 'college' | 'study' | 'fitness' | 'bedtime' | 'custom';
export type ReminderStatus = 'scheduled' | 'snoozed' | 'triggered' | 'dismissed';
export type DeliveryStatus =
  | 'pending'
  | 'sent_native'
  | 'sent_web'
  | 'shown_in_app'
  | 'permission_denied'
  | 'unsupported'
  | 'failed';
export type CompletionEntityType = 'task' | 'milestone' | 'goal' | 'leetcode';
export type FocusSessionStatus = 'active' | 'completed' | 'cancelled';
export type ThemeMode = 'dark' | 'elevated' | 'high-contrast';
export type StorageEngine = 'sqlite' | 'local_storage';
export type NavRoute = 'dashboard' | 'goals' | 'tasks' | 'calendar' | 'analytics' | 'settings';

export interface Category {
  id: string;
  name: string;
  slug: string;
  description: string;
  colorToken: string;
  icon: string;
  sortOrder: number;
  isSystem: boolean;
  createdAt: string;
}

export interface Goal {
  id: string;
  categoryId: string;
  title: string;
  description: string;
  priority: Priority;
  status: GoalStatus;
  startDate: string | null;
  targetDate: string | null;
  targetValue: number;
  currentValue: number;
  unit: string;
  progressPercent: number;
  manualProgressOverride: boolean;
  isLeetcodeTracker: boolean;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface Milestone {
  id: string;
  goalId: string;
  title: string;
  description: string;
  targetDate: string | null;
  isCompleted: boolean;
  completedAt: string | null;
  sortOrder: number;
  createdAt: string;
}

export interface Task {
  id: string;
  categoryId: string | null;
  goalId: string | null;
  milestoneId: string | null;
  title: string;
  notes: string;
  priority: Priority;
  status: TaskStatus;
  dueDate: string | null;
  dueTime: string | null;
  estimatedMinutes: number | null;
  recurrenceRule: RecurrenceRule;
  recurrenceDays: number[] | null;
  recurrenceEndDate: string | null;
  parentRecurringId: string | null;
  sortOrder: number;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Subtask {
  id: string;
  taskId: string;
  title: string;
  isCompleted: boolean;
  sortOrder: number;
  createdAt: string;
}

export interface ScheduleBlock {
  id: string;
  label: string;
  scheduleType: ScheduleType;
  startTime: string | null;
  endTime: string | null;
  daysOfWeek: number[];
  notes: string;
  isFlexible: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Reminder {
  id: string;
  taskId: string | null;
  goalId: string | null;
  title: string;
  message: string;
  remindAt: string;
  recurrenceRule: RecurrenceRule;
  status: ReminderStatus;
  snoozedUntil: string | null;
  deliveryStatus: DeliveryStatus;
  lastTriggeredAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CompletionRecord {
  id: string;
  entityType: CompletionEntityType;
  entityId: string;
  categoryId: string | null;
  quantity: number;
  completedAt: string;
  localDate: string;
  notes: string;
}

export interface FocusSession {
  id: string;
  taskId: string | null;
  goalId: string | null;
  categoryId: string | null;
  label: string;
  plannedMinutes: number;
  actualMinutes: number;
  startedAt: string;
  endedAt: string | null;
  status: FocusSessionStatus;
  notes: string;
}

export interface SettingEntry {
  key: string;
  value: string;
  updatedAt: string;
}

export interface ActivityEntry {
  id: string;
  entityType: string;
  entityId: string | null;
  action: string;
  summary: string;
  metadataJson: string | null;
  createdAt: string;
}

export interface AppSettings {
  theme: ThemeMode;
  accentPrimary: string;
  accentSecondary: string;
  accentDeep: string;
  accentHighlight: string;
  bgMain: string;
  timezone: string;
  notificationsEnabled: boolean;
  overdueAlertsEnabled: boolean;
  soundEnabled: boolean;
  showContextPanel: boolean;
  defaultFocusMinutes: number;
  studyStyle: string;
  fitnessNote: string;
  leetcodeTarget: number;
  weekStartsOn: 0 | 1;
}

export interface DatabaseSnapshot {
  schemaVersion: number;
  appName: string;
  exportedAt: string;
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

export interface HydratedData {
  categories: Category[];
  goals: Goal[];
  milestones: Milestone[];
  tasks: Task[];
  subtasks: Subtask[];
  schedules: ScheduleBlock[];
  reminders: Reminder[];
  completions: CompletionRecord[];
  focusSessions: FocusSession[];
  settingsMap: Record<string, string>;
  activityHistory: ActivityEntry[];
}

export interface RepositoryMeta {
  engine: StorageEngine;
  databaseName: string;
  schemaVersion: number;
}
