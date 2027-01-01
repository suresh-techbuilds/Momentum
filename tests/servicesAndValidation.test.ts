import { describe, expect, it } from 'vitest';
import {
  addDays,
  addMonths,
  getDaysDifference,
  getLocalDateString,
  getMonthGridDates,
  getWeekDates,
} from '@/services/dateService';
import { contrastRatio, evaluateContrast, pickReadableInverse } from '@/services/contrastService';
import {
  isValidDateString,
  isValidHexColor,
  isValidTimeString,
  validateGoalInput,
  validateMilestoneInput,
  validateReminderInput,
  validateScheduleInput,
  validateTaskInput,
  ValidationError,
} from '@/database/validation';

describe('dateService, contrastService, and validation', () => {
  it('handles IST timezone conversion, month-end clamping, and 42-day calendar grids', () => {
    // 2027-01-01 20:00 UTC is 2027-01-02 01:30 Asia/Kolkata
    const utcEvening = new Date('2027-01-01T20:00:00.000Z');
    expect(getLocalDateString(utcEvening, 'Asia/Kolkata')).toBe('2027-01-02');
    expect(addDays('2027-01-31', 1)).toBe('2027-02-01');
    expect(addMonths('2027-01-31', 1)).toBe('2027-02-28');
    expect(getDaysDifference('2027-01-01', '2027-01-11')).toBe(10);

    const grid = getMonthGridDates(2027, 0, 1);
    expect(grid).toHaveLength(42);
    expect(grid).toContain('2027-01-01');
    expect(grid).toContain('2027-01-31');

    const week = getWeekDates('2027-01-01', 1);
    expect(week).toHaveLength(7);
    expect(week[0]).toBe('2026-12-28');
    expect(week[6]).toBe('2027-01-03');
  });

  it('evaluates Aqua Splash WCAG contrast accurately', () => {
    const primaryOnBg = contrastRatio('#6AD8C9', '#10191A');
    expect(primaryOnBg).toBeGreaterThanOrEqual(7);
    expect(evaluateContrast(primaryOnBg).level).toBe('AAA');
    expect(pickReadableInverse('#6AD8C9')).toBe('#0B1514');
    expect(pickReadableInverse('#10191A')).toBe('#F2F8F6');
  });

  it('validates dates, times, colors, and entity inputs with descriptive ValidationError', () => {
    expect(isValidDateString('2027-02-28')).toBe(true);
    expect(isValidDateString('2027-02-30')).toBe(false);
    expect(isValidTimeString('06:30')).toBe(true);
    expect(isValidTimeString('25:00')).toBe(false);
    expect(isValidHexColor('#6AD8C9')).toBe(true);
    expect(isValidHexColor('6AD8C9')).toBe(false);

    expect(() =>
      validateGoalInput({ title: 'A', categoryId: 'cat-1' })
    ).toThrow(ValidationError);
    expect(() =>
      validateGoalInput({
        title: 'Valid Goal',
        categoryId: 'cat-1',
        startDate: '2027-06-01',
        targetDate: '2027-01-01',
      })
    ).toThrow(ValidationError);

    expect(() =>
      validateTaskInput({ title: 'Valid Task', dueTime: '99:99' })
    ).toThrow(ValidationError);

    expect(() =>
      validateMilestoneInput({ goalId: '', title: 'Milestone' })
    ).toThrow(ValidationError);

    expect(() =>
      validateScheduleInput({
        label: 'College',
        scheduleType: 'college',
        startTime: '08:00',
        endTime: '17:00',
        daysOfWeek: [],
        isFlexible: false,
      })
    ).toThrow(ValidationError);

    expect(() =>
      validateReminderInput({ title: 'Ping', remindAt: 'not-a-date' })
    ).toThrow(ValidationError);
  });
});
