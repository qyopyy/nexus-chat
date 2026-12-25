/**
 * Ban appeals client (1.98.0) — thin wrappers over the ban_appeals RPCs
 * (migration 20270106000000). Until that migration is applied the RPCs
 * don't exist; callers surface the error honestly.
 */

import { supabase, errorText } from "./supabase";

export type BanAppeal = {
  id: number;
  reason: string;
  status: "open" | "reviewed" | "dismissed";
  created_at: string;
  handled_at: string | null;
};

export type BanAppealRow = BanAppeal & {
  user_id: string;
  username: string;
  handled_by: string | null;
};

export async function submitBanAppeal(reason: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const { error } = await supabase.rpc("submit_ban_appeal", { p_reason: reason });
  if (error) return { ok: false, error: errorText(error) };
  return { ok: true };
}

export async function myBanAppeals(): Promise<BanAppeal[]> {
  const { data, error } = await supabase.rpc("my_ban_appeals");
  if (error) return [];
  return (data ?? []) as BanAppeal[];
}

export async function listBanAppeals(status: "open" | "reviewed" | "dismissed" | "all" = "open"): Promise<BanAppealRow[]> {
  const { data, error } = await supabase.rpc("list_ban_appeals", { p_status: status });
  if (error) return [];
  return (data ?? []) as BanAppealRow[];
}

export async function reviewBanAppeal(id: number, status: "reviewed" | "dismissed"): Promise<boolean> {
  const { error } = await supabase.rpc("review_ban_appeal", { p_id: id, p_status: status });
  return !error;
}
