"use client";

import { create } from "zustand";
import { supabase, errorText } from "./supabase";
import { useApp, toast } from "@/store/app";
import { loadProfiles } from "./data";
import { loadBlocks, useBlocks } from "./blocks";
import {
  EMPTY_LOCAL_TEAMS,
  generateUniqueTeamCode,
  inviteSkipSummary,
  isTeamsSetupPending,
  loadLocalTeams,
  mergeTeamState,
  planInviteBatch,
  saveLocalTeams,
  teamInviteMessage,
  type InviteCandidate,
  type LocalTeamState,
  type Team,
  type TeamMember,
  type TeamRole,
} from "./teams";

type TeamsState = {
  teams: Team[];
  members: TeamMember[];
  sentInvites: Record<string, string[]>;
  /** true while the teams migration is not applied — data lives on this device only */
  setupPending: boolean;
  loadedFor: string | null;
};

export const useTeams = create<TeamsState>(() => ({
  teams: [],
  members: [],
  sentInvites: {},
  setupPending: false,
  loadedFor: null,
}));

type TeamRow = {
  id: string;
  name: string;
  icon_color: string;
  icon_emoji: string;
  owner_id: string;
  code: string;
  announcement: string | null;
  created_at: string;
  member_count?: number;
};

const rowToTeam = (r: TeamRow, memberCount = 0): Team => ({
  id: r.id,
  name: r.name,
  iconColor: r.icon_color,
  iconEmoji: r.icon_emoji || "🏆",
  ownerId: r.owner_id,
  code: r.code,
  announcement: r.announcement ?? null,
  createdAt: r.created_at,
  memberCount: r.member_count ?? memberCount,
});

function persistLocal(state: LocalTeamState) {
  const me = useApp.getState().userId;
  if (me) saveLocalTeams(me, state);
}

function applyState(state: LocalTeamState, setupPending: boolean) {
  const counts = new Map<string, number>();
  for (const m of state.members) counts.set(m.teamId, (counts.get(m.teamId) ?? 0) + 1);
  useTeams.setState({
    teams: state.teams.map((t) => ({ ...t, memberCount: counts.get(t.id) ?? t.memberCount ?? 0 })),
    members: state.members,
    sentInvites: state.sentInvites,
    setupPending,
    loadedFor: useApp.getState().userId,
  });
}

const currentLocal = (): LocalTeamState => {
  const s = useTeams.getState();
  return { teams: s.teams, members: s.members, sentInvites: s.sentInvites };
};

/** Load my teams + memberships. Server first; on-device fallback until the migration lands. */
export async function loadMyTeams(force = false) {
  const me = useApp.getState().userId;
  if (!me) return;
  if (!force && useTeams.getState().loadedFor === me) return;
  const local = loadLocalTeams(me);
  const { data: memberRows, error } = await supabase
    .from("team_members")
    .select("team_id,user_id,role,joined_at")
    .eq("user_id", me);
  if (error || !memberRows) {
    applyState(local, isTeamsSetupPending(error) || !!error);
    return;
  }
  const teamIds = (memberRows as { team_id: string }[]).map((r) => r.team_id);
  if (!teamIds.length) {
    applyState(mergeTeamState(local, EMPTY_LOCAL_TEAMS), false);
    return;
  }
  const [{ data: teamRows }, { data: allMembers }] = await Promise.all([
    supabase.from("teams").select("id,name,icon_color,icon_emoji,owner_id,code,announcement,created_at").in("id", teamIds),
    supabase.from("team_members").select("team_id,user_id,role,joined_at").in("team_id", teamIds),
  ]);
  const members: TeamMember[] = ((allMembers ?? []) as { team_id: string; user_id: string; role: TeamRole; joined_at: string }[]).map((m) => ({
    teamId: m.team_id,
    userId: m.user_id,
    role: m.role,
    joinedAt: m.joined_at,
  }));
  const counts = new Map<string, number>();
  for (const m of members) counts.set(m.teamId, (counts.get(m.teamId) ?? 0) + 1);
  const teams = ((teamRows ?? []) as TeamRow[]).map((r) => rowToTeam(r, counts.get(r.id) ?? 0));
  const { data: inviteRows } = await supabase.from("team_invites").select("team_id,to_id").eq("from_id", me).eq("status", "pending");
  const sentInvites: Record<string, string[]> = {};
  for (const r of (inviteRows ?? []) as { team_id: string; to_id: string }[]) (sentInvites[r.team_id] ??= []).push(r.to_id);
  applyState(mergeTeamState(local, { teams, members, sentInvites }), false);
  void loadProfiles(members.map((m) => m.userId));
}

