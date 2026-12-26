import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DictationSession,
  NATIVE_SETTLE_MS,
  SERVER_SILENT_MIC_MS,
  nativeDriver,
  nativeSupportedLocales,
  routedDriver,
  serverDriver,
  webDriver,
  type DriverEvents,
  type SessionState,
  type SpeechDriver,
  type SpeechProblem,
  type WebRecognition,
} from "./speechSession.ts";
import { RESTART_MAX, type NativeSpeechPlugin } from "./voiceTyping.ts";
import { CAPTURE_RATE } from "./speechCapture.ts";
import type { RecognizeResult } from "./speechServer.ts";

const flush = async () => {
  for (let i = 0; i < 12; i++) await Promise.resolve();
};

function clock() {
  let now = 0;
  let seq = 0;
  const timers = new Map<number, { at: number; fn: () => void }>();
  return {
    now: () => now,
    setTimer: (fn: () => void, ms: number): unknown => {
      const id = ++seq;
      timers.set(id, { at: now + ms, fn });
      return id;
    },
    clearTimer: (id: unknown) => {
      timers.delete(id as number);
    },
    pending: () => timers.size,
    async advance(ms: number) {
      const end = now + ms;
      for (;;) {
        const next = [...timers.entries()].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
        if (!next) break;
        now = next[1].at;
        timers.delete(next[0]);
        next[1].fn();
        await flush();
      }
      now = end;
      await flush();
    },
  };
}

function fakeDriver(kind: "web" | "native" = "web", restartDelay = 0) {
  const d = {
    kind,
    restartDelay,
    begins: [] as string[],
    ends: 0,
    kills: 0,
    on: null as DriverEvents | null,
    failNext: null as SpeechProblem | null,
    gate: null as Promise<void> | null,
    async begin(lang: string, on: DriverEvents) {
      d.begins.push(lang);
      if (d.gate) await d.gate;
      if (d.failNext) {
        const p = d.failNext;
        d.failNext = null;
        throw p;
      }
      d.on = on;
    },
    end() {
      d.ends++;
    },
    kill() {
      d.kills++;
    },
  };
  return d as typeof d & SpeechDriver;
}

function host(c = clock()) {
  const h = {
    states: [] as SessionState[],
    interim: [] as string[],
    finals: [] as [string, string][],
    problems: [] as SpeechProblem[],
    onState: (s: SessionState) => void h.states.push(s),
    onInterim: (t: string) => void h.interim.push(t),
    onFinal: (t: string, lang: string) => void h.finals.push([t, lang]),
    onProblem: (p: SpeechProblem) => void h.problems.push(p),
    now: c.now,
    setTimer: c.setTimer,
    clearTimer: c.clearTimer,
  };
  return h;
}

test("session: start, live words, finished utterances with their language", async () => {
  const d = fakeDriver();
  const h = host();
  const s = new DictationSession(d, h);
  assert.equal(await s.start("hu-HU"), true);
  assert.deepEqual(h.states, ["starting", "listening"]);
  assert.equal(s.active, true);
  d.on!.partial("szia hogy");
  d.on!.final("  szia hogy vagy ");
  assert.deepEqual(h.interim, ["szia hogy", ""]);
  assert.deepEqual(h.finals, [["szia hogy vagy", "hu-HU"]]);
  d.on!.final("   ");
  assert.equal(h.finals.length, 1);
  // A second start while active is a no-op.
  assert.equal(await s.start("en-US"), true);
  assert.deepEqual(d.begins, ["hu-HU"]);
});

test("session: the same utterance reported twice is typed once; saying it again later is typed again", async () => {
  const c = clock();
  const d = fakeDriver();
  const h = host(c);
  const s = new DictationSession(d, h);
  await s.start("en-US");
  d.on!.final("hello world");
  d.on!.final("Hello world.");
  assert.equal(h.finals.length, 1);
  await c.advance(2500);
  d.on!.final("hello world");
  assert.equal(h.finals.length, 2);
});

