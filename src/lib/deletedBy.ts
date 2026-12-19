// "Removed by ..." label for messages a staff member deleted (set server-side by mod_delete_message).

export type DeletedInfo = { deleted_at?: string | null; deleted_by?: string | null; deleted_by_role?: string | null; author_id: string };

const LABEL: Record<string, { icon: string; text: string }> = {
  founder: { icon: "👑", text: "Removed by the founder" },
  owner: { icon: "👑", text: "Removed by the founder" },
  admin: { icon: "🛡️", text: "Removed by an admin" },
  moderator: { icon: "🔨", text: "Removed by a moderator" },
};

const RANK: Record<string, number> = { founder: 5, owner: 4, admin: 3, moderator: 2, vip: 1, member: 0 };

/** Admins, owners, and founders still see the deleted placeholder. Everyone else just loses the message. */
export function canSeeDeletedTombstone(role: string | null | undefined) {
  return (RANK[(role ?? "").trim().toLowerCase()] ?? 0) >= 3;
}

/** A realtime update can omit unchanged columns. Keep a deletion the chat already knows about. */
export function keepDeletedAt(previous: string | null | undefined, incoming: string | null | undefined) {
  return incoming === undefined ? (previous ?? null) : incoming;
}

/** Null for a normal "Message deleted" (author deleted it, or an older deletion with no record). */
export function removedBy(m: DeletedInfo): { icon: string; text: string; role: string } | null {
  if (!m.deleted_at || !m.deleted_by || m.deleted_by === m.author_id) return null;
  const hit = LABEL[(m.deleted_by_role ?? "").trim().toLowerCase()];
  return hit ? { ...hit, role: m.deleted_by_role as string } : null;
}
