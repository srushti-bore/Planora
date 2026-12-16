import { NextResponse } from 'next/server';
import { getCurrentUserId } from '@/lib/current-user';
import { handleRoute, parseJsonBody } from '@/lib/http';
import { tagService } from '@/services/tag.service';
import { tagIdSchema, updateTagSchema } from '@/validation/tag.schema';

interface RouteParams {
  params: Promise<{ id: string }>;
}

export const GET = handleRoute(async (_request, _ctx, routeParams: RouteParams) => {
  const { id: rawId } = await routeParams.params;
  const id = tagIdSchema.parse(rawId);
  const tag = await tagService.getById(getCurrentUserId(), id);
  return NextResponse.json({ tag }, { status: 200 });
});

export const PATCH = handleRoute(async (request, _ctx, routeParams: RouteParams) => {
  const { id: rawId } = await routeParams.params;
  const id = tagIdSchema.parse(rawId);
  const body = await parseJsonBody(request);
  const input = updateTagSchema.parse(body);
  const tag = await tagService.update(getCurrentUserId(), id, input);
  return NextResponse.json({ tag }, { status: 200 });
});

export const DELETE = handleRoute(async (_request, _ctx, routeParams: RouteParams) => {
  const { id: rawId } = await routeParams.params;
  const id = tagIdSchema.parse(rawId);
  await tagService.delete(getCurrentUserId(), id);
  return new NextResponse(null, { status: 204 });
});
