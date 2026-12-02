import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import App from '../App';

describe('App render smoke test', () => {
  it('renders the solar/lunar dashboard, world map, date picker, infinite cycle controls, and 8 forecast cards', () => {
    const html = renderToStaticMarkup(<App />);

    expect(html).toContain('Solstice');
    expect(html).toContain('Sunrise');
    expect(html).toContain('Sunset');
    expect(html).toContain('class="world-svg"');
    expect(html).toContain('>SUN<');
    expect(html).toContain('>MOON<');
    expect(html).toContain('type="date"');
    expect(html).toContain('Play 24h');
    expect(html).toContain('Cycle Days');
    expect(html).toContain('Live · tracking real time');

    // Theme switcher defaults to System active
    expect(html).toContain('aria-label="Color theme"');
    expect(html).toMatch(/aria-pressed="true"[^>]*title="Follow system theme"/);
    expect(html).toContain('<span>Light</span>');
    expect(html).toContain('<span>Dark</span>');

    // Previous and Next day buttons must never be disabled so stepping is unbounded
    expect(html).not.toMatch(/aria-label="Previous day"[^>]*disabled/);
    expect(html).not.toMatch(/aria-label="Next day"[^>]*disabled/);

    const forecastCardMatches = html.match(/class="forecast-card(?: selected)?"/g) ?? [];
    expect(forecastCardMatches).toHaveLength(8);
  });
});
