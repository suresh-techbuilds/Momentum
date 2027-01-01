import { beforeEach, describe, expect, it } from 'vitest';
import type { MomentumRepository } from '@/database/repository';
import type { DatabaseSnapshot, Task } from '@/database/types';
import {
  DEFAULT_APP_SETTINGS,
  buildSeedCategories,
  buildSeedGoalsAndMilestones,
  buildSeedSchedules,
  settingsToEntries,
} from '@/database/seed';
import { migrateLegacyWorkspace } from '@/database/legacyWorkspaceMigration';

const OWNER_KEY = 'momentum.legacy-workspace.owner.v1';

function snapshotWithTask(id: string, title: string): DatabaseSnapshot {
  const now = '2027-01-01T00:00:00.000Z';
  const goals = buildSeedGoalsAndMilestones(now);
  const task: Task = {
    id, categoryId: null, goalId: null, milestoneId: null, title, notes: '',
    priority: 'medium', status: 'pending', dueDate: null, dueTime: null,
    estimatedMinutes: null, recurrenceRule: 'none', recurrenceDays: null,
    recurrenceEndDate: null, parentRecurringId: null, sortOrder: 0,
    completedAt: null, createdAt: now, updatedAt: now,
  };
  return {
    schemaVersion: 1, appName: 'MOMENTUM', exportedAt: now,
    categories: buildSeedCategories(now), goals: goals.goals, milestones: goals.milestones,
    tasks: [task], subtasks: [], schedules: buildSeedSchedules(now), reminders: [],
    completions: [], focusSessions: [],
    settings: settingsToEntries(DEFAULT_APP_SETTINGS, now),
    activityHistory: [],
  };
}

function repository(initial: DatabaseSnapshot): MomentumRepository {
  let current = initial;
  return {
    exportSnapshot: async () => current,
    importSnapshot: async (next) => { current = next; },
  } as MomentumRepository;
}

function emptySeed(): DatabaseSnapshot {
  const now = '2000-01-01T00:00:00.000Z';
  const goals = buildSeedGoalsAndMilestones(now);
  return {
    schemaVersion: 1, appName: 'MOMENTUM', exportedAt: now,
    categories: buildSeedCategories(now), goals: goals.goals, milestones: goals.milestones,
    tasks: [], subtasks: [], schedules: buildSeedSchedules(now), reminders: [],
    completions: [], focusSessions: [],
    settings: settingsToEntries(DEFAULT_APP_SETTINGS, now),
    activityHistory: [],
  };
}

describe('legacy workspace migration', () => {
  beforeEach(() => localStorage.clear());

  it('copies old local data into an empty account workspace and keeps the source intact', async () => {
    const legacy = repository(snapshotWithTask('task-old', 'Existing task'));
    const account = repository(emptySeed());

    const result = await migrateLegacyWorkspace(legacy, account, 'account-a');

    expect(result.status).toBe('migrated');
    expect((await account.exportSnapshot()).tasks[0]?.title).toBe('Existing task');
    expect((await legacy.exportSnapshot()).tasks[0]?.title).toBe('Existing task');
    expect(localStorage.getItem(OWNER_KEY)).toBe('account-a');
  });

  it('does not copy the old workspace into a different account', async () => {
    localStorage.setItem(OWNER_KEY, 'account-a');
    const legacy = repository(snapshotWithTask('task-old', 'Private old task'));
    const account = repository(emptySeed());

    const result = await migrateLegacyWorkspace(legacy, account, 'account-b');

    expect(result.status).toBe('owned-by-another-account');
    expect((await account.exportSnapshot()).tasks).toHaveLength(0);
    expect((await legacy.exportSnapshot()).tasks).toHaveLength(1);
  });

  it('does not overwrite two different populated workspaces', async () => {
    const legacy = repository(snapshotWithTask('task-old', 'Old task'));
    const account = repository(snapshotWithTask('task-new', 'Account task'));

    const result = await migrateLegacyWorkspace(legacy, account, 'account-a');

    expect(result.status).toBe('conflict');
    expect((await legacy.exportSnapshot()).tasks[0]?.id).toBe('task-old');
    expect((await account.exportSnapshot()).tasks[0]?.id).toBe('task-new');
  });

  it('recognizes an identical workspace and avoids copying it again', async () => {
    const existing = snapshotWithTask('task-old', 'Existing task');
    const legacy = repository(existing);
    const account = repository({ ...existing, exportedAt: '2027-01-02T00:00:00.000Z' });

    const result = await migrateLegacyWorkspace(legacy, account, 'account-a');

    expect(result.status).toBe('already-migrated');
    expect(localStorage.getItem(OWNER_KEY)).toBe('account-a');
  });
});
