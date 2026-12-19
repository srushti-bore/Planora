import type {
  SpeechRecognitionConstructorLike,
  SpeechRecognitionErrorEventLike,
  SpeechRecognitionInstanceLike,
  SpeechRecognitionResultEventLike,
  VoiceCapabilities,
  VoiceError,
  VoiceLanguage,
  VoiceMicrophonePermissionState,
  VoiceRecognitionState,
} from '@/lib/voice/types';

export interface VoiceWindowLike {
  isSecureContext?: boolean;
  SpeechRecognition?: SpeechRecognitionConstructorLike;
  webkitSpeechRecognition?: SpeechRecognitionConstructorLike;
  speechSynthesis?: unknown;
}

const DEFAULT_SERVER_CAPABILITIES: Readonly<VoiceCapabilities> = Object.freeze({
  speechRecognitionSupported: false,
  speechSynthesisSupported: false,
  isSecureContext: false,
  microphonePermission: 'unknown',
});

let cachedCapabilitiesKey: string | null = null;
let cachedCapabilities: Readonly<VoiceCapabilities> = DEFAULT_SERVER_CAPABILITIES;

/**
 * Resolves the browser's native SpeechRecognition constructor (`SpeechRecognition` or `webkitSpeechRecognition`).
 * Never activates or opens the microphone.
 */
export function getSpeechRecognitionConstructor(
  win: VoiceWindowLike | undefined = typeof window !== 'undefined'
    ? (window as unknown as VoiceWindowLike)
    : undefined,
): SpeechRecognitionConstructorLike | null {
  if (!win) {
    return null;
  }
  const ctor = win.SpeechRecognition ?? win.webkitSpeechRecognition;
  return typeof ctor === 'function' ? ctor : null;
}

/**
 * Synchronously detects browser Web Speech APIs and secure-context readiness without touching mic permissions.
 */
export function detectVoiceCapabilities(
  win: VoiceWindowLike | undefined = typeof window !== 'undefined'
    ? (window as unknown as VoiceWindowLike)
    : undefined,
  permissionState: VoiceMicrophonePermissionState = 'unknown',
): VoiceCapabilities {
  if (!win) {
    return { ...DEFAULT_SERVER_CAPABILITIES };
  }

  const hasRecognitionCtor = getSpeechRecognitionConstructor(win) !== null;
  const isSecureContext = win.isSecureContext !== false;
  const hasSynthesis =
    typeof win.speechSynthesis === 'object' &&
    win.speechSynthesis !== null &&
    typeof SpeechSynthesisUtterance !== 'undefined';

  return {
    speechRecognitionSupported: hasRecognitionCtor && isSecureContext,
    speechSynthesisSupported: hasSynthesis,
    isSecureContext,
    microphonePermission: permissionState,
  };
}

/**
 * Returns a referentially cached capabilities snapshot suitable for React `useSyncExternalStore`.
 */
export function getVoiceCapabilitiesSnapshot(
  permissionState: VoiceMicrophonePermissionState = 'unknown',
): Readonly<VoiceCapabilities> {
  if (typeof window === 'undefined') {
    return DEFAULT_SERVER_CAPABILITIES;
  }
  const detected = detectVoiceCapabilities(window as unknown as VoiceWindowLike, permissionState);
  const key = `${detected.speechRecognitionSupported}|${detected.speechSynthesisSupported}|${detected.isSecureContext}|${detected.microphonePermission}`;
  if (key === cachedCapabilitiesKey) {
    return cachedCapabilities;
  }
  cachedCapabilitiesKey = key;
  cachedCapabilities = Object.freeze(detected);
  return cachedCapabilities;
}

export function getServerVoiceCapabilitiesSnapshot(): Readonly<VoiceCapabilities> {
  return DEFAULT_SERVER_CAPABILITIES;
}

/**
 * Safely queries current microphone permission status if `navigator.permissions` is available.
 * Never triggers a browser microphone permission prompt (`getUserMedia` is never called).
 */
