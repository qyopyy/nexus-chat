import { test } from "node:test";
import assert from "node:assert/strict";
import {
  SERVER_AUDIO_MAX_BYTES,
  SERVER_READY_TTL_MS,
  cleanTranscript,
  engineForLang,
  languageOptions,
  offeredSpeechLangs,
  recognizeOnServer,
  serverLanguageCode,
  serverSpeechMessage,
  serverSpeechReady,
} from "./speechServer.ts";
import { SPEECH_LANGS } from "./speechLangs.ts";

/** What Apple's recognizer lists on an iPhone, roughly: the big languages, some only in other regions. */
const APPLE = ["en-US", "en-GB", "hu-HU", "de-DE", "fr-FR", "es-US", "it-IT", "pt-BR", "ja-JP", "ko-KR", "zh-CN", "ru-RU", "tr-TR", "ar-SA", "hi-IN"];

test("serverLanguageCode: the hint a speech model takes for a dictation locale", () => {
  assert.equal(serverLanguageCode("hu-HU"), "hu");
  assert.equal(serverLanguageCode("pt-BR"), "pt");
  assert.equal(serverLanguageCode("fil-PH"), "tl");
  assert.equal(serverLanguageCode("nb-NO"), "no");
  assert.equal(serverLanguageCode("zh-TW"), "zh");
  assert.equal(serverLanguageCode("ka-GE"), "ka");
  assert.equal(serverLanguageCode("klingon"), null);
  assert.equal(serverLanguageCode("../../etc"), null);
  assert.equal(serverLanguageCode(null), null);
  // Every dictation language has one.
  for (const l of SPEECH_LANGS) assert.match(serverLanguageCode(l.tag) ?? "", /^[a-z]{2,3}$/, l.tag);
});

test("languageOptions: the language hint in each provider's own shape, and none for providers that take none", () => {
  assert.deepEqual(languageOptions("openai/gpt-transcribe", "hu"), { openai: { languages: ["hu"] } });
  assert.deepEqual(languageOptions("openai/whisper-1", "hu"), { openai: { language: "hu" } });
  assert.deepEqual(languageOptions("deepgram/nova-3", "hu"), { deepgram: { language: "hu" } });
  assert.deepEqual(languageOptions("assemblyai/universal-2", "hu"), { assemblyai: { languageCode: "hu" } });
  assert.deepEqual(languageOptions("elevenlabs/scribe-v2", "hu"), { elevenlabs: { languageCode: "hu", tagAudioEvents: false } });
  assert.equal(languageOptions("microsoft/mai-transcribe-2.5", "hu"), undefined);
  assert.equal(languageOptions("", "hu"), undefined);
});

test("cleanTranscript: dictated words only", () => {
  assert.equal(cleanTranscript("  Szia,   hogy vagy? \n"), "Szia, hogy vagy?");
  assert.equal(cleanTranscript("[laughs] Hello there (music) ♪"), "Hello there");
  assert.equal(cleanTranscript("[BLANK_AUDIO]"), "");
  assert.equal(cleanTranscript("..."), "");
  assert.equal(cleanTranscript("♪♪"), "");
  assert.equal(cleanTranscript(""), "");
  assert.equal(cleanTranscript(null), "");
  assert.equal(cleanTranscript(42), "");
  assert.equal(cleanTranscript("12"), "12");
});

test("engineForLang: the device's recognizer first, the server for what it lacks, nothing when neither can", () => {
  // In a browser with speech recognition, the browser takes everything.
  assert.equal(engineForLang("lt-LT", "web", null, true), "web");
  assert.equal(engineForLang("lt-LT", "web", null, false), "web");
  // In the iPhone app: Apple's languages stay with Apple, also in another region; the rest go to the server.
  assert.equal(engineForLang("hu-HU", "native", APPLE, true), "native");
  assert.equal(engineForLang("es-ES", "native", APPLE, true), "native");
  assert.equal(engineForLang("lt-LT", "native", APPLE, true), "server");
  assert.equal(engineForLang("lt-LT", "native", APPLE, false), null);
  // A recognizer that could not list its languages is trusted with all of them, as before.
  assert.equal(engineForLang("lt-LT", "native", null, true), "native");
  assert.equal(engineForLang("lt-LT", "native", [], false), "native");
  // No recognizer at all (Firefox): the server, when it is ready.
  assert.equal(engineForLang("hu-HU", "none", null, true), "server");
  assert.equal(engineForLang("hu-HU", "none", null, false), null);
  assert.equal(engineForLang("klingon", "web", null, true), null);
});

test("offeredSpeechLangs: what the device has, plus what only the server has, each language once", () => {
  assert.equal(offeredSpeechLangs("web", null, false).length, SPEECH_LANGS.length);
  const own = offeredSpeechLangs("native", APPLE, false).map((l) => l.tag);
  assert.ok(own.includes("hu-HU") && own.includes("en-GB") && !own.includes("lt-LT"));
  // Spanish is there once, standing in for the region Apple has.
  assert.deepEqual(own.filter((t) => t.startsWith("es-")), ["es-ES"]);
  const all = offeredSpeechLangs("native", APPLE, true).map((l) => l.tag);
  assert.ok(all.includes("lt-LT") && all.includes("ka-GE") && all.includes("hu-HU"));
  assert.deepEqual(all.filter((t) => t.startsWith("es-")), ["es-ES"]);
  assert.deepEqual(all.filter((t) => t.startsWith("pt-")), ["pt-BR"]);
  assert.equal(new Set(all.map((t) => SPEECH_LANGS.find((l) => l.tag === t)!.code)).size, 56);
  // Every one of them has an engine.
  for (const tag of all) assert.notEqual(engineForLang(tag, "native", APPLE, true), null, tag);
  // No recognizer and no server: nothing to offer. No recognizer, with the server: everything.
  assert.equal(offeredSpeechLangs("none", null, false).length, 0);
  assert.equal(offeredSpeechLangs("none", null, true).length, SPEECH_LANGS.length);
});

