// Nexus Pet rules: needs that fade over real time, XP and levels, coins, daily quests, streaks, badges, the shop.
// Pure functions on a plain state object, so it is easy to test and to sync later.
import { cleanLook, type PetLook, type Species } from "./petLook";
import type { AccId, Mood } from "./petArt";

export type NeedKey = "hunger" | "happy" | "energy" | "clean";
export type Needs = Record<NeedKey, number>; // 0..100, 100 is great
export type QuestKind = "feed" | "pet" | "play" | "wash" | "ar" | "nap";
export type Quest = { id: string; kind: QuestKind; goal: number; progress: number; xp: number; coins: number; claimed: boolean };
export type Counts = { fed: number; petted: number; played: number; washed: number; naps: number; ar: number; bestGame: number };
export type RemindPrefs = { on: boolean; feed: boolean; pet: boolean; quiet: { from: number; to: number } };

export type PetState = {
  v: 1;
  species: Species;
  name: string;
  born: number;
  look: PetLook;
  photo: string | null;
  needs: Needs;
  last: number;
  xp: number;
  coins: number;
  streak: { count: number; day: string };
  counts: Counts;
  napUntil: number;
  lastPetXp: number;
  lastAr: number;
  owned: AccId[];
  worn: AccId[];
  quests: { day: string; items: Quest[] };
  badges: string[];
  remind: RemindPrefs;
  /** 0–100. Grows when you show up, fades if you stay away. */
  bond: number;
  /** Trick id → mastery 0–5. */
  tricks: Record<string, number>;
};

export const HOUR = 3_600_000;
const RATE: Record<NeedKey, number> = { hunger: 4.5, happy: 3, energy: 2.5, clean: 2 }; // lost per awake hour
const NAP_REGEN = 14; // energy gained per hour while napping
const MAX_AWAY_H = 72;

