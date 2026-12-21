/**
 * Nightly Christmas/social features — pure, dependency-free logic.
 *
 * Covers five features: Secret Santa draw, greeting-card maker helpers,
 * the Advent Dec 22–25 finale, a gift wishlist, and the Snowball Fight
 * game. Everything is deterministic/testable: randomness is seeded
 * (mulberry32) and game time is passed in as `nowMs`, never read from a
 * timer. localStorage helpers are guarded like activityStreak.ts.
 */

/* ------------------------------------------------------------------ */
/* Seeded RNG (mulberry32)                                             */
/* ------------------------------------------------------------------ */

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** One mulberry32 step from an explicit state, for pure game state. */
function nextRandom(state: number): { value: number; nextState: number } {
  const nextState = (state + 0x6d2b79f5) >>> 0;
  let t = nextState;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return { value: ((t ^ (t >>> 14)) >>> 0) / 4294967296, nextState };
}

/* ------------------------------------------------------------------ */
/* 1. Secret Santa                                                     */
/* ------------------------------------------------------------------ */

export type SantaPerson = { id: string; name: string; excludeIds?: string[] };
export type SantaPair = { giverId: string; receiverId: string };

/**
 * Seeded Secret Santa draw: a derangement (nobody draws themselves) that
 * also respects each giver's exclusions. Returns null when no valid
 * assignment exists. Uses randomised backtracking driven by the seeded
 * RNG, so the search is bounded (each giver tries each receiver once).
 */
export function drawSecretSanta(people: SantaPerson[], seed: number): SantaPair[] | null {
  if (people.length < 2) return null;
  const ids = people.map((p) => p.id);
  if (new Set(ids).size !== ids.length) return null;

  const rng = mulberry32(seed);
  const shuffled = <T,>(arr: T[]): T[] => {
    const out = [...arr];
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  };

  const givers = shuffled(people);
  const assigned = new Map<string, string>();
  const taken = new Set<string>();

  const search = (gi: number): boolean => {
    if (gi >= givers.length) return true;
    const giver = givers[gi];
    const excluded = new Set(giver.excludeIds ?? []);
    const candidates = shuffled(
      ids.filter((id) => id !== giver.id && !excluded.has(id) && !taken.has(id)),
    );
    for (const receiverId of candidates) {
      assigned.set(giver.id, receiverId);
      taken.add(receiverId);
      if (search(gi + 1)) return true;
      assigned.delete(giver.id);
      taken.delete(receiverId);
    }
    return false;
  };

  if (!search(0)) return null;
  // Present pairs in the original people order for stable display.
  return people.map((p) => ({ giverId: p.id, receiverId: assigned.get(p.id)! }));
}

export function santaSummaryText(eventName: string, budget: string, drawBy: string): string {
  const name = eventName.trim() || "Secret Santa";
  const budgetPart = budget.trim() ? `Budget: ${budget.trim()}. ` : "";
  const drawPart = drawBy.trim() ? `Draw by ${drawBy.trim()}. ` : "";
  return `🎅 ${name} — Secret Santa on Nexus Chat! ${budgetPart}${drawPart}Names are drawn in secret: nobody gets themselves, and exclusions are respected.`;
}

/* ------------------------------------------------------------------ */
/* 2. Greeting-card maker                                              */
/* ------------------------------------------------------------------ */

export type CardTheme = { id: string; name: string; bg: string; fg: string; accent: string; emoji: string };

export const CARD_THEMES: CardTheme[] = [
  { id: "classic-red", name: "Classic Red", bg: "#7f1d1d", fg: "#fef2f2", accent: "#fbbf24", emoji: "🎄" },
  { id: "winter-night", name: "Winter Night", bg: "#172554", fg: "#eff6ff", accent: "#93c5fd", emoji: "❄️" },
  { id: "evergreen", name: "Evergreen", bg: "#14532d", fg: "#f0fdf4", accent: "#86efac", emoji: "🌲" },
  { id: "golden-glow", name: "Golden Glow", bg: "#451a03", fg: "#fffbeb", accent: "#f59e0b", emoji: "🕯️" },
  { id: "candy-cane", name: "Candy Cane", bg: "#fdf2f8", fg: "#831843", accent: "#e11d48", emoji: "🍬" },
  { id: "cozy-plum", name: "Cozy Plum", bg: "#4a044e", fg: "#fdf4ff", accent: "#e879f9", emoji: "🎁" },
];

export function cardFilename(themeId: string): string {
  const slug =
    themeId
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "classic-red";
  return `nexus-card-${slug}.png`;
}

