import { describe, expect, it } from 'vitest';
import type { DatabaseSnapshot } from '@/database/types';
import {
  DEFAULT_APP_SETTINGS, buildSeedCategories, buildSeedGoalsAndMilestones,
  buildSeedSchedules, settingsToEntries,
} from '@/database/seed';
import { hasUserContent } from '@/services/syncService';

function freshSeedSnapshot(): DatabaseSnapshot {
  const now = '2000-01-01T00:00:00.000Z';
  const goals = buildSeedGoalsAndMilestones(now);
  return {
    schemaVersion: 1, appName: 'MOMENTUM', exportedAt: now,
    categories: buildSeedCategories(now), goals: goals.goals, milestones: goals.milestones,
    tasks: [], subtasks: [], schedules: buildSeedSchedules(now), reminders: [],
    completions: [], focusSessions: [], settings: settingsToEntries(DEFAULT_APP_SETTINGS, now),
    activityHistory: [],
  };
}

describe('cloud sync local-data detection', () => {
  it('treats untouched starter data as empty so a new device can pull cloud data', () => {
    expect(hasUserContent(freshSeedSnapshot())).toBe(false);
  });
  it('protects goal-only and milestone-only workspaces', () => {
    const goalOnly = freshSeedSnapshot();
    goalOnly.goals.push({ ...goalOnly.goals[0], id: 'goal-custom-local', title: 'Local-only goal' });
    expect(hasUserContent(goalOnly)).toBe(true);
    const milestoneOnly = freshSeedSnapshot();
    milestoneOnly.milestones.push({ ...milestoneOnly.milestones[0], id: 'ms-custom-local', title: 'Local-only milestone' });
    expect(hasUserContent(milestoneOnly)).toBe(true);
  });
  it('protects edits to seeded goals, schedules and settings', () => {
    const changedGoal = freshSeedSnapshot();
    changedGoal.goals[0] = { ...changedGoal.goals[0], title: 'Edited starter goal' };
    expect(hasUserContent(changedGoal)).toBe(true);
    const changedSchedule = freshSeedSnapshot();
    changedSchedule.schedules[0] = { ...changedSchedule.schedules[0], startTime: '05:30' };
    expect(hasUserContent(changedSchedule)).toBe(true);
    const changedSetting = freshSeedSnapshot();
    changedSetting.settings = changedSetting.settings.map((entry) =>
      entry.key === 'theme' ? { ...entry, value: JSON.stringify('elevated') } : entry);
    expect(hasUserContent(changedSetting)).toBe(true);
  });
  it('protects reminder-only and custom-category workspaces', () => {
    const reminderOnly = freshSeedSnapshot();
    reminderOnly.reminders.push({
      id: 'rem-local', taskId: null, goalId: null, title: 'Local reminder', message: '',
      remindAt: '2027-01-02T08:00:00.000Z', recurrenceRule: 'none', status: 'scheduled',
      snoozedUntil: null, deliveryStatus: 'pending', lastTriggeredAt: null,
      createdAt: '2027-01-01T00:00:00.000Z', updatedAt: '2027-01-01T00:00:00.000Z',
    });
    expect(hasUserContent(reminderOnly)).toBe(true);
    const categoryOnly = freshSeedSnapshot();
    categoryOnly.categories.push({ ...categoryOnly.categories[0], id: 'cat-local',
      name: 'Local category', slug: 'local-category', isSystem: false });
    expect(hasUserContent(categoryOnly)).toBe(true);
  });
});
