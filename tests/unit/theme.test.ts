import { describe, expect, it } from 'vitest';
import {
  DEFAULT_THEME_PREFERENCE,
  parseThemePreference,
  resolveTheme,
  THEME_INIT_SCRIPT,
  THEME_STORAGE_KEY,
} from '@/lib/theme';

function runInitScript(options: {
  stored?: string | null;
  prefersDark?: boolean;
  throwStorage?: boolean;
}) {
  const dataset: Record<string, string> = {};
  const localStorageMock = {
    getItem(key: string) {
      if (options.throwStorage) {
        throw new Error('Storage disabled');
      }
      return key === THEME_STORAGE_KEY ? (options.stored ?? null) : null;
    },
  };
  const windowMock = {
    matchMedia(query: string) {
      return {
        matches: query === '(prefers-color-scheme: dark)' ? Boolean(options.prefersDark) : false,
      };
    },
  };
  const documentMock = {
    documentElement: { dataset },
  };

  const fn = new Function('localStorage', 'window', 'document', THEME_INIT_SCRIPT);
  fn(localStorageMock, windowMock, documentMock);
  return dataset.theme;
}

describe('Theme helpers and pre-hydration script (D-028, D-029, D-040, WP-1B-01)', () => {
  it('defaults to system preference when storage is empty or invalid', () => {
    expect(DEFAULT_THEME_PREFERENCE).toBe('system');
    expect(parseThemePreference(null)).toBe('system');
    expect(parseThemePreference(undefined)).toBe('system');
    expect(parseThemePreference('sepia')).toBe('system');
    expect(parseThemePreference('light')).toBe('light');
    expect(parseThemePreference('dark')).toBe('dark');
    expect(parseThemePreference('system')).toBe('system');
  });

  it('resolves system preference from OS appearance and honors manual Light/Dark overrides', () => {
    expect(resolveTheme('system', 'light')).toBe('light');
    expect(resolveTheme('system', 'dark')).toBe('dark');
    expect(resolveTheme('light', 'dark')).toBe('light');
    expect(resolveTheme('dark', 'light')).toBe('dark');
  });

  it('applies correct pre-hydration data-theme for default System, Light, Dark, and invalid/blocked storage', () => {
    expect(runInitScript({ stored: null, prefersDark: false })).toBe('light');
    expect(runInitScript({ stored: null, prefersDark: true })).toBe('dark');
    expect(runInitScript({ stored: 'system', prefersDark: true })).toBe('dark');
    expect(runInitScript({ stored: 'light', prefersDark: true })).toBe('light');
    expect(runInitScript({ stored: 'dark', prefersDark: false })).toBe('dark');
    expect(runInitScript({ stored: 'invalid-value', prefersDark: true })).toBe('dark');
    expect(runInitScript({ throwStorage: true, prefersDark: true })).toBe('light');
  });

  it('preserves System, Dark, and Light selections across sequential immediate reload cycles', () => {
    const store = new Map<string, string>();
    const writePref = (next: 'system' | 'light' | 'dark') => {
      store.set(THEME_STORAGE_KEY, next);
    };
    const simulateReload = (prefersDark: boolean) => {
      const stored = store.get(THEME_STORAGE_KEY) ?? null;
      const preHydrationTheme = runInitScript({ stored, prefersDark });
      const hydratedPreference = parseThemePreference(stored);
      const hydratedTheme = resolveTheme(hydratedPreference, prefersDark ? 'dark' : 'light');
      return { preHydrationTheme, hydratedPreference, hydratedTheme };
    };

    // Default (no stored key) follows OS dark preference
    expect(simulateReload(true)).toEqual({
      preHydrationTheme: 'dark',
      hydratedPreference: 'system',
      hydratedTheme: 'dark',
    });

    // Dark -> immediate reload -> Light -> immediate reload (with OS dark active)
    writePref('dark');
    expect(simulateReload(true)).toEqual({
      preHydrationTheme: 'dark',
      hydratedPreference: 'dark',
      hydratedTheme: 'dark',
    });

    writePref('light');
    expect(simulateReload(true)).toEqual({
      preHydrationTheme: 'light',
      hydratedPreference: 'light',
      hydratedTheme: 'light',
    });

    // Light -> System -> immediate reload (with OS light active)
    writePref('system');
    expect(simulateReload(false)).toEqual({
      preHydrationTheme: 'light',
      hydratedPreference: 'system',
      hydratedTheme: 'light',
    });
  });
});
