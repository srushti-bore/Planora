import { NextResponse } from 'next/server';
import { requireCurrentUserId } from '@/lib/current-user';
import { handleRoute, parseJsonBody } from '@/lib/http';
import { subtaskService } from '@/services/subtask.service';
import { subtaskIdSchema, updateSubtaskSchema } from '@/validation/subtask.schema';
import { taskIdSchema } from '@/validation/task.schema';

interface RouteParams {
  params: Promise<{ id: string; subtaskId: string }>;
}

export const PATCH = handleRoute(async (request, _ctx, routeParams: RouteParams) => {
  const { id: rawId, subtaskId: rawSubtaskId } = await routeParams.params;
  const taskId = taskIdSchema.parse(rawId);
  const subtaskId = subtaskIdSchema.parse(rawSubtaskId);
  const body = await parseJsonBody(request);
  const input = updateSubtaskSchema.parse(body);
  const result = await subtaskService.update(await requireCurrentUserId(), taskId, subtaskId, input);
  return NextResponse.json(result, { status: 200 });
});

export const DELETE = handleRoute(async (_request, _ctx, routeParams: RouteParams) => {
  const { id: rawId, subtaskId: rawSubtaskId } = await routeParams.params;
  const taskId = taskIdSchema.parse(rawId);
  const subtaskId = subtaskIdSchema.parse(rawSubtaskId);
  const task = await subtaskService.delete(await requireCurrentUserId(), taskId, subtaskId);
  return NextResponse.json({ task }, { status: 200 });
});