test("session: an engine that ends after a pause is picked back up in the same language", async () => {
  const d = fakeDriver();
  const h = host();
  const s = new DictationSession(d, h);
  await s.start("en-US");
  d.on!.final("first sentence");
  d.on!.ended();
  await flush();
  assert.deepEqual(d.begins, ["en-US", "en-US"]);
  assert.deepEqual(h.states, ["starting", "listening"]);
  d.on!.final("second sentence");
  assert.deepEqual(h.finals.map((f) => f[0]), ["first sentence", "second sentence"]);
  assert.equal(h.problems.length, 0);
});

test("session: switching language mid-sentence lands the old words in the old language, then listens in the new one", async () => {
  const d = fakeDriver();
  const h = host();
  const s = new DictationSession(d, h);
  await s.start("hu-HU");
  const old = d.on!;
  s.setLanguage("en-US");
  assert.equal(d.ends, 1);
  assert.equal(s.language, "en-US");
  old.final("ezt még magyarul mondtam");
  old.ended();
  await flush();
  assert.deepEqual(d.begins, ["hu-HU", "en-US"]);
  d.on!.final("and this is english");
  assert.deepEqual(h.finals, [
    ["ezt még magyarul mondtam", "hu-HU"],
    ["and this is english", "en-US"],
  ]);
  // The old engine speaking up after the hand-over is ignored.
  old.final("ghost");
  old.ended();
  await flush();
  assert.equal(h.finals.length, 2);
  assert.equal(d.begins.length, 2);
  // Same language again: nothing happens.
  s.setLanguage("en-US");
  assert.equal(d.ends, 1);
});

test("session: a language picked while the engine is still starting is honoured as soon as it is up", async () => {
  const d = fakeDriver();
  const h = host();
  const s = new DictationSession(d, h);
  let open!: () => void;
  d.gate = new Promise<void>((r) => (open = r));
  const started = s.start("hu-HU");
  s.setLanguage("de-DE");
  assert.equal(d.ends, 0);
  d.gate = null;
  open();
  await started;
  assert.equal(d.ends, 1);
  d.on!.ended();
  await flush();
  assert.deepEqual(d.begins, ["hu-HU", "de-DE"]);
  assert.equal(h.problems.length, 0);
});

test("session: stop lets the words in flight land and does not restart", async () => {
  const d = fakeDriver();
  const h = host();
  const s = new DictationSession(d, h);
  await s.start("en-US");
  s.stop();
  assert.equal(s.active, false);
  assert.equal(d.ends, 1);
  assert.equal(h.states.at(-1), "idle");
  d.on!.final("the last words");
  d.on!.ended();
  await flush();
  assert.deepEqual(h.finals, [["the last words", "en-US"]]);
  assert.deepEqual(d.begins, ["en-US"]);
  // Stopping twice is harmless.
  s.stop();
  assert.equal(d.ends, 1);
});

test("session: cancel drops the words in flight", async () => {
  const d = fakeDriver();
  const h = host();
  const s = new DictationSession(d, h);
  await s.start("en-US");
  const old = d.on!;
  old.partial("half a sent");
  s.cancel();
  assert.equal(d.kills, 1);
  assert.equal(h.states.at(-1), "idle");
  old.final("half a sentence");
  old.ended();
  await flush();
  assert.equal(h.finals.length, 0);
  assert.deepEqual(d.begins, ["en-US"]);
  // And it can start again afterwards.
  assert.equal(await s.start("hu-HU"), true);
  assert.deepEqual(d.begins, ["en-US", "hu-HU"]);
});

test("session: a start that fails reports the problem and leaves nothing running", async () => {
  const d = fakeDriver();
  const h = host();
  const s = new DictationSession(d, h);
  d.failNext = { kind: "mic", check: "denied" };
  assert.equal(await s.start("en-US"), false);
  assert.deepEqual(h.problems, [{ kind: "mic", check: "denied" }]);
  assert.deepEqual(h.states, ["starting", "idle"]);
  assert.equal(s.active, false);
  // A failure that is not a known problem still says something.
  d.begin = async () => {
    throw new Error("boom");
  };
  assert.equal(await s.start("en-US"), false);
  assert.deepEqual(h.problems.at(-1), { kind: "start" });
});

