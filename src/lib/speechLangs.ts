/**
 * Speech languages (1.100.0) — the language side of Nexus voice typing.
 *
 * Pure, no DOM. Three jobs:
 *   1. the catalogue of dictation languages (44 locales, 40 languages) and
 *      the helpers that map a device locale or an engine's own list onto it;
 *   2. a small text-language identifier that runs on the device with no
 *      network and no browser API (script first, then function words and
 *      alphabets), used to work out which language a chat is being held in;
 *   3. the decision "which language should dictation listen in right now?".
 *
 * Honesty note, because the wording matters in the UI: no speech engine
 * Nexus can reach (the Web Speech API, or Apple's SFSpeechRecognizer behind
 * the Capacitor plugin) can tell which language is being SPOKEN. Each one
 * must be given a language before it listens. "Auto" therefore means the
 * language is chosen for the person from what Nexus can see: what they
 * picked in this chat last time, what is already typed in the message box,
 * the language of the chat, then the app and device language.
 */

import { plainMessage } from "./messagePlain.ts";

export type SpeechLang = {
  /** BCP-47 locale handed to the recognizer. */
  tag: string;
  /** Base language: what the identifier returns and translation speaks. */
  code: string;
  /** Chip label. */
  short: string;
  /** Name in the language itself. */
  name: string;
  /** Name in English. */
  en: string;
};

export const SPEECH_LANGS: readonly SpeechLang[] = [
  { tag: "en-US", code: "en", short: "EN", name: "English (US)", en: "English (US)" },
  { tag: "en-GB", code: "en", short: "EN-GB", name: "English (UK)", en: "English (UK)" },
  { tag: "hu-HU", code: "hu", short: "HU", name: "Magyar", en: "Hungarian" },
  { tag: "am-ET", code: "am", short: "AM", name: "አማርኛ", en: "Amharic" },
  { tag: "ar-SA", code: "ar", short: "AR", name: "العربية", en: "Arabic" },
  { tag: "hy-AM", code: "hy", short: "HY", name: "Հայերեն", en: "Armenian" },
  { tag: "bn-BD", code: "bn", short: "BN", name: "বাংলা", en: "Bengali" },
  { tag: "bg-BG", code: "bg", short: "BG", name: "Български", en: "Bulgarian" },
  { tag: "ca-ES", code: "ca", short: "CA", name: "Català", en: "Catalan" },
  { tag: "zh-CN", code: "zh", short: "ZH", name: "中文 (普通话)", en: "Chinese (Mandarin)" },
  { tag: "zh-TW", code: "zh", short: "ZH-TW", name: "中文 (台灣)", en: "Chinese (Taiwan)" },
  { tag: "hr-HR", code: "hr", short: "HR", name: "Hrvatski", en: "Croatian" },
  { tag: "cs-CZ", code: "cs", short: "CS", name: "Čeština", en: "Czech" },
  { tag: "da-DK", code: "da", short: "DA", name: "Dansk", en: "Danish" },
  { tag: "nl-NL", code: "nl", short: "NL", name: "Nederlands", en: "Dutch" },
  { tag: "et-EE", code: "et", short: "ET", name: "Eesti", en: "Estonian" },
  { tag: "fil-PH", code: "fil", short: "FIL", name: "Filipino", en: "Filipino" },
  { tag: "fi-FI", code: "fi", short: "FI", name: "Suomi", en: "Finnish" },
  { tag: "fr-FR", code: "fr", short: "FR", name: "Français", en: "French" },
  { tag: "ka-GE", code: "ka", short: "KA", name: "ქართული", en: "Georgian" },
  { tag: "de-DE", code: "de", short: "DE", name: "Deutsch", en: "German" },
  { tag: "el-GR", code: "el", short: "EL", name: "Ελληνικά", en: "Greek" },
  { tag: "gu-IN", code: "gu", short: "GU", name: "ગુજરાતી", en: "Gujarati" },
  { tag: "he-IL", code: "he", short: "HE", name: "עברית", en: "Hebrew" },
  { tag: "hi-IN", code: "hi", short: "HI", name: "हिन्दी", en: "Hindi" },
  { tag: "id-ID", code: "id", short: "ID", name: "Bahasa Indonesia", en: "Indonesian" },
  { tag: "it-IT", code: "it", short: "IT", name: "Italiano", en: "Italian" },
  { tag: "ja-JP", code: "ja", short: "JA", name: "日本語", en: "Japanese" },
  { tag: "kn-IN", code: "kn", short: "KN", name: "ಕನ್ನಡ", en: "Kannada" },
  { tag: "km-KH", code: "km", short: "KM", name: "ខ្មែរ", en: "Khmer" },
  { tag: "ko-KR", code: "ko", short: "KO", name: "한국어", en: "Korean" },
  { tag: "lo-LA", code: "lo", short: "LO", name: "ລາວ", en: "Lao" },
  { tag: "lv-LV", code: "lv", short: "LV", name: "Latviešu", en: "Latvian" },
  { tag: "lt-LT", code: "lt", short: "LT", name: "Lietuvių", en: "Lithuanian" },
  { tag: "ms-MY", code: "ms", short: "MS", name: "Bahasa Melayu", en: "Malay" },
  { tag: "ml-IN", code: "ml", short: "ML", name: "മലയാളം", en: "Malayalam" },
  { tag: "mr-IN", code: "mr", short: "MR", name: "मराठी", en: "Marathi" },
  { tag: "ne-NP", code: "ne", short: "NE", name: "नेपाली", en: "Nepali" },
  { tag: "nb-NO", code: "nb", short: "NO", name: "Norsk", en: "Norwegian" },
  { tag: "fa-IR", code: "fa", short: "FA", name: "فارسی", en: "Persian" },
  { tag: "pl-PL", code: "pl", short: "PL", name: "Polski", en: "Polish" },
  { tag: "pt-PT", code: "pt", short: "PT", name: "Português (Portugal)", en: "Portuguese (Portugal)" },
  { tag: "pt-BR", code: "pt", short: "PT-BR", name: "Português (Brasil)", en: "Portuguese (Brazil)" },
  { tag: "ro-RO", code: "ro", short: "RO", name: "Română", en: "Romanian" },
  { tag: "ru-RU", code: "ru", short: "RU", name: "Русский", en: "Russian" },
  { tag: "sr-RS", code: "sr", short: "SR", name: "Српски", en: "Serbian" },
  { tag: "si-LK", code: "si", short: "SI", name: "සිංහල", en: "Sinhala" },
  { tag: "sk-SK", code: "sk", short: "SK", name: "Slovenčina", en: "Slovak" },
  { tag: "sl-SI", code: "sl", short: "SL", name: "Slovenščina", en: "Slovenian" },
  { tag: "es-ES", code: "es", short: "ES", name: "Español (España)", en: "Spanish (Spain)" },
  { tag: "es-MX", code: "es", short: "ES-MX", name: "Español (México)", en: "Spanish (Mexico)" },
  { tag: "sw-KE", code: "sw", short: "SW", name: "Kiswahili", en: "Swahili" },
  { tag: "sv-SE", code: "sv", short: "SV", name: "Svenska", en: "Swedish" },
  { tag: "ta-IN", code: "ta", short: "TA", name: "தமிழ்", en: "Tamil" },
  { tag: "te-IN", code: "te", short: "TE", name: "తెలుగు", en: "Telugu" },
  { tag: "th-TH", code: "th", short: "TH", name: "ไทย", en: "Thai" },
  { tag: "tr-TR", code: "tr", short: "TR", name: "Türkçe", en: "Turkish" },
  { tag: "uk-UA", code: "uk", short: "UK", name: "Українська", en: "Ukrainian" },
  { tag: "ur-PK", code: "ur", short: "UR", name: "اردو", en: "Urdu" },
  { tag: "vi-VN", code: "vi", short: "VI", name: "Tiếng Việt", en: "Vietnamese" },
];

