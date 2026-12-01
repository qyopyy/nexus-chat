import test from "node:test";
import assert from "node:assert/strict";
import {
  CHAT_FEATURES,
  breathLines,
  capsRatio,
  checklist,
  checklistText,
  clearerDraft,
  countdownPhrase,
  duplicateSend,
  fairPick,
  handoffSummary,
  holdNotification,
  icebreaker,
  inQuietHours,
  linkMismatch,
  looksHeated,
  lyricStamp,
  mentionCount,
  oneViewSeal,
  overlapWindow,
  passphraseOk,
  promiseCard,
  replyWaitSec,
  revealSpoiler,
  scriptHint,
  shorterDraft,
  softenShouting,
  splitBill,
  spoilerWrap,
  sumPrices,
  theirHour,
  toggleItem,
  tooManyMentions,
  unsignedNote,
  whoseTurn,
} from "./chatStudio.ts";

test("the chat desk lists 30 distinct tools", () => {
  assert.equal(CHAT_FEATURES.length, 30);
  assert.equal(new Set(CHAT_FEATURES.map((row) => row.id)).size, 30);
});

test("heat, shape, and money", () => {
  assert.equal(looksHeated("THIS IS A REALLY LOUD NOTE"), true);
  assert.equal(looksHeated("hello there"), false);
  assert.ok(capsRatio("HELLO THERE FRIENDS") > 0.6);
  assert.equal(softenShouting("STOP YELLING NOW"), "Stop yelling now");
  assert.match(breathLines("One sentence here. Two more words follow now and keep going past the width.", 24), /\n/);
  assert.equal(fairPick(["a", "b", "c"], "same"), fairPick(["a", "b", "c"], "same"));
  assert.deepEqual(splitBill(20, 2, 10, 4), { each: 9, remainder: 0 });
  assert.match(promiseCard("Send the mix", "Friday"), /Due Friday/);
  assert.equal(oneViewSeal("secret"), oneViewSeal("secret"));
  assert.equal(passphraseOk("River", "river"), true);
  assert.equal(passphraseOk("nope", "river"), false);
});

test("lists, clocks, and honesty", () => {
  const items = checklist("- milk\n- [x] bread");
  assert.equal(items[1].done, true);
  assert.match(checklistText(toggleItem(items, 0)), /- \[x\] milk/);
  assert.match(countdownPhrase(Date.parse("2026-06-01T12:30:00Z"), Date.parse("2026-06-01T12:00:00Z")), /30 min/);
  assert.equal(theirHour(21, 120, -240), 15);
  assert.equal(inQuietHours(1), true);
  assert.equal(inQuietHours(12), false);
  assert.equal(lyricStamp("Night bus", 83), "Night bus · 1:23");
  assert.equal(icebreaker("room", "2026-06-01"), icebreaker("room", "2026-06-01"));
  assert.equal(holdNotification("low", true), true);
  assert.equal(holdNotification("high", true), false);
  assert.equal(linkMismatch("pay.example", "https://evil.test/pay"), true);
  assert.equal(linkMismatch("see this", "https://nexusproject.cc"), false);
  assert.equal(sumPrices("coffee €3.50 and $2"), 5.5);
  assert.equal(whoseTurn(["b", "a"], "day"), whoseTurn(["a", "b"], "day"));
  assert.deepEqual(overlapWindow([9, 17], [16, 20]), { start: 16, end: 17 });
  assert.equal(overlapWindow([9, 12], [13, 15]), null);
});

test("spoilers, scripts, and the send guards", () => {
  assert.equal(revealSpoiler(spoilerWrap("ending")), "ending");
  assert.equal(scriptHint("это сообщение"), "cyrillic");
  assert.equal(scriptHint("hello friends"), "latin");
  assert.equal(duplicateSend({ text: "hey", at: 1_000 }, "hey", 10_000), true);
  assert.equal(duplicateSend({ text: "hey", at: 1_000 }, "hey", 40_000), false);
  assert.equal(handoffSummary(["first line", "middle", "last line"]), "first line\n…\nlast line");
  assert.equal(mentionCount("hi @amy and @bo"), 2);
  assert.equal(tooManyMentions("@aa @bb @cc @dd @ee @ff"), true);
  assert.equal(shorterDraft("I just really think so"), "I think so");
  assert.match(clearerDraft("idk rn"), /don't know/);
  assert.equal(replyWaitSec(400), 5);
  assert.equal(unsignedNote("Ask Maya later", ["Maya"]), "Ask someone later");
});