test("session: an engine that reports a problem ends the session; one that keeps ending in silence is not restarted forever", async () => {
  const d = fakeDriver();
  const h = host();
  const s = new DictationSession(d, h);
  await s.start("en-US");
  d.on!.ended({ kind: "error", code: "no-speech" });
  assert.deepEqual(h.problems, [{ kind: "error", code: "no-speech" }]);
  assert.equal(s.active, false);

  const d2 = fakeDriver();
  const h2 = host();
  const s2 = new DictationSession(d2, h2);
  await s2.start("en-US");
  for (let i = 0; i < RESTART_MAX; i++) {
    d2.on!.ended();
    await flush();
  }
  assert.equal(d2.begins.length, RESTART_MAX + 1);
  assert.equal(h2.problems.length, 0);
  d2.on!.ended();
  await flush();
  assert.deepEqual(h2.problems, [{ kind: "loop" }]);
  assert.equal(d2.begins.length, RESTART_MAX + 1);
  assert.equal(s2.active, false);
});

test("session: with a restart delay, two 'ended' reports mean one restart, and stop cancels a pending one", async () => {
  const c = clock();
  const d = fakeDriver("native", 300);
  const h = host(c);
  const s = new DictationSession(d, h);
  await s.start("en-US");
  d.on!.final("words");
  d.on!.ended();
  d.on!.ended();
  assert.equal(c.pending(), 1);
  await c.advance(300);
  assert.deepEqual(d.begins, ["en-US", "en-US"]);
  d.on!.ended();
  s.stop();
  assert.equal(c.pending(), 0);
  await c.advance(1000);
  assert.equal(d.begins.length, 2);
});

/* ── Web driver ───────────────────────────────────────────────────────── */

function fakeRecognition() {
  const made: (WebRecognition & { started: number; stopped: number; aborted: number })[] = [];
  const create = () => {
    const r = {
      lang: "",
      continuous: false,
      interimResults: false,
      onresult: null,
      onend: null,
      onerror: null,
      started: 0,
      stopped: 0,
      aborted: 0,
      start() {
        r.started++;
      },
      stop() {
        r.stopped++;
      },
      abort() {
        r.aborted++;
      },
    } as WebRecognition & { started: number; stopped: number; aborted: number };
    made.push(r);
    return r;
  };
  return { made, create };
}

function record() {
  const log: string[] = [];
  const on: DriverEvents = {
    partial: (t) => void log.push(`partial:${t}`),
    final: (t) => void log.push(`final:${t}`),
    ended: (p) => void log.push(p ? `ended:${p.kind}${"code" in p ? `:${p.code}` : ""}` : "ended"),
  };
  return { log, on };
}

test("web driver: results become live words and finished utterances; a pause ends cleanly", async () => {
  const f = fakeRecognition();
  let opened = 0;
  const d = webDriver({ create: f.create, openMic: async () => void opened++ });
  const { log, on } = record();
  await d.begin("hu-HU", on);
  const r = f.made[0];
  assert.equal(r.lang, "hu-HU");
  assert.equal(r.continuous, true);
  assert.equal(r.interimResults, true);
  assert.equal(r.started, 1);
  r.onresult!({ resultIndex: 0, results: [{ isFinal: false, 0: { transcript: "szia ho" } }] });
  r.onresult!({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: "szia hogy vagy" } }, { isFinal: false, 0: { transcript: "én" } }] });
  r.onend!();
  assert.deepEqual(log, ["partial:szia ho", "final:szia hogy vagy", "partial:én", "ended"]);
  // The microphone is opened once per driver, not once per restart.
  await d.begin("hu-HU", on);
  assert.equal(opened, 1);
  d.end();
  assert.equal(f.made[1].stopped, 1);
});

