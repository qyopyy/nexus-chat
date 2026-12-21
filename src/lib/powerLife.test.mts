import assert from "node:assert/strict";
import test from "node:test";
import {
  AMBIGUOUS, WORLD_CITIES, assessPassword, bestOverlap, contrastRatio,
  dayPeriod, fixContrast, formatDuration, generatePassword, harmonies,
  hslToHex, meetingRows, meetingSummary, normalizeHex, overlapHint,
  parseHex, passwordPool, relativeLuminance, rgbToHex, rgbToHsl, slugify,
  textStats, transformText, wcagVerdicts, zoneOffsetMs, zonedParts,
  zonedTimeToUtc,
} from "./powerLife.ts";

/* ------------------------------ password ------------------------------ */

test("common passwords score terribly however they are dressed up", () => {
  for (const pw of ["password", "Password123", "qwerty123", "123456789"]) {
    const a = assessPassword(pw);
    assert.equal(a.isCommon, true, pw);
    assert.ok(a.score <= 1, `${pw} scored ${a.score}`);
    assert.ok(a.entropyBits <= 10, pw);
    assert.equal(a.checks.find((c) => c.id === "common")?.ok, false);
  }
});

test("long mixed passwords earn high entropy and pass the checks", () => {
  const a = assessPassword("Tr7!kQ9#mZ2$xW8p");
  assert.equal(a.length, 16);
  assert.equal(a.classCount, 4);
  assert.ok(a.entropyBits > 90, `entropy ${a.entropyBits}`);
  assert.equal(a.score, 4);
  assert.equal(a.label, "Excellent");
  assert.ok(a.checks.every((c) => c.ok));
  assert.deepEqual(a.warnings, []);
});

test("entropy grows with length and pool size", () => {
  assert.ok(assessPassword("abcdefghij").entropyBits < assessPassword("abcdefghijklmnopqrst").entropyBits);
  assert.ok(assessPassword("abcdefghij").entropyBits < assessPassword("aB3!xY9#qW").entropyBits);
  assert.equal(assessPassword("").entropyBits, 0);
  assert.equal(assessPassword("").crackTimeLabel, "—");
});

test("repeats, sequences, keyboard walks and years are flagged", () => {
  assert.equal(assessPassword("aaaBBB111").hasRepeat, true);
  assert.equal(assessPassword("abcabcabc").hasRepeat, true);
  assert.equal(assessPassword("xyzabcd99").hasSequence, true);
  assert.equal(assessPassword("poiuytre").hasSequence, true); // reversed keyboard walk
  assert.equal(assessPassword("Qwerty!23456").hasSequence, true);
  assert.equal(assessPassword("Budapest2026!").checks.find((c) => c.id === "year")?.ok, false);
  assert.equal(assessPassword("Tr7!kQ9#mZ2").hasSequence, false);
  assert.equal(assessPassword("Tr7!kQ9#mZ2").hasRepeat, false);
});

test("crack-time ballpark is ordered and honestly worded", () => {
  const weak = assessPassword("abc12345");
  const strong = assessPassword("Tr7!kQ9#mZ2$xW8pL4");
  assert.ok(weak.crackSeconds < strong.crackSeconds);
  assert.match(strong.crackTimeLabel, /rough offline-guessing ballpark/);
  assert.equal(formatDuration(0.2), "under a second");
  assert.equal(formatDuration(90), "2 minutes");
  assert.equal(formatDuration(86400 * 400), "1 years");
  assert.equal(formatDuration(Infinity), "effectively forever");
});

/** Deterministic LCG so generator tests never flake. */
function seeded(seed: number) {
  let state = seed >>> 0;
  return (max: number) => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state % max;
  };
}