const clamp = (n: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, n));
export const dayKey = (ms: number) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
function hashStr(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

// ---- levels
/** XP needed to go from `level` to the next one. */
export const xpForLevel = (level: number) => 40 + 22 * (level - 1) + 4 * (level - 1) ** 2;
export function levelInfo(xp: number): { level: number; into: number; need: number; pct: number } {
  let level = 1;
  let left = Math.max(0, Math.floor(xp));
  while (level < 99 && left >= xpForLevel(level)) {
    left -= xpForLevel(level);
    level++;
  }
  const need = xpForLevel(level);
  return { level, into: left, need, pct: level >= 99 ? 100 : Math.round((left / need) * 100) };
}
export const STAGES: { from: number; label: string }[] = [
  { from: 1, label: "Baby" },
  { from: 5, label: "Young" },
  { from: 10, label: "Grown-up" },
  { from: 20, label: "Legend" },
];
export const stageOf = (level: number) => [...STAGES].reverse().find((s) => level >= s.from)!.label;

// ---- shop
export type Food = { id: string; label: string; emoji: string; cost: number; hunger: number; happy: number; xp: number };
export const FOODS: Food[] = [
  { id: "kibble", label: "Kibble", emoji: "🥣", cost: 0, hunger: 25, happy: 0, xp: 2 },
  { id: "treat", label: "Treat", emoji: "🍖", cost: 5, hunger: 15, happy: 15, xp: 4 },
  { id: "feast", label: "Feast", emoji: "🍗", cost: 20, hunger: 60, happy: 20, xp: 10 },
];
export type Gear = { id: AccId; label: string; emoji: string; cost: number; slot: "head" | "face" | "neck" };
export const GEAR: Gear[] = [
  { id: "bow", label: "Bow tie", emoji: "🎀", cost: 10, slot: "neck" },
  { id: "scarf", label: "Scarf", emoji: "🧣", cost: 20, slot: "neck" },
  { id: "party", label: "Party hat", emoji: "🎉", cost: 25, slot: "head" },
  { id: "glasses", label: "Glasses", emoji: "👓", cost: 30, slot: "face" },
  { id: "phones", label: "Headphones", emoji: "🎧", cost: 40, slot: "head" },
  { id: "crown", label: "Crown", emoji: "👑", cost: 80, slot: "head" },
];

// ---- creating a pet
export const defaultRemind: RemindPrefs = { on: false, feed: true, pet: true, quiet: { from: 22, to: 8 } };
export function newPet(species: Species, name: string, look: unknown, photo: string | null, now: number): PetState {
  const l = cleanLook({ ...(look as object), species });
  return {
    v: 1,
    species,
    name: cleanName(name, species),
    born: now,
    look: l,
    photo: photo && photo.startsWith("data:image/") && photo.length < 400_000 ? photo : null,
    needs: { hunger: 70, happy: 80, energy: 90, clean: 90 },
    last: now,
    xp: 0,
    coins: 10,
    streak: { count: 0, day: "" },
    counts: { fed: 0, petted: 0, played: 0, washed: 0, naps: 0, ar: 0, bestGame: 0 },
    napUntil: 0,
    lastPetXp: 0,
    lastAr: 0,
    owned: [],
    worn: [],
    quests: { day: "", items: [] },
    badges: [],
    remind: { ...defaultRemind },
    bond: 12,
    tricks: {},
  };
}
export function cleanName(n: unknown, species: Species = "cat"): string {
  const s = typeof n === "string" ? n.replace(/[<>"'&\\]/g, "").replace(/\s+/g, " ").trim().slice(0, 16) : "";
  return s || (species === "cat" ? "Mochi" : "Buddy");
}

/** Accepts whatever is stored and returns a valid pet (or null if nothing usable is there). */
export function cleanPet(raw: unknown, now = Date.now()): PetState | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (r.v !== 1) return null;
  const species: Species = r.species === "dog" ? "dog" : "cat";
  const base = newPet(species, String(r.name ?? ""), r.look, typeof r.photo === "string" ? r.photo : null, now);
  const n = (v: unknown, d: number, lo = 0, hi = 1e9) => (typeof v === "number" && Number.isFinite(v) ? clamp(v, lo, hi) : d);
  const needs = (r.needs && typeof r.needs === "object" ? r.needs : {}) as Record<string, unknown>;
  const counts = (r.counts && typeof r.counts === "object" ? r.counts : {}) as Record<string, unknown>;
  const streak = (r.streak && typeof r.streak === "object" ? r.streak : {}) as Record<string, unknown>;
  const rem = (r.remind && typeof r.remind === "object" ? r.remind : {}) as Record<string, unknown>;
  const q = (rem.quiet && typeof rem.quiet === "object" ? rem.quiet : {}) as Record<string, unknown>;
  const ids = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is AccId => GEAR.some((g) => g.id === x)) : []);
  const owned = [...new Set(ids(r.owned))];
  const quests = (r.quests && typeof r.quests === "object" ? r.quests : {}) as { day?: unknown; items?: unknown };
  return {
    ...base,
    born: n(r.born, now, 0, now + HOUR),
    needs: { hunger: n(needs.hunger, 70, 0, 100), happy: n(needs.happy, 80, 0, 100), energy: n(needs.energy, 90, 0, 100), clean: n(needs.clean, 90, 0, 100) },
    last: n(r.last, now, 0, now + HOUR),
    xp: Math.floor(n(r.xp, 0)),
    coins: Math.floor(n(r.coins, 0, 0, 1e7)),
    streak: { count: Math.floor(n(streak.count, 0, 0, 99999)), day: typeof streak.day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(streak.day) ? streak.day : "" },
    counts: {
      fed: Math.floor(n(counts.fed, 0)),
      petted: Math.floor(n(counts.petted, 0)),
      played: Math.floor(n(counts.played, 0)),
      washed: Math.floor(n(counts.washed, 0)),
      naps: Math.floor(n(counts.naps, 0)),
      ar: Math.floor(n(counts.ar, 0)),
      bestGame: Math.floor(n(counts.bestGame, 0)),
    },
    napUntil: n(r.napUntil, 0, 0, now + 24 * HOUR),
    lastPetXp: n(r.lastPetXp, 0, 0, now + HOUR),
    lastAr: n(r.lastAr, 0, 0, now + HOUR),
    owned,
    worn: [...new Set(ids(r.worn))].filter((id) => owned.includes(id)),
    quests: { day: typeof quests.day === "string" ? quests.day : "", items: cleanQuests(quests.items) },
    badges: Array.isArray(r.badges) ? r.badges.filter((b): b is string => typeof b === "string" && BADGES.some((x) => x.id === b)) : [],
    remind: {
      on: rem.on === true,
      feed: rem.feed !== false,
      pet: rem.pet !== false,
      quiet: { from: Math.floor(n(q.from, 22, 0, 23)), to: Math.floor(n(q.to, 8, 0, 23)) },
    },
    bond: Math.floor(n(r.bond, 12, 0, 100)),
    tricks: cleanTricks(r.tricks),
  };
}

