import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { isMissingShareFn, shareArgs } from "./driveShareArgs.ts";
import { finalizeProblem } from "./snapQueueCore.ts";

const plain = { expiresInHours: null, maxDownloads: null, password: "", download: true };

test("a share link names only the arguments every version of the database function has", () => {
  // PostgREST looks a function up by argument names: one it does not know, even as null, and there is no function and no link.
  assert.deepEqual(Object.keys(shareArgs("f", plain)).sort(), ["p_download", "p_expires", "p_file", "p_max", "p_password"]);
  assert.deepEqual(Object.keys(shareArgs("f", { ...plain, bg: null })).sort(), ["p_download", "p_expires", "p_file", "p_max", "p_password"]);
});

test("what the person chose is what is asked for", () => {
  const now = Date.UTC(2026, 11, 27);
  assert.deepEqual(shareArgs("f", { expiresInHours: 24, maxDownloads: 3, password: "pw", download: false }, now), { p_file: "f", p_expires: "2026-12-28T00:00:00.000Z", p_max: 3, p_password: "pw", p_download: false });
  assert.deepEqual(shareArgs("f", { ...plain, maxDownloads: 0 }, now), { p_file: "f", p_expires: null, p_max: null, p_password: null, p_download: true });
});

test("a missing function is told apart from a refusal", () => {
  assert.equal(isMissingShareFn({ code: "PGRST202", message: "Could not find the function public.vault_share_create(p_bg, p_download, p_expires, p_file, p_max, p_password) in the schema cache" }), true);
  assert.equal(isMissingShareFn({ code: "P0001", message: "Too many share links — revoke some first" }), false);
  assert.equal(isMissingShareFn(null), false);
});

test("a finished recording is only given up on the server's clear no", () => {
  assert.equal(finalizeProblem("Your storage is full (5 GB of 5 GB used). Ask an admin for more space or free some up."), "refused");
  assert.equal(finalizeProblem("Upload is not finished yet"), "refused");
  for (const m of ["TypeError: Load failed", "Failed to fetch", "upstream connect error", "", null]) assert.equal(finalizeProblem(m), "retry", String(m));
});

test("nothing after the last byte of a live recording can delete it but that clear no", () => {
  const src = readFileSync(new URL("./snapLive.ts", import.meta.url), "utf8");
  const finish = src.slice(src.indexOf("async finish(f)"), src.indexOf("is live upload supported"));
  const afterUpload = finish.slice(finish.indexOf("Every byte is stored"));
  assert.ok(afterUpload.length > 100);
  assert.equal(afterUpload.split("cleanup()").length - 1, 1);
  assert.match(afterUpload, /problem === "refused"\) \{\s*await cleanup\(\)/);
  // the link is asked for through linkForSnap, which answers instead of throwing
  assert.match(afterUpload, /linkForSnap\(id, f\)/);
  assert.doesNotMatch(afterUpload, /createShare/);
});