export async function queryMicrophonePermission(): Promise<VoiceMicrophonePermissionState> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.permissions ||
    typeof navigator.permissions.query !== 'function'
  ) {
    return 'unknown';
  }
  try {
    const status = await navigator.permissions.query({
      name: 'microphone' as PermissionName,
    });
    if (status.state === 'granted' || status.state === 'denied' || status.state === 'prompt') {
      return status.state;
    }
  } catch {
    // Firefox / Safari may throw TypeError for 'microphone' PermissionName
  }
  return 'unknown';
}

/**
 * Maps raw Web Speech API error codes (`SpeechRecognitionErrorCode`) into friendly Planora VoiceError objects.
 */
export function mapSpeechRecognitionError(errorCode: string, message?: string): VoiceError {
  switch (errorCode) {
    case 'not-allowed':
    case 'service-not-allowed':
      return {
        code: 'PERMISSION_DENIED',
        message:
          'Microphone permission was denied. Allow mic access in browser site settings or type your message below.',
        recoverable: true,
        rawCode: errorCode,
      };
    case 'audio-capture':
      return {
        code: 'NO_MICROPHONE',
        message:
          'No active microphone was found. Check your audio input device or type your message below.',
        recoverable: true,
        rawCode: errorCode,
      };
    case 'no-speech':
      return {
        code: 'NO_SPEECH',
        message: 'No speech was detected. Speak clearly after starting the mic or type below.',
        recoverable: true,
        rawCode: errorCode,
      };
    case 'network':
      return {
        code: 'NETWORK_UNAVAILABLE',
        message:
          'Browser speech recognition service is unavailable right now. Text chat remains available.',
        recoverable: true,
        rawCode: errorCode,
      };
    case 'aborted':
      return {
        code: 'RECOGNITION_ABORTED',
        message: 'Voice input stopped.',
        recoverable: true,
        rawCode: errorCode,
      };
    default:
      return {
        code: 'UNKNOWN_ERROR',
        message: message?.trim() || 'Voice recognition encountered an unexpected browser error.',
        recoverable: true,
        rawCode: errorCode,
      };
  }
}

/**
 * Appends a finalized speech segment cleanly to existing composer draft text without destroying manual edits.
 */
export function appendTranscriptToDraft(existingDraft: string, spokenText: string): string {
  const cleanSpoken = spokenText.trim();
  if (!cleanSpoken) {
    return existingDraft;
  }
  if (!existingDraft.trim()) {
    return cleanSpoken;
  }
  const separator = /\s$/.test(existingDraft) ? '' : ' ';
  return `${existingDraft}${separator}${cleanSpoken}`;
}

export interface SpeechRecognitionSessionOptions {
  language: VoiceLanguage;
  continuous: boolean;
  constructorOverride?: SpeechRecognitionConstructorLike | null;
  onStateChange: (state: VoiceRecognitionState) => void;
  onInterimTranscript?: (interimText: string) => void;
  onFinalTranscript: (finalText: string) => void;
  onError: (error: VoiceError) => void;
  onEnded?: () => void;
}

export interface SpeechRecognitionController {
  start: () => boolean;
  stop: () => void;
  abort: () => void;
  dispose: () => void;
  getState: () => VoiceRecognitionState;
  isActive: () => boolean;
}

/**
 * Creates a bounded, leak-free Web Speech recognition session controller.
 * Enforces single active session (`isActive`), cleans up event listeners on teardown,
 * and maps browser errors cleanly without touching microphone APIs until `start()` is invoked.
 */
