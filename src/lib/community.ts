"use client";

/**
 * Community Contributions — feature requests + bug-fix proposals from ANY
 * signed-in user, backed by public.community_requests /
 * public.community_votes and the community_vote / community_set_status
 * RPCs (migration supplied by the coordinator).
 *
 * Honesty rules baked in:
 *  - Submissions are reviewed by staff. Nothing here auto-merges code and
 *    no status is ever invented client-side — a status is whatever the
 *    server row says.
 *  - FAIL-SOFT: until the migration is applied the tables don't exist.
 *    Every call catches that, the board reports `backend: false`, and
 *    submissions fall back to a device-local outbox that the UI labels
 *    exactly that way ("saved on this device — not sent yet").
 *
 * Rate limit: at most 5 submissions per day for regular users; rank ≥ 2
 * (moderator+) is exempt, matching the Creations rule. The count is
 * best-effort client-side: today's server submissions by me (fetched)
 * plus today's device outbox entries, or — when the backend is
 * unreachable — today's device-local submission log.
 */
import { supabase } from "./supabase.ts";
import { cleanText } from "./creations.ts";
import { roleRank } from "./theme.ts";

export type CommunityKind = "feature" | "bugfix";
export type CommunityStatus = "new" | "planned" | "in_progress" | "shipped" | "declined";

export type CommunityRequest = {
  id: number;
  authorId: string | null;
  kind: CommunityKind;
  title: string;
  body: string;
  category: string;
  status: CommunityStatus;
  votes: number;
  createdAt: string;
};

export type CommunityDraft = {
  kind: CommunityKind;
  title: string;
  body: string;
  category: string;
  createdAt: number;
};

export const COMMUNITY_LIMITS = { titleMax: 120, bodyMax: 4000 } as const;
export const COMMUNITY_DAILY_LIMIT = 5;
export const COMMUNITY_STAFF_RANK = 2;
export const COMMUNITY_CATEGORIES = ["general", "chat", "calls", "drive", "music", "games", "nexusgram", "profile", "other"] as const;

export const COMMUNITY_STATUSES: CommunityStatus[] = ["new", "planned", "in_progress", "shipped", "declined"];

const STATUS_LABELS: Record<CommunityStatus, string> = {
  new: "New — waiting for review",
  planned: "Planned",
  in_progress: "In progress",
  shipped: "Shipped",
  declined: "Declined",
};

export function communityStatusLabel(status: string): string {
  return STATUS_LABELS[status as CommunityStatus] ?? "New — waiting for review";
}

/** Body cleaning that KEEPS paragraphs: cleanText() would collapse every
 *  newline to a space, mangling a structured bug report. Strip markup and
 *  control characters (except \n / \t) instead. */
export function cleanBody(v: unknown, max = COMMUNITY_LIMITS.bodyMax): string {
  if (typeof v !== "string") return "";
  return v.replace(/[<>]/g, "").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim().slice(0, max);
}

export function isCommunityStaff(rank: number | null | undefined): boolean {
  return (rank ?? 0) >= COMMUNITY_STAFF_RANK;
}

/** Rank the way the rest of the app does: profile site_role → roleRank(). */
export function rankFromRole(siteRole: string | null | undefined): number {
  return roleRank(siteRole);
}

/* ── pure helpers (unit-tested) ─────────────────────────────────────── */

export function validateCommunityRequest(input: { kind: CommunityKind; title: string; body: string }): string | null {
  if (cleanText(input.title, COMMUNITY_LIMITS.titleMax).length < 3) return "Give it a short title (at least 3 characters)";
  if (cleanBody(input.body).length < 10)
    return input.kind === "bugfix" ? "Describe the bug (at least 10 characters)" : "Add a few details (at least 10 characters)";
  return null;
}

export type CommunitySort = "top" | "newest";

export function sortRequests(list: readonly CommunityRequest[], sort: CommunitySort): CommunityRequest[] {
  const out = [...list];
  if (sort === "top") out.sort((a, b) => b.votes - a.votes || b.createdAt.localeCompare(a.createdAt) || b.id - a.id);
  else out.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id - a.id);
  return out;
}

export function filterRequests(list: readonly CommunityRequest[], query: string): CommunityRequest[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...list];
  return list.filter((r) => r.title.toLowerCase().includes(q) || r.body.toLowerCase().includes(q) || r.category.toLowerCase().includes(q));
}

const sameDay = (a: number, b: number) => new Date(a).toDateString() === new Date(b).toDateString();

export function countToday(timestamps: readonly (number | string)[], now = Date.now()): number {
  return timestamps.filter((t) => {
    const ms = typeof t === "number" ? t : Date.parse(t);
    return Number.isFinite(ms) && sameDay(ms, now);
  }).length;
}

/**
 * How many of today's submission slots a user has used.
 * Backend reachable: server-side submissions by me today + outbox entries
 * today (outbox entries are by definition not on the server yet).
 * Backend unreachable: the device-local submission log is all we have.
 */
