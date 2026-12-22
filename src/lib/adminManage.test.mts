import assert from "node:assert/strict";
import test from "node:test";
import {
  addStaffNote,
  buildUserExport,
  canManageUser,
  chartSeries,
  cleanWordList,
  exportFilename,
  filterDirectory,
  isSuspended,
  lastSeenMap,
  notesFor,
  onlineIds,
  parseStaffNotes,
  rankOf,
  releaseSnippet,
  roleOptionsFor,
  seriesTotal,
  suspendUntil,
  toggleWord,
  EMPTY_DIR_FILTER,
  SUSPEND_PRESETS,
  type StaffNote,
} from "./adminManage.ts";
import type { AdminUserRow } from "./types.ts";

const NOW = Date.parse("2026-12-22T12:00:00Z");
const user = (over: Partial<AdminUserRow>): AdminUserRow => ({
  id: Math.random().toString(36).slice(2),
  username: "user",
  display_name: "User",
  avatar_color: "#000",
  avatar_url: null,
  site_role: "member",
  banned_until: null,
  ban_reason: null,
  muted_until: null,
  member_no: 1,
  created_at: "2026-01-01T00:00:00Z",
  email: null,
  message_count: 0,
  ...over,
});

test("directory filters by query, role, status and join window", () => {
  const rows = [
    user({ username: "alice", site_role: "admin", created_at: "2026-12-20T00:00:00Z", message_count: 50 }),
    user({ username: "bob", banned_until: "infinity", created_at: "2026-06-01T00:00:00Z" }),
    user({ username: "carol", muted_until: "2026-12-25T00:00:00Z", created_at: "2026-12-01T00:00:00Z" }),
    user({ username: "dave", banned_until: "2026-12-01T00:00:00Z", created_at: "2025-01-01T00:00:00Z" }), // expired ban = active
  ];
  assert.equal(filterDirectory(rows, EMPTY_DIR_FILTER, NOW).length, 4);
  assert.deepEqual(filterDirectory(rows, { ...EMPTY_DIR_FILTER, status: "suspended" }, NOW).map((u) => u.username), ["bob"]);
  assert.deepEqual(filterDirectory(rows, { ...EMPTY_DIR_FILTER, status: "muted" }, NOW).map((u) => u.username), ["carol"]);
  assert.deepEqual(filterDirectory(rows, { ...EMPTY_DIR_FILTER, status: "active" }, NOW).map((u) => u.username).sort(), ["alice", "dave"]);
  assert.deepEqual(filterDirectory(rows, { ...EMPTY_DIR_FILTER, role: "admin" }, NOW).map((u) => u.username), ["alice"]);
  assert.deepEqual(filterDirectory(rows, { ...EMPTY_DIR_FILTER, joined: "7d" }, NOW).map((u) => u.username), ["alice"]);
  assert.deepEqual(filterDirectory(rows, { ...EMPTY_DIR_FILTER, query: "CARO" }, NOW).map((u) => u.username), ["carol"]);
  assert.equal(isSuspended(rows[3]!, NOW), false);
});

test("directory sorts by messages and name", () => {
  const rows = [user({ username: "zed", message_count: 5 }), user({ username: "amy", message_count: 99 }), user({ username: "max", message_count: 1 })];
  assert.deepEqual(filterDirectory(rows, { ...EMPTY_DIR_FILTER, sort: "messages" }, NOW).map((u) => u.username), ["amy", "zed", "max"]);
  assert.deepEqual(filterDirectory(rows, { ...EMPTY_DIR_FILTER, sort: "name" }, NOW).map((u) => u.username), ["amy", "max", "zed"]);
});

test("rank authority: strictly below, never self, founder untouchable", () => {
  assert.equal(rankOf("founder"), 5);
  assert.equal(canManageUser(3, { site_role: "moderator" }, false), true);
  assert.equal(canManageUser(3, { site_role: "admin" }, false), false);
  assert.equal(canManageUser(3, { site_role: "member" }, true), false); // self
  assert.equal(canManageUser(4, { site_role: "founder" }, false), false); // founder protected
  assert.equal(canManageUser(5, { site_role: "owner" }, false), true);
  assert.deepEqual(roleOptionsFor(2), ["vip", "member"]);
  assert.deepEqual(roleOptionsFor(3), ["moderator", "vip", "member"]);
  assert.deepEqual(roleOptionsFor(5), ["owner", "admin", "moderator", "vip", "member"]);
});

