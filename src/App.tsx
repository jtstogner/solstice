import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DayHeroPanel } from './components/DayHeroPanel';
import { ForecastStrip } from './components/ForecastStrip';
import { HeaderBar } from './components/HeaderBar';
import { WorldCycleMap } from './components/WorldCycleMap';
import { estimateOffsetMinutesFromLon, getDefaultLocation } from './data/cities';
import {
  computeSingleDayForecast,
  getCelestialInstant,
  getForecastWindow,
} from './lib/astronomy';
import {
  addDaysToCalendarDate,
  diffCalendarDays,
  getCalendarDateInZone,
  getFractionalMinutesFromMidnight,
  localTimeToUtcDate,
} from './lib/time';
import {
  applyThemeToDocument,
  getStoredThemePreference,
  getSystemTheme,
  resolveTheme,
  THEME_STORAGE_KEY,
  ThemePreference,
} from './lib/theme';
import { getStoredLocation, saveStoredLocation } from './lib/location';
import { CalendarDate, LocationInfo } from './types/solar';

const FORECAST_DAYS_COUNT = 8; // Rolling 8-day strip (anchor + next 7 days)
export const IDLE_TO_LIVE_MS = 15_000; // Auto-resume live cycle after 15s of inactivity

export type PlayMode = 'off' | 'hours' | 'days';

function syncWindowStart(prevStart: number, targetOffset: number): number {
  if (targetOffset < prevStart) return targetOffset;
  if (targetOffset > prevStart + FORECAST_DAYS_COUNT - 1) {
    return targetOffset - (FORECAST_DAYS_COUNT - 1);
  }
  return prevStart;
}

