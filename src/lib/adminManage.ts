/**
 * Admin → Manage (1.56.0) — pure models for the user-management tab:
 * directory filtering, rank authority rules, suspend presets, presence,
 * chart series, on-device staff notes, per-user export payloads and the
 * release publisher snippet. Data access + RPC calls live in the panel
 * (AdminManage.tsx) on top of the existing admin_* RPCs; everything here
 * is derived from rows the caller already fetched, and is unit-tested.
 *
 * Rank numbers mirror ROLE_INFO in theme.ts (founder 5 … member 0) — the
 * same numbers the server enforces via my_rank()/rank_of().
 */
import type { ActivityDay } from "./adminTools.ts";
import type { AdminUserRow } from "./types.ts";

export const RANK_OF: Record<string, number> = { founder: 5, owner: 4, admin: 3, moderator: 2, vip: 1, member: 0 };
export const rankOf = (role: string | null | undefined) => RANK_OF[role ?? "member"] ?? 0;

/** Roles staff may hand out from the Manage tab (founder is never one). */
export const ASSIGNABLE_ROLES = ["owner", "admin", "moderator", "vip", "member"] as const;

// ─────────────────────────── directory filtering ────────────────────────────

export type DirStatus = "all" | "active" | "suspended" | "muted";
export type DirJoined = "all" | "7d" | "30d" | "90d";
export type DirSort = "newest" | "oldest" | "messages" | "name";
export type DirFilter = { query: string; role: string; status: DirStatus; joined: DirJoined; sort: DirSort };

export const EMPTY_DIR_FILTER: DirFilter = { query: "", role: "all", status: "all", joined: "all", sort: "newest" };

const DAY = 86_400_000;
const untilActive = (until: string | null | undefined, now: number) =>
  !!until && (until === "infinity" || new Date(until).getTime() > now);
export const isSuspended = (u: Pick<AdminUserRow, "banned_until">, now = Date.now()) => untilActive(u.banned_until, now);
export const isMutedRow = (u: Pick<AdminUserRow, "muted_until">, now = Date.now()) => untilActive(u.muted_until, now);

export function filterDirectory(users: AdminUserRow[], f: DirFilter, now = Date.now()): AdminUserRow[] {
  const q = f.query.trim().toLowerCase();
  const joinedMs = f.joined === "7d" ? 7 * DAY : f.joined === "30d" ? 30 * DAY : f.joined === "90d" ? 90 * DAY : null;
  const out = users.filter((u) => {
    if (q && !`${u.username} ${u.display_name} ${u.email ?? ""}`.toLowerCase().includes(q)) return false;
    if (f.role !== "all" && u.site_role !== f.role) return false;
    if (f.status === "suspended" && !isSuspended(u, now)) return false;
    if (f.status === "muted" && !isMutedRow(u, now)) return false;
    if (f.status === "active" && (isSuspended(u, now) || isMutedRow(u, now))) return false;
    if (joinedMs !== null && now - new Date(u.created_at).getTime() > joinedMs) return false;
    return true;
  });
  const by: Record<DirSort, (a: AdminUserRow, b: AdminUserRow) => number> = {
    newest: (a, b) => b.created_at.localeCompare(a.created_at),
    oldest: (a, b) => a.created_at.localeCompare(b.created_at),
    messages: (a, b) => b.message_count - a.message_count,
    name: (a, b) => a.username.localeCompare(b.username),
  };
  return out.sort(by[f.sort]);
}

// ─────────────────────────── rank authority ─────────────────────────────────

/**
 * The one rule every Manage action follows (the server re-checks it in
 * assert_can_moderate): you can only manage members ranked strictly below
 * you, never yourself, and the founder (rank 5) can never be managed —
 * nobody is above rank 5, so the rule covers it.
 */
export function canManageUser(callerRank: number, target: Pick<AdminUserRow, "site_role">, isSelf: boolean): boolean {
  if (isSelf) return false;
  return rankOf(target.site_role) < callerRank;
}

/** Roles this caller may assign to this target: strictly below the caller. */
export function roleOptionsFor(callerRank: number): string[] {
  return ASSIGNABLE_ROLES.filter((r) => rankOf(r) < callerRank);
}

// ─────────────────────────── suspend presets ────────────────────────────────

export type SuspendPreset = { id: string; label: string; minutes: number | null };
export const SUSPEND_PRESETS: SuspendPreset[] = [
  { id: "1h", label: "1 hour", minutes: 60 },
  { id: "24h", label: "24 hours", minutes: 1440 },
  { id: "7d", label: "7 days", minutes: 10_080 },
  { id: "30d", label: "30 days", minutes: 43_200 },
  { id: "perm", label: "Permanent", minutes: null },
];

/** ISO timestamp for a timed suspend, or null for a permanent ban. */
export function suspendUntil(preset: SuspendPreset, now = Date.now()): string | null {
  return preset.minutes === null ? null : new Date(now + preset.minutes * 60_000).toISOString();
}

// ─────────────────────────── presence / online ──────────────────────────────

export type PresenceRow = { user_id: string; updated_at: string };

/** userId → last-seen epoch ms, from user_presence heartbeats. */
export function lastSeenMap(rows: PresenceRow[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const r of rows) {
    const t = Date.parse(r.updated_at);
    if (Number.isFinite(t)) map.set(r.user_id, Math.max(map.get(r.user_id) ?? 0, t));
  }
  return map;
}

