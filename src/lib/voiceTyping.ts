/**
 * Voice typing — pure helpers for the composer's dictation mic.
 *
 * The button lives in components/chat/VoiceTypeButton.tsx; the listening
 * session (engines, restarts, language switches) in lib/speechSession.ts;
 * the language catalogue and the automatic language choice in
 * lib/speechLangs.ts. This file holds what is left: preferences, merging a
 * transcript into the draft, spoken punctuation, and every error wording.
 *
 * Two engines, one UI: the Web Speech API in browsers, and Apple's
 * recognizer through @capacitor-community/speech-recognition inside the
 * iPhone app (only a native authorization request registers the app under
 * iOS Settings → Privacy & Security → Speech Recognition; the WebView
 * never makes that call). `dictationEngine()` picks native → web → none.
 *
 * Honesty notes. Neither engine can tell which language is being spoken:
 * each must be given one before it listens. Since 1.100.0 "Auto" chooses it
 * per chat from what Nexus can see (see chooseSpeechLang), there are 44
 * locales instead of two, and the listening panel switches between the
 * person's own languages in one tap. Support stays uneven: Chrome, Edge
 * and Safari provide recognition, some in-app web views expose nothing —
 * the button hides there rather than sitting dead.
 */

import { SPEECH_LANGS, matchSpeechLang, speechLangByTag } from "./speechLangs.ts";

/** "auto", or a dictation locale from the catalogue ("hu-HU"). */
export type VoiceLangPref = string;
/** A dictation locale ("hu-HU"). */
export type VoiceLang = string;

export const VOICE_LANG_AUTO = "auto";

export const VOICE_LANG_PREFS: { id: VoiceLangPref; name: string }[] = [
  { id: VOICE_LANG_AUTO, name: "Auto (per chat)" },
  ...SPEECH_LANGS.map((l) => ({ id: l.tag, name: l.name === l.en ? l.name : `${l.name} · ${l.en}` })),
];

export function isVoiceLangPref(v: unknown): v is VoiceLangPref {
  return v === VOICE_LANG_AUTO || (typeof v === "string" && speechLangByTag(v) !== null);
}

/**
 * A stored preference, made valid. The first two versions of voice typing
 * stored "en" / "hu"; those become their locales. Anything unknown is Auto.
 */
export function cleanVoiceLangPref(v: unknown): VoiceLangPref {
  if (v === "en") return "en-US";
  if (v === "hu") return "hu-HU";
  if (v === VOICE_LANG_AUTO) return VOICE_LANG_AUTO;
  return (typeof v === "string" ? speechLangByTag(v)?.tag : null) ?? VOICE_LANG_AUTO;
}

/**
 * The language for a preference when there is no chat to look at (read
 * aloud, voice notes, call captions): a fixed preference as it is, Auto →
 * the locale given (the device's), English when that is not a dictation
 * language. In a chat, chooseSpeechLang decides instead.
 */
export function resolveVoiceLang(pref: VoiceLangPref, locale: string | null | undefined): VoiceLang {
  const clean = cleanVoiceLangPref(pref);
  if (clean !== VOICE_LANG_AUTO) return clean;
  return matchSpeechLang(locale)?.tag ?? "en-US";
}

/**
 * The language for recognition that runs beside something else (a voice
 * note's live transcript, call captions) and used to take the device
 * locale as it came. A language fixed in Settings now wins there too; on
 * Auto the device locale is still passed through untouched, including ones
 * outside the dictation catalogue.
 */
export function deviceSpeechLang(pref: VoiceLangPref, locale: string | null | undefined): string {
  const clean = cleanVoiceLangPref(pref);
  return clean !== VOICE_LANG_AUTO ? clean : locale || "en-US";
}

/* ── The dictation shortcut ───────────────────────────────────────────── */

