"use client";

// RPC wrappers for the Drive quota controls (1.58.0) — thin calls over the
// storage RPCs from migration 20261129150323. The pure planning/math lives
// in driveQuota.ts. Server-side the write RPCs require rank ≥3; the Drive
// Settings founder section only renders for rank 5.

import { supabase, errorText } from "./supabase";

export type StorageOverview = { default_bytes: number | null; total_bytes: number; files: number; over_limit: number };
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