test("suspend presets produce ISO deadlines or permanent null", () => {
  const h1 = SUSPEND_PRESETS.find((p) => p.id === "1h")!;
  const perm = SUSPEND_PRESETS.find((p) => p.id === "perm")!;
  assert.equal(suspendUntil(h1, NOW), "2026-12-22T13:00:00.000Z");
  assert.equal(suspendUntil(perm, NOW), null);
});

test("presence: last-seen map and online window", () => {
  const rows = [
    { user_id: "a", updated_at: "2026-12-22T11:58:00Z" },
    { user_id: "a", updated_at: "2026-12-22T11:59:00Z" },
    { user_id: "b", updated_at: "2026-12-22T10:00:00Z" },
    { user_id: "c", updated_at: "not-a-date" },
  ];
  assert.equal(lastSeenMap(rows).get("a"), Date.parse("2026-12-22T11:59:00Z"));
  assert.deepEqual(onlineIds(rows, NOW), ["a"]);
});

test("chart series scales to the max and totals", () => {
  const days = [
    { day: "2026-12-20", signups: 2, messages: 100, active_users: 5 },
    { day: "2026-12-21", signups: 4, messages: 50, active_users: 6 },
    { day: "2026-12-22", signups: 1, messages: 200, active_users: 7 },
  ];
  const s = chartSeries(days, "signups", 30);
  assert.deepEqual(s.map((b) => b.pct), [50, 100, 25]);
  assert.equal(seriesTotal(s), 7);
  assert.deepEqual(chartSeries(days, "messages", 2).map((b) => b.day), ["2026-12-21", "2026-12-22"]);
});

test("staff notes parse defensively and group by user", () => {
  assert.deepEqual(parseStaffNotes(null), []);
  assert.deepEqual(parseStaffNotes("{nope"), []);
  assert.deepEqual(parseStaffNotes('[{"id":1}]'), []);
  const n: StaffNote = { id: "1", userId: "u1", author: "mod", text: "watch", at: NOW, synced: false };
  const all = addStaffNote(addStaffNote([], n), { ...n, id: "2", userId: "u2" });
  assert.equal(all.length, 2);
  assert.deepEqual(notesFor(all, "u1").map((x) => x.id), ["1"]);
});

test("user export payload carries the audit flag and account block", () => {
  const out = buildUserExport({
    exportedBy: "admin-1",
    exportedAt: "2026-12-22T12:00:00.000Z",
    user: user({ username: "Target", id: "u9" }),
    profile: { bio: "hi" },
    reportsAbout: [{ id: 1 }],
    reportsFiled: 3,
    recentMessages: [],
    auditActions: [],
    devices: [],
    auditLogged: false,
  });
  assert.equal(out.audit_logged, false);
  assert.equal((out.account as { username: string }).username, "Target");
  assert.equal(exportFilename("Some User!", new Date("2026-12-22T00:00:00Z")), "nexus-user-some-user-2026-12-22.json");
});

test("release snippet escapes quotes and carries the version note", () => {
  const s = releaseSnippet({ version: "1.56.0", title: 'Big "news"', body: "Line one" });
  assert.ok(s.includes('title: "Big \\"news\\""'));
  assert.ok(s.includes("1.56.0"));
});

test("word list cleaning dedupes case-insensitively; toggle adds/removes", () => {
  assert.deepEqual(cleanWordList([" Spam ", "spam", "", "eggs"]), ["Spam", "eggs"]);
  assert.deepEqual(toggleWord(["spam"], "EGGS"), ["spam", "EGGS"]);
  assert.deepEqual(toggleWord(["spam", "eggs"], "SPAM"), ["eggs"]);
});
