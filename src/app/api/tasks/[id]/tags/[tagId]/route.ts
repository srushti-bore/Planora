import { NextResponse } from 'next/server';
import { requireCurrentUserId } from '@/lib/current-user';
import { handleRoute } from '@/lib/http';
import { taskService } from '@/services/task.service';
import { tagIdSchema } from '@/validation/tag.schema';
import { taskIdSchema } from '@/validation/task.schema';

interface RouteParams {
  params: Promise<{ id: string; tagId: string }>;
}

export const DELETE = handleRoute(async (_request, _ctx, routeParams: RouteParams) => {
  const { id: rawId, tagId: rawTagId } = await routeParams.params;
  const id = taskIdSchema.parse(rawId);
  const tagId = tagIdSchema.parse(rawTagId);
  const task = await taskService.removeTag(await requireCurrentUserId(), id, tagId);
  return NextResponse.json({ task }, { status: 200 });
});
