import { NextRequest, NextResponse } from "next/server";
import { rateLimit } from "@/lib/apiGuard";
import { cleanInstitute } from "@/lib/kreta/auth";
import { cleanPassword, cleanUsername } from "@/lib/kreta/login";
import { KretaError, passwordLogin } from "@/lib/kreta/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const out = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** POST { username, password, institute } → tokens. The password is passed straight to KRÉTA's own login and is neither stored nor logged. */
export async function POST(req: NextRequest) {
  const limited = rateLimit(req, "kreta-login", 6, 60_000);
  if (limited) return limited;
  let b: { username?: unknown; password?: unknown; institute?: unknown };
  try {
    b = await req.json();
  } catch {
    return out({ error: "Invalid request" }, 400);
  }
  const username = cleanUsername(b.username);
  const password = cleanPassword(b.password);
  const institute = cleanInstitute(b.institute);
  if (!username || !password || !institute) return out({ error: "Fill in your username, password and school." }, 400);
  try {
    return out({ tokens: await passwordLogin(username, password, institute) });
  } catch (e) {
    if (e instanceof KretaError) return out({ error: e.message }, e.status);
    return out({ error: "Something went wrong" }, 500);
  }
}
