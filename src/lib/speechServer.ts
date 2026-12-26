/**
 * Server speech recognition (1.102.0) — for the languages a device's own
 * recognizer does not have.
 *
 * Apple's recognizer in the iPhone app knows a few dozen languages, and a
 * browser with no speech recognition knows none. Where that leaves a
 * dictation language out, the microphone is recorded by Nexus itself
 * (lib/speechCapture.ts) and each phrase goes to POST /api/speech-recognize,
 * which asks a speech-to-text model through Vercel AI Gateway. It is
 * dictation and nothing else: the words come back in the language that was
 * spoken.
 *
 * It is off until the server is told to use it (SPEECH_SERVER=gateway), and
 * the client asks first (GET, `ready`) so nobody is offered a language that
 * would only fail. Audio that leaves the device is said so in the panel.
 *
 * This file is the pure half plus the client calls; the route imports the
 * same checks.
 */

import { pickSupportedLocale, speechCode, speechLangByTag, supportedSpeechLangs, SPEECH_LANGS, type SpeechLang } from "./speechLangs.ts";

/** The model asked when the server does not name another (SPEECH_MODEL). */
export const SERVER_SPEECH_MODEL = "openai/gpt-transcribe";

/** Longest phrase the route takes: a little over the 14 seconds the phrase detector cuts at. */
export const SERVER_AUDIO_MAX_SECONDS = 16;
/** …as a 16-bit mono 16 kHz WAV. */
export const SERVER_AUDIO_MAX_BYTES = 44 + SERVER_AUDIO_MAX_SECONDS * 16000 * 2;
/** Shorter than this is not a phrase. */
export const SERVER_AUDIO_MIN_BYTES = 44 + 3200;

/** Dictation base codes that speech models know under another ISO 639-1 code. */
const MODEL_CODE: Record<string, string> = { fil: "tl", nb: "no" };

/** The language hint for a dictation locale, as speech models spell it ("hu-HU" → "hu"), or null for a locale that is not a dictation language. */
export function serverLanguageCode(tag: string | null | undefined): string | null {
  const lang = speechLangByTag(tag ?? "");
  if (!lang) return null;
  return MODEL_CODE[lang.code] ?? lang.code;
}

/**
 * The option that tells a model which language it is about to hear, in the
 * shape its provider takes. Models from providers not listed get no hint and
 * work the language out by themselves.
 */
export function languageOptions(model: string, code: string): Record<string, Record<string, unknown>> | undefined {
  const provider = String(model ?? "").split("/")[0];
  switch (provider) {
    case "openai":
      // gpt-transcribe takes a list of expected languages; the earlier models take one.
      return { openai: /\/gpt-transcribe$/.test(model) ? { languages: [code] } : { language: code } };
    case "deepgram":
      return { deepgram: { language: code } };
    case "assemblyai":
      return { assemblyai: { languageCode: code } };
    case "elevenlabs":
      return { elevenlabs: { languageCode: code, tagAudioEvents: false } };
    default:
      return undefined;
  }
}

/**
 * A transcript as dictated words: one line, without the sound tags some
 * models add ("[laughs]", "(music)", "♪"), and nothing at all when there
 * were no words in it.
 */
export function cleanTranscript(text: unknown): string {
  if (typeof text !== "string") return "";
  const out = text
    .replace(/\[[^\]\n]{0,40}\]/g, " ")
    .replace(/\((?:[^)\n]{0,40})\)/g, " ")
    .replace(/[♪♫]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return /[\p{L}\p{N}]/u.test(out) ? out : "";
}

/* ── Which engine takes which language ────────────────────────────────── */

export type BaseEngine = "native" | "web" | "none";
export type SpeechEngine = "native" | "web" | "server";

/**
 * The engine that listens in a dictation locale, or null when nothing can.
 * The device's own recognizer always goes first: in the iPhone app Apple's,
 * for every locale it lists (or another region of the same language); in a
 * browser the browser's. The server takes what is left when it is ready.
 * `nativeList` is what Apple's recognizer reports; null means it could not
 * say, and then it is trusted with everything, as before.
 */
export function engineForLang(tag: string, base: BaseEngine, nativeList: readonly string[] | null, serverReady: boolean): SpeechEngine | null {
  if (!speechLangByTag(tag)) return null;
  if (base === "web") return "web";
  if (base === "native") {
    if (!nativeList || nativeList.length === 0) return "native";
    if (pickSupportedLocale(tag, nativeList) !== null) return "native";
  }
  return serverReady ? "server" : null;
}

