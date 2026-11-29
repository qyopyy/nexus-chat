import test from "node:test";
import assert from "node:assert/strict";
import { buildTimetable, parseCsv, parseTime, serviceDays, simplify } from "./gtfsBuild.ts";
import { budapestClock, departures, positionAt, prevYmd, running, fmtSecs, type Timetable } from "./timetable.ts";
import { classifyLine, modeFromGtfs, sameRef, cleanRef } from "./types.ts";
import { decodeFeed } from "./gtfsRt.ts";
import { cleanFavs, dueAlerts, makeFav } from "./favs.ts";

const files = {
  agency: "agency_id,agency_name\nMAV,MÁV-START\n",
  routes: 'route_id,agency_id,route_short_name,route_long_name,route_type\nr1,MAV,IC 540,"Budapest, Keleti – Szeged",102\nr2,MAV,H5,Batthyány tér – Szentendre,109\nr3,MAV,133E,,3\nr4,MAV,M2,,1\n',
  trips: "route_id,service_id,trip_id,trip_headsign,shape_id\nr1,wk,t1,Szeged,s1\nr2,wk,t2,Szentendre,\nr3,we,t3,Kelenföld,\n",
  stops: 'stop_id,stop_name,stop_lat,stop_lon\nA,"Budapest, Keleti",47.5,19.08\nB,Kecskemét,46.9,19.69\nC,Szeged,46.25,20.14\nD,Bat,47.5,19.04\nE,Szent,47.67,19.07\n',
  stop_times: "trip_id,arrival_time,departure_time,stop_id,stop_sequence\nt1,10:00:00,10:00:00,A,1\nt1,,,B,2\nt1,12:00:00,12:05:00,C,3\nt2,25:10:00,25:10:00,D,1\nt2,25:50:00,25:50:00,E,2\nt3,08:00:00,08:00:00,A,1\nt3,08:30:00,08:30:00,B,2\n",
  calendar: "service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\nwk,1,1,1,1,1,0,0,20260101,20261231\nwe,0,0,0,0,0,1,1,20260101,20261231\n",
  calendar_dates: "service_id,date,exception_type\nwk,20261201,2\nwe,20261202,1\n",
  shapes: "shape_id,shape_pt_lat,shape_pt_lon,shape_pt_sequence\ns1,47.5,19.08,1\ns1,47.2,19.4,2\ns1,46.9,19.69,3\ns1,46.9001,19.69,4\ns1,46.25,20.14,5\n",
};
// Mon 30 Nov, Tue 1 Dec (wk removed), Wed 2 Dec (we added), Sun 29 Nov
const days = [20261129, 20261130, 20261201, 20261202];