/** Teams a user belongs to (profile badges). Membership rows are readable app-wide, like space_members. */
export async function loadTeamsForUser(userId: string): Promise<Team[]> {
  const cached = useTeams.getState();
  const mine = cached.members.filter((m) => m.userId === userId);
  if (mine.length) return cached.teams.filter((t) => mine.some((m) => m.teamId === t.id));
  const { data: rows } = await supabase.from("team_members").select("team_id").eq("user_id", userId).limit(6);
  const ids = ((rows ?? []) as { team_id: string }[]).map((r) => r.team_id);
  if (!ids.length) return [];
  const { data: teamRows } = await supabase.from("teams").select("id,name,icon_color,icon_emoji,owner_id,code,announcement,created_at").in("id", ids);
  return ((teamRows ?? []) as TeamRow[]).map((r) => rowToTeam(r));
}

export async function createTeam(name: string, iconColor: string, iconEmoji: string): Promise<Team | null> {
  const me = useApp.getState().userId;
  if (!me) return null;
  const { data, error } = await supabase.rpc("create_team", { p_name: name, p_icon_color: iconColor, p_icon_emoji: iconEmoji });
  if (!error && data) {
    const team = rowToTeam(data as TeamRow, 1);
    await loadMyTeams(true);
    return useTeams.getState().teams.find((t) => t.id === team.id) ?? team;
  }
  if (!isTeamsSetupPending(error)) {
    toast(error ? errorText(error) : "Could not create the team", "error");
    return null;
  }
  // Local fallback: the team lives on this device until the server tables exist.
  const state = currentLocal();
  const code = generateUniqueTeamCode(new Set(state.teams.map((t) => t.code)));
  if (!code) {
    toast("Could not mint a free team code — try again", "error");
    return null;
  }
  const team: Team = {
    id: crypto.randomUUID(),
    name: name.trim().slice(0, 60),
    iconColor,
    iconEmoji: iconEmoji || "🏆",
    ownerId: me,
    code,
    announcement: null,
    createdAt: new Date().toISOString(),
    memberCount: 1,
  };
  const next: LocalTeamState = {
    teams: [...state.teams, team],
    members: [...state.members, { teamId: team.id, userId: me, role: "owner", joinedAt: team.createdAt }],
    sentInvites: state.sentInvites,
  };
  persistLocal(next);
  applyState(next, true);
  return team;
}

export type TeamPreview = { id: string; name: string; icon_color: string; icon_emoji: string; code: string; member_count: number };

export async function previewTeamByCode(code: string): Promise<TeamPreview | null> {
  const { data, error } = await supabase.rpc("team_preview_by_code", { p_code: code });
  if (error || !data) return null;
  return data as TeamPreview;
}

export async function joinTeamByCode(code: string): Promise<Team | null> {
  const { data, error } = await supabase.rpc("join_team_by_code", { p_code: code });
  if (error || !data) {
    toast(error ? errorText(error) : "Could not join that team", "error");
    return null;
  }
  const team = rowToTeam(data as TeamRow);
  await loadMyTeams(true);
  return useTeams.getState().teams.find((t) => t.id === team.id) ?? team;
}

async function simpleRpc(name: string, args: Record<string, unknown>, okMsg?: string): Promise<boolean> {
  const { error } = await supabase.rpc(name, args);
  if (error) {
    toast(errorText(error), "error");
    return false;
  }
  if (okMsg) toast(okMsg, "success");
  await loadMyTeams(true);
  return true;
}

export const regenerateTeamCode = (teamId: string) =>
  simpleRpc("regenerate_team_code", { p_team: teamId }, "New team code minted — the old one stops working").then(async (ok) => {
    if (ok) await loadMyTeams(true);
    return ok;
  });
export const setTeamRole = (teamId: string, userId: string, role: "admin" | "member") => simpleRpc("set_team_role", { p_team: teamId, p_user: userId, p_role: role });
export const kickTeamMember = (teamId: string, userId: string) => simpleRpc("kick_team_member", { p_team: teamId, p_user: userId }, "Removed from the team");
export const leaveTeam = (teamId: string) => simpleRpc("leave_team", { p_team: teamId }, "You left the team");
export const deleteTeam = (teamId: string) => simpleRpc("delete_team", { p_team: teamId }, "Team deleted");
export const setTeamAnnouncement = (teamId: string, text: string) => simpleRpc("set_team_announcement", { p_team: teamId, p_text: text }, "Announcement saved");
export const setTeamDetails = (teamId: string, patch: { name?: string; iconColor?: string; iconEmoji?: string }) =>
  simpleRpc("set_team_details", { p_team: teamId, p_name: patch.name ?? null, p_icon_color: patch.iconColor ?? null, p_icon_emoji: patch.iconEmoji ?? null }, "Team saved");

