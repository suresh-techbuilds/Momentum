import { describe, expect, it } from 'vitest';
import {
  advanceRecurringReminderIso,
  computeSnoozeIso,
  deliveryStatusLabel,
  getActiveBannerReminders,
  getDueReminders,
  getEffectiveReminderTime,
} from '@/modules/reminders/reminderLogic';
import type { Reminder } from '@/database/types';

function makeReminder(overrides: Partial<Reminder> = {}): Reminder {
  return {
    id: 'rem-1',
    taskId: null,
    goalId: null,
    title: 'Evening Deep Study',
    message: 'Start 90-minute DSA focus block',
    remindAt: '2027-01-01T14:30:00.000Z',
    recurrenceRule: 'none',
    status: 'scheduled',
    snoozedUntil: null,
    deliveryStatus: 'pending',
    lastTriggeredAt: null,
    createdAt: '2027-01-01T00:00:00.000Z',
    updatedAt: '2027-01-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('reminderLogic', () => {
  it('evaluates due reminders respecting snoozedUntil timestamps', () => {
    const nowMs = Date.parse('2027-01-01T15:00:00.000Z');
    const dueScheduled = makeReminder({ id: 'r1', remindAt: '2027-01-01T14:30:00.000Z' });
    const futureSnoozed = makeReminder({
      id: 'r2',
      status: 'snoozed',
      remindAt: '2027-01-01T14:00:00.000Z',
      snoozedUntil: '2027-01-01T15:30:00.000Z',
    });
    const dueSnoozed = makeReminder({
      id: 'r3',
      status: 'snoozed',
      remindAt: '2027-01-01T13:00:00.000Z',
      snoozedUntil: '2027-01-01T14:45:00.000Z',
    });
    const dismissed = makeReminder({ id: 'r4', status: 'dismissed', remindAt: '2027-01-01T12:00:00.000Z' });

    expect(getEffectiveReminderTime(futureSnoozed)).toBe(Date.parse('2027-01-01T15:30:00.000Z'));
    const due = getDueReminders([futureSnoozed, dueSnoozed, dismissed, dueScheduled], nowMs);
    expect(due.map((r) => r.id)).toEqual(['r1', 'r3']);
  });

  it('returns active triggered reminders sorted most recent first', () => {
    const r1 = makeReminder({ id: 'r1', status: 'triggered', lastTriggeredAt: '2027-01-01T10:00:00.000Z' });
    const r2 = makeReminder({ id: 'r2', status: 'triggered', lastTriggeredAt: '2027-01-01T11:00:00.000Z' });
    const r3 = makeReminder({ id: 'r3', status: 'scheduled' });
    expect(getActiveBannerReminders([r1, r2, r3]).map((r) => r.id)).toEqual(['r2', 'r1']);
  });

  it('computes snooze timestamps and advances recurring reminders across IST weekdays', () => {
    const baseMs = Date.parse('2027-01-01T12:00:00.000Z');
    expect(computeSnoozeIso(15, baseMs)).toBe('2027-01-01T12:15:00.000Z');

    // 2027-01-01 is Friday
    expect(advanceRecurringReminderIso('2027-01-01T01:00:00.000Z', 'daily')).toBe('2027-01-02T01:00:00.000Z');
    expect(advanceRecurringReminderIso('2027-01-01T01:00:00.000Z', 'weekdays', 'Asia/Kolkata')).toBe(
      '2027-01-04T01:00:00.000Z'
    );
    expect(advanceRecurringReminderIso('2027-01-02T01:00:00.000Z', 'mon_sat', 'Asia/Kolkata')).toBe(
      '2027-01-04T01:00:00.000Z'
    );
    expect(advanceRecurringReminderIso('2027-01-31T08:00:00.000Z', 'monthly')).toBe(
      '2027-02-28T08:00:00Z'
    );
    expect(advanceRecurringReminderIso('2027-01-01T08:00:00.000Z', 'none')).toBeNull();
  });

  it('returns clear human-readable delivery status labels', () => {
    expect(deliveryStatusLabel('sent_native')).toContain('Native OS');
    expect(deliveryStatusLabel('permission_denied')).toContain('shown in-app');
    expect(deliveryStatusLabel('pending')).toBe('Scheduled');
  });
});
