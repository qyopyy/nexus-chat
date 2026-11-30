import test from "node:test";
import assert from "node:assert/strict";
import {
  PACK35,
  NOT_FIND_MY,
  SHARE_HOUR_CHOICES,
  sortPhones,
  batteryTrend,
  batteryReport,
  phonesBelow,
  sparkPoints,
  unplugDue,
  listenHoursLeft,
  clampShareHours,
  shareActive,
  placeSentence,
  tagFreshness,
  separatedBuds,
  minutesUntil,
  readingMinutes,
  duplicateTitles,
  countLive,
  expiringWithin,
  queueMinutes,
  countLinks,
  lastCallText,
  chargePace,
  lowestPhone,
  placeSource,
  viewerSeesPlace,
  batteryDelta,
  formatPct,
  groupByKind,
  staleIds,
  packLines,
} from "./pack35.ts";

const now = Date.parse("2026-11-30T18:00:00Z");
const phones = [
  { id: "a", label: "Desk", battery: 80, charging: false, lastSeen: "2026-11-30T17:50:00Z" },
  { id: "b", label: "Pocket", battery: 12, charging: false, lastSeen: "2026-11-30T17:58:00Z" },
];

test("the pack names 35 checks and refuses Find My", () => {
  assert.equal(PACK35.length, 35);
  assert.equal(new Set(PACK35.map((row) => row.n)).size, 35);
  assert.match(NOT_FIND_MY, /does not use Apple Find My/);
  assert.deepEqual(SHARE_HOUR_CHOICES, [1, 4, 8, 24, 72]);
});

test("phones, battery, and shares", () => {
  assert.equal(sortPhones(phones)[0].label, "Pocket");
  assert.equal(batteryTrend(40, 50), "up");
  assert.equal(batteryTrend(50, 40), "down");
  assert.match(batteryReport(phones), /Pocket: 12%/);
  assert.equal(phonesBelow(phones, 20).length, 1);
  assert.ok(sparkPoints([10, 20, 15]).startsWith("M"));
  assert.equal(unplugDue(90, true, 80), true);
  assert.equal(listenHoursLeft(6, 50, 80), 3);
  assert.equal(clampShareHours(0), 1);
  assert.equal(clampShareHours(100), 72);
  assert.equal(shareActive("2026-11-30T19:00:00Z", false, now), true);
  assert.equal(shareActive("2026-11-30T19:00:00Z", true, now), false);
  assert.equal(viewerSeesPlace(false, true), false);
  assert.match(placeSentence("Keys", "Home", "5 min ago"), /Keys was last at Home/);
  assert.equal(tagFreshness("2026-11-20T00:00:00Z", now), "stale");
  assert.equal(separatedBuds(10, 80), true);
  assert.equal(placeSource(true, true), "phone");
  assert.equal(formatPct(140), "100%");
  assert.equal(batteryDelta(40, 55), 15);
  assert.equal(chargePace([{ t: now - 3_600_000, pct: 20, charging: true }, { t: now, pct: 40, charging: true }]), 20);
  assert.equal(lowestPhone(phones)?.id, "b");
});

test("the other apps", () => {
  assert.equal(minutesUntil("2026-11-30T18:25:00Z", now), 25);
  assert.equal(minutesUntil("2026-11-30T17:00:00Z", now), null);
  assert.equal(readingMinutes(440), 2);
  assert.deepEqual(duplicateTitles(["Demo", "demo", "Mix"]), ["demo"]);
  assert.equal(countLive(["live", "draft", "live"]), 2);
  assert.equal(expiringWithin(["2026-11-30T19:00:00Z", "2026-12-02T00:00:00Z"], now, 2 * 3_600_000), 1);
  assert.equal(queueMinutes([60, 120]), 3);
  assert.equal(countLinks([{ url: "https://a.example" }, { url: "  " }]), 1);
  assert.equal(lastCallText("Ada", "2 min ago"), "Last call: Ada · 2 min ago");
  assert.deepEqual(Object.keys(groupByKind([{ kind: "tag" }, { kind: "tag" }, { kind: "airpods" }])), ["tag", "airpods"]);
  assert.deepEqual(staleIds([{ id: "old", seenAt: "2026-11-01T00:00:00Z" }, { id: "new", seenAt: "2026-11-30T17:00:00Z" }], now), ["old"]);
  const lines = packLines({
    phones,
    items: [],
    history: [],
    threshold: 20,
    chargeLimit: 80,
    now,
    lessonStart: null,
    words: 0,
    titles: [],
    statuses: ["live"],
    dropExpires: [],
    queueSec: [],
    links: [],
    lastCallName: null,
    lastCallAgo: "",
  });
  assert.equal(lines.length, 35);
  assert.match(lines[34], /35 checks/);
});
