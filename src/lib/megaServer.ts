/**
 * Mega server helpers — slowmode countdown math, device-local server
 * templates, invite summaries, role colour presets/contrast, member role
 * filters, join questions and emoji search. Pure logic plus guarded
 * localStorage helpers (templates + join-question drafts live on this
 * device only, and the UI labels them that way).
 */

/* ── slowmode countdown ────────────────────────────────────────────── */

/** Seconds until the next message is allowed; 0 when the sender may post now. */
export function slowmodeRemaining(lastSentAt: number | null, slowmodeSec: number, now: number): number {
  if (!lastSentAt || slowmodeSec <= 0) return 0;
  const left = lastSentAt + slowmodeSec * 1000 - now;
  return left <= 0 ? 0 : Math.ceil(left / 1000);
}

/** Site ranks — mirrors roleRank() in theme.ts and role_rank() in the DB. */
const SITE_RANKS: Record<string, number> = { founder: 5, owner: 4, admin: 3, moderator: 2, vip: 1, member: 0 };

/**
 * Who skips the message-send cooldown (slowmode): VIPs (rank 1) and every
 * staff rank — moderator, admin, owner, founder (rank ≥ 2). In other words
 * anyone ranked above a regular member. Mirrors the exemption inside the
 * enforce_slowmode() trigger (migration 20270103000000_slowmode_privileged_exempt);
 * the server stays the enforcer — this only drives the member-facing
 * banner/countdown so exempt users never see a cooldown that isn't theirs.
 */
export function slowmodeExempt(siteRole: string | null | undefined): boolean {
  return (SITE_RANKS[siteRole ?? "member"] ?? 0) >= 1;
}

const SLOW_KEY = "nexus:mega:slowmode-last";

export function loadSlowmodeLast(conversationId: string): number | null {
  try {
    const v = JSON.parse(localStorage.getItem(SLOW_KEY) ?? "{}") as Record<string, unknown>;
    const n = v[conversationId];
    return typeof n === "number" ? n : null;
  } catch {
    return null;
  }
}

export function saveSlowmodeLast(conversationId: string, at: number): void {
  try {
    const v = JSON.parse(localStorage.getItem(SLOW_KEY) ?? "{}") as Record<string, number>;
    v[conversationId] = at;
    localStorage.setItem(SLOW_KEY, JSON.stringify(v));
  } catch {
    /* ignore */
  }
}

/* ── server templates (device-local) ───────────────────────────────── */

export type TemplateChannel = { name: string; kind: string; topic?: string | null; slowmode?: number };
export type ServerTemplate = { id: string; name: string; channels: TemplateChannel[]; savedAt: number };

export function captureTemplate(name: string, channels: readonly TemplateChannel[], at: number): ServerTemplate {
  return {
    id: `tpl-${at.toString(36)}`,
    name: name.trim().slice(0, 60) || "Untitled template",
    channels: channels.slice(0, 50).map((c) => ({
      name: c.name.trim().slice(0, 80),
      kind: c.kind,
      topic: c.topic ? c.topic.slice(0, 200) : null,
      slowmode: c.slowmode ?? 0,
    })).filter((c) => c.name),
    savedAt: at,
  };
}

/** Shareable text code for a template (base64url JSON, Nexus-prefixed). */
export function templateCode(t: ServerTemplate): string {
  const json = JSON.stringify({ name: t.name, channels: t.channels });
  const b64 = typeof btoa === "function" ? btoa(unescape(encodeURIComponent(json))) : Buffer.from(json, "utf8").toString("base64");
  return `NXTPL1.${b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")}`;
}

export function parseTemplateCode(code: string, at: number): ServerTemplate | null {
  const m = /^NXTPL1\.([A-Za-z0-9_-]+)$/.exec(code.trim());
  if (!m) return null;
  try {
    const b64 = m[1].replace(/-/g, "+").replace(/_/g, "/");
    const json = typeof atob === "function" ? decodeURIComponent(escape(atob(b64))) : Buffer.from(b64, "base64").toString("utf8");
    const v = JSON.parse(json) as { name?: unknown; channels?: unknown };
    if (typeof v.name !== "string" || !Array.isArray(v.channels)) return null;
    const channels = (v.channels as TemplateChannel[]).filter(
      (c) => c && typeof c.name === "string" && typeof c.kind === "string",
    );
    if (!channels.length) return null;
    return captureTemplate(v.name, channels, at);
  } catch {
    return null;
  }
}

/** Channels from the template that don't already exist (by kind + lowercase name). */
export function templatePlan(t: ServerTemplate, existing: readonly { name: string | null; kind: string }[]): TemplateChannel[] {
  const have = new Set(existing.map((c) => `${c.kind}:${(c.name ?? "").trim().toLowerCase()}`));
  return t.channels.filter((c) => !have.has(`${c.kind}:${c.name.trim().toLowerCase()}`));
}

export function parseTemplates(raw: string | null): ServerTemplate[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw) as unknown;
    if (!Array.isArray(v)) return [];
    return v.filter(
      (x): x is ServerTemplate =>
        !!x && typeof x === "object" && typeof (x as ServerTemplate).id === "string" &&
        typeof (x as ServerTemplate).name === "string" && Array.isArray((x as ServerTemplate).channels),
    ).slice(0, 20);
  } catch {
    return [];
  }
}

