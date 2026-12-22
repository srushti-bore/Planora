import { runChat } from '@/agent/run-chat';
import { requireCurrentUserId } from '@/lib/current-user';
import { handleRoute, parseJsonBody } from '@/lib/http';
import { chatRequestSchema } from '@/validation/chat.schema';

export const POST = handleRoute(async (request, { requestId }) => {
  const body = await parseJsonBody(request);
  const input = chatRequestSchema.parse(body);

  return runChat({
    input,
    userId: await requireCurrentUserId(),
    requestId,
    abortSignal: request.signal,
  });
});
