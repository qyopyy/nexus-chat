/**
 * GPX export / import for Wump trips (v1.73.0).
 *
 * Export turns a recorded trip into a standard GPX 1.1 track any map app
 * can open. Import parses a GPX track (or route / waypoint list) back into
 * points the trip recorder can store and replay. Parsing is regex-based on
 * purpose: it runs identically in the browser and in the node test suite,
 * and it only ever reads lat/lon attributes — never executes anything.
 */

export type GpxPoint = [number, number];

export const GPX_MAX_POINTS = 2000;

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** A recorded trip → GPX 1.1 document. Times ride along when known. */
export function tripToGpx(input: { name: string; points: GpxPoint[]; startedAt?: number | null }): string {
  const pts = input.points.filter(([lat, lng]) => Number.isFinite(lat) && Number.isFinite(lng)).slice(0, GPX_MAX_POINTS);
  const start = input.startedAt != null && Number.isFinite(input.startedAt) ? input.startedAt : null;
  const body = pts
    .map(([lat, lng], i) => {
      const time = start != null ? `\n        <time>${new Date(start + i * 1000).toISOString()}</time>` : "";
      return `      <trkpt lat="${lat.toFixed(6)}" lon="${lng.toFixed(6)}">${time}\n      </trkpt>`;
    })
    .join("\n");
  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<gpx version="1.1" creator="Nexus Wump" xmlns="http://www.topografix.com/GPX/1/1">`,
    `  <metadata>`,
    `    <name>${esc(input.name || "Wump trip")}</name>`,
    ...(start != null ? [`    <time>${new Date(start).toISOString()}</time>`] : []),
    `  </metadata>`,
    `  <trk>`,
    `    <name>${esc(input.name || "Wump trip")}</name>`,
    `    <trkseg>`,
    body,
    `    </trkseg>`,
    `  </trk>`,
    `</gpx>`,
    ``,
  ].join("\n");
}

const num = (raw: string | undefined): number | null => {
  if (raw == null) return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
};

function pair(latRaw: string | undefined, lngRaw: string | undefined): GpxPoint | null {
  const lat = num(latRaw);
  const lng = num(lngRaw);
  if (lat == null || lng == null || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return [lat, lng];
}

/**
 * GPX text → { name, points }. Track points win; route points and plain
 * waypoints are the fallback (in that order). Throws on anything that is
 * not GPX-shaped or holds no usable points.
 */
export function parseGpx(text: string): { name: string; points: GpxPoint[] } {
  if (typeof text !== "string" || !/<gpx[\s>]/i.test(text)) throw new Error("That file is not a GPX track");
  const pick = (tag: string): GpxPoint[] => {
    const out: GpxPoint[] = [];
    const re = new RegExp(`<${tag}\\b[^>]*?\\blat="([^"]+)"[^>]*?\\blon="([^"]+)"|<${tag}\\b[^>]*?\\blon="([^"]+)"[^>]*?\\blat="([^"]+)"`, "gi");
    for (const m of text.matchAll(re) ) {
      const p = pair(m[1] ?? m[4], m[2] ?? m[3]);
      if (p) out.push(p);
      if (out.length >= GPX_MAX_POINTS) break;
    }
    return out;
  };
  const points = pick("trkpt").length ? pick("trkpt") : pick("rtept").length ? pick("rtept") : pick("wpt");
  if (points.length < 2) throw new Error("No track points found in that GPX file");
  const nameMatch = text.match(/<trk>[\s\S]*?<name>([^<]*)<\/name>/i) ?? text.match(/<metadata>[\s\S]*?<name>([^<]*)<\/name>/i) ?? text.match(/<name>([^<]*)<\/name>/i);
  const name = (nameMatch?.[1] ?? "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").trim().slice(0, 80) || "Imported GPX trip";
  return { name, points };
}
