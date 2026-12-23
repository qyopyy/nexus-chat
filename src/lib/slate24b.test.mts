import assert from "node:assert/strict";
import test from "node:test";
import { dueMessages, pendingMessages, validateScheduled, type ScheduledMessage } from "./scheduledMessages.ts";
import { addBookmark, collectionsToText, createCollection, parseMessageLink, renameCollection } from "./msgBookmarks.ts";
import { addVoiceBookmark, downsamplePeaks, formatTimestamp, nearestBookmarkBefore, peaksFromChannelData } from "./voiceBookmarks.ts";
import { addBallot, createPoll, decodePollToken, encodePollToken, parsePollToken, runIrv, sanitizeBallot } from "./rankedPolls.ts";
import { addQuestion, clampSlowmode, setQuestionAnswered, slowmodeWaitMs, sortQa, upvoteQuestion } from "./channelQa.ts";
import { ageText, slaStats } from "./reportSla.ts";
import { chartBars, cohortTrend, weeklyCohorts } from "./cohortChart.ts";
import { forecast, QUOTA_DEADLINE_MS } from "./storageForecast.ts";

/* ── scheduledMessages ── */

const sm = (id: string, sendAt: number, sentAt: number | null = null): ScheduledMessage => ({
  id,
  conversationId: "c1",
  body: `msg ${id}`,
  sendAt,
  sentAt,
  createdAt: sendAt - 1000,
});

test("dueMessages returns only pending messages whose time has come, oldest first", () => {
  const now = 10_000;
  const list = [sm("a", 9000), sm("b", 5000), sm("c", 20_000), sm("d", 1000, 2000)];
  assert.deepEqual(dueMessages(list, now).map((m) => m.id), ["b", "a"]);
  assert.deepEqual(pendingMessages(list).map((m) => m.id), ["b", "a", "c"]);
});

test("validateScheduled rejects past times, empty body and missing conversation", () => {
  const now = 5000;
  assert.match(validateScheduled({ conversationId: "c", body: "hi", sendAt: 4000 }, now) ?? "", /future/);
  assert.match(validateScheduled({ conversationId: "c", body: " ", sendAt: 9000 }, now) ?? "", /Write/);
  assert.match(validateScheduled({ conversationId: "", body: "hi", sendAt: 9000 }, now) ?? "", /conversation/);
  assert.equal(validateScheduled({ conversationId: "c", body: "hi", sendAt: 9000 }, now), null);
});

/* ── msgBookmarks ── */

test("parseMessageLink handles deep links, pairs and bare ids", () => {
  assert.deepEqual(parseMessageLink("https://nexusproject.cc/chat/conv9?msg=m42"), { messageId: "m42", conversationId: "conv9" });
  assert.deepEqual(parseMessageLink("https://nexusproject.cc/?msg=m7&conv=c3"), { messageId: "m7", conversationId: "c3" });
  assert.deepEqual(parseMessageLink("conv1:msg2"), { conversationId: "conv1", messageId: "msg2" });
  assert.deepEqual(parseMessageLink("abc123"), { messageId: "abc123", conversationId: "" });
  assert.equal(parseMessageLink("not a link at all!!"), null);
  assert.equal(parseMessageLink(""), null);
});

