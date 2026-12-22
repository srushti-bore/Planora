import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { clearSessionCookie } from '@/lib/auth-cookies';
import { handleRoute } from '@/lib/http';
import { authService } from '@/services/auth.service';
import { SESSION_COOKIE_NAME } from '@/validation/auth.schema';

export const POST = handleRoute(async () => {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  await authService.logout(token);
  const response = NextResponse.json({ ok: true }, { status: 200 });
  clearSessionCookie(response);
  return response;
});
