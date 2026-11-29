import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
// These modules import each other without ".ts" (the Next.js way); teach plain `node --test` to find them.
register("data:text/javascript," + encodeURIComponent(`
import fs from "node:fs";
import { fileURLToPath } from "node:url";
export async function resolve(spec, ctx, next) {
  if (spec.startsWith(".") && !/\\.[mc]?[jt]sx?$/.test(spec) && ctx.parentURL) {
    const base = new URL(spec, ctx.parentURL);
    for (const ext of [".ts", ".tsx", "/index.ts"]) {
      const u = new URL(base.href + ext);
      if (fs.existsSync(fileURLToPath(u))) return next(u.href, ctx);
    }
  }
  return next(spec, ctx);
}`));
const { friendLook, friendName, friendSub, stepToward, toPins, hashId } = await import("./mapFriends.ts");
const { cleanHome } = await import("./homePlace.ts");

test("look is stable per friend and activity-aware", () => {
  assert.deepEqual(friendLook("abc"), friendLook("abc"));
  assert.equal(friendLook("abc", "bike").vehicle, "moto");
  assert.equal(friendLook("abc", "walk").vehicle, "orb");
  assert.ok(["sedan", "sports", "suv", "truck", "taxi"].includes(friendLook("zzz", "drive").vehicle));
  assert.notEqual(hashId("a"), hashId("b"));
  const kinds = new Set(Array.from({ length: 40 }, (_, i) => friendLook(`u${i}`).vehicle));
  assert.ok(kinds.size >= 3);
});
test("name", () => {
  assert.equal(friendName({ display_name: " Anna " }), "Anna");
  assert.equal(friendName({ display_name: "", username: "bob" }), "@bob");
  assert.equal(friendName(null), "Friend");
  assert.equal(friendName({ display_name: "A very long display name indeed" }).length, 16);
});
test("toPins filters strangers, stale and bad coords; sorts by distance", () => {
  const rows = [
    { user_id: "far", lat: 47.5, lng: 19.0, meters: 900, visible: "friends", activity: "drive" as const, heading: 90 },
    { user_id: "near", lat: 47.5, lng: 19.0, meters: 100, visible: "family", speed_mps: 0 },
    { user_id: "stranger", lat: 47.5, lng: 19.0, meters: 50, visible: "everyone" },
    { user_id: "friend-public", lat: 47.5, lng: 19.0, meters: 60, visible: "everyone" },
    { user_id: "stale", lat: 47.5, lng: 19.0, meters: 10, age_seconds: 4000 },
    { user_id: "zero", lat: 0, lng: 0, meters: 1 },
  ];
  const pins = toPins(rows, { profiles: { far: { display_name: "Far" }, near: { username: "n" } }, friendIds: new Set(["friend-public"]) });
  assert.deepEqual(pins.map((p) => p.id), ["friend-public", "near", "far"]);
  assert.equal(pins[2].heading, 90);
  assert.equal(pins[2].moving, true);
  assert.equal(pins[1].name, "@n");
  assert.equal(pins[1].moving, false);
});
test("sub text", () => {
  assert.equal(friendSub({ meters: 120, ageS: 10, place: null, activity: "drive" }, "km"), "120 m away");
  assert.equal(friendSub({ meters: 2400, ageS: 400, place: "home", activity: "still" }, "km"), "2.4 km away · at home · 7 min ago");
  assert.equal(friendSub({ meters: 2400, ageS: 0, place: null, activity: "still" }, "mi"), "1.5 mi away");
});
test("stepToward glides then lands; far jumps snap", () => {
  const a = { lat: 47, lng: 19 };
  const b = { lat: 47.001, lng: 19 };
  const s = stepToward(a, b, 900);
  assert.ok(s.lat > a.lat && s.lat < b.lat && !s.done);
  assert.equal(stepToward(a, b, 5000).done, true);
  assert.equal(stepToward(a, { lat: 48, lng: 19 }, 16).done, true);
});
test("home validation", () => {
  assert.equal(cleanHome({ lat: 91, lng: 0 }), null);
  assert.equal(cleanHome("x"), null);
  assert.deepEqual(cleanHome({ lat: 47.4, lng: 19.1 }), { lat: 47.4, lng: 19.1, name: "Home" });
});
