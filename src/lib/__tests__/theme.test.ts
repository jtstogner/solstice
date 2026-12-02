import { describe, expect, it } from 'vitest';
import { getStoredThemePreference, getSystemTheme, resolveTheme } from '../theme';

describe('theme helpers', () => {
  it('resolves system preference to current system theme and allows explicit overrides', () => {
    expect(resolveTheme('system', 'light')).toBe('light');
    expect(resolveTheme('system', 'dark')).toBe('dark');
    expect(resolveTheme('light', 'dark')).toBe('light');
    expect(resolveTheme('dark', 'light')).toBe('dark');
  });

  it('defaults safely in non-browser environments', () => {
    expect(getStoredThemePreference()).toBe('system');
    expect(getSystemTheme()).toBe('dark');
  });
});