const BY_TAG = new Map(SPEECH_LANGS.map((l) => [l.tag.toLowerCase(), l]));

/** Language codes that mean the same language to different engines. */
const ALIAS: Record<string, string> = { no: "nb", nn: "nb", tl: "fil", iw: "he", in: "id", cmn: "zh" };

type Parts = { lang: string; region: string };

/** "hu_HU", "zh-Hant-TW", "EN-us" → language and region (script dropped). */
function parts(raw: string): Parts {
  const bits = String(raw ?? "").trim().replace(/_/g, "-").split("-").filter(Boolean);
  const first = (bits[0] ?? "").toLowerCase();
  const lang = ALIAS[first] ?? first;
  let region = "";
  for (const b of bits.slice(1)) {
    if (/^[A-Za-z]{2}$/.test(b) || /^\d{3}$/.test(b)) {
      region = b.toUpperCase();
      break;
    }
  }
  return { lang, region };
}

/** Canonical "ll-RR" (or bare "ll") spelling of a locale string. */
export function normalizeTag(raw: string): string {
  const p = parts(raw);
  return p.region ? `${p.lang}-${p.region}` : p.lang;
}

/** The catalogue entry for exactly this locale, or null. */
export function speechLangByTag(tag: string | null | undefined): SpeechLang | null {
  if (!tag) return null;
  return BY_TAG.get(normalizeTag(tag).toLowerCase()) ?? null;
}

export function isSpeechTag(tag: unknown): tag is string {
  return typeof tag === "string" && speechLangByTag(tag) !== null;
}

/** The catalogue entry that best fits any locale string: exact, else the first entry of that language. */
export function matchSpeechLang(locale: string | null | undefined): SpeechLang | null {
  if (!locale) return null;
  const exact = speechLangByTag(locale);
  if (exact) return exact;
  const { lang } = parts(locale);
  return SPEECH_LANGS.find((l) => l.code === lang) ?? null;
}

/** Base language of a locale ("pt-BR" → "pt"). Unknown locales give their own first part. */
export function speechCode(tag: string): string {
  return speechLangByTag(tag)?.code ?? parts(tag).lang;
}

/** Distinct base languages of a list of locales, in order. */
export function speechCodes(tags: readonly string[]): string[] {
  return [...new Set(tags.map(speechCode).filter(Boolean))];
}

/** Display name for a base language code, in English ("hu" → "Hungarian"). */
export function speechCodeName(code: string): string {
  const hit = SPEECH_LANGS.find((l) => l.code === code);
  if (!hit) return code;
  return hit.en.replace(/\s*\(.*\)$/, "");
}

