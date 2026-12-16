import { NextResponse } from 'next/server';
import { getCurrentUserId } from '@/lib/current-user';
import { handleRoute } from '@/lib/http';
import { taskService } from '@/services/task.service';
import { listTrashQuerySchema } from '@/validation/task.schema';

export const GET = handleRoute(async (request) => {
  const userId = getCurrentUserId();
  const url = new URL(request.url);
  const rawParams = Object.fromEntries(url.searchParams.entries());
  const query = listTrashQuerySchema.parse(rawParams);
  const tasks = await taskService.listTrash(userId, query);
  return NextResponse.json({ tasks }, { status: 200 });
});
