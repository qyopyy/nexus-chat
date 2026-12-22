import { test } from "node:test";
import assert from "node:assert/strict";
import {
  generateTeamCode,
  generateUniqueTeamCode,
  isTeamCode,
  normalizeTeamCode,
  teamInviteUrl,
  canTeam,
  teamRoleOf,
  planInviteBatch,
  inviteSkipSummary,
  teamInviteMessage,
  parseTeamInvite,
  mergeTeamState,
  INVITE_BATCH_LIMIT,
  type Team,
  type TeamMember,
} from "./teams.ts";

test("team codes are always 4 digits, zero-padded", () => {
  assert.equal(generateTeamCode(() => 0), "0000");
  assert.equal(generateTeamCode(() => 0.0427), "0427");
  assert.equal(generateTeamCode(() => 0.99999), "9999");
  assert.equal(generateTeamCode(() => 1), "9999"); // clamped
  for (let i = 0; i < 200; i++) assert.ok(isTeamCode(generateTeamCode()));
  assert.equal(isTeamCode("427"), false);
  assert.equal(isTeamCode("abcd"), false);
});

test("unique code generation skips taken codes", () => {
  const seq = [0.5, 0.5, 0.25];
  let i = 0;
  const code = generateUniqueTeamCode(new Set(["5000"]), () => seq[i++]);
  assert.equal(code, "2500");
  assert.equal(generateUniqueTeamCode(new Set(["5000"]), () => 0.5, 3), null);
});

test("normalizeTeamCode accepts digits, links and pasted invite text", () => {
  assert.equal(normalizeTeamCode("0427"), "0427");
  assert.equal(normalizeTeamCode("TEAM-0427"), "0427");
  assert.equal(normalizeTeamCode("https://nexusproject.cc/team/0427"), "0427");
  assert.equal(normalizeTeamCode("join my team, code 1234!"), "1234");
  assert.equal(normalizeTeamCode("no code here"), null);
  assert.equal(normalizeTeamCode(""), null);
  assert.equal(teamInviteUrl("0427"), "https://nexusproject.cc/team/0427");
  assert.equal(teamInviteUrl("0427", "https://nexusproject.cc/"), "https://nexusproject.cc/team/0427");
});

test("role capabilities: owner > admin > member", () => {
  assert.equal(canTeam("owner", "deleteTeam"), true);
  assert.equal(canTeam("admin", "deleteTeam"), false);
  assert.equal(canTeam("admin", "invite"), true);
  assert.equal(canTeam("admin", "regenCode"), true);
  assert.equal(canTeam("member", "invite"), false);
  assert.equal(canTeam(null, "invite"), false);
  const members: TeamMember[] = [
    { teamId: "t1", userId: "a", role: "owner", joinedAt: "" },
    { teamId: "t1", userId: "b", role: "member", joinedAt: "" },
  ];
  assert.equal(teamRoleOf(members, "t1", "a"), "owner");
  assert.equal(teamRoleOf(members, "t1", "zzz"), null);
});

test("invite batch planning honours members, blocks, DM privacy and the limit", () => {
  const plan = planInviteBatch([
    { userId: "ok1", isFriend: true, dmFrom: "friends" },
    { userId: "member", alreadyMember: true },
    { userId: "invited", alreadyInvited: true },
    { userId: "blocked", blockedEitherWay: true },
    { userId: "closed", dmFrom: "nobody", isFriend: true },
    { userId: "stranger-friends-only", dmFrom: "friends", isFriend: false },
    { userId: "open-stranger", dmFrom: "everyone", isFriend: false },
    { userId: "server-dm", dmFrom: "servers", isFriend: false },
  ]);
  assert.deepEqual(plan.send, ["ok1", "open-stranger", "server-dm"]);
  const reasons = Object.fromEntries(plan.skipped.map((s) => [s.userId, s.reason]));
  assert.equal(reasons.member, "member");
  assert.equal(reasons.invited, "invited");
  assert.equal(reasons.blocked, "blocked");
  assert.equal(reasons.closed, "dm-closed");
  assert.equal(reasons["stranger-friends-only"], "dm-closed");
  assert.match(inviteSkipSummary(plan.skipped), /already in the team/);

  const many = planInviteBatch(Array.from({ length: INVITE_BATCH_LIMIT + 5 }, (_, i) => ({ userId: `u${i}` })));
  assert.equal(many.send.length, INVITE_BATCH_LIMIT);
  assert.equal(many.skipped.filter((s) => s.reason === "limit").length, 5);
});

test("DM invite text carries the vanity link + marker, and parses back", () => {
  const team: Team = { id: "123e4567-e89b-12d3-a456-426614174000", name: "Night Owls", iconColor: "#5865F2", iconEmoji: "🏆", ownerId: "u1", code: "0427", announcement: null, createdAt: "", memberCount: 3 };
  const text = teamInviteMessage(team);
  assert.match(text, /Night Owls/);
  assert.match(text, /nexusproject\.cc\/team\/0427/);
  const parsed = parseTeamInvite(text);
  assert.equal(parsed?.code, "0427");
  assert.equal(parsed?.teamId, team.id);
  // a bare vanity link in any message also parses (no marker needed)
  assert.deepEqual(parseTeamInvite("join us https://nexusproject.cc/team/9876 now"), { teamId: null, code: "9876" });
  assert.equal(parseTeamInvite("just a normal message"), null);
  assert.equal(parseTeamInvite("see /team/12345 — five digits is not a code"), null);
});

test("mergeTeamState: server wins, invite lists union", () => {
  const t = (id: string, name: string): Team => ({ id, name, iconColor: "#000", iconEmoji: "🏆", ownerId: "u", code: "0001", announcement: null, createdAt: "", memberCount: 1 });
  const merged = mergeTeamState(
    { teams: [t("a", "Local A"), t("b", "B")], members: [{ teamId: "a", userId: "u1", role: "member", joinedAt: "" }], sentInvites: { a: ["x"] } },
    { teams: [t("a", "Server A")], members: [{ teamId: "a", userId: "u1", role: "admin", joinedAt: "" }], sentInvites: { a: ["y"] } },
  );
  assert.equal(merged.teams.find((x) => x.id === "a")?.name, "Server A");
  assert.equal(merged.teams.length, 2);
  assert.equal(merged.members[0].role, "admin");
  assert.deepEqual(merged.sentInvites.a.sort(), ["x", "y"]);
});
