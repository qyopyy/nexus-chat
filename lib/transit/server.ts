// Server side: the timetable file and the optional realtime feeds, cached in memory.
import { decodeFeed, type RtFeed } from "./gtfsRt";
import type { Timetable } from "./timetable";

const DATA_URL = process.env.TRANSIT_DATA_URL || "https://raw.githubusercontent.com/qyopyy/nexus-chat/transit-data/transit.json";
const RT_URLS = (process.env.TRANSIT_RT_URLS || "").split(",").map((s) => s.trim()).filter((s) => /^https:\/\//.test(s));
const RT_HEADERS = (() => {
  // optional "Header: value" pairs separated by | , e.g. "x-api-key: abc"
  const o: Record<string, string> = {};
  for (const p of (process.env.TRANSIT_RT_HEADERS || "").split("|")) {
    const i = p.indexOf(":");
    if (i > 0) o[p.slice(0, i).trim()] = p.slice(i + 1).trim();
  }
  return o;
})();

let tt: { at: number; value: Timetable | null; error?: string } | null = null;
/** The day timetable, refreshed every 30 minutes. null until the data workflow has run once. */
export async function getTimetable(): Promise<{ tt: Timetable | null; error?: string }> {
  if (tt && Date.now() - tt.at < (tt.value ? 30 * 60_000 : 2 * 60_000)) return { tt: tt.value, error: tt.error };
  try {
    const r = await fetch(DATA_URL, { cache: "no-store", signal: AbortSignal.timeout(20_000), headers: { Accept: "application/json" } });
    if (!r.ok) throw new Error(r.status === 404 ? "Timetable data has not been built yet" : `Timetable data: HTTP ${r.status}`);
    const j = (await r.json()) as Timetable;
    if (j?.v !== 1 || !Array.isArray(j.trips)) throw new Error("Timetable data is not valid");
    tt = { at: Date.now(), value: j };
  } catch (e) {
    tt = { at: Date.now(), value: tt?.value ?? null, error: e instanceof Error ? e.message : "Timetable unavailable" };
  }
  return { tt: tt.value, error: tt.error };
}

let rt: { at: number; feed: RtFeed } | null = null;
export const rtConfigured = () => RT_URLS.length > 0;
/** Merged vehicle positions and delays from every configured GTFS-Realtime URL, refreshed every 10 s. */
export async function getRealtime(): Promise<RtFeed | null> {
  if (!RT_URLS.length) return null;
  if (rt && Date.now() - rt.at < 10_000) return rt.feed;
  const feeds = await Promise.all(
    RT_URLS.map(async (u) => {
      try {
        const r = await fetch(u, { cache: "no-store", signal: AbortSignal.timeout(7000), headers: RT_HEADERS });
        if (!r.ok) return null;
        return decodeFeed(new Uint8Array(await r.arrayBuffer()));
      } catch {
        return null;
      }
    }),
  );
  const ok = feeds.filter((f): f is RtFeed => !!f);
  if (!ok.length) return rt?.feed ?? null;
  const feed: RtFeed = { vehicles: ok.flatMap((f) => f.vehicles), delays: ok.flatMap((f) => f.delays), ts: Math.max(...ok.map((f) => f.ts)) };
  rt = { at: Date.now(), feed };
  return feed;
}
