import { ForbiddenError } from './errors';

const MUTATING_METHODS = new Set(['POST', 'PATCH', 'PUT', 'DELETE']);

/**
 * Validates Origin/Host consistency on mutating API requests as CSRF defense-in-depth
 * alongside HttpOnly + SameSite=Lax session cookies (`AUTH_ARCHITECTURE.md` §2.3).
 */
export function validateSameOriginMutation(request: Request): void {
  if (!MUTATING_METHODS.has(request.method.toUpperCase())) {
    return;
  }

  const originHeader = request.headers.get('origin');
  if (!originHeader) {
    return;
  }

  let originHost: string;
  try {
    const parsed = new URL(originHeader);
    originHost = parsed.host.toLowerCase();
  } catch {
    throw new ForbiddenError('Cross-origin request rejected');
  }

  const forwardedHost = request.headers.get('x-forwarded-host')?.split(',')[0]?.trim();
  const hostHeader = request.headers.get('host')?.trim();
  let expectedHost = (forwardedHost || hostHeader || '').toLowerCase();

  if (!expectedHost) {
    try {
      expectedHost = new URL(request.url).host.toLowerCase();
    } catch {
      expectedHost = '';
    }
  }

  if (!expectedHost || originHost !== expectedHost) {
    throw new ForbiddenError('Cross-origin request rejected');
  }
}
