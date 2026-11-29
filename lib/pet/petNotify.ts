// Delivers pet reminders. In the iOS/Android app they are scheduled with the phone (so they arrive even when the app is closed);
// in a browser they only fire while the page is open, because the web has no background timers we can rely on.
import type { Reminder } from "./petRemind";

type CapLN = {
  requestPermissions: () => Promise<{ display: string }>;
  checkPermissions?: () => Promise<{ display: string }>;
  schedule: (o: { notifications: { id: number; title: string; body: string; schedule: { at: Date; allowWhileIdle?: boolean } }[] }) => Promise<unknown>;
  cancel: (o: { notifications: { id: number }[] }) => Promise<unknown>;
};
const IDS = [9101, 9102, 9103];
function native(): CapLN | null {
  if (typeof window === "undefined") return null;
  const cap = (window as unknown as { Capacitor?: { Plugins?: { LocalNotifications?: CapLN }; isPluginAvailable?: (n: string) => boolean } }).Capacitor;
  if (cap?.isPluginAvailable && !cap.isPluginAvailable("LocalNotifications")) return null;
  return cap?.Plugins?.LocalNotifications ?? null;
}
export type NotifyMode = "native" | "page" | "none";
export function notifyMode(): NotifyMode {
  if (native()) return "native";
  if (typeof window !== "undefined" && "Notification" in window) return "page";
  return "none";
}

let timers: ReturnType<typeof setTimeout>[] = [];
const clearTimers = () => {
  timers.forEach(clearTimeout);
  timers = [];
};

/** Asks the system for permission. Returns true if reminders can be shown. */
export async function askPermission(): Promise<boolean> {
  try {
    const n = native();
    if (n) return (await n.requestPermissions()).display === "granted";
    if (typeof window !== "undefined" && "Notification" in window) {
      if (Notification.permission === "granted") return true;
      if (Notification.permission === "denied") return false;
      return (await Notification.requestPermission()) === "granted";
    }
  } catch {
    /* ignore */
  }
  return false;
}

/** Replaces whatever was scheduled before with `list`. */
export async function schedule(list: Reminder[]): Promise<void> {
  clearTimers();
  try {
    const n = native();
    if (n) {
      await n.cancel({ notifications: IDS.map((id) => ({ id })) });
      if (list.length) await n.schedule({ notifications: list.map((r) => ({ id: r.id, title: r.title, body: r.body, schedule: { at: new Date(r.at), allowWhileIdle: true } })) });
      return;
    }
    if (typeof window === "undefined" || !("Notification" in window) || Notification.permission !== "granted") return;
    const now = Date.now();
    for (const r of list) {
      const wait = r.at - now;
      if (wait <= 0 || wait > 2_000_000_000) continue; // setTimeout limit is ~24 days
      timers.push(
        setTimeout(() => {
          try {
            new Notification(r.title, { body: r.body, tag: `nx-pet-${r.id}` });
          } catch {
            /* some browsers only allow notifications from a service worker */
          }
        }, wait),
      );
    }
  } catch {
    /* ignore: reminders are best effort */
  }
}