test("web driver: every failure is named for what it is", async () => {
  const f = fakeRecognition();
  // The microphone itself.
  const denied = webDriver({ create: f.create, openMic: async () => Promise.reject({ name: "NotAllowedError" }) });
  await assert.rejects(denied.begin("en-US", record().on), (e: unknown) => {
    assert.deepEqual(e, { kind: "mic", check: "denied" });
    return true;
  });
  assert.equal(f.made.length, 0);
  // The microphone works; recognition is what is refused.
  const d = webDriver({ create: f.create, openMic: async () => undefined });
  const a = record();
  await d.begin("en-US", a.on);
  f.made[0].onerror!({ error: "not-allowed" });
  f.made[0].onend!();
  assert.deepEqual(a.log, ["ended:blocked"]);
  // Silence, and a deliberate stop.
  const b = record();
  await d.begin("en-US", b.on);
  f.made[1].onerror!({ error: "no-speech" });
  f.made[1].onend!();
  assert.deepEqual(b.log, ["ended:error:no-speech"]);
  const c = record();
  await d.begin("en-US", c.on);
  f.made[2].onerror!({ error: "aborted" });
  f.made[2].onend!();
  assert.deepEqual(c.log, ["ended"]);
  // No mic preflight available (no media-devices API): not-allowed is reported as the code it is.
  const bare = webDriver({ create: f.create });
  const e = record();
  await bare.begin("en-US", e.on);
  f.made[3].onerror!({ error: "not-allowed" });
  f.made[3].onend!();
  assert.deepEqual(e.log, ["ended:error:not-allowed"]);
  // No recognizer at all, and one that throws on start.
  await assert.rejects(webDriver({ create: () => null }).begin("en-US", record().on), (x: unknown) => (x as SpeechProblem).kind === "start");
  const broken = webDriver({
    create: () => {
      const r = f.create();
      r.start = () => {
        throw new Error("InvalidStateError");
      };
      return r;
    },
  });
  await assert.rejects(broken.begin("en-US", record().on), (x: unknown) => (x as SpeechProblem).kind === "start");
});

test("web driver: kill aborts and nothing more is heard from that recognizer", async () => {
  const f = fakeRecognition();
  const d = webDriver({ create: f.create });
  const { log, on } = record();
  await d.begin("en-US", on);
  const r = f.made[0];
  d.kill();
  assert.equal(r.aborted, 1);
  // Unhooked: whatever the recognizer does next reaches nobody.
  assert.equal(r.onresult, null);
  assert.equal(r.onend, null);
  assert.equal(r.onerror, null);
  assert.deepEqual(log, []);
  d.kill(); // twice is harmless
  assert.equal(r.aborted, 1);
});

/* ── Native driver ────────────────────────────────────────────────────── */

function fakePlugin(over: Partial<{ perms: string; grant: boolean; available: boolean; supported: unknown[] | null }> = {}) {
  type Fn = (data: { matches?: string[]; status?: string }) => void;
  const listeners: Record<string, Fn[]> = { partialResults: [], listeningState: [] };
  const p = {
    perms: over.perms ?? "granted",
    listening: false,
    started: [] as { language?: string }[],
    calls: [] as string[],
    rejectStart: null as string | null,
    available: async () => ({ available: over.available ?? true }),
    checkPermissions: async () => ({ speechRecognition: p.perms }),
    requestPermissions: async () => {
      p.calls.push("request");
      if (over.grant) p.perms = "granted";
      return { speechRecognition: p.perms };
    },
    getSupportedLanguages: async () => ({ languages: over.supported === undefined ? ["en-US", "hu_HU", "de-DE", "pt-BR"] : over.supported ?? undefined }),
    isListening: async () => ({ listening: p.listening }),
    start: async (o?: { language?: string }) => {
      if (p.listening) throw new Error("Ongoing speech recognition");
      if (p.rejectStart) throw new Error(p.rejectStart);
      p.started.push(o ?? {});
      p.listening = true;
      return {};
    },
    stop: async () => {
      p.calls.push("stop");
      if (p.listening) {
        p.listening = false;
        p.emit("listeningState", { status: "stopped" });
      }
    },
    addListener: async (name: "partialResults" | "listeningState", fn: Fn) => {
      listeners[name].push(fn);
      return { remove: async () => undefined };
    },
    removeAllListeners: async () => {
      p.calls.push("removeAll");
      listeners.partialResults = [];
      listeners.listeningState = [];
    },
    emit(name: string, data: { matches?: string[]; status?: string }) {
      for (const fn of [...listeners[name]]) fn(data);
    },
    count: () => listeners.partialResults.length + listeners.listeningState.length,
  };
  return p as typeof p & NativeSpeechPlugin;
}

