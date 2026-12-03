import test from "node:test";
import assert from "node:assert/strict";
import { bestPlace, boardBody, clock, errorOf, isDay, isTime, parseBoard, parseJourneys, parseNearbyStops, parsePlaces, pickStop, routesBody, stationsBody, walkMinutes } from "./menetrend.ts";
import { timetableBoard, type Timetable } from "./timetable.ts";

test("places are parsed and sanitised", () => {
  const p = parsePlaces({ results: [{ lsname: "Budapest-Keleti", ls_id: "1234", network_id: 1, settlement_name: "Budapest", type: "megallo" }, { lsname: "<b>x</b>", ls_id: 0 }, { lsname: "Győr", ls_id: 9, network_id: 2, type: "telepules" }, null] });
  assert.equal(p.length, 2);
  assert.deepEqual(p[0], { id: 1234, net: 1, name: "Budapest-Keleti", settlement: "Budapest", kind: "station", settlementId: 0 });
  assert.equal(p[1].kind, "settlement");
  const prefix = parsePlaces({ results: [{ lsname: "Szigethalom", ls_id: 0, settlement_id: 1327, type: "SITE_TYPE" }, { lsname: "Szigethalom, autóbusz-állomás", ls_id: "18563", network_id: 1, settlement_name: "Szigethalom", type: "LS_TYPE" }] });
  assert.equal(prefix[0].kind, "settlement");
  assert.equal(prefix[0].id, 1327);
  assert.equal(prefix[1].name, "Szigethalom, autóbusz-állomás");
  assert.equal(prefix[0].settlementId, 1327);
  assert.equal(bestPlace(prefix, "Szig")?.name, "Szigethalom, autóbusz-állomás");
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
  assert.equal(body.params.honnan_ls_id, 1);
  assert.equal(body.params.hova_ls_id, 2);
  const town = { id: 9, net: 0, name: "Győr", settlement: "Győr", kind: "settlement" as const, settlementId: 9 };
  const stop = { id: 18569, net: 1, name: "Szigethalom, autóbusz-forduló", settlement: "Szigethalom", kind: "station" as const, settlementId: 1327 };
  const trip = routesBody(town, stop, { date: "2026-12-03", hh: 8, mm: 40 });
  assert.equal(trip.params.honnan_ls_id, 0);
  assert.equal(trip.params.honnan_settlement_id, 9);
  assert.equal(trip.params.hova_ls_id, 18569);
  assert.equal(trip.params.hova_settlement_id, 1327);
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

test("a stop pin picks the matching station and the board reads like a departure list", () => {
  const stops = parseNearbyStops({
    results: {
      ls: [
        { ls_id: 1, network_id: 1, lsname: "Szigetszentmiklós, városháza", settlement_name: "Szigetszentmiklós", gpsy: 47.345, gpsx: 19.04 },
        { ls_id: 2, network_id: 13, lsname: "Szigetszentmiklós-Gyártelep", settlement_name: "Szigetszentmiklós", gpsy: 47.346, gpsx: 19.041 },
        { ls_id: 0, lsname: "nope" },
      ],
    },
  });
  assert.equal(stops.length, 2);
  const picked = pickStop(stops, { name: "Szigetszentmiklós-Gyártelep", lat: 47.3451, lng: 19.0401, mode: "train" });
  assert.equal(picked?.id, 2);
  assert.equal(pickStop(stops, { name: "nowhere special", lat: 48, lng: 20, mode: "bus" }), null);
  const body = boardBody(picked!, { date: "2026-11-30", hh: 22, mm: 0 }, 180, 30);
  assert.equal(body.func, "getTimeTableC");
  assert.equal(body.params.honnan_ls_id, 2);
  assert.equal(body.params.hour, "22");
  const leg = (time: number, dest: string) => ({ StartStation: 2, StartStationName: "Szigetszentmiklós-Gyártelep", ArrStationName: dest, StartTime: time, ShortName: "H6", Number: "H47462_3", TransportMode: "vehicles.localTrain", OwnerName: "MÁV-HÉV", NetworkId: 13 });
  const { rows, truncated } = parseBoard({
    results: {
      talalatok: {
        "2": { nativeData: [leg(22 * 60 + 45, "Dunaharaszti külső vá.")] },
        "1": { nativeData: [leg(22 * 60 + 15, "Dunaharaszti külső vá.")] },
        "3": { nativeData: [leg(22 * 60 + 14, "Ráckeve vá.")] },
        "4": { nativeData: [leg(21 * 60, "Ráckeve vá.")] },
      },
    },
  }, 22 * 60, 2, 30);
  assert.equal(truncated, false);
  assert.deepEqual(rows.map((r) => [r.destination, r.at, r.minutes, r.lastAt, r.line, r.mode]), [
    ["Ráckeve", "22:14", 14, null, "H6", "hev"],
    ["Dunaharaszti külső", "22:15", 15, "22:45", "H6", "hev"],
    ["Dunaharaszti külső", "22:45", 45, null, "H6", "hev"],
  ]);
  assert.equal(walkMinutes(47.35, 19.04, 47.35, 19.04), null);
  assert.equal(walkMinutes(47.35, 19.04, 47.357, 19.04), 10);
});

test("the saved timetable can fill a board when the website does not answer", () => {
  const tt: Timetable = {
    v: 1,
    built: "x",
    days: [20261130],
    stops: { A: ["Budapest, Keleti", 47.5, 19.08], C: ["Szeged", 46.25, 20.14] },
    routes: { r1: { n: "IC 540", m: "train", op: "MÁV" } },
    services: { wk: [20261130] },
    shapes: {},
    trips: [
      { id: "t1", r: "r1", s: "wk", h: "Szeged", t: [["A", 10 * 3600, 10 * 3600], ["C", 12 * 3600, 12 * 3600]] },
      { id: "t2", r: "r1", s: "wk", h: "Szeged", t: [["A", 11 * 3600, 11 * 3600], ["C", 13 * 3600, 13 * 3600]] },
    ],
  };
  const at = Date.UTC(2026, 10, 30, 8, 0); // 09:00 in Budapest
  const rows = timetableBoard(tt, at, "Budapest, Keleti");
  assert.deepEqual(rows.map((r) => [r.line, r.destination, r.at, r.minutes, r.lastAt, r.operator]), [
    ["IC 540", "Szeged", "10:00", 60, "11:00", "MÁV"],
    ["IC 540", "Szeged", "11:00", 120, null, "MÁV"],
  ]);
  assert.equal(timetableBoard(tt, Date.UTC(2026, 10, 30, 12, 0), "Budapest, Keleti").length, 0);
});
