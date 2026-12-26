import { test } from "node:test";
import assert from "node:assert/strict";
import {
  SPEECH_LANGS,
  chatMemoryPut,
  chooseSpeechLang,
  cleanMyLangs,
  identifyLanguage,
  langReasonText,
  majorityLanguage,
  matchSpeechLang,
  nextSpeechLang,
  normalizeTag,
  offersTranslation,
  pickSupportedLocale,
  plainForLanguage,
  resolveMyLangs,
  speechCode,
  speechCodeName,
  speechCodes,
  speechLangByTag,
  supportedSpeechLangs,
  translationLangs,
} from "./speechLangs.ts";

test("catalogue: 44 locales over 40 languages, every tag unique and well formed", () => {
  assert.equal(SPEECH_LANGS.length, 44);
  assert.equal(new Set(SPEECH_LANGS.map((l) => l.tag)).size, 44);
  assert.equal(new Set(SPEECH_LANGS.map((l) => l.code)).size, 40);
  for (const l of SPEECH_LANGS) {
    assert.match(l.tag, /^[a-z]{2,3}-[A-Z]{2}$/, l.tag);
    assert.ok(l.short && l.name && l.en, l.tag);
    assert.equal(speechLangByTag(l.tag), l);
  }
  assert.equal(translationLangs().length, 40);
  assert.equal(speechCodeName("hu"), "Hungarian");
  assert.equal(speechCodeName("pt"), "Portuguese");
});

test("locale strings from devices and engines land on the catalogue", () => {
  assert.equal(normalizeTag("hu_HU"), "hu-HU");
  assert.equal(normalizeTag("zh-Hant-TW"), "zh-TW");
  assert.equal(normalizeTag("EN-us"), "en-US");
  assert.equal(normalizeTag("no-NO"), "nb-NO");
  assert.equal(speechLangByTag("hu_HU")?.tag, "hu-HU");
  assert.equal(speechLangByTag("de-AT"), null);
  assert.equal(matchSpeechLang("de-AT")?.tag, "de-DE");
  assert.equal(matchSpeechLang("en-GB")?.tag, "en-GB");
  assert.equal(matchSpeechLang("en-AU")?.tag, "en-US");
  assert.equal(matchSpeechLang("pt-BR")?.tag, "pt-BR");
  assert.equal(matchSpeechLang("zh-Hant-TW")?.tag, "zh-TW");
  assert.equal(matchSpeechLang("hu")?.tag, "hu-HU");
  assert.equal(matchSpeechLang("xx-YY"), null);
  assert.equal(matchSpeechLang(null), null);
  assert.equal(speechCode("pt-BR"), "pt");
  assert.deepEqual(speechCodes(["hu-HU", "en-US", "en-GB"]), ["hu", "en"]);
});

test("pickSupportedLocale: the engine's own spelling, same language only", () => {
  assert.equal(pickSupportedLocale("hu-HU", ["en_US", "hu_HU"]), "hu_HU");
  assert.equal(pickSupportedLocale("pt-PT", ["pt-BR", "en-US"]), "pt-BR");
  assert.equal(pickSupportedLocale("pt-PT", ["pt-BR", "pt-PT"]), "pt-PT");
  assert.equal(pickSupportedLocale("nb-NO", ["no-NO", "sv-SE"]), "no-NO");
  assert.equal(pickSupportedLocale("zh-TW", ["zh-Hans-CN", "zh-Hant-TW"]), "zh-Hant-TW");
  assert.equal(pickSupportedLocale("fil-PH", ["en-US", "hu-HU"]), null);
  assert.equal(pickSupportedLocale("hu-HU", []), null);
  // A short list narrows the picker; no list at all keeps everything.
  assert.deepEqual(supportedSpeechLangs(["hu-HU", "en-US", "en-GB"]).map((l) => l.tag), ["en-US", "en-GB", "hu-HU"]);
  // One entry per language the engine has: its exact locale, or a stand-in when only another region exists.
  assert.deepEqual(supportedSpeechLangs(["pt-BR", "es-US", "zh_CN"]).map((l) => l.tag), ["zh-CN", "pt-BR", "es-ES"]);
  assert.deepEqual(supportedSpeechLangs(["es-ES", "es-MX", "es-US"]).map((l) => l.tag), ["es-ES", "es-MX"]);
  assert.equal(supportedSpeechLangs(null).length, 44);
  assert.equal(supportedSpeechLangs([]).length, 44);
});

