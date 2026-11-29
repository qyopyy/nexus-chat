// Plain data shapes for Nexus KRÉTA. Everything the screens need, already tidied from what e-KRÉTA sends.
export type GradeKind = "midyear" | "halfyear" | "endyear" | "quarter" | "other";

export type Grade = {
  id: string;
  subject: string;
  topic: string;
  /** what kind of mark: a test, an oral answer… (as the teacher entered it) */
  mode: string;
  kind: GradeKind;
  /** 1–5, or null for a written evaluation such as "Példás" */
  value: number | null;
  text: string | null;
  /** percent: 100 is a normal mark, 200 a double-weight test */
  weight: number;
  /** the day it was earned, YYYY-MM-DD */
  date: string;
  /** when the teacher entered it, ISO */
  recorded: string;
  teacher: string;
  /** behaviour/diligence marks are kept out of the averages */
  conduct: boolean;
};

export type Lesson = {
  id: string;
  date: string; // YYYY-MM-DD
  start: string; // ISO
  end: string; // ISO
  index: number | null;
  subject: string;
  teacher: string;
  substitute: string;
  room: string;
  topic: string;
  cancelled: boolean;
  /** a teacher has been swapped or the room changed */
  changed: boolean;
};

export type Absence = {
  id: string;
  date: string;
  subject: string;
  kind: "absence" | "late" | "other";
  minutes: number;
  justified: "yes" | "no" | "na";
  note: string;
};

export type Homework = { id: string; subject: string; teacher: string; text: string; given: string; due: string };
export type TestEvent = { id: string; date: string; subject: string; topic: string; mode: string; teacher: string };

export type Student = { name: string; school: string; birth: string; className: string };

export type KretaData = {
  student: Student | null;
  grades: Grade[];
  lessons: Lesson[];
  absences: Absence[];
  homework: Homework[];
  tests: TestEvent[];
  at: number;
};
export const EMPTY_DATA: KretaData = { student: null, grades: [], lessons: [], absences: [], homework: [], tests: [], at: 0 };
