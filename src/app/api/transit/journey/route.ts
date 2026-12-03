import { NextRequest } from "next/server";
import { rateLimit } from "@/lib/apiGuard";
import { cacheGet, cacheSet } from "@/lib/serverCache";
import { wumpJson } from "@/lib/wumpApi";
import { bestPlace, errorOf, isDay, isTime, MENETREND_MAP_URL, MENETREND_URL, parseJourneys, parsePlaces, routesBody, stationSearchBody, type Journey, type Place } from "@/lib/transit/menetrend";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UA = "NexusMap/1.9 (+https://nexusproject.cc)";
const place = (id: string | null, net: string | null, name: string | null, settlementId: string | null): Place | null => {
  const i = Number(id);
  const n = (name ?? "").trim().slice(0, 80);
  return Number.isInteger(i) && i > 0 && n
    ? { id: i, net: Math.max(0, Math.min(99, Number(net) || 0)), name: n, settlement: "", settlementId: Math.max(0, Number(settlementId) || 0), kind: "station" }
    : null;
};

/** The route search refuses a stop that has no town id. Fill it from the station list when the client did not send one. */
async function withTown(p: Place): Promise<Place> {
  if ((p.settlementId ?? 0) > 0) return p;
  const headers = { "Content-Type": "application/json", "User-Agent": UA, Accept: "application/json", Referer: "https://menetrendek.hu/" };
  const r = await fetch(MENETREND_MAP_URL, { method: "POST", headers, body: JSON.stringify(stationSearchBody(p.name)), signal: AbortSignal.timeout(8_000), cache: "no-store" });
  if (!r.ok) return p;
  const hit = bestPlace(parsePlaces(await r.json()), p.name);
  if (!hit?.settlementId) return p;
  return { ...p, id: hit.id, net: hit.net || p.net, name: hit.name, settlementId: hit.settlementId };
}

/** Journeys by train, bus and the rest from menetrendek.hu:
 *  GET /api/transit/journey?from=<id>&fromNet=<n>&fromName=…&to=<id>&toNet=<n>&toName=…&date=YYYY-MM-DD&time=HH:MM */
export async function GET(req: NextRequest) {
  const limited = rateLimit(req, "transit-journey", 20, 60_000);
  if (limited) return limited;
  const q = req.nextUrl.searchParams;
  const from = place(q.get("from"), q.get("fromNet"), q.get("fromName"), q.get("fromTown"));
  const to = place(q.get("to"), q.get("toNet"), q.get("toName"), q.get("toTown"));
  const date = q.get("date");
  const time = q.get("time");
  if (!from || !to || !isDay(date) || !isTime(time)) return wumpJson({ error: "Pick two places, a day and a time." }, 400);
  if (from.id === to.id) return wumpJson({ error: "Pick two different places." }, 400);
  const [hh, mm] = time.split(":").map(Number);
  const [fromReady, toReady] = await Promise.all([withTown(from), withTown(to)]);
  const key = `${fromReady.id}|${fromReady.settlementId ?? 0}|${toReady.id}|${toReady.settlementId ?? 0}|${date}|${time}`;
  const hit = cacheGet<Journey[]>("menetrend-journey", key, 2 * 60_000);
  if (hit) return wumpJson({ journeys: hit }, 200, 60);
  try {
    const r = await fetch(MENETREND_URL, { method: "POST", headers: { "Content-Type": "application/json", "User-Agent": UA, Accept: "application/json", Referer: "https://menetrendek.hu/" }, body: JSON.stringify(routesBody(fromReady, toReady, { date, hh, mm })), signal: AbortSignal.timeout(14_000), cache: "no-store" });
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
