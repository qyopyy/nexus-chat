import { test } from "node:test";
import assert from "node:assert/strict";
import {
  activitySummary,
  applyMutedWords,
  bestPostingDay,
  boostFollowedTags,
  captionHealth,
  captionMuted,
  cleanMutedWords,
  cleanStoryReactions,
  cleanTemplates,
  cleanTrioSettings,
  engagementTrend,
  explainScore,
  feedDigest,
  groupActivity,
  hashtagPerformance,
  inQuietHours,
  nextSpeed,
  profileTotals,
  ringSegments,
  risingCreators,
  suggestHashtags,
  timeToMins,
  toggleId,
  toggleStoryReaction,
  toggleTag,
  trendingPosts,
  trendPoints,
  upsertTemplate,
  weeklyGoalProgress,
} from "./gramTrio.ts";

const NOW = Date.parse("2026-12-24T12:00:00Z");
const post = (over: Record<string, unknown> = {}) => ({
  id: "p1", author_id: "u1", kind: "post" as const, caption: "", like_count: 0, comment_count: 0, view_count: 0,
  created_at: "2026-12-24T11:00:00Z", genre: null, mood: null, following: false, ...over,
});

test("explainScore ranks followed genre posts and itemises factors", () => {
  const s = explainScore(post({ genre: "phonk", following: true, like_count: 500 }), { genrePrefs: ["phonk"], now: NOW });
  assert.ok(s.factors.some((f) => f.key === "genre" && f.points === 30));
  assert.ok(s.factors.some((f) => f.key === "follow"));
  assert.equal(s.total, s.factors.reduce((a, f) => a + f.points, 0));
  assert.equal(explainScore(post(), { now: NOW }).factors.some((f) => f.key === "genre"), false);
});

test("muted words match whole words and hashtags only", () => {
  assert.equal(captionMuted("new drop #spam today", ["spam"]), "spam");
  assert.equal(captionMuted("spamming is fun", ["spam"]), null);
  assert.equal(captionMuted("clean caption", ["spam"]), null);
  assert.deepEqual(cleanMutedWords(["#Spam", " spam ", "ok", 5, ""]), ["spam", "ok"]);
  const rows = [post({ caption: "hello spam" }), post({ caption: "hello world" })];
  assert.equal(applyMutedWords(rows, ["spam"]).length, 1);
  assert.equal(applyMutedWords(rows, []).length, 2);
});

test("followed tags toggle and boost stably", () => {
  assert.deepEqual(toggleTag([], "#Phonk"), ["phonk"]);
  assert.deepEqual(toggleTag(["phonk"], "phonk"), []);
  const rows = [post({ id: "a", caption: "plain" }), post({ id: "b", caption: "#phonk night" }), post({ id: "c", caption: "plain 2" })];
  assert.deepEqual(boostFollowedTags(rows, ["phonk"]).map((r) => r.id), ["b", "a", "c"]);
});

test("feed digest totals and top tag", () => {
  const d = feedDigest([post({ caption: "#a #b", like_count: 3, view_count: 10 }), post({ kind: "short", caption: "#a", like_count: 1, author_id: "u2" })]);
  assert.equal(d.seen, 2); assert.equal(d.shorts, 1); assert.equal(d.likes, 4); assert.equal(d.topTag, "a"); assert.equal(d.authors, 2);
  assert.equal(feedDigest([]).topTag, null);
});

test("creator studio: hashtag performance, best day, trend, goal", () => {
  const posts = [
    post({ caption: "#phonk one", like_count: 10, view_count: 100, created_at: "2026-12-21T10:00:00Z" }), // Monday
    post({ caption: "#phonk two", like_count: 30, view_count: 300, created_at: "2026-12-21T12:00:00Z" }),
    post({ caption: "#lofi", like_count: 5, created_at: "2026-12-22T10:00:00Z" }),
  ];
  const perf = hashtagPerformance(posts);
  assert.equal(perf[0].tag, "phonk"); assert.equal(perf[0].count, 2); assert.equal(perf[0].avgLikes, 20);
  const day = bestPostingDay(posts);
  assert.equal(day?.label, "Monday");
  const trend = engagementTrend(posts, 7, NOW);
  assert.equal(trend.length, 7);
  assert.equal(trend.reduce((s, d) => s + d.likes, 0), 45);
  assert.ok(trendPoints(trend).split(" ").length === 7);
  const goal = weeklyGoalProgress(posts, 5, NOW); // Thu Dec 24 2026; week started Mon Dec 21
  assert.equal(goal.count, 3); assert.equal(goal.remaining, 2);
  assert.equal(weeklyGoalProgress([], 3, NOW).count, 0);
});

test("caption health + suggestions skip stopwords and existing tags", () => {
  const h = captionHealth("hello world #phonk @friend\nsecond line");
  assert.equal(h.tags, 1); assert.equal(h.mentions, 1); assert.equal(h.lines, 2);
  const s = suggestHashtags("midnight drive through the city lights #phonk", ["lofi"], 6);
  assert.ok(s.includes("lofi"));
  assert.ok(!s.includes("phonk"));
  assert.ok(!s.includes("through"));
  assert.ok(s.includes("midnight"));
});

