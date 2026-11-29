// Friends on Nexus Map: pure helpers (who to show, which car, what label, how to animate). No network here.
import { VEHICLES, VEHICLE_COLORS, type VehicleId } from "./navVehicles";

export type FriendRow = {
  user_id: string;
  lat: number;
  lng: number;
  heading?: number | null;
  speed_mps?: number | null;
  meters?: number;
  age_seconds?: number | null;
  activity?: "still" | "walk" | "bike" | "drive" | null;
  visible?: string;
  place_status?: "home" | "work" | "school" | null;
};
export type FriendPin = {
  id: string;
  name: string;
  lat: number;
  lng: number;
  heading: number;
  moving: boolean;
  vehicle: VehicleId;
  color: string;
  meters: number;
  ageS: number;
  activity: NonNullable<FriendRow["activity"]>;
  place: "home" | "work" | "school" | null;
};

// the cars a friend can be given (no taxi: that one is a fixed yellow; no arrow/orb: those are navigation markers)
const CARS: VehicleId[] = ["sedan", "sports", "suv", "truck", "taxi"];

/** Small stable hash of an id (FNV-1a). */
export function hashId(id: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** The same friend always gets the same car and colour on every device. Cycling and walking get their own icons. */
export function friendLook(id: string, activity?: FriendRow["activity"]): { vehicle: VehicleId; color: string } {
  const h = hashId(id);
  const color = VEHICLE_COLORS[(h >>> 3) % VEHICLE_COLORS.length];
  if (activity === "bike") return { vehicle: "moto", color };
  if (activity === "walk") return { vehicle: "orb", color };
  const vehicle = CARS[h % CARS.length];
  return { vehicle: VEHICLES.some((v) => v.id === vehicle) ? vehicle : "sedan", color };
}

/** Name above the car: display name, else @username, else "Friend". Capped so labels stay small. */
export function friendName(p?: { display_name?: string | null; username?: string | null } | null, max = 16): string {
  const raw = (p?.display_name || "").trim() || (p?.username ? `@${p.username.trim()}` : "") || "Friend";
  return raw.length > max ? `${raw.slice(0, max - 1)}…` : raw;
}

const validCoord = (lat: unknown, lng: unknown) => typeof lat === "number" && typeof lng === "number" && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && (lat !== 0 || lng !== 0);

/**
 * Turns presence rows into pins. Keeps friends/family (accepted friends, or anyone not shared with "everyone"), hides rows
 * that are stale or have bad coordinates, and sorts nearest first.
 */
export function toPins(
  rows: FriendRow[],
  opts: { profiles: Record<string, { display_name?: string | null; username?: string | null } | undefined>; friendIds: ReadonlySet<string>; maxAgeS?: number; limit?: number },
): FriendPin[] {
  const maxAge = opts.maxAgeS ?? 20 * 60;
  const out: FriendPin[] = [];
  for (const r of rows) {
    if (!validCoord(r.lat, r.lng)) continue;
    const age = r.age_seconds ?? 0;
    if (age > maxAge) continue;
    if (r.visible === "everyone" && !opts.friendIds.has(r.user_id)) continue; // strangers don't get a car on your map
    const activity = r.activity ?? ((r.speed_mps ?? 0) > 4 ? "drive" : (r.speed_mps ?? 0) > 0.8 ? "walk" : "still");
    const look = friendLook(r.user_id, activity);
    out.push({
      id: r.user_id,
      name: friendName(opts.profiles[r.user_id]),
      lat: r.lat,
      lng: r.lng,
      heading: typeof r.heading === "number" && Number.isFinite(r.heading) && r.heading >= 0 ? r.heading : 0,
      moving: activity !== "still",
      vehicle: look.vehicle,
      color: look.color,
      meters: r.meters ?? 0,
      ageS: age,
      activity,
      place: r.place_status ?? null,
    });
  }
  out.sort((a, b) => a.meters - b.meters);
  return out.slice(0, opts.limit ?? 40);
}

/** "120 m away" / "2.4 km away" / "1.5 mi away", plus a freshness hint when the location is a few minutes old. */
export function friendSub(p: Pick<FriendPin, "meters" | "ageS" | "place" | "activity">, units: "km" | "mi"): string {
  const d = p.meters;
  const dist =
    units === "mi"
      ? d * 3.28084 < 500
        ? `${Math.max(10, Math.round((d * 3.28084) / 10) * 10)} ft`
        : `${(d / 1609.344).toFixed(d / 1609.344 < 10 ? 1 : 0)} mi`
      : d < 950
        ? `${Math.max(10, Math.round(d / 10) * 10)} m`
        : `${(d / 1000).toFixed(d < 10_000 ? 1 : 0)} km`;
  const where = p.place ? ` · at ${p.place}` : "";
  const age = p.ageS > 180 ? ` · ${Math.round(p.ageS / 60)} min ago` : "";
  return `${dist} away${where}${age}`;
}

/** One animation step of a marker towards its target: eased, never overshoots, snaps when very close or very far. */
export function stepToward(cur: { lat: number; lng: number }, to: { lat: number; lng: number }, dtMs: number, durMs = 1800): { lat: number; lng: number; done: boolean } {
  const jump = Math.abs(to.lat - cur.lat) > 0.05 || Math.abs(to.lng - cur.lng) > 0.05; // >5 km: no glide across the map
  if (jump) return { lat: to.lat, lng: to.lng, done: true };
  const k = Math.min(1, dtMs / durMs);
  const lat = cur.lat + (to.lat - cur.lat) * k;
  const lng = cur.lng + (to.lng - cur.lng) * k;
  const done = Math.abs(to.lat - lat) < 1e-7 && Math.abs(to.lng - lng) < 1e-7;
  return done ? { lat: to.lat, lng: to.lng, done: true } : { lat, lng, done: false };
}
