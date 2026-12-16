export const LOCAL_USER_ID = 'local-user';

/**
 * Returns the active user identifier.
 * In v1 (no auth), always returns LOCAL_USER_ID; future auth swaps this single boundary.
 */
export function getCurrentUserId(): string {
  return LOCAL_USER_ID;
}
