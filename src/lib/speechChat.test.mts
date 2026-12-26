import { test } from "node:test";
import assert from "node:assert/strict";
import { CHAT_LANG_KEY, OLD_CHAT_TRANSLATE_KEY, chatSpeechLang, forgetChatTranslation, readChatMap, rememberChat } from "./speechChat.ts";

function memory() {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k), data };
}

test("per-chat speech choices: remembered, forgotten, and junk in storage is not trusted", () => {
  const store = memory();
  assert.deepEqual(readChatMap(CHAT_LANG_KEY, store), {});
  rememberChat(CHAT_LANG_KEY, "c1", "hu-HU", store);
  rememberChat(CHAT_LANG_KEY, "c2", "de-DE", store);
  assert.deepEqual(readChatMap(CHAT_LANG_KEY, store), { c1: "hu-HU", c2: "de-DE" });
  rememberChat(CHAT_LANG_KEY, "c1", null, store);
  assert.deepEqual(readChatMap(CHAT_LANG_KEY, store), { c2: "de-DE" });
  store.setItem(CHAT_LANG_KEY, "not json");
  assert.deepEqual(readChatMap(CHAT_LANG_KEY, store), {});
  store.setItem(CHAT_LANG_KEY, "[1,2]");
  assert.deepEqual(readChatMap(CHAT_LANG_KEY, store), {});
  // No storage at all is survivable.
  assert.deepEqual(readChatMap(CHAT_LANG_KEY, null), {});
  rememberChat(CHAT_LANG_KEY, "c1", "hu-HU", null);
});

test("chatSpeechLang (voice notes): a fixed language, else the chat's dictation language, else the device's", () => {
  const store = memory();
  rememberChat(CHAT_LANG_KEY, "c1", "hu-HU", store);
  assert.equal(chatSpeechLang("de-DE", "c1", "en-US", store), "de-DE");
  assert.equal(chatSpeechLang("auto", "c1", "en-US", store), "hu-HU");
  assert.equal(chatSpeechLang("auto", "c2", "en-GB", store), "en-GB");
  assert.equal(chatSpeechLang("auto", null, "sw-KE", store), "sw-KE");
  assert.equal(chatSpeechLang("auto", "c2", "", store), "en-US");
  assert.equal(chatSpeechLang("auto", "c2", null, store), "en-US");
  // A stored value that is not a dictation language is ignored.
  rememberChat(CHAT_LANG_KEY, "c3", "klingon", store);
  assert.equal(chatSpeechLang("auto", "c3", "en-US", store), "en-US");
});

test("forgetChatTranslation: the choices 1.100.0 kept for translating dictation are dropped, and nothing else", () => {
  const store = memory();
  rememberChat(CHAT_LANG_KEY, "c1", "hu-HU", store);
  store.setItem(OLD_CHAT_TRANSLATE_KEY, JSON.stringify({ c1: "en" }));
  forgetChatTranslation(store);
  assert.equal(store.getItem(OLD_CHAT_TRANSLATE_KEY), null);
  assert.deepEqual(readChatMap(CHAT_LANG_KEY, store), { c1: "hu-HU" });
  // Storage that cannot remove, or no storage at all, is survivable.
  forgetChatTranslation({ getItem: () => null, setItem: () => undefined });
  forgetChatTranslation(null);
});
