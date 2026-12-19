import { getUtcOffsetMinutes } from '../data/cities';
import { CalendarDate, LocationInfo } from '../types/solar';

const COMPASS_16 = [
  'N',
  'NNE',
  'NE',
  'ENE',
  'E',
  'ESE',
  'SE',
  'SSE',
  'S',
  'SSW',
  'SW',
  'WSW',
  'W',
  'WNW',
  'NW',
  'NNW',
];

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function getFormatter(
  locale: string | undefined,
  options: Intl.DateTimeFormatOptions
): Intl.DateTimeFormat {
  const sortedEntries = Object.entries(options)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => a.localeCompare(b));
  const key = `${locale ?? 'system'}|${JSON.stringify(sortedEntries)}`;
  let fmt = formatterCache.get(key);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat(locale, options);
    formatterCache.set(key, fmt);
  }
  return fmt;
}

function calendarDateToUtcNoon(cd: CalendarDate): Date {
  const utc = new Date(Date.UTC(cd.year, cd.month - 1, cd.day, 12, 0, 0, 0));
  utc.setUTCFullYear(cd.year);
  return utc;
}

function getEffectiveOffsetMinutes(date: Date, location: LocationInfo): number {
  if (location.timeZone) {
    return getUtcOffsetMinutes(location.timeZone, date);
  }
  return location.utcOffsetMinutes;
}

export function getCalendarDateInZone(date: Date, location: LocationInfo): CalendarDate {
  if (location.timeZone) {
    try {
      const parts = getFormatter('en-CA', {
        timeZone: location.timeZone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).formatToParts(date);
      const year = Number(parts.find((p) => p.type === 'year')?.value);
      const month = Number(parts.find((p) => p.type === 'month')?.value);
      const day = Number(parts.find((p) => p.type === 'day')?.value);
      if (year && month && day) {
        return { year, month, day };
      }
    } catch {
      // Fallback to offset math
    }
  }
  const shifted = new Date(date.getTime() + location.utcOffsetMinutes * 60_000);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
  };
}

export function addDaysToCalendarDate(cd: CalendarDate, delta: number): CalendarDate {
  const utc = new Date(Date.UTC(cd.year, cd.month - 1, cd.day + delta));
  return {
    year: utc.getUTCFullYear(),
    month: utc.getUTCMonth() + 1,
    day: utc.getUTCDate(),
  };
}

export function isSameCalendarDate(a: CalendarDate, b: CalendarDate): boolean {
  return a.year === b.year && a.month === b.month && a.day === b.day;
}

export function diffCalendarDays(from: CalendarDate, to: CalendarDate): number {
  const fromUtc = Date.UTC(from.year, from.month - 1, from.day);
  const toUtc = Date.UTC(to.year, to.month - 1, to.day);
  return Math.round((toUtc - fromUtc) / 86_400_000);
}

export function toIsoDateString(cd: CalendarDate): string {
  const yyyy = String(cd.year).padStart(4, '0');
  const mm = String(cd.month).padStart(2, '0');
  const dd = String(cd.day).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function parseIsoDateString(iso: string): CalendarDate | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!match) return null;
  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  const day = Number.parseInt(match[3], 10);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const check = new Date(Date.UTC(year, month - 1, day));
  check.setUTCFullYear(year);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() + 1 !== month ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

export function localTimeToUtcDate(
  cd: CalendarDate,
  minutesFromMidnight: number,
  location: LocationInfo
): Date {
  const baseUtcMs =
    Date.UTC(cd.year, cd.month - 1, cd.day, 0, 0, 0, 0) + minutesFromMidnight * 60_000;
  // First estimate using current/known offset, then refine once for DST boundary accuracy
  const firstGuess = new Date(baseUtcMs - location.utcOffsetMinutes * 60_000);
  const refinedOffset = getEffectiveOffsetMinutes(firstGuess, location);
  return new Date(baseUtcMs - refinedOffset * 60_000);
}

export function getMinutesFromMidnight(date: Date, location: LocationInfo): number {
  return Math.floor(getFractionalMinutesFromMidnight(date, location));
}

export function getFractionalMinutesFromMidnight(date: Date, location: LocationInfo): number {
  if (location.timeZone) {
    try {
      const parts = getFormatter('en-GB', {
        timeZone: location.timeZone,
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hourCycle: 'h23',
      }).formatToParts(date);
      const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? 0);
      const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? 0);
      const second = Number(parts.find((p) => p.type === 'second')?.value ?? 0);
      return hour * 60 + minute + second / 60;
    } catch {
      // Fallback
    }
  }
  const shifted = new Date(date.getTime() + location.utcOffsetMinutes * 60_000);
  return (
    shifted.getUTCHours() * 60 +
    shifted.getUTCMinutes() +
    shifted.getUTCSeconds() / 60
  );
}

