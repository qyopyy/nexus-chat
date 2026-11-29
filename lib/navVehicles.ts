// Top-down vehicle markers for Nexus Map navigation. Every drawing points UP (front at the top) in a 48x96 box,
// so the map just rotates the whole thing to the heading.
export type VehicleId = "arrow" | "sedan" | "sports" | "suv" | "taxi" | "truck" | "moto" | "orb";
export type Vehicle = { id: VehicleId; label: string; fixedColor?: string; scale: number };

export const VEHICLES: Vehicle[] = [
  { id: "arrow", label: "Arrow", scale: 0.55 },
  { id: "sedan", label: "Sedan", scale: 0.62 },
  { id: "sports", label: "Sports", scale: 0.62 },
  { id: "suv", label: "SUV", scale: 0.66 },
  { id: "taxi", label: "Taxi", fixedColor: "#facc15", scale: 0.62 },
  { id: "truck", label: "Pickup", scale: 0.66 },
  { id: "moto", label: "Moto", scale: 0.6 },
  { id: "orb", label: "Orb", scale: 0.55 },
];

export const VEHICLE_COLORS = ["#3b82f6", "#ef4444", "#f8fafc", "#0f172a", "#94a3b8", "#22c55e", "#f97316", "#a855f7"] as const;
export const DEFAULT_VEHICLE: { id: VehicleId; color: string } = { id: "sedan", color: "#3b82f6" };

export function isVehicleId(v: unknown): v is VehicleId {
  return typeof v === "string" && VEHICLES.some((x) => x.id === v);
}
export function isHexColor(v: unknown): v is string {
  return typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v);
}

/** Slightly darker version of a #rrggbb colour, for panels and shading. */
export function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(v * k)));
  const r = f((n >> 16) & 255);
  const g = f((n >> 8) & 255);
  const b = f(n & 255);
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

const GLASS = "#0b1b33";
const wheel = (x: number, y: number) => `<rect x="${x}" y="${y}" width="6" height="14" rx="2.5" fill="#05080f"/>`;

