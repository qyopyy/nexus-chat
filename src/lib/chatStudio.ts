/** Nexus Chat desk. Draft tools that stay on this device until you send. Not Discord slash commands or Telegram bots. */

export const CHAT_FEATURES: { id: string; title: string; blurb: string }[] = [
  { id: "cool-off", title: "Cool-off", blurb: "A heated draft waits before it can send." },
  { id: "soften", title: "Soften shouting", blurb: "Turns a wall of capitals into a normal sentence." },
  { id: "breath", title: "Breath lines", blurb: "Breaks a long thought into lines you can read aloud." },
  { id: "wheel", title: "Fair wheel", blurb: "Picks one option from a list without a loud voice winning." },
  { id: "bill", title: "Bill split", blurb: "Splits a total with a tip and what someone already paid." },
  { id: "promise", title: "Promise card", blurb: "A dated commitment, not a disappearing joke." },
  { id: "seal", title: "One-view seal", blurb: "A fingerprint so the app can hide a note after it is opened once." },
  { id: "passphrase", title: "Word lock", blurb: "Checks a word you agreed, without pretending to be encryption." },
  { id: "shorter", title: "Shorter", blurb: "Drops filler so the point fits a small screen." },
  { id: "clearer", title: "Clearer", blurb: "Expands the shorthand that only one of you would get." },
  { id: "list", title: "Shared list", blurb: "Turns lines into a checklist you can tick." },
  { id: "countdown", title: "Countdown", blurb: "How long until a time you both care about." },
  { id: "timezone", title: "Their clock", blurb: "Your hour next to theirs, so 9pm is not 9pm." },
  { id: "quiet", title: "Quiet hours", blurb: "Holds a send when it would land in their night." },
  { id: "lyric", title: "Lyric stamp", blurb: "Points at a moment in a song, not just the title." },
  { id: "icebreaker", title: "Icebreaker", blurb: "A prompt that changes with the chat and the day." },
  { id: "focus", title: "Focus hold", blurb: "Low-priority pings wait while you are in focus." },
  { id: "quote", title: "Quote trim", blurb: "Keeps the sentence you actually meant to cite." },
  { id: "compliment", title: "Unsigned note", blurb: "Strips names so a kind line can stay unsigned." },
  { id: "pace-reply", title: "Reply pace", blurb: "A short wait after a long message, so you do not snap back." },
  { id: "link-check", title: "Link honesty", blurb: "Flags a label that names a different site than the link." },
  { id: "prices", title: "Price tally", blurb: "Adds the amounts written in a message." },
  { id: "whose-turn", title: "Whose turn", blurb: "A stable pick so the same person is not always first." },
  { id: "overlap", title: "Overlap", blurb: "The hours two people are both free." },
  { id: "spoiler", title: "Spoiler wrap", blurb: "Hides a line until someone chooses to open it." },
  { id: "script", title: "Script hint", blurb: "Notices when a draft is mostly another writing system." },
  { id: "duplicate", title: "Duplicate guard", blurb: "Catches the same text sent again a moment later." },
  { id: "handoff", title: "Late join", blurb: "The first and last lines for someone who just arrived." },
  { id: "mentions", title: "Mention budget", blurb: "Stops a message that pings half the room." },
  { id: "caps-budget", title: "Caps budget", blurb: "How much of the draft is shouting." },
];

const SHOUT = /\b(stupid|hate you|shut up|idiot|dumb)\b/i;
const FILLER = /\b(just|really|very|actually|literally|basically)\b/gi;

export function looksHeated(text: string) {
  const letters = text.replace(/[^A-Za-z]/g, "");
  const caps = letters.length >= 8 && text.replace(/[^A-Z]/g, "").length / letters.length > 0.6;
  return caps || SHOUT.test(text);
}

export function capsRatio(text: string) {
  const letters = text.replace(/[^A-Za-z]/g, "");
  if (!letters) return 0;
  return text.replace(/[^A-Z]/g, "").length / letters.length;
}

