// Home widgets (pure): the chat snapshot the phone home-screen widget renders, and the
// founder widget's stat rows. Numbers only ever come from real sources (the chat list /
// unread counts already on the client, and the staff-gated /api/admin/health route) —
// a missing source renders "—", never an invented figure.

export type WidgetChat = { id: string; title: string; preview: string; unread: number; at: string | null };

export type WidgetSnapshot = {
  version: 1;
  /** epoch ms the snapshot was written */
  at: number;
  totalUnread: number;
  chats: WidgetChat[];
};

export type ChatLite = {
  id: string;
  kind: "dm" | "group";
  name: string | null;
  other_user_id?: string | null;
  last_message_at: string | null;
  last_message: string | null;
};

const clean = (s: string | null | undefined, max: number) => (s ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/** Newest 5 conversations by last activity, with unread counts — what the widget shows. */
export function buildWidgetSnapshot(
  chats: readonly ChatLite[],
  unread: Readonly<Record<string, number>>,
  titleOf: (c: ChatLite) => string,
  now = Date.now(),
): WidgetSnapshot {
  const sorted = chats
    .filter((c) => c.last_message_at || (unread[c.id] ?? 0) > 0)
    .slice()
    .sort((a, b) => Date.parse(b.last_message_at ?? "") - Date.parse(a.last_message_at ?? ""))
    .slice(0, 5);
  return {
    version: 1,
    at: now,
    totalUnread: Object.values(unread).reduce((sum, n) => sum + (Number.isFinite(n) ? Math.max(0, n) : 0), 0),
    chats: sorted.map((c) => ({
      id: c.id,
      title: clean(titleOf(c), 60) || "Chat",
      preview: clean(c.last_message, 90),
      unread: Math.max(0, unread[c.id] ?? 0),
      at: c.last_message_at,
    })),
  };
}

export function snapshotJson(snapshot: WidgetSnapshot): string {
  return JSON.stringify(snapshot);
}

/* ---------- founder widget ---------- */

export type AdminHealth = {
  ok?: boolean;
  build?: string;
  processUptimeSec?: number | null;
  serverLatencyMs?: number | null;
  db?: string | null;
  dbLatencyMs?: number | null;
  totalUsers?: number | null;
  totalMessages?: number | null;
  messagesToday?: number | null;
  onlineUsers?: number | null;
  signupsToday?: number | null;
};

export type FounderStat = { label: string; value: string };

const num = (v: number | null | undefined): string => (v == null || !Number.isFinite(v) ? "—" : v.toLocaleString("en-GB"));

export function uptimeText(sec: number | null | undefined): string {
  if (sec == null || !Number.isFinite(sec) || sec < 0) return "—";
  const s = Math.round(sec);
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))} min`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min`;
  return `${Math.floor(s / 86400)} d ${Math.floor((s % 86400) / 3600)} h`;
}

/**
 * Rows for the founder widget. `requestsToday` has no client-reachable source (the
 * daily-stats route is bearer-token/server-only by design), so it is always "—" here —
 * shown, not hidden, so the gap is honest.
 */
export function founderStatRows(health: AdminHealth | null): FounderStat[] {
  return [
    { label: "Users", value: num(health?.totalUsers) },
    { label: "Online now", value: num(health?.onlineUsers) },
    { label: "Messages today", value: num(health?.messagesToday) },
    { label: "Messages total", value: num(health?.totalMessages) },
    { label: "Signups today", value: num(health?.signupsToday) },
    { label: "Server uptime", value: uptimeText(health?.processUptimeSec) },
    { label: "Requests today", value: "—" },
    { label: "Database", value: health?.db === "ok" ? "OK" : health?.db === "down" ? "Down" : "—" },
  ];
}
