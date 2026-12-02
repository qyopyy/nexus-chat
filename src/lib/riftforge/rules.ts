// Riftforge combat and forge rules. Original Nexus game — not League of Legends and not Minecraft.

export type AbilityId = "q" | "w" | "e" | "r";
export type SkinId = "nexus" | "ember" | "void" | "gold" | "frost";

export type Ability = {
  id: AbilityId;
  name: string;
  blurb: string;
  cd: number;
  damage: number;
  shield: number;
  dash: number;
  radius: number;
};

export const ABILITIES: Record<AbilityId, Ability> = {
  q: { id: "q", name: "Arc Bolt", blurb: "A piercing shot along your aim.", cd: 3.2, damage: 26, shield: 0, dash: 0, radius: 0 },
  w: { id: "w", name: "Aegis", blurb: "A shield that soaks the next hits.", cd: 8, damage: 0, shield: 42, dash: 0, radius: 0 },
  e: { id: "e", name: "Rift Step", blurb: "Blink forward.", cd: 6.5, damage: 0, shield: 0, dash: 96, radius: 0 },
  r: { id: "r", name: "Starfall", blurb: "A burst around you.", cd: 18, damage: 64, shield: 0, dash: 0, radius: 118 },
};

export const SKINS: { id: SkinId; name: string; color: string; locked?: boolean }[] = [
  { id: "nexus", name: "Nexus", color: "#5eead4" },
  { id: "ember", name: "Ember", color: "#fb923c", locked: true },
  { id: "void", name: "Void", color: "#a78bfa", locked: true },
  { id: "gold", name: "Goldleaf", color: "#fbbf24", locked: true },
  { id: "frost", name: "Frost", color: "#7dd3fc", locked: true },
];

export type AdminTune = { damage: number; cooldown: number; god: boolean; allSkins: boolean; startOre: number };

export const DEFAULT_ADMIN: AdminTune = { damage: 1, cooldown: 1, god: false, allSkins: false, startOre: 0 };

export function cleanAdmin(raw: unknown): AdminTune {
  const r = raw && typeof raw === "object" ? (raw as Partial<AdminTune>) : {};
  const num = (v: unknown, d: number, min: number, max: number) => {
    const n = typeof v === "number" ? v : Number(v);
    if (!Number.isFinite(n)) return d;
    return Math.min(max, Math.max(min, n));
  };
  return {
    damage: num(r.damage, 1, 0.25, 4),
    cooldown: num(r.cooldown, 1, 0.25, 2),
    god: r.god === true,
    allSkins: r.allSkins === true,
    startOre: Math.round(num(r.startOre, 0, 0, 999)),
  };
}

export function tunedAbility(id: AbilityId, admin: AdminTune): Ability {
  const a = ABILITIES[id];
  return {
    ...a,
    damage: Math.round(a.damage * admin.damage),
    shield: Math.round(a.shield * admin.damage),
    cd: Math.round(a.cd * admin.cooldown * 10) / 10,
  };
}

export function strike(hp: number, shield: number, raw: number, god: boolean): { hp: number; shield: number; dealt: number } {
  if (god || raw <= 0) return { hp, shield, dealt: 0 };
  const soaked = Math.min(shield, raw);
  const dealt = raw - soaked;
  return { hp: Math.max(0, hp - dealt), shield: shield - soaked, dealt };
}

export function inRadius(ax: number, ay: number, bx: number, by: number, r: number) {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy <= r * r;
}

export type Block = "air" | "grass" | "dirt" | "stone" | "ore" | "wood" | "plank";

export const BLOCK_HP: Record<Block, number> = { air: 0, grass: 1, dirt: 1, stone: 3, ore: 2, wood: 2, plank: 1 };

export function mineBlock(block: Block, power: number): { left: Block; ore: number; wood: number } {
  if (block === "air" || power <= 0) return { left: block, ore: 0, wood: 0 };
  if (power < BLOCK_HP[block]) return { left: block, ore: 0, wood: 0 };
  if (block === "ore") return { left: "air", ore: 1, wood: 0 };
  if (block === "wood") return { left: "air", ore: 0, wood: 1 };
  return { left: "air", ore: 0, wood: 0 };
}

