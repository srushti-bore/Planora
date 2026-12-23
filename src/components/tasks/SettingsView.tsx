'use client';

import { Button } from '@/components/ui/Button';
import { useTheme, type ThemePreference } from '@/components/ui/ThemeProvider';
import { getTimePeriodMetadata, type TimePeriod } from '@/lib/dates';
import { useSpeechPlayback } from '@/lib/voice/use-speech-playback';
import { VOICE_LANGUAGE_OPTIONS, type VoiceListeningMode } from '@/lib/voice/types';
import { useVoicePreferences } from '@/lib/voice/voice-preferences';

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

const LISTENING_MODE_OPTIONS: Array<{
  value: VoiceListeningMode;
  title: string;
  description: string;
}> = [
  {
    value: 'push-to-talk',
    title: 'Push-to-Talk',
    description: 'Default. Activates the mic only while you speak or tap Speak/Stop explicitly.',
  },
  {
    value: 'continuous',
    title: 'Continuous Listening',
    description: 'Keeps capturing multiple spoken segments after Start until you press Stop.',
  },
];

export function SettingsView({ timeZone, activePeriod }: SettingsViewProps) {
  const { preference, resolvedTheme, setPreference } = useTheme();
  const {
    preferences: voicePrefs,
    updatePreferences: updateVoicePrefs,
    resetPreferences: resetVoicePrefs,
  } = useVoicePreferences();
  const {
    isSupported: ttsSupported,
    voices: availableVoices,
    selectedVoiceURI,
    setSelectedVoiceURI,
  } = useSpeechPlayback();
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
        <div className="grid grid-cols-1 gap-3 xl:grid-cols-3">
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
                <div className="flex w-full min-w-0 flex-wrap items-center justify-between gap-2">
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

      <div
        className="space-y-5 border-t border-[var(--border-color)] pt-6"
        data-testid="voice-settings-section"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-[var(--text-color)]">Voice Assistant</h3>
            <p className="mt-1 text-xs leading-relaxed text-[var(--muted-color)]">
              Browser-native speech input and optional spoken playback. Voice input never deletes
              tasks without your explicit confirmation click.
            </p>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              resetVoicePrefs();
              setSelectedVoiceURI(null);
            }}
          >
            Reset voice defaults
          </Button>
        </div>

        <fieldset className="space-y-2.5">
          <legend className="text-xs font-semibold uppercase tracking-wide text-[var(--muted-color)]">
            Speech Recognition Language
          </legend>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {(['en-IN', 'hi-IN'] as const).map((langKey) => {
              const option = VOICE_LANGUAGE_OPTIONS[langKey];
              const selected = voicePrefs.language === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => updateVoicePrefs({ language: option.value })}
                  className={`flex min-h-[72px] cursor-pointer flex-col items-start justify-between rounded-[var(--radius-md)] border p-3.5 text-left transition-colors ${
                    selected
                      ? 'border-[var(--scene-accent)] bg-[var(--card-alt-bg)]'
                      : 'border-[var(--border-color)] bg-[var(--card-bg)] hover:bg-[var(--card-alt-bg)]/50'
                  }`}
                >
                  <div className="flex w-full min-w-0 flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-[var(--text-color)]">
                      {option.label}
                    </span>
                    {selected ? (
                      <span className="rounded-[var(--radius-pill)] bg-[var(--scene-accent)] px-2 py-0.5 text-[11px] font-medium text-white">
                        Active
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-1.5 text-xs text-[var(--muted-color)]">{option.description}</p>
                </button>
              );
            })}
          </div>
        </fieldset>

        <fieldset className="space-y-2.5">
          <legend className="text-xs font-semibold uppercase tracking-wide text-[var(--muted-color)]">
            Listening Mode
          </legend>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {LISTENING_MODE_OPTIONS.map((mode) => {
              const selected = voicePrefs.listeningMode === mode.value;
              return (
                <button
                  key={mode.value}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => updateVoicePrefs({ listeningMode: mode.value })}
                  className={`flex min-h-[72px] cursor-pointer flex-col items-start justify-between rounded-[var(--radius-md)] border p-3.5 text-left transition-colors ${
                    selected
                      ? 'border-[var(--scene-accent)] bg-[var(--card-alt-bg)]'
                      : 'border-[var(--border-color)] bg-[var(--card-bg)] hover:bg-[var(--card-alt-bg)]/50'
                  }`}
                >
                  <div className="flex w-full min-w-0 flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-[var(--text-color)]">
                      {mode.title}
                    </span>
                    {selected ? (
                      <span className="rounded-[var(--radius-pill)] bg-[var(--scene-accent)] px-2 py-0.5 text-[11px] font-medium text-white">
                        Active
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-1.5 text-xs text-[var(--muted-color)]">{mode.description}</p>
                </button>
              );
            })}
          </div>
        </fieldset>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="flex min-h-[60px] cursor-pointer items-start gap-3 rounded-[var(--radius-md)] border border-[var(--border-color)] bg-[var(--card-alt-bg)] p-3.5">
            <input
              type="checkbox"
              checked={voicePrefs.autoSend}
              onChange={(event) => updateVoicePrefs({ autoSend: event.target.checked })}
              className="mt-0.5 h-4 w-4 accent-[var(--scene-accent)]"
            />
            <span className="text-xs leading-relaxed text-[var(--muted-color)]">
              <span className="block text-sm font-semibold text-[var(--text-color)]">
                Auto-send transcript
              </span>
              Off by default so you can review and edit spoken text before sending.
            </span>
          </label>

          <label className="flex min-h-[60px] cursor-pointer items-start gap-3 rounded-[var(--radius-md)] border border-[var(--border-color)] bg-[var(--card-alt-bg)] p-3.5">
            <input
              type="checkbox"
              checked={voicePrefs.autoSpeak}
              onChange={(event) => updateVoicePrefs({ autoSpeak: event.target.checked })}
              className="mt-0.5 h-4 w-4 accent-[var(--scene-accent)]"
            />
            <span className="text-xs leading-relaxed text-[var(--muted-color)]">
              <span className="block text-sm font-semibold text-[var(--text-color)]">
                Auto-speak assistant replies
              </span>
              Off by default; reads completed replies aloud using your browser&apos;s voice.
            </span>
          </label>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="voice-output-select"
            className="block text-xs font-semibold uppercase tracking-wide text-[var(--muted-color)]"
          >
            Playback Voice
          </label>
          {ttsSupported && availableVoices.length > 0 ? (
            <select
              id="voice-output-select"
              value={selectedVoiceURI ?? ''}
              onChange={(event) =>
                setSelectedVoiceURI(event.target.value ? event.target.value : null)
              }
              className="min-h-[44px] w-full rounded-[var(--radius-md)] border border-[var(--border-color)] bg-[var(--input-bg)] px-3 py-2 text-sm text-[var(--text-color)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
            >
              <option value="">Automatic (best match for English / Hindi)</option>
              {availableVoices.map((voice) => (
                <option key={voice.voiceURI} value={voice.voiceURI}>
                  {voice.name} ({voice.lang})
                </option>
              ))}
            </select>
          ) : (
            <p className="rounded-[var(--radius-md)] border border-[var(--border-color)] bg-[var(--card-alt-bg)] px-3 py-2.5 text-xs text-[var(--muted-color)]">
              {ttsSupported
                ? 'Using browser automatic voice selection (no custom system voices enumerated yet).'
                : 'Speech synthesis playback is unavailable in this browser.'}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
