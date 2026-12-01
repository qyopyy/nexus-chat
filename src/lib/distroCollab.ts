"use client";

import { supabase } from "./supabase";
import { useApp } from "@/store/app";

export type CollabRole = "viewer" | "editor";
export type CollabStatus = "pending" | "accepted" | "declined" | "revoked";

export type CollabInvite = {
  id: string;
  release_id: string;
  owner_id: string;
  invitee_id: string;
  role: CollabRole;
  status: CollabStatus;
  created_at: string;
};

const MISSING = "Collaborator invites need the database migration supabase/migrations/20261201140000_dist_collaborators.sql. It is not applied yet.";

function isMissing(error: unknown) {
  const row = error as { code?: string; message?: string } | null;
  const message = row?.message ?? "";
  return row?.code === "42P01" || row?.code === "PGRST205" || (/dist_release_collaborators/i.test(message) && /schema cache|does not exist|could not find/i.test(message));
}

async function read(query: PromiseLike<{ data: unknown; error: unknown }>): Promise<{ rows: CollabInvite[]; missing: boolean; error: string | null }> {
  const { data, error } = await query;
  if (error) return { rows: [], missing: isMissing(error), error: isMissing(error) ? MISSING : (error as { message?: string }).message ?? "Could not load invites." };
  return { rows: (data ?? []) as CollabInvite[], missing: false, error: null };
}

export function listReleaseInvites(releaseId: string) {
  return read(supabase.from("dist_release_collaborators").select("*").eq("release_id", releaseId).order("created_at", { ascending: false }));
}

export function listMyInvites() {
  const me = useApp.getState().userId;
  return read(supabase.from("dist_release_collaborators").select("*").eq("invitee_id", me).order("created_at", { ascending: false }));
}

export async function inviteCollaborator(releaseId: string, username: string, role: CollabRole) {
  const me = useApp.getState().userId;
  const name = username.trim().replace(/^@/, "");
  if (!me) return { ok: false as const, error: "Sign in first." };
  if (!name) return { ok: false as const, error: "Enter a Nexus username." };
  let found = await supabase.from("profiles").select("id, username").eq("username", name).maybeSingle();
  if (!found.error && !found.data && name !== name.toLowerCase()) {
    found = await supabase.from("profiles").select("id, username").eq("username", name.toLowerCase()).maybeSingle();
  }
  if (found.error) return { ok: false as const, error: found.error.message };
  const invitee = found.data as { id: string; username: string } | null;
  if (!invitee) return { ok: false as const, error: `No Nexus account named @${name}.` };
  if (invitee.id === me) return { ok: false as const, error: "That is your own account." };
  const { error } = await supabase.from("dist_release_collaborators").insert({
    release_id: releaseId,
    owner_id: me,
    invitee_id: invitee.id,
    role,
    status: "pending",
  });
  if (error) return { ok: false as const, error: isMissing(error) ? MISSING : error.message };
  return { ok: true as const, username: invitee.username };
}

export async function respondInvite(id: string, status: "accepted" | "declined") {
  const { error } = await supabase.from("dist_release_collaborators").update({ status }).eq("id", id);
  if (error) return { ok: false as const, error: isMissing(error) ? MISSING : error.message };
  return { ok: true as const };
}

export async function revokeInvite(id: string) {
  const { error } = await supabase.from("dist_release_collaborators").update({ status: "revoked" }).eq("id", id);
  if (error) return { ok: false as const, error: isMissing(error) ? MISSING : error.message };
  return { ok: true as const };
}