export function createSpeechRecognitionController(
  options: SpeechRecognitionSessionOptions,
): SpeechRecognitionController {
  let state: VoiceRecognitionState = 'idle';
  let activeInstance: SpeechRecognitionInstanceLike | null = null;
  let disposed = false;

  const setState = (next: VoiceRecognitionState) => {
    state = next;
    options.onStateChange(next);
  };

  const cleanupInstance = (instance: SpeechRecognitionInstanceLike | null) => {
    if (!instance) return;
    instance.onstart = null;
    instance.onresult = null;
    instance.onerror = null;
    instance.onend = null;
    if (activeInstance === instance) {
      activeInstance = null;
    }
  };

  const resolveConstructor = (): SpeechRecognitionConstructorLike | null => {
    if (options.constructorOverride !== undefined) {
      return options.constructorOverride;
    }
    return getSpeechRecognitionConstructor();
  };

  const handleResult = (event: SpeechRecognitionResultEventLike) => {
    let interimBuffer = '';
    let finalBuffer = '';

    const startIndex = Math.max(0, event.resultIndex);
    for (let i = startIndex; i < event.results.length; i += 1) {
      const result = event.results[i] ?? event.results.item(i);
      if (!result || result.length === 0) continue;
      const alt = result[0] ?? result.item(0);
      const transcript = alt?.transcript?.trim() ?? '';
      if (!transcript) continue;

      if (result.isFinal) {
        finalBuffer = finalBuffer ? `${finalBuffer} ${transcript}` : transcript;
      } else {
        interimBuffer = interimBuffer ? `${interimBuffer} ${transcript}` : transcript;
      }
    }

    options.onInterimTranscript?.(interimBuffer);
    if (finalBuffer) {
      options.onFinalTranscript(finalBuffer);
    }
  };

  return {
    getState: () => state,
    isActive: () =>
      activeInstance !== null || state === 'requesting_permission' || state === 'listening',

    start() {
      if (disposed) {
        return false;
      }
      if (activeInstance !== null || state === 'requesting_permission' || state === 'listening') {
        return false;
      }

      if (
        options.constructorOverride === undefined &&
        typeof window !== 'undefined' &&
        window.isSecureContext === false
      ) {
        setState('unsupported');
        options.onError({
          code: 'INSECURE_CONTEXT',
          message: 'Voice recognition requires HTTPS or localhost.',
          recoverable: false,
        });
        return false;
      }

      const RecognitionCtor = resolveConstructor();
      if (!RecognitionCtor) {
        setState('unsupported');
        options.onError({
          code: 'UNSUPPORTED_BROWSER',
          message:
            'Speech recognition is not supported in this browser. Use Chrome or Edge, or type below.',
          recoverable: false,
        });
        return false;
      }

      const instance = new RecognitionCtor();
      activeInstance = instance;
      instance.lang = options.language;
      instance.continuous = options.continuous;
      instance.interimResults = true;
      instance.maxAlternatives = 1;

      let receivedError = false;

      instance.onstart = () => {
        if (disposed || activeInstance !== instance) return;
        setState('listening');
      };

      instance.onresult = (event: SpeechRecognitionResultEventLike) => {
        if (disposed || activeInstance !== instance) return;
        handleResult(event);
      };

      instance.onerror = (event: SpeechRecognitionErrorEventLike) => {
        if (disposed || activeInstance !== instance) return;
        receivedError = true;
        options.onInterimTranscript?.('');
        const mapped = mapSpeechRecognitionError(event.error, event.message);
        if (mapped.code === 'RECOGNITION_ABORTED') {
          setState('idle');
          return;
        }
        setState('error');
        options.onError(mapped);
      };

      instance.onend = () => {
        if (activeInstance !== instance) {
          cleanupInstance(instance);
          return;
        }
        cleanupInstance(instance);
        options.onInterimTranscript?.('');
        if (!disposed && !receivedError) {
          setState('idle');
        }
        options.onEnded?.();
      };

      setState('requesting_permission');
      try {
        instance.start();
        return true;
      } catch (err) {
        cleanupInstance(instance);
        setState('error');
        options.onError({
          code: 'UNKNOWN_ERROR',
          message:
            err instanceof Error && err.message
              ? err.message
              : 'Unable to start browser speech recognition.',
          recoverable: true,
        });
        return false;
      }
    },

    stop() {
      if (!activeInstance) {
        return;
      }
      if (state === 'listening') {
        setState('processing');
      }
      try {
        activeInstance.stop();
      } catch {
        cleanupInstance(activeInstance);
        setState('idle');
      }
    },

    abort() {
      const instance = activeInstance;
      if (!instance) {
        if (state !== 'idle' && state !== 'unsupported') {
          setState('idle');
        }
        return;
      }
      options.onInterimTranscript?.('');
      cleanupInstance(instance);
      try {
        instance.abort();
      } catch {
        // ignore abort errors after detaching listeners
      }
      if (!disposed) {
        setState('idle');
      }
    },

    dispose() {
      disposed = true;
      const instance = activeInstance;
      cleanupInstance(instance);
      if (instance) {
        try {
          instance.abort();
        } catch {
          // ignore cleanup abort failures
        }
      }
    },
  };
}