test("my languages: a chosen list wins; otherwise device, app, then English and Hungarian", () => {
  assert.deepEqual(resolveMyLangs(["de-DE", "hu-HU"], ["en-US"]), ["de-DE", "hu-HU"]);
  assert.deepEqual(resolveMyLangs([], ["hu-HU", "en-US"]), ["hu-HU", "en-US"]);
  assert.deepEqual(resolveMyLangs(null, ["en-US"]), ["en-US", "hu-HU"]);
  assert.deepEqual(resolveMyLangs([], ["de-AT", "de-DE"], "hu"), ["de-DE", "hu-HU", "en-US"]);
  assert.deepEqual(resolveMyLangs([], ["fr-FR", "es-ES", "it-IT", "pl-PL", "de-DE"]), ["fr-FR", "es-ES", "it-IT", "pl-PL"]);
  assert.deepEqual(resolveMyLangs([], null), ["en-US", "hu-HU"]);
  // Stored junk is cleaned, not trusted.
  assert.deepEqual(cleanMyLangs(["hu_HU", "nope", 7, "hu-HU", "en-GB"]), ["hu-HU", "en-GB"]);
  assert.deepEqual(cleanMyLangs("hu-HU"), []);
  assert.equal(cleanMyLangs(SPEECH_LANGS.map((l) => l.tag)).length, 6);
});

test("the quick switch walks my languages and has nowhere to go with one", () => {
  const mine = ["hu-HU", "en-US", "de-DE"];
  assert.equal(nextSpeechLang("hu-HU", mine), "en-US");
  assert.equal(nextSpeechLang("en-US", mine), "de-DE");
  assert.equal(nextSpeechLang("de-DE", mine), "hu-HU");
  assert.equal(nextSpeechLang("fr-FR", mine), "hu-HU");
  assert.equal(nextSpeechLang("hu-HU", ["hu-HU"]), null);
  assert.equal(nextSpeechLang("hu-HU", []), null);
});