export function craftPlanks(wood: number): { wood: number; planks: number } | null {
  if (wood < 2) return null;
  return { wood: wood - 2, planks: 2 };
}

export function skinUnlocked(id: SkinId, unlocked: SkinId[], admin: AdminTune) {
  if (admin.allSkins || id === "nexus") return true;
  return unlocked.includes(id);
}

export type CharacterId = string;
export type BannerId = "dawn" | "voidgate" | "goldstandard" | "founder";
export type WeaponId = string;
export type MapId = string;
export type Difficulty = "story" | "normal" | "hard";
export type GameRoleId = "player" | "vip" | "moderator" | "admin" | "owner" | "founder";

export const GAME_ROLES: { id: GameRoleId; icon: string; label: string; text: string }[] = [
  { id: "player", icon: "🎮", label: "Player", text: "Plays matches and buys from the shop." },
  { id: "vip", icon: "💎", label: "VIP", text: "A supporter. Can create one creator code." },
  { id: "moderator", icon: "🔨", label: "Moderator", text: "Watches the lobby and can report trouble." },
  { id: "admin", icon: "🛡️", label: "Admin", text: "Can time out, ban, and read the moderation feed." },
  { id: "owner", icon: "👑", label: "Owner", text: "Can grant every skin and edit money and elixir." },
  { id: "founder", icon: "✦", label: "Founder", text: "Same powers as Owner. The first seat of the game." },
];

