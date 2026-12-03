"use client";

import { errorText, supabase } from "./supabase";

export type RiderFlags = { pass: boolean; verified: boolean };

/** The pass and blue check stored on the account. Null when the call fails. */
export async function loadRiderRemote(): Promise<RiderFlags | null> {
  const { data, error } = await supabase.rpc("rider_me");
  const row = (Array.isArray(data) ? data[0] : data) as { pass?: boolean; verified?: boolean } | null;
  if (error || !row) return null;
  return { pass: row.pass === true, verified: row.verified === true };
}

/** Remember a pass this account bought, so the next device sees it. */
export async function markRiderPass(): Promise<string | null> {
  const { error } = await supabase.rpc("rider_mark_pass");
  return error ? errorText(error) : null;
}

/** Founders and admins turn the Rider Pass or the blue check on or off for any username. A null field is left as it is. */
export async function grantRiderFlags(username: string, patch: { pass?: boolean | null; verified?: boolean | null }): Promise<string | null> {
  const { error } = await supabase.rpc("rider_grant", {
    p_username: username,
    p_pass: patch.pass ?? null,
    p_verified: patch.verified ?? null,
  });
  return error ? errorText(error) : null;
}