/** Greedy word wrap for canvas rendering; over-long words are hard-split. */
export function wrapCardText(text: string, maxCharsPerLine: number): string[] {
  const max = Math.max(1, Math.floor(maxCharsPerLine) || 1);
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  const pushLine = () => {
    if (line) lines.push(line);
    line = "";
  };
  for (const word of words) {
    let rest = word;
    while (rest.length > max) {
      pushLine();
      lines.push(rest.slice(0, max));
      rest = rest.slice(max);
    }
    if (!rest) continue;
    if (!line) line = rest;
    else if (line.length + 1 + rest.length <= max) line = `${line} ${rest}`;
    else {
      pushLine();
      line = rest;
    }
  }
  pushLine();
  return lines;
}

/* ------------------------------------------------------------------ */
/* 3. Advent finale (Dec 22–25)                                        */
/* ------------------------------------------------------------------ */

export type AdventFinaleDay = { day: number; title: string; message: string; emoji: string };

export const ADVENT_FINALE: AdventFinaleDay[] = [
  { day: 22, title: "The Finale Begins", message: "Four doors left until Christmas — open one every day and collect the whole finale set.", emoji: "🕯️" },
  { day: 23, title: "Christmas Eve Eve", message: "One more sleep until Christmas Eve. Share a card with someone who made your year.", emoji: "🎄" },
  { day: 24, title: "Christmas Eve", message: "Tonight is the night — draw your Secret Santa, check your wishlist, and be kind in chat.", emoji: "🌟" },
  { day: 25, title: "Christmas Day", message: "Merry Christmas from Nexus Chat! Thanks for spending the season with us.", emoji: "🎁" },
];

export type AdventDoorState = "opened" | "today" | "upcoming" | "missed-openable";

/**
 * Door state in December: opened doors stay "opened", today's door is
 * "today", past unopened doors stay openable ("missed-openable"), and
 * future doors are locked ("upcoming").
 */
export function adventDoorState(day: number, todayDay: number, openedDays: number[]): AdventDoorState {
  if (openedDays.includes(day)) return "opened";
  if (day === todayDay) return "today";
  if (day < todayDay) return "missed-openable";
  return "upcoming";
}

const ADVENT_KEY = "nexus:advent-finale-opened";

export function parseAdventOpenedDays(raw: string | null): number[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw) as unknown;
    if (!Array.isArray(v)) return [];
    return [...new Set(v.filter((d): d is number => typeof d === "number" && Number.isFinite(d)))].sort((a, b) => a - b);
  } catch {
    return [];
  }
}

export function loadAdventOpenedDays(): number[] {
  try {
    return parseAdventOpenedDays(localStorage.getItem(ADVENT_KEY));
  } catch {
    return [];
  }
}

export function saveAdventOpenedDays(days: number[]): number[] {
  const clean = [...new Set(days)].sort((a, b) => a - b);
  try {
    localStorage.setItem(ADVENT_KEY, JSON.stringify(clean));
  } catch {
    // Storage unavailable (private mode / SSR) — the in-memory list still works.
  }
  return clean;
}

/* ------------------------------------------------------------------ */
/* 4. Gift wishlist                                                    */
/* ------------------------------------------------------------------ */

export type WishItem = { id: string; title: string; price?: string; priority: 1 | 2 | 3; link?: string; claimed: boolean };

/** Unclaimed first; within that, higher priority (3 = top) first. Stable. */
export function sortWishlist(items: WishItem[]): WishItem[] {
  return items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => {
      if (a.item.claimed !== b.item.claimed) return a.item.claimed ? 1 : -1;
      if (a.item.priority !== b.item.priority) return b.item.priority - a.item.priority;
      return a.index - b.index;
    })
    .map(({ item }) => item);
}

export function wishlistShareText(items: WishItem[], ownerName: string): string {
  const owner = ownerName.trim() || "My";
  const header = owner === "My" ? "🎁 My Nexus Chat wishlist:" : `🎁 ${owner}'s Nexus Chat wishlist:`;
  if (items.length === 0) return `${header}\n(no wishes yet)`;
  const lines = sortWishlist(items).map((item) => {
    const stars = "★".repeat(item.priority);
    const price = item.price ? ` — ${item.price}` : "";
    const claimed = item.claimed ? " (already claimed 🤫)" : "";
    const link = item.link ? `\n  ${item.link}` : "";
    return `• ${item.title}${price} ${stars}${claimed}${link}`;
  });
  return [header, ...lines].join("\n");
}

export function wishlistStats(items: WishItem[]): { total: number; claimed: number; topPriority: number } {
  return {
    total: items.length,
    claimed: items.filter((i) => i.claimed).length,
    topPriority: items.filter((i) => i.priority === 3).length,
  };
}

const WISHLIST_KEY = "nexus:gift-wishlist";

