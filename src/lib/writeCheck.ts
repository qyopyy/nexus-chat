/**
 * Nexus Write (1.88.0) — the on-device writing engine.
 *
 * Honest scope: everything in this file runs locally and deterministically.
 * It catches the mechanical layer of writing — common misspellings, double
 * words, capitalization, a/an agreement, punctuation spacing, repeated
 * punctuation, missing end punctuation and over-long sentences — and it
 * computes readability / tone from the text itself. It is NOT a full
 * grammar parser and never pretends to be: deeper rewrites go through the
 * server AI route (/api/write, the app's existing Anthropic plumbing) and
 * the UI says plainly when that is unavailable.
 */

export type WriteIssueKind = "spelling" | "grammar" | "punctuation" | "capitalization" | "clarity" | "style";

export type WriteIssue = {
  id: string;
  start: number;
  end: number;
  kind: WriteIssueKind;
  /** short label, e.g. "Possible spelling mistake" */
  title: string;
  /** one-line explanation shown to the user */
  message: string;
  /** replacement text for [start, end), or null when there is no safe auto-fix */
  suggestion: string | null;
  /** the exact slice of the original text this issue points at */
  original: string;
};

/* ── dictionaries ─────────────────────────────────────────────────────── */

/** Common misspellings → correction (lowercase keys; case is restored on apply). */
export const MISSPELLINGS: Record<string, string> = {
  teh: "the", hte: "the", thier: "their", recieve: "receive", recieved: "received", recieving: "receiving",
  seperate: "separate", seperated: "separated", occured: "occurred", occuring: "occurring", untill: "until",
  wich: "which", adress: "address", adressed: "addressed", enviroment: "environment", goverment: "government",
  neccessary: "necessary", unneccessary: "unnecessary", accomodate: "accommodate", comming: "coming",
  writting: "writing", writen: "written", langauge: "language", grammer: "grammar", spellling: "spelling",
  definately: "definitely", independant: "independent", existance: "existence", experiance: "experience",
  knowlege: "knowledge", libary: "library", publich: "public", tomorow: "tomorrow", tommorow: "tomorrow",
  yestarday: "yesterday", freind: "friend", freinds: "friends", beleive: "believe", beleived: "believed",
  acheive: "achieve", acheived: "achieved", calender: "calendar", cemetary: "cemetery", collegue: "colleague",
  collegues: "colleagues", commited: "committed", committe: "committee", completly: "completely",
  concious: "conscious", dissapear: "disappear", dissapeared: "disappeared", embarass: "embarrass",
  embarassed: "embarrassed", equiptment: "equipment", finaly: "finally", foriegn: "foreign",
  foward: "forward", gaurd: "guard", happend: "happened", happyness: "happiness", immediatly: "immediately",
  intresting: "interesting", jewelery: "jewellery", liason: "liaison", lonley: "lonely", loseing: "losing",
  maintanance: "maintenance", managment: "management", mesage: "message", messsage: "message",
  millenium: "millennium", miniscule: "minuscule", mispell: "misspell", mispelled: "misspelled",
  noticable: "noticeable", ocasional: "occasional", ocasionally: "occasionally", omision: "omission",
  opinionn: "opinion", oportunity: "opportunity", paralel: "parallel", pavillion: "pavilion",
  peice: "piece", peices: "pieces", posession: "possession", prefered: "preferred", pronouced: "pronounced",
  propoganda: "propaganda", publically: "publicly", questionaire: "questionnaire", readible: "readable",
  realy: "really", refering: "referring", rember: "remember", remeber: "remember", repitition: "repetition",
  restaraunt: "restaurant", resturant: "restaurant", rythm: "rhythm", saftey: "safety", seige: "siege",
  sence: "sense", similer: "similar", sincerly: "sincerely", speach: "speech", succesful: "successful",
  succesfully: "successfully", sucess: "success", supercede: "supersede", suprise: "surprise",
  supprised: "surprised", tatoo: "tattoo", tendancy: "tendency", therefor: "therefore", threshhold: "threshold",
  tounge: "tongue", truely: "truly", vaccum: "vacuum", vegeterian: "vegetarian", vigilence: "vigilance",
  wierd: "weird", withing: "within", wensday: "wednesday", tuseday: "tuesday", thirsday: "thursday",
  saterday: "saturday", febuary: "february", januray: "january", agust: "august", otober: "october",
  novemeber: "november", decemeber: "december", alot: "a lot", eachother: "each other", aswell: "as well",
  inspite: "in spite", incase: "in case", atleast: "at least", infact: "in fact", ofcourse: "of course",
  thankyou: "thank you", goodmorning: "good morning", workdayy: "workday", bussiness: "business",
  buisness: "business", bussines: "business", emial: "email", eamil: "email", metting: "meeting",
  meetting: "meeting", shedule: "schedule", schedual: "schedule", deadling: "deadline", dedline: "deadline",
  attatched: "attached", attachement: "attachment", documnet: "document", docuemnt: "document",
  signiture: "signature", kindely: "kindly", reguards: "regards", regars: "regards", appologize: "apologize",
  appologies: "apologies", sincerley: "sincerely", proffesional: "professional", proffessional: "professional",
  managger: "manager", directer: "director", colleguee: "colleague", asistant: "assistant", assistent: "assistant",
  confim: "confirm", confrim: "confirm", confrm: "confirm", reshedule: "reschedule", cancle: "cancel",
  cancled: "cancelled", postpond: "postpone", postphoned: "postponed", folow: "follow", folowing: "following",
  regading: "regarding", regadingg: "regarding", avialable: "available", availible: "available",
  unavailible: "unavailable", feedbak: "feedback", feedbck: "feedback", updae: "update", updte: "update",
  projec: "project", porject: "project", buget: "budget", budjet: "budget", invioce: "invoice",
  paymnet: "payment", payement: "payment", conract: "contract", contrct: "contract", aggreement: "agreement",
  agreemnet: "agreement", proprosal: "proposal", propsal: "proposal", presenation: "presentation",
  presantation: "presentation", sumary: "summary", summery: "summary", anaylsis: "analysis",
  stratagy: "strategy", stategy: "strategy", marketting: "marketing", advertisment: "advertisement",
  custumer: "customer", custmer: "customer", cllient: "client", patner: "partner", partenership: "partnership",
  verry: "very", jsut: "just", olny: "only", taht: "that", tihs: "this", wiht: "with", adn: "and",
  hvae: "have", saif: "said", siad: "said", liek: "like", tiem: "time", wrok: "work", wroking: "working",
  tehme: "theme", peopel: "people", poeple: "people", thnig: "thing", thigns: "things", mroe: "more",
  omre: "more", annd: "and", yuo: "you", yuor: "your", yoru: "your",
  hwo: "how", waht: "what", wehn: "when", wehre: "where", whitch: "which", thsi: "this",
  thoose: "those", tehse: "these", thierf: "their", oen: "one", thre: "three",
  giong: "going", gonig: "going", geting: "getting", lookig: "looking",
  askig: "asking", takig: "taking", makig: "making", tryig: "trying", usig: "using",
  becuse: "because", becuase: "because", becase: "because", cuase: "cause", agian: "again",
  aganist: "against", betwen: "between", betweeen: "between", diffrent: "different", diffrence: "difference",
  eveyr: "every", eveyrone: "everyone", eveything: "everything", frist: "first", fisrt: "first",
  secound: "second", secnod: "second", thrid: "third", fouth: "fourth", fifith: "fifth",
  lastest: "latest", greates: "greatest", bigest: "biggest", smalles: "smallest", quickley: "quickly",
  slowley: "slowly", carefull: "careful", carefule: "careful", beautifull: "beautiful", wonderfull: "wonderful",
  powerfull: "powerful", helpfull: "helpful", thankfull: "thankful", gratefull: "grateful",
  awsome: "awesome", awsomee: "awesome", amasing: "amazing", amaizing: "amazing", exelent: "excellent",
  excelent: "excellent", perfct: "perfect", perfact: "perfect", briliant: "brilliant", brillant: "brilliant",
  fantastik: "fantastic", wonderfullly: "wonderfully", finised: "finished", finnished: "finished",
  startted: "started", stoped: "stopped", droped: "dropped", planed: "planned", preferance: "preference",
  referance: "reference", experianced: "experienced", organisaion: "organisation", orginization: "organization", companny: "company",
  comapny: "company", companys: "companies", adresss: "address", adresses: "addresses",
  harrasment: "harassment", harasment: "harassment", independantly: "independently",
  assistence: "assistance", attendence: "attendance", appearence: "appearance", performence: "performance",
  importence: "importance", conferance: "conference", refernce: "reference", sentance: "sentence",
  exampel: "example", examle: "example", modle: "model", levle: "level", artical: "article",
  articals: "articles", vehical: "vehicle", vehicals: "vehicles", offical: "official", offically: "officially",
  especialy: "especially", especialley: "especially", usualy: "usually", usualley: "usually",
  actualy: "actually", actualley: "actually", basicaly: "basically", basicalley: "basically",
  finalley: "finally", totaly: "totally", totalley: "totally", completley: "completely",
  absolutley: "absolutely", absolutly: "absolutely", defenitely: "definitely", definatley: "definitely",
  immediatley: "immediately", reciently: "recently", recentley: "recently", curently: "currently",
  curentley: "currently", curency: "currency", currancy: "currency", effeciency: "efficiency",
  effecient: "efficient", suffecient: "sufficient", suffeciency: "sufficiency", agancy: "agency",
  emergancy: "emergency", urgancy: "urgency", frequancy: "frequency", consistancy: "consistency",
  tendancyy: "tendency", vacany: "vacancy", pregnany: "pregnancy", privay: "privacy",
  accuray: "accuracy", literay: "literacy", intimay: "intimacy",
};

