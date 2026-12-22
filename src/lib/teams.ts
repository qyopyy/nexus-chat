/**
 * Nexus Teams — small crews with a name, a colour, member roles and a
 * 4-digit vanity invite code (nexusproject.cc/team/<code>).
 *
 * This module is the pure half and is unit-tested: code generation and
 * parsing, role capabilities, invite-batch planning (who may actually
 * receive an invite DM once blocks / DM privacy / membership are honoured),
 * the DM invite-card text + marker, and the on-device fallback state used
 * until the teams migration (supabase/migrations/20261222003000_teams.sql)
 * is applied. The data half lives in teamsClient.ts; the server half is the
 * RPC set in that migration (create_team, join_team_by_code, …) which
 * re-checks everything server-side.
 */

export type TeamRole = "owner" | "admin" | "member";

export type Team = {
  id: string;
  name: string;
  iconColor: string;
  iconEmoji: string;
  ownerId: string;
  /** 4-digit vanity invite code, e.g. "0427" */
  code: string;
  announcement: string | null;
  createdAt: string;
  memberCount: number;
};

export type TeamMember = {
  teamId: string;
  userId: string;
  role: TeamRole;
  joinedAt: string;
};

export const TEAM_CODE_RE = /^\d{4}$/;
export const TEAM_ROLES: TeamRole[] = ["owner", "admin", "member"];

/** Max recipients per invite-DM send action — generous for friends lists, useless for spam runs. */
export const INVITE_BATCH_LIMIT = 25;
/** A sender may start at most this many invite batches per team per hour (client-side guard; the RPC enforces its own). */
export const INVITE_BATCHES_PER_HOUR = 4;

export function isTeamCode(text: string): boolean {
  return TEAM_CODE_RE.test(text);
}

/** Generate a 4-digit code. `rand` is injectable so tests are deterministic. */
export function generateTeamCode(rand: () => number = Math.random): string {
  const n = Math.floor(Math.min(0.999999, Math.max(0, rand())) * 10000);
  return String(n).padStart(4, "0");
}

/** Generate a code that isn't in `taken` (bounded tries, then null). */
export function generateUniqueTeamCode(taken: ReadonlySet<string>, rand: () => number = Math.random, tries = 40): string | null {
  for (let i = 0; i < tries; i++) {
    const code = generateTeamCode(rand);
    if (!taken.has(code)) return code;
  }
  return null;
}

/**
 * Pull a team code out of anything a user might paste: "0427",
 * "team 0427", "TEAM-0427", a full nexusproject.cc/team/0427 link, or the
 * DM invite text itself. Returns null when no 4-digit code is present.
 */
