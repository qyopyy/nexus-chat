import { test } from "node:test";
import assert from "node:assert/strict";
import {
  RESTART_MAX,
  RESTART_WINDOW_MS,
  SPOKEN_PUNCTUATION_LANGS,
  VOICE_LANG_PREFS,
  classifyMicError,
  cleanVoiceLangPref,
  deviceSpeechLang,
  dictationAvailable,
  dictationEngine,
  isVoiceLangPref,
  languageUnavailableMessage,
  mergeDictation,
  micCheckMessage,
  nativeDeniedMessage,
  nativePermissionGranted,
  nativeSpeechPlugin,
  nativeUnavailableMessage,
  recognitionBlockedMessage,
  resolveVoiceLang,
  restartAllowed,
  sameUtterance,
  sentenceCase,
  speechRecognitionSupported,
  spokenPunctuation,
  utteranceStep,
  voiceErrorIsFatal,
  voiceErrorMessage,
  voiceLangName,
  voiceLangShort,
  voiceLoopMessage,
  appleKeyboard,
  dictationShortcutLabel,
  isDictationShortcut,
  type ShortcutKey,
  afterSpokenPrefix,
  liveDictationStep,
  type LiveDictation,
} from "./voiceTyping.ts";

test("voice language preference: Auto or any dictation locale; the old en/hu values carry over", () => {
  assert.ok(isVoiceLangPref("auto") && isVoiceLangPref("en-US") && isVoiceLangPref("hu-HU") && isVoiceLangPref("ja-JP"));
  assert.ok(!isVoiceLangPref("en") && !isVoiceLangPref("xx-YY") && !isVoiceLangPref(null) && !isVoiceLangPref(7));
  assert.equal(cleanVoiceLangPref("en"), "en-US");
  assert.equal(cleanVoiceLangPref("hu"), "hu-HU");
  assert.equal(cleanVoiceLangPref("auto"), "auto");
  assert.equal(cleanVoiceLangPref("de_DE"), "de-DE");
  assert.equal(cleanVoiceLangPref("klingon"), "auto");
  assert.equal(cleanVoiceLangPref(undefined), "auto");
  // The settings list: Auto first, then every locale once.
  assert.equal(VOICE_LANG_PREFS[0].id, "auto");
  assert.equal(VOICE_LANG_PREFS.length, 61);
  assert.equal(new Set(VOICE_LANG_PREFS.map((l) => l.id)).size, 61);
  assert.ok(isVoiceLangPref("ta-IN") && isVoiceLangPref("ka-GE") && isVoiceLangPref("ur-PK"));
});

test("resolveVoiceLang (no chat to look at): a fixed language as is, Auto follows the device", () => {
  assert.equal(resolveVoiceLang("en-US", "hu-HU"), "en-US");
  assert.equal(resolveVoiceLang("hu-HU", "en-US"), "hu-HU");
  assert.equal(resolveVoiceLang("en", "hu-HU"), "en-US");
  assert.equal(resolveVoiceLang("hu", "en-US"), "hu-HU");
  assert.equal(resolveVoiceLang("auto", "hu-HU"), "hu-HU");
  assert.equal(resolveVoiceLang("auto", "hu"), "hu-HU");
  assert.equal(resolveVoiceLang("auto", "en-US"), "en-US");
  assert.equal(resolveVoiceLang("auto", "de-AT"), "de-DE");
  assert.equal(resolveVoiceLang("auto", "xx-YY"), "en-US");
  assert.equal(resolveVoiceLang("auto", null), "en-US");
  assert.equal(resolveVoiceLang("auto", undefined), "en-US");
});

test("deviceSpeechLang (voice notes, call captions): a fixed language wins, Auto passes the device locale through", () => {
  assert.equal(deviceSpeechLang("hu-HU", "en-US"), "hu-HU");
  assert.equal(deviceSpeechLang("hu", "en-US"), "hu-HU");
  assert.equal(deviceSpeechLang("auto", "sw-KE"), "sw-KE");
  assert.equal(deviceSpeechLang("auto", ""), "en-US");
  assert.equal(deviceSpeechLang("auto", null), "en-US");
});