/** The inner SVG (48x96 viewBox) for a vehicle in a body colour. */
export function vehicleSvg(id: VehicleId, color: string): string {
  const c = isHexColor(color) ? color : DEFAULT_VEHICLE.color;
  const dark = shade(c, 0.72);
  const light = shade(c, 1.18);
  const head = `<rect x="12" y="6" width="7" height="3.5" rx="1.7" fill="#fef9c3"/><rect x="29" y="6" width="7" height="3.5" rx="1.7" fill="#fef9c3"/>`;
  const tail = `<rect x="12" y="86.5" width="7" height="3" rx="1.4" fill="#ef4444"/><rect x="29" y="86.5" width="7" height="3" rx="1.4" fill="#ef4444"/>`;
  const mirrors = (y: number, w = 4) => `<rect x="${8 - w}" y="${y}" width="${w}" height="5" rx="2" fill="${dark}"/><rect x="40" y="${y}" width="${w}" height="5" rx="2" fill="${dark}"/>`;
  let body: string;
  switch (id) {
    case "arrow":
      return `<path d="M24 5 L43 86 L24 70 L5 86 Z" fill="${c}" stroke="#fff" stroke-width="4" stroke-linejoin="round"/><path d="M24 20 L33 70 L24 62 Z" fill="${light}" opacity=".55"/>`;
    case "orb":
      return `<path d="M24 2 L40 40 A22 22 0 1 1 8 40 Z" fill="${c}" opacity=".28"/><circle cx="24" cy="56" r="15" fill="${c}" stroke="#fff" stroke-width="4.5"/><circle cx="24" cy="56" r="5.5" fill="#fff"/>`;
    case "moto":
      return `<rect x="21" y="6" width="6" height="22" rx="3" fill="#05080f"/><rect x="21" y="70" width="6" height="20" rx="3" fill="#05080f"/><path d="M24 24 C33 26 34 46 31 62 C30 70 18 70 17 62 C14 46 15 26 24 24 Z" fill="${c}" stroke="#05080f" stroke-width="1.4"/><rect x="9" y="25" width="30" height="4" rx="2" fill="#05080f"/><rect x="6.5" y="23.5" width="5" height="7" rx="2.5" fill="#05080f"/><rect x="36.5" y="23.5" width="5" height="7" rx="2.5" fill="#05080f"/><circle cx="24" cy="45" r="8" fill="${GLASS}"/><circle cx="24" cy="38" r="5.5" fill="#f1f5f9" stroke="#05080f" stroke-width="1.2"/><rect x="21" y="9" width="6" height="3" rx="1.5" fill="#fef9c3"/>`;
    case "sports":
      body = `<path d="M24 3 C34 3 40 14 41 30 L42 62 C42 78 38 90 24 92 C10 90 6 78 6 62 L7 30 C8 14 14 3 24 3 Z" fill="${c}" stroke="${dark}" stroke-width="1.2"/><rect x="21.5" y="4" width="5" height="86" fill="#fff" opacity=".85"/><path d="M12 28 C13 24 18 22 24 22 C30 22 35 24 36 28 L35 38 L13 38 Z" fill="${GLASS}"/><path d="M13 62 L35 62 L33 74 C30 76 18 76 15 74 Z" fill="${GLASS}"/><rect x="10" y="38" width="28" height="24" rx="5" fill="${dark}" opacity=".45"/><rect x="6" y="84" width="36" height="5" rx="2" fill="${dark}"/>`;
      return `${wheel(2, 20)}${wheel(40, 20)}${wheel(2, 62)}${wheel(40, 62)}${body}<rect x="11" y="8" width="8" height="3" rx="1.5" fill="#fef9c3"/><rect x="29" y="8" width="8" height="3" rx="1.5" fill="#fef9c3"/>${mirrors(31, 3)}`;
    case "suv":
      body = `<rect x="7" y="3" width="34" height="90" rx="12" fill="${c}" stroke="${dark}" stroke-width="1.2"/><path d="M12 24 C13 21 18 20 24 20 C30 20 35 21 36 24 L35 33 L13 33 Z" fill="${GLASS}"/><rect x="12" y="35" width="24" height="38" rx="5" fill="${light}" stroke="${dark}" stroke-width="1"/><rect x="14" y="37" width="2.4" height="34" rx="1.2" fill="${dark}"/><rect x="31.6" y="37" width="2.4" height="34" rx="1.2" fill="${dark}"/><path d="M14 76 L34 76 L33 84 L15 84 Z" fill="${GLASS}"/>`;
      return `${wheel(2, 14)}${wheel(40, 14)}${wheel(2, 66)}${wheel(40, 66)}${body}${head}${tail}${mirrors(26)}`;
    case "truck":
      body = `<rect x="8" y="3" width="32" height="90" rx="9" fill="${c}" stroke="${dark}" stroke-width="1.2"/><path d="M12 22 C13 19 18 18 24 18 C30 18 35 19 36 22 L35 31 L13 31 Z" fill="${GLASS}"/><rect x="11" y="33" width="26" height="12" rx="3" fill="${dark}" opacity=".6"/><rect x="11" y="48" width="26" height="40" rx="3" fill="${dark}"/><rect x="13" y="50" width="22" height="36" rx="2" fill="#1e293b"/><path d="M13 58 H35 M13 66 H35 M13 74 H35" stroke="#334155" stroke-width="1.6"/>`;
      return `${wheel(3, 12)}${wheel(39, 12)}${wheel(3, 68)}${wheel(39, 68)}${body}${head}${tail}${mirrors(23)}`;
    case "taxi":
      body = `<rect x="9" y="4" width="30" height="88" rx="12" fill="${c}" stroke="${dark}" stroke-width="1.2"/><path d="M13 26 C14 23 19 22 24 22 C29 22 34 23 35 26 L34 35 L14 35 Z" fill="${GLASS}"/><rect x="13" y="37" width="22" height="22" rx="6" fill="${light}" stroke="${dark}" stroke-width="1"/><path d="M14 63 L34 63 L33 76 L15 76 Z" fill="${GLASS}"/><rect x="16" y="43" width="16" height="9" rx="2" fill="#fff" stroke="#05080f" stroke-width="1.2"/><path d="M9 47 H39 M21.5 33 V37" stroke="#05080f" stroke-width="0" />`;
      return `${wheel(3, 14)}${wheel(39, 14)}${wheel(3, 66)}${wheel(39, 66)}${body}${head}${tail}${mirrors(28)}<path d="M9 52 H39" stroke="#05080f" stroke-width="2" stroke-dasharray="4 4"/>`;
    case "sedan":
    default:
      body = `<rect x="9" y="4" width="30" height="88" rx="13" fill="${c}" stroke="${dark}" stroke-width="1.2"/><path d="M13 26 C14 23 19 22 24 22 C29 22 34 23 35 26 L34 36 L14 36 Z" fill="${GLASS}"/><rect x="13" y="38" width="22" height="20" rx="6" fill="${light}" stroke="${dark}" stroke-width="1"/><path d="M14 62 L34 62 L33 75 L15 75 Z" fill="${GLASS}"/>`;
      return `${wheel(3, 14)}${wheel(39, 14)}${wheel(3, 66)}${wheel(39, 66)}${body}${head}${tail}${mirrors(28)}`;
  }
}

/** HTML for a Leaflet divIcon: the rotating wrapper holds the vehicle. */
export function vehicleHtml(id: VehicleId, color: string, size = 1): string {
  const v = VEHICLES.find((x) => x.id === id) ?? VEHICLES[1];
  const col = v.fixedColor ?? color;
  const w = Math.round(48 * v.scale * size);
  const h = Math.round(96 * v.scale * size);
  return `<div class="nx-veh" style="width:${w}px;height:${h}px;will-change:transform;transition:transform .35s linear;filter:drop-shadow(0 3px 5px rgba(0,0,0,.55))"><svg viewBox="0 0 48 96" width="${w}" height="${h}" xmlns="http://www.w3.org/2000/svg">${vehicleSvg(id, col)}</svg></div>`;
}
export function vehicleBox(id: VehicleId, size = 1): [number, number] {
  const v = VEHICLES.find((x) => x.id === id) ?? VEHICLES[1];
  return [Math.round(48 * v.scale * size), Math.round(96 * v.scale * size)];
}
