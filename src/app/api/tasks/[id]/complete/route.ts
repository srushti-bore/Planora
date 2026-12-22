import { NextResponse } from 'next/server';
import { requireCurrentUserId } from '@/lib/current-user';
import { handleRoute } from '@/lib/http';
import { taskService } from '@/services/task.service';
import { taskIdSchema } from '@/validation/task.schema';

interface RouteParams {
  params: Promise<{ id: string }>;
}

export const POST = handleRoute(async (_request, _ctx, routeParams: RouteParams) => {
  const { id: rawId } = await routeParams.params;
  const id = taskIdSchema.parse(rawId);
  const result = await taskService.completeOccurrence(await requireCurrentUserId(), id);
  return NextResponse.json(result, { status: 200 });
});