/** True on Apple keyboards (Mac, iPad, iPhone), where Option plus a letter types a character. */
export function appleKeyboard(platform: string | null | undefined, userAgent: string | null | undefined): boolean {
  return /Mac|iPhone|iPad|iPod/i.test(platform ?? "") || /Macintosh|Mac OS X/i.test(userAgent ?? "");
}

export type ShortcutKey = { code: string; altKey: boolean; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; repeat?: boolean; altGraph?: boolean };

/**
 * Whether a key press is the dictation shortcut: Alt+M on Windows and
 * Linux, Control+M on Apple keyboards. Option+M is not used there because
 * it types a character (µ on a US keyboard, < on a Hungarian one). AltGr
 * never counts either: Windows reports it as Ctrl+Alt, and AltGr+M is how
 * < is typed on a Hungarian keyboard.
 */
export function isDictationShortcut(e: ShortcutKey, apple: boolean): boolean {
  if (e.code !== "KeyM" || e.metaKey || e.shiftKey || e.repeat || e.altGraph) return false;
  return apple ? e.ctrlKey && !e.altKey : e.altKey && !e.ctrlKey;
}

/** The shortcut as it is written for the person. */
export function dictationShortcutLabel(apple: boolean): string {
  return apple ? "Control+M" : "Alt+M";
}

/** Short label for the listening panel's language chip. */
export function voiceLangShort(lang: VoiceLang): string {
  return speechLangByTag(lang)?.short ?? String(lang ?? "").slice(0, 2).toUpperCase();
}

/** Name of a dictation language in itself ("Magyar"), for buttons and status lines. */
export function voiceLangName(lang: VoiceLang): string {
  return speechLangByTag(lang)?.name ?? String(lang ?? "");
}

/** True when the given window-like object exposes a SpeechRecognition constructor. */
export function speechRecognitionSupported(win: unknown): boolean {
  if (!win || typeof win !== "object") return false;
  const w = win as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown };
  return typeof w.SpeechRecognition === "function" || typeof w.webkitSpeechRecognition === "function";
}

/**
 * Merge one FINAL dictation result into the draft at the caret.
 * Spacing rules: exactly one space separates the inserted words from
 * non-space neighbours; the caret lands right after the inserted text
 * (plus its trailing separator when more text follows). An empty or
 * whitespace-only result changes nothing. The draft is NEVER sent by
 * this — dictation only types.
 *
 * `smart` (the "Spoken punctuation" setting) keeps line breaks that came
 * from "new line", lets a leading punctuation mark sit against the word
 * before it, and starts a sentence with a capital letter.
 */
export function mergeDictation(
  draft: string,
  caret: number,
  spoken: string,
  opts?: { smart?: boolean },
): { text: string; caret: number } {
  const smart = opts?.smart === true;
  let words = smart
    ? (spoken ?? "").replace(/[^\S\n]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/^ +| +$/g, "")
    : (spoken ?? "").replace(/\s+/g, " ").trim();
  if (!words) return { text: draft, caret };
  const at = Math.max(0, Math.min(caret, draft.length));
  const before = draft.slice(0, at);
  const after = draft.slice(at);
  if (smart) words = sentenceCase(words, /(^\s*|[.!?…]\s*|\n\s*)$/.test(before));
  const hugsLeft = smart && /^[,.;:!?\n]/.test(words);
  const lead = before && !/\s$/.test(before) && !hugsLeft ? " " : "";
  const trail = after && !/^\s/.test(after) && !/\n$/.test(words) ? " " : "";
  const insert = `${lead}${words}${trail}`;
  return { text: before + insert + after, caret: before.length + lead.length + words.length + trail.length };
}

