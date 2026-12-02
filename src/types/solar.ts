export interface LocationInfo {
  name: string;
  region?: string;
  lat: number;
  lon: number;
  timeZone?: string;
  utcOffsetMinutes: number;
  isCustomPin?: boolean;
}

export interface CalendarDate {
  year: number;
  month: number; // 1-12
  day: number; // 1-31
}

export type PolarStatus = 'normal' | 'polar-day' | 'polar-night';

export interface DayForecast {
  index: number; // 0 = Today, 1..7 = Next 7 days
  calendarDate: CalendarDate;
  sunrise: Date | null;
  sunset: Date | null;
  solarNoon: Date | null;
  nadir: Date | null;
  dawn: Date | null;
  dusk: Date | null;
  nauticalDawn: Date | null;
  nauticalDusk: Date | null;
  goldenHourEnd: Date | null;
  goldenHour: Date | null;
  sunriseAzimuthDeg: number | null;
  sunsetAzimuthDeg: number | null;
  solarNoonAltitudeDeg: number;
  daylightMinutes: number;
  daylightDeltaSeconds: number | null;
  polarStatus: PolarStatus;
  moonrise: Date | null;
  moonset: Date | null;
  moonFraction: number;
  moonPhase: number;
  moonPhaseName: string;
}

export interface GeoPoint {
  lat: number;
  lon: number;
}

export interface CelestialInstant {
  timestamp: Date;
  subsolar: GeoPoint;
  sublunar: GeoPoint;
  localSunAltitudeDeg: number;
  localSunAzimuthDeg: number;
  localMoonAltitudeDeg: number;
  localMoonAzimuthDeg: number;
  moonFraction: number;
  moonPhase: number;
  moonPhaseName: string;
  moonAngle: number;
}

export interface HorizonSample {
  minutes: number;
  altitudeDeg: number;
}
