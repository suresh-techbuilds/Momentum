import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import {
  Bell,
  Database,
  Download,
  HardDrive,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sliders,
  Sparkles,
  Upload,
} from 'lucide-react';
import { Badge, ConfirmDialog } from '@/components';
import {
  pickBackupFile,
  saveBackupFile,
  validateBackupJson,
} from '@/database/backupService';
import type { DatabaseSnapshot, ThemeMode } from '@/database/types';
import { isValidHexColor } from '@/database/validation';
import { contrastRatio, evaluateContrast } from '@/services/contrastService';
import {
  getNotificationCapability,
  requestNotificationPermission,
  syncNativeScheduledReminders,
} from '@/services/notificationService';
import type { NotificationCapability } from '@/services/notificationService';
import { useApp } from '@/services/appContext';
import { useAuth } from '@/services/authContext';

const ACCENT_PRESETS = [
  { name: 'Aqua Splash', primary: '#70CFC5', secondary: '#9ADFD5', deep: '#397E79', highlight: '#D6C49A', bg: '#101719' },
  { name: 'Glacier Slate', primary: '#7CB8D1', secondary: '#A5D2E4', deep: '#3B6F86', highlight: '#D8C5A0', bg: '#0F151A' },
  { name: 'Sage Mist', primary: '#84C6A9', secondary: '#ACD9C4', deep: '#41765F', highlight: '#D5C398', bg: '#101815' },
  { name: 'Champagne Dusk', primary: '#D6C49A', secondary: '#E5D8B9', deep: '#7A6B47', highlight: '#70CFC5', bg: '#151411' },
];

