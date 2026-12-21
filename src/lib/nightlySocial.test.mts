import assert from "node:assert/strict";
import test from "node:test";
import {
  MAX_SCHEDULED,
  MOODS,
  MOOD_DURATIONS,
  POLL_TEMPLATES,
  addScheduled,
  birthdayLabel,
  createScheduled,
  daysUntilBirthday,
  dueMessages,
  guestbookStats,
  moodActive,
  moodLabel,
  nextBirthday,
  parseGuestbook,
  parseScheduled,
  pollFromTemplate,
  scheduledLabel,
  sortBirthdays,
  sortGuestbook,
  sortScheduled,
  turningAge,
  validateEntry,
  validatePoll,
  zodiac,
  type Birthday,
  type GuestbookEntry,
  type ScheduledMessage,
} from "./nightlySocial.ts";

const FROM = new Date(2026, 11, 22, 12, 0); // Tue 22 Dec 2026, midday local
const NOW = FROM.getTime();

const msg = (id: string, sendAt: number, createdAt = sendAt): ScheduledMessage =>
  createScheduled({ id, chatId: "c1", chatLabel: "General", text: `msg ${id}`, sendAt, createdAt });

/* Scheduled messages */

test("createScheduled uses the supplied id and keeps the fields", () => {
  const m = msg("fixed-1", NOW + 1000, 42);
  assert.equal(m.id, "fixed-1");
  assert.equal(m.chatId, "c1");
  assert.equal(m.chatLabel, "General");
  assert.equal(m.createdAt, 42);
  const auto = createScheduled({ chatId: "c", chatLabel: "L", text: "hi", sendAt: 1 });
  assert.ok(auto.id.length > 0);
  assert.notEqual(auto.id, createScheduled({ chatId: "c", chatLabel: "L", text: "hi", sendAt: 1 }).id);
});

test("dueMessages returns only messages at or before now, in send order", () => {
  const list = [msg("later", NOW + 60_000), msg("past", NOW - 60_000), msg("now", NOW), msg("future", NOW + 1)];
  assert.deepEqual(dueMessages(list, NOW).map((m) => m.id), ["past", "now"]);
});

test("sortScheduled orders by sendAt then createdAt without mutating", () => {
  const list = [msg("b", NOW + 10, 2), msg("a", NOW + 10, 1), msg("c", NOW - 5, 9)];
  const sorted = sortScheduled(list);
  assert.deepEqual(sorted.map((m) => m.id), ["c", "a", "b"]);
  assert.deepEqual(list.map((m) => m.id), ["b", "a", "c"]);
});

test("scheduledLabel says Today / Tomorrow / weekday date", () => {
  assert.equal(scheduledLabel(new Date(2026, 11, 22, 18, 30).getTime(), NOW), "Today 18:30");
  assert.equal(scheduledLabel(new Date(2026, 11, 23, 9, 0).getTime(), NOW), "Tomorrow 09:00");
  assert.equal(scheduledLabel(new Date(2026, 11, 29, 9, 0).getTime(), NOW), "Tue 29 Dec 09:00");
});

test("addScheduled enforces the MAX_SCHEDULED cap", () => {
  let list: ScheduledMessage[] = [];
  for (let i = 0; i < MAX_SCHEDULED; i++) {
    const r = addScheduled(list, msg(`m${i}`, NOW + i));
    assert.equal(r.error, undefined);
    list = r.list;
  }
  assert.equal(list.length, MAX_SCHEDULED);
  const over = addScheduled(list, msg("one-too-many", NOW));
  assert.ok(over.error);
  assert.equal(over.list.length, MAX_SCHEDULED);
});

test("parseScheduled round-trips and rejects malformed storage", () => {
  const list = [msg("x", NOW)];
  assert.deepEqual(parseScheduled(JSON.stringify(list)), list);
  assert.deepEqual(parseScheduled(null), []);
  assert.deepEqual(parseScheduled("{nope"), []);
  assert.deepEqual(parseScheduled('{"a":1}'), []);
  assert.deepEqual(parseScheduled('[{"id":1}]'), []);
});

/* Guestbook */

test("validateEntry requires 1..200 non-blank characters", () => {
  assert.deepEqual(validateEntry("Great profile!"), { ok: true });
  assert.equal(validateEntry("").ok, false);
  assert.equal(validateEntry("   ").ok, false);
  assert.equal(validateEntry("x".repeat(200)).ok, true);
  assert.equal(validateEntry("x".repeat(201)).ok, false);
});

test("sortGuestbook is newest first and guestbookStats summarises", () => {
  const entries: GuestbookEntry[] = [
    { id: "1", author: "Ana", text: "hi", emoji: "👋", at: 100 },
    { id: "2", author: "Bo", text: "yo", emoji: "🔥", at: 300 },
    { id: "3", author: "Ana", text: "again", emoji: "🎶", at: 200 },
  ];
  assert.deepEqual(sortGuestbook(entries).map((e) => e.id), ["2", "3", "1"]);
  assert.deepEqual(guestbookStats(entries), { count: 3, uniqueAuthors: 2, lastAt: 300 });
  assert.deepEqual(guestbookStats([]), { count: 0, uniqueAuthors: 0, lastAt: null });
  assert.deepEqual(parseGuestbook("{nope"), []);
});

/* Mood status */

test("MOODS covers the ten required moods and durations include a null option", () => {
  assert.ok(MOODS.length >= 10);
  for (const label of ["Vibing", "Focused", "In the studio", "Sleepy", "Festive", "Grinding", "Chill", "Hype", "Lowkey", "Celebrating"]) {
    assert.ok(MOODS.some((m) => m.label === label), label);
  }
  assert.ok(MOOD_DURATIONS.some((d) => d.ms === 3_600_000));
  assert.ok(MOOD_DURATIONS.some((d) => d.ms === 28_800_000));
  assert.ok(MOOD_DURATIONS.some((d) => d.ms === null));
});

