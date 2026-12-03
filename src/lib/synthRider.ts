/** Synth Rider catalog: maps, bikes, coins, and the account save kept on this device. */

export type RiderMap = {
  id: string;
  name: string;
  level: number;
  target: number;
  line: string;
  sky: [string, string, string];
  sun: string;
  amp: number;
  freq: number;
  speed: number;
  slack: number;
};

export type RiderBike = {
  id: string;
  name: string;
  color: string;
  price: number;
  climb: number;
  pay: number;
};

export type RiderSave = {
  coins: number;
  best: number;
  bikes: string[];
  cleared: string[];
  bike: string;
  map: string;
};

export type RiderRules = { coinMultiplier: number; featured: string };

export const RIDER_MAPS: RiderMap[] = [
  { id: "night", name: "Night wire", level: 1, target: 20, line: "#ff4df0", sky: ["#14001f", "#3a0a4a", "#ff2bd6"], sun: "#ffb4a2", amp: 0.16, freq: 0.0075, speed: 260, slack: 46 },
  { id: "sunset", name: "Sunset bay", level: 2, target: 40, line: "#ffb020", sky: ["#2b1055", "#ff4f9a", "#ffb347"], sun: "#ffe08a", amp: 0.2, freq: 0.009, speed: 300, slack: 40 },
  { id: "rain", name: "Grid rain", level: 3, target: 70, line: "#38e8ff", sky: ["#031525", "#0b3a4a", "#123"], sun: "#9ff", amp: 0.22, freq: 0.011, speed: 340, slack: 34 },
  { id: "outrun", name: "Outrun highway", level: 4, target: 100, line: "#ff2bd6", sky: ["#1a0530", "#ff2bd6", "#12081c"], sun: "#fff", amp: 0.24, freq: 0.013, speed: 390, slack: 30 },
];

export const RIDER_BIKES: RiderBike[] = [
  { id: "stock", name: "Stock neon", color: "#7cff6b", price: 0, climb: 1, pay: 1 },
  { id: "comet", name: "Violet comet", color: "#c4b5fd", price: 200, climb: 1.15, pay: 1 },
  { id: "sun", name: "Gold sun", color: "#ffd45a", price: 500, climb: 1.05, pay: 1.5 },
  { id: "ghost", name: "Party ghost", color: "#ffffff", price: 800, climb: 1.25, pay: 1.25 },
];

export const mapById = (id: string) => RIDER_MAPS.find((m) => m.id === id) ?? RIDER_MAPS[0];
export const bikeById = (id: string) => RIDER_BIKES.find((b) => b.id === id) ?? RIDER_BIKES[0];

export function freshSave(): RiderSave {
  return { coins: 0, best: 0, bikes: ["stock"], cleared: [], bike: "stock", map: "night" };
}

export function loadRider(userId: string): RiderSave {
  try {
    const raw = localStorage.getItem(saveKey(userId));
    if (!raw) return freshSave();
    const p = JSON.parse(raw) as Partial<RiderSave>;
    const base = freshSave();
    const owned = Array.isArray(p.bikes) ? p.bikes.filter((id) => RIDER_BIKES.some((b) => b.id === id)) : [];
    return withOwnedBike({
      coins: Math.max(0, Math.floor(Number(p.coins) || 0)),
      best: Math.max(0, Math.floor(Number(p.best) || 0)),
      bikes: owned.length ? owned : base.bikes,
      cleared: Array.isArray(p.cleared) ? p.cleared.filter((id) => RIDER_MAPS.some((m) => m.id === id)) : [],
      bike: RIDER_BIKES.some((b) => b.id === p.bike) ? (p.bike as string) : "stock",
      map: RIDER_MAPS.some((m) => m.id === p.map) ? (p.map as string) : "night",
    });
  } catch {
    return freshSave();
  }
}

function withOwnedBike(save: RiderSave): RiderSave {
  if (save.bikes.includes(save.bike)) return save;
  return { ...save, bike: save.bikes[0] ?? "stock" };
}

export const RIDER_SAVE_EVENT = "nx-rider-save";

export function saveRider(userId: string, save: RiderSave) {
  try {
    localStorage.setItem(saveKey(userId), JSON.stringify(save));
  } catch {
    /* private mode */
  }
  if (typeof window !== "undefined") window.dispatchEvent(new Event(RIDER_SAVE_EVENT));
}

export function loadRules(): RiderRules {
  try {
    const raw = localStorage.getItem(RULES_KEY);
    const p = raw ? (JSON.parse(raw) as Partial<RiderRules>) : {};
    const mult = Number(p.coinMultiplier);
    return {
      coinMultiplier: Number.isFinite(mult) && mult > 0 && mult <= 5 ? mult : 1,
      featured: RIDER_MAPS.some((m) => m.id === p.featured) ? (p.featured as string) : "night",
    };
  } catch {
    return { coinMultiplier: 1, featured: "night" };
  }
}

export function saveRules(rules: RiderRules) {
  try {
    localStorage.setItem(RULES_KEY, JSON.stringify(rules));
  } catch {
    /* private mode */
  }
  if (typeof window !== "undefined") window.dispatchEvent(new Event(RIDER_SAVE_EVENT));
}

const saveKey = (userId: string) => `nx.rider.profile.${userId || "local"}`;
const RULES_KEY = "nx.rider.rules";

/** A map is open when it is level 1, already cleared, or the previous level is cleared. */
export function mapOpen(save: RiderSave, map: RiderMap): boolean {
  if (map.level <= 1) return true;
  const prev = RIDER_MAPS.find((m) => m.level === map.level - 1);
  return !!prev && save.cleared.includes(prev.id);
}

export function gateCoins(bike: RiderBike, rules: RiderRules): number {
  return Math.max(1, Math.round(bike.pay * rules.coinMultiplier));
}

export function clearBonus(map: RiderMap, bike: RiderBike, rules: RiderRules): number {
  return Math.round(map.target * bike.pay * rules.coinMultiplier);
}

/** Buy a bike if it is not owned and the wallet covers the price. */
export function buyBike(save: RiderSave, bike: RiderBike): RiderSave | null {
  if (save.bikes.includes(bike.id) || save.coins < bike.price) return null;
  return { ...save, coins: save.coins - bike.price, bikes: [...save.bikes, bike.id], bike: bike.id };
}

/** Finish a run: coins for gates, a clear bonus the first time the target is met, and a new best. */
export function finishRun(save: RiderSave, map: RiderMap, bike: RiderBike, score: number, rules: RiderRules): RiderSave {
  const coins = save.coins + score * gateCoins(bike, rules);
  const firstClear = score >= map.target && !save.cleared.includes(map.id);
  return {
    ...save,
    coins: coins + (firstClear ? clearBonus(map, bike, rules) : 0),
    best: Math.max(save.best, score),
    cleared: firstClear ? [...save.cleared, map.id] : save.cleared,
  };
}