/** Capital letter at the start of each sentence in `text`; `atStart` says the text itself begins one. */
export function sentenceCase(text: string, atStart: boolean): string {
  let out = "";
  let cap = atStart;
  for (const ch of text) {
    if (cap && /\p{L}/u.test(ch)) {
      out += ch.toLocaleUpperCase();
      cap = false;
      continue;
    }
    if (/[.!?…\n]/.test(ch)) cap = true;
    else if (/\S/.test(ch) && !/["'“”‘’(\[]/.test(ch)) cap = false;
    out += ch;
  }
  return out;
}

/* ── Words in progress, shown in the message box (1.102.0) ─────────────
 * Dictation used to type a sentence once the recognizer had finished it.
 * Apple's recognizer only finishes when it is stopped, so in the iPhone app
 * the box stayed empty for as long as someone kept talking. The words now
 * go into the box while they are being said and are replaced as the
 * recognizer revises them. This is the bookkeeping for that, with no DOM.
 */

export type LiveDictation = {
  /** The box before the words in progress… */
  before: string;
  /** …and after them. */
  after: string;
  /** What the box holds with them in. */
  shown: string;
  /** The words in progress, as the recognizer last gave them. */
  raw: string;
  /** Words of this utterance that have become ordinary text, because the box was changed by hand while they were in progress. */
  skip: string;
};

const spokenKey = (word: string) => word.toLowerCase().replace(/[.,!?…;:]+$/u, "");

/** What `now` adds after the words it shares with `done` at its start, compared word by word without case or closing marks. */
export function afterSpokenPrefix(done: string, now: string): string {
  const a = (done ?? "").split(/\s+/).filter(Boolean);
  const b = (now ?? "").split(/\s+/).filter(Boolean);
  let k = 0;
  while (k < a.length && k < b.length && spokenKey(a[k]) === spokenKey(b[k])) k++;
  return b.slice(k).join(" ");
}

/**
 * Put the words in progress (or, at the end of an utterance, its final
 * words) into the message box. `live` is the state from the previous step
 * of the same utterance, or null at its start. `box` is the message box
 * now. While the box still holds what the last step put there, the words
 * replace their earlier version in place. When it does not (the person
 * typed, deleted or pasted meanwhile) the words already shown stay as
 * ordinary text and only what the recognizer adds after them is inserted,
 * at the caret.
 */
export function liveDictationStep(
  live: LiveDictation | null,
  box: { text: string; caret: number },
  raw: string,
  opts?: { smart?: boolean },
): { live: LiveDictation; text: string; caret: number } {
  let before: string;
  let after: string;
  let skip: string;
  if (live && box.text === live.shown) {
    before = live.before;
    after = live.after;
    skip = live.skip;
  } else {
    const at = Math.max(0, Math.min(box.caret, box.text.length));
    before = box.text.slice(0, at);
    after = box.text.slice(at);
    skip = live ? live.raw : "";
  }
  const words = skip ? afterSpokenPrefix(skip, raw) : raw;
  const merged = mergeDictation(before + after, before.length, words, opts);
  return { live: { before, after, shown: merged.text, raw, skip }, text: merged.text, caret: merged.caret };
}

/* ── Spoken punctuation ────────────────────────────────────────────────
 * Apple's recognizer behind the plugin and Chrome's for most languages
 * return bare words. With the setting on, saying the name of a mark types
 * the mark. Phrases are per language, longest first. The single words for
 * a full stop double as everyday words in several languages ("pont",
 * "period", "punkt", "point", "punto"), so those only count at the very
 * end of what was said.
 */

type Spoken = { say: string; type: string; endOnly?: boolean };

const SPOKEN: Record<string, Spoken[]> = {
  en: [
    { say: "new paragraph", type: "\n\n" },
    { say: "new line", type: "\n" },
    { say: "newline", type: "\n" },
    { say: "question mark", type: "?" },
    { say: "exclamation mark", type: "!" },
    { say: "exclamation point", type: "!" },
    { say: "full stop", type: "." },
    { say: "semicolon", type: ";" },
    { say: "comma", type: "," },
    { say: "colon", type: ":" },
    { say: "period", type: ".", endOnly: true },
  ],
  hu: [
    { say: "új bekezdés", type: "\n\n" },
    { say: "új sor", type: "\n" },
    { say: "kérdőjel", type: "?" },
    { say: "felkiáltójel", type: "!" },
    { say: "pontosvessző", type: ";" },
    { say: "kettőspont", type: ":" },
    { say: "vessző", type: "," },
    { say: "pont", type: ".", endOnly: true },
  ],
  de: [
    { say: "neuer absatz", type: "\n\n" },
    { say: "neue zeile", type: "\n" },
    { say: "fragezeichen", type: "?" },
    { say: "ausrufezeichen", type: "!" },
    { say: "doppelpunkt", type: ":" },
    { say: "semikolon", type: ";" },
    { say: "komma", type: "," },
    { say: "punkt", type: ".", endOnly: true },
  ],
  es: [
    { say: "punto y aparte", type: "\n\n" },
    { say: "nuevo párrafo", type: "\n\n" },
    { say: "nueva línea", type: "\n" },
    { say: "signo de interrogación", type: "?" },
    { say: "signo de exclamación", type: "!" },
    { say: "punto y coma", type: ";" },
    { say: "dos puntos", type: ":" },
    { say: "coma", type: "," },
    { say: "punto", type: ".", endOnly: true },
  ],
  fr: [
    { say: "nouveau paragraphe", type: "\n\n" },
    { say: "nouvelle ligne", type: "\n" },
    { say: "à la ligne", type: "\n" },
    { say: "point d'interrogation", type: "?" },
    { say: "point d'exclamation", type: "!" },
    { say: "point-virgule", type: ";" },
    { say: "point virgule", type: ";" },
    { say: "deux points", type: ":" },
    { say: "virgule", type: "," },
    { say: "point", type: ".", endOnly: true },
  ],
  pt: [
    { say: "novo parágrafo", type: "\n\n" },
    { say: "nova linha", type: "\n" },
    { say: "ponto de interrogação", type: "?" },
    { say: "ponto de exclamação", type: "!" },
    { say: "ponto e vírgula", type: ";" },
    { say: "dois pontos", type: ":" },
    { say: "ponto final", type: "." },
    { say: "vírgula", type: "," },
    { say: "ponto", type: ".", endOnly: true },
  ],
  nl: [
    { say: "nieuwe alinea", type: "\n\n" },
    { say: "nieuwe regel", type: "\n" },
    { say: "vraagteken", type: "?" },
    { say: "uitroepteken", type: "!" },
    { say: "puntkomma", type: ";" },
    { say: "dubbele punt", type: ":" },
    { say: "komma", type: "," },
    { say: "punt", type: ".", endOnly: true },
  ],
  pl: [
    { say: "nowy akapit", type: "\n\n" },
    { say: "nowa linia", type: "\n" },
    { say: "nowy wiersz", type: "\n" },
    { say: "znak zapytania", type: "?" },
    { say: "wykrzyknik", type: "!" },
    { say: "średnik", type: ";" },
    { say: "dwukropek", type: ":" },
    { say: "przecinek", type: "," },
    { say: "kropka", type: ".", endOnly: true },
  ],
  it: [
    { say: "nuovo paragrafo", type: "\n\n" },
    { say: "nuova riga", type: "\n" },
    { say: "a capo", type: "\n" },
    { say: "punto interrogativo", type: "?" },
    { say: "punto di domanda", type: "?" },
    { say: "punto esclamativo", type: "!" },
    { say: "punto e virgola", type: ";" },
    { say: "due punti", type: ":" },
    { say: "virgola", type: "," },
    { say: "punto", type: ".", endOnly: true },
  ],
};

/** Base languages spoken punctuation understands. */
export const SPOKEN_PUNCTUATION_LANGS = Object.keys(SPOKEN);

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Turn spoken mark names into the marks, for the base language given
 * ("hu-HU" and "hu" both work). Unknown languages come back unchanged.
 * Marks close up against the word before them; "new line" becomes a line
 * break with no stray spaces around it. `partial` is for words still in
 * progress: the everyday words that only count at the very end of what
 * was said are left alone until it has ended.
 */
export function spokenPunctuation(text: string, lang: string, opts?: { partial?: boolean }): string {
  const base = String(lang ?? "").toLowerCase().split(/[-_]/)[0];
  const table = SPOKEN[base];
  let out = text ?? "";
  if (!table || !out.trim()) return out;
  for (const { say, type, endOnly } of table) {
    // While a sentence is still being said its last word is not its end: "pont" may be about to become "pont most".
    if (endOnly && opts?.partial) continue;
    const phrase = escapeRe(say).replace(/ /g, "\\s+").replace(/'/g, "['’]");
    const re = new RegExp(`(^|[^\\p{L}\\p{N}])${phrase}(?=${endOnly ? "[\\s.!?]*$" : "$|[^\\p{L}\\p{N}]"})`, "giu");
    out = out.replace(re, (_m, pre: string) => `${pre}\u0000${type}\u0000`);
  }
  return out
    .replace(/\s*\u0000([^\u0000]*)\u0000\s*/g, (_m, mark: string) => (mark.includes("\n") ? mark : `${mark} `))
    .replace(/[^\S\n]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/([,.;:!?]) (?=[,.;:!?])/g, "$1")
    .replace(/([,.;:!?])\1+/g, "$1")
    .replace(/^ +| +$/g, "");
}

/**
 * Outcome of the getUserMedia preflight that runs before recognition
 * starts (1.94.0). The preflight exists because "microphone denied or
 * not detected" was one vague bucket for several different failures;
 * each outcome below gets its own true message.
 */
export type MicCheck = "ok" | "denied" | "no-device" | "busy" | "unsupported" | "insecure" | "unknown";

/** Map a getUserMedia DOMException name onto a MicCheck outcome. */
export function classifyMicError(name: string | null | undefined): MicCheck {
  switch (name) {
    case "NotAllowedError":
    case "PermissionDeniedError":
      return "denied";
    case "NotFoundError":
    case "DevicesNotFoundError":
    case "OverconstrainedError":
      return "no-device";
    case "NotReadableError":
    case "TrackStartError":
    case "AbortError":
      return "busy";
    case "SecurityError":
      return "insecure";
    case "NotSupportedError":
    case "TypeError":
      return "unsupported";
    default:
      return "unknown";
  }
}

/** Human wording for a failed microphone preflight. "ok" needs no message. */
export function micCheckMessage(check: MicCheck): string | null {
  switch (check) {
    case "ok":
      return null;
    case "denied":
      return "Microphone permission is off for Nexus — allow the mic for Nexus in your device or browser settings, then tap dictation again.";
    case "no-device":
      return "No microphone was found on this device, so dictation can't start.";
    case "busy":
      return "The microphone is busy with another app right now — close it and try dictation again.";
    case "insecure":
      return "Dictation needs Nexus open at its secure (HTTPS) address — reopen it there and try again.";
    case "unsupported":
      return "This browser can't share the microphone for dictation.";
    default:
      return "Couldn't reach the microphone — check it isn't muted or in use by another app, then try again.";
  }
}

/**
 * Wording when the mic preflight PASSED but SpeechRecognition still
 * answers not-allowed / service-not-allowed: the microphone is fine —
 * it is speech recognition itself that is blocked. In the iOS shell
 * that historically meant the app build lacked the speech-recognition
 * permission string (fixed in the 1.94.0 shell), so the copy points at
 * the real switches instead of blaming the mic.
 */
export function recognitionBlockedMessage(inAppShell: boolean): string {
  return inAppShell
    ? "Your microphone works, but speech recognition is off for Nexus — allow Speech Recognition for Nexus under iOS Settings → Privacy & Security → Speech Recognition. If Nexus isn't listed there, this app build predates dictation support; dictation works in Safari meanwhile."
    : "Your microphone works, but speech recognition is blocked for this site — allow microphone / speech recognition for Nexus in your browser's site settings, then try dictation again.";
}

/**
 * Human wording for a SpeechRecognition error code. Returns null for
 * "aborted" (the user stopped on purpose — stay silent). Unknown codes
 * still produce a real, honest message that names the code.
 */
export function voiceErrorMessage(code: string | null | undefined): string | null {
  switch (code) {
    case "aborted":
      return null;
    case "not-allowed":
    case "service-not-allowed":
      return "Speech access is blocked — allow the microphone and speech recognition for Nexus, then try dictation again.";
    case "audio-capture":
      return "No microphone was found for dictation.";
    case "no-speech":
      return "Didn't catch that — no speech was heard. Tap the dictation mic and try again.";
    case "network":
      return "Dictation needs a network connection for speech recognition, and it couldn't be reached.";
    case "language-not-supported":
      return "That dictation language isn't supported on this device.";
    default:
      return `Dictation stopped (${code || "unknown error"}).`;
  }
}

/** Whether an error code ends the session (vs. a transient no-speech blip the restart loop may ride through). */
export function voiceErrorIsFatal(code: string | null | undefined): boolean {
  return code === "not-allowed" || code === "service-not-allowed" || code === "audio-capture" || code === "language-not-supported";
}

/* ── Native engine (1.95.0) ────────────────────────────────────────────
 * Inside the Capacitor shell, WKWebView's webkitSpeechRecognition never
 * makes the NATIVE speech-authorization call, so iOS never lists Nexus
 * under Settings → Privacy & Security → Speech Recognition and web
 * dictation stays blocked no matter how good the plist strings are.
 * The shell therefore ships the community SpeechRecognition plugin
 * (@capacitor-community/speech-recognition, mobile/package.json): its
 * requestPermissions() performs the real SFSpeechRecognizer +
 * microphone authorization, which is what registers the app in that
 * Settings list and makes in-app dictation work at all. The web code
 * reaches the plugin through window.Capacitor.Plugins — the same
 * no-import shim pattern as lib/capgo.ts — so browsers never bundle it.
 */

export type DictationEngine = "native" | "web" | "none";

/** Structural view of the community plugin (only what dictation uses). */
export type NativeSpeechPlugin = {
  available(): Promise<{ available: boolean }>;
  start(options?: {
    language?: string;
    maxResults?: number;
    partialResults?: boolean;
    popup?: boolean;
    prompt?: string;
  }): Promise<{ matches?: string[] }>;
  stop(): Promise<void>;
  checkPermissions(): Promise<{ speechRecognition: string }>;
  requestPermissions(): Promise<{ speechRecognition: string }>;
  /** Apple's own list (SFSpeechRecognizer.supportedLocales). Missing on Android 13+. */
  getSupportedLanguages?(): Promise<{ languages?: unknown[] }>;
  isListening?(): Promise<{ listening?: boolean }>;
  addListener(
    eventName: "partialResults" | "listeningState",
    listenerFunc: (data: { matches?: string[]; status?: string }) => void,
  ): Promise<{ remove: () => Promise<void> }>;
  removeAllListeners(): Promise<void>;
};

/** Extract the native SpeechRecognition plugin from a window-like object, or null. */
export function nativeSpeechPlugin(win: unknown): NativeSpeechPlugin | null {
  if (!win || typeof win !== "object") return null;
  const cap = (win as { Capacitor?: { Plugins?: Record<string, unknown> } }).Capacitor;
  const plugin = cap?.Plugins?.SpeechRecognition as Partial<NativeSpeechPlugin> | undefined;
  if (!plugin) return null;
  if (
    typeof plugin.start !== "function" ||
    typeof plugin.stop !== "function" ||
    typeof plugin.requestPermissions !== "function" ||
    typeof plugin.checkPermissions !== "function" ||
    typeof plugin.addListener !== "function"
  ) {
    return null;
  }
  return plugin as NativeSpeechPlugin;
}

/**
 * Which dictation engine a context should use. The native plugin wins
 * whenever it is present (it is the only path that can authorize speech
 * recognition inside the app shell); the Web Speech API is the browser
 * fallback; "none" hides the button honestly.
 */
export function dictationEngine(win: unknown): DictationEngine {
  if (nativeSpeechPlugin(win)) return "native";
  if (speechRecognitionSupported(win)) return "web";
  return "none";
}

/** True when dictation can run in this context at all (either engine). */
export function dictationAvailable(win: unknown): boolean {
  return dictationEngine(win) !== "none";
}

/** The plugin reports one combined speechRecognition state (iOS folds mic + speech into it). */
export function nativePermissionGranted(status: { speechRecognition?: string } | null | undefined): boolean {
  return status?.speechRecognition === "granted";
}

/**
 * Utterance segmentation for the native engine. The plugin streams the
 * CURRENT utterance's best transcript as partial results; when the
 * engine ends an utterance (a pause) and starts a new one, the partial
 * either empties or stops extending the previous text. Given the
 * previous partial and the new one, decide what (if anything) is final
 * and should be committed to the draft, and what the live partial is.
 */
export function utteranceStep(prev: string, next: string): { commit: string | null; current: string } {
  const p = (prev ?? "").replace(/\s+/g, " ").trim();
  const n = (next ?? "").replace(/\s+/g, " ").trim();
  if (!n) return { commit: p || null, current: "" };
  if (p && !n.toLowerCase().startsWith(p.toLowerCase().slice(0, Math.min(p.length, 12)))) {
    // New utterance that does not continue the old text: the old one is done.
    return { commit: p, current: n };
  }
  return { commit: null, current: n };
}

/** Wording when the native permission request comes back denied. The app IS listed in Settings by then — the request itself registers it. */
export function nativeDeniedMessage(): string {
  return "Speech recognition is off for Nexus — allow Speech Recognition and Microphone for Nexus under iOS Settings → Privacy & Security → Speech Recognition / Microphone, then tap dictation again.";
}

/** Wording when the native recognizer itself reports unavailable for the chosen language/device. */
export function nativeUnavailableMessage(): string {
  return "Speech recognition isn't available for that language on this device right now — check your connection and language settings, then try again.";
}

/** Wording when the language asked for is one this device's recognizer does not have. */
export function languageUnavailableMessage(name: string): string {
  return `${name} dictation isn't available on this device — pick another language in the listening panel.`;
}

/** Wording when the engine keeps ending without hearing anything and was not restarted again. */
export function voiceLoopMessage(): string {
  return "Speech recognition kept stopping without hearing anything, so dictation was turned off. Check your connection, then tap the dictation mic again.";
}

/* ── Session bookkeeping ─────────────────────────────────────────────── */

export const RESTART_WINDOW_MS = 8000;
export const RESTART_MAX = 4;

/**
 * Engines end by themselves after a pause and are started again — that is
 * how one long dictation works. An engine that keeps ending WITHOUT having
 * heard anything (offline, a recognizer that errors at once) must not be
 * restarted forever: after RESTART_MAX silent restarts inside the window
 * the answer is no. `heard` = something was recognised since the last one.
 */
export function restartAllowed(history: readonly number[], now: number, heard: boolean): { ok: boolean; history: number[] } {
  if (heard) return { ok: true, history: [now] };
  const recent = history.filter((t) => now - t < RESTART_WINDOW_MS);
  if (recent.length >= RESTART_MAX) return { ok: false, history: recent };
  return { ok: true, history: [...recent, now] };
}

/** Two transcripts that are the same utterance: case, spacing and closing punctuation aside. */
export function sameUtterance(a: string, b: string): boolean {
  const norm = (s: string) =>
    (s ?? "")
      .toLowerCase()
      .replace(/\s+/g, " ")
      .replace(/[\s.,!?…]+$/g, "")
      .trim();
  const x = norm(a);
  return x.length > 0 && x === norm(b);
}