function cleanTricks(v: unknown): Record<string, number> {
  if (!v || typeof v !== "object") return {};
  const out: Record<string, number> = {};
  for (const trick of TRICKS) {
    const n = (v as Record<string, unknown>)[trick.id];
    if (typeof n === "number" && Number.isFinite(n)) out[trick.id] = Math.max(0, Math.min(5, Math.floor(n)));
  }
  return out;
}

// ---- time
/** How many of the hours between two times fall in the night window (23:00–06:00). */
export function nightHoursBetween(from: number, to: number): number {
  const span = to - from;
  if (span <= 0) return 0;
  const steps = Math.min(48, Math.max(1, Math.ceil(span / HOUR)));
  const slice = span / steps;
  let hours = 0;
  for (let i = 0; i < steps; i++) if (isNight(from + slice * (i + 0.5))) hours += slice / HOUR;
  return hours;
}

/** Needs fade with real time (at most 3 days at once, so a pet is sad after a trip, never gone). Night hours are gentler. */
export function tick(s: PetState, now: number): PetState {
  if (now <= s.last) return s;
  const hours = Math.min(MAX_AWAY_H, (now - s.last) / HOUR);
  const nap = Math.max(0, Math.min(now, s.napUntil) - s.last) / HOUR;
  const awake = Math.max(0, hours - nap);
  const night = Math.min(awake, nightHoursBetween(s.last, Math.min(now, s.last + hours * HOUR)));
  const day = Math.max(0, awake - night);
  const hungry = s.needs.hunger < 20 ? 1.6 : 1;
  const needs: Needs = {
    hunger: clamp(s.needs.hunger - RATE.hunger * 0.5 * nap - RATE.hunger * day - RATE.hunger * 0.45 * night),
    happy: clamp(s.needs.happy - RATE.happy * hungry * day - RATE.happy * 0.35 * night - RATE.happy * 0.3 * nap),
    energy: clamp(s.needs.energy - RATE.energy * day - RATE.energy * 0.35 * night + NAP_REGEN * nap + 2.5 * night),
    clean: clamp(s.needs.clean - RATE.clean * day - RATE.clean * 0.4 * night),
  };
  const bond = clamp(s.bond - 0.15 * awake, 0, 100);
  return { ...s, needs, bond, last: now };
}

/** One number for how the pet is doing right now. */
export function wellbeing(n: Needs): number {
  return Math.round(clamp(n.hunger * 0.34 + n.happy * 0.28 + n.energy * 0.2 + n.clean * 0.18));
}

export type Care = { key: NeedKey | "rest" | "bond"; title: string; detail: string };

/** The single next thing worth doing, so the home screen reads like a care sheet. */
export function carePlan(s0: PetState, now: number): Care {
  const s = tick(s0, now);
  if (isNapping(s, now)) return { key: "rest", title: "Let them sleep", detail: "Waking them costs a little joy." };
  const ranked = (Object.keys(s.needs) as NeedKey[]).map((k) => [k, s.needs[k]] as const).sort((a, b) => a[1] - b[1]);
  const [key, value] = ranked[0];
  if (value >= 72 && s.bond < 40) return { key: "bond", title: "Spend a few quiet minutes", detail: "Trust grows when the visit is calm, not only when a bar is low." };
  const copy: Record<NeedKey, [string, string]> = {
    hunger: ["Offer a meal", "Food is the need that is lowest."],
    happy: ["Play or sit with them", "Joy is the need that is lowest."],
    energy: ["A nap would help", "Energy is the need that is lowest."],
    clean: ["A bath is due", "Cleanliness is the need that is lowest."],
  };
  const [title, detail] = copy[key];
  return { key, title, detail: value >= 80 ? "Everything is in a good range." : detail };
}

