import { Bell, Clock } from 'lucide-react';
import { deliveryStatusLabel, getActiveBannerReminders } from '@/modules/reminders/reminderLogic';
import { useApp } from '@/services/appContext';

export function ReminderBanner() {
  const { reminders, tasks, snoozeReminder, dismissReminder } = useApp();
  const active = getActiveBannerReminders(reminders);
  if (active.length === 0) return null;

  return (
    <div className="stack-sm" role="region" aria-label="Active reminders">
      {active.map((rem) => {
        const linkedTask = rem.taskId ? tasks.find((task) => task.id === rem.taskId) : null;
        const taskStillOpen = Boolean(linkedTask && linkedTask.status !== 'completed');
        return (
        <div key={rem.id} className="notice-banner champagne">
          <Bell size={16} color="var(--accent-highlight)" style={{ flexShrink: 0, marginTop: 2 }} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{rem.title}</div>
            {rem.message && <div className="text-secondary">{rem.message}</div>}
            {taskStillOpen && <div className="text-muted" style={{ marginTop: 4 }}>This reminder stays active until you complete the linked task.</div>}
            <div className="text-muted" style={{ marginTop: 2 }}>
              Delivery: {deliveryStatusLabel(rem.deliveryStatus)}
            </div>
          </div>
          <div className="row-gap">
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => void snoozeReminder(rem.id, 15)}
            >
              <Clock size={13} /> +15m
            </button>
            {!taskStillOpen && <button
              type="button"
              className="btn btn-sm btn-ghost"
              onClick={() => void dismissReminder(rem.id)}
              aria-label={`Dismiss ${rem.title}`}
            >
              Dismiss
            </button>}
          </div>
        </div>
        );
      })}
    </div>
  );
}
