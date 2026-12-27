"use client";

// 999 Studio — sharing (2.0): the Supabase side of working on a song
// together and of presets that travel between people. Everything here needs
// the 20270108000000_daw_sharing migration; dawCloud.sharingStatus() says
// whether it is there. The rules live in pure, unit-tested modules —
// dawCollab.ts (merging, the live session) and dawPresets.ts (the preset
// book and its sync plan) — and in the migration's row-level security;
// this file only carries them over the wire.
//
// 1.105.0: six-digit join codes (they need 20270109000000_daw_join_codes;
// dawCloud.codesStatus() says whether it is there) and the Nexus friends a
// song can be opened to. What a code is and how its answers read is in
// dawJoinCode.ts.

import { errorText, isConfigured, supabase } from "@/lib/supabase";
import { type DawProject, projectClipIds, sanitizeProject } from "@/lib/daw";
import { type Beat, type CollabCloud } from "@/lib/dawCollab";
import { codesStatus, sharingStatus, uploadClips } from "@/lib/dawCloud";
import { type FriendshipRow, type JoinAnswer, type JoinCode, cleanCode, friendIds, isCode, readCode, readJoinAnswer } from "@/lib/dawJoinCode";
import { type PresetBook, type SharedPreset, type UserPreset, bookPut, cleanBook, cleanPreset, newShareToken, planPresetSync } from "@/lib/dawPresets";
import { getMeta, setMeta } from "@/lib/dawStore";

/** Turn a failed call into a sentence a person can act on. */
const fail = (error: unknown, fallback: string): never => {
  const e = error as { code?: string; message?: string } | null;
  if (!e) throw new Error(fallback);
  // raised on purpose by the database (limits, expired links): those messages are written for people
  if (e.code === "P0001" && e.message) throw new Error(e.message);
  if (e.code === "42501") throw new Error("You don’t have permission to do that.");
  if (/failed to fetch|load failed|networkerror|fetch failed/i.test(errorText(e))) throw new Error("No answer from Nexus. Check your connection and try again.");
  throw new Error(fallback);
};

// ---------------------------------------------------------------------------
// People

export interface NexusUser {
  id: string;
  username: string;
  /** display name, or the username when none is set */
  name: string;
}

interface ProfileRow {
  id: string;
  username: string | null;
  display_name: string | null;
}

const toUser = (r: ProfileRow): NexusUser => ({ id: r.id, username: r.username ?? "", name: (r.display_name ?? "").trim() || r.username || "Someone" });

/** Nexus users whose username starts with what was typed. */
export async function findUsers(query: string, exclude: readonly string[] = []): Promise<NexusUser[]> {
  const q = query.trim().replace(/^@/, "").replace(/[%_,()\\]/g, "");
  if (!q) return [];
  const { data, error } = await supabase.from("profiles").select("id,username,display_name").ilike("username", `${q}%`).order("username").limit(8);
  if (error) fail(error, "Couldn't search Nexus users.");
  return ((data ?? []) as ProfileRow[]).map(toUser).filter((u) => !exclude.includes(u.id));
}

async function usersById(ids: readonly string[]): Promise<Map<string, NexusUser>> {
  if (ids.length === 0) return new Map();
  const { data, error } = await supabase.from("profiles").select("id,username,display_name").in("id", [...ids]);
  if (error) fail(error, "Couldn't load names.");
  return new Map(((data ?? []) as ProfileRow[]).map((r) => [r.id, toUser(r)]));
}

/**
 * The signed-in person's Nexus friends (accepted friendships, the same ones
 * Nexus Chat shows), by name. The filter on my own id is here on purpose:
 * the answer must not depend on how wide the table's read rule is.
 */
export async function myFriends(userId: string): Promise<NexusUser[]> {
  const { data, error } = await supabase
    .from("friendships")
    .select("requester_id,addressee_id,status")
    .eq("status", "accepted")
    .or(`requester_id.eq.${userId},addressee_id.eq.${userId}`)
    .limit(500);
  if (error) fail(error, "Couldn't load your Nexus friends.");
  const ids = friendIds((data ?? []) as FriendshipRow[], userId);
  const names = await usersById(ids);
  return ids.map((id) => names.get(id)).filter((u): u is NexusUser => !!u);
}

