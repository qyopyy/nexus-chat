/** The lesson happening now, or the next one that is not cancelled. */

export type LessonSlot = {
  id: string;
  subject: string;
  start: string;
  end: string;
  room: string;
  cancelled: boolean;
};

export type NextLesson = {
  id: string;
  subject: string;
  start: string;
  end: string;
  room: string;
  state: "now" | "next";
};

export function nextLesson(lessons: LessonSlot[], now: number): NextLesson | null {
  const open = lessons
    .filter((lesson) => !lesson.cancelled && Number.isFinite(Date.parse(lesson.start)) && Number.isFinite(Date.parse(lesson.end)))
    .sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
  const current = open.find((lesson) => Date.parse(lesson.start) <= now && now < Date.parse(lesson.end));
  const pick = current ?? open.find((lesson) => Date.parse(lesson.start) > now);
  if (!pick) return null;
  return {
    id: pick.id,
    subject: pick.subject,
    start: pick.start,
    end: pick.end,
    room: pick.room,
    state: current ? "now" : "next",
  };
}
