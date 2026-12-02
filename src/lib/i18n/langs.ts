// Languages the app can be switched to. English and Hungarian are written by hand; every other one is translated by AI on demand.
export type Lang = { code: string; name: string; en: string; rtl?: boolean };
export const BUILTIN = ["en", "hu"];
export const LANGS: Lang[] = [
  { code: "en", name: "English", en: "English" },
  { code: "hu", name: "Magyar", en: "Hungarian" },
  { code: "de", name: "Deutsch", en: "German" },
  { code: "fr", name: "Français", en: "French" },
  { code: "es", name: "Español", en: "Spanish" },
  { code: "it", name: "Italiano", en: "Italian" },
  { code: "pt", name: "Português", en: "Portuguese" },
  { code: "pt-BR", name: "Português (Brasil)", en: "Brazilian Portuguese" },
  { code: "ca", name: "Català", en: "Catalan" },
  { code: "eu", name: "Euskara", en: "Basque" },
  { code: "gl", name: "Galego", en: "Galician" },
  { code: "ga", name: "Gaeilge", en: "Irish" },
  { code: "is", name: "Íslenska", en: "Icelandic" },
  { code: "et", name: "Eesti", en: "Estonian" },
  { code: "lv", name: "Latviešu", en: "Latvian" },
  { code: "lt", name: "Lietuvių", en: "Lithuanian" },
  { code: "sq", name: "Shqip", en: "Albanian" },
  { code: "mk", name: "Македонски", en: "Macedonian" },
  { code: "ka", name: "ქართული", en: "Georgian" },
  { code: "hy", name: "Հայերեն", en: "Armenian" },
  { code: "az", name: "Azərbaycan", en: "Azerbaijani" },
  { code: "kk", name: "Қазақша", en: "Kazakh" },
  { code: "mn", name: "Монгол", en: "Mongolian" },
  { code: "ne", name: "नेपाली", en: "Nepali" },
  { code: "ta", name: "தமிழ்", en: "Tamil" },
  { code: "te", name: "తెలుగు", en: "Telugu" },
  { code: "ml", name: "മലയാളം", en: "Malayalam" },
  { code: "kn", name: "ಕನ್ನಡ", en: "Kannada" },
  { code: "si", name: "සිංහල", en: "Sinhala" },
  { code: "km", name: "ខ្មែរ", en: "Khmer" },
  { code: "my", name: "မြန်မာ", en: "Burmese" },
  { code: "am", name: "አማርኛ", en: "Amharic" },
  { code: "ha", name: "Hausa", en: "Hausa" },
  { code: "yo", name: "Yorùbá", en: "Yoruba" },
  { code: "zu", name: "isiZulu", en: "Zulu" },
  { code: "nl", name: "Nederlands", en: "Dutch" },
  { code: "pl", name: "Polski", en: "Polish" },
  { code: "cs", name: "Čeština", en: "Czech" },
  { code: "sk", name: "Slovenčina", en: "Slovak" },
  { code: "ro", name: "Română", en: "Romanian" },
  { code: "bg", name: "Български", en: "Bulgarian" },
  { code: "hr", name: "Hrvatski", en: "Croatian" },
  { code: "sr", name: "Srpski", en: "Serbian" },
  { code: "sl", name: "Slovenščina", en: "Slovenian" },
  { code: "uk", name: "Українська", en: "Ukrainian" },
  { code: "ru", name: "Русский", en: "Russian" },
  { code: "el", name: "Ελληνικά", en: "Greek" },
  { code: "tr", name: "Türkçe", en: "Turkish" },
  { code: "sv", name: "Svenska", en: "Swedish" },
  { code: "da", name: "Dansk", en: "Danish" },
  { code: "no", name: "Norsk", en: "Norwegian" },
  { code: "fi", name: "Suomi", en: "Finnish" },
  { code: "ar", name: "العربية", en: "Arabic", rtl: true },
  { code: "he", name: "עברית", en: "Hebrew", rtl: true },
  { code: "fa", name: "فارسی", en: "Persian", rtl: true },
  { code: "hi", name: "हिन्दी", en: "Hindi" },
  { code: "bn", name: "বাংলা", en: "Bengali" },
  { code: "ur", name: "اردو", en: "Urdu", rtl: true },
  { code: "th", name: "ไทย", en: "Thai" },
  { code: "vi", name: "Tiếng Việt", en: "Vietnamese" },
  { code: "id", name: "Bahasa Indonesia", en: "Indonesian" },
  { code: "ms", name: "Bahasa Melayu", en: "Malay" },
  { code: "tl", name: "Filipino", en: "Filipino" },
  { code: "zh", name: "中文 (简体)", en: "Chinese (Simplified)" },
  { code: "zh-TW", name: "中文 (繁體)", en: "Chinese (Traditional)" },
  { code: "ja", name: "日本語", en: "Japanese" },
  { code: "ko", name: "한국어", en: "Korean" },
  { code: "sw", name: "Kiswahili", en: "Swahili" },
  { code: "af", name: "Afrikaans", en: "Afrikaans" },
];
export const langByCode = (c: string | null | undefined): Lang | undefined => LANGS.find((l) => l.code === c);
export const isLang = (c: unknown): c is string => typeof c === "string" && LANGS.some((l) => l.code === c);
/** Best match for a browser language such as "hu-HU" or "pt-BR". */
export function guessLang(tags: readonly string[]): string {
  for (const tag of tags) {
    const t = tag.toLowerCase();
    if (t === "zh-tw" || t === "zh-hk") return "zh-TW";
    if (t === "pt-br") return "pt-BR";
    const base = t.split("-")[0];
    const hit = LANGS.find((l) => l.code.toLowerCase() === base);
    if (hit) return hit.code;
  }
  return "en";
}
