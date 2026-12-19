import { geoCircle, geoContains } from 'd3-geo';
import { describe, expect, it } from 'vitest';
import { CITY_PRESETS, presetToLocation } from '../../data/cities';
import {
  computeSingleDayForecast,
  getForecastWindow,
  getSublunarPoint,
  getSubsolarPoint,
  normalizeLon,
  splitTrackAtAntimeridian,
} from '../astronomy';
import {
  diffCalendarDays,
  formatCalendarLabel,
  formatClockTime,
  formatDateRange,
  formatHourTick,
  formatMinutesAsClock,
  getCalendarDateInZone,
  getFractionalMinutesFromMidnight,
  isSameCalendarDate,
  parseIsoDateString,
  toIsoDateString,
} from '../time';

describe('astronomy engine', () => {
  it('computes accurate subsolar declination and longitude at equinox and December 1', () => {
    // Near March equinox (March 20, 2026 12:00 UTC)
    const equinox = new Date('2026-03-20T12:00:00Z');
    const eqSubsolar = getSubsolarPoint(equinox);
    expect(Math.abs(eqSubsolar.lat)).toBeLessThan(1.0);
    expect(Math.abs(eqSubsolar.lon)).toBeLessThan(5.0);

    // December 1, 2026 12:00 UTC -> southern hemisphere declination around -21.8°
    const dec1 = new Date('2026-12-01T12:00:00Z');
    const decSubsolar = getSubsolarPoint(dec1);
    expect(decSubsolar.lat).toBeGreaterThan(-23.5);
    expect(decSubsolar.lat).toBeLessThan(-20.0);
    expect(Math.abs(decSubsolar.lon)).toBeLessThan(5.0);
  });

  it('computes bounded sublunar coordinates', () => {
    const date = new Date('2026-12-01T18:00:00Z');
    const sublunar = getSublunarPoint(date);
    expect(sublunar.lat).toBeGreaterThanOrEqual(-30);
    expect(sublunar.lat).toBeLessThanOrEqual(30);
    expect(sublunar.lon).toBeGreaterThanOrEqual(-180);
    expect(sublunar.lon).toBeLessThanOrEqual(180);
  });

  it('computes accurate local-day sunrise < solarNoon < sunset across diverse timezones', () => {
    const targetDate = { year: 2026, month: 12, day: 1 };
    const names = ['Chicago', 'Tokyo', 'Sydney', 'London'];

    for (const name of names) {
      const preset = CITY_PRESETS.find((c) => c.name === name);
      expect(preset).toBeDefined();
      const loc = presetToLocation(preset!, new Date('2026-12-01T12:00:00Z'));
      const forecast = computeSingleDayForecast(targetDate, 0, loc);

      expect(forecast.polarStatus).toBe('normal');
      expect(forecast.sunrise).not.toBeNull();
      expect(forecast.solarNoon).not.toBeNull();
      expect(forecast.sunset).not.toBeNull();

      expect(forecast.sunrise!.getTime()).toBeLessThan(forecast.solarNoon!.getTime());
      expect(forecast.solarNoon!.getTime()).toBeLessThan(forecast.sunset!.getTime());

      expect(isSameCalendarDate(getCalendarDateInZone(forecast.sunrise!, loc), targetDate)).toBe(true);
      expect(isSameCalendarDate(getCalendarDateInZone(forecast.sunset!, loc), targetDate)).toBe(true);
    }
  });

  it('generates an 8-day forecast window (Today + 7 days) with monotonic dates and daylight deltas', () => {
    const chicago = presetToLocation(CITY_PRESETS[0], new Date('2026-12-01T12:00:00Z'));
    const start = { year: 2026, month: 12, day: 1 };
    const window = getForecastWindow(start, 8, chicago);

    expect(window).toHaveLength(8);
    expect(window[0].index).toBe(0);
    expect(window[7].index).toBe(7);
    expect(window[7].calendarDate).toEqual({ year: 2026, month: 12, day: 8 });

    // In early December in the northern hemisphere, daylight is decreasing day over day
    for (const day of window) {
      expect(day.daylightDeltaSeconds).not.toBeNull();
      expect(day.daylightDeltaSeconds!).toBeLessThan(0);
    }
  });

  it('detects polar night and polar day in Svalbard', () => {
    const svalbard = {
      name: 'Longyearbyen',
      lat: 78.2232,
      lon: 15.6267,
      timeZone: 'Arctic/Longyearbyen',
      utcOffsetMinutes: 60,
    };

    const winter = computeSingleDayForecast({ year: 2026, month: 12, day: 1 }, 0, svalbard);
    expect(winter.polarStatus).toBe('polar-night');
    expect(winter.daylightMinutes).toBe(0);
    expect(winter.sunrise).toBeNull();
    expect(winter.sunset).toBeNull();

    const summer = computeSingleDayForecast({ year: 2026, month: 6, day: 21 }, 0, svalbard);
    expect(summer.polarStatus).toBe('polar-day');
    expect(summer.daylightMinutes).toBe(1440);
    expect(summer.sunrise).toBeNull();
    expect(summer.sunset).toBeNull();
  });

  it('splits tracks cleanly when crossing the antimeridian', () => {
    const segments = splitTrackAtAntimeridian([
      { lat: 10, lon: 170 },
      { lat: 10, lon: 178 },
      { lat: 10, lon: -176 },
      { lat: 10, lon: -168 },
    ]);

    expect(segments).toHaveLength(2);
    expect(segments[0]).toHaveLength(2);
    expect(segments[1]).toHaveLength(2);
  });

  it('places the night terminator polygon over the antisolar hemisphere', () => {
    for (const iso of ['2026-03-20T12:00:00Z', '2026-12-01T18:00:00Z']) {
      const subsolar = getSubsolarPoint(new Date(iso));
      const antiLon = normalizeLon(subsolar.lon + 180);
      const antiLat = -subsolar.lat;
      const nightHemisphere = geoCircle().center([antiLon, antiLat]).radius(90)();

      expect(geoContains(nightHemisphere, [antiLon, antiLat])).toBe(true);
      expect(geoContains(nightHemisphere, [subsolar.lon, subsolar.lat])).toBe(false);
    }
  });

  it('handles arbitrary calendar date formatting, parsing, and signed day differences', () => {
    const dec1 = { year: 2026, month: 12, day: 1 };
    const leap = parseIsoDateString('2024-02-29');
    expect(leap).toEqual({ year: 2024, month: 2, day: 29 });
    expect(toIsoDateString(leap!)).toBe('2024-02-29');

    expect(parseIsoDateString('2026-02-30')).toBeNull();
    expect(parseIsoDateString('not-a-date')).toBeNull();

    expect(diffCalendarDays(dec1, { year: 2026, month: 12, day: 15 })).toBe(14);
    expect(diffCalendarDays(dec1, { year: 2026, month: 11, day: 21 })).toBe(-10);
    expect(diffCalendarDays({ year: 2024, month: 2, day: 28 }, { year: 2024, month: 3, day: 1 })).toBe(2);
  });

  it('computes forecast windows for arbitrary future and past dates including leap days', () => {
    const chicago = presetToLocation(CITY_PRESETS[0], new Date('2026-12-01T12:00:00Z'));

    const futureWindow = getForecastWindow({ year: 2027, month: 6, day: 21 }, 8, chicago);
    expect(futureWindow).toHaveLength(8);
    expect(futureWindow[0].polarStatus).toBe('normal');
    expect(futureWindow[0].daylightMinutes).toBeGreaterThan(900);

    const leapWindow = getForecastWindow({ year: 2024, month: 2, day: 27 }, 5, chicago);
    expect(leapWindow[2].calendarDate).toEqual({ year: 2024, month: 2, day: 29 });
    expect(leapWindow[3].calendarDate).toEqual({ year: 2024, month: 3, day: 1 });
  });

  it('computes fractional minutes from midnight including seconds for live tracking', () => {
    const chicago = presetToLocation(CITY_PRESETS[0], new Date('2026-12-01T12:00:00Z'));
    // 2026-12-01T18:30:30Z -> 12:30:30 PM CST (UTC-6) = 750.5 minutes
    const sample = new Date('2026-12-01T18:30:30Z');
    expect(getFractionalMinutesFromMidnight(sample, chicago)).toBeCloseTo(750.5, 4);

    // Fixed UTC+2 offset pin: 2026-12-01T18:30:15Z -> 20:30:15 = 1230.25 minutes
    const fixedPin = {
      name: 'Pin',
      lat: 0,
      lon: 30,
      utcOffsetMinutes: 120,
    };
    expect(
      getFractionalMinutesFromMidnight(new Date('2026-12-01T18:30:15Z'), fixedPin)
    ).toBeCloseTo(1230.25, 4);
  });

  it('formats times, hour ticks, calendar labels, and date ranges according to locale', () => {
    const chicago = presetToLocation(CITY_PRESETS[0], new Date('2026-12-01T12:00:00Z'));
    // 2026-12-01T20:05:09Z -> 14:05:09 CST (2:05:09 PM)
    const sample = new Date('2026-12-01T20:05:09Z');

    expect(formatClockTime(sample, chicago, false, 'en-US')).toMatch(/2:05\s?PM/i);
    expect(formatClockTime(sample, chicago, true, 'en-GB')).toBe('14:05:09');

    // Fixed-offset map pin (UTC+2 -> 22:05)
    const fixedPin = { name: 'Pin', lat: 0, lon: 30, utcOffsetMinutes: 120 };
    expect(formatClockTime(sample, fixedPin, false, 'en-US')).toMatch(/10:05\s?PM/i);
    expect(formatClockTime(sample, fixedPin, false, 'de-DE')).toBe('22:05');

    // Minutes as clock & hour ticks
    expect(formatMinutesAsClock(845, 'en-US')).toMatch(/2:05\s?PM/i);
    expect(formatMinutesAsClock(845, 'en-GB')).toBe('14:05');
    expect(formatHourTick(18, 'en-US')).toMatch(/6\s?PM/i);
    expect(formatHourTick(18, 'en-GB')).toBe('18:00');

    // Localized calendar labels & date range
    const dec1 = { year: 2026, month: 12, day: 1 };
    const dec8 = { year: 2026, month: 12, day: 8 };
    const usLabel = formatCalendarLabel(dec1, 'en-US');
    const deLabel = formatCalendarLabel(dec1, 'de-DE');
    expect(usLabel.fullDate).toContain('December');
    expect(deLabel.fullDate).toContain('Dezember');
    expect(formatDateRange(dec1, dec8, 'en-US')).toContain('2026');
    expect(formatDateRange(dec1, dec8, 'de-DE')).toContain('Dez');
  });
});