type Rarity = "common" | "rare" | "epic" | "legendary";
const HEROES = [
  "Warden", "Ember", "Shade", "Goldleaf", "Frost", "Harbor", "Cinder", "Moss", "Quill", "Nimbus",
  "Briar", "Cobalt", "Dune", "Echo", "Flint", "Gale", "Hearth", "Iris", "Juniper", "Kite",
  "Lumen", "Marrow", "Nyx", "Orchid", "Pebble", "Quartz", "Rook", "Sable", "Thorn", "Umber",
  "Vesper", "Willow", "Axiom", "Bramble", "Cipher", "Drift", "Emberlyn", "Fable", "Glyph", "Halo",
  "Ink", "Jade", "Knoll", "Lark", "Mica", "North", "Opal", "Pike", "Reed", "Solace",
];
const ARMS = [
  "Arc Blade", "Nova Staff", "Rift Bow", "Glass Spear", "Ember Axe", "Tide Saber", "Moon Cleaver", "Ash Dagger", "Storm Pike", "Ivy Whip",
  "Copper Fang", "Dawn Hammer", "Void Needle", "Gale Fan", "Hearth Mace", "Iris Wand", "Juniper Bow", "Kite Shield", "Lumen Edge", "Marrow Club",
  "Nyx Scythe", "Orchid Rapier", "Pebble Sling", "Quartz Maul", "Rook Halberd", "Sable Knife", "Thorn Lance", "Umber Axe", "Vesper Bow", "Willow Staff",
  "Axiom Sword", "Bramble Flail", "Cipher Orb", "Drift Cutlass", "Fable Harp", "Glyph Rod", "Halo Disc", "Ink Brush", "Jade Katar", "Knoll Hammer",
  "Lark Bow", "Mica Shard", "North Spear", "Opal Fan", "Pike Fork", "Reed Cane", "Solace Bell", "Star Quill", "Twin Comets", "Year Lantern",
];
const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "");
const rarityOf = (i: number): Rarity => (i < 15 ? "common" : i < 32 ? "rare" : i < 45 ? "epic" : "legendary");
const hue = (i: number) => `hsl(${(i * 47) % 360} 72% 62%)`;
export const CHARACTERS: { id: string; name: string; color: string; cost: number; rarity: Rarity }[] = HEROES.map((name, i) => ({
  id: name === "Goldleaf" ? "gold" : slug(name),
  name,
  color: i === 0 ? "#5eead4" : hue(i),
  cost: i === 0 ? 0 : 180 + (i % 7) * 90,
  rarity: i === 0 ? "common" : rarityOf(i),
}));
export const WEAPONS: { id: string; name: string; bonus: number; cost: number; rarity: Rarity }[] = ARMS.map((name, i) => ({
  id: i === 0 ? "arc" : i === 1 ? "nova" : i === 2 ? "bow" : slug(name),
  name,
  bonus: i === 0 ? 0 : 2 + (i % 6),
  cost: i === 0 ? 0 : 140 + (i % 8) * 70,
  rarity: i === 0 ? "common" : rarityOf(i),
}));
export const MAPS: { id: string; name: string; blurb: string; hp: number; pace: number; forge: boolean }[] = [
  { id: "mid", name: "Mid Lane", blurb: "One lane, two nexuses.", hp: 1, pace: 1, forge: false },
  { id: "bridges", name: "Twin Bridges", blurb: "A wider lane and faster minions.", hp: 0.9, pace: 0.8, forge: false },
  { id: "wilds", name: "Forge Wilds", blurb: "The block world, with more ore.", hp: 1, pace: 1, forge: true },
  { id: "night", name: "Night Market", blurb: "A dark lane. The rival hits harder.", hp: 1.25, pace: 1, forge: false },
  { id: "escort", name: "Escort", blurb: "A slow push against a tougher rival.", hp: 1.4, pace: 1.35, forge: false },
  { id: "duel", name: "Duel Pit", blurb: "Short and sharp. Little time between spawns.", hp: 0.75, pace: 0.55, forge: false },
  { id: "holdout", name: "Holdout", blurb: "Defend a swollen nexus.", hp: 1.7, pace: 0.95, forge: false },
  { id: "quarry", name: "Ore Quarry", blurb: "A second forge, denser stone.", hp: 1, pace: 1, forge: true },
];
export function modeOf(id: string) {
  return MAPS.find((m) => m.id === id) ?? MAPS[0];
}
export function dailyDeals(day = Math.floor(Date.now() / 86_400_000)): { kind: "character" | "weapon"; id: string; name: string; cost: number }[] {
  const pool = [
    ...CHARACTERS.filter((c) => c.cost > 0).map((c) => ({ kind: "character" as const, id: c.id, name: c.name, cost: c.cost })),
    ...WEAPONS.filter((c) => c.cost > 0).map((c) => ({ kind: "weapon" as const, id: c.id, name: c.name, cost: c.cost })),
  ];
  const out: { kind: "character" | "weapon"; id: string; name: string; cost: number }[] = [];
  let n = day * 17 + 3;
  const used = new Set<string>();
  while (out.length < 3 && used.size < pool.length) {
    n = (n * 1103515245 + 12345) % 2147483647;
    const item = pool[n % pool.length];
    if (used.has(item.id)) continue;
    used.add(item.id);
    out.push({ ...item, cost: Math.max(1, Math.round(item.cost * 0.8)) });
  }
  return out;
}
export const BANNERS: { id: BannerId; name: string; from: string; to: string; cost: number }[] = [
  { id: "dawn", name: "Dawn Gate", from: "#134e4a", to: "#5eead4", cost: 0 },
  { id: "voidgate", name: "Void Gate", from: "#2e1065", to: "#a78bfa", cost: 300 },
  { id: "goldstandard", name: "Gold Standard", from: "#78350f", to: "#fbbf24", cost: 600 },
  { id: "founder", name: "Founder", from: "#451a03", to: "#f0b232", cost: 0 },
];
export const DIFFICULTIES: { id: Difficulty; name: string; hp: number; pace: number }[] = [
  { id: "story", name: "Story", hp: 0.7, pace: 1.25 },
  { id: "normal", name: "Normal", hp: 1, pace: 1 },
  { id: "hard", name: "Hard", hp: 1.45, pace: 0.75 },
];

export type Account = {
  money: number;
  elixir: number;
  xp: number;
  level: number;
  skin: SkinId;
  character: CharacterId;
  banner: BannerId;
  weapon: WeaponId;
  unlockedSkins: SkinId[];
  unlockedCharacters: CharacterId[];
  unlockedBanners: BannerId[];
  unlockedWeapons: WeaponId[];
  supporting: string | null;
  banned: boolean;
  bannedUntil: string | null;
  timeoutUntil: string | null;
  gameRole: GameRoleId;
  passXp: number;
  passPremium: boolean;
  verified: boolean;
  weaponRanks: Record<string, number>;
  quest: QuestState;
};

