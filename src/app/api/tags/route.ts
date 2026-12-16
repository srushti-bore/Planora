import { NextResponse } from 'next/server';
import { getCurrentUserId } from '@/lib/current-user';
import { handleRoute, parseJsonBody } from '@/lib/http';
import { tagService } from '@/services/tag.service';
import { createTagSchema } from '@/validation/tag.schema';

export const GET = handleRoute(async () => {
  const userId = getCurrentUserId();
  const tags = await tagService.list(userId);
  return NextResponse.json({ tags }, { status: 200 });
});

export const POST = handleRoute(async (request) => {
  const userId = getCurrentUserId();
  const body = await parseJsonBody(request);
  const input = createTagSchema.parse(body);
  const tag = await tagService.create(userId, input);
  return NextResponse.json({ tag }, { status: 201 });
});
