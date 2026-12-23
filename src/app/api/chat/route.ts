import { runChat } from '@/agent/run-chat';
import { requireCurrentUserId } from '@/lib/current-user';
import { handleRoute, parseJsonBody } from '@/lib/http';
import { CHAT_RATE_LIMIT_MAX, CHAT_RATE_LIMIT_WINDOW_MS, enforceRateLimit } from '@/lib/rate-limit';
import { chatRequestSchema } from '@/validation/chat.schema';

export const POST = handleRoute(async (request, { requestId }) => {
  const userId = await requireCurrentUserId();
  enforceRateLimit({
    key: `chat:${userId}`,
    limit: CHAT_RATE_LIMIT_MAX,
    windowMs: CHAT_RATE_LIMIT_WINDOW_MS,
    message: 'Too many chat requests. Please wait a minute before sending another message.',
  });

  const body = await parseJsonBody(request);
  const input = chatRequestSchema.parse(body);

  return runChat({
    input,
    userId,
    requestId,
    abortSignal: request.signal,
  });
});
