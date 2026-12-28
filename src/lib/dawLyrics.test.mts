import test from "node:test";
import assert from "node:assert/strict";
import { cleanTimes, fromLrc, isHeading, lineAt, lyricLines, retime, setTime, sungCount, timedCount, toLrc } from "./dawLyrics.ts";
import { createProject, sanitizeProject, stepsToSec } from "./daw.ts";

const TEXT = "[Hook]\nNight drive, city lights\nWindows down\n\n(Verse 1)\nFirst line here\nSecond (ad-lib) line";

test("headings are shown, not sung", () => {
  assert.deepEqual(lyricLines(TEXT), [
    { text: "Hook", sung: null },
    { text: "Night drive, city lights", sung: 0 },
    { text: "Windows down", sung: 1 },
    { text: "Verse 1", sung: null },
    { text: "First line here", sung: 2 },
    { text: "Second (ad-lib) line", sung: 3 },
  ]);
  assert.equal(sungCount(TEXT), 4);
  assert.ok(isHeading("[Chorus]:") && !isHeading("(yeah) we up") && !isHeading("plain"));
  assert.deepEqual(lyricLines("  \n\n"), []);
});

test("a step is as long here as in the studio", () => {
  assert.equal(toLrc("a", [40], 97)?.includes(`:${stepsToSec(40, 97).toFixed(2).padStart(5, "0")}]a`), true);
});

test("which line is being sung", () => {
  const t = [4, 8, null, 16];
  assert.equal(lineAt(t, 0), -1);
  assert.equal(lineAt(t, 4), 0);
  assert.equal(lineAt(t, 15.9), 1);
  assert.equal(lineAt(t, 400), 3);
  assert.equal(lineAt(undefined, 9), -1);
});

test("tapping a line again moves it, and what would come before it is open again", () => {
  assert.deepEqual(setTime(undefined, 1, 12.346, 3), [null, 12.35, null]);
  assert.deepEqual(setTime([4, 8, 12], 0, 9, 3), [9, null, 12]);
  assert.equal(timedCount([4, null, 12, 20], 3), 2);
});

test("changing the words keeps the times of the lines that stayed", () => {
  const before = "a\nb\nc\nd";
  const t = [1, 2, 3, 4];
  assert.deepEqual(retime(before, "a\nb!\nc\nd", t), t, "a corrected word");
  assert.deepEqual(retime(before, "a\nnew\nb\nc\nd", t), [1, null, 2, 3, 4], "a line put in between");
  assert.deepEqual(retime(before, "a\nd", t), [1, 4], "two taken out");
  assert.deepEqual(retime(before, "[Hook]\na\nb\n\nc\nd", t), t, "headings and gaps don't count");
  assert.equal(retime(before, "", t), undefined);
  assert.equal(retime(before, "x", undefined), undefined);
});

test("an .lrc file, there and back", () => {
  // 120 bpm: a step is an eighth of a second
  const lrc = toLrc(TEXT, [16, 32.4, null, 640], 120, { title: "Night [drive]", artist: "MA Beats" });
  assert.equal(lrc, "[ti:Night  drive]\n[ar:MA Beats]\n[by:999 Studio]\n[00:02.00]Night drive, city lights\n[00:04.05]Windows down\n[01:20.00]Second (ad-lib) line\n".replace("Night  drive]", "Night  drive ]"));
  assert.equal(toLrc(TEXT, undefined, 120), null);
  const back = fromLrc(lrc as string, 120);
  assert.deepEqual(back, { text: "Night drive, city lights\nWindows down\nSecond (ad-lib) line", times: [16, 32.4, 640] });
  assert.equal(fromLrc("just words\n[Hook]", 120), null);
  assert.deepEqual(fromLrc("[00:01.5]one\n[Hook]\ntwo\n[00:02:25]three", 120), { text: "one\n[Hook]\ntwo\nthree", times: [12, null, 18] });
});

test("the song keeps them, and nothing odd gets in", () => {
  assert.equal(cleanTimes("x"), undefined);
  assert.equal(cleanTimes([null, "a"]), undefined);
  assert.deepEqual(cleanTimes([1.239, -4, "a", Infinity, 9]), [1.24, null, null, null, 9]);
  const p = { ...createProject("Song", 120, 9, "minor"), lyrics: "a\nb", lyricTimes: [4, 8] };
  assert.deepEqual(sanitizeProject(JSON.parse(JSON.stringify(p)))?.lyricTimes, [4, 8]);
  assert.ok(!("lyricTimes" in (sanitizeProject(JSON.parse(JSON.stringify(createProject("Song", 120, 9, "minor")))) as object)));
});
