import { test } from "node:test";
import assert from "node:assert/strict";
import { calibratedHeading, calibrationOffset, markedDays, metersPerPixel, monthGrid, normalizeDeg, scaleBar, stepArrow } from "./wumpMega.ts";

test("scale bar picks the widest nice step that fits", () => {
  // ~1.2 m/px (city zoom): 100 m = 83 px fits, 200 m does not.
  assert.deepEqual(scaleBar(1.2), { meters: 100, px: 83, label: "100 m" });
  // ~30 m/px (region zoom): 2 km = 66 px.
  assert.deepEqual(scaleBar(30), { meters: 2000, px: 67, label: "2 km" });
  assert.equal(scaleBar(0), null);
  assert.equal(scaleBar(Number.NaN), null);
});

test("metersPerPixel measures through the projection", () => {
  // Fake Web-Mercator-ish projection: 0.01° lng = 100 px at the equator.
  const project = (c: [number, number]) => ({ x: c[1] * 10000, y: -c[0] * 10000 });
  const mpp = metersPerPixel(project, { lat: 0, lng: 19 });
  assert.ok(mpp != null && Math.abs(mpp - 11.132) < 0.01, String(mpp));
  assert.equal(metersPerPixel(() => ({ x: 0, y: 0 }), { lat: 0, lng: 0 }), null);
});

test("step arrows read the maneuver from the wording", () => {
  assert.equal(stepArrow("Turn left onto Fő utca").glyph, "⬅");
  assert.equal(stepArrow("Take a slight right").glyph, "↗");
  assert.equal(stepArrow("Make a U-turn").glyph, "↩");
  assert.equal(stepArrow("At the roundabout, take the 2nd exit").glyph, "🔄");
  assert.equal(stepArrow("Arrive at your destination").glyph, "🏁");
  assert.equal(stepArrow("Head north on Király utca").glyph, "⬆");
  assert.equal(stepArrow("Keep left at the fork").glyph, "↖");
});

test("month grid is Monday-first with marked + today cells", () => {
  // December 2026: the 1st is a Tuesday, so one leading blank.
  const weeks = monthGrid(2026, 11, new Set(["2026-12-24", "2026-12-25"]), "2026-12-24");
  assert.equal(weeks[0][0].iso, null);
  assert.equal(weeks[0][1].iso, "2026-12-01");
  const flat = weeks.flat();
  assert.equal(flat.find((c) => c.iso === "2026-12-24")?.marked, true);
  assert.equal(flat.find((c) => c.iso === "2026-12-24")?.today, true);
  assert.equal(flat.find((c) => c.iso === "2026-12-25")?.marked, true);
  assert.equal(flat.filter((c) => c.iso).length, 31);
  for (const w of weeks) assert.equal(w.length, 7);
});

test("markedDays extracts date parts", () => {
  const days = markedDays(["2026-12-24T10:00:00Z", "2026-12-24T18:00:00Z", "2026-12-20T09:00:00Z", "junk"]);
  assert.deepEqual([...days].sort(), ["2026-12-20", "2026-12-24"]);
});

test("compass calibration zeroes the current heading", () => {
  assert.equal(normalizeDeg(-30), 330);
  assert.equal(normalizeDeg(370), 10);
  const off = calibrationOffset(42);
  assert.equal(calibratedHeading(42, off), 0);
  assert.equal(calibratedHeading(50, off), 8);
});
