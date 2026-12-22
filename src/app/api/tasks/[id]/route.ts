import { NextResponse } from 'next/server';
import { requireCurrentUserId } from '@/lib/current-user';
import { getEnv } from '@/lib/env';
import { handleRoute, parseJsonBody } from '@/lib/http';
import { taskService } from '@/services/task.service';
import { recurrenceScopeSchema } from '@/validation/recurrence.schema';
import { taskIdSchema, updateTaskSchema } from '@/validation/task.schema';

interface RouteParams {
  params: Promise<{ id: string }>;
}

export const GET = handleRoute(async (_request, _ctx, routeParams: RouteParams) => {
  const { id: rawId } = await routeParams.params;
  const id = taskIdSchema.parse(rawId);
  const task = await taskService.getById(await requireCurrentUserId(), id);
  return NextResponse.json({ task }, { status: 200 });
});

export const PATCH = handleRoute(async (request, _ctx, routeParams: RouteParams) => {
  const { id: rawId } = await routeParams.params;
  const id = taskIdSchema.parse(rawId);
  const { APP_TIMEZONE } = getEnv();
  const body = await parseJsonBody(request);
  const input = updateTaskSchema.parse(body);
  const task = await taskService.update(await requireCurrentUserId(), id, input, APP_TIMEZONE);
  return NextResponse.json({ task }, { status: 200 });
});

export const DELETE = handleRoute(async (request, _ctx, routeParams: RouteParams) => {
  const { id: rawId } = await routeParams.params;
  const id = taskIdSchema.parse(rawId);
  const url = new URL(request.url);
  const rawScope = url.searchParams.get('scope');
  const scope = rawScope !== null ? recurrenceScopeSchema.parse(rawScope) : 'occurrence';
  await taskService.delete(await requireCurrentUserId(), id, scope);
  return new NextResponse(null, { status: 204 });
});
