import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import type { TrpcContext } from "./context";
import { db } from "./lib/db";

const t = initTRPC.context<TrpcContext>().create({
  transformer: superjson,
  errorFormatter({ shape, error }) {
    return {
      ...shape,
      message:
        process.env.NODE_ENV === 'production' && error.code === 'INTERNAL_SERVER_ERROR'
          ? 'Internal server error'
          : shape.message,
      data: {
        ...shape.data,
        // Remove stack traces in production
        stack: process.env.NODE_ENV === 'production' ? undefined : shape.data.stack,
      },
    };
  },
});

// Memory-based rate limiter fallback (used if DB rate_limits fails or is unconfigured)
const ipRequestCounts = new Map<string, { count: number; expiresAt: number }>();
const RATE_LIMIT_MAX = 10; // Max requests per window for mutations
const RATE_LIMIT_WINDOW_MS = 60 * 1000; // 1 minute window
const CLEANUP_INTERVAL_MS = 5 * 60 * 1000; // 5 minutes cleanup interval for memory Map fallback
let lastCleanup = Date.now();

const rateLimiter = t.middleware(async ({ ctx, next }) => {
  const ip = ctx.req.headers.get('x-forwarded-for') || ctx.req.headers.get('x-real-ip') || '127.0.0.1';
  const nowMs = Date.now();

  try {
    // 1. Fetch current rate limit info from database
    const { rows } = await db.query(
      'SELECT * FROM rate_limits WHERE ip = $1',
      [ip]
    );
    const limitRecord = rows[0];

    if (!limitRecord) {
      // Create new limit window
      await db.query(
        'INSERT INTO rate_limits (ip, count, expires_at) VALUES ($1, $2, $3)',
        [ip, 1, new Date(nowMs + RATE_LIMIT_WINDOW_MS).toISOString()]
      );
    } else {
      const expiresAt = new Date(limitRecord.expires_at).getTime();
      if (nowMs > expiresAt) {
        // Window expired: Reset counter and set new window
        await db.query(
          'UPDATE rate_limits SET count = $1, expires_at = $2 WHERE ip = $3',
          [1, new Date(nowMs + RATE_LIMIT_WINDOW_MS).toISOString(), ip]
        );
      } else {
        // Within window: Increment count
        const newCount = limitRecord.count + 1;
        if (newCount > RATE_LIMIT_MAX) {
          throw new TRPCError({
            code: "TOO_MANY_REQUESTS",
            message: "Too many checkout or payment attempts. Please wait a minute and try again.",
          });
        }

        await db.query(
          'UPDATE rate_limits SET count = $1 WHERE ip = $2',
          [newCount, ip]
        );
      }
    }
  } catch (err: any) {
    if (err instanceof TRPCError) throw err;
    console.error('[Rate Limiter] DB rate limit check failed. Falling back to memory-based limiter.', err.message || err);
    
    // Memory fallback logic
    // Periodic inline cleanup sweep to prevent memory leaks in fallback
    if (nowMs - lastCleanup > CLEANUP_INTERVAL_MS) {
      lastCleanup = nowMs;
      for (const [key, val] of ipRequestCounts.entries()) {
        if (nowMs > val.expiresAt) {
          ipRequestCounts.delete(key);
        }
      }
    }

    const rateLimitState = ipRequestCounts.get(ip) || { count: 0, expiresAt: nowMs + RATE_LIMIT_WINDOW_MS };
    if (nowMs > rateLimitState.expiresAt) {
      rateLimitState.count = 1;
      rateLimitState.expiresAt = nowMs + RATE_LIMIT_WINDOW_MS;
    } else {
      rateLimitState.count++;
    }
    ipRequestCounts.set(ip, rateLimitState);
    if (rateLimitState.count > RATE_LIMIT_MAX) {
      throw new TRPCError({
        code: "TOO_MANY_REQUESTS",
        message: "Too many checkout or payment attempts. Please wait a minute and try again.",
      });
    }
  }

  return next();
});

// Dedicated rate limiter for tracking queries (prevents phone number enumeration)
const TRACK_LIMIT_MAX = 5; // Max 5 tracking requests per window
const TRACK_LIMIT_WINDOW_MS = 10 * 60 * 1000; // 10-minute window
const trackIpCounts = new Map<string, { count: number; expiresAt: number }>();
let lastTrackCleanup = Date.now();

const trackRateLimiter = t.middleware(async ({ ctx, next }) => {
  const ip = ctx.req.headers.get('x-forwarded-for') || ctx.req.headers.get('x-real-ip') || '127.0.0.1';
  const nowMs = Date.now();

  // Periodic cleanup to prevent memory leak (every 10 minutes)
  if (nowMs - lastTrackCleanup > TRACK_LIMIT_WINDOW_MS) {
    lastTrackCleanup = nowMs;
    for (const [key, val] of trackIpCounts.entries()) {
      if (nowMs > val.expiresAt) trackIpCounts.delete(key);
    }
  }

  const state = trackIpCounts.get(ip) || { count: 0, expiresAt: nowMs + TRACK_LIMIT_WINDOW_MS };
  if (nowMs > state.expiresAt) {
    state.count = 1;
    state.expiresAt = nowMs + TRACK_LIMIT_WINDOW_MS;
  } else {
    state.count++;
  }
  trackIpCounts.set(ip, state);

  if (state.count > TRACK_LIMIT_MAX) {
    throw new TRPCError({
      code: "TOO_MANY_REQUESTS",
      message: "Too many tracking requests. Please wait 10 minutes and try again.",
    });
  }

  return next();
});

export const createRouter = t.router;
export const publicQuery = t.procedure;
export const rateLimitedQuery = t.procedure.use(trackRateLimiter);
export const publicMutation = t.procedure.use(rateLimiter);
