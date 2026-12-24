import { test } from "node:test";
import assert from "node:assert/strict";
import { parseGpx, tripToGpx } from "./wumpGpx.ts";

test("round trip: export then import keeps the points", () => {
  const points: [number, number][] = [
    [47.4979, 19.0402],
    [47.4985, 19.0411],
    [47.4992, 19.042],
  ];
  const xml = tripToGpx({ name: "Morning loop & <test>", points, startedAt: Date.UTC(2026, 5, 1, 6) });
  assert.match(xml, /<gpx version="1\.1"/);
  assert.match(xml, /Morning loop &amp; &lt;test&gt;/);
  const back = parseGpx(xml);
  assert.equal(back.name, "Morning loop & <test>");
  assert.equal(back.points.length, 3);
  assert.deepEqual(back.points[0], [47.4979, 19.0402]);
});

test("imports a foreign GPX with rtept fallback and lon-first attributes", () => {
  const xml = `<?xml version="1.0"?><gpx version="1.1"><rte><name>Komoot route</name><rtept lon="19.05" lat="47.51"></rtept><rtept lat="47.52" lon="19.06"></rtept></rte>`;
  const out = parseGpx(xml);
  assert.equal(out.name, "Komoot route");
  assert.deepEqual(out.points, [
    [47.51, 19.05],
    [47.52, 19.06],
  ]);
});

test("rejects non-GPX and point-less files", () => {
  assert.throws(() => parseGpx("hello world"), /not a GPX/);
  assert.throws(() => parseGpx(`<gpx version="1.1"></gpx>`), /No track points/);
  assert.throws(() => parseGpx(`<gpx><trk><trkseg><trkpt lat="999" lon="0"/></trkseg></trk></gpx>`), /No track points/);
});

test("export caps points and drops invalid ones", () => {
  const xml = tripToGpx({ name: "x", points: [[Number.NaN, 0], [1, 2], [3, 4]] });
  assert.equal((xml.match(/<trkpt/g) ?? []).length, 2);
});