const SAMPLES: [string, string][] = [
  ["en", "Hey, are you coming to the studio today? I have the new track ready."],
  ["hu", "Szia, ma este ráérsz? Szeretnék mutatni egy új számot, ha van kedved."],
  ["de", "Hallo, hast du heute Zeit? Ich habe das neue Lied fertig und möchte es dir zeigen."],
  ["fr", "Salut, tu es libre ce soir ? J'ai fini le nouveau morceau et je voudrais te le montrer."],
  ["es", "Hola, ¿estás libre esta noche? Tengo la canción nueva y quiero que la escuches."],
  ["it", "Ciao, sei libero stasera? Ho finito il nuovo pezzo e voglio fartelo sentire."],
  ["pt", "Olá, você está livre hoje à noite? Tenho a música nova e quero que você ouça."],
  ["nl", "Hoi, heb je vanavond tijd? Ik heb het nieuwe nummer af en wil het je laten horen."],
  ["pl", "Cześć, masz dziś wieczorem czas? Mam nowy utwór i chcę ci go pokazać."],
  ["cs", "Ahoj, máš dnes večer čas? Ještě jsem doma, ale když chceš, můžu přijít."],
  ["sk", "Ahoj, máš dnes večer čas? Ešte som doma, ale keď chceš, môžem prísť."],
  ["ro", "Salut, ești liber în seara asta? Am terminat piesa nouă și vreau să ți-o arăt."],
  ["hr", "Bok, jesi li slobodan večeras? Završio sam novu pjesmu i želim ti je pokazati, što kažeš?"],
  ["sl", "Živjo, ali si nocoj prost? Končal sem novo pesem in ti jo želim pokazati, kaj praviš?"],
  ["tr", "Merhaba, bu akşam müsait misin? Yeni şarkıyı bitirdim ve sana dinletmek istiyorum."],
  ["sv", "Hej, är du ledig i kväll? Jag har gjort klart den nya låten och vill att du lyssnar."],
  ["da", "Hej, er du ledig i aften? Jeg har lavet den nye sang færdig, og jeg vil gerne have, at du hører den, hvad siger du?"],
  ["nb", "Hei, er du ledig i kveld? Jeg har gjort ferdig den nye låten, og jeg vil veldig gjerne at du hører den, hva sier du?"],
  ["fi", "Moi, oletko vapaa tänä iltana? En ole vielä kotona, mutta sain uuden kappaleen valmiiksi ja haluan, että kuulet sen."],
  ["ca", "Hola, estàs lliure aquesta nit? He acabat la cançó nova i vull que l'escoltis, què et sembla?"],
  ["lt", "Labas, ar šį vakarą esi laisvas? Baigiau naują dainą ir labai noriu, kad ją išgirstum."],
  ["lv", "Sveiki, vai šovakar esi brīvs? Pabeidzu jauno dziesmu un ļoti gribu, lai tu to dzirdi."],
  ["et", "Tere, kas sa oled täna õhtul vaba? Sain uue loo valmis ja tahan väga, et sa seda kuuleksid."],
  ["id", "Halo, apakah kamu ada waktu malam ini? Saya sudah selesai lagu baru dan ingin kamu dengar, bisa besok juga."],
  ["ms", "Helo, awak ada masa malam ini? Saya sudah siap lagu baru dan nak awak dengar, boleh esok juga."],
  ["vi", "Xin chào, tối nay bạn có rảnh không? Tôi đã làm xong bài hát mới và muốn bạn nghe thử."],
  ["fil", "Kumusta, libre ka ba mamayang gabi? Tapos ko na ang bagong kanta at gusto kong pakinggan mo."],
  ["ru", "Привет, ты свободен сегодня вечером? Я закончил новый трек и хочу, чтобы ты его послушал."],
  ["uk", "Привіт, ти вільний сьогодні ввечері? Я закінчив новий трек і хочу, щоб ти його послухав."],
  ["bg", "Здравей, свободен ли си тази вечер? Завърших новата песен и искам да я чуеш."],
  ["sr", "Здраво, да ли си слободан вечерас? Завршио сам нову песму и желим да је чујеш."],
  ["el", "Γεια σου, είσαι ελεύθερος απόψε; Τελείωσα το νέο κομμάτι και θέλω να το ακούσεις."],
  ["he", "שלום, אתה פנוי הערב? סיימתי את השיר החדש ואני רוצה שתשמע אותו."],
  ["ar", "مرحبا، هل أنت متفرغ هذا المساء؟ أنهيت الأغنية الجديدة وأريد أن تسمعها."],
  ["fa", "سلام، امشب وقت داری؟ آهنگ جدید را تمام کردم و می‌خواهم آن را گوش کنی."],
  ["hi", "नमस्ते, क्या आप आज शाम खाली हैं? मैंने नया गाना पूरा कर लिया है।"],
  ["th", "สวัสดี คืนนี้ว่างไหม ฉันทำเพลงใหม่เสร็จแล้ว อยากให้ฟัง"],
  ["ja", "こんにちは、今夜は空いていますか？新しい曲ができたので聴いてほしいです。"],
  ["ko", "안녕하세요, 오늘 저녁에 시간 있어요? 새 곡을 완성해서 들려주고 싶어요."],
  ["zh", "你好，今晚有空吗？我做完了新歌，想让你听一下。"],
];

test("identifyLanguage: a sentence in each of the 40 languages is recognised with no hints", () => {
  assert.equal(SAMPLES.length, 40);
  assert.deepEqual([...new Set(SAMPLES.map(([c]) => c))].sort(), [...new Set(SPEECH_LANGS.map((l) => l.code))].sort());
  const wrong: string[] = [];
  for (const [code, text] of SAMPLES) {
    const guess = identifyLanguage(text);
    if (guess?.code !== code) wrong.push(`${code} → ${guess?.code ?? "null"}`);
  }
  assert.deepEqual(wrong, []);
});

