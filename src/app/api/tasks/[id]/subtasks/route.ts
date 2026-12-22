import { NextResponse } from 'next/server';
import { requireCurrentUserId } from '@/lib/current-user';
import { handleRoute, parseJsonBody } from '@/lib/http';
import { subtaskService } from '@/services/subtask.service';
import { createSubtaskSchema } from '@/validation/subtask.schema';
import { taskIdSchema } from '@/validation/task.schema';

interface RouteParams {
  params: Promise<{ id: string }>;
}

export const GET = handleRoute(async (_request, _ctx, routeParams: RouteParams) => {
  const { id: rawId } = await routeParams.params;
  const taskId = taskIdSchema.parse(rawId);
  const result = await subtaskService.list(await requireCurrentUserId(), taskId);
  return NextResponse.json(result, { status: 200 });
});

export const POST = handleRoute(async (request, _ctx, routeParams: RouteParams) => {
  const { id: rawId } = await routeParams.params;
  const taskId = taskIdSchema.parse(rawId);
  const body = await parseJsonBody(request);
  const input = createSubtaskSchema.parse(body);
  const result = await subtaskService.create(await requireCurrentUserId(), taskId, input);
  return NextResponse.json(result, { status: 201 });
});
