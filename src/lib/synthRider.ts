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
  /** Bought on this device. */
  premiumPass: boolean;
  /** Turned on by a founder or admin. Follows the account. */
  grantPremium: boolean;
  profileXp: number;
  paint: string;
  passXp: number;
  runs: number;
  /** Score added up across runs. Side quests read this. */
  scoreSum: number;
  /** Elixir flasks. One drink starts three boosted runs. */
  elixirs: number;
  /** Runs left where score XP is doubled. */
  xpBoost: number;
  claimedQuests: string[];
  /** How much of the staff grant has already been added to this device. */
  seenCoins: number;
  seenElixirs: number;
  seenBoost: number;
  theme: string;
  engines: string[];
  engine: string;
};

export type RiderRules = { coinMultiplier: number; featured: string; featuredEngine: string };

const ENGINE_IDS = ["pulse", "torque", "overdrive", "gyro", "nitro", "founder"];
const ENGINE_PAY: Record<string, number> = { pulse: 1, torque: 1.1, overdrive: 1.25, gyro: 1.15, nitro: 1.35, founder: 1.6 };

function knownEngine(id: string) {
  if (ENGINE_IDS.includes(id)) return true;
  const n = Number(/^motor-(\d+)$/.exec(id)?.[1]);
  return n >= 1 && n <= 50;
}

function enginePayOf(id: string) {
  if (ENGINE_PAY[id]) return ENGINE_PAY[id];
  const n = Number(/^motor-(\d+)$/.exec(id)?.[1]);
  if (n >= 1 && n <= 50) return Math.round((1.05 + (n % 5) * 0.08) * 100) / 100;
  return 1;
}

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
  { id: "tidal-relay", name: "Tidal relay", level: 11, target: 300, line: "#55e6bd", sky: ["#071529", "#163451", "#227c85"], sun: "#fce9ae", amp: 0.15, freq: 0.013, speed: 420, slack: 28 },
  { id: "glass-viaduct", name: "Glass viaduct", level: 12, target: 355, line: "#83bfff", sky: ["#071529", "#163451", "#227c85"], sun: "#fce9ae", amp: 0.22, freq: 0.009, speed: 432, slack: 28 },
  { id: "polar-switchback", name: "Polar switchback", level: 13, target: 410, line: "#b7edff", sky: ["#071529", "#163451", "#227c85"], sun: "#fce9ae", amp: 0.21, freq: 0.012, speed: 444, slack: 28 },
  { id: "lantern-docks", name: "Lantern docks", level: 14, target: 465, line: "#ffd26a", sky: ["#071529", "#163451", "#227c85"], sun: "#fce9ae", amp: 0.18, freq: 0.017, speed: 456, slack: 28 },
  { id: "copper-canyon", name: "Copper canyon", level: 15, target: 520, line: "#ff976b", sky: ["#071529", "#163451", "#227c85"], sun: "#fce9ae", amp: 0.24, freq: 0.0105, speed: 468, slack: 28 },
  { id: "aurora-summit", name: "Aurora summit", level: 16, target: 575, line: "#adff89", sky: ["#071529", "#163451", "#227c85"], sun: "#fce9ae", amp: 0.25, freq: 0.014, speed: 480, slack: 28 },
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

export const RIDER_BIKES: RiderBike[] = [...STARTER_BIKES, ...EXTRA_BIKES,
  { id: "kite", name: "Signal Kite", color: "#68dfea", price: 600, climb: 1.16, pay: 1.2 },
  { id: "courier", name: "Copper Courier", color: "#fe9457", price: 950, climb: 1.12, pay: 1.4 },
  { id: "wisp", name: "Polar Wisp", color: "#c5eaff", price: 1400, climb: 1.24, pay: 1.55 },
  { id: "mantis", name: "Circuit Mantis", color: "#97ed50", price: 1900, climb: 1.2, pay: 1.7 },
];

export const RIDER_PAINTS = [
  { id: "factory", name: "Factory finish", color: "", level: 1 },
  { id: "pearl", name: "Pearl", color: "#fff2dd", level: 1 },
  { id: "lagoon", name: "Blue lagoon", color: "#27ccec", level: 2 },
  { id: "mango", name: "Mango", color: "#ffab39", level: 3 },
  { id: "orchid", name: "Electric orchid", color: "#db73ff", level: 4 },
  { id: "lava", name: "Lava", color: "#ff5943", level: 5 },
];

export const profileLevel = (xp: number) => 1 + Math.floor(xp / 150);
export function buyBoost(save: RiderSave): RiderSave | null {
  return save.coins >= 100 ? { ...save, coins: save.coins - 100, xpBoost: save.xpBoost + 3 } : null;
}

