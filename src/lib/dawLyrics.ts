// 999 Studio (1.110.0) — lyrics that know when they are sung. The times are kept with the song, one for each line, in steps of
// its grid, so they follow a change of tempo. The prompter, the lyrics in a song video and the .lrc file all read them here.

/** a step is a sixteenth note (the same as daw.stepsToSec; daw.ts reads this file, so this file doesn't read that one) */
const secondsOf = (steps: number, bpm: number) => (steps * 60) / bpm / 4;

export interface LyricLine {
  text: string;
  /** its place among the lines that are sung, or null for a heading like [Hook] */
  sung: number | null;
}
export type LyricTimes = (number | null)[];

/** A line in brackets says what comes, it isn't sung. */
export const isHeading = (line: string): boolean => /^\s*[[(][^\])]{1,40}[\])]\s*:?\s*$/.test(line);

/** The lines that have something on them, in order. */
export function lyricLines(text: string): LyricLine[] {
  const out: LyricLine[] = [];
  let n = 0;
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    out.push({ text: isHeading(line) ? line.replace(/^\s*[[(]|[\])]\s*:?\s*$/g, "").trim() : line, sung: isHeading(line) ? null : n++ });
  }
  return out;
}
const sungLines = (text: string): string[] =>
  text
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !isHeading(l));
export const sungCount = (text: string): number => sungLines(text).length;

/** Times as they come out of a file: numbers that can be a place in a song, or nothing. */
export function cleanTimes(raw: unknown): LyricTimes | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out = raw.slice(0, 2000).map((v) => (typeof v === "number" && Number.isFinite(v) && v >= 0 && v < 1e6 ? Math.round(v * 100) / 100 : null));
  return out.some((v) => v !== null) ? out : undefined;
}

/** The words were changed: lines that stayed keep their time, new and rewritten ones have none yet. */
export function retime(before: string, after: string, times: LyricTimes | undefined): LyricTimes | undefined {
  if (!times?.length) return undefined;
  const a = sungLines(before);
  const b = sungLines(after);
  // a word corrected here and there: every line is still the same line
  if (a.length === b.length) return times;
  let head = 0;
  while (head < a.length && head < b.length && a[head] === b[head]) head++;
  let tail = 0;
  while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
  const out: LyricTimes = b.map((_, i) => (i < head ? (times[i] ?? null) : i >= b.length - tail ? (times[a.length - (b.length - i)] ?? null) : null));
  return out.some((v) => v !== null) ? out : undefined;
}

/** The line that is sung at a place in the song: the last one that has begun. -1 before the first. */
export function lineAt(times: LyricTimes | undefined, step: number): number {
  if (!times) return -1;
  let best = -1;
  let at = -1;
  for (let i = 0; i < times.length; i++) {
    const t = times[i];
    if (t !== null && t <= step + 1e-6 && t >= at) {
      best = i;
      at = t;
    }
  }
  return best;
}

export const timedCount = (times: LyricTimes | undefined, lines: number): number => (times ?? []).slice(0, lines).filter((t) => t !== null).length;

/** Set the time of a line. Lines after it that would now come earlier lose theirs: they are tapped again anyway. */
export function setTime(times: LyricTimes | undefined, line: number, step: number, lines: number): LyricTimes {
  const out: LyricTimes = Array.from({ length: Math.max(lines, line + 1) }, (_, i) => times?.[i] ?? null);
  out[line] = Math.max(0, Math.round(step * 100) / 100);
  for (let i = line + 1; i < out.length; i++) {
    const t = out[i];
    if (t !== null && t <= step) out[i] = null;
  }
  return out;
}

const stamp = (sec: number) => {
  const c = Math.max(0, Math.round(sec * 100));
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(Math.floor(c / 6000))}:${p(Math.floor(c / 100) % 60)}.${p(c % 100)}`;
};

/** The words with their times as an .lrc file, the way players and lyrics services take them. Null when no line has a time. */
export function toLrc(text: string, times: LyricTimes | undefined, bpm: number, about: { title?: string; artist?: string } = {}): string | null {
  const lines = sungLines(text);
  if (!timedCount(times, lines.length)) return null;
  const tag = (k: string, v: string | undefined) => (v?.trim() ? [`[${k}:${v.trim().replace(/[[\]\n]/g, " ")}]`] : []);
  return [...tag("ti", about.title), ...tag("ar", about.artist), "[by:999 Studio]", ...lines.flatMap((l, i) => (times?.[i] == null ? [] : [`[${stamp(secondsOf(times[i] as number, bpm))}]${l}`]))].join("\n") + "\n";
}

/** Times written into the words, as in an .lrc: taken out of the text and kept as times. Null when there are none. */
export function fromLrc(text: string, bpm: number): { text: string; times: LyricTimes } | null {
  if (!/^\s*\[\d{1,3}:\d{2}(?:[.:]\d{1,3})?\]/m.test(text)) return null;
  const perStep = secondsOf(1, bpm);
  const words: string[] = [];
  const times: LyricTimes = [];
  for (const raw of text.split("\n")) {
    if (/^\s*\[[a-z]{2,8}:[^\]]*\]\s*$/i.test(raw)) continue; // [ti:…], [ar:…]
    const m = /^\s*\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]\s*(.*)$/.exec(raw);
    const line = (m ? m[4] : raw).trim();
    words.push(line);
    if (!line || isHeading(line)) continue;
    times.push(m ? Math.round(((Number(m[1]) * 60 + Number(m[2]) + (m[3] ? Number(m[3]) / 10 ** m[3].length : 0)) / perStep) * 100) / 100 : null);
  }
  return { text: words.join("\n").trim(), times };
}
