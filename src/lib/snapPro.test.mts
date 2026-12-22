import test from "node:test";
import assert from "node:assert/strict";
import {
  HIST_BINS,
  applyBeauty,
  applyNightBoost,
  applyPortraitBlur,
  boxBlur,
  captureDetails,
  collageLayout,
  exposureHint,
  histogramBins,
  isShutterWord,
  memoryLabel,
  onThisDay,
  parseBurst,
  nextBurst,
  placedStickerPx,
  clampPlaced,
  qrAction,
  skinWeight,
  snapBytes,
  stripLayout,
} from "./snapPro.ts";

test("histogram bins count channels and normalise to a peak of 1", () => {
  // 2×1: pure red, pure white
  const data = new Uint8ClampedArray([255, 0, 0, 255, 255, 255, 255, 255]);
  const h = histogramBins(data);
  assert.equal(h.r.length, HIST_BINS);
  assert.equal(h.r[HIST_BINS - 1], 1); // both pixels are full red
  assert.equal(h.g[0], 0.5); // one pixel has no green, scaled by peak 2
  assert.equal(h.peak, 2);
  const empty = histogramBins(new Uint8ClampedArray(0));
  assert.equal(empty.peak, 0);
  assert.ok(empty.lum.every((v) => v === 0));
});

test("box blur averages neighbours and keeps alpha", () => {
  const data = new Uint8ClampedArray([0, 0, 0, 255, 255, 255, 255, 128]);
  const out = boxBlur(data, 2, 1);
  assert.equal(out[3], 255);
  assert.equal(out[7], 128);
  assert.ok(out[0] > 0 && out[0] < 255);
});

test("skin weight favours warm red-dominant tones", () => {
  assert.ok(skinWeight(220, 160, 120) > 0.5);
  assert.equal(skinWeight(40, 40, 200), 0); // blue is not skin
  assert.equal(skinWeight(30, 20, 10), 0); // too dark
});

test("beauty moves skin pixels toward the blur and leaves blue alone", () => {
  // 3×1 skin tones with a harsh middle pixel
  const data = new Uint8ClampedArray([210, 150, 110, 255, 120, 60, 30, 255, 215, 155, 115, 255]);
  const before = data[4];
  applyBeauty(data, 3, 1, 1);
  assert.ok(data[4] > before, "middle skin pixel softened upward");
  const blue = new Uint8ClampedArray([10, 10, 220, 255, 10, 10, 220, 255]);
  applyBeauty(blue, 2, 1, 1);
  assert.equal(blue[0], 10);
  const zero = new Uint8ClampedArray([210, 150, 110, 255]);
  applyBeauty(zero, 1, 1, 0);
  assert.equal(zero[0], 210);
});

test("portrait blur keeps the centre pixel and blurs the corners", () => {
  const w = 5, h = 5;
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const v = i % 2 ? 255 : 0;
    data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = v;
    data[i * 4 + 3] = 255;
  }
  const centre = (2 * w + 2) * 4;
  const centreBefore = data[centre];
  applyPortraitBlur(data, w, h, 1);
  assert.equal(data[centre], centreBefore, "centre stays sharp");
  const corner = 0;
  assert.ok(data[corner] > 0 && data[corner] < 255, "corner blended toward the blur");
});

test("night boost lifts shadows more than highlights and never overflows", () => {
  const data = new Uint8ClampedArray([16, 64, 250, 255]);
  applyNightBoost(data, 1);
  assert.ok(data[0] > 16 && data[0] < 90, "shadow lifted");
  assert.ok(data[1] > 64);
  assert.ok(data[2] >= 250 && data[2] <= 255, "highlight kept in range");
  const off = new Uint8ClampedArray([16, 64, 250, 255]);
  applyNightBoost(off, 0);
  assert.deepEqual([...off], [16, 64, 250, 255]);
});

test("burst choices cycle 0-3-5-10 and bad values fall back to off", () => {
  assert.equal(parseBurst("5"), 5);
  assert.equal(parseBurst("7"), 0);
  assert.equal(parseBurst(null), 0);
  assert.equal(nextBurst(0), 3);
  assert.equal(nextBurst(3), 5);
  assert.equal(nextBurst(10), 0);
});