/** Display name for a base language code in the language itself ("hu" → "Magyar"). */
export function speechCodeNative(code: string): string {
  const hit = SPEECH_LANGS.find((l) => l.code === code);
  if (!hit) return code;
  return hit.name.replace(/\s*\(.*\)$/, "");
}

/** One entry per base language, for "translate into" lists. */
export function translationLangs(): { code: string; name: string; en: string }[] {
  const seen = new Set<string>();
  const out: { code: string; name: string; en: string }[] = [];
  for (const l of SPEECH_LANGS) {
    if (seen.has(l.code)) continue;
    seen.add(l.code);
    out.push({ code: l.code, name: speechCodeNative(l.code), en: speechCodeName(l.code) });
  }
  return out;
}

/**
 * From an engine's own list of locales (the iOS plugin returns
 * SFSpeechRecognizer.supportedLocales), the entry to use for a catalogue
 * locale: the same locale, else the same language in another region, else
 * null — never a different language. The string returned is the engine's
 * own spelling, because that is what it expects back.
 */
export function pickSupportedLocale(tag: string, supported: readonly string[]): string | null {
  const want = parts(tag);
  if (!want.lang) return null;
  let sameLang: string | null = null;
  for (const raw of [...supported].map(String).sort()) {
    const have = parts(raw);
    if (have.lang !== want.lang) continue;
    if (have.region === want.region) return raw;
    if (sameLang === null) sameLang = raw;
  }
  return sameLang;
}

/**
 * The catalogue narrowed to what an engine reports it can recognise. An
 * empty or missing list keeps everything. A locale the engine has exactly
 * stays; where it only has another region of a language (Spanish, but only
 * "es-US"), the catalogue's first entry for that language stands in for it,
 * so the list never offers two entries that would listen identically.
 */
export function supportedSpeechLangs(supported: readonly string[] | null | undefined): SpeechLang[] {
  if (!supported || supported.length === 0) return [...SPEECH_LANGS];
  const exact = (l: SpeechLang) => supported.some((raw) => normalizeTag(raw).toLowerCase() === l.tag.toLowerCase());
  const exactCodes = new Set(SPEECH_LANGS.filter(exact).map((l) => l.code));
  const stoodIn = new Set<string>();
  return SPEECH_LANGS.filter((l) => {
    if (exact(l)) return true;
    if (exactCodes.has(l.code) || stoodIn.has(l.code)) return false;
    if (pickSupportedLocale(l.tag, supported) === null) return false;
    stoodIn.add(l.code);
    return true;
  });
}

export const MY_LANGS_MAX = 6;

/** A stored "my languages" list, cleaned: known locales only, no repeats, capped. */
export function cleanMyLangs(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const item of raw) {
    const hit = typeof item === "string" ? speechLangByTag(item) : null;
    if (hit && !out.includes(hit.tag)) out.push(hit.tag);
    if (out.length >= MY_LANGS_MAX) break;
  }
  return out;
}

/**
 * The languages dictation switches between. A list the person chose wins.
 * Otherwise: the device's languages, the app language, then Nexus's two
 * home languages (English and Hungarian), so the one-tap switch people had
 * before is still there on a fresh device.
 */
export function resolveMyLangs(
  chosen: readonly string[] | null | undefined,
  deviceLangs: readonly string[] | null | undefined,
  appLang?: string | null,
): string[] {
  const own = cleanMyLangs(chosen ?? []);
  if (own.length) return own;
  const out: string[] = [];
  const add = (locale: string | null | undefined) => {
    const hit = matchSpeechLang(locale);
    if (!hit) return;
    // One locale per language: a second English or Spanish is noise in a quick switch.
    if (out.some((t) => speechCode(t) === hit.code)) return;
    out.push(hit.tag);
  };
  for (const l of deviceLangs ?? []) add(l);
  add(appLang);
  add("en-US");
  add("hu-HU");
  return out.slice(0, 4);
}

/** The next language in the quick switch, or null when there is nothing to switch to. */
export function nextSpeechLang(current: string, myLangs: readonly string[]): string | null {
  const list = myLangs.filter((t, i) => myLangs.indexOf(t) === i);
  if (list.length === 0) return null;
  const at = list.indexOf(current);
  if (at < 0) return list[0];
  if (list.length === 1) return null;
  return list[(at + 1) % list.length];
}

/* ── Text language identification ─────────────────────────────────────── */

type Profile = { code: string; words: Set<string>; bare: Set<string>; alphabet: string };

const strip = (s: string) => s.normalize("NFD").replace(/\p{M}+/gu, "").normalize("NFC");

function profile(code: string, alphabet: string, words: string): Profile {
  const list = words.split(/\s+/).filter(Boolean);
  const set = new Set(list);
  const bare = new Set<string>();
  for (const w of list) {
    const b = strip(w);
    if (b !== w && !set.has(b)) bare.add(b);
  }
  return { code, words: set, bare, alphabet };
}

/**
 * Latin-script languages: the letters beyond a–z each one writes with, and
 * its commonest function words. A letter a language does not use counts
 * against it, which is what separates close neighbours on short texts.
 */
