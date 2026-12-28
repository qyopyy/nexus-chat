import test from "node:test";
import assert from "node:assert/strict";
import { NEWS, NEWS_ID, newsSeen, newsWaiting } from "./dawNews.ts";

const store = (start: Record<string, string> = {}) => {
  const m = new Map(Object.entries(start));
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};

test("said once, to people who have songs already", () => {
  const s = store();
  assert.equal(newsWaiting(false, s), false, "nothing to a newcomer");
  assert.equal(newsWaiting(true, s), true);
  newsSeen(s);
  assert.equal(newsWaiting(true, s), false);
  assert.equal(newsWaiting(true, store({ "daw999.news": "1.090" })), true, "a later release speaks up again");
});

test("no storage, no news, no trouble", () => {
  const broken = { getItem: () => { throw new Error("denied"); }, setItem: () => { throw new Error("denied"); } };
  assert.equal(newsWaiting(true, broken), false);
  assert.equal(newsWaiting(true, null), false);
  assert.doesNotThrow(() => newsSeen(broken));
});

test("each item says what and where", () => {
  assert.match(NEWS_ID, /^\d+\.\d+$/);
  assert.equal(new Set(NEWS.map((n) => n.title)).size, NEWS.length);
  for (const n of NEWS) assert.ok(n.text.length < 110 && n.where.length > 3 && !/[·—]/.test(n.text + n.where), n.title);
});
