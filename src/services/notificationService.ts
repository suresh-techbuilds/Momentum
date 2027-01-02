import { isTauriRuntime } from '@/database/backupService';
import type { DeliveryStatus, Reminder } from '@/database/types';

export interface NotificationCapability {
  mode: 'tauri_native' | 'web_api' | 'in_app_only';
  permission: 'granted' | 'denied' | 'default' | 'unsupported';
  caveat: string;
}

export function isAndroidTauriRuntime(): boolean {
  return isTauriRuntime() && typeof navigator !== 'undefined' && /android/i.test(navigator.userAgent);
}

function nativeReminderNotificationId(reminderId: string): number {
  // Stable positive 31-bit ID so an edit can replace the same Android alarm.
  let hash = 2166136261;
  for (let index = 0; index < reminderId.length; index += 1) {
    hash ^= reminderId.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) & 0x7fffffff || 1;
}

function effectiveReminderDate(reminder: Reminder): Date {
  return new Date(reminder.status === 'snoozed' && reminder.snoozedUntil
    ? reminder.snoozedUntil
    : reminder.remindAt);
}

/**
 * Reconciles MOMENTUM reminders with Android's native scheduled-notification
 * queue. Android owns delivery after scheduling, so the WebView may be closed.
 */
export async function syncNativeScheduledReminders(
  reminders: Reminder[],
  enabled: boolean
): Promise<void> {
  if (!isAndroidTauriRuntime()) return;

  try {
    const notif = await import('@tauri-apps/plugin-notification');
    const reminderIds = new Set(reminders.map((reminder) => nativeReminderNotificationId(reminder.id)));
    const pending = await notif.pending();
    const staleIds = pending.filter((item) => reminderIds.has(item.id)).map((item) => item.id);
    if (staleIds.length > 0) await notif.cancel(staleIds);

    if (!enabled || !(await notif.isPermissionGranted())) return;

    const now = Date.now();
    for (const reminder of reminders) {
      if (reminder.status !== 'scheduled' && reminder.status !== 'snoozed') continue;
      const fireAt = effectiveReminderDate(reminder);
      if (Number.isNaN(fireAt.getTime()) || fireAt.getTime() <= now) continue;

      await notif.sendNotification({
        id: nativeReminderNotificationId(reminder.id),
        title: reminder.title,
        body: reminder.message || 'MOMENTUM reminder',
        ongoing: true,
        autoCancel: false,
        schedule: notif.Schedule.at(fireAt, false, true),
      });
    }
  } catch {
    // Keep the app usable if the Android scheduler is unavailable. The
    // foreground reminder poller remains the fallback.
  }
}

export async function cancelNativeScheduledReminder(reminderId: string): Promise<void> {
  if (!isAndroidTauriRuntime()) return;
  try {
    const notif = await import('@tauri-apps/plugin-notification');
    const id = nativeReminderNotificationId(reminderId);
    // Cancel a future alarm and remove an already-delivered ongoing alert.
    await notif.cancel([id]).catch(() => undefined);
    await notif.removeActive([{ id }]).catch(() => undefined);
  } catch {
    // Cancellation is best-effort; the app's local reminder state remains authoritative.
  }
}

/** Avoid sending a second immediate alert when Android has already delivered
 * the native alarm while MOMENTUM was in the foreground. */
export async function dispatchDueReminderNotification(
  title: string,
  body: string,
  enabled: boolean,
  reminderId: string
): Promise<DeliveryStatus> {
  if (!enabled) return 'shown_in_app';
  if (isAndroidTauriRuntime()) {
    try {
      const notif = await import('@tauri-apps/plugin-notification');
      if (!(await notif.isPermissionGranted())) return 'permission_denied';
      const id = nativeReminderNotificationId(reminderId);
      // Android may already have delivered the scheduled notification. If it
      // is not active, deliver a foreground fallback instead of silently
      // marking the reminder as sent.
      try {
        const active = await notif.active();
        if (active.some((item) => item.id === id)) return 'sent_native';
      } catch {
        // Continue with the fallback when the active-notification query fails.
      }
      await notif.sendNotification({ id, title, body, ongoing: true, autoCancel: false });
      return 'sent_native';
    } catch {
      return 'failed';
    }
  }
  return dispatchNotification(title, body, enabled);
}

