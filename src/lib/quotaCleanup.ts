/**
 * Supabase Quota Cleanup Assistant (slate 2026-12-23) — turns the storage
 * numbers Nexus already has (admin_storage_overview, admin_storage_users,
 * admin_storage_breakdown, admin_storage_orphans) into a ranked clean-up
 * plan ahead of the plan-quota restriction warning: what to reap first,
 * who is over their limit, and how much each step wins back. Pure analysis;
 * the panel fetches and this decides. Nothing here deletes anything.
 */

export type StorageUserRow = {
  user_id: string;
  username: string | null;
  bytes: number;
  files: number;
  limit_bytes: number | null;
  unlimited?: boolean;
};

export type OrphanSummary = { total_objects: number; total_bytes: number };

export type CleanupStep = {
  id: string;
  title: string;
  detail: string;
  bytes: number; // estimated win
  action: "reap-orphans" | "talk-to-user" | "lower-default" | "review-kind" | "none";
};

export function fmtBytes(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let v = n;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i += 1;
  }
  return `${v >= 100 ? Math.round(v) : Math.round(v * 10) / 10} ${units[i]}`;
}

export function overLimitUsers(users: readonly StorageUserRow[]): StorageUserRow[] {
  return users
    .filter((u) => u.limit_bytes !== null && !u.unlimited && u.bytes > u.limit_bytes)
    .sort((a, b) => b.bytes - b.limit_bytes! - (a.bytes - a.limit_bytes!));
}

export function cleanupPlan(input: {
  totalBytes: number;
  orphans: OrphanSummary | null;
  users: readonly StorageUserRow[];
  byKind: readonly { kind: string; bytes: number; files: number }[];
  defaultBytes: number | null;
}): CleanupStep[] {
  const steps: CleanupStep[] = [];
  if (input.orphans && input.orphans.total_objects > 0) {
    steps.push({
      id: "orphans",
      title: `Reap ${input.orphans.total_objects.toLocaleString()} orphaned Drive objects`,
      detail: "Files in storage that no Drive row points at (deleted accounts, failed clean-ups). The Orphan reaper report below lists every path — delete them in the Supabase storage dashboard.",
      bytes: input.orphans.total_bytes,
      action: "reap-orphans",
    });
  }
  const over = overLimitUsers(input.users);
  for (const u of over.slice(0, 5)) {
    steps.push({
      id: `over-${u.user_id}`,
      title: `@${u.username ?? "unknown"} is ${fmtBytes(u.bytes - (u.limit_bytes ?? 0))} over their limit`,
      detail: `${fmtBytes(u.bytes)} stored across ${u.files} files vs a ${u.limit_bytes ? fmtBytes(u.limit_bytes) : "—"} limit. Ask them to clear old files, or raise their limit in Storage limits if it's legitimate.`,
      bytes: u.bytes - (u.limit_bytes ?? 0),
      action: "talk-to-user",
    });
  }
  const topKind = [...input.byKind].sort((a, b) => b.bytes - a.bytes)[0];
  if (topKind && input.totalBytes > 0 && topKind.bytes / input.totalBytes > 0.6) {
    steps.push({
      id: "kind",
      title: `${topKind.kind} is ${Math.round((topKind.bytes / input.totalBytes) * 100)}% of all storage`,
      detail: `${fmtBytes(topKind.bytes)} in ${topKind.files.toLocaleString()} files. If one kind dominates, a per-kind nudge (e.g. "archive old masters to cold storage") frees the most space.`,
      bytes: 0,
      action: "review-kind",
    });
  }
  if (input.defaultBytes === null) {
    steps.push({
      id: "default",
      title: "The default storage quota is Unlimited",
      detail: "With no default cap, one account can grow without bound. Setting a default (existing files are never deleted) makes growth predictable.",
      bytes: 0,
      action: "lower-default",
    });
  }
  if (steps.length === 0) {
    steps.push({
      id: "healthy",
      title: "Nothing urgent — storage looks healthy",
      detail: "No orphans, nobody over their limit, and a default quota is set. Re-run after the next growth spurt.",
      bytes: 0,
      action: "none",
    });
  }
  return steps.sort((a, b) => b.bytes - a.bytes || a.title.localeCompare(b.title));
}

/** One-line health verdict for the panel header. */
export function storageVerdict(totalBytes: number, orphans: OrphanSummary | null, overCount: number): string {
  const parts: string[] = [`${fmtBytes(totalBytes)} stored in Drive`];
  if (orphans && orphans.total_objects > 0) parts.push(`${fmtBytes(orphans.total_bytes)} reapable orphans`);
  if (overCount > 0) parts.push(`${overCount} user${overCount === 1 ? "" : "s"} over limit`);
  return parts.join(" · ");
}
