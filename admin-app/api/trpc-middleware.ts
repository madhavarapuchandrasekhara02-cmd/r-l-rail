import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import type { TrpcContext } from "./context";
import { verifyToken } from "./lib/auth";
import { env } from '../src/lib/env';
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

// Parse admin emails from env (comma-separated, lowercased)
const ADMIN_EMAILS = (env.ADMIN_EMAILS || "")
  .split(",")
  .map((e) => e.trim().toLowerCase())
  .filter(Boolean);

// Extracts user from Bearer token or cookie
function extractToken(req: Request): string {
  const authHeader = req.headers.get("authorization");
  if (authHeader && authHeader.startsWith("Bearer ")) {
    return authHeader.substring(7);
  }
  const cookieHeader = req.headers.get("cookie") || "";
  const cookies: Record<string, string> = {};
  for (const pair of cookieHeader.split(";")) {
    const idx = pair.indexOf("=");
    if (idx === -1) continue;
    const key = pair.substring(0, idx).trim();
    const value = pair.substring(idx + 1).trim();
    cookies[key] = value;
  }
  return cookies["admin-token"]
    ? decodeURIComponent(cookies["admin-token"])
    : "";
}

// Middleware: verifies user is authenticated
const isAuthed = t.middleware(async ({ ctx, next }) => {
  const token = extractToken(ctx.req);

  if (!token) {
    throw new TRPCError({
      code: "UNAUTHORIZED",
      message: "Credentials are missing or session is expired.",
    });
  }

  try {
    const payload = verifyToken(token)
    const user = {
      id: payload.userId,
      email: payload.email,
    }
    return next({
      ctx: { ...ctx, user },
    });
  } catch (err) {
    throw new TRPCError({
      code: "UNAUTHORIZED",
      message: "Session is invalid or token check failed.",
    });
  }
});

// Middleware: verifies user is authenticated AND is an admin
const isAdmin = t.middleware(async ({ ctx, next }) => {
  const token = extractToken(ctx.req);

  if (!token) {
    throw new TRPCError({
      code: "UNAUTHORIZED",
      message: "Credentials are missing or session is expired.",
    });
  }

  try {
    const payload = verifyToken(token)
    const user = {
      id: payload.userId,
      email: payload.email,
    }

    // Verify the user's email is in the admin list
    const userEmail = (user.email || "").toLowerCase();
    if (ADMIN_EMAILS.length === 0 || !ADMIN_EMAILS.includes(userEmail)) {
      console.warn(`[Security Alert] Failed admin access attempt for email: ${userEmail}`);
      throw new TRPCError({
        code: "FORBIDDEN",
        message: "You do not have admin access to this resource.",
      });
    }

    return next({
      ctx: { ...ctx, user },
    });
  } catch (err: any) {
    if (err instanceof TRPCError) throw err
    throw new TRPCError({
      code: "UNAUTHORIZED",
      message: "Session is invalid or token check failed.",
    });
  }
});

const loginIpRequestCounts = new Map<string, { count: number; expiresAt: number }>();
const LOGIN_LIMIT_MAX = 8; // Max 8 attempts
const LOGIN_LIMIT_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const LOGIN_CLEANUP_INTERVAL_MS = 30 * 60 * 1000; // 30 minutes
let lastLoginCleanup = Date.now();

const loginRateLimiter = t.middleware(async ({ ctx, next }) => {
  const ip = ctx.req.headers.get('x-forwarded-for') || ctx.req.headers.get('x-real-ip') || '127.0.0.1';
  const nowMs = Date.now();
  const windowExpiry = new Date(nowMs + LOGIN_LIMIT_WINDOW_MS).toISOString();

  try {
    const { rows } = await db.query(
      `INSERT INTO rate_limits (ip, count, expires_at)
       VALUES ($1, 1, $2)
       ON CONFLICT (ip) DO UPDATE
       SET count = CASE
                     WHEN rate_limits.expires_at < NOW() THEN 1
                     ELSE rate_limits.count + 1
                   END,
           expires_at = CASE
                          WHEN rate_limits.expires_at < NOW() THEN $2
                          ELSE rate_limits.expires_at
                        END
       RETURNING count, expires_at`,
      [`login:${ip}`, windowExpiry]
    );

    const currentLimit = rows[0];
    if (currentLimit && currentLimit.count > LOGIN_LIMIT_MAX) {
      throw new TRPCError({
        code: "TOO_MANY_REQUESTS",
        message: "Too many login attempts. Please try again after 15 minutes.",
      });
    }
  } catch (err: any) {
    if (err instanceof TRPCError) throw err;
    console.error('[Rate Limiter] DB rate limit check failed. Falling back to memory-based limiter.', err.message || err);
    
    // Memory fallback
    if (nowMs - lastLoginCleanup > LOGIN_CLEANUP_INTERVAL_MS) {
      lastLoginCleanup = nowMs;
      for (const [key, val] of loginIpRequestCounts.entries()) {
        if (nowMs > val.expiresAt) {
          loginIpRequestCounts.delete(key);
        }
      }
    }

    const state = loginIpRequestCounts.get(ip) || { count: 0, expiresAt: nowMs + LOGIN_LIMIT_WINDOW_MS };
    if (nowMs > state.expiresAt) {
      state.count = 1;
      state.expiresAt = nowMs + LOGIN_LIMIT_WINDOW_MS;
    } else {
      state.count++;
    }
    loginIpRequestCounts.set(ip, state);
    if (state.count > LOGIN_LIMIT_MAX) {
      throw new TRPCError({
        code: "TOO_MANY_REQUESTS",
        message: "Too many login attempts. Please try again after 15 minutes.",
      });
    }
  }

  return next();
});

export const createRouter = t.router;
export const publicQuery = t.procedure;
export const rateLimitedProcedure = t.procedure.use(loginRateLimiter);
export const protectedQuery = t.procedure.use(isAuthed);
export const protectedMutation = t.procedure.use(isAuthed);
export const adminQuery = t.procedure.use(isAdmin);
export const adminMutation = t.procedure.use(isAdmin);

