import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { addDays, endOfMonth, startOfMonth, subMonths } from "date-fns";

/** UTC instants for [start, end] inclusive of the calendar day `refUtc` falls on in `timezone`. */
export function utcBoundsForLocalCalendarDay(timezone: string, refUtc: Date = new Date()): {
  start: Date;
  end: Date;
} {
  const ymd = formatInTimeZone(refUtc, timezone, "yyyy-MM-dd");
  const start = fromZonedTime(`${ymd}T00:00:00.000`, timezone);
  const end = fromZonedTime(`${ymd}T23:59:59.999`, timezone);
  return { start, end };
}

export function utcBoundsForYesterdayInTimezone(timezone: string, refUtc: Date = new Date()): {
  start: Date;
  end: Date;
} {
  const y = addDays(refUtc, -1);
  return utcBoundsForLocalCalendarDay(timezone, y);
}

/** Start of calendar month containing `refUtc` in `timezone`, through end of that month (inclusive end-of-day). */
export function utcBoundsForLocalMonth(timezone: string, refUtc: Date): { start: Date; end: Date } {
  const ymd = formatInTimeZone(refUtc, timezone, "yyyy-MM-dd");
  const localDay = fromZonedTime(`${ymd}T12:00:00.000`, timezone);
  const monthStartLocal = startOfMonth(localDay);
  const monthEndLocal = endOfMonth(localDay);
  const startStr = formatInTimeZone(monthStartLocal, timezone, "yyyy-MM-dd");
  const endStr = formatInTimeZone(monthEndLocal, timezone, "yyyy-MM-dd");
  const start = fromZonedTime(`${startStr}T00:00:00.000`, timezone);
  const end = fromZonedTime(`${endStr}T23:59:59.999`, timezone);
  return { start, end };
}

export function utcBoundsForPreviousLocalMonth(timezone: string, refUtc: Date): { start: Date; end: Date } {
  const ymd = formatInTimeZone(refUtc, timezone, "yyyy-MM-dd");
  const localDay = fromZonedTime(`${ymd}T12:00:00.000`, timezone);
  const prev = subMonths(localDay, 1);
  return utcBoundsForLocalMonth(timezone, prev);
}

/** Month-to-date in `timezone`: first day of month 00:00 through `refUtc` (inclusive window end = now). */
export function utcBoundsForMonthToDate(timezone: string, refUtc: Date = new Date()): { start: Date; end: Date } {
  const ymd = formatInTimeZone(refUtc, timezone, "yyyy-MM-dd");
  const localDay = fromZonedTime(`${ymd}T12:00:00.000`, timezone);
  const monthStartLocal = startOfMonth(localDay);
  const startStr = formatInTimeZone(monthStartLocal, timezone, "yyyy-MM-dd");
  const start = fromZonedTime(`${startStr}T00:00:00.000`, timezone);
  return { start, end: refUtc };
}
