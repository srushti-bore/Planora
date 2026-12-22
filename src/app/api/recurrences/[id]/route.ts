import { NextResponse } from 'next/server';
import { requireCurrentUserId } from '@/lib/current-user';
import { handleRoute, parseJsonBody } from '@/lib/http';
import { recurrenceService } from '@/services/recurrence.service';
import { recurrenceIdSchema, updateRecurrenceRuleSchema } from '@/validation/recurrence.schema';

interface RouteParams {
  params: Promise<{ id: string }>;
}

export const PATCH = handleRoute(async (request, _ctx, routeParams: RouteParams) => {
  const { id: rawId } = await routeParams.params;
  const id = recurrenceIdSchema.parse(rawId);
  const body = await parseJsonBody(request);
  const input = updateRecurrenceRuleSchema.parse(body);
  const recurrence = await recurrenceService.update(await requireCurrentUserId(), id, input);
  return NextResponse.json({ recurrence }, { status: 200 });
});

export const DELETE = handleRoute(async (_request, _ctx, routeParams: RouteParams) => {
  const { id: rawId } = await routeParams.params;
  const id = recurrenceIdSchema.parse(rawId);
  await recurrenceService.stop(await requireCurrentUserId(), id);
  return new NextResponse(null, { status: 204 });
});
