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
  /** This map stays locked until the rider owns the pass. */
  pass?: boolean;
};

export type RiderBike = {
  id: string;
  name: string;
  color: string;
  price: number;
  climb: number;
  pay: number;
  /** Claimed from the pass instead of the coin shop. */
  pass?: boolean;
};

export type RiderSave = {
  coins: number;
  best: number;
  bikes: string[];
  cleared: string[];
  bike: string;
  map: string;
  /** Bought with coins on this device. */
  pass: boolean;
  /** Turned on by a founder or admin. Follows the account. */
  grantPass: boolean;
  /** Blue check. Follows the account. */
  verified: boolean;
  passXp: number;
  runs: number;
  theme: string;
  engines: string[];
  engine: string;
};

export type RiderRules = { coinMultiplier: number; featured: string; featuredEngine: string };

const ENGINE_IDS = ["pulse", "torque", "overdrive", "gyro", "nitro", "founder"];
const ENGINE_PAY: Record<string, number> = { pulse: 1, torque: 1.1, overdrive: 1.25, gyro: 1.15, nitro: 1.35, founder: 1.6 };

export const RIDER_MAPS: RiderMap[] = [
  { id: "night", name: "Night wire", level: 1, target: 20, line: "#ff4df0", sky: ["#14001f", "#3a0a4a", "#ff2bd6"], sun: "#ffb4a2", amp: 0.16, freq: 0.0075, speed: 260, slack: 46 },
  { id: "sunset", name: "Sunset bay", level: 2, target: 40, line: "#ffb020", sky: ["#2b1055", "#ff4f9a", "#ffb347"], sun: "#ffe08a", amp: 0.2, freq: 0.009, speed: 300, slack: 40 },
  { id: "rain", name: "Grid rain", level: 3, target: 70, line: "#38e8ff", sky: ["#031525", "#0b3a4a", "#123"], sun: "#9ff", amp: 0.22, freq: 0.011, speed: 340, slack: 34 },
  { id: "outrun", name: "Outrun highway", level: 4, target: 100, line: "#ff2bd6", sky: ["#1a0530", "#ff2bd6", "#12081c"], sun: "#fff", amp: 0.24, freq: 0.013, speed: 390, slack: 30 },
  { id: "alley", name: "Neon alley", level: 5, target: 140, line: "#7cff6b", sky: ["#04140c", "#0b3a22", "#123"], sun: "#b6ff9a", amp: 0.18, freq: 0.01, speed: 360, slack: 36 },
  { id: "moon", name: "Moon loop", level: 6, target: 180, line: "#d6dcff", sky: ["#070818", "#1a1e4a", "#2a2060"], sun: "#f4f1ff", amp: 0.26, freq: 0.008, speed: 400, slack: 32 },
  { id: "acid", name: "Acid pier", level: 7, target: 230, line: "#c6ff3a", sky: ["#101000", "#3a3a08", "#1a1408"], sun: "#e8ff8a", amp: 0.2, freq: 0.014, speed: 430, slack: 30 },
  { id: "chrome", name: "Chrome city", level: 8, target: 280, line: "#9ad7ff", sky: ["#071018", "#123044", "#1a1030"], sun: "#dff4ff", amp: 0.17, freq: 0.016, speed: 460, slack: 28 },
  { id: "storm", name: "Violet storm", level: 9, target: 340, line: "#b388ff", sky: ["#120818", "#3a1464", "#1a0530"], sun: "#e0d4ff", amp: 0.28, freq: 0.015, speed: 500, slack: 26, pass: true },
  { id: "founder", name: "Founder night", level: 10, target: 420, line: "#ffd45a", sky: ["#140c00", "#3a2408", "#1a0530"], sun: "#ffe7a3", amp: 0.22, freq: 0.018, speed: 540, slack: 24, pass: true },
];

const STARTER_BIKES: RiderBike[] = [
  { id: "stock", name: "Stock neon", color: "#7cff6b", price: 0, climb: 1, pay: 1 },
  { id: "comet", name: "Violet comet", color: "#c4b5fd", price: 200, climb: 1.15, pay: 1 },
  { id: "sun", name: "Gold sun", color: "#ffd45a", price: 500, climb: 1.05, pay: 1.5 },
  { id: "ghost", name: "Party ghost", color: "#ffffff", price: 800, climb: 1.25, pay: 1.25 },
];

/** Fifty bikes added after the original four. The last ten come with the Rider Pass. */
const EXTRA_BIKE_NAMES = [
  "Cherry wire", "Aqua dart", "Magenta pulse", "Lime streak", "Cobalt flash",
  "Amber drift", "Ivory comet", "Crimson lane", "Teal hopper", "Orchid glide",
  "Solar flare", "Midnight fox", "Pearl dash", "Ruby rail", "Jade circuit",
  "Copper bolt", "Indigo wave", "Frost byte", "Honey line", "Plum rocket",
  "Cyan needle", "Scarlet arc", "Mint ghost", "Laser gold", "Violet rain",
  "Ocean needle", "Blush comet", "Steel halo", "Lemon spark", "Navy pulse",
  "Rose quartz", "Ember fox", "Glacier", "Hot pink", "Olive drift",
  "Silver rail", "Ultra violet", "Sunset dart", "Arctic fox", "Candy wire",
  "Check blue", "Founder gold", "Admin crimson", "Party prime", "Neon crown",
  "White heat", "Blackout", "Royal wire", "Peach glow", "Deep sea",
] as const;