/** Fixed phrase-level corrections (grammar confusions with one safe fix). */
const PHRASE_FIXES: { re: RegExp; to: string; message: string }[] = [
  { re: /\bshould of\b/gi, to: "should have", message: "“should of” is a common mix-up — the correct form is “should have”." },
  { re: /\bcould of\b/gi, to: "could have", message: "“could of” is a common mix-up — the correct form is “could have”." },
  { re: /\bwould of\b/gi, to: "would have", message: "“would of” is a common mix-up — the correct form is “would have”." },
  { re: /\bmust of\b/gi, to: "must have", message: "“must of” is a common mix-up — the correct form is “must have”." },
  { re: /\bmight of\b/gi, to: "might have", message: "“might of” is a common mix-up — the correct form is “might have”." },
  { re: /\bsuppose to\b/gi, to: "supposed to", message: "The fixed phrase is “supposed to”, with a d." },
  { re: /\buse to\b/gi, to: "used to", message: "The fixed phrase is “used to”, with a d." },
  { re: /\bone in the same\b/gi, to: "one and the same", message: "The idiom is “one and the same”." },
  { re: /\bfor all intensive purposes\b/gi, to: "for all intents and purposes", message: "The idiom is “for all intents and purposes”." },
  { re: /\bmore then\b/gi, to: "more than", message: "Comparisons use “than”; “then” is about time." },
  { re: /\bbetter then\b/gi, to: "better than", message: "Comparisons use “than”; “then” is about time." },
  { re: /\bless then\b/gi, to: "less than", message: "Comparisons use “than”; “then” is about time." },
  { re: /\brather then\b/gi, to: "rather than", message: "Comparisons use “than”; “then” is about time." },
  { re: /\bother then\b/gi, to: "other than", message: "Comparisons use “than”; “then” is about time." },
  { re: /\bapart of\b/gi, to: "a part of", message: "“A part of” (two words) means a piece of something; “apart” means separated." },
];

const WEEKDAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const ABBREV = new Set(["e.g", "i.e", "etc", "mr", "mrs", "ms", "dr", "st", "vs", "jr", "sr", "prof", "approx", "dept", "fig", "no", "vol", "pp", "ed", "al"]);
const A_EXCEPTIONS = new Set(["university", "unicorn", "unique", "unit", "united", "one", "once", "european", "user", "useful", "usual", "utility", "u-turn"]);
const AN_EXCEPTIONS = new Set(["hour", "honest", "honestly", "honor", "honour", "heir", "herb"]);

/** Restore the original token's casing onto a lowercase correction. */
function matchCase(original: string, fix: string): string {
  if (original.length > 1 && original === original.toUpperCase() && /[A-Z]/.test(original)) return fix.toUpperCase();
  if (original[0] === original[0]?.toUpperCase()) return fix.charAt(0).toUpperCase() + fix.slice(1);
  return fix;
}

type Raw = Omit<WriteIssue, "id" | "original">;

/* ── the checker ──────────────────────────────────────────────────────── */

export function checkText(text: string): WriteIssue[] {
  const raw: Raw[] = [];
  if (!text) return [];

  // Phrase-level grammar fixes (on the raw text, offsets included).
  for (const p of PHRASE_FIXES) {
    p.re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = p.re.exec(text))) {
      raw.push({ start: m.index, end: m.index + m[0].length, kind: "grammar", title: "Grammar fix", message: p.message, suggestion: matchCase(m[0], p.to) });
      if (m[0].length === 0) p.re.lastIndex++;
    }
  }

  // Word-level checks.
  const wordRe = /[A-Za-z][A-Za-z'-]*/g;
  const words: { w: string; start: number; end: number }[] = [];
  let wm: RegExpExecArray | null;
  while ((wm = wordRe.exec(text))) words.push({ w: wm[0], start: wm.index, end: wm.index + wm[0].length });

  for (let i = 0; i < words.length; i++) {
    const { w, start, end } = words[i];
    const lower = w.toLowerCase();

    // Spelling (dictionary of common misspellings).
    const fix = MISSPELLINGS[lower];
    if (fix && fix !== lower) {
      raw.push({ start, end, kind: "spelling", title: "Possible spelling mistake", message: `“${w}” looks like a misspelling of “${matchCase(w, fix)}”.`, suggestion: matchCase(w, fix) });
      continue;
    }

    // Standalone "i" and its contractions.
    if (w === "i") {
      raw.push({ start, end, kind: "capitalization", title: "Capitalize “I”", message: "The pronoun “I” is always written with a capital letter.", suggestion: "I" });
    } else if (/^i'(m|ll|ve|d)$/i.test(w) && w[0] === "i") {
      raw.push({ start, end, kind: "capitalization", title: "Capitalize “I”", message: "Contractions of “I” keep the capital letter.", suggestion: "I" + w.slice(1) });
    }

    // Weekdays / months written lowercase.
    if ((WEEKDAYS.includes(lower) || MONTHS.includes(lower)) && w === lower) {
      raw.push({ start, end, kind: "capitalization", title: "Capitalize the name", message: `“${w}” is a proper name — days and months start with a capital letter.`, suggestion: w.charAt(0).toUpperCase() + w.slice(1) });
    }

    // Double word ("the the").
    if (i > 0 && words[i - 1].w.toLowerCase() === lower) {
      const prev = words[i - 1];
      const between = text.slice(prev.end, start);
      if (/^\s+$/.test(between)) {
        raw.push({ start: prev.start, end, kind: "grammar", title: "Repeated word", message: `“${prev.w}” is written twice in a row.`, suggestion: prev.w });
      }
    }

    // a / an agreement with the following word.
    if ((lower === "a" || lower === "an") && i + 1 < words.length) {
      const next = words[i + 1];
      const nLower = next.w.toLowerCase();
      const startsVowelSound = /^[aeiou]/.test(nLower) || AN_EXCEPTIONS.has(nLower);
      const vowelButA = A_EXCEPTIONS.has(nLower);
      if (lower === "a" && startsVowelSound && !vowelButA) {
        raw.push({ start, end, kind: "grammar", title: "Use “an”", message: `Use “an” before “${next.w}” because it starts with a vowel sound.`, suggestion: w === "A" ? "An" : "an" });
      } else if (lower === "an" && !startsVowelSound) {
        raw.push({ start, end, kind: "grammar", title: "Use “a”", message: `Use “a” before “${next.w}” because it starts with a consonant sound.`, suggestion: w === "An" ? "A" : "a" });
      }
    }
  }

  // Sentence-start capitalization (start of text / after . ! ?).
  const sentRe = /(^|[.!?]\s+|\n\s*)([a-z])/g;
  let sm: RegExpExecArray | null;
  while ((sm = sentRe.exec(text))) {
    const letterAt = sm.index + sm[1].length;
    // Skip abbreviation traps like "e.g. the" — the token before the period.
    const before = text.slice(0, sm.index + sm[1].indexOf(".")).trimEnd();
    const prevWord = before.match(/([A-Za-z]+(?:\.[A-Za-z]+)*)$/)?.[1]?.toLowerCase();
    if (sm[1].includes(".") && prevWord && ABBREV.has(prevWord)) continue;
    raw.push({ start: letterAt, end: letterAt + 1, kind: "capitalization", title: "Capitalize the sentence", message: "Sentences start with a capital letter.", suggestion: sm[2].toUpperCase() });
  }

  // Space before punctuation: "word ," → "word," — and when a letter follows
  // immediately ("word ,next"), the fix adds the missing space after, too,
  // so one apply lands the fully corrected punctuation.
  const spacePunct = /[ \t]+([,.!?;:])/g;
  let pm: RegExpExecArray | null;
  while ((pm = spacePunct.exec(text))) {
    const after = text[pm.index + pm[0].length] ?? "";
    const suggestion = /[A-Za-z]/.test(after) ? pm[1] + " " : pm[1];
    raw.push({ start: pm.index, end: pm.index + pm[0].length, kind: "punctuation", title: "Space before punctuation", message: "There is no space before punctuation marks.", suggestion });
  }

  // Missing space after punctuation: "end.Start" → "end. Start" (letters only,
  // and never inside URLs, emails or decimals).
  const nospace = /([A-Za-z])([.!?;:,])([A-Za-z])/g;
  let nm: RegExpExecArray | null;
  while ((nm = nospace.exec(text))) {
    const around = text.slice(Math.max(0, nm.index - 24), nm.index + nm[0].length + 24);
    if (around.includes("://") || around.includes("@") || around.includes("www.")) continue;
    // Abbreviation chains ("e.g", "U.S.A") start with a lone letter after a space/dot.
    const charBefore = nm.index > 0 ? text[nm.index - 1] : " ";
    if (charBefore === " " || charBefore === "." || charBefore === "\n") continue;
    if (nm[2] === "." && /^\d/.test(text.slice(nm.index + nm[0].length))) continue;
    raw.push({ start: nm.index + 1, end: nm.index + 2, kind: "punctuation", title: "Missing space", message: "Add a space after punctuation.", suggestion: nm[2] + " " });
  }

  // Double spaces (not at a line start, not indentation).
  const dbl = /(\S)( {2,})(?=\S)/g;
  let dm: RegExpExecArray | null;
  while ((dm = dbl.exec(text))) {
    const start = dm.index + dm[1].length;
    raw.push({ start, end: start + dm[2].length, kind: "punctuation", title: "Extra spaces", message: "Two or more spaces in a row — one is enough.", suggestion: " " });
  }

  // Repeated punctuation: "!!", "??", ".." (but keep "..." and "?!").
  const rep = /([!?])\1+|\.\.(?!\.)/g;
  let rm: RegExpExecArray | null;
  while ((rm = rep.exec(text))) {
    raw.push({ start: rm.index, end: rm.index + rm[0].length, kind: "style", title: "Repeated punctuation", message: `One “${rm[0][0]}” is enough in professional writing.`, suggestion: rm[0][0] });
  }

  // Long sentences — clarity note, no auto-fix.
  for (const s of splitSentences(text)) {
    const count = countWords(s.text);
    if (count > 28) {
      raw.push({ start: s.start, end: s.end, kind: "clarity", title: "Long sentence", message: `This sentence has ${count} words. Splitting it in two usually makes it clearer.`, suggestion: null });
    }
  }

  // Missing ending punctuation (only for real prose, not one-word fragments,
  // and not when the last line is a short sign-off like a name).
  const trimmed = text.trimEnd();
  const lastLine = trimmed.split("\n").pop() ?? "";
  if (trimmed.length > 0 && countWords(trimmed) >= 3 && countWords(lastLine) > 3 && /[A-Za-z0-9)"']$/.test(trimmed) && !/[.!?…:;,]["')\]]?$/.test(trimmed)) {
    raw.push({ start: trimmed.length, end: trimmed.length, kind: "punctuation", title: "Ending punctuation", message: "The text doesn't end with punctuation — a full stop is the safe default.", suggestion: "." });
  }

  // Resolve overlaps among fixable issues (earliest + longest wins).
  // Advisory issues (no auto-fix, e.g. long sentences) are always kept —
  // they annotate a range instead of rewriting it.
  const sorted = raw.sort((a, b) => a.start - b.start || (b.end - b.start) - (a.end - a.start));
  const kept: Raw[] = [];
  let cursor = -1;
  for (const issue of sorted) {
    if (issue.suggestion !== null) {
      if (issue.start < cursor) continue;
      cursor = Math.max(cursor, issue.end);
    }
    kept.push(issue);
  }
  kept.sort((a, b) => a.start - b.start);
  return kept.map((issue, i) => ({ ...issue, id: `w${i}`, original: text.slice(issue.start, issue.end) }));
}

