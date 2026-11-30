/** Thirty-five Phone Link, battery, and accessory checks. None of them talk to Apple Find My or iCloud. */

export const NOT_FIND_MY =
  "Nexus does not use Apple Find My, iCloud, or the AirTag network. AirPods battery is the percentage you type. A tag's place is the spot you mark, or the Nexus phone you link it to. Sharing that place is an invite that expires.";

export type PhoneSnap = { id: string; label: string; battery: number | null; charging: boolean; lastSeen: string };
export type ItemSnap = {
  id: string;
  name: string;
  kind: string;
  seenAt: string | null;
  batteryL: number | null;
  batteryR: number | null;
  batteryC: number | null;
  linked: boolean;
  hasPlace: boolean;
};

export const SHARE_HOUR_CHOICES = [1, 4, 8, 24, 72] as const;

export const PACK35: { n: number; app: string; title: string }[] = [
  { n: 1, app: "Nexus", title: "Phones sorted with the lowest battery first" },
  { n: 2, app: "Nexus", title: "Battery trend from the last two readings" },
  { n: 3, app: "Nexus", title: "Copy a battery report" },
  { n: 4, app: "Nexus", title: "Count of phones under your warning line" },
  { n: 5, app: "Nexus", title: "Minutes since the last battery report" },
  { n: 6, app: "Nexus", title: "A small battery sparkline" },
  { n: 7, app: "Nexus", title: "Unplug reminder at the charge limit" },
  { n: 8, app: "Nexus", title: "Ask the phone for a fresh battery reading" },
  { n: 9, app: "Nexus", title: "AirPods listen-time left from the lower bud" },
  { n: 10, app: "Nexus", title: "Share an item's place for a set number of hours" },
  { n: 11, app: "Nexus", title: "A share stops when it expires or you revoke it" },
  { n: 12, app: "Nexus", title: "A sentence you can copy for where an item was" },
  { n: 13, app: "Nexus", title: "Tag freshness: fresh, today, or stale" },
  { n: 14, app: "Nexus", title: "Buds that have drifted far apart in charge" },
  { n: 15, app: "Nexus", title: "A plain statement that this is not Find My" },
  { n: 16, app: "KRÉTA", title: "Minutes until the next lesson" },
  { n: 17, app: "Browser", title: "Reading time from the article length" },
  { n: 18, app: "Untitled", title: "Duplicate cut titles" },
  { n: 19, app: "Distro", title: "How many releases are live" },
  { n: 20, app: "Nexus", title: "Drops expiring within two hours" },
  { n: 21, app: "Acetate", title: "Minutes left in the queue" },
  { n: 22, app: "Link", title: "How many buttons are on the page" },
  { n: 23, app: "Call", title: "Last call, named" },
  { n: 24, app: "Nexus", title: "Battery words for a single phone" },
  { n: 25, app: "Nexus", title: "Charge speed while plugged in" },
  { n: 26, app: "Nexus", title: "The phone with the lowest battery" },
  { n: 27, app: "Nexus", title: "Whether a tag follows a phone or a marked spot" },
  { n: 28, app: "Nexus", title: "Share lengths of 1, 4, 8, 24, or 72 hours" },
  { n: 29, app: "Nexus", title: "A viewer sees a place only while the share is active" },
  { n: 30, app: "Nexus", title: "Revoking a share hides the place" },
  { n: 31, app: "Nexus", title: "Battery change since the previous reading" },
  { n: 32, app: "Nexus", title: "Percentages that stay between 0 and 100" },
  { n: 33, app: "Nexus", title: "Items grouped by kind" },
  { n: 34, app: "Nexus", title: "Items not seen for a week" },
  { n: 35, app: "Nexus", title: "This list, so every check has a name" },
];

export function sortPhones(phones: PhoneSnap[]): PhoneSnap[] {
  return phones.slice().sort((a, b) => (a.battery ?? 101) - (b.battery ?? 101) || a.label.localeCompare(b.label));
}

export function batteryTrend(prev: number | null, next: number | null): "up" | "down" | "steady" | "unknown" {
  if (prev == null || next == null) return "unknown";
  if (next - prev >= 2) return "up";
  if (prev - next >= 2) return "down";
  return "steady";
}

export function batteryReport(phones: PhoneSnap[]): string {
  const lines = sortPhones(phones).map((phone) => `${phone.label}: ${phone.battery == null ? "unavailable" : `${phone.battery}%`}${phone.charging ? " charging" : ""}`);
  return lines.join("\n") || "No phones";
}

export function phonesBelow(phones: PhoneSnap[], threshold: number): PhoneSnap[] {
  return phones.filter((phone) => phone.battery != null && !phone.charging && phone.battery <= threshold);
}

