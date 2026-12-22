// iPhone & AirPods tools (pure, no DOM): model guess, AirPods guide, battery history + estimates, alerts, export, links.

// (standalone on purpose: plain node tests import this file directly)
const clampPct = (n: number | null | undefined): number | null => (n == null || !Number.isFinite(n) ? null : Math.max(0, Math.min(100, Math.round(n))));
const coordPlain = (lat: number, lng: number) => `${lat.toFixed(5)}, ${lng.toFixed(5)}`;

/* ---------- iPhone model from the screen (the web view can't read the exact model) ---------- */
const SCREENS: { w: number; h: number; dpr: number; names: string }[] = [
  { w: 320, h: 568, dpr: 2, names: "iPhone SE (1st gen) / 5s" },
  { w: 375, h: 667, dpr: 2, names: "iPhone 6 / 7 / 8 / SE (2nd or 3rd gen)" },
  { w: 414, h: 736, dpr: 3, names: "iPhone 6 / 7 / 8 Plus" },
  { w: 375, h: 812, dpr: 3, names: "iPhone X / XS / 11 Pro" },
  { w: 414, h: 896, dpr: 2, names: "iPhone XR / 11" },
  { w: 414, h: 896, dpr: 3, names: "iPhone XS Max / 11 Pro Max" },
  { w: 360, h: 780, dpr: 3, names: "iPhone 12 mini / 13 mini" },
  { w: 390, h: 844, dpr: 3, names: "iPhone 12 / 13 / 14" },
  { w: 428, h: 926, dpr: 3, names: "iPhone 12 / 13 Pro Max / 14 Plus" },
  { w: 393, h: 852, dpr: 3, names: "iPhone 14 Pro / 15 / 15 Pro / 16" },
  { w: 430, h: 932, dpr: 3, names: "iPhone 14 Pro Max / 15 Plus / 15 Pro Max / 16 Plus" },
  { w: 402, h: 874, dpr: 3, names: "iPhone 16 Pro / 17 / 17 Pro" },
  { w: 420, h: 912, dpr: 3, names: "iPhone Air" },
  { w: 440, h: 956, dpr: 3, names: "iPhone 16 Pro Max / 17 Pro Max" },
];

/** "iPhone 14 Pro / 15 / …" from the screen size in points (either orientation). null if it isn't a known iPhone screen. */
export function iphoneGuess(w: number, h: number, dpr: number): string | null {
  const a = Math.min(w, h);
  const b = Math.max(w, h);
  const hit = SCREENS.find((s) => s.w === Math.round(a) && s.h === Math.round(b) && s.dpr === Math.round(dpr));
  return hit ? hit.names : null;
}

/* ---------- AirPods guide (Apple's published "up to" figures) ---------- */
export type AirpodsModel = { id: string; label: string; listenH: number; totalH: number | null; anc: boolean; notes: string[] };
export const AIRPODS_MODELS: readonly AirpodsModel[] = [
  { id: "pro3", label: "AirPods Pro 3", listenH: 8, totalH: 24, anc: true, notes: ["Active noise cancellation", "Adaptive Audio + Transparency", "Heart-rate sensing", "Find My + precision finding"] },
  { id: "pro2", label: "AirPods Pro 2", listenH: 6, totalH: 30, anc: true, notes: ["Active noise cancellation", "Adaptive Audio, Conversation Awareness", "USB-C case with speaker", "Find My + precision finding"] },
  { id: "pro1", label: "AirPods Pro (1st gen)", listenH: 4.5, totalH: 24, anc: true, notes: ["Active noise cancellation", "Transparency mode", "Wireless charging case"] },
  { id: "ap4anc", label: "AirPods 4 (with ANC)", listenH: 5, totalH: 30, anc: true, notes: ["Active noise cancellation", "Open-fit design", "Find My with speaker in the case"] },
  { id: "ap4", label: "AirPods 4", listenH: 5, totalH: 30, anc: false, notes: ["Open-fit design", "Spatial Audio", "USB-C case"] },
  { id: "ap3", label: "AirPods (3rd gen)", listenH: 6, totalH: 30, anc: false, notes: ["Spatial Audio", "Sweat and water resistant", "MagSafe case"] },
  { id: "ap2", label: "AirPods (2nd gen)", listenH: 5, totalH: 24, anc: false, notes: ["“Hey Siri” hands-free", "Lightning case"] },
  { id: "max", label: "AirPods Max", listenH: 20, totalH: null, anc: true, notes: ["Active noise cancellation", "Over-ear, Digital Crown", "Smart Case puts them in low-power mode"] },
];

