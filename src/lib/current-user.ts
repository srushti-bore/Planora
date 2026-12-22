import { authService } from '@/services/auth.service';
import { SESSION_COOKIE_NAME, type AuthUserDto } from '@/validation/auth.schema';

/**
 * Explicit local CLI/legacy fixture user identifier.
 * Never used as an API authentication fallback.
 */
export const LOCAL_USER_ID = 'local-user';

/**
 * Resolves the currently authenticated user from the HttpOnly session cookie.
 * Throws UnauthorizedError (HTTP 401) if the cookie is missing, invalid, expired, or revoked.
 */
export async function requireCurrentUser(): Promise<AuthUserDto> {
  const { cookies } = await import('next/headers');
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const session = await authService.authenticateSessionToken(token);
  return session.user;
}

/**
 * Resolves the authenticated user ID from the HttpOnly session cookie.
 * Throws UnauthorizedError (HTTP 401) when unauthenticated.
 */
export async function requireCurrentUserId(): Promise<string> {
  const user = await requireCurrentUser();
  return user.id;
}