const LATIN: Profile[] = [
  profile("en", "", "the and is are was were you that this it of to in for with on not have has what do does don't i'm it's can't but they we he she my your will would can just about from there when how why yes hello thanks please today tomorrow been being which who their them then than because very really also no yeah hey hi so if or at be an all out up get got know think like good now want need going here where some any our his her its did had could should i'll i've you're that's what's let's didn't doesn't isn't won't too more much one time see me"),
  profile("hu", "áéíóöőúüű", "és az egy hogy nem is van volt vagy de meg még már csak ez itt ott én te ő mi ti ők igen mit ki hol mikor miért hogyan kell lesz nagyon szia köszi köszönöm kérlek jó most majd aztán mert ha akkor minden semmi valami lehet tudom tudod vagyok vagyunk nekem neked szeretnék holnap ma tegnap ezt azt mint amit ahol sem pedig persze szerintem tényleg hát bocsi bocs hali helló köszike légyszi merre hova talán biztos sajnos éppen mindjárt rögtön oké rendben értem nekünk velem veled akarok akarsz megyek jövök leszek voltam szépen"),
  profile("de", "äöüß", "der die das und ist nicht ich du sie er wir ihr ein eine einen zu mit auf für von dass was wie aber auch noch schon nur wenn dann ja nein bitte danke hallo kann haben habe hat sind war mir dir mich dich heute morgen sehr gut den dem des im am zum zur oder weil doch mal kein keine wird werden"),
  profile("fr", "àâæçéèêëîïôœùûüÿ", "le la les un une des et est pas je tu il elle nous vous ils que qui dans pour avec sur ce cette mais ou où oui non merci bonjour salut très bien aussi comme plus être avoir j'ai c'est n'est d'accord au aux du de ne se sa son mon ma ton ta quoi comment pourquoi quand aujourd'hui demain tout tous fait suis es sont ont ça"),
  profile("es", "áéíñóúü", "el la los las un una y es no que de en por para con se lo le me te mi tu su yo tú él ella nosotros pero como más muy sí hola gracias favor qué cómo cuándo dónde está estoy estás son tiene tengo hay hoy mañana bien también porque cuando donde del al esto eso todo nada ya vamos puedo quiero"),
  profile("it", "àèéìíîòóùú", "il lo la i gli le un una e è non che di in per con su da mi ti si ci io tu lui lei noi voi loro ma come più molto sì ciao grazie prego cosa perché quando dove sono sei siamo ho hai ha abbiamo oggi domani bene anche questo questa quello c'è della del dei delle nel nella al alla tutto niente posso voglio"),
  profile("pt", "áâãàçéêíóôõú", "o a os as um uma e é não que de em por para com se me te eu tu ele ela nós vocês você mas como mais muito sim olá obrigado obrigada favor quê quando onde está estou são tem tenho hoje amanhã bem também porque isso isto do da dos das no na nos nas ao à já só tudo nada posso quero"),
  profile("nl", "éëïóöü", "de het een en is niet ik jij je hij zij wij we jullie dat dit van in op voor met aan te maar ook nog al wel als dan ja nee dank bedankt hallo hoi kan heb hebt heeft zijn was mij jou vandaag morgen heel goed wat hoe waarom waar wanneer er naar om bij uit geen wordt worden deze"),
  profile("pl", "ąćęłńóśźż", "i w z na do nie to że się jest są jak co ale czy tak ja ty on ona my wy oni mnie ci mi go dla od po przez już jeszcze tylko bardzo dobrze cześć dziękuję proszę kiedy gdzie dlaczego dziś dzisiaj jutro mam masz ma będzie był była tego ten ta też albo wszystko nic mogę chcę"),
  profile("cs", "áčďéěíňóřšťúůýž", "a i v z na do ne to že se je jsou jak co ale ano já ty on ona my vy oni mě mi ti pro od po už ještě jen velmi moc dobře ahoj děkuji díky prosím kdy kde proč dnes zítra mám máš má bude byl byla ten ta tak jsem jsi jsme když nebo taky také všechno nic můžu chci"),
  profile("sk", "áäčďéíĺľňóôŕšťúýž", "a i v z na do nie to že sa je sú ako čo ale áno ja ty on ona my vy oni ma mi ti pre od po už ešte len veľmi dobre ahoj ďakujem prosím kedy kde prečo dnes zajtra mám máš má bude bol bola ten tá tak som si sme keď alebo tiež aj všetko nič môžem chcem"),
  profile("ro", "ăâîșțşţ", "și a în la de cu pe nu că este e sunt cum ce dar da eu tu el ea noi voi ei mă mi te pentru din după deja încă doar foarte bine salut bună mulțumesc rog când unde azi astăzi mâine am ai are va fi fost acest această un o sau mai se să îmi îți tot nimic pot vreau"),
  profile("hr", "čćđšž", "i u na za je su da ne se što kako ali ja ti on ona mi vi oni me te od do po već još samo vrlo jako dobro bok hvala molim kada gdje zašto danas sutra imam imaš ima bit će bio bila taj ta to sam si smo ili također nisam nije sve ništa mogu želim hoću"),
  profile("sl", "čšž", "in v na za je so da ne se kaj kako ampak jaz ti on ona mi vi oni me te od do po že še samo zelo dobro živjo hvala prosim kdaj kje zakaj danes jutri imam imaš ima bo bil bila ta to sem si smo ali tudi nisem ni vse nič lahko hočem"),
  profile("tr", "çğıöşüi̇", "ve bir bu de da için ile ne mi mı mu mü değil var yok ben sen o biz siz onlar ama çok evet hayır merhaba selam teşekkürler teşekkür lütfen nasıl neden zaman nerede bugün yarın iyi daha gibi kadar şey şimdi sonra olarak olan ki her tamam istiyorum"),
  profile("sv", "åäö", "och i att det som en ett på är av för med till den har de inte om jag du han hon vi ni men var sig så kan ja nej tack hej mycket bra vad hur varför när idag imorgon också eller från min din ska skulle här där allt inget vill"),
  profile("da", "æøå", "og i at det som en et på er af for med til den har de ikke om jeg du han hun vi men var sig så kan ja nej tak hej meget godt hvad hvordan hvorfor hvornår dag morgen også eller fra min din skal skulle her der jer bliver blev mig dig noget efter"),
  profile("nb", "æøå", "og i at det som en et på er av for med til den har de ikke om jeg du han hun vi dere men var seg så kan ja nei takk hei veldig bra hva hvordan hvorfor når dag morgen også eller fra min din skal skulle her der blir ble meg deg noe etter"),
  profile("fi", "äöå", "ja on ei se että oli hän mutta niin kun minä sinä me te he mitä miten miksi missä milloin kyllä kiitos hei moi terve hyvä hyvin nyt tänään huomenna myös tai vain jo vielä olen olet olemme ovat minun sinun tämä tuo kanssa mikä joka en et voi voin pitää ole"),
  profile("ca", "àçèéíïòóúü·", "i el la els les un una és no que de en per amb es em et jo tu ell ella nosaltres vosaltres però com més molt sí hola gràcies plau què quan on està estic són té tinc avui demà bé també perquè això aquest aquesta del dels al als hi ha tot res puc vull"),
  profile("lt", "ąčęėįšųūž", "ir yra ne kad tai aš tu jis ji mes jūs jie bet kaip ką kas taip labas ačiū prašau kada kur kodėl šiandien rytoj gerai labai dar jau tik arba su į iš ant apie turiu turi bus buvo mano tavo šis ši čia ten nėra viskas nieko galiu noriu"),
  profile("lv", "āčēģīķļņšūž", "un ir nav ka tas es tu viņš viņa mēs jūs viņi bet kā ko kas jā nē sveiki čau paldies lūdzu kad kur kāpēc šodien rīt labi ļoti vēl jau tikai vai ar uz no par man tev būs bija mans tavs šis šī te tur viss nekas varu gribu"),
  profile("et", "äöõüšž", "ja on ei et see oli ta aga kui mina ma sina sa me te nad mida mis kuidas miks kus millal jah aitäh tänan tere hea hästi nüüd täna homme ka või ainult juba veel olen oled oleme minu sinu selle siis kes pole väga palun kõik midagi saan tahan"),
  profile("id", "", "yang dan di ke dari ini itu tidak ada untuk dengan saya aku kamu anda dia kami kita mereka tapi tetapi bagaimana apa kenapa mengapa kapan dimana ya terima kasih halo tolong sangat baik bagus sekarang hari besok juga atau sudah belum akan bisa harus lagi saja pada adalah nggak gak"),
  profile("ms", "", "yang dan di ke dari ini itu tidak ada untuk dengan saya aku awak anda dia kami kita mereka tetapi tapi bagaimana apa kenapa mengapa bila mana ya terima kasih helo tolong sangat baik bagus sekarang hari esok juga atau sudah belum akan boleh perlu lagi sahaja pada adalah tak nak"),
  profile("vi", "àáâãèéêìíòóôõùúýăđĩũơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ", "và là của có không cho với một này đó tôi bạn anh chị em chúng họ nhưng như thế nào gì tại sao khi đâu vâng cảm ơn xin chào rất tốt bây giờ hôm nay mai cũng hoặc đã sẽ được phải nữa thì ở ra vào lên"),
  profile("sw", "", "na ya wa ni kwa katika hii hiyo huyu sana lakini pia kama kwamba nini lini wapi ndiyo ndio hapana asante karibu habari jambo tafadhali leo kesho mimi wewe yeye sisi nyinyi wao nina tuna nataka ninataka hakuna kuna bado sasa basi rafiki nyumbani kazi yangu yako wake wetu vizuri nzuri sawa pole sijui unajua tutaonana jioni asubuhi usiku"),
  profile("fil", "ñ", "ang ng sa at ay na mga hindi ito iyon ako ikaw ka siya kami tayo sila pero paano ano bakit kailan saan oo salamat kumusta pakiusap mabuti ngayon bukas din rin para may mayroon wala naman lang po ko mo niya namin natin nila kung dahil kasi"),
];

