import SunCalc from 'suncalc';
import {
  CalendarDate,
  CelestialInstant,
  DayForecast,
  GeoPoint,
  HorizonSample,
  LocationInfo,
  PolarStatus,
} from '../types/solar';
import {
  addDaysToCalendarDate,
  getCalendarDateInZone,
  isSameCalendarDate,
  localTimeToUtcDate,
  sunCalcAzimuthToBearingDeg,
} from './time';

const RAD = Math.PI / 180;
const DEG = 180 / Math.PI;
const OBLIQUITY = RAD * 23.4397;
const DAY_MS = 86_400_000;
const J1970 = 2_440_588;
const J2000 = 2_451_545;

function toJulianDays(date: Date): number {
  return date.getTime() / DAY_MS - 0.5 + J1970 - J2000;
}

export function normalizeLon(lon: number): number {
  let x = ((lon + 180) % 360 + 360) % 360 - 180;
  if (x === -180 && lon > 0) x = 180;
  return x;
}

export function isValidDate(d: unknown): d is Date {
  return d instanceof Date && !Number.isNaN(d.getTime());
}

export function getMoonPhaseName(phase: number): string {
  const p = ((phase % 1) + 1) % 1;
  if (p < 0.03 || p >= 0.97) return 'New Moon';
  if (p < 0.22) return 'Waxing Crescent';
  if (p < 0.28) return 'First Quarter';
  if (p < 0.47) return 'Waxing Gibbous';
  if (p < 0.53) return 'Full Moon';
  if (p < 0.72) return 'Waning Gibbous';
  if (p < 0.78) return 'Last Quarter';
  return 'Waning Crescent';
}

export function getSubsolarPoint(date: Date): GeoPoint {
  const d = toJulianDays(date);
  const gmst = RAD * (280.16 + 360.9856235 * d);
  const M = RAD * (357.5291 + 0.98560028 * d);
  const C = RAD * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M));
  const L = M + C + RAD * 102.9372 + Math.PI;

  const dec = Math.asin(Math.sin(OBLIQUITY) * Math.sin(L));
  const ra = Math.atan2(Math.sin(L) * Math.cos(OBLIQUITY), Math.cos(L));

  return {
    lat: dec * DEG,
    lon: normalizeLon((ra - gmst) * DEG),
  };
}

export function getSublunarPoint(date: Date): GeoPoint {
  const d = toJulianDays(date);
  const gmst = RAD * (280.16 + 360.9856235 * d);

  const L = RAD * (218.316 + 13.176396 * d);
  const M = RAD * (134.963 + 13.064993 * d);
  const F = RAD * (93.272 + 13.22935 * d);

  const l = L + RAD * 6.289 * Math.sin(M);
  const b = RAD * 5.128 * Math.sin(F);

  const dec = Math.asin(Math.sin(b) * Math.cos(OBLIQUITY) + Math.cos(b) * Math.sin(OBLIQUITY) * Math.sin(l));
  const ra = Math.atan2(Math.sin(l) * Math.cos(OBLIQUITY) - Math.tan(b) * Math.sin(OBLIQUITY), Math.cos(l));

  return {
    lat: dec * DEG,
    lon: normalizeLon((ra - gmst) * DEG),
  };
}

export function getCelestialInstant(date: Date, location: LocationInfo): CelestialInstant {
  const sunPos = SunCalc.getPosition(date, location.lat, location.lon);
  const moonPos = SunCalc.getMoonPosition(date, location.lat, location.lon);
  const moonIllum = SunCalc.getMoonIllumination(date);

  return {
    timestamp: date,
    subsolar: getSubsolarPoint(date),
    sublunar: getSublunarPoint(date),
    localSunAltitudeDeg: sunPos.altitude * DEG,
    localSunAzimuthDeg: sunCalcAzimuthToBearingDeg(sunPos.azimuth),
    localMoonAltitudeDeg: moonPos.altitude * DEG,
    localMoonAzimuthDeg: sunCalcAzimuthToBearingDeg(moonPos.azimuth),
    moonFraction: moonIllum.fraction,
    moonPhase: moonIllum.phase,
    moonPhaseName: getMoonPhaseName(moonIllum.phase),
    moonAngle: moonIllum.angle,
  };
}

/**
 * Splits a track of geographic points whenever consecutive points cross the antimeridian
 * so SVG polylines do not draw horizontal wrap-around lines across the world map.
 */
export function splitTrackAtAntimeridian(points: GeoPoint[]): GeoPoint[][] {
  if (points.length === 0) return [];
  const segments: GeoPoint[][] = [[points[0]]];
  for (let i = 1; i < points.length; i += 1) {
    const prev = points[i - 1];
    const curr = points[i];
    if (Math.abs(curr.lon - prev.lon) > 180) {
      segments.push([curr]);
    } else {
      segments[segments.length - 1].push(curr);
    }
  }
  return segments;
}

export function getDailyGroundTracks(
  cd: CalendarDate,
  location: LocationInfo,
  stepMinutes = 20
): { sunSegments: GeoPoint[][]; moonSegments: GeoPoint[][] } {
  const sunPoints: GeoPoint[] = [];
  const moonPoints: GeoPoint[] = [];

  for (let m = 0; m <= 1440; m += stepMinutes) {
    const t = localTimeToUtcDate(cd, m, location);
    sunPoints.push(getSubsolarPoint(t));
    moonPoints.push(getSublunarPoint(t));
  }

  return {
    sunSegments: splitTrackAtAntimeridian(sunPoints),
    moonSegments: splitTrackAtAntimeridian(moonPoints),
  };
}

