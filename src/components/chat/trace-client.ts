import type { ToolCallLogDto } from '@/validation/trace.schema';

export const TRACES_URL = '/api/traces';

export function buildTracesUrl(conversationId: string | null): string {
  return conversationId
    ? `${TRACES_URL}?conversationId=${encodeURIComponent(conversationId)}`
    : TRACES_URL;
}

export async function fetchTraces(url: string): Promise<ToolCallLogDto[]> {
  const response = await fetch(url, { cache: 'no-store' });
  if (!response.ok) {
    let message = `Request failed with status ${response.status}`;
    try {
      const payload = (await response.json()) as { error?: { message?: string } };
      if (payload?.error?.message) {
        message = payload.error.message;
      }
    } catch {
      // ignore non-JSON body
    }
    throw new Error(message);
  }
  const data = (await response.json()) as { traces?: ToolCallLogDto[] };
  return Array.isArray(data.traces) ? data.traces : [];
}