export function formatClockTime(
  date: Date | null,
  location: LocationInfo,
  includeSeconds = false,
  locale?: string
): string {
  if (!date || Number.isNaN(date.getTime())) return '--:--';

  if (location.timeZone) {
    try {
      return getFormatter(locale, {
        timeZone: location.timeZone,
        hour: 'numeric',
        minute: '2-digit',
        second: includeSeconds ? '2-digit' : undefined,
      }).format(date);
    } catch {
      // Fallback to offset formatting
    }
  }

  const shifted = new Date(date.getTime() + location.utcOffsetMinutes * 60_000);
  return getFormatter(locale, {
    timeZone: 'UTC',
    hour: 'numeric',
    minute: '2-digit',
    second: includeSeconds ? '2-digit' : undefined,
  }).format(shifted);
}

export function formatMinutesAsClock(minutesFromMidnight: number, locale?: string): string {
  const clamped = ((Math.round(minutesFromMidnight) % 1440) + 1440) % 1440;
  const hours24 = Math.floor(clamped / 60);
  const mins = clamped % 60;
  const refDate = new Date(Date.UTC(2026, 0, 1, hours24, mins, 0));
  return getFormatter(locale, {
    timeZone: 'UTC',
    hour: 'numeric',
    minute: '2-digit',
  }).format(refDate);
}

export function formatHourTick(hour24: number, locale?: string): string {
  const h = ((Math.round(hour24) % 24) + 24) % 24;
  const refDate = new Date(Date.UTC(2026, 0, 1, h, 0, 0));
  const uses12Hour = Boolean(getFormatter(locale, { hour: 'numeric' }).resolvedOptions().hour12);

  if (uses12Hour) {
    return getFormatter(locale, {
      timeZone: 'UTC',
      hour: 'numeric',
    }).format(refDate);
  }

  return getFormatter(locale, {
    timeZone: 'UTC',
    hour: '2-digit',
    minute: '2-digit',
  }).format(refDate);
}

export function formatDuration(minutes: number): string {
  const totalMins = Math.max(0, Math.round(minutes));
  const h = Math.floor(totalMins / 60);
  const m = totalMins % 60;
  return `${h}h ${m}m`;
}

export function formatDeltaSeconds(deltaSeconds: number | null): string {
  if (deltaSeconds === null || Number.isNaN(deltaSeconds)) return '—';
  const rounded = Math.round(deltaSeconds);
  if (rounded === 0) return '0s';
  const sign = rounded > 0 ? '+' : '-';
  const abs = Math.abs(rounded);
  const mins = Math.floor(abs / 60);
  const secs = abs % 60;
  if (mins === 0) return `${sign}${secs}s`;
  return `${sign}${mins}m ${String(secs).padStart(2, '0')}s`;
}

export function formatCalendarLabel(
  cd: CalendarDate,
  locale?: string
): {
  weekdayShort: string;
  weekdayLong: string;
  monthDay: string;
  monthDayYear: string;
  stepperDate: string;
  fullDate: string;
} {
  const utc = calendarDateToUtcNoon(cd);
  return {
    weekdayShort: getFormatter(locale, { timeZone: 'UTC', weekday: 'short' }).format(utc),
    weekdayLong: getFormatter(locale, { timeZone: 'UTC', weekday: 'long' }).format(utc),
    monthDay: getFormatter(locale, { timeZone: 'UTC', month: 'short', day: 'numeric' }).format(utc),
    monthDayYear: getFormatter(locale, {
      timeZone: 'UTC',
      year: '2-digit',
      month: 'short',
      day: 'numeric',
    }).format(utc),
    stepperDate: getFormatter(locale, {
      timeZone: 'UTC',
      weekday: 'short',
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    }).format(utc),
    fullDate: getFormatter(locale, { timeZone: 'UTC', dateStyle: 'full' }).format(utc),
  };
}

export function formatDateRange(
  start: CalendarDate,
  end: CalendarDate,
  locale?: string
): string {
  const startUtc = calendarDateToUtcNoon(start);
  const endUtc = calendarDateToUtcNoon(end);
  const fmt = getFormatter(locale, {
    timeZone: 'UTC',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
  if (typeof fmt.formatRange === 'function') {
    return fmt.formatRange(startUtc, endUtc);
  }
  return `${fmt.format(startUtc)} – ${fmt.format(endUtc)}`;
}

export function sunCalcAzimuthToBearingDeg(azimuthRad: number): number {
  return (((azimuthRad * 180) / Math.PI) + 180 + 360) % 360;
}

export function formatCompassDirection(bearingDeg: number): string {
  const normalized = ((bearingDeg % 360) + 360) % 360;
  const idx = Math.round(normalized / 22.5) % 16;
  return COMPASS_16[idx];
}

export function formatLatLon(lat: number, lon: number): string {
  const latDir = lat >= 0 ? 'N' : 'S';
  const lonDir = lon >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(2)}°${latDir}, ${Math.abs(lon).toFixed(2)}°${lonDir}`;
}

export function formatUtcOffset(offsetMinutes: number): string {
  if (offsetMinutes === 0) return 'UTC';
  const sign = offsetMinutes > 0 ? '+' : '-';
  const abs = Math.abs(offsetMinutes);
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  return m === 0 ? `UTC${sign}${h}` : `UTC${sign}${h}:${String(m).padStart(2, '0')}`;
}