export function parseWishlist(raw: string | null): WishItem[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw) as unknown;
    if (!Array.isArray(v)) return [];
    return v.filter(
      (i): i is WishItem =>
        !!i &&
        typeof i === "object" &&
        typeof (i as WishItem).id === "string" &&
        typeof (i as WishItem).title === "string" &&
        ((i as WishItem).priority === 1 || (i as WishItem).priority === 2 || (i as WishItem).priority === 3),
    ).map((i) => ({ ...i, claimed: Boolean(i.claimed) }));
  } catch {
    return [];
  }
}

export function loadWishlist(): WishItem[] {
  try {
    return parseWishlist(localStorage.getItem(WISHLIST_KEY));
  } catch {
    return [];
  }
}

export function saveWishlist(items: WishItem[]): WishItem[] {
  try {
    localStorage.setItem(WISHLIST_KEY, JSON.stringify(items));
  } catch {
    // Storage unavailable — caller's in-memory list still works.
  }
  return items;
}

/* ------------------------------------------------------------------ */
/* 5. Snowball Fight                                                   */
/* ------------------------------------------------------------------ */

export const SNOWBALL_DURATION_MS = 45_000;
export const SNOWBALL_TARGET_COUNT = 5;
export const SNOWBALL_BASE_POINTS = 100;

export type SnowballTarget = { id: number; x: number; y: number; size: number };

export type SnowballState = {
  seed: number;
  rngState: number;
  startedAtMs: number;
  endsAtMs: number;
  targets: SnowballTarget[];
  nextTargetId: number;
  score: number;
  combo: number;
  bestCombo: number;
  hits: number;
  misses: number;
  throws: number;
};

function makeTarget(rngState: number, id: number): { target: SnowballTarget; rngState: number } {
  const x = nextRandom(rngState);
  const y = nextRandom(x.nextState);
  const size = nextRandom(y.nextState);
  return {
    target: {
      id,
      x: Math.round(x.value * 90) + 5, // 5–95 (% across the arena)
      y: Math.round(y.value * 70) + 10, // 10–80 (% down the arena)
      size: 28 + Math.round(size.value * 28), // 28–56 px snowman
    },
    rngState: size.nextState,
  };
}

export function createSnowballGame(seed: number): SnowballState {
  let rngState = seed >>> 0;
  const targets: SnowballTarget[] = [];
  for (let i = 0; i < SNOWBALL_TARGET_COUNT; i++) {
    const made = makeTarget(rngState, i + 1);
    targets.push(made.target);
    rngState = made.rngState;
  }
  return {
    seed,
    rngState,
    startedAtMs: 0,
    endsAtMs: SNOWBALL_DURATION_MS,
    targets,
    nextTargetId: SNOWBALL_TARGET_COUNT + 1,
    score: 0,
    combo: 0,
    bestCombo: 0,
    hits: 0,
    misses: 0,
    throws: 0,
  };
}

/**
 * Throw a snowball at `targets[targetIndex]`. Pure: returns a new state.
 * A throw after the game has ended, or at an invalid index, is a miss.
 * Hit scoring: (base 100 + speed bonus from remaining time) × combo,
 * where combo grows by 1 per consecutive hit and resets on a miss.
 */
export function throwSnowball(
  state: SnowballState,
  targetIndex: number,
  nowMs: number,
): { state: SnowballState; hit: boolean; gained: number } {
  const elapsed = Math.max(0, nowMs - state.startedAtMs);
  const inTime = elapsed < SNOWBALL_DURATION_MS;
  const validTarget = Number.isInteger(targetIndex) && targetIndex >= 0 && targetIndex < state.targets.length;

  if (!inTime || !validTarget) {
    return {
      state: { ...state, combo: 0, misses: state.misses + 1, throws: state.throws + 1 },
      hit: false,
      gained: 0,
    };
  }

  const remainingMs = Math.max(0, state.endsAtMs - elapsed);
  const speedBonus = Math.floor((remainingMs / SNOWBALL_DURATION_MS) * 50);
  const combo = state.combo + 1;
  const gained = (SNOWBALL_BASE_POINTS + speedBonus) * combo;

  const made = makeTarget(state.rngState, state.nextTargetId);
  const targets = state.targets.map((t, i) => (i === targetIndex ? made.target : t));

  return {
    state: {
      ...state,
      rngState: made.rngState,
      targets,
      nextTargetId: state.nextTargetId + 1,
      score: state.score + gained,
      combo,
      bestCombo: Math.max(state.bestCombo, combo),
      hits: state.hits + 1,
      throws: state.throws + 1,
    },
    hit: true,
    gained,
  };
}

export function snowballScore(state: SnowballState): number {
  return state.score;
}
