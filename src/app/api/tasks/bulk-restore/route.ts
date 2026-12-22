import { NextResponse } from 'next/server';
import { requireCurrentUserId } from '@/lib/current-user';
import { handleRoute, parseJsonBody } from '@/lib/http';
import { taskService } from '@/services/task.service';
import { bulkRestoreTasksSchema } from '@/validation/task.schema';

export const POST = handleRoute(async (request) => {
  const userId = await requireCurrentUserId();
  const body = await parseJsonBody(request);
  const { taskIds, reactivateRuleIds, revertSpawnedTaskIds } = bulkRestoreTasksSchema.parse(body);
  const result = await taskService.bulkRestore(userId, taskIds, {
    reactivateRuleIds,
    revertSpawnedTaskIds,
  });
  return NextResponse.json(result, { status: 200 });
});
