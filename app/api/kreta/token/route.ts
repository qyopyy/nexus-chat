import { NextRequest, NextResponse } from "next/server";
import { rateLimit } from "@/lib/apiGuard";
import { cleanInstitute } from "@/lib/kreta/auth";
import { KretaError, refreshTokens, TOKEN_RE } from "@/lib/kreta/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const out = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** POST { refresh, institute? } → fresh tokens. Nothing is stored or logged here. */
export async function POST(req: NextRequest) {
  const limited = rateLimit(req, "kreta-token", 12, 60_000);
  if (limited) return limited;
  let b: { refresh?: unknown; institute?: unknown };
  try {
    b = await req.json();
  } catch {
    return out({ error: "Invalid request" }, 400);
  }
  if (typeof b.refresh !== "string" || !TOKEN_RE.test(b.refresh)) return out({ error: "Invalid request" }, 400);
  try {
    return out({ tokens: await refreshTokens(b.refresh, cleanInstitute(b.institute)) });
  } catch (e) {
    if (e instanceof KretaError) return out({ error: e.message }, e.status);
    return out({ error: "Something went wrong" }, 500);
  }
}