test("native driver: asks permission natively, listens in the device's own spelling of the locale", async () => {
  const c = clock();
  const p = fakePlugin({ perms: "prompt", grant: true });
  const d = nativeDriver({ plugin: p, setTimer: c.setTimer, clearTimer: c.clearTimer });
  const { log, on } = record();
  await d.begin("hu-HU", on);
  assert.deepEqual(p.calls.filter((x) => x === "request"), ["request"]);
  assert.equal(p.started[0].language, "hu_HU");
  assert.equal(p.count(), 2);
  // Partials grow; a partial that starts over means the last utterance is done.
  p.emit("partialResults", { matches: ["szia"] });
  p.emit("partialResults", { matches: ["szia hogy vagy"] });
  p.emit("partialResults", { matches: ["holnap"] });
  assert.deepEqual(log, ["partial:szia", "partial:szia hogy vagy", "final:szia hogy vagy", "partial:holnap"]);
  // Another region of the same language is used when the exact one is missing.
  d.kill();
  await d.begin("pt-PT", on);
  assert.equal(p.started.at(-1)!.language, "pt-BR");
});

test("native driver: denied, unavailable and a language this device lacks are told apart, before anything listens", async () => {
  const c = clock();
  const denied = fakePlugin({ perms: "denied" });
  await assert.rejects(nativeDriver({ plugin: denied, ...c }).begin("en-US", record().on), (e: unknown) => (e as SpeechProblem).kind === "denied");
  assert.equal(denied.started.length, 0);
  const off = fakePlugin({ available: false });
  await assert.rejects(nativeDriver({ plugin: off, ...c }).begin("en-US", record().on), (e: unknown) => (e as SpeechProblem).kind === "unavailable");
  const p = fakePlugin();
  const d = nativeDriver({ plugin: p, ...c });
  await assert.rejects(d.begin("fil-PH", record().on), (e: unknown) => {
    assert.deepEqual(e, { kind: "language", tag: "fil-PH" });
    return true;
  });
  assert.equal(p.started.length, 0);
  // A recognizer that cannot list its languages is simply given the locale asked for.
  const mute = fakePlugin({ supported: null });
  await nativeDriver({ plugin: mute, ...c }).begin("fil-PH", record().on);
  assert.equal(mute.started[0].language, "fil-PH");
  // A start refused for permission reads as denied; anything else as unavailable.
  const late = fakePlugin();
  late.rejectStart = "User denied access to microphone";
  await assert.rejects(nativeDriver({ plugin: late, ...c }).begin("en-US", record().on), (e: unknown) => (e as SpeechProblem).kind === "denied");
  late.rejectStart = "Unknown error occured";
  await assert.rejects(nativeDriver({ plugin: late, ...c }).begin("en-US", record().on), (e: unknown) => (e as SpeechProblem).kind === "unavailable");
});

test("native driver: 'stopped', then the final transcript, then 'stopped' again types the sentence once, in its final form", async () => {
  const c = clock();
  const p = fakePlugin();
  const d = nativeDriver({ plugin: p, setTimer: c.setTimer, clearTimer: c.clearTimer });
  const { log, on } = record();
  await d.begin("en-US", on);
  p.emit("partialResults", { matches: ["see you tomorrow at"] });
  d.end(); // → plugin.stop() → "stopped" at once
  await flush();
  p.emit("partialResults", { matches: ["See you tomorrow at six."] }); // the recognizer's final transcript
  p.emit("listeningState", { status: "stopped" }); // and its own "stopped"
  assert.deepEqual(log, ["partial:see you tomorrow at", "partial:See you tomorrow at six."]);
  await c.advance(NATIVE_SETTLE_MS);
  assert.deepEqual(log.slice(2), ["final:See you tomorrow at six.", "ended"]);
  await c.advance(2000);
  assert.equal(log.length, 4);
});