function server(status: number, body: unknown) {
  const calls: { url: string; method?: string; headers?: Record<string, string>; bytes: number }[] = [];
  const fetch = async (url: string, init?: { method?: string; headers?: Record<string, string>; body?: unknown }) => {
    calls.push({ url, method: init?.method, headers: init?.headers, bytes: init?.body instanceof Uint8Array ? init.body.length : 0 });
    return { ok: status >= 200 && status < 300, status, json: async () => body };
  };
  return { calls, fetch };
}

test("recognizeOnServer: one phrase, the language and the person's session, and every refusal by its reason", async () => {
  const wav = new Uint8Array(5000);
  const ok = server(200, { text: " [music] Labas,  kaip sekasi? " });
  assert.deepEqual(await recognizeOnServer(wav, "lt-LT", { token: async () => "tok", fetch: ok.fetch }), { ok: true, text: "Labas, kaip sekasi?" });
  assert.deepEqual(ok.calls, [{ url: "/api/speech-recognize?lang=lt-LT", method: "POST", headers: { "content-type": "audio/wav", authorization: "Bearer tok" }, bytes: 5000 }]);
  // A phrase with no words in it is an answer, not a failure.
  assert.deepEqual(await recognizeOnServer(wav, "lt-LT", { token: async () => "tok", fetch: server(200, { text: "" }).fetch }), { ok: true, text: "" });
  const cases: [number, string][] = [
    [401, "signin"],
    [503, "not-set-up"],
    [429, "busy"],
    [413, "too-long"],
    [502, "failed"],
    [400, "failed"],
  ];
  for (const [status, why] of cases) {
    assert.deepEqual(await recognizeOnServer(wav, "lt-LT", { token: async () => "tok", fetch: server(status, {}).fetch }), { ok: false, why }, String(status));
  }
  // Nobody signed in, a token that cannot be read, a phrase too long, the network down: nothing is sent, or it says so.
  const none = server(200, { text: "x" });
  assert.deepEqual(await recognizeOnServer(wav, "lt-LT", { token: async () => null, fetch: none.fetch }), { ok: false, why: "signin" });
  assert.deepEqual(
    await recognizeOnServer(wav, "lt-LT", {
      token: async () => {
        throw new Error("no session");
      },
      fetch: none.fetch,
    }),
    { ok: false, why: "signin" },
  );
  assert.deepEqual(await recognizeOnServer(new Uint8Array(SERVER_AUDIO_MAX_BYTES + 1), "lt-LT", { token: async () => "tok", fetch: none.fetch }), { ok: false, why: "too-long" });
  assert.equal(none.calls.length, 0);
  assert.deepEqual(
    await recognizeOnServer(wav, "lt-LT", {
      token: async () => "tok",
      fetch: async () => {
        throw new TypeError("Failed to fetch");
      },
    }),
    { ok: false, why: "offline" },
  );
});

test("serverSpeechReady: asked once, trusted for ten minutes, and anything but a clear yes is no", async () => {
  let now = 1_000_000;
  const yes = server(200, { ready: true });
  assert.equal(await serverSpeechReady({ fetch: yes.fetch, now: () => now, fresh: true }), true);
  assert.equal(await serverSpeechReady({ fetch: yes.fetch, now: () => now }), true);
  assert.equal(yes.calls.length, 1);
  assert.deepEqual([yes.calls[0].url, yes.calls[0].method], ["/api/speech-recognize", "GET"]);
  now += SERVER_READY_TTL_MS + 1;
  const no = server(200, { ready: false });
  assert.equal(await serverSpeechReady({ fetch: no.fetch, now: () => now }), false);
  // A no is kept for the same ten minutes: one look per page, not one per chat.
  assert.equal(await serverSpeechReady({ fetch: no.fetch, now: () => now + 1000 }), false);
  assert.equal(no.calls.length, 1);
  assert.equal(await serverSpeechReady({ fetch: server(405, {}).fetch, now: () => now, fresh: true }), false);
  assert.equal(await serverSpeechReady({ fetch: server(200, { ready: "yes" }).fetch, now: () => now, fresh: true }), false);
  assert.equal(
    await serverSpeechReady({
      fetch: async () => {
        throw new TypeError("offline");
      },
      now: () => now,
      fresh: true,
    }),
    false,
  );
});

test("serverSpeechMessage: each refusal in plain words, with the language", () => {
  assert.match(serverSpeechMessage("not-set-up", "Lietuvių"), /Lietuvių dictation needs the Nexus server's speech recognition, which isn't set up/);
  assert.match(serverSpeechMessage("signin", "Lietuvių"), /Sign in to Nexus again/);
  assert.match(serverSpeechMessage("offline", "Lietuvių"), /Couldn't reach Nexus/);
  assert.match(serverSpeechMessage("busy", "Lietuvių"), /Too much dictation/);
  assert.match(serverSpeechMessage("too-long", "Lietuvių"), /too long/);
  assert.match(serverSpeechMessage("failed", "Lietuvių"), /couldn't recognise that/);
});
