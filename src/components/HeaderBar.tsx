import React, { useEffect, useRef, useState } from 'react';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Compass,
  LocateFixed,
  MapPin,
  Monitor,
  Moon,
  Search,
  Sun,
} from 'lucide-react';
import { CITY_PRESETS, getUtcOffsetMinutes, presetToLocation } from '../data/cities';
import { detectCurrentLocation } from '../lib/location';
import { ThemePreference } from '../lib/theme';
import {
  formatCalendarLabel,
  formatLatLon,
  formatUtcOffset,
  parseIsoDateString,
  toIsoDateString,
} from '../lib/time';
import { CalendarDate, LocationInfo } from '../types/solar';

interface HeaderBarProps {
  location: LocationInfo;
  onSelectLocation: (loc: LocationInfo) => void;
  selectedDayOffset: number;
  selectedDate: CalendarDate;
  onSelectDate: (cd: CalendarDate) => void;
  onStepDay: (delta: number) => void;
  onJumpToday: () => void;
  themePreference: ThemePreference;
  onChangeTheme: (pref: ThemePreference) => void;
}

interface GeoResult {
  id: number;
  name: string;
  admin1?: string;
  country?: string;
  latitude: number;
  longitude: number;
  timezone?: string;
}

export const HeaderBar: React.FC<HeaderBarProps> = ({
  location,
  onSelectLocation,
  selectedDayOffset,
  selectedDate,
  onSelectDate,
  onStepDay,
  onJumpToday,
  themePreference,
  onChangeTheme,
}) => {
  const [query, setQuery] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const [remoteResults, setRemoteResults] = useState<GeoResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [geoStatus, setGeoStatus] = useState<string | null>(null);
  const [isLocating, setIsLocating] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const geoTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (geoTimerRef.current !== null) {
        window.clearTimeout(geoTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setRemoteResults([]);
      setIsSearching(false);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        setIsSearching(true);
        const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
          trimmed
        )}&count=6&language=en&format=json`;
        const res = await fetch(url, { signal: controller.signal });
        if (!res.ok) throw new Error('Geocoding unavailable');
        const data = (await res.json()) as { results?: GeoResult[] };
        setRemoteResults(data.results ?? []);
      } catch {
        if (!controller.signal.aborted) {
          setRemoteResults([]);
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsSearching(false);
        }
      }
    }, 260);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  const filteredPresets = CITY_PRESETS.filter((city) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return city.name.toLowerCase().includes(q) || city.region.toLowerCase().includes(q);
  });

  const handleLocateMe = async () => {
    if (isLocating) return;
    if (geoTimerRef.current !== null) {
      window.clearTimeout(geoTimerRef.current);
      geoTimerRef.current = null;
    }
    setIsLocating(true);
    setGeoStatus('Locating...');
    try {
      const result = await detectCurrentLocation();
      onSelectLocation(result.location);
      const label =
        result.source === 'gps'
          ? 'Located'
          : result.source === 'ip'
            ? 'Located (IP)'
            : 'Using timezone';
      setGeoStatus(label);
      geoTimerRef.current = window.setTimeout(() => {
        setGeoStatus(null);
        geoTimerRef.current = null;
      }, 2400);
    } finally {
      setIsLocating(false);
    }
  };

  const calLabel = formatCalendarLabel(selectedDate);
  const isoDate = toIsoDateString(selectedDate);
  const dayTag =
    selectedDayOffset === 0
      ? 'Today'
      : selectedDayOffset === 1
        ? 'Tomorrow · +1d'
        : selectedDayOffset === -1
          ? 'Yesterday · -1d'
          : selectedDayOffset > 0
            ? `Future · +${selectedDayOffset}d`
            : `Past · ${selectedDayOffset}d`;

  return (
    <header className="header-bar">
      <div className="brand-block">
        <div className="brand-emblem" aria-hidden="true">
          <Sun size={20} />
        </div>
        <div>
          <h1 className="brand-title">Solstice</h1>
          <p className="brand-subtitle">Solar &amp; Lunar Cycle Observatory</p>
        </div>
      </div>

      <div className="location-controls">
        <div className="search-wrapper" ref={wrapperRef}>
          <div className="search-input-box">
            <Search size={15} color="#94a3b8" />
            <input
              type="text"
              className="search-input"
              placeholder={`Search city (${location.name})...`}
              value={query}
              onFocus={() => setIsOpen(true)}
              onChange={(e) => {
                setQuery(e.target.value);
                setIsOpen(true);
              }}
              aria-label="Search city or location"
            />
          </div>

          {isOpen && (
            <div className="search-dropdown" role="listbox" aria-label="Location results">
              {filteredPresets.length > 0 && (
                <>
                  <div className="search-section-label">Global Cities</div>
                  {filteredPresets.map((city) => (
                    <button
                      key={`${city.name}-${city.timeZone}`}
                      type="button"
                      className={`search-option ${
                        location.name === city.name && !location.isCustomPin ? 'active' : ''
                      }`}
                      onClick={() => {
                        onSelectLocation(presetToLocation(city));
                        setQuery('');
                        setIsOpen(false);
                      }}
                    >
                      <span>{city.name}</span>
                      <span className="search-option-sub">{city.region}</span>
                    </button>
                  ))}
                </>
              )}

              {query.trim().length >= 2 && (
                <>
                  <div className="search-section-label">
                    {isSearching ? 'Searching worldwide...' : 'Worldwide Matches'}
                  </div>
                  {remoteResults.map((item) => {
                    const regionText = [item.admin1, item.country].filter(Boolean).join(', ');
                    return (
                      <button
                        key={item.id}
                        type="button"
                        className="search-option"
                        onClick={() => {
                          const tz = item.timezone;
                          onSelectLocation({
                            name: item.name,
                            region: regionText || undefined,
                            lat: item.latitude,
                            lon: item.longitude,
                            timeZone: tz,
                            utcOffsetMinutes: tz
                              ? getUtcOffsetMinutes(tz)
                              : Math.round(item.longitude / 15) * 60,
                            isCustomPin: false,
                          });
                          setQuery('');
                          setIsOpen(false);
                        }}
                      >
                        <span>{item.name}</span>
                        <span className="search-option-sub">{regionText}</span>
                      </button>
                    );
                  })}
                  {!isSearching && remoteResults.length === 0 && (
                    <div
                      style={{
                        padding: '8px 10px',
                        fontSize: '0.78rem',
                        color: 'var(--text-muted)',
                      }}
                    >
                      No additional matches (or offline) — click anywhere on the map to pin.
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>

        <button
          type="button"
          className="btn"
          onClick={handleLocateMe}
          disabled={isLocating}
          title="Detect location (uses browser geolocation with automatic IP fallback)"
        >
          <LocateFixed size={15} />
          <span>{geoStatus ?? 'My Location'}</span>
        </button>

        <div className="coord-badge tabular-nums" title="Active coordinates & timezone">
          {location.isCustomPin ? <MapPin size={13} color="#38bdf8" /> : <Compass size={13} />}
          <span>{formatLatLon(location.lat, location.lon)}</span>
          <span>·</span>
          <span>{location.timeZone ?? formatUtcOffset(location.utcOffsetMinutes)}</span>
        </div>
      </div>

      <div className="header-right-controls">
        <div className="theme-switcher" role="group" aria-label="Color theme">
          <button
            type="button"
            className={`theme-option ${themePreference === 'system' ? 'active' : ''}`}
            onClick={() => onChangeTheme('system')}
            aria-pressed={themePreference === 'system'}
            title="Follow system theme"
          >
            <Monitor size={13} />
            <span>System</span>
          </button>
          <button
            type="button"
            className={`theme-option ${themePreference === 'light' ? 'active' : ''}`}
            onClick={() => onChangeTheme('light')}
            aria-pressed={themePreference === 'light'}
            title="Light theme"
          >
            <Sun size={13} />
            <span>Light</span>
          </button>
          <button
            type="button"
            className={`theme-option ${themePreference === 'dark' ? 'active' : ''}`}
            onClick={() => onChangeTheme('dark')}
            aria-pressed={themePreference === 'dark'}
            title="Dark theme"
          >
            <Moon size={13} />
            <span>Dark</span>
          </button>
        </div>

        <div className="day-stepper" aria-label="Unbounded date selector and day stepper">
          <button
            type="button"
            className="btn btn-icon"
            onClick={() => onStepDay(-1)}
            aria-label="Previous day"
            title="Previous day (Left Arrow)"
          >
            <ChevronLeft size={18} />
          </button>

          <div className="day-stepper-pill">
            <span className="day-stepper-tag">{dayTag}</span>
            <span className="day-stepper-date tabular-nums">{calLabel.stepperDate}</span>
          </div>

          <label className="date-picker-wrap" title="Jump to any calendar date">
            <Calendar size={14} color="var(--accent-sun-strong)" />
            <input
              type="date"
              className="date-picker-input tabular-nums"
              value={isoDate}
              onChange={(e) => {
                const parsed = parseIsoDateString(e.target.value);
                if (parsed) onSelectDate(parsed);
              }}
              aria-label="Select any date"
            />
          </label>

          <button
            type="button"
            className="btn btn-icon"
            onClick={() => onStepDay(1)}
            aria-label="Next day"
            title="Next day (Right Arrow)"
          >
            <ChevronRight size={18} />
          </button>

          {selectedDayOffset !== 0 && (
            <button
              type="button"
              className="btn btn-amber"
              onClick={onJumpToday}
              title="Jump back to Today"
            >
              Today
            </button>
          )}
        </div>
      </div>
    </header>
  );
};
