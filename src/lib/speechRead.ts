/**
 * Read aloud (1.101.0) — the pure half of "Read aloud" on a chat message.
 *
 * The device's own speech synthesis does the talking; this decides what it
 * should say (a message without its markup, links and emoji codes), in which
 * language (worked out from the text itself, so a Hungarian message is not
 * read with an English voice), and with which of the device's voices.
 */

import { plainMessage } from "./messagePlain.ts";
import { identifyLanguage, matchSpeechLang, normalizeTag, speechTagForCode } from "./speechLangs.ts";

export const READ_ALOUD_MAX = 2000;

/**
 * A message as it should be spoken: its words without the markup, a link as
 * the word "link", a code block as the word "code", no emoji codes. Text set
 * to vanish and inline spoilers are not spoken at all.
 */
export function speakableText(content: string): string {
  return plainMessage(content, "speak")
    .replace(/<[@#][^>\s]*>/g, " ")
    .replace(/:[a-z0-9_+-]{2,}:/gi, " ")
    .replace(/[*~|`_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, READ_ALOUD_MAX);
}

/** The locale to read a text in: the language it is written in, in the person's own locale for it when they have one. */
export function readAloudTag(text: string, myLangs: readonly string[], fallback: string): string {
  const guess = identifyLanguage(text);
  if (guess && guess.confidence >= 0.3) {
    const tag = speechTagForCode(guess.code, myLangs);
    if (tag) return tag;
  }
  return matchSpeechLang(fallback)?.tag ?? fallback ?? "en-US";
}

export type VoiceLike = { lang: string; name: string; default?: boolean; localService?: boolean };

/**
 * The device voice for a locale: that exact locale first, then any voice of
 * the same language; among equals a voice on the device beats a network
 * one, then the system default. Null when the device has none for the
 * language: the utterance then carries only its language and the system
 * decides.
 */
export function pickVoice<T extends VoiceLike>(voices: readonly T[], tag: string): T | null {
  const want = normalizeTag(tag).toLowerCase();
  const lang = want.split("-")[0];
  let best: T | null = null;
  let bestScore = 0;
  for (const v of voices) {
    const have = normalizeTag(v.lang ?? "").toLowerCase();
    if (have.split("-")[0] !== lang) continue;
    const score = (have === want ? 100 : 50) + (v.localService ? 10 : 0) + (v.default ? 5 : 0);
    if (score > bestScore) {
      best = v;
      bestScore = score;
    }
  }
  return best;
}
