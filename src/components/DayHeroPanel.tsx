import React, { useMemo } from 'react';
import { Moon, Sparkles, Sun, Sunrise, Sunset } from 'lucide-react';
import { getHorizonCurve } from '../lib/astronomy';
import { ResolvedTheme } from '../lib/theme';
import {
  formatCalendarLabel,
  formatClockTime,
  formatCompassDirection,
  formatDeltaSeconds,
  formatDuration,
  formatMinutesAsClock,
  getMinutesFromMidnight,
} from '../lib/time';
import { CelestialInstant, DayForecast, LocationInfo } from '../types/solar';
import { MoonPhaseIcon } from './MoonPhaseIcon';

interface DayHeroPanelProps {
  location: LocationInfo;
  forecast: DayForecast;
  instant: CelestialInstant;
  selectedDayOffset: number;
  minutesOfDay: number;
  now: Date;
  resolvedTheme: ResolvedTheme;
}

export const DayHeroPanel: React.FC<DayHeroPanelProps> = ({
  location,
  forecast,
  instant,
  selectedDayOffset,
  minutesOfDay,
  now,
  resolvedTheme,
}) => {
  const calLabel = formatCalendarLabel(forecast.calendarDate);

  const horizonSamples = useMemo(
    () => getHorizonCurve(forecast.calendarDate, location, 15),
    [forecast.calendarDate, location]
  );

  // Build SVG path for the 24h local solar altitude arc
  const arcGeometry = useMemo(() => {
    const width = 360;
    const height = 112;
    const padX = 10;
    const padY = 12;
    const plotW = width - padX * 2;
    const plotH = height - padY * 2;
    const minAlt = -70;
    const maxAlt = 85;
    const toX = (m: number) => padX + (m / 1440) * plotW;
    const toY = (alt: number) => {
      const clamped = Math.max(minAlt, Math.min(maxAlt, alt));
      return padY + ((maxAlt - clamped) / (maxAlt - minAlt)) * plotH;
    };

    const horizonY = toY(0);
    const pts = horizonSamples.map((s) => `${toX(s.minutes).toFixed(1)},${toY(s.altitudeDeg).toFixed(1)}`);
    const curvePath = `M ${pts.join(' L ')}`;
    const areaPath = `${curvePath} L ${toX(1440).toFixed(1)},${horizonY.toFixed(1)} L ${toX(0).toFixed(1)},${horizonY.toFixed(1)} Z`;

    const currentX = toX(minutesOfDay);
    const currentY = toY(instant.localSunAltitudeDeg);

    const sunriseMin = forecast.sunrise ? getMinutesFromMidnight(forecast.sunrise, location) : null;
    const sunsetMin = forecast.sunset ? getMinutesFromMidnight(forecast.sunset, location) : null;
    const noonMin = forecast.solarNoon ? getMinutesFromMidnight(forecast.solarNoon, location) : 720;

    return {
      width,
      height,
      padX,
      plotW,
      horizonY,
      curvePath,
      areaPath,
      currentX,
      currentY,
      sunriseX: sunriseMin !== null ? toX(sunriseMin) : null,
      sunsetX: sunsetMin !== null ? toX(sunsetMin) : null,
      noonX: toX(noonMin),
      noonY: toY(forecast.solarNoonAltitudeDeg),
    };
  }, [horizonSamples, minutesOfDay, instant.localSunAltitudeDeg, forecast, location]);

  // Determine live solar status message
  const statusText = useMemo(() => {
    if (forecast.polarStatus === 'polar-day') return '24h Midnight Sun';
    if (forecast.polarStatus === 'polar-night') return '24h Polar Night';

    if (selectedDayOffset === 0) {
      const nowMs = now.getTime();
      if (forecast.sunrise && nowMs < forecast.sunrise.getTime()) {
        const mins = Math.max(1, Math.round((forecast.sunrise.getTime() - nowMs) / 60_000));
        return `Night · Sunrise in ${formatDuration(mins)}`;
      }
      if (forecast.sunset && nowMs < forecast.sunset.getTime()) {
        const mins = Math.max(1, Math.round((forecast.sunset.getTime() - nowMs) / 60_000));
        return `Daylight · Sunset in ${formatDuration(mins)}`;
      }
      return 'After Sunset · Night';
    }
    return selectedDayOffset > 0
      ? `Forecast · +${selectedDayOffset}d`
      : `Past · ${selectedDayOffset}d`;
  }, [forecast, selectedDayOffset, now]);

  const isLight = resolvedTheme === 'light';
  const isDayAtScrubber = instant.localSunAltitudeDeg >= 0;
  const deltaClass =
    forecast.daylightDeltaSeconds === null || forecast.daylightDeltaSeconds === 0
      ? ''
      : forecast.daylightDeltaSeconds > 0
        ? 'delta-positive'
        : 'delta-negative';

  return (
    <section className="panel-card hero-panel" aria-label="Selected day solar and lunar details">
      <div className="hero-top">
        <div>
          <h2 className="hero-location-name">
            {location.name}
            {location.region ? (
              <span style={{ fontWeight: 400, color: 'var(--text-secondary)', fontSize: '0.92rem' }}>
                {' '}
                · {location.region}
              </span>
            ) : null}
          </h2>
          <p className="hero-date-sub">{calLabel.fullDate}</p>
        </div>

        <span className={`status-pill ${isDayAtScrubber ? 'status-pill-day' : 'status-pill-night'}`}>
          {isDayAtScrubber ? <Sun size={13} /> : <Moon size={13} />}
          <span>{statusText}</span>
        </span>
      </div>

      {/* #1 Sunrise & Sunset Hero Cards */}
      <div className="sun-cards-grid">
        <div className="sun-card sun-card-sunrise">
          <div className="sun-card-label">
            <Sunrise size={15} color="#fbbf24" />
            <span>Sunrise</span>
          </div>
          <div className="sun-card-time tabular-nums">
            {forecast.polarStatus === 'normal'
              ? formatClockTime(forecast.sunrise, location)
              : forecast.polarStatus === 'polar-day'
                ? 'Always Up'
                : 'No Rise'}
          </div>
          <div className="sun-card-meta tabular-nums">
            <span>
              {forecast.sunriseAzimuthDeg !== null
                ? `${Math.round(forecast.sunriseAzimuthDeg)}° ${formatCompassDirection(
                    forecast.sunriseAzimuthDeg
                  )}`
                : 'Polar horizon'}
            </span>
            <span>Civil dawn: {formatClockTime(forecast.dawn, location)}</span>
          </div>
        </div>

        <div className="sun-card sun-card-sunset">
          <div className="sun-card-label">
            <Sunset size={15} color="#fb7185" />
            <span>Sunset</span>
          </div>
          <div className="sun-card-time tabular-nums">
            {forecast.polarStatus === 'normal'
              ? formatClockTime(forecast.sunset, location)
              : forecast.polarStatus === 'polar-day'
                ? 'No Set'
                : 'Always Down'}
          </div>
          <div className="sun-card-meta tabular-nums">
            <span>
              {forecast.sunsetAzimuthDeg !== null
                ? `${Math.round(forecast.sunsetAzimuthDeg)}° ${formatCompassDirection(
                    forecast.sunsetAzimuthDeg
                  )}`
                : 'Polar horizon'}
            </span>
            <span>Civil dusk: {formatClockTime(forecast.dusk, location)}</span>
          </div>
        </div>
      </div>

      {/* Local Solar Altitude Arc */}
      <div className="horizon-box">
        <div className="horizon-header">
          <span>24h Solar Elevation Arc</span>
          <span
            className="tabular-nums"
            style={{
              color: isDayAtScrubber ? 'var(--accent-sun-text)' : 'var(--accent-moon-accent)',
              fontWeight: 600,
            }}
          >
            {formatMinutesAsClock(minutesOfDay)} · Alt {instant.localSunAltitudeDeg.toFixed(1)}°
          </span>
        </div>
        <svg
          className="horizon-svg"
          viewBox={`0 0 ${arcGeometry.width} ${arcGeometry.height}`}
          role="img"
          aria-label="24-hour local solar elevation curve"
        >
          <defs>
            <clipPath id="aboveHorizonClip">
              <rect
                x={0}
                y={0}
                width={arcGeometry.width}
                height={arcGeometry.horizonY}
              />
            </clipPath>
            <clipPath id="belowHorizonClip">
              <rect
                x={0}
                y={arcGeometry.horizonY}
                width={arcGeometry.width}
                height={arcGeometry.height - arcGeometry.horizonY}
              />
            </clipPath>
            <linearGradient id="dayArcGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={isLight ? 'rgba(245, 158, 11, 0.45)' : 'rgba(251, 191, 36, 0.42)'} />
              <stop offset="100%" stopColor="rgba(251, 191, 36, 0.05)" />
            </linearGradient>
            <linearGradient id="nightArcGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="rgba(99, 102, 241, 0.08)" />
              <stop offset="100%" stopColor={isLight ? 'rgba(99, 102, 241, 0.22)' : 'rgba(15, 23, 42, 0.65)'} />
            </linearGradient>
          </defs>

          <path d={arcGeometry.areaPath} fill="url(#dayArcGrad)" clipPath="url(#aboveHorizonClip)" />
          <path d={arcGeometry.areaPath} fill="url(#nightArcGrad)" clipPath="url(#belowHorizonClip)" />

          {/* Horizon line */}
          <line
            x1={arcGeometry.padX}
            y1={arcGeometry.horizonY}
            x2={arcGeometry.width - arcGeometry.padX}
            y2={arcGeometry.horizonY}
            stroke={isLight ? 'rgba(15, 23, 42, 0.3)' : 'rgba(148, 163, 184, 0.4)'}
            strokeDasharray="3 3"
            strokeWidth="1"
          />

          {/* Solar path curve */}
          <path
            d={arcGeometry.curvePath}
            fill="none"
            stroke={isLight ? '#d97706' : 'rgba(251, 191, 36, 0.85)'}
            strokeWidth="2"
          />

          {/* Sunrise & Sunset crossing dots */}
          {arcGeometry.sunriseX !== null && (
            <circle cx={arcGeometry.sunriseX} cy={arcGeometry.horizonY} r={3.5} fill="#f59e0b" />
          )}
          {arcGeometry.sunsetX !== null && (
            <circle cx={arcGeometry.sunsetX} cy={arcGeometry.horizonY} r={3.5} fill="#e11d48" />
          )}

          {/* Peak Noon marker */}
          <circle
            cx={arcGeometry.noonX}
            cy={arcGeometry.noonY}
            r={2.5}
            fill={isLight ? '#b45309' : 'rgba(253, 224, 71, 0.7)'}
          />

          {/* Interactive scrubbed time marker */}
          <line
            x1={arcGeometry.currentX}
            y1={6}
            x2={arcGeometry.currentX}
            y2={arcGeometry.height - 6}
            stroke={isLight ? 'rgba(15, 23, 42, 0.2)' : 'rgba(248, 250, 252, 0.25)'}
            strokeWidth="1"
          />
          <circle
            cx={arcGeometry.currentX}
            cy={arcGeometry.currentY}
            r={8}
            fill={isDayAtScrubber ? 'rgba(245, 158, 11, 0.28)' : 'rgba(99, 102, 241, 0.28)'}
          />
          <circle
            cx={arcGeometry.currentX}
            cy={arcGeometry.currentY}
            r={4.2}
            fill={isDayAtScrubber ? '#f59e0b' : '#6366f1'}
            stroke={isLight ? '#ffffff' : '#0b1120'}
            strokeWidth="1.4"
          />
        </svg>
      </div>

      {/* Daylight & Golden Hour Metrics */}
      <div className="metrics-grid">
        <div className="metric-cell">
          <div className="metric-label">Daylight Length</div>
          <div className="metric-value tabular-nums">{formatDuration(forecast.daylightMinutes)}</div>
          <div className={`metric-sub tabular-nums ${deltaClass}`}>
            {formatDeltaSeconds(forecast.daylightDeltaSeconds)} vs prior day
          </div>
        </div>

        <div className="metric-cell">
          <div className="metric-label">Solar Noon</div>
          <div className="metric-value tabular-nums">
            {formatClockTime(forecast.solarNoon, location)}
          </div>
          <div className="metric-sub tabular-nums">
            Peak alt {forecast.solarNoonAltitudeDeg.toFixed(1)}°
          </div>
        </div>

        <div className="metric-cell">
          <div className="metric-label" style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <Sparkles size={11} color="#fbbf24" />
            <span>Morning Golden</span>
          </div>
          <div className="metric-value tabular-nums" style={{ fontSize: '0.86rem' }}>
            {forecast.sunrise && forecast.goldenHourEnd
              ? `${formatClockTime(forecast.sunrise, location)} – ${formatClockTime(
                  forecast.goldenHourEnd,
                  location
                )}`
              : '—'}
          </div>
          <div className="metric-sub tabular-nums">
            Nautical dawn {formatClockTime(forecast.nauticalDawn, location)}
          </div>
        </div>

        <div className="metric-cell">
          <div className="metric-label" style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <Sparkles size={11} color="#fb7185" />
            <span>Evening Golden</span>
          </div>
          <div className="metric-value tabular-nums" style={{ fontSize: '0.86rem' }}>
            {forecast.goldenHour && forecast.sunset
              ? `${formatClockTime(forecast.goldenHour, location)} – ${formatClockTime(
                  forecast.sunset,
                  location
                )}`
              : '—'}
          </div>
          <div className="metric-sub tabular-nums">
            Nautical dusk {formatClockTime(forecast.nauticalDusk, location)}
          </div>
        </div>
      </div>

      {/* Lunar Cycle Card */}
      <div className="lunar-card">
        <MoonPhaseIcon
          phase={instant.moonPhase}
          size={46}
          title={`${instant.moonPhaseName} (${Math.round(instant.moonFraction * 100)}%)`}
        />
        <div className="lunar-details">
          <div className="lunar-title-row">
            <span className="lunar-phase-name">{instant.moonPhaseName}</span>
            <span className="lunar-illum tabular-nums">
              {Math.round(instant.moonFraction * 100)}% illuminated
            </span>
          </div>
          <div className="lunar-times-row tabular-nums">
            <span>Moonrise: {formatClockTime(forecast.moonrise, location)}</span>
            <span>Moonset: {formatClockTime(forecast.moonset, location)}</span>
          </div>
          <div className="lunar-times-row tabular-nums" style={{ marginTop: 3 }}>
            <span>
              Local Moon Alt: {instant.localMoonAltitudeDeg.toFixed(1)}° (
              {formatCompassDirection(instant.localMoonAzimuthDeg)})
            </span>
          </div>
        </div>
      </div>
    </section>
  );
};
