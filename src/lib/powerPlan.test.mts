import assert from "node:assert/strict";
import test from "node:test";
import { agendaPlan, dueCards, eventStats, gradeCard, kanbanStats, meetingNotesText, moveCard, packStats, parseDeck, sortCards, type Flashcard, type KanbanCard } from "./powerPlan.ts";

const cards: KanbanCard[] = [
  { id: "1", title: "Mix track", column: "doing", priority: 3, due: "2026-12-19" },
  { id: "2", title: "Cover art", column: "todo", priority: 1 },
  { id: "3", title: "Upload", column: "done", priority: 2 },
];

test("kanban moves clamp at edges and stats flag overdue", () => {
  assert.equal(moveCard(cards, "1", 1)[0].column, "review");
  assert.equal(moveCard(cards, "3", 1)[2].column, "done");
  const s = kanbanStats(cards, "2026-12-20");
  assert.equal(s.overdue, 1);
  assert.equal(s.donePct, 33);
  assert.equal(sortCards(cards)[0].id, "1");
});

test("agenda allocates clock times and notes export actions", () => {
  const items = [{ id: "a", title: "Intro", minutes: 10 }, { id: "b", title: "Budget", minutes: 20, owner: "Martin" }];
  const plan = agendaPlan(items, "18:00");
  assert.equal(plan.rows[1].start, "18:10");
  assert.equal(plan.endsAt, "18:30");
  const notes = meetingNotesText("Release sync", items, [{ id: "x", text: "Send masters", owner: "Martin", due: "2026-12-22", done: false }], "18:00");
  assert.match(notes, /Send masters — Martin by 2026-12-22/);
});

test("event stats count plus-ones, capacity and per-guest budget", () => {
  const s = eventStats([
    { id: "1", name: "A", status: "yes", plusOnes: 1 },
    { id: "2", name: "B", status: "maybe", plusOnes: 0 },
    { id: "3", name: "C", status: "invited", plusOnes: 0 },
  ], 10, 100);
  assert.equal(s.confirmed, 2);
  assert.equal(s.spotsLeft, 8);
  assert.equal(s.perGuest, 50);
  assert.equal(s.replyRate, 67);
});

test("packing stats warn on missing essentials and weigh the bag", () => {
  const s = packStats([
    { id: "1", name: "Passport", category: "Documents", grams: 50, packed: false, essential: true },
    { id: "2", name: "Hoodie", category: "Clothes", grams: 600, packed: true, essential: false },
  ]);
  assert.equal(s.kg, 0.65);
  assert.deepEqual(s.missingEssentials, ["Passport"]);
  assert.equal(s.ready, false);
});

test("flashcards schedule reviews with spaced repetition", () => {
  const card: Flashcard = { id: "1", front: "BPM?", back: "128", ease: 2.5, intervalDays: 0, due: "2026-12-20", reps: 0 };
  const good = gradeCard(card, 2, "2026-12-20");
  assert.equal(good.due, "2026-12-21");
  const again = gradeCard(good, 0, "2026-12-21");
  assert.equal(again.reps, 0);
  assert.equal(again.due, "2026-12-21");
  assert.equal(dueCards([good, again], "2026-12-21").length, 2);
  assert.deepEqual(parseDeck("hola | hello\nbad line\n"), [{ front: "hola", back: "hello" }]);
});