/** The dictation languages on offer here, in catalogue order: the device's, then (when it is ready) the ones only the server has. */
export function offeredSpeechLangs(base: BaseEngine, nativeList: readonly string[] | null, serverReady: boolean): SpeechLang[] {
  if (base === "web") return [...SPEECH_LANGS];
  const own = base === "native" ? supportedSpeechLangs(nativeList) : [];
  if (!serverReady) return own;
  const keep = new Set(own.map((l) => l.tag));
  const covered = new Set(own.map((l) => l.code));
  // A language the device already has, in whichever region, is not offered a second time through the server.
  return SPEECH_LANGS.filter((l) => keep.has(l.tag) || !covered.has(speechCode(l.tag)));
}

/* ── The client calls ─────────────────────────────────────────────────── */

export type RecognizeFailure = "signin" | "not-set-up" | "busy" | "offline" | "too-long" | "failed";
export type RecognizeResult = { ok: true; text: string } | { ok: false; why: RecognizeFailure };

type FetchLike = (
  url: string,
  init?: { method?: string; headers?: Record<string, string>; body?: Uint8Array | ArrayBuffer | Blob; signal?: AbortSignal; cache?: RequestCache },
) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

export type ServerSpeechDeps = {
  /** The signed-in person's access token, or null when nobody is signed in. */
  token(): Promise<string | null>;
  fetch?: FetchLike;
};

const doFetch = (deps?: { fetch?: FetchLike }): FetchLike | null => deps?.fetch ?? (typeof fetch === "function" ? (fetch as unknown as FetchLike) : null);

/**
 * One phrase to the server, as a WAV file, to be written down in `lang`.
 * Never throws. An empty text is a valid answer: the phrase held no words.
 */
export async function recognizeOnServer(wav: Uint8Array, lang: string, deps: ServerSpeechDeps): Promise<RecognizeResult> {
  if (wav.length > SERVER_AUDIO_MAX_BYTES) return { ok: false, why: "too-long" };
  const call = doFetch(deps);
  if (!call) return { ok: false, why: "failed" };
  let token: string | null = null;
  try {
    token = await deps.token();
  } catch {
    token = null;
  }
  if (!token) return { ok: false, why: "signin" };
  try {
    const res = await call(`/api/speech-recognize?lang=${encodeURIComponent(lang)}`, {
      method: "POST",
      headers: { "content-type": "audio/wav", authorization: `Bearer ${token}` },
      body: wav,
      signal: typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(25_000) : undefined,
    });
    if (res.ok) {
      const body = (await res.json().catch(() => null)) as { text?: unknown } | null;
      return { ok: true, text: cleanTranscript(body?.text) };
    }
    if (res.status === 401) return { ok: false, why: "signin" };
    if (res.status === 503) return { ok: false, why: "not-set-up" };
    if (res.status === 429) return { ok: false, why: "busy" };
    if (res.status === 413) return { ok: false, why: "too-long" };
    return { ok: false, why: "failed" };
  } catch {
    return { ok: false, why: "offline" };
  }
}

/** What to say when the server could not write a phrase down. */
export function serverSpeechMessage(why: RecognizeFailure, name: string): string {
  switch (why) {
    case "signin":
      return `Sign in to Nexus again to dictate in ${name}: that language is recognised on the Nexus server.`;
    case "not-set-up":
      return `${name} dictation needs the Nexus server's speech recognition, which isn't set up.`;
    case "busy":
      return "Too much dictation at once. Give it a minute, then tap the dictation mic again.";
    case "offline":
      return `Couldn't reach Nexus, and ${name} is recognised on the server. Check your connection, then tap the dictation mic again.`;
    case "too-long":
      return "That was too long to send in one piece. Pause now and then while you talk.";
    default:
      return `The Nexus server couldn't recognise that. Tap the dictation mic to try again.`;
  }
}

/** How long an answer about the server recognizer is trusted before it is asked again. */
export const SERVER_READY_TTL_MS = 10 * 60_000;

let readyAsked: { at: number; answer: Promise<boolean> } | null = null;

/**
 * Whether the server recognizer can be used. Asked at most once every ten
 * minutes per page; a server that does not answer, or says no, is "not
 * ready", and the languages only it has are then simply not offered.
 */
export function serverSpeechReady(deps?: { fetch?: FetchLike; now?: () => number; fresh?: boolean }): Promise<boolean> {
  const now = deps?.now ? deps.now() : Date.now();
  if (readyAsked && !deps?.fresh && now - readyAsked.at < SERVER_READY_TTL_MS) return readyAsked.answer;
  const call = doFetch(deps);
  const answer: Promise<boolean> = !call
    ? Promise.resolve(false)
    : call("/api/speech-recognize", { method: "GET", cache: "no-store" })
        .then(async (res) => (res.ok ? ((await res.json().catch(() => null)) as { ready?: unknown } | null)?.ready === true : false))
        .catch(() => false);
  readyAsked = { at: now, answer };
  return answer;
}
