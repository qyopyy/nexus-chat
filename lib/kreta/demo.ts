// Sample data so the app can be tried (and tested) without signing in. Clearly marked as a demo in the UI.
import type { Absence, Grade, Homework, KretaData, Lesson, TestEvent } from "./types";
import { addDays, weekDays, ymd } from "./week";

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
const SUBJECTS: { name: string; teacher: string; room: string; skill: number }[] = [
  { name: "Matematika", teacher: "Kovács Ágnes", room: "204", skill: 3.4 },
  { name: "Magyar nyelv és irodalom", teacher: "Szabó Péter", room: "112", skill: 4.1 },
  { name: "Történelem", teacher: "Nagy László", room: "108", skill: 4.4 },
  { name: "Angol nyelv", teacher: "Tóth Eszter", room: "301", skill: 4.7 },
  { name: "Német nyelv", teacher: "Horváth Anna", room: "302", skill: 3.8 },
  { name: "Fizika", teacher: "Varga Gábor", room: "Fiz. labor", skill: 3.1 },
  { name: "Kémia", teacher: "Molnár Judit", room: "Kém. labor", skill: 3.6 },
  { name: "Biológia", teacher: "Farkas Réka", room: "215", skill: 4.2 },
  { name: "Földrajz", teacher: "Papp István", room: "210", skill: 4.5 },
  { name: "Informatika", teacher: "Simon Dávid", room: "Infó 1", skill: 4.9 },
  { name: "Testnevelés", teacher: "Lakatos Bence", room: "Tornaterem", skill: 4.8 },
  { name: "Ének-zene", teacher: "Mészáros Lilla", room: "Zene", skill: 4.6 },
];
const MODES = ["Dolgozat", "Felelet", "Témazáró dolgozat", "Röpdolgozat", "Házi feladat", "Órai munka"];
const TOPICS = ["Függvények", "Az első világháború", "Present perfect", "Newton törvényei", "Sav-bázis reakciók", "A sejt felépítése", "Európa folyói", "Python alapok", "Verselemzés", "Szorgalmi munka"];

export function demoData(now: Date = new Date()): KretaData {
  const r = rng(99);
  const today = ymd(now);
  const yearStart = now.getMonth() >= 8 ? now.getFullYear() : now.getFullYear() - 1;
  const start = `${yearStart}-09-04`;
  const span = Math.max(14, Math.min(250, Math.round((now.getTime() - new Date(start).getTime()) / 86_400_000)));
  const grades: Grade[] = [];
  let id = 1;
  for (const s of SUBJECTS) {
    const n = 3 + Math.floor(r() * 5);
    for (let i = 0; i < n; i++) {
      const date = addDays(start, Math.floor((span * (i + r() * 0.8)) / n));
      if (date > today) continue;
      const v = Math.max(1, Math.min(5, Math.round(s.skill + (r() - 0.55) * 2.6)));
      const test = r() < 0.35;
      grades.push({
        id: `g${id++}`,
        subject: s.name,
        topic: TOPICS[Math.floor(r() * TOPICS.length)],
        mode: test ? (r() < 0.5 ? "Témazáró dolgozat" : "Dolgozat") : MODES[Math.floor(r() * MODES.length)],
        kind: "midyear",
        value: v,
        text: null,
        weight: test ? 200 : 100,
        date,
        recorded: `${date}T14:00:00`,
        teacher: s.teacher,
        conduct: false,
      });
    }
  }
  grades.push({ id: `g${id++}`, subject: "Magatartás", topic: "", mode: "", kind: "halfyear", value: 5, text: "Példás", weight: 100, date: addDays(start, Math.min(40, span)), recorded: `${start}T10:00:00`, teacher: "", conduct: true });
  grades.sort((a, b) => a.date.localeCompare(b.date));

  const lessons: Lesson[] = [];
  const days = weekDays(today, 5);
  const plan = [0, 1, 3, 2, 5, 10, 4, 6, 8, 11, 9, 7];
  days.forEach((date, di) => {
    const count = di === 4 ? 5 : 7;
    for (let i = 0; i < count; i++) {
      const s = SUBJECTS[plan[(i + di * 3) % plan.length]];
      const t0 = 8 * 60 + i * 55;
      const t = (m: number) => `${date}T${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}:00`;
      const cancelled = di === 2 && i === 5;
      const sub = di === 1 && i === 2;
      lessons.push({ id: `l${di}-${i}`, date, start: t(t0), end: t(t0 + 45), index: i + 1, subject: s.name, teacher: s.teacher, substitute: sub ? "Balogh Márta" : "", room: s.room, topic: i === 0 && di === 0 ? "Ismétlés" : "", cancelled, changed: sub });
    }
  });

  const absences: Absence[] = [
    { id: "a1", date: addDays(today, -12), subject: "Fizika", kind: "absence", minutes: 0, justified: "yes", note: "Orvosi igazolás" },
    { id: "a2", date: addDays(today, -9), subject: "Matematika", kind: "late", minutes: 8, justified: "no", note: "" },
    { id: "a3", date: addDays(today, -4), subject: "Történelem", kind: "absence", minutes: 0, justified: "na", note: "" },
  ];
  const homework: Homework[] = [
    { id: "h1", subject: "Matematika", teacher: "Kovács Ágnes", text: "Tankönyv 124. oldal, 5–9. feladat. A függvények ábrázolása.", given: addDays(today, -1), due: addDays(today, 1) },
    { id: "h2", subject: "Angol nyelv", teacher: "Tóth Eszter", text: "Workbook Unit 6, exercises A–C. Learn the new words.", given: today, due: addDays(today, 2) },
    { id: "h3", subject: "Magyar nyelv és irodalom", teacher: "Szabó Péter", text: "Olvasd el a következő fejezetet, és készíts vázlatot.", given: addDays(today, -2), due: addDays(today, 4) },
  ];
  const tests: TestEvent[] = [
    { id: "t1", date: addDays(today, 2), subject: "Fizika", topic: "Newton törvényei", mode: "Témazáró dolgozat", teacher: "Varga Gábor" },
    { id: "t2", date: addDays(today, 6), subject: "Történelem", topic: "Az első világháború", mode: "Dolgozat", teacher: "Nagy László" },
  ];
  return { student: { name: "Minta Diák", school: "Minta Gimnázium (bemutató)", birth: "", className: "10.B" }, grades, lessons, absences, homework, tests, at: now.getTime() };
}
