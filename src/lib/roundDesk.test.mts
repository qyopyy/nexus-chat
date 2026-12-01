import assert from "node:assert/strict";
import test from "node:test";
import {
  addJourney,
  addMeet,
  addPlace,
  addReading,
  addShot,
  callSheet,
  catchUpText,
  chatCatchUp,
  cloudSpace,
  cueSheet,
  distanceKm,
  dropExpiryBoard,
  handoffBrief,
  linkLint,
  readingMinutesFromWords,
  reviewAges,
  setList,
  termSnapshot,
  toggleShot,
} from "./roundDesk.ts";

const now = Date.parse("2026-12-01T12:00:00Z");

test("chat catch-up lists unread chats oldest first and skips empty ones", () => {
  const rows = chatCatchUp([
    { id: "new", kind: "dm", name: "Ada", lastAt: "2026-12-01T11:00:00Z" },
    { id: "old", kind: "group", name: " ", lastAt: "2026-11-01T00:00:00Z" },
    { id: "none", kind: "dm", name: "Bea", lastAt: "2026-10-01T00:00:00Z" },
  ], { new: 2, old: 1, none: 0 });
  assert.deepEqual(rows.map((row) => row.id), ["old", "new"]);
  assert.equal(rows[0]?.title, "Group");
  assert.match(catchUpText(rows), /3 unread in 2 chats/);
  assert.equal(catchUpText([]), "Nothing unread.");
});

test("cloud space ignores bad sizes and drop board uses real expiry times", () => {
  const space = cloudSpace([
    { id: "a", name: "a.jpg", kind: "photo", bytes: 100 },
    { id: "b", name: "b.pdf", kind: "file", bytes: 40 },
    { id: "c", name: "bad", kind: "file", bytes: Number.NaN },
  ]);
  assert.equal(space.total, 140);
  assert.equal(space.ignored, 1);
  assert.equal(space.largest[0]?.id, "a");
  assert.equal(space.byKind[0]?.kind, "photo");
  const board = dropExpiryBoard([
    { id: "soon", name: "soon", expiresAt: "2026-12-01T13:00:00Z", claimedAt: null },
    { id: "day", name: "day", expiresAt: "2026-12-02T10:00:00Z", claimedAt: null },
    { id: "later", name: "later", expiresAt: "2026-12-20T00:00:00Z", claimedAt: null },
    { id: "old", name: "old", expiresAt: "2026-11-01T00:00:00Z", claimedAt: null },
    { id: "kept", name: "kept", expiresAt: "2026-12-01T13:00:00Z", claimedAt: "2026-12-01T11:00:00Z" },
    { id: "bad", name: "bad", expiresAt: "nope", claimedAt: null },
  ], now);
  assert.deepEqual(board.within2h.map((row) => row.id), ["soon"]);
  assert.deepEqual(board.within24h.map((row) => row.id), ["day"]);
  assert.deepEqual(board.later.map((row) => row.id), ["later"]);
  assert.deepEqual(board.expired.map((row) => row.id), ["old"]);
  assert.equal(board.badDate, 1);
});

test("handoff and review ages skip coordinates and missing timestamps", () => {
  const brief = handoffBrief([
    { label: "Pocket", battery: 18.2, charging: false, lastSeen: "2026-12-01T11:30:00Z", platform: "ios" },
    { label: "Desk", battery: null, charging: false, lastSeen: null, platform: null },
  ], now);
  assert.match(brief.text, /Pocket · ios: 18%, seen within the hour/);
  assert.match(brief.text, /battery not reported/);
  assert.equal(brief.stale, 1);
  const ages = reviewAges([
    { id: "old", title: "Old", status: "in_review", submittedAt: "2026-11-30T12:00:00Z" },
    { id: "new", title: "New", status: "in_review", submittedAt: "2026-12-01T10:00:00Z" },
    { id: "live", title: "Live", status: "live", submittedAt: "2026-11-01T00:00:00Z" },
    { id: "missing", title: "Missing", status: "in_review", submittedAt: null },
  ], now);
  assert.deepEqual(ages.map((row) => row.id), ["old", "new", "missing"]);
  assert.equal(ages[0]?.hours, 24);
  assert.equal(ages[2]?.hours, null);
});

