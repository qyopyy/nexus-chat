// Turns a GTFS feed (the text files of the zip) into the compact Timetable that Nexus Map reads.
// No imports on purpose: the data-build script (Node) and the tests use this file directly.
type Mode = "train" | "suburban" | "hev" | "metro" | "tram" | "trolley" | "bus" | "ferry";
type Row = Record<string, string>;
export type GtfsFiles = { routes: string; trips: string; stop_times: string; stops: string; calendar?: string; calendar_dates?: string; shapes?: string; agency?: string };
export type BuildOpts = { days: number[]; modes?: Mode[]; shapeToleranceM?: number; now?: string };

function scanCsv(text: string, onRow: (cells: string[]) => void): void {
  if (!text) return;
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  let row: string[] = [];
  let cur = "";
  let q = false;
  const push = () => {
    if (row.length > 1 || row[0] !== "") onRow(row);
    row = [];
  };
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (q) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          cur += '"';
          i++;
        } else q = false;
      } else cur += c;
    } else if (c === '"') q = true;
    else if (c === ",") {
      row.push(cur);
      cur = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(cur);
      cur = "";
      push();
    } else cur += c;
  }
  if (cur !== "" || row.length) {
    row.push(cur);
    push();
  }
}

function rowObject(head: string[], cells: string[]): Row {
  const o: Row = {};
  for (let i = 0; i < head.length; i++) o[head[i]] = (cells[i] ?? "").trim();
  return o;
}

/** CSV with quotes, doubled quotes and a BOM. Returns rows keyed by header. */
export function parseCsv(text: string): Row[] {
  let head: string[] | null = null;
  const out: Row[] = [];
  scanCsv(text, (cells) => {
    if (!head) {
      head = cells.map((h) => h.trim());
      return;
    }
    out.push(rowObject(head, cells));
  });
  return out;
}

/** Same CSV reader, without keeping every row. Used for stop_times and shapes. */
export function forEachCsv(text: string, fn: (row: Row) => void): void {
  let head: string[] | null = null;
  scanCsv(text, (cells) => {
    if (!head) {
      head = cells.map((h) => h.trim());
      return;
    }
    fn(rowObject(head, cells));
  });
}

export function parseTime(s: string): number | null {
  const m = /^(\d{1,3}):(\d{2})(?::(\d{2}))?$/.exec(s.trim());
  return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3] ?? 0) : null;
}

function modeFromGtfs(routeType: number, ref: string): Mode {
  const r = ref.trim().toUpperCase();
  if (routeType === 0 || (routeType >= 900 && routeType < 1000)) return "tram";
  if (routeType === 1 || (routeType >= 400 && routeType < 500)) return "metro";
  if (routeType === 4 || (routeType >= 1000 && routeType < 1100)) return "ferry";
  if (routeType === 11 || routeType === 800) return "trolley";
  if (routeType === 3 || (routeType >= 200 && routeType < 800)) return "bus";
  if (routeType === 2 || (routeType >= 100 && routeType < 200)) {
    if (/^H\d/.test(r)) return "hev";
    if (routeType === 109 || /^S\d/.test(r)) return "suburban";
    return "train";
  }
  return "bus";
}

const ymdOf = (s: string) => (/^\d{8}$/.test(s) ? Number(s) : 0);
function dayOfWeek(ymd: number): number {
  return new Date(Date.UTC(Math.floor(ymd / 10000), Math.floor((ymd % 10000) / 100) - 1, ymd % 100)).getUTCDay(); // 0 = Sunday
}
const WD = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

/** Which of `days` each service runs on. */
export function serviceDays(calendar: Row[], dates: Row[], days: number[]): Map<string, number[]> {
  const out = new Map<string, Set<number>>();
  for (const c of calendar) {
    const a = ymdOf(c.start_date);
    const b = ymdOf(c.end_date);
    for (const d of days) if (d >= a && d <= b && c[WD[dayOfWeek(d)]] === "1") (out.get(c.service_id) ?? out.set(c.service_id, new Set()).get(c.service_id)!).add(d);
  }
  for (const e of dates) {
    const d = ymdOf(e.date);
    if (!days.includes(d)) continue;
    const set = out.get(e.service_id) ?? out.set(e.service_id, new Set()).get(e.service_id)!;
    if (e.exception_type === "1") set.add(d);
    else if (e.exception_type === "2") set.delete(d);
  }
  return new Map([...out].map(([k, v]) => [k, [...v].sort((x, y) => x - y)]));
}

