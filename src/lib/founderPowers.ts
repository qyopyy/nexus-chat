/**
 * Founder → Profile powers — pure models for the founder-only Admin tab:
 * the verified-checkmark lookup, rename input validation that mirrors the
 * server rules, and RPC error mapping. All writes go through the EXISTING
 * sanctioned RPCs (admin_grant_badge / admin_revoke_badge /
 * admin_set_username / admin_ban / admin_ban_until / admin_unban), which
 * re-check rank server-side and write the audit row themselves; the one
 * new power, display-name forcing, calls admin_set_display_name from the
 * SQL file that ships with this batch (not applied until Martin approves
 * it) and degrades honestly until then. Everything here is unit-tested.
 */
import { isSuspended } from "./adminManage.ts";
import type { AdminUserRow, Badge } from "./types.ts";

/** The seeded badge that IS the Nexus checkmark (badges.key). */
export const VERIFIED_BADGE_KEY = "verified";

/** Founder seat rank (ROLE_INFO in theme.ts: founder 5 … member 0). */
export const FOUNDER_RANK = 5;

export const canUseFounderPowers = (rank: number): boolean => rank >= FOUNDER_RANK;

// ─────────────────────────── verified checkmark ─────────────────────────────

/** Catalog id of the "verified" badge, or null while the catalog is empty. */
export function verifiedBadgeId(catalog: Record<string, Badge>): string | null {
  for (const b of Object.values(catalog)) if (b.key === VERIFIED_BADGE_KEY) return b.id;
  return null;
}

/** True when the user currently holds the (not-revoked) verified badge. */
export function userHasVerified(ownedBadgeIds: readonly string[], catalog: Record<string, Badge>): boolean {
  const id = verifiedBadgeId(catalog);
  return id !== null && ownedBadgeIds.includes(id);
}

// ─────────────────────────── rename validation ──────────────────────────────

export type NameCheck = { ok: true; value: string } | { ok: false; error: string };

/**
 * Mirror of the server path for admin_set_username: the RPC lowercases and
 * trims; claim_username additionally strips leading "@"s, so the panel
 * accepts what a founder would naturally type. Rules mirror
 * check_username_rules exactly: 1–24 chars of [a-z0-9_.], never starting or
 * ending with . or _, never two dots in a row. Collision and reserved-name
 * checks stay server-side (the panel surfaces the server's answer).
 */
export function normalizeUsernameInput(raw: string): NameCheck {
  const v = (raw ?? "").trim().replace(/^@+/, "").trim().toLowerCase();
  if (!v) return { ok: false, error: "Enter a username first." };
  if (!/^[a-z0-9_.]{1,24}$/.test(v)) return { ok: false, error: "Usernames are 1–24 characters: letters, numbers, _ and ." };
  if (/^[._]|[._]$|\.\./.test(v)) return { ok: false, error: "A username can't start or end with . or _, or have two dots in a row" };
  return { ok: true, value: v };
}

/** Display names are free text; the app itself caps them at 40 characters. */
export function normalizeDisplayNameInput(raw: string): NameCheck {
  const v = (raw ?? "").replace(/\s+/g, " ").trim();
  if (!v) return { ok: false, error: "Enter a display name first." };
  if (v.length > 40) return { ok: false, error: "Display names are at most 40 characters." };
  return { ok: true, value: v };
}

/** Friendly, honest wording for an admin_set_username failure. */
export function renameErrorMessage(server: string | null | undefined): string {
  const raw = (server ?? "").trim();
  const m = raw.toLowerCase();
  if (!raw) return "The server refused that rename.";
  if (m.includes("taken")) return "That username is taken — pick a different one. Nothing was changed.";
  if (m.includes("reserved")) return "That username is reserved.";
  if (m.includes("usernames are") || m.includes("two dots")) return raw;
  if (m.includes("rank") || m.includes("permission") || m.includes("admins only")) {
    return "The server refused: you can only rename members ranked below you.";
  }
  if (m.includes("not found")) return "That user no longer exists.";
  return `The server refused: ${raw}`;
}

/**
 * True when an RPC error means admin_set_display_name simply isn't in the
 * database yet — the migration ships as a file and is applied only with
 * Martin's separate approval, so the panel must say that, not "it failed".
 */
export function isMissingDisplayNameRpc(message: string | null | undefined): boolean {
  const m = (message ?? "").toLowerCase();
  if (!m.includes("admin_set_display_name")) return false;
  return m.includes("could not find the function") || m.includes("does not exist") || m.includes("schema cache");
}

// ─────────────────────────── suspension state ───────────────────────────────

/** "Permanent ban" / "Suspended until <date>" for a row, or null when active. */
export function suspensionSummary(u: Pick<AdminUserRow, "banned_until" | "ban_reason">, now = Date.now()): string | null {
  if (!isSuspended(u, now)) return null;
  const base = u.banned_until === "infinity" ? "Permanent ban" : `Suspended until ${new Date(u.banned_until!).toLocaleString()}`;
  return u.ban_reason ? `${base} — ${u.ban_reason}` : base;
}
