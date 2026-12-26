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

import { useEffect, useRef, useState } from "react";
import { create } from "zustand";
import { toast } from "@/store/app";
import { cn } from "@/lib/utils";
import { deviceSpeechLang } from "@/lib/voiceTyping";
import { usePrefs } from "@/lib/prefs";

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
  onerror: (() => void) | null;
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
  const aliveRef = useRef(false);

  useEffect(() => {
    if (!enabled) return;
    const Ctor = recognitionCtor();
    setSupported(!!Ctor);
    if (!Ctor) {
      toast("Live captions aren't supported in this browser", "error");
      return;
    }
    aliveRef.current = true;
    let rec: Recognition | null = null;
    try {
      rec = new Ctor();
      rec.continuous = true;
      rec.interimResults = true;
      // A dictation language fixed in Settings → Chat is used here too; Auto keeps the device language.
      rec.lang = deviceSpeechLang(usePrefs.getState().voiceLang, navigator.language);
      rec.onresult = (e) => {
        let text = "";
        for (let i = e.resultIndex; i < e.results.length; i++) text += e.results[i][0]?.transcript ?? "";
        setLine(text.trim().slice(0, 180));
      };
      rec.onend = () => {
        // Chrome stops recognition periodically — restart while enabled.
        if (aliveRef.current) {
          try {
            rec?.start();
          } catch {
            /* already running */
          }
        }
      };
      rec.onerror = () => {
        /* permission/quiet errors just pause captions */
      };
      recRef.current = rec;
      rec.start();
    } catch {
      setSupported(false);
    }
    return () => {
      aliveRef.current = false;
      try {
        rec?.stop();
      } catch {
        /* ignore */
      }
      recRef.current = null;
      setLine("");
    };
  }, [enabled, setSupported]);

  if (!enabled || !line) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-28 z-40 flex justify-center px-4" aria-live="polite">
      <p className={cn("max-w-xl rounded-2xl bg-black/75 px-4 py-2 text-center text-sm font-semibold text-white shadow-xl ring-1 ring-white/15 backdrop-blur")}>
        <span className="mr-2 rounded-full bg-white/15 px-1.5 py-0.5 text-[9px] font-black tracking-wider text-white/70 uppercase">CC beta · you</span>
        {line}
      </p>
    </div>
  );
}