test("generator honours length, classes and ambiguous exclusion", () => {
  const pw = generatePassword({ length: 24, randomInt: seeded(42) });
  assert.equal(pw.length, 24);
  assert.match(pw, /[a-z]/);
  assert.match(pw, /[A-Z]/);
  assert.match(pw, /[0-9]/);
  assert.match(pw, /[^a-zA-Z0-9]/);

  const digitsOnly = generatePassword({ length: 12, lower: false, upper: false, symbols: false, randomInt: seeded(7) });
  assert.match(digitsOnly, /^[0-9]{12}$/);

  const clean = generatePassword({ length: 64, excludeAmbiguous: true, randomInt: seeded(99) });
  for (const ch of clean) assert.ok(!AMBIGUOUS.includes(ch), `ambiguous ${ch} slipped in`);

  // Same seed → same password; length is clamped to a sane range.
  assert.equal(generatePassword({ length: 16, randomInt: seeded(1) }), generatePassword({ length: 16, randomInt: seeded(1) }));
  assert.equal(generatePassword({ length: 2, randomInt: seeded(1) }).length, 4);
  assert.equal(generatePassword({ length: 999, randomInt: seeded(1) }).length, 128);
});

test("generator pool reflects the selected classes", () => {
  const { pool, perClass } = passwordPool({ length: 16, symbols: false, excludeAmbiguous: true });
  assert.equal(perClass.length, 3);
  assert.ok(!pool.includes("!"));
  assert.ok(!pool.includes("l") && !pool.includes("1") && !pool.includes("O"));
  // Real crypto path also produces the requested length.
  assert.equal(generatePassword({ length: 20 }).length, 20);
});

/* -------------------------------- text -------------------------------- */

test("text stats count words, sentences and reading time", () => {
  const s = textStats("Hello world. This is Nexus!\n\nSecond paragraph here?");
  assert.equal(s.words, 8);
  assert.equal(s.sentences, 3);
  assert.equal(s.paragraphs, 2);
  assert.equal(s.charsNoSpaces, s.chars - (s.chars - s.charsNoSpaces));
  assert.ok(s.readingMinutes > 0 && s.speakingMinutes > s.readingMinutes);
  assert.equal(s.longestWord, "paragraph");
  assert.equal(textStats("").words, 0);
  assert.equal(textStats("").sentences, 0);
  assert.equal(textStats("one one two").uniqueWords, 2);
});

test("case transforms and slugify handle accents", () => {
  assert.equal(transformText("Szia világ", "upper"), "SZIA VILÁG");
  assert.equal(transformText("SZIA", "lower"), "szia");
  assert.equal(transformText("hello wide world", "title"), "Hello Wide World");
  assert.equal(transformText("hello world. how are you? fine!", "sentence"), "Hello world. How are you? Fine!");
  assert.equal(slugify("Árvíztűrő tükörfúrógép! 2026"), "arvizturo-tukorfurogep-2026");
  assert.equal(transformText("Nexus Chat — Winter Update", "slug"), "nexus-chat-winter-update");
});

test("line transforms dedupe, sort, trim and collapse blanks", () => {
  assert.equal(transformText("b\na\nb\na\nc", "dedupeLines"), "b\na\nc");
  assert.equal(transformText("banana\nApple\ncherry", "sortLines"), "Apple\nbanana\ncherry");
  assert.equal(transformText("hi   \nthere\t \n", "trimTrailing"), "hi\nthere\n");
  assert.equal(transformText("one\n\n\n\ntwo\n\n", "collapseBlanks"), "one\n\ntwo");
});

/* ----------------------------- world clock ----------------------------- */

test("city list covers the required cities with IANA zones", () => {
  const names = WORLD_CITIES.map((c) => c.city);
  for (const city of ["Budapest", "London", "Berlin", "New York", "Los Angeles", "Toronto", "São Paulo", "Lagos", "Dubai", "Mumbai", "Singapore", "Tokyo", "Sydney"]) {
    assert.ok(names.includes(city), city);
  }
  for (const { zone } of WORLD_CITIES) assert.match(zone, /^[A-Za-z_]+\/[A-Za-z_]+$/);
});