export const TRICKS: { id: string; label: string; bond: number; energy: number }[] = [
  { id: "sit", label: "Sit", bond: 8, energy: 6 },
  { id: "paw", label: "Paw", bond: 24, energy: 8 },
  { id: "spin", label: "Spin", bond: 45, energy: 10 },
];

/** Practice one trick. Mastery stops at 5. Trust and energy both have to be high enough. */
export function train(s0: PetState, trickId: string, now: number): Result {
  const s = tick(s0, now);
  const trick = TRICKS.find((t) => t.id === trickId);
  if (!trick) return no(s, "Unknown trick");
  if (isNapping(s, now)) return no(s, `${s.name} is napping.`);
  if (s.bond < trick.bond) return no(s, `${s.name} does not trust that trick yet.`);
  if (s.needs.energy < trick.energy) return no(s, `${s.name} is too tired to train.`);
  const had = s.tricks[trick.id] ?? 0;
  if (had >= 5) return no(s, `${s.name} already knows ${trick.label.toLowerCase()}.`);
  const mastery = had + 1;
  let n: PetState = {
    ...s,
    tricks: { ...s.tricks, [trick.id]: mastery },
    bond: clamp(s.bond + 1, 0, 100),
    needs: { ...s.needs, energy: clamp(s.needs.energy - trick.energy), happy: clamp(s.needs.happy + 4) },
  };
  const xp = 4 + mastery;
  n = touch(gain(n, xp), now);
  return done(s, n, `${s.name} learned ${trick.label.toLowerCase()} (${mastery}/5).`, xp);
}
export const isNight = (ms: number) => {
  const h = new Date(ms).getHours();
  return h >= 23 || h < 6;
};
export const isNapping = (s: PetState, now: number) => now < s.napUntil;

export function moodOf(s: PetState, now: number): Mood {
  if (isNapping(s, now)) return "sleeping";
  const n = s.needs;
  if (n.hunger < 25) return "hungry";
  if (n.clean < 25) return "dirty";
  if (n.energy < 20) return "sleepy";
  if (n.happy < 30) return "sad";
  const avg = (n.hunger + n.happy + n.energy + n.clean) / 4;
  return avg >= 85 ? "excited" : avg >= 65 ? "happy" : "content";
}

const LINES: Record<Mood, string[]> = {
  happy: ["I love hanging out with you!", "Best day ever.", "You're the best."],
  content: ["Just chilling.", "What are we doing today?", "Hi!"],
  excited: ["Everything is perfect! Let's play!", "I could run all day!", "Look at me, I'm a star!"],
  hungry: ["My tummy is rumbling…", "Is it dinner time yet?", "Food? Please?"],
  sad: ["I feel a bit lonely…", "Can we play?", "A cuddle would help."],
  sleepy: ["So sleepy…", "Time for a nap?", "Yawn…"],
  dirty: ["I got a bit muddy.", "Bath time, I guess.", "I feel a bit smelly."],
  sleeping: ["Zzz…", "Zzz… treats… zzz…", "Shh, napping."],
};
export function say(mood: Mood, seed: number): string {
  const l = LINES[mood];
  return l[Math.abs(Math.floor(seed)) % l.length];
}

// ---- xp / coins
function gain(s: PetState, xp: number, coins = 0): PetState {
  return { ...s, xp: s.xp + Math.max(0, Math.round(xp)), coins: s.coins + Math.max(0, Math.round(coins)) };
}
export type Result = { state: PetState; ok: boolean; msg: string; xp?: number; coins?: number; levelUp?: number };

function done(before: PetState, after: PetState, msg: string, xp = 0, coins = 0): Result {
  const a = levelInfo(before.xp).level;
  const b = levelInfo(after.xp).level;
  return { state: after, ok: true, msg: b > a ? `${msg} Level ${b}!` : msg, xp, coins, levelUp: b > a ? b : undefined };
}
const no = (state: PetState, msg: string): Result => ({ state, ok: false, msg });

/** Marks today as a day you looked after your pet. */
export function touch(s: PetState, now: number): PetState {
  const today = dayKey(now);
  if (s.streak.day === today) return s;
  const y = dayKey(now - 24 * HOUR);
  const count = s.streak.day === y ? s.streak.count + 1 : 1;
  const bonus = count > 1 && count % 7 === 0 ? 15 : 0;
  return gain({ ...s, streak: { count, day: today }, bond: clamp(s.bond + 1, 0, 100) }, 0, bonus);
}

