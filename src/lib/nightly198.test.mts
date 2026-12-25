import { test } from "node:test";
import assert from "node:assert/strict";
import {
  AUTOMOD_PACKS,
  MOD_NOTE_TEMPLATES,
  addHandoverNote,
  applyUnreadMarks,
  energyCost,
  handoverNotesText,
  isStarred,
  mergeAutomodPack,
  parseHandoverNotes,
  parseStarred,
  paycheckCalc,
  profileCompletion,
  removeHandoverNote,
  starredInChat,
  toggleStar,
  type ProfileFacts,
} from "./nightly198.ts";

test("paycheck: hourly maths with overtime and tax", () => {
  const r = paycheckCalc({ hourly: 20, hoursPerWeek: 40, overtimeHoursPerWeek: 5, overtimeMultiplier: 1.5, weeksPerYear: 52, taxPct: 20 });
  assert.equal(r.weeklyGross, 20 * 40 + 20 * 1.5 * 5);
  assert.equal(r.annualGross, r.weeklyGross * 52);
  assert.equal(r.annualNet, r.annualGross * 0.8);
  assert.equal(r.monthlyNet, r.annualNet / 12);
  assert.ok(Math.abs(r.hourlyForAnnual(r.annualGross) - 20) < 1e-9);
  const zero = paycheckCalc({ hourly: 0, hoursPerWeek: 0, overtimeHoursPerWeek: 0, overtimeMultiplier: 1.5, weeksPerYear: 52, taxPct: 0 });
  assert.equal(zero.annualGross, 0);
  assert.equal(zero.effectiveHourly, 0);
});

test("energy cost: watts to money", () => {
  const r = energyCost({ watts: 1000, hoursPerDay: 10, daysPerMonth: 30, pricePerKwh: 0.3 });
  assert.equal(r.kwhPerDay, 10);
  assert.equal(r.kwhPerMonth, 300);
  assert.equal(r.costPerMonth, 90);
  assert.equal(r.costPerYear, 1080);
  const off = energyCost({ watts: 450, hoursPerDay: 0, daysPerMonth: 30, pricePerKwh: 0.3 });
  assert.equal(off.costPerYear, 0);
});

test("automod packs merge without duplicates and respect caps", () => {
  const pack = AUTOMOD_PACKS[0]!;
  const once = mergeAutomodPack({ words: [], blockDomains: [] }, pack);
  assert.equal(once.addedWords, pack.words.length);
  assert.equal(once.addedDomains, pack.domains.length);
  const twice = mergeAutomodPack({ words: once.words, blockDomains: once.domains }, pack);
  assert.equal(twice.addedWords, 0);
  assert.equal(twice.addedDomains, 0);
  const capped = mergeAutomodPack({ words: Array.from({ length: 199 }, (_, i) => `w${i}`) }, pack, { words: 200, domains: 200 });
  assert.equal(capped.words.length, 200);
  assert.ok(AUTOMOD_PACKS.length >= 3);
  for (const p of AUTOMOD_PACKS) assert.ok(p.words.length + p.domains.length > 0, p.id);
});

test("mod note templates are non-empty starting points", () => {
  assert.ok(MOD_NOTE_TEMPLATES.length >= 5);
  for (const t of MOD_NOTE_TEMPLATES) assert.ok(t.text.length > 20, t.id);
});

test("handover notes round-trip, cap and render into handover text", () => {
  let notes = parseHandoverNotes(null);
  assert.deepEqual(notes, []);
  notes = addHandoverNote(notes, { id: "1", author: "Mod A", text: "Watch the spam thread", at: 1000 });
  notes = addHandoverNote(notes, { id: "2", author: "Mod B", text: "Appeal from x pending", at: 2000 });
  assert.equal(notes.length, 2);
  assert.equal(notes[0]!.id, "2", "newest first");
  const round = parseHandoverNotes(JSON.stringify(notes));
  assert.deepEqual(round, notes);
  const text = handoverNotesText(notes);
  assert.ok(text.includes("Watch the spam thread"));
  assert.equal(handoverNotesText([]), "");
  notes = removeHandoverNote(notes, "2");
  assert.equal(notes.length, 1);
  assert.deepEqual(parseHandoverNotes("not json"), []);
  assert.deepEqual(parseHandoverNotes(JSON.stringify([{ nope: 1 }])), []);
});

test("starred messages toggle, cap and filter per chat", () => {
  let list = parseStarred(null);
  assert.deepEqual(list, []);
  const entry = { messageId: "m1", conversationId: "c1", author: "amy", preview: "hello", at: 5 };
  list = toggleStar(list, entry);
  assert.equal(isStarred(list, "m1"), true);
  list = toggleStar(list, { ...entry, messageId: "m2", conversationId: "c2" });
  assert.equal(starredInChat(list, "c1").length, 1);
  assert.equal(starredInChat(list, "c2").length, 1);
  list = toggleStar(list, entry);
  assert.equal(isStarred(list, "m1"), false);
  assert.deepEqual(parseStarred(JSON.stringify([{ messageId: 1 }])), []);
});

test("unread marks only ever raise a zero count to one", () => {
  const server = { a: 0, b: 3, c: 0 };
  const out = applyUnreadMarks(server, new Set(["a", "b"]));
  assert.equal(out.a, 1);
  assert.equal(out.b, 3, "server count wins when real unreads exist");
  assert.equal(out.c, 0);
  assert.equal(applyUnreadMarks(server, new Set()), server, "no marks, same object");
});

test("profile completion scores the empty profile at zero-ish and full at 100", () => {
  const empty: ProfileFacts = {
    displayName: "amy", username: "amy", avatarUrl: null, bannerSet: false, bio: "",
    nameStyled: false, frameSet: false, geniusSet: false, showcaseSet: false, linkSet: false,
  };
  const e = profileCompletion(empty);
  assert.equal(e.pct, 0);
  assert.equal(e.items.length, 9);
  const full: ProfileFacts = {
    displayName: "Amy A", username: "amy", avatarUrl: "https://x/y.png", bannerSet: true, bio: "Producer from Budapest.",
    nameStyled: true, frameSet: true, geniusSet: true, showcaseSet: true, linkSet: true,
  };
  const f = profileCompletion(full);
  assert.equal(f.pct, 100);
  assert.ok(f.items.every((i) => i.done));
});
