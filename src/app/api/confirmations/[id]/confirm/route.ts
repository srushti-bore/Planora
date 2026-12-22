import { NextResponse } from 'next/server';
import { requireCurrentUserId } from '@/lib/current-user';
import { handleRoute } from '@/lib/http';
import { confirmationService } from '@/services/confirmation.service';
import { confirmationIdSchema } from '@/validation/confirmation.schema';

interface RouteParams {
  params: Promise<{ id: string }>;
}

export const POST = handleRoute(async (_request, _ctx, routeParams: RouteParams) => {
  const { id: rawId } = await routeParams.params;
  const id = confirmationIdSchema.parse(rawId);
  const result = await confirmationService.confirm(await requireCurrentUserId(), id);
  return NextResponse.json(result, { status: 200 });
});
