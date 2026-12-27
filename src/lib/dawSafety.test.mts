import assert from "node:assert/strict";
import test from "node:test";
import { REASONS, badName, reportFields, withoutBlocked } from "./dawSafety.ts";
import { AUTOMOD_PACKS } from "./nightly198.ts";

test("names other people see are checked against three lists, whole words only", () => {
  assert.equal(badName("Night drive vocal", [], AUTOMOD_PACKS), null);
  assert.equal(badName("Grape soda 808", [], AUTOMOD_PACKS), null); // a word inside another word is fine
  assert.equal(badName("Scunthorpe choir", [], AUTOMOD_PACKS), null);
  assert.equal(badName("XXX lead", []), "xxx");
  assert.equal(badName("my rivals tag", ["rivals"]), "rivals"); // the list Nexus staff keep
  for (const p of AUTOMOD_PACKS) assert.ok(badName(`a ${p.words[0]} b`, [], AUTOMOD_PACKS), p.id);
});

test("a report says what it is about and fits the columns", () => {
  const t = { kind: "preset" as const, ref: "11111111-1111-4111-8111-111111111111", name: "Loud", ownerId: "u", ownerName: "Someone" };
  assert.deepEqual(reportFields(t, "  it is spam "), { kind: "daw_preset", ref: "preset:11111111-1111-4111-8111-111111111111", details: "999 Studio preset “Loud” by Someone. it is spam" });
  assert.equal(reportFields({ ...t, kind: "person", ref: "u" }, "").details, "Someone in 999 Studio");
  const long = reportFields(t, "x".repeat(5000));
  assert.equal(long.details.length, 1000);
  for (const kind of ["preset", "song", "person"] as const) assert.ok(reportFields({ ...t, kind }, "").kind.length <= 40);
});

test("the reasons are ones the database takes", () => {
  const allowed = new Set(["spam", "harassment", "hate", "nsfw", "sexual", "violence", "self_harm", "scam", "impersonation", "other"]);
  for (const r of REASONS) assert.ok(allowed.has(r.id), r.id);
});

test("blocked people's work is left out", () => {
  const list = [{ ownerId: "a", n: 1 }, { ownerId: "b", n: 2 }, { ownerId: "a", n: 3 }];
  assert.deepEqual(
    withoutBlocked(list, new Set(["a"])).map((x) => x.n),
    [2],
  );
});
