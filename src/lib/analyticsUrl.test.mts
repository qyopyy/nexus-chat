import assert from "node:assert/strict";
import test from "node:test";
import { analyticsUrl } from "./analyticsUrl.ts";

const N = "https://nexusproject.cc";

test("secrets in a query never leave: invites, presets, Drive files, sign-in codes", () => {
  assert.equal(analyticsUrl(`${N}/daw/app?join=abcdefghijklmnopqrstuvwxyz`), `${N}/daw/app`);
  assert.equal(analyticsUrl(`${N}/daw/app?preset=abc&utm_source=tiktok`), `${N}/daw/app?utm_source=tiktok`);
  assert.equal(analyticsUrl(`${N}/daw/app?drive=0b2f6c3e-1a2b-4c3d-8e4f-5a6b7c8d9e0f#x`), `${N}/daw/app`);
  assert.equal(analyticsUrl(`${N}/?code=pkce-code&next=/chat`), `${N}/`);
});

test("secrets in a path are left out, and the page is still counted", () => {
  for (const [from, to] of [
    ["/s/tok3n", "/s/-"],
    ["/t/tok3n", "/t/-"],
    ["/gift/ABC", "/gift/-"],
    ["/acetate/room/tok3n", "/acetate/room/-"],
    ["/wump/live/tok3n", "/wump/live/-"],
    ["/wump/K7QP", "/wump/-"],
    ["/locator/s/tok3n", "/locator/s/-"],
  ])
    assert.equal(analyticsUrl(N + from), N + to);
});

test("ordinary pages stay as they are", () => {
  for (const p of ["/", "/daw/app", "/u/martin", "/privacy", "/snap/app", "/wump", "/wump/app", "/settings", "/team"]) assert.equal(analyticsUrl(N + p), N + p);
  assert.equal(analyticsUrl("/privacy?x=1"), `${N}/privacy`);
  assert.equal(analyticsUrl("http://"), `${N}/`);
});
