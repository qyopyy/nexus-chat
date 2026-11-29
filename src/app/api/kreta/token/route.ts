import { NextRequest, NextResponse } from "next/server";
import { rateLimit } from "@/lib/apiGuard";
import { cleanInstitute, codeFromPasted } from "@/lib/kreta/auth";
import { exchangeCode, KretaError, refreshTokens, TOKEN_RE } from "@/lib/kreta/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const out = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** POST { code, verifier } after the student signed in on KRÉTA's page, or { refresh, institute? } to renew. Nothing is stored or logged here. */
export async function POST(req: NextRequest) {
  const limited = rateLimit(req, "kreta-token", 12, 60_000);
  if (limited) return limited;
  let b: { code?: unknown; verifier?: unknown; refresh?: unknown; institute?: unknown };
  try {
    b = await req.json();
  } catch {
    return out({ error: "Invalid request" }, 400);
  }
  try {
    if (typeof b.refresh === "string") {
      if (!TOKEN_RE.test(b.refresh)) return out({ error: "Invalid request" }, 400);
      return out({ tokens: await refreshTokens(b.refresh, cleanInstitute(b.institute)) });
    }
    const code = typeof b.code === "string" ? codeFromPasted(b.code) : null;
    if (!code || typeof b.verifier !== "string" || !/^[A-Za-z0-9_-]{43,128}$/.test(b.verifier)) return out({ error: "That does not look like the address KRÉTA sent you to. Copy the whole address from the address bar." }, 400);
    return out({ tokens: await exchangeCode(code, b.verifier) });
  } catch (e) {
    if (e instanceof KretaError) return out({ error: e.message }, e.status);
    return out({ error: "Something went wrong" }, 500);
  }
}
