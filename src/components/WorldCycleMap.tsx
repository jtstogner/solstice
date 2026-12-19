import React, { useMemo, useRef, useState } from 'react';
import { geoCircle, geoEquirectangular, geoGraticule, geoPath } from 'd3-geo';
import { Eye, FastForward, Grid, Pause, Play, RotateCcw, Route } from 'lucide-react';
import { feature } from 'topojson-client';
import type { Topology } from 'topojson-specification';
import countriesAtlas from 'world-atlas/countries-110m.json';
import type { PlayMode } from '../App';
import { getDailyGroundTracks, normalizeLon } from '../lib/astronomy';
import { ResolvedTheme } from '../lib/theme';
import {
  formatClockTime,
  formatHourTick,
  formatLatLon,
  formatMinutesAsClock,
  getMinutesFromMidnight,
} from '../lib/time';
import { CelestialInstant, DayForecast, GeoPoint, LocationInfo } from '../types/solar';
import { MoonPhaseIcon } from './MoonPhaseIcon';

const MAP_WIDTH = 960;
const MAP_HEIGHT = 480;

const MAP_PALETTE = {
  dark: {
    oceanTop: '#0b1b34',
    oceanMid: '#0f2547',
    oceanBot: '#0a182e',
    landFill: '#1f344d',
    landStroke: 'rgba(148, 163, 184, 0.24)',
    gridStroke: 'rgba(148, 163, 184, 0.1)',
    equatorStroke: 'rgba(56, 189, 248, 0.24)',
    tropicStroke: 'rgba(251, 191, 36, 0.16)',
    civilFill: 'rgba(2, 6, 23, 0.30)',
    civilSolidFill: 'rgba(2, 6, 23, 0.62)',
    nauticalFill: 'rgba(2, 6, 23, 0.25)',
    astroFill: 'rgba(2, 6, 23, 0.22)',
    deepNightFill: 'rgba(2, 6, 23, 0.20)',
    terminatorEdge: 'rgba(251, 191, 36, 0.55)',
    sunTrack: 'rgba(251, 191, 36, 0.48)',
    moonTrack: 'rgba(165, 180, 252, 0.45)',
    sunLabel: '#fde68a',
    moonLabel: '#c7d2fe',
    labelShadow: '0 1px 3px rgba(0,0,0,0.9)',
    pinColor: '#38bdf8',
    pinDotStroke: '#081326',
    pinBg: 'rgba(8, 13, 27, 0.85)',
    pinBorder: 'rgba(56, 189, 248, 0.55)',
    pinText: '#e0f2fe',
  },
  light: {
    oceanTop: '#bae6fd',
    oceanMid: '#cce9fd',
    oceanBot: '#b3defc',
    landFill: '#e7efe4',
    landStroke: 'rgba(15, 23, 42, 0.22)',
    gridStroke: 'rgba(15, 23, 42, 0.08)',
    equatorStroke: 'rgba(2, 132, 199, 0.36)',
    tropicStroke: 'rgba(217, 119, 6, 0.28)',
    civilFill: 'rgba(15, 23, 42, 0.24)',
    civilSolidFill: 'rgba(15, 23, 42, 0.50)',
    nauticalFill: 'rgba(15, 23, 42, 0.18)',
    astroFill: 'rgba(15, 23, 42, 0.16)',
    deepNightFill: 'rgba(15, 23, 42, 0.16)',
    terminatorEdge: 'rgba(217, 119, 6, 0.72)',
    sunTrack: 'rgba(217, 119, 6, 0.65)',
    moonTrack: 'rgba(67, 56, 202, 0.58)',
    sunLabel: '#92400e',
    moonLabel: '#e0e7ff',
    labelShadow: '0 1px 3px rgba(255,255,255,0.85)',
    pinColor: '#0284c7',
    pinDotStroke: '#ffffff',
    pinBg: 'rgba(255, 255, 255, 0.92)',
    pinBorder: 'rgba(2, 132, 199, 0.65)',
    pinText: '#0f172a',
  },
} as const;

