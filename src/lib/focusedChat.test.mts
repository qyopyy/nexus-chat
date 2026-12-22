import { test } from "node:test";
import assert from "node:assert/strict";
import { decideIncomingMessage, isViewingConversation, suppressViewedUnread } from "./focusedChat.ts";

const view = { conversationId: "c1", openConversationId: "c1", documentHidden: false, windowFocused: true };

test("viewing requires same chat + visible + focused", () => {
  assert.equal(isViewingConversation(view), true);
  assert.equal(isViewingConversation({ ...view, openConversationId: "c2" }), false);
  assert.equal(isViewingConversation({ ...view, conversationId: null }), false);
  assert.equal(isViewingConversation({ ...view, documentHidden: true }), false);
  assert.equal(isViewingConversation({ ...view, windowFocused: false }), false);
  // focus unknown (null) does not block viewing; only an explicit blur does
  assert.equal(isViewingConversation({ ...view, windowFocused: null }), true);
});

test("a message in the viewed chat counts nothing, sounds nothing, marks read", () => {
  assert.deepEqual(decideIncomingMessage(view), { countUnread: false, playSound: false, notify: false, markReadNow: true });
});

test("another chat / backgrounded / blurred keeps the old behaviour", () => {
  const expected = { countUnread: true, playSound: true, notify: true, markReadNow: false };
  assert.deepEqual(decideIncomingMessage({ ...view, openConversationId: "c2" }), expected);
  assert.deepEqual(decideIncomingMessage({ ...view, documentHidden: true }), expected);
  assert.deepEqual(decideIncomingMessage({ ...view, windowFocused: false }), expected);
});

test("muted sources still count unread but stay silent; own messages do nothing", () => {
  assert.deepEqual(decideIncomingMessage({ ...view, openConversationId: "c2", muted: true }), {
    countUnread: true,
    playSound: false,
    notify: false,
    markReadNow: false,
  });
  assert.deepEqual(decideIncomingMessage({ ...view, fromMe: true }), {
    countUnread: false,
    playSound: false,
    notify: false,
    markReadNow: false,
  });
});

test("server refresh cannot resurrect the viewed chat's counter", () => {
  const unread = { c1: 4, c2: 2 };
  assert.deepEqual(suppressViewedUnread(unread, view), { c1: 0, c2: 2 });
  assert.deepEqual(suppressViewedUnread(unread, { ...view, windowFocused: false }), unread);
  assert.deepEqual(suppressViewedUnread({ c2: 2 }, view), { c2: 2 });
});
