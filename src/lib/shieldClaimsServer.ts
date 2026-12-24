"use client";

// Shield 360 — Claim defense server persistence (1.74.1).
//
// Claims live in public.shield_claims, owner-scoped exactly like
// takedown_notices (see takedown.ts for the same patterns). The pure
// mapping/import helpers live in shieldClaims.ts; this module is the IO.
//
// First load after the switch runs a one-time import of the device-local
// claims written by 1.74.0 ("nexus:shield-claims:v1"): each claim is
// uploaded with its id, status and deadline intact, and removed from the
// local copy the moment it lands — so an interrupted import resumes where
// it stopped and never duplicates. If anything fails, the local data is
// left untouched and the caller shows the honest device-local state.

import { supabase, errorText } from "./supabase";
import { useApp, toast } from "@/store/app";
import {
  claimPatch,
  claimToRow,
  claimsImported,
  loadClaims,
  markClaimsImported,
  planClaimImport,
  rowToClaim,
  saveClaims,
  type ShieldClaim,
  type ShieldClaimRow,
} from "./shieldClaims";

async function listServerClaims(): Promise<ShieldClaim[] | null> {
  const me = useApp.getState().userId;
  if (!me) return null;
  const { data, error } = await supabase.from("shield_claims").select("*").eq("owner_id", me).order("created_at", { ascending: false }).limit(200);
  if (error) return null;
  return ((data ?? []) as ShieldClaimRow[]).map(rowToClaim);
}

export async function insertServerClaim(c: ShieldClaim): Promise<ShieldClaim | null> {
  const me = useApp.getState().userId;
  if (!me) {
    toast("Sign in to save claims to your account", "error");
    return null;
  }
  const { data, error } = await supabase.from("shield_claims").insert(claimToRow(c, me)).select().single();
  if (error) {
    toast(errorText(error), "error");
    return null;
  }
  return rowToClaim(data as ShieldClaimRow);
}

export async function updateServerClaim(c: ShieldClaim): Promise<boolean> {
  const { error } = await supabase.from("shield_claims").update(claimPatch(c)).eq("id", c.id);
  if (error) toast(errorText(error), "error");
  return !error;
}

export async function deleteServerClaim(id: string): Promise<boolean> {
  const { error } = await supabase.from("shield_claims").delete().eq("id", id);
  if (error) toast(errorText(error), "error");
  return !error;
}

export type ClaimSync = { claims: ShieldClaim[]; synced: boolean };

/**
 * Load the claims for the UI. synced=true: the list is the server's, and
 * mutations should go through the server functions above. synced=false:
 * the server could not be reached (or the one-time import failed) — the
 * list is the device-local copy, nothing was imported or lost, and the UI
 * must say claims are on this device only until a later load syncs them.
 */
export async function syncClaims(): Promise<ClaimSync> {
  const server = await listServerClaims();
  if (server === null) return { claims: loadClaims(), synced: false };

  if (!claimsImported()) {
    const local = loadClaims();
    if (local.length === 0) {
      markClaimsImported();
    } else {
      const plan = planClaimImport(local, new Set(server.map((c) => c.id)));
      const remaining = [...local];
      const uploaded: ShieldClaim[] = [];
      let failed = false;
      const me = useApp.getState().userId ?? "";
      for (const c of plan.toUpload) {
        const { data, error } = await supabase.from("shield_claims").insert(claimToRow(c, me)).select().single();
        if (error) {
          failed = true;
          break;
        }
        uploaded.push(rowToClaim(data as ShieldClaimRow));
        // Persist progress after every claim: the local copy only ever
        // holds what is not on the server yet, so a retry can't duplicate.
        const i = remaining.findIndex((x) => x.id === c.id);
        if (i >= 0) remaining.splice(i, 1);
        saveClaims(remaining);
      }
      if (failed) return { claims: loadClaims(), synced: false };
      markClaimsImported();
      const byId = new Map(server.map((c) => [c.id, c]));
      for (const c of uploaded) byId.set(c.id, c);
      return { claims: [...byId.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt)), synced: true };
    }
  }
  return { claims: server, synced: true };
}