test("zoned wall time converts to UTC with real DST offsets", () => {
  // Budapest: CET (UTC+1) in winter, CEST (UTC+2) in summer.
  assert.equal(zonedTimeToUtc("2026-01-15", "12:00", "Europe/Budapest")?.toISOString(), "2026-01-15T11:00:00.000Z");
  assert.equal(zonedTimeToUtc("2026-07-15", "12:00", "Europe/Budapest")?.toISOString(), "2026-07-15T10:00:00.000Z");
  // New York: EST (UTC-5) in winter, EDT (UTC-4) in summer.
  assert.equal(zonedTimeToUtc("2026-01-15", "12:00", "America/New_York")?.toISOString(), "2026-01-15T17:00:00.000Z");
  assert.equal(zonedTimeToUtc("2026-07-15", "12:00", "America/New_York")?.toISOString(), "2026-07-15T16:00:00.000Z");
  // Mumbai never observes DST: always UTC+5:30.
  assert.equal(zoneOffsetMs(new Date("2026-01-15T00:00:00Z"), "Asia/Kolkata"), 5.5 * 3600000);
  assert.equal(zoneOffsetMs(new Date("2026-07-15T00:00:00Z"), "Asia/Kolkata"), 5.5 * 3600000);
  assert.equal(zonedTimeToUtc("not-a-date", "12:00", "Europe/Budapest"), null);
});

test("DST spring-forward day in Budapest still converts sanely", () => {
  // 2026-03-29: clocks jump 02:00 → 03:00 in Budapest.
  const before = zonedTimeToUtc("2026-03-29", "01:30", "Europe/Budapest");
  const after = zonedTimeToUtc("2026-03-29", "03:30", "Europe/Budapest");
  assert.equal(before?.toISOString(), "2026-03-29T00:30:00.000Z"); // CET
  assert.equal(after?.toISOString(), "2026-03-29T01:30:00.000Z"); // CEST
});

test("meeting rows show local times, day offsets and awkward hours", () => {
  const instant = zonedTimeToUtc("2026-12-21", "18:00", "Europe/Budapest")!;
  const rows = meetingRows(instant, WORLD_CITIES, "Europe/Budapest");
  const byCity = Object.fromEntries(rows.map((r) => [r.city, r]));
  assert.equal(byCity["Budapest"].time, "18:00");
  assert.equal(byCity["London"].time, "17:00");
  assert.equal(byCity["New York"].time, "12:00");
  assert.equal(byCity["Los Angeles"].time, "09:00");
  assert.equal(byCity["Tokyo"].time, "02:00");
  assert.equal(byCity["Tokyo"].dayOffset, 1);
  assert.equal(byCity["Tokyo"].awkward, true);
  assert.equal(byCity["New York"].period, "work");
  assert.match(overlapHint(rows), /Tokyo/);
  assert.match(meetingSummary(rows, "Budapest"), /New York: 12:00/);
});

test("day periods and the best-overlap scan behave", () => {
  assert.equal(dayPeriod(3), "night");
  assert.equal(dayPeriod(6), "early");
  assert.equal(dayPeriod(10), "work");
  assert.equal(dayPeriod(20), "evening");
  assert.equal(dayPeriod(23), "night");

  const europe = WORLD_CITIES.filter((c) => ["Budapest", "London", "Berlin"].includes(c.city));
  const best = bestOverlap("2026-12-21", "Europe/Budapest", europe);
  assert.equal(best?.civilised, 3);
  assert.equal(best?.total, 3);
  const [h] = best!.homeTime.split(":").map(Number);
  assert.ok(h >= 9 && h <= 17, `best home time ${best?.homeTime}`);
  assert.equal(bestOverlap("2026-12-21", "Europe/Budapest", []), null);
  assert.match(overlapHint([]), /Pick at least one city/);
});

test("zoned parts round-trip a converted instant", () => {
  const instant = zonedTimeToUtc("2026-12-21", "18:00", "Europe/Budapest")!;
  const p = zonedParts(instant, "Europe/Budapest");
  assert.deepEqual([p.year, p.month, p.day, p.hour, p.minute], [2026, 12, 21, 18, 0]);
});

/* ------------------------------- contrast ------------------------------ */

