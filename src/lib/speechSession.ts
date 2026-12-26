/**
 * Speech session (1.100.0) — one dictation session over either engine.
 *
 * Before this file the composer's mic button drove the Web Speech API and
 * the native plugin itself, in two interleaved code paths. That logic now
 * lives here, with no React and no globals, so its hard parts are tested
 * against fake engines: an engine that ends by itself after a pause and
 * must be picked back up, a language switch in the middle of a sentence, a
 * recognizer that reports "stopped" twice and delivers its last words in
 * between, and an engine that fails at once and must not be restarted
 * forever.
 *
 *   DictationSession — what the button talks to: start / setLanguage /
 *                      stop (words in flight still land) / cancel (they
 *                      do not).
 *   webDriver        — the browser's SpeechRecognition.
 *   nativeDriver     — @capacitor-community/speech-recognition, which is
 *                      Apple's SFSpeechRecognizer inside the iPhone app.
 *   serverDriver     — (1.102.0) the Nexus server, a phrase at a time, for
 *                      languages the device's recognizer does not have.
 *   routedDriver     — picks one of the above for each language.
 */

import { pickSupportedLocale } from "./speechLangs.ts";
import { Downsampler, PhraseDetector, encodeWav } from "./speechCapture.ts";
import type { RecognizeFailure, RecognizeResult } from "./speechServer.ts";
import {
  classifyMicError,
  nativePermissionGranted,
  restartAllowed,
  sameUtterance,
  utteranceStep,
  type MicCheck,
  type NativeSpeechPlugin,
} from "./voiceTyping.ts";

export type SpeechProblem =
  /** The microphone itself could not be opened. */
  | { kind: "mic"; check: MicCheck }
  /** The microphone works; speech recognition is what is refused. */
  | { kind: "blocked" }
  /** Native permission was denied. */
  | { kind: "denied" }
  /** The recognizer is not available right now. */
  | { kind: "unavailable" }
  /** This device's recognizer does not have the language. */
  | { kind: "language"; tag: string }
  /** A Web Speech error code that ends the session. */
  | { kind: "error"; code: string }
  /** The engine kept ending without hearing anything. */
  | { kind: "loop" }
  /** The engine would not start at all. */
  | { kind: "start" }
  /** The server recognizer could not write a phrase down. */
  | { kind: "server"; why: RecognizeFailure; tag: string };

export type DriverEvents = {
  /** The utterance in progress, so far. */
  partial(text: string): void;
  /** A finished utterance. */
  final(text: string): void;
  /** The engine stopped listening. With a problem, it will not recover by itself. */
  ended(problem?: SpeechProblem): void;
};

export type SpeechDriver = {
  readonly kind: "web" | "native" | "server";
  /** How long to wait before listening again after the engine ended by itself. */
  readonly restartDelay: number;
  /** Listen in `lang`. Resolves once the engine accepted; rejects with a SpeechProblem. */
  begin(lang: string, on: DriverEvents): Promise<void>;
  /** Finish: words already heard may still arrive, then `ended`. */
  end(): void;
  /** Drop everything now. No more events. */
  kill(): void;
};

export type SessionState = "idle" | "starting" | "listening";

export type SessionHost = {
  onState(state: SessionState): void;
  onInterim(text: string): void;
  /** A finished utterance and the language it was heard in. */
  onFinal(text: string, lang: string): void;
  onProblem(problem: SpeechProblem): void;
  now?: () => number;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (id: unknown) => void;
};

function asProblem(err: unknown): SpeechProblem {
  if (err && typeof err === "object" && typeof (err as { kind?: unknown }).kind === "string") return err as SpeechProblem;
  return { kind: "start" };
}

/** Finals that arrive this close together and say the same thing are one utterance reported twice. */
const SAME_FINAL_MS = 2000;

export class DictationSession {
  private readonly driver: SpeechDriver;
  private readonly host: SessionHost;
  private state: SessionState = "idle";
  private wanted = false;
  private lang = "en-US";
  /** Bumped by every begin and by cancel: events of an older run are ignored. */
  private run = 0;
  private history: number[] = [];
  private heard = false;
  private switching = false;
  private lastFinal: { text: string; at: number } | null = null;
  private timer: unknown = null;

  constructor(driver: SpeechDriver, host: SessionHost) {
    this.driver = driver;
    this.host = host;
  }

  /** The language being listened in (or the one the next start will use). */
  get language(): string {
    return this.lang;
  }

