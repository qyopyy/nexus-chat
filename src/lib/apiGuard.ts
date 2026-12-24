import { NextRequest, NextResponse } from "next/server";

/** Simple sliding-window rate limit per IP (process-local) — soft DDoS / abuse shield. */
const hits = new Map<string, number[]>();

type IpSource = NextRequest | Request;

export function clientIp(req: IpSource) {
  return (
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "unknown"
  );
}

export function rateLimit(req: IpSource, key: string, limit: number, windowMs: number): NextResponse | null {
  const id = `${key}:${clientIp(req)}`;
  const now = Date.now();
  const windowStart = now - windowMs;
  const prev = (hits.get(id) ?? []).filter((t) => t > windowStart);
  prev.push(now);
  hits.set(id, prev);
  if (prev.length > limit) {
    return NextResponse.json(
      { error: "Too many requests — slow down", protect: "nexus-link-ddos" },
      { status: 429, headers: { "Retry-After": "30", "X-Nexus-Link-Protect": "rate-limit" } },
    );
  }
  // opportunistic cleanup
  if (hits.size > 5_000) {
    for (const [k, times] of hits) {
      const kept = times.filter((t) => t > windowStart);
      if (!kept.length) hits.delete(k);
      else hits.set(k, kept);
    }
  }
  return null;
}

/** Snapshot of in-memory protect counters (admin networking). */
export function rateLimitStats() {
  let buckets = 0;
  let total = 0;
  for (const times of hits.values()) {
    buckets += 1;
    total += times.length;
  }
  return { buckets, hits: total };
}

/** Constant-time string compare (lengths still leak, as with timingSafeEqual on raw values). */
function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/**
 * Authorize Vercel Cron / manual purge with CRON_SECRET.
 *
 * Hardened 1.76.0: when CRON_SECRET is configured, ONLY the
 * `Authorization: Bearer <secret>` header authorizes — Vercel Cron sends
 * exactly that automatically when the env var exists. The previous
 * shortcuts were removed: `x-vercel-cron: 1` is just a header any client
 * can send (it is not proof a request came from Vercel's scheduler), and
 * a `?secret=` query param lands in access logs. With no secret
 * configured, production stays closed and only local/dev is allowed, as
 * before.
 */
export function authorizeCron(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    // allow in local/dev when unset so health tools still work; production should set CRON_SECRET for manual calls
    return process.env.NODE_ENV !== "production";
  }
  const auth = req.headers.get("authorization") || "";
  const bearer = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  return safeEqual(bearer, secret);
}
