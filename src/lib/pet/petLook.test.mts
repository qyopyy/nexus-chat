import test from "node:test";
import assert from "node:assert/strict";
import { cleanLook, cluster, colourName, lookFromPixels, samplePixels } from "./petLook.ts";
import { petSvg, MOODS, ACCS } from "./petArt.ts";
import { isHex, mix, toHex, toRgb } from "./petColor.ts";

function img(w: number, h: number, f: (x: number, y: number) => [number, number, number]) {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const [r, g, b] = f(x, y);
      const i = (y * w + x) * 4;
      d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = 255;
    }
  return d;
}

test("colour helpers", () => {
  assert.equal(toHex([255, 0, 128]), "#ff0080");
  assert.deepEqual(toRgb("#102030"), [16, 32, 48]);
  assert.equal(mix("#000000", "#ffffff", 0.5), "#808080");
  assert.ok(!isHex("red") && !isHex("#12345") && isHex("#abcdef"));
});
test("a ginger photo gives a ginger pet", () => {
  const d = img(64, 64, () => [214, 140, 70]);
  const l = lookFromPixels(d, 64, 64, "cat");
  assert.equal(colourName(l.fur), "ginger");
  assert.equal(l.pattern, "solid");
  assert.equal(l.species, "cat");
});
test("a dark pet on a light wall is found in the middle", () => {
  const d = img(80, 80, (x, y) => (Math.hypot(x - 40, y - 40) < 26 ? [30, 28, 32] : [235, 232, 225]));
  const l = lookFromPixels(d, 80, 80, "cat");
  assert.ok(["black", "grey"].includes(colourName(l.fur)), l.fur);
});
test("two-tone and spotted are guessed", () => {
  const two = img(80, 80, (x) => (x < 40 ? [40, 40, 44] : [240, 240, 240]));
  assert.equal(lookFromPixels(two, 80, 80, "dog").pattern, "bicolor");
  const patch = img(80, 80, (x, y) => (x > 44 && y > 30 ? [120, 78, 40] : [205, 165, 115]));
  assert.ok(["spots", "tabby", "bicolor"].includes(lookFromPixels(patch, 80, 80, "dog").pattern));
});
test("empty and transparent pictures fall back to defaults", () => {
  assert.equal(samplePixels(new Uint8Array(4 * 16), 4, 4).length, 0);
  assert.deepEqual(cluster([], 3), []);
  assert.ok(isHex(lookFromPixels(new Uint8Array(4 * 16), 4, 4, "dog").fur));
});
test("cleanLook rejects junk", () => {
  const l = cleanLook({ species: "lizard", fur: "url(javascript:1)", eye: 5, pattern: "evil" });
  assert.equal(l.species, "cat");
  assert.ok(isHex(l.fur) && isHex(l.eye));
  assert.equal(l.pattern, "solid");
});
test("svg is always well-formed and safe", () => {
  for (const sp of ["cat", "dog"] as const)
    for (const m of MOODS) {
      const s = petSvg({ species: sp, fur: '"><script>x</script>' }, m, [...ACCS, "nope"]);
      assert.ok(s.startsWith("<svg") && s.endsWith("</svg>"));
      assert.ok(!/<script|javascript:|onerror/i.test(s));
      assert.equal((s.match(/<g[ >]/g) || []).length, (s.match(/<\/g>/g) || []).length, `${sp}/${m} g balance`);
    }
  assert.ok(petSvg({}, "sleeping").includes("pet-zz"));
  assert.ok(!petSvg({}, "content", ["crown"]).includes("pet-zz"));
  assert.ok(petSvg({}, "content", ["crown", "crown"]).split("<g class=\"pet-acc\">").length === 2);
});
