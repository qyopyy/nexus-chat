// Line types for Hungarian public transport (trains, city trains, HÉV, metro, tram, trolleybus, buses by number type, ferries).
// Pure helpers: no imports, so they run in the browser, on the server and in the data-build script.
export type Mode = "train" | "suburban" | "hev" | "metro" | "tram" | "trolley" | "bus" | "ferry";
export type LineKind =
  | "intercity"
  | "interregio"
  | "fast"
  | "regional"
  | "suburban"
  | "hev"
  | "metro"
  | "tram"
  | "trolley"
  | "bus-day"
  | "bus-night"
  | "bus-express"
  | "bus-regional"
  | "ferry";

export const MODES: Mode[] = ["train", "suburban", "hev", "metro", "tram", "trolley", "bus", "ferry"];
export const MODE_LABEL: Record<Mode, string> = { train: "Trains", suburban: "City trains (S)", hev: "HÉV", metro: "Metro", tram: "Trams", trolley: "Trolleybuses", bus: "Buses", ferry: "Ferries" };
export const MODE_EMOJI: Record<Mode, string> = { train: "🚆", suburban: "🚈", hev: "🚋", metro: "🚇", tram: "🚊", trolley: "🚎", bus: "🚌", ferry: "⛴️" };

export const KIND_INFO: Record<LineKind, { label: string; mode: Mode; color: string }> = {
  intercity: { label: "InterCity", mode: "train", color: "#e11d48" },
  interregio: { label: "InterRégió", mode: "train", color: "#f97316" },
  fast: { label: "Fast train", mode: "train", color: "#eab308" },
  regional: { label: "Regional train", mode: "train", color: "#3b82f6" },
  suburban: { label: "City train (S-line)", mode: "suburban", color: "#06b6d4" },
  hev: { label: "HÉV city train", mode: "hev", color: "#16a34a" },
  metro: { label: "Metro", mode: "metro", color: "#a855f7" },
  tram: { label: "Tram", mode: "tram", color: "#facc15" },
  trolley: { label: "Trolleybus", mode: "trolley", color: "#ef4444" },
  "bus-day": { label: "Day bus", mode: "bus", color: "#0ea5e9" },
  "bus-night": { label: "Night bus", mode: "bus", color: "#6366f1" },
  "bus-express": { label: "Express bus", mode: "bus", color: "#ec4899" },
  "bus-regional": { label: "Regional bus (Volán)", mode: "bus", color: "#14b8a6" },
  ferry: { label: "Ferry", mode: "ferry", color: "#2563eb" },
};
export const KINDS = Object.keys(KIND_INFO) as LineKind[];
export const isKind = (v: unknown): v is LineKind => typeof v === "string" && v in KIND_INFO;
export const isMode = (v: unknown): v is Mode => typeof v === "string" && (MODES as string[]).includes(v);

/** GTFS route_type (basic and extended) to our mode. */
export function modeFromGtfs(routeType: number, ref = ""): Mode {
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

/** Works out the type of a line from its number/name and what we know (mode from GTFS or OpenStreetMap, operator). */
export function classifyLine(ref: string, mode?: Mode | null, opts: { name?: string; operator?: string } = {}): LineKind {
  const r = ref.trim().toUpperCase().replace(/\s+/g, "");
  const text = `${ref} ${opts.name ?? ""}`.toUpperCase();
  const op = (opts.operator ?? "").toLowerCase();
  if (mode === "ferry" || /^D\d{1,2}$/.test(r)) return "ferry";
  if (mode === "hev" || /^H\d$/.test(r)) return "hev";
  if (mode === "metro" || /^M[1-4]$/.test(r)) return "metro";
  if (mode === "suburban" || /^S\d{1,2}$/.test(r)) return "suburban";
  if (mode === "tram") return "tram";
  if (mode === "trolley") return "trolley";
  if (mode === "train") {
    if (/\b(IC|EC|EN|RJX|RJ|EUROCITY|INTERCITY|RAILJET)\b/.test(text)) return "intercity";
    if (/INTERR[ÉE]GI[ÓO]|\bIR\b/.test(text)) return "interregio";
    if (/GYORS|SEBES|\bG\b|EXPRESS/.test(text)) return "fast";
    return "regional";
  }
  if (mode === "bus" || mode == null) {
    if (/^9\d\d[A-Z]?$/.test(r)) return "bus-night";
    if (/^\d{1,3}E$/.test(r) || /GYORSJ[ÁA]RAT|EXPRESS/.test(text)) return "bus-express";
    if (/vol[aá]n/.test(op) && !/^\d{1,3}[A-Z]?$/.test(r)) return "bus-regional";
    if (/vol[aá]n/.test(op) && /^\d{4,}/.test(r)) return "bus-regional";
    if (/^(7[0-9]|8[0-3])[A-Z]?$/.test(r) && /troll|trolibusz/i.test(text + op)) return "trolley";
    return "bus-day";
  }
  return "bus-day";
}

/** Splits things like "133E" or "IC 540" into a display ref. */
export function cleanRef(s: string): string {
  return s.replace(/[<>"'&\\]/g, "").replace(/\s+/g, " ").trim().slice(0, 16);
}

/** Does a line number typed by the user ("133e", "m2", "ic 540") match a line's ref? Ignores case and spaces. */
export function sameRef(a: string, b: string): boolean {
  const n = (s: string) => s.toUpperCase().replace(/[\s\-]/g, "");
  return n(a) !== "" && n(a) === n(b);
}
