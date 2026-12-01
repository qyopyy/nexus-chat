/**
 * Cross-app desk tools. Counts and times are derived only from the records passed in.
 */

export type CatchUpRow = { id: string; title: string; unread: number; lastAt: string | null };

export function chatCatchUp(
  chats: { id: string; kind: "dm" | "group"; name: string | null; lastAt: string | null }[],
  unread: Record<string, number>,
): CatchUpRow[] {
  return chats
    .map((chat) => {
      const count = unread[chat.id] ?? 0;
      const named = chat.name?.trim();
      return {
        id: chat.id,
        title: named || (chat.kind === "dm" ? "Direct message" : "Group"),
        unread: count,
        lastAt: chat.lastAt,
      };
    })
    .filter((row) => row.unread > 0)
    .sort((a, b) => {
      if (a.lastAt == null && b.lastAt == null) return a.title.localeCompare(b.title);
      if (a.lastAt == null) return -1;
      if (b.lastAt == null) return 1;
      return a.lastAt < b.lastAt ? -1 : a.lastAt > b.lastAt ? 1 : a.title.localeCompare(b.title);
    });
}

export function catchUpText(rows: CatchUpRow[]): string {
  if (!rows.length) return "Nothing unread.";
  const total = rows.reduce((sum, row) => sum + row.unread, 0);
  const lines = rows.map((row) => `${row.title} — ${row.unread} unread`);
  return [`${total} unread in ${rows.length} chat${rows.length === 1 ? "" : "s"}`, ...lines].join("\n");
}

export type CloudRow = { id: string; name: string; kind: string; bytes: number };

export function cloudSpace(files: CloudRow[]) {
  const byKind = new Map<string, { kind: string; bytes: number; count: number }>();
  let total = 0;
  let ignored = 0;
  const sized: { id: string; name: string; bytes: number }[] = [];
  for (const file of files) {
    if (!Number.isFinite(file.bytes) || file.bytes < 0) {
      ignored += 1;
      continue;
    }
    total += file.bytes;
    const slot = byKind.get(file.kind) ?? { kind: file.kind, bytes: 0, count: 0 };
    slot.bytes += file.bytes;
    slot.count += 1;
    byKind.set(file.kind, slot);
    sized.push({ id: file.id, name: file.name || "Untitled file", bytes: file.bytes });
  }
  sized.sort((a, b) => b.bytes - a.bytes || a.name.localeCompare(b.name));
  return {
    files: files.length,
    total,
    ignored,
    byKind: [...byKind.values()].sort((a, b) => b.bytes - a.bytes || a.kind.localeCompare(b.kind)),
    largest: sized.slice(0, 5),
  };
}

export type DropRow = { id: string; name: string; expiresAt: string; claimedAt: string | null };

export function dropExpiryBoard(rows: DropRow[], now = Date.now()) {
  const within2h: DropRow[] = [];
  const within24h: DropRow[] = [];
  const later: DropRow[] = [];
  const expired: DropRow[] = [];
  let badDate = 0;
  for (const row of rows) {
    if (row.claimedAt) continue;
    const at = Date.parse(row.expiresAt);
    if (!Number.isFinite(at)) {
      badDate += 1;
      continue;
    }
    const left = at - now;
    if (left <= 0) expired.push(row);
    else if (left <= 2 * 3_600_000) within2h.push(row);
    else if (left <= 24 * 3_600_000) within24h.push(row);
    else later.push(row);
  }
  const bySoonest = (a: DropRow, b: DropRow) => Date.parse(a.expiresAt) - Date.parse(b.expiresAt);
  within2h.sort(bySoonest);
  within24h.sort(bySoonest);
  later.sort(bySoonest);
  expired.sort(bySoonest);
  return { within2h, within24h, later, expired, badDate };
}

export function hoursSince(iso: string | null, now: number): number | null {
  if (!iso) return null;
  const at = Date.parse(iso);
  if (!Number.isFinite(at)) return null;
  return Math.max(0, Math.round(((now - at) / 3_600_000) * 10) / 10);
}

export function handoffBrief(
  phones: { label: string; battery: number | null; charging: boolean; lastSeen: string | null; platform?: string | null }[],
  now = Date.now(),
) {
  const lines = phones.map((phone) => {
    const age = hoursSince(phone.lastSeen, now);
    const battery = phone.battery == null || !Number.isFinite(phone.battery) ? "battery not reported" : `${Math.round(phone.battery)}%${phone.charging ? " charging" : ""}`;
    const seen = age == null ? "last seen unknown" : age < 1 ? "seen within the hour" : `last seen ${age}h ago`;
    const platform = phone.platform ? ` · ${phone.platform}` : "";
    return `${phone.label || "Phone"}${platform}: ${battery}, ${seen}`;
  });
  const stale = phones.filter((phone) => {
    const age = hoursSince(phone.lastSeen, now);
    return age == null || age >= 6;
  }).length;
  return { lines, stale, text: lines.length ? lines.join("\n") : "No phones on this account." };
}