test("native driver: a late 'stopped' from the task before is ignored while the engine is listening; 'ongoing' means it already is", async () => {
  const c = clock();
  const p = fakePlugin();
  const d = nativeDriver({ plugin: p, setTimer: c.setTimer, clearTimer: c.clearTimer });
  const { log, on } = record();
  await d.begin("en-US", on);
  p.emit("listeningState", { status: "stopped" }); // not ours: the engine is running
  await c.advance(NATIVE_SETTLE_MS + 50);
  assert.deepEqual(log, []);
  // Asked to listen while it already is: the plugin says "Ongoing", which is fine.
  await d.begin("en-US", on);
  assert.equal(p.started.length, 1);
  // A real stop while idle words remain: closed and reported.
  p.emit("partialResults", { matches: ["hello"] });
  p.listening = false;
  p.emit("listeningState", { status: "stopped" });
  await c.advance(NATIVE_SETTLE_MS);
  assert.deepEqual(log, ["partial:hello", "final:hello", "ended"]);
});

test("native driver: kill silences everything and the next listen sets up again", async () => {
  const c = clock();
  const p = fakePlugin();
  const d = nativeDriver({ plugin: p, setTimer: c.setTimer, clearTimer: c.clearTimer });
  const { log, on } = record();
  await d.begin("en-US", on);
  p.emit("partialResults", { matches: ["half"] });
  d.kill();
  await flush();
  assert.equal(p.count(), 0);
  assert.equal(p.listening, false);
  await c.advance(1000);
  assert.deepEqual(log, ["partial:half"]);
  await d.begin("hu-HU", on);
  assert.equal(p.count(), 2);
  assert.equal(p.started.at(-1)!.language, "hu_HU");
});

test("session + native driver: a language switch mid-sentence, end to end", async () => {
  const c = clock();
  const p = fakePlugin();
  const h = host(c);
  const s = new DictationSession(nativeDriver({ plugin: p, setTimer: c.setTimer, clearTimer: c.clearTimer }), h);
  assert.equal(await s.start("hu-HU"), true);
  p.emit("partialResults", { matches: ["holnap találkozunk"] });
  s.setLanguage("en-US");
  await flush();
  p.emit("partialResults", { matches: ["Holnap találkozunk."] });
  p.emit("listeningState", { status: "stopped" });
  await c.advance(NATIVE_SETTLE_MS); // utterance closed, restart scheduled
  assert.deepEqual(h.finals, [["Holnap találkozunk.", "hu-HU"]]);
  await c.advance(300);
  assert.deepEqual(p.started.map((o) => o.language), ["hu_HU", "en-US"]);
  p.emit("partialResults", { matches: ["see you tomorrow"] });
  s.stop();
  await flush();
  await c.advance(NATIVE_SETTLE_MS);
  assert.deepEqual(h.finals, [
    ["Holnap találkozunk.", "hu-HU"],
    ["see you tomorrow", "en-US"],
  ]);
  assert.equal(h.problems.length, 0);
  assert.equal(h.states.at(-1), "idle");
  await c.advance(5000);
  assert.equal(p.started.length, 2);
});

test("session + native driver: a language the device lacks is a named problem, not a silent session", async () => {
  const c = clock();
  const p = fakePlugin();
  const h = host(c);
  const s = new DictationSession(nativeDriver({ plugin: p, setTimer: c.setTimer, clearTimer: c.clearTimer }), h);
  assert.equal(await s.start("sr-RS"), false);
  assert.deepEqual(h.problems, [{ kind: "language", tag: "sr-RS" }]);
  assert.equal(p.started.length, 0);
});

test("nativeSupportedLocales: the device's list, or null when it cannot say", async () => {
  assert.deepEqual(await nativeSupportedLocales(fakePlugin()), ["en-US", "hu_HU", "de-DE", "pt-BR"]);
  assert.equal(await nativeSupportedLocales(fakePlugin({ supported: [] })), null);
  assert.equal(await nativeSupportedLocales(fakePlugin({ supported: null })), null);
  assert.equal(await nativeSupportedLocales(null), null);
  const throwing = fakePlugin();
  throwing.getSupportedLanguages = async () => {
    throw new Error("not on Android 13");
  };
  assert.equal(await nativeSupportedLocales(throwing), null);
});

/* ── Server driver ────────────────────────────────────────────────────── */