/** The signed-in person's own name as others will see it in a shared song. */
export async function myName(userId: string, fallback: string): Promise<string> {
  if (!isConfigured) return fallback;
  try {
    return (await usersById([userId])).get(userId)?.name ?? fallback;
  } catch {
    return fallback;
  }
}

// ---------------------------------------------------------------------------
// Working on a song together

export interface SharedProject {
  ownerId: string;
  id: string;
  name: string;
  updatedMs: number;
  ownerName: string;
}

/** Songs other people shared with the signed-in account. Empty until the sharing migration is applied. */
export async function listShared(): Promise<SharedProject[]> {
  if ((await sharingStatus()) !== "on") return [];
  const { data, error } = await supabase.rpc("daw_shared_projects");
  if (error) fail(error, "Couldn't load shared songs.");
  return ((data ?? []) as { owner_id: string; id: string; name: string; updated_ms: number | string; owner_name: string }[]).map((r) => ({
    ownerId: r.owner_id,
    id: r.id,
    name: r.name || "Untitled 999",
    updatedMs: Number(r.updated_ms) || 0,
    ownerName: r.owner_name || "Someone",
  }));
}

async function fetchDoc(ownerId: string, projectId: string): Promise<DawProject | null> {
  const { data, error } = await supabase.from("daw_projects").select("data, updated_ms, deleted_at").eq("owner_id", ownerId).eq("id", projectId).retry(false).maybeSingle();
  if (error) fail(error, "Couldn't load the song.");
  const row = data as { data: unknown; updated_ms: number | string; deleted_at: string | null } | null;
  if (!row || row.deleted_at) return null;
  const p = sanitizeProject(row.data);
  return p ? { ...p, id: projectId, updatedAt: Number(row.updated_ms) || p.updatedAt } : null;
}

/** A shared song as the cloud holds it right now. Null when it is gone (deleted, or no longer shared with me). */
export function fetchShared(ownerId: string, projectId: string): Promise<DawProject | null> {
  return fetchDoc(ownerId, projectId);
}

/**
 * The cloud as one live session sees it (dawCollab.CollabSession).
 * @param name the name the others see for me (read at every beat: it may still be loading when the song opens)
 * @param asOwner the signed-in account owns the song (it may replace recordings in its own folder; a collaborator may only add)
 */
export function collabCloud(ownerId: string, projectId: string, name: () => string, asOwner: boolean): CollabCloud<DawProject> {
  return {
    async beat(leave = false): Promise<Beat> {
      const { data, error } = await supabase.rpc("daw_collab_beat", { p_owner: ownerId, p_project: projectId, p_name: name().slice(0, 60), p_leave: leave });
      if (error) {
        // removed from the song: from the inside that is the same as the song being gone
        if (/not on this project/i.test(error.message ?? "")) return { exists: false, updatedMs: 0, deleted: false, peers: [], members: 0 };
        fail(error, "No answer from the cloud.");
      }
      const b = (data ?? {}) as { exists?: boolean; updated_ms?: number | string; deleted?: boolean; peers?: { user_id: string; name: string }[]; members?: number };
      return {
        exists: !!b.exists,
        updatedMs: Number(b.updated_ms) || 0,
        deleted: !!b.deleted,
        peers: (b.peers ?? []).map((p) => ({ userId: p.user_id, name: p.name || "Someone" })),
        members: Number(b.members) || 0,
      };
    },
    get: () => fetchDoc(ownerId, projectId),
    async cas(doc, expected) {
      // recordings first: the song never points at audio the cloud doesn't have
      await uploadClips(ownerId, projectClipIds(doc), asOwner);
      const { data, error } = await supabase
        .from("daw_projects")
        .update({ name: doc.name.slice(0, 120), data: doc, updated_ms: doc.updatedAt })
        .eq("owner_id", ownerId)
        .eq("id", projectId)
        .eq("updated_ms", expected)
        .is("deleted_at", null)
        .select("updated_ms");
      if (error) fail(error, "Couldn't save the song.");
      return ((data ?? []) as unknown[]).length === 1;
    },
  };
}

export interface Invite {
  token: string;
  expiresAt: number;
}

export interface ShareInfo {
  /** collaborators (the owner is not in this list) */
  members: NexusUser[];
  /** the join link in force — only the owner gets to see it */
  invite: Invite | null;
  /** the six-digit join code in force — the owner's alone too; null as well where codes are not set up */
  code: JoinCode | null;
}

