/** Notes on a trip you already planned. Minutes are compared only when both numbers exist. */

export type TripNote = {
  id: string;
  from: string;
  to: string;
  note: string;
  limitMin: number | null;
  actualMin: number | null;
  at: number;
};

export function addTripNote(
  list: TripNote[],
  note: { from: string; to: string; note: string; limitMin: number | null; actualMin: number | null },
  now: number,
): { list: TripNote[]; error: string | null } {
  const from = note.from.trim().slice(0, 80);
  const to = note.to.trim().slice(0, 80);
  if (!from || !to) return { list, error: "Name both ends of the trip." };
  const limit = note.limitMin;
  const actual = note.actualMin;
  if (limit != null && (!Number.isFinite(limit) || limit <= 0)) return { list, error: "The limit has to be a number of minutes." };
  if (actual != null && (!Number.isFinite(actual) || actual <= 0)) return { list, error: "The journey time has to be a number of minutes." };
  const next: TripNote = { id: `note-${now}`, from, to, note: note.note.trim().slice(0, 280), limitMin: limit, actualMin: actual, at: now };
  return { list: [next, ...list.filter((row) => !(row.from === from && row.to === to && row.note === next.note))].slice(0, 30), error: null };
}

export function overLimit(note: TripNote) {
  if (note.limitMin == null || note.actualMin == null) return null;
  return note.actualMin > note.limitMin ? note.actualMin - note.limitMin : 0;
}
