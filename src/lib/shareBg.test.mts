import { test } from "node:test";
import assert from "node:assert/strict";
import { SHARE_BG_PRESETS, isHexColor, isShareImageUrl, parseShareBg, shareBgCss } from "./shareBg.ts";

test("presets are all valid gradient backgrounds", () => {
  for (const p of SHARE_BG_PRESETS) {
    assert.deepEqual(parseShareBg(p.bg), { ...p.bg, from: (p.bg as { from: string }).from.toLowerCase(), to: (p.bg as { to: string }).to.toLowerCase(), angle: (p.bg as { angle?: number }).angle ?? 160 });
  }
});

test("gradient validation rejects raw CSS and bad colours", () => {
  assert.equal(parseShareBg({ type: "gradient", from: "red; } body{display:none", to: "#000000" }), null);
  assert.equal(parseShareBg({ type: "gradient", from: "#12345", to: "#000000" }), null);
  assert.equal(parseShareBg({ type: "gradient", from: "#AABBCC", to: "#000000", angle: 999 })?.type, "gradient");
  assert.equal((parseShareBg({ type: "gradient", from: "#AABBCC", to: "#000000", angle: 999 }) as { angle: number }).angle, 279);
  assert.ok(isHexColor("#0ea5e9"));
  assert.ok(!isHexColor("url(evil)"));
});

test("image backgrounds require clean https URLs", () => {
  assert.ok(isShareImageUrl("https://cdn.example.com/bg.jpg"));
  assert.equal(isShareImageUrl("http://cdn.example.com/bg.jpg"), false);
  assert.equal(isShareImageUrl("https://user:pass@cdn.example.com/bg.jpg"), false);
  assert.equal(isShareImageUrl("javascript:alert(1)"), false);
  assert.deepEqual(parseShareBg({ type: "image", url: "https://cdn.example.com/bg.jpg" }), { type: "image", url: "https://cdn.example.com/bg.jpg" });
  assert.equal(parseShareBg({ type: "image", url: "data:image/png;base64,AAAA" }), null);
});

test("css output is built only from validated parts", () => {
  const g = shareBgCss({ type: "gradient", from: "#0ea5e9", to: "#172554", angle: 165 });
  assert.match(g, /linear-gradient\(165deg, #0ea5e9, #172554\)/);
  const img = shareBgCss({ type: "image", url: "https://cdn.example.com/bg.jpg" });
  assert.match(img, /url\("https:\/\/cdn\.example\.com\/bg\.jpg"\)/);
});
