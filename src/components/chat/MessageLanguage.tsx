"use client";

import { useEffect, useMemo, useState } from "react";
import { usePrefs } from "@/lib/prefs";
import { useLang } from "@/lib/i18n/store";
import { detectLanguage, translateEnabledFor, translateReady, translateSupported, translateText } from "@/lib/chatTranslate";
import { identifyLanguage, offersTranslation, resolveMyLangs, speechCodes, translationLangs } from "@/lib/speechLangs";
import { readingLanguage, serverTranslateReady, tidyWritten, translateLong } from "@/lib/speechTranslate";
import { pickVoice, readAloudTag, speakableText } from "@/lib/speechRead";
import { hasWords, plainMessage } from "@/lib/messagePlain";

/**
 * Language help on a chat message (1.101.0):
 *  - Translate works on every device. The browser's own translator is used
 *    where it exists and already has the language pair; everywhere else
 *    (the iPhone app included) the message goes to the Nexus server, the
 *    same route voice typing uses. Before this, Translate simply was not
 *    available outside Chrome on a computer.
 *  - A Translate link is offered under messages that are clearly in a
 *    language that is not one of the reader's. Spotting that runs on the
 *    device; nothing is sent anywhere until the link is tapped.
 *  - Read aloud speaks a message with the device's voice for the language
 *    the message is written in.
 *
 * A message is translated and read as the words a reader sees
 * (lib/messagePlain.ts): no markup, and never the text that is set to
 * vanish or sits behind an inline spoiler.
 *
 * 1.102.0: where neither the device nor the Nexus server can translate
 * (an iPhone, on a server with no translation set up), the Translate
 * controls are not shown at all, instead of ending in an error.
 */

/* One answer for the whole page: can anything here translate? */
let canTranslate: boolean | null = null;
const watchers = new Set<() => void>();
function askOnce() {
  if (canTranslate !== null || typeof window === "undefined") return;
  if (translateSupported()) {
    canTranslate = true;
    return;
  }
  canTranslate = false;
  void serverTranslateReady().then((ready) => {
    if (!ready) return;
    canTranslate = true;
    watchers.forEach((w) => w());
  });
}
/** Whether Translate can work here: the device has a translator, or the Nexus server does. False until that is known. */
export function useCanTranslate(): boolean {
  const [able, setAble] = useState(() => canTranslate === true);
  useEffect(() => {
    askOnce();
    const read = () => setAble(canTranslate === true);
    read();
    watchers.add(read);
    return () => {
      watchers.delete(read);
    };
  }, []);
  return able;
}

const deviceLangs = (): string[] =>
  typeof navigator === "undefined" ? [] : navigator.languages?.length ? [...navigator.languages] : navigator.language ? [navigator.language] : [];

function myLangs(): string[] {
  return resolveMyLangs(usePrefs.getState().voiceLangs, deviceLangs(), useLang.getState().lang);
}

export type ReadingTranslation = { ok: true; text: string } | { ok: false; message: string; same?: boolean; empty?: boolean };

/**
 * Translate written text into `target` (a base language code): on the
 * device when its translator already has the pair, else through the server.
 * The text goes as it is given, so a draft keeps its formatting marks.
 * Never throws.
 */
export async function translateTo(text: string, target: string): Promise<ReadingTranslation> {
  const clean = tidyWritten(text);
  if (!clean) return { ok: false, empty: true, message: "There is nothing to translate." };
  const guess = identifyLanguage(clean);
  const same: ReadingTranslation = { ok: false, same: true, message: "Already in that language" };
  if (guess && guess.code === target && guess.confidence >= 0.4) return same;
  if (translateSupported()) {
    try {
      const detected = (await detectLanguage(clean)) ?? guess?.code ?? null;
      if (detected && (detected === target || detected.startsWith(`${target}-`))) return same;
      if (detected && (await translateReady(detected, target))) {
        const out = await translateText(clean, target, detected);
        if (out && out !== clean) return { ok: true, text: out };
      }
    } catch {
      /* the server is next */
    }
  }
  const r = await translateLong(clean, guess?.code ?? "auto", target);
  if (r.ok) return r.text.trim() === clean ? same : { ok: true, text: r.text };
  return { ok: false, message: r.message };
}

/** Translate a message into the reader's own language. Takes the message as stored and translates the words a reader sees. */
export async function translateForReading(source: string): Promise<ReadingTranslation> {
  if (!hasWords(source)) return { ok: false, empty: true, message: "There is no text in this message to translate." };
  const r = await translateTo(plainMessage(source, "read"), readingLanguage(useLang.getState().lang, myLangs()));
  return !r.ok && r.same ? { ...r, message: "Already in your language" } : r;
}

/** The languages a draft can be translated into: the writer's own first, then the rest by name. `not` leaves one out (the draft's own). */
export function draftTargets(not?: string | null): { code: string; name: string; en: string }[] {
  const mine = speechCodes(myLangs());
  return translationLangs()
    .filter((l) => l.code !== not)
    .sort((a, b) => Number(mine.includes(b.code)) - Number(mine.includes(a.code)) || (mine.includes(a.code) ? mine.indexOf(a.code) - mine.indexOf(b.code) : a.en.localeCompare(b.en)));
}

/** Whether to show the Translate link under this message. Cheap, on-device, and off when the chat already translates by itself. */
export function useTranslateOffer(conversationId: string, text: string, mine: boolean): boolean {
  const able = useCanTranslate();
  const on = usePrefs((s) => s.translateOffer);
  const chosen = usePrefs((s) => s.voiceLangs);
  const appLang = useLang((s) => s.lang);
  return useMemo(() => {
    if (!able || !on || mine || !text || text.length < 12) return false;
    if (translateSupported() && translateEnabledFor(conversationId)) return false;
    const codes = speechCodes(resolveMyLangs(chosen, deviceLangs(), appLang));
    return offersTranslation(text, codes);
  }, [able, on, mine, text, chosen, appLang, conversationId]);
}

/** The message being read aloud right now, as it is spoken. */
let reading: string | null = null;
/** Counts the requests, so a hand-over that was overtaken by a newer request does not speak. */
let readSeq = 0;

/**
 * Speak a message. Asking again for the message that is being read stops
 * it; asking for another one moves on to that one. Anything else the app
 * happens to be saying (the welcome greeting) makes way for the message.
 */
export function readAloud(text: string): "started" | "stopped" | "unsupported" | "empty" {
  if (typeof window === "undefined" || !("speechSynthesis" in window) || typeof SpeechSynthesisUtterance === "undefined") return "unsupported";
  const synth = window.speechSynthesis;
  const say = speakableText(text);
  const busy = synth.speaking || synth.pending;
  if (busy && reading !== null && (!say || say === reading)) {
    readSeq++;
    synth.cancel();
    reading = null;
    return "stopped";
  }
  if (!say) return "empty";
  const tag = readAloudTag(say, myLangs(), deviceLangs()[0] ?? "en-US");
  const u = new SpeechSynthesisUtterance(say);
  u.lang = tag;
  const voice = pickVoice(synth.getVoices(), tag);
  if (voice) u.voice = voice;
  const done = () => {
    if (reading === say) reading = null;
  };
  u.onend = done;
  u.onerror = done;
  reading = say;
  const seq = ++readSeq;
  if (busy) {
    // Moving on from something else: some browsers drop an utterance queued in the same breath as a cancel.
    synth.cancel();
    setTimeout(() => {
      if (readSeq === seq && reading === say) synth.speak(u);
    }, 80);
  } else {
    synth.speak(u);
  }
  return "started";
}
