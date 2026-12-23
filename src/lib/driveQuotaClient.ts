"use client";

// RPC wrappers for the Drive quota controls (1.58.0) — thin calls over the
// storage RPCs from migration 20261129150323. The pure planning/math lives
// in driveQuota.ts. Server-side the write RPCs require rank ≥3; the Drive
// Settings founder section only renders for rank 5.

import { supabase, errorText } from "./supabase";

export type StorageOverview = { default_bytes: number | null; total_bytes: number; files: number; over_limit: number; /** added by the 1.68 storage migration; absent before it */ users_with_files?: number; users_total?: number };
export type StorageUserRow = {
  id: string;
  username: string;
  display_name: string | null;
  site_role: string;
  used_bytes: number;
  files: number;
  limit_bytes: number | null;
  source: string;
  custom_bytes: number | null;
  custom_unlimited: boolean;
  note: string | null;
  /** newest vault_files.created_at for this user; added by the 1.68 storage migration, absent before it */
  last_file_at?: string | null;
};

export async function fetchStorageOverview(): Promise<StorageOverview> {
  const { data, error } = await supabase.rpc("admin_storage_overview");
  if (error) throw new Error(errorText(error));
  return data as StorageOverview;
}

export async function fetchStorageUsers(search: string, limit = 25): Promise<StorageUserRow[]> {
  const { data, error } = await supabase.rpc("admin_storage_users", { p_search: search, p_limit: limit });
  if (error) throw new Error(errorText(error));
  return (data ?? []) as StorageUserRow[];
}

/** Set the default quota for everyone. bytes = null means unlimited. */
export async function setDefaultStorage(bytes: number | null): Promise<void> {
  const { error } = await supabase.rpc("admin_set_default_storage", { p_bytes: bytes });
  if (error) throw new Error(errorText(error));
}

/** Per-user override: back to default, unlimited, or a custom size. */
export async function setUserStorage(userId: string, mode: "default" | "unlimited" | "custom", bytes?: number | null): Promise<void> {
  const { error } = await supabase.rpc("admin_set_user_storage", { p_user: userId, p_mode: mode, p_bytes: bytes ?? null, p_note: null });
  if (error) throw new Error(errorText(error));
}

/* ── Admin storage manager (1.68.0) ─────────────────────────────────────
   Breakdown + orphan report RPCs already live (slate23). The largest-files
   list, the admin file delete and the orphan purge arrive with the
   20261224000000 storage migration — until Martin applies it those calls
   fail with a missing-function error, which the UI turns into an honest
   "needs the storage update" state (isMissingRpc). */

export type StorageBreakdown = {
  vault_total_bytes: number;
  vault_files: number;
  by_kind: { kind: string; files: number; bytes: number }[];
  top_owners: { owner_id: string; username: string | null; bytes: number; files: number }[];
  objects: { bucket: string; objects: number; bytes: number }[];
};

export type StorageOrphanRow = { bucket: string; path: string; bytes: number; created_at: string; reason: string };
export type StorageOrphans = { total_objects: number; total_bytes: number; rows: StorageOrphanRow[] };

export type LargestFile = {
  id: string;
  name: string;
  folder: string;
  mime: string | null;
  bytes: number;
  created_at: string;
  owner_id: string;
  username: string | null;
  display_name: string | null;
};

/** True when an RPC simply doesn't exist yet (migration not applied). */
export function isMissingRpc(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error ?? "");
  return /could not find the function|PGRST202|does not exist/i.test(msg);
}

export async function fetchStorageBreakdown(): Promise<StorageBreakdown> {
  const { data, error } = await supabase.rpc("admin_storage_breakdown");
  if (error) throw new Error(errorText(error));
  return data as StorageBreakdown;
}

export async function fetchStorageOrphans(limit = 200): Promise<StorageOrphans> {
  const { data, error } = await supabase.rpc("admin_storage_orphans", { p_limit: limit });
  if (error) throw new Error(errorText(error));
  return data as StorageOrphans;
}

export async function fetchLargestFiles(limit = 50): Promise<LargestFile[]> {
  const { data, error } = await supabase.rpc("admin_storage_largest_files", { p_limit: limit });
  if (error) throw new Error(errorText(error));
  return (data ?? []) as LargestFile[];
}

/** Admin delete of someone else's Drive file (migration RPC; rank ≥3 server-side, audit-logged). */
export async function adminDeleteDriveFile(id: string): Promise<{ bytes: number }> {
  const { data, error } = await supabase.rpc("admin_storage_delete_file", { p_id: id });
  if (error) throw new Error(errorText(error));
  return data as { bytes: number };
}

/** Remove orphaned storage entries (migration RPC; re-checks every path server-side). */
export async function purgeOrphans(paths: string[]): Promise<{ deleted: number; bytes: number }> {
  const { data, error } = await supabase.rpc("admin_storage_purge_orphans", { p_paths: paths });
  if (error) throw new Error(errorText(error));
  return data as { deleted: number; bytes: number };
}
