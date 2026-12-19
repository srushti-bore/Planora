/**
 * Planora Phase 7 — Browser-Native Voice Type Definitions (`WP-7A` Stage 1)
 * Covers: FR-VOICE (SRS §4.8, §6.2), D-031–D-037, NFR-A11Y-001.
 *
 * Strictly zero side effects, zero runtime browser/DOM calls, and zero AI/backend coupling.
 */

export const VOICE_LANGUAGES = ['en-IN', 'hi-IN'] as const;
export type VoiceLanguage = (typeof VOICE_LANGUAGES)[number];

export interface VoiceLanguageOption {
  value: VoiceLanguage;
  label: string;
  shortLabel: string;
  description: string;
}

export const VOICE_LANGUAGE_OPTIONS: Readonly<Record<VoiceLanguage, VoiceLanguageOption>> = {
  'en-IN': {
    value: 'en-IN',
    label: 'English (India) / Hinglish',
    shortLabel: 'EN / Hinglish',
    description: 'Best for English and Latin-script Hinglish task instructions.',
  },
  'hi-IN': {
    value: 'hi-IN',
    label: 'Hindi (हिन्दी)',
    shortLabel: 'हिन्दी',
    description: 'Optimized for spoken Hindi (Devanagari script transcription).',
  },
};

export const VOICE_LISTENING_MODES = ['push-to-talk', 'continuous'] as const;
export type VoiceListeningMode = (typeof VOICE_LISTENING_MODES)[number];

export type VoiceRecognitionState =
  'idle' | 'requesting_permission' | 'listening' | 'processing' | 'error' | 'unsupported';

export type VoiceSynthesisState = 'idle' | 'speaking' | 'unsupported' | 'error';

export type VoiceLifecycleState =
  | 'idle'
  | 'requesting_permission'
  | 'listening'
  | 'review_ready'
  | 'speaking'
  | 'unsupported'
  | 'error';

export type VoiceMicrophonePermissionState = 'prompt' | 'granted' | 'denied' | 'unknown';

export interface VoiceCapabilities {
  speechRecognitionSupported: boolean;
  speechSynthesisSupported: boolean;
  isSecureContext: boolean;
  microphonePermission: VoiceMicrophonePermissionState;
}

export type VoiceErrorCode =
  | 'UNSUPPORTED_BROWSER'
  | 'INSECURE_CONTEXT'
  | 'PERMISSION_DENIED'
  | 'NO_MICROPHONE'
  | 'NO_SPEECH'
  | 'NETWORK_UNAVAILABLE'
  | 'RECOGNITION_ABORTED'
  | 'SYNTHESIS_FAILED'
  | 'BUDGET_BLOCKED'
  | 'UNKNOWN_ERROR';

export interface VoiceError {
  code: VoiceErrorCode;
  message: string;
  recoverable: boolean;
  rawCode?: string;
}

export interface VoiceTranscriptSegment {
  text: string;
  isFinal: boolean;
  confidence?: number;
}

export interface VoiceTranscriptSnapshot {
  interimText: string;
  finalText: string;
  language: VoiceLanguage;
}

export interface VoicePreferences {
  language: VoiceLanguage;
  listeningMode: VoiceListeningMode;
  autoSend: boolean;
  autoSpeak: boolean;
}

export type VoicePreferencesPatch = Partial<VoicePreferences>;

export interface VoiceSafetyGuardrails {
  readonly manualReviewDefault: true;
  readonly backgroundListeningAllowed: false;
  readonly confirmationRequiredForDelete: true;
  readonly paidSpeechApiAllowed: false;
}

export const VOICE_SAFETY_GUARDRAILS: VoiceSafetyGuardrails = {
  manualReviewDefault: true,
  backgroundListeningAllowed: false,
  confirmationRequiredForDelete: true,
  paidSpeechApiAllowed: false,
} as const;

export interface VoiceInteractionState {
  recognitionState: VoiceRecognitionState;
  synthesisState: VoiceSynthesisState;
  lifecycleState: VoiceLifecycleState;
  capabilities: VoiceCapabilities;
  transcript: VoiceTranscriptSnapshot;
  activeSpeechMessageId: string | null;
  error: VoiceError | null;
}

/**
 * Browser-agnostic structural types for Web Speech `SpeechRecognition` (`webkitSpeechRecognition`),
 * enabling strongly typed runtime adapters and deterministic offline tests without DOM lib casts.
 */
export interface SpeechRecognitionAlternativeLike {
  readonly transcript: string;
  readonly confidence: number;
}

export interface SpeechRecognitionResultLike {
  readonly isFinal: boolean;
  readonly length: number;
  item(index: number): SpeechRecognitionAlternativeLike;
  readonly [index: number]: SpeechRecognitionAlternativeLike | undefined;
}

export interface SpeechRecognitionResultListLike {
  readonly length: number;
  item(index: number): SpeechRecognitionResultLike;
  readonly [index: number]: SpeechRecognitionResultLike | undefined;
}

export interface SpeechRecognitionResultEventLike {
  readonly resultIndex: number;
  readonly results: SpeechRecognitionResultListLike;
}

export interface SpeechRecognitionErrorEventLike {
  readonly error: string;
  readonly message?: string;
}

export interface SpeechRecognitionInstanceLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onresult: ((event: SpeechRecognitionResultEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

export type SpeechRecognitionConstructorLike = new () => SpeechRecognitionInstanceLike;

/**
 * Type guard verifying whether an unknown value is a supported Planora `VoiceLanguage`.
 */
export function isVoiceLanguage(value: unknown): value is VoiceLanguage {
  return value === 'en-IN' || value === 'hi-IN';
}

/**
 * Type guard verifying whether an unknown value is a supported Planora `VoiceListeningMode`.
 */
export function isVoiceListeningMode(value: unknown): value is VoiceListeningMode {
  return value === 'push-to-talk' || value === 'continuous';
}