/** The join code of one of my songs that is in force right now. Null when there is none, or codes are not set up here. */
export async function joinCode(ownerId: string, projectId: string): Promise<JoinCode | null> {
  if ((await codesStatus()) !== "on") return null;
  const { data, error } = await supabase.from("daw_join_codes").select("code, expires_at").eq("owner_id", ownerId).eq("project_id", projectId).limit(1);
  if (error) fail(error, "Couldn't load the join code.");
  return readCode(((data ?? []) as unknown[])[0], Date.now());
}

/** Who is on a song, and (for its owner) the invite link and the join code. */
export async function shareInfo(ownerId: string, projectId: string, asOwner: boolean): Promise<ShareInfo> {
  const { data, error } = await supabase.from("daw_project_members").select("user_id").eq("owner_id", ownerId).eq("project_id", projectId);
  if (error) fail(error, "Couldn't load who is on this song.");
  const ids = ((data ?? []) as { user_id: string }[]).map((r) => r.user_id);
  const names = await usersById(ids);
  const members = ids.map((id) => names.get(id) ?? { id, username: "", name: "Someone" });
  let invite: Invite | null = null;
  if (asOwner) {
    const res = await supabase
      .from("daw_project_invites")
      .select("token, expires_at")
      .eq("owner_id", ownerId)
      .eq("project_id", projectId)
      .gt("expires_at", new Date().toISOString())
      .order("expires_at", { ascending: false })
      .limit(1);
    if (res.error) fail(res.error, "Couldn't load the invite link.");
    const row = ((res.data ?? []) as { token: string; expires_at: string }[])[0];
    if (row) invite = { token: row.token, expiresAt: Date.parse(row.expires_at) || 0 };
  }
  // the code is an extra: if it cannot be read, the rest of the sheet still stands
  const code = asOwner ? await joinCode(ownerId, projectId).catch(() => null) : null;
  return { members, invite, code };
}

/** Is anyone else on this song, or could someone join by link or code? (Decides whether its owner needs a live session.) */
export async function isShared(ownerId: string, projectId: string): Promise<boolean> {
  if ((await sharingStatus()) !== "on") return false;
  const info = await shareInfo(ownerId, projectId, true);
  return info.members.length > 0 || info.invite !== null || info.code !== null;
}

export async function addMember(ownerId: string, projectId: string, userId: string): Promise<void> {
  const { error } = await supabase.from("daw_project_members").upsert({ owner_id: ownerId, project_id: projectId, user_id: userId }, { onConflict: "owner_id,project_id,user_id", ignoreDuplicates: true });
  if (error) fail(error, "Couldn't add that person.");
}

/** Remove a collaborator — or, called with my own id, leave a song. */
export async function removeMember(ownerId: string, projectId: string, userId: string): Promise<void> {
  const { error } = await supabase.from("daw_project_members").delete().eq("owner_id", ownerId).eq("project_id", projectId).eq("user_id", userId);
  if (error) fail(error, "Couldn't remove that person.");
}

/** Make the join link (the one in force is reused). */
export async function createInvite(ownerId: string, projectId: string): Promise<Invite> {
  const have = (await shareInfo(ownerId, projectId, true)).invite;
  if (have) return have;
  const { data, error } = await supabase.from("daw_project_invites").insert({ owner_id: ownerId, project_id: projectId }).select("token, expires_at").single();
  const row = data as { token: string; expires_at: string } | null;
  if (error || !row) return fail(error, "Couldn't create the link.");
  return { token: row.token, expiresAt: Date.parse(row.expires_at) || 0 };
}

/** Switch the join link off. People who already joined stay on the song. */
export async function revokeInvites(ownerId: string, projectId: string): Promise<void> {
  const { error } = await supabase.from("daw_project_invites").delete().eq("owner_id", ownerId).eq("project_id", projectId);
  if (error) fail(error, "Couldn't switch the link off.");
}

/** Use a join link. Returns the song it opens. */
export async function joinProject(token: string): Promise<{ ownerId: string; projectId: string }> {
  const { data, error } = await supabase.rpc("daw_join_project", { p_token: token });
  const row = ((data ?? []) as { owner_id: string; project_id: string }[])[0];
  if (error || !row) return fail(error, "This invite link has expired or was removed.");
  return { ownerId: row.owner_id, projectId: row.project_id };
}