export function reviewAges(rows: { id: string; title: string; status: string; submittedAt: string | null }[], now = Date.now()) {
  return rows
    .filter((row) => row.status === "in_review")
    .map((row) => {
      const at = row.submittedAt ? Date.parse(row.submittedAt) : NaN;
      const hours = Number.isFinite(at) ? Math.max(0, Math.round(((now - at) / 3_600_000) * 10) / 10) : null;
      return { id: row.id, title: row.title, hours };
    })
    .sort((a, b) => {
      if (a.hours == null && b.hours == null) return a.title.localeCompare(b.title);
      if (a.hours == null) return 1;
      if (b.hours == null) return -1;
      return b.hours - a.hours;
    });
}

export function setList(items: { title: string; artist: string; durationSec: number | null }[]) {
  let knownSeconds = 0;
  let missingLength = 0;
  const lines = items.map((item, index) => {
    const title = item.title.trim() || "Untitled";
    const artist = item.artist.trim();
    if (item.durationSec != null && Number.isFinite(item.durationSec) && item.durationSec > 0) {
      knownSeconds += item.durationSec;
      const min = Math.floor(item.durationSec / 60);
      const sec = Math.round(item.durationSec % 60);
      return `${index + 1}. ${title}${artist ? ` — ${artist}` : ""} (${min}:${String(sec).padStart(2, "0")})`;
    }
    missingLength += 1;
    return `${index + 1}. ${title}${artist ? ` — ${artist}` : ""}`;
  });
  return { lines, knownSeconds, missingLength, text: lines.join("\n") || "The queue is empty." };
}

export function cueSheet(projects: { title: string; trackCount: number; updatedAt: string; visibility: string }[]) {
  if (!projects.length) return "No cuts on this account.";
  return projects
    .map((project, index) => {
      const title = project.title.trim() || "Untitled cut";
      const tracks = Number.isFinite(project.trackCount) ? project.trackCount : 0;
      return `${index + 1}. ${title} — ${tracks} track${tracks === 1 ? "" : "s"} · ${project.visibility} · updated ${project.updatedAt.slice(0, 10)}`;
    })
    .join("\n");
}

export type LinkLintRow = { url: string; label?: string | null; start?: string | null; end?: string | null };

export function linkLint(links: LinkLintRow[]) {
  const issues: { level: "required" | "recommended"; message: string }[] = [];
  const seen = new Map<string, number>();
  links.forEach((link, index) => {
    const n = index + 1;
    const url = link.url.trim();
    const label = link.label?.trim() ?? "";
    if (!url) issues.push({ level: "required", message: `Button ${n} has no URL.` });
    else if (!/^https:\/\//i.test(url)) issues.push({ level: "recommended", message: `Button ${n} is not an https link.` });
    if (!label) issues.push({ level: "recommended", message: `Button ${n} has no label.` });
    if (url) seen.set(url, (seen.get(url) ?? 0) + 1);
    const start = link.start ? Date.parse(link.start) : NaN;
    const end = link.end ? Date.parse(link.end) : NaN;
    if (link.start && !Number.isFinite(start)) issues.push({ level: "required", message: `Button ${n} has a start time that is not a date.` });
    if (link.end && !Number.isFinite(end)) issues.push({ level: "required", message: `Button ${n} has an end time that is not a date.` });
    if (Number.isFinite(start) && Number.isFinite(end) && end < start) {
      issues.push({ level: "required", message: `Button ${n} ends before it starts.` });
    }
  });
  for (const [url, count] of seen) {
    if (count > 1) issues.push({ level: "recommended", message: `${url} is on ${count} buttons.` });
  }
  return issues;
}

export function callSheet(recents: { name: string; at: number; dir: "in" | "out"; video?: boolean }[]) {
  const days = new Map<string, { day: string; incoming: number; outgoing: number; video: number }>();
  for (const call of recents) {
    if (!Number.isFinite(call.at)) continue;
    const day = new Date(call.at).toISOString().slice(0, 10);
    const slot = days.get(day) ?? { day, incoming: 0, outgoing: 0, video: 0 };
    if (call.dir === "in") slot.incoming += 1;
    else slot.outgoing += 1;
    if (call.video) slot.video += 1;
    days.set(day, slot);
  }
  const list = [...days.values()].sort((a, b) => (a.day < b.day ? 1 : -1));
  const text = list.length
    ? list.map((day) => `${day.day}: ${day.incoming} in, ${day.outgoing} out${day.video ? `, ${day.video} video` : ""}`).join("\n")
    : "No calls on this device.";
  return { days: list, text };
}

export function termSnapshot(
  subjects: { subject: string; average: number | null; marks: number }[],
  homework: { subject: string; due: string; text: string }[],
  today: string,
) {
  const ranked = subjects.filter((row) => row.average != null && Number.isFinite(row.average) && row.marks > 0);
  const order = [...ranked].sort((a, b) => (a.average! - b.average!) || b.marks - a.marks || a.subject.localeCompare(b.subject));
  const weakest = order[0] ?? null;
  const strongest = order.length ? order[order.length - 1] : null;
  const due: { subject: string; due: string; text: string }[] = [];
  let overdue = 0;
  for (const item of homework) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(item.due)) continue;
    if (item.due < today) overdue += 1;
    else due.push(item);
  }
  due.sort((a, b) => a.due.localeCompare(b.due) || a.subject.localeCompare(b.subject));
  return { weakest, strongest: strongest && strongest !== weakest ? strongest : ranked.length === 1 ? strongest : strongest === weakest ? null : strongest, due: due.slice(0, 5), overdue };
}

