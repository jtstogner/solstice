import { getDefaultLocation, getUtcOffsetMinutes } from '../data/cities';
import { LocationInfo } from '../types/solar';

export const LOCATION_STORAGE_KEY = 'solstice-location';

export type LocationSource = 'gps' | 'ip' | 'timezone';

function isValidCoord(lat: number, lon: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    lat >= -90 &&
    lat <= 90 &&
    lon >= -180 &&
    lon <= 180
  );
}

export function getStoredLocation(): LocationInfo | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(LOCATION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LocationInfo>;
    if (
      typeof parsed.name !== 'string' ||
      !parsed.name.trim() ||
      typeof parsed.lat !== 'number' ||
      typeof parsed.lon !== 'number' ||
      !isValidCoord(parsed.lat, parsed.lon)
    ) {
      return null;
    }
    const timeZone = typeof parsed.timeZone === 'string' && parsed.timeZone ? parsed.timeZone : undefined;
    const utcOffsetMinutes = timeZone
      ? getUtcOffsetMinutes(timeZone)
      : typeof parsed.utcOffsetMinutes === 'number' && Number.isFinite(parsed.utcOffsetMinutes)
        ? parsed.utcOffsetMinutes
        : Math.round(parsed.lon / 15) * 60;

    return {
      name: parsed.name,
      region: typeof parsed.region === 'string' ? parsed.region : undefined,
      lat: parsed.lat,
      lon: parsed.lon,
      timeZone,
      utcOffsetMinutes,
      isCustomPin: Boolean(parsed.isCustomPin),
    };
  } catch {
    return null;
  }
}

export function saveStoredLocation(location: LocationInfo): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LOCATION_STORAGE_KEY, JSON.stringify(location));
  } catch {
    // Ignore storage access restrictions
  }
}

export function parseIpWhoisResponse(data: unknown): LocationInfo | null {
  if (!data || typeof data !== 'object') return null;
  const d = data as Record<string, unknown>;
  if (d.success !== true) return null;
  const lat = Number(d.latitude);
  const lon = Number(d.longitude);
  if (!isValidCoord(lat, lon)) return null;

  const city = typeof d.city === 'string' && d.city.trim() ? d.city.trim() : 'Current Location';
  const regionPart =
    typeof d.region_code === 'string' && d.region_code.trim()
      ? d.region_code.trim()
      : typeof d.region === 'string' && d.region.trim()
        ? d.region.trim()
        : undefined;
  const countryPart =
    typeof d.country_code === 'string' && d.country_code.trim()
      ? d.country_code.trim()
      : typeof d.country === 'string' && d.country.trim()
        ? d.country.trim()
        : undefined;
  const region = [regionPart, countryPart].filter(Boolean).join(', ') || undefined;

  const tzObj = d.timezone;
  const timeZone =
    tzObj && typeof tzObj === 'object' && typeof (tzObj as Record<string, unknown>).id === 'string'
      ? ((tzObj as Record<string, unknown>).id as string)
      : undefined;

  return {
    name: city,
    region,
    lat,
    lon,
    timeZone,
    utcOffsetMinutes: timeZone ? getUtcOffsetMinutes(timeZone) : Math.round(lon / 15) * 60,
    isCustomPin: false,
  };
}

export function parseGeoJsResponse(data: unknown): LocationInfo | null {
  if (!data || typeof data !== 'object') return null;
  const d = data as Record<string, unknown>;
  const lat = typeof d.latitude === 'string' || typeof d.latitude === 'number' ? Number(d.latitude) : NaN;
  const lon =
    typeof d.longitude === 'string' || typeof d.longitude === 'number' ? Number(d.longitude) : NaN;
  if (!isValidCoord(lat, lon)) return null;

  const city = typeof d.city === 'string' && d.city.trim() ? d.city.trim() : 'Current Location';
  const regionPart = typeof d.region === 'string' && d.region.trim() ? d.region.trim() : undefined;
  const countryPart =
    typeof d.country === 'string' && d.country.trim() ? d.country.trim() : undefined;
  const region = [regionPart, countryPart].filter(Boolean).join(', ') || undefined;
  const timeZone =
    typeof d.timezone === 'string' && d.timezone.trim() ? d.timezone.trim() : undefined;

  return {
    name: city,
    region,
    lat,
    lon,
    timeZone,
    utcOffsetMinutes: timeZone ? getUtcOffsetMinutes(timeZone) : Math.round(lon / 15) * 60,
    isCustomPin: false,
  };
}

async function fetchJsonWithTimeout(
  url: string,
  fetchImpl: typeof fetch,
  timeoutMs = 5000
): Promise<unknown> {
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, { signal: controller.signal });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    globalThis.clearTimeout(timer);
  }
}

export async function fetchIpLocation(
  fetchImpl: typeof fetch = globalThis.fetch
): Promise<LocationInfo | null> {
  if (typeof fetchImpl !== 'function') return null;

  const primary = await fetchJsonWithTimeout('https://ipwho.is/', fetchImpl);
  const parsedPrimary = parseIpWhoisResponse(primary);
  if (parsedPrimary) return parsedPrimary;

  const fallback = await fetchJsonWithTimeout('https://get.geojs.io/v1/ip/geo.json', fetchImpl);
  return parseGeoJsResponse(fallback);
}

function getBrowserGeolocation(): Promise<LocationInfo | null> {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const localTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
        resolve({
          name: 'Current Location',
          region: localTz || undefined,
          lat: pos.coords.latitude,
          lon: pos.coords.longitude,
          timeZone: localTz || undefined,
          utcOffsetMinutes: localTz
            ? getUtcOffsetMinutes(localTz)
            : -new Date().getTimezoneOffset(),
          isCustomPin: true,
        });
      },
      () => resolve(null),
      { timeout: 5000, maximumAge: 300_000 }
    );
  });
}

export async function detectCurrentLocation(): Promise<{
  location: LocationInfo;
  source: LocationSource;
}> {
  const gps = await getBrowserGeolocation();
  if (gps) {
    return { location: gps, source: 'gps' };
  }

  const ip = await fetchIpLocation();
  if (ip) {
    return { location: ip, source: 'ip' };
  }

  return { location: getDefaultLocation(), source: 'timezone' };
}
