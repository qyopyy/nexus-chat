// Pure logic for the Power Desk "life" tools: password lab, text toolkit,
// world clock / meeting planner, and contrast & palette studio.
// No React, no app imports, no network — everything runs locally.

/* ------------------------------------------------------------------ */
/* 1. Password lab                                                     */
/* ------------------------------------------------------------------ */

export const CHARSETS = {
  lower: "abcdefghijklmnopqrstuvwxyz",
  upper: "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
  digits: "0123456789",
  symbols: "!@#$%^&*()-_=+[]{};:,.?/",
} as const;

export type CharsetName = keyof typeof CHARSETS;

/** Characters that are easy to confuse when read aloud or typed. */
export const AMBIGUOUS = "Il1O0o|`'\"";

const COMMON_PASSWORDS = [
  "password", "password1", "password123", "123456", "123456789", "12345678",
  "12345", "1234567", "123123", "111111", "1234567890", "qwerty", "qwerty123",
  "abc123", "football", "monkey", "letmein", "dragon", "master", "sunshine",
  "iloveyou", "princess", "welcome", "shadow", "superman", "michael", "ninja",
  "mustang", "charlie", "jordan", "taylor", "computer", "michelle", "jessica",
  "pepper", "1234", "zxcvbnm", "654321", "killer", "hunter", "charlie123",
  "aa123456", "donald", "freedom", "whatever", "qazwsx", "trustno1", "starwars",
  "cheese", "baseball", "soccer", "hockey", "batman", "login", "admin",
  "admin123", "passw0rd", "p@ssw0rd", "secret", "summer", "winter", "spring",
  "autumn", "budapest", "hungary", "magyar", "nexus", "nexus123", "martin",
  "liverpool", "arsenal", "chelsea", "madrid", "barcelona", "pokemon",
  "naruto", "lol123", "password1234", "changeme", "default", "guest",
];

export interface PasswordCheck {
  id: string;
  label: string;
  ok: boolean;
  hint: string;
}

export interface PasswordAssessment {
  length: number;
  classes: Record<CharsetName, boolean>;
  classCount: number;
  poolSize: number;
  /** Estimated effective entropy in bits (pool estimate minus penalties). */
  entropyBits: number;
  /** 0 = very weak … 4 = excellent. */
  score: 0 | 1 | 2 | 3 | 4;
  label: string;
  isCommon: boolean;
  hasRepeat: boolean;
  hasSequence: boolean;
  /** Ballpark only — see crackTimeLabel wording. */
  crackSeconds: number;
  crackTimeLabel: string;
  checks: PasswordCheck[];
  warnings: string[];
}

const KEYBOARD_ROWS = ["qwertyuiop", "asdfghjkl", "zxcvbnm", "0123456789"];

function hasSequenceRun(pw: string): boolean {
  const lower = pw.toLowerCase();
  // Ascending / descending runs in code-point order, e.g. abcd, 4321.
  let run = 1;
  let dir = 0;
  for (let i = 1; i < lower.length; i++) {
    const d = lower.charCodeAt(i) - lower.charCodeAt(i - 1);
    if (d === 1 || d === -1) {
      if (d === dir) run += 1;
      else { dir = d; run = 2; }
      if (run >= 4) return true;
    } else { dir = 0; run = 1; }
  }
  // Keyboard walks, e.g. qwerty, asdf, zxcv (either direction).
  for (const row of KEYBOARD_ROWS) {
    const rev = [...row].reverse().join("");
    for (let len = 4; len <= Math.min(6, lower.length); len++) {
      for (let i = 0; i + len <= lower.length; i++) {
        const slice = lower.slice(i, i + len);
        if (row.includes(slice) || rev.includes(slice)) return true;
      }
    }
  }
  return false;
}

function hasRepeatRun(pw: string): boolean {
  if (/(.)\1\1/.test(pw)) return true; // aaa, 111, !!!
  // A short chunk repeated back-to-back, e.g. abcabc, 121212.
  for (let size = 2; size <= 4; size++) {
    for (let i = 0; i + size * 2 <= pw.length; i++) {
      if (pw.slice(i, i + size) === pw.slice(i + size, i + size * 2)) return true;
    }
  }
  return false;
}