/** Make the six-digit join code of one of my songs. Asking again replaces the one in force. */
export async function createJoinCode(projectId: string): Promise<JoinCode> {
  const { data, error } = await supabase.rpc("daw_create_join_code", { p_project: projectId });
  const made = error ? null : readCode(((data ?? []) as unknown[])[0], Date.now());
  if (!made) return fail(error, "Couldn't make a join code.");
  return made;
}

/** Switch a song's join code off. People who already joined stay on the song. */
export async function revokeJoinCode(ownerId: string, projectId: string): Promise<void> {
  if ((await codesStatus()) !== "on") return;
  const { error } = await supabase.from("daw_join_codes").delete().eq("owner_id", ownerId).eq("project_id", projectId);
  if (error) fail(error, "Couldn't switch the code off.");
}

/**
 * Use a join code. The answer is a status, not an exception: "wrong", "wait"
 * and "gone" are things to tell the person (dawJoinCode.joinProblem). Only a
 * call that never reached the database throws.
 */
export async function joinByCode(code: string): Promise<JoinAnswer> {
  const digits = cleanCode(code);
  // not six digits: nothing to ask the database
  if (!isCode(digits)) return { status: "wrong", ownerId: "", projectId: "" };
  const { data, error } = await supabase.rpc("daw_join_by_code", { p_code: digits });
  if (error) fail(error, "That code couldn't be checked. Try again in a moment.");
  return readJoinAnswer(data);
}

// ---------------------------------------------------------------------------
// Presets: the device's book, and the account's presets in the cloud

const bookKey = (userId: string) => `presets:${userId}`;

export async function loadBook(userId: string): Promise<PresetBook> {
  return cleanBook(await getMeta<unknown>(bookKey(userId)));
}

export function saveBook(userId: string, book: PresetBook): Promise<void> {
  return setMeta(bookKey(userId), book);
}

interface PresetRow {
  id: string;
  owner_id?: string;
  name: string;
  category: string;
  data: unknown;
  updated_ms: number | string;
  owner_name?: string;
}

const toPreset = (r: PresetRow): UserPreset | null => cleanPreset({ id: r.id, name: r.name, category: r.category, fx: r.data, updatedAt: Number(r.updated_ms) || 0 });

function toShared(rows: PresetRow[]): SharedPreset[] {
  const out: SharedPreset[] = [];
  for (const r of rows) {
    const p = toPreset(r);
    if (p) out.push({ ...p, ownerId: r.owner_id ?? "", ownerName: r.owner_name || "Someone" });
  }
  return out;
}

async function pushPreset(userId: string, p: UserPreset): Promise<void> {
  const { error } = await supabase.from("daw_presets").upsert({ id: p.id, owner_id: userId, name: p.name, category: p.category, data: p.fx, updated_ms: p.updatedAt }, { onConflict: "id" });
  if (error) fail(error, "Couldn't save the preset to your account.");
}

/**
 * Line the device's presets up with the account's (dawPresets.planPresetSync)
 * and return the book as it stands afterwards. Call one at a time.
 */
export async function syncPresets(userId: string, book: PresetBook): Promise<PresetBook> {
  const { data, error } = await supabase.from("daw_presets").select("id, updated_ms").eq("owner_id", userId);
  if (error) fail(error, "Couldn't reach your presets.");
  const remote = ((data ?? []) as { id: string; updated_ms: number | string }[]).map((r) => ({ id: r.id, updatedMs: Number(r.updated_ms) || 0 }));
  const plan = planPresetSync(book, remote);
  let next: PresetBook = { items: [...book.items], deleted: [...book.deleted], synced: { ...book.synced } };
  for (const r of remote) {
    const mine = next.items.find((p) => p.id === r.id);
    if (mine && mine.updatedAt === r.updatedMs) next.synced[r.id] = r.updatedMs;
  }
  for (const id of plan.dropLocal) {
    next.items = next.items.filter((p) => p.id !== id);
    delete next.synced[id];
  }
  if (plan.pull.length) {
    const res = await supabase.from("daw_presets").select("id, name, category, data, updated_ms").eq("owner_id", userId).in("id", plan.pull);
    if (res.error) fail(res.error, "Couldn't download your presets.");
    for (const row of (res.data ?? []) as PresetRow[]) {
      const p = toPreset(row);
      if (!p) continue;
      next = bookPut(next, p);
      next.synced[p.id] = p.updatedAt;
    }
  }
  for (const id of plan.push) {
    const p = next.items.find((x) => x.id === id);
    if (!p) continue;
    await pushPreset(userId, p);
    next.synced[id] = p.updatedAt;
  }
  if (plan.deleteRemote.length) {
    const res = await supabase.from("daw_presets").delete().eq("owner_id", userId).in("id", plan.deleteRemote);
    if (res.error) fail(res.error, "Couldn't delete the preset from your account.");
  }
  // every delete this device was holding is settled now: sent, or already gone from the cloud
  next.deleted = [];
  return next;
}

