/**
 * Per-chat speech choices (1.101.0): which language dictation was last
 * switched to in a chat, and whether that chat types in another language.
 * They live on the device, in two small maps. The dictation button, the
 * voice-note recorder and the mic's badge all read them through here.
 */

import { chatMemoryPut, speechLangByTag } from "./speechLangs.ts";
import { VOICE_LANG_AUTO, cleanVoiceLangPref } from "./voiceTyping.ts";

export const CHAT_LANG_KEY = "nexus.voice.chatLang.v1";
export const CHAT_TRANSLATE_KEY = "nexus.voice.chatTranslate.v1";
/** Fired on `window` after either map changes, with `{ key, chatId }`. */
export const VOICE_CHAT_EVENT = "nexus:voice-chat-changed";

type StorageLike = Pick<Storage, "getItem" | "setItem">;

function storage(given?: StorageLike | null): StorageLike | null {
  if (given !== undefined) return given;
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

export function readChatMap(key: string, store?: StorageLike | null): Record<string, string> {
  try {
    const raw = JSON.parse(storage(store)?.getItem(key) ?? "{}") as unknown;
    return raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, string>) : {};
  } catch {
    return {};
  }
}

/** Remember a value for a chat (null forgets it). Failing to store is not an error: these are conveniences. */
export function rememberChat(key: string, chatId: string, value: string | null, store?: StorageLike | null): void {
  try {
    storage(store)?.setItem(key, JSON.stringify(chatMemoryPut(readChatMap(key, store), chatId, value)));
  } catch {
    /* device-local nicety only */
  }
  try {
    if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(VOICE_CHAT_EVENT, { detail: { key, chatId } }));
  } catch {
    /* not in a browser */
  }
}

/**
 * The language for speech in a chat when there is no listening panel to
 * choose in (a voice note's live transcript): a language fixed in Settings,
 * else the one dictation was last switched to in this chat, else the device
 * locale as it is.
 */
export function chatSpeechLang(pref: string, chatId: string | null | undefined, deviceLocale: string | null | undefined, store?: StorageLike | null): string {
  const fixed = cleanVoiceLangPref(pref);
  if (fixed !== VOICE_LANG_AUTO) return fixed;
  const pinned = chatId ? speechLangByTag(readChatMap(CHAT_LANG_KEY, store)[chatId]) : null;
  return pinned?.tag ?? (deviceLocale || "en-US");
}
