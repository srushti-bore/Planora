import { NextResponse } from 'next/server';
import { requireCurrentUserId } from '@/lib/current-user';
import { handleRoute } from '@/lib/http';
import { confirmationService } from '@/services/confirmation.service';
import { listConfirmationsQuerySchema } from '@/validation/confirmation.schema';

export const GET = handleRoute(async (request) => {
  const url = new URL(request.url);
  const rawParams = Object.fromEntries(url.searchParams.entries());
  const query = listConfirmationsQuerySchema.parse(rawParams);
  const actions = await confirmationService.list(await requireCurrentUserId(), query);
  return NextResponse.json({ actions }, { status: 200 });
});
