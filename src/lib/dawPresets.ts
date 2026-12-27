// 999 Studio — effect presets people make themselves (2.0). No Supabase and
// no DOM in here; dawShare.ts is the cloud side, DawPresets.tsx the UI.
//
// A preset is the whole effects rack of a track under a name: AutoPitch, EQ,
// compressor, drive, filter, chorus, delay and reverb. Presets live on the
// device first (so they work before the sharing migration is applied) and
// follow the account to other devices once the cloud has the presets table.
// A song never depends on a preset: applying one copies its settings in.

import { type DawFx, cleanFx, defaultFx } from "./daw.ts";
import { type FxCategory, FX_CATEGORIES } from "./dawSounds.ts";

export const PRESET_NAME_MAX = 60;
export const MAX_PRESETS = 300;

export interface UserPreset {
  /** a uuid — also the row id in the cloud */
  id: string;
  name: string;
  category: FxCategory;
  fx: DawFx;
  updatedAt: number;
}

/** A preset somebody else made: sent to me, found in the library, or opened by link. */
export interface SharedPreset extends UserPreset {
  ownerId: string;
  ownerName: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isPresetId(v: unknown): v is string {
  return typeof v === "string" && UUID.test(v);
}

function randomBytes(n: number): Uint8Array {
  const out = new Uint8Array(n);
  const c = (globalThis as { crypto?: Crypto }).crypto;
  if (c?.getRandomValues) c.getRandomValues(out);
  else for (let i = 0; i < n; i++) out[i] = Math.floor(Math.random() * 256);
  return out;
}

const hex = (bytes: Uint8Array) => [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");

export function newPresetId(): string {
  const b = randomBytes(16);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = hex(b);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** The secret in a share link: 128 random bits. */
export function newShareToken(): string {
  return hex(randomBytes(16));
}

export function cleanPresetName(raw: unknown): string {
  return typeof raw === "string" ? raw.replace(/\s+/g, " ").trim().slice(0, PRESET_NAME_MAX) : "";
}

const isCategory = (v: unknown): v is FxCategory => typeof v === "string" && (FX_CATEGORIES as string[]).includes(v);

/** The rack as a preset stores it: every setting, without the name of the preset it once came from. */
export function presetRack(fx: DawFx): DawFx {
  return { ...cleanFx(fx), preset: "" };
}

export function makePreset(name: string, category: FxCategory, fx: DawFx, now: number, id = newPresetId()): UserPreset {
  return { id, name: cleanPresetName(name) || "My preset", category, fx: presetRack(fx), updatedAt: now };
}

/** Read a preset from storage, the cloud or a link. Null when it isn't one. */
export function cleanPreset(raw: unknown): UserPreset | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const name = cleanPresetName(r.name);
  if (!isPresetId(r.id) || !name || !r.fx || typeof r.fx !== "object") return null;
  const at = Number(r.updatedAt);
  return { id: r.id.toLowerCase(), name, category: isCategory(r.category) ? r.category : "Voice", fx: presetRack(r.fx as DawFx), updatedAt: Number.isFinite(at) && at > 0 ? at : 0 };
}

/** What `DawFx.preset` holds while a track still has a user preset untouched on it. */
export const userPresetRef = (id: string) => `user:${id}`;

/** The rack a track gets when the preset is applied. */
export function applyPreset(p: UserPreset): DawFx {
  return { ...presetRack(p.fx), preset: userPresetRef(p.id) };
}

/** The effects a rack actually uses, in rack order — the one-line description of a preset. */
export function rackModules(fx: DawFx): string[] {
  const d = defaultFx();
  const out: string[] = [];
  if (fx.tuneOn) out.push("AutoPitch");
  if (fx.gateOn) out.push("Noise remover");
  if (fx.eqOn && (fx.lowCut > 0.01 || Math.abs(fx.eqLow) > 0.01 || Math.abs(fx.eqMid) > 0.01 || Math.abs(fx.eqHigh) > 0.01)) out.push("EQ");
  if (fx.deessOn) out.push("De-esser");
  if (fx.compOn) out.push("Compressor");
  if (fx.driveOn) out.push("Drive");
  if (fx.filterOn && (fx.cutoff < d.cutoff - 0.005 || fx.reso > 0.01)) out.push("Filter");
  if (fx.crushOn) out.push("Lo-fi");
  if (fx.toyOn) out.push("Toy");
  if (fx.tapeOn) out.push("Cassette");
  if (fx.phaserOn) out.push("Phaser");
  if (fx.tremOn) out.push("Tremolo");
  if (fx.chorusOn) out.push("Chorus");
  if (fx.widthOn) out.push("Width");
  if (fx.halfOn) out.push("Half Speed");
  if (fx.chopOn) out.push("Chop");
  if (fx.delayOn) out.push("Delay");
  if (fx.reverbOn) out.push("Reverb");
  return out;
}

/** "Lead vox" → "Lead vox 2" when the name is taken. */
export function freeName(name: string, taken: readonly string[]): string {
  const base = cleanPresetName(name) || "My preset";
  const used = new Set(taken.map((t) => t.toLowerCase()));
  if (!used.has(base.toLowerCase())) return base;
  const stem = base.replace(/ \d+$/, "");
  for (let n = 2; n < 1000; n++) {
    const suffix = ` ${n}`;
    const candidate = `${stem.slice(0, PRESET_NAME_MAX - suffix.length)}${suffix}`;
    if (!used.has(candidate.toLowerCase())) return candidate;
  }
  return base;
}

// ---------------------------------------------------------------------------
// The library's own shelf (1.102.0)

/** Who the presets that ship with the studio are "by" in the library. Not an account. */
export const STUDIO_OWNER = { id: "999-studio", name: "999 Studio" } as const;

const shelf = (id: string, name: string, fx: Partial<DawFx>): SharedPreset => ({
  id,
  name,
  category: "Voice",
  fx: presetRack({ ...defaultFx(), ...fx }),
  updatedAt: 0,
  ownerId: STUDIO_OWNER.id,
  ownerName: STUDIO_OWNER.name,
});

/**
 * Presets that are in the library from the start, before anyone has
 * published one, and also where sharing is not set up or Nexus cannot be
 * reached: they live in the app, not in the database. Artist-style chains
 * built from this rack's own effects; not made with, or endorsed by, the
 * artists they are named after.
 */
export const STUDIO_LIBRARY: readonly SharedPreset[] = [
  shelf("9a1e5c02-7b4d-4c1a-8e21-0f6d3b9a4c11", "Nettspend style", {
    tuneOn: true, tuneStyle: "hard", tuneAmt: 1, tuneSpeed: 0.04,
    lowCut: 0.62, eqLow: -0.1, eqHigh: 0.38,
    compOn: true, compAmt: 0.6,
    driveOn: true, driveAmt: 0.34,
    chorusOn: true, chorusAmt: 0.22,
    delayOn: true, delayAmt: 0.2, delayDiv: "1/8d", delayFb: 0.42,
    reverbOn: true, reverbAmt: 0.46, reverbType: "hall",
  }),
  shelf("9a1e5c02-7b4d-4c1a-8e21-0f6d3b9a4c12", "OsamaSon style", {
    tuneOn: true, tuneStyle: "hard", tuneAmt: 1, tuneSpeed: 0,
    lowCut: 0.56, eqMid: 0.22, eqHigh: 0.28,
    compOn: true, compAmt: 0.9,
    driveOn: true, driveAmt: 0.66, cutoff: 0.9,
    delayOn: true, delayAmt: 0.12, delayDiv: "1/4", delayFb: 0.28,
    reverbOn: true, reverbAmt: 0.14, reverbType: "room",
  }),
];

/** One line on what each shelf preset is going for. */
export const STUDIO_LIBRARY_BLURBS: Record<string, string> = {
  "9a1e5c02-7b4d-4c1a-8e21-0f6d3b9a4c11": "Tuned and gritty, washed in a big hall with dotted echoes.",
  "9a1e5c02-7b4d-4c1a-8e21-0f6d3b9a4c12": "Blown-out and pinned: hard tune through heavy drive, a short room behind.",
};

/** The shelf, narrowed by what is typed in the library's search box. */
export function studioLibrary(query: string): SharedPreset[] {
  const q = query.trim().toLowerCase();
  return STUDIO_LIBRARY.filter((p) => !q || p.name.toLowerCase().includes(q) || STUDIO_OWNER.name.toLowerCase().includes(q));
}

/** Whether a track's `fx.preset` points at a shelf preset. */
export function isStudioPresetRef(ref: string): boolean {
  return STUDIO_LIBRARY.some((p) => userPresetRef(p.id) === ref);
}

// ---------------------------------------------------------------------------
// The device's preset book, and lining it up with the cloud

export interface PresetBook {
  items: UserPreset[];
  /** presets deleted here that the cloud may still hold */
  deleted: string[];
  /** per preset, the version this device last uploaded or downloaded */
  synced: Record<string, number>;
}

export function emptyBook(): PresetBook {
  return { items: [], deleted: [], synced: {} };
}

export function cleanBook(raw: unknown): PresetBook {
  const book = emptyBook();
  if (!raw || typeof raw !== "object") return book;
  const r = raw as Record<string, unknown>;
  const seen = new Set<string>();
  for (const item of Array.isArray(r.items) ? r.items : []) {
    const p = cleanPreset(item);
    if (!p || seen.has(p.id) || book.items.length >= MAX_PRESETS) continue;
    seen.add(p.id);
    book.items.push(p);
  }
  for (const id of Array.isArray(r.deleted) ? r.deleted : []) if (isPresetId(id) && !seen.has(id)) book.deleted.push(id);
  if (r.synced && typeof r.synced === "object") {
    for (const [id, at] of Object.entries(r.synced as Record<string, unknown>)) if (isPresetId(id) && Number.isFinite(Number(at))) book.synced[id] = Number(at);
  }
  return book;
}

/** Add a preset or replace the one with its id. */
export function bookPut(book: PresetBook, p: UserPreset): PresetBook {
  const has = book.items.some((x) => x.id === p.id);
  if (!has && book.items.length >= MAX_PRESETS) return book;
  return { ...book, items: has ? book.items.map((x) => (x.id === p.id ? p : x)) : [...book.items, p], deleted: book.deleted.filter((id) => id !== p.id) };
}

/** Delete a preset here; the next sync deletes it in the cloud too. */
export function bookRemove(book: PresetBook, id: string): PresetBook {
  if (!book.items.some((x) => x.id === id)) return book;
  const synced = { ...book.synced };
  const wasInCloud = synced[id] !== undefined;
  delete synced[id];
  return { items: book.items.filter((x) => x.id !== id), deleted: wasInCloud ? [...book.deleted.filter((d) => d !== id), id] : book.deleted, synced };
}

export interface RemotePresetInfo {
  id: string;
  updatedMs: number;
}

export interface PresetPlan {
  /** upload these */
  push: string[];
  /** download these */
  pull: string[];
  /** deleted here: delete in the cloud */
  deleteRemote: string[];
  /** deleted on another device: drop here */
  dropLocal: string[];
}

/**
 * Line the device's presets up with the account's presets in the cloud.
 * Presets are small and a clash is harmless, so the rule is simply: what a
 * device last saw decides, and when both sides changed the later edit wins.
 */
export function planPresetSync(book: PresetBook, remote: readonly RemotePresetInfo[]): PresetPlan {
  const plan: PresetPlan = { push: [], pull: [], deleteRemote: [], dropLocal: [] };
  const R = new Map(remote.map((r) => [r.id, r.updatedMs]));
  const local = new Set<string>();
  for (const p of book.items) {
    local.add(p.id);
    const seen = book.synced[p.id];
    const theirs = R.get(p.id);
    if (theirs === undefined) {
      // gone from the cloud: deleted elsewhere, unless this device has something newer
      if (seen !== undefined && seen === p.updatedAt) plan.dropLocal.push(p.id);
      else plan.push.push(p.id);
    } else if (theirs !== p.updatedAt) {
      if (seen === theirs) plan.push.push(p.id);
      else if (seen === p.updatedAt) plan.pull.push(p.id);
      else if (p.updatedAt > theirs) plan.push.push(p.id);
      else plan.pull.push(p.id);
    }
  }
  const deleted = new Set(book.deleted);
  for (const r of remote) {
    if (local.has(r.id)) continue;
    if (deleted.has(r.id)) plan.deleteRemote.push(r.id);
    else plan.pull.push(r.id);
  }
  return plan;
}

// ---------------------------------------------------------------------------
// Links

export type StudioLinkKind = "preset" | "join";

const TOKEN = /^[A-Za-z0-9_-]{24,64}$/;

/** A link that opens the studio on a shared preset, or on an invite to a song. */
export function studioLink(origin: string, kind: StudioLinkKind, token: string): string {
  return `${origin.replace(/\/+$/, "")}/daw/app?${kind}=${encodeURIComponent(token)}`;
}

/** What a studio URL asks for. Tokens that cannot be real are ignored. */
export function readStudioLink(search: string): { preset: string | null; join: string | null } {
  const q = new URLSearchParams(search);
  const take = (k: string) => {
    const v = q.get(k) ?? "";
    return TOKEN.test(v) ? v : null;
  };
  return { preset: take("preset"), join: take("join") };
}