export function normalizeTeamCode(raw: string): string | null {
  const s = (raw ?? "").trim().toLowerCase();
  if (!s) return null;
  const fromLink = s.match(/\/team\/(\d{4})(?:[/?#\s]|$)/);
  if (fromLink) return fromLink[1];
  const bare = s.replace(/[^0-9]/g, "");
  if (isTeamCode(bare)) return bare;
  const embedded = s.match(/\b(\d{4})\b/);
  return embedded ? embedded[1] : null;
}

export function teamInviteUrl(code: string, origin = "https://nexusproject.cc"): string {
  return `${origin.replace(/\/$/, "")}/team/${code}`;
}

export type TeamCapability = "invite" | "announce" | "manageRoles" | "kick" | "regenCode" | "editTeam" | "deleteTeam";

const CAPS: Record<TeamRole, TeamCapability[]> = {
  owner: ["invite", "announce", "manageRoles", "kick", "regenCode", "editTeam", "deleteTeam"],
  admin: ["invite", "announce", "manageRoles", "kick", "regenCode", "editTeam"],
  member: [],
};

export function canTeam(role: TeamRole | null | undefined, cap: TeamCapability): boolean {
  if (!role) return false;
  return CAPS[role]?.includes(cap) ?? false;
}

export function teamRoleOf(members: TeamMember[], teamId: string, userId: string | null | undefined): TeamRole | null {
  if (!userId) return null;
  return members.find((m) => m.teamId === teamId && m.userId === userId)?.role ?? null;
}

// ---------------------------------------------------------------- invite DMs

export type InviteCandidate = {
  userId: string;
  /** they blocked the sender, or the sender blocked them */
  blockedEitherWay?: boolean;
  /** their DM privacy: everyone | servers | friends | nobody */
  dmFrom?: "everyone" | "servers" | "friends" | "nobody" | null;
  /** sender and recipient are accepted friends */
  isFriend?: boolean;
  alreadyMember?: boolean;
  alreadyInvited?: boolean;
};

export type InviteSkipReason = "member" | "invited" | "blocked" | "dm-closed" | "limit";
export type InvitePlan = {
  send: string[];
  skipped: { userId: string; reason: InviteSkipReason }[];
};

/**
 * Decide who actually gets an invite DM. Order of checks is deliberate:
 * membership first (no point inviting), then blocks (hard stop, both
 * directions), then the recipient's DM privacy (a non-friend only receives
 * one when their setting allows it), and finally the per-send batch limit.
 * Strangers are never in the candidate list by design — the picker only
 * offers friends — and a "friends"-only DM setting still excludes anyone
 * who isn't actually a friend.
 */
export function planInviteBatch(candidates: InviteCandidate[], limit = INVITE_BATCH_LIMIT): InvitePlan {
  const send: string[] = [];
  const skipped: InvitePlan["skipped"] = [];
  for (const c of candidates) {
    if (c.alreadyMember) {
      skipped.push({ userId: c.userId, reason: "member" });
    } else if (c.alreadyInvited) {
      skipped.push({ userId: c.userId, reason: "invited" });
    } else if (c.blockedEitherWay) {
      skipped.push({ userId: c.userId, reason: "blocked" });
    } else if (c.dmFrom === "nobody" || (c.dmFrom === "friends" && !c.isFriend)) {
      skipped.push({ userId: c.userId, reason: "dm-closed" });
    } else if (send.length >= limit) {
      skipped.push({ userId: c.userId, reason: "limit" });
    } else {
      send.push(c.userId);
    }
  }
  return { send, skipped };
}

export function inviteSkipSummary(skipped: InvitePlan["skipped"]): string {
  if (!skipped.length) return "";
  const counts = new Map<InviteSkipReason, number>();
  for (const s of skipped) counts.set(s.reason, (counts.get(s.reason) ?? 0) + 1);
  const label: Record<InviteSkipReason, string> = {
    member: "already in the team",
    invited: "already invited",
    blocked: "blocked",
    "dm-closed": "DMs closed",
    limit: `over the ${INVITE_BATCH_LIMIT}-per-send limit`,
  };
  return [...counts.entries()].map(([r, n]) => `${n} ${label[r]}`).join(" · ");
}

// ------------------------------------------------------------- DM invite card

const TEAM_MARKER_RE = /\[\[team:([0-9a-f-]{36}):(\d{4})\]\]/i;
const TEAM_LINK_RE = /\/team\/(\d{4})\b/;

/** The DM text sent with a team invite. Ends with a machine marker the chat renderer turns into a card with a Join button. */
export function teamInviteMessage(team: Pick<Team, "id" | "name" | "code">, origin = "https://nexusproject.cc"): string {
  return [
    `🏆 You're invited to join the Nexus Team "${team.name}"!`,
    `Tap Join on the card below — or enter code ${team.code} in Apps → Teams.`,
    `${teamInviteUrl(team.code, origin)} [[team:${team.id}:${team.code}]]`,
  ].join("\n");
}

/** Find the team invite (id + code) inside a message, from the marker or the vanity link. */
export function parseTeamInvite(text: string): { teamId: string | null; code: string } | null {
  if (!text) return null;
  const marker = text.match(TEAM_MARKER_RE);
  if (marker) return { teamId: marker[1], code: marker[2] };
  const link = text.match(TEAM_LINK_RE);
  if (link) return { teamId: null, code: link[1] };
  return null;
}

// ------------------------------------------------------- on-device fallback

export type LocalTeamState = {
  teams: Team[];
  members: TeamMember[];
  /** pending invites I sent (teamId → userIds), so re-sends can be deduped before the server exists */
  sentInvites: Record<string, string[]>;
};

export const EMPTY_LOCAL_TEAMS: LocalTeamState = { teams: [], members: [], sentInvites: {} };

const localKey = (userId: string) => `nexus.teams.v1.${userId}`;

export function loadLocalTeams(userId: string): LocalTeamState {
  try {
    const raw = localStorage.getItem(localKey(userId));
    if (!raw) return EMPTY_LOCAL_TEAMS;
    const parsed = JSON.parse(raw) as Partial<LocalTeamState>;
    return {
      teams: Array.isArray(parsed.teams) ? parsed.teams : [],
      members: Array.isArray(parsed.members) ? parsed.members : [],
      sentInvites: parsed.sentInvites && typeof parsed.sentInvites === "object" ? parsed.sentInvites : {},
    };
  } catch {
    return EMPTY_LOCAL_TEAMS;
  }
}

export function saveLocalTeams(userId: string, state: LocalTeamState) {
  try {
    localStorage.setItem(localKey(userId), JSON.stringify(state));
  } catch {
    /* storage full / private mode — the server copy (once applied) is the source of truth */
  }
}

/** Server rows win over the local fallback copy of the same team/member. */
export function mergeTeamState(local: LocalTeamState, server: LocalTeamState): LocalTeamState {
  const teams = new Map<string, Team>();
  for (const t of local.teams) teams.set(t.id, t);
  for (const t of server.teams) teams.set(t.id, t);
  const members = new Map<string, TeamMember>();
  for (const m of local.members) members.set(`${m.teamId}:${m.userId}`, m);
  for (const m of server.members) members.set(`${m.teamId}:${m.userId}`, m);
  const sentInvites: Record<string, string[]> = { ...local.sentInvites };
  for (const [teamId, ids] of Object.entries(server.sentInvites)) {
    sentInvites[teamId] = [...new Set([...(sentInvites[teamId] ?? []), ...ids])];
  }
  return { teams: [...teams.values()], members: [...members.values()], sentInvites };
}

/** True when an error looks like "the teams tables/RPCs don't exist yet". */
export function isTeamsSetupPending(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String((error as { message?: string })?.message ?? error ?? "");
  return /teams|team_members|team_invites|create_team|join_team|42P01|42883|PGRST202|PGRST205|schema cache/i.test(msg) && /not exist|not found|schema cache|42P01|42883|PGRST/i.test(msg);
}
