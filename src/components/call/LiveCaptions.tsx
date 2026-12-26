"use client";

/**
 * Live captions for calls (v1.66.0, beta) — on-device speech recognition of
 * YOUR OWN microphone via the Web Speech API, shown as a caption line over
 * the call. Nothing is recorded, sent, or stored: recognition runs locally
 * in the browser and the text never leaves this device. It captions only
 * your voice — other participants' speech is not transcribed (their audio
 * never passes through this recognizer). Off by default; browsers without
 * the API show an honest "not supported" note when toggled.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { create } from "zustand";
import { toast } from "@/store/app";
import { cn } from "@/lib/utils";
import { deviceSpeechLang, voiceLangName, voiceLangShort } from "@/lib/voiceTyping";
import { usePrefs } from "@/lib/prefs";
import { useLang } from "@/lib/i18n/store";
import { matchSpeechLang, nextSpeechLang, resolveMyLangs, speechLangByTag } from "@/lib/speechLangs";

const CAPTION_LANG_KEY = "nexus.call.captionsLang";

type CaptionState = { enabled: boolean; supported: boolean | null; setEnabled: (v: boolean) => void; setSupported: (v: boolean) => void };

export const useCaptions = create<CaptionState>((set) => ({
  enabled: false,
  supported: null,
  setEnabled: (enabled) => {
    try {
      localStorage.setItem("nexus.call.captions", enabled ? "1" : "0");
    } catch {
      /* ignore */
    }
    set({ enabled });
  },
  setSupported: (supported) => set({ supported }),
}));

/** Restore the saved preference once (module scope, client only). */
if (typeof window !== "undefined") {
  try {
    if (localStorage.getItem("nexus.call.captions") === "1") useCaptions.setState({ enabled: true });
  } catch {
    /* ignore */
  }
}

type Recognition = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start: () => void;
  stop: () => void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e?: { error?: string }) => void) | null;
};

function recognitionCtor(): (new () => Recognition) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function LiveCaptionsOverlay() {
  const enabled = useCaptions((s) => s.enabled);
  const setSupported = useCaptions((s) => s.setSupported);
  const [line, setLine] = useState("");
  const recRef = useRef<Recognition | null>(null);
  // 1.101.0: captions can be switched between your languages during a call.
  // Recognition cannot tell which one is being spoken, so the chip on the
  // caption walks through them; the choice is kept on this device.
  const voicePref = usePrefs((s) => s.voiceLang);
  const chosen = usePrefs((s) => s.voiceLangs);
  const appLang = useLang((s) => s.lang);
  const [picked, setPicked] = useState<string | null>(() => {
    try {
      return speechLangByTag(localStorage.getItem(CAPTION_LANG_KEY))?.tag ?? null;
    } catch {
      return null;
    }
  });
  const device = typeof navigator === "undefined" ? "en-US" : navigator.language || "en-US";
  const lang = picked ?? deviceSpeechLang(voicePref, device);
  const mine = useMemo(() => resolveMyLangs(chosen, typeof navigator === "undefined" ? [] : (navigator.languages ?? []), appLang), [chosen, appLang]);
  const next = nextSpeechLang(matchSpeechLang(lang)?.tag ?? lang, mine);
  const cycle = () => {
    if (!next) return;
    setPicked(next);
    setLine("");
    try {
      localStorage.setItem(CAPTION_LANG_KEY, next);
    } catch {
      /* this call only */
    }
  };

  useEffect(() => {
    if (!enabled) return;
    const Ctor = recognitionCtor();
    setSupported(!!Ctor);
    if (!Ctor) {
      toast("Live captions aren't supported in this browser", "error");
      return;
    }
    // Each run owns its recognizer. One that has been replaced (captions turned off, or
    // another language picked) must never start again, so this flag is not shared.
    let alive = true;
    let rec: Recognition | null = null;
    try {
      rec = new Ctor();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = lang;
      rec.onresult = (e) => {
        let text = "";
        for (let i = e.resultIndex; i < e.results.length; i++) text += e.results[i][0]?.transcript ?? "";
        setLine(text.trim().slice(0, 180));
      };
      rec.onend = () => {
        // Chrome stops recognition periodically — restart while enabled.
        if (alive) {
          try {
            rec?.start();
          } catch {
            /* already running */
          }
        }
      };
      rec.onerror = (e) => {
        // A language this device cannot recognise would otherwise fail and restart without end.
        if (e?.error === "language-not-supported" && alive) {
          alive = false;
          toast(`Captions aren't available in ${voiceLangName(lang)} on this device`, "error");
        }
        /* permission/quiet errors just pause captions */
      };
      recRef.current = rec;
      rec.start();
    } catch {
      setSupported(false);
    }
    return () => {
      alive = false;
      try {
        rec?.stop();
      } catch {
        /* ignore */
      }
      recRef.current = null;
      setLine("");
    };
  }, [enabled, setSupported, lang]);

  if (!enabled) return null;
  // With several languages the chip stays up between captions, so the language can be changed when nothing is being understood.
  if (!line && !next) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-28 z-40 flex justify-center px-4">
      <p className={cn("max-w-xl rounded-2xl bg-black/75 text-center text-sm font-semibold text-white shadow-xl ring-1 ring-white/15 backdrop-blur", line ? "px-4 py-2" : "px-2 py-1.5")} data-captions="">
        <button
          type="button"
          onClick={cycle}
          disabled={!next}
          className={cn("pointer-events-auto rounded-full bg-white/15 px-1.5 py-0.5 text-[9px] font-black tracking-wider text-white/80 uppercase transition enabled:hover:bg-white/25", line && "mr-2")}
          aria-label={next ? `Captions are in ${voiceLangName(lang)}. Switch to ${voiceLangName(next)}` : `Captions are in ${voiceLangName(lang)}`}
          title={next ? `Switch captions to ${voiceLangName(next)}` : undefined}
          data-captions-lang={lang}
        >
          CC beta · you · {voiceLangShort(lang)}
        </button>
        <span aria-live="polite">{line}</span>
      </p>
    </div>
  );
}
