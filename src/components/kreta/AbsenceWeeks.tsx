"use client";

import { absenceWeeks } from "@/lib/kretaWeek";
import type { KretaData } from "@/lib/kreta/types";

export default function AbsenceWeeks({ data }: { data: KretaData }) {
  const weeks = absenceWeeks(data.absences.map((row) => ({
    date: row.date,
    subject: row.subject,
    kind: row.kind,
    minutes: row.minutes,
    justified: row.justified,
  })));
  if (!weeks.length) return null;
  return (
    <section className="rounded-2xl border border-[var(--k-line)] bg-[var(--k-surface)] p-4">
      <h2 className="text-sm font-semibold">By week</h2>
      <ul className="mt-2 space-y-2 text-sm">
        {weeks.slice(0, 6).map((week) => (
          <li key={week.week}>
            Week of {week.week}: {week.absences} absent, {week.late} late, {week.unjustified} unjustified, {week.minutes} min. {week.subjects.join(", ")}
          </li>
        ))}
      </ul>
    </section>
  );
}