  /** True from start until stop, cancel or a problem — through pauses and restarts. */
  get active(): boolean {
    return this.wanted;
  }

  private now(): number {
    return this.host.now ? this.host.now() : Date.now();
  }

  private setState(next: SessionState): void {
    if (this.state === next) return;
    this.state = next;
    this.host.onState(next);
  }

  private clearTimer(): void {
    if (this.timer === null) return;
    (this.host.clearTimer ?? ((id: unknown) => clearTimeout(id as ReturnType<typeof setTimeout>)))(this.timer);
    this.timer = null;
  }

  private fail(problem: SpeechProblem): void {
    this.wanted = false;
    this.clearTimer();
    this.setState("idle");
    this.host.onInterim("");
    this.host.onProblem(problem);
  }

  async start(lang: string): Promise<boolean> {
    if (this.wanted) return true;
    this.wanted = true;
    this.lang = lang;
    this.history = [];
    this.heard = false;
    this.switching = false;
    this.lastFinal = null;
    this.setState("starting");
    return this.begin();
  }

  private async begin(): Promise<boolean> {
    const run = ++this.run;
    const lang = this.lang;
    const events: DriverEvents = {
      partial: (text) => {
        if (run !== this.run) return;
        if (text) this.heard = true;
        this.host.onInterim(text);
      },
      final: (text) => {
        if (run !== this.run) return;
        const clean = (text ?? "").trim();
        if (!clean) return;
        const at = this.now();
        if (this.lastFinal && at - this.lastFinal.at < SAME_FINAL_MS && sameUtterance(this.lastFinal.text, clean)) return;
        this.lastFinal = { text: clean, at };
        this.heard = true;
        // The finished words first, then "nothing in progress": the box shows the words in
        // progress, and the final has to replace them before they are let go.
        this.host.onFinal(clean, lang);
        this.host.onInterim("");
      },
      ended: (problem) => {
        if (run !== this.run) return;
        if (problem) return this.fail(problem);
        if (!this.wanted) {
          this.setState("idle");
          this.host.onInterim("");
          return;
        }
        if (this.timer !== null) return; // already on its way back
        const verdict = restartAllowed(this.history, this.now(), this.heard || this.switching);
        this.history = verdict.history;
        this.heard = false;
        this.switching = false;
        if (!verdict.ok) return this.fail({ kind: "loop" });
        const again = () => {
          this.timer = null;
          if (this.wanted) void this.begin();
        };
        if (this.driver.restartDelay > 0) {
          this.timer = (this.host.setTimer ?? ((fn: () => void, ms: number) => setTimeout(fn, ms)))(again, this.driver.restartDelay);
        } else {
          again();
        }
      },
    };
    try {
      await this.driver.begin(lang, events);
    } catch (err) {
      if (run === this.run) this.fail(asProblem(err));
      return false;
    }
    if (run !== this.run) return false; // cancelled, or superseded, while starting
    if (!this.wanted) {
      this.driver.end();
      return false;
    }
    this.setState("listening");
    if (this.lang !== lang) {
      // The language changed while the engine was starting.
      this.switching = true;
      this.driver.end();
    }
    return true;
  }

  /**
   * Listen in another language. Mid-session the engine is asked to finish:
   * what was said so far lands as that language's words, then listening
   * picks up in the new one.
   */
  setLanguage(lang: string): void {
    if (lang === this.lang) return;
    this.lang = lang;
    if (this.wanted && this.state === "listening") {
      this.switching = true;
      this.driver.end();
    }
  }

  /** Stop listening. Words already heard still arrive and are typed. */
  stop(): void {
    if (!this.wanted) return;
    this.wanted = false;
    this.clearTimer();
    this.setState("idle");
    this.driver.end();
  }

  /** Stop listening and drop whatever was in flight: nothing more is typed. */
  cancel(): void {
    this.wanted = false;
    this.run++;
    this.clearTimer();
    this.driver.kill();
    this.setState("idle");
    this.host.onInterim("");
  }
}

/* ── Web Speech driver ────────────────────────────────────────────────── */