test("templates clean + upsert caps and sorts", () => {
  const list = upsertTemplate([], { id: "a", name: "Drop", text: "out now", updatedAt: 5 });
  assert.equal(list.length, 1);
  const list2 = upsertTemplate(list, { id: "a", name: "Drop v2", text: "out now!", updatedAt: 9 });
  assert.equal(list2.length, 1); assert.equal(list2[0].text, "out now!");
  assert.equal(cleanTemplates([{ text: " " }, { text: "ok" }]).length, 1);
});

test("trio settings clean, quiet hours wrap midnight, speed cycles", () => {
  const s = cleanTrioSettings({ contrast: true, quietFrom: 9999, speed: 3 });
  assert.equal(s.contrast, true); assert.equal(s.quietFrom, 22 * 60); assert.equal(s.speed, 1);
  const night = { quietOn: true, quietFrom: 22 * 60, quietTo: 7 * 60 };
  assert.equal(inQuietHours(night, new Date(2026, 11, 24, 23, 30)), true);
  assert.equal(inQuietHours(night, new Date(2026, 11, 24, 6, 0)), true);
  assert.equal(inQuietHours(night, new Date(2026, 11, 24, 12, 0)), false);
  assert.equal(inQuietHours({ ...night, quietOn: false }, new Date(2026, 11, 24, 23, 30)), false);
  assert.equal(nextSpeed(1), 1.5); assert.equal(nextSpeed(2), 0.5); assert.equal(nextSpeed(0.5), 1);
  assert.equal(timeToMins("22:30"), 1350); assert.equal(timeToMins("25:00"), null);
});

test("story reactions toggle on/off and switch", () => {
  let st = cleanStoryReactions(null);
  st = toggleStoryReaction(st, "s1", "🔥");
  assert.equal(st.counts["s1"]["🔥"], 1); assert.equal(st.mine["s1"], "🔥");
  st = toggleStoryReaction(st, "s1", "❤️");
  assert.equal(st.counts["s1"]["🔥"], undefined); assert.equal(st.counts["s1"]["❤️"], 1);
  st = toggleStoryReaction(st, "s1", "❤️");
  assert.deepEqual(st, { counts: {}, mine: {} });
  assert.equal(toggleStoryReaction(st, "s1", "🚀"), st);
});

test("ring segments: counts, unseen flags, full-circle dash math", () => {
  const segs = ringSegments(4, 2, 30);
  assert.equal(segs.length, 4);
  assert.deepEqual(segs.map((s) => s.unseen), [true, true, false, false]);
  const c = 2 * Math.PI * 30;
  assert.ok(Math.abs(segs[0].dash + segs[0].gap - c / 4) < 1e-9);
  assert.equal(ringSegments(1, 1).length, 1);
  assert.equal(ringSegments(0, 0).length, 1);
  assert.equal(ringSegments(99, 0).length, 12);
});

test("watch later toggle + trending + rising creators", () => {
  assert.deepEqual(toggleId([], "a"), ["a"]);
  assert.deepEqual(toggleId(["a"], "a"), []);
  const rows = [
    post({ id: "old", like_count: 900, created_at: "2026-12-10T12:00:00Z" }),
    post({ id: "hot", like_count: 60, created_at: "2026-12-24T11:30:00Z" }),
  ];
  assert.equal(trendingPosts(rows, NOW)[0].id, "hot");
  const creators = risingCreators([post({ author_id: "x", like_count: 10 }), post({ author_id: "x", like_count: 30 }), post({ author_id: "y", like_count: 99 })]);
  assert.equal(creators.length, 1); assert.equal(creators[0].authorId, "x"); assert.equal(creators[0].avgEngagement, 20);
});

test("activity grouping + summary", () => {
  const items = [
    { id: "1", kind: "like", createdAt: "2026-12-24T09:00:00Z" },
    { id: "2", kind: "follow", createdAt: "2026-12-23T09:00:00Z" },
    { id: "3", kind: "comment", createdAt: "2026-12-01T09:00:00Z" },
  ];
  const g = groupActivity(items, Date.parse("2026-12-24T10:00:00Z"));
  assert.deepEqual(g.map((x) => x.key), ["today", "yesterday", "earlier"]);
  assert.deepEqual(activitySummary(items, Date.parse("2026-12-24T10:00:00Z")), { likes: 1, comments: 1, follows: 1, total: 3, today: 1 });
  assert.deepEqual(groupActivity([], NOW), []);
});

test("profile totals", () => {
  const t = profileTotals([
    { kind: "post", like_count: 3, comment_count: 1, view_count: 10 },
    { kind: "short", like_count: 5, comment_count: 2, view_count: 50 },
  ]);
  assert.deepEqual(t, { posts: 1, shorts: 1, likes: 8, comments: 3, views: 60 });
});