/** Cyrillic: the letters that tell these four apart, and their commonest words. */
const CYRILLIC: (Profile & { own: string })[] = [
  { ...profile("ru", "", "и в не на я что он с как а то это она так но ты мы вы они да нет привет спасибо пожалуйста когда где почему сегодня завтра очень хорошо ещё еще уже только или тоже есть был была будет меня тебя мне тебе если чтобы всё"), own: "ыэёъ" },
  { ...profile("uk", "", "і в не на я що він з як а то це вона так але ти ми ви вони ні привіт дякую будь ласка коли де чому сьогодні завтра дуже добре ще вже тільки або теж є був була буде мене тебе мені тобі якщо щоб все"), own: "іїєґ" },
  { ...profile("bg", "", "и е не на аз че той с как а то това тя така но ти ние вие те да здравей благодаря моля кога къде защо днес утре много добре още вече само или също има няма съм си сме беше ще ми ти ако всичко"), own: "ъщ" },
  { ...profile("sr", "", "и је не на ја да он са како а то ово она тако али ти ми ви они хвала здраво молим када где зашто данас сутра веома добро још већ само или такође има нема сам си смо био била ће ме те ако све шта"), own: "јљњћђџ" },
];

/**
 * Arabic script: Arabic, Persian and Urdu. The letters each one writes with
 * and the others do not are what tells them apart: Arabic's own forms of
 * kaf and yeh, the four letters Persian and Urdu added, and Urdu's own.
 * The plain heh is in Arabic and Persian words all the time and hardly ever
 * in Urdu, which has its own.
 */