type SRResult = { isFinal: boolean; 0: { transcript: string } };
type SREvent = { resultIndex: number; results: ArrayLike<SRResult> };
export type WebRecognition = {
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

export type WebDeps = {
  /** A fresh recognition object, or null when the browser has none. */
  create(): WebRecognition | null;
  /**
   * Open the microphone once, before the first listen, so the permission
   * prompt fires and a failure can be named exactly. Resolve when it
   * worked; reject with the DOMException. Leave it out where there is no
   * media-devices API: recognition then tries by itself.
   */
  openMic?: () => Promise<void>;
};

export function webDriver(deps: WebDeps): SpeechDriver {
  let rec: WebRecognition | null = null;
  let micChecked = false;
  let micOk = false;
  const drop = (r: WebRecognition | null) => {
    if (!r) return;
    r.onresult = null;
    r.onend = null;
    r.onerror = null;
  };
  return {
    kind: "web",
    restartDelay: 0,
    async begin(lang, on) {
      if (!micChecked && deps.openMic) {
        try {
          await deps.openMic();
          micOk = true;
        } catch (err) {
          const name = err && typeof err === "object" && "name" in err ? String((err as { name: unknown }).name) : null;
          throw { kind: "mic", check: classifyMicError(name) } satisfies SpeechProblem;
        }
      }
      micChecked = true;
      const next = deps.create();
      if (!next) throw { kind: "start" } satisfies SpeechProblem;
      let problem: SpeechProblem | undefined;
      next.lang = lang;
      next.continuous = true;
      next.interimResults = true;
      next.onresult = (e) => {
        let interim = "";
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const r = e.results[i];
          const transcript = r?.[0]?.transcript ?? "";
          if (r?.isFinal) on.final(transcript);
          else interim += transcript;
        }
        on.partial(interim);
      };
      next.onerror = (e) => {
        const code = e?.error ?? "";
        // "aborted" is a stop: ours, or another recognizer taking the mic. `onend` follows.
        if (code === "aborted") return;
        // Every other code ends the session, a silent pause ("no-speech")
        // included, as before: riding through it would mean a toast every
        // few seconds of silence. Mic verified but recognition refused means
        // speech recognition is what is blocked, not the microphone.
        if ((code === "not-allowed" || code === "service-not-allowed") && micOk) problem = { kind: "blocked" };
        else problem = { kind: "error", code: code || "unknown" };
      };
      next.onend = () => {
        if (rec === next) rec = null;
        drop(next);
        on.ended(problem);
      };
      rec = next;
      try {
        next.start();
      } catch {
        rec = null;
        drop(next);
        throw { kind: "start" } satisfies SpeechProblem;
      }
    },
    end() {
      try {
        rec?.stop();
      } catch {
        /* already stopped; onend still follows */
      }
    },
    kill() {
      const r = rec;
      rec = null;
      drop(r);
      try {
        r?.abort();
      } catch {
        /* nothing to abort */
      }
    },
  };
}

/* ── Native driver (Apple's recognizer through the Capacitor plugin) ──── */

export type NativeDeps = {
  plugin: NativeSpeechPlugin;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (id: unknown) => void;
};

/**
 * How long after the plugin says "stopped" before the utterance is closed.
 * On stop the plugin reports "stopped" at once, then the recognizer hands
 * over its final transcript, then "stopped" again. Committing on the first
 * report typed the words twice, or typed the rougher partial. Waiting this
 * long lets the final transcript replace the partial first.
 */
export const NATIVE_SETTLE_MS = 350;