export function submissionsUsedToday(args: { mineCreatedAt: readonly string[]; outbox: readonly CommunityDraft[]; log: readonly number[]; backendOk: boolean; now?: number }): number {
  const now = args.now ?? Date.now();
  if (args.backendOk) return countToday(args.mineCreatedAt, now) + countToday(args.outbox.map((o) => o.createdAt), now);
  return countToday(args.log, now);
}

export function canSubmitCommunity(used: number, rank: number | null | undefined): { ok: boolean; used: number; limit: number | null } {
  if (isCommunityStaff(rank)) return { ok: true, used, limit: null };
  return { ok: used < COMMUNITY_DAILY_LIMIT, used, limit: COMMUNITY_DAILY_LIMIT };
}

/** True when an error looks like "the community tables/RPCs don't exist yet". */
export function isMissingBackendError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const e = error as { code?: unknown; message?: unknown };
  const code = typeof e.code === "string" ? e.code : "";
  if (code === "42P01" || code === "PGRST205" || code === "PGRST202" || code === "42883") return true;
  const msg = typeof e.message === "string" ? e.message : "";
  return /does not exist|could not find the (table|function)|schema cache/i.test(msg);
}

/* ── row shaping ────────────────────────────────────────────────────── */

export function shapeRequest(raw: unknown): CommunityRequest | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const id = Number(r.id);
  if (!Number.isFinite(id)) return null;
  return {
    id,
    authorId: typeof r.author_id === "string" ? r.author_id : null,
    kind: r.kind === "bugfix" ? "bugfix" : "feature",
    title: cleanText(r.title, COMMUNITY_LIMITS.titleMax),
    body: typeof r.body === "string" ? r.body.slice(0, COMMUNITY_LIMITS.bodyMax) : "",
    category: typeof r.category === "string" && r.category ? r.category.slice(0, 40) : "general",
    status: COMMUNITY_STATUSES.includes(r.status as CommunityStatus) ? (r.status as CommunityStatus) : "new",
    votes: typeof r.votes === "number" && Number.isFinite(r.votes) ? r.votes : 0,
    createdAt: typeof r.created_at === "string" ? r.created_at : new Date(0).toISOString(),
  };
}

/* ── device-local log + outbox ──────────────────────────────────────── */

const LOG_KEY = "nexus.community.log";
const OUTBOX_KEY = "nexus.community.outbox";

