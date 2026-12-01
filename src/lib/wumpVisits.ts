/** Visits you write yourself. A visit is not a friend's live pin and not Find My. */

export type Visit = {
  id: string;
  name: string;
  note: string;
  day: string;
  lat: number | null;
  lng: number | null;
  at: number;
};

function pointOk(lat: number, lng: number) {
  return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
}

export function addVisit(list: Visit[], visit: { name: string; note: string; day: string; lat: number | null; lng: number | null }, now: number): { list: Visit[]; error: string | null } {
  const name = visit.name.trim().slice(0, 80);
  if (!name) return { list, error: "Name the place." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(visit.day)) return { list, error: "Use a real day, YYYY-MM-DD." };
  const hasLat = visit.lat != null;
  const hasLng = visit.lng != null;
  if (hasLat !== hasLng) return { list, error: "A spot needs both latitude and longitude, or neither." };
  if (hasLat && hasLng && !pointOk(visit.lat as number, visit.lng as number)) return { list, error: "Those coordinates are not on the map." };
  const next: Visit = {
    id: `visit-${now}`,
    name,
    note: visit.note.trim().slice(0, 200),
    day: visit.day,
    lat: hasLat ? (visit.lat as number) : null,
    lng: hasLng ? (visit.lng as number) : null,
    at: now,
  };
  return { list: [next, ...list].slice(0, 40), error: null };
}