const ARABIC: (Profile & { own: string })[] = [
  { ...profile("ar", "", "في من على أن هذا لا ما هل شكرا مرحبا نعم أنا أنت هو هي نحن إلى مع كان لكن كيف متى أين لماذا اليوم غدا جدا جيد أيضا أو قد لقد هذه التي الذي عن كل"), own: "ةكيىأإؤئه" },
  { ...profile("fa", "", "و در به از که این است را با برای من تو او ما شما آنها نه بله سلام ممنون مرسی لطفا چه چرا کی کجا چطور امروز فردا خیلی خوب هم یا هست بود می نمی آن یک هر"), own: "پچژگکیه" },
  { ...profile("ur", "", "ہے ہیں اور نہیں میں کا کی کے کو سے یہ وہ آپ کیا تھا تھی ہوں پر بھی تو کہ لیے ایک اس کر رہا رہی ہو گیا اب آج کل بہت اچھا شکریہ کیوں کب کہاں کیسے میرا تم ہم نے"), own: "پچژگکیٹڈڑںےہھ" },
];

/** Devanagari: Hindi, Marathi and Nepali, told apart by their commonest words (and Marathi's ळ). */
const DEVANAGARI: (Profile & { own: string })[] = [
  { ...profile("hi", "", "है हैं और नहीं में का की के को से यह वह मैं आप क्या था थी हूँ हूं पर भी तो कि लिए एक इस उस कर रहा रही हो गया अब आज कल बहुत अच्छा धन्यवाद नमस्ते क्यों कब कहाँ कैसे मेरा तुम हम"), own: "" },
  { ...profile("mr", "", "आहे आहेत आणि नाही मी तू तुम्ही आम्ही काय मध्ये हे ते होता होती झाले केले करा आता आज उद्या खूप चांगले धन्यवाद नमस्कार का कधी कुठे कसे माझे तुझे आपण पण तर साठी एक या त्या तुला मला"), own: "ळ" },
  { ...profile("ne", "", "छ छन् छु छौ हो होइन छैन र म तिमी तपाईं हामी के मा को लाई यो त्यो हुन्छ भयो गर्नुहोस् अहिले आज भोलि धेरै राम्रो धन्यवाद नमस्ते किन कहिले कहाँ कसरी मेरो तिम्रो पनि तर भने लागि एक मैले"), own: "" },
];

const SCRIPTS: [string, RegExp][] = [
  ["latin", /\p{Script=Latin}/u],
  ["cyrillic", /\p{Script=Cyrillic}/u],
  ["greek", /\p{Script=Greek}/u],
  ["arabic", /\p{Script=Arabic}/u],
  ["hebrew", /\p{Script=Hebrew}/u],
  ["devanagari", /\p{Script=Devanagari}/u],
  ["thai", /\p{Script=Thai}/u],
  ["hangul", /\p{Script=Hangul}/u],
  ["bengali", /\p{Script=Bengali}/u],
  ["tamil", /\p{Script=Tamil}/u],
  ["telugu", /\p{Script=Telugu}/u],
  ["kannada", /\p{Script=Kannada}/u],
  ["malayalam", /\p{Script=Malayalam}/u],
  ["gujarati", /\p{Script=Gujarati}/u],
  ["sinhala", /\p{Script=Sinhala}/u],
  ["armenian", /\p{Script=Armenian}/u],
  ["georgian", /\p{Script=Georgian}/u],
  ["khmer", /\p{Script=Khmer}/u],
  ["lao", /\p{Script=Lao}/u],
  ["ethiopic", /\p{Script=Ethiopic}/u],
  ["kana", /[\p{Script=Hiragana}\p{Script=Katakana}]/u],
  ["han", /\p{Script=Han}/u],
];

/** Scripts that only one dictation language is written in: the script alone names the language. */
const ONE_SCRIPT: Record<string, string> = {
  greek: "el",
  hebrew: "he",
  thai: "th",
  hangul: "ko",
  bengali: "bn",
  tamil: "ta",
  telugu: "te",
  kannada: "kn",
  malayalam: "ml",
  gujarati: "gu",
  sinhala: "si",
  armenian: "hy",
  georgian: "ka",
  khmer: "km",
  lao: "lo",
  ethiopic: "am",
};

/**
 * Chat text without the parts that carry no language: the message markup
 * (colours, spoilers, vanishing text, code), links, mentions, emoji codes.
 */