function bump(s: PetState, kind: QuestKind, n = 1): PetState {
  return { ...s, quests: { ...s.quests, items: s.quests.items.map((q) => (q.kind === kind && !q.claimed ? { ...q, progress: Math.min(q.goal, q.progress + n) } : q)) } };
}

// ---- actions
export function feed(s0: PetState, foodId: string, now: number): Result {
  const s = tick(s0, now);
  const f = FOODS.find((x) => x.id === foodId);
  if (!f) return no(s, "Unknown food");
  if (isNapping(s, now)) return no(s, `${s.name} is napping.`);
  if (s.coins < f.cost) return no(s, `You need ${f.cost} coins for ${f.label.toLowerCase()}.`);
  if (s.needs.hunger >= 92) return no(s, `${s.name} isn't hungry right now.`);
  let n: PetState = { ...s, coins: s.coins - f.cost, needs: { ...s.needs, hunger: clamp(s.needs.hunger + f.hunger), happy: clamp(s.needs.happy + f.happy) }, counts: { ...s.counts, fed: s.counts.fed + 1 } };
  n = bump(touch(gain(n, f.xp), now), "feed");
  return done(s, n, `${s.name} loved the ${f.label.toLowerCase()}!`, f.xp);
}
export function petIt(s0: PetState, now: number): Result {
  const s = tick(s0, now);
  if (isNapping(s, now)) return no(s, `${s.name} is napping.`);
  const xpOk = now - s.lastPetXp > 20_000;
  let n: PetState = { ...s, needs: { ...s.needs, happy: clamp(s.needs.happy + 7) }, counts: { ...s.counts, petted: s.counts.petted + 1 } };
  if (xpOk) n = { ...gain(n, 2), lastPetXp: now };
  n = bump(touch(n, now), "pet");
  return done(s, n, xpOk ? "Purr!" : "", xpOk ? 2 : 0);
}
/** After a mini-game with `score` catches. */
export function play(s0: PetState, score: number, now: number): Result {
  const s = tick(s0, now);
  const sc = Math.max(0, Math.min(60, Math.floor(score)));
  const xp = 4 + sc;
  const coins = Math.floor(sc / 3);
  let n: PetState = {
    ...s,
    needs: { ...s.needs, happy: clamp(s.needs.happy + 10 + Math.min(30, sc * 2)), energy: clamp(s.needs.energy - 15), hunger: clamp(s.needs.hunger - 5) },
    counts: { ...s.counts, played: s.counts.played + 1, bestGame: Math.max(s.counts.bestGame, sc) },
  };
  n = bump(touch(gain(n, xp, coins), now), "play");
  return done(s, n, `${s.name} had a blast! +${xp} XP${coins ? `, +${coins} coins` : ""}`, xp, coins);
}
export const canPlay = (s: PetState, now: number) => !isNapping(s, now) && tick(s, now).needs.energy >= 15;
export function wash(s0: PetState, now: number): Result {
  const s = tick(s0, now);
  if (isNapping(s, now)) return no(s, `${s.name} is napping.`);
  if (s.needs.clean >= 85) return no(s, `${s.name} is already clean.`);
  let n: PetState = { ...s, needs: { ...s.needs, clean: 100, happy: clamp(s.needs.happy + 4) }, counts: { ...s.counts, washed: s.counts.washed + 1 } };
  n = bump(touch(gain(n, 6), now), "wash");
  return done(s, n, `${s.name} is sparkling clean!`, 6);
}
export function nap(s0: PetState, now: number, hours = 2): Result {
  const s = tick(s0, now);
  if (isNapping(s, now)) return no(s, `${s.name} is already asleep.`);
  if (s.needs.energy >= 90) return no(s, `${s.name} isn't tired.`);
  let n: PetState = { ...s, napUntil: now + hours * HOUR, counts: { ...s.counts, naps: s.counts.naps + 1 } };
  n = bump(touch(gain(n, 3), now), "nap");
  return done(s, n, `${s.name} curls up for a nap.`, 3);
}
export function wake(s0: PetState, now: number): PetState {
  const s = tick(s0, now);
  return { ...s, napUntil: 0, needs: { ...s.needs, happy: clamp(s.needs.happy - 3) } };
}
export function arPhoto(s0: PetState, now: number): Result {
  const s = tick(s0, now);
  const paid = now - s.lastAr > 60_000; // one reward a minute, so snapping away can't farm XP
  let n: PetState = { ...s, counts: { ...s.counts, ar: s.counts.ar + 1 }, lastAr: paid ? now : s.lastAr, needs: { ...s.needs, happy: clamp(s.needs.happy + (paid ? 6 : 1)) } };
  n = bump(touch(paid ? gain(n, 8, 2) : n, now), "ar");
  return done(s, n, paid ? "Nice photo! +8 XP" : "Photo saved.", paid ? 8 : 0, paid ? 2 : 0);
}

