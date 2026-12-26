"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AudioLines, Check, ChevronDown, Languages, Repeat, Search, Square, Undo2 } from "lucide-react";
import { toast, useApp } from "@/store/app";
import { useChat } from "@/store/chat";
import { usePrefs } from "@/lib/prefs";
import { useLang } from "@/lib/i18n/store";
import {
  cleanVoiceLangPref,
  dictationEngine,
  languageUnavailableMessage,
  micCheckMessage,
  nativeDeniedMessage,
  nativeSpeechPlugin,
  nativeUnavailableMessage,
  recognitionBlockedMessage,
  spokenPunctuation,
  voiceErrorMessage,
  appleKeyboard,
  dictationShortcutLabel,
  isDictationShortcut,
  voiceLangName,
  voiceLangShort,
  voiceLoopMessage,
  type DictationEngine,
} from "@/lib/voiceTyping";
import { CHAT_LANG_KEY, CHAT_TRANSLATE_KEY, VOICE_CHAT_EVENT, readChatMap, rememberChat } from "@/lib/speechChat";
import {
  chooseSpeechLang,
  langReasonText,
  nextSpeechLang,
  resolveMyLangs,
  speechCode,
  speechCodeNative,
  speechLangByTag,
  supportedSpeechLangs,
  translationLangs,
  type LangChoice,
  type SpeechLang,
} from "@/lib/speechLangs";
import {
  DictationSession,
  nativeDriver,
  nativeSupportedLocales,
  webDriver,
  type SessionState,
  type SpeechProblem,
  type WebRecognition,
} from "@/lib/speechSession";
import { isTranslateTarget, needsTranslation, translateSpoken } from "@/lib/speechTranslate";
import { translateReady, translateSupported, translateText } from "@/lib/chatTranslate";
import { isNativeApp } from "@/lib/useMobile";
import { cn } from "@/lib/utils";

/**
 * Voice typing — the SECOND microphone in the composer, next to the
 * voice-message mic (which keeps its own job). Tap it and speak: finished
 * sentences are typed into the draft at the caret via onFinal; the text is
 * NEVER auto-sent. Words in progress show in the panel only.
 *
 * 1.100.0 rebuilt it on lib/speechSession (one session over either engine)
 * and lib/speechLangs:
 *  - 44 dictation locales instead of English/Hungarian. In the iPhone app
 *    the list is narrowed to what Apple's recognizer reports for the device.
 *  - Auto chooses the language per chat (this chat's last choice, the text
 *    in the box, the language written here, then app and device language)
 *    and the panel says why. No engine can detect the spoken language, so
 *    this is a choice made FOR the person, never a claim of detection.
 *  - One tap walks the person's own languages; the list has all of them.
 *  - Translate: speak one language, have another typed (per chat).
 *  - Undo takes back the last dictated words.
 * Where neither engine exists the button renders nothing and Settings →
 * Chat says why — never a dead button.
 */

/** How long the mic must be held before it turns into push-to-talk. */
const HOLD_MS = 350;

function problemMessage(p: SpeechProblem): string | null {
  switch (p.kind) {
    case "mic":
      return micCheckMessage(p.check);
    case "blocked":
      return recognitionBlockedMessage(isNativeApp());
    case "denied":
      return nativeDeniedMessage();
    case "unavailable":
      return nativeUnavailableMessage();
    case "language":
      return languageUnavailableMessage(voiceLangName(p.tag));
    case "error":
      return voiceErrorMessage(p.code);
    case "loop":
      return voiceLoopMessage();
    default:
      return "Dictation couldn't start on this device.";
  }
}

type RecCtor = new () => WebRecognition;

function createRecognition(): WebRecognition | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: RecCtor; webkitSpeechRecognition?: RecCtor };
  const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  try {
    return Ctor ? new Ctor() : null;
  } catch {
    return null;
  }
}

/** Ask for the mic before recognition starts: fires the prompt and names a failure exactly. The stream is closed at once. */
async function openMic(): Promise<void> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  stream.getTracks().forEach((t) => t.stop());
}

const deviceLangs = (): string[] =>
  typeof navigator === "undefined" ? [] : navigator.languages?.length ? [...navigator.languages] : navigator.language ? [navigator.language] : [];

