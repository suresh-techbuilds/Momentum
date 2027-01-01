import type {
  GoalStatus,
  Priority,
  RecurrenceRule,
  ScheduleType,
  TaskStatus,
} from './types';

export class ValidationError extends Error {
  public readonly fieldErrors: Record<string, string>;

  constructor(message: string, fieldErrors: Record<string, string> = {}) {
    super(message);
    this.name = 'ValidationError';
    this.fieldErrors = fieldErrors;
  }
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const HEX_RE = /^#[0-9a-fA-F]{6}$/;

const PRIORITIES: Priority[] = ['low', 'medium', 'high', 'critical'];
const GOAL_STATUSES: GoalStatus[] = ['not_started', 'in_progress', 'paused', 'completed', 'archived'];
const TASK_STATUSES: TaskStatus[] = ['pending', 'in_progress', 'completed', 'cancelled'];
const RECURRENCE_RULES: RecurrenceRule[] = ['none', 'daily', 'weekdays', 'mon_sat', 'weekly', 'monthly'];
const SCHEDULE_TYPES: ScheduleType[] = ['wake', 'college', 'study', 'fitness', 'bedtime', 'custom'];

export function isValidDateString(value: string | null | undefined): boolean {
  if (!value) return true;
  if (!DATE_RE.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(value);
}

export function isValidTimeString(value: string | null | undefined): boolean {
  if (!value) return true;
  return TIME_RE.test(value);
}

export function isValidHexColor(value: string): boolean {
  return HEX_RE.test(value.trim());
}

export interface GoalInput {
  title: string;
  categoryId: string;
  description?: string;
  priority?: Priority;
  status?: GoalStatus;
  startDate?: string | null;
  targetDate?: string | null;
  targetValue?: number;
  currentValue?: number;
  unit?: string;
  notes?: string;
}

export function validateGoalInput(input: GoalInput): void {
  const errors: Record<string, string> = {};
  if (!input.title || input.title.trim().length < 2) {
    errors.title = 'Goal title must be at least 2 characters.';
  } else if (input.title.trim().length > 140) {
    errors.title = 'Goal title must be 140 characters or fewer.';
  }
  if (!input.categoryId || !input.categoryId.trim()) {
    errors.categoryId = 'Select a category for this goal.';
  }
  if (input.priority && !PRIORITIES.includes(input.priority)) {
    errors.priority = 'Invalid priority value.';
  }
  if (input.status && !GOAL_STATUSES.includes(input.status)) {
    errors.status = 'Invalid goal status.';
  }
  if (!isValidDateString(input.startDate)) {
    errors.startDate = 'Start date must use YYYY-MM-DD format.';
  }
  if (!isValidDateString(input.targetDate)) {
    errors.targetDate = 'Target date must use YYYY-MM-DD format.';
  }
  if (input.startDate && input.targetDate && input.startDate > input.targetDate) {
    errors.targetDate = 'Target date cannot be earlier than start date.';
  }
  if (input.targetValue !== undefined && (!Number.isFinite(input.targetValue) || input.targetValue < 0)) {
    errors.targetValue = 'Target value must be zero or positive.';
  }
  if (input.currentValue !== undefined && (!Number.isFinite(input.currentValue) || input.currentValue < 0)) {
    errors.currentValue = 'Current value must be zero or positive.';
  }
  if (Object.keys(errors).length > 0) {
    throw new ValidationError(Object.values(errors)[0], errors);
  }
}

export interface TaskInput {
  title: string;
  categoryId?: string | null;
  goalId?: string | null;
  milestoneId?: string | null;
  notes?: string;
  priority?: Priority;
  status?: TaskStatus;
  dueDate?: string | null;
  dueTime?: string | null;
  estimatedMinutes?: number | null;
  recurrenceRule?: RecurrenceRule;
  recurrenceDays?: number[] | null;
  recurrenceEndDate?: string | null;
}

export function validateTaskInput(input: TaskInput): void {
  const errors: Record<string, string> = {};
  if (!input.title || input.title.trim().length < 2) {
    errors.title = 'Task title must be at least 2 characters.';
  } else if (input.title.trim().length > 180) {
    errors.title = 'Task title must be 180 characters or fewer.';
  }
  if (input.priority && !PRIORITIES.includes(input.priority)) {
    errors.priority = 'Invalid priority value.';
  }
  if (input.status && !TASK_STATUSES.includes(input.status)) {
    errors.status = 'Invalid task status.';
  }
  if (!isValidDateString(input.dueDate)) {
    errors.dueDate = 'Due date must use YYYY-MM-DD format.';
  }
  if (!isValidTimeString(input.dueTime)) {
    errors.dueTime = 'Due time must use 24-hour HH:MM format.';
  }
  if (input.estimatedMinutes !== null && input.estimatedMinutes !== undefined) {
    if (!Number.isFinite(input.estimatedMinutes) || input.estimatedMinutes < 0 || input.estimatedMinutes > 1440) {
      errors.estimatedMinutes = 'Estimated minutes must be between 0 and 1440.';
    }
  }
  if (input.recurrenceRule && !RECURRENCE_RULES.includes(input.recurrenceRule)) {
    errors.recurrenceRule = 'Invalid recurrence pattern.';
  }
  if (!isValidDateString(input.recurrenceEndDate)) {
    errors.recurrenceEndDate = 'Recurrence end date must use YYYY-MM-DD format.';
  }
  if (Object.keys(errors).length > 0) {
    throw new ValidationError(Object.values(errors)[0], errors);
  }
}

export interface MilestoneInput {
  goalId: string;
  title: string;
  targetDate?: string | null;
}

export function validateMilestoneInput(input: MilestoneInput): void {
  const errors: Record<string, string> = {};
  if (!input.goalId?.trim()) {
    errors.goalId = 'Goal reference is required.';
  }
  if (!input.title || input.title.trim().length < 2) {
    errors.title = 'Milestone title must be at least 2 characters.';
  }
  if (!isValidDateString(input.targetDate)) {
    errors.targetDate = 'Target date must use YYYY-MM-DD format.';
  }
  if (Object.keys(errors).length > 0) {
    throw new ValidationError(Object.values(errors)[0], errors);
  }
}

export interface ScheduleInput {
  label: string;
  scheduleType: ScheduleType;
  startTime?: string | null;
  endTime?: string | null;
  daysOfWeek: number[];
  isFlexible: boolean;
}

export function validateScheduleInput(input: ScheduleInput): void {
  const errors: Record<string, string> = {};
  if (!input.label || input.label.trim().length < 2) {
    errors.label = 'Schedule label must be at least 2 characters.';
  }
  if (!SCHEDULE_TYPES.includes(input.scheduleType)) {
    errors.scheduleType = 'Invalid schedule block type.';
  }
  if (!input.isFlexible) {
    if (!isValidTimeString(input.startTime)) {
      errors.startTime = 'Start time must use HH:MM format.';
    }
    if (!isValidTimeString(input.endTime)) {
      errors.endTime = 'End time must use HH:MM format.';
    }
  }
  if (!Array.isArray(input.daysOfWeek) || input.daysOfWeek.length === 0) {
    errors.daysOfWeek = 'Select at least one day of the week.';
  }
  if (Object.keys(errors).length > 0) {
    throw new ValidationError(Object.values(errors)[0], errors);
  }
}

export interface ReminderInput {
  title: string;
  remindAt: string;
  recurrenceRule?: RecurrenceRule;
}

export function validateReminderInput(input: ReminderInput): void {
  const errors: Record<string, string> = {};
  if (!input.title || input.title.trim().length < 2) {
    errors.title = 'Reminder title must be at least 2 characters.';
  }
  const parsed = new Date(input.remindAt);
  if (!input.remindAt || Number.isNaN(parsed.getTime())) {
    errors.remindAt = 'Provide a valid reminder date and time.';
  }
  if (input.recurrenceRule && !RECURRENCE_RULES.includes(input.recurrenceRule)) {
    errors.recurrenceRule = 'Invalid recurrence rule.';
  }
  if (Object.keys(errors).length > 0) {
    throw new ValidationError(Object.values(errors)[0], errors);
  }
}
