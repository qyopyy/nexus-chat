import assert from "node:assert/strict";
import test from "node:test";
import {
  isHexColor, normalizeHex, clampAngle, bannerGradient, bannerGradient3, parseBannerGradient, GRADIENT_PRESETS,
  GRADIENT_PRESETS_PACK2, isAvatarShape, avatarShapeStyle, shareInitials, buildShareCard,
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
  assert.deepEqual(parseBannerGradient(g), { from: "#ff7a59", to: "#7c3aed", angle: 120, mid: null });
  assert.equal(parseBannerGradient("#5865f2"), null);
  assert.equal(parseBannerGradient(null), null);
  for (const p of GRADIENT_PRESETS) assert.ok(parseBannerGradient(bannerGradient(p.from, p.to, p.angle)), p.name);
});

test("banner gradient pack 2: three-stop gradients build, parse and round-trip", () => {
  const g3 = bannerGradient3("#e10600", "#7a0c1e", "#0a0505", 140);
  assert.equal(g3, "linear-gradient(140deg, #e10600, #7a0c1e 50%, #0a0505)");
  assert.deepEqual(parseBannerGradient(g3), { from: "#e10600", mid: "#7a0c1e", to: "#0a0505", angle: 140 });
  assert.equal(GRADIENT_PRESETS_PACK2.length, 6);
  for (const p of GRADIENT_PRESETS_PACK2) {
    const built = p.mid ? bannerGradient3(p.from, p.mid, p.to, p.angle) : bannerGradient(p.from, p.to, p.angle);
    const parsed = parseBannerGradient(built);
    assert.ok(parsed, p.name);
    assert.equal(parsed!.from, p.from, p.name);
    assert.equal(parsed!.to, p.to, p.name);
    assert.equal(parsed!.mid, p.mid ?? null, p.name);
  }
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