/** Human ballpark for a duration in seconds. */
export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds)) return "effectively forever";
  if (seconds < 1) return "under a second";
  if (seconds < 60) return `${Math.round(seconds)} seconds`;
  if (seconds < 3600) return `${Math.round(seconds / 60)} minutes`;
  if (seconds < 86400) return `${Math.round(seconds / 3600)} hours`;
  if (seconds < 86400 * 365) return `${Math.round(seconds / 86400)} days`;
  const years = seconds / (86400 * 365);
  if (years < 1000) return `${Math.round(years)} years`;
  if (years < 1e6) return `${Math.round(years / 1000)} thousand years`;
  if (years < 1e9) return `${Math.round(years / 1e6)} million years`;
  if (years < 1e12) return `${Math.round(years / 1e9)} billion years`;
  return "longer than the age of the universe";
}

export function assessPassword(pw: string): PasswordAssessment {
  const classes: Record<CharsetName, boolean> = {
    lower: /[a-z]/.test(pw),
    upper: /[A-Z]/.test(pw),
    digits: /[0-9]/.test(pw),
    symbols: /[^a-zA-Z0-9\s]/.test(pw),
  };
  const classCount = Object.values(classes).filter(Boolean).length;
  const poolSize =
    (classes.lower ? 26 : 0) + (classes.upper ? 26 : 0) +
    (classes.digits ? 10 : 0) + (classes.symbols ? 32 : 0) +
    (/\s/.test(pw) ? 1 : 0);

  const lowerPw = pw.toLowerCase();
  const isCommon =
    COMMON_PASSWORDS.includes(lowerPw) ||
    COMMON_PASSWORDS.some((c) => c.length >= 6 && lowerPw.startsWith(c));
  const hasRepeat = pw.length > 0 && hasRepeatRun(pw);
  const hasSequence = pw.length > 0 && hasSequenceRun(pw);
  const hasYear = /(19|20)\d{2}/.test(pw);

  let entropy = poolSize > 1 ? pw.length * Math.log2(poolSize) : 0;
  if (hasRepeat) entropy -= 8;
  if (hasSequence) entropy -= 8;
  if (hasYear) entropy -= 4;
  if (isCommon) entropy = Math.min(entropy, 10);
  entropy = Math.max(0, Math.round(entropy * 10) / 10);

  const score: PasswordAssessment["score"] =
    entropy < 28 ? 0 : entropy < 45 ? 1 : entropy < 65 ? 2 : entropy < 90 ? 3 : 4;
  const label = ["Very weak", "Weak", "Fair", "Strong", "Excellent"][score];

  // Ballpark: an offline attacker guessing ~10 billion passwords/second
  // against a fast hash, searching half the space on average. Real attacks
  // vary wildly (rate limits, slow hashing, leaked-password lists), so this
  // is an order-of-magnitude guide, not a promise.
  const crackSeconds = entropy === 0 ? 0 : Math.pow(2, entropy - 1) / 1e10;
  const crackTimeLabel =
    pw.length === 0
      ? "—"
      : `~${formatDuration(crackSeconds)} (rough offline-guessing ballpark)`;

  const checks: PasswordCheck[] = [
    { id: "length12", label: "At least 12 characters", ok: pw.length >= 12, hint: "Length beats cleverness — aim for 16+." },
    { id: "length16", label: "At least 16 characters", ok: pw.length >= 16, hint: "Long passphrases are both strong and memorable." },
    { id: "classes", label: "Mixes 3+ character types", ok: classCount >= 3, hint: "Combine lower, UPPER, digits and symbols." },
    { id: "common", label: "Not a common / leaked-style password", ok: pw.length > 0 && !isCommon, hint: "Common passwords are tried first, whatever their length." },
    { id: "repeats", label: "No repeated chunks (aaa, abcabc)", ok: pw.length > 0 && !hasRepeat, hint: "Repeats shrink the real search space." },
    { id: "sequences", label: "No sequences or keyboard walks (abcd, qwerty)", ok: pw.length > 0 && !hasSequence, hint: "Sequences are guessed early by cracking tools." },
    { id: "year", label: "No obvious year (19xx / 20xx)", ok: pw.length > 0 && !hasYear, hint: "Years are among the first things attackers append." },
  ];

  const warnings: string[] = [];
  if (isCommon) warnings.push("This looks like a common password — attackers try these first.");
  if (hasRepeat) warnings.push("Repeated characters or chunks make it easier to guess.");
  if (hasSequence) warnings.push("Contains a sequence or keyboard walk (abcd / qwerty style).");
  if (pw.length > 0 && pw.length < 12) warnings.push("Short passwords fall fast even with symbols.");

  return {
    length: pw.length, classes, classCount, poolSize, entropyBits: entropy,
    score, label, isCommon, hasRepeat, hasSequence,
    crackSeconds, crackTimeLabel, checks, warnings,
  };
}