test("voice lang labels: chip code and the language's own name", () => {
  assert.equal(voiceLangShort("hu-HU"), "HU");
  assert.equal(voiceLangShort("en-US"), "EN");
  assert.equal(voiceLangShort("pt-BR"), "PT-BR");
  assert.equal(voiceLangShort("xx-YY"), "XX");
  assert.equal(voiceLangName("hu-HU"), "Magyar");
  assert.equal(voiceLangName("de-DE"), "Deutsch");
  assert.equal(voiceLangName("xx-YY"), "xx-YY");
});

test("speechRecognitionSupported: either constructor counts, junk doesn't", () => {
  assert.equal(speechRecognitionSupported({ SpeechRecognition: class {} }), true);
  assert.equal(speechRecognitionSupported({ webkitSpeechRecognition: class {} }), true);
  assert.equal(speechRecognitionSupported({}), false);
  assert.equal(speechRecognitionSupported({ SpeechRecognition: "nope" }), false);
  assert.equal(speechRecognitionSupported(null), false);
  assert.equal(speechRecognitionSupported(undefined), false);
  assert.equal(speechRecognitionSupported("window"), false);
});

test("mergeDictation: empty draft, append, and mid-text caret insertion with clean spacing", () => {
  // Empty draft: words land as-is, caret after them.
  assert.deepEqual(mergeDictation("", 0, "hello world"), { text: "hello world", caret: 11 });
  // Append after existing text: exactly one separating space.
  assert.deepEqual(mergeDictation("hello", 5, "world"), { text: "hello world", caret: 11 });
  assert.deepEqual(mergeDictation("hello ", 6, "world"), { text: "hello world", caret: 11 });
  // Mid-text: spaces on both sides where needed, caret after the insert + trailing separator.
  assert.deepEqual(mergeDictation("hello world", 5, "big"), { text: "hello big world", caret: 9 });
  assert.deepEqual(mergeDictation("helloworld", 5, "big"), { text: "hello big world", caret: 10 });
  // At the very start, before existing text.
  assert.deepEqual(mergeDictation("world", 0, "hello"), { text: "hello world", caret: 6 });
});

test("mergeDictation: whitespace in the result collapses; empty results change nothing", () => {
  assert.deepEqual(mergeDictation("hi", 2, "  there   friend "), { text: "hi there friend", caret: 15 });
  assert.deepEqual(mergeDictation("hi", 2, "   "), { text: "hi", caret: 2 });
  assert.deepEqual(mergeDictation("hi", 2, ""), { text: "hi", caret: 2 });
  // Out-of-range carets are clamped, never crash.
  assert.deepEqual(mergeDictation("hi", 99, "yo"), { text: "hi yo", caret: 5 });
  assert.deepEqual(mergeDictation("hi", -3, "yo"), { text: "yo hi", caret: 3 });
});

test("classifyMicError: every getUserMedia failure name lands on its true outcome", () => {
  assert.equal(classifyMicError("NotAllowedError"), "denied");
  assert.equal(classifyMicError("PermissionDeniedError"), "denied");
  assert.equal(classifyMicError("NotFoundError"), "no-device");
  assert.equal(classifyMicError("DevicesNotFoundError"), "no-device");
  assert.equal(classifyMicError("OverconstrainedError"), "no-device");
  assert.equal(classifyMicError("NotReadableError"), "busy");
  assert.equal(classifyMicError("TrackStartError"), "busy");
  assert.equal(classifyMicError("AbortError"), "busy");
  assert.equal(classifyMicError("SecurityError"), "insecure");
  assert.equal(classifyMicError("NotSupportedError"), "unsupported");
  assert.equal(classifyMicError("TypeError"), "unsupported");
  assert.equal(classifyMicError("SomethingElse"), "unknown");
  assert.equal(classifyMicError(null), "unknown");
  assert.equal(classifyMicError(undefined), "unknown");
});

