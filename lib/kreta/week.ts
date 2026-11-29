// Dates for the timetable. Everything is a plain YYYY-MM-DD in the school's (local) time, so no time-zone surprises.
export const ymd = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const fromYmd = (s: string): Date => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0);
};
export const addDays = (s: string, n: number): string => {
  const d = fromYmd(s);
  d.setDate(d.getDate() + n);
  return ymd(d);
};
/** Monday of the week that contains `s`. */
export const weekStart = (s: string): string => {
  const d = fromYmd(s);
  return addDays(s, -((d.getDay() + 6) % 7));
};
export const weekDays = (s: string, n = 5): string[] => Array.from({ length: n }, (_, i) => addDays(weekStart(s), i));
export const daysBetween = (a: string, b: string): number => Math.round((fromYmd(b).getTime() - fromYmd(a).getTime()) / 86_400_000);
export const hhmm = (iso: string): string => {
  const m = /T(\d{2}):(\d{2})/.exec(iso);
  return m ? `${m[1]}:${m[2]}` : "";
};
const HU_DAYS = ["vasárnap", "hétfő", "kedd", "szerda", "csütörtök", "péntek", "szombat"];
const EN_DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export const dayName = (s: string, hu: boolean): string => (hu ? HU_DAYS : EN_DAYS)[fromYmd(s).getDay()];
export const shortDate = (s: string): string => `${Number(s.slice(5, 7))}.${Number(s.slice(8, 10))}.`;
