/** Absence weeks from marks the school already sent. Weeks are Monday-start, UTC. */

export type AbsenceRow = {
  date: string;
  subject: string;
  kind: "absence" | "late" | "other";
  minutes: number;
  justified: "yes" | "no" | "na";
};

function weekStart(date: string) {
  const t = Date.parse(`${date}T00:00:00Z`);
  if (!Number.isFinite(t)) return null;
  const day = new Date(t).getUTCDay();
  const mondayOffset = day === 0 ? 6 : day - 1;
  return new Date(t - mondayOffset * 86_400_000).toISOString().slice(0, 10);
}

export function absenceWeeks(rows: AbsenceRow[]) {
  const weeks = new Map<string, { week: string; absences: number; late: number; unjustified: number; minutes: number; subjects: string[] }>();
  for (const row of rows) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(row.date)) continue;
    const week = weekStart(row.date);
    if (!week) continue;
    const slot = weeks.get(week) ?? { week, absences: 0, late: 0, unjustified: 0, minutes: 0, subjects: [] };
    if (row.kind === "late") slot.late += 1;
    else if (row.kind === "absence") slot.absences += 1;
    if (row.justified === "no") slot.unjustified += 1;
    if (Number.isFinite(row.minutes) && row.minutes > 0) slot.minutes += row.minutes;
    const subject = row.subject.trim();
    if (subject && !slot.subjects.includes(subject)) slot.subjects.push(subject);
    weeks.set(week, slot);
  }
  return [...weeks.values()].sort((a, b) => (a.week < b.week ? 1 : -1));
}