/** A tone standing in for a voice, and room noise standing in for a pause, as 48 kHz microphone blocks. */
function sound(ms: number, level: number, rate = 48000): Float32Array {
  const out = new Float32Array(Math.round((rate * ms) / 1000));
  for (let i = 0; i < out.length; i++) out[i] = level * Math.sin((2 * Math.PI * 220 * i) / rate);
  return out;
}

function fakeServer() {
  const f = {
    onBlock: null as ((samples: Float32Array, rate: number) => void) | null,
    opened: 0,
    closed: 0,
    micError: null as { name: string } | null,
    /** What the server was sent: the language and the audio's length in milliseconds. */
    sent: [] as { lang: string; ms: number }[],
    /** Answers still owed, oldest first. */
    waiting: [] as ((r: RecognizeResult) => void)[],
    capture: async (onBlock: (samples: Float32Array, rate: number) => void) => {
      if (f.micError) throw f.micError;
      f.opened++;
      f.onBlock = onBlock;
      return { close: () => void f.closed++ };
    },
    recognize: (wav: Uint8Array, lang: string) => {
      f.sent.push({ lang, ms: Math.round(((wav.length - 44) / 2 / CAPTURE_RATE) * 1000) });
      return new Promise<RecognizeResult>((resolve) => f.waiting.push(resolve));
    },
    /** Someone talks for `ms`, then is quiet for `pause`. */
    talk(ms: number, pause = 1000) {
      const audio = [sound(ms, 0.2), sound(pause, 0.0005)];
      for (const part of audio) for (let i = 0; i < part.length; i += 2048) f.onBlock?.(part.slice(i, i + 2048), 48000);
    },
    answer(text: string | RecognizeResult) {
      f.waiting.shift()?.(typeof text === "string" ? { ok: true, text } : text);
    },
  };
  return f;
}

test("server driver: each phrase is sent when the talking pauses, and typed in the order it was said", async () => {
  const f = fakeServer();
  const c = clock();
  const h = host(c);
  const s = new DictationSession(serverDriver({ capture: f.capture, recognize: f.recognize, setTimer: c.setTimer, clearTimer: c.clearTimer }), h);
  assert.equal(await s.start("lt-LT"), true);
  assert.deepEqual(h.states, ["starting", "listening"]);
  f.talk(1200);
  f.talk(900);
  assert.deepEqual(f.sent.map((x) => x.lang), ["lt-LT", "lt-LT"]);
  assert.ok(f.sent.every((x) => x.ms >= 900 && x.ms <= 2200), JSON.stringify(f.sent));
  // The second answer comes back first: it still waits its turn.
  f.waiting[1]({ ok: true, text: "antras sakinys" });
  await flush();
  assert.deepEqual(h.finals, []);
  f.waiting[0]({ ok: true, text: "pirmas sakinys" });
  await flush();
  assert.deepEqual(h.finals, [["pirmas sakinys", "lt-LT"], ["antras sakinys", "lt-LT"]]);
  // Silence sends nothing.
  f.onBlock?.(sound(3000, 0.0005), 48000);
  assert.equal(f.sent.length, 2);
  assert.equal(h.problems.length, 0);
  assert.equal(c.pending(), 0);
});

test("server driver: stop sends what was being said and waits for its words; cancel drops them", async () => {
  const f = fakeServer();
  const h = host();
  const s = new DictationSession(serverDriver({ capture: f.capture, recognize: f.recognize }), h);
  await s.start("bg-BG");
  // Still talking when it is stopped.
  f.onBlock?.(sound(1500, 0.2), 48000);
  assert.equal(f.sent.length, 0);
  s.stop();
  assert.equal(f.closed, 1);
  assert.equal(f.sent.length, 1);
  assert.deepEqual(h.states, ["starting", "listening", "idle"]);
  f.answer("последните думи");
  await flush();
  assert.deepEqual(h.finals, [["последните думи", "bg-BG"]]);
  // A phrase with no words in it types nothing.
  await s.start("bg-BG");
  f.talk(800);
  f.answer("");
  await flush();
  assert.equal(h.finals.length, 1);
  // Cancel (Send): what is still on its way never lands.
  f.talk(800);
  s.cancel();
  f.answer("късно");
  await flush();
  assert.equal(h.finals.length, 1);
  assert.equal(f.closed, 2);
  assert.equal(h.problems.length, 0);
});