test("identifyLanguage: every sentence is recognised against every other single language", () => {
  // The real use: "is this chat in A or in B?" for a person who speaks both.
  const wrong: string[] = [];
  for (const [code, text] of SAMPLES) {
    for (const [other] of SAMPLES) {
      if (other === code) continue;
      const guess = identifyLanguage(text, [code, other]);
      if (guess?.code !== code) wrong.push(`${code} vs ${other} → ${guess?.code ?? "null"}`);
    }
  }
  assert.deepEqual(wrong, []);
});

test("identifyLanguage: short chat lines, missing accents, and text that carries no language", () => {
  const mine = ["en", "hu"];
  assert.equal(identifyLanguage("no problem", mine)?.code, "en");
  assert.equal(identifyLanguage("nem tudom", mine)?.code, "hu");
  assert.equal(identifyLanguage("szia, hogy vagy? nem tudom mikor erek ra", mine)?.code, "hu");
  assert.equal(identifyLanguage("koszi szepen", mine)?.code, "hu");
  assert.equal(identifyLanguage("what time are you there", mine)?.code, "en");
  // Nothing to go on.
  assert.equal(identifyLanguage("ok", mine), null);
  assert.equal(identifyLanguage("😂😂😂", mine), null);
  assert.equal(identifyLanguage("12:30", mine), null);
  assert.equal(identifyLanguage("", mine), null);
  assert.equal(identifyLanguage("https://nexusproject.cc/daw/app?join=abc", mine), null);
  // Not one of this person's languages: say nothing rather than pick the nearest.
  assert.equal(identifyLanguage("Hey, are you coming to the studio today? I have the new track ready.", ["hu", "de"]), null);
  assert.equal(identifyLanguage("Привет, как дела?", ["en", "hu"]), null);
  // The only language of that script among theirs.
  assert.equal(identifyLanguage("Привет, как дела?", ["en", "ru"])?.code, "ru");
  // Links, mentions, emoji codes and formatting tags are not language.
  assert.equal(plainForLanguage("see https://a.b/c @sam :fire: {c:red}now{/c} {v:10}gone{/v} ||hidden||").replace(/\s+/g, " ").trim(), "see now");
  assert.equal(plainForLanguage("**Szia**, {rainbow}mikor{/rainbow} érsz ide?\n```\nconst english = true;\n```").replace(/\s+/g, " ").trim(), "Szia, mikor érsz ide?");
});

test("majorityLanguage: a chat is in the language most of its text is in, or in none", () => {
  const mine = ["en", "hu"];
  const hu = ["Szia, mikor érsz ide?", "Nem tudom még, talán hatkor.", "ok", "Jó, akkor majd szólj ha elindultál."];
  const en = ["Hey, when are you here?", "I don't know yet, maybe at six.", "Sounds good, tell me when you leave."];
  assert.equal(majorityLanguage(hu, mine)?.code, "hu");
  assert.equal(majorityLanguage(en, mine)?.code, "en");
  assert.equal(majorityLanguage([hu[0], en[1], hu[1], en[2]], mine), null);
  assert.equal(majorityLanguage(["ok", "😂", "12"], mine), null);
  assert.equal(majorityLanguage([], mine), null);
});