export function ageMinutes(iso: string | null | undefined, now: number): number | null {
  const t = iso ? Date.parse(iso) : NaN;
  if (!Number.isFinite(t)) return null;
  return Math.max(0, Math.round((now - t) / 60_000));
}

export function sparkPoints(values: number[], width = 80, height = 24): string {
  const nums = values.filter((n) => Number.isFinite(n));
  if (nums.length < 2) return "";
  const min = Math.min(...nums);
  const max = Math.max(...nums);
  const span = Math.max(1, max - min);
  return nums
    .map((n, i) => {
      const x = (i / (nums.length - 1)) * width;
      const y = height - ((n - min) / span) * height;
      return `${i === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(" ");
}

export function unplugDue(pct: number | null, charging: boolean, limit: number): boolean {
  return limit > 0 && charging && pct != null && pct >= limit;
}

export function listenHoursLeft(listenH: number, left: number | null, right: number | null): number | null {
  const parts = [left, right].filter((n): n is number => n != null);
  if (!parts.length || listenH <= 0) return null;
  return Math.round(((listenH * Math.min(...parts)) / 100) * 10) / 10;
}

export function clampShareHours(hours: number): number {
  if (!Number.isFinite(hours)) return 1;
  return Math.min(72, Math.max(1, Math.round(hours)));
}

export function shareExpires(now: number, hours: number): number {
  return now + clampShareHours(hours) * 3_600_000;
}

export function shareActive(expiresAt: string, revoked: boolean, now: number): boolean {
  return !revoked && Date.parse(expiresAt) > now;
}

export function placeSentence(name: string, place: string | null, ago: string): string {
  return place ? `${name} was last at ${place} (${ago}).` : `${name} has no saved place.`;
}

export function tagFreshness(seenAt: string | null, now: number): "fresh" | "today" | "stale" | "unknown" {
  const minutes = ageMinutes(seenAt, now);
  if (minutes == null) return "unknown";
  if (minutes < 30) return "fresh";
  if (minutes < 24 * 60) return "today";
  return "stale";
}

export function separatedBuds(left: number | null, right: number | null): boolean {
  return left != null && right != null && Math.abs(left - right) >= 40;
}

export function minutesUntil(startIso: string, now: number): number | null {
  const t = Date.parse(startIso);
  if (!Number.isFinite(t) || t <= now) return null;
  return Math.ceil((t - now) / 60_000);
}

export function readingMinutes(words: number): number {
  if (!Number.isFinite(words) || words <= 0) return 0;
  return Math.max(1, Math.round(words / 220));
}

export function duplicateTitles(titles: string[]): string[] {
  const seen = new Map<string, number>();
  for (const title of titles) {
    const key = title.trim().toLowerCase();
    if (!key) continue;
    seen.set(key, (seen.get(key) ?? 0) + 1);
  }
  return [...seen.entries()].filter(([, count]) => count > 1).map(([key]) => key);
}

export function countLive(statuses: string[]): number {
  return statuses.filter((status) => status === "live").length;
}

export function expiringWithin(expires: string[], now: number, windowMs: number): number {
  return expires.filter((iso) => {
    const t = Date.parse(iso);
    return Number.isFinite(t) && t > now && t - now <= windowMs;
  }).length;
}

export function queueMinutes(durationsSec: number[]): number {
  const seconds = durationsSec.reduce((sum, value) => sum + (Number.isFinite(value) ? value : 0), 0);
  return Math.round(seconds / 60);
}

export function countLinks(links: { url?: string | null }[]): number {
  return links.filter((link) => (link.url ?? "").trim()).length;
}

export function lastCallText(name: string | null, ago: string): string {
  return name ? `Last call: ${name} · ${ago}` : "No calls yet";
}

export function batteryWords(pct: number | null, charging: boolean): string {
  if (pct == null) return "Battery unavailable";
  return `${pct}%${charging ? ", charging" : ""}`;
}

export function chargePace(hist: { t: number; pct: number; charging: boolean }[]): number | null {
  const seg: { t: number; pct: number }[] = [];
  for (let i = hist.length - 1; i >= 0; i--) {
    if (!hist[i].charging) break;
    seg.unshift(hist[i]);
  }
  if (seg.length < 2) return null;
  const hours = (seg[seg.length - 1].t - seg[0].t) / 3_600_000;
  const gain = seg[seg.length - 1].pct - seg[0].pct;
  if (hours < 1 / 6 || gain <= 0) return null;
  return Math.round((gain / hours) * 10) / 10;
}

export function lowestPhone(phones: PhoneSnap[]): PhoneSnap | null {
  return sortPhones(phones).find((phone) => phone.battery != null) ?? null;
}

export function placeSource(linked: boolean, hasPlace: boolean): "phone" | "marked" | "none" {
  if (linked && hasPlace) return "phone";
  if (hasPlace) return "marked";
  return "none";
}

export function viewerSeesPlace(active: boolean, hasPlace: boolean): boolean {
  return active && hasPlace;
}

export function batteryDelta(prev: number | null, next: number | null): number | null {
  if (prev == null || next == null) return null;
  return next - prev;
}

export function formatPct(n: number | null): string {
  if (n == null || !Number.isFinite(n)) return "—";
  return `${Math.max(0, Math.min(100, Math.round(n)))}%`;
}

export function groupByKind<T extends { kind: string }>(items: T[]): Record<string, T[]> {
  const out: Record<string, T[]> = {};
  for (const item of items) (out[item.kind] ??= []).push(item);
  return out;
}

export function staleIds(items: { id: string; seenAt: string | null }[], now: number, days = 7): string[] {
  const limit = days * 24 * 60;
  return items.filter((item) => {
    const minutes = ageMinutes(item.seenAt, now);
    return minutes != null && minutes >= limit;
  }).map((item) => item.id);
}

export function packLines(input: {
  phones: PhoneSnap[];
  items: ItemSnap[];
  history: { t: number; pct: number; charging: boolean }[];
  threshold: number;
  chargeLimit: number;
  now: number;
  lessonStart: string | null;
  words: number;
  titles: string[];
  statuses: string[];
  dropExpires: string[];
  queueSec: number[];
  links: { url?: string | null }[];
  lastCallName: string | null;
  lastCallAgo: string;
}): string[] {
  const low = lowestPhone(input.phones);
  const prev = input.history.length > 1 ? input.history[input.history.length - 2].pct : null;
  const latest = input.history.length ? input.history[input.history.length - 1].pct : low?.battery ?? null;
  const groups = groupByKind(input.items);
  return [
    `1. ${sortPhones(input.phones).map((phone) => phone.label).join(", ") || "No phones"}`,
    `2. Trend ${batteryTrend(prev, latest)}`,
    `3. ${batteryReport(input.phones).split("\n").length} line report`,
    `4. ${phonesBelow(input.phones, input.threshold).length} under ${input.threshold}%`,
    `5. ${ageMinutes(low?.lastSeen, input.now) ?? "—"} min since a reading`,
    `6. Sparkline ${sparkPoints(input.history.map((row) => row.pct)) ? "ready" : "needs two readings"}`,
    `7. Unplug ${input.phones.some((phone) => unplugDue(phone.battery, phone.charging, input.chargeLimit)) ? "yes" : "no"}`,
    `8. Battery request is on the phone card`,
    `9. Listen time uses the lower bud`,
    `10. Place shares last 1–72 hours`,
    `11. Expired or revoked shares hide the place`,
    `12. ${input.items[0] ? placeSentence(input.items[0].name, input.items[0].hasPlace ? "a saved spot" : null, "just now") : "No items"}`,
    `13. ${input.items.filter((item) => tagFreshness(item.seenAt, input.now) === "stale").length} stale`,
    `14. ${input.items.filter((item) => separatedBuds(item.batteryL, item.batteryR)).length} uneven pairs`,
    `15. ${NOT_FIND_MY.slice(0, 42)}…`,
    `16. Next lesson ${input.lessonStart ? `${minutesUntil(input.lessonStart, input.now) ?? 0} min` : "none"}`,
    `17. Reading ${readingMinutes(input.words)} min`,
    `18. Duplicate titles: ${duplicateTitles(input.titles).length}`,
    `19. Live releases: ${countLive(input.statuses)}`,
    `20. Drops expiring soon: ${expiringWithin(input.dropExpires, input.now, 2 * 3_600_000)}`,
    `21. Queue ${queueMinutes(input.queueSec)} min`,
    `22. ${countLinks(input.links)} links`,
    `23. ${lastCallText(input.lastCallName, input.lastCallAgo)}`,
    `24. ${batteryWords(low?.battery ?? null, !!low?.charging)}`,
    `25. Charge pace ${chargePace(input.history) ?? "—"} %/h`,
    `26. Lowest: ${low?.label ?? "none"}`,
    `27. Places: ${input.items.map((item) => placeSource(item.linked, item.hasPlace)).join(", ") || "none"}`,
    `28. Hours: ${SHARE_HOUR_CHOICES.join(", ")}`,
    `29. Viewer sees a place only while the share is active`,
    `30. Revoke hides it`,
    `31. Delta ${batteryDelta(prev, latest) ?? "—"}`,
    `32. ${formatPct(latest)}`,
    `33. Kinds: ${Object.keys(groups).length}`,
    `34. Week-old: ${staleIds(input.items.map((item) => ({ id: item.id, seenAt: item.seenAt })), input.now).length}`,
    `35. ${PACK35.length} checks`,
  ];
}
