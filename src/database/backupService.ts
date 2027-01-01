import { CURRENT_SCHEMA_VERSION } from './migrations';
import type { DatabaseSnapshot } from './types';

export interface BackupValidationResult {
  valid: boolean;
  errors: string[];
  snapshot?: DatabaseSnapshot;
}

const REQUIRED_ARRAY_KEYS: Array<keyof DatabaseSnapshot> = [
  'categories',
  'goals',
  'milestones',
  'tasks',
  'subtasks',
  'schedules',
  'reminders',
  'completions',
  'focusSessions',
  'settings',
  'activityHistory',
];

export function serializeSnapshot(snapshot: DatabaseSnapshot): string {
  return JSON.stringify(snapshot, null, 2);
}

export function validateBackupJson(rawJson: string): BackupValidationResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { valid: false, errors: ['File is not valid JSON.'] };
  }

  if (!parsed || typeof parsed !== 'object') {
    return { valid: false, errors: ['Backup payload must be a JSON object.'] };
  }

  const obj = parsed as Record<string, unknown>;
  const errors: string[] = [];

  if (typeof obj.schemaVersion !== 'number' || obj.schemaVersion < 1 || obj.schemaVersion > CURRENT_SCHEMA_VERSION) {
    errors.push(`Unsupported schema version: ${String(obj.schemaVersion)}.`);
  }

  for (const key of REQUIRED_ARRAY_KEYS) {
    if (!Array.isArray(obj[key])) {
      errors.push(`Missing or invalid collection: "${key}".`);
    }
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  const snap = obj as unknown as DatabaseSnapshot;
  const catIds = new Set(snap.categories.map((c) => c.id));
  const goalIds = new Set(snap.goals.map((g) => g.id));
  const taskIds = new Set(snap.tasks.map((t) => t.id));

  for (const g of snap.goals) {
    if (!catIds.has(g.categoryId)) {
      errors.push(`Goal "${g.title}" references missing category "${g.categoryId}".`);
    }
  }
  for (const m of snap.milestones) {
    if (!goalIds.has(m.goalId)) {
      errors.push(`Milestone "${m.title}" references missing goal "${m.goalId}".`);
    }
  }
  for (const st of snap.subtasks) {
    if (!taskIds.has(st.taskId)) {
      errors.push(`Subtask "${st.title}" references missing task "${st.taskId}".`);
    }
  }
  const milestoneIds = new Set(snap.milestones.map((m) => m.id));
  for (const t of snap.tasks) {
    if (t.categoryId && !catIds.has(t.categoryId)) {
      errors.push(`Task "${t.title}" references missing category "${t.categoryId}".`);
    }
    if (t.goalId && !goalIds.has(t.goalId)) {
      errors.push(`Task "${t.title}" references missing goal "${t.goalId}".`);
    }
    if (t.milestoneId && !milestoneIds.has(t.milestoneId)) {
      errors.push(`Task "${t.title}" references missing milestone "${t.milestoneId}".`);
    }
  }
  for (const r of snap.reminders) {
    if (r.taskId && !taskIds.has(r.taskId)) {
      errors.push(`Reminder "${r.title}" references missing task "${r.taskId}".`);
    }
    if (r.goalId && !goalIds.has(r.goalId)) {
      errors.push(`Reminder "${r.title}" references missing goal "${r.goalId}".`);
    }
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  return { valid: true, errors: [], snapshot: snap };
}

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export async function saveBackupFile(snapshot: DatabaseSnapshot): Promise<{ saved: boolean; method: 'tauri' | 'browser' | 'cancelled'; path?: string }> {
  const json = serializeSnapshot(snapshot);
  const stamp = new Date().toISOString().slice(0, 10);
  const defaultName = `momentum-backup-${stamp}.json`;

  if (isTauriRuntime()) {
    const [{ save }, { writeTextFile }] = await Promise.all([
      import('@tauri-apps/plugin-dialog'),
      import('@tauri-apps/plugin-fs'),
    ]);
    const filePath = await save({
      defaultPath: defaultName,
      filters: [{ name: 'MOMENTUM Backup (JSON)', extensions: ['json'] }],
    });
    if (!filePath) return { saved: false, method: 'cancelled' };
    await writeTextFile(filePath, json);
    return { saved: true, method: 'tauri', path: filePath };
  }

  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = defaultName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
  return { saved: true, method: 'browser', path: defaultName };
}

export async function pickBackupFile(): Promise<string | null> {
  if (isTauriRuntime()) {
    const [{ open }, { readTextFile }] = await Promise.all([
      import('@tauri-apps/plugin-dialog'),
      import('@tauri-apps/plugin-fs'),
    ]);
    const selected = await open({
      multiple: false,
      filters: [{ name: 'MOMENTUM Backup (JSON)', extensions: ['json'] }],
    });
    if (!selected || Array.isArray(selected)) return null;
    return await readTextFile(selected);
  }
  return null;
}
