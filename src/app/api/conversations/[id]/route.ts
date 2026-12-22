import { NextResponse } from 'next/server';
import { requireCurrentUserId } from '@/lib/current-user';
import { handleRoute, parseJsonBody } from '@/lib/http';
import { conversationService } from '@/services/conversation.service';
import { conversationIdSchema, renameConversationSchema } from '@/validation/conversation.schema';

interface RouteParams {
  params: Promise<{ id: string }>;
}

export const GET = handleRoute(async (_request, _ctx, routeParams: RouteParams) => {
  const { id: rawId } = await routeParams.params;
  const id = conversationIdSchema.parse(rawId);
  const detail = await conversationService.getDetail(await requireCurrentUserId(), id);
  return NextResponse.json(detail, { status: 200 });
});

export const PATCH = handleRoute(async (request, _ctx, routeParams: RouteParams) => {
  const { id: rawId } = await routeParams.params;
  const id = conversationIdSchema.parse(rawId);
  const body = await parseJsonBody(request);
  const input = renameConversationSchema.parse(body);
  const conversation = await conversationService.rename(await requireCurrentUserId(), id, input);
  return NextResponse.json({ conversation }, { status: 200 });
});

export const DELETE = handleRoute(async (_request, _ctx, routeParams: RouteParams) => {
  const { id: rawId } = await routeParams.params;
  const id = conversationIdSchema.parse(rawId);
  await conversationService.delete(await requireCurrentUserId(), id);
  return new NextResponse(null, { status: 204 });
});
