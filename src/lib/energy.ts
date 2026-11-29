// Nexus Map route energy model. Estimates only: it knows distance, trip time (→ average speed) and the number of
// manoeuvres, not hills, traffic, weather or your driving. Good enough to rank alternative routes and show a ballpark.

export type Powertrain = "petrol" | "diesel" | "hybrid" | "electric";
export const POWERTRAINS: { id: Powertrain; label: string; emoji: string; hint: string }[] = [
  { id: "petrol", label: "Petrol", emoji: "⛽", hint: "Normal petrol car" },
  { id: "diesel", label: "Diesel", emoji: "🛢️", hint: "Diesel car" },
  { id: "hybrid", label: "Hybrid", emoji: "🔋", hint: "Hybrid (petrol + battery)" },
  { id: "electric", label: "Electric", emoji: "⚡", hint: "Fully electric" },
];
export const isPowertrain = (v: unknown): v is Powertrain => v === "petrol" || v === "diesel" || v === "hybrid" || v === "electric";

export type RouteBias = "fastest" | "balanced" | "eco";
export const ROUTE_BIASES: { id: RouteBias; label: string; hint: string; cap: number }[] = [
  { id: "fastest", label: "Fastest", hint: "Always the quickest route", cap: 0 },
  { id: "balanced", label: "Balanced", hint: "Saves energy if it costs under 10% more time", cap: 0.1 },
  { id: "eco", label: "Eco", hint: "Saves the most energy, up to 25% more time", cap: 0.25 },
];
export const isRouteBias = (v: unknown): v is RouteBias => v === "fastest" || v === "balanced" || v === "eco";

/** Consumption per 100 km at 90 km/h on flat road: litres (petrol, diesel, hybrid) or kWh (electric). */
const BASE: Record<Powertrain, number> = { petrol: 6.2, diesel: 5.0, hybrid: 4.6, electric: 16 };
/** Extra use per manoeuvre (junction, turn, stop) in the same unit. */
const PER_STOP: Record<Powertrain, number> = { petrol: 0.014, diesel: 0.011, hybrid: 0.005, electric: 0.007 };
/** Kilograms of CO₂ per litre / per kWh (EU grid average; varies a lot by country). */
const CO2: Record<Powertrain, number> = { petrol: 2.31, diesel: 2.68, hybrid: 2.31, electric: 0.25 };
const SPEEDS = [10, 20, 30, 50, 70, 90, 110, 130];
const FACTOR: Record<Powertrain, number[]> = {
  petrol: [2.3, 1.7, 1.35, 1.1, 0.95, 1, 1.25, 1.65],
  diesel: [2.1, 1.55, 1.25, 1.05, 0.92, 1, 1.22, 1.6],
  hybrid: [0.62, 0.52, 0.55, 0.66, 0.84, 1, 1.28, 1.7],
  electric: [0.78, 0.7, 0.7, 0.78, 0.9, 1, 1.32, 1.8],
};

/** Speed factor at an average speed (km/h), linear between table points. */
export function speedFactor(pt: Powertrain, kmh: number): number {
  const f = FACTOR[pt];
  const v = Math.max(SPEEDS[0], Math.min(SPEEDS[SPEEDS.length - 1], Number.isFinite(kmh) ? kmh : 50));
  for (let i = 1; i < SPEEDS.length; i++) {
    if (v <= SPEEDS[i]) {
      const t = (v - SPEEDS[i - 1]) / (SPEEDS[i] - SPEEDS[i - 1]);
      return f[i - 1] + (f[i] - f[i - 1]) * t;
    }
  }
  return f[f.length - 1];
}

export type RouteLike = { distance: number; duration: number; steps?: unknown[] };
export type Energy = {
  amount: number; // litres or kWh for the whole route
  unit: "L" | "kWh";
  per100: number;
  co2Kg: number;
  avgKmh: number;
};

export function unitOf(pt: Powertrain): "L" | "kWh" {
  return pt === "electric" ? "kWh" : "L";
}

