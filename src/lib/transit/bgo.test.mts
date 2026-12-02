import test from "node:test";
import assert from "node:assert/strict";
import { chipColor, cleanPasses, cleanStops, delaysByLine, hourMin, journeyChips, mavAlerts, passState } from "./bgo.ts";
import { parseJourneys } from "./menetrend.ts";

test("a ride keeps its line number and a walk stays a walk", () => {
  const j = parseJourneys({
    results: {
      talalatok: {
        "1": {
          nativeData: [
            { DomainCompanyName: "Gyalog", TransportMode: "walk", DepStationName: "Here", ArrStationName: "Stop", DepartureTime: 900, ArrivalTime: 908, Fare: 0, Distance: 600 },
            { DomainCompanyName: "Volán", ShortName: "668", DepStationName: "Stop", ArrStationName: "Szigethalom", DepartureTime: 910, ArrivalTime: 940, Fare: 450, Distance: 8000 },
          ],
        },
      },
    },
  });
  assert.equal(j.length, 1);
  assert.equal(j[0].legs[0].walk, true);
  assert.equal(j[0].legs[0].minutes, 8);
  assert.equal(j[0].legs[1].line, "668");
  assert.equal(j[0].legs[1].walk, false);
  const chips = journeyChips(j[0]);
  assert.equal(chips[0].walk, true);
  assert.equal(chips[1].label, "668");
  assert.equal(chipColor("668", false), "#f5a524");
  assert.equal(chipColor("IC 540", false), "#1565c0");
});

test("live MÁV delays keep the worst minutes for each line", () => {
  const map = delaysByLine([
    { ref: "668", delay: 2, live: true, mode: "bus", headsign: "A", from: null, to: null },
    { ref: "668", delay: 5, live: true, mode: "bus", headsign: "B", from: null, to: null },
    { ref: "S50", delay: 0, live: true, mode: "suburban", headsign: null, from: null, to: null },
    { ref: "IC 72", delay: 11, live: false, mode: "train", headsign: null, from: null, to: null },
  ]);
  assert.equal(map["668"], 5);
  assert.equal(map.S50, undefined);
  const late = mavAlerts([
    { ref: "S50", delay: 4, live: true, mode: "suburban", headsign: "Budapest", from: "A", to: "B" },
    { ref: "133E", delay: 9, live: true, mode: "bus", headsign: null, from: null, to: null },
    { ref: "IC 12", delay: 8, live: true, mode: "train", headsign: "Szeged", from: "Keleti", to: "Szeged" },
  ]);
  assert.deepEqual(late.map((v) => v.ref), ["IC 12", "S50"]);
});

test("passes and favourite stops stay tidy", () => {
  assert.equal(hourMin(64).h, 1);
  assert.equal(hourMin(64).m, 4);
  assert.equal(passState("2026-12-03", "2026-12-02", false), "soon");
  assert.equal(passState("2026-12-20", "2026-12-02", false), "valid");
  assert.equal(passState("2026-12-01", "2026-12-02", false), "expired");
  assert.equal(passState("2026-12-20", "2026-12-02", true), "expired");
  const passes = cleanPasses([{ name: "  Pest county pass  ", until: "2026-12-03", used: false }, { name: "", until: "2026-12-03" }, { name: "<b>x</b>", until: "nope" }]);
  assert.equal(passes.length, 1);
  assert.equal(passes[0].name, "Pest county pass");
  const stops = cleanStops([{ name: "Szigethalom, autóbusz-forduló" }, { name: "Szigethalom, autóbusz-forduló" }, { name: "  " }]);
  assert.equal(stops.length, 1);
});