/** Best guess of the model from what the person called it (default AirPods Pro 2). */
export function airpodsModelFor(name: string): AirpodsModel {
  const n = name.toLowerCase().replace(/[^a-z0-9 ]/g, " ");
  const pick = (id: string) => AIRPODS_MODELS.find((m) => m.id === id) as AirpodsModel;
  if (/max/.test(n)) return pick("max");
  if (/pro\s*3|pro 3/.test(n)) return pick("pro3");
  if (/pro\s*2|pro 2/.test(n)) return pick("pro2");
  if (/pro\s*(1|one)\b|1st/.test(n)) return pick("pro1");
  if (/pro/.test(n)) return pick("pro2");
  if (/\b4\b.*anc|anc.*\b4\b/.test(n)) return pick("ap4anc");
  if (/\b4\b/.test(n)) return pick("ap4");
  if (/\b3\b|3rd/.test(n)) return pick("ap3");
  if (/\b2\b|2nd/.test(n)) return pick("ap2");
  return pick("pro2");
}

/* ---------- AirPods battery hints ---------- */
export type Parts = { l: number | null; r: number | null; c: number | null };

/** Names of the parts at or below `threshold` % (a part with no reading is never "low"). */
export function lowParts(p: Parts, threshold: number): string[] {
  if (!(threshold > 0)) return [];
  const out: string[] = [];
  if (p.l != null && p.l <= threshold) out.push("Left AirPod");
  if (p.r != null && p.r <= threshold) out.push("Right AirPod");
  if (p.c != null && p.c <= threshold) out.push("Case");
  return out;
}

/** Newly low parts since last time (so each alert fires once per episode) + the set to remember. */
export function diffLow(prev: string[], cur: string[]): { added: string[]; next: string[] } {
  return { added: cur.filter((x) => !prev.includes(x)), next: cur };
}

/** One bud much emptier than the other. */
export function imbalance(l: number | null, r: number | null, gap = 25): string | null {
  if (l == null || r == null || Math.abs(l - r) < gap) return null;
  return l < r ? "Left AirPod is draining faster — check it sits well in the case" : "Right AirPod is draining faster — check it sits well in the case";
}

/** Charge-limit alert: tells you once when charging reaches the limit, re-arms after unplugging or a 5% drop. */
export function chargeAlert(pct: number | null, charging: boolean, limit: number, sent: boolean): { alert: boolean; sent: boolean } {
  if (!(limit > 0) || pct == null) return { alert: false, sent };
  if (charging && pct >= limit) return { alert: !sent, sent: true };
  if (!charging || pct < limit - 5) return { alert: false, sent: false };
  return { alert: false, sent };
}

/* ---------- battery history ---------- */
export type Reading = { t: number; pct: number; charging: boolean };
const DAY = 24 * 3600_000;

/** Add a reading when the percent/charging state changed or 10 min passed; keep 24 h, at most 300 points. */
export function pushReading(hist: Reading[], pct: number | null, charging: boolean, now: number): Reading[] {
  const v = clampPct(pct);
  if (v == null) return hist;
  const last = hist[hist.length - 1];
  if (last && last.pct === v && last.charging === charging && now - last.t < 10 * 60_000) return hist;
  return [...hist, { t: now, pct: v, charging }].filter((r) => now - r.t <= DAY).slice(-300);
}