test("micCheckMessage: distinct honest wording per outcome, silence when the mic is fine", () => {
  assert.equal(micCheckMessage("ok"), null);
  assert.match(micCheckMessage("denied") ?? "", /permission is off/i);
  assert.match(micCheckMessage("no-device") ?? "", /No microphone was found/i);
  assert.match(micCheckMessage("busy") ?? "", /busy/i);
  assert.match(micCheckMessage("insecure") ?? "", /secure/i);
  assert.match(micCheckMessage("unsupported") ?? "", /can't share the microphone/i);
  assert.match(micCheckMessage("unknown") ?? "", /Couldn't reach the microphone/i);
  // The old vague bucket is gone: denied and no-device never share a message.
  assert.notEqual(micCheckMessage("denied"), micCheckMessage("no-device"));
});

test("recognitionBlockedMessage: mic works, recognition is the blocker — shell copy names the iOS switch", () => {
  const shell = recognitionBlockedMessage(true);
  assert.match(shell, /microphone works/i);
  assert.match(shell, /Speech Recognition/);
  assert.match(shell, /Safari/);
  const browser = recognitionBlockedMessage(false);
  assert.match(browser, /microphone works/i);
  assert.match(browser, /site settings/i);
  assert.notEqual(shell, browser);
});

test("voiceErrorMessage: real reasons per code, silence for a deliberate stop", () => {
  assert.equal(voiceErrorMessage("aborted"), null);
  assert.match(voiceErrorMessage("not-allowed") ?? "", /blocked/i);
  assert.match(voiceErrorMessage("service-not-allowed") ?? "", /blocked/i);
  assert.match(voiceErrorMessage("audio-capture") ?? "", /No microphone/i);
  assert.match(voiceErrorMessage("no-speech") ?? "", /no speech/i);
  assert.match(voiceErrorMessage("network") ?? "", /network/i);
  assert.match(voiceErrorMessage("language-not-supported") ?? "", /isn't supported/i);
  assert.match(voiceErrorMessage("weird-code") ?? "", /weird-code/);
  assert.ok(voiceErrorIsFatal("not-allowed"));
  assert.ok(voiceErrorIsFatal("audio-capture"));
  assert.ok(!voiceErrorIsFatal("no-speech"));
  assert.ok(!voiceErrorIsFatal("aborted"));
});

test("nativeSpeechPlugin: only a fully-shaped Capacitor plugin counts", () => {
  const good = {
    Capacitor: {
      Plugins: {
        SpeechRecognition: {
          start: async () => ({}),
          stop: async () => undefined,
          checkPermissions: async () => ({ speechRecognition: "granted" }),
          requestPermissions: async () => ({ speechRecognition: "granted" }),
          addListener: async () => ({ remove: async () => undefined }),
        },
      },
    },
  };
  assert.ok(nativeSpeechPlugin(good));
  assert.equal(nativeSpeechPlugin(null), null);
  assert.equal(nativeSpeechPlugin({}), null);
  assert.equal(nativeSpeechPlugin({ Capacitor: { Plugins: {} } }), null);
  assert.equal(nativeSpeechPlugin({ Capacitor: { Plugins: { SpeechRecognition: { start: async () => ({}) } } } }), null);
});

test("dictationEngine: native plugin wins, web is the fallback, none hides", () => {
  const nativeWin = {
    Capacitor: {
      Plugins: {
        SpeechRecognition: {
          start: async () => ({}),
          stop: async () => undefined,
          checkPermissions: async () => ({ speechRecognition: "granted" }),
          requestPermissions: async () => ({ speechRecognition: "granted" }),
          addListener: async () => ({ remove: async () => undefined }),
        },
      },
    },
    webkitSpeechRecognition: class {},
  };
  assert.equal(dictationEngine(nativeWin), "native");
  assert.equal(dictationEngine({ webkitSpeechRecognition: class {} }), "web");
  assert.equal(dictationEngine({ SpeechRecognition: class {} }), "web");
  assert.equal(dictationEngine({}), "none");
  assert.equal(dictationEngine(null), "none");
  assert.ok(dictationAvailable(nativeWin));
  assert.ok(!dictationAvailable({}));
});

test("nativePermissionGranted: only the literal granted state passes", () => {
  assert.ok(nativePermissionGranted({ speechRecognition: "granted" }));
  assert.ok(!nativePermissionGranted({ speechRecognition: "denied" }));
  assert.ok(!nativePermissionGranted({ speechRecognition: "prompt" }));
  assert.ok(!nativePermissionGranted(null));
  assert.ok(!nativePermissionGranted(undefined));
  assert.ok(!nativePermissionGranted({}));
});

test("utteranceStep: partial growth stays live, resets commit the finished utterance", () => {
  assert.deepEqual(utteranceStep("", "hello"), { commit: null, current: "hello" });
  assert.deepEqual(utteranceStep("hello", "hello world"), { commit: null, current: "hello world" });
  // Engine ended the utterance (empty next) → previous text is final.
  assert.deepEqual(utteranceStep("hello world", ""), { commit: "hello world", current: "" });
  // New utterance that doesn't continue the old text → old one commits.
  const step = utteranceStep("hello world this is a long one", "something else entirely");
  assert.equal(step.commit, "hello world this is a long one");
  assert.equal(step.current, "something else entirely");
  assert.deepEqual(utteranceStep("", ""), { commit: null, current: "" });
  // Whitespace collapses.
  assert.deepEqual(utteranceStep("  spaced   out ", "spaced out now"), { commit: null, current: "spaced out now" });
});

test("native copy: denied names the Settings switches, unavailable stays honest", () => {
  assert.match(nativeDeniedMessage(), /Speech Recognition/);
  assert.match(nativeDeniedMessage(), /Microphone/);
  assert.match(nativeUnavailableMessage(), /isn't available/i);
});

test("mergeDictation smart: sentence capitals, marks hug the word before, line breaks survive", () => {
  const smart = { smart: true };
  // A new sentence starts with a capital; the middle of one does not.
  assert.deepEqual(mergeDictation("", 0, "hello there", smart), { text: "Hello there", caret: 11 });
  assert.deepEqual(mergeDictation("Hi.", 3, "how are you", smart), { text: "Hi. How are you", caret: 15 });
  assert.deepEqual(mergeDictation("I think", 7, "we should go", smart), { text: "I think we should go", caret: 20 });
  assert.deepEqual(mergeDictation("first line\n", 11, "second", smart), { text: "first line\nSecond", caret: 17 });
  // A mark at the start closes up against what is already there.
  assert.deepEqual(mergeDictation("are you sure", 12, "?", smart), { text: "are you sure?", caret: 13 });
  assert.deepEqual(mergeDictation("wait", 4, ", really", smart), { text: "wait, really", caret: 12 });
  // Line breaks from "new line" are kept, with no stray spaces around them.
  assert.deepEqual(mergeDictation("one", 3, "\ntwo", smart), { text: "one\nTwo", caret: 7 });
  assert.deepEqual(mergeDictation("one", 3, "two.\nthree", smart), { text: "one two.\nThree", caret: 14 });
  assert.deepEqual(mergeDictation("one", 3, "\n", smart), { text: "one\n", caret: 4 });
  // Without the setting nothing changes from before: no capitals, breaks collapse.
  assert.deepEqual(mergeDictation("", 0, "hello\nthere"), { text: "hello there", caret: 11 });
  assert.equal(sentenceCase("one. two? three! four", true), "One. Two? Three! Four");
  assert.equal(sentenceCase("árvíztűrő. őszinte", true), "Árvíztűrő. Őszinte");
  assert.equal(sentenceCase("mid sentence", false), "mid sentence");
});

test("spokenPunctuation: mark names become marks, per language", () => {
  assert.deepEqual([...SPOKEN_PUNCTUATION_LANGS].sort(), ["de", "en", "es", "fr", "hu", "it", "nl", "pl", "pt"]);
  assert.equal(spokenPunctuation("olá vírgula tudo bem ponto de interrogação", "pt-BR"), "olá, tudo bem?");
  assert.equal(spokenPunctuation("até amanhã ponto final nova linha abraço", "pt-PT"), "até amanhã.\nabraço");
  assert.equal(spokenPunctuation("hoi komma hoe gaat het vraagteken", "nl-NL"), "hoi, hoe gaat het?");
  assert.equal(spokenPunctuation("eerste regel nieuwe regel tweede regel", "nl"), "eerste regel\ntweede regel");
  assert.equal(spokenPunctuation("cześć przecinek co słychać znak zapytania", "pl-PL"), "cześć, co słychać?");
  assert.equal(spokenPunctuation("do jutra kropka", "pl"), "do jutra.");
  assert.equal(spokenPunctuation("kropka w kropkę tak samo", "pl"), "kropka w kropkę tak samo");
  assert.equal(spokenPunctuation("het punt is dat ik kom", "nl"), "het punt is dat ik kom");
  assert.equal(spokenPunctuation("hello comma how are you question mark", "en-US"), "hello, how are you?");
  assert.equal(spokenPunctuation("first thing new line second thing", "en"), "first thing\nsecond thing");
  assert.equal(spokenPunctuation("intro new paragraph body", "en-GB"), "intro\n\nbody");
  assert.equal(spokenPunctuation("Wait Exclamation Mark really", "en"), "Wait! really");
  assert.equal(spokenPunctuation("szia vessző mikor jössz kérdőjel", "hu-HU"), "szia, mikor jössz?");
  assert.equal(spokenPunctuation("első sor új sor második sor", "hu"), "első sor\nmásodik sor");
  assert.equal(spokenPunctuation("hallo komma wie geht es dir fragezeichen", "de-DE"), "hallo, wie geht es dir?");
  assert.equal(spokenPunctuation("hola coma qué tal signo de interrogación", "es-MX"), "hola, qué tal?");
  assert.equal(spokenPunctuation("salut virgule ça va point d'interrogation", "fr-FR"), "salut, ça va?");
  assert.equal(spokenPunctuation("salut virgule ça va point d’interrogation", "fr-FR"), "salut, ça va?");
  assert.equal(spokenPunctuation("ciao virgola come stai punto interrogativo", "it-IT"), "ciao, come stai?");
  // The longer phrase wins over the word inside it.
  assert.equal(spokenPunctuation("uno punto y coma dos", "es"), "uno; dos");
});

test("spokenPunctuation: the everyday words for a full stop only count at the very end", () => {
  assert.equal(spokenPunctuation("see you tomorrow period", "en"), "see you tomorrow.");
  assert.equal(spokenPunctuation("a period of time", "en"), "a period of time");
  assert.equal(spokenPunctuation("holnap találkozunk pont", "hu"), "holnap találkozunk.");
  assert.equal(spokenPunctuation("pont most indulok", "hu"), "pont most indulok");
  assert.equal(spokenPunctuation("wir treffen uns am treffpunkt", "de"), "wir treffen uns am treffpunkt");
  // Already punctuated by the engine: no doubled mark.
  assert.equal(spokenPunctuation("see you tomorrow period.", "en"), "see you tomorrow.");
  // Languages without a table, and empty input, come back untouched.
  assert.equal(spokenPunctuation("привет запятая как дела", "ru-RU"), "привет запятая как дела");
  assert.equal(spokenPunctuation("", "en"), "");
  assert.equal(spokenPunctuation("commander in chief", "en"), "commander in chief");
});

test("restartAllowed: pauses restart freely, a silent loop is stopped", () => {
  let history: number[] = [];
  let now = 1_000;
  // An engine that fails at once: four silent restarts, then no.
  for (let i = 0; i < RESTART_MAX; i++) {
    const v = restartAllowed(history, now, false);
    assert.equal(v.ok, true, `restart ${i + 1}`);
    history = v.history;
    now += 50;
  }
  assert.equal(restartAllowed(history, now, false).ok, false);
  // Hearing something clears the count.
  const heard = restartAllowed(history, now, true);
  assert.deepEqual(heard, { ok: true, history: [now] });
  // Ordinary pauses, far apart, never add up.
  history = [];
  for (let i = 0; i < 20; i++) {
    const v = restartAllowed(history, i * (RESTART_WINDOW_MS / 2), false);
    assert.equal(v.ok, true);
    history = v.history;
  }
});

test("sameUtterance: one utterance reported twice is recognised as one", () => {
  assert.ok(sameUtterance("hello world", "Hello world."));
  assert.ok(sameUtterance("  szia  hogy vagy ", "szia hogy vagy?"));
  assert.ok(!sameUtterance("hello world", "hello"));
  assert.ok(!sameUtterance("", ""));
  assert.ok(!sameUtterance("...", "?"));
});

test("new wording: an unavailable language and a stopped loop say what to do next", () => {
  assert.match(languageUnavailableMessage("Magyar"), /Magyar dictation isn't available on this device/);
  assert.match(voiceLoopMessage(), /kept stopping/);
});

test("the dictation shortcut: Alt+M, or Control+M on an Apple keyboard, and never a key that types a character", () => {
  const key = (over: Partial<ShortcutKey> = {}): ShortcutKey => ({ code: "KeyM", altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, ...over });
  // Windows and Linux.
  assert.equal(isDictationShortcut(key({ altKey: true }), false), true);
  assert.equal(isDictationShortcut(key({ altKey: true, repeat: true }), false), false);
  assert.equal(isDictationShortcut(key({ altKey: true, shiftKey: true }), false), false);
  assert.equal(isDictationShortcut(key({ altKey: true, metaKey: true }), false), false);
  assert.equal(isDictationShortcut(key({ ctrlKey: true }), false), false);
  assert.equal(isDictationShortcut(key({ altKey: true, code: "KeyN" }), false), false);
  // AltGr+M types "<" on a Hungarian keyboard: Windows sends it as Ctrl+Alt, Linux as AltGraph.
  assert.equal(isDictationShortcut(key({ altKey: true, ctrlKey: true }), false), false);
  assert.equal(isDictationShortcut(key({ altKey: true, altGraph: true }), false), false);
  // Apple keyboards: Option+M types a character, so the shortcut is Control+M.
  assert.equal(isDictationShortcut(key({ altKey: true }), true), false);
  assert.equal(isDictationShortcut(key({ ctrlKey: true }), true), true);
  assert.equal(isDictationShortcut(key({ ctrlKey: true, altKey: true }), true), false);
  assert.equal(isDictationShortcut(key({ ctrlKey: true, metaKey: true }), true), false);
  assert.equal(isDictationShortcut(key({ metaKey: true }), true), false);
  assert.equal(appleKeyboard("MacIntel", ""), true);
  assert.equal(appleKeyboard("iPad", ""), true);
  assert.equal(appleKeyboard("", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15"), true);
  assert.equal(appleKeyboard("Win32", "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"), false);
  assert.equal(appleKeyboard("Linux x86_64", "Mozilla/5.0 (X11; Linux x86_64)"), false);
  assert.equal(appleKeyboard(null, undefined), false);
  assert.equal(dictationShortcutLabel(false), "Alt+M");
  assert.equal(dictationShortcutLabel(true), "Control+M");
});

test("words in progress: shown in the box as they are said, replaced as they are revised, then finished", () => {
  let live: LiveDictation | null = null;
  let box = { text: "Hello ", caret: 6 };
  const say = (raw: string, smart = false) => {
    const step = liveDictationStep(live, box, raw, { smart });
    live = step.live;
    box = { text: step.text, caret: step.caret };
    return step;
  };
  assert.equal(say("how").text, "Hello how");
  assert.equal(say("how are").text, "Hello how are");
  // The recognizer changes its mind about an earlier word: the whole of what is in progress is replaced.
  assert.equal(say("who are you").text, "Hello who are you");
  assert.equal(box.caret, "Hello who are you".length);
  // The finished form takes the place of the words in progress, once.
  const done = say("How are you?");
  assert.equal(done.text, "Hello How are you?");
  assert.deepEqual([done.live.before, done.live.after], ["Hello ", ""]);
  // The next utterance starts where the caret is now.
  live = null;
  assert.equal(say("fine").text, "Hello How are you? fine");
});

test("words in progress: in the middle of a draft they stay between what was before and after", () => {
  let live: LiveDictation | null = null;
  let box = { text: "Start end", caret: 5 };
  for (const raw of ["mid", "middle", "middle part"]) {
    const step = liveDictationStep(live, box, raw);
    live = step.live;
    box = { text: step.text, caret: step.caret };
  }
  assert.equal(box.text, "Start middle part end");
  assert.equal(box.caret, "Start middle part".length);
  // Moving the caret without changing the text does not move the words.
  box = { text: box.text, caret: 0 };
  assert.equal(liveDictationStep(live, box, "middle part of it").text, "Start middle part of it end");
});

test("words in progress: a change made by hand keeps what was shown and only adds what comes after", () => {
  let live: LiveDictation | null = null;
  const first = liveDictationStep(live, { text: "", caret: 0 }, "see you tomorrow");
  live = first.live;
  assert.equal(first.text, "see you tomorrow");
  // The person fixes a word while still talking; the caret is now at the end of their fix.
  const edited = { text: "See you tomorrow!", caret: 17 };
  const next = liveDictationStep(live, edited, "see you tomorrow at six");
  assert.equal(next.text, "See you tomorrow! at six");
  live = next.live;
  // …and from there the new words are revised in place again.
  const revised = liveDictationStep(live, { text: next.text, caret: next.caret }, "see you tomorrow at seven then");
  assert.equal(revised.text, "See you tomorrow! at seven then");
  live = revised.live;
  // The final arrives with different capitals and a full stop: still only the new part is added.
  const fin = liveDictationStep(live, { text: revised.text, caret: revised.caret }, "See you tomorrow at seven then.");
  assert.equal(fin.text, "See you tomorrow! at seven then.");
  // The box was emptied by hand: nothing that was already typed comes back, only what is said after it.
  assert.equal(liveDictationStep(live, { text: "", caret: 0 }, "see you tomorrow at seven then okay").text, "okay");
});

test("words in progress: empty steps change nothing, and smart punctuation applies as the words arrive", () => {
  const empty = liveDictationStep(null, { text: "Hi", caret: 2 }, "");
  assert.equal(empty.text, "Hi");
  assert.equal(empty.caret, 2);
  const smart = liveDictationStep(null, { text: "Done.", caret: 5 }, "now the next one", { smart: true });
  assert.equal(smart.text, "Done. Now the next one");
  const mark = liveDictationStep(smart.live, { text: smart.text, caret: smart.caret }, "now the next one\nand a new line", { smart: true });
  assert.equal(mark.text, "Done. Now the next one\nAnd a new line");
  assert.equal(afterSpokenPrefix("Hello there,", "hello there general"), "general");
  assert.equal(afterSpokenPrefix("hello", "goodbye now"), "goodbye now");
  assert.equal(afterSpokenPrefix("", "all of it"), "all of it");
  assert.equal(afterSpokenPrefix("all of it", "all of it"), "");
});

test("spoken punctuation while words are in progress: marks appear, but a last word is not yet the end", () => {
  assert.equal(spokenPunctuation("szia vessző hogy vagy pont", "hu-HU", { partial: true }), "szia, hogy vagy pont");
  assert.equal(spokenPunctuation("szia vessző hogy vagy pont", "hu-HU"), "szia, hogy vagy.");
  assert.equal(spokenPunctuation("see you then period", "en-US", { partial: true }), "see you then period");
  assert.equal(spokenPunctuation("see you then full stop", "en-US", { partial: true }), "see you then.");
  assert.equal(spokenPunctuation("hello comma question mark", "en", { partial: true }), "hello,?");
});