test("set list, cue sheet, link lint, call sheet, and term snapshot do not fill gaps", () => {
  const set = setList([
    { title: "One", artist: "Mira", durationSec: 90 },
    { title: "Two", artist: "", durationSec: null },
  ]);
  assert.equal(set.knownSeconds, 90);
  assert.equal(set.missingLength, 1);
  assert.match(set.text, /1:30/);
  assert.match(cueSheet([{ title: "Demo", trackCount: 2, updatedAt: "2026-12-01T00:00:00Z", visibility: "private" }]), /2 tracks/);
  const lint = linkLint([
    { url: "http://example.com", label: "" },
    { url: "http://example.com", label: "Again", start: "2026-12-02T00:00:00Z", end: "2026-12-01T00:00:00Z" },
    { url: "", label: "Empty" },
  ]);
  assert.equal(lint.some((item) => item.message.includes("no URL")), true);
  assert.equal(lint.some((item) => item.message.includes("ends before")), true);
  assert.equal(lint.some((item) => item.message.includes("2 buttons")), true);
  const calls = callSheet([
    { name: "Ada", at: now, dir: "in", video: true },
    { name: "Bea", at: now - 86_400_000, dir: "out" },
  ]);
  assert.equal(calls.days[0]?.incoming, 1);
  assert.match(calls.text, /video/);
  const term = termSnapshot(
    [
      { subject: "Math", average: 3.2, marks: 4 },
      { subject: "Art", average: 5, marks: 2 },
      { subject: "PE", average: null, marks: 0 },
    ],
    [
      { subject: "Math", due: "2026-12-03", text: "Page 4" },
      { subject: "Art", due: "2026-11-01", text: "Late" },
      { subject: "PE", due: "", text: "Unknown" },
    ],
    "2026-12-01",
  );
  assert.equal(term.weakest?.subject, "Math");
  assert.equal(term.strongest?.subject, "Art");
  assert.equal(term.due.length, 1);
  assert.equal(term.overdue, 1);
  assert.equal(readingMinutesFromWords(220), 1);
  assert.equal(readingMinutesFromWords(0), 0);
});

test("saved places, shots, reading, meets, and journeys reject empty or impossible input", () => {
  assert.equal(distanceKm({ lat: 47.5, lng: 19.04 }, { lat: 47.5, lng: 19.04 }), 0);
  assert.equal(distanceKm({ lat: 100, lng: 0 }, { lat: 0, lng: 0 }), null);
  assert.equal(addPlace([], { name: "  ", lat: 1, lng: 2 }, now).length, 0);
  assert.equal(addPlace([], { name: "Home", lat: 47.5, lng: 19 }, now)[0]?.name, "Home");
  const shots = toggleShot(addShot([], { title: "Cover", note: "window", ratio: "1:1" }), "shot-0-Cover");
  assert.equal(shots[0]?.done, true);
  assert.equal(addReading([], { title: "Essay", url: "http://nope", words: 400 }, now).length, 0);
  const saved = addReading([], { title: "Essay", url: "https://example.com/a", words: 440 }, now);
  assert.equal(saved[0]?.minutes, 2);
  assert.equal(addMeet([], { name: "Ada", lat: 91, lng: 0 }, now).length, 0);
  const meet = addMeet([], { name: "Ada", lat: 47.5, lng: 19.05 }, now);
  assert.equal(meet.length, 1);
  assert.equal(addJourney([], { from: "Keleti", to: "", minutes: 40 }, now).length, 0);
  const trip = addJourney([], { from: "Keleti", to: "Győr", minutes: 91.2 }, now);
  assert.equal(trip[0]?.minutes, 91);
  const untimed = addJourney(trip, { from: "Déli", to: "Kelenföld", minutes: null }, now + 1);
  assert.equal(untimed[0]?.minutes, null);
});
