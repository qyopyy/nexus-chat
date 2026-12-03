"use client";

import { errorText, supabase } from "./supabase";
import type { RiderGrant } from "./synthRider";

function num(value: unknown) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

function list(value: unknown) {
  return Array.isArray(value) ? value.filter((id) => typeof id === "string") : [];
}

/** The pass, premium pass, blue check, and staff grants stored on the account. */
export async function loadRiderRemote(): Promise<RiderGrant | null> {
  const { data, error } = await supabase.rpc("rider_me");
  const row = (Array.isArray(data) ? data[0] : data) as {
    pass?: boolean;
    verified?: boolean;
    premium_pass?: boolean;
    grant_coins?: number | string;
    grant_elixirs?: number | string;
    xp_boost?: number | string;
    motors?: unknown;
    skins?: unknown;
  } | null;
  if (error || !row) return null;
  return {
    pass: row.pass === true,
    verified: row.verified === true,
    premium: row.premium_pass === true,
    grantCoins: num(row.grant_coins),
    grantElixirs: num(row.grant_elixirs),
    xpBoost: num(row.xp_boost),
    motors: list(row.motors),
    skins: list(row.skins),
  };
}

/** Remember a pass this account bought, so the next device sees it. */
export async function markRiderPass(): Promise<string | null> {
  const { error } = await supabase.rpc("rider_mark_pass");
  return error ? errorText(error) : null;
}

export async function markRiderPremium(): Promise<string | null> {
  const { error } = await supabase.rpc("rider_mark_premium");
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

/** Add coins, elixirs, a motor, a skin, boost runs, or the premium pass for any username. */
export async function grantRiderPack(username: string, pack: {
  coins?: number;
  elixirs?: number;
  premium?: boolean | null;
  motor?: string | null;
  skin?: string | null;
  xpBoost?: number;
}): Promise<string | null> {
  const { error } = await supabase.rpc("rider_staff_grant", {
    p_username: username,
    p_coins: Math.max(0, Math.floor(pack.coins ?? 0)),
    p_elixirs: Math.max(0, Math.floor(pack.elixirs ?? 0)),
    p_premium: pack.premium ?? null,
    p_motor: pack.motor ?? null,
    p_skin: pack.skin ?? null,
    p_xp_boost: Math.max(0, Math.floor(pack.xpBoost ?? 0)),
  });
  return error ? errorText(error) : null;
}
