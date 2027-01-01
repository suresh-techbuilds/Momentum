export const DEFAULT_TIMEZONE = 'Asia/Kolkata';

export function getLocalDateString(date: Date = new Date(), timezone: string = DEFAULT_TIMEZONE): string {
  try {
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    const parts = formatter.formatToParts(date);
    const y = parts.find((p) => p.type === 'year')?.value ?? '2027';
    const m = parts.find((p) => p.type === 'month')?.value ?? '01';
    const d = parts.find((p) => p.type === 'day')?.value ?? '01';
    return `${y}-${m}-${d}`;
  } catch {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
}

export function getLocalTimeString(date: Date = new Date(), timezone: string = DEFAULT_TIMEZONE): string {
  try {
    const formatter = new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    return formatter.format(date);
  } catch {
    return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  }
}

export function parseLocalDate(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1, 12, 0, 0));
}

export function formatLocalDate(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDays(dateStr: string, days: number): string {
  const dt = parseLocalDate(dateStr);
  dt.setUTCDate(dt.getUTCDate() + days);
  return formatLocalDate(dt);
}

export function addMonths(dateStr: string, months: number): string {
  const dt = parseLocalDate(dateStr);
  const originalDay = dt.getUTCDate();
  dt.setUTCDate(1);
  dt.setUTCMonth(dt.getUTCMonth() + months);
  const maxDay = new Date(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 0)).getUTCDate();
  dt.setUTCDate(Math.min(originalDay, maxDay));
  return formatLocalDate(dt);
}

export function getWeekday(dateStr: string): number {
  return parseLocalDate(dateStr).getUTCDay();
}

export function formatDisplayDate(dateStr: string | null, timezone: string = DEFAULT_TIMEZONE): string {
  if (!dateStr) return 'No date set';
  const dt = parseLocalDate(dateStr);
  try {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: timezone,
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(dt);
  } catch {
    return dateStr;
  }
}

export function formatShortDate(dateStr: string): string {
  const dt = parseLocalDate(dateStr);
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
  }).format(dt);
}

export function formatDateTimeLabel(isoString: string, timezone: string = DEFAULT_TIMEZONE): string {
  const dt = new Date(isoString);
  if (Number.isNaN(dt.getTime())) return isoString;
  try {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: timezone,
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(dt);
  } catch {
    return dt.toLocaleString();
  }
}

export function getMonthGridDates(year: number, monthIndex: number, weekStartsOn: 0 | 1 = 1): string[] {
  const firstOfMonth = new Date(Date.UTC(year, monthIndex, 1, 12, 0, 0));
  const firstDay = firstOfMonth.getUTCDay();
  const offset = (firstDay - weekStartsOn + 7) % 7;
  const startStr = addDays(formatLocalDate(firstOfMonth), -offset);
  return Array.from({ length: 42 }, (_, idx) => addDays(startStr, idx));
}

export function getWeekDates(anchorDateStr: string, weekStartsOn: 0 | 1 = 1): string[] {
  const day = getWeekday(anchorDateStr);
  const offset = (day - weekStartsOn + 7) % 7;
  const start = addDays(anchorDateStr, -offset);
  return Array.from({ length: 7 }, (_, idx) => addDays(start, idx));
}

export function getDaysDifference(fromDateStr: string, toDateStr: string): number {
  const a = parseLocalDate(fromDateStr).getTime();
  const b = parseLocalDate(toDateStr).getTime();
  return Math.round((b - a) / 86_400_000);
}

export function toDatetimeLocalValue(isoString: string): string {
  const dt = new Date(isoString);
  if (Number.isNaN(dt.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
}
