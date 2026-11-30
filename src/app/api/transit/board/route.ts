import { NextRequest } from "next/server";
import { rateLimit } from "@/lib/apiGuard";
import { cacheGet, cacheSet } from "@/lib/serverCache";
import { coord, wumpJson } from "@/lib/wumpApi";
import {
  boardBody,
  errorOf,
  MENETREND_MAP_URL,
  MENETREND_URL,
  nearbyBody,
  parseBoard,
  parseNearbyStops,
  pickStop,
  walkMinutes,
  type BoardRow,
  type NearbyStop,
} from "@/lib/transit/menetrend";
import { getTimetable } from "@/lib/transit/server";
import { budapestClock, timetableBoard } from "@/lib/transit/timetable";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UA = "NexusMap/1.15 (+https://nexusproject.cc)";
const MAX_ROWS = 30;

const ymdDate = (ymd: number) => `${String(Math.floor(ymd / 10000)).padStart(4, "0")}-${String(Math.floor((ymd % 10000) / 100)).padStart(2, "0")}-${String(ymd % 100).padStart(2, "0")}`;

async function postJson(url: string, body: unknown): Promise<unknown> {
  const r = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "User-Agent": UA, Accept: "application/json", Referer: "https://menetrendek.hu/" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(12_000),
    cache: "no-store",
  });
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
}

/** Upcoming trains and buses at a stop the map user tapped.
 *  GET /api/transit/board?lat=&lng=&name=&mode=&from=lat,lng
 *  Times come from menetrendek.hu (MÁV, Volán, BKK). If that does not answer, the board falls back to the
 *  timetable built nightly from the MÁV GTFS feed (GitHub secrets MAV_GTFS_USER / MAV_GTFS_PASS). */
export async function GET(req: NextRequest) {
  const limited = rateLimit(req, "transit-board", 30, 60_000);
  if (limited) return limited;
  const q = req.nextUrl.searchParams;
  const lat = Number(q.get("lat"));
  const lng = Number(q.get("lng"));
  const name = (q.get("name") ?? "").trim().slice(0, 80);
  const mode = (q.get("mode") ?? "bus").slice(0, 16);
  const from = coord(q.get("from"));
  if (!name || !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return wumpJson({ error: "Pick a stop on the map." }, 400);

  const { ymd, secs } = budapestClock(Date.now());
  const nowMin = Math.floor(secs / 60);
  const date = ymdDate(ymd);
  const key = `${lat.toFixed(4)}|${lng.toFixed(4)}|${name.toLowerCase()}|${mode}|${date}|${nowMin}`;
  const hit = cacheGet<Record<string, unknown>>("transit-board", key, 55_000);
  if (hit) return wumpJson(hit, 200, 30);

  let rows: BoardRow[] = [];
  let matched: NearbyStop | null = null;
  let source = "menetrendek.hu";
  try {
    const near = await postJson(MENETREND_MAP_URL, nearbyBody(lat, lng, date));
    matched = pickStop(parseNearbyStops(near), { name, lat, lng, mode });
    if (matched) {
      let until = 26 * 60 - nowMin;
      if (until < 90) until += 24 * 60;
      until = Math.min(until, 20 * 60);
      const [hh, mm] = [Math.floor(nowMin / 60) % 24, nowMin % 60];
      const json = await postJson(MENETREND_URL, boardBody(matched, { date, hh, mm }, until, MAX_ROWS));
      const err = errorOf(json);
      if (!err) rows = parseBoard(json, nowMin, matched.id, MAX_ROWS).rows;
    }
  } catch {
    rows = [];
  }

  if (!rows.length) {
    const { tt } = await getTimetable();
    if (tt) {
      rows = timetableBoard(tt, Date.now(), matched?.name || name);
      if (rows.length) source = "MÁV GTFS";
    }
  }

  const here = matched ?? { lat, lng };
  const body = {
    name: matched?.name || name,
    settlement: matched?.settlement || "",
    walkMin: from ? walkMinutes(from[0], from[1], here.lat, here.lng) : null,
    source,
    at: `${String(Math.floor(nowMin / 60) % 24).padStart(2, "0")}:${String(nowMin % 60).padStart(2, "0")}`,
    rows,
  };
  cacheSet("transit-board", key, body);
  return wumpJson(body, 200, 30);
}
