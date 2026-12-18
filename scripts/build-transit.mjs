// Builds the Nexus Map timetable from GTFS zips.  Usage: node scripts/build-transit.mjs out.json feedDir [feedDir ...]
// Each feedDir holds an unzipped GTFS feed (routes.txt, trips.txt, stop_times.txt, stops.txt, calendar*.txt, shapes.txt).
import { readFileSync, writeFileSync, existsSync, statSync } from "node:fs";
import { buildTimetable } from "../src/lib/transit/gtfsBuild.ts";

const [out, ...dirs] = process.argv.slice(2);
if (!out || !dirs.length) {
  console.error("usage: build-transit.mjs out.json feedDir...");
  process.exit(2);
}
const ymd = (d) => d.getUTCFullYear() * 10000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate();
const days = [0, 1, 2].map((n) => ymd(new Date(Date.now() + n * 864e5)));
const SHAPE_LIMIT = 32 * 1024 * 1024;
const rd = (dir, f) => (existsSync(`${dir}/${f}`) ? readFileSync(`${dir}/${f}`, "utf8") : undefined);
const shapesOf = (dir) => {
  const path = `${dir}/shapes.txt`;
  if (!existsSync(path)) return undefined;
  if (statSync(path).size > SHAPE_LIMIT) {
    console.log(dir, "shapes file is large; stops are kept and the line is drawn stop to stop");
    return undefined;
  }
  return readFileSync(path, "utf8");
};
let all = null;
for (const dir of dirs) {
  const t = buildTimetable({ routes: rd(dir, "routes.txt"), trips: rd(dir, "trips.txt"), stop_times: rd(dir, "stop_times.txt"), stops: rd(dir, "stops.txt"), calendar: rd(dir, "calendar.txt"), calendar_dates: rd(dir, "calendar_dates.txt"), shapes: shapesOf(dir), agency: rd(dir, "agency.txt") }, { days });
  const tag = dirs.length > 1 ? `${dirs.indexOf(dir)}_` : "";
  if (!all) {
    all = { ...t };
    if (tag) retag(all, tag);
  } else {
    retag(t, tag);
    Object.assign(all.stops, t.stops);
    Object.assign(all.routes, t.routes);
    Object.assign(all.services, t.services);
    Object.assign(all.shapes, t.shapes);
    all.trips.push(...t.trips);
  }
  console.log(dir, "trips:", t.trips.length, "stops:", Object.keys(t.stops).length);
}
function retag(t, p) {
  if (!p) return;
  const k = (o) => Object.fromEntries(Object.entries(o).map(([a, b]) => [p + a, b]));
  t.stops = k(t.stops); t.routes = k(t.routes); t.services = k(t.services); t.shapes = k(t.shapes);
  t.trips = t.trips.map((x) => ({ ...x, id: p + x.id, r: p + x.r, s: p + x.s, ...(x.shp ? { shp: p + x.shp } : {}), t: x.t.map((s) => [p + s[0], s[1], s[2]]) }));
}
const json = JSON.stringify(all);
writeFileSync(out, json);
console.log("wrote", out, (json.length / 1e6).toFixed(2), "MB,", all.trips.length, "trips");
if (!all.trips.length) process.exit(1);
