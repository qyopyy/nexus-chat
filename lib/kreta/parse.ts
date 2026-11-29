// Turns what e-KRÉTA's student API sends (V3, PascalCase) into the tidy shapes in types.ts.
// Defensive on purpose: the service is unofficial and fields come and go, so a missing field never throws.
import type { Absence, Grade, GradeKind, Homework, Lesson, Student, TestEvent } from "./types";

type J = Record<string, unknown>;
const isObj = (v: unknown): v is J => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown, max = 600): string => (typeof v === "string" ? v.replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max) : "");
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
/** first present key, tried as written and with a lowercase first letter */
function pick(o: unknown, ...keys: string[]): unknown {
  if (!isObj(o)) return undefined;
  for (const k of keys) {
    if (k in o) return o[k];
    const l = k.charAt(0).toLowerCase() + k.slice(1);
    if (l in o) return o[l];
  }
  return undefined;
}
const nameOf = (v: unknown): string => (isObj(v) ? str(pick(v, "Nev", "Name")) : str(v));

export function dayOf(v: unknown): string {
  const s = str(v, 40);
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : "";
}
const iso = (v: unknown): string => {
  const s = str(v, 40);
  return Number.isNaN(Date.parse(s)) ? "" : s;
};
const list = (raw: unknown): unknown[] => (Array.isArray(raw) ? raw : []);

const KIND: [RegExp, GradeKind][] = [
  [/evkozi/i, "midyear"],
  [/felevi/i, "halfyear"],
  [/evvegi/i, "endyear"],
  [/^(I|II)_ne/i, "quarter"],
];
const CONDUCT = /^(magatart|szorgalom)/i;

export function parseGrades(raw: unknown): Grade[] {
  const out: Grade[] = [];
  for (const r of list(raw)) {
    if (!isObj(r)) continue;
    const subject = nameOf(pick(r, "Tantargy")) || str(pick(r, "TantargyNeve")) || "—";
    const typeName = nameOf(pick(r, "Tipus"));
    const value = num(pick(r, "SzamErtek"));
    const text = str(pick(r, "SzovegesErtek", "SzovegesErtekelesRovidNev")) || null;
    const w = num(pick(r, "SulySzazalekErteke"));
    const date = dayOf(pick(r, "KeszitesDatuma")) || dayOf(pick(r, "RogzitesDatuma"));
    if (!date) continue;
    out.push({
      id: str(pick(r, "Uid"), 80) || `${subject}|${date}|${value}`,
      subject,
      topic: str(pick(r, "Tema")),
      mode: nameOf(pick(r, "Mod")),
      kind: KIND.find(([re]) => re.test(typeName))?.[1] ?? (typeName ? "other" : "midyear"),
      value: value != null && value >= 1 && value <= 5 ? value : null,
      text,
      weight: w != null && w > 0 && w <= 1000 ? w : 100,
      date,
      recorded: iso(pick(r, "RogzitesDatuma")) || date,
      teacher: str(pick(r, "ErtekeloTanarNeve")),
      conduct: CONDUCT.test(subject) || /magatart|szorgalom/i.test(nameOf(pick(r, "ErtekFajta"))),
    });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.recorded.localeCompare(b.recorded));
}

export function parseLessons(raw: unknown): Lesson[] {
  const out: Lesson[] = [];
  for (const r of list(raw)) {
    if (!isObj(r)) continue;
    const start = iso(pick(r, "KezdetIdopont"));
    const end = iso(pick(r, "VegIdopont"));
    const date = dayOf(pick(r, "Datum")) || dayOf(start);
    if (!date) continue;
    const state = nameOf(pick(r, "Allapot"));
    const sub = str(pick(r, "HelyettesTanarNeve"));
    const subject = nameOf(pick(r, "Tantargy")) || str(pick(r, "Nev")) || "—";
    out.push({
      id: str(pick(r, "Uid"), 80) || `${date}|${start}|${subject}`,
      date,
      start: start || `${date}T00:00:00`,
      end: end || start || `${date}T00:00:00`,
      index: num(pick(r, "Oraszam")),
      subject,
      teacher: str(pick(r, "TanarNeve")),
      substitute: sub,
      room: str(pick(r, "TeremNeve")),
      topic: str(pick(r, "Tema")),
      cancelled: /elmar|elmaradt/i.test(state),
      changed: !!sub || /helyettes/i.test(nameOf(pick(r, "HelyettesitesAllapota"))),
    });
  }
  return out.sort((a, b) => a.start.localeCompare(b.start));
}

