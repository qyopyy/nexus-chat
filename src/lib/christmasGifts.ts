/**
 * Christmas Gifts — daily December gift calendar, unique emoji tokens and
 * admin presents. Pure logic (reward table, rarity rolls, serials, local
 * fallback storage) lives here and is unit-tested; the server side is the
 * claim_daily_gift / admin_gift_present RPCs from
 * supabase/migrations/20261221235900_christmas_gifts.sql. Until that migration
 * is applied the API answers 503 setup-pending and claims/tokens are kept in
 * on-device storage instead of failing.
 */

export const GIFT_SEASON_YEAR = 2026;
export const GIFT_FIRST_DAY = 1;
export const GIFT_LAST_DAY = 31; // Dec 1–31, New Year's Eve is the grand finale
export const GIFT_PREMIUM_TIER = "premium";

export type GiftRarity = "common" | "rare" | "epic" | "legendary" | "mythic";

export const RARITY_INFO: Record<GiftRarity, { label: string; color: string; sparkle: string }> = {
  common: { label: "Common", color: "#9aa7b4", sparkle: "⚪" },
  rare: { label: "Rare", color: "#3b9dff", sparkle: "🔵" },
  epic: { label: "Epic", color: "#b45cff", sparkle: "🟣" },
  legendary: { label: "Legendary", color: "#ffb020", sparkle: "🟡" },
  mythic: { label: "Mythic", color: "#ff2bd6", sparkle: "🌟" },
};

export const RARITY_ORDER: GiftRarity[] = ["common", "rare", "epic", "legendary", "mythic"];

/** Emoji token pool per rarity — the emoji IS the collectible. */
export const TOKEN_POOL: Record<GiftRarity, { emoji: string; name: string }[]> = {
  common: [
    { emoji: "🎄", name: "Pine Token" },
    { emoji: "❄️", name: "Snowflake Token" },
    { emoji: "🔔", name: "Jingle Token" },
    { emoji: "🧦", name: "Stocking Token" },
    { emoji: "🍪", name: "Cookie Token" },
    { emoji: "☃️", name: "Snowman Token" },
  ],
  rare: [
    { emoji: "🦌", name: "Reindeer Token" },
    { emoji: "🕯️", name: "Candlelight Token" },
    { emoji: "🎁", name: "Parcel Token" },
    { emoji: "⛄", name: "Frosty Token" },
    { emoji: "🧣", name: "Scarf Token" },
  ],
  epic: [
    { emoji: "🎅", name: "Santa Token" },
    { emoji: "🌌", name: "Aurora Token" },
    { emoji: "🔮", name: "Snow Globe Token" },
    { emoji: "🦉", name: "Midwinter Owl Token" },
  ],
  legendary: [
    { emoji: "👑", name: "Crown of Winter Token" },
    { emoji: "💎", name: "Frost Diamond Token" },
    { emoji: "🦄", name: "Solstice Unicorn Token" },
  ],
  mythic: [
    { emoji: "🌟", name: "Nexus Star Token" },
    { emoji: "🐉", name: "Yule Dragon Token" },
  ],
};

export type GiftReward = {
  day: number;
  premiumDays: number;
  rarity: GiftRarity;
  emoji: string;
  tokenName: string;
};

export type GiftToken = {
  serial: string;
  rarity: GiftRarity;
  emoji: string;
  name: string;
  source: "calendar" | "admin";
  day: number | null;
  createdAt: string;
};

export type GiftClaim = { day: number; premiumDays: number; claimedAt: string };

// ------------------------------------------------------------------ rng

