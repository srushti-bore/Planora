import { describe, expect, expectTypeOf, it } from 'vitest';
import {
  isVoiceLanguage,
  isVoiceListeningMode,
  VOICE_LANGUAGE_OPTIONS,
  VOICE_LANGUAGES,
  VOICE_LISTENING_MODES,
  VOICE_SAFETY_GUARDRAILS,
  type SpeechRecognitionConstructorLike,
  type VoiceCapabilities,
  type VoiceError,
  type VoiceErrorCode,
  type VoiceInteractionState,
  type VoiceLanguage,
  type VoiceLifecycleState,
  type VoiceListeningMode,
  type VoicePreferences,
  type VoiceRecognitionState,
  type VoiceSynthesisState,
} from '@/lib/voice/types';

describe('WP-7A Stage 1 Voice Architecture & Type Definitions', () => {
  it('supports required Indian English/Hindi locales and listening modes', () => {
    expect(VOICE_LANGUAGES).toEqual(['en-IN', 'hi-IN']);
    expect(VOICE_LISTENING_MODES).toEqual(['push-to-talk', 'continuous']);
    expect(VOICE_LANGUAGE_OPTIONS['en-IN'].label).toContain('Hinglish');
    expect(VOICE_LANGUAGE_OPTIONS['hi-IN'].value).toBe('hi-IN');

    expect(isVoiceLanguage('en-IN')).toBe(true);
    expect(isVoiceLanguage('hi-IN')).toBe(true);
    expect(isVoiceLanguage('en-US')).toBe(false);
    expect(isVoiceLanguage(null)).toBe(false);

    expect(isVoiceListeningMode('push-to-talk')).toBe(true);
    expect(isVoiceListeningMode('continuous')).toBe(true);
    expect(isVoiceListeningMode('always-on')).toBe(false);
    expect(isVoiceListeningMode(undefined)).toBe(false);
  });

  it('enforces compile-time type contracts for STT, TTS, capabilities, errors, and safety guardrails', () => {
    expect(VOICE_SAFETY_GUARDRAILS).toEqual({
      manualReviewDefault: true,
      backgroundListeningAllowed: false,
      confirmationRequiredForDelete: true,
      paidSpeechApiAllowed: false,
    });

    expectTypeOf<VoiceLanguage>().toEqualTypeOf<'en-IN' | 'hi-IN'>();
    expectTypeOf<VoiceListeningMode>().toEqualTypeOf<'push-to-talk' | 'continuous'>();
    expectTypeOf<VoiceRecognitionState>().toEqualTypeOf<
      'idle' | 'requesting_permission' | 'listening' | 'processing' | 'error' | 'unsupported'
    >();
    expectTypeOf<VoiceSynthesisState>().toEqualTypeOf<
      'idle' | 'speaking' | 'unsupported' | 'error'
    >();
    expectTypeOf<VoiceLifecycleState>().toEqualTypeOf<
      | 'idle'
      | 'requesting_permission'
      | 'listening'
      | 'review_ready'
      | 'speaking'
      | 'unsupported'
      | 'error'
    >();

    const sampleCaps: VoiceCapabilities = {
      speechRecognitionSupported: true,
      speechSynthesisSupported: true,
      isSecureContext: true,
      microphonePermission: 'prompt',
    };
    const sampleErr: VoiceError = {
      code: 'PERMISSION_DENIED',
      message: 'Microphone blocked',
      recoverable: true,
      rawCode: 'not-allowed',
    };
    const sampleState: VoiceInteractionState = {
      recognitionState: 'idle',
      synthesisState: 'idle',
      lifecycleState: 'idle',
      capabilities: sampleCaps,
      transcript: {
        interimText: '',
        finalText: '',
        language: 'en-IN',
      },
      activeSpeechMessageId: null,
      error: sampleErr,
    };

    expect(sampleErr.code satisfies VoiceErrorCode).toBe('PERMISSION_DENIED');
    expect(sampleState.error?.code).toBe('PERMISSION_DENIED');
    expectTypeOf<VoicePreferences>().toMatchTypeOf<{
      language: VoiceLanguage;
      listeningMode: VoiceListeningMode;
      autoSend: boolean;
      autoSpeak: boolean;
    }>();
    expectTypeOf<SpeechRecognitionConstructorLike>().toBeConstructibleWith();
  });
});
