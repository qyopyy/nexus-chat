import assert from "node:assert/strict";
import test from "node:test";
import {
  isHexColor, normalizeHex, clampAngle, bannerGradient, parseBannerGradient, GRADIENT_PRESETS,
  isAvatarShape, avatarShapeStyle, shareInitials, buildShareCard,
} from "./nightly25Profile.ts";

test("banner gradient: builds a safe CSS gradient from validated colours only", () => {
  assert.equal(bannerGradient("#5865F2", "#1e1f22", 135), "linear-gradient(135deg, #5865f2, #1e1f22)");
  assert.equal(bannerGradient("#fff", "#000", 90), "linear-gradient(90deg, #ffffff, #000000)");
  assert.equal(bannerGradient("red; } body { display:none", "url(evil)", 999), "linear-gradient(279deg, #5865f2, #1e1f22)");
  assert.equal(isHexColor("#abc"), true);
  assert.equal(isHexColor("blue"), false);
  assert.equal(normalizeHex("#ABC"), "#aabbcc");
  assert.equal(clampAngle(-45), 315);
  assert.equal(clampAngle(Number.NaN), 135);
});

test("banner gradient: stored gradients round-trip for re-editing, presets are valid", () => {
  const g = bannerGradient("#ff7a59", "#7c3aed", 120);
  assert.deepEqual(parseBannerGradient(g), { from: "#ff7a59", to: "#7c3aed", angle: 120 });
  assert.equal(parseBannerGradient("#5865f2"), null);
  assert.equal(parseBannerGradient(null), null);
  for (const p of GRADIENT_PRESETS) assert.ok(parseBannerGradient(bannerGradient(p.from, p.to, p.angle)), p.name);
});

test("avatar shapes: style map covers every shape and validates input", () => {
  assert.equal(avatarShapeStyle("circle").borderRadius, "9999px");
  assert.equal(avatarShapeStyle("squircle").borderRadius, "32%");
  assert.ok(avatarShapeStyle("hexagon").clipPath?.includes("polygon"));
  assert.equal(isAvatarShape("hexagon"), true);
  assert.equal(isAvatarShape("star"), false);
});

test("share card: initials and lines are built from the member's own data", () => {
  assert.equal(shareInitials("Martin Csattos"), "MC");
  assert.equal(shareInitials("qyopy"), "QY");
  assert.equal(shareInitials("  "), "?");
  const card = buildShareCard({ displayName: "Martin", username: "qyopy", bio: "producer" });
  assert.equal(card.initials, "MA");
  assert.ok(card.lines.some((l) => l.includes("@qyopy")));
  assert.ok(card.lines.some((l) => l.includes("producer")));
});
