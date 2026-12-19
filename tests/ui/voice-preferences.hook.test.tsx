import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  resetVoicePreferencesCacheForTesting,
  useVoicePreferences,
  VOICE_PREFERENCES_STORAGE_KEY,
} from '@/lib/voice/voice-preferences';

function VoicePreferencesProbe() {
  const { preferences, safetyGuardrails, updatePreferences, resetPreferences } =
    useVoicePreferences();

  return (
    <div>
      <span data-testid="vp-lang">{preferences.language}</span>
      <span data-testid="vp-mode">{preferences.listeningMode}</span>
      <span data-testid="vp-autosend">{String(preferences.autoSend)}</span>
      <span data-testid="vp-autospeak">{String(preferences.autoSpeak)}</span>
      <span data-testid="vp-guardrail-review">{String(safetyGuardrails.manualReviewDefault)}</span>
      <button
        type="button"
        onClick={() => updatePreferences({ language: 'hi-IN', listeningMode: 'continuous' })}
      >
        Set Hindi Continuous
      </button>
      <button type="button" onClick={() => updatePreferences({ autoSend: true, autoSpeak: true })}>
        Enable Auto Flags
      </button>
      <button type="button" onClick={() => resetPreferences()}>
        Reset Defaults
      </button>
    </div>
  );
}

describe('WP-7A Stage 3 useVoicePreferences React useSyncExternalStore Hook', () => {
  beforeEach(() => {
    window.localStorage.clear();
    resetVoicePreferencesCacheForTesting();
  });

  afterEach(() => {
    window.localStorage.clear();
    resetVoicePreferencesCacheForTesting();
  });

  it('renders defaults, updates reactively via useSyncExternalStore, syncs cross-tab storage events, and resets cleanly', () => {
    render(<VoicePreferencesProbe />);

    expect(screen.getByTestId('vp-lang')).toHaveTextContent('en-IN');
    expect(screen.getByTestId('vp-mode')).toHaveTextContent('push-to-talk');
    expect(screen.getByTestId('vp-autosend')).toHaveTextContent('false');
    expect(screen.getByTestId('vp-autospeak')).toHaveTextContent('false');
    expect(screen.getByTestId('vp-guardrail-review')).toHaveTextContent('true');

    fireEvent.click(screen.getByRole('button', { name: 'Set Hindi Continuous' }));
    expect(screen.getByTestId('vp-lang')).toHaveTextContent('hi-IN');
    expect(screen.getByTestId('vp-mode')).toHaveTextContent('continuous');

    fireEvent.click(screen.getByRole('button', { name: 'Enable Auto Flags' }));
    expect(screen.getByTestId('vp-autosend')).toHaveTextContent('true');
    expect(screen.getByTestId('vp-autospeak')).toHaveTextContent('true');

    // Simulate cross-tab storage event overwriting preferences
    window.localStorage.setItem(
      VOICE_PREFERENCES_STORAGE_KEY,
      JSON.stringify({
        language: 'en-IN',
        listeningMode: 'push-to-talk',
        autoSend: false,
        autoSpeak: true,
      }),
    );
    fireEvent(
      window,
      new StorageEvent('storage', {
        key: VOICE_PREFERENCES_STORAGE_KEY,
      }),
    );
    expect(screen.getByTestId('vp-lang')).toHaveTextContent('en-IN');
    expect(screen.getByTestId('vp-autospeak')).toHaveTextContent('true');

    fireEvent.click(screen.getByRole('button', { name: 'Reset Defaults' }));
    expect(screen.getByTestId('vp-lang')).toHaveTextContent('en-IN');
    expect(screen.getByTestId('vp-mode')).toHaveTextContent('push-to-talk');
    expect(screen.getByTestId('vp-autosend')).toHaveTextContent('false');
    expect(screen.getByTestId('vp-autospeak')).toHaveTextContent('false');
  });
});
