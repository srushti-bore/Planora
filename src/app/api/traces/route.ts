import { NextResponse } from 'next/server';
import { requireCurrentUserId } from '@/lib/current-user';
import { handleRoute } from '@/lib/http';
import { toolCallLogService } from '@/services/tool-call-log.service';
import { listTracesQuerySchema } from '@/validation/trace.schema';

export const GET = handleRoute(async (request) => {
  const url = new URL(request.url);
  const rawParams = Object.fromEntries(url.searchParams.entries());
  const query = listTracesQuerySchema.parse(rawParams);
  const traces = await toolCallLogService.list(await requireCurrentUserId(), query);
  return NextResponse.json({ traces }, { status: 200 });
});
