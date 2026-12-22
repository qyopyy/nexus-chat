import assert from "node:assert/strict";
import test from "node:test";
import { messageLink, parseMessageLinkParam } from "./messageLink.ts";

const C = "123e4567-e89b-42d3-a456-426614174000";
const M = "123e4567-e89b-42d3-a456-426614174001";

test("message links round-trip through the ?msg= param", () => {
  const url = messageLink("https://nexusproject.cc/", C, M);
  assert.ok(url.startsWith("https://nexusproject.cc/?msg="));
  const param = new URL(url).searchParams.get("msg");
  assert.deepEqual(parseMessageLinkParam(param), { conversationId: C, messageId: M });
});

test("malformed params are rejected", () => {
  assert.equal(parseMessageLinkParam(null), null);
  assert.equal(parseMessageLinkParam(""), null);
  assert.equal(parseMessageLinkParam("hello"), null);
  assert.equal(parseMessageLinkParam(`${C}:nope`), null);
  assert.equal(parseMessageLinkParam(C), null);
  assert.equal(parseMessageLinkParam(`${C}:${M}:extra`), null);
});