function readJson<T>(key: string, fallback: T): T {
  try {
    if (typeof localStorage === "undefined") return fallback;
    const v = JSON.parse(localStorage.getItem(key) ?? "null") as T;
    return v ?? fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown) {
  try {
    if (typeof localStorage !== "undefined") localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage unavailable */
  }
}

export function loadSubmissionLog(): number[] {
  const arr = readJson<unknown[]>(LOG_KEY, []);
  return Array.isArray(arr) ? arr.filter((n): n is number => typeof n === "number" && Number.isFinite(n)).slice(0, 200) : [];
}

export function recordSubmission(now = Date.now()): number[] {
  const next = [now, ...loadSubmissionLog()].slice(0, 200);
  writeJson(LOG_KEY, next);
  return next;
}

export function loadOutbox(): CommunityDraft[] {
  const arr = readJson<unknown[]>(OUTBOX_KEY, []);
  if (!Array.isArray(arr)) return [];
  return arr
    .filter((d): d is CommunityDraft => !!d && typeof d === "object" && typeof (d as CommunityDraft).title === "string")
    .map((d): CommunityDraft => ({
      kind: d.kind === "bugfix" ? "bugfix" : "feature",
      title: cleanText(d.title, COMMUNITY_LIMITS.titleMax),
      body: typeof d.body === "string" ? d.body.slice(0, COMMUNITY_LIMITS.bodyMax) : "",
      category: typeof d.category === "string" ? d.category.slice(0, 40) : "general",
      createdAt: typeof d.createdAt === "number" && Number.isFinite(d.createdAt) ? d.createdAt : 0,
    }))
    .slice(0, 100);
}

export function addToOutbox(draft: Omit<CommunityDraft, "createdAt">, now = Date.now()): CommunityDraft[] {
  const next = [{ ...draft, createdAt: now }, ...loadOutbox()].slice(0, 100);
  writeJson(OUTBOX_KEY, next);
  return next;
}

/* ── server calls (all fail-soft) ───────────────────────────────────── */

export type BoardResult = { requests: CommunityRequest[]; votedIds: number[]; backend: boolean };

/** Public board: FEATURE requests only (bugfixes are author/staff-only by RLS). */
export async function fetchBoard(): Promise<BoardResult> {
  try {
    const { data, error } = await supabase.from("community_requests").select("id,author_id,kind,title,body,category,status,votes,created_at").eq("kind", "feature").order("votes", { ascending: false }).limit(200);
    if (error || !data) return { requests: [], votedIds: [], backend: !isMissingBackendError(error) };
    const requests = data.map(shapeRequest).filter((r): r is CommunityRequest => !!r);
    let votedIds: number[] = [];
    try {
      const votes = await supabase.from("community_votes").select("request_id");
      if (!votes.error && votes.data) votedIds = votes.data.map((v) => Number((v as { request_id: unknown }).request_id)).filter(Number.isFinite);
    } catch {
      /* votes are a nice-to-have; the board still renders */
    }
    return { requests, votedIds, backend: true };
  } catch {
    return { requests: [], votedIds: [], backend: false };
  }
}

export type MineResult = { requests: CommunityRequest[]; backend: boolean };

/** Everything I submitted — my features AND my bugfixes, with their real statuses. */
export async function fetchMine(userId: string | null): Promise<MineResult> {
  if (!userId) return { requests: [], backend: false };
  try {
    const { data, error } = await supabase.from("community_requests").select("id,author_id,kind,title,body,category,status,votes,created_at").eq("author_id", userId).order("created_at", { ascending: false }).limit(200);
    if (error || !data) return { requests: [], backend: !isMissingBackendError(error) };
    return { requests: data.map(shapeRequest).filter((r): r is CommunityRequest => !!r), backend: true };
  } catch {
    return { requests: [], backend: false };
  }
}

/** Staff review queue: all bugfix proposals (RLS lets rank ≥ 2 read them). */
export async function fetchBugfixQueue(): Promise<MineResult> {
  try {
    const { data, error } = await supabase.from("community_requests").select("id,author_id,kind,title,body,category,status,votes,created_at").eq("kind", "bugfix").order("created_at", { ascending: false }).limit(200);
    if (error || !data) return { requests: [], backend: !isMissingBackendError(error) };
    return { requests: data.map(shapeRequest).filter((r): r is CommunityRequest => !!r), backend: true };
  } catch {
    return { requests: [], backend: false };
  }
}

export type SubmitOutcome =
  | { outcome: "sent"; request: CommunityRequest }
  | { outcome: "device"; message: string }
  | { outcome: "rejected"; message: string };

export async function submitRequest(input: { kind: CommunityKind; title: string; body: string; category?: string }, ctx: { userId: string | null; rank: number | null | undefined }): Promise<SubmitOutcome> {
  const invalid = validateCommunityRequest(input);
  if (invalid) return { outcome: "rejected", message: invalid };
  const draft: Omit<CommunityDraft, "createdAt"> = {
    kind: input.kind,
    title: cleanText(input.title, COMMUNITY_LIMITS.titleMax),
    body: cleanBody(input.body),
    category: input.category && (COMMUNITY_CATEGORIES as readonly string[]).includes(input.category) ? input.category : "general",
  };

  // Rate limit (client-side, honest best effort — see header).
  const mine = ctx.userId ? await fetchMine(ctx.userId) : { requests: [], backend: false };
  const used = submissionsUsedToday({ mineCreatedAt: mine.requests.map((r) => r.createdAt), outbox: loadOutbox(), log: loadSubmissionLog(), backendOk: mine.backend });
  const gate = canSubmitCommunity(used, ctx.rank);
  if (!gate.ok) {
    return { outcome: "rejected", message: `You've used today's ${COMMUNITY_DAILY_LIMIT} community submissions — the limit resets tomorrow. Staff (moderators and up) aren't limited.` };
  }

  if (!ctx.userId) {
    addToOutbox(draft);
    recordSubmission();
    return { outcome: "device", message: "You're not signed in, so this was saved on this device only — it hasn't reached the team." };
  }
  try {
    const { data, error } = await supabase
      .from("community_requests")
      .insert({ author_id: ctx.userId, kind: draft.kind, title: draft.title, body: draft.body, category: draft.category })
      .select("id,author_id,kind,title,body,category,status,votes,created_at")
      .single();
    if (error || !data) throw error ?? new Error("insert failed");
    recordSubmission();
    const request = shapeRequest(data);
    if (request) return { outcome: "sent", request };
    return { outcome: "sent", request: { id: 0, authorId: ctx.userId, ...draft, status: "new", votes: 0, createdAt: new Date().toISOString() } };
  } catch {
    // Table missing (pre-migration) or any send failure: device outbox.
    addToOutbox(draft);
    recordSubmission();
    return { outcome: "device", message: "The community board isn't switched on yet (or couldn't be reached), so this was saved on this device — it hasn't reached the team yet." };
  }
}

/** Toggle my vote via the RPC; returns the server's new count, or null on failure. */
export async function toggleVote(requestId: number, on: boolean): Promise<{ ok: boolean; votes: number | null; missing: boolean }> {
  try {
    const { data, error } = await supabase.rpc("community_vote", { p_request: requestId, p_on: on });
    if (error) return { ok: false, votes: null, missing: isMissingBackendError(error) };
    return { ok: true, votes: typeof data === "number" ? data : null, missing: false };
  } catch (e) {
    return { ok: false, votes: null, missing: isMissingBackendError(e) };
  }
}

/** Staff only (enforced server-side by the RPC's rank check). */
export async function setStatus(requestId: number, status: CommunityStatus): Promise<{ ok: boolean; missing: boolean }> {
  try {
    const { error } = await supabase.rpc("community_set_status", { p_request: requestId, p_status: status });
    if (error) return { ok: false, missing: isMissingBackendError(error) };
    return { ok: true, missing: false };
  } catch (e) {
    return { ok: false, missing: isMissingBackendError(e) };
  }
}
