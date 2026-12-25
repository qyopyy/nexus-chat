import test from "node:test";
import assert from "node:assert/strict";
import {
  addWriteHistory,
  analyzeText,
  applyAllIssues,
  applyIssue,
  checkText,
  countSyllables,
  dailyGoalProgress,
  diffWords,
  isRewriteMode,
  loadWriteHistory,
  REWRITE_MODES,
  type WriteIssue,
} from "./writeCheck.ts";
import { templateText, WRITE_TEMPLATES } from "./writeTemplates.ts";

function fixesFor(text: string): WriteIssue[] {
  return checkText(text).filter((i) => i.suggestion !== null);
}

test("flags a common misspelling with a case-matched fix", () => {
  const issues = checkText("Please recieve the file.");
  const hit = issues.find((i) => i.kind === "spelling");
  assert.ok(hit);
  assert.equal(hit?.original, "recieve");
  assert.equal(hit?.suggestion, "receive");
  const capped = checkText("Recieve it today.").find((i) => i.kind === "spelling");
  assert.equal(capped?.suggestion, "Receive");
});

test("does not flag correctly spelled everyday words", () => {
  const issues = checkText("The town is quiet and the work is done.");
  assert.equal(issues.filter((i) => i.kind === "spelling").length, 0);
});

test("fixes should-of and friends at phrase level", () => {
  const issues = checkText("I should of sent it earlier.");
  const hit = issues.find((i) => i.original === "should of");
  assert.equal(hit?.suggestion, "should have");
  assert.equal(applyAllIssues("I should of sent it earlier.", issues), "I should have sent it earlier.");
});

test("catches a doubled word", () => {
  const text = "This is the the final version.";
  const issues = checkText(text);
  const hit = issues.find((i) => i.title === "Repeated word");
  assert.ok(hit);
  assert.equal(applyAllIssues(text, issues), "This is the final version.");
});

test("capitalizes sentence starts, the pronoun I, and weekdays", () => {
  const text = "hello there. i will send it on monday.";
  const out = applyAllIssues(text, checkText(text));
  assert.equal(out, "Hello there. I will send it on Monday.");
});

test("does not capitalize after abbreviations", () => {
  const issues = checkText("Use a fruit, e.g. the apple on the desk.");
  assert.equal(issues.filter((i) => i.title === "Capitalize the sentence").length, 0);
});

test("a/an agreement follows the next word's sound", () => {
  const a = checkText("She ate a apple for lunch.");
  assert.equal(a.find((i) => i.title === "Use “an”")?.suggestion, "an");
  const b = checkText("It took an day to finish.");
  assert.equal(b.find((i) => i.title === "Use “a”")?.suggestion, "a");
  const c = checkText("It took an hour to finish.");
  assert.equal(c.filter((i) => i.title.startsWith("Use ")).length, 0);
  const d = checkText("She studies at a university in town.");
  assert.equal(d.filter((i) => i.title.startsWith("Use ")).length, 0);
});

test("punctuation spacing: no space before, space after, single spaces", () => {
  const text = "Hello ,this is  a test .Thanks";
  const out = applyAllIssues(text, checkText(text));
  assert.equal(out, "Hello, this is a test. Thanks.");
});

test("missing-space rule leaves URLs and emails alone", () => {
  const issues = checkText("Write to me at sam@example.com or see https://nexusproject.cc/help.");
  assert.equal(issues.filter((i) => i.title === "Missing space").length, 0);
});

test("repeated punctuation is softened", () => {
  const out = applyAllIssues("Great news!! Really??", checkText("Great news!! Really??"));
  assert.equal(out, "Great news! Really?");
});

test("long sentences get an advisory note, not a fix", () => {
  const long = "The report that the team prepared during the long meeting on Tuesday morning covered every single one of the open questions that the clients had raised during the previous review round last month.";
  const hit = checkText(long).find((i) => i.kind === "clarity");
  assert.ok(hit);
  assert.equal(hit?.suggestion, null);
});

test("missing ending punctuation is offered for real prose", () => {
  const text = "Thanks for your help with the release";
  const hit = checkText(text).find((i) => i.title === "Ending punctuation");
  assert.equal(hit?.suggestion, ".");
  assert.equal(applyAllIssues(text, checkText(text)), "Thanks for your help with the release.");
});

test("applyIssue replaces exactly the issue range", () => {
  const text = "Teh report is ready.";
  const issue = checkText(text).find((i) => i.kind === "spelling");
  assert.ok(issue);
  assert.equal(applyIssue(text, issue as WriteIssue), "The report is ready.");
});

test("applyAllIssues keeps offsets valid across several fixes", () => {
  const text = "the report is is ready ,please recieve it today";
  const out = applyAllIssues(text, checkText(text));
  assert.equal(out, "The report is ready, please receive it today.");
});

test("clean professional text produces no fixable issues", () => {
  const text = "Hi Anna,\n\nThank you for the update. I will review the document today and reply by Friday.\n\nBest regards,\nMartin";
  assert.equal(fixesFor(text).length, 0);
});

