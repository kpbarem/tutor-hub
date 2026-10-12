export type WeekDay = { key: string; weekday: string; dayNumber: number };

// A timezone that Intl rejects would crash the page, so fall back to UTC.
export function safeTimezone(timezone: string | null | undefined): string {
  if (!timezone) return "UTC";
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: timezone });
    return timezone;
  } catch {
    console.error(`Invalid timezone "${timezone}" — falling back to UTC.`);
    return "UTC";
  }
}

// "YYYY-MM-DD" for an instant, as the calendar date it falls on in that timezone.
export function getDateKey(date: Date, timezone: string): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

function addDaysToKey(key: string, days: number): string {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

export function formatDateKey(key: string, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat("en-US", { ...options, timeZone: "UTC" }).format(new Date(`${key}T12:00:00Z`));
}

// Monday–Sunday, based on "today" in the given timezone.
export function getWeekDays(offset: number, timezone: string): WeekDay[] {
  const todayKey = getDateKey(new Date(), timezone);
  const [y, m, d] = todayKey.split("-").map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 = Sunday
  const mondayOffset = dow === 0 ? -6 : 1 - dow;
  const mondayKey = addDaysToKey(todayKey, mondayOffset + offset * 7);

  return Array.from({ length: 7 }, (_, i) => {
    const key = addDaysToKey(mondayKey, i);
    return {
      key,
      weekday: formatDateKey(key, { weekday: "short" }),
      dayNumber: Number(key.slice(8, 10)),
    };
  });
}

function getTimezoneOffsetMs(date: Date, timezone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(date);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? "0");
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  const truncated = Math.floor(date.getTime() / 1000) * 1000;
  return asUtc - truncated;
}

// Wall-clock time in a timezone ("2026-09-28", 14:30 as minutes) -> the real instant.
export function zonedTimeToDate(dateKey: string, minutesSinceMidnight: number, timezone: string): Date {
  const [y, m, d] = dateKey.split("-").map(Number);
  const utcGuess = Date.UTC(y, m - 1, d, 0, minutesSinceMidnight);
  const offset1 = getTimezoneOffsetMs(new Date(utcGuess), timezone);
  let result = utcGuess - offset1;
  const offset2 = getTimezoneOffsetMs(new Date(result), timezone);
  if (offset2 !== offset1) result = utcGuess - offset2; // DST boundary
  return new Date(result);
}

// Real UTC bounds of the week: start inclusive, end exclusive.
export function getWeekBoundsUtc(days: WeekDay[], timezone: string) {
  return {
    start: zonedTimeToDate(days[0].key, 0, timezone),
    end: zonedTimeToDate(addDaysToKey(days[6].key, 1), 0, timezone),
  };
}