test("moodActive respects expiry and unknown moods", () => {
  assert.equal(moodActive({ moodId: "vibing", note: "", expiresAt: null }, NOW), true);
  assert.equal(moodActive({ moodId: "vibing", note: "", expiresAt: NOW + 1000 }, NOW), true);
  assert.equal(moodActive({ moodId: "vibing", note: "", expiresAt: NOW }, NOW), false);
  assert.equal(moodActive({ moodId: "vibing", note: "", expiresAt: NOW - 1 }, NOW), false);
  assert.equal(moodActive({ moodId: "nope", note: "", expiresAt: null }, NOW), false);
  assert.equal(moodActive(null, NOW), false);
});

test("moodLabel includes emoji label, note and remaining time", () => {
  const label = moodLabel({ moodId: "studio", note: "finishing the mix", expiresAt: NOW + 2 * 3_600_000 }, NOW);
  assert.equal(label, "🎧 In the studio — finishing the mix · 2h left");
  assert.equal(moodLabel({ moodId: "chill", note: "", expiresAt: null }, NOW), "😌 Chill");
  assert.equal(moodLabel({ moodId: "hype", note: "", expiresAt: NOW + 30 * 60_000 }, NOW), "🔥 Hype · 30m left");
  assert.equal(moodLabel({ moodId: "hype", note: "", expiresAt: NOW - 1 }, NOW), "");
});

/* Poll templates */

test("POLL_TEMPLATES has at least six usable templates", () => {
  assert.ok(POLL_TEMPLATES.length >= 6);
  for (const t of POLL_TEMPLATES) {
    assert.deepEqual(validatePoll(t.question, t.options), { ok: true }, t.id);
  }
  const rating = pollFromTemplate("rating");
  assert.deepEqual(rating, { question: "Rate this from 1 to 5", options: ["1", "2", "3", "4", "5"], multi: false });
});

test("pollFromTemplate applies overrides and returns null for unknown ids", () => {
  const draft = pollFromTemplate("release-yes-no", { question: "Drop the EP?" });
  assert.equal(draft?.question, "Drop the EP?");
  assert.deepEqual(draft?.options, ["Yes, drop it", "Not yet"]);
  assert.equal(pollFromTemplate("does-not-exist"), null);
});

test("validatePoll rejects bad questions and option lists", () => {
  assert.equal(validatePoll("", ["a", "b"]).ok, false);
  assert.equal(validatePoll("   ", ["a", "b"]).ok, false);
  assert.equal(validatePoll("Q?", ["only"]).ok, false);
  assert.equal(validatePoll("Q?", Array.from({ length: 11 }, (_, i) => `o${i}`)).ok, false);
  assert.equal(validatePoll("Q?", ["a", ""]).ok, false);
  assert.equal(validatePoll("Q?", ["a", "A"]).ok, false);
  assert.equal(validatePoll("Q?", ["a", "b"]).ok, true);
});

/* Birthdays */

const bday = (id: string, month: number, day: number, year?: number): Birthday => ({ id, name: id, month, day, year });

test("daysUntilBirthday crosses the year boundary", () => {
  assert.equal(daysUntilBirthday(bday("dec30", 12, 30), FROM), 8);
  assert.equal(daysUntilBirthday(bday("jan5", 1, 5), FROM), 14);
  assert.equal(daysUntilBirthday(bday("today", 12, 22), FROM), 0);
  assert.equal(daysUntilBirthday(bday("tomorrow", 12, 23), FROM), 1);
  assert.equal(daysUntilBirthday(bday("yesterday", 12, 21), FROM), 364);
});

test("nextBirthday returns this year or next year as appropriate", () => {
  assert.equal(nextBirthday(bday("x", 12, 30), FROM).getFullYear(), 2026);
  assert.equal(nextBirthday(bday("x", 1, 5), FROM).getFullYear(), 2027);
  const today = nextBirthday(bday("x", 12, 22), FROM);
  assert.equal(today.getFullYear(), 2026);
  assert.equal(today.getMonth(), 11);
  assert.equal(today.getDate(), 22);
});

test("zodiac boundaries: Dec 22 is Capricorn, Aug 10 is Leo", () => {
  assert.equal(zodiac(12, 22), "Capricorn");
  assert.equal(zodiac(12, 21), "Sagittarius");
  assert.equal(zodiac(8, 10), "Leo");
  assert.equal(zodiac(1, 19), "Capricorn");
  assert.equal(zodiac(1, 20), "Aquarius");
  assert.equal(zodiac(7, 23), "Leo");
  assert.equal(zodiac(7, 22), "Cancer");
});

test("turningAge needs a birth year and uses the next birthday's year", () => {
  assert.equal(turningAge(bday("x", 1, 5, 2002), FROM), 25);
  assert.equal(turningAge(bday("x", 12, 30, 2000), FROM), 26);
  assert.equal(turningAge(bday("x", 12, 30), FROM), null);
});

test("sortBirthdays orders by days until and birthdayLabel reads well", () => {
  const list = [bday("jan", 1, 5, 2002), bday("today", 12, 22), bday("dec30", 12, 30)];
  assert.deepEqual(sortBirthdays(list, FROM).map((b) => b.id), ["today", "dec30", "jan"]);
  assert.equal(birthdayLabel(bday("x", 12, 22), FROM), "Today! · Capricorn");
  assert.equal(birthdayLabel(bday("x", 12, 23), FROM), "Tomorrow · Capricorn");
  assert.equal(birthdayLabel(bday("x", 8, 10, 2002), FROM), "in 231 days · turns 25 · Leo");
});
