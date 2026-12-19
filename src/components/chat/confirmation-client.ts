import type {
  CancelActionResponseDto,
  ConfirmActionResponseDto,
  PendingActionDto,
} from '@/validation/confirmation.schema';

export const CONFIRMATIONS_URL = '/api/confirmations';

export class ConfirmationApiError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly actionStatus?: string;

  constructor(message: string, status: number, code?: string, actionStatus?: string) {
    super(message);
    this.name = 'ConfirmationApiError';
    this.status = status;
    this.code = code;
    this.actionStatus = actionStatus;
  }
}

export function buildConfirmationsUrl(conversationId: string | null): string {
  return conversationId
    ? `${CONFIRMATIONS_URL}?conversationId=${encodeURIComponent(conversationId)}`
    : CONFIRMATIONS_URL;
}

async function parseConfirmationError(response: Response): Promise<ConfirmationApiError> {
  try {
    const payload = (await response.json()) as {
      error?: {
        code?: string;
        message?: string;
        details?: { status?: string };
      };
    };
    const msg = payload?.error?.message ?? `Request failed with status ${response.status}`;
    return new ConfirmationApiError(
      msg,
      response.status,
      payload?.error?.code,
      payload?.error?.details?.status,
    );
  } catch {
    return new ConfirmationApiError(
      `Request failed with status ${response.status}`,
      response.status,
    );
  }
}

export async function fetchConfirmations(url: string): Promise<PendingActionDto[]> {
  const response = await fetch(url, { cache: 'no-store' });
  if (!response.ok) {
    throw await parseConfirmationError(response);
  }
  const data = (await response.json()) as { actions?: PendingActionDto[] };
  return Array.isArray(data.actions) ? data.actions : [];
}

export async function confirmPendingAction(id: string): Promise<ConfirmActionResponseDto> {
  const response = await fetch(`${CONFIRMATIONS_URL}/${encodeURIComponent(id)}/confirm`, {
    method: 'POST',
  });
  if (!response.ok) {
    throw await parseConfirmationError(response);
  }
  return (await response.json()) as ConfirmActionResponseDto;
}

export async function cancelPendingAction(id: string): Promise<CancelActionResponseDto> {
  const response = await fetch(`${CONFIRMATIONS_URL}/${encodeURIComponent(id)}/cancel`, {
    method: 'POST',
  });
  if (!response.ok) {
    throw await parseConfirmationError(response);
  }
  return (await response.json()) as CancelActionResponseDto;
}
