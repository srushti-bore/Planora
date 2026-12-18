import { NextResponse } from 'next/server';
import { getCurrentUserId } from '@/lib/current-user';
import { handleRoute, parseJsonBody } from '@/lib/http';
import { usageService } from '@/services/usage.service';

export const GET = handleRoute(async (request) => {
  const url = new URL(request.url);
  const rawQuery: Record<string, string> = {};
  for (const [key, value] of url.searchParams.entries()) {
    rawQuery[key] = value;
  }

  const result = await usageService.getUsageSummaryAndHistory(getCurrentUserId(), rawQuery);
  return NextResponse.json(result, { status: 200 });
});

export const DELETE = handleRoute(async (request) => {
  const body = await parseJsonBody(request);
  const result = await usageService.deleteAllUsageRecords(getCurrentUserId(), body);
  return NextResponse.json(result, { status: 200 });
});
