// Live buses, trams and trains from the same feed menetrendek.hu draws on its map.
// That feed is filled by MÁV, Volán and BKK. No imports, so the tests can load it on their own.

export type LiveMode = "train" | "suburban" | "hev" | "metro" | "tram" | "trolley" | "bus" | "ferry";
export type LiveVehicle = {
  id: string;
  ref: string;
  mode: LiveMode;
  lat: number;
  lng: number;
  delay: number | null;
  from: string | null;
  to: string | null;
};

export const LIVE_RUNS_URL = "https://menetrendek.hu/menetrend/newinterface/index.php";
const NETWORKS = [1, 2, 3, 10, 11, 12, 13, 14, 24, 25];

export function liveRunsBody(box: { s: number; w: number; n: number; e: number }, date: string) {
  return {
    query: "getRunsByExtent",
    currentMode: "position_based",
    datum: date,
    wgsExtent: [box.w, box.s, box.e, box.n],
    networks: NETWORKS,
    maxCount: 120,
  };
}

const text = (v: unknown) => (typeof v === "string" || typeof v === "number" ? String(v).trim() : "");

/** Public line number: S50 or H5 before an internal id, and 48 before a 4-digit company code. */
export function lineOf(local: unknown, domain: unknown, number: unknown): string {
  const cands = [local, domain, number].map(text).filter((s) => s.length > 0);
  const letter = cands.find((s) => /^[A-Za-z]{1,3}\d{1,4}[A-Za-z]?$/.test(s));
  if (letter) return letter.toUpperCase();
  const nums = cands.filter((s) => /^\d{1,4}$/.test(s));
  if (nums.length) return nums.sort((a, b) => a.length - b.length || Number(a) - Number(b))[0];
  return "?";
}

export function modeOf(net: number, ref: string): LiveMode {
  const r = ref.toUpperCase();
  if (/^H\d/.test(r) || net === 13) return "hev";
  if (/^S\d/.test(r)) return "suburban";
  if (/^M[1-4]$/.test(r)) return "metro";
  if (net === 14 || (net === 12 && /^\d{1,3}[A-Z]?$/.test(r))) return "tram";
  if (net === 2) return "train";
  return "bus";
}

/** Signed minutes. "-00:05:18" is five minutes early. Under a minute counts as on time. */
export function delayMinutes(raw: unknown): number | null {
  const m = /^(-)?(\d{1,2}):(\d{2}):(\d{2})$/.exec(text(raw));
  if (!m) return null;
  const sec = (Number(m[2]) * 3600 + Number(m[3]) * 60 + Number(m[4])) * (m[1] ? -1 : 1);
  if (Math.abs(sec) < 60) return 0;
  return Math.round(sec / 60);
}

const place = (stop: string, town: string) => {
  if (stop && stop !== "vá." && stop !== "va.") return stop;
  return town || null;
};

/** Vehicles currently reported. Coordinates are [lng, lat], the same order the feed uses. */
export function parseLiveRuns(json: unknown): LiveVehicle[] {
  const runs = json && typeof json === "object" ? (json as { runs?: unknown }).runs : null;
  if (!Array.isArray(runs)) return [];
  const out: LiveVehicle[] = [];
  for (const raw of runs) {
    if (!raw || typeof raw !== "object") continue;
    const r = raw as Record<string, unknown>;
    const geom = r.geomWgs && typeof r.geomWgs === "object" ? (r.geomWgs as { coordinates?: unknown }).coordinates : null;
    if (!Array.isArray(geom) || geom.length < 2) continue;
    const lng = Number(geom[0]);
    const lat = Number(geom[1]);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) < 1 || Math.abs(lng) < 1) continue;
    const id = text(r.run_id);
    if (!id) continue;
    const ref = lineOf(r.LocalDomainCode, r.Domain_code, r.Number);
    const from = place(text(r.f_ls_name), text(r.f_settle_name));
    const to = place(text(r.l_ls_name), text(r.l_settle_name));
    out.push({
      id: `live:${id}`,
      ref,
      mode: modeOf(Number(r.network_id) || 0, ref),
      lat,
      lng,
      delay: delayMinutes(r.delay),
      from,
      to,
    });
    if (out.length >= 400) break;
  }
  return out;
}
