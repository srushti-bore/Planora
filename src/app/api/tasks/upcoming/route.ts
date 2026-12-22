import { NextResponse } from 'next/server';
import { requireCurrentUserId } from '@/lib/current-user';
import { getEnv } from '@/lib/env';
import { handleRoute } from '@/lib/http';
import { taskService } from '@/services/task.service';
import { upcomingTasksQuerySchema } from '@/validation/task.schema';

export const GET = handleRoute(async (request) => {
  const userId = await requireCurrentUserId();
  const { APP_TIMEZONE } = getEnv();
  const url = new URL(request.url);
  const rawParams = Object.fromEntries(url.searchParams.entries());
  const query = upcomingTasksQuerySchema.parse(rawParams);
  const result = await taskService.getUpcoming(userId, query, APP_TIMEZONE);
  return NextResponse.json(result, { status: 200 });
});
