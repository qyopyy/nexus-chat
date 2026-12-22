import { test } from "node:test";
import assert from "node:assert/strict";
import {
  addSearchTerm,
  addWatchEntry,
  applyFeedTraining,
  bestPostingHour,
  cleanCollections,
  cleanGramSettings,
  cleanProfileLinks,
  dueScheduled,
  engagementRate,
  followerMilestones,
  orderWithPin,
  tallyPoll,
  toggleInCollection,
  trendingTags,
} from "./gramPlus.ts";
import type { Post } from "./gram.ts";

const post = (over: Partial<Post>): Post => ({
  id: "p1", author_id: "u1", kind: "post", media: [], caption: "", like_count: 0, comment_count: 0, view_count: 0, created_at: "2026-12-01T10:00:00Z", ...over,
});

test("collections toggle + clean", () => {
  const cols = cleanCollections([{ id: "c1", name: "Beats", postIds: [], createdAt: 1 }, { name: "  " }]);
  assert.equal(cols.length, 1);
  const withPost = toggleInCollection(cols, "c1", "p9");
  assert.deepEqual(withPost[0].postIds, ["p9"]);
  assert.deepEqual(toggleInCollection(withPost, "c1", "p9")[0].postIds, []);
});

test("feed training hides marked posts and sinks muted authors", () => {
  const rows = [post({ id: "a", author_id: "bad" }), post({ id: "b", author_id: "ok" }), post({ id: "c", author_id: "ok2" })];
  const out = applyFeedTraining(rows, { postIds: ["c"], authors: ["bad"], tags: [] });
  assert.deepEqual(out.map((p) => p.id), ["b", "a"]);
});

test("search + watch history", () => {
  assert.deepEqual(addSearchTerm(["lofi"], "LoFi"), ["LoFi"]);
  assert.deepEqual(addSearchTerm([], "x"), []);
  const w = addWatchEntry([{ id: "s1", caption: "", author: "", at: 1 }], { id: "s1", caption: "new", author: "a", at: 2 });
  assert.equal(w.length, 1);
  assert.equal(w[0].caption, "new");
});

test("trending tags + scheduled due", () => {
  const tags = trendingTags([post({ caption: "#phonk #rap" }), post({ caption: "#phonk" })]);
  assert.equal(tags[0].tag, "phonk");
  assert.equal(tags[0].count, 2);
  assert.equal(dueScheduled([{ id: "1", caption: "", at: 100, mediaNote: "" }, { id: "2", caption: "", at: 999, mediaNote: "" }], 500).length, 1);
});

test("comment pin ordering + poll tally", () => {
  const rows = [{ id: 1 }, { id: 2 }, { id: 3 }];
  assert.deepEqual(orderWithPin(rows, 3).map((r) => r.id), [3, 1, 2]);
  assert.deepEqual(orderWithPin(rows, null), rows);
  assert.deepEqual(tallyPoll({ Yes: 2 }, "No"), { Yes: 2, No: 1 });
});

test("settings, links, analytics", () => {
  assert.equal(cleanGramSettings({ density: "compact", shortsVolume: 5 }).shortsVolume, 1);
  assert.equal(cleanProfileLinks([{ label: "x", url: "javascript:alert(1)" }, { label: "Site", url: "https://example.com" }]).length, 1);
  assert.equal(engagementRate(post({ like_count: 10, comment_count: 5, view_count: 100 })), 15);
  assert.equal(followerMilestones(120).next, 250);
  const hour = bestPostingHour([post({ created_at: "2026-12-01T20:00:00", like_count: 10 }), post({ created_at: "2026-12-02T20:30:00", like_count: 30 })]);
  assert.equal(hour?.hour, 20);
});