// ---- shop
export function buy(s: PetState, id: AccId): Result {
  const g = GEAR.find((x) => x.id === id);
  if (!g) return no(s, "Unknown item");
  if (s.owned.includes(id)) return no(s, "You already own that.");
  if (s.coins < g.cost) return no(s, `You need ${g.cost - s.coins} more coins.`);
  return { state: { ...s, coins: s.coins - g.cost, owned: [...s.owned, id], worn: [...s.worn.filter((w) => GEAR.find((x) => x.id === w)?.slot !== g.slot), id] }, ok: true, msg: `${s.name} is wearing the ${g.label.toLowerCase()}!` };
}
export function wear(s: PetState, id: AccId, on: boolean): PetState {
  const g = GEAR.find((x) => x.id === id);
  if (!g || !s.owned.includes(id)) return s;
  const rest = s.worn.filter((w) => w !== id && GEAR.find((x) => x.id === w)?.slot !== g.slot);
  return { ...s, worn: on ? [...rest, id] : s.worn.filter((w) => w !== id) };
}

// ---- quests
type Template = { kind: QuestKind; goal: number; xp: number; coins: number };
const TEMPLATES: Template[] = [
  { kind: "feed", goal: 2, xp: 12, coins: 3 },
  { kind: "feed", goal: 3, xp: 18, coins: 5 },
  { kind: "pet", goal: 8, xp: 12, coins: 3 },
  { kind: "pet", goal: 15, xp: 20, coins: 5 },
  { kind: "play", goal: 1, xp: 15, coins: 4 },
  { kind: "play", goal: 2, xp: 28, coins: 8 },
  { kind: "wash", goal: 1, xp: 10, coins: 3 },
  { kind: "ar", goal: 1, xp: 15, coins: 5 },
  { kind: "nap", goal: 1, xp: 8, coins: 2 },
];
export const QUEST_TEXT: Record<QuestKind, (g: number) => string> = {
  feed: (g) => `Feed your pet ${g} time${g > 1 ? "s" : ""}`,
  pet: (g) => `Pet your pet ${g} times`,
  play: (g) => `Play ${g} game${g > 1 ? "s" : ""}`,
  wash: () => "Give a bath",
  ar: () => "Take a photo in AR",
  nap: () => "Tuck your pet in for a nap",
};
/** Three quests per day: different kinds, the same ones all day, new ones tomorrow. */
export function questsFor(day: string, seed: string): Quest[] {
  const picks: Template[] = [];
  let h = hashStr(`${day}|${seed}`);
  const pool = [...TEMPLATES];
  while (picks.length < 3 && pool.length) {
    const i = h % pool.length;
    const t = pool.splice(i, 1)[0];
    if (!picks.some((p) => p.kind === t.kind)) picks.push(t);
    h = Math.imul(h ^ (h >>> 13), 0x5bd1e995) >>> 0;
  }
  return picks.map((t, i) => ({ id: `${day}:${i}`, kind: t.kind, goal: t.goal, progress: 0, xp: t.xp, coins: t.coins, claimed: false }));
}
function cleanQuests(raw: unknown): Quest[] {
  if (!Array.isArray(raw)) return [];
  const kinds: QuestKind[] = ["feed", "pet", "play", "wash", "ar", "nap"];
  const out: Quest[] = [];
  for (const q of raw.slice(0, 5)) {
    const r = q as Record<string, unknown>;
    if (!r || !kinds.includes(r.kind as QuestKind)) continue;
    const goal = Math.max(1, Math.min(30, Math.floor(Number(r.goal) || 1)));
    out.push({ id: String(r.id ?? "").slice(0, 24), kind: r.kind as QuestKind, goal, progress: Math.max(0, Math.min(goal, Math.floor(Number(r.progress) || 0))), xp: Math.max(0, Math.min(200, Math.floor(Number(r.xp) || 0))), coins: Math.max(0, Math.min(100, Math.floor(Number(r.coins) || 0))), claimed: r.claimed === true });
  }
  return out;
}
/** Makes sure today's quests exist (new day → new quests). */
export function ensureQuests(s: PetState, now: number): PetState {
  const day = dayKey(now);
  if (s.quests.day === day && s.quests.items.length) return s;
  return { ...s, quests: { day, items: questsFor(day, s.name + s.born) } };
}
export function claim(s: PetState, id: string): Result {
  const q = s.quests.items.find((x) => x.id === id);
  if (!q || q.claimed || q.progress < q.goal) return no(s, "Not finished yet.");
  const n = gain({ ...s, quests: { ...s.quests, items: s.quests.items.map((x) => (x.id === id ? { ...x, claimed: true } : x)) } }, q.xp, q.coins);
  return done(s, n, `Quest done! +${q.xp} XP, +${q.coins} coins`, q.xp, q.coins);
}

