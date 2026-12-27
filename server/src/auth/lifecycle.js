import {createHash} from 'node:crypto';

/** Account-lifecycle policy shared by the auth routes in app.js. */
export const LOCKOUT_THRESHOLD = 5;
export const LOCKOUT_DURATION_MS = 15 * 60_000;
export const RESET_TOKEN_TTL_MS = 30 * 60_000;

export const hashResetToken = token => createHash('sha256').update(String(token), 'utf8').digest('hex');

export function accountLocked(user, now = new Date()) {
  return Boolean(user?.account_locked_until && new Date(user.account_locked_until) > now);
}

/**
 * A token is stale when it was issued before a password change or a
 * logout-all. JWT iat has one-second granularity while timestamps are
 * millisecond precise, so password_changed_at gets a 1s grace window;
 * tokens_valid_after (set explicitly on change/logout-all) is exact.
 */
export function tokenStale(user, claims) {
  if (!claims || typeof claims.iat !== 'number') return false;
  const iatMs = claims.iat * 1000;
  if (user?.tokens_valid_after && iatMs < new Date(user.tokens_valid_after).getTime()) return true;
  if (user?.password_changed_at && iatMs < new Date(user.password_changed_at).getTime() - 1000) return true;
  return false;
}