export function parseAbsences(raw: unknown): Absence[] {
  const out: Absence[] = [];
  for (const r of list(raw)) {
    if (!isObj(r)) continue;
    const lesson = pick(r, "Ora");
    const date = dayOf(pick(r, "Datum")) || dayOf(pick(lesson, "KezdoDatum", "KezdetIdopont"));
    if (!date) continue;
    const typeName = nameOf(pick(r, "Tipus"));
    const late = num(pick(r, "KesesPercben"));
    const j = nameOf(pick(r, "IgazolasAllapota"));
    out.push({
      id: str(pick(r, "Uid"), 80) || `${date}|${typeName}`,
      date,
      subject: nameOf(pick(r, "Tantargy")) || str(pick(r, "TantargyNeve")),
      kind: late != null && late > 0 ? "late" : /keses/i.test(typeName) ? "late" : /hianyzas|mulaszt/i.test(typeName) ? "absence" : "other",
      minutes: late != null && late > 0 ? Math.min(600, late) : 0,
      justified: /igazolatlan/i.test(j) ? "no" : /igazolt/i.test(j) ? "yes" : "na",
      note: nameOf(pick(r, "IgazolasTipusa")),
    });
  }
  return out.sort((a, b) => b.date.localeCompare(a.date));
}

export function parseHomework(raw: unknown): Homework[] {
  const out: Homework[] = [];
  for (const r of list(raw)) {
    if (!isObj(r)) continue;
    const due = dayOf(pick(r, "HataridoDatuma"));
    const given = dayOf(pick(r, "FeladasDatuma")) || dayOf(pick(r, "RogzitesIdopontja"));
    if (!due && !given) continue;
    out.push({
      id: str(pick(r, "Uid"), 80) || `${due}|${given}`,
      subject: str(pick(r, "TantargyNeve")) || nameOf(pick(r, "Tantargy")),
      teacher: str(pick(r, "RogzitoTanarNeve")),
      text: str(pick(r, "Szoveg"), 2000).replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim(),
      given,
      due: due || given,
    });
  }
  return out.sort((a, b) => a.due.localeCompare(b.due));
}

export function parseTests(raw: unknown): TestEvent[] {
  const out: TestEvent[] = [];
  for (const r of list(raw)) {
    if (!isObj(r)) continue;
    const date = dayOf(pick(r, "Datum"));
    if (!date) continue;
    out.push({
      id: str(pick(r, "Uid"), 80) || `${date}|${str(pick(r, "TantargyNeve"))}`,
      date,
      subject: str(pick(r, "TantargyNeve")) || nameOf(pick(r, "Tantargy")),
      topic: str(pick(r, "Temaja", "Tema")),
      mode: nameOf(pick(r, "Modja", "Mod")),
      teacher: str(pick(r, "TanarNeve", "RogzitoTanarNeve")),
    });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

export function parseStudent(raw: unknown): Student | null {
  if (!isObj(raw)) return null;
  const name = str(pick(raw, "Nev"));
  if (!name) return null;
  const inst = pick(raw, "Intezmeny");
  return { name, school: str(pick(inst, "TeljesNev", "RovidNev")), birth: dayOf(pick(raw, "SzuletesiDatum")), className: str(pick(raw, "OsztalyNev", "Osztaly")) };
}