export function softenShouting(text: string) {
  if (capsRatio(text) < 0.6) return text.trim();
  const lower = text.toLowerCase().trim();
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

export function breathLines(text: string, width = 72) {
  const parts = text.split(/(?<=[.!?])\s+/).flatMap((sentence) => {
    const words = sentence.trim().split(/\s+/).filter(Boolean);
    const lines: string[] = [];
    let line = "";
    for (const word of words) {
      const next = line ? `${line} ${word}` : word;
      if (next.length > width && line) {
        lines.push(line);
        line = word;
      } else line = next;
    }
    if (line) lines.push(line);
    return lines;
  });
  return parts.join("\n");
}

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function fairPick(options: string[], seed: string) {
  const clean = options.map((o) => o.trim()).filter(Boolean);
  if (!clean.length) return null;
  return clean[hash(seed) % clean.length];
}

export function splitBill(total: number, people: number, tipPct = 0, alreadyPaid = 0) {
  const n = Math.max(1, Math.floor(people));
  const due = Math.max(0, total) * (1 + tipPct / 100) - Math.max(0, alreadyPaid);
  const each = Math.round((due / n) * 100) / 100;
  return { each, remainder: Math.round((due - each * n) * 100) / 100 };
}

export function promiseCard(what: string, due: string) {
  return `Promise\n${what.trim()}\nDue ${due.trim()}`;
}

export function oneViewSeal(text: string) {
  return hash(text.trim()).toString(16).padStart(8, "0").slice(0, 8);
}

export function passphraseOk(word: string, expected: string) {
  return word.trim().toLowerCase() === expected.trim().toLowerCase() && expected.trim().length > 0;
}

export function shorterDraft(text: string) {
  return text.replace(FILLER, "").replace(/\s{2,}/g, " ").replace(/\s+([,.!?])/g, "$1").trim();
}

export function clearerDraft(text: string) {
  return text
    .replace(/\bidk\b/gi, "I don't know")
    .replace(/\bu\b/g, "you")
    .replace(/\bur\b/gi, "your")
    .replace(/\brn\b/gi, "right now")
    .replace(/\bppl\b/gi, "people");
}

export type CheckItem = { text: string; done: boolean };

export function checklist(text: string): CheckItem[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const box = line.match(/^[-*]\s+\[( |x|X)\]\s+(.*)$/);
      if (box) return { text: box[2], done: box[1].toLowerCase() === "x" };
      return { text: line.replace(/^[-*]\s+/, ""), done: false };
    });
}

export function toggleItem(items: CheckItem[], index: number): CheckItem[] {
  return items.map((item, i) => (i === index ? { ...item, done: !item.done } : item));
}

export function checklistText(items: CheckItem[]) {
  return items.map((item) => `- [${item.done ? "x" : " "}] ${item.text}`).join("\n");
}

export function countdownPhrase(targetMs: number, nowMs: number) {
  const delta = targetMs - nowMs;
  if (delta <= 0) return "That time has passed.";
  const min = Math.round(delta / 60000);
  if (min < 60) return `${min} min left`;
  const h = Math.floor(min / 60);
  return `${h} h ${min % 60} min left`;
}

export function theirHour(myHour: number, myOffsetMin: number, theirOffsetMin: number) {
  const utc = myHour - myOffsetMin / 60;
  return ((Math.round(utc + theirOffsetMin / 60) % 24) + 24) % 24;
}

export function inQuietHours(hour: number, start = 23, end = 7) {
  const h = ((hour % 24) + 24) % 24;
  if (start === end) return false;
  if (start < end) return h >= start && h < end;
  return h >= start || h < end;
}