export const App: React.FC = () => {
  const [now, setNow] = useState<Date>(() => new Date());
  const [location, setLocation] = useState<LocationInfo>(
    () => getStoredLocation() ?? getDefaultLocation()
  );
  const [selectedDayOffset, setSelectedDayOffset] = useState<number>(0);
  const [windowStartOffset, setWindowStartOffset] = useState<number>(0);
  const [minutesOfDay, setMinutesOfDay] = useState<number>(() =>
    getFractionalMinutesFromMidnight(new Date(), getStoredLocation() ?? getDefaultLocation())
  );
  const [isLive, setIsLive] = useState<boolean>(true);
  const [playMode, setPlayMode] = useState<PlayMode>('off');
  const [playbackSpeed, setPlaybackSpeed] = useState<1 | 4 | 12>(4);
  const [themePreference, setThemePreference] = useState<ThemePreference>(() =>
    getStoredThemePreference()
  );
  const [systemTheme, setSystemTheme] = useState(() => getSystemTheme());
  const dayFractionRef = useRef<number>(0);
  const lastActivityRef = useRef<number>(Date.now());

  const resolvedTheme = resolveTheme(themePreference, systemTheme);

  // Follow OS/system theme changes in real time
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const update = () => setSystemTheme(mq.matches ? 'dark' : 'light');
    update();
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', update);
      return () => mq.removeEventListener('change', update);
    }
    mq.addListener(update);
    return () => mq.removeListener(update);
  }, []);

  // Apply and persist active theme
  useEffect(() => {
    applyThemeToDocument(resolvedTheme);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, themePreference);
    } catch {
      // Ignore storage access restrictions
    }
  }, [resolvedTheme, themePreference]);

  // Persist selected location across restarts
  useEffect(() => {
    saveStoredLocation(location);
  }, [location]);

  // Track user interaction timestamps passively without triggering re-renders
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const markActivity = () => {
      lastActivityRef.current = Date.now();
    };
    const events: (keyof WindowEventMap)[] = [
      'pointerdown',
      'pointermove',
      'keydown',
      'wheel',
      'touchstart',
      'focus',
    ];
    for (const evt of events) {
      window.addEventListener(evt, markActivity, { passive: true });
    }
    return () => {
      for (const evt of events) {
        window.removeEventListener(evt, markActivity);
      }
    };
  }, []);

  // Track real time every second when live, and auto-resume live cycle when idle (not fast-forwarding)
  useEffect(() => {
    const timer = window.setInterval(() => {
      const nextNow = new Date();
      setNow(nextNow);

      if (playMode !== 'off') return;

      if (isLive && selectedDayOffset === 0) {
        setMinutesOfDay(getFractionalMinutesFromMidnight(nextNow, location));
      } else if (Date.now() - lastActivityRef.current >= IDLE_TO_LIVE_MS) {
        setSelectedDayOffset(0);
        setWindowStartOffset(0);
        setIsLive(true);
        setMinutesOfDay(getFractionalMinutesFromMidnight(nextNow, location));
      }
    }, 1_000);
    return () => window.clearInterval(timer);
  }, [isLive, playMode, selectedDayOffset, location]);

  // Smooth infinite cycle playback ('hours' wraps 24h into next days; 'days' steps days continuously)
  useEffect(() => {
    if (playMode === 'off') return;
    let rafId = 0;
    let lastTs = performance.now();
    dayFractionRef.current = 0;

    const advanceDays = (daysToAdd: number) => {
      if (daysToAdd === 0) return;
      setSelectedDayOffset((prevOffset) => {
        const nextOffset = prevOffset + daysToAdd;
        setWindowStartOffset((prevStart) => syncWindowStart(prevStart, nextOffset));
        return nextOffset;
      });
    };

    const tick = (ts: number) => {
      const dtSec = Math.min(0.1, (ts - lastTs) / 1000);
      lastTs = ts;

      if (playMode === 'hours') {
        // 1x = 30 min/s, 4x = 120 min/s, 12x = 360 min/s -> crossing midnight advances day infinitely
        const deltaMinutes = dtSec * 30 * playbackSpeed;
        setMinutesOfDay((prev) => {
          const next = prev + deltaMinutes;
          const daysCrossed = Math.floor(next / 1440);
          if (daysCrossed > 0) {
            advanceDays(daysCrossed);
          }
          return ((next % 1440) + 1440) % 1440;
        });
      } else if (playMode === 'days') {
        // 1x = 1 day/s, 4x = 4 days/s, 12x = 12 days/s
        dayFractionRef.current += dtSec * playbackSpeed;
        const wholeDays = Math.floor(dayFractionRef.current);
        if (wholeDays >= 1) {
          dayFractionRef.current -= wholeDays;
          advanceDays(wholeDays);
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [playMode, playbackSpeed]);

  const todayCalendarDate = useMemo(
    () => getCalendarDateInZone(now, location),
    [now, location]
  );

  const windowStartDate = useMemo(
    () => addDaysToCalendarDate(todayCalendarDate, windowStartOffset),
    [todayCalendarDate, windowStartOffset]
  );

  const forecasts = useMemo(
    () => getForecastWindow(windowStartDate, FORECAST_DAYS_COUNT, location),
    [windowStartDate, location]
  );

  const activeForecast = useMemo(() => {
    const idx = selectedDayOffset - windowStartOffset;
    if (idx >= 0 && idx < forecasts.length) {
      return forecasts[idx];
    }
    return computeSingleDayForecast(
      addDaysToCalendarDate(todayCalendarDate, selectedDayOffset),
      0,
      location
    );
  }, [forecasts, selectedDayOffset, windowStartOffset, todayCalendarDate, location]);

  const activeTimestamp = useMemo(() => {
    if (isLive && playMode === 'off' && selectedDayOffset === 0) {
      return now;
    }
    return localTimeToUtcDate(activeForecast.calendarDate, minutesOfDay, location);
  }, [
    isLive,
    playMode,
    selectedDayOffset,
    now,
    activeForecast.calendarDate,
    minutesOfDay,
    location,
  ]);

  const instant = useMemo(
    () => getCelestialInstant(activeTimestamp, location),
    [activeTimestamp, location]
  );

  const handleSelectLocation = useCallback(
    (nextLoc: LocationInfo) => {
      setLocation(nextLoc);
      if (isLive && selectedDayOffset === 0 && playMode === 'off') {
        setMinutesOfDay(getFractionalMinutesFromMidnight(new Date(), nextLoc));
      }
    },
    [isLive, selectedDayOffset, playMode]
  );

  const handlePinLocation = useCallback(
    (lat: number, lon: number) => {
      const pinned: LocationInfo = {
        name: `Pin ${Math.abs(lat).toFixed(1)}°${lat >= 0 ? 'N' : 'S'}, ${Math.abs(lon).toFixed(1)}°${
          lon >= 0 ? 'E' : 'W'
        }`,
        region: 'Custom Map Pin',
        lat,
        lon,
        utcOffsetMinutes: estimateOffsetMinutesFromLon(lon),
        isCustomPin: true,
      };
      handleSelectLocation(pinned);
    },
    [handleSelectLocation]
  );

  const handleStepDay = useCallback((delta: number) => {
    lastActivityRef.current = Date.now();
    setIsLive(false);
    setSelectedDayOffset((prevOffset) => {
      const nextOffset = prevOffset + delta;
      setWindowStartOffset((prevStart) => syncWindowStart(prevStart, nextOffset));
      return nextOffset;
    });
  }, []);

  const handleSelectDate = useCallback(
    (targetDate: CalendarDate) => {
      lastActivityRef.current = Date.now();
      const nextOffset = diffCalendarDays(todayCalendarDate, targetDate);
      setSelectedDayOffset(nextOffset);
      setWindowStartOffset((prevStart) => {
        if (nextOffset >= prevStart && nextOffset <= prevStart + FORECAST_DAYS_COUNT - 1) {
          return prevStart;
        }
        return nextOffset;
      });
      setIsLive(nextOffset === 0 && playMode === 'off');
    },
    [todayCalendarDate, playMode]
  );

  const handleShiftWindow = useCallback((deltaDays: number) => {
    lastActivityRef.current = Date.now();
    setIsLive(false);
    setWindowStartOffset((prev) => prev + deltaDays);
    setSelectedDayOffset((prev) => prev + deltaDays);
  }, []);

  const handleJumpToday = useCallback(() => {
    lastActivityRef.current = Date.now();
    const freshNow = new Date();
    setNow(freshNow);
    setSelectedDayOffset(0);
    setWindowStartOffset(0);
    setPlayMode('off');
    setIsLive(true);
    setMinutesOfDay(getFractionalMinutesFromMidnight(freshNow, location));
  }, [location]);

  const handleScrubMinutes = useCallback((minutes: number) => {
    lastActivityRef.current = Date.now();
    setIsLive(false);
    setPlayMode('off');
    setMinutesOfDay(minutes);
  }, []);

  const handleTogglePlayHours = useCallback(() => {
    lastActivityRef.current = Date.now();
    setPlayMode((prev) => {
      const next = prev === 'hours' ? 'off' : 'hours';
      if (next !== 'off') setIsLive(false);
      return next;
    });
  }, []);

  const handleTogglePlayDays = useCallback(() => {
    lastActivityRef.current = Date.now();
    setPlayMode((prev) => {
      const next = prev === 'days' ? 'off' : 'days';
      if (next !== 'off') setIsLive(false);
      return next;
    });
  }, []);

  const handleCycleSpeed = useCallback(() => {
    setPlaybackSpeed((prev) => (prev === 1 ? 4 : prev === 4 ? 12 : 1));
  }, []);

  // Keyboard shortcuts: Left / Right arrows step infinitely across days
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handleStepDay(-1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleStepDay(1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleStepDay]);

  return (
    <div className="app-shell">
      <HeaderBar
        location={location}
        onSelectLocation={handleSelectLocation}
        selectedDayOffset={selectedDayOffset}
        selectedDate={activeForecast.calendarDate}
        onSelectDate={handleSelectDate}
        onStepDay={handleStepDay}
        onJumpToday={handleJumpToday}
        themePreference={themePreference}
        onChangeTheme={setThemePreference}
      />

      <main className="main-grid">
        <DayHeroPanel
          location={location}
          forecast={activeForecast}
          instant={instant}
          selectedDayOffset={selectedDayOffset}
          minutesOfDay={minutesOfDay}
          now={now}
          resolvedTheme={resolvedTheme}
        />

        <WorldCycleMap
          location={location}
          forecast={activeForecast}
          instant={instant}
          minutesOfDay={minutesOfDay}
          playMode={playMode}
          isLive={isLive}
          playbackSpeed={playbackSpeed}
          resolvedTheme={resolvedTheme}
          onScrubMinutes={handleScrubMinutes}
          onTogglePlayHours={handleTogglePlayHours}
          onTogglePlayDays={handleTogglePlayDays}
          onCycleSpeed={handleCycleSpeed}
          onResetNow={handleJumpToday}
          onPinLocation={handlePinLocation}
        />
      </main>

      <ForecastStrip
        forecasts={forecasts}
        location={location}
        todayDate={todayCalendarDate}
        selectedDate={activeForecast.calendarDate}
        onSelectDate={handleSelectDate}
        onShiftWindow={handleShiftWindow}
      />
    </div>
  );
};

export default App;
