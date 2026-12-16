import { NextResponse } from 'next/server';
import { getCurrentUserId } from '@/lib/current-user';
import { handleRoute, parseJsonBody } from '@/lib/http';
import { taskService } from '@/services/task.service';
import { createTaskSchema, listTasksQuerySchema } from '@/validation/task.schema';

export const GET = handleRoute(async (request) => {
  const userId = getCurrentUserId();
  const url = new URL(request.url);
  const rawParams = Object.fromEntries(url.searchParams.entries());
  const query = listTasksQuerySchema.parse(rawParams);
  const tasks = await taskService.list(userId, query);
  return NextResponse.json({ tasks }, { status: 200 });
});

export const POST = handleRoute(async (request) => {
  const userId = getCurrentUserId();
  const body = await parseJsonBody(request);
  const input = createTaskSchema.parse(body);
  const task = await taskService.create(userId, input);
  return NextResponse.json({ task }, { status: 201 });
});