interface WorldCycleMapProps {
  location: LocationInfo;
  forecast: DayForecast;
  instant: CelestialInstant;
  minutesOfDay: number;
  playMode: PlayMode;
  isLive: boolean;
  playbackSpeed: 1 | 4 | 12;
  resolvedTheme: ResolvedTheme;
  onScrubMinutes: (minutes: number) => void;
  onTogglePlayHours: () => void;
  onTogglePlayDays: () => void;
  onCycleSpeed: () => void;
  onResetNow: () => void;
  onPinLocation: (lat: number, lon: number) => void;
}

const projection = geoEquirectangular().fitSize([MAP_WIDTH, MAP_HEIGHT], { type: 'Sphere' });
const pathGen = geoPath(projection);
const graticuleGen = geoGraticule().step([30, 30]);

const worldGeo = (() => {
  const topo = countriesAtlas as unknown as Topology;
  const countriesObj = topo.objects.countries;
  return feature(topo, countriesObj);
})();

const spherePath = pathGen({ type: 'Sphere' }) ?? '';
const graticulePath = pathGen(graticuleGen()) ?? '';

const SCRUBBER_HOUR_TICKS = [0, 6, 12, 18, 0].map((h) => formatHourTick(h));

function buildParallelPath(lat: number): string {
  const coords: [number, number][] = [];
  for (let lon = -180; lon <= 180; lon += 4) {
    coords.push([lon, lat]);
  }
  return (
    pathGen({
      type: 'LineString',
      coordinates: coords,
    }) ?? ''
  );
}

const equatorPath = buildParallelPath(0);
const tropicNorthPath = buildParallelPath(23.4397);
const tropicSouthPath = buildParallelPath(-23.4397);

function segmentToSvgPoints(segment: GeoPoint[]): string {
  return segment
    .map((pt) => {
      const projected = projection([pt.lon, pt.lat]);
      return projected ? `${projected[0].toFixed(1)},${projected[1].toFixed(1)}` : null;
    })
    .filter((v): v is string => v !== null)
    .join(' ');
}

