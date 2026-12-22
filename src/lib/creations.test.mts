import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DAILY_CREATION_LIMIT,
  canCreateCreation,
  cleanColor,
  cleanText,
  creationMessageContent,
  decodeCreation,
  encodeCreation,
  isCreationStaff,
  makeCreation,
  parseCreationToken,
  sanitizeCreationData,
  scoreQuiz,
  type Creation,
  type QuizData,
} from "./creations.ts";

const NOW = new Date("2026-12-22T12:00:00").getTime();
const mk = (rank: number | null, data: unknown, kind: Creation["kind"] = "quiz", at = NOW) =>
  makeCreation({ kind, name: "Test", authorId: "u1", authorName: "Tester", rank, data, now: at });

test("staff exemption: moderator and up are staff, members are not", () => {
  assert.equal(isCreationStaff(5), true); // founder
  assert.equal(isCreationStaff(4), true); // owner
  assert.equal(isCreationStaff(3), true); // admin
  assert.equal(isCreationStaff(2), true); // moderator
  assert.equal(isCreationStaff(1), false);
  assert.equal(isCreationStaff(0), false);
  assert.equal(isCreationStaff(null), false);
});

test("daily limit: regular users capped at 3/day, staff unlimited", () => {
  const quiz = { questions: [{ q: "2+2?", options: ["3", "4"], answer: 1 }] };
  const mine: Creation[] = [];
  for (let i = 0; i < DAILY_CREATION_LIMIT; i++) {
    assert.equal(canCreateCreation(mine, 0, NOW).ok, true);
    mine.push(mk(0, quiz, "quiz", NOW)!);
  }
  const blocked = canCreateCreation(mine, 0, NOW);
  assert.equal(blocked.ok, false);
  assert.equal(blocked.used, DAILY_CREATION_LIMIT);
  assert.equal(canCreateCreation(mine, 2, NOW).ok, true); // moderator exempt
  assert.equal(canCreateCreation(mine, 5, NOW).ok, true); // founder exempt
  // yesterday's creations don't count
  const old = [mk(0, quiz, "quiz", NOW - 26 * 3600_000)!];
  assert.equal(canCreateCreation(old, 0, NOW).ok, true);
});

test("official badge follows staff rank at creation time", () => {
  const quiz = { questions: [{ q: "Q?", options: ["a", "b"], answer: 0 }] };
  assert.equal(mk(2, quiz)?.official, true);
  assert.equal(mk(5, quiz)?.official, true);
  assert.equal(mk(0, quiz)?.official, false);
});

test("sanitization strips markup and clamps every template", () => {
  assert.equal(cleanText("<script>alert(1)</script> hi", 100), "scriptalert(1)/script hi");
  assert.equal(cleanColor("red; } body {"), "#5865f2");
  assert.equal(cleanColor("#A259FF"), "#a259ff");
  const theme = sanitizeCreationData("theme", { accent: "#ff0000", bg: "javascript:x", panel: "#00ff00" });
  assert.deepEqual(theme, { accent: "#ff0000", bg: "#11131a", panel: "#00ff00" });
  const tones = sanitizeCreationData("soundpack", { tones: [{ label: "A<b>", freq: 99999, wave: "evil", ms: 99999 }] });
  assert.deepEqual(tones, { tones: [{ label: "Ab", freq: 12000, wave: "sine", ms: 2000 }] });
  const quiz = sanitizeCreationData("quiz", { questions: [{ q: "Q", options: ["a"], answer: 0 }, { q: "Q2", options: ["a", "b", "c", "d", "e"], answer: 99 }] });
  assert.deepEqual(quiz, { questions: [{ q: "Q2", options: ["a", "b", "c", "d"], answer: 3 }] });
  assert.equal(sanitizeCreationData("quiz", { questions: [] }), null);
  assert.equal(sanitizeCreationData("stickers", { emojis: [] }), null);
  const stickers = sanitizeCreationData("stickers", { emojis: ["🔥", "<b>💎</b>", "  "] });
  assert.deepEqual(stickers, { emojis: ["🔥", "b💎/b"] });
});

test("share token round-trips and re-sanitizes hostile payloads", () => {
  const c = mk(0, { questions: [{ q: "Best?", options: ["a", "b"], answer: 1 }] })!;
  const content = creationMessageContent(c)!;
  const enc = parseCreationToken(`look ${content}`)!;
  const back = decodeCreation(enc)!;
  assert.equal(back.name, "Test");
  assert.equal(back.kind, "quiz");
  // hostile: name with markup + bogus kind + script in data
  const hostile = Buffer.from(JSON.stringify({ kind: "quiz", name: "<img src=x>", authorName: "Eve", data: { questions: [{ q: "<script>", options: ["a", "b"], answer: 0 }] } }), "utf8")
    .toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const decoded = decodeCreation(hostile)!;
  assert.ok(!decoded.name.includes("<"));
  assert.ok(!(decoded.data as QuizData).questions[0].q.includes("<"));
  assert.equal(decodeCreation("!!!not-base64!!!"), null);
  assert.equal(decodeCreation(Buffer.from('{"kind":"exe","data":{}}').toString("base64")), null);
  assert.ok(encodeCreation(c));
});

test("quiz scoring", () => {
  const data: QuizData = { questions: [{ q: "a", options: ["x", "y"], answer: 1 }, { q: "b", options: ["x", "y"], answer: 0 }] };
  assert.deepEqual(scoreQuiz(data, [1, 0]), { correct: 2, total: 2 });
  assert.deepEqual(scoreQuiz(data, [0, 0]), { correct: 1, total: 2 });
  assert.deepEqual(scoreQuiz(data, []), { correct: 0, total: 2 });
});