test("stats count words, sentences and reading time honestly", () => {
  const stats = analyzeText("One two three. Four five six seven.");
  assert.equal(stats.words, 7);
  assert.equal(stats.sentences, 2);
  assert.equal(stats.characters, 35);
  assert.ok(stats.readingSeconds >= 1);
  const empty = analyzeText("");
  assert.equal(empty.words, 0);
  assert.equal(empty.sentences, 0);
});

test("simple text scores easier than dense text", () => {
  const simple = analyzeText("The cat sat on the mat. The dog ran to the park. We had fun all day.");
  const dense = analyzeText("The conceptualization of interdisciplinary methodological frameworks necessitates a comprehensive re-evaluation of pre-existing paradigmatic assumptions regarding organizational infrastructural optimization.");
  assert.ok(simple.flesch > dense.flesch);
  assert.ok(simple.clarity > dense.clarity);
});

test("syllable estimates are sane", () => {
  assert.equal(countSyllables("cat"), 1);
  assert.equal(countSyllables("table"), 2);
  assert.equal(countSyllables("beautiful"), 3);
  assert.equal(countSyllables("a"), 1);
});

test("tone readout separates formal from casual writing", () => {
  const formal = analyzeText("Dear Ms. Lee, I am writing regarding the proposal. Therefore, I would suggest a meeting at your convenience. Kind regards, Martin");
  assert.match(formal.tone.label, /Formal|professional/);
  const casual = analyzeText("Hey guys!! That was awesome, we're gonna ship it asap, no worries!");
  assert.match(casual.tone.label, /Friendly|casual/);
  assert.ok(casual.tone.signals.length > 0);
});

test("word diff marks additions and deletions", () => {
  const parts = diffWords("the quick brown fox", "the quick red fox jumps");
  assert.ok(parts.some((p) => p.type === "del" && p.text.includes("brown")));
  assert.ok(parts.some((p) => p.type === "add" && p.text.includes("red")));
  assert.ok(parts.some((p) => p.type === "add" && p.text.includes("jumps")));
  assert.ok(parts.some((p) => p.type === "same" && p.text.includes("quick")));
});

test("rewrite modes are the advertised set, fix is on-device", () => {
  assert.deepEqual(REWRITE_MODES.map((m) => m.id), ["fix", "professional", "formal", "friendly", "casual", "concise", "confident", "simplify"]);
  assert.equal(REWRITE_MODES.find((m) => m.id === "fix")?.ai, false);
  assert.ok(REWRITE_MODES.filter((m) => m.id !== "fix").every((m) => m.ai));
  assert.equal(isRewriteMode("professional"), true);
  assert.equal(isRewriteMode("pirate"), false);
  assert.equal(isRewriteMode(42), false);
});

test("history loads defensively and caps at the limit", () => {
  assert.deepEqual(loadWriteHistory(null), []);
  assert.deepEqual(loadWriteHistory("not json"), []);
  assert.deepEqual(loadWriteHistory(JSON.stringify([{ at: "x", result: 3 }])), []);
  let list = loadWriteHistory(null);
  for (let i = 0; i < 25; i++) list = addWriteHistory(list, { at: i, mode: "fix", result: `result ${i}` });
  assert.equal(list.length, 20);
  assert.equal(list[0].result, "result 24");
  const dedup = addWriteHistory(list, { at: 99, mode: "fix", result: "result 24" });
  assert.equal(dedup.length, 20);
  assert.equal(dedup[0].at, 99);
  assert.equal(addWriteHistory(list, { at: 1, mode: "fix", result: "   " }).length, 20);
});

test("templates are complete, professional starters", () => {
  assert.ok(WRITE_TEMPLATES.length >= 8);
  for (const t of WRITE_TEMPLATES) {
    assert.ok(t.title.length > 0 && t.body.length > 40, t.id);
    assert.ok(templateText(t).includes(t.body), t.id);
  }
  const meeting = WRITE_TEMPLATES.find((t) => t.id === "meeting-request");
  assert.ok(meeting?.subject && templateText(meeting).startsWith("Subject:"));
});

test("daily word goal counts only today's polished words (1.95.0)", () => {
  const now = new Date("2026-12-25T15:00:00").getTime();
  const today = new Date("2026-12-25T09:00:00").getTime();
  const yesterday = new Date("2026-12-24T23:00:00").getTime();
  const list = [
    { at: today, mode: "fix", result: "one two three four" },
    { at: today, mode: "fix", result: "five six" },
    { at: yesterday, mode: "fix", result: "old words that should not count at all" },
  ];
  const p = dailyGoalProgress(list, 10, now);
  assert.equal(p.written, 6);
  assert.equal(p.pct, 60);
  assert.equal(p.reached, false);
  assert.equal(dailyGoalProgress(list, 6, now).reached, true);
  assert.equal(dailyGoalProgress([], 500, now).written, 0);
});
