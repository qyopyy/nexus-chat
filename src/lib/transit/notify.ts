"use client";
// Delivers "your line starts soon / reaches your stop soon" alerts. In the iOS/Android apps they are scheduled on the phone
// (so they arrive with Nexus closed, for the next 12 hours after the last sync); in a browser they appear only while the page is open.
import { loadFavs, loadSeen, saveSeen, type Fav, type Planned } from "./favs";
import { useLang } from "@/lib/i18n/store";

const BODY_PATTERNS: [RegExp, (m: RegExpExecArray) => string][] = [
  [/^Reaches (.+) at (\d{1,2}:\d{2}) \(now\)$/, (m) => `Reaches {where} at {time} (now)\u0001${m[1]}\u0001${m[2]}`],
  [/^Reaches (.+) at (\d{1,2}:\d{2}) \(in (\d+) min\)$/, (m) => `Reaches {where} at {time} (in {n} min)\u0001${m[1]}\u0001${m[2]}\u0001${m[3]}`],
  [/^Starts from (.+) at (\d{1,2}:\d{2}) \(now\)$/, (m) => `Starts from {where} at {time} (now)\u0001${m[1]}\u0001${m[2]}`],
  [/^Starts from (.+) at (\d{1,2}:\d{2}) \(in (\d+) min\)$/, (m) => `Starts from {where} at {time} (in {n} min)\u0001${m[1]}\u0001${m[2]}\u0001${m[3]}`],
];
/** Alerts are written in English by the server; show them in the chosen language. */
function localize(a: Planned): Planned {
  const { dict } = useLang.getState();
  if (!Object.keys(dict).length) return a;
  let body = a.body;
  for (const [re, make] of BODY_PATTERNS) {
    const m = re.exec(a.body);
    if (!m) continue;
    const [tpl, where, time, n] = make(m).split("\u0001");
    const t = dict[tpl];
    if (t) body = t.replace("{where}", () => where).replace("{time}", () => time).replace("{n}", () => n ?? "");
    break;
  }
  return { ...a, title: a.title.replace(/^(.+?) to (.+)$/, "$1 → $2"), body };
}

type CapLN = {
  requestPermissions: () => Promise<{ display: string }>;
  schedule: (o: { notifications: { id: number; title: string; body: string; schedule: { at: Date; allowWhileIdle?: boolean } }[] }) => Promise<unknown>;
  cancel: (o: { notifications: { id: number }[] }) => Promise<unknown>;
};
const IDS_KEY = "nx.transit.nids";
function native(): CapLN | null {
  if (typeof window === "undefined") return null;
  const cap = (window as unknown as { Capacitor?: { Plugins?: { LocalNotifications?: CapLN }; isPluginAvailable?: (n: string) => boolean } }).Capacitor;
  if (cap?.isPluginAvailable && !cap.isPluginAvailable("LocalNotifications")) return null;
  return cap?.Plugins?.LocalNotifications ?? null;
}
export type NotifyMode = "native" | "page" | "none";
export function notifyMode(): NotifyMode {
  if (native()) return "native";
  return typeof window !== "undefined" && "Notification" in window ? "page" : "none";
}
export async function askPermission(): Promise<boolean> {
  try {
    const n = native();
    if (n) return (await n.requestPermissions()).display === "granted";
    if ("Notification" in window) {
      if (Notification.permission === "granted") return true;
      if (Notification.permission === "denied") return false;
      return (await Notification.requestPermission()) === "granted";
    }
  } catch {
    /* ignore */
  }
  return false;
}
const hash = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0;
  return 20000 + (h % 1_000_000_000);
};

let timers: ReturnType<typeof setTimeout>[] = [];
export type SyncResult = { ok: boolean; count: number; timetable: boolean; message: string | null };

/** Asks the server for the next alerts of these favourites and arranges them to be shown. */
export async function syncAlerts(favs: Fav[] = loadFavs()): Promise<SyncResult> {
  timers.forEach(clearTimeout);
  timers = [];
  const active = favs.filter((f) => f.on);
  try {
    const n = native();
    if (n) {
      const old = JSON.parse(localStorage.getItem(IDS_KEY) ?? "[]") as number[];
      if (old.length) await n.cancel({ notifications: old.map((id) => ({ id })) });
      localStorage.setItem(IDS_KEY, "[]");
    }
    if (!active.length) return { ok: true, count: 0, timetable: true, message: null };
    const r = await fetch("/api/transit/alerts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ favs: active }) });
    const j = (await r.json()) as { alerts?: Planned[]; timetable?: boolean; error?: string };
    if (!j.timetable) return { ok: false, count: 0, timetable: false, message: j.error ?? "No timetable data yet" };
    const alerts = (j.alerts ?? []).map(localize);
    const now = Date.now();
    if (n) {
      const list = alerts.filter((a) => a.notifyAt > now + 5000).slice(0, 30);
      if (list.length) await n.schedule({ notifications: list.map((a) => ({ id: hash(a.key), title: a.title, body: a.body, schedule: { at: new Date(a.notifyAt), allowWhileIdle: true } })) });
      localStorage.setItem(IDS_KEY, JSON.stringify(list.map((a) => hash(a.key))));
      return { ok: true, count: list.length, timetable: true, message: null };
    }
    if (typeof window !== "undefined" && "Notification" in window && Notification.permission === "granted") {
      const seen = new Set(loadSeen());
      const show = (a: Planned) => {
        if (seen.has(a.key)) return;
        seen.add(a.key);
        saveSeen([...seen]);
        try {
          new Notification(a.title, { body: a.body, tag: a.key });
        } catch {
          /* needs a service worker on some browsers */
        }
      };
      for (const a of alerts) {
        const wait = a.notifyAt - now;
        if (wait <= 1000) show(a);
        else if (wait < 2_000_000_000) timers.push(setTimeout(() => show(a), wait));
      }
      return { ok: true, count: alerts.length, timetable: true, message: alerts.length ? null : "No departures of your favourites in the next 12 hours" };
    }
    return { ok: true, count: alerts.length, timetable: true, message: "Allow notifications to get alerts" };
  } catch {
    return { ok: false, count: 0, timetable: false, message: "Could not reach the server" };
  }
}