/** Hours of battery left, from the most recent stretch on battery (needs ≥20 min and a real drop). */
export function estimateHoursLeft(hist: Reading[]): number | null {
  const seg: Reading[] = [];
  for (let i = hist.length - 1; i >= 0; i--) {
    if (hist[i].charging) break;
    seg.unshift(hist[i]);
  }
  if (seg.length < 2) return null;
  const a = seg[0];
  const b = seg[seg.length - 1];
  const hours = (b.t - a.t) / 3600_000;
  const drop = a.pct - b.pct;
  if (hours < 1 / 3 || drop <= 0) return null;
  return Math.round((b.pct / (drop / hours)) * 10) / 10;
}

export function hoursText(h: number | null): string {
  if (h == null || !Number.isFinite(h)) return "—";
  if (h < 1) return `${Math.max(5, Math.round((h * 60) / 5) * 5)} min`;
  const whole = Math.floor(h);
  const min = Math.round((h - whole) * 60);
  return min >= 5 ? `${whole} h ${Math.round(min / 5) * 5 === 60 ? 55 : Math.round(min / 5) * 5} min` : `${whole} h`;
}

/** SVG polyline points (0..100 × 0..40) for the last 24 h, downsampled to
 * at most 240 points so the string stays cheap to rebuild (1.49.0). */
export function sparkPoints(hist: Reading[], now: number): string {
  if (hist.length < 2) return "";
  const MAX = 240;
  const rows = hist.length <= MAX ? hist : Array.from({ length: MAX }, (_, i) => hist[Math.round((i * (hist.length - 1)) / (MAX - 1))]);
  return rows.map((r) => `${(100 - ((now - r.t) / DAY) * 100).toFixed(1)},${(40 - (r.pct / 100) * 40).toFixed(1)}`).join(" ");
}

/* ---------- ear-rest reminders ---------- */
/** Count listening minutes while music plays; `due` when it reaches `every` (then restarts). */
export function addListen(mins: number, playing: boolean, every: number): { mins: number; due: boolean } {
  if (!(every > 0) || !playing) return { mins, due: false };
  const next = mins + 1;
  return next >= every ? { mins: 0, due: true } : { mins: next, due: false };
}

/* ---------- items: export, share, directions, staleness, groups ---------- */
export type ExportItem = { name: string; kind: string; place: string | null; lat: number | null; lng: number | null; seen_at: string | null; note: string | null };

const csvCell = (v: string | number | null | undefined) => {
  const s = v == null ? "" : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export function itemsToCsv(items: ExportItem[]): string {
  const rows: string[][] = [["name", "type", "place", "lat", "lng", "last_seen", "note"]];
  for (const i of items) rows.push([i.name, i.kind, i.place ?? "", i.lat == null ? "" : String(i.lat), i.lng == null ? "" : String(i.lng), i.seen_at ?? "", i.note ?? ""].map(csvCell));
  return rows.map((r) => r.join(",")).join("\n");
}

export function shareText(name: string, place: string | null | undefined, lat: number, lng: number): string {
  const where = place ? ` in ${place}` : "";
  return `${name}${where}: ${coordPlain(lat, lng)} https://maps.apple.com/?ll=${lat.toFixed(6)},${lng.toFixed(6)}`;
}

export function directionsLink(lat: number, lng: number, mode: "w" | "d" = "w"): string {
  return `https://maps.apple.com/?daddr=${lat.toFixed(6)},${lng.toFixed(6)}&dirflg=${mode}`;
}

/** Whole days since last seen (null if never). */
export function staleDays(iso: string | null | undefined, now = Date.now()): number | null {
  const t = iso ? Date.parse(iso) : NaN;
  if (!Number.isFinite(t)) return null;
  return Math.max(0, Math.floor((now - t) / DAY));
}

export type KindGroup = "audio" | "devices" | "everyday";
export function kindGroup(kind: string): KindGroup {
  if (kind === "airpods" || kind === "earbuds" || kind === "headphones") return "audio";
  if (kind === "phone" || kind === "tablet" || kind === "laptop" || kind === "watch" || kind === "camera") return "devices";
  return "everyday";
}

export function fmtBytes(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n) || n < 0) return "—";
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(n < 10 * 1024 ** 2 ? 1 : 0)} MB`;
  return `${(n / 1024 ** 3).toFixed(1)} GB`;
}

