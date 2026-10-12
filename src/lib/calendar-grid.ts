export const GRID_START_HOUR = 0; 
export const GRID_END_HOUR = 23;  
export const PX_PER_HOUR = 60;
export const GRID_HOURS = Array.from({ length: GRID_END_HOUR - GRID_START_HOUR }, (_, i) => GRID_START_HOUR + i);
export const GRID_TOTAL_HEIGHT = (GRID_END_HOUR - GRID_START_HOUR) * PX_PER_HOUR;

// Minutes since midnight, in a specific timezone, for a given instant.
export function getClockMinutes(date: Date, timezone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? "0") % 24;
  const minute = Number(parts.find((p) => p.type === "minute")?.value ?? "0");
  return hour * 60 + minute;
}

// Pixel offset from the top of the grid for a given instant.
export function getTopOffsetPx(date: Date, timezone: string): number {
  const clockMinutes = getClockMinutes(date, timezone);
  const gridStartMinutes = GRID_START_HOUR * 60;
  return ((clockMinutes - gridStartMinutes) / 60) * PX_PER_HOUR;
}

// Pixel height for a duration between two instants.
export function getHeightPx(startsAt: Date, endsAt: Date): number {
  const durationMinutes = (endsAt.getTime() - startsAt.getTime()) / 60_000;
  return Math.max((durationMinutes / 60) * PX_PER_HOUR, 24); // minimum height so short lessons stay clickable
}