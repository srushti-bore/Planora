import { NextResponse } from 'next/server';
import { attachSessionCookie } from '@/lib/auth-cookies';
import { handleRoute, parseJsonBody } from '@/lib/http';
import { authService } from '@/services/auth.service';
import { loginSchema } from '@/validation/auth.schema';

export const POST = handleRoute(async (req) => {
  const body = await parseJsonBody(req);
  const input = loginSchema.parse(body);
  const result = await authService.login(input);
  const response = NextResponse.json({ user: result.user }, { status: 200 });
  attachSessionCookie(response, result.sessionToken, result.expiresAt);
  return response;
});
