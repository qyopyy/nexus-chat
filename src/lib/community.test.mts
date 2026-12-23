import { test } from "node:test";
import assert from "node:assert/strict";
import {
  canSubmitCommunity,
  cleanBody,
  communityStatusLabel,
  countToday,
  filterRequests,
  isMissingBackendError,
  shapeRequest,
  sortRequests,
  submissionsUsedToday,
  validateCommunityRequest,
  COMMUNITY_DAILY_LIMIT,
  type CommunityRequest,
} from "./community.ts";

const req = (id: number, votes: number, createdAt: string, extra: Partial<CommunityRequest> = {}): CommunityRequest => ({
  id,
  authorId: "user-1",
  kind: "feature",
  title: `Request ${id}`,
  body: "details here",
  category: "general",
  status: "new",
  votes,
  createdAt,
  ...extra,
});

test("validation: title/body minimums, kinds share the same gate", () => {
  assert.ok(validateCommunityRequest({ kind: "feature", title: "ab", body: "long enough body" }));
  assert.ok(validateCommunityRequest({ kind: "bugfix", title: "Fine title", body: "short" }));
  assert.equal(validateCommunityRequest({ kind: "feature", title: "Fine title", body: "long enough body" }), null);
  assert.equal(validateCommunityRequest({ kind: "bugfix", title: "Fine title", body: "long enough body" }), null);
});

test("cleanBody keeps paragraphs, strips markup", () => {
  assert.equal(cleanBody("para one\n\npara <b>two</b>"), "para one\n\npara btwo/b");
  assert.equal(cleanBody(42), "");
});

test("sort: top = votes then recency; newest = recency then id", () => {
  const list = [req(1, 5, "2026-12-20T10:00:00Z"), req(2, 9, "2026-12-19T10:00:00Z"), req(3, 9, "2026-12-21T10:00:00Z"), req(4, 0, "2026-12-22T10:00:00Z")];
  assert.deepEqual(sortRequests(list, "top").map((r) => r.id), [3, 2, 1, 4]);
  assert.deepEqual(sortRequests(list, "newest").map((r) => r.id), [4, 3, 1, 2]);
  assert.deepEqual(list.map((r) => r.id), [1, 2, 3, 4], "sort must not mutate its input");
});

test("filter: title, body and category, case-insensitive; empty query = all", () => {
  const list = [req(1, 0, "2026-12-20T00:00:00Z", { title: "Dark mode for Drive" }), req(2, 0, "2026-12-20T00:00:00Z", { body: "about CALLS dropping", category: "calls" })];
  assert.deepEqual(filterRequests(list, "drive").map((r) => r.id), [1]);
  assert.deepEqual(filterRequests(list, "calls").map((r) => r.id), [2]);
  assert.equal(filterRequests(list, "  ").length, 2);
  assert.equal(filterRequests(list, "nothing matches").length, 0);
});

test("rate limit: 5/day for regular users, staff (rank>=2) exempt", () => {
  assert.equal(canSubmitCommunity(COMMUNITY_DAILY_LIMIT - 1, 0).ok, true);
  assert.equal(canSubmitCommunity(COMMUNITY_DAILY_LIMIT, 0).ok, false);
  assert.equal(canSubmitCommunity(COMMUNITY_DAILY_LIMIT, 1).ok, false);
  assert.deepEqual(canSubmitCommunity(99, 2), { ok: true, used: 99, limit: null });
  assert.equal(canSubmitCommunity(99, null).ok, false);
});

test("used-today counting: backend = mine + outbox; offline = device log", () => {
  const now = new Date(2026, 11, 23, 12, 0).getTime();
  const todayIso = new Date(now - 3_600_000).toISOString();
  const yesterdayIso = new Date(now - 26 * 3_600_000).toISOString();
  assert.equal(countToday([todayIso, yesterdayIso, now], now), 2);
  const outbox = [{ kind: "feature" as const, title: "T", body: "B", category: "general", createdAt: now - 1000 }];
  assert.equal(submissionsUsedToday({ mineCreatedAt: [todayIso, yesterdayIso], outbox, log: [now], backendOk: true, now }), 2);
  assert.equal(submissionsUsedToday({ mineCreatedAt: [todayIso], outbox: [], log: [now, now - 2000, yesterdayIsoMs(now)], backendOk: false, now }), 2);
});

function yesterdayIsoMs(now: number) {
  return now - 26 * 3_600_000;
}

test("status labels are honest and total", () => {
  assert.equal(communityStatusLabel("new"), "New — waiting for review");
  assert.equal(communityStatusLabel("shipped"), "Shipped");
  assert.equal(communityStatusLabel("bogus"), "New — waiting for review");
});

test("missing-backend detection: pg + postgrest codes and messages", () => {
  assert.equal(isMissingBackendError({ code: "42P01", message: "relation does not exist" }), true);
  assert.equal(isMissingBackendError({ code: "PGRST205", message: "Could not find the table" }), true);
  assert.equal(isMissingBackendError({ message: 'function public.community_vote does not exist' }), true);
  assert.equal(isMissingBackendError({ code: "23505", message: "duplicate key" }), false);
  assert.equal(isMissingBackendError(null), false);
  assert.equal(isMissingBackendError("nope"), false);
});

test("shapeRequest: snake_case row in, typed request out; junk rejected", () => {
  const r = shapeRequest({ id: "12", author_id: "u1", kind: "bugfix", title: "Crash", body: "boom", category: "calls", status: "planned", votes: 3, created_at: "2026-12-23T00:00:00Z" });
  assert.deepEqual(r, { id: 12, authorId: "u1", kind: "bugfix", title: "Crash", body: "boom", category: "calls", status: "planned", votes: 3, createdAt: "2026-12-23T00:00:00Z" });
  assert.equal(shapeRequest({ title: "no id" }), null);
  assert.equal(shapeRequest(null), null);
  const odd = shapeRequest({ id: 5, kind: "weird", status: "weird", votes: "many" });
  assert.equal(odd?.kind, "feature");
  assert.equal(odd?.status, "new");
  assert.equal(odd?.votes, 0);
});