// ---------------------------------------------------------------------------
// Presets: sharing

export interface PresetSharing {
  /** listed in the library every Nexus user can browse */
  isPublic: boolean;
  /** the secret of its share link, when one is on */
  token: string | null;
  /** people it was sent to */
  people: NexusUser[];
}

/** How one of my presets is shared right now. It is uploaded first if the cloud doesn't have it yet. */
export async function presetSharing(userId: string, p: UserPreset): Promise<PresetSharing> {
  const { data, error } = await supabase.from("daw_presets").select("is_public, share_token, updated_ms").eq("id", p.id).maybeSingle();
  if (error) fail(error, "Couldn't load how this preset is shared.");
  let row = data as { is_public: boolean; share_token: string | null; updated_ms: number | string } | null;
  if (!row || Number(row.updated_ms) !== p.updatedAt) {
    await pushPreset(userId, p);
    row = row ?? { is_public: false, share_token: null, updated_ms: p.updatedAt };
  }
  const res = await supabase.from("daw_preset_shares").select("user_id").eq("preset_id", p.id);
  if (res.error) fail(res.error, "Couldn't load who this preset was sent to.");
  const ids = ((res.data ?? []) as { user_id: string }[]).map((r) => r.user_id);
  const names = await usersById(ids);
  return { isPublic: !!row.is_public, token: row.share_token, people: ids.map((id) => names.get(id) ?? { id, username: "", name: "Someone" }) };
}

export async function setPresetPublic(presetId: string, on: boolean): Promise<void> {
  const { error } = await supabase.from("daw_presets").update({ is_public: on }).eq("id", presetId);
  if (error) fail(error, "Couldn't change the library listing.");
}

/** Switch the share link on (returns its secret) or off (null). */
export async function setPresetLink(presetId: string, on: boolean): Promise<string | null> {
  const token = on ? newShareToken() : null;
  const { error } = await supabase.from("daw_presets").update({ share_token: token }).eq("id", presetId);
  if (error) fail(error, "Couldn't change the link.");
  return token;
}

export async function sendPreset(presetId: string, toUserId: string): Promise<void> {
  const { error } = await supabase.from("daw_preset_shares").upsert({ preset_id: presetId, user_id: toUserId }, { onConflict: "preset_id,user_id", ignoreDuplicates: true });
  if (error) fail(error, "Couldn't send the preset.");
}

/** Take a preset back from someone — or, with my own id, drop one that was sent to me. */
export async function unsendPreset(presetId: string, userId: string): Promise<void> {
  const { error } = await supabase.from("daw_preset_shares").delete().eq("preset_id", presetId).eq("user_id", userId);
  if (error) fail(error, "Couldn't remove the preset.");
}

/** Presets other people sent to the signed-in account. */
export async function presetsSentToMe(): Promise<SharedPreset[]> {
  const { data, error } = await supabase.rpc("daw_presets_for_me");
  if (error) fail(error, "Couldn't load presets sent to you.");
  return toShared((data ?? []) as PresetRow[]);
}

/** The public library, newest first, optionally filtered by name. */
export async function presetLibrary(query: string): Promise<SharedPreset[]> {
  const { data, error } = await supabase.rpc("daw_preset_library", { p_query: query.trim().slice(0, 60), p_limit: 60 });
  if (error) fail(error, "Couldn't load the preset library.");
  return toShared((data ?? []) as PresetRow[]);
}

/** The preset behind a share link. Null when the link is off or wrong. Works signed out, too. */
export async function presetByToken(token: string): Promise<SharedPreset | null> {
  const { data, error } = await supabase.rpc("daw_preset_by_token", { p_token: token });
  if (error) fail(error, "Couldn't open the preset link.");
  return toShared((data ?? []) as PresetRow[])[0] ?? null;
}
