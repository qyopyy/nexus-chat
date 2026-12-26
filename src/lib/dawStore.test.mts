import { test } from "node:test";
import assert from "node:assert/strict";
import { defaultSettings, loadSettings, rowOwner, visibleTo } from "./dawStore.ts";

test("stored projects belong to the account that saved them", () => {
  assert.equal(rowOwner({ id: "p", owner: "user-a" }), "user-a");
  assert.equal(rowOwner({ id: "p" }), null);
  assert.equal(rowOwner({ id: "p", owner: "" }), null);
  assert.equal(rowOwner({ id: "p", owner: 42 }), null);
  assert.equal(rowOwner(null), null);
});

test("an account sees its own projects and the ones 1.x left without an owner, never someone else's", () => {
  assert.equal(visibleTo({ id: "p", owner: "user-a" }, "user-a"), true);
  assert.equal(visibleTo({ id: "p", owner: "user-a" }, "user-b"), false);
  assert.equal(visibleTo({ id: "p" }, "user-b"), true);
});

test("settings fall back to defaults when the browser has no storage", () => {
  assert.deepEqual(loadSettings(), defaultSettings());
  assert.equal(defaultSettings().recQuantize, "1/16");
});