export function getHorizonCurve(
  cd: CalendarDate,
  location: LocationInfo,
  stepMinutes = 15
): HorizonSample[] {
  const samples: HorizonSample[] = [];
  for (let m = 0; m <= 1440; m += stepMinutes) {
    const t = localTimeToUtcDate(cd, m, location);
    const pos = SunCalc.getPosition(t, location.lat, location.lon);
    samples.push({
      minutes: m,
      altitudeDeg: pos.altitude * DEG,
    });
  }
  return samples;
}

function findLocalMoonTimes(
  cd: CalendarDate,
  location: LocationInfo
): { moonrise: Date | null; moonset: Date | null } {
  // Query yesterday, today, and tomorrow in UTC mode so local midnight boundaries are covered cleanly.
  const candidates = [-1, 0, 1].map((offset) => {
    const day = addDaysToCalendarDate(cd, offset);
    const utcMidnight = new Date(Date.UTC(day.year, day.month - 1, day.day, 12, 0, 0));
    return SunCalc.getMoonTimes(utcMidnight, location.lat, location.lon, true);
  });

  let moonrise: Date | null = null;
  let moonset: Date | null = null;

  for (const mt of candidates) {
    if (!moonrise && isValidDate(mt.rise)) {
      if (isSameCalendarDate(getCalendarDateInZone(mt.rise, location), cd)) {
        moonrise = mt.rise;
      }
    }
    if (!moonset && isValidDate(mt.set)) {
      if (isSameCalendarDate(getCalendarDateInZone(mt.set, location), cd)) {
        moonset = mt.set;
      }
    }
  }

  return { moonrise, moonset };
}

export function computeSingleDayForecast(
  cd: CalendarDate,
  index: number,
  location: LocationInfo
): DayForecast {
  const localNoonUtc = localTimeToUtcDate(cd, 720, location);
  const times = SunCalc.getTimes(localNoonUtc, location.lat, location.lon);

  const sunrise = isValidDate(times.sunrise) ? times.sunrise : null;
  const sunset = isValidDate(times.sunset) ? times.sunset : null;
  const solarNoon = isValidDate(times.solarNoon) ? times.solarNoon : null;
  const nadir = isValidDate(times.nadir) ? times.nadir : null;
  const dawn = isValidDate(times.dawn) ? times.dawn : null;
  const dusk = isValidDate(times.dusk) ? times.dusk : null;
  const nauticalDawn = isValidDate(times.nauticalDawn) ? times.nauticalDawn : null;
  const nauticalDusk = isValidDate(times.nauticalDusk) ? times.nauticalDusk : null;
  const goldenHourEnd = isValidDate(times.goldenHourEnd) ? times.goldenHourEnd : null;
  const goldenHour = isValidDate(times.goldenHour) ? times.goldenHour : null;

  const noonRef = solarNoon ?? localNoonUtc;
  const noonAltDeg = SunCalc.getPosition(noonRef, location.lat, location.lon).altitude * DEG;

  let polarStatus: PolarStatus = 'normal';
  let daylightMinutes = 0;

  if (sunrise && sunset) {
    daylightMinutes = Math.max(0, Math.min(1440, (sunset.getTime() - sunrise.getTime()) / 60_000));
  } else if (noonAltDeg > 0) {
    polarStatus = 'polar-day';
    daylightMinutes = 1440;
  } else {
    polarStatus = 'polar-night';
    daylightMinutes = 0;
  }

  const sunriseAzimuthDeg = sunrise
    ? sunCalcAzimuthToBearingDeg(SunCalc.getPosition(sunrise, location.lat, location.lon).azimuth)
    : null;
  const sunsetAzimuthDeg = sunset
    ? sunCalcAzimuthToBearingDeg(SunCalc.getPosition(sunset, location.lat, location.lon).azimuth)
    : null;

  const { moonrise, moonset } = findLocalMoonTimes(cd, location);
  const moonIllum = SunCalc.getMoonIllumination(localNoonUtc);

  return {
    index,
    calendarDate: cd,
    sunrise,
    sunset,
    solarNoon,
    nadir,
    dawn,
    dusk,
    nauticalDawn,
    nauticalDusk,
    goldenHourEnd,
    goldenHour,
    sunriseAzimuthDeg,
    sunsetAzimuthDeg,
    solarNoonAltitudeDeg: noonAltDeg,
    daylightMinutes,
    daylightDeltaSeconds: null,
    polarStatus,
    moonrise,
    moonset,
    moonFraction: moonIllum.fraction,
    moonPhase: moonIllum.phase,
    moonPhaseName: getMoonPhaseName(moonIllum.phase),
  };
}

export function getForecastWindow(
  startDate: CalendarDate,
  daysCount: number,
  location: LocationInfo
): DayForecast[] {
  const prevDay = computeSingleDayForecast(addDaysToCalendarDate(startDate, -1), -1, location);
  const results: DayForecast[] = [];

  for (let i = 0; i < daysCount; i += 1) {
    const cd = addDaysToCalendarDate(startDate, i);
    const forecast = computeSingleDayForecast(cd, i, location);
    const priorMinutes = i === 0 ? prevDay.daylightMinutes : results[i - 1].daylightMinutes;
    forecast.daylightDeltaSeconds = Math.round((forecast.daylightMinutes - priorMinutes) * 60);
    results.push(forecast);
  }

  return results;
}
