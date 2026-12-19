/** Live-map presence copy for Wump pins, nearby meetups, and clusters. */

function activityWord(activity?: string | null) {
  if (activity === "walk") return "Walking";
  if (activity === "bike") return "Cycling";
  if (activity === "drive") return "Driving";
  if (activity === "still") return "Still";
  return null;
}

function roleWord(role?: string | null) {
  if (role === "home") return "At home";
  if (role === "work") return "At work";
  if (role === "school") return "At school";
  return null;
}

export type PresencePin = {
  activity?: string | null;
  place_status?: string | null;
  place_name?: string | null;
  place_locality?: string | null;
  label?: string | null;
};

function clip(text: string, max: number) {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return "";
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

/** Short speech-bubble line for a friend pin. Uses only fields already on the live pin. */
export function presenceBubble(pin: PresencePin | null | undefined, max = 28): string | null {
  if (!pin) return null;
  const role = roleWord(pin.place_status);
  const moving = activityWord(pin.activity);
  const where = clip(pin.label || pin.place_name || pin.place_locality || "", 18);
  const bits: string[] = [];
  if (role) bits.push(role);
  else if (moving && moving !== "Still") bits.push(moving);
  const roleName = pin.place_status ? pin.place_status.toLowerCase() : "";
  if (where && where !== role && where.toLowerCase() !== roleName) bits.push(where);
  if (!bits.length && moving === "Still") bits.push("Still");
  const line = bits.join(" · ");
  return line ? clip(line, max) : null;
}

export type NearbyMeet = {
  id: string;
  name: string;
  meters: number;
};

/** Closest live friend inside the hangout radius, for ETA and a meet invite. */
export function closestNearby(people: NearbyMeet[]): NearbyMeet | null {
  if (!people.length) return null;
  return people.slice().sort((a, b) => a.meters - b.meters)[0] ?? null;
}

export function nearbyMeetLine(person: NearbyMeet | null, walkMin: number | null): string | null {
  if (!person) return null;
  const eta = walkMin != null ? ` · ~${walkMin} min walk` : "";
  return `${person.name} is close${eta}`;
}

export function nearbyWalkMinutes(meters: number | null | undefined) {
  if (meters == null || !Number.isFinite(meters) || meters < 0) return null;
  return Math.max(1, Math.round(meters / 80));
}

/** Cluster tap should list people when zooming further would not separate them. */
export function clusterNeedsPicker(zoom: number, spanMeters: number, count: number) {
  if (count < 2) return false;
  if (zoom >= 16.5) return true;
  return Number.isFinite(spanMeters) && spanMeters < 28;
}

export function clusterFaces(names: string[], max = 3) {
  const faces = names
    .map((name) => (name || "?").trim().slice(0, 1).toUpperCase() || "?")
    .slice(0, max);
  return { faces, extra: Math.max(0, names.length - faces.length), count: names.length };
}

export function cameraMovedEnough(
  from: { lat: number; lng: number } | null,
  to: { lat: number; lng: number },
  zoomFrom: number | null,
  zoomTo: number,
) {
  if (!from) return true;
  const dLat = Math.abs(from.lat - to.lat);
  const dLng = Math.abs(from.lng - to.lng);
  const zoomDelta = zoomFrom == null ? 99 : Math.abs(zoomFrom - zoomTo);
  return dLat + dLng > 0.00004 || zoomDelta >= 0.15;
}

export function keyedBasemapFailed(message: string) {
  return /401|403|unauthorized|forbidden|failed to fetch|ajax|style|sprite|glyph/i.test(message);
}
