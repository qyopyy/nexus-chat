import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

let cache = { at: 0, on: false };

/** Ask Supabase whether admins have the traffic shield on. Cached briefly per server instance. */
async function shieldOn() {
  const now = Date.now();
  if (now - cache.at < 15_000) return cache.on;
  const base = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/$/, "");
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
  if (!base || !key) return false;
  try {
    const res = await fetch(`${base}/rest/v1/rpc/shield_active`, {
      method: "POST",
      headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: "{}",
      cache: "no-store",
    });
    const on = res.ok && (await res.json()) === true;
    cache = { at: now, on };
    return on;
  } catch {
    cache = { at: now, on: cache.on };
    return cache.on;
  }
}

export async function middleware(req: NextRequest) {
  if (!req.nextUrl.pathname.startsWith("/api/")) return NextResponse.next();
  if (!(await shieldOn())) return NextResponse.next();
  return NextResponse.json(
    { error: "shield", message: "Nexus is in protection mode. Try again shortly." },
    { status: 503, headers: { "Retry-After": "60", "Cache-Control": "no-store" } },
  );
}

export const config = { matcher: ["/api/:path*"] };