/** Apply one issue's fix to the text. Issues with no suggestion are returned unchanged. */
export function applyIssue(text: string, issue: WriteIssue): string {
  if (issue.suggestion === null) return text;
  return text.slice(0, issue.start) + issue.suggestion + text.slice(issue.end);
}

/** Apply every fixable issue, back to front so offsets stay valid; overlapping later fixes are skipped. */
export function applyAllIssues(text: string, issues: WriteIssue[]): string {
  const fixable = issues.filter((i) => i.suggestion !== null).sort((a, b) => b.start - a.start || b.end - a.end);
  let out = text;
  let minStart = Infinity;
  for (const issue of fixable) {
    if (issue.end > minStart) continue; // overlaps an already-applied fix
    out = out.slice(0, issue.start) + (issue.suggestion as string) + out.slice(issue.end);
    minStart = issue.start;
  }
  return out;
}

/* ── text metrics ─────────────────────────────────────────────────────── */

export function countWords(text: string): number {
  const m = text.match(/[A-Za-z0-9À-ÖØ-öø-ÿ']+/g);
  return m ? m.length : 0;
}

export function splitSentences(text: string): { text: string; start: number; end: number }[] {
  const out: { text: string; start: number; end: number }[] = [];
  const re = /[^.!?\n]+[.!?]*["')\]]*\s*/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const t = m[0];
    if (t.trim()) out.push({ text: t, start: m.index, end: m.index + t.length });
    if (t.length === 0) re.lastIndex++;
  }
  return out;
}

/** Rough English syllable estimate (vowel groups, silent-e rule). */
export function countSyllables(word: string): number {
  const w = word.toLowerCase().replace(/[^a-z]/g, "");
  if (!w) return 0;
  if (w.length <= 3) return 1;
  const groups = w.replace(/e$/, "").match(/[aeiouy]+/g);
  let n = groups ? groups.length : 1;
  if (/[^aeiouy]le$/.test(w)) n += 1; // "table", "little": the -le is its own syllable
  return Math.max(1, n);
}

const FORMAL_WORDS = ["therefore", "however", "furthermore", "moreover", "regarding", "sincerely", "subsequently", "nevertheless", "accordingly", "please be advised", "in accordance", "with regard", "i am writing", "do not hesitate", "at your convenience", "kind regards", "best regards"];
const CASUAL_WORDS = ["hey", "yeah", "yep", "gonna", "wanna", "gotta", "stuff", "guys", "cool", "awesome", "amazing", "lol", "btw", "asap", "thanks a lot", "cheers", "no worries", "sounds good", "super", "really excited"];

export type ToneReadout = { label: string; signals: string[] };

export function analyzeTone(text: string): ToneReadout {
  const lower = ` ${text.toLowerCase()} `;
  const signals: string[] = [];
  const exclamations = (text.match(/!/g) ?? []).length;
  const questions = (text.match(/\?/g) ?? []).length;
  const contractions = (text.match(/\b[a-z]+'(t|re|ll|ve|d|m)\b/gi) ?? []).length;
  const emoji = (text.match(/\p{Extended_Pictographic}/gu) ?? []).length;
  const hasPhrase = (w: string) => new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(lower);
  const formalHits = FORMAL_WORDS.filter(hasPhrase);
  const casualHits = CASUAL_WORDS.filter(hasPhrase);
  if (exclamations > 0) signals.push(`${exclamations} exclamation mark${exclamations > 1 ? "s" : ""}`);
  if (questions > 0) signals.push(`${questions} question${questions > 1 ? "s" : ""}`);
  if (contractions > 0) signals.push(`contractions (${contractions})`);
  if (emoji > 0) signals.push(`${emoji} emoji`);
  if (formalHits.length) signals.push(`formal phrases: ${formalHits.slice(0, 3).join(", ")}`);
  if (casualHits.length) signals.push(`casual words: ${casualHits.slice(0, 3).join(", ")}`);
  const formalScore = formalHits.length * 2 - contractions * 0.5;
  const casualScore = casualHits.length * 2 + exclamations + emoji * 1.5 + contractions * 0.5;
  let label = "Neutral & balanced";
  if (formalScore >= 3 && formalScore >= casualScore) label = "Formal & professional";
  else if (casualScore >= 3 && casualScore > formalScore) label = "Friendly & casual";
  else if (formalScore > casualScore && formalScore > 0) label = "Mostly professional";
  else if (casualScore > formalScore && casualScore > 0) label = "Mostly friendly";
  if (!signals.length) signals.push("no strong tone signals");
  return { label, signals };
}

export type WriteStats = {
  words: number;
  characters: number;
  charactersNoSpaces: number;
  sentences: number;
  paragraphs: number;
  avgSentenceWords: number;
  readingSeconds: number;
  speakingSeconds: number;
  /** Flesch reading ease, 0–100 (higher = easier). */
  flesch: number;
  fleschLabel: string;
  /** Nexus clarity score 0–100 — heuristic, documented in the UI as an estimate. */
  clarity: number;
  tone: ToneReadout;
};

export function analyzeText(text: string): WriteStats {
  const words = countWords(text);
  const sentencesList = splitSentences(text);
  const sentences = Math.max(0, sentencesList.filter((s) => countWords(s.text) > 0).length);
  const paragraphs = text.trim() ? text.split(/\n\s*\n/).filter((p) => p.trim()).length : 0;
  const wordTokens = text.match(/[A-Za-z0-9À-ÖØ-öø-ÿ']+/g) ?? [];
  const syllables = wordTokens.reduce((sum, w) => sum + countSyllables(w), 0);
  const avgSentenceWords = sentences > 0 ? words / sentences : words;
  const fleschRaw = words > 0 && sentences > 0 ? 206.835 - 1.015 * (words / sentences) - 84.6 * (syllables / Math.max(1, words)) : 0;
  const flesch = Math.round(Math.min(100, Math.max(0, fleschRaw)));
  const longWordRatio = words > 0 ? wordTokens.filter((w) => w.length >= 7).length / words : 0;
  const clarity = Math.round(Math.min(100, Math.max(0, flesch * 0.7 + 30 - Math.max(0, avgSentenceWords - 18) * 1.2 - longWordRatio * 20)));
  return {
    words,
    characters: text.length,
    charactersNoSpaces: text.replace(/\s/g, "").length,
    sentences,
    paragraphs,
    avgSentenceWords: Math.round(avgSentenceWords * 10) / 10,
    readingSeconds: Math.round((words / 200) * 60),
    speakingSeconds: Math.round((words / 130) * 60),
    flesch,
    fleschLabel: flesch >= 80 ? "Very easy to read" : flesch >= 65 ? "Easy to read" : flesch >= 50 ? "Fairly readable" : flesch >= 35 ? "A bit dense" : "Hard to read",
    clarity,
    tone: analyzeTone(text),
  };
}

/* ── word diff (for the rewrite result view) ──────────────────────────── */

export type DiffPart = { type: "same" | "add" | "del"; text: string };

/** Small LCS word diff — good enough for message-length texts. */
export function diffWords(before: string, after: string): DiffPart[] {
  const a = before.split(/(\s+)/).filter((t) => t.length > 0);
  const b = after.split(/(\s+)/).filter((t) => t.length > 0);
  const n = a.length;
  const m = b.length;
  // Cap the DP table for very long texts; fall back to a plain replace view.
  if (n * m > 400_000) {
    return [
      ...(before ? [{ type: "del" as const, text: before }] : []),
      ...(after ? [{ type: "add" as const, text: after }] : []),
    ];
  }
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const parts: DiffPart[] = [];
  const push = (type: DiffPart["type"], text: string) => {
    const last = parts[parts.length - 1];
    if (last && last.type === type) last.text += text;
    else parts.push({ type, text });
  };
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) { push("same", a[i]); i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) { push("del", a[i]); i++; }
    else { push("add", b[j]); j++; }
  }
  while (i < n) { push("del", a[i]); i++; }
  while (j < m) { push("add", b[j]); j++; }
  return parts;
}

/* ── rewrite modes ────────────────────────────────────────────────────── */

export type RewriteModeId = "fix" | "professional" | "formal" | "friendly" | "casual" | "concise" | "confident" | "simplify";

export const REWRITE_MODES: { id: RewriteModeId; label: string; blurb: string; ai: boolean }[] = [
  { id: "fix", label: "Fix grammar only", blurb: "Corrects mistakes, keeps your words and meaning.", ai: false },
  { id: "professional", label: "Professional", blurb: "Polished and business-ready.", ai: true },
  { id: "formal", label: "Formal", blurb: "Proper, structured, no contractions.", ai: true },
  { id: "friendly", label: "Friendly", blurb: "Warm and approachable.", ai: true },
  { id: "casual", label: "Casual", blurb: "Relaxed, like a message to a friend.", ai: true },
  { id: "concise", label: "Concise", blurb: "Same meaning, fewer words.", ai: true },
  { id: "confident", label: "Confident", blurb: "Direct and assured, no hedging.", ai: true },
  { id: "simplify", label: "Simplify", blurb: "Plain, easy words anyone can follow.", ai: true },
];

export function isRewriteMode(v: unknown): v is RewriteModeId {
  return typeof v === "string" && REWRITE_MODES.some((m) => m.id === v);
}

/* ── device-local history ─────────────────────────────────────────────── */

export const WRITE_HISTORY_KEY = "nexus.write.history.v1";
export const WRITE_HISTORY_CAP = 20;

export type WriteHistoryEntry = { at: number; mode: string; result: string };

/** Parse a stored history blob defensively (used for the on-device history). */
export function loadWriteHistory(raw: string | null): WriteHistoryEntry[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((e): e is WriteHistoryEntry => !!e && typeof e === "object" && typeof (e as WriteHistoryEntry).result === "string" && typeof (e as WriteHistoryEntry).at === "number")
      .map((e) => ({ at: e.at, mode: typeof e.mode === "string" ? e.mode : "fix", result: e.result }))
      .slice(0, WRITE_HISTORY_CAP);
  } catch {
    return [];
  }
}

export function addWriteHistory(list: WriteHistoryEntry[], entry: WriteHistoryEntry): WriteHistoryEntry[] {
  if (!entry.result.trim()) return list;
  return [entry, ...list.filter((e) => e.result !== entry.result)].slice(0, WRITE_HISTORY_CAP);
}

/**
 * Daily word goal (1.95.0): words polished today, from the device-local
 * history (entries carry their own timestamps). `nowMs` is injected so
 * the day boundary is testable; the day starts at local midnight.
 */
export function dailyGoalProgress(list: WriteHistoryEntry[], goal: number, nowMs: number): { written: number; goal: number; pct: number; reached: boolean } {
  const d = new Date(nowMs);
  d.setHours(0, 0, 0, 0);
  const dayStart = d.getTime();
  const written = list.filter((e) => e.at >= dayStart && e.at <= nowMs).reduce((a, e) => a + countWords(e.result), 0);
  const g = Math.max(1, Math.floor(goal) || 1);
  return { written, goal: g, pct: Math.min(100, Math.round((written / g) * 100)), reached: written >= g };
}