test("hex parsing accepts short/long forms and rejects junk", () => {
  assert.deepEqual(parseHex("#fff"), { r: 255, g: 255, b: 255 });
  assert.deepEqual(parseHex("1a2B3c"), { r: 26, g: 43, b: 60 });
  assert.equal(parseHex("#12"), null);
  assert.equal(parseHex("not-a-colour"), null);
  assert.equal(normalizeHex("#ABC"), "#aabbcc");
  assert.equal(rgbToHex({ r: 300, g: -5, b: 128 }), "#ff0080");
});

test("contrast ratio matches known WCAG values", () => {
  assert.equal(contrastRatio("#000000", "#ffffff"), 21);
  assert.equal(contrastRatio("#ffffff", "#000000"), 21); // order doesn't matter
  assert.equal(contrastRatio("#777777", "#777777"), 1);
  // #767676 on white is the classic just-passes-AA grey (~4.54).
  const grey = contrastRatio("#767676", "#ffffff")!;
  assert.ok(grey > 4.5 && grey < 4.6, `grey ratio ${grey}`);
  assert.equal(contrastRatio("junk", "#ffffff"), null);
  assert.equal(relativeLuminance({ r: 0, g: 0, b: 0 }), 0);
  assert.ok(Math.abs(relativeLuminance({ r: 255, g: 255, b: 255 }) - 1) < 1e-9);
});

test("WCAG verdict thresholds are exact", () => {
  assert.deepEqual(wcagVerdicts(4.5), { aaNormal: true, aaLarge: true, aaaNormal: false, aaaLarge: true });
  assert.deepEqual(wcagVerdicts(3), { aaNormal: false, aaLarge: true, aaaNormal: false, aaaLarge: false });
  assert.deepEqual(wcagVerdicts(7), { aaNormal: true, aaLarge: true, aaaNormal: true, aaaLarge: true });
  assert.deepEqual(wcagVerdicts(2.99), { aaNormal: false, aaLarge: false, aaaNormal: false, aaaLarge: false });
});

test("fixContrast darkens or lightens the foreground until AA passes", () => {
  const onWhite = fixContrast("#aaaaaa", "#ffffff");
  assert.equal(onWhite?.direction, "darken");
  assert.ok((onWhite?.ratio ?? 0) >= 4.5);
  assert.ok(contrastRatio(onWhite!.hex, "#ffffff")! >= 4.5);

  const onBlack = fixContrast("#555555", "#000000");
  assert.equal(onBlack?.direction, "lighten");
  assert.ok(contrastRatio(onBlack!.hex, "#000000")! >= 4.5);

  const already = fixContrast("#000000", "#ffffff");
  assert.equal(already?.direction, "none");
  assert.equal(already?.hex, "#000000");

  // Hue is preserved while fixing a colour.
  const fixed = fixContrast("#e8a0a0", "#ffffff")!;
  assert.ok(Math.abs(rgbToHsl(parseHex(fixed.hex)!).h - rgbToHsl(parseHex("#e8a0a0")!).h) < 3);
  assert.equal(fixContrast("junk", "#ffffff"), null);
});

test("HSL round-trips and harmonies are geometrically right", () => {
  for (const hex of ["#ff0000", "#12ab34", "#3366cc", "#808080"]) {
    assert.equal(hslToHex(rgbToHsl(parseHex(hex)!)), hex);
  }
  const red = harmonies("#ff0000")!;
  assert.equal(red.complementary[0], "#ff0000");
  assert.equal(red.complementary[1], "#00ffff"); // cyan, 180° away
  assert.equal(red.triadic[1], "#00ff00");
  assert.equal(red.triadic[2], "#0000ff");
  assert.equal(red.analogous.length, 4);
  assert.equal(red.monochromatic.length, 5);
  // Monochromatic shades get darker then lighter around the base.
  const lums = red.monochromatic.map((hex) => relativeLuminance(parseHex(hex)!));
  assert.ok(lums[1] < lums[0] && lums[4] > lums[0]);
  for (const list of Object.values(red)) {
    for (const hex of list) assert.match(hex, /^#[0-9a-f]{6}$/);
  }
  assert.equal(harmonies("junk"), null);
});
