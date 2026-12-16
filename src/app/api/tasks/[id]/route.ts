import { NextResponse } from 'next/server';
import { getCurrentUserId } from '@/lib/current-user';
import { handleRoute, parseJsonBody } from '@/lib/http';
import { taskService } from '@/services/task.service';
import { taskIdSchema, updateTaskSchema } from '@/validation/task.schema';

interface RouteParams {
  params: Promise<{ id: string }>;
}

export const GET = handleRoute(async (_request, _ctx, routeParams: RouteParams) => {
  const { id: rawId } = await routeParams.params;
  const id = taskIdSchema.parse(rawId);
  const task = await taskService.getById(getCurrentUserId(), id);
  return NextResponse.json({ task }, { status: 200 });
});

export const PATCH = handleRoute(async (request, _ctx, routeParams: RouteParams) => {
  const { id: rawId } = await routeParams.params;
  const id = taskIdSchema.parse(rawId);
  const body = await parseJsonBody(request);
  const input = updateTaskSchema.parse(body);
  const task = await taskService.update(getCurrentUserId(), id, input);
  return NextResponse.json({ task }, { status: 200 });
});

export const DELETE = handleRoute(async (_request, _ctx, routeParams: RouteParams) => {
  const { id: rawId } = await routeParams.params;
  const id = taskIdSchema.parse(rawId);
  await taskService.delete(getCurrentUserId(), id);
  return new NextResponse(null, { status: 204 });
});
