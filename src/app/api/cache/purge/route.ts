import { NextRequest, NextResponse } from "next/server";
import { authorizeCron } from "@/lib/apiGuard";
import { cacheClearAll, cachePrune, cacheStats } from "@/lib/serverCache";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Every two hours. Drops cache entries older than two hours and keeps the fresh ones,
 * so the next visitor still gets a fast answer. `?all=1` wipes the memory cache.
 */
export async function GET(req: NextRequest) {
  if (!authorizeCron(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const before = cacheStats();
  const pruned = cachePrune();
  const cleared = req.nextUrl.searchParams.get("all") === "1" ? cacheClearAll() : { buckets: 0, entries: 0 };
  return NextResponse.json(
    {
      ok: true,
      at: new Date().toISOString(),
      pruned,
      cleared,
      before,
      after: cacheStats(),
      note: "Public pages and their Supabase reads are kept for two hours on Vercel, then fetched again.",
    },
    {
      headers: {
        "Cache-Control": "no-store",
        "CDN-Cache-Control": "no-store",
      },
    },
  );
}

export async function POST(req: NextRequest) {
  return GET(req);
}
