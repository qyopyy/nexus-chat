import test from "node:test";
import assert from "node:assert/strict";
import { afterQuiet, inQuiet, nextReminders } from "./petRemind.ts";
import { HOUR, newPet } from "./petCore.ts";

const at = (h: number, d = 10) => new Date(2026, 2, d, h, 0, 0).getTime();
test("quiet hours wrap midnight", () => {
  assert.ok(inQuiet(at(23), 22, 8) && inQuiet(at(3), 22, 8) && !inQuiet(at(12), 22, 8));
  assert.ok(inQuiet(at(13), 12, 14) && !inQuiet(at(14), 12, 14));
  assert.equal(inQuiet(at(3), 5, 5), false);
  assert.equal(new Date(afterQuiet(at(23), 22, 8)).getHours(), 8);
  assert.equal(new Date(afterQuiet(at(3), 22, 8)).getHours(), 8);
});
test("off means nothing", () => {
  assert.deepEqual(nextReminders(newPet("cat", "Mochi", {}, null, at(12)), at(12)), []);
});
test("hunger reminder is timed from the need, in the future, outside quiet hours", () => {
  const p = newPet("dog", "Rex", {}, null, at(9));
  const s = { ...p, needs: { ...p.needs, hunger: 75 }, remind: { ...p.remind, on: true } };
  const r = nextReminders(s, at(9));
  const feed = r.find((x) => x.id === 9101)!;
  assert.ok(feed.at > at(9) + 8 * HOUR && feed.at < at(9) + 11 * HOUR);
  assert.ok(r.every((x) => x.at > at(9) && !inQuiet(x.at, 22, 8)));
  assert.match(feed.title, /Rex/);
});
test("a pet that is already hungry at night waits for the morning", () => {
  const p = newPet("cat", "Mochi", {}, null, at(23));
  const s = { ...p, needs: { ...p.needs, hunger: 10 }, remind: { ...p.remind, on: true } };
  const feed = nextReminders(s, at(23)).find((x) => x.id === 9101)!;
  assert.equal(new Date(feed.at).getHours(), 8);
});
test("kinds can be switched off; streak nudge needs a streak", () => {
  const p = newPet("cat", "Mochi", {}, null, at(10));
  const s = { ...p, remind: { ...p.remind, on: true, feed: false, pet: false }, streak: { count: 3, day: "2026-03-10" } };
  const r = nextReminders(s, at(10));
  assert.deepEqual(r.map((x) => x.id), [9103]);
  assert.equal(new Date(r[0].at).getHours(), 19);
});