test("strip layout stacks cells with a footer and even borders", () => {
  const s = stripLayout(300, 400, 4);
  assert.equal(s.cells.length, 4);
  assert.equal(s.cells[0].x, s.cells[3].x);
  assert.ok(s.cells[1].y > s.cells[0].y);
  assert.equal(s.w, 300 + s.cells[0].x * 2);
  assert.ok(s.h > 4 * 400);
  assert.ok(s.footerH > 0);
});

test("collage layout covers the square without overlap for 2, 3 and 4", () => {
  for (const n of [2, 3, 4]) {
    const { cells } = collageLayout(n, 900);
    assert.equal(cells.length, n);
    for (const c of cells) {
      assert.ok(c.x >= 0 && c.y >= 0 && c.x + c.w <= 900 && c.y + c.h <= 900, `n=${n} in bounds`);
    }
    for (let i = 0; i < cells.length; i++)
      for (let j = i + 1; j < cells.length; j++) {
        const a = cells[i], b = cells[j];
        const overlap = a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
        assert.ok(!overlap, `n=${n} cells ${i}/${j} do not overlap`);
      }
  }
});

test("qr actions classify links, wifi, tel, mailto and plain text", () => {
  assert.equal(qrAction("https://nexusproject.cc/s/abc").kind, "url");
  assert.equal(qrAction("https://nexusproject.cc/s/abc").href, "https://nexusproject.cc/s/abc");
  const wifi = qrAction("WIFI:T:WPA;S:HomeNet;P:secret;;");
  assert.equal(wifi.kind, "wifi");
  assert.match(wifi.label, /HomeNet/);
  assert.equal(qrAction("tel:+361234567").kind, "tel");
  assert.equal(qrAction("mailto:a@b.co").kind, "email");
  assert.equal(qrAction("just some words").kind, "text");
  assert.equal(qrAction("javascript:alert(1)").href, null);
});

test("voice shutter hears its words as whole words only", () => {
  assert.ok(isShutterWord("say cheese"));
  assert.ok(isShutterWord("Cheese!"));
  assert.ok(isShutterWord("ok take a photo now"));
  assert.ok(!isShutterWord("cheesecake recipe"));
  assert.ok(!isShutterWord("snapshot of the market"));
  assert.ok(!isShutterWord(""));
});

test("placed stickers clamp into the photo and scale with width", () => {
  const px = placedStickerPx({ id: "1", emoji: "🔥", x: 0.5, y: 0.5, size: 0.2 }, 1000, 800);
  assert.deepEqual(px, { x: 500, y: 400, fontPx: 200 });
  const c = clampPlaced({ id: "1", emoji: "🔥", x: 2, y: -1, size: 3 });
  assert.ok(c.x <= 0.96 && c.y >= 0.04 && c.size <= 0.45);
});

test("capture details list facts and skip unknowns", () => {
  const rows = captureDetails({ name: "snap.jpg", bytes: 2_500_000, w: 1920, h: 1080, mime: "image/jpeg", effect: "vivid", ratio: "4:5", zoom: 2 });
  const labels = rows.map((r) => r.label);
  assert.ok(labels.includes("Size") && labels.includes("Effect") && labels.includes("Zoom"));
  assert.equal(rows.find((r) => r.label === "File size")?.value, "2.38 MB");
  const bare = captureDetails({ name: "x.jpg", bytes: 10 });
  assert.deepEqual(bare.map((r) => r.label), ["File", "File size"]);
  assert.equal(snapBytes(512), "512 B");
});

test("memories are same month-day in earlier years, newest first", () => {
  const now = new Date(2026, 11, 22, 12, 0, 0);
  const files = [
    { id: "a", created_at: "2025-12-22T10:00:00Z" },
    { id: "b", created_at: "2024-12-22T09:00:00Z" },
    { id: "c", created_at: "2026-12-22T08:00:00Z" }, // today: not a memory
    { id: "d", created_at: "2025-12-21T10:00:00Z" }, // wrong day
    { id: "e", created_at: "not-a-date" },
  ];
  assert.deepEqual(onThisDay(files, now).map((f) => f.id), ["a", "b"]);
  assert.equal(memoryLabel("2025-12-22T10:00:00Z", now), "1 year ago today");
  assert.equal(memoryLabel("2023-12-22T10:00:00Z", now), "3 years ago today");
});

test("exposure hint only fires at the extremes", () => {
  assert.match(exposureHint(0.05), /dark/i);
  assert.match(exposureHint(0.97), /blown out/i);
  assert.equal(exposureHint(0.45), "");
});
