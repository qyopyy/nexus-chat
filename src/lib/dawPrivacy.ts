"use client";

// 999 Studio (1.110.0) — what the studio holds about a person in their Nexus
// account, and taking it out again: recordings no song uses, everything the
// studio has, or the account itself. What is on the device is dawStore's
// business (deviceUsage, wipeAccount).

import { projectClipIds } from "@/lib/daw";
import { cloudAnswers, clipsInUse, removeCloudClips, sanitizeProject, sharingStatus } from "@/lib/dawCloud";
import { wipeAccount } from "@/lib/dawStore";
import { errorText, supabase } from "@/lib/supabase";

export const CONTACT = "owner@qyopy.hu";

export interface AccountUsage {
  songs: number;
  recordings: number;
  bytes: number;
  presets: number;
  /** recordings that no song points at any more (of songs deleted before 1.110.0, or of takes that were cut) */
  unused: { ids: string[]; bytes: number };
}

interface StoredClip {
  id: string;
  bytes: number;
  at: number;
}

async function storedClips(userId: string): Promise<StoredClip[]> {
  const out: StoredClip[] = [];
  for (let offset = 0; offset < 20_000; offset += 1000) {
    const { data, error } = await supabase.storage.from("daw-audio").list(userId, { limit: 1000, offset, sortBy: { column: "name", order: "asc" } });
    if (error) throw new Error(errorText(error));
    const page = (data ?? []) as { id: string | null; name: string; created_at?: string | null; metadata?: { size?: number } | null }[];
    for (const f of page) if (f.id) out.push({ id: f.name, bytes: Number(f.metadata?.size) || 0, at: Date.parse(f.created_at ?? "") || 0 });
    if (page.length < 1000) break;
  }
  return out;
}

/** A recording is left out of "unused" for a day: another device may have sent it and be about to save its song. */
const SETTLE = 24 * 3600_000;

/** What the studio keeps in this account. Null when the account can't be asked right now. */
export async function accountUsage(userId: string, now = Date.now()): Promise<AccountUsage | null> {
  if ((await cloudAnswers()) !== "on") return null;
  const { data, error } = await supabase.from("daw_projects").select("data").eq("owner_id", userId).is("deleted_at", null);
  if (error) throw new Error(errorText(error));
  const rows = (data ?? []) as { data: unknown }[];
  const used = new Set<string>();
  let readable = true;
  for (const r of rows) {
    const p = sanitizeProject(r.data);
    if (p) for (const id of projectClipIds(p)) used.add(id);
    else readable = false;
  }
  const clips = await storedClips(userId);
  const unused = readable ? clips.filter((c) => !used.has(c.id) && now - c.at > SETTLE) : [];
  let presets = 0;
  if ((await sharingStatus()) === "on") {
    const res = await supabase.from("daw_presets").select("id", { count: "exact", head: true }).eq("owner_id", userId);
    presets = res.count ?? 0;
  }
  return { songs: rows.length, recordings: clips.length, bytes: clips.reduce((n, c) => n + c.bytes, 0), presets, unused: { ids: unused.map((c) => c.id), bytes: unused.reduce((n, c) => n + c.bytes, 0) } };
}

/** Remove recordings no song uses. Looked at again right before: one that a song has come to use since stays. */
export async function removeUnused(userId: string, ids: readonly string[]): Promise<number> {
  const used = await clipsInUse(userId);
  const gone = ids.filter((id) => !used.has(id));
  await removeCloudClips(userId, gone);
  return gone.length;
}

/**
 * Take everything 999 Studio keeps out of the account: songs, recordings and
 * presets, for everyone who works on or uses them. Each song leaves the
 * delete marker sync goes by, so the other devices of this account drop
 * their copies the next time they sync.
 */
export async function clearAccount(userId: string): Promise<void> {
  const at = Date.now();
  const { data, error } = await supabase.from("daw_projects").select("id").eq("owner_id", userId).is("deleted_at", null);
  if (error) throw new Error(errorText(error));
  const ids = ((data ?? []) as { id: string }[]).map((r) => r.id);
  for (let i = 0; i < ids.length; i += 50) {
    const rows = ids.slice(i, i + 50).map((id) => ({ owner_id: userId, id, name: "", data: {}, updated_ms: at, deleted_at: new Date(at).toISOString() }));
    const res = await supabase.from("daw_projects").upsert(rows, { onConflict: "owner_id,id" });
    if (res.error) throw new Error(errorText(res.error));
  }
  if ((await sharingStatus()) === "on") {
    const res = await supabase.from("daw_presets").delete().eq("owner_id", userId);
    if (res.error) throw new Error(errorText(res.error));
  }
  await removeCloudClips(
    userId,
    (await storedClips(userId)).map((c) => c.id),
  );
}

/** The username an account deletion has to be confirmed with, and whether the account has a password to check. */
export async function deletionCheck(userId: string): Promise<{ username: string; email: string; hasPassword: boolean }> {
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) throw new Error("Your account couldn’t be checked. Sign in again and try once more.");
  const meta = data.user.app_metadata as { provider?: string; providers?: string[] } | undefined;
  const providers = meta?.providers ?? [meta?.provider ?? ""];
  const row = await supabase.from("profiles").select("username").eq("id", userId).maybeSingle();
  const username = (row.data as { username?: string } | null)?.username ?? "";
  if (row.error || !username) throw new Error("Your account couldn’t be checked. Check your connection and try again.");
  return { username, email: data.user.email ?? "", hasPassword: providers.includes("email") };
}

/**
 * Delete the Nexus account, the way Settings → My Account does it in Nexus
 * Chat: the stored files first (they can only be reached while the account
 * still exists), then the account, then what is on this device.
 */
export async function deleteNexusAccount(userId: string, who: { username: string; email: string; hasPassword: boolean }, password: string): Promise<void> {
  if (who.hasPassword) {
    const { error } = await supabase.auth.signInWithPassword({ email: who.email, password });
    if (error) throw new Error(/invalid login/i.test(error.message) ? "That password is not right. Nothing was deleted." : `${error.message}. Nothing was deleted.`);
  }
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (token) {
    // Best effort, like in Nexus Chat: the database call below is the point of no return.
    const res = await fetch("/api/account/delete", { method: "POST", headers: { Authorization: `Bearer ${token}` } }).catch(() => null);
    if (!res?.ok) await clearAccount(userId).catch(() => undefined);
  }
  const { error } = await supabase.rpc("delete_my_account", { p_confirm: who.username });
  if (error) {
    const e = error as { code?: string; message?: string };
    throw new Error(e.code === "P0001" && e.message ? e.message : "The account couldn’t be deleted. Check your connection and try again.");
  }
  await wipeAccount(userId).catch(() => undefined);
  await supabase.auth.signOut().catch(() => undefined);
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith("nexus") || k.startsWith("sb-")) localStorage.removeItem(k);
  } catch {
    /* storage unavailable */
  }
}