test("addBookmark dedupes by message id, rename + text export work", () => {
  let cols = [createCollection("Receipts", 1000)];
  cols = addBookmark(cols, cols[0].id, { messageId: "m1", conversationId: "c1", snippet: "paid €5" }, 2000);
  cols = addBookmark(cols, cols[0].id, { messageId: "m1", conversationId: "c1", snippet: "paid €6" }, 3000);
  assert.equal(cols[0].items.length, 1);
  assert.equal(cols[0].items[0].snippet, "paid €6");
  cols = renameCollection(cols, cols[0].id, "Money");
  const text = collectionsToText(cols);
  assert.match(text, /# Money \(1\)/);
  assert.match(text, /paid €6/);
});

/* ── voiceBookmarks ── */

test("downsamplePeaks takes the max per bucket and pads empty input", () => {
  assert.deepEqual(downsamplePeaks([0.1, 0.9, 0.2, 0.3], 2), [0.9, 0.3]);
  assert.deepEqual(downsamplePeaks([], 3), [0, 0, 0]);
  const fromData = peaksFromChannelData(new Float32Array([0, 0.5, -1, 0.25]), 2);
  assert.equal(fromData.length, 2);
  assert.equal(fromData[1], 1);
});

test("voice bookmarks sort by time, dedupe same-second, nearest-before works", () => {
  let list = addVoiceBookmark([], 42, "hook", 1);
  list = addVoiceBookmark(list, 10, "intro", 2);
  list = addVoiceBookmark(list, 42.02, "hook again", 3);
  assert.equal(list.length, 2);
  assert.deepEqual(list.map((b) => b.label), ["intro", "hook again"]);
  assert.equal(nearestBookmarkBefore(list, 30)?.label, "intro");
  assert.equal(nearestBookmarkBefore(list, 5), null);
  assert.equal(formatTimestamp(75), "1:15");
  assert.equal(formatTimestamp(-3), "0:00");
});

/* ── rankedPolls ── */

test("IRV eliminates the last place and transfers ballots to a majority winner", () => {
  const poll = createPoll("Best?", ["A", "B", "C"])!;
  const [a, b, c] = poll.options.map((o) => o.id);
  let p = poll;
  // 4× A>B, 3× B>A, 2× C>B → round 1: A4 B3 C2 (no majority of 9), C out,
  // its ballots go to B → B5 beats A4.
  for (let i = 0; i < 4; i++) p = addBallot(p, [a, b]);
  for (let i = 0; i < 3; i++) p = addBallot(p, [b, a]);
  for (let i = 0; i < 2; i++) p = addBallot(p, [c, b]);
  const res = runIrv(p);
  assert.equal(res.totalBallots, 9);
  assert.equal(res.rounds.length, 2);
  assert.equal(res.rounds[0].eliminated, c);
  assert.equal(res.winner, b);
});

test("IRV with no ballots has no winner; sanitizeBallot drops unknown ids", () => {
  const poll = createPoll("Q", ["X", "Y"])!;
  assert.equal(runIrv(poll).winner, null);
  assert.deepEqual(sanitizeBallot(poll, ["nope", poll.options[0].id, poll.options[0].id]), [poll.options[0].id]);
});

test("poll token round-trips through [rpoll:…] and re-sanitizes ballots", () => {
  const poll = createPoll("Lunch?", ["Pizza", "Sushi"])!;
  const withBallot = addBallot(poll, [poll.options[1].id, poll.options[0].id]);
  const token = encodePollToken(withBallot)!;
  assert.match(token, /^\[rpoll:[A-Za-z0-9_-]+\]$/);
  const raw = parsePollToken(`vote here ${token} please`)!;
  const back = decodePollToken(raw)!;
  assert.equal(back.question, "Lunch?");
  assert.equal(back.options.length, 2);
  assert.equal(back.ballots.length, 1);
  assert.equal(decodePollToken("!!!not-base64!!!"), null);
});

/* ── channelQa ── */

test("slowmodeWaitMs respects the cooldown and clamps bad input", () => {
  assert.equal(slowmodeWaitMs(1000, 10, 5000), 6000);
  assert.equal(slowmodeWaitMs(1000, 10, 20_000), 0);
  assert.equal(slowmodeWaitMs(null, 10, 5000), 0);
  assert.equal(slowmodeWaitMs(1000, 0, 5000), 0);
  assert.equal(clampSlowmode(999_999), 3600);
  assert.equal(clampSlowmode(-5), 0);
});

test("Q&A queue sorts unanswered by votes first, answered sink to the bottom", () => {
  let list = addQuestion([], "chan1", "first?", "amy", 100);
  list = addQuestion(list, "chan1", "second?", "bob", 200);
  list = addQuestion(list, "chan1", "third?", "cy", 300);
  list = upvoteQuestion(list, list.find((q) => q.text === "second?")!.id);
  list = upvoteQuestion(list, list.find((q) => q.text === "second?")!.id);
  list = setQuestionAnswered(list, list.find((q) => q.text === "third?")!.id, true);
  const sorted = sortQa(list);
  assert.equal(sorted[0].text, "second?");
  assert.equal(sorted[sorted.length - 1].text, "third?");
  assert.equal(addQuestion(list, "chan1", "   ", "x").length, list.length);
});

/* ── reportSla ── */

test("slaStats computes open count, oldest age and the 24h rate", () => {
  const now = Date.parse("2026-12-23T12:00:00Z");
  const rows = [
    { status: "open", reason: "spam", created_at: "2026-12-21T12:00:00Z", resolved_at: null },
    { status: "open", reason: "spam", created_at: "2026-12-23T06:00:00Z", resolved_at: null },
    { status: "resolved", reason: "hate", created_at: "2026-12-20T00:00:00Z", resolved_at: "2026-12-20T12:00:00Z" },
    { status: "resolved", reason: "hate", created_at: "2026-12-20T00:00:00Z", resolved_at: "2026-12-22T00:00:00Z" },
    { status: "dismissed", reason: "other", created_at: "2026-12-22T00:00:00Z", resolved_at: null },
  ];
  const s = slaStats(rows, now);
  assert.equal(s.open, 2);
  assert.equal(s.resolved, 2);
  assert.equal(s.oldestOpenAgeMs, 2 * 86_400_000);
  assert.equal(s.within24hPct, 50);
  assert.equal(s.slaSample, 2);
  assert.equal(s.byReason[0].reason, "spam");
  assert.equal(ageText(s.oldestOpenAgeMs), "2d 0h");
});

test("slaStats returns null SLA when no resolved row has a resolved_at", () => {
  const s = slaStats([{ status: "resolved", reason: "spam", created_at: "2026-12-20T00:00:00Z", resolved_at: null }], Date.now());
  assert.equal(s.within24hPct, null);
  assert.equal(s.slaSample, 0);
  assert.equal(s.oldestOpenAgeMs, null);
  assert.equal(ageText(null), "—");
});

/* ── cohortChart ── */

test("weeklyCohorts buckets daily signups into Monday weeks", () => {
  // 2026-12-21 is a Monday; 2026-12-23 (Wed) is the same week.
  const cohorts = weeklyCohorts([
    { day: "2026-12-21", signups: 3 },
    { day: "2026-12-23", signups: 4 },
    { day: "2026-12-28", signups: 5 },
  ]);
  assert.equal(cohorts.length, 2);
  assert.equal(cohorts[0].weekStart, "2026-12-21");
  assert.equal(cohorts[0].signups, 7);
  assert.equal(cohorts[1].signups, 5);
  assert.equal(cohortTrend(cohorts), -29);
});

test("chartBars scales to the max value and handles empties", () => {
  const bars = chartBars([10, 20], 100, 50, 0);
  assert.equal(bars.length, 2);
  assert.equal(bars[1].h, 50);
  assert.equal(bars[0].h, 25);
  assert.equal(bars[1].y, 0);
  assert.deepEqual(chartBars([], 100, 50), []);
});

/* ── storageForecast ── */

test("forecast projects days-to-quota from two snapshots", () => {
  const now = Date.parse("2026-12-23T00:00:00Z");
  const f = forecast({
    currentBytes: 1100,
    previous: { at: now - 10 * 86_400_000, bytes: 100 },
    quotaBytes: 2100,
    now,
  });
  assert.equal(f.growthPerDay, 100);
  assert.equal(f.daysToQuota, 10);
  assert.ok(f.projectedAtDeadline !== null && f.projectedAtDeadline > 1100);
  assert.equal(f.daysToDeadline, Math.floor((QUOTA_DEADLINE_MS - now) / 86_400_000));
});

test("forecast refuses to project from one snapshot or without a quota", () => {
  const now = Date.parse("2026-12-23T00:00:00Z");
  const one = forecast({ currentBytes: 500, previous: null, quotaBytes: 1000, now });
  assert.equal(one.growthPerDay, null);
  assert.equal(one.daysToQuota, null);
  assert.match(one.note, /one snapshot/i);
  const noQuota = forecast({ currentBytes: 500, previous: { at: now - 86_400_000, bytes: 400 }, quotaBytes: null, now });
  assert.equal(noQuota.growthPerDay, 100);
  assert.equal(noQuota.daysToQuota, null);
  assert.match(noQuota.note, /quota/i);
});