const TPL_KEY = "nexus:mega:server-templates";

export function loadTemplates(): ServerTemplate[] {
  try {
    return parseTemplates(localStorage.getItem(TPL_KEY));
  } catch {
    return [];
  }
}

export function saveTemplates(list: ServerTemplate[]): void {
  try {
    localStorage.setItem(TPL_KEY, JSON.stringify(list.slice(0, 20)));
  } catch {
    /* ignore */
  }
}

/* ── invite summary ────────────────────────────────────────────────── */

export type InviteLike = { uses?: number | null; max_uses?: number | null; expires_at?: string | null };

export type InviteSummary = { total: number; totalUses: number; expiringSoon: number; exhausted: number; topUses: number };

export function summariseInvites(invites: readonly InviteLike[], now: number): InviteSummary {
  let totalUses = 0;
  let expiringSoon = 0;
  let exhausted = 0;
  let topUses = 0;
  for (const inv of invites) {
    const uses = inv.uses ?? 0;
    totalUses += uses;
    topUses = Math.max(topUses, uses);
    if (inv.expires_at) {
      const left = new Date(inv.expires_at).getTime() - now;
      if (left > 0 && left <= 24 * 3600_000) expiringSoon++;
    }
    if (inv.max_uses && uses >= inv.max_uses) exhausted++;
  }
  return { total: invites.length, totalUses, expiringSoon, exhausted, topUses };
}

/* ── role colours ──────────────────────────────────────────────────── */

export const ROLE_COLOR_PRESETS = [
  "#EB459E", "#ED4245", "#E3E5E8", "#FEE75C", "#57F287", "#1ABC9C",
  "#3498DB", "#5865F2", "#9B59B6", "#E91E63", "#F26522", "#95A5A6",
  "#607D8B", "#7289DA", "#43B581", "#FAA61A",
] as const;

export function isValidHexColor(v: string): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(v.trim());
}

/** Black or white text for a background hex — whichever reads better (WCAG luminance). */
export function readableTextOn(hex: string): "#000000" | "#ffffff" {
  if (!isValidHexColor(hex)) return "#ffffff";
  const n = parseInt(hex.slice(1), 16);
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  const lum = 0.2126 * lin(n >> 16) + 0.7152 * lin((n >> 8) & 0xff) + 0.0722 * lin(n & 0xff);
  return lum > 0.35 ? "#000000" : "#ffffff";
}

/* ── member quick filter ───────────────────────────────────────────── */

export type MemberLike = { user_id: string; role: string };

export function filterMembersByRole<T extends MemberLike>(members: readonly T[], role: string): T[] {
  if (role === "all") return [...members];
  return members.filter((m) => m.role === role);
}

export function roleCounts(members: readonly MemberLike[]): Record<string, number> {
  const out: Record<string, number> = { all: members.length };
  for (const m of members) out[m.role] = (out[m.role] ?? 0) + 1;
  return out;
}

/* ── join questions (device-local draft) ───────────────────────────── */

export type JoinQuestion = { id: string; q: string; required: boolean };
export const JOIN_QUESTION_MAX = 5;

export function normaliseQuestions(list: readonly JoinQuestion[]): JoinQuestion[] {
  return list
    .map((x) => ({ id: x.id, q: x.q.trim().slice(0, 200), required: !!x.required }))
    .filter((x) => x.q)
    .slice(0, JOIN_QUESTION_MAX);
}

export function parseQuestions(raw: string | null): JoinQuestion[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw) as unknown;
    if (!Array.isArray(v)) return [];
    return normaliseQuestions(
      v.filter((x): x is JoinQuestion => !!x && typeof x === "object" && typeof (x as JoinQuestion).id === "string" && typeof (x as JoinQuestion).q === "string"),
    );
  } catch {
    return [];
  }
}

const QUESTIONS_KEY = "nexus:mega:join-questions";

export function loadQuestions(spaceId: string): JoinQuestion[] {
  try {
    const all = JSON.parse(localStorage.getItem(QUESTIONS_KEY) ?? "{}") as Record<string, string>;
    return parseQuestions(all[spaceId] ?? null);
  } catch {
    return [];
  }
}

export function saveQuestions(spaceId: string, list: JoinQuestion[]): void {
  try {
    const all = JSON.parse(localStorage.getItem(QUESTIONS_KEY) ?? "{}") as Record<string, string>;
    all[spaceId] = JSON.stringify(normaliseQuestions(list));
    localStorage.setItem(QUESTIONS_KEY, JSON.stringify(all));
  } catch {
    /* ignore */
  }
}

/** Missing required answers, by question id — used to preview the join form. */
export function missingRequiredAnswers(questions: readonly JoinQuestion[], answers: Record<string, string>): string[] {
  return questions.filter((q) => q.required && !(answers[q.id] ?? "").trim()).map((q) => q.id);
}

/* ── emoji management search ───────────────────────────────────────── */

export function filterEmojisByName<T extends { name: string }>(list: readonly T[], query: string): T[] {
  const q = query.trim().toLowerCase().replace(/^:+|:+$/g, "");
  if (!q) return [...list];
  return list.filter((e) => e.name.toLowerCase().includes(q));
}
