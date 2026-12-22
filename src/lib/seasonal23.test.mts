import assert from "node:assert/strict";
import test from "node:test";
import { buildWrapped, checkIn, countdownParts, countdownText, fireworkShell, giftRoomState, newResolution, parseResolutions, resolutionProgress } from "./seasonal23.ts";

test("gift room phases follow Dec 24 18:00 local", () => {
  assert.equal(giftRoomState(new Date(2026, 11, 20, 12)).phase, "waiting");
  assert.equal(giftRoomState(new Date(2026, 11, 24, 9)).phase, "eve");
  assert.equal(giftRoomState(new Date(2026, 11, 24, 19)).phase, "open");
  assert.equal(giftRoomState(new Date(2026, 11, 25, 12)).phase, "open");
  assert.equal(giftRoomState(new Date(2026, 11, 28, 12)).phase, "after");
});

test("countdown parts + text", () => {
  const now = new Date(2026, 11, 22, 0, 0, 0);
  const target = new Date(2026, 11, 24, 18, 0, 0);
  const p = countdownParts(target, now);
  assert.deepEqual([p.days, p.hours, p.minutes, p.past], [2, 18, 0, false]);
  assert.equal(countdownText(p), "2d 18h 0m");
  assert.equal(countdownParts(now, now).past, true);
  assert.equal(countdownText(countdownParts(now, now)), "now");
});

test("firework shells cycle hues and stay in range", () => {
  const a = fireworkShell(0);
  const b = fireworkShell(7);
  assert.equal(a.hue, b.hue);
  for (let i = 0; i < 20; i++) {
    const s = fireworkShell(i);
    assert.ok(s.x >= 0 && s.x <= 1 && s.power >= 0.5 && s.power <= 1);
  }
});

test("wrapped card picks an honest headline and formats lines", () => {
  const card = buildWrapped({ username: "martin", accountDays: 61, messagesSent: 1500, gamesPlayed: 3, topGame: "Stacker", topScore: 1200, giftsClaimed: 5, streakLongest: 3, statusesPosted: 2, creationsMade: 0 });
  assert.equal(card.headline, "Professional yapper");
  assert.ok(card.lines.some((l) => l.label === "Messages sent" && l.value === "1,500"));
  assert.ok(!card.lines.some((l) => l.label === "Creations shared"));
  assert.match(card.shareText, /Nexus Wrapped/);
  const quiet = buildWrapped({ username: "x", accountDays: 1, messagesSent: null, gamesPlayed: 0, topGame: null, topScore: null, giftsClaimed: 0, streakLongest: 0, statusesPosted: null, creationsMade: null });
  assert.equal(quiet.lines.length, 2); // days + games only — nulls are omitted, never invented
});

test("resolutions: check-in is idempotent and streaks follow the day math", () => {
  let r = newResolution("a", "Ship a song every month", new Date(2026, 11, 20, 10).getTime());
  r = checkIn(r, "2026-12-20");
  r = checkIn(r, "2026-12-20");
  assert.equal(r.checkins.length, 1);
  r = checkIn(r, "2026-12-21");
  const p = resolutionProgress(r, new Date(2026, 11, 21, 12));
  assert.equal(p.daysActive, 2);
  assert.equal(p.streakNow, 2);
  assert.equal(p.pct, 100);
  const later = resolutionProgress(r, new Date(2026, 11, 25, 12));
  assert.equal(later.streakNow, 0);
});

test("parseResolutions survives junk", () => {
  assert.deepEqual(parseResolutions(null), []);
  assert.deepEqual(parseResolutions("{nope"), []);
  const ok = parseResolutions(JSON.stringify([{ id: "1", text: "x", createdAt: 1, checkins: ["2026-12-01"], streak: { lastDay: "2026-12-01", current: 1, longest: 1 } }]));
  assert.equal(ok.length, 1);
});