/**
 * Send invite DMs. Server path: send_team_invites RPC (checks roles,
 * blocks and DM privacy, writes the invite rows and the DM itself).
 * Fallback while the migration is pending: the same planInviteBatch rules
 * run on-device and DMs go through get_or_create_dm + a direct message
 * insert, so the feature behaves the same — only the bookkeeping is local.
 */
export async function sendTeamInvites(team: Team, candidates: InviteCandidate[]): Promise<{ sent: number; note: string }> {
  const origin = typeof window !== "undefined" ? window.location.origin : "https://nexusproject.cc";
  const { data, error } = await supabase.rpc("send_team_invites", {
    p_team: team.id,
    p_to_ids: candidates.map((c) => c.userId),
    p_origin: origin,
  });
  if (!error && data) {
    const r = data as { sent: number; member: number; invited: number; blocked: number; dm_closed: number };
    await loadMyTeams(true);
    const skipped = [
      ...Array.from({ length: r.member }, () => ({ userId: "", reason: "member" as const })),
      ...Array.from({ length: r.invited }, () => ({ userId: "", reason: "invited" as const })),
      ...Array.from({ length: r.blocked }, () => ({ userId: "", reason: "blocked" as const })),
      ...Array.from({ length: r.dm_closed }, () => ({ userId: "", reason: "dm-closed" as const })),
    ];
    return { sent: r.sent, note: inviteSkipSummary(skipped) };
  }
  if (!isTeamsSetupPending(error)) {
    toast(error ? errorText(error) : "Could not send invites", "error");
    return { sent: 0, note: "" };
  }
  // ---- on-device fallback
  const plan = planInviteBatch(candidates);
  let sent = 0;
  const text = teamInviteMessage(team, origin);
  for (const userId of plan.send) {
    const { data: conv, error: dmErr } = await supabase.rpc("get_or_create_dm", { p_user: userId });
    if (dmErr || !conv) continue;
    const me = useApp.getState().userId;
    const { error: msgErr } = await supabase.from("messages").insert({ conversation_id: conv as string, author_id: me, content: text });
    if (!msgErr) sent++;
  }
  const state = currentLocal();
  const next: LocalTeamState = {
    ...state,
    sentInvites: { ...state.sentInvites, [team.id]: [...new Set([...(state.sentInvites[team.id] ?? []), ...plan.send])] },
  };
  persistLocal(next);
  useTeams.setState({ sentInvites: next.sentInvites, setupPending: true });
  return { sent, note: inviteSkipSummary(plan.skipped) };
}

/** Build invite candidates for a friends list: blocks + membership + already-invited filled in. */
export async function buildInviteCandidates(teamId: string, friendUserIds: string[]): Promise<InviteCandidate[]> {
  await loadBlocks();
  const blocked = useBlocks.getState().ids;
  const s = useTeams.getState();
  const memberIds = new Set(s.members.filter((m) => m.teamId === teamId).map((m) => m.userId));
  const invited = new Set(s.sentInvites[teamId] ?? []);
  // Who blocked me isn't visible client-side; the server RPC checks both
  // directions. dmFrom is filled from user_privacy where readable; the RPC
  // is authoritative either way.
  const { data: priv } = await supabase.from("user_privacy").select("user_id,dm_from").in("user_id", friendUserIds);
  const dmMap = new Map(((priv ?? []) as { user_id: string; dm_from: InviteCandidate["dmFrom"] }[]).map((r) => [r.user_id, r.dm_from]));
  return friendUserIds.map((userId) => ({
    userId,
    blockedEitherWay: !!blocked[userId],
    dmFrom: dmMap.get(userId) ?? null,
    isFriend: true,
    alreadyMember: memberIds.has(userId),
    alreadyInvited: invited.has(userId),
  }));
}

// ---------------------------------------------------------- pending deep link

const PENDING_KEY = "nexus.pendingTeamCode";
export function stashPendingTeamCode(code: string) {
  try {
    sessionStorage.setItem(PENDING_KEY, code);
  } catch {
    /* private mode */
  }
}
export function takePendingTeamCode(): string | null {
  try {
    const v = sessionStorage.getItem(PENDING_KEY);
    if (v) sessionStorage.removeItem(PENDING_KEY);
    return v;
  } catch {
    return null;
  }
}
