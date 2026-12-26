"use client";

import { useEffect, useMemo, useState } from "react";
import { X } from "lucide-react";
import { setPref, usePrefs } from "@/lib/prefs";
import { useLang } from "@/lib/i18n/store";
import { MY_LANGS_MAX, SPEECH_LANGS, resolveMyLangs, speechLangByTag } from "@/lib/speechLangs";
import { nativeSupportedLocales } from "@/lib/speechSession";
import { engineForLang, offeredSpeechLangs, serverSpeechReady } from "@/lib/speechServer";
import { VOICE_LANG_AUTO, cleanVoiceLangPref, dictationEngine, nativeSpeechPlugin } from "@/lib/voiceTyping";
import { isNativeApp } from "@/lib/useMobile";
import { Select, Toggle } from "./settingsUi";

/**
 * Settings → Chat → everything under the "Voice typing" switch (1.100.0):
 * which engine this device uses, the listening language (Auto or one
 * language), the person's own languages and spoken punctuation. Kept out of
 * MoreSettings so the dictation copy lives in one place. 1.102.0: dictation
 * no longer translates, and languages the device's recognizer lacks are
 * listed when the Nexus server recognises speech.
 */
export default function VoiceTypingSettings() {
  const voiceLang = usePrefs((s) => s.voiceLang);
  const voiceLangs = usePrefs((s) => s.voiceLangs);
  const punctuation = usePrefs((s) => s.voicePunctuation);
  const appLang = useLang((s) => s.lang);
  const win = typeof window !== "undefined" ? window : null;
  const engine = dictationEngine(win);
  const [supported, setSupported] = useState<string[] | null>(null);
  const [serverReady, setServerReady] = useState(false);

  useEffect(() => {
    let alive = true;
    void serverSpeechReady().then((ok) => {
      if (alive) setServerReady(ok);
    });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (engine !== "native") return;
    let alive = true;
    void nativeSupportedLocales(nativeSpeechPlugin(window)).then((list) => {
      if (alive) setSupported(list);
    });
    return () => {
      alive = false;
    };
  }, [engine]);

  const available = useMemo(() => offeredSpeechLangs(engine, supported, serverReady), [engine, supported, serverReady]);
  const onServer = available.filter((l) => engineForLang(l.tag, engine, supported, serverReady) === "server").length;
  const all = new Set(SPEECH_LANGS.map((l) => l.code)).size;
  const here = new Set(available.map((l) => l.code)).size;
  const devices = typeof navigator === "undefined" ? [] : navigator.languages?.length ? [...navigator.languages] : [navigator.language];
  const mine = resolveMyLangs(voiceLangs, devices, appLang).filter((tag) => available.some((l) => l.tag === tag));
  const own = voiceLangs.length > 0;
  const pref = cleanVoiceLangPref(voiceLang);
  const label = (tag: string) => {
    const l = speechLangByTag(tag);
    return l ? (l.name === l.en ? l.name : `${l.name} · ${l.en}`) : tag;
  };
  const addable = available.filter((l) => !mine.includes(l.tag));

  if (available.length === 0) {
    return (
      <p className="border-b border-line/60 py-3 text-sm text-sub">
        {isNativeApp()
          ? "Voice typing isn't available in this Nexus app build — this shell predates the native speech-recognition plugin, so the dictation mic stays hidden here. It works in Safari, and the current app build enables it here (the first dictation tap asks for speech permission natively, which also lists Nexus under iOS Settings → Privacy & Security → Speech Recognition)."
          : "Voice typing isn't available in this browser — it doesn't provide speech recognition, so the dictation mic stays hidden here. Try Nexus in Chrome, Edge or Safari instead."}
      </p>
    );
  }

  return (
    <>
      <p className="border-b border-line/60 py-3 text-sm text-sub">
        <span className="font-medium text-txt">Dictation engine: </span>
        {engine === "native"
          ? "Apple speech recognition (in-app). Nexus is listed under iOS Settings → Privacy & Security → Speech Recognition, where you can allow or revoke it any time."
          : engine === "web"
            ? "Web Speech (browser). Dictation runs through this browser's speech recognition."
            : "The Nexus server. This browser has no speech recognition of its own, so what you say is sent to the Nexus server a phrase at a time, which passes it to a speech-recognition service, and is typed a moment later. Nexus doesn't keep the audio."}{" "}
        Dictation types what you say, in the language you say it in.
        {engine !== "none" && onServer > 0 ? ` ${onServer} of the languages below are not on this device: what you say in them is sent to the Nexus server a phrase at a time, which passes it to a speech-recognition service (Nexus doesn't keep the audio). The listening panel says so when it happens.` : ""}
        {engine === "native" && !serverReady && here < all ? ` This device's recognizer has ${here} of Nexus's ${all} dictation languages; the others need the Nexus server's speech recognition, which isn't turned on.` : ""}
      </p>

      <div className="flex items-center justify-between gap-4 border-b border-line/60 py-3">
        <span>
          <span className="block font-medium">Voice typing language</span>
          <span className="block text-sm text-sub">
            Speech recognition can&apos;t tell which language you are speaking, so it has to be given one. Auto picks it for each chat: the language you chose there last, the text already in the message box, the language you write in that chat, then your Nexus and device language. Or pick one language to always use.
          </span>
        </span>
        <div className="w-44 shrink-0">
          <Select
            value={available.some((l) => l.tag === pref) ? pref : VOICE_LANG_AUTO}
            onChange={(v) => setPref("voiceLang", cleanVoiceLangPref(v))}
            options={[{ value: VOICE_LANG_AUTO, label: "Auto (per chat)" }, ...available.map((l) => ({ value: l.tag, label: label(l.tag) }))]}
          />
        </div>
      </div>

      <div className="border-b border-line/60 py-3" data-voice-mylangs="">
        <span className="block font-medium">Your languages</span>
        <span className="block text-sm text-sub">
          Auto chooses between these, and one tap in the listening panel switches to the next one. {own ? "" : "Taken from your device until you change them. "}
          {available.length} dictation {available.length === 1 ? "locale is" : "locales are"} available{engine === "native" ? " on this device" : ""}.
        </span>
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {mine.map((tag) => (
            <span key={tag} className="inline-flex min-h-8 items-center gap-1 rounded-full bg-rail py-1 pr-1 pl-3 text-sm">
              {label(tag)}
              <button
                type="button"
                disabled={mine.length <= 1}
                onClick={() => setPref("voiceLangs", mine.filter((t) => t !== tag))}
                className="grid size-6 place-items-center rounded-full text-sub transition hover:bg-white/10 hover:text-txt disabled:opacity-30"
                aria-label={`Remove ${label(tag)} from your languages`}
              >
                <X className="size-3.5" />
              </button>
            </span>
          ))}
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {mine.length < MY_LANGS_MAX && addable.length > 0 && (
            <div className="w-56 max-w-full">
              <Select
                value=""
                onChange={(v) => {
                  if (v) setPref("voiceLangs", [...mine, v]);
                }}
                options={[{ value: "", label: "Add a language…" }, ...[...addable].sort((a, b) => a.en.localeCompare(b.en)).map((l) => ({ value: l.tag, label: label(l.tag) }))]}
              />
            </div>
          )}
          {own && (
            <button type="button" onClick={() => setPref("voiceLangs", [])} className="rounded-md px-3 py-2 text-sm text-sub transition hover:bg-white/10 hover:text-txt">
              Use my device languages
            </button>
          )}
        </div>
      </div>

      <Toggle
        label="Spoken punctuation"
        hint="Say “comma”, “question mark” or “new line” to type them, and start each sentence with a capital letter. Works in English, Hungarian, German, Spanish, French, Italian, Portuguese, Dutch and Polish."
        checked={punctuation}
        onChange={(v) => setPref("voicePunctuation", v)}
      />

    </>
  );
}