export function onlineIds(rows: PresenceRow[], now = Date.now(), withinMs = 5 * 60_000): string[] {
  return [...lastSeenMap(rows).entries()]
    .filter(([, t]) => now - t <= withinMs)
    .sort((a, b) => b[1] - a[1])
    .map(([id]) => id);
}

// ─────────────────────────── charts ─────────────────────────────────────────

export type ChartBar = { day: string; value: number; pct: number };

/** Last `limit` days of one activity metric as bar heights (0–100% of max). */
export function chartSeries(days: ActivityDay[], key: "signups" | "messages" | "active_users", limit = 30): ChartBar[] {
  const sorted = [...days].sort((a, b) => a.day.localeCompare(b.day)).slice(-limit);
  const max = Math.max(1, ...sorted.map((d) => Number(d[key]) || 0));
  return sorted.map((d) => {
    const value = Number(d[key]) || 0;
    return { day: d.day, value, pct: Math.round((value / max) * 100) };
  });
}

export const seriesTotal = (bars: ChartBar[]) => bars.reduce((a, b) => a + b.value, 0);

// ─────────────────────────── staff notes (on-device) ────────────────────────

/**
 * Staff notes live on the staff member's device (localStorage) — there is
 * no staff_notes table, and the panel labels them as such. When the
 * log_admin RPC accepts a call, the panel ALSO records the note in the
 * server audit log and marks it synced; the parse model is the same.
 */
export type StaffNote = { id: string; userId: string; author: string; text: string; at: number; synced: boolean };

export function parseStaffNotes(raw: string | null | undefined): StaffNote[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw) as unknown;
    if (!Array.isArray(v)) return [];
    return v.filter(
      (n): n is StaffNote =>
        !!n && typeof n === "object" && typeof (n as StaffNote).id === "string" && typeof (n as StaffNote).userId === "string" && typeof (n as StaffNote).text === "string",
    );
  } catch {
    return [];
  }
}

export function addStaffNote(notes: StaffNote[], note: StaffNote): StaffNote[] {
  return [note, ...notes].slice(0, 500);
}

export const notesFor = (notes: StaffNote[], userId: string) => notes.filter((n) => n.userId === userId);

// ─────────────────────────── per-user data export ───────────────────────────

export type UserExportInput = {
  exportedBy: string;
  exportedAt: string;
  user: AdminUserRow;
  profile: Record<string, unknown> | null;
  reportsAbout: unknown[];
  reportsFiled: number;
  recentMessages: unknown[];
  auditActions: unknown[];
  devices: unknown[];
  auditLogged: boolean;
};

/** The JSON payload downloaded for a per-user (GDPR-style) export. Only
 *  rows staff could already read are included; `auditLogged` records
 *  whether the export itself was written to the server audit log. */
export function buildUserExport(i: UserExportInput): Record<string, unknown> {
  return {
    export: "nexus-user-data",
    version: 1,
    exported_at: i.exportedAt,
    exported_by: i.exportedBy,
    audit_logged: i.auditLogged,
    account: {
      id: i.user.id,
      username: i.user.username,
      display_name: i.user.display_name,
      email: i.user.email,
      site_role: i.user.site_role,
      member_no: i.user.member_no ?? null,
      joined: i.user.created_at,
      message_count: i.user.message_count,
      banned_until: i.user.banned_until,
      ban_reason: i.user.ban_reason,
      muted_until: i.user.muted_until ?? null,
    },
    profile: i.profile,
    reports_about_user: i.reportsAbout,
    reports_filed_count: i.reportsFiled,
    recent_messages_sample: i.recentMessages,
    admin_actions_targeting_user: i.auditActions,
    devices: i.devices,
  };
}

export const exportFilename = (username: string, at = new Date()) =>
  `nexus-user-${username.toLowerCase().replace(/[^a-z0-9_]+/g, "-").replace(/^-+|-+$/g, "") || "user"}-${at.toISOString().slice(0, 10)}.json`;

// ─────────────────────────── release publisher ──────────────────────────────

/** A releaseNotes.ts-ready snippet for a drafted What's New entry. */
export function releaseSnippet(draft: { version: string; title: string; body: string }): string {
  const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n+/g, " ").trim();
  return [
    `{`,
    `  title: "${esc(draft.title)}",`,
    `  body: "${esc(draft.body)}",`,
    `},`,
    ``,
    `// → paste into the items[] of NEXUS_RELEASE (version ${draft.version || "x.y.z"}) in src/lib/releaseNotes.ts,`,
    `// then ship it with the batch. The Updates tab reads it from there.`,
  ].join("\n");
}

// ─────────────────────────── word-filter list ───────────────────────────────

/** Normalise an edited blocked-words list: trim, drop empties, dedupe (case-insensitive), cap length. */
export function cleanWordList(words: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const w of words) {
    const t = w.trim().slice(0, 60);
    if (!t) continue;
    const key = t.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(t);
  }
  return out.slice(0, 500);
}

export function toggleWord(words: string[], word: string): string[] {
  const t = word.trim();
  if (!t) return words;
  const has = words.some((w) => w.toLowerCase() === t.toLowerCase());
  return has ? words.filter((w) => w.toLowerCase() !== t.toLowerCase()) : cleanWordList([...words, t]);
}