export function nativeDriver(deps: NativeDeps): SpeechDriver {
  const { plugin } = deps;
  const setTimer = deps.setTimer ?? ((fn: () => void, ms: number) => setTimeout(fn, ms));
  const clearTimer = deps.clearTimer ?? ((id: unknown) => clearTimeout(id as ReturnType<typeof setTimeout>));
  let ready = false;
  let supported: string[] | null = null;
  let on: DriverEvents | null = null;
  let partial = "";
  let settle: unknown = null;
  /** Bumped by begin and kill, so a settle that was waiting on isListening() knows it is stale. */
  let epoch = 0;

  const closeUtterance = () => {
    const text = partial.trim();
    partial = "";
    if (text) on?.final(text);
  };

  const onStopped = () => {
    if (settle !== null || !on) return;
    const mine = epoch;
    settle = setTimer(() => {
      settle = null;
      void (async () => {
        let running = false;
        try {
          running = (await plugin.isListening?.())?.listening === true;
        } catch {
          running = false;
        }
        if (mine !== epoch || !on) return;
        // A late "stopped" from the recognition task before this one: the engine is fine.
        if (running) return;
        closeUtterance();
        on.ended();
      })();
    }, NATIVE_SETTLE_MS);
  };

  const prepare = async () => {
    let available = true;
    try {
      available = (await plugin.available()).available !== false;
    } catch {
      available = true;
    }
    if (!available) throw { kind: "unavailable" } satisfies SpeechProblem;
    // The native request is what lists Nexus under iOS Settings → Privacy &
    // Security → Speech Recognition; the web API never could.
    let perms = await plugin.checkPermissions().catch(() => null);
    if (!nativePermissionGranted(perms)) perms = await plugin.requestPermissions().catch(() => null);
    if (!nativePermissionGranted(perms)) throw { kind: "denied" } satisfies SpeechProblem;
    try {
      const list = (await plugin.getSupportedLanguages?.())?.languages;
      supported = Array.isArray(list) ? list.filter((l): l is string => typeof l === "string" && l.length > 0) : null;
    } catch {
      supported = null;
    }
    await plugin.removeAllListeners().catch(() => undefined);
    await plugin.addListener("partialResults", (data) => {
      if (!on) return;
      const step = utteranceStep(partial, data.matches?.[0] ?? "");
      if (step.commit) on.final(step.commit);
      partial = step.current;
      on.partial(step.current);
    });
    await plugin.addListener("listeningState", (data) => {
      if (data.status === "stopped") onStopped();
    });
    ready = true;
  };

  return {
    kind: "native",
    restartDelay: 300,
    async begin(lang, events) {
      if (!ready) {
        try {
          await prepare();
        } catch (err) {
          throw asProblem(err).kind === "start" ? ({ kind: "unavailable" } satisfies SpeechProblem) : err;
        }
      }
      // An unsupported locale makes SFSpeechRecognizer nil: the plugin then
      // "listens" forever and never answers. Only ask for what the device lists.
      const locale = supported && supported.length ? pickSupportedLocale(lang, supported) : lang;
      if (!locale) throw { kind: "language", tag: lang } satisfies SpeechProblem;
      epoch++;
      if (settle !== null) {
        clearTimer(settle);
        settle = null;
      }
      on = events;
      partial = "";
      try {
        await plugin.start({ language: locale, partialResults: true, popup: false, maxResults: 5 });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err ?? "");
        if (/ongoing/i.test(msg)) return; // it is already listening: nothing to do
        on = null;
        throw (/permission|denied|not authorized/i.test(msg) ? { kind: "denied" } : { kind: "unavailable" }) satisfies SpeechProblem;
      }
    },
    end() {
      void plugin.stop().catch(() => undefined);
    },
    kill() {
      epoch++;
      if (settle !== null) {
        clearTimer(settle);
        settle = null;
      }
      on = null;
      partial = "";
      ready = false;
      void plugin.stop().catch(() => undefined);
      void plugin.removeAllListeners().catch(() => undefined);
    },
  };
}

/** The locales the native recognizer reports, or null when it cannot say. Never throws. */
export async function nativeSupportedLocales(plugin: NativeSpeechPlugin | null): Promise<string[] | null> {
  if (!plugin?.getSupportedLanguages) return null;
  try {
    const list = (await plugin.getSupportedLanguages())?.languages;
    const out = Array.isArray(list) ? list.filter((l): l is string => typeof l === "string" && l.length > 0) : [];
    return out.length ? out : null;
  } catch {
    return null;
  }
}

/* ── Server driver (the Nexus server, a phrase at a time) ─────────────── */

export type ServerDeps = {
  /**
   * Open the microphone and hand over mono blocks at `rate` until closed.
   * Reject with the DOMException when the microphone cannot be opened.
   */
  capture(onBlock: (samples: Float32Array, rate: number) => void): Promise<{ close(): void }>;
  /** Have one phrase (a WAV file) written down in `lang`. Never rejects. */
  recognize(wav: Uint8Array, lang: string): Promise<RecognizeResult>;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (id: unknown) => void;
};

/** A microphone that opened but delivers no audio at all within this long is treated as one that did not open. */
export const SERVER_SILENT_MIC_MS = 4000;

/**
 * Dictation through the server. The microphone is recorded here, cut into
 * phrases where the talking pauses, and each phrase is sent as soon as it
 * has ended; its words arrive as a finished utterance a moment later, in
 * the order they were said. There are no words in progress: the server
 * hears a phrase only once it is over. Silence is never sent.
 */
