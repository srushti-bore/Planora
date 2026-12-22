import { NextResponse } from 'next/server';
import { clearSessionCookie } from '@/lib/auth-cookies';
import { requireCurrentUserId } from '@/lib/current-user';
import { handleRoute } from '@/lib/http';
import { authService } from '@/services/auth.service';

export const POST = handleRoute(async () => {
  const userId = await requireCurrentUserId();
  await authService.logoutAll(userId);
  const response = NextResponse.json({ ok: true }, { status: 200 });
  clearSessionCookie(response);
  return response;
});
