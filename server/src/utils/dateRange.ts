import { differenceInCalendarDays } from "date-fns";
import { fromZonedTime } from "date-fns-tz";
import { ValidationError } from "./errors.js";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export type ReportDateRangeBounds = {
  dateFrom: string;
  dateTo: string;
  startUtc: Date;
  endUtc: Date;
};

function assertIsoDateLabel(s: string, label: string): void {
  if (!ISO_DATE.test(s)) {
    throw new ValidationError(`${label} must be a valid ISO date (YYYY-MM-DD)`);
  }
}

/** Reject obviously unsafe strings before interpolating into raw SQL time zone casts. */
export function assertSafeIanaTimeZone(timezone: string): string {
  if (timezone.length < 2 || timezone.length > 80) {
    throw new ValidationError("Invalid outlet timezone");
  }
  if (!/^[A-Za-z0-9_/+\-]+$/.test(timezone)) {
    throw new ValidationError("Invalid outlet timezone");
  }
  try {
    Intl.DateTimeFormat("en-US", { timeZone: timezone }).format();
  } catch {
    throw new ValidationError("Invalid outlet timezone");
  }
  return timezone;
}

/**
 * Validates required report range, max 366 inclusive calendar days, and converts
 * outlet-local start/end instants to UTC for Prisma filters.
 */
export function parseReportDateRange(
  dateFrom: unknown,
  dateTo: unknown,
  timezone: string,
): ReportDateRangeBounds {
  if (typeof dateFrom !== "string" || !dateFrom.trim()) {
    throw new ValidationError("dateFrom is required");
  }
  if (typeof dateTo !== "string" || !dateTo.trim()) {
    throw new ValidationError("dateTo is required");
  }
  const df = dateFrom.trim();
  const dt = dateTo.trim();
  assertIsoDateLabel(df, "dateFrom");
  assertIsoDateLabel(dt, "dateTo");
  assertSafeIanaTimeZone(timezone);

  const midFrom = new Date(`${df}T12:00:00`);
  const midTo = new Date(`${dt}T12:00:00`);
  if (Number.isNaN(midFrom.getTime()) || Number.isNaN(midTo.getTime())) {
    throw new ValidationError("dateFrom and dateTo must be valid calendar dates");
  }
  const inclusiveDays = differenceInCalendarDays(midTo, midFrom) + 1;
  if (inclusiveDays < 1) {
    throw new ValidationError("dateTo must be on or after dateFrom");
  }
  if (inclusiveDays > 366) {
    throw new ValidationError("Date range cannot exceed 366 days");
  }

  const startUtc = fromZonedTime(`${df}T00:00:00.000`, timezone);
  const endUtc = fromZonedTime(`${dt}T23:59:59.999`, timezone);
  if (startUtc.getTime() > endUtc.getTime()) {
    throw new ValidationError("dateTo must be on or after dateFrom");
  }
  return { dateFrom: df, dateTo: dt, startUtc, endUtc };
}

/** Prisma timestamp filter fragment for a single DateTime field. */
export function getDateRangeWhere<T extends string>(
  bounds: ReportDateRangeBounds,
  field: T,
): Record<T, { gte: Date; lte: Date }> {
  return { [field]: { gte: bounds.startUtc, lte: bounds.endUtc } } as Record<
    T,
    { gte: Date; lte: Date }
  >;
}

/** Current calendar date in the outlet IANA zone (YYYY-MM-DD). */
export function outletLocalTodayIso(timezone: string): string {
  assertSafeIanaTimeZone(timezone);
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}