export default function VoiceTypeButton({
  conversationId,
  draft = "",
  onFinal,
  onUndo,
  stopSignal = 0,
  hotkey = false,
}: {
  /** The chat this composer belongs to: the language and translation choices are remembered per chat. */
  conversationId: string;
  /** What is in the message box now; Auto matches the language of a sentence already begun. */
  draft?: string;
  /** Called with each finished chunk; the composer merges it into the draft at the caret. */
  onFinal: (spoken: string) => void;
  /** Take back the last dictated chunk. Returns false when the draft has changed since. */
  onUndo?: () => boolean;
  /** Bump this (on send) to end the session and drop whatever was still in flight. */
  stopSignal?: number;
  /** Let the keyboard shortcut (Alt+M; Control+M on an Apple keyboard) start and stop dictation here. Only one button on screen should own it. */
  hotkey?: boolean;
}) {
  const enabled = usePrefs((s) => s.voiceTyping);
  const langPref = usePrefs((s) => s.voiceLang);
  const chosenLangs = usePrefs((s) => s.voiceLangs);
  const punctuation = usePrefs((s) => s.voicePunctuation);
  const appLang = useLang((s) => s.lang);
  const [engine] = useState<DictationEngine>(() => dictationEngine(typeof window !== "undefined" ? window : null));
  const [state, setState] = useState<SessionState>("idle");
  const [interim, setInterim] = useState("");
  const [choice, setChoice] = useState<LangChoice>({ tag: "en-US", reason: "device" });
  /** A switch made in the panel while Settings pins one language: this session only. */
  const [oneOff, setOneOff] = useState(false);
  const [panel, setPanel] = useState<null | "lang" | "translate">(null);
  const [query, setQuery] = useState("");
  const [supported, setSupported] = useState<string[] | null>(null);
  const [translateTo, setTranslateTo] = useState<string | null>(null);
  const [busy, setBusy] = useState(0);
  const [typed, setTyped] = useState(false);
  /** The language last picked by hand in this chat, for the badge on the idle mic. */
  const [chatLang, setChatLang] = useState<string | null>(null);
  /** True while the mic is held down as push-to-talk. */
  const [holding, setHolding] = useState(false);
  const holdRef = useRef<{ timer: ReturnType<typeof setTimeout> | null; held: boolean; skipClick: boolean }>({ timer: null, held: false, skipClick: false });

  const sessionRef = useRef<DictationSession | null>(null);
  const onFinalRef = useRef(onFinal);
  onFinalRef.current = onFinal;
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const translateRef = useRef<string | null>(null);
  translateRef.current = translateTo;
  const punctuationRef = useRef(punctuation);
  punctuationRef.current = punctuation;
  /** Chunks land in the order they were said, also when one is waiting on a translation. */
  const queueRef = useRef<Promise<void>>(Promise.resolve());
  /** Bumped on send and on unmount: work queued before it no longer types anything. */
  const epochRef = useRef(0);
  const warnedRef = useRef(false);

  // In the iPhone app, only offer what Apple's recognizer has on this device.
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

  // This chat's own choices: what it types in, and the language picked here by
  // hand. Read on opening the chat and again whenever either is changed.
  useEffect(() => {
    const read = () => {
      const saved = readChatMap(CHAT_TRANSLATE_KEY)[conversationId];
      setTranslateTo(isTranslateTarget(saved) ? saved : null);
      setChatLang(speechLangByTag(readChatMap(CHAT_LANG_KEY)[conversationId])?.tag ?? null);
    };
    read();
    window.addEventListener(VOICE_CHAT_EVENT, read);
    return () => window.removeEventListener(VOICE_CHAT_EVENT, read);
  }, [conversationId]);

  const available = useMemo(() => supportedSpeechLangs(supported), [supported]);
  const myLangs = useMemo(() => {
    const mine = resolveMyLangs(chosenLangs, deviceLangs(), appLang);
    const usable = mine.filter((tag) => available.some((l) => l.tag === tag));
    return usable.length ? usable : available.length ? [available[0].tag] : ["en-US"];
  }, [chosenLangs, appLang, available]);
  const pref = cleanVoiceLangPref(langPref);

  const type = (text: string) => {
    onFinalRef.current(text);
    setTyped(true);
  };

  const handleFinal = (text: string, lang: string) => {
    const said = punctuationRef.current ? spokenPunctuation(text, lang) : text;
    if (!said.trim() && !said.includes("\n")) return;
    const epoch = epochRef.current;
    const to = translateRef.current;
    if (!needsTranslation(lang, to)) {
      queueRef.current = queueRef.current
        .then(() => {
          if (epoch === epochRef.current) type(said);
        })
        .catch(() => undefined);
      return;
    }
    setBusy((n) => n + 1);
    queueRef.current = queueRef.current
      .then(async () => {
        const out = await translateSpoken(said, lang, to, {
          // The browser's own translator only when it already has this pair; never wait on a download.
          onDevice: translateSupported() ? async (t, target, from) => ((await translateReady(from, target)) ? translateText(t, target, from) : null) : undefined,
        });
        if (epoch !== epochRef.current) return;
        if (out.ok) {
          type(out.text);
          return;
        }
        // The words are never lost: typed as spoken, and said so once per session.
        type(said);
        if (!warnedRef.current) {
          warnedRef.current = true;
          toast(out.message, "error");
        }
      })
      .catch(() => undefined)
      .finally(() => setBusy((n) => Math.max(0, n - 1)));
  };
  const handleFinalRef = useRef(handleFinal);
  handleFinalRef.current = handleFinal;

  const session = (): DictationSession | null => {
    if (sessionRef.current) return sessionRef.current;
    const plugin = engine === "native" ? nativeSpeechPlugin(window) : null;
    const driver =
      engine === "native" && plugin
        ? nativeDriver({ plugin })
        : engine === "web"
          ? webDriver({ create: createRecognition, openMic: typeof navigator.mediaDevices?.getUserMedia === "function" ? openMic : undefined })
          : null;
    if (!driver) return null;
    sessionRef.current = new DictationSession(driver, {
      onState: setState,
      onInterim: setInterim,
      onFinal: (text, lang) => handleFinalRef.current(text, lang),
      onProblem: (p) => {
        setPanel(null);
        const message = problemMessage(p);
        if (message) toast(message, "error");
      },
    });
    return sessionRef.current;
  };

  const decide = (chatChoice: string | null): LangChoice => {
    const me = useApp.getState().userId;
    const recent = useChat
      .getState()
      .messages.filter((m) => m.conversation_id === conversationId && !m.deleted_at && !m.bot_name && m.content)
      .slice(-40)
      .reverse();
    return chooseSpeechLang({
      pref,
      myLangs,
      chatChoice,
      draft: draftRef.current,
      mine: recent.filter((m) => m.author_id === me).map((m) => m.content).slice(0, 8),
      theirs: recent.filter((m) => m.author_id !== me).map((m) => m.content).slice(0, 8),
      appLang,
    });
  };

  const usable = (tag: string) => available.some((l) => l.tag === tag);

  const toggle = async () => {
    const s = session();
    if (!s) return;
    if (s.active || state !== "idle") {
      setPanel(null);
      s.stop();
      return;
    }
    const saved = readChatMap(CHAT_LANG_KEY)[conversationId] ?? null;
    let next = decide(saved && usable(saved) ? saved : null);
    if (!usable(next.tag)) next = { tag: myLangs[0], reason: "device" };
    setChoice(next);
    setOneOff(false);
    setTyped(false);
    setPanel(null);
    setQuery("");
    warnedRef.current = false;
    await s.start(next.tag);
  };

  const pick = (tag: string) => {
    setPanel(null);
    setQuery("");
    if (tag === choice.tag) return;
    if (pref === "auto") {
      rememberChat(CHAT_LANG_KEY, conversationId, tag);
      setChoice({ tag, reason: "chat-choice" });
    } else {
      setOneOff(tag !== pref);
      setChoice({ tag, reason: "fixed" });
    }
    sessionRef.current?.setLanguage(tag);
  };

  const backToAuto = () => {
    rememberChat(CHAT_LANG_KEY, conversationId, null);
    const next = decide(null);
    setPanel(null);
    setQuery("");
    setChoice(next);
    sessionRef.current?.setLanguage(next.tag);
  };

  const pickTranslate = (code: string | null) => {
    setPanel(null);
    setQuery("");
    setTranslateTo(code);
    rememberChat(CHAT_TRANSLATE_KEY, conversationId, code);
  };

  const undo = () => {
    if (onUndo?.()) setTyped(false);
    else toast("The message box has changed since, so there is nothing to take back.", "info");
  };

  const toggleRef = useRef(toggle);
  toggleRef.current = toggle;

  // Push-to-talk: keep the mic held and it listens until you let go. A short
  // tap still switches dictation on and off as before.
  const holdDown = (e: React.PointerEvent) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const h = holdRef.current;
    h.held = false;
    h.skipClick = false;
    if (h.timer) clearTimeout(h.timer);
    h.timer = null;
    if (sessionRef.current?.active || state !== "idle") return;
    h.timer = setTimeout(() => {
      h.timer = null;
      h.held = true;
      setHolding(true);
      void toggleRef.current();
    }, HOLD_MS);
  };
  const holdUp = () => {
    const h = holdRef.current;
    if (h.timer) clearTimeout(h.timer);
    h.timer = null;
    if (!h.held) return;
    h.held = false;
    // The click that ends this press must not start dictation again. No click follows when the
    // finger slid off the button first, so the guard also lapses by itself.
    h.skipClick = true;
    setTimeout(() => {
      h.skipClick = false;
    }, 400);
    setHolding(false);
    setPanel(null);
    sessionRef.current?.stop();
  };
  const press = () => {
    if (holdRef.current.skipClick) {
      holdRef.current.skipClick = false;
      return;
    }
    void toggle();
  };

  // Dictation without reaching for the mouse: Alt+M, or Control+M on an Apple keyboard.
  const apple = useMemo(() => typeof navigator !== "undefined" && appleKeyboard(navigator.platform, navigator.userAgent), []);
  const micRef = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    if (!hotkey || !enabled || engine === "none") return;
    const onKey = (e: KeyboardEvent) => {
      const altGraph = typeof e.getModifierState === "function" && e.getModifierState("AltGraph");
      if (!isDictationShortcut({ code: e.code, altKey: e.altKey, ctrlKey: e.ctrlKey, metaKey: e.metaKey, shiftKey: e.shiftKey, repeat: e.repeat, altGraph }, apple)) return;
      // Only where the mic itself could be tapped: not while a sheet or a dialog covers the chat,
      // so the microphone never opens behind something else.
      const mic = micRef.current;
      if (!mic) return;
      const box = mic.getBoundingClientRect();
      const top = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
      if (!top || !mic.contains(top)) return;
      // The keys are spent here: players that listen for a plain M must not also mute.
      e.preventDefault();
      e.stopPropagation();
      void toggleRef.current();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [hotkey, enabled, engine, apple]);

  // Send ends the session and drops what was still in flight: after Send the box stays empty.
  const firstSignal = useRef(stopSignal);
  useEffect(() => {
    if (stopSignal === firstSignal.current) return;
    firstSignal.current = stopSignal;
    epochRef.current++;
    sessionRef.current?.cancel();
    setPanel(null);
    setTyped(false);
  }, [stopSignal]);

  const listening = state !== "idle";

  // Escape closes the open list first, then stops dictation.
  useEffect(() => {
    if (!listening) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (panel) setPanel(null);
      else sessionRef.current?.stop();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [listening, panel]);

  // Leaving the chat always closes the mic, and nothing queued types into the next one.
  useEffect(
    () => () => {
      epochRef.current++;
      if (holdRef.current.timer) clearTimeout(holdRef.current.timer);
      sessionRef.current?.cancel();
      sessionRef.current = null;
    },
    [],
  );

  if (!enabled || engine === "none") return null;

  const current = speechLangByTag(choice.tag);
  const name = current?.name ?? choice.tag;
  const next = nextSpeechLang(choice.tag, myLangs);
  const pinned = pref === "auto" && choice.reason === "chat-choice";
  const fixedName = pref === "auto" ? "" : voiceLangName(pref);
  const reason = oneOff ? `${name} for now. Settings is set to always use ${fixedName}.` : langReasonText(choice.reason, name);
  const spokenCode = speechCode(choice.tag);
  const translating = needsTranslation(choice.tag, translateTo);

  const q = query.trim().toLowerCase();
  const matches = (l: { name: string; en: string }) => !q || l.name.toLowerCase().includes(q) || l.en.toLowerCase().includes(q);
  const mine = myLangs.map((t) => speechLangByTag(t)).filter((l): l is SpeechLang => !!l && matches(l));
  const rest = [...available].filter((l) => !myLangs.includes(l.tag) && matches(l)).sort((a, b) => a.en.localeCompare(b.en));
  const targets = translationLangs().filter((l) => l.code !== spokenCode && matches(l));
  const myCodes = myLangs.map(speechCode);
  targets.sort((a, b) => Number(myCodes.includes(b.code)) - Number(myCodes.includes(a.code)) || a.en.localeCompare(b.en));

  // What this chat will do before the mic is even tapped: the language picked
  // here by hand, and the language it types in when that is not what is spoken.
  const badgeLang = pref === "auto" && chatLang && usable(chatLang) ? voiceLangShort(chatLang) : "";
  const badge = translateTo ? `${badgeLang}→${translateTo.toUpperCase()}` : badgeLang;
  const badgeLabel = translateTo ? `types in ${speechCodeNative(translateTo)}` : badgeLang ? `listens in ${voiceLangName(chatLang ?? "")}` : "";

  const chip = "inline-flex min-h-8 shrink-0 items-center gap-1 rounded-full bg-white/10 px-2.5 text-xs font-semibold transition hover:bg-white/20";
  const row = "flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm transition hover:bg-white/10";

  return (
    <div className="relative shrink-0">
      {state === "listening" && (
        <div
          className="absolute right-0 bottom-full z-30 mb-2 w-80 max-w-[88vw] rounded-2xl border border-line bg-rail p-3 shadow-xl"
          role="dialog"
          aria-label="Voice typing"
          data-voice-panel=""
        >
          <div className="flex items-center gap-2">
            <span className="relative flex size-2.5 shrink-0">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-dnd opacity-75" />
              <span className="relative inline-flex size-2.5 rounded-full bg-dnd" />
            </span>
            <span className="min-w-0 flex-1 truncate text-sm font-semibold" data-voice-heading="">
              Listening in {name}
            </span>
            {typed && onUndo && (
              <button type="button" onClick={undo} className="grid size-7 shrink-0 place-items-center rounded-full bg-white/10 transition hover:bg-white/20" title="Take back the last dictated words" aria-label="Take back the last dictated words">
                <Undo2 className="size-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => sessionRef.current?.stop()}
              className="grid size-7 shrink-0 place-items-center rounded-full bg-dnd/20 text-dnd transition hover:bg-dnd/30"
              title="Stop dictation"
              aria-label="Stop dictation"
            >
              <Square className="size-3.5 fill-current" />
            </button>
          </div>

          {panel === null && (
            <>
              <p className="mt-2 min-h-5 text-sm text-sub italic" role="status" aria-live="polite" data-voice-interim="">
                {interim || (busy > 0 ? `Translating into ${speechCodeNative(translateTo ?? "")}…` : "Your words appear here as you speak, then land in the message box.")}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <button type="button" onClick={() => setPanel("lang")} className={chip} aria-haspopup="listbox" aria-label={`Dictation language: ${name}. Choose another`} data-voice-lang={choice.tag}>
                  <span className="font-black tracking-wide">{voiceLangShort(choice.tag)}</span>
                  <ChevronDown className="size-3.5 opacity-70" />
                </button>
                {next && (
                  <button type="button" onClick={() => pick(next)} className={chip} title={`Switch to ${voiceLangName(next)}`} aria-label={`Switch dictation to ${voiceLangName(next)}`} data-voice-next={next}>
                    <Repeat className="size-3.5 opacity-70" />
                    <span className="font-black tracking-wide">{voiceLangShort(next)}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setPanel("translate")}
                  className={cn(chip, translating && "bg-accent/25 text-accent hover:bg-accent/35")}
                  aria-haspopup="listbox"
                  aria-label={translateTo ? `Typing in ${speechCodeNative(translateTo)}. Change translation` : "Translate what I say"}
                  data-voice-translate={translateTo ?? ""}
                >
                  <Languages className="size-3.5 opacity-80" />
                  <span>{translateTo ? `Type in ${speechCodeNative(translateTo)}` : "Translate"}</span>
                </button>
              </div>
              <p className="mt-2 text-[11px] leading-snug text-sub/80" data-voice-reason="">
                {holding ? "Let go to stop." : reason} Nothing is sent until you tap Send.
              </p>
            </>
          )}

          {panel !== null && (
            <div className="mt-2">
              <label className="flex items-center gap-2 rounded-lg bg-white/5 px-2">
                <Search className="size-3.5 shrink-0 text-sub" />
                <input
                  autoFocus
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={panel === "lang" ? "Find a language to speak" : "Find a language to type in"}
                  aria-label="Find a language"
                  className="h-9 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-sub/70"
                />
              </label>
              <div className="mt-1 max-h-56 overflow-y-auto overscroll-contain" role="listbox" aria-label={panel === "lang" ? "Dictation language" : "Translate into"}>
                {panel === "lang" && (
                  <>
                    {pinned && !q && (
                      <button type="button" className={row} onClick={backToAuto} data-voice-auto="">
                        <span className="min-w-0 flex-1">
                          <span className="block font-medium">Choose for me again</span>
                          <span className="block text-xs text-sub">Forget the language picked for this chat</span>
                        </span>
                      </button>
                    )}
                    {mine.map((l) => (
                      <LangRow key={l.tag} lang={l} on={l.tag === choice.tag} className={row} onPick={() => pick(l.tag)} />
                    ))}
                    {mine.length > 0 && rest.length > 0 && <div className="my-1 border-t border-line/60" />}
                    {rest.map((l) => (
                      <LangRow key={l.tag} lang={l} on={l.tag === choice.tag} className={row} onPick={() => pick(l.tag)} />
                    ))}
                    {mine.length + rest.length === 0 && <p className="px-2 py-3 text-sm text-sub">No dictation language matches “{query.trim()}”.</p>}
                  </>
                )}
                {panel === "translate" && (
                  <>
                    {!q && (
                      <button type="button" role="option" aria-selected={!translateTo} className={row} onClick={() => pickTranslate(null)} data-voice-target="">
                        <span className="min-w-0 flex-1 font-medium">Type what I say</span>
                        {!translateTo && <Check className="size-4 shrink-0 text-accent" />}
                      </button>
                    )}
                    {targets.map((l) => (
                      <button key={l.code} type="button" role="option" aria-selected={translateTo === l.code} className={row} onClick={() => pickTranslate(l.code)} data-voice-target={l.code}>
                        <span className="min-w-0 flex-1">
                          <span className="font-medium">{l.name}</span>
                          {l.name !== l.en && <span className="ml-1.5 text-xs text-sub">{l.en}</span>}
                        </span>
                        {translateTo === l.code && <Check className="size-4 shrink-0 text-accent" />}
                      </button>
                    ))}
                    {targets.length === 0 && <p className="px-2 py-3 text-sm text-sub">No language matches “{query.trim()}”.</p>}
                  </>
                )}
              </div>
              <p className="mt-2 text-[11px] leading-snug text-sub/80">
                {panel === "lang"
                  ? "Speech recognition has to be told the language. Set the ones you speak in Settings → Chat."
                  : translateSupported()
                    ? "Speak one language, get another typed, in this chat. Translated on this device when the browser already has that pair; otherwise the sentence goes to the Nexus server."
                    : "Speak one language, get another typed, in this chat. Each sentence goes to the Nexus server, where an AI model translates it."}
              </p>
              <button type="button" onClick={() => setPanel(null)} className="mt-2 h-8 w-full rounded-lg bg-white/10 text-xs font-semibold transition hover:bg-white/20">
                Back
              </button>
            </div>
          )}
        </div>
      )}
      <button
        ref={micRef}
        type="button"
        onClick={press}
        onPointerDown={holdDown}
        onPointerUp={holdUp}
        onPointerLeave={holdUp}
        onPointerCancel={holdUp}
        onContextMenu={(e) => e.preventDefault()}
        aria-pressed={listening}
        aria-busy={state === "starting"}
        aria-label={listening ? "Stop voice typing" : `Voice typing — speak and it types into the message box${badge ? ` (${badgeLabel})` : ""}. Hold to talk.`}
        title={listening ? "Stop voice typing" : `Voice typing: tap, or hold to talk${hotkey ? ` (${dictationShortcutLabel(apple)})` : ""}`}
        data-voice-button={state}
        style={{ WebkitTouchCallout: "none" }}
        className={cn(
          "relative grid size-11 touch-none place-items-center rounded-full transition select-none active:scale-90",
          state === "listening" ? "animate-pulse bg-dnd text-white" : "bg-side text-sub hover:text-accent",
          state === "starting" && "animate-pulse opacity-70",
        )}
      >
        <AudioLines className="size-[22px]" />
        {badge && !listening && (
          <span className="pointer-events-none absolute -top-1 -right-1 rounded-full bg-accent px-1 text-[9px] leading-[14px] font-black tracking-wide text-white ring-2 ring-chat" data-voice-badge="">
            {badge}
          </span>
        )}
      </button>
    </div>
  );
}

function LangRow({ lang, on, className, onPick }: { lang: SpeechLang; on: boolean; className: string; onPick: () => void }) {
  return (
    <button type="button" role="option" aria-selected={on} className={className} onClick={onPick} data-voice-option={lang.tag}>
      <span className="w-11 shrink-0 text-[11px] font-black tracking-wide text-sub">{lang.short}</span>
      <span className="min-w-0 flex-1">
        <span className="font-medium">{lang.name}</span>
        {lang.name !== lang.en && <span className="ml-1.5 text-xs text-sub">{lang.en}</span>}
      </span>
      {on && <Check className="size-4 shrink-0 text-accent" />}
    </button>
  );
}

