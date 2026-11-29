// Grade maths for the Hungarian 1–5 scale. Pure functions: no storage, no network.
import type { Grade } from "./types";

export type Period = "all" | "year" | "h1" | "h2";
export const round2 = (n: number) => Math.round(n * 100) / 100;

/** The school year starts on 1 September. */
export function schoolYearStart(now: Date): string {
  const y = now.getMonth() >= 8 ? now.getFullYear() : now.getFullYear() - 1;
  return `${y}-09-01`;
}
/** First half-year: 1 Sep – 31 Jan. Second: 1 Feb – 31 Aug. */
export function halfYearOf(date: string, startYear: number): 1 | 2 {
  return date < `${startYear + 1}-02-01` ? 1 : 2;
}
export function inPeriod(g: Grade, period: Period, now: Date): boolean {
  if (period === "all") return true;
  const start = schoolYearStart(now);
  const y = Number(start.slice(0, 4));
  if (g.date < start || g.date >= `${y + 1}-09-01`) return false;
  if (period === "year") return true;
  return halfYearOf(g.date, y) === (period === "h1" ? 1 : 2);
}

/** Marks that count towards an average: a number 1–5, not behaviour, and not a half-year/year-end result. */
export const counts = (g: Grade) => g.value != null && !g.conduct && (g.kind === "midyear" || g.kind === "other" || g.kind === "quarter");

export function weightedAverage(grades: Grade[]): number | null {
  let s = 0;
  let w = 0;
  for (const g of grades) {
    if (g.value == null) continue;
    const k = g.weight / 100;
    s += g.value * k;
    w += k;
  }
  return w > 0 ? s / w : null;
}

export type SubjectRow = {
  subject: string;
  avg: number | null;
  count: number;
  grades: Grade[];
  /** average of the latest three marks minus the average before them (>0: getting better) */
  trend: number | null;
  /** official result entered by the teacher, if any (half-year or year-end) */
  result: { kind: "halfyear" | "endyear"; value: number } | null;
};

export function bySubject(all: Grade[], period: Period, now: Date): SubjectRow[] {
  const map = new Map<string, Grade[]>();
  for (const g of all) {
    if (g.conduct) continue;
    const list = map.get(g.subject) ?? [];
    list.push(g);
    map.set(g.subject, list);
  }
  const rows: SubjectRow[] = [];
  for (const [subject, gs] of map) {
    const inP = gs.filter((g) => inPeriod(g, period, now));
    const mine = inP.filter(counts);
    if (!inP.length) continue;
    const ordered = [...mine].sort((a, b) => a.date.localeCompare(b.date));
    let trend: number | null = null;
    if (ordered.length >= 4) {
      const last = ordered.slice(-3);
      const before = ordered.slice(0, -3);
      const a = weightedAverage(last);
      const b = weightedAverage(before);
      if (a != null && b != null) trend = round2(a - b);
    }
    const official = [...inP].filter((g) => (g.kind === "halfyear" || g.kind === "endyear") && g.value != null).sort((a, b) => b.date.localeCompare(a.date))[0];
    rows.push({
      subject,
      avg: weightedAverage(mine),
      count: mine.length,
      grades: [...inP].sort((a, b) => b.date.localeCompare(a.date)),
      trend,
      result: official ? { kind: official.kind as "halfyear" | "endyear", value: official.value as number } : null,
    });
  }
  return rows.sort((a, b) => a.subject.localeCompare(b.subject, "hu"));
}

/** Average of the subject averages: the number most schools quote as "tanulmányi átlag". */
export function overallAverage(rows: SubjectRow[]): number | null {
  const v = rows.map((r) => r.avg).filter((x): x is number => x != null);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}

export function distribution(grades: Grade[]): Record<1 | 2 | 3 | 4 | 5, number> {
  const d = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  for (const g of grades) if (counts(g) && g.value) d[g.value as 1 | 2 | 3 | 4 | 5] += 1;
  return d;
}

/** The marks a teacher would round to: x.5 and up goes up. */
export const roundedMark = (avg: number | null): number | null => (avg == null ? null : Math.min(5, Math.max(1, Math.round(avg + 1e-9))));

export type Need = { reachable: boolean; single: number | null; fives: number | null; already: boolean };
/** What it takes to reach `target`: the smallest single new mark of the given weight, and how many fives in a row if one mark is not enough. */
export function whatNeeded(grades: Grade[], target: number, weight = 100): Need {
  const base = grades.filter(counts);
  const cur = weightedAverage(base);
  if (cur != null && cur >= target - 1e-9) return { reachable: true, single: null, fives: 0, already: true };
  const avgWith = (v: number, n: number) => {
    const extra = Array.from({ length: n }, (_, i) => ({ value: v, weight, conduct: false, kind: "midyear", id: `x${i}` }) as unknown as Grade);
    return weightedAverage([...base, ...extra]) ?? 0;
  };
  let single: number | null = null;
  for (let v = 1; v <= 5; v++) if (avgWith(v, 1) >= target - 1e-9) { single = v; break; }
  let fives: number | null = null;
  for (let n = 1; n <= 40; n++) if (avgWith(5, n) >= target - 1e-9) { fives = n; break; }
  if (target > 5) return { reachable: false, single: null, fives: null, already: false };
  return { reachable: fives != null, single, fives, already: false };
}

/** Running overall average after each day with a mark, for the trend chart. */
export function runningAverage(grades: Grade[]): { date: string; avg: number }[] {
  const g = grades.filter(counts).sort((a, b) => a.date.localeCompare(b.date));
  const out: { date: string; avg: number }[] = [];
  const seen: Grade[] = [];
  for (let i = 0; i < g.length; i++) {
    seen.push(g[i]);
    if (i === g.length - 1 || g[i + 1].date !== g[i].date) {
      const a = weightedAverage(seen);
      if (a != null) out.push({ date: g[i].date, avg: round2(a) });
    }
  }
  return out;
}

export const gradeWord = (v: number | null): string => (v == null ? "" : ["", "Elégtelen", "Elégséges", "Közepes", "Jó", "Jeles"][v] ?? "");
