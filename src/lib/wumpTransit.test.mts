import { test } from "node:test";
import assert from "node:assert/strict";
import {
  addRecentRoute,
  boardGroupOf,
  cleanFavStops,
  cleanRecents,
  favStopFromStop,
  groupBoardRows,
  isFavStop,
  journeyMatchesFilter,
  journeyModes,
  nextBoardRow,
  recentRouteId,
  toggleFavStop,
  type BoardRow,
  type FavStop,
} from "./wumpTransit.ts";
import type { Journey } from "./transit/menetrend.ts";
import type { StopDTO } from "./transit/osm.ts";

const row = (patch: Partial<BoardRow>): BoardRow => ({
  line: "7",
  destination: "Újpalota",
  at: "12:00",
  minutes: 5,
  lastAt: null,
  operator: "BKK",
  mode: "bus",
  ...patch,
});

test("board groups split rail from road and sort soonest first", () => {
  const rows = [
    row({ line: "7", mode: "bus", minutes: 9, at: "12:09" }),
    row({ line: "IC 545", mode: "train", minutes: 3, at: "12:03", destination: "Győr" }),
    row({ line: "4", mode: "tram", minutes: 1, at: "12:01", destination: "Széll Kálmán tér" }),
    row({ line: "D11", mode: "ferry", minutes: 20, at: "12:20", destination: "Kossuth tér" }),
  ];
  const groups = groupBoardRows(rows);
  assert.deepEqual(groups.map((g) => g.id), ["rail", "road", "water"]);
  assert.deepEqual(groups[0].rows.map((r) => r.line), ["4", "IC 545"]);
  assert.equal(nextBoardRow(rows)?.line, "4");
  assert.equal(nextBoardRow([]), null);
  assert.equal(boardGroupOf("hev"), "rail");
  assert.equal(boardGroupOf("trolley"), "road");
  assert.equal(boardGroupOf("ferry"), "water");
});

test("journey modes and filters read the legs, ignoring walks", () => {
  const railJourney: Journey = {
    dep: "10:00",
    arr: "11:30",
    minutes: 90,
    transfers: 0,
    fare: 0,
    nextDay: false,
    legs: [
      { company: "", from: "A", to: "B", dep: "10:00", arr: "10:05", km: 0, fare: 0, line: "", walk: true, minutes: 5 },
      { company: "MÁV", from: "B", to: "C", dep: "10:05", arr: "11:30", km: 80, fare: 0, line: "IC 545", walk: false, minutes: 85 },
    ],
  };
  const busJourney: Journey = {
    ...railJourney,
    transfers: 1,
    legs: [{ company: "Volán", from: "A", to: "C", dep: "10:00", arr: "11:30", km: 80, fare: 0, line: "2265", walk: false, minutes: 90 }],
  };
  assert.deepEqual(journeyModes(railJourney), { rail: true, bus: false });
  assert.deepEqual(journeyModes(busJourney), { rail: false, bus: true });
  assert.equal(journeyMatchesFilter(railJourney, "rail"), true);
  assert.equal(journeyMatchesFilter(railJourney, "bus"), false);
  assert.equal(journeyMatchesFilter(railJourney, "direct"), true);
  assert.equal(journeyMatchesFilter(busJourney, "direct"), false);
  assert.equal(journeyMatchesFilter(busJourney, "all"), true);
});

test("favourite stops clean, toggle and cap", () => {
  const stop: StopDTO = { id: "node/1", name: "Keleti pályaudvar", mode: "train", lat: 47.5006, lng: 19.0838, refs: ["IC"], operator: "MÁV" };
  const fav = favStopFromStop(stop);
  let list: FavStop[] = toggleFavStop([], fav);
  assert.equal(list.length, 1);
  assert.ok(isFavStop(list, "node/1"));
  list = toggleFavStop(list, fav);
  assert.equal(list.length, 0);

  const cleaned = cleanFavStops([
    fav,
    { name: "Broken", lat: "x", lng: 19 },
    { name: "No coords" },
    { ...fav, id: "node/2", name: "Déli pályaudvar" },
    fav, // duplicate id dropped
  ]);
  assert.deepEqual(cleaned.map((s) => s.id), ["node/1", "node/2"]);
  assert.equal(cleanFavStops("nope").length, 0);
});

test("recent routes dedupe, float to top and cap", () => {
  let list = addRecentRoute([], "Keleti", "Győr", 100);
  list = addRecentRoute(list, "Déli", "Pécs", 200);
  list = addRecentRoute(list, "keleti", "GYŐR", 300);
  assert.equal(list.length, 2);
  assert.equal(list[0].id, recentRouteId("Keleti", "Győr"));
  assert.equal(list[0].at, 300);
  assert.equal(addRecentRoute(list, "Same", "same", 400), list); // from == to ignored
  const cleaned = cleanRecents([{ from: "A", to: "B" }, { from: "", to: "B" }, null, { from: "A", to: "B", at: 5 }]);
  assert.equal(cleaned.length, 1);
});
