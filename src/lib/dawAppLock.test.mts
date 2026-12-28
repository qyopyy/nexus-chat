import test from "node:test";
import assert from "node:assert/strict";
import { LS_LOCK, loadTries, makeAppLock, markForgot, opensApp, parseAppLock, readAppLock, relocks, saveAppLock, signedInAgain, writeTries } from "./dawAppLock.ts";

const shelf = new Map<string, string>();
(globalThis as unknown as { localStorage: unknown }).localStorage = {
  getItem: (k: string) => shelf.get(k) ?? null,
  setItem: (k: string, v: string) => void shelf.set(k, String(v)),
  removeItem: (k: string) => void shelf.delete(k),
};

test("the PIN opens the app, another one doesn't, and it is not stored", async () => {
  const lock = await makeAppLock("pin", "481502", true, 300);
  saveAppLock(lock);
  assert.ok(!(shelf.get(LS_LOCK) ?? "").includes("481502"));
  const kept = readAppLock();
  assert.deepEqual(kept, lock);
  assert.equal(await opensApp(kept!, "481502"), true);
  assert.equal(await opensApp(kept!, "481503"), false);
});

test("a broken entry is no lock, an unknown time falls back to a minute", () => {
  assert.equal(parseAppLock("nope"), null);
  assert.equal(parseAppLock('{"v":1}'), null);
  const kdf = { alg: "argon2id", m: 16384, t: 2, p: 1, salt: "AAAAAAAAAAA" };
  assert.equal(parseAppLock(JSON.stringify({ v: 1, kind: "pin", kdf, check: "v1.x", after: 7 }))?.after, 60);
  assert.equal(parseAppLock(JSON.stringify({ v: 1, kind: "pin", kdf: { ...kdf, m: 2 ** 28 }, check: "v1.x" })), null);
});

test("when it asks again", () => {
  assert.equal(relocks({ after: 0 }, 0), true);
  assert.equal(relocks({ after: 60 }, 59_000), false);
  assert.equal(relocks({ after: 60 }, 60_000), true);
});

test("wrong tries outlive the page, and signing in again takes the lock off", async () => {
  writeTries("app", { n: 6, at: 5 });
  assert.deepEqual(loadTries("app"), { n: 6, at: 5 });
  assert.equal(signedInAgain(), false); // an ordinary sign-in leaves it alone
  assert.ok(readAppLock());
  markForgot();
  assert.equal(signedInAgain(), true);
  assert.equal(readAppLock(), null);
  assert.equal(loadTries("app"), null);
  assert.equal(signedInAgain(), false);
});
