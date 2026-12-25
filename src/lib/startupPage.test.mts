import { test } from "node:test";
import assert from "node:assert/strict";
import { isStartupHub, resolveStartupHub } from "./startupPage.ts";

test("startup page: deep links always win", () => {
  assert.equal(resolveStartupHub("music", "games", true), null);
  assert.equal(resolveStartupHub("last", "music", true), null);
  assert.equal(resolveStartupHub("home", null, true), null);
});

test("startup page: fixed choices and last-place fallback", () => {
  assert.equal(resolveStartupHub("home", "games", false), "home");
  assert.equal(resolveStartupHub("music", "home", false), "music");
  assert.equal(resolveStartupHub("games", null, false), "games");
  assert.equal(resolveStartupHub("last", "music", false), "music");
  assert.equal(resolveStartupHub("last", "games", false), "games");
  assert.equal(resolveStartupHub("last", null, false), "home");
  assert.equal(resolveStartupHub("last", "arcade", false), "home");
  assert.equal(resolveStartupHub("last", 42, false), "home");
});

test("startup page: hub validation", () => {
  assert.equal(isStartupHub("home"), true);
  assert.equal(isStartupHub("music"), true);
  assert.equal(isStartupHub("drive"), false);
  assert.equal(isStartupHub(null), false);
});