const EXTRA_BIKES: RiderBike[] = EXTRA_BIKE_NAMES.map((name, i) => {
  const pass = i >= 40;
  const hue = (i * 47) % 360;
  return {
    id: `ride-${i + 1}`,
    name,
    color: `hsl(${hue} 82% ${pass ? 68 : 60}%)`,
    price: pass ? 0 : 160 + i * 70,
    climb: Math.round((1 + (i % 6) * 0.04) * 100) / 100,
    pay: pass ? 1.8 : Math.round((1.05 + (i % 5) * 0.08) * 100) / 100,
    pass,
  };
});

export const RIDER_BIKES: RiderBike[] = [...STARTER_BIKES, ...EXTRA_BIKES];

export const PASS_PRICE = 2500;
export const PASS_XP_STEP = 80;
export const PASS_LEVEL_CAP = 20;

export function hasPass(save: RiderSave) {
  return save.pass || save.grantPass;
}

export function passLevel(xp: number) {
  return Math.min(PASS_LEVEL_CAP, 1 + Math.floor(Math.max(0, xp) / PASS_XP_STEP));
}

export const mapById = (id: string) => RIDER_MAPS.find((m) => m.id === id) ?? RIDER_MAPS[0];
export const bikeById = (id: string) => RIDER_BIKES.find((b) => b.id === id) ?? RIDER_BIKES[0];

export function freshSave(): RiderSave {
  return { coins: 0, best: 0, bikes: ["stock"], cleared: [], bike: "stock", map: "night", pass: false, grantPass: false, verified: false, passXp: 0, runs: 0, theme: "synth", engines: ["pulse"], engine: "pulse" };
}

export function loadRider(userId: string): RiderSave {
  try {
    const raw = localStorage.getItem(saveKey(userId));
    if (!raw) return freshSave();
    const p = JSON.parse(raw) as Partial<RiderSave>;
    const base = freshSave();
    const owned = Array.isArray(p.bikes) ? p.bikes.filter((id) => RIDER_BIKES.some((b) => b.id === id)) : [];
    const engines = Array.isArray(p.engines) ? p.engines.filter((id) => ENGINE_IDS.includes(id)) : [];
    const engine = ENGINE_IDS.includes(String(p.engine)) ? String(p.engine) : "pulse";
    return withOwnedBike({
      coins: Math.max(0, Math.floor(Number(p.coins) || 0)),
      best: Math.max(0, Math.floor(Number(p.best) || 0)),
      bikes: owned.length ? owned : base.bikes,
      cleared: Array.isArray(p.cleared) ? p.cleared.filter((id) => RIDER_MAPS.some((m) => m.id === id)) : [],
      bike: RIDER_BIKES.some((b) => b.id === p.bike) ? (p.bike as string) : "stock",
      map: RIDER_MAPS.some((m) => m.id === p.map) ? (p.map as string) : "night",
      pass: p.pass === true,
      grantPass: p.grantPass === true,
      verified: p.verified === true,
      passXp: Math.max(0, Math.min(1_000_000, Math.floor(Number(p.passXp) || 0))),
      runs: Math.max(0, Math.floor(Number(p.runs) || 0)),
      theme: ["synth", "ice", "midnight", "sunset", "outrun"].includes(String(p.theme)) ? String(p.theme) : "synth",
      engines: engines.length ? engines : ["pulse"],
      engine: engines.includes(engine) ? engine : "pulse",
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
      featuredEngine: ENGINE_IDS.includes(String(p.featuredEngine)) ? String(p.featuredEngine) : "pulse",
    };
  } catch {
    return { coinMultiplier: 1, featured: "night", featuredEngine: "pulse" };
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

/** A map is open when it is level 1, already cleared, or the previous level is cleared. Pass maps also need the Rider Pass. */
export function mapOpen(save: RiderSave, map: RiderMap): boolean {
  if (map.pass && !hasPass(save)) return false;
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

/** Buy a bike if it is not owned and the wallet covers the price. Pass bikes need the Rider Pass. */
export function buyBike(save: RiderSave, bike: RiderBike): RiderSave | null {
  if (save.bikes.includes(bike.id) || save.coins < bike.price) return null;
  if (bike.pass && !hasPass(save)) return null;
  return { ...save, coins: save.coins - bike.price, bikes: [...save.bikes, bike.id], bike: bike.id };
}

/** Spend coins on the Rider Pass. A staff grant already counts as owning it. */
export function buyPass(save: RiderSave): RiderSave | null {
  if (hasPass(save) || save.coins < PASS_PRICE) return null;
  return { ...save, coins: save.coins - PASS_PRICE, pass: true };
}

/** Finish a run: coins for gates, a clear bonus the first time the target is met, and a new best. */
export function finishRun(save: RiderSave, map: RiderMap, bike: RiderBike, score: number, rules: RiderRules): RiderSave {
  const firstClear = score >= map.target && !save.cleared.includes(map.id);
  let payout = score * gateCoins(bike, rules) + (firstClear ? clearBonus(map, bike, rules) : 0);
  const passXp = Math.min(1_000_000, save.passXp + Math.max(0, score));
  payout = Math.round(payout * (ENGINE_PAY[save.engine] ?? 1));
  if (hasPass(save)) {
    payout = Math.round(payout * 1.5);
    payout += Math.max(0, passLevel(passXp) - passLevel(save.passXp)) * 50;
  }
  return {
    ...save,
    coins: save.coins + payout,
    best: Math.max(save.best, score),
    cleared: firstClear ? [...save.cleared, map.id] : save.cleared,
    passXp,
    runs: save.runs + 1,
  };
}