export function plainForLanguage(text: string): string {
  return plainMessage(String(text ?? "").normalize("NFC"), "detect")
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(/<[@#][^>\s]*>/g, " ")
    .replace(/(^|\s)[@#][\w.-]+/g, " ")
    .replace(/:[a-z0-9_+-]{2,}:/gi, " ")
    .slice(0, 800);
}

function words(text: string): string[] {
  return (text.toLowerCase().match(/[\p{L}\p{M}]+(?:['’][\p{L}\p{M}]+)*/gu) ?? []).map((w) => w.replace(/’/g, "'"));
}

export type LanguageGuess = { code: string; confidence: number; words: number };

function rank(scores: Map<string, number>, candidates: readonly string[] | undefined, count: number): LanguageGuess | null {
  const all = [...scores.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  if (!all.length || all[0][1] < 1) return null;
  let pool = all;
  if (candidates) {
    pool = all.filter(([code]) => candidates.includes(code));
    if (!pool.length) return null;
    // A language outside the person's own that fits clearly better means the
    // text is simply not in one of theirs: say nothing rather than guess.
    if (all[0][0] !== pool[0][0] && all[0][1] - pool[0][1] > 1) return null;
    if (pool[0][1] < 1) return null;
  }
  const best = pool[0][1];
  const second = Math.max(0, pool[1]?.[1] ?? 0);
  const confidence = Math.min(1, (best - second) / Math.max(2, best));
  if (confidence <= 0) return null;
  return { code: pool[0][0], confidence, words: count };
}

/**
 * Which language a piece of TEXT is written in, or null when it cannot be
 * told (too short, mixed, or not one of the candidates). `candidates` are
 * base language codes; give the person's own languages and short texts
 * become decidable. Runs anywhere: no network, no browser API.
 */
export function identifyLanguage(text: string, candidates?: readonly string[]): LanguageGuess | null {
  const clean = plainForLanguage(text);
  const counts: Record<string, number> = {};
  let letters = 0;
  for (const ch of clean) {
    for (const [name, re] of SCRIPTS) {
      if (re.test(ch)) {
        counts[name] = (counts[name] ?? 0) + 1;
        letters++;
        break;
      }
    }
  }
  if (letters < 2) return null;
  const allow = (code: string) => !candidates || candidates.includes(code);
  const share = (n: number) => n / letters;
  const tokens = words(clean);

  const cjk = (counts.han ?? 0) + (counts.kana ?? 0);
  if (share(cjk) >= 0.5) {
    const code = (counts.kana ?? 0) > 0 ? "ja" : "zh";
    return allow(code) ? { code, confidence: 0.95, words: Math.max(1, Math.round(cjk / 2)) } : null;
  }
  for (const [script, code] of Object.entries(ONE_SCRIPT)) {
    if (share(counts[script] ?? 0) >= 0.5) return allow(code) ? { code, confidence: 0.95, words: Math.max(1, tokens.length) } : null;
  }

  const scores = new Map<string, number>();
  const bump = (code: string, by: number) => scores.set(code, (scores.get(code) ?? 0) + by);

  const grouped = share(counts.cyrillic ?? 0) >= 0.5 ? CYRILLIC : share(counts.arabic ?? 0) >= 0.5 ? ARABIC : share(counts.devanagari ?? 0) >= 0.5 ? DEVANAGARI : null;
  if (grouped) {
    for (const p of grouped) bump(p.code, 0.5); // the script alone is a hint for every language that uses it
    for (const t of tokens) for (const p of grouped) if (p.words.has(t)) bump(p.code, t.length === 1 ? 0.4 : 1);
    for (const ch of clean.toLowerCase()) {
      for (const p of grouped) {
        if (p.own.includes(ch)) {
          bump(p.code, 0.8);
          for (const other of grouped) if (other !== p && !other.own.includes(ch)) bump(other.code, -0.5);
        }
      }
    }
    // One language of this script among the candidates, and nothing argues for another: that one.
    const mine = candidates ? grouped.filter((p) => candidates.includes(p.code)) : [];
    if (candidates && mine.length === 1) {
      const top = [...scores.entries()].sort((a, b) => b[1] - a[1])[0];
      if (top[0] === mine[0].code || top[1] - (scores.get(mine[0].code) ?? 0) <= 1) {
        return { code: mine[0].code, confidence: 0.8, words: Math.max(1, tokens.length) };
      }
      return null;
    }
    return rank(scores, candidates, tokens.length);
  }

  if (share(counts.latin ?? 0) < 0.5) return null;
  for (const t of tokens) {
    for (const p of LATIN) {
      if (p.words.has(t)) bump(p.code, t.length === 1 ? 0.35 : 1);
      else if (p.bare.has(t)) bump(p.code, 0.6);
    }
  }
  for (const ch of clean.toLowerCase()) {
    if (ch <= "\u007f" || !/\p{L}/u.test(ch)) continue;
    for (const p of LATIN) bump(p.code, p.alphabet.includes(ch) ? 0.6 : -1);
  }
  return rank(scores, candidates, tokens.length);
}

/**
 * The language a run of chat messages is mostly written in, among the
 * candidates. Each message votes with its length (capped), and one language
 * must carry a clear majority (seven tenths); otherwise null.
 */
export function majorityLanguage(texts: readonly string[], candidates: readonly string[]): { code: string; share: number } | null {
  const tally = new Map<string, number>();
  let total = 0;
  for (const text of texts.slice(0, 12)) {
    const guess = identifyLanguage(text, candidates);
    if (!guess || guess.confidence < 0.3) continue;
    const weight = Math.min(30, Math.max(1, guess.words));
    tally.set(guess.code, (tally.get(guess.code) ?? 0) + weight);
    total += weight;
  }
  if (total < 3) return null;
  const [code, votes] = [...tally.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
  const share = votes / total;
  return share >= 0.7 ? { code, share } : null;
}

/**
 * Whether a message is worth offering a translation for: it is clearly in
 * some language, long enough to be sure, and that language is not one of
 * the reader's own. Runs on the device and costs nothing, so it can be
 * asked of every message; the translation itself only happens on a tap.
 */
export function offersTranslation(text: string, myCodes: readonly string[]): boolean {
  const guess = identifyLanguage(text);
  return !!guess && guess.words >= 3 && guess.confidence >= 0.5 && !myCodes.includes(guess.code);
}

/* ── Which language to listen in ──────────────────────────────────────── */

export type LangReason = "fixed" | "chat-choice" | "draft" | "my-messages" | "chat-messages" | "app" | "device";

export type LangChoice = { tag: string; reason: LangReason };

export type LangContext = {
  /** The stored preference: "auto" or a locale. */
  pref: string;
  /** The languages to choose between (see resolveMyLangs). Never empty in practice. */
  myLangs: readonly string[];
  /** The language picked by hand in this chat last time, if any. */
  chatChoice?: string | null;
  /** What is already typed in the message box. */
  draft?: string;
  /** The person's own recent messages in this chat, newest first. */
  mine?: readonly string[];
  /** Other people's recent messages in this chat, newest first. */
  theirs?: readonly string[];
  /** The app's interface language code. */
  appLang?: string | null;
};

/** First of the person's languages that speaks this base language. */
function tagFor(code: string, myLangs: readonly string[]): string | null {
  return myLangs.find((t) => speechCode(t) === code) ?? null;
}

/** A locale for a base language: the person's own for it when they have one, else the catalogue's first, else null. */
export function speechTagForCode(code: string, myLangs: readonly string[] = []): string | null {
  return tagFor(code, myLangs) ?? SPEECH_LANGS.find((l) => l.code === code)?.tag ?? null;
}

/**
 * Decide the listening language. A fixed preference always wins. On Auto
 * the order is: the language chosen by hand in this chat, the language of
 * the text already in the box, the language the person writes in here, the
 * language the others write in here, the app language, the first of their
 * languages. The reason comes back with the choice so the UI can say why.
 */
export function chooseSpeechLang(ctx: LangContext): LangChoice {
  const fixed = ctx.pref !== "auto" ? speechLangByTag(ctx.pref) : null;
  if (fixed) return { tag: fixed.tag, reason: "fixed" };
  const mine = ctx.myLangs.filter((t) => isSpeechTag(t));
  const langs = mine.length ? mine : ["en-US"];
  const pinned = speechLangByTag(ctx.chatChoice ?? null);
  if (pinned) return { tag: pinned.tag, reason: "chat-choice" };
  const codes = speechCodes(langs);

  const draft = ctx.draft ?? "";
  if (draft.trim()) {
    const guess = identifyLanguage(draft, codes);
    if (guess && guess.words >= 2 && guess.confidence >= 0.4) {
      const tag = tagFor(guess.code, langs);
      if (tag) return { tag, reason: "draft" };
    }
  }
  const own = majorityLanguage(ctx.mine ?? [], codes);
  if (own) {
    const tag = tagFor(own.code, langs);
    if (tag) return { tag, reason: "my-messages" };
  }
  const others = majorityLanguage(ctx.theirs ?? [], codes);
  if (others) {
    const tag = tagFor(others.code, langs);
    if (tag) return { tag, reason: "chat-messages" };
  }
  const app = ctx.appLang ? tagFor(parts(ctx.appLang).lang, langs) : null;
  if (app) return { tag: app, reason: "app" };
  return { tag: langs[0], reason: "device" };
}

/** One line for the listening popover: why this language. */
export function langReasonText(reason: LangReason, name: string): string {
  switch (reason) {
    case "fixed":
      return `Always ${name}, as set in Settings.`;
    case "chat-choice":
      return `${name}, because you chose it in this chat.`;
    case "draft":
      return `${name}, to match what you have typed.`;
    case "my-messages":
      return `${name}, because you write ${name} in this chat.`;
    case "chat-messages":
      return `${name}, because this chat is in ${name}.`;
    case "app":
      return `${name}, your Nexus language.`;
    default:
      return `${name}, your device language.`;
  }
}

/* ── Per-chat memory (a plain map the caller stores) ──────────────────── */

export const CHAT_MEMORY_MAX = 200;

/** Remember a value for a chat; the oldest entries fall off past the cap. `null` forgets. */
export function chatMemoryPut(map: Record<string, string>, chatId: string, value: string | null, cap = CHAT_MEMORY_MAX): Record<string, string> {
  const next: Record<string, string> = {};
  for (const [k, v] of Object.entries(map ?? {})) if (k !== chatId && typeof v === "string") next[k] = v;
  if (value) next[chatId] = value;
  const keys = Object.keys(next);
  for (const k of keys.slice(0, Math.max(0, keys.length - cap))) delete next[k];
  return next;
}