export const WorldCycleMap: React.FC<WorldCycleMapProps> = ({
  location,
  forecast,
  instant,
  minutesOfDay,
  playMode,
  isLive,
  playbackSpeed,
  resolvedTheme,
  onScrubMinutes,
  onTogglePlayHours,
  onTogglePlayDays,
  onCycleSpeed,
  onResetNow,
  onPinLocation,
}) => {
  const svgRef = useRef<SVGSVGElement>(null);
  const [showTracks, setShowTracks] = useState(true);
  const [showGrid, setShowGrid] = useState(true);
  const [showTwilight, setShowTwilight] = useState(true);
  const palette = MAP_PALETTE[resolvedTheme];

  const countriesPaths = useMemo(() => {
    if (worldGeo.type === 'FeatureCollection') {
      return worldGeo.features.map((f, idx) => ({
        key: String(f.id ?? idx),
        d: pathGen(f) ?? '',
      }));
    }
    return [{ key: 'world', d: pathGen(worldGeo) ?? '' }];
  }, []);

  const groundTracks = useMemo(
    () => getDailyGroundTracks(forecast.calendarDate, location, 20),
    [forecast.calendarDate, location]
  );

  const sunTrackPolylines = useMemo(
    () => groundTracks.sunSegments.map(segmentToSvgPoints).filter(Boolean),
    [groundTracks.sunSegments]
  );
  const moonTrackPolylines = useMemo(
    () => groundTracks.moonSegments.map(segmentToSvgPoints).filter(Boolean),
    [groundTracks.moonSegments]
  );

  // Compute exact spherical night and twilight terminator polygons centered on the antisolar point
  const terminatorPaths = useMemo(() => {
    const antiLon = normalizeLon(instant.subsolar.lon + 180);
    const antiLat = -instant.subsolar.lat;
    const makeCap = (radiusDeg: number) =>
      pathGen(geoCircle().center([antiLon, antiLat]).radius(radiusDeg)()) ?? '';

    return {
      civil: makeCap(90),
      nautical: makeCap(84),
      astronomical: makeCap(78),
      deepNight: makeCap(72),
    };
  }, [instant.subsolar.lat, instant.subsolar.lon]);

  const sunXY = projection([instant.subsolar.lon, instant.subsolar.lat]) ?? [480, 240];
  const moonXY = projection([instant.sublunar.lon, instant.sublunar.lat]) ?? [480, 240];
  const pinXY = projection([location.lon, location.lat]) ?? [480, 240];

  const pinLabelText =
    location.name.length > 19 ? `${location.name.slice(0, 18)}…` : location.name;
  const pinLabelWidth = Math.min(148, Math.max(48, pinLabelText.length * 6.8 + 14));
  const flipPinLabelLeft = pinXY[0] > MAP_WIDTH - pinLabelWidth - 16;
  const pinLabelRectX = flipPinLabelLeft ? -(pinLabelWidth + 8) : 8;
  const pinLabelTextX = flipPinLabelLeft ? -(pinLabelWidth + 2) : 14;

  const handleMapClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const x = ((e.clientX - rect.left) / rect.width) * MAP_WIDTH;
    const y = ((e.clientY - rect.top) / rect.height) * MAP_HEIGHT;
    const inverted = projection.invert?.([x, y]);
    if (!inverted) return;
    const [lon, lat] = inverted;
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
    const clampedLat = Math.max(-85, Math.min(85, lat));
    const clampedLon = normalizeLon(lon);
    onPinLocation(clampedLat, clampedLon);
  };

  const sunrisePct =
    forecast.sunrise !== null ? (getMinutesFromMidnight(forecast.sunrise, location) / 1440) * 100 : null;
  const sunsetPct =
    forecast.sunset !== null ? (getMinutesFromMidnight(forecast.sunset, location) / 1440) * 100 : null;

  return (
    <section className="panel-card map-panel" aria-label="Global solar and lunar cycle map">
      <div className="map-toolbar">
        <div className="map-title-group">
          <h2>Global Solar &amp; Lunar Cycle Map</h2>
          <p>Daylight terminator, subsolar &amp; sublunar zeniths — click anywhere on Earth to pin</p>
        </div>

        <div className="map-toggles">
          <button
            type="button"
            className={`toggle-chip ${showTracks ? 'active' : ''}`}
            onClick={() => setShowTracks((v) => !v)}
            aria-pressed={showTracks}
          >
            <Route size={13} />
            <span>24h Tracks</span>
          </button>
          <button
            type="button"
            className={`toggle-chip ${showTwilight ? 'active' : ''}`}
            onClick={() => setShowTwilight((v) => !v)}
            aria-pressed={showTwilight}
          >
            <Eye size={13} />
            <span>Twilight Bands</span>
          </button>
          <button
            type="button"
            className={`toggle-chip ${showGrid ? 'active' : ''}`}
            onClick={() => setShowGrid((v) => !v)}
            aria-pressed={showGrid}
          >
            <Grid size={13} />
            <span>Grid</span>
          </button>
        </div>
      </div>

      <div className="map-viewport">
        <svg
          ref={svgRef}
          className="world-svg"
          viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`}
          onClick={handleMapClick}
          role="img"
          aria-label="Interactive world map showing sunlight, night terminator, sun zenith, moon zenith, and selected location"
        >
          <defs>
            <clipPath id="earthSphereClip">
              <path d={spherePath} />
            </clipPath>
            <linearGradient id="oceanGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={palette.oceanTop} />
              <stop offset="50%" stopColor={palette.oceanMid} />
              <stop offset="100%" stopColor={palette.oceanBot} />
            </linearGradient>
            <radialGradient id="sunGlow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="rgba(253, 224, 71, 0.95)" />
              <stop offset="35%" stopColor="rgba(245, 158, 11, 0.45)" />
              <stop offset="100%" stopColor="rgba(245, 158, 11, 0)" />
            </radialGradient>
            <radialGradient id="moonGlow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="rgba(199, 210, 254, 0.65)" />
              <stop offset="50%" stopColor="rgba(129, 140, 248, 0.22)" />
              <stop offset="100%" stopColor="rgba(129, 140, 248, 0)" />
            </radialGradient>
          </defs>

          <g clipPath="url(#earthSphereClip)">
            {/* Ocean */}
            <path d={spherePath} fill="url(#oceanGrad)" />

            {/* Landmasses */}
            <g>
              {countriesPaths.map((c) => (
                <path
                  key={c.key}
                  d={c.d}
                  fill={palette.landFill}
                  stroke={palette.landStroke}
                  strokeWidth={0.6}
                />
              ))}
            </g>

            {/* Graticule & Tropics */}
            {showGrid && (
              <g pointerEvents="none">
                <path
                  d={graticulePath}
                  fill="none"
                  stroke={palette.gridStroke}
                  strokeWidth={0.6}
                />
                <path
                  d={equatorPath}
                  fill="none"
                  stroke={palette.equatorStroke}
                  strokeWidth={0.9}
                  strokeDasharray="4 4"
                />
                <path
                  d={tropicNorthPath}
                  fill="none"
                  stroke={palette.tropicStroke}
                  strokeWidth={0.75}
                  strokeDasharray="3 5"
                />
                <path
                  d={tropicSouthPath}
                  fill="none"
                  stroke={palette.tropicStroke}
                  strokeWidth={0.75}
                  strokeDasharray="3 5"
                />
              </g>
            )}

            {/* Day / Twilight / Night Terminator Layers */}
            <g pointerEvents="none">
              <path
                d={terminatorPaths.civil}
                fill={showTwilight ? palette.civilFill : palette.civilSolidFill}
              />
              {showTwilight && (
                <>
                  <path d={terminatorPaths.nautical} fill={palette.nauticalFill} />
                  <path d={terminatorPaths.astronomical} fill={palette.astroFill} />
                  <path d={terminatorPaths.deepNight} fill={palette.deepNightFill} />
                </>
              )}
              <path
                d={terminatorPaths.civil}
                fill="none"
                stroke={palette.terminatorEdge}
                strokeWidth={1.3}
              />
            </g>

            {/* 24h Ground Tracks */}
            {showTracks && (
              <g pointerEvents="none">
                {sunTrackPolylines.map((pts, idx) => (
                  <polyline
                    key={`sun-track-${idx}`}
                    points={pts}
                    fill="none"
                    stroke={palette.sunTrack}
                    strokeWidth={1.5}
                    strokeDasharray="4 4"
                  />
                ))}
                {moonTrackPolylines.map((pts, idx) => (
                  <polyline
                    key={`moon-track-${idx}`}
                    points={pts}
                    fill="none"
                    stroke={palette.moonTrack}
                    strokeWidth={1.3}
                    strokeDasharray="2 4"
                  />
                ))}
              </g>
            )}

            {/* Subsolar Marker */}
            <g pointerEvents="none" transform={`translate(${sunXY[0]}, ${sunXY[1]})`}>
              <circle r={24} fill="url(#sunGlow)" />
              <circle r={7} fill="#fbbf24" stroke="#fef08a" strokeWidth={1.6} />
              <text
                y={-13}
                textAnchor="middle"
                fill={palette.sunLabel}
                fontSize={10}
                fontWeight={600}
                style={{ textShadow: palette.labelShadow }}
              >
                SUN
              </text>
            </g>

            {/* Sublunar Marker */}
            <g pointerEvents="none" transform={`translate(${moonXY[0]}, ${moonXY[1]})`}>
              <circle r={21} fill="url(#moonGlow)" />
              <MoonPhaseIcon phase={instant.moonPhase} size={20} x={-10} y={-10} />
              <text
                y={-13}
                textAnchor="middle"
                fill={palette.moonLabel}
                fontSize={10}
                fontWeight={600}
                style={{ textShadow: '0 1px 3px rgba(0,0,0,0.85)' }}
              >
                MOON
              </text>
            </g>

            {/* Selected Location Pin */}
            <g pointerEvents="none" transform={`translate(${pinXY[0]}, ${pinXY[1]})`}>
              <circle
                r={10}
                fill="none"
                stroke={palette.pinColor}
                strokeWidth={1.6}
                className="pin-pulse"
              />
              <circle r={5} fill={palette.pinColor} stroke={palette.pinDotStroke} strokeWidth={1.8} />
              <rect
                x={pinLabelRectX}
                y={-11}
                width={pinLabelWidth}
                height={18}
                rx={5}
                fill={palette.pinBg}
                stroke={palette.pinBorder}
                strokeWidth={0.8}
              />
              <text x={pinLabelTextX} y={1} fill={palette.pinText} fontSize={10.5} fontWeight={600}>
                {pinLabelText}
              </text>
            </g>
          </g>
        </svg>
      </div>

      {/* Telemetry Readouts */}
      <div className="map-telemetry-bar tabular-nums">
        <div className="telemetry-pills">
          <span className="telemetry-pill">
            <span className="dot-sun" />
            <span>Sun Zenith: {formatLatLon(instant.subsolar.lat, instant.subsolar.lon)}</span>
          </span>
          <span className="telemetry-pill">
            <span className="dot-moon" />
            <span>
              Moon Zenith: {formatLatLon(instant.sublunar.lat, instant.sublunar.lon)} ·{' '}
              {Math.round(instant.moonFraction * 100)}%
            </span>
          </span>
          <span className="telemetry-pill">
            <span className="dot-pin" />
            <span>Observer: {location.name}</span>
          </span>
        </div>
      </div>

      {/* 24-Hour Time Scrubber & Infinite Cycle Playback Controls */}
      <div className="scrubber-bar">
        <div className="scrubber-controls">
          <button
            type="button"
            className={`btn ${playMode === 'hours' ? 'btn-amber' : ''}`}
            onClick={onTogglePlayHours}
            aria-label={playMode === 'hours' ? 'Pause 24-hour cycle' : 'Play 24-hour cycle'}
            title="Continuously animate hours across days"
          >
            {playMode === 'hours' ? <Pause size={15} /> : <Play size={15} />}
            <span>{playMode === 'hours' ? 'Pause 24h' : 'Play 24h'}</span>
          </button>

          <button
            type="button"
            className={`btn ${playMode === 'days' ? 'btn-amber' : ''}`}
            onClick={onTogglePlayDays}
            aria-label={playMode === 'days' ? 'Stop cycling days' : 'Cycle days infinitely'}
            title="Cycle continuously across calendar days"
          >
            {playMode === 'days' ? <Pause size={15} /> : <FastForward size={15} />}
            <span>{playMode === 'days' ? 'Stop Days' : 'Cycle Days'}</span>
          </button>

          <button
            type="button"
            className="btn tabular-nums"
            onClick={onCycleSpeed}
            title="Cycle animation speed"
          >
            {playbackSpeed}x
          </button>

          <button
            type="button"
            className="btn"
            onClick={onResetNow}
            disabled={isLive && playMode === 'off'}
            title="Snap back to live current time"
          >
            <RotateCcw size={14} />
            <span>Now</span>
          </button>
        </div>

        <div className="scrubber-slider-wrap">
          <div className="scrubber-track-row">
            {sunrisePct !== null && (
              <div
                className="scrubber-marker scrubber-marker-sunrise"
                style={{ left: `${sunrisePct}%` }}
                title="Sunrise"
              />
            )}
            {sunsetPct !== null && (
              <div
                className="scrubber-marker scrubber-marker-sunset"
                style={{ left: `${sunsetPct}%` }}
                title="Sunset"
              />
            )}
            <input
              type="range"
              className="scrubber-range"
              min={0}
              max={1439}
              step={1}
              value={Math.floor(minutesOfDay)}
              onChange={(e) => onScrubMinutes(Number(e.target.value))}
              aria-label="Scrub time of day"
            />
          </div>
          <div className="scrubber-ticks tabular-nums">
            {SCRUBBER_HOUR_TICKS.map((label, idx) => (
              <span key={`${idx}-${label}`}>{label}</span>
            ))}
          </div>
        </div>

        <div className="scrubber-time-readout tabular-nums">
          <div className="scrubber-clock">
            {isLive && playMode === 'off'
              ? formatClockTime(instant.timestamp, location, true)
              : formatMinutesAsClock(minutesOfDay)}
          </div>
          <div className="scrubber-mode">
            {playMode === 'hours' ? (
              'Cycling 24h continuously'
            ) : playMode === 'days' ? (
              'Cycling days infinitely'
            ) : isLive ? (
              <span className="scrubber-mode-live">
                <span className="live-dot" aria-hidden="true" />
                <span>Live · tracking real time</span>
              </span>
            ) : (
              'Paused · live on idle'
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
