import test from "node:test";
import assert from "node:assert/strict";
import { parseSnapAsk } from "./snapAsk.ts";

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