export async function getNotificationCapability(): Promise<NotificationCapability> {
  if (isTauriRuntime()) {
    try {
      const notif = await import('@tauri-apps/plugin-notification');
      const granted = await notif.isPermissionGranted();
      return {
        mode: 'tauri_native',
        permission: granted ? 'granted' : 'default',
        caveat: isAndroidTauriRuntime()
          ? 'Android reminders are scheduled with the native notification scheduler and can arrive while MOMENTUM is closed. Delivery can still be affected by notification permission, Do Not Disturb, and manufacturer battery restrictions.'
          : 'Native OS notifications are available while MOMENTUM is running. Scheduled reminders are supported on mobile, not desktop.',
      };
    } catch {
      return {
        mode: 'in_app_only',
        permission: 'unsupported',
        caveat: 'Native notification plugin unavailable; falling back to in-app reminder banners while MOMENTUM is open.',
      };
    }
  }

  if (typeof window !== 'undefined' && 'Notification' in window) {
    const perm = window.Notification.permission;
    return {
      mode: 'web_api',
      permission: perm === 'granted' ? 'granted' : perm === 'denied' ? 'denied' : 'default',
      caveat:
        'Browser preview notifications only trigger while the tab is open and permission is granted. Install the Tauri Android build for native background alerts.',
    };
  }

  return {
    mode: 'in_app_only',
    permission: 'unsupported',
    caveat: 'System notifications are unsupported in this environment; reminders display as in-app banners.',
  };
}

export async function requestNotificationPermission(): Promise<NotificationCapability> {
  if (isTauriRuntime()) {
    try {
      const notif = await import('@tauri-apps/plugin-notification');
      let granted = await notif.isPermissionGranted();
      if (!granted) {
        const result = await notif.requestPermission();
        granted = result === 'granted';
      }
      return {
        mode: 'tauri_native',
        permission: granted ? 'granted' : 'denied',
        caveat: granted
          ? isAndroidTauriRuntime()
            ? 'Native Android notifications are enabled. MOMENTUM will schedule reminders with Android so they can arrive while the app is closed. Battery restrictions and Do Not Disturb may still affect delivery.'
            : 'Native notifications enabled. Desktop reminders are delivered while MOMENTUM is running.'
          : 'Permission denied by OS. Reminders will display inside MOMENTUM.',
      };
    } catch {
      return getNotificationCapability();
    }
  }

  if (typeof window !== 'undefined' && 'Notification' in window) {
    const res = await window.Notification.requestPermission();
    return {
      mode: 'web_api',
      permission: res === 'granted' ? 'granted' : res === 'denied' ? 'denied' : 'default',
      caveat:
        res === 'granted'
          ? 'Browser notifications allowed while this tab stays open.'
          : 'Browser notification permission not granted. Reminders will show inside MOMENTUM.',
    };
  }

  return getNotificationCapability();
}

export async function dispatchNotification(
  title: string,
  body: string,
  enabled: boolean
): Promise<DeliveryStatus> {
  if (!enabled) {
    return 'shown_in_app';
  }

  if (isTauriRuntime()) {
    try {
      const notif = await import('@tauri-apps/plugin-notification');
      const granted = await notif.isPermissionGranted();
      if (!granted) return 'permission_denied';
      notif.sendNotification({ title, body });
      return 'sent_native';
    } catch {
      return 'failed';
    }
  }

  if (typeof window !== 'undefined' && 'Notification' in window) {
    if (window.Notification.permission === 'granted') {
      try {
        new window.Notification(title, { body });
        return 'sent_web';
      } catch {
        return 'failed';
      }
    }
    if (window.Notification.permission === 'denied') {
      return 'permission_denied';
    }
  }

  return 'shown_in_app';
}
