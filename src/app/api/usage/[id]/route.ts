import { NextResponse } from 'next/server';
import { getCurrentUserId } from '@/lib/current-user';
import { handleRoute } from '@/lib/http';
import { usageService } from '@/services/usage.service';
import { usageIdParamSchema } from '@/validation/usage.schema';

interface RouteParams {
  params: Promise<{ id: string }>;
}

export const DELETE = handleRoute(async (_request, _ctx, routeParams: RouteParams) => {
  const { id: rawId } = await routeParams.params;
  const { id } = usageIdParamSchema.parse({ id: rawId });
  await usageService.deleteUsageRecord(getCurrentUserId(), id);
  return new NextResponse(null, { status: 204 });
});
