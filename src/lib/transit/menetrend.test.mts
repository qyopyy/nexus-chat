import test from "node:test";
import assert from "node:assert/strict";
import { bestPlace, clock, errorOf, isDay, isTime, parseJourneys, parsePlaces, routesBody, stationsBody } from "./menetrend.ts";

test("places are parsed and sanitised", () => {
  const p = parsePlaces({ results: [{ lsname: "Budapest-Keleti", ls_id: "1234", network_id: 1, settlement_name: "Budapest", type: "megallo" }, { lsname: "<b>x</b>", ls_id: 0 }, { lsname: "Győr", ls_id: 9, network_id: 2, type: "telepules" }, null] });
  assert.equal(p.length, 2);
  assert.deepEqual(p[0], { id: 1234, net: 1, name: "Budapest-Keleti", settlement: "Budapest", kind: "station" });
  assert.equal(p[1].kind, "settlement");
  assert.deepEqual(parsePlaces("nope"), []);
  assert.deepEqual(parsePlaces({ results: "x" }), []);
});

test("clock wraps past midnight", () => {
  assert.equal(clock(0), "00:00");
  assert.equal(clock(75), "01:15");
  assert.equal(clock(1440 + 30), "00:30");
  assert.equal(clock(-10), "23:50");
});

test("journeys are normalised, including overnight ones", () => {
  const hit = (legs: unknown[]) => ({ nativeData: legs });
  const j = parseJourneys({
    results: {
      talalatok: {
        "2": hit([{ DomainCompanyName: "MÁV", DepStationName: "A", ArrStationName: "B", DepartureTime: 1400, ArrivalTime: 30, Fare: 1000, Distance: 120400 }]),
        "1": hit([
          { DomainCompanyName: "MÁV-START", DepStationName: "Budapest-Keleti", ArrStationName: "Hatvan", DepartureTime: 480, ArrivalTime: 530, Fare: 1500, Distance: 60000 },
          { DomainCompanyName: "Volán", DepStationName: "Hatvan", ArrStationName: "Gyöngyös", DepartureTime: 545, ArrivalTime: 570, Fare: 500, Distance: 20000 },
        ]),
        "3": { nativeData: [] },
        "4": hit([{ DepartureTime: 0, ArrivalTime: 0 }]),
      },
    },
  });
  assert.equal(j.length, 2);
  assert.equal(j[0].dep, "08:00");
  assert.equal(j[0].arr, "09:30");
  assert.equal(j[0].minutes, 90);
  assert.equal(j[0].transfers, 1);
  assert.equal(j[0].fare, 2000);
  assert.equal(j[0].legs[0].km, 60);
  assert.equal(j[1].arr, "00:30");
  assert.equal(j[1].minutes, 70);
  assert.equal(j[1].nextDay, true);
  assert.deepEqual(parseJourneys(null), []);
  assert.deepEqual(parseJourneys({ results: {} }), []);
});

test("request bodies carry what the timetable expects", () => {
  assert.equal(stationsBody("Keleti").func, "getStationOrAddrByText");
  const a = { id: 1, net: 1, name: "A", settlement: "", kind: "station" as const };
  const b = { id: 2, net: 2, name: "B", settlement: "", kind: "station" as const };
  const body = routesBody(a, b, { date: "2026-12-01", hh: 7, mm: 5 });
  assert.equal(body.func, "getRoutes");
  assert.equal(body.params.hour, "07");
  assert.equal(body.params.min, "05");
  assert.deepEqual(body.params.networks, [1, 2]);
  assert.deepEqual(body.params.searchInput, { from: { ls_id: 1 }, to: { ls_id: 2 }, through: null });
});

test("errors, best match, inputs", () => {
  assert.equal(errorOf({ status: "error", errMsg: "Nincs találat" }), "Nincs találat");
  assert.equal(errorOf({ status: "success" }), null);
  const ps = [
    { id: 1, net: 1, name: "Győr autóbusz-állomás", settlement: "", kind: "station" as const },
    { id: 2, net: 1, name: "Győr", settlement: "", kind: "settlement" as const },
    { id: 3, net: 1, name: "Győr", settlement: "", kind: "station" as const },
  ];
  assert.equal(bestPlace(ps, "győr")?.id, 3);
  assert.equal(bestPlace([], "x"), null);
  assert.ok(isDay("2026-12-01") && !isDay("2026-13-40") && !isDay("x"));
  assert.ok(isTime("07:05") && !isTime("7:5") && !isTime("24:00"));
});