test("server driver: a refusal ends the session once, with the reason and the language", async () => {
  for (const why of ["not-set-up", "signin", "busy", "offline", "failed"] as const) {
    const f = fakeServer();
    const h = host();
    const s = new DictationSession(serverDriver({ capture: f.capture, recognize: f.recognize }), h);
    await s.start("et-EE");
    f.talk(900);
    f.talk(900);
    f.answer({ ok: false, why });
    await flush();
    assert.deepEqual(h.problems, [{ kind: "server", why, tag: "et-EE" }], why);
    assert.equal(s.active, false);
    assert.equal(f.closed, 1);
    // The phrase that was already on its way is not typed after the session ended, and nothing more is sent.
    f.answer("hilja");
    f.onBlock?.(sound(1500, 0.2), 48000);
    await flush();
    assert.deepEqual(h.finals, []);
    assert.equal(f.sent.length, 2);
  }
});

test("server driver: a microphone that will not open, or opens and delivers nothing, is named", async () => {
  const f = fakeServer();
  f.micError = { name: "NotAllowedError" };
  const h = host();
  const s = new DictationSession(serverDriver({ capture: f.capture, recognize: f.recognize }), h);
  assert.equal(await s.start("lv-LV"), false);
  assert.deepEqual(h.problems, [{ kind: "mic", check: "denied" }]);

  const g = fakeServer();
  const c = clock();
  const h2 = host(c);
  const s2 = new DictationSession(serverDriver({ capture: g.capture, recognize: g.recognize, setTimer: c.setTimer, clearTimer: c.clearTimer }), h2);
  await s2.start("lv-LV");
  await c.advance(SERVER_SILENT_MIC_MS + 10);
  assert.deepEqual(h2.problems, [{ kind: "mic", check: "unknown" }]);
  assert.equal(g.closed, 1);
  // With audio arriving, the same wait passes without a word.
  const k = fakeServer();
  const c3 = clock();
  const h3 = host(c3);
  const s3 = new DictationSession(serverDriver({ capture: k.capture, recognize: k.recognize, setTimer: c3.setTimer, clearTimer: c3.clearTimer }), h3);
  await s3.start("lv-LV");
  k.onBlock?.(sound(200, 0.0005), 48000);
  await c3.advance(SERVER_SILENT_MIC_MS + 10);
  assert.equal(h3.problems.length, 0);
  assert.equal(s3.active, true);
});

test("routed driver: each language goes to its own engine, also when it is switched mid-session", async () => {
  const own = fakeDriver("native", 300);
  const f = fakeServer();
  const server = serverDriver({ capture: f.capture, recognize: f.recognize });
  const router = routedDriver((lang) => (lang === "hu-HU" || lang === "en-US" ? own : lang === "lt-LT" ? server : null), "native");
  const c = clock();
  const h = host(c);
  const s = new DictationSession(router, h);
  assert.equal(router.kind, "native");
  await s.start("hu-HU");
  assert.deepEqual(own.begins, ["hu-HU"]);
  assert.equal(router.kind, "native");
  // Switch to a language only the server has: the device's engine is asked to finish, then the server listens.
  s.setLanguage("lt-LT");
  assert.equal(own.ends, 1);
  own.on!.ended();
  await c.advance(400);
  assert.equal(f.opened, 1);
  assert.equal(router.kind, "server");
  f.talk(900);
  f.answer("labas");
  await flush();
  assert.deepEqual(h.finals, [["labas", "lt-LT"]]);
  // And back.
  s.setLanguage("en-US");
  await flush();
  await c.advance(400);
  assert.deepEqual(own.begins, ["hu-HU", "en-US"]);
  assert.equal(f.closed, 1);
  // A language nothing here has is refused by name.
  s.setLanguage("ka-GE");
  own.on!.ended();
  await c.advance(400);
  assert.deepEqual(h.problems, [{ kind: "language", tag: "ka-GE" }]);
  // Cancel reaches every engine that was used.
  s.cancel();
  assert.ok(own.kills >= 1);
});