export const PASS_PRICE = 2500;
export const PREMIUM_PASS_PRICE = 8000;
export const PASS_XP_STEP = 80;
export const PASS_LEVEL_CAP = 20;

export const RIDER_QUESTS = [
  { id: "starter", name: "Starter missions", detail: "Play 2 runs", reward: "80 coins" },
  { id: "score", name: "Hot lap", detail: "Score 40 in one run", reward: "1 elixir" },
  { id: "clear", name: "First clear", detail: "Clear a level", reward: "120 coins" },
  { id: "marathon", name: "Long night", detail: "Earn 200 score across runs", reward: "2 XP boost runs" },
] as const;

const QUEST_IDS = RIDER_QUESTS.map((quest) => quest.id);

export function hasPass(save: RiderSave) {
  return save.pass || save.grantPass || hasPremium(save);
}

export function passLevel(xp: number) {
  return Math.min(PASS_LEVEL_CAP, 1 + Math.floor(Math.max(0, xp) / PASS_XP_STEP));
}

export const mapById = (id: string) => RIDER_MAPS.find((m) => m.id === id) ?? RIDER_MAPS[0];
export const bikeById = (id: string) => RIDER_BIKES.find((b) => b.id === id) ?? RIDER_BIKES[0];

export function freshSave(): RiderSave {
  return {
    coins: 0, best: 0, bikes: ["stock"], cleared: [], bike: "stock", map: "night",
    pass: false, grantPass: false, verified: false, premiumPass: false, grantPremium: false,
    paint: "factory", profileXp: 0, passXp: 0, runs: 0, scoreSum: 0, elixirs: 0, xpBoost: 0, claimedQuests: [],
    seenCoins: 0, seenElixirs: 0, seenBoost: 0, theme: "synth", engines: ["pulse"], engine: "pulse",
  };
}

