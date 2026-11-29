import { NextRequest, NextResponse } from "next/server";
import { rateLimit } from "@/lib/apiGuard";
import { cacheGet, cacheSet } from "@/lib/serverCache";
import { findSchools } from "@/lib/kreta/server";
import type { School } from "@/lib/kreta/login";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** School suggestions for the sign-in screen: GET /api/kreta/schools?q=kossuth */
export async function GET(req: NextRequest) {
  const limited = rateLimit(req, "kreta-schools", 30, 60_000);
  if (limited) return limited;
  const q = (req.nextUrl.searchParams.get("q") ?? "").replace(/[\u0000-\u001f/\\?#]/g, " ").trim().slice(0, 50);
  if (q.length < 3) return NextResponse.json({ schools: [] });
  const key = q.toLowerCase();
  let schools = cacheGet<School[]>("kreta-schools", key, 6 * 3600_000);
  if (!schools) {
    schools = await findSchools(q);
    if (schools.length) cacheSet("kreta-schools", key, schools);
  }
  return NextResponse.json({ schools }, { headers: { "Cache-Control": "public, s-maxage=3600" } });
}