/** Energy for one route. Long routes mix speeds, so each ~step is not modelled: the average speed is what we have. */
export function routeEnergy(r: RouteLike, pt: Powertrain): Energy {
  const km = Math.max(0, r.distance) / 1000;
  const avgKmh = r.duration > 0 ? (r.distance / r.duration) * 3.6 : 0;
  const stops = Array.isArray(r.steps) ? Math.max(0, r.steps.length - 2) : 0;
  const per100 = BASE[pt] * speedFactor(pt, avgKmh);
  const amount = (per100 * km) / 100 + stops * PER_STOP[pt];
  return {
    amount,
    unit: unitOf(pt),
    per100: km > 0 ? (amount / km) * 100 : per100,
    co2Kg: amount * CO2[pt],
    avgKmh,
  };
}

/** Picks the route to recommend: lowest energy among those no more than `cap` slower than the fastest. */
export function pickRoute(routes: RouteLike[], pt: Powertrain, bias: RouteBias): number {
  if (routes.length === 0) return -1;
  let fastest = 0;
  routes.forEach((r, i) => {
    if (r.duration < routes[fastest].duration) fastest = i;
  });
  const cap = ROUTE_BIASES.find((b) => b.id === bias)?.cap ?? 0;
  if (cap === 0) return fastest;
  const limit = routes[fastest].duration * (1 + cap);
  let best = fastest;
  let bestE = routeEnergy(routes[fastest], pt).amount;
  routes.forEach((r, i) => {
    if (r.duration > limit) return;
    const e = routeEnergy(r, pt).amount;
    if (e < bestE * 0.97) {
      best = i;
      bestE = e;
    }
  });
  return best;
}

// ---- electric: battery
export type EvPrefs = { batteryKwh: number; socPct: number };
export const DEFAULT_EV: EvPrefs = { batteryKwh: 60, socPct: 80 };
export const EV_RESERVE_PCT = 10;

/** Percent of the battery left on arrival, and whether the trip stays above the reserve. */
export function arrivalBattery(e: Energy, ev: EvPrefs): { pct: number; ok: boolean; usableKm: number } {
  const used = (e.amount / Math.max(1, ev.batteryKwh)) * 100;
  const pct = ev.socPct - used;
  const perKm = e.per100 / 100;
  const usableKm = perKm > 0 ? (((ev.socPct - EV_RESERVE_PCT) / 100) * ev.batteryKwh) / perKm : Infinity;
  return { pct, ok: pct >= EV_RESERVE_PCT, usableKm };
}

// ---- formatting
export function fmtEnergy(e: Energy): string {
  const v = e.amount;
  return `${v < 10 ? v.toFixed(1) : Math.round(v)} ${e.unit}`;
}
export function fmtPer100(e: Energy, units: "km" | "mi"): string {
  if (units === "mi") {
    // mpg (UK/US differ; US) for fuel, mi/kWh for electric
    const kmPerUnit = 100 / e.per100;
    if (e.unit === "kWh") return `${(kmPerUnit / 1.609344).toFixed(1)} mi/kWh`;
    return `${((kmPerUnit * 3.785411784) / 1.609344).toFixed(0)} mpg`;
  }
  return `${e.per100.toFixed(1)} ${e.unit}/100 km`;
}
export function fmtCo2(kg: number): string {
  return kg < 10 ? `${kg.toFixed(1)} kg CO₂` : `${Math.round(kg)} kg CO₂`;
}

/** Drops alternatives that are practically the same route (within 15 s and 150 m of one already kept). Keeps order. */
export function dedupeRoutes<T extends { distance: number; duration: number }>(routes: T[]): T[] {
  const out: T[] = [];
  for (const r of routes) {
    if (out.some((k) => Math.abs(k.duration - r.duration) <= 15 && Math.abs(k.distance - r.distance) <= 150)) continue;
    out.push(r);
  }
  return out;
}
