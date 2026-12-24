/**
 * Server role icons (v1.70.0) — a small emoji shown beside usernames for
 * members holding a custom role. The icon lives on space_roles.icon, a
 * column added by migration 20261227000000_mega_chat20.sql. Until that
 * migration is applied the reads simply find no icon field and the write
 * path reports "pending" so the UI can say so honestly instead of failing.
 */

import { supabase, errorText } from "./supabase.ts";
import { listMemberRoles, listRoles } from "./spaceExtras.ts";
import { isValidRoleIcon } from "./roleIconsCore.ts";

export { ROLE_ICON_CHOICES, isValidRoleIcon } from "./roleIconsCore.ts";

type RoleRow = { id: string; icon?: string | null };
type CacheEntry = { at: number; byUser: Map<string, string>; byRole: Map<string, string> };

const cache = new Map<string, CacheEntry>();
const listeners = new Set<() => void>();
const TTL = 60_000;

export function subscribeRoleIcons(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

function emit() {
  for (const cb of listeners) cb();
}

/** Load (and cache) role icons for a space: userId → icon of their highest icon-bearing role. */
export async function loadRoleIcons(spaceId: string, force = false): Promise<Map<string, string>> {
  const hit = cache.get(spaceId);
  if (hit && !force && Date.now() - hit.at < TTL) return hit.byUser;
  const [roles, memberRoles] = await Promise.all([listRoles(spaceId), listMemberRoles(spaceId)]);
  const byRole = new Map<string, string>();
  for (const r of roles as RoleRow[]) {
    if (isValidRoleIcon(r.icon)) byRole.set(r.id, r.icon);
  }
  const byUser = new Map<string, string>();
  // roles come back ordered by position desc — first icon-bearing role wins
  const roleOrder = new Map((roles as RoleRow[]).map((r, i) => [r.id, i]));
  const mine = new Map<string, { icon: string; order: number }>();
  for (const mr of memberRoles) {
    const icon = byRole.get(mr.role_id);
    if (!icon) continue;
    const order = roleOrder.get(mr.role_id) ?? 999;
    const prev = mine.get(mr.user_id);
    if (!prev || order < prev.order) mine.set(mr.user_id, { icon, order });
  }
  for (const [userId, v] of mine) byUser.set(userId, v.icon);
  cache.set(spaceId, { at: Date.now(), byUser, byRole });
  emit();
  return byUser;
}

export function cachedRoleIcon(spaceId: string | null | undefined, userId: string): string | null {
  if (!spaceId) return null;
  return cache.get(spaceId)?.byUser.get(userId) ?? null;
}

export function cachedRoleIconByRole(spaceId: string, roleId: string): string | null {
  return cache.get(spaceId)?.byRole.get(roleId) ?? null;
}

export type SetIconResult = "saved" | "pending" | "error";

/** Write a role icon. "pending" = the icon column isn't in the database yet. */
export async function setRoleIcon(spaceId: string, roleId: string, icon: string | null): Promise<SetIconResult> {
  const { error } = await supabase.from("space_roles").update({ icon }).eq("id", roleId);
  if (!error) {
    await loadRoleIcons(spaceId, true);
    return "saved";
  }
  const msg = errorText(error).toLowerCase();
  if (msg.includes("icon") || msg.includes("column") || msg.includes("schema")) return "pending";
  return "error";
}