// ---- badges
export type Badge = { id: string; label: string; emoji: string; hint: string; test: (s: PetState, now: number) => boolean };
export const BADGES: Badge[] = [
  { id: "first-meal", label: "First meal", emoji: "🥣", hint: "Feed your pet once", test: (s) => s.counts.fed >= 1 },
  { id: "cuddler", label: "Cuddle monster", emoji: "🤗", hint: "Pet your pet 50 times", test: (s) => s.counts.petted >= 50 },
  { id: "gamer", label: "Playmate", emoji: "🎾", hint: "Play 10 games", test: (s) => s.counts.played >= 10 },
  { id: "ace", label: "Sharp paws", emoji: "🎯", hint: "Score 20 in a game", test: (s) => s.counts.bestGame >= 20 },
  { id: "clean", label: "Squeaky clean", emoji: "🛁", hint: "Give 5 baths", test: (s) => s.counts.washed >= 5 },
  { id: "photog", label: "Pet photographer", emoji: "📸", hint: "Take 5 AR photos", test: (s) => s.counts.ar >= 5 },
  { id: "lvl5", label: "Level 5", emoji: "⭐", hint: "Reach level 5", test: (s) => levelInfo(s.xp).level >= 5 },
  { id: "lvl10", label: "Level 10", emoji: "🌟", hint: "Reach level 10", test: (s) => levelInfo(s.xp).level >= 10 },
  { id: "streak3", label: "3-day streak", emoji: "🔥", hint: "Visit 3 days in a row", test: (s) => s.streak.count >= 3 },
  { id: "streak7", label: "Week together", emoji: "🏆", hint: "Visit 7 days in a row", test: (s) => s.streak.count >= 7 },
  { id: "stylish", label: "Stylish", emoji: "😎", hint: "Own 3 accessories", test: (s) => s.owned.length >= 3 },
  { id: "week-old", label: "One week old", emoji: "🎂", hint: "Have your pet for a week", test: (s, now) => now - s.born >= 7 * 24 * HOUR },
];
/** Returns the state with newly earned badges added (and the ones that are new). */
export function awardBadges(s: PetState, now: number): { state: PetState; fresh: Badge[] } {
  const fresh = BADGES.filter((b) => !s.badges.includes(b.id) && b.test(s, now));
  return fresh.length ? { state: { ...s, badges: [...s.badges, ...fresh.map((b) => b.id)] }, fresh } : { state: s, fresh };
}

export function ageText(s: PetState, now: number): string {
  const d = Math.floor((now - s.born) / (24 * HOUR));
  if (d < 1) return "born today";
  if (d < 14) return `${d} day${d > 1 ? "s" : ""} old`;
  if (d < 60) return `${Math.floor(d / 7)} weeks old`;
  return `${Math.floor(d / 30)} months old`;
}
