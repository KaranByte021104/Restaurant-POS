/**
 * JS weekday: Sunday = 0 … Saturday = 6 (same as ItemSchedule.dayOfWeek in API).
 */
export function getZonedWeekdayAndTime(timeZone: string, at = new Date()): {
  dayOfWeek: number;
  timeHm: string;
} {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(at);

  let weekdayStr = "";
  let hour = "";
  let minute = "";
  for (const p of parts) {
    if (p.type === "weekday") weekdayStr = p.value;
    if (p.type === "hour") hour = p.value.padStart(2, "0");
    if (p.type === "minute") minute = p.value.padStart(2, "0");
  }

  const map: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };
  const dayOfWeek = map[weekdayStr.slice(0, 3)] ?? 0;
  return { dayOfWeek, timeHm: `${hour}:${minute}` };
}

function normalizeHm(t: string): string {
  const s = t.trim();
  if (s.length >= 5) return s.slice(0, 5);
  return s;
}

type ScheduleRow = { dayOfWeek: number; startTime: string; endTime: string; isActive: boolean };

/**
 * If there are no active schedules, stock flag alone applies.
 * If there are active schedules, require current local time to fall in at least one window today.
 */
export function computeIsAvailableNow(
  isAvailable: boolean,
  schedules: ScheduleRow[],
  outletTimezone: string,
  at = new Date(),
): boolean {
  if (!isAvailable) return false;
  const active = schedules.filter((s) => s.isActive);
  if (active.length === 0) return true;

  const { dayOfWeek, timeHm } = getZonedWeekdayAndTime(outletTimezone, at);
  return active.some((s) => {
    if (s.dayOfWeek !== dayOfWeek) return false;
    const start = normalizeHm(s.startTime);
    const end = normalizeHm(s.endTime);
    if (start <= end) {
      return timeHm >= start && timeHm <= end;
    }
    return timeHm >= start || timeHm <= end;
  });
}
