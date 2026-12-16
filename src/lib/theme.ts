export type ThemePreference = 'system' | 'light' | 'dark';
export type ResolvedTheme = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'planora-theme';
export const DEFAULT_THEME_PREFERENCE: ThemePreference = 'system';

/**
 * Normalizes a persisted theme value, falling back to 'system' for missing or invalid entries.
 */
export function parseThemePreference(raw: string | null | undefined): ThemePreference {
  if (raw === 'light' || raw === 'dark' || raw === 'system') {
    return raw;
  }
  return DEFAULT_THEME_PREFERENCE;
}

/**
 * Resolves the effective surface theme ('light' | 'dark') from the user's preference and OS theme.
 */
export function resolveTheme(
  preference: ThemePreference,
  systemTheme: ResolvedTheme,
): ResolvedTheme {
  return preference === 'system' ? systemTheme : preference;
}

/**
 * Inline pre-hydration script that applies data-theme before first paint to prevent FOUC.
 */
export const THEME_INIT_SCRIPT = `(function(){try{var p=localStorage.getItem('${THEME_STORAGE_KEY}')||'${DEFAULT_THEME_PREFERENCE}';var d=p==='dark'||((p!=='light')&&window.matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.dataset.theme=d?'dark':'light';}catch(e){document.documentElement.dataset.theme='light';}})();`;
