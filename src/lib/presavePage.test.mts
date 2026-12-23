import assert from "node:assert/strict";
import test from "node:test";
import { countdownTo, emptyPresave, presaveHtml, validatePresave } from "./presavePage.ts";

test("countdownTo splits days/hours/minutes/seconds", () => {
  const now = new Date("2026-12-23T12:00:00").getTime();
  const target = new Date(now + (2 * 86400 + 3 * 3600 + 4 * 60 + 5) * 1000).toISOString();
  const cd = countdownTo(target, now);
  assert.deepEqual([cd.days, cd.hours, cd.minutes, cd.seconds], [2, 3, 4, 5]);
  assert.equal(cd.past, false);
});

test("countdownTo reports past releases", () => {
  const cd = countdownTo("2020-01-01T00:00", Date.now());
  assert.equal(cd.past, true);
});

test("presaveHtml is self-contained and escapes user text", () => {
  const page = emptyPresave();
  page.title = "<script>alert(1)</script>";
  page.artist = "Martin";
  page.links = [{ platform: "Spotify", url: "https://open.spotify.com/x" }];
  const html = presaveHtml(page);
  assert.ok(!html.includes("<script>alert(1)"));
  assert.ok(html.includes("&lt;script&gt;"));
  assert.ok(html.includes("https://open.spotify.com/x"));
});

test("validatePresave requires a title and one usable link", () => {
  const page = emptyPresave();
  const issues = validatePresave(page);
  assert.ok(issues.length >= 2);
  page.title = "T";
  page.artist = "A";
  page.links = [{ platform: "Spotify", url: "https://example.com/x" }];
  assert.deepEqual(validatePresave(page), []);
});