export function loadRider(userId: string): RiderSave {
  try {
    const raw = localStorage.getItem(saveKey(userId));
    if (!raw) return freshSave();
    const p = JSON.parse(raw) as Partial<RiderSave>;
    const base = freshSave();
    const owned = Array.isArray(p.bikes) ? p.bikes.filter((id) => RIDER_BIKES.some((b) => b.id === id)) : [];
    const engines = Array.isArray(p.engines) ? p.engines.filter((id) => knownEngine(id)) : [];
    const engine = knownEngine(String(p.engine)) ? String(p.engine) : "pulse";
    const profileXp = Math.max(0, Math.floor(Number(p.profileXp ?? p.passXp) || 0));
    return withOwnedBike({
      profileXp,
      paint: RIDER_PAINTS.find(paint => paint.id === p.paint && paint.level <= profileLevel(profileXp))?.id ?? "factory",
      coins: Math.max(0, Math.floor(Number(p.coins) || 0)),
      best: Math.max(0, Math.floor(Number(p.best) || 0)),
      bikes: owned.length ? owned : base.bikes,
      cleared: Array.isArray(p.cleared) ? p.cleared.filter((id) => RIDER_MAPS.some((m) => m.id === id)) : [],
      bike: RIDER_BIKES.some((b) => b.id === p.bike) ? (p.bike as string) : "stock",
      map: RIDER_MAPS.some((m) => m.id === p.map) ? (p.map as string) : "night",
      pass: p.pass === true,
      grantPass: p.grantPass === true,
      verified: p.verified === true,
      premiumPass: p.premiumPass === true,
      grantPremium: p.grantPremium === true,
      passXp: Math.max(0, Math.min(1_000_000, Math.floor(Number(p.passXp) || 0))),
      runs: Math.max(0, Math.floor(Number(p.runs) || 0)),
      scoreSum: Math.max(0, Math.floor(Number(p.scoreSum) || 0)),
      elixirs: Math.max(0, Math.floor(Number(p.elixirs) || 0)),
      xpBoost: Math.max(0, Math.floor(Number(p.xpBoost) || 0)),
      claimedQuests: Array.isArray(p.claimedQuests) ? p.claimedQuests.filter((id) => (QUEST_IDS as readonly string[]).includes(id)) : [],
      seenCoins: Math.max(0, Math.floor(Number(p.seenCoins) || 0)),
      seenElixirs: Math.max(0, Math.floor(Number(p.seenElixirs) || 0)),
      seenBoost: Math.max(0, Math.floor(Number(p.seenBoost) || 0)),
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
      featuredEngine: knownEngine(String(p.featuredEngine)) ? String(p.featuredEngine) : "pulse",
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
  if (save.cleared.includes(map.id)) return true;
  if (map.id === "tidal-relay") return save.cleared.includes("chrome");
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

export function hasPremium(save: RiderSave) {
  return save.premiumPass || save.grantPremium;
}

/** Premium pass includes the Rider Pass perks and opens the last ten motors. */
export function buyPremiumPass(save: RiderSave): RiderSave | null {
  if (hasPremium(save) || save.coins < PREMIUM_PASS_PRICE) return null;
  return { ...save, coins: save.coins - PREMIUM_PASS_PRICE, premiumPass: true, pass: true };
}

export function questDone(save: RiderSave, id: string) {
  if (id === "starter") return save.runs >= 2;
  if (id === "score") return save.best >= 40;
  if (id === "clear") return save.cleared.length >= 1;
  if (id === "marathon") return save.scoreSum >= 200;
  return false;
}

export function claimQuest(save: RiderSave, id: string): RiderSave | null {
  if (!questDone(save, id) || save.claimedQuests.includes(id)) return null;
  const claimedQuests = [...save.claimedQuests, id];
  if (id === "starter") return { ...save, claimedQuests, coins: save.coins + 80 };
  if (id === "score") return { ...save, claimedQuests, elixirs: save.elixirs + 1 };
  if (id === "clear") return { ...save, claimedQuests, coins: save.coins + 120 };
  if (id === "marathon") return { ...save, claimedQuests, xpBoost: save.xpBoost + 2 };
  return null;
}

/** Drink one elixir. The next three runs earn double XP. */
export function drinkElixir(save: RiderSave): RiderSave | null {
  if (save.elixirs < 1) return null;
  return { ...save, elixirs: save.elixirs - 1, xpBoost: save.xpBoost + 3 };
}

export type RiderGrant = {
  pass: boolean;
  verified: boolean;
  premium: boolean;
  grantCoins: number;
  grantElixirs: number;
  xpBoost: number;
  motors: string[];
  skins: string[];
};

/** Fold a staff grant into the device wallet once. Later grants add only the new amount. */
export function applyRiderGrant(save: RiderSave, grant: RiderGrant): RiderSave {
  const engines = [...save.engines];
  for (const id of grant.motors) if (knownEngine(id) && !engines.includes(id)) engines.push(id);
  const bikes = [...save.bikes];
  for (const id of grant.skins) if (RIDER_BIKES.some((bike) => bike.id === id) && !bikes.includes(id)) bikes.push(id);
  return withOwnedBike({
    ...save,
    coins: save.coins + Math.max(0, grant.grantCoins - save.seenCoins),
    elixirs: save.elixirs + Math.max(0, grant.grantElixirs - save.seenElixirs),
    xpBoost: save.xpBoost + Math.max(0, grant.xpBoost - save.seenBoost),
    seenCoins: Math.max(save.seenCoins, grant.grantCoins),
    seenElixirs: Math.max(save.seenElixirs, grant.grantElixirs),
    seenBoost: Math.max(save.seenBoost, grant.xpBoost),
    engines,
    bikes,
    engine: engines.includes(save.engine) ? save.engine : engines[0] ?? "pulse",
    grantPass: grant.pass,
    grantPremium: grant.premium,
  });
}

/** Finish a run: coins for gates, a clear bonus the first time the target is met, and a new best. */
export function finishRun(save: RiderSave, map: RiderMap, bike: RiderBike, score: number, rules: RiderRules): RiderSave {
  const firstClear = score >= map.target && !save.cleared.includes(map.id);
  let payout = score * gateCoins(bike, rules) + (firstClear ? clearBonus(map, bike, rules) : 0);
  const gained = Math.max(0, score) * (save.xpBoost > 0 ? 2 : 1);
  const passXp = Math.min(1_000_000, save.passXp + gained);
  const levels = Math.max(0, passLevel(passXp) - passLevel(save.passXp));
  payout = Math.round(payout * enginePayOf(save.engine));
  if (hasPremium(save)) payout = Math.round(payout * 2);
  else if (hasPass(save)) payout = Math.round(payout * 1.5);
  if (hasPass(save) || hasPremium(save)) payout += levels * 50;
  let elixirs = save.elixirs;
  for (let step = 1; step <= levels; step++) {
    const level = passLevel(save.passXp) + step;
    if (level % 3 === 0) elixirs += 1;
    else payout += 20 * level;
  }
  return {
    ...save,
    coins: save.coins + payout,
    elixirs,
    best: Math.max(save.best, score),
    cleared: firstClear ? [...save.cleared, map.id] : save.cleared,
    passXp,
    profileXp: save.profileXp + gained,
    scoreSum: save.scoreSum + Math.max(0, score),
    xpBoost: save.xpBoost > 0 && score > 0 ? save.xpBoost - 1 : save.xpBoost,
    runs: save.runs + 1,
  };
}
