import React from 'react';
import { ChevronLeft, ChevronRight, Sunrise, Sunset } from 'lucide-react';
import {
  diffCalendarDays,
  formatCalendarLabel,
  formatClockTime,
  formatDeltaSeconds,
  formatDuration,
  getMinutesFromMidnight,
  isSameCalendarDate,
} from '../lib/time';
import { CalendarDate, DayForecast, LocationInfo } from '../types/solar';
import { MoonPhaseIcon } from './MoonPhaseIcon';

interface ForecastStripProps {
  forecasts: DayForecast[];
  location: LocationInfo;
  todayDate: CalendarDate;
  selectedDate: CalendarDate;
  onSelectDate: (cd: CalendarDate) => void;
  onShiftWindow: (deltaDays: number) => void;
}

export const ForecastStrip: React.FC<ForecastStripProps> = ({
  forecasts,
  location,
  todayDate,
  selectedDate,
  onSelectDate,
  onShiftWindow,
}) => {
  const first = forecasts[0]?.calendarDate;
  const last = forecasts[forecasts.length - 1]?.calendarDate;
  const rangeLabel =
    first && last
      ? `${formatCalendarLabel(first).monthDay}, ${first.year} – ${
          formatCalendarLabel(last).monthDay
        }, ${last.year}`
      : '';

  return (
    <section
      className="panel-card forecast-section"
      aria-label="Rolling 8-day sunrise and sunset forecast"
    >
      <div className="forecast-header">
        <div>
          <h2>Rolling Sunrise &amp; Sunset Window</h2>
          <p>
            Click any day card, pick any date above, or step infinitely with ← / → keys or week
            buttons
          </p>
        </div>

        <div className="forecast-window-controls">
          <button
            type="button"
            className="btn btn-compact"
            onClick={() => onShiftWindow(-7)}
            title="Jump back 7 days"
          >
            <ChevronLeft size={14} />
            <span>Prev 7d</span>
          </button>

          <span
            className="coord-badge tabular-nums"
            style={{ color: 'var(--accent-sun-text)', borderColor: 'var(--accent-sun-border)' }}
          >
            {rangeLabel}
          </span>

          <button
            type="button"
            className="btn btn-compact"
            onClick={() => onShiftWindow(7)}
            title="Jump forward 7 days"
          >
            <span>Next 7d</span>
            <ChevronRight size={14} />
          </button>
        </div>
      </div>

      <div className="forecast-grid">
        {forecasts.map((day) => {
          const cal = formatCalendarLabel(day.calendarDate);
          const isSelected = isSameCalendarDate(day.calendarDate, selectedDate);
          const relOffset = diffCalendarDays(todayDate, day.calendarDate);
          const dayLabel =
            relOffset === 0
              ? 'Today'
              : relOffset === 1
                ? 'Tomorrow'
                : relOffset === -1
                  ? 'Yesterday'
                  : cal.weekdayShort;
          const dateLabel =
            day.calendarDate.year !== todayDate.year
              ? `${cal.monthDay} '${String(day.calendarDate.year).slice(-2)}`
              : cal.monthDay;

          const startPct =
            day.polarStatus === 'polar-day'
              ? 0
              : day.polarStatus === 'polar-night'
                ? 50
                : day.sunrise
                  ? (getMinutesFromMidnight(day.sunrise, location) / 1440) * 100
                  : 25;

          const widthPct =
            day.polarStatus === 'polar-day'
              ? 100
              : day.polarStatus === 'polar-night'
                ? 0
                : (day.daylightMinutes / 1440) * 100;

          const deltaText = formatDeltaSeconds(day.daylightDeltaSeconds);
          const deltaColor =
            day.daylightDeltaSeconds === null || day.daylightDeltaSeconds === 0
              ? 'var(--text-secondary)'
              : day.daylightDeltaSeconds > 0
                ? 'var(--delta-pos)'
                : 'var(--delta-neg)';

          return (
            <button
              key={`${day.calendarDate.year}-${day.calendarDate.month}-${day.calendarDate.day}`}
              type="button"
              className={isSelected ? 'forecast-card selected' : 'forecast-card'}
              onClick={() => onSelectDate(day.calendarDate)}
              aria-pressed={isSelected}
            >
              <div className="forecast-card-head">
                <span className="forecast-day-label">{dayLabel}</span>
                <span className="forecast-date-label tabular-nums">{dateLabel}</span>
              </div>

              <div className="forecast-sun-row tabular-nums">
                <span className="forecast-sun-key">
                  <Sunrise size={13} color="#fbbf24" />
                  <span>Rise</span>
                </span>
                <span>
                  {day.polarStatus === 'normal'
                    ? formatClockTime(day.sunrise, location)
                    : day.polarStatus === 'polar-day'
                      ? '24h Day'
                      : 'No Rise'}
                </span>
              </div>

              <div className="forecast-sun-row tabular-nums">
                <span className="forecast-sun-key">
                  <Sunset size={13} color="#fb7185" />
                  <span>Set</span>
                </span>
                <span>
                  {day.polarStatus === 'normal'
                    ? formatClockTime(day.sunset, location)
                    : day.polarStatus === 'polar-day'
                      ? 'No Set'
                      : '24h Night'}
                </span>
              </div>

              <div
                className="daylight-bar-track"
                title={`Daylight: ${formatDuration(day.daylightMinutes)}`}
              >
                <div
                  className="daylight-bar-fill"
                  style={{
                    left: `${Math.max(0, Math.min(100, startPct))}%`,
                    width: `${Math.max(0, Math.min(100 - startPct, widthPct))}%`,
                  }}
                />
              </div>

              <div className="forecast-card-footer tabular-nums">
                <div>
                  <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>
                    {formatDuration(day.daylightMinutes)}
                  </span>{' '}
                  <span style={{ color: deltaColor }}>{deltaText}</span>
                </div>
                <span className="forecast-moon-mini" title={day.moonPhaseName}>
                  <MoonPhaseIcon phase={day.moonPhase} size={16} />
                  <span>{Math.round(day.moonFraction * 100)}%</span>
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
};
