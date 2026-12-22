import { NextResponse } from 'next/server';
import { requireCurrentUserId } from '@/lib/current-user';
import { handleRoute, parseJsonBody } from '@/lib/http';
import { taskService } from '@/services/task.service';
import { assignTaskTagsSchema } from '@/validation/tag.schema';
import { taskIdSchema } from '@/validation/task.schema';

interface RouteParams {
  params: Promise<{ id: string }>;
}

export const POST = handleRoute(async (request, _ctx, routeParams: RouteParams) => {
  const { id: rawId } = await routeParams.params;
  const id = taskIdSchema.parse(rawId);
  const body = await parseJsonBody(request);
  const input = assignTaskTagsSchema.parse(body);
  const task = await taskService.addTags(await requireCurrentUserId(), id, input.tagIds);
  return NextResponse.json({ task }, { status: 200 });
});
