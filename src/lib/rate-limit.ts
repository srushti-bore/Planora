import { RateLimitedError } from './errors';

export const CHAT_RATE_LIMIT_MAX = 20;
export const CHAT_RATE_LIMIT_WINDOW_MS = 60_000;
export const AUTH_RATE_LIMIT_MAX = 15;
export const AUTH_RATE_LIMIT_WINDOW_MS = 60_000;
const MAX_BUCKETS = 10_000;

interface RateLimitBucket {
  timestamps: number[];
  lastSeen: number;
}

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfterSeconds: number;
}

const buckets = new Map<string, RateLimitBucket>();

function pruneStaleBuckets(now: number, maxWindowMs: number): void {
  if (buckets.size < MAX_BUCKETS) {
    return;
  }
  const cutoff = now - maxWindowMs;
  for (const [key, bucket] of buckets.entries()) {
    if (bucket.lastSeen <= cutoff) {
      buckets.delete(key);
    }
  }
  // Hard cap eviction if still >= MAX_BUCKETS
  while (buckets.size >= MAX_BUCKETS) {
    const oldestKey = buckets.keys().next().value;
    if (oldestKey === undefined) break;
    buckets.delete(oldestKey);
  }
}

/**
 * Sliding-window in-memory rate limiter for per-instance serverless/Node protection.
 */
export function checkRateLimit(options: {
  key: string;
  limit: number;
  windowMs: number;
  now?: number;
}): RateLimitResult {
  const now = options.now ?? Date.now();
  const windowStart = now - options.windowMs;
  pruneStaleBuckets(now, options.windowMs);

  const existing = buckets.get(options.key);
  const recent = existing ? existing.timestamps.filter((ts) => ts > windowStart) : [];

  if (recent.length >= options.limit) {
    const oldestInWindow = recent[0] ?? now;
    const retryAfterMs = Math.max(1_000, oldestInWindow + options.windowMs - now);
    buckets.set(options.key, { timestamps: recent, lastSeen: now });
    return {
      allowed: false,
      limit: options.limit,
      remaining: 0,
      retryAfterSeconds: Math.ceil(retryAfterMs / 1_000),
    };
  }

  recent.push(now);
  buckets.set(options.key, { timestamps: recent, lastSeen: now });
  return {
    allowed: true,
    limit: options.limit,
    remaining: Math.max(0, options.limit - recent.length),
    retryAfterSeconds: 0,
  };
}

export function enforceRateLimit(options: {
  key: string;
  limit: number;
  windowMs: number;
  now?: number;
  message?: string;
}): RateLimitResult {
  const result = checkRateLimit(options);
  if (!result.allowed) {
    throw new RateLimitedError(
      options.message ?? 'Too many requests. Please wait a moment and try again.',
    );
  }
  return result;
}

export function extractClientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;
  return 'unknown';
}

export function resetRateLimiterForTesting(): void {
  buckets.clear();
}