export interface GenerateOptions {
  length: number;
  lower?: boolean;
  upper?: boolean;
  digits?: boolean;
  symbols?: boolean;
  excludeAmbiguous?: boolean;
  /** Injectable randomness for tests: returns an integer in [0, maxExclusive). */
  randomInt?: (maxExclusive: number) => number;
}

/** Cryptographically secure random integer in [0, maxExclusive). */
export function secureRandomInt(maxExclusive: number): number {
  if (maxExclusive <= 1) return 0;
  const limit = Math.floor(0x100000000 / maxExclusive) * maxExclusive;
  const buf = new Uint32Array(1);
  let value = limit;
  while (value >= limit) {
    globalThis.crypto.getRandomValues(buf);
    value = buf[0];
  }
  return value % maxExclusive;
}

export function passwordPool(opts: GenerateOptions): { pool: string; perClass: string[] } {
  const wanted: CharsetName[] = (["lower", "upper", "digits", "symbols"] as CharsetName[])
    .filter((name) => opts[name] !== false);
  const strip = (s: string) =>
    opts.excludeAmbiguous ? [...s].filter((c) => !AMBIGUOUS.includes(c)).join("") : s;
  const perClass = wanted.map((name) => strip(CHARSETS[name])).filter(Boolean);
  return { pool: perClass.join(""), perClass };
}

