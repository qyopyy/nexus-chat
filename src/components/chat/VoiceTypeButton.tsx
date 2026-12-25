"use client";

import { useEffect, useRef, useState } from "react";
import { AudioLines, Square } from "lucide-react";
import { toast } from "@/store/app";
import { usePrefs } from "@/lib/prefs";
import {
  classifyMicError,
  micCheckMessage,
  otherVoiceLang,
  recognitionBlockedMessage,
  resolveVoiceLang,
  speechRecognitionSupported,
  voiceErrorIsFatal,
  voiceErrorMessage,
  voiceLangShort,
  type VoiceLang,
} from "@/lib/voiceTyping";
import { isNativeApp } from "@/lib/useMobile";
import { cn } from "@/lib/utils";

/**
 * Voice typing (1.92.0) — the SECOND microphone in the composer, next to
 * the voice-message mic (which keeps its own job). Tap it and speak:
 * final results are typed into the draft at the caret via onFinal; the
 * text is NEVER auto-sent. Interim words show live in the popover only.
 *
 * Runs the Web Speech API. It does not truly auto-detect language:
 * the Settings → Chat preference (Auto / English / Hungarian) picks the
 * recognition language — Auto follows the device locale — and the
 * popover carries a one-tap EN/HU switch. Where the platform exposes no
 * SpeechRecognition at all (some in-app web views), the button renders
 * nothing and Settings → Chat says why — never a dead button.
 *
 * 1.94.0: starting dictation first runs a getUserMedia preflight (see
 * preflightMic below) so the mic prompt fires and failures are named
 * exactly. In the iOS shell, recognition additionally needs the app's
 * NSSpeechRecognitionUsageDescription — shells built before 1.94.0 lack
 * it and iOS refuses recognition no matter what the web side does.
 */

type SRResultItem = { isFinal: boolean; 0: { transcript: string } };
type SREvent = { resultIndex: number; results: ArrayLike<SRResultItem> };
type SR = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: SREvent) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
};
type SRCtor = new () => SR;

const getCtor = (): SRCtor | null => {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: SRCtor; webkitSpeechRecognition?: SRCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};