test("csv: quotes, BOM, CRLF", () => {
  const r = parseCsv('﻿a,b\r\n"x, y","say ""hi"""\r\n1,2');
  assert.deepEqual(r, [{ a: "x, y", b: 'say "hi"' }, { a: "1", b: "2" }]);
  assert.equal(parseTime("25:10:05"), 25 * 3600 + 600 + 5);
  assert.equal(parseTime("garbage"), null);
});
test("service days honour weekdays and exceptions", () => {
  const m = serviceDays(parseCsv(files.calendar), parseCsv(files.calendar_dates), days);
  assert.deepEqual(m.get("wk"), [20261130, 20261202 === 0 ? 0 : 20261202].filter((d) => d !== 20261201));
  assert.deepEqual(m.get("we"), [20261129, 20261202]);
});
test("build: modes, interpolated times, shapes, trimmed", () => {
  const t = buildTimetable(files, { days, now: "x" });
  assert.equal(Object.keys(t.routes).length, 3); // metro route has no trips
  assert.equal(t.routes.r1.m, "train");
  assert.equal(t.routes.r2.m, "hev");
  assert.equal(t.routes.r3.m, "bus");
  const t1 = t.trips.find((x) => x.id === "t1")!;
  assert.equal(t1.t.length, 3);
  assert.equal(t1.t[1][1], 11 * 3600); // blank time in the middle is halfway
  assert.ok(t.shapes.s1.length >= 3 && t.shapes.s1.length < 5); // the 10 cm wiggle is simplified away
  assert.ok(t.stops.A && !t.stops.Z);
  const onlyTrains = buildTimetable(files, { days, modes: ["train"] });
  assert.equal(onlyTrains.trips.length, 1);
});
test("line types", () => {
  assert.equal(classifyLine("IC 540", "train"), "intercity");
  assert.equal(classifyLine("", "train", { name: "InterRégió Budapest–Pécs" }), "interregio");
  assert.equal(classifyLine("Z50", "train"), "regional");
  assert.equal(classifyLine("S60", "train"), "suburban");
  assert.equal(classifyLine("H7", "suburban"), "hev");
  assert.equal(classifyLine("M3", "metro"), "metro");
  assert.equal(classifyLine("914", "bus"), "bus-night");
  assert.equal(classifyLine("133E", "bus"), "bus-express");
  assert.equal(classifyLine("9", "bus"), "bus-day");
  assert.equal(classifyLine("D11", null), "ferry");
  assert.equal(classifyLine("1234", "bus", { operator: "Volánbusz" }), "bus-regional");
  assert.equal(modeFromGtfs(109, "S10"), "suburban");
  assert.equal(modeFromGtfs(109, "H6"), "hev");
  assert.equal(modeFromGtfs(102, "IC 1"), "train");
  assert.equal(modeFromGtfs(11, "76"), "trolley");
  assert.ok(sameRef("ic 540", "IC540") && !sameRef("", "") && sameRef("133e", "133E"));
  assert.equal(cleanRef(' <b>9</b> '), "b9/b");
});
test("clock: Budapest time, midnight wrap", () => {
  const winter = Date.UTC(2026, 10, 29, 23, 30); // 00:30 on the 30th in Budapest (CET)
  assert.deepEqual(budapestClock(winter), { ymd: 20261130, secs: 1800 });
  const summer = Date.UTC(2026, 6, 1, 22, 0); // CEST = UTC+2 → 00:00 on 2 July
  assert.deepEqual(budapestClock(summer), { ymd: 20260702, secs: 0 });
  assert.equal(prevYmd(20260301), 20260228);
  assert.equal(prevYmd(20260101), 20251231);
  assert.equal(fmtSecs(25 * 3600 + 600), "01:10");
});
const tt = buildTimetable(files, { days, now: "x" }) as unknown as Timetable;
test("position: before, stopped, moving along the shape, after", () => {
  const t1 = tt.trips.find((x) => x.id === "t1")!;
  assert.equal(positionAt(tt, t1, 9 * 3600).phase, "before");
  const st = positionAt(tt, t1, 10 * 3600);
  assert.equal(st.phase, "stopped");
  assert.equal(st.stopId, "A");
  const mid = positionAt(tt, t1, 10.5 * 3600);
  assert.equal(mid.phase, "moving");
  assert.ok(mid.lat < 47.5 && mid.lat > 46.9, String(mid.lat));
  assert.ok(mid.heading > 90 && mid.heading < 180, String(mid.heading)); // heading south-east
  const dwell = positionAt(tt, t1, 12 * 3600 + 60);
  assert.equal(dwell.phase, "stopped");
  assert.equal(positionAt(tt, t1, 13 * 3600).phase, "after");
  assert.equal(positionAt(tt, t1, 12 * 3600 + 301).phase, "after");
  // a 10 minute delay moves the train later
  assert.equal(positionAt(tt, t1, 10 * 3600 + 300, 600).phase, "before");
});
test("running: includes about-to-start, handles trips past midnight, respects service days and modes", () => {
  const at = (h: number, m = 0, day = 30) => (day >= 100 ? Date.UTC(2026, 11, day - 100, h - 1, m) : Date.UTC(2026, 10, day, h - 1, m)); // CET; day 101 = 1 Dec
  const noon = running(tt, at(10, 30));
  assert.deepEqual(noon.map((r) => r.trip.id), ["t1"]);
  assert.equal(running(tt, at(9, 55), { leadSecs: 600 }).length, 1);
  assert.equal(running(tt, at(9, 55)).length, 0);
  // t2 runs 01:10–01:50 on the day after its service day (wk on the 30th → 1 Dec 01:30)
  const night = running(tt, at(1, 30, 101));
  assert.deepEqual(night.map((r) => r.trip.id), ["t2"]);
  assert.equal(night[0].ymd, 20261130);
  // 1 Dec: wk service is removed
  assert.equal(running(tt, at(10, 30, 101)).length, 0);
  // weekend bus on Sunday
  assert.equal(running(tt, at(8, 10, 29)).filter((r) => r.trip.id === "t3").length, 1);
  assert.equal(running(tt, at(10, 30), { modes: new Set(["bus"]) }).length, 0);
  // delay from realtime keeps a late train "running"
  assert.equal(running(tt, at(12, 10), { delays: new Map([["t1", 900]]) }).length, 1);
});
test("departures + favourite alerts", () => {
  const at = (h: number, m = 0) => Date.UTC(2026, 10, 30, h - 1, m);
  const d = departures(tt, at(9, 50), (ref) => sameRef(ref, "IC 540"), null);
  assert.equal(d.length, 1);
  assert.equal(Math.round(d[0].inSecs / 60), 10);
  const fav = makeFav("intercity", "ic 540", "", 10)!;
  const a = dueAlerts([fav], tt, at(9, 52));
  assert.equal(a.length, 1);
  assert.match(a[0].body, /Starts from Budapest, Keleti at 10:00 \(in 8 min\)/);
  assert.equal(dueAlerts([fav], tt, at(9, 30)).length, 0); // not yet
  assert.equal(dueAlerts([{ ...fav, on: false }], tt, at(9, 52)).length, 0);
  const stopFav = makeFav("intercity", "IC 540", "Szeged", 15)!;
  const b = dueAlerts([stopFav], tt, at(11, 50));
  assert.equal(b.length, 1);
  assert.match(b[0].body, /Reaches Szeged at 12:05|Reaches Szeged at 12:00/);
  assert.equal(dueAlerts([fav], null, at(9, 52)).length, 0);
  assert.equal(cleanFavs([{ kind: "bus-day", ref: "9" }, { kind: "bogus", ref: "x" }, { kind: "bus-day", ref: "9" }]).length, 1);
});
test("simplify keeps corners", () => {
  const s = simplify([[0, 0], [0, 0.001], [0, 0.002], [0.001, 0.002]] as [number, number][], 5);
  assert.deepEqual(s, [[0, 0], [0, 0.002], [0.001, 0.002]]);
});