const R = 6371000;
function distM(a: [number, number], b: [number, number]) {
  const rad = Math.PI / 180;
  const x = Math.sin(((b[0] - a[0]) * rad) / 2) ** 2 + Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin(((b[1] - a[1]) * rad) / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(x)));
}
function pointSegM(p: [number, number], a: [number, number], b: [number, number]) {
  const k = Math.cos((a[0] * Math.PI) / 180);
  const ax = a[1] * k, ay = a[0], bx = b[1] * k, by = b[0], px = p[1] * k, py = p[0];
  const dx = bx - ax, dy = by - ay;
  const t = dx || dy ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy))) : 0;
  return distM(p, [ay + dy * t, (ax + dx * t) / k]);
}
/** Douglas–Peucker, iterative, keeps the ends. */
export function simplify(pts: [number, number][], tol: number): [number, number][] {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [i, j] = stack.pop()!;
    let best = -1, bd = tol;
    for (let k = i + 1; k < j; k++) {
      const d = pointSegM(pts[k], pts[i], pts[j]);
      if (d > bd) {
        bd = d;
        best = k;
      }
    }
    if (best >= 0) {
      keep[best] = 1;
      stack.push([i, best], [best, j]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}

export type Out = {
  v: 1;
  built: string;
  days: number[];
  stops: Record<string, [string, number, number]>;
  routes: Record<string, { n: string; m: Mode; name?: string; op?: string }>;
  services: Record<string, number[]>;
  shapes: Record<string, [number, number][]>;
  trips: { id: string; r: string; s: string; h?: string; shp?: string; t: [string, number, number][] }[];
};

export function buildTimetable(f: GtfsFiles, o: BuildOpts): Out {
  const wanted = o.modes ? new Set(o.modes) : null;
  const agencies = new Map(parseCsv(f.agency ?? "").map((a) => [a.agency_id, a.agency_name]));
  const routes: Out["routes"] = {};
  for (const r of parseCsv(f.routes)) {
    const ref = r.route_short_name || r.route_long_name || r.route_id;
    const m = modeFromGtfs(Number(r.route_type), ref);
    if (wanted && !wanted.has(m)) continue;
    const op = agencies.get(r.agency_id) ?? (agencies.size === 1 ? [...agencies.values()][0] : undefined);
    routes[r.route_id] = { n: ref, m, ...(r.route_long_name && r.route_long_name !== ref ? { name: r.route_long_name } : {}), ...(op ? { op } : {}) };
  }
  const sv = serviceDays(parseCsv(f.calendar ?? ""), parseCsv(f.calendar_dates ?? ""), o.days);
  const trips = new Map<string, Out["trips"][number]>();
  for (const t of parseCsv(f.trips)) {
    if (!routes[t.route_id]) continue;
    const days = sv.get(t.service_id);
    if (!days || !days.length) continue;
    trips.set(t.trip_id, { id: t.trip_id, r: t.route_id, s: t.service_id, ...(t.trip_headsign ? { h: t.trip_headsign } : {}), ...(t.shape_id ? { shp: t.shape_id } : {}), t: [] });
  }
  // stop times, grouped by trip in sequence order
  const byTrip = new Map<string, { seq: number; stop: string; arr: number | null; dep: number | null }[]>();
  forEachCsv(f.stop_times, (s) => {
    if (!trips.has(s.trip_id)) return;
    const arr = parseTime(s.arrival_time);
    const dep = parseTime(s.departure_time);
    (byTrip.get(s.trip_id) ?? byTrip.set(s.trip_id, []).get(s.trip_id)!).push({ seq: Number(s.stop_sequence), stop: s.stop_id, arr, dep });
  });
  const usedStops = new Set<string>();
  for (const [id, rows] of byTrip) {
    rows.sort((a, b) => a.seq - b.seq);
    // blank times (non-timepoints): spread evenly between the neighbours that have one
    for (let i = 0; i < rows.length; i++) {
      if (rows[i].arr == null) rows[i].arr = rows[i].dep;
      if (rows[i].dep == null) rows[i].dep = rows[i].arr;
    }
    for (let i = 0; i < rows.length; i++) {
      if (rows[i].arr != null) continue;
      let a = i - 1, b = i + 1;
      while (b < rows.length && rows[b].arr == null) b++;
      if (a < 0 || b >= rows.length) continue;
      const k = (i - a) / (b - a);
      const v = Math.round((rows[a].dep as number) + ((rows[b].arr as number) - (rows[a].dep as number)) * k);
      rows[i].arr = rows[i].dep = v;
    }
    const good = rows.filter((r) => r.arr != null && r.dep != null);
    const trip = trips.get(id)!;
    let last = -1;
    for (const r of good) {
      const arr = Math.max(r.arr as number, last);
      const dep = Math.max(r.dep as number, arr);
      last = dep;
      trip.t.push([r.stop, arr, dep]);
      usedStops.add(r.stop);
    }
  }
  const kept = [...trips.values()].filter((t) => t.t.length >= 2);
  const stops: Out["stops"] = {};
  for (const s of parseCsv(f.stops)) {
    const lat = Number(s.stop_lat), lng = Number(s.stop_lon);
    if (usedStops.has(s.stop_id) && Number.isFinite(lat) && Number.isFinite(lng)) stops[s.stop_id] = [s.stop_name, Math.round(lat * 1e5) / 1e5, Math.round(lng * 1e5) / 1e5];
  }
  // shapes used by the kept trips
  const needed = new Set(kept.map((t) => t.shp).filter(Boolean) as string[]);
  const raw = new Map<string, { seq: number; p: [number, number] }[]>();
  if (needed.size && f.shapes) {
    forEachCsv(f.shapes, (s) => {
      if (!needed.has(s.shape_id)) return;
      (raw.get(s.shape_id) ?? raw.set(s.shape_id, []).get(s.shape_id)!).push({ seq: Number(s.shape_pt_sequence), p: [Number(s.shape_pt_lat), Number(s.shape_pt_lon)] });
    });
  }
  const shapes: Out["shapes"] = {};
  for (const [id, pts] of raw) {
    pts.sort((a, b) => a.seq - b.seq);
    shapes[id] = simplify(pts.map((x) => x.p), o.shapeToleranceM ?? 12).map(([a, b]) => [Math.round(a * 1e5) / 1e5, Math.round(b * 1e5) / 1e5]);
  }
  for (const t of kept) if (t.shp && !shapes[t.shp]) delete t.shp;
  const services: Out["services"] = {};
  for (const t of kept) services[t.s] = sv.get(t.s)!;
  const usedRoutes: Out["routes"] = {};
  for (const t of kept) usedRoutes[t.r] = routes[t.r];
  return { v: 1, built: o.now ?? new Date().toISOString(), days: o.days, stops, routes: usedRoutes, services, shapes, trips: kept };
}
