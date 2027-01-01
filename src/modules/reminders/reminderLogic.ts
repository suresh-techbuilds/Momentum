import type { RecurrenceRule, Reminder } from '@/database/types';
import { addDays, addMonths, getLocalDateString, getWeekday } from '@/services/dateService';

export function getEffectiveReminderTime(reminder: Reminder): number {
  const target = reminder.status === 'snoozed' && reminder.snoozedUntil
    ? reminder.snoozedUntil
    : reminder.remindAt;
  const ms = Date.parse(target);
  return Number.isNaN(ms) ? Infinity : ms;
}

export function getDueReminders(reminders: Reminder[], nowMs: number = Date.now()): Reminder[] {
  return reminders
    .filter((r) => r.status === 'scheduled' || r.status === 'snoozed')
    .filter((r) => getEffectiveReminderTime(r) <= nowMs)
    .sort((a, b) => getEffectiveReminderTime(a) - getEffectiveReminderTime(b));
}

export function getActiveBannerReminders(reminders: Reminder[]): Reminder[] {
  return reminders
    .filter((r) => r.status === 'triggered')
    .sort((a, b) => (b.lastTriggeredAt ?? b.remindAt).localeCompare(a.lastTriggeredAt ?? a.remindAt));
}

export function computeSnoozeIso(minutes: number, nowMs: number = Date.now()): string {
  return new Date(nowMs + minutes * 60_000).toISOString();
}

export function advanceRecurringReminderIso(
  currentIso: string,
  rule: RecurrenceRule,
  timezone?: string
): string | null {
  if (rule === 'none') return null;
  const dt = new Date(currentIso);
  if (Number.isNaN(dt.getTime())) return null;

  if (rule === 'daily') return new Date(dt.getTime() + 86_400_000).toISOString();
  if (rule === 'weekly') return new Date(dt.getTime() + 7 * 86_400_000).toISOString();

  if (rule === 'monthly') {
    const datePart = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
    const timePart = `${String(dt.getUTCHours()).padStart(2, '0')}:${String(dt.getUTCMinutes()).padStart(2, '0')}:${String(dt.getUTCSeconds()).padStart(2, '0')}Z`;
    return `${addMonths(datePart, 1)}T${timePart}`;
  }

  let cursorMs = dt.getTime();
  for (let i = 0; i < 7; i += 1) {
    cursorMs += 86_400_000;
    const candidate = new Date(cursorMs);
    const localDay = timezone
      ? getWeekday(getLocalDateString(candidate, timezone))
      : candidate.getUTCDay();
    if (rule === 'weekdays' && localDay !== 0 && localDay !== 6) {
      return candidate.toISOString();
    }
    if (rule === 'mon_sat' && localDay !== 0) {
      return candidate.toISOString();
    }
  }

  const fallbackDate = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
  const fallbackTime = `${String(dt.getUTCHours()).padStart(2, '0')}:${String(dt.getUTCMinutes()).padStart(2, '0')}:${String(dt.getUTCSeconds()).padStart(2, '0')}Z`;
  return `${addDays(fallbackDate, 1)}T${fallbackTime}`;
}

export function deliveryStatusLabel(status: Reminder['deliveryStatus']): string {
  switch (status) {
    case 'sent_native':
      return 'Native OS notification sent';
    case 'sent_web':
      return 'Browser notification sent';
    case 'shown_in_app':
      return 'Shown in-app';
    case 'permission_denied':
      return 'Permission denied (shown in-app)';
    case 'unsupported':
      return 'OS alerts unsupported (shown in-app)';
    case 'failed':
      return 'Delivery failed (shown in-app)';
    default:
      return 'Scheduled';
  }
}