test("chooseSpeechLang: fixed, then this chat's choice, the draft, my messages, theirs, the app, the device", () => {
  const myLangs = ["hu-HU", "en-US"];
  const hu = ["Szia, mikor érsz ide?", "Nem tudom még, talán hatkor."];
  const en = ["Hey, when are you here?", "I don't know yet, maybe at six."];
  assert.deepEqual(chooseSpeechLang({ pref: "de-DE", myLangs, chatChoice: "en-US", draft: en[0], mine: en }), { tag: "de-DE", reason: "fixed" });
  assert.deepEqual(chooseSpeechLang({ pref: "auto", myLangs, chatChoice: "en-US", draft: hu[0], mine: hu }), { tag: "en-US", reason: "chat-choice" });
  assert.deepEqual(chooseSpeechLang({ pref: "auto", myLangs, draft: "I think we should", mine: hu, theirs: hu }), { tag: "en-US", reason: "draft" });
  assert.deepEqual(chooseSpeechLang({ pref: "auto", myLangs, draft: "ok", mine: en, theirs: hu }), { tag: "en-US", reason: "my-messages" });
  assert.deepEqual(chooseSpeechLang({ pref: "auto", myLangs, mine: [], theirs: en }), { tag: "en-US", reason: "chat-messages" });
  assert.deepEqual(chooseSpeechLang({ pref: "auto", myLangs, mine: ["ok"], theirs: ["😂"], appLang: "en" }), { tag: "en-US", reason: "app" });
  assert.deepEqual(chooseSpeechLang({ pref: "auto", myLangs, appLang: "de" }), { tag: "hu-HU", reason: "device" });
  assert.deepEqual(chooseSpeechLang({ pref: "auto", myLangs: [] }), { tag: "en-US", reason: "device" });
  // An unknown stored preference behaves as Auto; a chat in a third language changes nothing.
  assert.deepEqual(chooseSpeechLang({ pref: "xx-YY", myLangs, theirs: hu }), { tag: "hu-HU", reason: "chat-messages" });
  assert.deepEqual(chooseSpeechLang({ pref: "auto", myLangs, theirs: ["Hallo, hast du heute Zeit? Ich habe das neue Lied fertig."] }), { tag: "hu-HU", reason: "device" });
  // Two locales of one language: the first of mine is the one used.
  assert.deepEqual(chooseSpeechLang({ pref: "auto", myLangs: ["en-GB", "en-US", "hu-HU"], theirs: en }), { tag: "en-GB", reason: "chat-messages" });
  for (const reason of ["fixed", "chat-choice", "draft", "my-messages", "chat-messages", "app", "device"] as const) {
    assert.match(langReasonText(reason, "Magyar"), /Magyar/);
  }
});

test("chatMemoryPut: remembers per chat, forgets on null, drops the oldest past the cap", () => {
  let map: Record<string, string> = {};
  map = chatMemoryPut(map, "a", "hu-HU");
  map = chatMemoryPut(map, "b", "en-US");
  assert.deepEqual(map, { a: "hu-HU", b: "en-US" });
  map = chatMemoryPut(map, "a", "de-DE");
  assert.deepEqual(Object.keys(map), ["b", "a"]);
  map = chatMemoryPut(map, "b", null);
  assert.deepEqual(map, { a: "de-DE" });
  let big: Record<string, string> = {};
  for (let i = 0; i < 12; i++) big = chatMemoryPut(big, `c${i}`, "hu-HU", 10);
  assert.deepEqual(Object.keys(big), ["c2", "c3", "c4", "c5", "c6", "c7", "c8", "c9", "c10", "c11"]);
});

test("offersTranslation: only for a real sentence in a language that is not one of mine", () => {
  const mine = ["en", "hu"];
  assert.equal(offersTranslation("Hallo, hast du heute Zeit? Ich habe das neue Lied fertig.", mine), true);
  assert.equal(offersTranslation("Привет, ты свободен сегодня вечером?", mine), true);
  assert.equal(offersTranslation("こんにちは、今夜は空いていますか？", mine), true);
  // My own languages, with or without accents.
  assert.equal(offersTranslation("Szia, mikor érsz ide? Nem tudom még.", mine), false);
  assert.equal(offersTranslation("Hey, when are you here? I don't know yet.", mine), false);
  // Too short or not language at all: no offer rather than a wrong one.
  assert.equal(offersTranslation("ok", mine), false);
  assert.equal(offersTranslation("haha 😂", mine), false);
  assert.equal(offersTranslation("danke", mine), false);
  assert.equal(offersTranslation("https://nexusproject.cc/daw/app", mine), false);
  assert.equal(offersTranslation("", mine), false);
  // Someone who reads German is not offered German.
  assert.equal(offersTranslation("Hallo, hast du heute Zeit? Ich habe das neue Lied fertig.", ["de"]), false);
});
