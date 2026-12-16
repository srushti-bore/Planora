'use client';

import { useTheme, type ThemePreference } from '@/components/ui/ThemeProvider';
import { getTimePeriodMetadata, type TimePeriod } from '@/lib/dates';

interface SettingsViewProps {
  timeZone: string;
  activePeriod: TimePeriod;
}

const THEME_OPTIONS: Array<{ value: ThemePreference; title: string; description: string }> = [
  {
    value: 'system',
    title: 'System',
    description:
      'Follows your operating system appearance for task surfaces while time of day controls the sky.',
  },
  {
    value: 'light',
    title: 'Light',
    description:
      'Light task cards and crisp dark text across all time periods; night retains its midnight-blue sky.',
  },
  {
    value: 'dark',
    title: 'Dark',
    description:
      'Dark task cards and high-contrast light text while keeping each time-of-day sky and celestial scene.',
  },
];

export function SettingsView({ timeZone, activePeriod }: SettingsViewProps) {
  const { preference, resolvedTheme, setPreference } = useTheme();
  const periodMeta = getTimePeriodMetadata(activePeriod);

  return (
    <section
      aria-labelledby="settings-heading"
      className="space-y-6 rounded-[var(--radius-lg)] border border-[var(--border-color)] bg-[var(--card-bg)] p-6 shadow-[var(--shadow-card)]"
    >
      <div>
        <h2 id="settings-heading" className="text-lg font-semibold text-[var(--text-color)]">
          Appearance &amp; Atmosphere
        </h2>
        <p className="mt-1 text-sm text-[var(--muted-color)]">
          Choose how Planora styles task cards and interface surfaces. Your sky scene always tracks{' '}
          {timeZone}.
        </p>
      </div>

      <fieldset className="space-y-3">
        <legend className="text-xs font-semibold uppercase tracking-wide text-[var(--muted-color)]">
          Theme Mode
        </legend>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          {THEME_OPTIONS.map((option) => {
            const selected = preference === option.value;
            return (
              <button
                key={option.value}
                type="button"
                onClick={() => setPreference(option.value)}
                aria-pressed={selected}
                className={`flex min-h-[88px] cursor-pointer flex-col items-start justify-between rounded-[var(--radius-md)] border p-4 text-left transition-colors ${
                  selected
                    ? 'border-[var(--scene-accent)] bg-[var(--card-alt-bg)]'
                    : 'border-[var(--border-color)] bg-[var(--card-bg)] hover:bg-[var(--card-alt-bg)]/50'
                }`}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-[var(--text-color)]">
                    {option.title}
                  </span>
                  {selected ? (
                    <span className="rounded-[var(--radius-pill)] bg-[var(--scene-accent)] px-2 py-0.5 text-[11px] font-medium text-white">
                      Active
                    </span>
                  ) : null}
                </div>
                <p className="mt-2 text-xs leading-relaxed text-[var(--muted-color)]">
                  {option.description}
                </p>
              </button>
            );
          })}
        </div>
      </fieldset>

      <div className="grid grid-cols-1 gap-3 border-t border-[var(--border-color)] pt-5 sm:grid-cols-3">
        <div className="rounded-[var(--radius-md)] border border-[var(--border-color)] bg-[var(--card-alt-bg)] p-3.5">
          <div className="text-xs text-[var(--muted-color)]">Configured Timezone</div>
          <div className="mt-1 text-sm font-medium text-[var(--text-color)]">{timeZone}</div>
        </div>
        <div className="rounded-[var(--radius-md)] border border-[var(--border-color)] bg-[var(--card-alt-bg)] p-3.5">
          <div className="text-xs text-[var(--muted-color)]">Current Sky Period</div>
          <div className="mt-1 text-sm font-medium text-[var(--text-color)]">
            {periodMeta.label} ({periodMeta.rangeLabel})
          </div>
        </div>
        <div className="rounded-[var(--radius-md)] border border-[var(--border-color)] bg-[var(--card-alt-bg)] p-3.5">
          <div className="text-xs text-[var(--muted-color)]">Resolved Surface Theme</div>
          <div className="mt-1 text-sm font-medium capitalize text-[var(--text-color)]">
            {resolvedTheme}
          </div>
        </div>
      </div>
    </section>
  );
}
