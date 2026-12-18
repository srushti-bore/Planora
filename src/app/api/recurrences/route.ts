import { NextResponse } from 'next/server';
import { getCurrentUserId } from '@/lib/current-user';
import { handleRoute } from '@/lib/http';
import { recurrenceService } from '@/services/recurrence.service';

export const GET = handleRoute(async () => {
  const recurrences = await recurrenceService.list(getCurrentUserId());
  return NextResponse.json({ recurrences }, { status: 200 });
});
