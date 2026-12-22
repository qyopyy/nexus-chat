import { test } from "node:test";
import assert from "node:assert/strict";
import {
  boardGapNotice,
  cleanCommute,
  cleanTripSettings,
  countdownLabel,
  distLabel,
  etaShareText,
  farePerKm,
  journeyBadges,
  journeyCo2Grams,
  journeyIcs,
  journeyRailKm,
  journeyWalkMinutes,
  liveMinutes,
  nextCommuteAt,
  scaleWalkMinutes,
  sortJourneys,
} from "./wumpJourney.ts";
import type { Journey } from "./transit/menetrend.ts";
import type { BoardRow } from "./transit/menetrend.ts";

test("wumpJourney helpers", () => {
  const leg = (over: Partial<Journey["legs"][0]>): Journey["legs"][0] => ({
    company: "MÁV", from: "A", to: "B", dep: "08:00", arr: "09:00", km: 50, fare: 1000, line: "S50", walk: false, minutes: 60, ...over,
  });
  const journey = (over: Partial<Journey>): Journey => ({
    dep: "08:00", arr: "09:00", minutes: 60, transfers: 0, fare: 1000, legs: [leg({})], nextDay: false, ...over,
  });

  const slow = journey({ minutes: 90, fare: 500, dep: "08:00", arr: "09:30" });
  const fast = journey({ minutes: 45, fare: 1500, dep: "08:10", arr: "08:55" });
  const walky = journey({ minutes: 70, transfers: 1, legs: [leg({ walk: true, km: 2, minutes: 25, company: "" }), leg({})] });

  // sorting
  assert.equal(sortJourneys([slow, fast], "fastest")[0], fast);
  assert.equal(sortJourneys([slow, fast], "cheapest")[0], slow);
  assert.equal(sortJourneys([walky, fast], "changes")[0], fast);
  assert.equal(sortJourneys([walky, fast], "walking")[0], fast);
  assert.equal(sortJourneys([slow, fast], "arrival")[0], fast);

  // badges
  const badges = journeyBadges([slow, fast, walky]);
  assert.equal(badges.get(fast)?.fastest, true);
  assert.equal(badges.get(slow)?.cheapest, true);
  assert.equal(badges.get(fast)?.fewestChanges, true);

  // analytics
  assert.equal(journeyWalkMinutes(walky), 25);
  assert.equal(journeyRailKm(fast), 50);
  assert.ok(journeyCo2Grams(fast, 50) < journeyCo2Grams(journey({ legs: [leg({ company: "Volánbusz" })] }), 0));
  assert.equal(farePerKm(fast), 30);
  assert.equal(farePerKm(journey({ fare: 0 })), null);

  // ics + share + speech text
  const ics = journeyIcs(fast, "2026-12-24", "A → B");
  assert.ok(ics.includes("BEGIN:VEVENT") && ics.includes("DTSTART:") && ics.includes("SUMMARY:A → B"));
  const eta = etaShareText(fast, "A", "B", new Date(2026, 11, 22, 10, 5));
  assert.ok(eta.includes("live at 10:05") && eta.includes("08:10 → 08:55"));

  // board helpers
  const row = (at: string, minutes: number): BoardRow => ({ line: "7", destination: "X", at, minutes, lastAt: null, operator: "", mode: "bus" });
  assert.equal(liveMinutes(row("10:00", 12), 0, 5 * 60_000), 7);
  assert.ok(boardGapNotice([row("08:00", 5), row("08:10", 15), row("09:30", 95)])?.includes("80 min"));
  assert.equal(boardGapNotice([row("08:00", 5), row("08:10", 15)]), null);
  assert.equal(countdownLabel(125), "2 min 05 s");
  assert.equal(countdownLabel(-3), "due now");

  // settings + commute
  assert.equal(cleanTripSettings({ walkSpeed: "fast", maxWalkMin: 99 }).maxWalkMin, 0);
  assert.equal(cleanTripSettings(null).walkSpeed, "standard");
  assert.equal(scaleWalkMinutes(10, "slow"), 14);
  assert.equal(distLabel(10, "mi"), "6.2 mi");
  const commute = cleanCommute({ fromName: "A", toName: "B", days: [1, 3, 3, 9], time: "07:30" });
  assert.deepEqual(commute?.days, [1, 3]);
  const monday = new Date(2026, 11, 21, 6, 0); // a Monday
  assert.equal(nextCommuteAt(commute!, monday).getDay(), 1);
  assert.equal(cleanCommute({ fromName: "", toName: "B", days: [1] }), null);


});
