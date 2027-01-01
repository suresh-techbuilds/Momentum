import { Bell, CalendarClock, Timer } from 'lucide-react';
import { FocusTimer } from './FocusTimer';
import { getEffectiveReminderTime } from '@/modules/reminders/reminderLogic';
import { formatDateTimeLabel } from '@/services/dateService';
import { useApp } from '@/services/appContext';

export function ContextPanel() {
  const { schedules, reminders, settings } = useApp();

  const activeSchedules = schedules
    .filter((s) => s.isActive)
    .sort((a, b) => {
      if (a.isFlexible !== b.isFlexible) return a.isFlexible ? 1 : -1;
      return (a.startTime ?? '99:99').localeCompare(b.startTime ?? '99:99');
    });

  const upcomingReminders = reminders
    .filter((r) => r.status === 'scheduled' || r.status === 'snoozed')
    .sort((a, b) => getEffectiveReminderTime(a) - getEffectiveReminderTime(b))
    .slice(0, 4);

  return (
    <aside className="context-panel" aria-label="Workspace context panel">
      <div className="context-panel-section">
        <div className="context-panel-header">
          <span className="context-panel-title">Focus Session</span>
          <Timer size={14} color="var(--accent-primary)" />
        </div>
        <FocusTimer />
      </div>

      <div className="context-panel-section">
        <div className="context-panel-header">
          <span className="context-panel-title">Daily Rhythm</span>
          <CalendarClock size={14} color="var(--accent-secondary)" />
        </div>
        <div className="stack-sm">
          {activeSchedules.length === 0 ? (
            <p className="text-muted text-xs">No active daily schedule blocks.</p>
          ) : (
            activeSchedules.map((sch) => (
              <div key={sch.id} className="schedule-item" style={{ padding: '8px 10px' }}>
                <span className={`schedule-time ${sch.isFlexible ? 'flexible' : ''}`} style={{ minWidth: 74, fontSize: '0.7rem' }}>
                  {sch.isFlexible ? 'Flexible' : sch.endTime ? `${sch.startTime}–${sch.endTime}` : sch.startTime ?? '—'}
                </span>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: '0.78rem', fontWeight: 500, color: 'var(--text-primary)' }}>
                    {sch.label}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      <div className="context-panel-section">
        <div className="context-panel-header">
          <span className="context-panel-title">Upcoming Reminders</span>
          <Bell size={14} color="var(--accent-highlight)" />
        </div>
        {upcomingReminders.length === 0 ? (
          <p className="text-muted text-xs">No active reminders scheduled.</p>
        ) : (
          <div className="stack-sm">
            {upcomingReminders.map((r) => (
              <div key={r.id} className="schedule-item" style={{ flexDirection: 'column', gap: 3, padding: '8px 10px' }}>
                <div style={{ fontSize: '0.78rem', fontWeight: 500 }}>{r.title}</div>
                <div className="text-muted" style={{ fontSize: '0.7rem' }}>
                  {formatDateTimeLabel(r.snoozedUntil ?? r.remindAt, settings.timezone)}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
}
