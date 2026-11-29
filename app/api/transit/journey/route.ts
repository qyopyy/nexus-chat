import { NextRequest } from "next/server";
import { rateLimit } from "@/lib/apiGuard";
import { cacheGet, cacheSet } from "@/lib/serverCache";
import { wumpJson } from "@/lib/wumpApi";
import { errorOf, isDay, isTime, MENETREND_URL, parseJourneys, routesBody, type Journey } from "@/lib/transit/menetrend";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UA = "NexusMap/1.9 (+https://nexusproject.cc)";
const place = (id: string | null, net: string | null, name: string | null) => {
  const i = Number(id);
  const n = (name ?? "").trim().slice(0, 80);
  return Number.isInteger(i) && i > 0 && n ? { id: i, net: Math.max(0, Math.min(99, Number(net) || 0)), name: n, settlement: "", kind: "station" as const } : null;
};

/** Journeys by train, bus and the rest from menetrendek.hu:
 *  GET /api/transit/journey?from=<id>&fromNet=<n>&fromName=…&to=<id>&toNet=<n>&toName=…&date=YYYY-MM-DD&time=HH:MM */
export async function GET(req: NextRequest) {
  const limited = rateLimit(req, "transit-journey", 20, 60_000);
  if (limited) return limited;
  const q = req.nextUrl.searchParams;
  const from = place(q.get("from"), q.get("fromNet"), q.get("fromName"));
  const to = place(q.get("to"), q.get("toNet"), q.get("toName"));
  const date = q.get("date");
  const time = q.get("time");
  if (!from || !to || !isDay(date) || !isTime(time)) return wumpJson({ error: "Pick two places, a day and a time." }, 400);
  if (from.id === to.id) return wumpJson({ error: "Pick two different places." }, 400);
  const [hh, mm] = time.split(":").map(Number);
  const key = `${from.id}|${to.id}|${date}|${time}`;
  const hit = cacheGet<Journey[]>("menetrend-journey", key, 2 * 60_000);
  if (hit) return wumpJson({ journeys: hit }, 200, 60);
  try {
    const r = await fetch(MENETREND_URL, { method: "POST", headers: { "Content-Type": "application/json", "User-Agent": UA, Accept: "application/json" }, body: JSON.stringify(routesBody(from, to, { date, hh, mm })), signal: AbortSignal.timeout(14_000), cache: "no-store" });
    if (!r.ok) throw new Error(String(r.status));
    const json: unknown = await r.json();
    const err = errorOf(json);
    if (err) return wumpJson({ journeys: [], error: err }, 200, 30);
    const journeys = parseJourneys(json);
    cacheSet("menetrend-journey", key, journeys);
    return wumpJson({ journeys }, 200, 60);
  } catch {
    return wumpJson({ journeys: [], error: "menetrend.hu did not answer. Try again in a minute." }, 502);
  }
}