/** Small deterministic string hash (FNV-1a). */
export function hashSeed(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** mulberry32 — tiny seeded PRNG, stable across platforms. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ------------------------------------------------------------------ reward table

/** Premium days baked into the calendar — never more than a week (7). */
const PREMIUM_DAYS: Record<number, number> = {
  1: 1, 3: 1, 5: 2, 7: 1, 9: 1, 10: 2, 12: 1, 14: 2, 15: 1, 17: 1, 19: 2, 20: 1, 21: 3, 22: 1, 23: 2, 24: 3, 25: 7, 26: 2, 27: 1, 28: 1, 29: 2, 30: 3, 31: 7,
};

/** Rarity band a day rolls in — later doors roll higher. */
function rarityBand(day: number): GiftRarity[] {
  if (day >= 25) return ["epic", "legendary", "legendary", "mythic"];
  if (day >= 21) return ["rare", "epic", "epic", "legendary"];
  if (day >= 11) return ["common", "rare", "rare", "epic"];
  return ["common", "common", "rare", "rare"];
}

/** Fixed headline rarities so the big days always feel big. */
const FIXED_RARITY: Record<number, GiftRarity> = { 24: "legendary", 25: "mythic", 31: "legendary" };

/**
 * The deterministic gift behind a door. Same day + same user seed always
 * yields the same reward, so the client preview, the claim and a re-claim
 * can never disagree. Premium days come from the fixed table; the token is a
 * seeded pick inside the day's rarity band.
 */
export function giftForDay(day: number, userSeed = ""): GiftReward {
  const d = Math.min(GIFT_LAST_DAY, Math.max(GIFT_FIRST_DAY, Math.floor(day) || 1));
  const rand = seededRandom(hashSeed(`nexus-gifts-${GIFT_SEASON_YEAR}-${d}-${userSeed}`));
  const band = rarityBand(d);
  const rarity = FIXED_RARITY[d] ?? band[Math.floor(rand() * band.length)] ?? "common";
  const pool = TOKEN_POOL[rarity];
  const token = pool[Math.floor(rand() * pool.length)] ?? pool[0]!;
  return { day: d, premiumDays: PREMIUM_DAYS[d] ?? 0, rarity, emoji: token.emoji, tokenName: token.name };
}

export const ALL_GIFTS: GiftReward[] = Array.from({ length: GIFT_LAST_DAY }, (_, i) => giftForDay(i + 1));

/** Roll a rarity for an admin present — admins pick the tier band, chance picks inside it. */
export function rollAdminRarity(minRarity: GiftRarity, rand: () => number = Math.random): GiftRarity {
  const start = RARITY_ORDER.indexOf(minRarity);
  const span = RARITY_ORDER.length - start;
  const idx = start + Math.floor(rand() * span);
  return RARITY_ORDER[Math.min(RARITY_ORDER.length - 1, idx)] ?? minRarity;
}

export function tokenFromPool(rarity: GiftRarity, rand: () => number = Math.random): { emoji: string; name: string } {
  const pool = TOKEN_POOL[rarity];
  return pool[Math.floor(rand() * pool.length)] ?? pool[0]!;
}

// ------------------------------------------------------------------ serials

const SERIAL_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"; // no 0/O/1/I/L — read-aloud safe

/** Unique serial like NXG-2026-K7QX4M, derived deterministically from a seed string. */
export function makeSerial(seedText: string): string {
  const rand = seededRandom(hashSeed(`serial:${seedText}`));
  let body = "";
  for (let i = 0; i < 6; i++) body += SERIAL_ALPHABET[Math.floor(rand() * SERIAL_ALPHABET.length)];
  return `NXG-${GIFT_SEASON_YEAR}-${body}`;
}

export function isGiftSerial(text: string): boolean {
  return new RegExp(`^NXG-${GIFT_SEASON_YEAR}-[${SERIAL_ALPHABET}]{6}$`).test(text);
}

// ------------------------------------------------------------------ calendar state

/** Which door is "today" in the season; 0 before Dec 1, 32 after Dec 31 (local time). */
export function seasonToday(now: Date = new Date()): number {
  const start = new Date(GIFT_SEASON_YEAR, 11, 1).getTime();
  const end = new Date(GIFT_SEASON_YEAR, 11, 31, 23, 59, 59).getTime();
  if (now.getTime() < start) return 0;
  if (now.getTime() > end) return GIFT_LAST_DAY + 1;
  return now.getDate();
}

export type DoorState = "claimed" | "today" | "missed" | "locked" | "past";

/** missed = an unclaimed past day (still claimable — Nexus doesn't punish), locked = future. */
export function doorState(day: number, today: number, claimed: ReadonlySet<number>): DoorState {
  if (claimed.has(day)) return "claimed";
  if (day === today) return "today";
  if (today > GIFT_LAST_DAY) return "past";
  if (day < today) return "missed";
  return "locked";
}

/** Any unclaimed day up to today can still be claimed (catch-up friendly). */
export function canClaimDay(day: number, today: number, claimed: ReadonlySet<number>): boolean {
  return day >= GIFT_FIRST_DAY && day <= Math.min(today, GIFT_LAST_DAY) && !claimed.has(day);
}

// ------------------------------------------------------------------ local fallback storage

export type LocalGiftState = { claims: GiftClaim[]; tokens: GiftToken[] };

const localKey = (userId: string) => `nexus:christmas-gifts:${userId}`;

export function loadLocalGifts(userId: string): LocalGiftState {
  try {
    const raw = localStorage.getItem(localKey(userId));
    if (!raw) return { claims: [], tokens: [] };
    const parsed = JSON.parse(raw) as LocalGiftState;
    return {
      claims: Array.isArray(parsed.claims) ? parsed.claims.filter((c) => c && typeof c.day === "number") : [],
      tokens: Array.isArray(parsed.tokens) ? parsed.tokens.filter((t) => t && typeof t.serial === "string") : [],
    };
  } catch {
    return { claims: [], tokens: [] };
  }
}

export function saveLocalGifts(userId: string, state: LocalGiftState) {
  try {
    localStorage.setItem(localKey(userId), JSON.stringify(state));
  } catch {
    /* private mode / quota — the server copy (once applied) is the source of truth */
  }
}

/** Fold a claim into local state; returns the new state, or the same state if already claimed. */
export function recordLocalClaim(state: LocalGiftState, reward: GiftReward, userId: string, source: "calendar" | "admin" = "calendar"): LocalGiftState {
  if (source === "calendar" && state.claims.some((c) => c.day === reward.day)) return state;
  const token: GiftToken = {
    serial: makeSerial(`${userId}:${source}:${reward.day}:${state.tokens.length}`),
    rarity: reward.rarity,
    emoji: reward.emoji,
    name: reward.tokenName,
    source,
    day: source === "calendar" ? reward.day : null,
    createdAt: new Date().toISOString(),
  };
  return {
    claims: source === "calendar" ? [...state.claims, { day: reward.day, premiumDays: reward.premiumDays, claimedAt: token.createdAt }] : state.claims,
    tokens: [token, ...state.tokens],
  };
}

/** Merge server rows over local ones (server wins on serial / day). */
export function mergeGiftState(local: LocalGiftState, server: LocalGiftState): LocalGiftState {
  const claims = new Map<number, GiftClaim>();
  for (const c of local.claims) claims.set(c.day, c);
  for (const c of server.claims) claims.set(c.day, c);
  const tokens = new Map<string, GiftToken>();
  for (const t of local.tokens) tokens.set(t.serial, t);
  for (const t of server.tokens) tokens.set(t.serial, t);
  return {
    claims: [...claims.values()].sort((a, b) => a.day - b.day),
    tokens: [...tokens.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
  };
}

export function isGiftsSetupPending(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const e = error as { code?: string; message?: string };
  if (e.code === "42P01" || e.code === "PGRST205" || e.code === "42883") return true;
  const msg = (e.message ?? "").toLowerCase();
  return (msg.includes("gift_") || msg.includes("claim_daily_gift") || msg.includes("admin_gift_present")) && (msg.includes("does not exist") || msg.includes("schema cache") || msg.includes("not find") || msg.includes("setup-pending"));
}
