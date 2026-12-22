import { NextResponse } from 'next/server';
import { requireCurrentUser } from '@/lib/current-user';
import { handleRoute } from '@/lib/http';

export const GET = handleRoute(async () => {
  const user = await requireCurrentUser();
  return NextResponse.json({ user }, { status: 200 });
});
