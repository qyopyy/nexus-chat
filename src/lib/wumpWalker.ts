/** Walk XP, Nexus rank titles, and coins. Distance comes from real GPS steps, not a guessed total. */

function metersBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371000;
  const r = Math.PI / 180;
  const dLat = (b.lat - a.lat) * r;
  const dLng = (b.lng - a.lng) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export type WalkerRank = { id: string; name: string; xp: number; bonus: number };

/** Titles earned by walking. They do not change a staff or account role. */
export const WALKER_RANKS: WalkerRank[] = [
  { id: "scout", name: "Scout", xp: 0, bonus: 0 },
  { id: "walker", name: "Walker", xp: 500, bonus: 40 },
  { id: "strider", name: "Strider", xp: 2_000, bonus: 120 },
  { id: "runner", name: "Night runner", xp: 8_000, bonus: 400 },
  { id: "vice", name: "Vice", xp: 20_000, bonus: 1_000 },
  { id: "legend", name: "Nexus legend", xp: 50_000, bonus: 2_500 },
];

export type WalkerOutfit = { id: string; name: string; cost: number; color: string };

export const WALKER_OUTFITS: WalkerOutfit[] = [
  { id: "plain", name: "Plain", cost: 0, color: "#241833" },
  { id: "cyan", name: "Cyan jacket", cost: 40, color: "#00e5ff" },
  { id: "magenta", name: "Magenta coat", cost: 120, color: "#ff2bd6" },
  { id: "gold", name: "Gold", cost: 400, color: "#ffe56a" },
];

export type WalkerState = {
  xp: number;
  coins: number;
  unlocked: string[];
  last: { lat: number; lng: number; at: number } | null;
};

export const WALKER_EMPTY: WalkerState = { xp: 0, coins: 0, unlocked: ["plain"], last: null };

const KEY = "wump.walker.v1";

export function rankForXp(xp: number) {
  let current = WALKER_RANKS[0]!;
  for (const rank of WALKER_RANKS) {
    if (xp >= rank.xp) current = rank;
  }
  return current;
}

export function nextRank(xp: number) {
  return WALKER_RANKS.find((rank) => rank.xp > xp) ?? null;
}

/**
 * One GPS step. Counts only a walking pace (about 0.5–2.6 m/s) and ignores jumps.
 * 1 XP per 10 metres. 1 coin per 50 metres, plus a bonus the first time a rank is crossed.
 */
export function applyWalk(state: WalkerState, sample: { lat: number; lng: number; at: number }) {
  const last = state.last;
  const base = { ...state, unlocked: [...state.unlocked], last: sample };
  if (!last) return { state: base, xp: 0, coins: 0, rankUp: null as WalkerRank | null };
  const dt = (sample.at - last.at) / 1000;
  if (dt < 2 || dt > 90) return { state: base, xp: 0, coins: 0, rankUp: null };
  const meters = metersBetween(last, sample);
  const speed = meters / dt;
  if (meters < 8 || speed < 0.5 || speed > 2.6) return { state: base, xp: 0, coins: 0, rankUp: null };
  const gained = Math.floor(meters / 10);
  const walkedCoins = Math.floor(meters / 50);
  const before = rankForXp(state.xp);
  const xp = state.xp + gained;
  const after = rankForXp(xp);
  const bonus = after.id !== before.id ? after.bonus : 0;
  return {
    state: { ...base, xp, coins: state.coins + walkedCoins + bonus },
    xp: gained,
    coins: walkedCoins + bonus,
    rankUp: after.id !== before.id ? after : null,
  };
}

export function buyOutfit(state: WalkerState, outfitId: string) {
  const outfit = WALKER_OUTFITS.find((item) => item.id === outfitId);
  if (!outfit) return { state, ok: false as const, reason: "Unknown outfit" };
  if (state.unlocked.includes(outfit.id)) return { state, ok: true as const, outfit };
  if (state.coins < outfit.cost) return { state, ok: false as const, reason: `Need ${outfit.cost} coins` };
  return {
    state: { ...state, coins: state.coins - outfit.cost, unlocked: [...state.unlocked, outfit.id] },
    ok: true as const,
    outfit,
  };
}

export function loadWalker(): WalkerState {
  if (typeof localStorage === "undefined") return { ...WALKER_EMPTY, unlocked: ["plain"] };
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || "null") as Partial<WalkerState> | null;
    if (!raw) return { ...WALKER_EMPTY, unlocked: ["plain"] };
    const unlocked = Array.isArray(raw.unlocked) ? raw.unlocked.filter((id) => WALKER_OUTFITS.some((item) => item.id === id)) : ["plain"];
    return {
      xp: Math.max(0, Math.round(Number(raw.xp) || 0)),
      coins: Math.max(0, Math.round(Number(raw.coins) || 0)),
      unlocked: unlocked.includes("plain") ? unlocked : ["plain", ...unlocked],
      last: raw.last && Number.isFinite(raw.last.lat) && Number.isFinite(raw.last.lng) ? raw.last : null,
    };
  } catch {
    return { ...WALKER_EMPTY, unlocked: ["plain"] };
  }
}

export function saveWalker(state: WalkerState) {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* private mode */
  }
  return state;
}

export function noteWalk(sample: { lat: number; lng: number; at: number }) {
  const result = applyWalk(loadWalker(), sample);
  saveWalker(result.state);
  if (result.xp > 0) void syncWalker(result.state);
  return result;
}

/** Best-effort save. Missing table is ignored until the migration is applied. */
export async function syncWalker(state: WalkerState) {
  try {
    const { supabase } = await import("./supabase");
    const { data } = await supabase.auth.getUser();
    const id = data.user?.id;
    if (!id) return;
    await supabase.from("wump_walker").upsert(
      { user_id: id, xp: state.xp, coins: state.coins, outfit: state.unlocked[state.unlocked.length - 1] || "plain", updated_at: new Date().toISOString() },
      { onConflict: "user_id" },
    );
  } catch {
    /* table not applied yet */
  }
}
