import test from "node:test";
import assert from "node:assert/strict";
import { delayMinutes, lineOf, liveRunsBody, modeOf, parseLiveRuns } from "./liveRuns.ts";

test("line numbers prefer the public code", () => {
  assert.equal(lineOf("S50", "9000", 2781), "S50");
  assert.equal(lineOf("", "H5", "H41481_1"), "H5");
  assert.equal(lineOf("", 2860, 48), "48");
  assert.equal(lineOf("", "", "H47462_3"), "?");
});

test("modes follow the network and the line", () => {
  assert.equal(modeOf(2, "S50"), "suburban");
  assert.equal(modeOf(2, "2781"), "train");
  assert.equal(modeOf(13, "H5"), "hev");
  assert.equal(modeOf(1, "48"), "bus");
  assert.equal(modeOf(12, "4"), "tram");
});

test("delay is signed minutes", () => {
  assert.equal(delayMinutes("-00:05:18"), -5);
  assert.equal(delayMinutes("00:00:42"), 0);
  assert.equal(delayMinutes("00:03:10"), 3);
  assert.equal(delayMinutes("late"), null);
});

test("a live run becomes a vehicle at the reported point", () => {
  const body = liveRunsBody({ s: 47.4, w: 19, n: 47.6, e: 19.2 }, "2026-11-30");
  assert.equal(body.query, "getRunsByExtent");
  assert.deepEqual(body.wgsExtent, [19, 47.4, 19.2, 47.6]);
  const rows = parseLiveRuns({
    runs: [
      {
        run_id: 6491049,
        network_id: 2,
        Number: 2781,
        LocalDomainCode: "S50",
        Domain_code: "9000",
        delay: "-00:00:24",
        f_ls_name: "Monor vá.",
        f_settle_name: "Monor",
        l_ls_name: "vá.",
        l_settle_name: "Budapest VI.",
        geomWgs: { type: "Point", coordinates: [19.161468937, 47.461208738] },
      },
      { run_id: 1, geomWgs: { coordinates: [0, 0] } },
    ],
  });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, "live:6491049");
  assert.equal(rows[0].ref, "S50");
  assert.equal(rows[0].mode, "suburban");
  assert.equal(rows[0].lat, 47.461208738);
  assert.equal(rows[0].lng, 19.161468937);
  assert.equal(rows[0].to, "Budapest VI.");
  assert.equal(rows[0].from, "Monor vá.");
  assert.deepEqual(parseLiveRuns({}), []);
});
