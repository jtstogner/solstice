import { LocationInfo } from '../types/solar';

export interface CityPreset {
  name: string;
  region: string;
  lat: number;
  lon: number;
  timeZone: string;
}

export const CITY_PRESETS: CityPreset[] = [
  { name: 'Chicago', region: 'IL, USA', lat: 41.8781, lon: -87.6298, timeZone: 'America/Chicago' },
  { name: 'New York', region: 'NY, USA', lat: 40.7128, lon: -74.006, timeZone: 'America/New_York' },
  { name: 'Denver', region: 'CO, USA', lat: 39.7392, lon: -104.9903, timeZone: 'America/Denver' },
  { name: 'San Francisco', region: 'CA, USA', lat: 37.7749, lon: -122.4194, timeZone: 'America/Los_Angeles' },
  { name: 'Anchorage', region: 'AK, USA', lat: 61.2181, lon: -149.9003, timeZone: 'America/Anchorage' },
  { name: 'Honolulu', region: 'HI, USA', lat: 21.3069, lon: -157.8583, timeZone: 'Pacific/Honolulu' },
  { name: 'London', region: 'United Kingdom', lat: 51.5072, lon: -0.1276, timeZone: 'Europe/London' },
  { name: 'Paris', region: 'France', lat: 48.8566, lon: 2.3522, timeZone: 'Europe/Paris' },
  { name: 'Reykjavik', region: 'Iceland', lat: 64.1466, lon: -21.9426, timeZone: 'Atlantic/Reykjavik' },
  { name: 'Cairo', region: 'Egypt', lat: 30.0444, lon: 31.2357, timeZone: 'Africa/Cairo' },
  { name: 'Cape Town', region: 'South Africa', lat: -33.9249, lon: 18.4241, timeZone: 'Africa/Johannesburg' },
  { name: 'Tokyo', region: 'Japan', lat: 35.6762, lon: 139.6503, timeZone: 'Asia/Tokyo' },
  { name: 'Sydney', region: 'Australia', lat: -33.8688, lon: 151.2093, timeZone: 'Australia/Sydney' },
  { name: 'São Paulo', region: 'Brazil', lat: -23.5505, lon: -46.6333, timeZone: 'America/Sao_Paulo' },
];

export function getUtcOffsetMinutes(timeZone: string, date: Date = new Date()): number {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      timeZoneName: 'shortOffset',
    }).formatToParts(date);
    const tzPart = parts.find((p) => p.type === 'timeZoneName')?.value ?? 'GMT';
    if (tzPart === 'GMT' || tzPart === 'UTC') return 0;
    const match = tzPart.match(/^(?:GMT|UTC)([+-])(\d{1,2})(?::?(\d{2}))?$/);
    if (!match) return 0;
    const sign = match[1] === '-' ? -1 : 1;
    const hours = Number.parseInt(match[2], 10);
    const mins = match[3] ? Number.parseInt(match[3], 10) : 0;
    return sign * (hours * 60 + mins);
  } catch {
    return 0;
  }
}

export function presetToLocation(preset: CityPreset, date: Date = new Date()): LocationInfo {
  return {
    name: preset.name,
    region: preset.region,
    lat: preset.lat,
    lon: preset.lon,
    timeZone: preset.timeZone,
    utcOffsetMinutes: getUtcOffsetMinutes(preset.timeZone, date),
    isCustomPin: false,
  };
}

export function getDefaultLocation(now: Date = new Date()): LocationInfo {
  try {
    const localTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const exactMatch = CITY_PRESETS.find((c) => c.timeZone === localTz);
    if (exactMatch) {
      return presetToLocation(exactMatch, now);
    }
    const regionPrefix = localTz.split('/')[0];
    const regionMatch = CITY_PRESETS.find((c) => c.timeZone.startsWith(`${regionPrefix}/`));
    if (regionMatch) {
      return presetToLocation(regionMatch, now);
    }
  } catch {
    // Fall back to Chicago
  }
  return presetToLocation(CITY_PRESETS[0], now);
}

export function estimateOffsetMinutesFromLon(lon: number): number {
  return Math.round(lon / 15) * 60;
}
