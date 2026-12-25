"use client";

import { useEffect, useRef, useState } from "react";
import { AudioLines, Square } from "lucide-react";
import { toast } from "@/store/app";
import { usePrefs } from "@/lib/prefs";
import {
  classifyMicError,
  dictationEngine,
  micCheckMessage,
  nativeDeniedMessage,
  nativePermissionGranted,
  nativeSpeechPlugin,
  nativeUnavailableMessage,
  otherVoiceLang,
  recognitionBlockedMessage,
  resolveVoiceLang,
  utteranceStep,
  voiceErrorIsFatal,
  voiceErrorMessage,
  voiceLangShort,
  type DictationEngine,
  type NativeSpeechPlugin,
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
 * Two engines, one UI (1.95.0):
 *  - NATIVE (inside the Capacitor shell): the community
 *    SpeechRecognition plugin. This is the only path that works in the
 *    iOS app — WKWebView's webkitSpeechRecognition never makes the
 *    native SFSpeechRecognizer authorization call, so the app never
 *    appeared under iOS Settings → Privacy & Security → Speech
 *    Recognition and every session was refused. The plugin's
 *    requestPermissions() makes that native call (registering Nexus in
 *    the Settings list) and its partial results stream into the same
 *    popover/draft flow.
 *  - WEB (browsers): the Web Speech API, unchanged from 1.92/1.94 —
 *    getUserMedia preflight first so the mic prompt fires and failures
 *    are named exactly.
 *
 * Neither engine truly auto-detects language: the Settings → Chat
 * preference (Auto / English / Hungarian) picks the recognition
 * language — Auto follows the device locale — and the popover carries
 * a one-tap EN/HU switch. Where neither engine exists, the button
 * renders nothing and Settings → Chat says why — never a dead button.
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
  const [engine] = useState<DictationEngine>(() => dictationEngine(typeof window !== "undefined" ? window : null));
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
  // Native engine session state (1.95.0).
  const nativeRef = useRef<NativeSpeechPlugin | null>(null);
  const nativePartialRef = useRef("");

  const stop = () => {
    wantRef.current = false;
    const rec = recRef.current;
    recRef.current = null;
    try {
      rec?.stop();
    } catch {
      /* already stopped */
    }
    if (nativeRef.current) {
      const plugin = nativeRef.current;
      // Commit whatever utterance was in flight, then end the session.
      const commit = nativePartialRef.current.trim();
      nativePartialRef.current = "";
      if (commit) onFinalRef.current(commit);
      void plugin.stop().catch(() => undefined);
      void plugin.removeAllListeners().catch(() => undefined);
      nativeRef.current = null;
    }
    setListening(false);
    setInterim("");
  };

  /* ── Web Speech engine ──────────────────────────────────────────── */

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
   * Microphone preflight (1.94.0, web engine only): ask getUserMedia
   * for the mic BEFORE recognition starts. This fires the permission
   * prompt, proves a microphone actually exists, and lets every failure
   * be named precisely instead of "denied or not detected". The tracks
   * are stopped immediately — recognition opens its own stream. The
   * native engine skips this: its own permission request covers mic +
   * speech together, natively.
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

  /* ── Native engine (Capacitor plugin, 1.95.0) ───────────────────── */

  const startNativeListen = async (plugin: NativeSpeechPlugin): Promise<boolean> => {
    try {
      await plugin.start({ language: langRef.current, partialResults: true, popup: false, maxResults: 5 });
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err ?? "");
      toast(/permission|denied|not authorized/i.test(msg) ? nativeDeniedMessage() : nativeUnavailableMessage(), "error");
      return false;
    }
  };

  const startNative = async () => {
    const plugin = nativeSpeechPlugin(typeof window !== "undefined" ? window : null);
    if (!plugin) return;
    try {
      const avail = await plugin.available().catch(() => ({ available: true }));
      if (!avail.available) {
        toast(nativeUnavailableMessage(), "error");
        return;
      }
      // THE fix: request the native authorization if it isn't granted
      // yet. This call is what registers Nexus under iOS Settings →
      // Privacy & Security → Speech Recognition — the web API never
      // could. Denied → name the exact Settings switches.
      let perms = await plugin.checkPermissions().catch(() => null);
      if (!nativePermissionGranted(perms)) {
        perms = await plugin.requestPermissions().catch(() => null);
      }
      if (!nativePermissionGranted(perms)) {
        toast(nativeDeniedMessage(), "error");
        return;
      }
    } catch {
      toast(nativeUnavailableMessage(), "error");
      return;
    }

    nativeRef.current = plugin;
    nativePartialRef.current = "";
    await plugin.removeAllListeners().catch(() => undefined);
    await plugin.addListener("partialResults", (data) => {
      const best = data.matches?.[0] ?? "";
      const step = utteranceStep(nativePartialRef.current, best);
      if (step.commit) onFinalRef.current(step.commit);
      nativePartialRef.current = step.current;
      setInterim(step.current);
    });
    await plugin.addListener("listeningState", (data) => {
      if (data.status !== "stopped") return;
      // The recognizer ended an utterance (a pause) or the session:
      // commit what was in flight, then either pick the session back
      // up (same restart pattern as the web engine — this is also how
      // the EN/HU switch lands) or close out.
      const commit = nativePartialRef.current.trim();
      nativePartialRef.current = "";
      if (commit) onFinalRef.current(commit);
      if (wantRef.current && nativeRef.current) {
        void startNativeListen(nativeRef.current);
      } else {
        setListening(false);
        setInterim("");
      }
    });

    wantRef.current = true;
    if (await startNativeListen(plugin)) {
      setListening(true);
    } else {
      wantRef.current = false;
      nativeRef.current = null;
      void plugin.removeAllListeners().catch(() => undefined);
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
      if (engine === "native") {
        await startNative();
        return;
      }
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
    if (wantRef.current && nativeRef.current) {
      // Native: stopping fires listeningState "stopped", whose handler
      // commits the in-flight utterance and restarts in the new language.
      void nativeRef.current.stop().catch(() => undefined);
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
      if (nativeRef.current) {
        const plugin = nativeRef.current;
        nativeRef.current = null;
        void plugin.stop().catch(() => undefined);
        void plugin.removeAllListeners().catch(() => undefined);
      }
    },
    [],
  );

  if (!enabled || engine === "none") return null;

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
