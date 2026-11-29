import { NextRequest, NextResponse } from "next/server";
import { rateLimit } from "@/lib/apiGuard";
import { cleanInstitute } from "@/lib/kreta/auth";
import { KretaError, loadAll, TOKEN_RE } from "@/lib/kreta/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const out = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** POST { token, institute, from?, to? } → grades, timetable, absences, homework, tests. The token is used for this call only. */
export async function POST(req: NextRequest) {
  const limited = rateLimit(req, "kreta-data", 20, 60_000);
  if (limited) return limited;
  let b: { token?: unknown; institute?: unknown; from?: unknown; to?: unknown; lessonsOnly?: unknown };
  try {
    b = await req.json();
  } catch {
    return out({ error: "Invalid request" }, 400);
  }
  const inst = cleanInstitute(b.institute);
  if (!inst || typeof b.token !== "string" || !TOKEN_RE.test(b.token)) return out({ error: "Invalid request" }, 400);
  const from = typeof b.from === "string" && DAY.test(b.from) ? b.from : undefined;
  const to = typeof b.to === "string" && DAY.test(b.to) ? b.to : undefined;
  try {
    return out({ data: await loadAll(inst, b.token, new Date(), from, to, b.lessonsOnly === true ? ["lessons"] : undefined) });
  } catch (e) {
    if (e instanceof KretaError) return out({ error: e.message }, e.status);
    return out({ error: "Something went wrong" }, 500);
  }
}