const EARTH_KM = 6371;

export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number | null {
  if (![a.lat, a.lng, b.lat, b.lng].every((n) => Number.isFinite(n))) return null;
  if (Math.abs(a.lat) > 90 || Math.abs(b.lat) > 90 || Math.abs(a.lng) > 180 || Math.abs(b.lng) > 180) return null;
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * EARTH_KM * Math.asin(Math.min(1, Math.sqrt(h))) * 10) / 10;
}

export type SavedPlace = { id: string; name: string; lat: number; lng: number; at: number };
export type SavedShot = { id: string; title: string; note: string; ratio: string; done: boolean };
export type SavedRead = { id: string; title: string; url: string; words: number; minutes: number; read: boolean };
export type SavedMeet = { id: string; name: string; lat: number; lng: number; at: number };
export type SavedJourney = { id: string; from: string; to: string; minutes: number | null; at: number };

function trimName(name: string, max = 80) {
  return name.trim().slice(0, max);
}

function pointOk(lat: number, lng: number) {
  return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
}

export function addPlace(list: SavedPlace[], place: { name: string; lat: number; lng: number }, now: number): SavedPlace[] {
  const name = trimName(place.name);
  if (!name || !pointOk(place.lat, place.lng)) return list;
  return [{ id: `place-${now}`, name, lat: place.lat, lng: place.lng, at: now }, ...list.filter((row) => row.name !== name)].slice(0, 30);
}

export function addShot(list: SavedShot[], shot: { title: string; note: string; ratio: string }): SavedShot[] {
  const title = trimName(shot.title);
  if (!title) return list;
  return [{ id: `shot-${list.length}-${title}`, title, note: shot.note.trim().slice(0, 200), ratio: shot.ratio || "4:5", done: false }, ...list].slice(0, 40);
}

export function toggleShot(list: SavedShot[], id: string): SavedShot[] {
  return list.map((shot) => (shot.id === id ? { ...shot, done: !shot.done } : shot));
}

export function readingMinutesFromWords(words: number): number {
  if (!Number.isFinite(words) || words <= 0) return 0;
  return Math.max(1, Math.round(words / 220));
}

export function addReading(list: SavedRead[], item: { title: string; url: string; words: number }, now: number): SavedRead[] {
  const url = item.url.trim();
  const title = trimName(item.title, 120) || url;
  if (!/^https:\/\//i.test(url)) return list;
  const words = Number.isFinite(item.words) && item.words > 0 ? Math.round(item.words) : 0;
  const next: SavedRead = { id: `read-${now}`, title, url, words, minutes: readingMinutesFromWords(words), read: false };
  return [next, ...list.filter((row) => row.url !== url)].slice(0, 40);
}

export function toggleReading(list: SavedRead[], id: string): SavedRead[] {
  return list.map((row) => (row.id === id ? { ...row, read: !row.read } : row));
}

export function addMeet(list: SavedMeet[], meet: { name: string; lat: number; lng: number }, now: number): SavedMeet[] {
  const name = trimName(meet.name);
  if (!name || !pointOk(meet.lat, meet.lng)) return list;
  return [{ id: `meet-${now}`, name, lat: meet.lat, lng: meet.lng, at: now }, ...list].slice(0, 20);
}

export function addJourney(list: SavedJourney[], journey: { from: string; to: string; minutes: number | null }, now: number): SavedJourney[] {
  const from = trimName(journey.from);
  const to = trimName(journey.to);
  if (!from || !to) return list;
  const minutes = journey.minutes != null && Number.isFinite(journey.minutes) && journey.minutes > 0 ? Math.round(journey.minutes) : null;
  return [{ id: `trip-${now}`, from, to, minutes, at: now }, ...list.filter((row) => !(row.from === from && row.to === to))].slice(0, 20);
}

function readJson<T>(key: string, guard: (value: unknown) => T | null): T | null {
  if (typeof localStorage === "undefined") return null;
  try {
    return guard(JSON.parse(localStorage.getItem(key) ?? "null"));
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown) {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* private mode */
  }
}

export function loadList<T>(key: string, guard: (value: unknown) => T | null): T[] {
  const value = readJson(key, (raw) => (Array.isArray(raw) ? raw : null));
  if (!value) return [];
  return value.map(guard).filter((row): row is T => row != null);
}

export function saveList(key: string, value: unknown) {
  writeJson(key, value);
}
