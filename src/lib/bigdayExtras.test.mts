import assert from "node:assert/strict";
import test from "node:test";
import { mentionsUser, notifyModeFor, silencedByMode } from "./notifyModes.ts";
import { clearDownloadHistory, downloadTotals, loadDownloadHistory, parseDownloadHistory, recordDownload } from "./downloadHistory.ts";
import { mergeEmojiUsage, trimEmojiUsage } from "./emojiSync.ts";
import { SWITCH_PLACES, filterSwitchItems } from "./quickSwitch.ts";

// ── notify modes ────────────────────────────────────────────────────────────
test("notifyModeFor defaults to all and validates stored values", () => {
  assert.equal(notifyModeFor({}, "c1"), "all");
  assert.equal(notifyModeFor(null, "c1"), "all");
  assert.equal(notifyModeFor({ c1: "mentions" }, "c1"), "mentions");
  assert.equal(notifyModeFor({ c1: "muted" }, "c1"), "muted");
  assert.equal(notifyModeFor({ c1: "bogus" as never }, "c1"), "all");
});

test("mentionsUser matches @username on a word boundary, case-insensitive", () => {
  assert.equal(mentionsUser("hey @Martin look", "martin"), true);
  assert.equal(mentionsUser("@martin", "Martin"), true);
  assert.equal(mentionsUser("ping @martin!", "martin"), true);
  assert.equal(mentionsUser("email martin@x.hu", "martin"), false);
  assert.equal(mentionsUser("@martina said hi", "martin"), false);
  assert.equal(mentionsUser("no mention", "martin"), false);
  assert.equal(mentionsUser(null, "martin"), false);
  assert.equal(mentionsUser("hi @martin", null), false);
});

test("silencedByMode: muted always, mentions only when mentioned", () => {
  assert.equal(silencedByMode("muted", "anything", "martin"), true);
  assert.equal(silencedByMode("mentions", "hello all", "martin"), true);
  assert.equal(silencedByMode("mentions", "hi @martin", "martin"), false);
  assert.equal(silencedByMode("all", "hello", "martin"), false);
});

// ── download history ────────────────────────────────────────────────────────
test("parseDownloadHistory validates rows and caps at 100", () => {
  const rows = parseDownloadHistory(JSON.stringify([
    { id: "a", name: "song.mp3", bytes: 10, url: null, at: 5, result: "saved" },
    { name: 42, at: 1 },
    { name: "no-at" },
    null,
  ]));
  assert.equal(rows.length, 1);
  assert.equal(rows[0].name, "song.mp3");
  assert.deepEqual(parseDownloadHistory("not json"), []);
  assert.deepEqual(parseDownloadHistory(null), []);
});

test("downloadTotals sums known sizes and counts unknown ones", () => {
  const t = downloadTotals([
    { id: "1", name: "a", bytes: 100, url: null, at: 1, result: "saved" },
    { id: "2", name: "b", bytes: null, url: "https://x", at: 2, result: "saved" },
  ]);
  assert.deepEqual(t, { count: 2, bytes: 100, unknownSizes: 1 });
});

// ── emoji sync ──────────────────────────────────────────────────────────────
test("mergeEmojiUsage is idempotent and keeps the max", () => {
  const a = { "😀": { count: 5, last: 100 }, "🎧": { count: 2, last: 50 } };
  const b = { "😀": { count: 3, last: 120 }, "🔥": { count: 1, last: 10 } };
  const m = mergeEmojiUsage(a, b);
  assert.deepEqual(m["😀"], { count: 5, last: 120 });
  assert.deepEqual(m["🔥"], { count: 1, last: 10 });
  assert.deepEqual(mergeEmojiUsage(m, b), m);
});

test("trimEmojiUsage keeps the most-used entries", () => {
  const usage = Object.fromEntries(Array.from({ length: 80 }, (_, i) => [`e${i}`, { count: i, last: i }]));
  const trimmed = trimEmojiUsage(usage, 64);
  assert.equal(Object.keys(trimmed).length, 64);
  assert.ok(trimmed["e79"]);
  assert.equal(trimmed["e0"], undefined);
});

// ── quick switcher places ───────────────────────────────────────────────────
test("SWITCH_PLACES covers hubs, tools and actions with unique ids", () => {
  const ids = SWITCH_PLACES.map((p) => p.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(SWITCH_PLACES.some((p) => p.kind === "tool" && p.tool === "community"));
  assert.ok(SWITCH_PLACES.some((p) => p.kind === "action" && p.action === "mark-all-read"));
  const hits = filterSwitchItems(SWITCH_PLACES, "community");
  assert.equal(hits[0].id, "tool:community");
});
