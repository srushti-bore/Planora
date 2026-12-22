import { NextResponse } from 'next/server';
import { requireCurrentUserId } from '@/lib/current-user';
import { ValidationError } from '@/lib/errors';
import { handleRoute } from '@/lib/http';
import { conversationService } from '@/services/conversation.service';
import { createConversationSchema } from '@/validation/conversation.schema';

async function parseOptionalJsonObject(request: Request): Promise<unknown> {
  const raw = await request.text();
  if (!raw.trim()) {
    return {};
  }
  try {
    return JSON.parse(raw);
  } catch {
    throw new ValidationError('Invalid JSON request body');
  }
}

export const GET = handleRoute(async () => {
  const conversations = await conversationService.list(await requireCurrentUserId());
  return NextResponse.json({ conversations }, { status: 200 });
});

export const POST = handleRoute(async (request) => {
  const body = await parseOptionalJsonObject(request);
  const input = createConversationSchema.parse(body);
  const conversation = await conversationService.create(await requireCurrentUserId(), input);
  return NextResponse.json({ conversation }, { status: 201 });
});
