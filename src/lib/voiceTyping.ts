/**
 * Voice typing (1.92.0) — pure helpers for the composer's dictation mic.
 *
 * The button itself lives in components/chat/VoiceTypeButton.tsx and runs
 * the browser's Web Speech API (SpeechRecognition). Everything testable
 * about the feature lives here: language resolution, support detection,
 * transcript merging into the draft, and error wording.
 *
 * Honesty notes: the Web Speech API does NOT auto-detect the spoken
 * language — a recognition language must be chosen up front. "Auto" here
 * means "follow the device/app locale" (Hungarian → hu-HU, anything else
 * → en-US), and the listening popover offers a one-tap EN/HU switch.
 * Support is also uneven: Chrome/Edge and desktop Safari provide it,
 * while some in-app web views (WKWebView shells) expose no constructor
 * at all — the button hides there rather than sitting dead.
 */

export type VoiceLangPref = "auto" | "en" | "hu";
export type VoiceLang = "en-US" | "hu-HU";

export const VOICE_LANG_PREFS: { id: VoiceLangPref; name: string }[] = [
  { id: "auto", name: "Auto (device language)" },
  { id: "en", name: "English" },
  { id: "hu", name: "Hungarian" },
];

export function isVoiceLangPref(v: unknown): v is VoiceLangPref {
  return v === "auto" || v === "en" || v === "hu";
}

/**
 * Resolve the recognition language for a preference. "en" → en-US,
 * "hu" → hu-HU, "auto" → hu-HU when the locale is Hungarian, else en-US.
 */
export function resolveVoiceLang(pref: VoiceLangPref, locale: string | null | undefined): VoiceLang {
  if (pref === "hu") return "hu-HU";
  if (pref === "en") return "en-US";
  const loc = (locale ?? "").toLowerCase();
  return loc === "hu" || loc.startsWith("hu-") || loc.startsWith("hu_") ? "hu-HU" : "en-US";
}

/** Short label for the listening popover's language chip. */
export function voiceLangShort(lang: VoiceLang): string {
  return lang === "hu-HU" ? "HU" : "EN";
}

/** The other language, for the popover's quick switch. */
export function otherVoiceLang(lang: VoiceLang): VoiceLang {
  return lang === "hu-HU" ? "en-US" : "hu-HU";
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
 */
export function mergeDictation(
  draft: string,
  caret: number,
  spoken: string,
): { text: string; caret: number } {
  const words = (spoken ?? "").replace(/\s+/g, " ").trim();
  if (!words) return { text: draft, caret };
  const at = Math.max(0, Math.min(caret, draft.length));
  const before = draft.slice(0, at);
  const after = draft.slice(at);
  const lead = before && !/\s$/.test(before) ? " " : "";
  const trail = after && !/^\s/.test(after) ? " " : "";
  const insert = `${lead}${words}${trail}`;
  return { text: before + insert + after, caret: before.length + lead.length + words.length + trail.length };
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
      return "Microphone access is blocked — allow the mic for Nexus in your browser or system settings, then try dictation again.";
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
