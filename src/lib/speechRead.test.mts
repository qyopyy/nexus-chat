import { test } from "node:test";
import assert from "node:assert/strict";
import { READ_ALOUD_MAX, pickVoice, readAloudTag, speakableText } from "./speechRead.ts";

test("speakableText: what a person would read out, without the markup", () => {
  assert.equal(speakableText("**Hello** _there_ ~~friend~~"), "Hello there friend");
  assert.equal(speakableText("{c:red}Big{/c} news {rainbow}today{/rainbow}"), "Big news today");
  assert.equal(speakableText("my_file_name.txt and 2 * 3"), "my file name.txt and 2 3");
  assert.equal(speakableText("nice <:fire:123e4567-e89b-12d3-a456-426614174000> one"), "nice one");
  // What is hidden is not said: text set to vanish, and inline spoilers.
  assert.equal(speakableText("the code is {v:30}1234{/v} and ||the butler|| did it"), "the code is and did it");
  assert.equal(speakableText("{v:10}only this{/v}"), "");
  assert.equal(speakableText("look https://nexusproject.cc/daw/app?join=abc now"), "look link now");
  assert.equal(speakableText("see [the studio](https://nexusproject.cc/daw/app)"), "see the studio");
  assert.equal(speakableText("nice :fire: one <@123> ok"), "nice one ok");
  assert.equal(speakableText("run `npm test` then\n```\nlots of code\n```\ndone"), "run npm test then code done");
  assert.equal(speakableText("  a \n\n b  "), "a b");
  assert.equal(speakableText(""), "");
  assert.equal(speakableText("x".repeat(READ_ALOUD_MAX + 50)).length, READ_ALOUD_MAX);
});

test("readAloudTag: the language the text is in, in my own locale for it when I have one", () => {
  assert.equal(readAloudTag("Szia, mikor érsz ide? Nem tudom még, talán hatkor.", ["en-GB", "hu-HU"], "en-US"), "hu-HU");
  assert.equal(readAloudTag("Hey, when are you here? I don't know yet.", ["en-GB", "hu-HU"], "en-US"), "en-GB");
  assert.equal(readAloudTag("Hallo, hast du heute Zeit? Ich habe das neue Lied fertig.", ["en-GB", "hu-HU"], "en-US"), "de-DE");
  assert.equal(readAloudTag("Привет, как дела? Что нового сегодня?", [], "en-US"), "ru-RU");
  // Nothing to go on: the fallback, mapped onto a known locale when it is one.
  assert.equal(readAloudTag("ok 👍", ["hu-HU"], "hu"), "hu-HU");
  assert.equal(readAloudTag("12:30", [], "sw-KE"), "sw-KE");
});

test("pickVoice: exact locale, then the same language; on-device before network; null when the device has none", () => {
  const voices = [
    { lang: "en-US", name: "Samantha", localService: true, default: true },
    { lang: "en_GB", name: "Daniel", localService: true },
    { lang: "hu-HU", name: "Tünde (network)", localService: false },
    { lang: "hu-HU", name: "Tünde", localService: true },
    { lang: "de-AT", name: "Austrian", localService: true },
  ];
  assert.equal(pickVoice(voices, "hu-HU")?.name, "Tünde");
  assert.equal(pickVoice(voices, "en-GB")?.name, "Daniel");
  assert.equal(pickVoice(voices, "en-AU")?.name, "Samantha"); // same language, the default one
  assert.equal(pickVoice(voices, "de-DE")?.name, "Austrian");
  assert.equal(pickVoice(voices, "ja-JP"), null);
  assert.equal(pickVoice([], "en-US"), null);
});
