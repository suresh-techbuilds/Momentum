import { describe, expect, it } from 'vitest';
import {
  LocalStorageRepository,
  CURRENT_SCHEMA_VERSION,
  serializeSnapshot,
  splitSqlStatements,
  validateBackupJson,
} from '@/database';
import type { Goal, Milestone, Task } from '@/database/types';

describe('database repository, migrations, and backup integrity', () => {
  it('splits SQL statements ignoring comments and blank lines', () => {
    const sql = `
      -- Header comment
      PRAGMA foreign_keys = ON;
      CREATE TABLE foo (id TEXT PRIMARY KEY);
      -- Trailing comment
    `;
    expect(splitSqlStatements(sql)).toEqual([
      'PRAGMA foreign_keys = ON',
      'CREATE TABLE foo (id TEXT PRIMARY KEY)',
    ]);
  });

  it('seeds personal roadmap categories, goals, schedules, and supports full CRUD + cascade cleanup', async () => {
    const repo = new LocalStorageRepository('momentum_test_crud');
    await repo.init();

    const initial = await repo.loadAll();
    expect(initial.categories.length).toBeGreaterThanOrEqual(7);
    expect(initial.goals.some((g) => g.isLeetcodeTracker)).toBe(true);
    expect(initial.schedules.length).toBeGreaterThanOrEqual(5);

    const now = '2027-01-01T08:00:00Z';
    const customGoal: Goal = {
      id: 'goal-custom-test',
      categoryId: initial.categories[0].id,
      title: 'Build Offline Portfolio',
      description: 'Test goal',
      priority: 'high',
      status: 'in_progress',
      startDate: '2027-01-01',
      targetDate: '2027-06-01',
      targetValue: 100,
      currentValue: 20,
      unit: '%',
      progressPercent: 20,
      manualProgressOverride: false,
      isLeetcodeTracker: false,
      notes: '',
      createdAt: now,
      updatedAt: now,
    };
    const ms: Milestone = {
      id: 'ms-custom-test',
      goalId: customGoal.id,
      title: 'Ship v1',
      description: '',
      targetDate: '2027-03-01',
      isCompleted: false,
      completedAt: null,
      sortOrder: 0,
      createdAt: now,
    };
    const task: Task = {
      id: 'task-custom-test',
      categoryId: initial.categories[0].id,
      goalId: customGoal.id,
      milestoneId: ms.id,
      title: 'Write unit tests',
      notes: '',
      priority: 'high',
      status: 'pending',
      dueDate: '2027-01-02',
      dueTime: '20:00',
      estimatedMinutes: 45,
      recurrenceRule: 'none',
      recurrenceDays: null,
      recurrenceEndDate: null,
      parentRecurringId: null,
      sortOrder: 0,
      completedAt: null,
      createdAt: now,
      updatedAt: now,
    };

    await repo.upsertGoal(customGoal);
    await repo.upsertMilestone(ms);
    await repo.upsertTask(task);

    // Deleting goal cascades milestones and nullifies task.goalId / task.milestoneId
    await repo.deleteGoal(customGoal.id);
    const afterDelete = await repo.loadAll();
    expect(afterDelete.goals.find((g) => g.id === customGoal.id)).toBeUndefined();
    expect(afterDelete.milestones.find((m) => m.id === ms.id)).toBeUndefined();
    const survivingTask = afterDelete.tasks.find((t) => t.id === task.id);
    expect(survivingTask).toBeDefined();
    expect(survivingTask?.goalId).toBeNull();
    expect(survivingTask?.milestoneId).toBeNull();
  });

  it('exports, validates, and restores JSON snapshots and rejects corrupt/dangling backups', async () => {
    const repo = new LocalStorageRepository('momentum_test_backup_src');
    await repo.init();
    const snap = await repo.exportSnapshot();
    expect(snap.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(snap.appName).toBe('MOMENTUM');

    const raw = serializeSnapshot(snap);
    const validRes = validateBackupJson(raw);
    expect(validRes.valid).toBe(true);
    expect(validRes.errors).toEqual([]);

    const targetRepo = new LocalStorageRepository('momentum_test_backup_dst');
    await targetRepo.init();
    await targetRepo.importSnapshot(validRes.snapshot!);
    const restored = await targetRepo.loadAll();
    expect(restored.goals.length).toBe(snap.goals.length);

    // Invalid JSON
    expect(validateBackupJson('{bad-json').valid).toBe(false);

    // Unsupported schema version
    const futureSnap = { ...snap, schemaVersion: CURRENT_SCHEMA_VERSION + 99 };
    expect(validateBackupJson(JSON.stringify(futureSnap)).valid).toBe(false);

    // Broken foreign key reference
    const brokenSnap = {
      ...snap,
      goals: [{ ...snap.goals[0], categoryId: 'non-existent-cat' }],
    };
    const brokenResult = validateBackupJson(JSON.stringify(brokenSnap));
    expect(brokenResult.valid).toBe(false);
    expect(brokenResult.errors[0]).toContain('missing category');
  });
});