export function generatePassword(opts: GenerateOptions): string {
  const length = Math.max(4, Math.min(128, Math.floor(opts.length) || 16));
  const { pool, perClass } = passwordPool(opts);
  if (!pool) return "";
  const rand = opts.randomInt ?? secureRandomInt;
  const pick = (chars: string) => chars[rand(chars.length)];
  const out: string[] = [];
  // Guarantee at least one character from every selected class (when it fits).
  if (length >= perClass.length) {
    for (const chars of perClass) out.push(pick(chars));
  }
  while (out.length < length) out.push(pick(pool));
  // Fisher–Yates shuffle so the guaranteed characters aren't up front.
  for (let i = out.length - 1; i > 0; i--) {
    const j = rand(i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out.join("");
}

/* ------------------------------------------------------------------ */
/* 2. Text toolkit                                                     */
/* ------------------------------------------------------------------ */

export interface TextStats {
  words: number;
  chars: number;
  charsNoSpaces: number;
  sentences: number;
  paragraphs: number;
  lines: number;
  uniqueWords: number;
  avgWordLength: number;
  longestWord: string;
  /** Minutes at ~200 wpm. */
  readingMinutes: number;
  /** Minutes at ~130 wpm (comfortable speaking pace). */
  speakingMinutes: number;
}

export function textStats(text: string): TextStats {
  const words = text.match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu) ?? [];
  const sentenceEnds = text.match(/[.!?…]+(?=\s|$)/g) ?? [];
  const paragraphs = text.split(/\n\s*\n/).filter((p) => p.trim()).length;
  const lines = text === "" ? 0 : text.split("\n").length;
  const unique = new Set(words.map((w) => w.toLowerCase()));
  const totalLetters = words.reduce((sum, w) => sum + w.length, 0);
  const longest = words.reduce((a, w) => (w.length > a.length ? w : a), "");
  return {
    words: words.length,
    chars: text.length,
    charsNoSpaces: text.replace(/\s/g, "").length,
    sentences: words.length === 0 ? 0 : Math.max(1, sentenceEnds.length),
    paragraphs,
    lines,
    uniqueWords: unique.size,
    avgWordLength: words.length ? Math.round((totalLetters / words.length) * 10) / 10 : 0,
    longestWord: longest,
    readingMinutes: Math.round((words.length / 200) * 100) / 100,
    speakingMinutes: Math.round((words.length / 130) * 100) / 100,
  };
}

export function slugify(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "") // strip accents: á → a, ő → o
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function titleCase(text: string): string {
  return text.toLowerCase().replace(/(^|[^\p{L}\p{N}])(\p{L})/gu, (_m, pre, ch) => pre + ch.toUpperCase());
}

function sentenceCase(text: string): string {
  const lower = text.toLowerCase();
  return lower.replace(/(^\s*\p{L}|[.!?…]\s+\p{L})/gu, (m) => m.toUpperCase());
}

export type TextTransform =
  | "upper" | "lower" | "title" | "sentence" | "slug"
  | "trimTrailing" | "dedupeLines" | "sortLines" | "collapseBlanks";

export const TEXT_TRANSFORMS: { id: TextTransform; label: string }[] = [
  { id: "upper", label: "UPPERCASE" },
  { id: "lower", label: "lowercase" },
  { id: "title", label: "Title Case" },
  { id: "sentence", label: "Sentence case" },
  { id: "slug", label: "slugify-this" },
  { id: "trimTrailing", label: "Trim trailing spaces" },
  { id: "dedupeLines", label: "Remove duplicate lines" },
  { id: "sortLines", label: "Sort lines A–Z" },
  { id: "collapseBlanks", label: "Collapse blank lines" },
];

export function transformText(text: string, mode: TextTransform): string {
  switch (mode) {
    case "upper": return text.toUpperCase();
    case "lower": return text.toLowerCase();
    case "title": return titleCase(text);
    case "sentence": return sentenceCase(text);
    case "slug": return slugify(text);
    case "trimTrailing": return text.split("\n").map((l) => l.replace(/[ \t]+$/, "")).join("\n");
    case "dedupeLines": {
      const seen = new Set<string>();
      return text.split("\n").filter((l) => {
        if (seen.has(l)) return false;
        seen.add(l);
        return true;
      }).join("\n");
    }
    case "sortLines":
      return text.split("\n").sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" })).join("\n");
    case "collapseBlanks":
      return text.replace(/\n{3,}/g, "\n\n").replace(/^\n+|\n+$/g, "");
  }
}

/* ------------------------------------------------------------------ */
/* 3. World clock & meeting planner                                    */
/* ------------------------------------------------------------------ */

export interface CityZone { city: string; zone: string }

export const WORLD_CITIES: CityZone[] = [
  { city: "Budapest", zone: "Europe/Budapest" },
  { city: "London", zone: "Europe/London" },
  { city: "Berlin", zone: "Europe/Berlin" },
  { city: "New York", zone: "America/New_York" },
  { city: "Los Angeles", zone: "America/Los_Angeles" },
  { city: "Toronto", zone: "America/Toronto" },
  { city: "São Paulo", zone: "America/Sao_Paulo" },
  { city: "Lagos", zone: "Africa/Lagos" },
  { city: "Dubai", zone: "Asia/Dubai" },
  { city: "Mumbai", zone: "Asia/Kolkata" },
  { city: "Singapore", zone: "Asia/Singapore" },
  { city: "Tokyo", zone: "Asia/Tokyo" },
  { city: "Sydney", zone: "Australia/Sydney" },
];

export interface ZonedParts {
  year: number; month: number; day: number;
  hour: number; minute: number; second: number;
  weekday: string;
}

/** Wall-clock parts of an instant in an IANA zone, via Intl (no hardcoded offsets). */
export function zonedParts(instant: Date, zone: string): ZonedParts {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: zone, hourCycle: "h23", weekday: "short",
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(instant);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return {
    year: Number(get("year")), month: Number(get("month")), day: Number(get("day")),
    hour: Number(get("hour")) % 24, minute: Number(get("minute")), second: Number(get("second")),
    weekday: get("weekday"),
  };
}

/** Offset of `zone` from UTC at `instant`, in milliseconds (east positive). */
export function zoneOffsetMs(instant: Date, zone: string): number {
  const p = zonedParts(instant, zone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(instant.getTime() / 1000) * 1000;
}

/**
 * Convert a wall-clock date+time in `zone` to the matching UTC instant.
 * Iterates the offset lookup so DST transitions resolve correctly.
 * Times inside a spring-forward gap resolve to just after the gap.
 */
export function zonedTimeToUtc(dateStr: string, timeStr: string, zone: string): Date | null {
  const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  const tm = /^(\d{1,2}):(\d{2})$/.exec(timeStr);
  if (!dm || !tm) return null;
  const wallAsUtc = Date.UTC(Number(dm[1]), Number(dm[2]) - 1, Number(dm[3]), Number(tm[1]), Number(tm[2]));
  let utc = wallAsUtc;
  for (let i = 0; i < 3; i++) {
    utc = wallAsUtc - zoneOffsetMs(new Date(utc), zone);
  }
  return new Date(utc);
}

export type DayPeriod = "night" | "early" | "morning" | "work" | "evening";

export function dayPeriod(hour: number): DayPeriod {
  if (hour < 5) return "night";
  if (hour < 8) return "early";
  if (hour < 9) return "morning";
  if (hour < 18) return "work";
  if (hour < 23) return "evening";
  return "night";
}

export const PERIOD_LABEL: Record<DayPeriod, string> = {
  night: "🌙 night",
  early: "🌅 early morning",
  morning: "☀️ morning",
  work: "💼 work hours",
  evening: "🌆 evening",
};

export interface MeetingRow {
  city: string;
  zone: string;
  time: string; // "14:30"
  date: string; // "Mon 21 Dec"
  hour: number;
  period: DayPeriod;
  /** Calendar-day difference vs the home zone (-1, 0, +1…). */
  dayOffset: number;
  awkward: boolean; // night or early morning
}

const pad = (n: number) => String(n).padStart(2, "0");

export function meetingRows(instant: Date, cities: CityZone[], homeZone: string): MeetingRow[] {
  const home = zonedParts(instant, homeZone);
  const homeDay = Date.UTC(home.year, home.month - 1, home.day);
  return cities.map(({ city, zone }) => {
    const p = zonedParts(instant, zone);
    const dateLabel = new Intl.DateTimeFormat("en-GB", {
      timeZone: zone, weekday: "short", day: "numeric", month: "short",
    }).format(instant);
    const period = dayPeriod(p.hour);
    return {
      city, zone,
      time: `${pad(p.hour)}:${pad(p.minute)}`,
      date: dateLabel,
      hour: p.hour,
      period,
      dayOffset: Math.round((Date.UTC(p.year, p.month - 1, p.day) - homeDay) / 86400000),
      awkward: period === "night" || period === "early",
    };
  });
}

/** Plain-language hint about how kind the chosen time is to everyone. */
export function overlapHint(rows: MeetingRow[]): string {
  if (rows.length === 0) return "Pick at least one city to see the overlap.";
  const awkward = rows.filter((r) => r.awkward);
  const work = rows.filter((r) => r.period === "work").length;
  if (awkward.length === 0 && work === rows.length)
    return "✅ Perfect overlap — it's work hours everywhere selected.";
  if (awkward.length === 0)
    return `👍 Decent overlap — nobody is in night/early hours (${work}/${rows.length} in work hours).`;
  return `⚠️ Tough for ${awkward.map((r) => `${r.city} (${r.time})`).join(", ")} — night or early morning there.`;
}

/**
 * Scan the home-zone day in 30-minute steps for the slot where the most
 * selected cities are in civilised hours (08:00–18:00), preferring slots
 * closest to the middle of the home workday on ties.
 */
export function bestOverlap(
  dateStr: string, homeZone: string, cities: CityZone[],
): { homeTime: string; civilised: number; total: number } | null {
  if (cities.length === 0) return null;
  let best: { homeTime: string; civilised: number; total: number; tiebreak: number } | null = null;
  for (let mins = 0; mins < 24 * 60; mins += 30) {
    const time = `${pad(Math.floor(mins / 60))}:${pad(mins % 60)}`;
    const instant = zonedTimeToUtc(dateStr, time, homeZone);
    if (!instant) return null;
    const civilised = cities.filter(({ zone }) => {
      const h = zonedParts(instant, zone).hour;
      return h >= 8 && h < 18;
    }).length;
    const tiebreak = -Math.abs(mins - 13 * 60); // prefer ~13:00 home time
    if (!best || civilised > best.civilised || (civilised === best.civilised && tiebreak > best.tiebreak)) {
      best = { homeTime: time, civilised, total: cities.length, tiebreak };
    }
  }
  return best && { homeTime: best.homeTime, civilised: best.civilised, total: best.total };
}

export function meetingSummary(rows: MeetingRow[], homeCity: string): string {
  const lines = rows.map((r) => {
    const day = r.dayOffset === 0 ? "" : r.dayOffset > 0 ? ` (+${r.dayOffset} day)` : ` (${r.dayOffset} day)`;
    return `${r.city}: ${r.time} ${r.date}${day}`;
  });
  return [`🕐 Meeting time (${homeCity} is home):`, ...lines].join("\n");
}

/* ------------------------------------------------------------------ */
/* 4. Contrast & palette studio                                        */
/* ------------------------------------------------------------------ */

export interface Rgb { r: number; g: number; b: number }
export interface Hsl { h: number; s: number; l: number } // h 0–360, s/l 0–100

/** Parse #rgb, #rrggbb (hash optional). Returns null when invalid. */
export function parseHex(input: string): Rgb | null {
  const m = /^#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.exec(input.trim());
  if (!m) return null;
  let hex = m[1];
  if (hex.length === 3) hex = [...hex].map((c) => c + c).join("");
  return {
    r: parseInt(hex.slice(0, 2), 16),
    g: parseInt(hex.slice(2, 4), 16),
    b: parseInt(hex.slice(4, 6), 16),
  };
}

export function rgbToHex({ r, g, b }: Rgb): string {
  const part = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
  return `#${part(r)}${part(g)}${part(b)}`;
}

export function normalizeHex(input: string): string | null {
  const rgb = parseHex(input);
  return rgb ? rgbToHex(rgb) : null;
}

/** WCAG 2.x relative luminance. */
export function relativeLuminance({ r, g, b }: Rgb): number {
  const channel = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/** WCAG contrast ratio, 1 (identical) … 21 (black on white). */
export function contrastRatio(fg: string, bg: string): number | null {
  const a = parseHex(fg);
  const b = parseHex(bg);
  if (!a || !b) return null;
  const [hi, lo] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x);
  return Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100;
}

export interface WcagVerdicts {
  aaNormal: boolean; // ≥ 4.5
  aaLarge: boolean;  // ≥ 3
  aaaNormal: boolean; // ≥ 7
  aaaLarge: boolean;  // ≥ 4.5
}

export function wcagVerdicts(ratio: number): WcagVerdicts {
  return {
    aaNormal: ratio >= 4.5,
    aaLarge: ratio >= 3,
    aaaNormal: ratio >= 7,
    aaaLarge: ratio >= 4.5,
  };
}

export function rgbToHsl({ r, g, b }: Rgb): Hsl {
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l: Math.round(l * 1000) / 10 };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h: number;
  if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) * 60;
  else if (max === gn) h = ((bn - rn) / d + 2) * 60;
  else h = ((rn - gn) / d + 4) * 60;
  return { h: Math.round(h * 10) / 10, s: Math.round(s * 1000) / 10, l: Math.round(l * 1000) / 10 };
}

