import { NextResponse } from 'next/server';
import { requireCurrentUserId } from '@/lib/current-user';
import { handleRoute, parseJsonBody } from '@/lib/http';
import { taskService } from '@/services/task.service';
import { bulkTrashTasksSchema } from '@/validation/task.schema';

export const POST = handleRoute(async (request) => {
  const userId = await requireCurrentUserId();
  const body = await parseJsonBody(request);
  const { taskIds, recurrenceScope } = bulkTrashTasksSchema.parse(body);
  const result = await taskService.bulkTrash(userId, taskIds, recurrenceScope ?? 'occurrence');
  return NextResponse.json(result, { status: 200 });
});
