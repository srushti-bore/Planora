import { NextResponse } from 'next/server';
import { getCurrentUserId } from '@/lib/current-user';
import { getEnv } from '@/lib/env';
import { handleRoute } from '@/lib/http';
import { taskService } from '@/services/task.service';

export const GET = handleRoute(async () => {
  const userId = getCurrentUserId();
  const { APP_TIMEZONE } = getEnv();
  const result = await taskService.getToday(userId, APP_TIMEZONE);
  return NextResponse.json(result, { status: 200 });
});