export function lyricStamp(title: string, seconds: number) {
  const s = Math.max(0, Math.round(seconds));
  return `${title.trim()} · ${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

const PROMPTS = [
  "What did you almost not say today?",
  "Play a song the other person has not heard.",
  "Name a place you would walk to from here.",
  "Trade one constraint: time, money, or energy.",
  "What would make this week feel finished?",
  "Describe the room you are in without naming objects.",
];

export function icebreaker(chatId: string, day: string) {
  return PROMPTS[hash(`${chatId}:${day}`) % PROMPTS.length];
}

export function holdNotification(priority: "low" | "normal" | "high", focus: boolean) {
  return focus && priority !== "high";
}

export function citedSentence(text: string, quote: string) {
  const q = quote.trim();
  if (!q) return text.trim();
  const hit = text.split(/(?<=[.!?])\s+/).find((sentence) => sentence.includes(q));
  return (hit ?? q).trim();
}

export function unsignedNote(text: string, names: string[]) {
  let out = text;
  for (const name of names) {
    if (name.trim()) out = out.replace(new RegExp(name.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"), "someone");
  }
  return out.trim();
}

export function replyWaitSec(chars: number) {
  return Math.min(20, Math.max(0, Math.round(chars / 80)));
}

export function linkMismatch(label: string, href: string) {
  const shown = label.trim().replace(/^https?:\/\//, "").split("/")[0]?.toLowerCase();
  let host = "";
  try {
    host = new URL(href).host.toLowerCase();
  } catch {
    return false;
  }
  if (!shown || !shown.includes(".")) return false;
  return shown !== host && !host.endsWith(`.${shown}`) && !shown.endsWith(`.${host}`);
}

export function sumPrices(text: string) {
  const amounts = [...text.matchAll(/(?:€|£|\$)\s*(\d+(?:[.,]\d{1,2})?)|(\d+(?:[.,]\d{1,2})?)\s*(?:€|£|\$)/g)];
  const total = amounts.reduce((sum, m) => sum + Number((m[1] || m[2]).replace(",", ".")), 0);
  return Math.round(total * 100) / 100;
}

export function whoseTurn(ids: string[], seed: string) {
  const clean = [...new Set(ids.map((id) => id.trim()).filter(Boolean))].sort();
  if (!clean.length) return null;
  return clean[hash(seed) % clean.length];
}

export function overlapWindow(a: [number, number], b: [number, number]) {
  const start = Math.max(a[0], b[0]);
  const end = Math.min(a[1], b[1]);
  return end > start ? { start, end } : null;
}

export function spoilerWrap(text: string) {
  return `||${text.trim()}||`;
}

export function revealSpoiler(text: string) {
  return text.replace(/\|\|([\s\S]*?)\|\|/g, "$1");
}

export function scriptHint(text: string) {
  const letters = [...text].filter((ch) => /\p{L}/u.test(ch));
  if (letters.length < 4) return "too short";
  const count = (re: RegExp) => letters.filter((ch) => re.test(ch)).length;
  const cjk = count(/\p{Script=Han}|\p{Script=Hiragana}|\p{Script=Katakana}|\p{Script=Hangul}/u);
  const cyr = count(/\p{Script=Cyrillic}/u);
  const arab = count(/\p{Script=Arabic}/u);
  const latin = count(/\p{Script=Latin}/u);
  const top = Math.max(cjk, cyr, arab, latin);
  if (top === cjk && cjk > latin) return "cjk";
  if (top === cyr && cyr > latin) return "cyrillic";
  if (top === arab && arab > latin) return "arabic";
  return "latin";
}

export function duplicateSend(prev: { text: string; at: number } | null, text: string, now: number, windowMs = 30_000) {
  if (!prev) return false;
  return prev.text.trim() === text.trim() && now - prev.at >= 0 && now - prev.at < windowMs;
}

export function handoffSummary(lines: string[]) {
  const clean = lines.map((line) => line.trim()).filter(Boolean);
  if (!clean.length) return "";
  if (clean.length === 1) return clean[0];
  return `${clean[0]}\n…\n${clean[clean.length - 1]}`;
}

export function mentionCount(text: string) {
  return [...text.matchAll(/(^|\s)@[a-z0-9_]{2,}/gi)].length;
}

export function tooManyMentions(text: string, budget = 5) {
  return mentionCount(text) > budget;
}