export function serverDriver(deps: ServerDeps): SpeechDriver {
  const setTimer = deps.setTimer ?? ((fn: () => void, ms: number) => setTimeout(fn, ms));
  const clearTimer = deps.clearTimer ?? ((id: unknown) => clearTimeout(id as ReturnType<typeof setTimeout>));
  let watch: unknown = null;
  let mic: { close(): void } | null = null;
  let on: DriverEvents | null = null;
  let lang = "";
  /** Bumped by begin and kill: answers for an older run are dropped. */
  let epoch = 0;
  let pending = 0;
  let ending = false;
  let failed: SpeechProblem | undefined;
  let detector = new PhraseDetector();
  let down: Downsampler | null = null;
  let order: Promise<void> = Promise.resolve();

  const closeMic = () => {
    if (watch !== null) {
      clearTimer(watch);
      watch = null;
    }
    const m = mic;
    mic = null;
    try {
      m?.close();
    } catch {
      /* already closed */
    }
  };

  const finish = (mine: number) => {
    if (mine !== epoch || !on) return;
    const events = on;
    on = null;
    closeMic();
    events.ended(failed);
  };

  const send = (samples: Float32Array, mine: number) => {
    const spokenIn = lang;
    pending++;
    const answer = deps.recognize(encodeWav(samples), spokenIn).catch((): RecognizeResult => ({ ok: false, why: "failed" }));
    // Answers are handed on in the order the phrases were said, whichever comes back first.
    order = order.then(async () => {
      const r = await answer;
      pending--;
      if (mine !== epoch || !on) return;
      if (r.ok) {
        if (r.text) on.final(r.text);
      } else if (!failed) {
        failed = { kind: "server", why: r.why, tag: spokenIn };
      }
      // One refusal ends it: sending phrase after phrase into a server that says no helps nobody.
      if (failed || (ending && pending === 0)) finish(mine);
    });
  };

  return {
    kind: "server",
    restartDelay: 0,
    async begin(language, events) {
      const mine = ++epoch;
      lang = language;
      ending = false;
      failed = undefined;
      pending = 0;
      detector = new PhraseDetector();
      down = null;
      order = Promise.resolve();
      on = events;
      try {
        let heard = false;
        const opened = await deps.capture((samples, rate) => {
          if (mine !== epoch || ending || !on) return;
          if (!heard) {
            heard = true;
            if (watch !== null) {
              clearTimer(watch);
              watch = null;
            }
          }
          if (!down) down = new Downsampler(rate);
          for (const phrase of detector.push(down.push(samples))) send(phrase, mine);
        });
        if (mine !== epoch) {
          // Cancelled while the microphone was opening.
          opened.close();
          return;
        }
        mic = opened;
        // An audio graph that never starts (a suspended context) would otherwise sit there "listening" for ever.
        watch = setTimer(() => {
          watch = null;
          if (mine !== epoch || !on || ending || heard) return;
          failed = { kind: "mic", check: "unknown" };
          finish(mine);
        }, SERVER_SILENT_MIC_MS);
      } catch (err) {
        if (mine === epoch) on = null;
        const name = err && typeof err === "object" && "name" in err ? String((err as { name: unknown }).name) : null;
        throw { kind: "mic", check: classifyMicError(name) } satisfies SpeechProblem;
      }
    },
    end() {
      if (!on || ending) return;
      ending = true;
      closeMic();
      const mine = epoch;
      // What was being said when it was stopped still counts.
      const last = detector.flush();
      if (last) send(last, mine);
      else if (pending === 0) order = order.then(() => finish(mine));
    },
    kill() {
      epoch++;
      on = null;
      pending = 0;
      closeMic();
    },
  };
}

/* ── Routed driver (the right engine for each language) ───────────────── */

/**
 * One driver that hands each `begin` to the engine `route` names for that
 * language. A language switch in the middle of a session therefore also
 * switches engine, when the new language lives somewhere else. `route`
 * returning null means nothing here can listen in that language.
 */
export function routedDriver(route: (lang: string) => SpeechDriver | null, fallback: SpeechDriver["kind"] = "web"): SpeechDriver {
  let active: SpeechDriver | null = null;
  const used = new Set<SpeechDriver>();
  return {
    get kind() {
      return active?.kind ?? fallback;
    },
    get restartDelay() {
      return active?.restartDelay ?? 0;
    },
    async begin(lang, on) {
      const next = route(lang);
      if (!next) throw { kind: "language", tag: lang } satisfies SpeechProblem;
      active = next;
      used.add(next);
      await next.begin(lang, on);
    },
    end() {
      active?.end();
    },
    kill() {
      for (const d of used) d.kill();
      used.clear();
      active = null;
    },
  };
}
