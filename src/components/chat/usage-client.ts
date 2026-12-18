import type { UsageHistoryResponseDto } from '@/validation/usage.schema';

export const USAGE_URL = '/api/usage';

export interface ParsedChatError {
  code: string;
  message: string;
  isBudgetBlocked: boolean;
}

async function readApiErrorMessage(response: Response): Promise<string> {
  try {
    const payload = (await response.json()) as { error?: { message?: string } };
    if (payload?.error?.message) {
      return payload.error.message;
    }
  } catch {
    // Ignore non-JSON error responses
  }
  return `Request failed with status ${response.status}`;
}

export async function fetchUsageHistory(url: string): Promise<UsageHistoryResponseDto> {
  const response = await fetch(url, { cache: 'no-store' });
  if (!response.ok) {
    throw new Error(await readApiErrorMessage(response));
  }
  return (await response.json()) as UsageHistoryResponseDto;
}

export async function deleteUsageRecord(id: string): Promise<void> {
  const response = await fetch(`/api/usage/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  if (!response.ok) {
    throw new Error(await readApiErrorMessage(response));
  }
}

export async function deleteAllUsageRecords(): Promise<{ deletedCount: number }> {
  const response = await fetch(USAGE_URL, {
    method: 'DELETE',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ confirm: true }),
  });
  if (!response.ok) {
    throw new Error(await readApiErrorMessage(response));
  }
  return (await response.json()) as { deletedCount: number };
}

/**
 * Extracts a safe user-facing error summary from an AI SDK Error without leaking raw JSON payloads.
 */
export function parseChatClientError(err: Error | undefined): ParsedChatError | null {
  if (!err) {
    return null;
  }

  const raw = err.message.trim();
  if (raw.startsWith('{')) {
    try {
      const parsed = JSON.parse(raw) as { error?: { code?: string; message?: string } };
      const code = parsed?.error?.code ?? 'CHAT_ERROR';
      const message =
        parsed?.error?.message ?? 'Unable to complete AI request right now. Please try again.';
      return {
        code,
        message,
        isBudgetBlocked: code === 'BUDGET_EXCEEDED',
      };
    } catch {
      // Fall through to sanitized fallback
    }
  }

  return {
    code: 'CHAT_ERROR',
    message: raw || 'Unable to complete AI request right now. Please try again.',
    isBudgetBlocked: raw.toLowerCase().includes('monthly ai usage budget'),
  };
}
