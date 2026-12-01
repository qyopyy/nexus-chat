import assert from "node:assert/strict";
import test from "node:test";
import { parseForecast, weatherPlaceFromSearch, weatherSharePath } from "./weatherForecast.ts";

test("a forecast keeps the reported temperatures and drops blank hours", () => {
  const place = { name: "Budapest", country: "Hungary", lat: 47.5, lng: 19.04 };
  const parsed = parseForecast({
    current: { temperature_2m: 3.26, weather_code: 3, is_day: 0, time: "2026-12-01T18:00" },
    hourly: { time: ["2026-12-01T18:00", "bad"], temperature_2m: [3.2, null], weather_code: [3, 0] },
    daily: { time: ["2026-12-01"], temperature_2m_max: [6.4], temperature_2m_min: [-1.2], weather_code: [61] },
  }, place);
  assert.equal(parsed?.now.tempC, 3.3);
  assert.equal(parsed?.hours.length, 1);
  assert.equal(parsed?.days[0]?.minC, -1);
  assert.equal(parseForecast({}, place), null);
});

test("a share link keeps the place and rejects a blank point", () => {
  const path = weatherSharePath({ name: "Budapest", country: "Hungary", lat: 47.4979, lng: 19.0402 });
  const back = weatherPlaceFromSearch(path.slice(path.indexOf("?")));
  assert.equal(back?.name, "Budapest");
  assert.equal(back?.country, "Hungary");
  assert.equal(back?.lat, 47.4979);
  assert.equal(weatherPlaceFromSearch("?lat=99&lng=0"), null);
});
