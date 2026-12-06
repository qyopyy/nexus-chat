import test from "node:test";
import assert from "node:assert/strict";
import { canUseExtendedSnap, parseSnapAsk } from "./snapAsk.ts";

const base = { question: " What is this? ", history: [], frames: [] };
test("accepts everyday questions, follow-ups and labeled video frames", () => {
  assert.equal(parseSnapAsk(base)?.question, "What is this?");
  const frames = [{ seconds: 2, image: "data:image/jpeg;base64,/9j/AAAA" }];
  assert.deepEqual(parseSnapAsk({ ...base, history: [{ role: "assistant", text: "Hello" }], frames })?.frames, frames);
});
test("rejects remote media, unbounded payloads and privileged history roles", () => {
  for (const patch of [{ frames: [{ image: "https://example.com/image.jpg" }] }, { frames: Array(5).fill(null) },
    { question: "" }, { history: [{ role: "system", text: "hello" }] }, { question: "a".repeat(3001) }]) {
    assert.equal(parseSnapAsk({ ...base, ...patch }), null);
  }
});

test("extended limits require an explicit mode and remain bounded", () => {
  const request = { ...base, question: "q".repeat(12000), history: Array(32).fill({role: "user", text: "hi"}) };
  assert.equal(parseSnapAsk({ ...request, site_role: "admin" }), null);
  assert.equal(parseSnapAsk({ ...request, mode: "extended" })?.limits.outputTokens, 3000);
  assert.equal(parseSnapAsk({ ...request, mode: "extended", question: request.question + "!" }), null);
  assert.equal(parseSnapAsk({ ...base, mode: "other" }), null);
});

test("extended access follows the Nexus profile role allowlist", () => {
  for (const role of ["vip", "admin", "owner", "founder"]) assert.equal(canUseExtendedSnap(role), true);
  for (const role of ["member", "moderator", "VIP", "", undefined]) assert.equal(canUseExtendedSnap(role), false);
});