// ---- GTFS-RT: tiny protobuf writer
const v = (n: number) => { const o: number[] = []; let x = n; do { let b = x % 128; x = Math.floor(x / 128); if (x) b |= 128; o.push(b); } while (x); return o; };
const tag = (n: number, w: number) => v(n * 8 + w);
const ld = (n: number, b: number[]) => [...tag(n, 2), ...v(b.length), ...b];
const s = (n: number, t: string) => ld(n, [...new TextEncoder().encode(t)]);
const f32 = (n: number, x: number) => { const b = new Uint8Array(4); new DataView(b.buffer).setFloat32(0, x, true); return [...tag(n, 5), ...b]; };
const iv = (n: number, x: number) => [...tag(n, 0), ...v(x)];
const neg = (n: number, x: number) => { const o = [...tag(n, 0)]; let b = BigInt.asUintN(64, BigInt(x)); do { let k = Number(b & 127n); b >>= 7n; if (b) k |= 128; o.push(k); } while (b); return o; };
test("realtime feed: vehicle position and delays (incl. negative)", () => {
  const veh = ld(4, [...ld(1, [...s(1, "t1"), ...s(5, "r1")]), ...ld(2, [...f32(1, 47.25), ...f32(2, 19.5), ...f32(3, 90)]), ...iv(5, 1700000000), ...ld(8, [...s(1, "V1"), ...s(2, "IC 540")])]);
  const e1 = ld(2, [...s(1, "e1"), ...veh]);
  const upd = ld(3, [...ld(1, s(1, "t1")), ...ld(2, [...ld(2, neg(1, -90))]), ...iv(5, 180)]);
  const upd2 = ld(3, [...ld(1, s(1, "t9")), ...ld(2, [...iv(1, 1), ...ld(3, neg(1, -60))])]);
  const feed = new Uint8Array([...ld(1, [...s(1, "2.0"), ...iv(3, 1700000001)]), ...e1, ...ld(2, [...s(1, "e2"), ...upd]), ...ld(2, [...s(1, "e3"), ...upd2])]);
  const r = decodeFeed(feed);
  assert.equal(r.ts, 1700000001);
  assert.equal(r.vehicles.length, 1);
  assert.equal(r.vehicles[0].tripId, "t1");
  assert.equal(r.vehicles[0].label, "IC 540");
  assert.ok(Math.abs(r.vehicles[0].lat - 47.25) < 1e-4 && r.vehicles[0].bearing === 90);
  assert.deepEqual(r.delays.map((d) => [d.tripId, d.delay]), [["t1", 180], ["t9", -60]]);
  assert.throws(() => decodeFeed(new Uint8Array([0x12, 0x40, 1, 2])));
});
import { stopMode } from "./osm.ts";
test("OSM stop modes", () => {
  assert.equal(stopMode({ railway: "station" }), "train");
  assert.equal(stopMode({ railway: "halt" }), "train");
  assert.equal(stopMode({ railway: "station", station: "light_rail" }), "hev");
  assert.equal(stopMode({ railway: "station", network: "HÉV" }), "hev");
  assert.equal(stopMode({ railway: "station", station: "subway" }), "metro");
  assert.equal(stopMode({ railway: "tram_stop" }), "tram");
  assert.equal(stopMode({ highway: "bus_stop" }), "bus");
  assert.equal(stopMode({ highway: "bus_stop", trolleybus: "yes" }), "trolley");
  assert.equal(stopMode({ amenity: "bus_station" }), "bus");
  assert.equal(stopMode({ amenity: "ferry_terminal" }), "ferry");
  assert.equal(stopMode({ amenity: "cafe" }), null);
});