export function hslToRgb({ h, s, l }: Hsl): Rgb {
  const hn = ((h % 360) + 360) % 360 / 360;
  const sn = Math.max(0, Math.min(100, s)) / 100;
  const ln = Math.max(0, Math.min(100, l)) / 100;
  if (sn === 0) {
    const v = Math.round(ln * 255);
    return { r: v, g: v, b: v };
  }
  const q = ln < 0.5 ? ln * (1 + sn) : ln + sn - ln * sn;
  const p = 2 * ln - q;
  const hue = (t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  return {
    r: Math.round(hue(hn + 1 / 3) * 255),
    g: Math.round(hue(hn) * 255),
    b: Math.round(hue(hn - 1 / 3) * 255),
  };
}

export const hslToHex = (hsl: Hsl): string => rgbToHex(hslToRgb(hsl));

export interface ContrastFix {
  hex: string;
  ratio: number;
  direction: "none" | "darken" | "lighten";
}

/**
 * Nearest version of `fg` (same hue/saturation, lightness adjusted) that
 * reaches `target` contrast against `bg`. Tries both directions and keeps
 * whichever changes the colour least. Null when even black/white can't reach it.
 */
export function fixContrast(fg: string, bg: string, target = 4.5): ContrastFix | null {
  const fgRgb = parseHex(fg);
  if (!fgRgb || !parseHex(bg)) return null;
  const current = contrastRatio(fg, bg);
  if (current !== null && current >= target) {
    return { hex: rgbToHex(fgRgb), ratio: current, direction: "none" };
  }
  const hsl = rgbToHsl(fgRgb);
  const search = (step: number): { hex: string; ratio: number; delta: number } | null => {
    for (let l = hsl.l + step; l >= 0 && l <= 100; l += step) {
      const hex = hslToHex({ ...hsl, l });
      const ratio = contrastRatio(hex, bg);
      if (ratio !== null && ratio >= target) return { hex, ratio, delta: Math.abs(l - hsl.l) };
    }
    // Include the pure black / white endpoint.
    const endHex = hslToHex({ ...hsl, l: step < 0 ? 0 : 100 });
    const endRatio = contrastRatio(endHex, bg);
    return endRatio !== null && endRatio >= target
      ? { hex: endHex, ratio: endRatio, delta: Math.abs((step < 0 ? 0 : 100) - hsl.l) }
      : null;
  };
  const darker = search(-1);
  const lighter = search(1);
  if (!darker && !lighter) return null;
  if (darker && (!lighter || darker.delta <= lighter.delta)) {
    return { hex: darker.hex, ratio: darker.ratio, direction: "darken" };
  }
  return { hex: lighter!.hex, ratio: lighter!.ratio, direction: "lighten" };
}

export interface Harmonies {
  complementary: string[];
  analogous: string[];
  triadic: string[];
  monochromatic: string[];
}

/** Palette harmonies around a base colour. Every list starts with the base. */
export function harmonies(base: string): Harmonies | null {
  const rgb = parseHex(base);
  if (!rgb) return null;
  const hsl = rgbToHsl(rgb);
  const baseHex = rgbToHex(rgb);
  const at = (dh: number, dl = 0, ds = 0) =>
    hslToHex({ h: hsl.h + dh, s: Math.max(0, Math.min(100, hsl.s + ds)), l: Math.max(4, Math.min(96, hsl.l + dl)) });
  return {
    complementary: [baseHex, at(180), at(180, -18), at(0, 18)],
    analogous: [baseHex, at(-30), at(30), at(60)],
    triadic: [baseHex, at(120), at(240), at(120, 18)],
    monochromatic: [baseHex, at(0, -28), at(0, -14), at(0, 14), at(0, 28)],
  };
}
