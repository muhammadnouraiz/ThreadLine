/**
 * Calendar-day helpers. Days are "YYYY-MM-DD" strings everywhere; these helpers
 * work at UTC midnight so a day never shifts with the browser's time zone.
 */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function toDate(day: string): Date {
  return new Date(`${day}T00:00:00Z`);
}

function toDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Today in the user's own time zone, e.g. "2026-11-30". */
export function today(): string {
  const now = new Date();
  const local = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
  return toDay(local);
}

export function addDays(day: string, amount: number): string {
  const d = toDate(day);
  d.setUTCDate(d.getUTCDate() + amount);
  return toDay(d);
}

/** Monday of the week containing `day` (weeks run Monday to Sunday). */
export function weekStart(day: string): string {
  const offset = (toDate(day).getUTCDay() + 6) % 7; // Monday = 0
  return addDays(day, -offset);
}

/** "Monday" */
export function weekday(day: string): string {
  return WEEKDAYS[toDate(day).getUTCDay()];
}

/** "02 Nov 2026" (two-digit day, as in the Word report's day headings) */
export function formatDay(day: string): string {
  const d = toDate(day);
  return `${String(d.getUTCDate()).padStart(2, '0')} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/**
 * Day heading for an entry, as the Word report writes it:
 *   "14 Sep 2026 • Monday"
 *   "06–07 Oct 2026 • Tuesday and Wednesday"   (multi-day entry)
 */
export function entryDayLabel(date: string, endDate: string | null): string {
  if (!endDate || endDate <= date) return `${formatDay(date)} • ${weekday(date)}`;

  const start = toDate(date);
  const end = toDate(endDate);
  const sameMonth = start.getUTCMonth() === end.getUTCMonth() && start.getUTCFullYear() === end.getUTCFullYear();
  const range = sameMonth
    ? `${String(start.getUTCDate()).padStart(2, '0')}–${formatDay(endDate)}`
    : `${formatDay(date)} – ${formatDay(endDate)}`;
  const days = Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1;
  const joiner = days === 2 ? 'and' : 'to';
  return `${range} • ${weekday(date)} ${joiner} ${weekday(endDate)}`;
}

/** "14 Sep" */
export function formatShortDay(day: string): string {
  const d = toDate(day);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

/** "Week of 14 Sep – 20 Sep" for the week starting on `monday`. */
export function weekLabel(monday: string): string {
  return `Week of ${formatShortDay(monday)} – ${formatShortDay(addDays(monday, 6))}`;
}
