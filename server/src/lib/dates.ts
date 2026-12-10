/**
 * Entry dates are calendar days with no time zone. They travel through the API
 * as "YYYY-MM-DD" strings and are stored in a Postgres `date` column. Converting
 * at UTC midnight on both sides keeps the day from shifting in any time zone.
 */

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** True for a real calendar day such as "2026-11-30" (rejects "2026-02-30"). */
export function isIsoDay(value: string): boolean {
  if (!ISO_DAY.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(value);
}

/** "2026-11-30" -> Date at 2026-11-30T00:00:00Z, for Prisma. */
export function dayToDate(day: string): Date {
  return new Date(`${day}T00:00:00Z`);
}

/** Date from Prisma -> "2026-11-30". */
export function dateToDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}