export default function VoiceTypeButton({
  onFinal,
  stopSignal = 0,
}: {
  /** Called with each FINAL transcript chunk; the composer merges it into the draft at the caret. */
  onFinal: (spoken: string) => void;
  /** Bump this (e.g. on send) to stop any running dictation session. */
  stopSignal?: number;
}) {
  const enabled = usePrefs((s) => s.voiceTyping);
  const langPref = usePrefs((s) => s.voiceLang);
  const [supported] = useState(() => speechRecognitionSupported(typeof window !== "undefined" ? window : null));
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const [lang, setLang] = useState<VoiceLang>(() =>
    resolveVoiceLang(langPref, typeof navigator !== "undefined" ? navigator.language : null),
  );
  const recRef = useRef<SR | null>(null);
  const wantRef = useRef(false);
  // 1.94.0: the mic preflight (getUserMedia) result. When it passed but
  // recognition still refuses, the blocker is speech-recognition
  // permission, not the microphone — the error copy says so.
  const micOkRef = useRef(false);
  const startingRef = useRef(false);
  const [starting, setStarting] = useState(false);
  const langRef = useRef(lang);
  langRef.current = lang;
  const onFinalRef = useRef(onFinal);
  onFinalRef.current = onFinal;

  const stop = () => {
    wantRef.current = false;
    const rec = recRef.current;
    recRef.current = null;
    try {
      rec?.stop();
    } catch {
      /* already stopped */
    }
    setListening(false);
    setInterim("");
  };

  const start = () => {
    const Ctor = getCtor();
    if (!Ctor) return;
    try {
      const rec = new Ctor();
      rec.lang = langRef.current;
      rec.continuous = true;
      rec.interimResults = true;
      rec.onresult = (e) => {
        let interimText = "";
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const r = e.results[i];
          const transcript = r[0]?.transcript ?? "";
          if (r.isFinal) {
            const finalText = transcript.trim();
            if (finalText) onFinalRef.current(finalText);
          } else {
            interimText += transcript;
          }
        }
        setInterim(interimText);
      };
      rec.onerror = (e) => {
        // Mic verified working but recognition refuses → the blocker is
        // speech-recognition permission/service, not the microphone.
        const message =
          (e.error === "not-allowed" || e.error === "service-not-allowed") && micOkRef.current
            ? recognitionBlockedMessage(isNativeApp())
            : voiceErrorMessage(e.error);
        if (voiceErrorIsFatal(e.error) || e.error === "no-speech" || e.error === "network") {
          // End the session: a fatal error won't fix itself, and riding
          // through no-speech/network by restarting would spam toasts.
          wantRef.current = false;
          setListening(false);
          setInterim("");
        }
        if (message) toast(message, "error");
      };
      rec.onend = () => {
        if (recRef.current === rec) recRef.current = null;
        if (wantRef.current) {
          // The engine ended on its own (a long pause): pick the session
          // back up, in whatever language is current — this is also how
          // the EN/HU quick switch takes effect mid-session.
          start();
        } else {
          setListening(false);
          setInterim("");
        }
      };
      recRef.current = rec;
      rec.start();
      setListening(true);
    } catch {
      wantRef.current = false;
      setListening(false);
      toast("Dictation couldn't start on this device.", "error");
    }
  };

  /**
   * Microphone preflight (1.94.0): ask getUserMedia for the mic BEFORE
   * recognition starts. This fires the native permission prompt (in the
   * iOS shell it never fired when recognition was started cold, so the
   * first tap just failed), proves a microphone actually exists, and
   * lets every failure be named precisely instead of "denied or not
   * detected". The tracks are stopped immediately — recognition opens
   * its own stream. Returns true when dictation may proceed.
   */
  const preflightMic = async (): Promise<boolean> => {
    const md = typeof navigator !== "undefined" ? navigator.mediaDevices : undefined;
    if (!md?.getUserMedia) {
      // No media-devices API at all (insecure context / very old shell):
      // let recognition try anyway rather than blocking a working setup.
      return true;
    }
    try {
      const stream = await md.getUserMedia({ audio: true });
      stream.getTracks().forEach((t) => t.stop());
      micOkRef.current = true;
      return true;
    } catch (err) {
      const name = err && typeof err === "object" && "name" in err ? String((err as { name: unknown }).name) : null;
      const message = micCheckMessage(classifyMicError(name));
      if (message) toast(message, "error");
      return false;
    }
  };

  const toggle = async () => {
    if (listening || wantRef.current) {
      stop();
      return;
    }
    if (startingRef.current) return;
    startingRef.current = true;
    setStarting(true);
    try {
      if (!(await preflightMic())) return;
      wantRef.current = true;
      start();
    } finally {
      startingRef.current = false;
      setStarting(false);
    }
  };

  const switchLang = () => {
    const next = otherVoiceLang(langRef.current);
    setLang(next);
    langRef.current = next;
    if (wantRef.current && recRef.current) {
      // End the current engine; onend restarts it in the new language.
      try {
        recRef.current.stop();
      } catch {
        /* onend restart still applies */
      }
    }
  };

  // Send (or any stopSignal bump) ends the session.
  const firstSignal = useRef(stopSignal);
  useEffect(() => {
    if (stopSignal !== firstSignal.current) stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stopSignal]);

  // Escape stops dictation (the composer's own Escape handling is untouched).
  useEffect(() => {
    if (!listening) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") stop();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listening]);

  // Leaving the chat / unmounting always stops the mic.
  useEffect(
    () => () => {
      wantRef.current = false;
      const rec = recRef.current;
      recRef.current = null;
      try {
        rec?.abort();
      } catch {
        /* noop */
      }
    },
    [],
  );

  if (!enabled || !supported) return null;

  return (
    <div className="relative shrink-0">
      {listening && (
        <div className="absolute right-0 bottom-full z-30 mb-2 w-72 max-w-[80vw] rounded-2xl border border-line bg-rail p-3 shadow-xl" role="status" aria-live="polite">
          <div className="flex items-center gap-2">
            <span className="relative flex size-2.5 shrink-0">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-dnd opacity-75" />
              <span className="relative inline-flex size-2.5 rounded-full bg-dnd" />
            </span>
            <span className="min-w-0 flex-1 truncate text-sm font-semibold">Listening… speak now</span>
            <button
              type="button"
              onClick={switchLang}
              className="shrink-0 rounded-full bg-white/10 px-2 py-0.5 text-[11px] font-black tracking-wide transition hover:bg-white/20"
              title={`Dictation language: ${lang === "hu-HU" ? "Hungarian" : "English"} — tap to switch`}
              aria-label={`Switch dictation language (currently ${voiceLangShort(lang)})`}
            >
              {voiceLangShort(lang)} ⇄ {voiceLangShort(otherVoiceLang(lang))}
            </button>
            <button
              type="button"
              onClick={stop}
              className="grid size-7 shrink-0 place-items-center rounded-full bg-dnd/20 text-dnd transition hover:bg-dnd/30"
              title="Stop dictation"
              aria-label="Stop dictation"
            >
              <Square className="size-3.5 fill-current" />
            </button>
          </div>
          <p className="mt-2 min-h-5 text-sm text-sub italic">{interim || "Your words will appear here as you speak, then land in the message box."}</p>
          <p className="mt-1 text-[11px] text-sub/80">Final words are typed into the draft — nothing is sent until you tap Send.</p>
        </div>
      )}
      <button
        type="button"
        onClick={toggle}
        aria-pressed={listening}
        aria-busy={starting}
        aria-label={listening ? "Stop voice typing" : "Voice typing — speak and it types into the message box"}
        title={listening ? "Stop voice typing" : "Voice typing (speech to text)"}
        className={cn(
          "grid size-11 place-items-center rounded-full transition active:scale-90",
          listening ? "animate-pulse bg-dnd text-white" : "bg-side text-sub hover:text-accent",
          starting && "animate-pulse opacity-70",
        )}
      >
        <AudioLines className="size-[22px]" />
      </button>
    </div>
  );
}
