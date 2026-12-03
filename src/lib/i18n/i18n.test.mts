import test from "node:test";
import assert from "node:assert/strict";
import { cleanTranslation, compileMatchers, fill, parseJsonObject, translateText, uiPhrase } from "./core.ts";
import { HU, EN_KEYS } from "./dict.ts";
import { chromeDict } from "./chrome.ts";
import { guessLang, LANGS, langByCode } from "./langs.ts";
import { classifyLine } from "../transit/types.ts";

const M = compileMatchers(EN_KEYS);
const tr = (s: string) => translateText(s, HU, M);

test("fill keeps unknown placeholders", () => {
  assert.equal(fill("Hi {a} {b}", { a: "x" }), "Hi x {b}");
});
test("every Hungarian entry keeps its placeholders", () => {
  for (const [k, v] of Object.entries(HU)) {
    assert.deepEqual((v.match(/\{\w+\}/g) ?? []).sort(), (k.match(/\{\w+\}/g) ?? []).sort(), k);
    assert.ok(v.trim().length > 0, k);
  }
});
test("pet engine messages are translated by template", () => {
  assert.equal(tr("Mochi is napping."), "Mochi alszik.");
  assert.equal(tr("Mochi loved the treat!"), "Mochi imádta ezt: jutalomfalat!");
  assert.equal(tr("Mochi loved the treat! Level 3!"), "Mochi imádta ezt: jutalomfalat! 3. szint!");
  assert.equal(tr("You need 20 coins for feast."), "20 érme kell ehhez: lakoma.");
  assert.equal(tr("Mochi had a blast! +12 XP, +3 coins"), "Mochi nagyon jól érezte magát! +12 XP, +3 érme");
  assert.equal(tr("🏆 Badge: First meal"), "🏆 Jelvény: Első étkezés");
  assert.equal(tr("Feed your pet 3 times"), "Etesd meg a kedvenced 3-szor");
  assert.equal(tr("Feed your pet 1 time"), "Etesd meg a kedvenced 1-szer");
  assert.equal(tr("12 days old"), "12 napos");
  assert.equal(tr("Mochi is wearing the bow tie!"), "Mochi viseli ezt: csokornyakkendő!");
});
test("interface phrases are short labels, not links or names", () => {
  assert.equal(uiPhrase("Leave now"), true);
  assert.equal(uiPhrase("https://nexusproject.cc"), false);
  assert.equal(uiPhrase("@qyopy"), false);
  assert.equal(uiPhrase("12"), false);
});
test("unknown text stays English", () => {
  assert.equal(tr("Something new"), "Something new");
  assert.equal(translateText("constructor", HU, M), "constructor");
});
test("a stray ' to ' sentence is not turned into a route", () => {
  assert.equal(tr("Allow it to work"), "Allow it to work");
});
test("cleanTranslation drops answers that changed placeholders or are runaway long", () => {
  const en = { "Hi {name}": "Hi {name}", Bye: "Bye" };
  assert.deepEqual(cleanTranslation(en, { "Hi {name}": "Szia {nev}", Bye: "Viszlát" }), { Bye: "Viszlát" });
  assert.deepEqual(cleanTranslation(en, { Bye: "x".repeat(200) }), {});
  assert.deepEqual(cleanTranslation(en, null), {});
});
test("parseJsonObject reads a fenced reply", () => {
  assert.deepEqual(parseJsonObject('```json\n{"a":"b"}\n```'), { a: "b" });
  assert.equal(parseJsonObject("nothing"), null);
});
test("language list", () => {
  assert.ok(LANGS.length >= 40);
  assert.equal(new Set(LANGS.map((l) => l.code)).size, LANGS.length);
  assert.equal(langByCode("hu")?.name, "Magyar");
  assert.equal(guessLang(["hu-HU", "en"]), "hu");
  assert.equal(guessLang(["pt-BR"]), "pt-BR");
  assert.equal(guessLang(["zh-TW"]), "zh-TW");
  assert.equal(guessLang(["xx"]), "en");
});
test("settings rows and the phone tab bar have Hungarian", () => {
  for (const k of ["Settings", "Your account", "My Account", "Privacy & Safety", "Chat & Typing", "Chats", "Servers", "Gram", "Videos", "Music", "You", "My Servers", "Edit profile", "Notifications", "Log out"]) {
    assert.equal(typeof HU[k], "string", k);
    assert.ok(HU[k].length > 0, k);
  }
  assert.equal(HU.You, "Én");
  assert.equal(HU.Servers, "Szerverek");
  for (const code of ["de", "fr", "es", "it", "pl", "ro", "tr", "ja", "ru"]) {
    const d = chromeDict(code);
    assert.equal(d.Chats.length > 0, true, code);
    assert.equal(typeof d.Servers, "string", code);
    assert.equal(typeof d.You, "string", code);
    assert.equal(typeof d.Music, "string", code);
  }
});
test("every transit line type label has a Hungarian entry", () => {
  for (const k of ["InterCity", "Fast train", "Regional train", "HÉV city train", "Express bus", "Regional bus (Volán)", "Ferry", "City train (S-line)", "Night bus", "Day bus"]) assert.ok(HU[k], k);
  assert.equal(classifyLine("950", "bus"), "bus-night");
});