export type QuestState = {
  day: string;
  week: string;
  dayMatches: number;
  dayWins: number;
  dayHard: number;
  weekMatches: number;
  weekWins: number;
  weekHard: number;
  lifeMatches: number;
  lifeWins: number;
  lifeHard: number;
  claimed: string[];
  passClaimed: number;
  premiumClaimed: number;
};

export const PASS_XP_STEP = 100;
export const PASS_FREE_LEVELS = 50;
export const PASS_PREMIUM_LEVELS = 30;
export const PASS_PRICE = 1200;
export const UPGRADE_COST = 80;
export const UPGRADE_MAX = 3;

export function dayKey(now = Date.now()) {
  return new Date(now).toISOString().slice(0, 10);
}

export function weekKey(now = Date.now()) {
  const d = new Date(now);
  const utc = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((utc.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${utc.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

export function emptyQuest(now = Date.now()): QuestState {
  return {
    day: dayKey(now),
    week: weekKey(now),
    dayMatches: 0,
    dayWins: 0,
    dayHard: 0,
    weekMatches: 0,
    weekWins: 0,
    weekHard: 0,
    lifeMatches: 0,
    lifeWins: 0,
    lifeHard: 0,
    claimed: [],
    passClaimed: 0,
    premiumClaimed: 0,
  };
}

export const AFK_MS = 5 * 60 * 1000;

export function afkDue(lastActive: number, now: number) {
  return now - lastActive >= AFK_MS;
}

export function playBlock(account: Pick<Account, "banned" | "bannedUntil" | "timeoutUntil">, now = Date.now()): string | null {
  if (account.timeoutUntil && Date.parse(account.timeoutUntil) > now) return "You are timed out of matchmaking.";
  if (account.banned && account.bannedUntil && Date.parse(account.bannedUntil) > now) return "This account is temporarily banned.";
  if (account.banned && !account.bannedUntil) return "This account is banned from Riftforge.";
  if (account.banned && account.bannedUntil && Date.parse(account.bannedUntil) <= now) return null;
  return null;
}

export const emptyAccount = (): Account => ({
  money: 250,
  elixir: 0,
  xp: 0,
  level: 1,
  skin: "nexus",
  character: "warden",
  banner: "dawn",
  weapon: "arc",
  unlockedSkins: ["nexus"],
  unlockedCharacters: ["warden"],
  unlockedBanners: ["dawn"],
  unlockedWeapons: ["arc"],
  supporting: null,
  banned: false,
  bannedUntil: null,
  timeoutUntil: null,
  gameRole: "player",
  passXp: 0,
  passPremium: false,
  verified: false,
  weaponRanks: {},
  quest: emptyQuest(),
});

const asId = <T extends string>(list: { id: T }[], value: unknown, fallback: T): T =>
  list.some((x) => x.id === value) ? (value as T) : fallback;

export function cleanAccount(raw: unknown): Account {
  const base = emptyAccount();
  if (!raw || typeof raw !== "object") return base;
  const r = raw as Partial<Account>;
  const n = (v: unknown, d: number, max: number) => {
    const x = Number(v);
    return Number.isFinite(x) ? Math.min(max, Math.max(0, Math.floor(x))) : d;
  };
  const list = <T extends string>(v: unknown, allowed: { id: T }[], always: T): T[] => {
    const ids = Array.isArray(v) ? v.filter((id): id is T => allowed.some((a) => a.id === id)) : [];
    return ids.includes(always) ? ids : [always, ...ids];
  };
  return {
    money: n(r.money, base.money, 1_000_000),
    elixir: n(r.elixir, 0, 1_000_000),
    xp: n(r.xp, 0, 1_000_000),
    level: Math.min(200, Math.max(1, n(r.level, 1, 200))),
    skin: asId(SKINS, r.skin, "nexus"),
    character: asId(CHARACTERS, r.character, "warden"),
    banner: asId(BANNERS, r.banner, "dawn"),
    weapon: asId(WEAPONS, r.weapon, "arc"),
    unlockedSkins: list(r.unlockedSkins, SKINS, "nexus"),
    unlockedCharacters: list(r.unlockedCharacters, CHARACTERS, "warden"),
    unlockedBanners: list(r.unlockedBanners, BANNERS, "dawn"),
    unlockedWeapons: list(r.unlockedWeapons, WEAPONS, "arc"),
    supporting: typeof r.supporting === "string" && creatorCodeOk(r.supporting) ? r.supporting.toLowerCase() : null,
    banned: r.banned === true,
    bannedUntil: typeof r.bannedUntil === "string" ? r.bannedUntil : null,
    timeoutUntil: typeof r.timeoutUntil === "string" ? r.timeoutUntil : null,
    gameRole: GAME_ROLES.some((g) => g.id === r.gameRole) ? (r.gameRole as GameRoleId) : "player",
    passXp: n(r.passXp, 0, 1_000_000),
    passPremium: r.passPremium === true,
    verified: r.verified === true,
    weaponRanks: cleanRanks(r.weaponRanks),
    quest: cleanQuest(r.quest),
  };
}

function cleanRanks(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [id, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!WEAPONS.some((w) => w.id === id)) continue;
    const rank = Math.floor(Number(value));
    if (rank > 0) out[id] = Math.min(UPGRADE_MAX, rank);
  }
  return out;
}

function cleanQuest(raw: unknown): QuestState {
  const base = emptyQuest();
  if (!raw || typeof raw !== "object") return base;
  const q = raw as Partial<QuestState>;
  const n = (v: unknown) => {
    const x = Math.floor(Number(v));
    return Number.isFinite(x) ? Math.min(100_000, Math.max(0, x)) : 0;
  };
  const claimed = Array.isArray(q.claimed) ? q.claimed.filter((id): id is string => typeof id === "string" && id.length < 40).slice(0, 80) : [];
  return {
    day: typeof q.day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(q.day) ? q.day : base.day,
    week: typeof q.week === "string" && /^\d{4}-W\d{2}$/.test(q.week) ? q.week : base.week,
    dayMatches: n(q.dayMatches),
    dayWins: n(q.dayWins),
    dayHard: n(q.dayHard),
    weekMatches: n(q.weekMatches),
    weekWins: n(q.weekWins),
    weekHard: n(q.weekHard),
    lifeMatches: n(q.lifeMatches),
    lifeWins: n(q.lifeWins),
    lifeHard: n(q.lifeHard),
    claimed,
    passClaimed: Math.min(PASS_FREE_LEVELS, n(q.passClaimed)),
    premiumClaimed: Math.min(PASS_FREE_LEVELS + PASS_PREMIUM_LEVELS, n(q.premiumClaimed)),
  };
}

export function creatorCodeOk(code: string) {
  return /^[a-z0-9]{3,16}$/.test(code.trim().toLowerCase());
}

export function difficultyOf(id: Difficulty) {
  return DIFFICULTIES.find((d) => d.id === id) ?? DIFFICULTIES[1];
}

/** Spend money or elixir. Returns null when the player cannot afford it or already owns it. */
export function purchaseDeal(account: Account, deal: { kind: "character" | "weapon"; id: string; cost: number }): Account | null {
  if (deal.kind === "character") {
    if (!CHARACTERS.some((c) => c.id === deal.id) || account.unlockedCharacters.includes(deal.id) || account.money < deal.cost) return null;
    return { ...account, money: account.money - deal.cost, unlockedCharacters: [...account.unlockedCharacters, deal.id], character: deal.id };
  }
  if (!WEAPONS.some((c) => c.id === deal.id) || account.unlockedWeapons.includes(deal.id) || account.elixir < deal.cost) return null;
  return { ...account, elixir: account.elixir - deal.cost, unlockedWeapons: [...account.unlockedWeapons, deal.id], weapon: deal.id };
}

export function purchase(account: Account, kind: "character" | "banner" | "weapon" | "skin", id: string): Account | null {
  const owned = (list: string[]) => list.includes(id);
  if (kind === "character") {
    const item = CHARACTERS.find((c) => c.id === id);
    if (!item || owned(account.unlockedCharacters) || account.money < item.cost) return null;
    return { ...account, money: account.money - item.cost, unlockedCharacters: [...account.unlockedCharacters, item.id], character: item.id };
  }
  if (kind === "banner") {
    const item = BANNERS.find((c) => c.id === id);
    if (!item || item.id === "founder" || owned(account.unlockedBanners) || account.money < item.cost) return null;
    return { ...account, money: account.money - item.cost, unlockedBanners: [...account.unlockedBanners, item.id], banner: item.id };
  }
  if (kind === "weapon") {
    const item = WEAPONS.find((c) => c.id === id);
    if (!item || owned(account.unlockedWeapons) || account.elixir < item.cost) return null;
    return { ...account, elixir: account.elixir - item.cost, unlockedWeapons: [...account.unlockedWeapons, item.id], weapon: item.id };
  }
  const skin = SKINS.find((c) => c.id === id);
  if (!skin || owned(account.unlockedSkins) || account.elixir < 120) return null;
  return { ...account, elixir: account.elixir - 120, unlockedSkins: [...account.unlockedSkins, skin.id], skin: skin.id };
}

export function unlockAll(account: Account): Account {
  return {
    ...account,
    unlockedSkins: SKINS.map((s) => s.id),
    unlockedCharacters: CHARACTERS.map((s) => s.id),
    unlockedBanners: BANNERS.map((s) => s.id),
    unlockedWeapons: WEAPONS.map((s) => s.id),
  };
}

export function applyGrant(account: Account, patch: { money?: number; elixir?: number; level?: number; xp?: number; unlockAll?: boolean }): Account {
  const next = patch.unlockAll ? unlockAll(account) : { ...account };
  if (patch.money != null) next.money = Math.max(0, next.money + Math.trunc(patch.money));
  if (patch.elixir != null) next.elixir = Math.max(0, next.elixir + Math.trunc(patch.elixir));
  if (patch.level != null) next.level = Math.min(200, Math.max(1, Math.trunc(patch.level)));
  if (patch.xp != null) next.xp = Math.max(0, Math.trunc(patch.xp));
  return next;
}

export type QuestTrack = "daily" | "weekly" | "main" | "pass";
export type QuestDef = {
  id: string;
  track: QuestTrack;
  title: string;
  detail: string;
  goal: number;
  money: number;
  elixir: number;
  passXp: number;
  read: (q: QuestState) => number;
};

const MAIN_ORDER = ["m-first", "m-win", "m-wins", "m-hard", "m-life"];

export const QUESTS: QuestDef[] = [
  { id: "d-play", track: "daily", title: "Step into a match", detail: "Finish one Rift match today. Pays money.", goal: 1, money: 40, elixir: 0, passXp: 0, read: (q) => q.dayMatches },
  { id: "d-win", track: "daily", title: "Take the lane", detail: "Win one Rift match today. Pays elixir.", goal: 1, money: 0, elixir: 25, passXp: 0, read: (q) => q.dayWins },
  { id: "d-hard", track: "daily", title: "Hard path", detail: "Finish one Hard Rift match today.", goal: 1, money: 20, elixir: 15, passXp: 0, read: (q) => q.dayHard },
  { id: "w-play", track: "weekly", title: "Week of matches", detail: "Finish 8 Rift matches this week. Pays money.", goal: 8, money: 120, elixir: 0, passXp: 0, read: (q) => q.weekMatches },
  { id: "w-win", track: "weekly", title: "Week of wins", detail: "Win 4 Rift matches this week. Pays elixir.", goal: 4, money: 0, elixir: 70, passXp: 0, read: (q) => q.weekWins },
  { id: "w-hard", track: "weekly", title: "Hard week", detail: "Finish 3 Hard Rift matches this week.", goal: 3, money: 80, elixir: 40, passXp: 0, read: (q) => q.weekHard },
  { id: "m-first", track: "main", title: "First rift", detail: "Finish your first Rift match.", goal: 1, money: 100, elixir: 0, passXp: 0, read: (q) => q.lifeMatches },
  { id: "m-win", track: "main", title: "First clear", detail: "Win a Rift match.", goal: 1, money: 0, elixir: 40, passXp: 0, read: (q) => q.lifeWins },
  { id: "m-wins", track: "main", title: "Lane regular", detail: "Win 5 Rift matches.", goal: 5, money: 200, elixir: 0, passXp: 0, read: (q) => q.lifeWins },
  { id: "m-hard", track: "main", title: "Hard earned", detail: "Finish 3 Hard Rift matches.", goal: 3, money: 0, elixir: 80, passXp: 0, read: (q) => q.lifeHard },
  { id: "m-life", track: "main", title: "Rift veteran", detail: "Finish 20 Rift matches.", goal: 20, money: 150, elixir: 60, passXp: 0, read: (q) => q.lifeMatches },
  { id: "p-play", track: "pass", title: "Pass: two matches", detail: "Finish two Rift matches today. Moves the pass.", goal: 2, money: 0, elixir: 10, passXp: 40, read: (q) => q.dayMatches },
  { id: "p-win", track: "pass", title: "Pass: a win", detail: "Win a Rift match today. Moves the pass.", goal: 1, money: 10, elixir: 0, passXp: 50, read: (q) => q.dayWins },
  { id: "p-week", track: "pass", title: "Pass: weekly wins", detail: "Win 6 Rift matches this week. Moves the pass.", goal: 6, money: 0, elixir: 20, passXp: 120, read: (q) => q.weekWins },
];

function claimKey(def: QuestDef, state: QuestState) {
  if (def.track === "main") return def.id;
  if (def.track === "weekly" || def.id === "p-week") return `${state.week}:${def.id}`;
  return `${state.day}:${def.id}`;
}

export function rollQuest(state: QuestState, now = Date.now()): QuestState {
  const day = dayKey(now);
  const week = weekKey(now);
  const keep = state.claimed.filter((id) => id.startsWith(`${day}:`) || id.startsWith(`${week}:`) || MAIN_ORDER.includes(id));
  return {
    ...state,
    day,
    week,
    dayMatches: state.day === day ? state.dayMatches : 0,
    dayWins: state.day === day ? state.dayWins : 0,
    dayHard: state.day === day ? state.dayHard : 0,
    weekMatches: state.week === week ? state.weekMatches : 0,
    weekWins: state.week === week ? state.weekWins : 0,
    weekHard: state.week === week ? state.weekHard : 0,
    claimed: keep,
  };
}

export function noteMatch(account: Account, result: { win: boolean; hard: boolean }, now = Date.now()): Account {
  const quest = rollQuest(account.quest, now);
  quest.dayMatches += 1;
  quest.weekMatches += 1;
  quest.lifeMatches += 1;
  if (result.win) {
    quest.dayWins += 1;
    quest.weekWins += 1;
    quest.lifeWins += 1;
  }
  if (result.hard) {
    quest.dayHard += 1;
    quest.weekHard += 1;
    quest.lifeHard += 1;
  }
  return { ...account, quest };
}

export function questStatus(account: Account, id: string, now = Date.now()) {
  const def = QUESTS.find((q) => q.id === id);
  const quest = rollQuest(account.quest, now);
  if (!def) return { progress: 0, goal: 1, claimed: false };
  const key = claimKey(def, quest);
  const locked = def.track === "main" && MAIN_ORDER.indexOf(def.id) > 0 && !quest.claimed.includes(MAIN_ORDER[MAIN_ORDER.indexOf(def.id) - 1]);
  return { progress: Math.min(def.goal, def.read(quest)), goal: def.goal, claimed: quest.claimed.includes(key), locked };
}

export function claimQuest(account: Account, id: string, now = Date.now()): Account | null {
  const def = QUESTS.find((q) => q.id === id);
  if (!def) return null;
  const quest = rollQuest(account.quest, now);
  const key = claimKey(def, quest);
  if (quest.claimed.includes(key) || def.read(quest) < def.goal) return null;
  if (def.track === "main") {
    const index = MAIN_ORDER.indexOf(def.id);
    if (index > 0 && !quest.claimed.includes(MAIN_ORDER[index - 1])) return null;
  }
  return {
    ...account,
    money: Math.min(1_000_000, account.money + def.money),
    elixir: Math.min(1_000_000, account.elixir + def.elixir),
    passXp: Math.min(1_000_000, account.passXp + def.passXp),
    quest: { ...quest, claimed: [...quest.claimed, key] },
  };
}

export function passCap(premium: boolean) {
  return premium ? PASS_FREE_LEVELS + PASS_PREMIUM_LEVELS : PASS_FREE_LEVELS;
}

export function passLevelOf(account: Pick<Account, "passXp" | "passPremium">) {
  return Math.min(passCap(account.passPremium), 1 + Math.floor(Math.max(0, account.passXp) / PASS_XP_STEP));
}

export type PassReward = { level: number; premium: boolean; label: string; money: number; elixir: number; character: string | null; weapon: string | null };

export function passReward(level: number): PassReward {
  const premium = level > PASS_FREE_LEVELS;
  let character: string | null = null;
  let weapon: string | null = null;
  if (!premium && level % 10 === 0) character = CHARACTERS[Math.min(CHARACTERS.length - 1, level / 2)].id;
  else if (!premium && level % 5 === 0) weapon = WEAPONS[Math.min(WEAPONS.length - 1, level)].id;
  else if (premium && level % 5 === 0) {
    const slot = (level - PASS_FREE_LEVELS) / 5;
    if (slot % 2 === 1) character = CHARACTERS[Math.min(CHARACTERS.length - 1, 30 + slot)].id;
    else weapon = WEAPONS[Math.min(WEAPONS.length - 1, 30 + slot)].id;
  }
  const money = character || weapon || level % 2 === 0 ? 0 : 20 + level * 3;
  const elixir = character || weapon || level % 2 === 1 ? 0 : 12 + level * 2;
  const label = character
    ? CHARACTERS.find((c) => c.id === character)?.name ?? "Character"
    : weapon
      ? WEAPONS.find((c) => c.id === weapon)?.name ?? "Weapon"
      : money
        ? `${money} money`
        : `${elixir} elixir`;
  return { level, premium, label, money, elixir, character, weapon };
}

export function claimPassLevel(account: Account, level: number): Account | null {
  if (level < 1 || level > passCap(account.passPremium) || passLevelOf(account) < level) return null;
  const quest = account.quest;
  if (level <= PASS_FREE_LEVELS) {
    if (level !== quest.passClaimed + 1) return null;
  } else if (quest.passClaimed < PASS_FREE_LEVELS || level !== Math.max(PASS_FREE_LEVELS, quest.premiumClaimed) + 1) return null;
  const reward = passReward(level);
  const unlockedCharacters = reward.character && !account.unlockedCharacters.includes(reward.character)
    ? [...account.unlockedCharacters, reward.character]
    : account.unlockedCharacters;
  const unlockedWeapons = reward.weapon && !account.unlockedWeapons.includes(reward.weapon)
    ? [...account.unlockedWeapons, reward.weapon]
    : account.unlockedWeapons;
  return {
    ...account,
    money: Math.min(1_000_000, account.money + reward.money),
    elixir: Math.min(1_000_000, account.elixir + reward.elixir),
    unlockedCharacters,
    unlockedWeapons,
    quest: {
      ...quest,
      passClaimed: level <= PASS_FREE_LEVELS ? level : quest.passClaimed,
      premiumClaimed: level > PASS_FREE_LEVELS ? level : quest.premiumClaimed,
    },
  };
}

export function buyPremium(account: Account): Account | null {
  if (account.passPremium || account.money < PASS_PRICE) return null;
  const characters = [CHARACTERS[46].id, CHARACTERS[49].id];
  const weapons = [WEAPONS[46].id, WEAPONS[49].id];
  return {
    ...account,
    money: account.money - PASS_PRICE,
    passPremium: true,
    unlockedCharacters: [...account.unlockedCharacters, ...characters.filter((id) => !account.unlockedCharacters.includes(id))],
    unlockedWeapons: [...account.unlockedWeapons, ...weapons.filter((id) => !account.unlockedWeapons.includes(id))],
  };
}

export function upgradeWeapon(account: Account): Account | null {
  const rank = account.weaponRanks[account.weapon] ?? 0;
  if (rank >= UPGRADE_MAX || account.elixir < UPGRADE_COST) return null;
  return { ...account, elixir: account.elixir - UPGRADE_COST, weaponRanks: { ...account.weaponRanks, [account.weapon]: rank + 1 } };
}

export function weaponBonus(rank: number) {
  return 1 + 0.08 * Math.min(UPGRADE_MAX, Math.max(0, rank));
}
