/**
 * Per-chat speech choices (1.101.0): which language dictation was last
 * switched to in a chat. It lives on the device, in one small map. The
 * dictation button, the voice-note recorder and the mic's badge all read it
 * through here. (1.100.0 also kept "this chat types in another language";
 * dictation no longer translates, and forgetChatTranslation drops that map.)
 */

import { chatMemoryPut, speechLangByTag } from "./speechLangs.ts";
import { VOICE_LANG_AUTO, cleanVoiceLangPref } from "./voiceTyping.ts";

export const CHAT_LANG_KEY = "nexus.voice.chatLang.v1";
/** Where 1.100.0 kept each chat's "type in another language" choice. Only ever removed now. */
export const OLD_CHAT_TRANSLATE_KEY = "nexus.voice.chatTranslate.v1";
/** Fired on `window` after the map changes, with `{ key, chatId }`. */
export const VOICE_CHAT_EVENT = "nexus:voice-chat-changed";

type StorageLike = Pick<Storage, "getItem" | "setItem"> & Partial<Pick<Storage, "removeItem">>;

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

/** Drop the per-chat translation choices 1.100.0 stored: dictation types what is said, in the language it is said in. */
export function forgetChatTranslation(store?: StorageLike | null): void {
  try {
    storage(store)?.removeItem?.(OLD_CHAT_TRANSLATE_KEY);
  } catch {
    /* nothing to forget */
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
