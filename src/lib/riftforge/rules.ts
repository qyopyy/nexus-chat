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
};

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