export function SettingsPage() {
  const { session, signOut } = useAuth();
  const {
    settings,
    repoMeta,
    fallbackNotice,
    goals,
    tasks,
    milestones,
    reminders,
    schedules,
    focusSessions,
    updateSettings,
    resetThemeDefaults,
    exportDatabaseSnapshot,
    importDatabaseSnapshot,
    pushToast,
  } = useApp();

  const [capability, setCapability] = useState<NotificationCapability | null>(null);
  const [pendingRestore, setPendingRestore] = useState<DatabaseSnapshot | null>(null);
  const [pendingSignOut, setPendingSignOut] = useState(false);
  const [restoreErrors, setRestoreErrors] = useState<string[]>([]);
  const [draftColors, setDraftColors] = useState({
    accentPrimary: settings.accentPrimary,
    accentSecondary: settings.accentSecondary,
    accentDeep: settings.accentDeep,
    accentHighlight: settings.accentHighlight,
    bgMain: settings.bgMain,
  });

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setDraftColors({
      accentPrimary: settings.accentPrimary,
      accentSecondary: settings.accentSecondary,
      accentDeep: settings.accentDeep,
      accentHighlight: settings.accentHighlight,
      bgMain: settings.bgMain,
    });
  }, [
    settings.accentDeep,
    settings.accentHighlight,
    settings.accentPrimary,
    settings.accentSecondary,
    settings.bgMain,
  ]);

  useEffect(() => {
    let active = true;
    void getNotificationCapability().then((cap) => {
      if (active) setCapability(cap);
    });
    return () => {
      active = false;
    };
  }, []);

  const primaryContrast = contrastRatio(draftColors.accentPrimary, draftColors.bgMain);
  const primaryEval = evaluateContrast(primaryContrast);

  const handleColorApply = async () => {
    const entries = Object.entries(draftColors) as Array<[keyof typeof draftColors, string]>;
    for (const [key, value] of entries) {
      if (!isValidHexColor(value)) {
        pushToast('Invalid hex color', `"${key}" must be a 6-digit hex code like #70CFC5.`, 'error');
        return;
      }
    }
    await updateSettings(draftColors);
    pushToast('Palette saved', 'Design tokens applied and persisted locally.', 'success');
  };

  const handleExport = async () => {
    try {
      const snap = await exportDatabaseSnapshot();
      const res = await saveBackupFile(snap);
      if (res.saved) {
        pushToast('Backup exported', res.path ?? 'Saved JSON snapshot.', 'success');
      }
    } catch (err) {
      pushToast('Export failed', err instanceof Error ? err.message : 'Could not save backup.', 'error');
    }
  };

  const processBackupJson = (raw: string) => {
    const res = validateBackupJson(raw);
    if (!res.valid || !res.snapshot) {
      setRestoreErrors(res.errors);
      pushToast('Invalid backup file', res.errors[0] ?? 'Validation failed.', 'error');
      return;
    }
    setRestoreErrors([]);
    setPendingRestore(res.snapshot);
  };

  const handleImportClick = async () => {
    try {
      const nativeJson = await pickBackupFile();
      if (nativeJson !== null) {
        processBackupJson(nativeJson);
        return;
      }
      fileInputRef.current?.click();
    } catch (err) {
      pushToast('Import failed', err instanceof Error ? err.message : 'Unable to read backup file.', 'error');
    }
  };

  const handleBrowserFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const text = await file.text();
    processBackupJson(text);
  };

  const handleRequestNotif = async () => {
    const res = await requestNotificationPermission();
    setCapability(res);
    if (res.permission === 'granted' && settings.notificationsEnabled) {
      await syncNativeScheduledReminders(reminders, true);
    }
    pushToast(
      res.permission === 'granted' ? 'Notifications enabled' : 'Notifications limited',
      res.caveat,
      res.permission === 'granted' ? 'success' : 'warning'
    );
  };

  const handleNotificationToggle = async (enabled: boolean) => {
    if (!enabled) {
      await updateSettings({ notificationsEnabled: false });
      return;
    }
    const res = await requestNotificationPermission();
    setCapability(res);
    if (res.permission !== 'granted') {
      await updateSettings({ notificationsEnabled: false });
      pushToast('Notifications not enabled', res.caveat, 'warning');
      return;
    }
    await updateSettings({ notificationsEnabled: true });
    await syncNativeScheduledReminders(reminders, true);
    pushToast('Notifications enabled', res.caveat, 'success');
  };

  return (
    <div className="stack-md">
      <div className="page-header">
        <div className="page-header-copy">
          <span className="page-eyebrow">System Configuration</span>
          <h1>Settings &amp; Backups</h1>
          <p className="page-subtitle">
            Customize themes, check WCAG contrast, tune notifications and workspace preferences, and export/restore JSON backups.
          </p>
        </div>
        <div className="page-actions">
          <button type="button" className="btn" onClick={() => window.dispatchEvent(new Event('momentum:show-welcome'))}>
            <Sparkles size={14} /> Replay welcome
          </button>
          <button type="button" className="btn" onClick={() => setPendingSignOut(true)}>
            Sign out{session?.user.email ? ` · ${session.user.email}` : ''}
          </button>
          <Badge tone={repoMeta?.engine === 'sqlite' ? 'aqua' : 'champagne'}>
            <HardDrive size={12} /> {repoMeta?.engine === 'sqlite' ? 'SQLite Native' : 'Web Local Fallback'}
          </Badge>
        </div>
      </div>

      {fallbackNotice && <div className="notice-banner champagne">{fallbackNotice}</div>}

      <div className="grid-2">
        {/* Theme & Tokens */}
        <div className="surface-card">
          <div className="card-header">
            <div>
              <div className="card-title">Appearance &amp; Design Tokens</div>
              <div className="card-subtitle">Default identity: Aqua Splash (#70CFC5) + Muted Champagne (#D6C49A)</div>
            </div>
            <Sliders size={16} color="var(--accent-primary)" />
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="theme-select">Theme Surface Mode</label>
            <select
              id="theme-select"
              className="select"
              value={settings.theme}
              onChange={(e) => void updateSettings({ theme: e.target.value as ThemeMode })}
            >
              <option value="dark">Dark Oceanic Slate (Default)</option>
              <option value="elevated">Elevated Slate</option>
              <option value="high-contrast">High Contrast</option>
            </select>
          </div>

          <div className="swatch-row">
            {ACCENT_PRESETS.map((preset) => (
              <button
                key={preset.name}
                type="button"
                className="swatch-btn"
                onClick={() =>
                  setDraftColors({
                    accentPrimary: preset.primary,
                    accentSecondary: preset.secondary,
                    accentDeep: preset.deep,
                    accentHighlight: preset.highlight,
                    bgMain: preset.bg,
                  })
                }
              >
                <span className="swatch-dot" style={{ background: preset.primary }} />
                {preset.name}
              </button>
            ))}
          </div>

          <div className="form-grid">
            {(
              [
                ['accentPrimary', 'Primary Accent'],
                ['accentSecondary', 'Secondary Highlight'],
                ['accentDeep', 'Deep Accent'],
                ['accentHighlight', 'Champagne Accent'],
                ['bgMain', 'Base Background'],
              ] as const
            ).map(([key, label]) => (
              <div key={key} className="form-group">
                <label className="form-label" htmlFor={`color-${key}`}>{label}</label>
                <div className="color-field">
                  <input
                    id={`color-${key}`}
                    type="color"
                    value={isValidHexColor(draftColors[key]) ? draftColors[key] : '#70CFC5'}
                    onChange={(e) => setDraftColors((prev) => ({ ...prev, [key]: e.target.value }))}
                  />
                  <input
                    type="text"
                    className="input mono"
                    style={{ width: '100%' }}
                    value={draftColors[key]}
                    onChange={(e) => setDraftColors((prev) => ({ ...prev, [key]: e.target.value }))}
                    aria-label={`${label} hex value`}
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="token-preview-bar">
            <span className="badge badge-aqua" style={{ borderColor: draftColors.accentPrimary, color: draftColors.accentSecondary }}>
              Preview Badge
            </span>
            <span className="text-xs text-secondary">
              Contrast vs background: <strong className="mono">{primaryContrast}:1</strong> ({primaryEval.level})
            </span>
          </div>

          <div className="row-between">
            <button type="button" className="btn btn-sm" onClick={() => void resetThemeDefaults()}>
              <RotateCcw size={13} /> Reset Defaults
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => void handleColorApply()}>
              Apply Palette
            </button>
          </div>
        </div>

        {/* Workspace Preferences */}
        <div className="surface-card">
          <div className="card-header">
            <div>
              <div className="card-title">Workspace Preferences</div>
              <div className="card-subtitle">Timezone, focus timer default, study cadence, and targets</div>
            </div>
            <RefreshCw size={16} color="var(--accent-secondary)" />
          </div>

          <div className="form-grid">
            <div className="form-group">
              <label className="form-label" htmlFor="set-tz">Timezone</label>
              <select
                id="set-tz"
                className="select"
                value={settings.timezone}
                onChange={(e) => void updateSettings({ timezone: e.target.value })}
              >
                <option value="Asia/Kolkata">Asia/Kolkata (IST)</option>
                <option value="UTC">UTC</option>
                <option value="America/New_York">America/New_York</option>
                <option value="America/Los_Angeles">America/Los_Angeles</option>
                <option value="Europe/London">Europe/London</option>
                <option value="Asia/Singapore">Asia/Singapore</option>
              </select>
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="set-week">Week Starts On</label>
              <select
                id="set-week"
                className="select"
                value={settings.weekStartsOn}
                onChange={(e) => void updateSettings({ weekStartsOn: Number(e.target.value) as 0 | 1 })}
              >
                <option value={1}>Monday</option>
                <option value={0}>Sunday</option>
              </select>
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="set-focus">Default Focus Minutes</label>
              <input
                id="set-focus"
                type="number"
                min={5}
                max={180}
                className="input"
                value={settings.defaultFocusMinutes}
                onChange={(e) => {
                  const val = Math.max(5, Math.min(180, Number(e.target.value) || 45));
                  void updateSettings({ defaultFocusMinutes: val });
                }}
              />
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="set-lc">LeetCode Annual Target</label>
              <input
                id="set-lc"
                type="number"
                min={1}
                max={5000}
                className="input"
                value={settings.leetcodeTarget}
                onChange={(e) => {
                  const val = Math.max(1, Math.min(5000, Number(e.target.value) || 600));
                  void updateSettings({ leetcodeTarget: val });
                }}
              />
            </div>

            <div className="form-group full">
              <label className="form-label" htmlFor="set-study">Study Style</label>
              <input
                id="set-study"
                type="text"
                className="input"
                value={settings.studyStyle}
                onChange={(e) => void updateSettings({ studyStyle: e.target.value })}
              />
            </div>

            <div className="form-group full">
              <label className="form-label" htmlFor="set-fitness">Fitness Schedule Note</label>
              <input
                id="set-fitness"
                type="text"
                className="input"
                value={settings.fitnessNote}
                onChange={(e) => void updateSettings({ fitnessNote: e.target.value })}
              />
            </div>

            <div className="form-group full">
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={settings.showContextPanel}
                  onChange={(e) => void updateSettings({ showContextPanel: e.target.checked })}
                />
                Show desktop context panel (Focus Timer, Daily Rhythm, Upcoming Reminders)
              </label>
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={settings.overdueAlertsEnabled}
                  onChange={(e) => void updateSettings({ overdueAlertsEnabled: e.target.checked })}
                />
                Show overdue task alert banner on Dashboard
              </label>
            </div>
          </div>
        </div>
      </div>

      <div className="grid-2">
        {/* Notifications */}
        <div className="surface-card">
          <div className="card-header">
            <div>
              <div className="card-title">Notifications &amp; Reminders</div>
              <div className="card-subtitle">Android reminders can alert even when MOMENTUM is closed</div>
            </div>
            <Bell size={16} color="var(--accent-highlight)" />
          </div>

          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={settings.notificationsEnabled}
              onChange={(e) => void handleNotificationToggle(e.target.checked)}
            />
            Enable native reminders and OS notifications
          </label>

          {capability && (
            <div className="notice-banner">
              <ShieldCheck size={16} color="var(--accent-primary)" style={{ flexShrink: 0, marginTop: 1 }} />
              <div className="stack-sm" style={{ gap: 4 }}>
                <div className="row-gap">
                  <Badge tone="info">Mode: {capability.mode}</Badge>
                  <Badge tone={capability.permission === 'granted' ? 'aqua' : 'champagne'}>
                    Permission: {capability.permission}
                  </Badge>
                </div>
                <p>{capability.caveat}</p>
              </div>
            </div>
          )}

          <div>
            <button type="button" className="btn btn-deep btn-sm" onClick={() => void handleRequestNotif()}>
              <Bell size={14} /> Check / Request Permission
            </button>
          </div>
        </div>

        {/* Database & Backup */}
        <div className="surface-card">
          <div className="card-header">
            <div>
              <div className="card-title">Local Storage &amp; JSON Backup</div>
              <div className="card-subtitle">
                {repoMeta?.databaseName ?? 'momentum.db'} · Schema v{repoMeta?.schemaVersion ?? 1}
              </div>
            </div>
            <Database size={16} color="var(--accent-primary)" />
          </div>

          <div className="row-gap text-xs text-secondary">
            <Badge>{goals.length} goals</Badge>
            <Badge>{milestones.length} milestones</Badge>
            <Badge>{tasks.length} tasks</Badge>
            <Badge>{schedules.length} schedules</Badge>
            <Badge>{reminders.length} reminders</Badge>
            <Badge>{focusSessions.length} focus logs</Badge>
          </div>

          {restoreErrors.length > 0 && (
            <div className="notice-banner danger">
              <div className="stack-sm" style={{ gap: 3 }}>
                <strong>Backup validation failed:</strong>
                {restoreErrors.slice(0, 4).map((e, idx) => (
                  <span key={idx}>• {e}</span>
                ))}
              </div>
            </div>
          )}

          <div className="row-gap">
            <button type="button" className="btn btn-primary btn-sm" onClick={() => void handleExport()}>
              <Download size={14} /> Export JSON Backup
            </button>
            <button type="button" className="btn btn-sm" onClick={() => void handleImportClick()}>
              <Upload size={14} /> Import &amp; Restore
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              className="sr-only"
              onChange={(e) => void handleBrowserFileChange(e)}
            />
          </div>

          <p className="text-muted text-xs">
            Backups are validated for schema version and foreign-key integrity before replacing your local database.
          </p>
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(pendingRestore)}
        title="Restore Database Backup"
        description={
          pendingRestore
            ? `Replace all current local data with snapshot exported on ${pendingRestore.exportedAt.slice(0, 10)} (${pendingRestore.goals.length} goals, ${pendingRestore.tasks.length} tasks)?`
            : ''
        }
        confirmLabel="Replace & Restore"
        onCancel={() => setPendingRestore(null)}
        onConfirm={() => {
          if (pendingRestore) {
            void importDatabaseSnapshot(pendingRestore);
          }
          setPendingRestore(null);
        }}
      />
      <ConfirmDialog
        open={pendingSignOut}
        title="Sign out of MOMENTUM?"
        description="Are you sure you want to sign out? Your saved workspace data will remain on this device."
        confirmLabel="Sign out"
        onCancel={() => setPendingSignOut(false)}
        onConfirm={() => {
          setPendingSignOut(false);
          void signOut();
        }}
      />
    </div>
  );
}