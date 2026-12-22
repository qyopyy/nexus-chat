"use client";

import { create } from "zustand";
import { supabase, errorText } from "./supabase";
import { useApp, toast } from "@/store/app";

/**
 * Per-server settings that didn't have a home before 1.40.0: who may create
 * invites and how joining works. Stored in public.space_settings (see
 * supabase/migrations/20261222003000_teams.sql) with an on-device fallback
 * until that migration is applied. Enforcement is in the app UI (the space
 * menu and the invite panel consult these prefs); the underlying invite
 * RPCs predate the prefs.
 */
export type SpaceSettings = {
  membersCanInvite: boolean;
  joinMode: "link" | "approval";
};

export const DEFAULT_SPACE_SETTINGS: SpaceSettings = { membersCanInvite: true, joinMode: "link" };

type State = { bySpace: Record<string, SpaceSettings>; pending: Record<string, true> };
export const useSpaceSettings = create<State>(() => ({ bySpace: {}, pending: {} }));

const localKey = (spaceId: string) => `nexus.spaceSettings.v1.${spaceId}`;

function loadLocal(spaceId: string): SpaceSettings {
  try {
    const raw = localStorage.getItem(localKey(spaceId));
    if (raw) return { ...DEFAULT_SPACE_SETTINGS, ...(JSON.parse(raw) as Partial<SpaceSettings>) };
  } catch {
    /* ignore */
  }
  return DEFAULT_SPACE_SETTINGS;
}

function saveLocal(spaceId: string, s: SpaceSettings) {
  try {
    localStorage.setItem(localKey(spaceId), JSON.stringify(s));
  } catch {
    /* ignore */
  }
}

export async function loadSpaceSettings(spaceId: string): Promise<SpaceSettings> {
  const cached = useSpaceSettings.getState().bySpace[spaceId];
  if (cached) return cached;
  const { data, error } = await supabase
    .from("space_settings")
    .select("members_can_invite,join_mode")
    .eq("space_id", spaceId)
    .maybeSingle();
  if (error || !data) {
    const local = loadLocal(spaceId);
    useSpaceSettings.setState((s) => ({ bySpace: { ...s.bySpace, [spaceId]: local }, pending: error ? { ...s.pending, [spaceId]: true as const } : s.pending }));
    return local;
  }
  const settings: SpaceSettings = {
    membersCanInvite: (data as { members_can_invite: boolean }).members_can_invite !== false,
    joinMode: (data as { join_mode: string }).join_mode === "approval" ? "approval" : "link",
  };
  useSpaceSettings.setState((s) => ({ bySpace: { ...s.bySpace, [spaceId]: settings } }));
  return settings;
}

export async function saveSpaceSettings(spaceId: string, patch: Partial<SpaceSettings>): Promise<boolean> {
  const current = useSpaceSettings.getState().bySpace[spaceId] ?? loadLocal(spaceId);
  const next = { ...current, ...patch };
  const me = useApp.getState().userId;
  const { error } = await supabase
    .from("space_settings")
    .upsert({ space_id: spaceId, members_can_invite: next.membersCanInvite, join_mode: next.joinMode, updated_by: me, updated_at: new Date().toISOString() }, { onConflict: "space_id" });
  if (error) {
    // Table not there yet (or RLS said no): keep the pref on this device and say so.
    saveLocal(spaceId, next);
    useSpaceSettings.setState((s) => ({ bySpace: { ...s.bySpace, [spaceId]: next }, pending: { ...s.pending, [spaceId]: true as const } }));
    toast("Saved on this device — the server settings table is still being set up", "info");
    return true;
  }
  useSpaceSettings.setState((s) => ({ bySpace: { ...s.bySpace, [spaceId]: next } }));
  toast("Server settings saved", "success");
  return true;
}

export function spaceSettingsErrorText(e: unknown): string {
  return errorText(e as never);
}
